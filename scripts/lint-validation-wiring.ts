/**
 * 여정 카드 ↔ procedure-check 룰 배선 검사.
 *
 * 왜 필요한가 — 카드는 `validationIds` 로 검증 룰을 **이름으로** 지목한다. base 카드를
 * 목적지별로 갈아끼울 때 title·description 은 눈에 보여서 안 고치면 바로 티가 나지만,
 * validationIds 는 화면에 안 보인다. 안 고치면 **다른 나라 룰을 그대로 물려받은 채**
 * 조용히 아무 검증도 안 도는 상태가 된다(룰의 country 가 달라 실행 대상에서 빠지므로).
 *
 * 실제 사고: 대만·중국 '수입 검역' 카드가 base 의 jp.import-quarantine-date-valid 를
 * 물려받아, 두 나라에선 "검역일이 입국일보다 빠름" 같은 불가능한 입력이 통과했다
 * (2026-07-19 발견). 태국·필리핀·EU 는 각자 룰을 지목해 정상 동작 중이었다.
 *
 * 검사 내용 — 목적지 × 그 목적지에 뜨는 카드마다:
 *   1) validationIds 가 가리키는 룰이 실제로 존재하는가
 *   2) 그 룰이 **이 목적지에 적용되는가**(룰의 country 에 이 목적지가 들어있는가)
 *
 * ── 두 층으로 나눈 이유 ────────────────────────────────────────────────
 * 앱(펫무브) 노출 목적지(`appSupported`)는 **실패**시킨다 — 고객이 실제로 그 카드를 보고
 * 날짜를 넣는 곳이라 배선이 끊기면 곧 잘못된 입력이 그냥 저장된다.
 *
 * 펫무브워크 전용 목적지는 **경고만** 한다. 여정 카드가 고객에게 노출되지 않고, 그 나라들은
 * 애초에 룰이 몇 개뿐이라(usa=4 등) 지금 전부 메우는 건 이 작업의 범위를 넘는다.
 * 대신 `appSupported: true` 로 바꾸는 순간 자동으로 실패 대상이 되므로, **배선이 끊긴 채로
 * 앱에 출시되는 일은 막힌다.** 새 목적지를 앱에 올릴 때 이 린트가 문지기가 된다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { JOURNEY_STEP_CATALOG } from '../packages/domain/src/journey-steps/catalog'
import { resolveDatedStepField } from '../packages/domain/src/journey-steps/dated-steps'
import {
  destinationsWithReportBinding,
  resolveReportBinding,
} from '../packages/domain/src/journey-steps/report-slots'
import { resolveStepForDestination } from '../packages/domain/src/journey-steps/destination-overrides'
import { ALL_PROCEDURE_CHECKS, checkCountryKeys } from '../packages/domain/src/procedure-checks/registry'
import { DESTINATION_OVERRIDES, destinationKeysWhere } from '../packages/domain/src/destination-config'
import {
  EU_ENTRY_FAMILY,
  GENERAL_VACCINE_WAIT_DAYS,
  INFECTIOUS_TEST_DEPARTURE_WINDOWS,
  PARASITE_DEPARTURE_WINDOWS,
  CVI_DESTINATIONS,
  RABIES_ENTRY_WAIT_DAYS,
  generalVaccineEntryWaitDays,
  rabiesEntryWaitDays,
  validateEuEntryDate,
  validateImportPermitFiledDate,
  validateInfectiousDiseaseTestDate,
  validateParasiteDateForDestination,
} from '../packages/domain/src/journey-steps/date-rules'
import { TITER_MIN_DAYS_AFTER_VACCINE } from '../packages/domain/src/journey-steps/titer-validity'

const CHECKS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'packages',
  'domain',
  'src',
  'procedure-checks',
)

type Problem = {
  dest: string
  stepId: string
  ruleId: string
  kind:
    | 'missing'
    | 'cross-country'
    | 'unvalidated'
    | 'orphan-rule'
    | 'missing-pair'
    | 'own-calc'
    | 'no-blocker'
    | 'no-parasite-blocker'
    | 'unreachable-parasite-blocker'
    | 'no-wait-blocker'
    | 'no-titer-wait-decision'
    | 'no-save-block-decision'
    | 'permit-dispatch-hole'
    | 'dead-declaration'
    | 'notify-unregistered'
}

/**
 * 어느 카드도 지목하지 않아도 되는 룰 — **케이스 전체 조건**이라 특정 단계에 못 붙인다.
 * 이런 룰은 상단 caseAlert 로 뜨는 게 맞다.
 *
 * 3단계 검사를 넣은 이유: 중국 `cn.microchip-before-rabies` 가 어느 카드에도 안 붙어 있어
 * 대만·태국·베트남과 달리 **광견병 카드 배지 대신 상단 경고로 새고 있었다**(2026-07-19).
 * 룰은 정상 동작했기 때문에 기존 검사(1·2단계)도, behavior 스냅샷도 잡지 못했다 —
 * "경고가 뜨느냐"가 아니라 "어디에 뜨느냐"의 문제라서.
 */
const ORPHAN_RULE_OK: Record<string, string> = {
  // 마리 수 한도 — 케이스(보호자) 단위 조건이라 단계가 없다. 세 나라 모두 동일 처리.
  'cn.one-pet-per-guardian': '보호자 단위 조건 — 특정 단계 없음',
  'vn.max-2pets-per-guardian': '보호자 단위 조건 — 특정 단계 없음',
  'ph.max-3pets-per-shipment': '보호자 단위 조건 — 특정 단계 없음',
  'ma.max-5pets-non-commercial': '보호자 단위 조건 — 특정 단계 없음',
  // 견종 제한 — 동물 자체의 속성이라 단계가 없다.
  'cn.banned-breeds': '동물 속성 — 특정 단계 없음',
  'vn.banned-breeds': '동물 속성 — 특정 단계 없음',
  'ae.banned-breeds': '동물 속성 — 특정 단계 없음',
  'il.banned-breeds': '동물 속성 — 특정 단계 없음',
  'sg.banned-breeds': '동물 속성 — 특정 단계 없음',
  'au.banned-breeds': '동물 속성 — 특정 단계 없음(개 5종·늑대 교잡 4종 / 고양이 교잡 4종)',
  'nz.banned-breeds': '동물 속성 — 특정 단계 없음(Dog Control Act 1996 개 5종)',
  // 이스라엘 3마리+ 사전 Import License — 보호자 단위 조건이라 단계가 없다(운영자 전용 staff).
  'il.import-license-3plus-pets': '보호자 단위 조건 — 특정 단계 없음',
  // 아랍에미리트 개인당 연간 2마리 한도 — 보호자 단위 조건이라 단계가 없다.
  // (운영자 전용 audience: 'staff' 라 고객 화면엔 애초에 안 뜬다.)
  'ae.max-2pets-per-year': '보호자 단위 조건 — 특정 단계 없음',
}

/**
 * '입국 전 만료' 계열 — 백신 카드의 situational 안내가 같은 조건을 이미 말한다.
 * 배지로도 띄우면 중복이라 의도적으로 안 붙인다(scenario.ts ADVISORY_DEFERRED_CHECKS 참고).
 */
const ADVISORY_SUFFIXES = [
  '-not-expired-on-arrival',
  '-valid-on-departure',
  '-valid-until-on-entry',
  '-valid-until-on-departure',
]

/**
 * portal 표시에서 의도적으로 제외된 룰 — scenario.ts ADVISORY_DEFERRED_CHECKS 와 같은 목록.
 * 카드에 안 붙는 게 정상이라 3단계 대상이 아니다.
 * (같은 조건을 다른 카드의 situational 안내가 이미 말하고 있어 배지는 중복.)
 */
const PORTAL_DEFERRED: Record<string, string> = {
  'jp.entry-within-2years-of-titer': "'추가 검사' 카드 안내가 재검사를 가리킴",
  'jp.rabies-valid-until-on-departure': "'추가 백신' 카드가 담당",
}

/**
 * 신청일·출국일 '순서' 룰 — 두 날짜가 서로 다른 카드에 있어 한쪽에 붙이면 다른 쪽에서
 * 안 보인다. 케이스 전체 조건으로 보고 상단에 띄우는 게 맞다(태국·필리핀 동일 처리).
 */
const CROSS_CARD_ORDER_RULES = ['-not-after-departure']

/**
 * 날짜 입력칸이 있는데 validationIds 가 비어도 **정상인** 카드.
 *
 * 이 검사(2단계)를 넣은 이유 — 1단계는 "지목한 룰이 그 나라 것이냐"만 본다. 아무것도
 * 지목하지 않으면 조용히 통과했다. 실제로 대만·중국 수출검역 카드가 검증 0개로 방치돼
 * 있었고 린트가 못 잡았다(2026-07-19).
 *
 * 여기 적는 건 **"검증이 다른 카드에 있어서 이 카드엔 없는 게 맞다"**는 경우만.
 * 새 카드를 만들며 검증을 빠뜨린 걸 여기 추가해 넘어가지 말 것 — 그러면 이 가드가 무의미해진다.
 */
const UNVALIDATED_OK: Record<string, string> = {
  // 마이크로칩 삽입일의 순서 검증은 광견병 카드 쪽에 있다
  // (`{국가}.microchip-before-rabies` — 칩이 1차 접종보다 앞이어야 한다는 룰).
  // 칩 자체에는 단독으로 검증할 날짜 제약이 없다.
  microchip: '순서 검증은 광견병 카드(microchip-before-rabies)가 담당',
  // 중국은 항공권 날짜에 제한이 없다 — 채혈 후 대기 요건이 없어(EU 3개월·일본 180일과 다름)
  // 입국 시점에 백신·항체가 유효하기만 하면 된다. 그 유효성은 rabies/titer 카드가 본다.
  'flight-purchase': '중국은 항공권 날짜 제한 없음(대기 요건 부재) — 유효성은 백신·항체 카드가 담당',
  // 대만 수입허가 — 마감(120/20일) 주의는 항공권 카드가 표시한다. 신청일은 이미 지나간
  // 사실이라 어긋나도 못 고치고, 바꿀 수 있는 건 출국일뿐이라 조치 가능한 카드에 붙였다.
  // 신청일 칸 자체의 입력불가(출국 이후·20일 미만)는 validateImportPermitFiledDate 가 막는다.
  'taiwan:import-permit': '마감 주의는 항공권 카드가 표시(조치 가능한 칸이 거기) + 입력불가는 date-rules 담당',
  // (마이크로칩 인증 카드는 2026-07-29 에 칩 선행·회차 순서 주의가 붙어 면제가 필요 없어졌다.
  //  인증↔채혈 순서 주의는 항체 검사 카드, 6개월 하한 주의는 항공권 카드에 있다 — 조치가
  //  거기 있기 때문이고, 이 카드에도 자기 몫의 주의가 남아 있어 배선이 끊기지 않는다.)
  // 싱가포르 전용 절차 카드 — 완료일(≤오늘) 입력·첨부만. 날짜 순서 검증이 필요 없는 절차
  //   완료 추적용(강아지 라이선스·관부가세·국경검사 예약). 계류장 예약은 sg.quarantine-
  //   reservation-after-titer(채혈 이후) 룰이 있어 제외.
  'sg-dog-licence': '절차 완료일 추적용 — 날짜 순서 제약 없음',
  // 남아공 검역시설 예약 — 검역 시작일에 걸리는 제약이 '출국일보다 빠를 수 없다' 하나뿐이다
  //   (호주의 채혈 + 180일, 뉴질랜드의 채혈 + 3개월 같은 대기가 없다 — 항체 요건 자체가 없다).
  //   그 주의는 조치 가능한 칸이 있는 **운송 예약 카드**에 둔다(호주·뉴질랜드·싱가포르와 같은
  //   배치). 이 카드에는 짝이 되는 저장 거부(validateQuarantineStartNotBeforeDeparture)가 있다.
  'south_africa:za-quarantine-reservation':
    '순서 주의는 운송 예약 카드(za.quarantine-start-not-before-departure) + 입력불가는 validateQuarantineStartNotBeforeDeparture 담당',
  // 몰타 사전 통지 — **검증할 마감이 존재하지 않는다**(2026-08-01 확인). 다른 사전 통지
  //   4종(아일랜드 24h·노르웨이 48h·키프로스 48h·이스라엘 출국 2영업일)과 달리 몰타
  //   정부는 제출 마감을 공표하지 않는다. 법령 122건 전수·통지 포털 HTML(리드타임 제약
  //   없음)·EU 576/2013 art.34(2)로 확인했고, 널리 쓰이던 '3영업일'은 2015년 폐기 페이지의
  //   **관청 처리 소요**를 제출 마감으로 오독한 값이었다(경위는 date-rules.ts 삭제 주석).
  //   통지일은 '언제 했는지'를 기록하는 값일 뿐 순서·창 제약이 없어 검증 대상이 아니다.
  //   ⚠️ 이 예외는 **몰타 한정** — 다른 나라 사전 통지 카드는 전부 마감 검증이 있어야 한다.
  'malta:mt-advance-notice':
    '공표된 마감이 없어 검증할 날짜 제약 자체가 없음(다른 사전 통지 4종과 다른 지점) — 통지 누락은 reminders.ts 알림이 담당',
  // sg-gst-permit·sg-border-inspection 은 2026-07-25 검증 추가로 예외 목록에서 제거.
}

/**
 * 예외 키는 `<목적지>:<카드>` 를 먼저 보고, 없으면 카드 id 로 떨어진다.
 * 카드 id 만 쓰면 한 나라 사정으로 **모든 목적지**의 같은 카드가 함께 풀린다 —
 * 새 목적지가 조용히 무검증으로 들어오는 걸 막으려고 좁은 키를 우선한다.
 */
function unvalidatedReason(dest: string, stepId: string): string | undefined {
  return UNVALIDATED_OK[`${dest}:${stepId}`] ?? UNVALIDATED_OK[stepId]
}

const RULES = new Map(
  (ALL_PROCEDURE_CHECKS as Array<{ id: string; country: unknown }>).map((r) => [r.id, r]),
)

/** 그 목적지에 이 카드가 뜨는가 — destinations + excludeDestinations 만 본다(종·트립 무관). */
function appliesToDest(step: (typeof JOURNEY_STEP_CATALOG)[number], dest: string): boolean {
  const { destinations, excludeDestinations, roundOnlyDestinations } = step.applicability
  if (excludeDestinations?.includes(dest)) return false
  // ⚠️ `roundOnlyDestinations` 를 빠뜨리면 **파생으로 카드를 받는 목적지가 통째로 검사에서
  //   빠진다**(2026-07-22 발견). 광견병 항체 카드가 그 경로다 — 귀국용으로만 필요한 13개국은
  //   destinations 목록에 없고 roundOnlyDestinations(프로파일 rabiesTiterForReturnOnly 파생)로
  //   왕복 케이스에만 뜬다. 그래서 그 카드들이 **일본 룰(jp.*)을 그대로 물려받은 채**
  //   — 카자흐스탄·태국·멕시코·브라질 등 전부 — 린트를 통과하고 있었다.
  //   앱 판정(applicability.ts isStepApplicable)과 같은 조건을 봐야 한다. 새 파생 경로가
  //   생기면 여기도 함께 넓힐 것.
  return (
    destinations === 'all' ||
    destinations.includes(dest) ||
    (roundOnlyDestinations?.includes(dest) ?? false)
  )
}

function collect(dest: string): Problem[] {
  const out: Problem[] = []
  for (const step of JOURNEY_STEP_CATALOG) {
    if (!appliesToDest(step, dest)) continue
    const resolved = resolveStepForDestination(step, dest, null) as {
      validationIds?: string[]
      inputs?: Array<{ key: string; type?: string }>
      buttonComplete?: boolean
    }
    const ids = resolved.validationIds ?? []

    // 1단계 — 지목한 룰이 존재하고, 이 목적지에 적용되는가.
    for (const ruleId of ids) {
      const rule = RULES.get(ruleId)
      if (!rule) out.push({ dest, stepId: step.id, ruleId, kind: 'missing' })
      else if (!checkCountryKeys(rule.country as never).includes(dest))
        out.push({ dest, stepId: step.id, ruleId, kind: 'cross-country' })
    }

    // 2단계 — 날짜를 받는데 검증이 하나도 없는가(위 UNVALIDATED_OK 예외 제외).
    // 버튼 완료 카드는 날짜 입력칸 자체가 없고(완료 버튼이 오늘을 기록) 검증 없음이 의도라
    // 자동 통과(2026-07-26 귀국 절차 전환).
    // ⚠️ **resolved** 를 본다 — base 카탈로그의 step.buttonComplete 만 보면, 목적지 override 로
    //   버튼 완료가 된 카드(홍콩·말레이시아·인도네시아·아랍에미리트 수입 허가)를 놓쳐서
    //   '날짜칸을 받는데 검증이 없다'고 잘못 실패시킨다(2026-07-26 발견).
    const dateInputs = (resolved.inputs ?? []).filter((i) => i.type === 'date')
    if (
      dateInputs.length > 0 &&
      !resolved.buttonComplete &&
      ids.length === 0 &&
      !unvalidatedReason(dest, step.id)
    ) {
      out.push({
        dest,
        stepId: step.id,
        ruleId: dateInputs.map((i) => i.key).join(', '),
        kind: 'unvalidated',
      })
    }
  }
  return out
}

/**
 * 3단계 — 그 나라 룰인데 **어느 카드도 지목하지 않는** 것.
 *
 * 이러면 룰은 정상 동작하지만 경고가 카드 배지가 아니라 상단 caseAlert 로 뜬다. 같은 룰이
 * 다른 나라에선 카드에 붙어 있으면 나라마다 경고 위치가 달라진다(중국 사고).
 */
function orphanRules(appDests: string[]): Problem[] {
  const appSet = new Set(appDests)
  const referenced = new Set<string>()
  for (const dest of appDests) {
    for (const step of JOURNEY_STEP_CATALOG) {
      if (!appliesToDest(step, dest)) continue
      const r = resolveStepForDestination(step, dest, null) as { validationIds?: string[] }
      for (const id of r.validationIds ?? []) referenced.add(id)
    }
  }
  const out: Problem[] = []
  for (const rule of ALL_PROCEDURE_CHECKS as Array<{ id: string; country: unknown }>) {
    if (referenced.has(rule.id)) continue
    if (rule.id in ORPHAN_RULE_OK) continue
    if (ADVISORY_SUFFIXES.some((x) => rule.id.endsWith(x))) continue
    if (CROSS_CARD_ORDER_RULES.some((x) => rule.id.endsWith(x))) continue
    if (rule.id in PORTAL_DEFERRED) continue
    const countries = checkCountryKeys(rule.country as never).filter((c) => appSet.has(c))
    if (countries.length === 0) continue // 앱 미노출 목적지 전용 룰은 대상 아님
    out.push({ dest: countries.join(','), stepId: '(카드 없음)', ruleId: rule.id, kind: 'orphan-rule' })
  }
  return out
}

/**
 * 4단계 — **저장 거부가 걸리는데 짝이 되는 주의 룰이 없는** 목적지.
 *
 * 왜 필요한가: 입력불가(저장 거부)는 프로파일 선언에서 자동 파생되지만, 그 짝이 되는
 * procedure-check 주의 룰은 **사람이 손으로 만든다.** 그래서 한쪽만 생기는 일이 실제로
 * 벌어졌다 — 펫무브워크(운영자)는 저장을 막지 않고 절차검증만 보므로, 주의 룰이 없으면
 * **운영자 화면에서 그 위반이 아예 안 보이는 반쪽 상태**가 된다.
 *
 * 실제 사고(2026-07-21 발견): 모로코·우크라이나·멕시코·브라질 4개국에 광견병 체인 검증
 * 주의 룰이 없었다. 저장 거부(findRabiesChainBreak)는 1회 접종국이라 이미 걸려 있었는데도.
 * '베트남 골격 복제'가 프로파일·카드·서류까지만 가고 procedure-checks 파일은 구세대를
 * 그대로 둔 채 값만 패치했기 때문이다. 기존 1~3단계는 "있는 룰의 연결"만 보므로 못 잡았다.
 *
 * 프로파일 선언 → 필요한 룰 접미사 매핑(둘 다 파생이라 정적으로 검사 가능):
 *   rabies.doses === 1                    → findRabiesChainBreak 저장거부 → 체인 주의 룰
 *   rabies.entryWaitDaysAfterVaccine 선언 → validateRabiesEntryWait 저장거부 → 대기 주의 룰
 */
function missingPairRules(appDests: string[]): Problem[] {
  const ruleIds = new Set((ALL_PROCEDURE_CHECKS as Array<{ id: string }>).map((r) => r.id))
  const out: Problem[] = []
  for (const dest of appDests) {
    const rabies = DESTINATION_OVERRIDES[dest]?.rabies
    if (!rabies) continue
    const has = (suffix: string) => [...ruleIds].some((id) => id.endsWith(suffix))
    // 룰 id 는 나라 접두사가 제각각(kh/mn/ma…)이라 접미사로 본다. 단 그 나라 룰이어야 하므로
    // country 로 한 번 더 거른다.
    const ownRules = (ALL_PROCEDURE_CHECKS as Array<{ id: string; country: unknown }>).filter((r) =>
      checkCountryKeys(r.country as never).includes(dest),
    )
    const ownHas = (suffix: string) => ownRules.some((r) => r.id.endsWith(suffix))
    void has

    if (rabies.doses === 1 && !ownHas('.rabies-booster-within-prime-validity')) {
      out.push({
        dest,
        stepId: '(프로파일 rabies.doses === 1)',
        ruleId: `${dest}: *.rabies-booster-within-prime-validity`,
        kind: 'missing-pair',
      })
    }
    if (rabies.entryWaitDaysAfterVaccine && !ownRules.some((r) => /\.rabies-min-\d+days-before-departure$/.test(r.id))) {
      out.push({
        dest,
        stepId: `(프로파일 entryWaitDaysAfterVaccine: ${rabies.entryWaitDaysAfterVaccine})`,
        ruleId: `${dest}: *.rabies-min-<N>days-before-departure`,
        kind: 'missing-pair',
      })
    }
  }
  return out
}

/**
 * 5단계 — **저장 거부와 주의가 서로 다른 계산을 하는** 목적지.
 *
 * 대기일 판정은 도메인 함수 하나(violatesRabiesEntryWait)로 통일돼 있다. 그런데 주의 룰이
 * 그 헬퍼를 안 쓰고 자체 계산(daysBetween + rabies[0])을 하면 **두 층의 기준이 갈린다.**
 *
 * 실제 사고(2026-07-21 발견): mx.rabies-min-30days-before-departure 가 가장 이른 접종을
 * 기준으로 삼아 ①만료 후 재접종 케이스를 통째로 놓치고(1차부터 세어 '통과') ②프로파일
 * 파생 저장 거부와 계산이 어긋났다.
 *
 * 검사 방법: entryWaitDaysAfterVaccine 를 선언한 목적지의 procedure-checks 파일이
 * violatesRabiesEntryWait 를 import 하는지 (정적 텍스트 검사).
 */
function ownCalcRules(appDests: string[]): Problem[] {
  const out: Problem[] = []
  const seen = new Set<string>()
  for (const dest of appDests) {
    if (!DESTINATION_OVERRIDES[dest]?.rabies?.entryWaitDaysAfterVaccine) continue
    const rule = (ALL_PROCEDURE_CHECKS as Array<{ id: string; country: unknown }>).find(
      (r) =>
        /\.rabies-min-\d+days-before-departure$/.test(r.id) &&
        checkCountryKeys(r.country as never).includes(dest),
    )
    if (!rule) continue // 4단계가 잡는다
    const cc = rule.id.split('.')[0]
    if (seen.has(cc)) continue
    seen.add(cc)
    const file = path.join(CHECKS_DIR, `${cc}.ts`)
    if (!fs.existsSync(file)) continue
    const src = fs.readFileSync(file, 'utf8')
    if (!src.includes('violatesRabiesEntryWait')) {
      out.push({
        dest,
        stepId: `(procedure-checks/${cc}.ts)`,
        ruleId: rule.id,
        kind: 'own-calc',
      })
    }
  }
  return out
}

/**
 * 6단계 — **주의는 뜨는데 저장 거부가 없는** 목적지 (4단계의 정반대 방향).
 *
 * 왜 필요한가: 4단계는 '저장 거부는 있는데 주의 룰이 없다'를 잡는다. 그런데 실제로는
 * 반대도 벌어졌다 — 주의 룰(`<cc>.departure-min-3months-after-titer`)은 손으로 만들어 뒀는데
 * 저장 거부 함수가 **나라 이름 하드코딩**이라 그 나라를 안 보는 경우다.
 *
 * 실제 사고(2026-07-22 발견): 우크라이나가 채혈 후 3개월 대기를 프로파일에 선언하고 주의 룰도
 * 갖췄는데, 저장 거부(validateEuEntryDate)가 EU 목록만 보고 있어 **채혈 2개월 뒤 입국일도
 * 그냥 저장됐다.** 일본·대만·EU 8개국은 이름이 목록에 있어 정상이었고, 새로 올린 나라만 샜다.
 * 1~5단계는 '룰끼리의 연결'만 보므로 못 잡았다.
 *
 * 검사 방법: 채혈 후 대기 주의 룰을 가진 앱 목적지가 저장 거부 대상(EU 패밀리 ∪ 프로파일
 * 선언 ∪ 전용 함수 보유국)에 들어 있는지. 전용 함수는 나라별 분기가 얽혀 있어 명단으로 둔다.
 */
const OWN_ENTRY_BLOCKER_DESTS = new Set(['japan', 'taiwan'])

/**
 * 입국 티터 요건인데 **규정상 채혈 후 대기가 없는** 목적지 — 사유와 함께 명시 등록.
 *
 * 왜 필요한가: 6단계 두 번째 검사(아래)는 "입국 티터면 대기 차단이든 '대기 없음' 선언이든
 * 둘 중 하나는 반드시 있어야"를 강제한다. 하와이가 이 구멍으로 샜다 — 대기 주의가
 * `hi.favn-sample-...` 이름이라 `*-after-titer` 패턴에 안 걸렸고, 프로파일 entryWaitAfterTiter 도
 * 선언 안 해 blocked 에도 없어서 **조용히 통과**했다(2026-07-25). 이름 규칙에 의존하지 않고
 * 티터 요건 자체를 기준으로 삼아, 대기가 없는 나라는 여기에 근거를 남기게 한다(silent default 금지).
 */
const TITER_NO_ENTRY_WAIT_KNOWN: Record<string, string> = {
  indonesia: '1차 출처에 채혈 후 대기 일수 규정 없음(id.ts 헤더)',
  morocco: '채혈 후 대기 없음 — 접종 후 21일만(ma.ts rnatt 룰)',
  // china·israel 은 blocked(EU_ENTRY_FAMILY)/전용 처리로 이미 6단계 대상 밖이라 여기 불필요.
}

/**
 * 6-b단계 — **기생충 창 주의는 있는데 저장 거부가 없는** 목적지.
 *
 * 왜 필요한가: 기생충(외부·내부) 처치 창은 date-rules 의 validateParasiteDateForDestination
 * dispatch 로 저장 거부한다. 그런데 저장 거부가 목적지별로 손수 배선되던 시절, 새 목적지는
 * 주의 룰·카드만 자동으로 붙고 저장 거부는 누락됐다 — 하와이(2026-07-25)·터키·멕시코·UAE·
 * 브라질이 그 상태였다(주의만·저장은 됨). 이름 규칙이 아니라 '기생충 창 룰 존재' 자체를
 * 기준으로, dispatch 커버리지(PARASITE_DEPARTURE_WINDOWS ∪ 싱가포르 ∪ 특수 앵커 나라)에
 * 들어 있는지 검사한다. 새 목적지는 PARASITE_DEPARTURE_WINDOWS 한 줄이면 자동 커버·통과.
 */
const PARASITE_BLOCK_COVERED = new Set<string>([
  ...Object.keys(PARASITE_DEPARTURE_WINDOWS), // 출국일 기준
  ...CVI_DESTINATIONS, // 한국 수출 검역증 발급일 기준
  'singapore', // 2~7일 창(validateSgParasiteWindow, dispatch 내 분기)
  'philippines', // 수입허가 신청일 앵커(validatePhInternalParasiteWindow, client 전용 분기)
  // EU 촌충 5국 — 입국일 앵커(validateEchinococcusWindow, client 전용 분기).
  'uk',
  'ireland',
  'malta',
  'norway',
  'finland',
])

function parasiteWindowWithoutBlocker(appDests: string[]): Problem[] {
  const out: Problem[] = []
  for (const dest of appDests) {
    if (PARASITE_BLOCK_COVERED.has(dest)) continue
    const rule = (ALL_PROCEDURE_CHECKS as Array<{ id: string; country: unknown }>).find(
      (r) =>
        // 심장사상충도 같은 창(PARASITE_DEPARTURE_WINDOWS)을 쓰는데 패턴에서 빠져 있어
        //   괌 카드가 차단 없이 통과했다(2026-07-27). 같은 계열이라 함께 본다.
        /(external|internal)-parasite|heartworm|tick-treatment|tapeworm|echino/i.test(r.id) &&
        checkCountryKeys(r.country as never).includes(dest),
    )
    if (!rule) continue
    out.push({
      dest,
      stepId: '(기생충 처치 창)',
      ruleId: rule.id,
      kind: 'no-parasite-blocker',
    })
  }
  return out
}

/**
 * **선언한 차단이 실제로 도는가** (도달성 검사, 2026-07-28 신설).
 *
 * 왜 필요한가: 위의 검사들은 전부 **"결정을 등록했는가"** 만 본다 — 텍스트가 있으면 통과다.
 * 뉴질랜드 내부 기생충이 정확히 이 틈으로 샜다:
 *   · PARASITE_DEPARTURE_WINDOWS.new_zealand = { maxGap: 30, ... }  ← 창 선언 O
 *   · DATE_SAVE_BLOCK_DECISIONS['new_zealand:internal-parasite'] = '차단: …'  ← 등록 O
 *   · 그런데 matchesDestinationKey('new_zealand', 'new_zealand') === false
 *     (키워드는 ['뉴질랜드','new zealand','nz'] 라 **밑줄 키가 자기 자신과 안 맞았다**)
 *   → dispatch 가 매칭에 실패해 null 을 돌려주고, 40일 전 처치일이 그냥 저장됐다.
 * 등록 문구는 참인데 동작은 거짓 — 어느 lint 도 못 잡았다. 그래서 여기서는 **함수를 실제로
 * 호출한다**: 창 밖 날짜를 넣어 보고 null 이 나오면 실패시킨다.
 *
 * 키 형태와 키워드 형태를 **둘 다** 넣어 본다. case.data 의 destination 값은 한글('뉴질랜드')로
 * 저장돼 있기도 하고 코드에서는 키('new_zealand')로 넘기기도 해서, 한쪽만 매칭돼도 반쪽이다.
 *
 * ⚠️ 새 '선언 → 차단' 계열을 만들면 여기 REACHABILITY_PROBES 에 한 줄 추가할 것. 선언 맵만
 *   늘리고 probe 를 안 붙이면 다시 같은 사각지대가 생긴다.
 */
const DEPARTURE = '2026-06-01'

/**
 * 계열별 도달성 probe. `violating(form)` 은 **반드시 거부돼야 하는 입력**을 그 destination
 * 형태로 넣어 보고 거부 문구를 돌려준다 — null 이면 차단이 안 도는 것이다.
 */
const REACHABILITY_PROBES: Array<{
  label: string
  /** 선언된 목적지 키 → 그 목적지에서 시험할 항목들(항목명, 위반 입력 판정) */
  entries: () => Array<{ key: string; item: string; violating: (form: string) => string | null }>
}> = [
  {
    label: 'CVI 발급 전 기생충 처치',
    entries: () => CVI_DESTINATIONS.flatMap(key => (['internal', 'external'] as const).map(kind => ({
      key, item: kind,
      violating: (form: string) => validateParasiteDateForDestination(addDays(DEPARTURE, -16), {
        destinationKey: form, kind, departureDate: '', cviDate: DEPARTURE,
      }),
    }))),
  },
  {
    label: '기생충 처치 창',
    entries: () =>
      Object.entries(PARASITE_DEPARTURE_WINDOWS).flatMap(([key, w]) =>
        w.kinds.map((kind) => ({
          key,
          item: `${kind === 'internal' ? '내부' : '외부'} 기생충`,
          // 창 밖 = 출국일에서 maxGap 보다 훨씬 이른 날.
          violating: (form: string) =>
            validateParasiteDateForDestination(addDays(DEPARTURE, -(w.maxGap + 10)), {
              destinationKey: form,
              kind,
              departureDate: DEPARTURE,
            }),
        })),
      ),
  },
  {
    label: '전염병 검사 창',
    entries: () =>
      // 값이 { maxGap, windowLabel } 로 바뀌었다(2026-07-30 — 남아공만 판정값과 표기가 다르다).
      //   ⚠️ 예전처럼 값을 숫자로 쓰면 `-(obj + 10)` 이 NaN 이 돼 Invalid time value 로 죽는다.
      Object.entries(INFECTIOUS_TEST_DEPARTURE_WINDOWS).map(([key, w]) => ({
        key,
        item: '전염병 검사',
        violating: (form: string) =>
          validateInfectiousDiseaseTestDate(addDays(DEPARTURE, -(w.maxGap + 10)), DEPARTURE, form),
      })),
  },
  {
    label: '광견병 접종 후 입국 대기',
    entries: () =>
      Object.entries(RABIES_ENTRY_WAIT_DAYS).map(([key, days]) => ({
        key,
        item: `접종 후 ${days}일`,
        // 해석기가 선언값을 못 찾으면(0) 차단 계산 자체가 0일이 되어 아무것도 안 막는다.
        violating: (form: string) => (rabiesEntryWaitDays(form) === days ? '차단됨' : null),
      })),
  },
  {
    label: '종합백신 접종 후 입국 대기',
    entries: () =>
      Object.entries(GENERAL_VACCINE_WAIT_DAYS).map(([key, days]) => ({
        key,
        item: `접종 후 ${days}일`,
        violating: (form: string) => (generalVaccineEntryWaitDays(form) === days ? '차단됨' : null),
      })),
  },
  {
    label: '채혈 후 입국 대기',
    entries: () =>
      destinationKeysWhere((o) => {
        const w = o.titer?.entryWaitAfterTiter
        return typeof w?.months === 'number' || typeof w?.days === 'number'
      })
        .filter((key) => !TITER_WAIT_OWN_FUNCTION[key])
        .map((key) => {
          const w = DESTINATION_OVERRIDES[key]!.titer!.entryWaitAfterTiter!
          const wait = typeof w.months === 'number' ? `${w.months}개월` : `${w.days}일`
          return {
            key,
            item: `채혈 후 ${wait}`,
            // 채혈 바로 다음 날 입국 — 어떤 대기 요건에도 걸린다.
            violating: (form: string) =>
              validateEuEntryDate(DEPARTURE, {
                destination: form,
                departureDate: DEPARTURE,
                data: {
                  rabies_titer_records: [
                    { date: addDays(DEPARTURE, -1), received_date: addDays(DEPARTURE, -1) },
                  ],
                },
              }),
          }
        }),
  },
]

/** 채혈 후 대기를 **전용 함수**가 판정하는 목적지 — validateEuEntryDate 는 일부러 비켜 간다. */
const TITER_WAIT_OWN_FUNCTION: Record<string, string> = {
  taiwan: '180일~2년 창 + 격리 분기를 validateTwEntryDate 가 함께 판정(이중 계산 금지)',
}

function declaredBlockerUnreachable(): Problem[] {
  const out: Problem[] = []
  for (const probe of REACHABILITY_PROBES) {
    for (const { key, item, violating } of probe.entries()) {
      const forms = [key, ...(DESTINATION_OVERRIDES[key]?.keywords ?? [])]
      const dead = forms.filter((form) => violating(form) === null)
      if (dead.length === 0) continue
      out.push({
        dest: key,
        stepId: `(${probe.label} — ${item})`,
        ruleId: dead.join(', '),
        kind: 'unreachable-parasite-blocker',
      })
    }
  }
  return out
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * **대기 주의 룰 ↔ 저장 거부 짝 검사** (2026-07-27 신설).
 *
 * 왜 필요한가: 주의 룰은 procedure-checks/<국가>.ts 에 자유롭게 쓸 수 있는데, **저장 거부는
 * 프로파일 선언(파생 목록)에 등록해야** 걸린다. 한쪽만 하면 조용히 반쪽이 된다 —
 * "주의는 뜨는데 입력은 그대로 저장됨". 괌 하나에서만 같은 형태를 네 번 만났다:
 *   · gu.rnatt-after-rabies-10days      ← titer.minDaysAfterVaccine 미선언
 *   · gu.general-vaccine-10days-…       ← generalVaccineWaitDays 미선언
 *   · gu.kennel-cough-10days-…          ← 〃 (같은 선언이 둘을 함께 덮는다)
 *   · gu.heartworm-within-14days        ← 기생충 창 게이트 누락(위 parasite 검사가 커버)
 *
 * 기존 titerWaitWithoutBlocker 는 **채혈 후 입국 대기**(entryWaitAfterTiter)만 본다 —
 * 여기서 보는 건 **접종 후 채혈 대기**·**접종 후 출국 대기**로 계열이 다르다.
 */
const WAIT_RULE_BLOCK_SOURCES: Array<{
  test: RegExp
  what: string
  blocked: (dest: string) => boolean
  fix: string
}> = [
  {
    // 접종 → 채혈 최소 간격 (EU 30일·싱가포르 28일·괌 10일 …)
    test: /\.(titer|rnatt)-min-\d+days-after-vaccine$|\.rnatt-after-rabies-\d+days$/,
    what: '접종 후 채혈 대기',
    blocked: (d) => EU_ENTRY_FAMILY.includes(d) || TITER_MIN_DAYS_AFTER_VACCINE[d] !== undefined,
    fix: '프로파일 titer.minDaysAfterVaccine 선언(TITER_MIN_DAYS_AFTER_VACCINE 파생)',
  },
  {
    // 종합백신·켄넬코프 접종 → 출국 대기 (한 선언이 둘을 함께 덮는다)
    test: /\.(general-vaccine|kennel-cough)-\d+days-before-(arrival|departure)$/,
    what: '종합백신·켄넬코프 출국 대기',
    blocked: (d) => GENERAL_VACCINE_WAIT_DAYS[d] !== undefined || WAIT_OWN_BLOCKER_DESTS.has(d),
    fix: '프로파일 generalVaccineWaitDays 선언(GENERAL_VACCINE_WAIT_DAYS 파생)',
  },
  {
    // 광견병 접종 → 출국 대기. ⚠️ 하와이 룰(hi.rabies-latest-31days-before-arrival)처럼
    //   `latest-` 가 낀 이름도 잡는다 — 예전 정규식은 이걸 못 잡아 하와이 짝 없음이 조용히
    //   통과했다(2026-08-01 발견·보완).
    test: /\.rabies-min-\d+days-before-departure$|\.rabies-(?:latest-)?\d+days-before-arrival$/,
    what: '광견병 출국 대기',
    blocked: (d) => RABIES_ENTRY_WAIT_DAYS[d] !== undefined || WAIT_OWN_BLOCKER_DESTS.has(d),
    fix: '프로파일 rabies.entryWaitDaysAfterVaccine 선언(RABIES_ENTRY_WAIT_DAYS 파생)',
  },
]

/**
 * 전용 판정 함수로 차단하는 목적지 — 파생 목록에 없어도 정상. 이유와 함께 등록할 것.
 * ⚠️ 등록 = 그 나라의 **대기 계열 전부**(광견병·종합백신·켄넬코프)를 전용 함수가 차단한다는
 *   뜻이다 — 한 계열만 전용이고 다른 계열은 구멍이면 여기 넣지 말고 프로파일로 풀 것.
 */
const WAIT_OWN_BLOCKER_DESTS = new Set<string>([
  // 홍콩 — 상한(1년)까지 봐야 해서 violatesHkRabiesDoseWindow /
  //   violatesHkGeneralVaccineDoseWindow 전용 분기를 쓴다.
  'hongkong',
  // 태국 — validateThEntryDate 가 광견병·종합백신 21일 대기를 함께 차단한다(date-rules.ts,
  //   유효 부스터 면제 포함). 구 backlog 는 "차단이 없다"고 적혀 있었지만 실제로는 차단 중이었다
  //   (2026-08-01 확인 — stale 기록 정리).
  'thailand',
  // 하와이 — validateHiEntryDate 전용 함수(최근 접종 + 31일, FAVN 입력 시 판정 안 함·부스터
  //   면제 없음이라 프로파일 파생 경로와 판정이 갈려 전용으로 둔다, 2026-08-01).
  'hawaii',
])

/**
 * 이미 존재하던 구멍 — **사용자 확인 대기**. 검사를 새로 만들면서 드러난 것들이라 무단으로
 * live 목적지 동작을 바꾸지 않고 여기 적어 둔다. 실패 대신 경고로 뜨고, 결정되면 지운다.
 * ⛔ 새 목적지를 여기 넣어 통과시키지 말 것 — 새로 만드는 건 처음부터 짝을 맞춰야 한다.
 */
/** 경고로 출력할 확인 대기 항목 — main 에서 읽는다. */
const waitBacklog = new Map<string, string>()

const WAIT_BLOCKER_BACKLOG: Record<string, string> = {
  // 태국 항목 2건은 2026-08-01 제거 — validateThEntryDate 가 광견병·종합백신 21일을 실제로
  // 차단하고 있었다(구 기록이 stale). WAIT_OWN_BLOCKER_DESTS 의 thailand 등록으로 대체.
}

function waitRuleWithoutBlocker(appDests: string[]): Problem[] {
  const out: Problem[] = []
  for (const dest of appDests) {
    for (const src of WAIT_RULE_BLOCK_SOURCES) {
      if (src.blocked(dest)) continue
      const rule = (ALL_PROCEDURE_CHECKS as Array<{ id: string; country: unknown }>).find(
        (r) => src.test.test(r.id) && checkCountryKeys(r.country as never).includes(dest),
      )
      if (!rule) continue
      if (WAIT_BLOCKER_BACKLOG[`${dest}:${src.what}`]) {
        waitBacklog.set(`${dest} — ${src.what}`, WAIT_BLOCKER_BACKLOG[`${dest}:${src.what}`])
        continue
      }
      out.push({ dest, stepId: `(${src.what})`, ruleId: `${rule.id} — ${src.fix}`, kind: 'no-wait-blocker' })
    }
  }
  return out
}

function titerWaitWithoutBlocker(appDests: string[]): Problem[] {
  const out: Problem[] = []
  const blocked = new Set<string>([
    ...EU_ENTRY_FAMILY,
    ...destinationKeysWhere((o) => typeof o.titer?.entryWaitAfterTiter?.months === 'number'),
    // 일수 기반(싱가포르 90일·하와이 30일) — validateEuEntryDate 의 TITER_ENTRY_WAIT_DAYS 로 하드
    //   차단됨. 대만(days:180)은 OWN_ENTRY_BLOCKER_DESTS(전용 함수)로 별도 커버.
    ...destinationKeysWhere((o) => typeof o.titer?.entryWaitAfterTiter?.days === 'number'),
    ...OWN_ENTRY_BLOCKER_DESTS,
  ])
  for (const dest of appDests) {
    if (blocked.has(dest)) continue
    const rule = (ALL_PROCEDURE_CHECKS as Array<{ id: string; country: unknown }>).find(
      (r) =>
        /\.departure-min-.+-after-titer$/.test(r.id) &&
        checkCountryKeys(r.country as never).includes(dest),
    )
    if (!rule) continue
    out.push({
      dest,
      stepId: '(채혈 후 대기)',
      ruleId: rule.id,
      kind: 'no-blocker',
    })
  }
  // 두 번째 검사 — 이름 규칙(*-after-titer)에 의존하지 않고 **티터 요건 자체**를 기준으로.
  //   입국 티터(titer.need==='entry')인데 대기 차단(blocked)도 없고 '대기 없음' 명시
  //   (TITER_NO_ENTRY_WAIT_KNOWN)도 없으면 실패 — 하와이형 누락을 원천 차단한다.
  for (const dest of appDests) {
    if (DESTINATION_OVERRIDES[dest]?.titer?.need !== 'entry') continue
    if (blocked.has(dest)) continue
    if (dest in TITER_NO_ENTRY_WAIT_KNOWN) continue
    out.push({
      dest,
      stepId: '(입국 티터 — 채혈 후 대기 결정)',
      ruleId: '—',
      kind: 'no-titer-wait-decision',
    })
  }
  return out
}

/**
 * 7단계 — **선언만 하고 아무도 안 읽는** 프로파일 필드.
 *
 * 왜 필요한가: 프로파일 선언은 "규정을 적어 두면 동작이 따라온다"는 약속인데, 소비처를
 * 배선하지 않으면 **적어 뒀다는 사실이 오히려 안전하다는 착각**을 만든다. 6단계가 잡은
 * 우크라이나가 정확히 그 상태였다 — `entryWaitAfterTiter: { months: 3 }` 이 프로파일에
 * 있었지만 그 필드를 읽는 코드가 저장소 어디에도 없었다.
 *
 * 검사 방법: 앱 노출 목적지가 **실제로 선언한** 프로파일 필드 이름이 destination-config.ts
 * 바깥 소스에서 한 번이라도 등장하는지(정적 텍스트). 아무도 안 쓰면 죽은 선언이다.
 *
 * ⚠️ 앱 미노출 목적지의 선언은 보지 않는다 — Phase 1-b 로 미리 적어 둔 값들이라 소비처가
 *   아직 없는 게 정상이다(destination-config 상단 주석). 앱에 올리는 순간 검사 대상이 된다.
 */
/**
 * 이미 알고 있는 죽은 선언 — **동작 자체는 다른 곳에 하드코딩돼 있는** 것들.
 *
 * 우크라이나(동작이 어디에도 없었다)와는 등급이 다르다. 여기 있는 건 "규정은 지켜지는데
 * 프로파일 선언이 아직 진실 출처가 아닌" 상태다(Phase 1-b 잔여). 그래서 실패가 아니라
 * **매 실행마다 목록으로 보여주고 넘어간다** — 파생으로 교체할 때 지우면 된다.
 *
 * ⚠️ 새로 만든 선언을 여기 적어 넘기지 말 것. 값은 '지금 그 동작이 어디 있는지'여야 하고,
 *   적을 곳이 없다면 그건 우크라이나와 같은 진짜 구멍이다.
 */
const DEAD_DECLARATION_KNOWN: Record<string, string> = {
  hardDeadlineHours: '아일랜드 24시간은 validateIeAdvanceNoticeDate 에 1일로 하드코딩',
  doseIntervalDays: "중국 30일 'soft' 는 cn.ts 룰 문구·카드 안내가 담당(하드 차단 없음)",
  applyDeadlineDays: '마감 동작은 카드 deadline(destination-overrides)·procedure-check 룰·알림이 담당 (괌 30=gu.import-permit-30days-before-arrival, 대만 20=tw.import-permit-20days-before-entry)',
  docName: '서류명은 required-docs.ts 가 자체 목록으로 들고 있다',
  quarantineDays: '베트남 14일은 도착 검역 카드 문구에 직접 쓰여 있다',
}

const PROFILE_FIELD_SCAN_DIRS = [
  path.join(CHECKS_DIR, '..'), // packages/domain/src
  path.join(CHECKS_DIR, '..', '..', '..', '..', 'apps'),
  // 고객 화면·저장 코드 — apps/portal 에서 옮겨 왔다(앱과 홈페이지가 같이 쓴다).
  path.join(CHECKS_DIR, '..', '..', '..', '..', 'packages', 'screens'),
]

function collectSource(dir: string, acc: string[]): void {
  if (!fs.existsSync(dir)) return
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.next' || e.name.startsWith('.next-')) continue
      collectSource(p, acc)
    } else if (/\.(ts|tsx)$/.test(e.name) && e.name !== 'destination-config.ts') {
      acc.push(fs.readFileSync(p, 'utf8'))
    }
  }
}

function deadDeclarations(appDests: string[]): Problem[] {
  const sources: string[] = []
  for (const d of PROFILE_FIELD_SCAN_DIRS) collectSource(d, sources)
  const consumed = (field: string) => sources.some((s) => s.includes(field))

  // 앱 목적지가 선언한 프로파일 필드 이름을 전부 모은다(중첩 객체 1단계까지).
  const declared = new Map<string, string>() // field → 선언한 목적지(첫 번째)
  for (const dest of appDests) {
    const o = DESTINATION_OVERRIDES[dest] as Record<string, unknown> | undefined
    if (!o) continue
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        for (const nk of Object.keys(v as Record<string, unknown>)) {
          if (!declared.has(nk)) declared.set(nk, dest)
        }
      }
    }
  }

  const out: Problem[] = []
  for (const [field, dest] of declared) {
    if (consumed(field)) continue
    if (field in DEAD_DECLARATION_KNOWN) {
      knownDead.set(field, `${dest} — ${DEAD_DECLARATION_KNOWN[field]}`)
      continue
    }
    out.push({
      dest,
      stepId: '(프로파일 선언)',
      ruleId: field,
      kind: 'dead-declaration',
    })
  }
  return out
}

/** 7단계에서 걸렀지만 실패시키지 않은 것 — main 에서 목록으로 보여준다. */
const knownDead = new Map<string, string>()

function describe(p: Problem): string {
  if (p.kind === 'missing') return '존재하지 않는 룰'
  if (p.kind === 'no-blocker')
    return '주의 룰은 있는데 **저장 거부가 이 목적지를 보지 않는다** — 규정 위반 날짜가 그냥 저장된다(우크라이나 2026-07-22 사고와 동일)'
  if (p.kind === 'no-parasite-blocker')
    return "기생충 처치 창 주의는 있는데 **저장 거부가 없다** — 창 밖 처치일이 그냥 저장된다(하와이·터키·멕시코·UAE·브라질 2026-07-25 사고). date-rules 의 PARASITE_DEPARTURE_WINDOWS 에 창을 선언하거나(출국일 앵커) dispatch·PARASITE_BLOCK_COVERED 에 특수 앵커 분기를 추가할 것"
  if (p.kind === 'unreachable-parasite-blocker')
    return "창은 선언됐는데 **저장 거부 함수가 실제로는 안 돈다** — 창 밖 날짜를 넣어 봤더니 통과했다(뉴질랜드 2026-07-28: 밑줄 키 new_zealand 가 자기 자신과 매칭 실패). 위 ruleId 는 매칭에 실패한 destination 값 형태다. matchesDestinationKey / dispatch 분기를 고칠 것"
  if (p.kind === 'no-wait-blocker')
    return '대기 주의 룰은 있는데 **저장 거부가 없다** — 주의는 뜨는데 입력은 그대로 저장된다(괌 2026-07-27 에서 같은 형태를 네 번 발견). 위 fix 대로 프로파일에 선언하거나, 전용 판정 함수로 막는다면 WAIT_OWN_BLOCKER_DESTS 에 이유와 함께 등록할 것'
  if (p.kind === 'no-save-block-decision')
    return "날짜 입력칸이 있는데 **저장 차단 결정이 등록되지 않았다** — DATE_SAVE_BLOCK_DECISIONS 에 '차단: <어느 함수가>' 또는 '주의만: <근거>' 로 등록할 것(하와이 입국 신청 2026-07-26 사고 재발 방지). 불가능한 날짜 조합이면 차단을 먼저 만들 것"
  if (p.kind === 'permit-dispatch-hole')
    return "수입 허가 신청일 칸이 있는데 **validateImportPermitFiledDate dispatch 에 미등록** — '차단' 결정(범용 키)이 주장만 하고 실제로는 아무것도 안 막는다(괌 2026-08-01). date-rules 의 switch 에 목적지 분기를 추가하거나, 정당한 예외면 목적지별 '주의만:' 결정을 등록할 것"
  if (p.kind === 'no-titer-wait-decision')
    return "입국 티터 요건인데 **채혈 후 대기 차단도, '대기 없음' 명시도 없다** — 30일 안쪽 입국일이 그냥 저장된다(하와이 2026-07-25 사고). 대기가 있으면 프로파일 titer.entryWaitAfterTiter 를 선언하고, 없으면 TITER_NO_ENTRY_WAIT_KNOWN 에 근거와 함께 등록할 것"
  if (p.kind === 'notify-unregistered')
    return '수입 허가 마감 알림·발급 푸시가 걸려 있는데 IMPORT_PERMIT_NOTIFY_OK 에 등록되지 않았다 — 이 나라에 실제 신청 마감이 있는지 확인하고 사유와 함께 등록하거나, 마감이 없으면 알림/푸시를 제거할 것(말레이시아 사고)'
  if (p.kind === 'dead-declaration')
    return `프로파일에 선언했는데 **읽는 코드가 없다** — 규정을 적어 뒀지만 아무 동작도 하지 않는다`
  if (p.kind === 'missing-pair')
    return '저장 거부는 프로파일에서 파생돼 이미 걸리는데 **짝이 되는 주의 룰이 없다** — 운영자(펫무브워크) 화면에서 이 위반이 안 보인다'
  if (p.kind === 'own-calc')
    return '대기일 주의 룰이 violatesRabiesEntryWait 를 쓰지 않는다 — 저장 거부와 계산이 갈린다(만료 후 재접종을 놓침)'
  if (p.kind === 'unvalidated')
    return `날짜칸(${p.ruleId})을 받는데 검증이 하나도 없음 — 말이 안 되는 날짜가 그냥 저장됨`
  if (p.kind === 'orphan-rule')
    return `${p.ruleId} — 어느 카드도 지목하지 않음. 경고가 카드 배지 대신 상단으로 샌다`
  return `이 목적지에 적용되지 않는 룰 → ${p.dest} 케이스에선 검증이 실행되지 않음`
}

/**
 * 8단계 — **신청 마감 알림·발급 푸시가 걸린 목적지가 명시 등록됐는가.**
 *
 * 왜 필요한가(2026-07-23 사용자 요청 "여행지 추가 시 사전에 확인"): 수입 허가 마감 알림
 * (reminders.ts)과 발급 완료 푸시(milestone-pushes.ts)는 목적지 키가 **손으로 하드코딩**돼
 * 있다. 새 나라를 태국 복제로 만들면 그 알림/푸시가 딸려오는데, **그 나라에 실제로 신청
 * 마감이 있는지는 확인되지 않은 채** 알림이 나간다.
 *
 * 실제 사고: 말레이시아·인도네시아가 태국 복제로 '출국 7영업일 전까지 신청' 알림을 물려받아,
 * MAQIS 는 신청 마감이 없는데도 없는 기한을 안내하고 있었다(2026-07-23 발견·제거).
 *
 * 검사 방법: 두 파일을 텍스트로 읽어 import-permit 관련 목적지 키를 뽑고, **아래 명시
 * 등록(IMPORT_PERMIT_NOTIFY_OK)에 없는 앱 목적지**를 실패시킨다. 새로 넣으려면 그 나라의
 * 마감 근거를 확인하고 사유와 함께 등록해야 한다 — 복제로 조용히 새는 걸 막는 문지기.
 */
const IMPORT_PERMIT_NOTIFY_OK: Record<string, string> = {
  thailand: 'DLD — 출국 7영업일 전 신청 마감(확인됨)',
  philippines: 'BAI SPSIC — 신청 마감 관행 있음',
  taiwan: 'APHIA — 도착 20일 전 마감(輸入至少20日前, 문답집 1150310 확인. 구 120일은 격리 면제 경로라 2026-08-04 알림에서 제거)',
  guam: 'DOAG — 도착 30일 전 서류 제출 마감(확인됨. 14일 미만은 처리 보장 불가)',
  switzerland: 'FSVO — 입국 21일 전 신청 마감(확인됨. 카드 배지·입력 차단·주의가 모두 21일)',
  // ⛔ 여기 없는 앱 목적지가 알림/푸시 코드에 있으면 실패한다. 마감 근거를 확인한 뒤
  //   사유와 함께 추가할 것. 마감이 없는 나라(말레이시아·아랍에미리트)는 애초에 알림/푸시를
  //   만들지 않는다 — 여기 넣어서 통과시키지 말 것.
}

function importPermitNotifyLeaks(appDests: string[]): Problem[] {
  const files = [
    path.join(CHECKS_DIR, '..', '..', '..', '..', 'packages', 'screens', 'lib', 'journey', 'reminders.ts'),
    path.join(CHECKS_DIR, '..', '..', '..', '..', 'packages', 'screens', 'lib', 'journey', 'milestone-pushes.ts'),
  ]
  const appSet = new Set(appDests)
  const found = new Set<string>()
  for (const f of files) {
    if (!fs.existsSync(f)) continue
    const src = fs.readFileSync(f, 'utf8')
    // 주석 줄은 제외하고 실제 코드의 `key === '<dest>'` 분기만 본다(주석에 남긴 제외 사유가
    // 오탐되지 않게). **그 분기 본문이 실제로 수입 허가를 다룰 때만** 집계한다 —
    // 예전엔 분기 존재만으로 잡아서, 수입 허가와 무관한 알림(호주 전염병 검사 채혈 창)을
    // 넣었을 뿐인데 '등록되지 않은 수입 허가 알림'으로 실패했다(2026-07-27).
    // 목적지 키가 importPermit 프로파일을 가지면 무조건 걸리던 구조라, 허가국은 그 나라
    // 알림을 하나라도 만드는 순간 오탐이 났다.
    const code = src
      .split('\n')
      .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'))
      .join('\n')
    const marks: Array<{ key: string; idx: number }> = []
    for (const m of code.matchAll(/key === '([a-z_]+)'/g)) {
      marks.push({ key: m[1], idx: m.index ?? 0 })
    }
    for (let i = 0; i < marks.length; i++) {
      const body = code.slice(marks[i].idx, i + 1 < marks.length ? marks[i + 1].idx : code.length)
      if (/permit/i.test(body)) found.add(marks[i].key)
    }
  }
  const out: Problem[] = []
  for (const dest of found) {
    if (!appSet.has(dest)) continue
    if (dest in IMPORT_PERMIT_NOTIFY_OK) continue
    // 알림/푸시 코드에 있는데 등록 안 된 앱 목적지 — 단, import-permit 카드가 있는 나라만
    // (사전신고 등 다른 문맥의 key 비교는 importPermit 프로파일이 없어 제외).
    if (!DESTINATION_OVERRIDES[dest]?.importPermit) continue
    out.push({ dest, stepId: '(reminders/milestone-pushes)', ruleId: `${dest}`, kind: 'notify-unregistered' })
  }
  return out
}

/**
 * 9단계 — 날짜 입력칸이 있는 모든 카드는 **저장 차단 결정이 명시돼 있어야** 한다.
 *
 * 왜 필요한가(2026-07-26): 기존 단계들은 사고가 났던 특정 유형(광견병 대기 짝·티터 대기·
 * 기생충 창·검증 0개 카드)만 지킨다. "주의 룰은 있는데 그 조건 중 논리 불가능/마감 부분이
 * 저장 거부로 안 걸린" 일반 사례는 어디에도 안 걸렸다 — 하와이 입국 신청이 그랬다(도착일
 * 이후 신청일도 그냥 저장). 차단이냐 주의만이냐는 규정 성격 판단이라 기계가 자동으로 정할
 * 수 없으므로, **판단을 안 내리고 조용히 넘어가는 것**을 막는다: 날짜(단일·목록) 입력칸이
 * 있는 카드는 아래 명단에 '차단: <어느 함수/경로가>' 또는 '주의만: <근거>' 중 하나로
 * 등록돼야 통과한다. 새 카드를 만들면 lint 가 실패해 결정을 강제한다.
 *
 * ⚠️ '주의만:' 으로 등록해 통과시키기 전에 반드시 물을 것 — "이 날짜 조합은 현실에서
 *   실제로 벌어질 수 있는 사실인가?" 불가능(순서 역전 등)이면 차단을 만들고 '차단:'으로.
 */
const DATE_SAVE_BLOCK_DECISIONS: Record<string, string> = {
  'australia:au-identity-check':
    '차단: validateIdentityCheckBeforeTiter(인증일 ≤ 항체 채혈일 — 같은 날 허용)',
  // 뉴질랜드도 같은 함수(2026-07-28 '호주 방식으로 통일'). 여긴 필수 절차라 어기면 수입 허가 불가.
  'new_zealand:nz-identity-check':
    '차단: validateIdentityCheckBeforeTiter(인증일 ≤ 항체 채혈일 — 같은 날 허용)·validateIdentityCheckAfterMicrochip(칩 선행)·validateIdentityCheckOrder(2차 ≥ 1차)',
  // ── 기본 정보·의료 기록 (step-detail-view getSaveBlockError 분기) ──────────
  microchip: '차단: 출생일 이전 시술일·15자리 형식 거부(isMicrochip 인라인)',
  'rabies-vaccine-1':
    '차단: validateRabiesPrimeAge(최소 연령)·validateMicrochipBeforeBooster(칩 선행)·findRabiesChainBreak(단일카드 목록)·1년 백신 한정',
  'rabies-vaccine-2':
    '차단: validateRabiesInterval(간격)·findRabiesChainBreak(유효기간 내)·validateMicrochipBeforeBooster',
  'rabies-titer':
    '차단: validateTiterDate·validateTiterAfterBooster(입국 요건국 순서)·validateEuTiterAfterVaccine(접종 후 대기)·validateTiterAfterIdentityCheck(호주·뉴질랜드 인증 이후, 뉴질랜드는 인증일 필수)',
  'general-vaccine':
    '차단: 출생일 이전 거부·validateMicrochipBeforeBooster(칩 선행국)·findRabiesChainBreak(추가 접종 chain)',
  // 켄넬코프 — 종합백신과 같은 기계를 필드키만 바꿔 쓴다(2026-07-27 카드 분리).
  'kennel-cough-vaccine':
    '차단: 출생일 이전 거부·findRabiesChainBreak(추가 접종 chain) — 종합백신과 같은 경로(getSaveBlockError 의 isVaccineArray 분기)',
  // 심장사상충 — 구충과 같은 기계를 필드키만 바꿔 쓴다(2026-07-27 카드 분리).
  // 폐충 — 2026-07-30 사용자 지정으로 주의만 두던 것을 차단으로 올렸다(IHS 2.4 는 예외 없이
  //   출국 5일 이내다).
  'lungworm-treatment':
    '차단: validateNzWithin5Days(출국 5일 창 — 뉴질랜드 2.4)·출생일 이전 거부 — 주의 짝은 nz.lungworm-within-5days',
  // 뉴질랜드 심장사상충은 카드가 **예방 전용**이라 30일 창 dispatch 에서 빼고 5일 창으로 본다
  //   (2.11(2)(a)). 지속형 주사(2.11(2)(b))도 함께 거부되는 트레이드오프는 date-rules 주석 참고.
  'new_zealand:heartworm-test':
    '차단: validateNzWithin5Days(출국 5일 창)·출생일 이전 거부 — 주의 짝은 nz.heartworm-treatment-within-5days',
  'heartworm-test':
    '차단: validateParasiteDateForDestination(출국일 앵커 창 dispatch)·출생일 이전 거부 — 구충과 같은 경로(isParasite 분기)',
  'external-parasite': '차단: validateParasiteDateForDestination(출국일 앵커 창 dispatch)·출생일 이전 거부',
  // 뉴질랜드 — 창 30일은 dispatch, 간격 14일·2차 5일은 호주와 같은 함수(2026-07-29 사용자 지정).
  'new_zealand:internal-parasite':
    '차단: validateParasiteDateForDestination(출국 30일 창)·validateInternalParasiteSpacing(간격 14일·2차 5일)',
  'internal-parasite':
    '차단: validateParasiteDateForDestination + validatePhInternalParasiteWindow(필리핀 SPSIC 창)·출생일 이전 거부',
  'echinococcus-treatment': '차단: validateEchinococcusWindow(입국 1~5일 창)',
  // ── 일정·신청 ────────────────────────────────────────────────────────────
  'flight-purchase':
    '차단: validateEntryDateForDestination(목적지별 대기·마감 dispatch)·왕복 순서·싱가포르 예약일 연동',
  'advance-notification': '차단: validateAdvanceNotification(일본 입국 40일 전)',
  // ⚠️ 이 범용 키는 dispatch(switch) 미등록 목적지도 덮는다 — 등록 여부는 9.5단계
  //   (importPermitDispatchHoles)가 불가능 조합을 실제로 넣어 검증한다(괌 2026-08-01 구멍 재발 방지).
  'import-permit': '차단: validateImportPermitFiledDate(목적지별 dispatch — 출국 후·유효기간·백신 간격 등)',
  'ie-advance-notice': '차단: validateIeAdvanceNoticeDate(입국 24시간 전)',
  'no-advance-notice': '차단: validateNoAdvanceNoticeDate(입국 48시간 전)',
  'cy-advance-notice': '차단: validateCyAdvanceNoticeDate(입국 48시간 전)',
  // 포르투갈 — 도착 통보(Aviso de Chegada). 아일랜드·노르웨이·키프로스와 같은 모델이고
  //   기준일만 **도착일(entry_date)** 이다. 카드 추가(2026-08-18) 때 검증·차단·알림은 다
  //   붙였는데 이 결정 등록만 빠져 lint 가 걸려 있었다(2026-08-21 정리).
  'pt-advance-notice': '차단: validatePtAdvanceNoticeDate(도착 48시간 전)',
  // 몰타 — 2026-08-01 차단 제거. 몰타 정부가 제출 마감을 **공표하지 않는다**(법령 122건 전수·
  // 포털 HTML 점검·EU 576/2013 art.34(2) 확인, 근거는 date-rules.ts 삭제 주석). 구 '입국
  // 3영업일 전'은 2015년 폐기 페이지의 관청 처리 소요를 제출 마감으로 오독한 값이라,
  // 근거 없는 값으로 규정대로 준비한 케이스를 거부하고 있었다. 되살리지 말 것.
  'mt-advance-notice':
    '주의만: 공표된 마감이 없어 "늦은 통지"라는 개념 자체가 성립하지 않는다 — 불가능한 날짜 조합이 아니므로 저장을 막을 근거가 없다. 통지 누락은 입국 거부 사유라 reminders.ts 의 알림이 담당(항공권 확정 후 바로)',
  'il-advance-notice': '차단: validateIlAdvanceNoticeDate(출국 2일 전)',
  // 홍콩은 24시간 판정이 아일랜드와 같아 같은 함수를 쓴다(목적지 중립 메시지).
  'hk-advance-notice': '차단: validateIeAdvanceNoticeDate(도착 24시간 전 — 입국일 없으면 출국일 폴백)',
  // 하와이 입국 신청 — **버튼 완료 카드**(2026-07-26 사용자 결정). HIPOP 에 접수하면 끝나는
  //   절차라 날짜를 받아 검증하는 대신 '확인'만 받는다. 기록되는 날짜가 '버튼 누른 날'이라
  //   실제 신청일과 달라 날짜 검증은 거짓 주의를 낸다(구 hi.import-declaration-10days-
  //   before-arrival 을 되살리지 말 것 — 카드 주석의 ⛔).
  //   ⚠️ 등록은 그때 '차단: validateHiImportDeclarationDate' 로 남아 있었는데 **그 함수는
  //     어디에도 존재하지 않는다** — 막는다고 주장만 하던 자리다(2026-08-21 정리).
  'hi-import-declaration':
    '주의만: 버튼 완료라 저장값이 신청 확인일(버튼 누른 날) — 실제 신청일이 아니라 날짜 검증이 거짓 주의를 낸다. 마감(도착 10일 전)은 reminders.ts 의 알림 2회(D-17·D-10)가 담당',
  'sg-quarantine-reservation':
    '차단: validateSgQuarantineReservationFiled(채혈 이후)·validateSgQuarantineReservationDate(채혈+90일~12개월)·validateSgReservationVsDeparture',
  'sg-dog-licence':
    '주의만: 절차 완료일 추적용 — 날짜 자체 제약 없음. 라이선스↔수입허가 순서는 수입허가 쪽 차단(validateSgImportPermitAfterDogLicence)·주의(sg.dog-licence-before-import-permit)가 담당',
  'au-quarantine-reservation':
    '차단: validateAuQuarantineReservationDate(항체 검체 도착 + 180일 이후) — 짝 주의는 au.quarantine-reservation-min-180days',
  // 뉴질랜드는 호주와 달리 계류 시작일에 걸리는 **날짜 제약이 없다**(IHS 1.15 는 최소 10일
  //   계류만 정한다 — 채혈 기준 대기는 출국일에 걸리고 항공권 카드가 담당).
  //   남는 건 '예약을 항공 일정과 맞췄나'인데, 예약일·도착일 어느 쪽이든 고쳐서 회복할 수
  //   있는 사실이라 저장을 막지 않는다.
  'nz-quarantine-reservation':
    '차단: validateNzQuarantineStartAfterTiter(채혈 + 3개월 미만 거부, 3~6개월은 2차 인증 필수) + 주의: nz.quarantine-reservation-matches-entry(도착일과 불일치 — 예약·항공 어느 쪽이든 고칠 수 있어 차단 X)',
  // 남아공 — 계류 예약과 같은 형태지만 채혈 기준 대기가 없다(항체 요건 자체가 없다).
  //   남는 제약은 '검역 시작일(=도착일)이 출국일보다 빠를 수 없다' 하나이고, 이건 순서 역전이라
  //   차단이 맞다(호주·뉴질랜드와 같은 함수, 출국일 칸 쪽 차단도 대칭으로 걸린다).
  'za-quarantine-reservation':
    '차단: validateQuarantineStartNotBeforeDeparture(검역 시작일 ≥ 출국일) — 짝 주의는 za.quarantine-start-not-before-departure(운송 예약 카드)',
  // 남아공 AIA — **버튼 완료 카드**(2026-07-30 사용자 확정, 호주 수입 허가와 같은 모델).
  //   저장되는 값이 신청일이 아니라 '허가 취득일'(버튼 누른 날)이라 날짜 자체에 걸 제약이 없다.
  //   수입 허가와의 순서는 **허가 카드 쪽**에서 막는다 — importPermitPrerequisiteError 가
  //   AIA 완료 여부를 보고 거부하고, 짝 주의는 za.aia-permit-before-import-permit 다.
  'za-aia-permit':
    '주의만: 버튼 완료라 저장값이 허가 취득일 — 날짜 제약 없음(호주 수입 허가와 같은 판단). 순서는 수입 허가 카드의 게이트(importPermitPrerequisiteError)·주의(za.aia-permit-before-import-permit)가 담당',
  // 싱가포르 GST 허가·국경 검사 — **버튼 완료 카드**(2026-07-28). 저장값이 '버튼 누른 날'이라
  //   도착 14일 창·도착 5일 전 판정이 어긋난다(대행 절차라 보호자가 실제 발급일·예약일을
  //   모른다). 그때 step-detail-view 의 저장 거부를 지웠는데 **이 등록만 '차단:' 으로 남아**
  //   막지도 않으면서 막는다고 주장하고 있었다(2026-08-21 정리).
  //   ⛔ validateSgGstPermitDate·validateSgBorderInspectionDate 를 다시 배선하지 말 것 —
  //     date-rules 에 규정 계산은 남겨 뒀지만(카드가 날짜 입력형으로 돌아올 때를 위해)
  //     지금 모델에서는 거짓 거부만 낸다.
  'sg-gst-permit':
    '주의만: 버튼 완료라 저장값이 허가 취득일(버튼 누른 날) — 실제 발급일이 아니라 도착 14일 창 판정이 성립하지 않는다',
  'sg-border-inspection':
    '주의만: 버튼 완료라 저장값이 예약 확인일(버튼 누른 날) — 실제 예약일이 아니라 도착 5일 전 판정이 성립하지 않는다',
  // 독감(CIV) — '출국까지 N일' 요건이라 **날짜를 고쳐 회복할 수 있는** 위반이고, 실제로 그렇게
  //   받아 온 기록을 그대로 적어야 하는 자리다(늦게 맞았으면 늦게 맞았다고 적고 재접종으로
  //   푼다). 저장을 막으면 사실을 못 적는다 — 그래서 주의만 둔다(입력 조건 원칙의 예외가 아니라,
  //   '논리적으로 불가능한 조합'이 아니기 때문). 전염병 검사는 이 논리를 따르지 않는다 —
  //   차단 확정(2026-08-01 사용자 결정), 아래 infectious-disease-test 항목 참고.
  'civ-vaccine': '주의만: au.civ-14days-before-departure·au.civ-within-12months — 날짜 수정으로 회복 가능한 위반이라 기록을 막지 않는다',
  // ✅ 차단 확정(2026-08-01 사용자 결정) — "45일 창 밖이면 어차피 호주 입국이 안 되고,
  //   입력하고 싶으면 출국일을 변경하는 게 맞다." CIV(주의만)와 갈리는 근거: CIV 는 재접종으로
  //   회복 가능한 개별 요건이지만, 전염병 검사 창은 입국 성립 자체의 전제라 창 밖 기록을
  //   '유효한 준비'처럼 남겨두지 않는다. 해소 경로 = 출국일 변경 또는 재검사 후 새 날짜 입력.
  'infectious-disease-test':
    '차단: validateInfectiousDiseaseTestDate(출국일 이후 + 창 밖 — 호주 45일·뉴질랜드 30일·남아공 30일) — 주의 짝은 au/nz/za.infectious-disease-test-*',
  // ── 검사·검역·증명서 (한국 측 공통) ──────────────────────────────────────
  'vet-visit': '차단: validateVetVisitDate(출국 전 윈도우)',
  'certificate-issue': '차단: validateKrExportDate',
  'kr-import-quarantine': '차단: validateKrImportDate(귀국일 이후)',
  // ── 도착 수입검역·현지 수출검역·귀국 서류 ────────────────────────────────
  departure: '차단: validateImportQuarantineDate(입국일 이후) — 일본은 validateJpImportDate',
  'jp-export-quarantine': '차단: validateJpExportReservationDate + 신청 10일 마감(인라인)',
}

function dateSaveBlockDecision(dest: string, stepId: string): string | undefined {
  return DATE_SAVE_BLOCK_DECISIONS[`${dest}:${stepId}`] ?? DATE_SAVE_BLOCK_DECISIONS[stepId]
}

/**
 * 9.5단계 — **수입 허가 저장 거부 dispatch 에 실제로 등록됐는가** (2026-08-01 신설).
 *
 * DATE_SAVE_BLOCK_DECISIONS 의 'import-permit' 범용 키는 "validateImportPermitFiledDate 가
 * 차단한다"고 주장하지만, 그 함수의 switch 는 **등록 목적지만** 판정하고 default 는 통과다.
 * 그래서 dispatch 미등록 목적지가 범용 키에 덮여 조용히 구멍이 됐다 — 괌이 그랬다
 * (2026-08-01 발견: 출국일 이후 신청일도 저장됨). 명단을 손으로 이중 관리하는 대신
 * **불가능한 조합을 실제로 넣어 본다**: 신청일이 출국일보다 뒤(전 목적지 공통 논리 불가능)
 * 인데 null 이 나오면 미등록이다. 선행 절차 게이트국(뉴질랜드·호주·남아공)은 같은 입력
 * (신청 입력 O + 선행 완료 없음)에서 게이트 에러가 나므로 함께 통과한다.
 * 목적지별 '주의만:' 결정이 명시돼 있으면 검사하지 않는다(범용 키가 아닌 개별 판단).
 */
function importPermitDispatchHoles(appDests: string[]): Problem[] {
  const out: Problem[] = []
  for (const dest of appDests) {
    for (const step of JOURNEY_STEP_CATALOG) {
      if (step.id !== 'import-permit') continue
      if (!appliesToDest(step, dest)) continue
      const resolved = resolveStepForDestination(step, dest, null) as {
        inputs?: Array<{ key: string; type?: string }>
        buttonComplete?: boolean
      }
      // 버튼 완료 카드(홍콩·말레이시아·인도네시아·아랍에미리트)는 신청일 입력 자체가 없다.
      if (step.buttonComplete || resolved.buttonComplete) continue
      const hasDateInput = (resolved.inputs ?? []).some(
        (i) => i.type === 'date' || i.type === 'date_array',
      )
      if (!hasDateInput) continue
      const perDest = DATE_SAVE_BLOCK_DECISIONS[`${dest}:import-permit`]
      if (perDest?.startsWith('주의만: ')) continue
      const probe = validateImportPermitFiledDate(dest, '2026-01-20', {
        departureDate: '2026-01-10',
        entryDate: '2026-01-10',
        data: {},
      })
      if (probe === null) {
        out.push({
          dest,
          stepId: 'import-permit',
          ruleId: 'validateImportPermitFiledDate',
          kind: 'permit-dispatch-hole',
        })
      }
    }
  }
  return out
}

function saveBlockDecisions(appDests: string[]): Problem[] {
  const missing = new Map<string, Set<string>>() // stepId → 걸린 목적지들
  for (const dest of appDests) {
    for (const step of JOURNEY_STEP_CATALOG) {
      if (!appliesToDest(step, dest)) continue
      const resolved = resolveStepForDestination(step, dest, null) as {
        inputs?: Array<{ key: string; type?: string }>
      }
      const hasDateInput = (resolved.inputs ?? []).some(
        (i) => i.type === 'date' || i.type === 'date_array',
      )
      if (!hasDateInput) continue
      // 버튼 완료 카드 — 날짜 입력칸이 없어 저장 차단 결정이 성립하지 않는다(2026-07-26).
      if (step.buttonComplete) continue
      const decision = dateSaveBlockDecision(dest, step.id)
      if (decision && /^(차단|주의만): /.test(decision)) continue
      if (!missing.has(step.id)) missing.set(step.id, new Set())
      missing.get(step.id)!.add(dest)
    }
  }
  return [...missing.entries()].map(([stepId, dests]) => ({
    dest: [...dests].join(','),
    stepId,
    ruleId: '—',
    kind: 'no-save-block-decision' as const,
  }))
}

function main(): void {
  const dests = Object.keys(DESTINATION_OVERRIDES)
  const appDests = dests.filter((d) => DESTINATION_OVERRIDES[d]?.appSupported)
  const adminDests = dests.filter((d) => !DESTINATION_OVERRIDES[d]?.appSupported)

  const blocking = [
    ...appDests.flatMap(collect),
    ...orphanRules(appDests),
    ...missingPairRules(appDests),
    ...ownCalcRules(appDests),
    ...titerWaitWithoutBlocker(appDests),
    ...waitRuleWithoutBlocker(appDests),
    ...parasiteWindowWithoutBlocker(appDests),
    ...declaredBlockerUnreachable(),
    ...saveBlockDecisions(appDests),
    ...importPermitDispatchHoles(appDests),
    ...deadDeclarations(appDests),
    ...importPermitNotifyLeaks(appDests),
  ]
  const backlog = adminDests.flatMap(collect)

  if (backlog.length > 0) {
    const byDest = new Set(backlog.map((p) => p.dest))
    console.log(
      `· 펫무브워크 전용 목적지 ${byDest.size}개에 끊긴 배선 ${backlog.length}건 (앱 미노출 — 경고만).`,
    )
    console.log(
      `  ${[...byDest].join(', ')}`,
    )
    console.log('  해당 국가를 앱에 올릴 때(appSupported: true) 반드시 먼저 메워야 합니다.\n')
  }

  if (waitBacklog.size > 0) {
    console.log(`· 대기 주의 룰에 저장 거부가 없는 곳 ${waitBacklog.size}건 — **사용자 확인 대기**(경고만).`)
    for (const [where, why] of waitBacklog) console.log(`  ${where}\n    ${why}`)
    console.log('  결정되면 프로파일에 선언하고 WAIT_BLOCKER_BACKLOG 에서 지우세요.\n')
  }

  if (knownDead.size > 0) {
    console.log(`· 프로파일 선언 ${knownDead.size}건은 아직 진실 출처가 아닙니다 (동작은 다른 곳에 있음).`)
    for (const [field, where] of knownDead) console.log(`  ${field}: ${where}`)
    console.log('  파생으로 교체하면 DEAD_DECLARATION_KNOWN 에서 지우세요.\n')
  }

  // ── dated 카드 저장 배선 ────────────────────────────────────────────────
  // 앱에 뜨는 목적지 × 그 목적지의 실효 `done: 'dated:<field>'` 카드가 전부 저장 맵
  // (DATED_STEP_FIELDS — portal updateSimpleDateField 의 신뢰 목록)에 있어야 한다.
  // 없으면 보호자가 날짜를 넣고 저장을 눌러도 "알 수 없는 절차 단계입니다." 로 죽는다
  // (2026-07-28 계류시설 예약 실제 사고). 맵이 파생이라 평시엔 자동으로 맞지만,
  // 파생 조건을 다시 좁히거나 목적지마다 필드가 갈리면 여기서 걸린다.
  const datedGaps: string[] = []
  for (const dest of appDests) {
    for (const step of JOURNEY_STEP_CATALOG) {
      if (!appliesToDest(step, dest)) continue
      const resolved = resolveStepForDestination(step, dest)
      const done = resolved.done
      if (typeof done !== 'string' || !done.startsWith('dated:')) continue
      const field = done.slice('dated:'.length)
      // 목적지별로 푼 값과 비교한다 — 같은 stepId 가 나라마다 다른 필드를 쓰는 카드가 있다
      //   ('departure' 도착 검역 = 호주·뉴질랜드·싱가포르 각각 다른 검역일 필드).
      const mapped = resolveDatedStepField(resolved.id, dest)
      if (mapped !== field) {
        datedGaps.push(`  [${dest}] ${resolved.id}: 카드는 ${field}, 저장 맵은 ${mapped ?? '(없음)'}`)
      }
    }
  }
  if (datedGaps.length > 0) {
    console.error('✗ dated 카드 저장 배선이 끊겼습니다 — 저장이 "알 수 없는 절차 단계입니다." 로 죽습니다.\n')
    console.error(datedGaps.join('\n'))
    console.error(
      '\n  고치는 법: packages/domain/src/journey-steps/dated-steps.ts 의 파생을 확인하세요.' +
        '\n  목적지마다 필드가 갈리는 카드가 정말 필요하면 맵을 목적지별로 쪼개야 합니다.',
    )
    process.exit(1)
  }

  // ── '차단' 등록이 실제로 배선돼 있는지 ──────────────────────────────────
  // DATE_SAVE_BLOCK_DECISIONS 에 '차단: validateXxx(...)' 로 적어 두고, 정작 그 함수가
  // 없거나 아무 저장 경로에서도 안 불리는 경우를 잡는다. 등록 문구는 참인데 동작은 거짓 —
  // 이 지점이 실제로 세 건이나 썩어 있었다(2026-08-21 발견):
  //   · hi-import-declaration → validateHiImportDeclarationDate 는 **존재하지도 않았다**
  //   · sg-gst-permit / sg-border-inspection → 카드가 버튼 완료로 바뀌며 저장 거부를
  //     지웠는데(2026-07-28) 등록만 '차단:' 으로 남아 있었다
  // 셋 다 카드가 날짜 입력형에서 버튼 완료형으로 바뀐 wave 의 잔재였다 — 모델이 바뀌면
  // 이 등록도 같이 바뀌어야 한다는 걸 기계가 지키게 한다.
  // 저장 경로는 앱 쪽에 있다 — getSaveBlockError(step-detail-view)와 서버 액션.
  const appSources: string[] = []
  collectSource(path.join(CHECKS_DIR, '..', '..', '..', '..', 'apps'), appSources)
  collectSource(path.join(CHECKS_DIR, '..', '..', '..', '..', 'packages', 'screens'), appSources)
  const deadClaims: string[] = []
  for (const [card, decision] of Object.entries(DATE_SAVE_BLOCK_DECISIONS)) {
    if (!decision.startsWith('차단')) continue
    // 함수명을 적지 않은 결정(다른 경로를 서술)은 이 검사 대상이 아니다.
    for (const fn of decision.match(/\bvalidate[A-Za-z0-9_]+/g) ?? []) {
      if (!appSources.some((src) => src.includes(fn))) {
        deadClaims.push(`  [${card}] '차단: ${fn}' — 어느 저장 경로에서도 호출되지 않음`)
      }
    }
  }
  if (deadClaims.length > 0) {
    console.error('✗ 저장 차단 등록이 실제 배선과 어긋납니다 — 막는다고 주장만 합니다.\n')
    console.error(deadClaims.join('\n'))
    console.error(
      '\n  고치는 법: 정말 막아야 하면 저장 경로(step-detail-view 의 getSaveBlockError 또는' +
        '\n  서버 액션)에 그 함수를 연결하세요. 막지 않기로 한 것이면 등록을' +
        '\n  \'주의만: <근거>\' 로 바꾸세요.',
    )
    process.exit(1)
  }

  // ── 신고 탭 ↔ 여정 카드 연결 ────────────────────────────────────────────
  // 목적지 프로파일의 `report: { importStep, exportStep }` 이 가리키는 카드가
  //   ① 그 목적지에 실제로 뜨고
  //   ② 모델을 해석할 수 있어야(신청형 spec 또는 `dated:` 날짜 필드) 한다.
  // 어긋나면 펫무브워크 신고 탭에서 상태를 바꿔도 앱 카드에 반영되지 않는다 —
  // 하와이가 아예 연결이 없어 그렇게 굴렀다(2026-08-21).
  const reportGaps: string[] = []
  for (const decl of destinationsWithReportBinding()) {
    for (const slot of ['import', 'export'] as const) {
      const stepId = slot === 'import' ? decl.importStep : decl.exportStep
      if (!stepId) continue
      const step = JOURNEY_STEP_CATALOG.find((x) => x.id === stepId)
      if (!step) {
        reportGaps.push(`  [${decl.key}] ${slot}: 카드 '${stepId}' 가 카탈로그에 없습니다.`)
        continue
      }
      if (!appliesToDest(step, decl.key)) {
        reportGaps.push(`  [${decl.key}] ${slot}: 카드 '${stepId}' 가 이 목적지에 뜨지 않습니다.`)
        continue
      }
      if (!resolveReportBinding(decl.key, slot)) {
        reportGaps.push(
          `  [${decl.key}] ${slot}: 카드 '${stepId}' 의 모델을 해석할 수 없습니다` +
            ` (신청형 spec 도 아니고 done 이 'dated:' 도 아님).`,
        )
      }
    }
  }
  if (reportGaps.length > 0) {
    console.error('✗ 신고 탭 ↔ 여정 카드 연결이 끊겼습니다 — 신고 탭 상태가 앱에 반영되지 않습니다.\n')
    console.error(reportGaps.join('\n'))
    console.error(
      '\n  고치는 법: destination-config 의 `report` 선언을 그 목적지에 실제로 뜨는 카드로 맞추세요.' +
        '\n  신청형 카드를 새로 이으려면 report-slots.ts 의 APPLICATION_SPEC_BY_STEP 에 spec 을 등록하세요.',
    )
    process.exit(1)
  }

  if (blocking.length === 0) {
    console.log(`✓ validation-wiring lint: 앱 노출 목적지 ${appDests.length}개 배선 정상`)
    return
  }

  console.error('✗ validation-wiring lint: 앱 노출 목적지에 배선이 끊긴 카드가 있습니다.\n')
  for (const p of blocking) {
    console.error(`  [${p.dest}] ${p.stepId}`)
    console.error(`      ${p.kind === 'unvalidated' ? '' : p.ruleId + ' — '}${describe(p)}`)
  }
  console.error(
    '\n  고치는 법: procedure-checks/<국가>.ts 에 그 나라 룰을 만들고,' +
      '\n  카드의 validationIds 로 그 룰을 지목하세요.' +
      '\n  검증이 다른 카드에 있어 이 카드엔 없는 게 맞다면 UNVALIDATED_OK 에 이유와 함께 등록하세요.',
  )
  process.exit(1)
}

main()
