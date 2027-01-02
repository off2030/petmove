// 가이드 글에 넣는 '준비 순서' — 앱의 내 여정과 같은 단계 목록(@petmove/domain 의 단계 카탈로그)을
// 빌드 때 읽어 글에 싣는다. 규정 숫자(간격·기한)를 여기서 다시 적지 않는다 — 카탈로그가 출처다.
// 서버(빌드)에서만 부른다: 카탈로그 전체를 브라우저에 싣지 않는다.
import {
  APP_SUPPORTED_DESTINATION_KEYS,
  DESTINATION_OVERRIDES,
  JOURNEY_STEP_CATALOG,
  findDestinationKey,
  getStepsForCase,
  type CaseRow,
  type StepDefinition,
} from '@petmove/domain'
import { COUNTRIES, countryGuideSlug } from './site-data'
import { APP_EU_DESTINATIONS_KO } from '@petmove/screens/lib/app-destinations'

export type GuideStep = {
  id: string
  title: string
  /** 설명 첫 줄 — 무엇을 하는가. */
  lead: string
  /** 나머지 설명 줄. */
  more: string[]
  /** 왕복일 때만 있는 단계. */
  roundOnly: boolean
  /** 날짜를 넣기 전에 보여 주는 시점 문구(예: '입국 40일 전까지'). */
  when: string | null
  /** 출국일 기준 날짜(일). from 이 있으면 'from ~ to' 구간, 없으면 'to 까지'. */
  due: { from?: number; to: number } | null
  /** 늦어도 이 날까지(출국일 기준, 0 이하) — 뒤 단계의 간격 규칙을 거꾸로 따라 계산한 값. */
  latest: number | null
  /** 글 본문에서 이 단계를 설명하는 절의 id. */
  anchor: string | null
  links: { url: string; label: string }[]
}

export type GuideStepsData = {
  /** 검색 조건의 나라 slug(lib/demo-plan 의 Plan.slug). */
  plan: string
  pricingKey: string
  country: string
  steps: Record<'dog' | 'cat', GuideStep[]>
  /** 왕복·편도를 고를 수 있는 나라인가(편도만 되는 나라는 고르기를 숨긴다). */
  oneWayOnly: boolean
  /** 아무 준비도 안 된 상태에서 입국까지 걸리는 최소 일수. 계산을 싣지 않는 나라는 null. */
  minDays: number | null
}

/**
 * '늦어도 언제까지'·'최소 며칠'을 계산해 싣는 나라.
 *
 * 이 계산은 카탈로그에 **구조로 적힌** 간격 규칙(앞 단계 N일 뒤부터)만 거꾸로 따라간다.
 * 그런데 대부분의 나라는 간격 규칙 일부가 설명 문장이나 저장 검증(date-rules)에만 있다
 * (태국 '출국 30일 전까지 접종', 싱가포르 '채혈 후 90일' 등). 그런 나라에서 계산하면 실제보다
 * 짧은 기간이 나와 '아직 여유 있다'고 잘못 알리게 된다. 그래서 규칙이 전부 구조로 적혀 있음을
 * 확인한 나라만 넣는다. 일본: 1차 → 30일 → 2차 → 항체 검사 → 180일 → 입국 (전부 카탈로그).
 */
const FULL_CHAIN = new Set(['japan'])

// 앱 안에서만 뜻이 있는 단계(가입 완료 표시·앱의 서류 보관함 안내)는 글에 싣지 않는다.
const APP_ONLY = new Set(['intake', 'document-checklist'])

// 단계 ↔ 글 본문의 절(h2 제목). 가이드 글은 나라가 달라도 절 이름이 거의 같다 — 위에서부터 먼저 맞는 짝.
const SECTIONS: [step: RegExp, heading: RegExp][] = [
  [/^microchip$/, /^마이크로칩 이식/],
  [/^rabies-vaccine-2$/, /^광견병 예방접종 2차/],
  [/^rabies-vaccine-1$/, /^광견병 예방접종( 1차)?$/],
  [/^rabies-titer$/, /^광견병 항체검사/],
  [/^general-vaccine$/, /종합백신/],
  [/^civ-vaccine$/, /CIV/],
  [/^kennel-cough-vaccine$/, /켄넬코프/],
  [/^echinococcus-treatment$/, /촌충 치료/],
  [/^(internal|external)-parasite$/, /기생충 치료/],
  [/^infectious-disease-test$/, /전염병검사/],
  [/quarantine-reservation$/, /계류 시설 예약/],
  [/^sg-gst-permit$/, /^GST 납부/],
  [/^sg-border-inspection$/, /^동물검역 예약/],
  [/^in-eligibility$/, /^인도 반입 자격/],
  [/^import-permit$/, /수입 허가|수입 라이선스|^NOC/],
  [/^jp-export-quarantine$/, /수출동물검역신청/],
  [/advance-noti(ce|fication)$|^hi-import-declaration$/, /사전 ?(통지|통보|신고|서류)/],
  [/^us-cdc-dog-import-form$/, /CDC/],
  [/^flight-purchase$/, /항공권 구매|운송 예약/],
  [/^vet-visit$/, /^출국 전 임상검사/],
  [/^certificate-issue$/, /^수출동물검역$/],
  [/^departure$/, /도착 및/],
]

function stepsFor(country: string, species: 'dog' | 'cat', trip: 'round' | 'one_way') {
  const row = {
    id: 'guide',
    destination: country,
    // 글을 읽는 사람은 앞으로 떠난다 — 시행일이 정해진 새 규정(필리핀 2027-01-01)이 있으면 새 쪽을 싣는다.
    departure_date: '2099-01-01',
    data: { species, trip_type: { [country]: trip } },
  } as unknown as CaseRow
  return getStepsForCase(JOURNEY_STEP_CATALOG, row).filter((s) => !APP_ONLY.has(s.id))
}

/** 날짜 없이 보여 줄 시점 문구 + 출국일 기준 날짜. */
function timing(step: StepDefinition, titles: Map<string, string>) {
  if (step.timingLabel) return { when: step.timingLabel, due: null }
  const d = step.deadline
  if (d && d.anchor !== 'created') {
    if (d.anchor === 'kr-export') return { when: 'CVI 발급 전 ' + d.daysBefore + '일 이내', due: null }
    const base = d.anchor === 'entry' ? '입국' : '출국'
    // 구간('출국 며칠 이내')은 문구로 다시 적지 않는다 — 구간은 앱이 권하는 날짜 범위라 규정 문장과
    // 꼭 같지 않다(촌충 치료: 규정은 입국 24~120시간 전). 규정은 설명 첫 줄이 말한다.
    // 입국 기준 구간은 날짜로도 싣지 않는다 — 입국일을 출국일로 어림하면 구간 앞쪽이 하루 이를 수 있다.
    if (d.window) return { when: null, due: d.anchor === 'departure' ? { from: -d.daysBefore, to: 0 } : null }
    if (d.daysBefore === 0) return { when: '도착한 날', due: { from: 0, to: 0 } }
    // '며칠 전까지'는 입국일을 출국일로 어림해도 안전하다 — 도착이 다음 날이면 실제 기한은 하루 더 늦다.
    return { when: `${base} ${d.daysBefore}일 전까지`, due: { to: -d.daysBefore } }
  }
  const e = step.earliest
  if (e?.anchor === 'birth') {
    return { when: e.monthsAfter ? `생후 ${e.monthsAfter}개월 이후` : `생후 ${e.daysAfter}일 이후`, due: null }
  }
  if (e) {
    const prev = titles.get(e.anchor.slice(5))
    if (!prev) return { when: null, due: null }
    // 항공권 단계의 날짜는 '타는 날'이다 — 간격 규칙은 구매일이 아니라 입국일에 걸린다.
    const subject = step.done === 'has-flight-date' ? '입국은 ' : ''
    return { when: `${subject}${prev} ${e.daysAfter}일 뒤부터`, due: null }
  }
  return { when: null, due: null }
}

/**
 * 늦어도 언제까지 — 뒤 단계의 '앞 단계 N일 뒤부터' 규칙을 거꾸로 따라간다(FULL_CHAIN 나라만).
 * 예(일본): 입국(0) ← 항체 검사 180일 뒤 → 항체 검사는 -180 ← 2차는 그 전 → 2차 -180
 *           ← 1차 30일 뒤 → 1차 -210. 규칙이 없는 앞 단계(마이크로칩)는 바로 뒤 단계 값을 따른다.
 */
function latestDays(steps: StepDefinition[]) {
  const chain = new Map<string, number>()
  const out = new Map<string, number>()
  let carry: number | undefined
  for (const s of [...steps].reverse()) {
    const own = s.deadline && s.deadline.anchor !== 'created' && s.deadline.anchor !== 'kr-export' ? -s.deadline.daysBefore
      : s.done === 'has-flight-date' ? 0 : undefined
    let bound = chain.get(s.id)
    if (bound === undefined && own === undefined) bound = carry
    const point = bound ?? own
    if (point !== undefined && s.earliest && s.earliest.anchor !== 'birth') {
      const prev = s.earliest.anchor.slice(5)
      chain.set(prev, Math.min(chain.get(prev) ?? Infinity, point - s.earliest.daysAfter))
    }
    if (bound !== undefined) {
      out.set(s.id, bound)
      carry = bound
    }
  }
  return out
}

function describe(text: string) {
  const lines = text.split('\n').map((l) => l.replace(/^(## |- )/, '').trim()).filter(Boolean)
  return { lead: lines[0] ?? '', more: lines.slice(1) }
}

/** 글 본문의 절(h2) — [제목, id]. */
function headings(html: string) {
  return [...html.matchAll(/<h2[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/g)]
    .map((m) => [m[2].replace(/<[^>]+>/g, '').trim(), m[1]] as const)
}

function anchorFor(stepId: string, heads: readonly (readonly [string, string])[]) {
  const pair = SECTIONS.find(([step]) => step.test(stepId))
  return (pair && heads.find(([title]) => pair[1].test(title))?.[1]) ?? null
}

/**
 * 이 글에 실을 준비 순서. 나라별 총정리 글(<나라>-pet-travel-guide)이고 **앱에서 고를 수 있는 나라**일 때만.
 * 지원 목록 밖의 목적지는 다른 국가의 기본 문구가 섞이지 않도록 제외한다.
 */
export function guideSteps(slug: string, html: string): GuideStepsData | null {
  const country = COUNTRIES.find((c) => countryGuideSlug(c) === slug)
  const key = country && findDestinationKey(country.ko)
  if (!country || !key || !APP_SUPPORTED_DESTINATION_KEYS.includes(key)) return null
  const heads = headings(html)
  const full = FULL_CHAIN.has(country.slug)
  let minDays = 0
  const build = (species: 'dog' | 'cat') => {
    const round = stepsFor(country.ko, species, 'round')
    const oneWay = new Set(stepsFor(country.ko, species, 'one_way').map((s) => s.id))
    const titles = new Map(round.map((s) => [s.id, s.title]))
    const latest = full ? latestDays(round) : new Map<string, number>()
    minDays = Math.max(minDays, -Math.min(0, ...latest.values()))
    return round.map((s): GuideStep => ({
      id: s.id,
      title: s.title,
      ...describe(s.description),
      roundOnly: !oneWay.has(s.id),
      ...timing(s, titles),
      latest: latest.get(s.id) ?? null,
      anchor: anchorFor(s.id, heads),
      // 앱 안의 화면으로 가는 링크(/guide/…)는 이 사이트에 없다 — 바깥 사이트만 싣는다.
      links: (s.links ?? []).filter((l) => /^https?:\/\//.test(l.url)),
    }))
  }
  const steps = { dog: build('dog'), cat: build('cat') }
  if (steps.dog.length === 0) return null
  return {
    plan: country.slug,
    pricingKey: APP_EU_DESTINATIONS_KO.includes(country.ko) ? 'eu' : country.slug,
    country: country.ko,
    steps,
    oneWayOnly: !!DESTINATION_OVERRIDES[key]?.oneWayOnly,
    minDays: full && minDays > 0 ? minDays : null,
  }
}
