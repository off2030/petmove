// 홈페이지와 고객 화면이 함께 읽는 의뢰 비용표 (만원).
export const CARE_COST = {
  japan: '50~60', singapore: '76~92', eu: '36~46',
  thailand: { round: '20~60', one_way: '20~32' },
  philippines: { round: '20~60', one_way: '20~32' },
  online: '15만원 정도',
}

const ONE_OR_TWO_MONTHS = { one_way: '1개월', round: '2개월' } as const
const US_CANADA_PERIOD = { one_way: '2주', round: '2개월' } as const
type Trip = 'one_way' | 'round'

/**
 * 목적지별 비용·기간 — **사업 판단 값이라 코드가 만들 수 없는 유일한 부분**.
 *
 * 나머지(포함 항목·소개문·절차)는 전부 프로파일에서 파생되므로, 새 여행지를 추가할 때
 * 여기에 두 값만 채우면 맡기기 상세가 완성된다. 안 채우면 FAQ 가 '상담 후 안내'로 답한다
 * — 가상의 숫자를 지어내지 않는다. (명시 항목이 있는 나라는 각 블록의 cost·period 가 우선.)
 *
 * period는 운영 기준에 따른 예상 준비 기간이다. 편도와 왕복이 다르면 각각 지정한다.
 */
export const DEST_PRICING: Record<string, { offlineCost?: string; period?: string | Record<Trip, string> }> = {
  // 중국 — 광견병 2회(30일 간격 권고) + 항체검사. 항체검사 후 대기 기간이 없어 EU(3개월 대기)보다 짧다.
  china: { offlineCost: '36~52', period: '약 2개월' },

  // ── 아시아 ────────────────────────────────────────────────
  // 수입 허가 신청(APHIA e-permit)을 로잔이 대행하게 되며 상·하한 +5만원(2026-08-03 사용자 지정).
  taiwan: { offlineCost: '45~56', period: '최소 4~5개월' },
  // 기간은 www 홍콩 가이드 문장 그대로 — '홍콩 입국 준비는 최소 1.5~2개월 걸립니다'
  // (2026-07-26 확인. 구 주석 '문장 없음'은 사실이 아니었다).
  hongkong: { offlineCost: '21~27', period: '최소 1.5~2개월' },
  singapore: { offlineCost: '76~92' }, // 웹 가이드에 기간 문장 없음
  malaysia: { offlineCost: '14~54', period: '2개월' },
  indonesia: { offlineCost: '40~51', period: '2개월' },
  vietnam: { offlineCost: '36~46', period: ONE_OR_TWO_MONTHS },
  cambodia: { offlineCost: '36~46', period: ONE_OR_TWO_MONTHS },
  mongolia: { offlineCost: '36~46', period: ONE_OR_TWO_MONTHS },
  india: { offlineCost: '24~58', period: ONE_OR_TWO_MONTHS },
  uzbekistan: { offlineCost: '36~46', period: ONE_OR_TWO_MONTHS },

  // ── 유럽·중동·아프리카 ────────────────────────────────────
  ukraine: { offlineCost: '36~46', period: '4개월' },
  // 종합백신까지 필요해 다른 4국(36~46)보다 상단이 높다(사용자 지정 2026-07-22: 36~49).
  kazakhstan: { offlineCost: '36~49', period: ONE_OR_TWO_MONTHS },
  russia: { offlineCost: '15~49', period: ONE_OR_TWO_MONTHS },
  israel: { offlineCost: '45~56', period: '최소 1~2개월' },
  uae: { offlineCost: '10~27', period: '최소 1~2개월' },
  turkey: { offlineCost: '36~49', period: '최소 1~2개월' },
  morocco: { offlineCost: '36~46', period: '최소 1~2개월' },
  south_africa: { offlineCost: '95~107' }, // 웹 가이드 문서 자체가 없음

  // ── 아메리카 ──────────────────────────────────────────────
  usa: { offlineCost: '10~51', period: US_CANADA_PERIOD },
  hawaii: { offlineCost: '36~63' }, // '추가 1~2개월' 언급만 있어 기본 기간 도출 불가
  guam: { offlineCost: '45~64', period: '최소 5~6개월' },
  canada: { offlineCost: '36~46', period: US_CANADA_PERIOD },
  mexico: { offlineCost: '36~46', period: ONE_OR_TWO_MONTHS },
  brazil: { offlineCost: '36~46', period: ONE_OR_TWO_MONTHS },
  argentina: { offlineCost: '36~46', period: ONE_OR_TWO_MONTHS },

  // ── 오세아니아 ────────────────────────────────────────────
  // 광견병 항체검사 후 180일 대기가 필수라 준비가 가장 길다.
  australia: { offlineCost: '107~142', period: '8개월' },
  // 기간은 인증 6개월 하한만 보고 '최소 6개월'로 적혀 있었는데, 1차 접종이면 접종 6개월 +
  //   채혈·허가·계류 예약이 뒤에 붙는다 → 7~8개월(2026-07-30 사용자 지정).
  new_zealand: { offlineCost: '126~149', period: '최소 7~8개월' },
}
// 기간 표기와 상세 가이드의 전제가 다른 곳은 검토 후 다시 노출한다.
export const REVIEW_PERIOD = new Set(['taiwan', 'guam', 'turkey'])

// 앱 오프라인 올케어와 데모 검색이 같은 기간을 사용한다. 검역상 최단 출국일과는 다르다.
export const CARE_PERIOD = {
  japan: '최소 6~7개월',
  singapore: '4개월',
  thailand: ONE_OR_TWO_MONTHS,
  philippines: { one_way: '최소 1~4주', round: '최소 2~6주' },
  eu: '최소 3~4개월',
} as const

export function destinationPeriod(key: string, trip: Trip) {
  const period = DEST_PRICING[key]?.period
  return typeof period === 'string' ? period : period?.[trip]
}

export function carePeriod(slug: string, trip: Trip) {
  if (REVIEW_PERIOD.has(slug)) return undefined
  if (slug === 'thailand' || slug === 'philippines') return CARE_PERIOD[slug][trip]
  if (slug === 'japan' || slug === 'singapore') return CARE_PERIOD[slug]
  if (slug === 'eu' || slug === 'switzerland') return CARE_PERIOD.eu
  return destinationPeriod(slug === 'newzealand' ? 'new_zealand' : slug, trip)
}
