'use server'

import { preserveLegacyJapanReportSignals } from '@petmove/domain'

/**
 * 한 case(=동물) 안의 목적지 추가·제거 server actions — Phase 3 multi-destination.
 *
 * 데이터 모델 (admin 의 다중 목적지 모델 재사용):
 *   - cases.destination          = "일본, 베트남"  (쉼표+공백 구분, 순서 보존)
 *   - cases.data.trip_type       = { "일본": "round", "베트남": "one_way" }
 *   - cases.data.by_dest[dest]   = {}  (52개 destination-scoped 필드 초기값 공간)
 *
 * RLS: cases UPDATE 는 조직 멤버만 허용 → 보호자가 직접 못 함. service-role 우회,
 * 안전선은 case_customer_links 의 본인 매칭(addCaseDestination/removeCaseDestination
 * 진입에서 검증).
 *
 * 봇 알림: 목적지 추가/제거는 운영자에게 봇 메시지 발송 X (notify 패턴은 조직 연결
 * 변경에만 — 목적지는 운영자가 view 에서 자연스럽게 확인).
 */

import { reportActionError } from './_shared'
import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@petmove/screens/lib/supabase/server'
import {
  summarizeJourney,
  resolveDone,
  writeByDestValue,
  DESTINATION_SCOPED_FIELD_KEYS,
  MAX_DESTINATIONS_PER_CASE,
  captureJourneySnapshot,
  type PastJourneySummary,
  type CaseRow,
} from '@petmove/domain'
import { activeDestinationView } from '@petmove/screens/lib/cases/active-destination'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }
type TripType = 'round' | 'one_way'

/** "일본, 베트남" → ["일본", "베트남"]. 공백 trim + 빈 토큰 제거. */
function parseDestTokens(s: string | null | undefined): string[] {
  if (!s) return []
  return s
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
}

/** ["일본", "베트남"] → "일본, 베트남" (admin 의 joinDests 와 동일 톤). */
function joinDestTokens(tokens: string[]): string {
  return tokens.join(', ')
}

/**
 * 같은 동물(=case)에 새 목적지 추가.
 *
 * - 이미 같은 목적지가 들어 있으면 no-op (성공으로 반환).
 * - cases.destination 토큰 끝에 push, data.trip_type[dest]=tripType, data.by_dest[dest]={}.
 * - 추가 직후 그 목적지가 active 가 되도록 URL 측에서 ?dest=<신규> 로 분기 (UI 측 책임).
 */
export async function addCaseDestination(
  caseId: string,
  destination: string,
  tripType: TripType = 'round',
): Promise<Result<{ destinations: string[]; added: boolean }>> {
  try {
    const dest = destination.trim()
    if (!dest) return { ok: false, error: '여행지가 비어 있습니다.' }

    const user = await getCurrentUser()
    if (!user) return { ok: false, error: '인증 필요' }

    const { createAdminClient } = await import('@petmove/auth')
    const admin = createAdminClient()

    // 본인 case 검증 — case_customer_links 매칭.
    const { data: link } = await admin
      .from('case_customer_links')
      .select('case_id')
      .eq('case_id', caseId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link) return { ok: false, error: '이 여정에 접근 권한이 없습니다.' }

    const { data: row, error: rowErr } = await admin
      .from('cases')
      .select('*')
      .eq('id', caseId)
      .single()
    if (rowErr || !row) return { ok: false, error: rowErr?.message ?? '여정을 찾을 수 없습니다.' }

    const caseRow = row as CaseRow
    const tokens = parseDestTokens(caseRow.destination)
    if (tokens.includes(dest)) {
      return { ok: true, value: { destinations: tokens, added: false } }
    }
    const data = preserveLegacyJapanReportSignals(caseRow.data ?? {}, caseRow.destination)

    // 완료(has-arrived)된 기존 여정을 지난 여정으로 내림 — **새 목적지가 생길 때만**.
    // (완료 즉시 제거 X — 완료 카드는 진행 중 다른 여정이 없으면 그대로 유지. design §4·§6)
    const byDestAll = {
      ...((data.by_dest as Record<string, Record<string, unknown>> | undefined) ?? {}),
    }
    const tripTypeAll = { ...((data.trip_type as Record<string, TripType> | undefined) ?? {}) }
    const pastJourneys: PastJourneySummary[] = [
      ...((data.past_journeys as PastJourneySummary[] | undefined) ?? []),
    ]
    const today = new Date().toISOString().slice(0, 10)
    const demoted: string[] = []
    let remaining = [...tokens]
    for (const token of tokens) {
      const view = activeDestinationView(caseRow, token)
      if (!resolveDone('has-arrived', view)) continue // 미완료 여정은 그대로 (병렬 유지)
      const viewData = (view.data ?? {}) as Record<string, unknown>
      pastJourneys.push({
        ...summarizeJourney(
          {
            destination: token,
            tripType: tripTypeAll[token] ?? 'round',
            departureDate: (view.departure_date ?? null) as string | null,
            returnDate: (viewData.return_date ?? null) as string | null,
          },
          'done',
          today,
        ),
        // 지우기 전 원본 — 펫무브워크 '지난 여정'의 되돌리기가 이걸로 복원한다.
        snapshot: captureJourneySnapshot({
          destination: token,
          data,
          destinationColumn: caseRow.destination,
          departureColumn: caseRow.departure_date ?? null,
        }),
      })
      delete byDestAll[token]
      delete tripTypeAll[token]
      remaining = remaining.filter((t) => t !== token)
      demoted.push(token)
    }

    // 활성 목적지 상한 — 완료 여정 demote 후 남은 개수가 이미 상한이면 추가 거부.
    // (지난 여정으로 내려간 건 카운트 X. UI 추가 버튼도 같은 상한으로 막지만, 서버에서도 방어.)
    if (remaining.length >= MAX_DESTINATIONS_PER_CASE) {
      return {
        ok: false,
        error: `여행지는 최대 ${MAX_DESTINATIONS_PER_CASE}개까지 추가할 수 있어요.`,
      }
    }

    // 새 목적지 추가
    remaining.push(dest)
    tripTypeAll[dest] = tripType
    byDestAll[dest] = {}
    // 그 목적지의 준비 시작일 = 추가한 날(today). 일정 카드 'N일째' 카운트업이 첫 등록일이 아니라
    // 이 시작일 기준으로 세도록(재이용 고객의 새 여정은 1일째부터). created_at 폴백은 scenario.ts.
    const startedAtAll = {
      ...((data.dest_started_at as Record<string, string> | undefined) ?? {}),
      [dest]: today,
    }
    const nextDest = joinDestTokens(remaining)
    const nextData: Record<string, unknown> = {
      ...data,
      trip_type: tripTypeAll,
      by_dest: byDestAll,
      past_journeys: pastJourneys,
      dest_started_at: startedAtAll,
    }
    const updatePayload: Record<string, unknown> = { destination: nextDest, data: nextData }

    // demote 로 완료 여정을 내린 뒤, 남은(+새) 목적지가 직전 여정의 '공용' 잔존(도착확인·출국일 컬럼)을
    // 물려받지 않게 정리한다. ⚠️ 임시패치 아님 — 영구 로직. 핵심은 **결과가 단일 목적지가 되는 경우**
    // (완료된 유일 여정 자리에 새 목적지): 단일은 읽기 가드(다중 전용)가 적용 안 돼 컬럼/top-level
    // fallback 이 살아있으므로, 안 비우면 새 목적지가 이전 출국일/도착확인을 물려받아 '완료'로 오판된다.
    // (다중 결과는 읽기 가드가 처리하지만, 단일 결과 대비 + 방어로 항상 비운다.) 백신·항체(동물 단위)는 유지.
    if (demoted.length > 0) {
      // top-level scoped 잔존 방어 비움 — B(by_dest 통일) 후 정상 상태엔 없어 보통 no-op이지만,
      // scope 미지정 다중 share-link 등 엣지에서 top-level 에 들어올 수 있어 단일 결과 누수를 막는다.
      for (const k of DESTINATION_SCOPED_FIELD_KEYS) {
        delete nextData[k]
      }
      // 내려간 여정의 도착확인 플래그 제거 — 지난 여정 이동에 따른 demote 정리(누수와 무관, 필수).
      const ac = { ...((nextData.arrival_confirmed as Record<string, unknown> | undefined) ?? {}) }
      for (const t of demoted) delete ac[t]
      nextData.arrival_confirmed = ac
      // 출국일 컬럼 비움 — 새(특히 단일 결과) 목적지가 이전 출국일을 컬럼으로 물려받지 않게(필수).
      updatePayload.departure_date = null
    }

    const { error: updErr } = await admin
      .from('cases')
      .update(updatePayload)
      .eq('id', caseId)
    if (updErr) return { ok: false, error: updErr.message }

    revalidatePath('/me')
    revalidatePath(`/me/animal/${caseId}`)
    revalidatePath('/cases')
    revalidatePath(`/cases/${caseId}/journey`)
    return { ok: true, value: { destinations: remaining, added: true } }
  } catch (e) {
    return { ok: false, error: reportActionError(e, 'destinations.addCaseDestination') }
  }
}

/**
 * 같은 동물(=case)에서 목적지 제거.
 *
 * - cases.destination 에서 토큰 제거, data.trip_type[dest] + data.by_dest[dest] 삭제.
 * - 모든 목적지를 다 제거하면 destination=""(빈 값) — UI 에서 "+ 첫 목적지" 추가 유도.
 * - 본인 case + 토큰 존재 검증.
 */
export async function removeCaseDestination(
  caseId: string,
  destination: string,
): Promise<Result<{ destinations: string[] }>> {
  try {
    const dest = destination.trim()
    if (!dest) return { ok: false, error: '여행지가 비어 있습니다.' }

    const user = await getCurrentUser()
    if (!user) return { ok: false, error: '인증 필요' }

    const { createAdminClient } = await import('@petmove/auth')
    const admin = createAdminClient()

    const { data: link } = await admin
      .from('case_customer_links')
      .select('case_id')
      .eq('case_id', caseId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link) return { ok: false, error: '이 여정에 접근 권한이 없습니다.' }

    const { data: row, error: rowErr } = await admin
      .from('cases')
      .select('destination, data')
      .eq('id', caseId)
      .single()
    if (rowErr || !row) return { ok: false, error: rowErr?.message ?? '여정을 찾을 수 없습니다.' }

    const r = row as { destination: string | null; data: Record<string, unknown> | null }
    const tokens = parseDestTokens(r.destination)
    if (!tokens.includes(dest)) {
      return { ok: true, value: { destinations: tokens } }
    }
    const nextTokens = tokens.filter((t) => t !== dest)
    const nextDest = joinDestTokens(nextTokens)

    const data = preserveLegacyJapanReportSignals(r.data ?? {}, r.destination)
    const tripType = { ...((data.trip_type as Record<string, TripType> | undefined) ?? {}) }
    delete tripType[dest]
    const byDest = { ...((data.by_dest as Record<string, Record<string, unknown>> | undefined) ?? {}) }
    delete byDest[dest]
    const nextData: Record<string, unknown> = { ...data, trip_type: tripType, by_dest: byDest }
    const updatePayload: Record<string, unknown> = { destination: nextDest, data: nextData }

    // 제거 정리 (addCaseDestination demote·finishJourney 와 동일) — 남은(특히 단일 결과) 목적지가
    // 제거된 여정의 공용 잔존(top-level scoped·출국일 컬럼)을 물려받지 않게 비운다. 단일 결과는
    // 읽기 가드(다중 전용)가 없어 컬럼/top-level fallback 이 살아 있으므로, 안 비우면 남은 목적지가
    // 이전 출국일을 물려받아 D-day·항공권 안내가 유령 데이터로 뜬다(2026-07-14 스페인 D-261 버그).
    for (const k of DESTINATION_SCOPED_FIELD_KEYS) delete nextData[k]
    updatePayload.departure_date = null
    // 제거된 목적지의 키 맵 정리 — 같은 목적지를 나중에 다시 추가할 때 stale 도착확인이
    // 유령 '완료'를 만들지 않게 한다(prompt dismiss 앵커도 함께).
    const ac = { ...((nextData.arrival_confirmed as Record<string, unknown> | undefined) ?? {}) }
    delete ac[dest]
    nextData.arrival_confirmed = ac
    const cpd = {
      ...((nextData.completion_prompt_dismissed as Record<string, unknown> | undefined) ?? {}),
    }
    delete cpd[dest]
    nextData.completion_prompt_dismissed = cpd

    const { error: updErr } = await admin
      .from('cases')
      .update(updatePayload)
      .eq('id', caseId)
    if (updErr) return { ok: false, error: updErr.message }

    revalidatePath('/me')
    revalidatePath(`/me/animal/${caseId}`)
    revalidatePath('/cases')
    revalidatePath(`/cases/${caseId}/journey`)
    return { ok: true, value: { destinations: nextTokens } }
  } catch (e) {
    return { ok: false, error: reportActionError(e, 'destinations.removeCaseDestination') }
  }
}

/**
 * 한 목적지의 왕복/편도 토글. data.trip_type[dest] 만 갱신.
 * 설정 > 동물 편집(destination-chips → use-animal-edit-form)이 호출.
 * (구 TravelFormSections 는 2026-08-01 dead code 정리로 삭제됨.)
 */
export async function setCaseDestinationTripType(
  caseId: string,
  destination: string,
  tripType: TripType,
): Promise<Result<true>> {
  try {
    const dest = destination.trim()
    if (!dest) return { ok: false, error: '여행지가 비어 있습니다.' }

    const user = await getCurrentUser()
    if (!user) return { ok: false, error: '인증 필요' }

    const { createAdminClient } = await import('@petmove/auth')
    const admin = createAdminClient()

    const { data: link } = await admin
      .from('case_customer_links')
      .select('case_id')
      .eq('case_id', caseId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link) return { ok: false, error: '이 여정에 접근 권한이 없습니다.' }

    const { data: row, error: rowErr } = await admin
      .from('cases')
      .select('data, destination')
      .eq('id', caseId)
      .single()
    if (rowErr || !row) return { ok: false, error: rowErr?.message ?? '여정을 찾을 수 없습니다.' }
    const typedRow = row as { data: Record<string, unknown> | null; destination: string | null }
    const data = (typedRow.data ?? {}) as Record<string, unknown>
    const nextTripType: Record<string, TripType> = {
      ...((data.trip_type as Record<string, TripType> | undefined) ?? {}),
      [dest]: tripType,
    }
    let nextData: Record<string, unknown> = { ...data, trip_type: nextTripType }

    // 편도로 전환하면 귀국편(귀국일·미정 플래그)을 제거 — 편도엔 귀국 leg 가 없다.
    // (안 지우면 잔존 귀국일이 항공권 '출국 ≤ 귀국' 검증에 걸려 출국일 변경을 막는다.)
    if (tripType === 'one_way') {
      if (parseDestTokens(typedRow.destination).length > 1) {
        // 다중 목적지 — 이 목적지 칸만 명시적 비움(null sentinel). top-level 은 타 목적지 것일 수 있어 보존.
        nextData = writeByDestValue(nextData, dest, 'return_date', null)
        nextData = writeByDestValue(nextData, dest, 'return_undecided', null)
      } else {
        // 단일 목적지 — top-level 저장이라 직접 제거.
        delete nextData.return_date
        delete nextData.return_undecided
      }
    }

    const { error: updErr } = await admin
      .from('cases')
      .update({ data: nextData })
      .eq('id', caseId)
    if (updErr) return { ok: false, error: updErr.message }

    revalidatePath('/me')
    revalidatePath(`/me/animal/${caseId}`)
    revalidatePath('/cases')
    revalidatePath(`/cases/${caseId}/journey`)
    return { ok: true, value: true }
  } catch (e) {
    return { ok: false, error: reportActionError(e, 'destinations.setCaseDestinationTripType') }
  }
}

/**
 * 한 case(동물)의 '함께 준비'(co_progress) 토글 — data.co_progress 만 갱신, 즉시 저장.
 * 목적지 카드의 SegmentField "함께 준비" 가 호출 (왕복·편도와 동일하게 즉시 반영).
 *
 * 값은 케이스 단위 1개 — DB 트리거 cases_sync_co_progress 가 같은 보호자(이름+전화) 형제에게
 * 절차·일정을 부분 연동(동시값만)한다. 트리거는 보호자 단위라 목적지 무관 — 이 토글의
 * 목적지별 노출은 UI 차원이고, 켜고 끄는 값 자체는 동물 1마리에 1개다.
 */
export async function setCaseCoProgress(
  caseId: string,
  value: boolean,
): Promise<Result<true>> {
  try {
    const user = await getCurrentUser()
    if (!user) return { ok: false, error: '인증 필요' }

    const { createAdminClient } = await import('@petmove/auth')
    const admin = createAdminClient()

    const { data: link } = await admin
      .from('case_customer_links')
      .select('case_id')
      .eq('case_id', caseId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link) return { ok: false, error: '이 여정에 접근 권한이 없습니다.' }

    const { data: row, error: rowErr } = await admin
      .from('cases')
      .select('data')
      .eq('id', caseId)
      .single()
    if (rowErr || !row) return { ok: false, error: rowErr?.message ?? '여정을 찾을 수 없습니다.' }
    const data = ((row as { data: Record<string, unknown> | null }).data ?? {}) as Record<
      string,
      unknown
    >
    const nextData = { ...data, co_progress: value }

    const { error: updErr } = await admin
      .from('cases')
      .update({ data: nextData })
      .eq('id', caseId)
    if (updErr) return { ok: false, error: updErr.message }

    revalidatePath('/me')
    revalidatePath(`/me/animal/${caseId}`)
    revalidatePath('/cases')
    revalidatePath(`/cases/${caseId}/journey`)
    return { ok: true, value: true }
  } catch (e) {
    return { ok: false, error: reportActionError(e, 'destinations.setCaseCoProgress') }
  }
}

/**
 * 완료 확인 prompt 를 "진행 중"으로 닫음 — 그 목적지의 기준 날짜(anchorDate)를 기록.
 * 같은 anchorDate 면 재발동 안 함. 출국/귀국일이 바뀌면 anchorDate 가 변해 다시 뜬다. (design §4.2)
 */
export async function dismissCompletionPrompt(
  caseId: string,
  destination: string,
  anchorDate: string,
): Promise<Result<true>> {
  try {
    const dest = destination.trim()
    if (!dest) return { ok: false, error: '여행지가 비어 있습니다.' }

    const user = await getCurrentUser()
    if (!user) return { ok: false, error: '인증 필요' }

    const { createAdminClient } = await import('@petmove/auth')
    const admin = createAdminClient()

    const { data: link } = await admin
      .from('case_customer_links')
      .select('case_id')
      .eq('case_id', caseId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link) return { ok: false, error: '이 여정에 접근 권한이 없습니다.' }

    const { data: row, error: rowErr } = await admin
      .from('cases')
      .select('data')
      .eq('id', caseId)
      .single()
    if (rowErr || !row) return { ok: false, error: rowErr?.message ?? '여정을 찾을 수 없습니다.' }

    const data = ((row as { data: Record<string, unknown> | null }).data ?? {}) as Record<
      string,
      unknown
    >
    const dismissed = {
      ...((data.completion_prompt_dismissed as Record<string, string> | undefined) ?? {}),
      [dest]: anchorDate,
    }
    const nextData = { ...data, completion_prompt_dismissed: dismissed }

    const { error: updErr } = await admin
      .from('cases')
      .update({ data: nextData })
      .eq('id', caseId)
    if (updErr) return { ok: false, error: updErr.message }

    revalidatePath(`/cases/${caseId}/journey`)
    return { ok: true, value: true }
  } catch (e) {
    return { ok: false, error: reportActionError(e, 'destinations.dismissCompletionPrompt') }
  }
}

/**
 * 보호자 완료 확인 — '잘 다녀왔어요'. 도착 확인 플래그를 목적지별로 set → has-arrived 가
 * 인정 → 완료 카드(도착 배너)가 뜬다. **여정을 제거하지 않는다** (지난 여정 이동은
 * 새 목적지 추가 시 / 스태프 전환). design journey-lifecycle §4.2
 */
export async function confirmArrival(caseId: string, destination: string): Promise<Result<true>> {
  try {
    const dest = destination.trim()
    if (!dest) return { ok: false, error: '여행지가 비어 있습니다.' }

    const user = await getCurrentUser()
    if (!user) return { ok: false, error: '인증 필요' }

    const { createAdminClient } = await import('@petmove/auth')
    const admin = createAdminClient()

    const { data: link } = await admin
      .from('case_customer_links')
      .select('case_id')
      .eq('case_id', caseId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link) return { ok: false, error: '이 여정에 접근 권한이 없습니다.' }

    const { data: row, error: rowErr } = await admin
      .from('cases')
      .select('data')
      .eq('id', caseId)
      .single()
    if (rowErr || !row) return { ok: false, error: rowErr?.message ?? '여정을 찾을 수 없습니다.' }

    const data = ((row as { data: Record<string, unknown> | null }).data ?? {}) as Record<
      string,
      unknown
    >
    const arrival = {
      ...((data.arrival_confirmed as Record<string, boolean> | undefined) ?? {}),
      [dest]: true,
    }
    const nextData = { ...data, arrival_confirmed: arrival }

    const { error: updErr } = await admin
      .from('cases')
      .update({ data: nextData })
      .eq('id', caseId)
    if (updErr) return { ok: false, error: updErr.message }

    revalidatePath('/me')
    revalidatePath('/cases')
    revalidatePath(`/cases/${caseId}/journey`)
    return { ok: true, value: true }
  } catch (e) {
    return { ok: false, error: reportActionError(e, 'destinations.confirmArrival') }
  }
}

/** 되돌리기(undo)용 스냅샷 — finishJourney 직전의 그 목적지 상태. */
export interface JourneySnapshot {
  /** 직전 destination 컬럼 전체(토큰 순서 복원용). */
  prevDestination: string | null
  /** 직전 departure_date 컬럼. */
  prevDeparture: string | null
  /** by_dest[dest] 직전 값. */
  byDestEntry: Record<string, unknown> | null
  /** trip_type[dest] 직전 값. */
  tripType: TripType | null
  /** arrival_confirmed[dest] 직전 값. */
  arrivalConfirmed: boolean
}

/**
 * 여정 마무리 — 완료된 한 목적지를 지난 여정(past_journeys)으로 내림.
 *
 * 보호자가 완료 카드의 '여정 마무리하기'로 호출. addCaseDestination 의 demote 로직과 동일한
 * 정리(요약 push + by_dest/trip_type/arrival_confirmed/completion_prompt_dismissed 정리 +
 * 단일화 시 top-level scoped 잔존·출국일 컬럼 비움)를 **그 한 목적지에만** 적용한다.
 *
 * 안전장치(design §6 "다른 여정 없음 → 그대로 유지"): 진행/완료 막론 다른 목적지가 하나도 안
 * 남으면 거부 — 유일한 여정이 사라지지 않게(과거 '즉시 제거' 사고 방지).
 * feedback(목적지 키 맵)은 건드리지 않아 마무리 후에도 그 목적지 의견은 보존된다.
 */
export async function finishJourney(
  caseId: string,
  destination: string,
): Promise<Result<{ destinations: string[] }>> {
  try {
    const dest = destination.trim()
    if (!dest) return { ok: false, error: '여행지가 비어 있습니다.' }

    const user = await getCurrentUser()
    if (!user) return { ok: false, error: '인증 필요' }

    const { createAdminClient } = await import('@petmove/auth')
    const admin = createAdminClient()

    const { data: link } = await admin
      .from('case_customer_links')
      .select('case_id')
      .eq('case_id', caseId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link) return { ok: false, error: '이 여정에 접근 권한이 없습니다.' }

    const { data: row, error: rowErr } = await admin
      .from('cases')
      .select('*')
      .eq('id', caseId)
      .single()
    if (rowErr || !row) return { ok: false, error: rowErr?.message ?? '여정을 찾을 수 없습니다.' }

    const caseRow = row as CaseRow
    const tokens = parseDestTokens(caseRow.destination)
    if (!tokens.includes(dest)) {
      return { ok: true, value: { destinations: tokens } } // 이미 내려감 — no-op
    }
    if (tokens.length < 2) {
      return {
        ok: false,
        error: '진행 중인 다른 여정이 있을 때만 마무리할 수 있어요.',
      }
    }
    const view = activeDestinationView(caseRow, dest)
    if (!resolveDone('has-arrived', view)) {
      return { ok: false, error: '아직 완료되지 않은 여정이에요.' }
    }

    const data = preserveLegacyJapanReportSignals(caseRow.data ?? {}, caseRow.destination)
    const byDest = { ...((data.by_dest as Record<string, Record<string, unknown>> | undefined) ?? {}) }
    const tripType = { ...((data.trip_type as Record<string, TripType> | undefined) ?? {}) }
    const pastJourneys: PastJourneySummary[] = [
      ...((data.past_journeys as PastJourneySummary[] | undefined) ?? []),
    ]
    const today = new Date().toISOString().slice(0, 10)
    const viewData = (view.data ?? {}) as Record<string, unknown>
    pastJourneys.push({
      ...summarizeJourney(
        {
          destination: dest,
          tripType: tripType[dest] ?? 'round',
          departureDate: (view.departure_date ?? null) as string | null,
          returnDate: (viewData.return_date ?? null) as string | null,
        },
        'done',
        today,
      ),
      // 지우기 전 원본 — 토스트가 사라진 뒤에도 펫무브워크에서 되돌릴 수 있게.
      snapshot: captureJourneySnapshot({
        destination: dest,
        data,
        destinationColumn: caseRow.destination,
        departureColumn: caseRow.departure_date ?? null,
      }),
    })
    delete byDest[dest]
    delete tripType[dest]
    const remaining = tokens.filter((t) => t !== dest)
    const nextDest = joinDestTokens(remaining)

    const nextData: Record<string, unknown> = {
      ...data,
      trip_type: tripType,
      by_dest: byDest,
      past_journeys: pastJourneys,
    }
    const updatePayload: Record<string, unknown> = { destination: nextDest, data: nextData }

    // demote 정리 (addCaseDestination 와 동일) — 남은(특히 단일 결과) 목적지가 내려간 여정의
    // 공용 잔존(top-level scoped·도착확인·출국일 컬럼)을 물려받지 않게.
    for (const k of DESTINATION_SCOPED_FIELD_KEYS) delete nextData[k]
    const ac = { ...((nextData.arrival_confirmed as Record<string, unknown> | undefined) ?? {}) }
    delete ac[dest]
    nextData.arrival_confirmed = ac
    const cpd = {
      ...((nextData.completion_prompt_dismissed as Record<string, unknown> | undefined) ?? {}),
    }
    delete cpd[dest]
    nextData.completion_prompt_dismissed = cpd
    updatePayload.departure_date = null

    const { error: updErr } = await admin
      .from('cases')
      .update(updatePayload)
      .eq('id', caseId)
    if (updErr) return { ok: false, error: updErr.message }

    revalidatePath('/me')
    revalidatePath(`/me/animal/${caseId}`)
    revalidatePath('/cases')
    revalidatePath(`/cases/${caseId}/journey`)
    return { ok: true, value: { destinations: remaining } }
  } catch (e) {
    return { ok: false, error: reportActionError(e, 'destinations.finishJourney') }
  }
}

/**
 * 여정 마무리 되돌리기(undo) — finishJourney 직전 스냅샷으로 그 목적지를 진행 중으로 복원.
 * 마무리 직후 토스트의 '되돌리기'가 호출. 그 목적지 키들만 되돌리고 방금 추가한 past_journeys
 * 비석 1건을 제거한다(다른 목적지는 안 건드림).
 */
export async function restoreJourney(
  caseId: string,
  destination: string,
  snapshot: JourneySnapshot,
): Promise<Result<{ destinations: string[] }>> {
  try {
    const dest = destination.trim()
    if (!dest) return { ok: false, error: '여행지가 비어 있습니다.' }

    const user = await getCurrentUser()
    if (!user) return { ok: false, error: '인증 필요' }

    const { createAdminClient } = await import('@petmove/auth')
    const admin = createAdminClient()

    const { data: link } = await admin
      .from('case_customer_links')
      .select('case_id')
      .eq('case_id', caseId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!link) return { ok: false, error: '이 여정에 접근 권한이 없습니다.' }

    const { data: row, error: rowErr } = await admin
      .from('cases')
      .select('destination, data')
      .eq('id', caseId)
      .single()
    if (rowErr || !row) return { ok: false, error: rowErr?.message ?? '여정을 찾을 수 없습니다.' }

    const r = row as { destination: string | null; data: Record<string, unknown> | null }
    const tokens = parseDestTokens(r.destination)
    if (tokens.includes(dest)) {
      return { ok: true, value: { destinations: tokens } } // 이미 복원됨 — no-op
    }
    const data = (r.data ?? {}) as Record<string, unknown>

    const byDest = { ...((data.by_dest as Record<string, Record<string, unknown>> | undefined) ?? {}) }
    if (snapshot.byDestEntry && typeof snapshot.byDestEntry === 'object') {
      byDest[dest] = snapshot.byDestEntry
    }
    const tripType = { ...((data.trip_type as Record<string, TripType> | undefined) ?? {}) }
    if (snapshot.tripType === 'round' || snapshot.tripType === 'one_way') {
      tripType[dest] = snapshot.tripType
    }
    const arrival = { ...((data.arrival_confirmed as Record<string, boolean> | undefined) ?? {}) }
    if (snapshot.arrivalConfirmed) arrival[dest] = true

    // 방금 추가한 비석(목적지 일치 + done) 마지막 1건 제거.
    const past = [...((data.past_journeys as PastJourneySummary[] | undefined) ?? [])]
    for (let i = past.length - 1; i >= 0; i--) {
      if (past[i]?.destination === dest && past[i]?.outcome === 'done') {
        past.splice(i, 1)
        break
      }
    }

    const nextData: Record<string, unknown> = {
      ...data,
      by_dest: byDest,
      trip_type: tripType,
      arrival_confirmed: arrival,
      past_journeys: past,
    }

    // 토큰 순서 복원 — 스냅샷의 직전 destination 컬럼 전체를 그대로 되돌린다(없으면 append).
    const snapTokens = parseDestTokens(snapshot.prevDestination)
    const nextDest = snapTokens.includes(dest) ? snapshot.prevDestination ?? '' : joinDestTokens([...tokens, dest])

    const { error: updErr } = await admin
      .from('cases')
      .update({ destination: nextDest, data: nextData, departure_date: snapshot.prevDeparture ?? null })
      .eq('id', caseId)
    if (updErr) return { ok: false, error: updErr.message }

    revalidatePath('/me')
    revalidatePath(`/me/animal/${caseId}`)
    revalidatePath('/cases')
    revalidatePath(`/cases/${caseId}/journey`)
    return { ok: true, value: { destinations: parseDestTokens(nextDest) } }
  } catch (e) {
    return { ok: false, error: reportActionError(e, 'destinations.restoreJourney') }
  }
}
