/**
 * 사용자 정의(조직별) 목적지 오버라이드.
 * `organization_settings.destination_overrides` JSONB 에 저장.
 *
 * 기본 destination-config.ts (DESTINATION_OVERRIDES) 보다 우선 적용.
 * 키워드 매칭은 substring (대소문자 무시) — 기존 함수와 동일.
 */

export type SpeciesFilter = 'dog' | 'cat'

/** 한 목적지가 갖는 백신/검사 항목 1개 — 종 필터 옵션. */
export interface DestinationVaccineEntry {
  /** 'rabies' | 'rabies_titer' | 'general' | 'civ' | 'kennel' | 'covid' | 'infectious_disease' | 'external_parasite' | 'internal_parasite' | 'heartworm' */
  key: string
  /**
   * 미지정 → 모든 종(개·고양이)에 표시.
   * 'dog' → 개 케이스에서만 표시.
   * 'cat' → 고양이 케이스에서만 표시.
   */
  species?: SpeciesFilter
}

/** 한 목적지가 갖는 추가정보 필드 1개 — 종 필터 옵션. (예: address_overseas) */
export interface DestinationExtraFieldEntry {
  key: string
  species?: SpeciesFilter
}

/**
 * 추가정보 필드 메타.
 * 각 country-specific 컴포넌트(JapanExtraField 등)에 흩어져 있던 필드를 일반화해서 정리.
 * 케이스 데이터는 `data.{key}` (top-level) 에 저장됨 — 하드코딩 country_extra 와 별개 경로.
 */
export type ExtraFieldType = 'text' | 'date' | 'time' | 'email' | 'longtext' | 'select'

export interface ExtraFieldOption {
  value: string
  label: string
}

export interface ExtraFieldDef {
  key: string
  label: string
  type: ExtraFieldType
  placeholder?: string
  options?: ExtraFieldOption[]
  /** 같은 group 값을 가진 필드들은 상세페이지에서 한 박스로 묶여 표시. */
  group?: string
  /** group 내부에서 표시할 짧은 라벨 (예: "입국일" → "날짜"). 없으면 label 사용. */
  shortLabel?: string
}

const TRANSPORT_OPTIONS: ExtraFieldOption[] = [
  { value: 'Checked-baggage', label: 'Hand luggage (Checked-baggage)' },
  { value: 'Carry-on', label: 'Hand luggage (Carry-on)' },
  { value: 'Cargo', label: 'Cargo' },
  { value: 'Cargo(Sea)', label: 'Cargo (Sea)' },
]

/** Switzerland(BLV) 신청서가 허용하는 입국공항 — Zürich/Geneva/Basel. PDF mapping checkbox 값과 동일. */
export const SWISS_ENTRY_AIRPORT_OPTIONS: ExtraFieldOption[] = [
  { value: 'zurich', label: 'Zürich' },
  { value: 'geneva', label: 'Geneva' },
  { value: 'basel', label: 'Basel' },
]

/** 태국 검역소·도착공항 — Bangkok(BKK)/Phuket(HKT)/Chiang Mai(CNX). 값은 Form R.11 quarantine_location 과 동일. */
export const THAILAND_ENTRY_AIRPORT_OPTIONS: ExtraFieldOption[] = [
  { value: 'Bangkok', label: 'Bangkok (BKK)' },
  { value: 'Phuket', label: 'Phuket (HKT)' },
  { value: 'Chiang Mai', label: 'Chiang Mai (CNX)' },
]

/** 뉴질랜드 개·고양이 입국이 허용된 두 공항. 서류 출력은 이 IATA 코드를 공항명으로 변환한다. */
export const NEW_ZEALAND_ENTRY_AIRPORT_OPTIONS: ExtraFieldOption[] = [
  { value: 'AKL', label: '오클랜드 (AKL)' },
  { value: 'CHC', label: '크라이스트처치 (CHC)' },
]

export const EXTRA_FIELD_DEFS: Record<string, ExtraFieldDef> = {
  in_coat_markings: { key: 'in_coat_markings', label: '인도 증명서 피모·특징 (영문)', type: 'text', placeholder: 'Long coat; distinguishing marks, if any' },
  in_travel_history: { key: 'in_travel_history', label: '최근 2년 방문국가·기간 (영문)', type: 'longtext', placeholder: '방문국가와 기간. 해외 방문이 없으면 확인 후 None 입력' },
  // ── 연락처 / 주소 ──
  address_overseas: { key: 'address_overseas', label: '해외주소', type: 'text' },
  nz_importer_name: { key: 'nz_importer_name', label: '수입자 영문명', type: 'text', placeholder: 'Name of importer (consignee)' },
  nz_lepto_method: { key: 'nz_lepto_method', label: '렙토스피라 준비 방법', type: 'select', options: [
    { value: 'mat', label: 'Canicola MAT 검사' }, { value: 'doxycycline', label: '독시사이클린 연속 14일 치료' },
  ] },
  nz_lepto_start: { key: 'nz_lepto_start', label: '독시사이클린 실제 투약 시작일', type: 'date' },
  nz_lepto_end: { key: 'nz_lepto_end', label: '독시사이클린 실제 투약 종료일', type: 'date' },
  nz_lepto_weight: { key: 'nz_lepto_weight', label: '치료 당시 체중 (kg)', type: 'text' },
  nz_lepto_daily_dose: { key: 'nz_lepto_daily_dose', label: '독시사이클린 실제 일일 투여량', type: 'text', placeholder: '예: 220 mg/day (10 mg/kg/day)' },
  nz_lepto_prescription_date: { key: 'nz_lepto_prescription_date', label: '독시사이클린 처방일', type: 'date' },
  nz_lepto_certificate_date: { key: 'nz_lepto_certificate_date', label: '치료확인서 발급일', type: 'date' },
  nz_desexing_date: { key: 'nz_desexing_date', label: '중성화 수술일 (확인된 경우)', type: 'date' },
  nz_desexing_evidence: { key: 'nz_desexing_evidence', label: '중성화 확인 근거 (영문)', type: 'text', placeholder: 'Surgical record / clinical examination' },
  nz_desexing_certificate_date: { key: 'nz_desexing_certificate_date', label: '중성화 증명서 발급일', type: 'date' },
  postal_code: { key: 'postal_code', label: '우편번호', type: 'text' },
  email: { key: 'email', label: '이메일', type: 'email' },
  overseas_phone: { key: 'overseas_phone', label: '해외 전화번호', type: 'text', placeholder: '+1-...' },
  // (us_dog_rabies_risk_history·us_destination_state·us_state_requirements_confirmed 는
  //  2026-07-26 카드 삭제와 함께 제거 — 미국 '입국 경로'·'도착 주 규정' 카드 전용 필드였다.)
  // ── ID / 여권 ──
  passport_number: { key: 'passport_number', label: '여권번호', type: 'text', placeholder: 'M12345678' },
  passport_expiry_date: { key: 'passport_expiry_date', label: '여권 만료일', type: 'date' },
  passport_issuer: { key: 'passport_issuer', label: '발급기관', type: 'text', placeholder: 'Ministry of Foreign Affairs' },
  passport_issuing_country: { key: 'passport_issuing_country', label: '발급국가', type: 'text', placeholder: 'Republic of Korea' },
  holder_birth_date: { key: 'holder_birth_date', label: '소지자 생년월일', type: 'date' },
  // ── 증명서 / 허가 ──
  certificate_no: { key: 'certificate_no', label: 'EQC No.', type: 'text' },
  permit_no: { key: 'permit_no', label: '수입허가번호', type: 'text' },
  tw_permit_rabies_date: { key: 'tw_permit_rabies_date', label: '수입허가서 광견병 접종일 (최신 접종과 다를 때)', type: 'date' },
  // 호주 마이크로칩 인증 경로 — 어느 증명서(AU/AU 2/AU 3)를 발급할지 정한다(au-identity-option.ts).
  id_option: {
    key: 'id_option',
    label: 'ID',
    type: 'select',
    options: [
      { value: 'id', label: 'ID 받음' },
      { value: 'exported', label: '호주에서 출국' },
      { value: 'none', label: 'ID 안 받음' },
    ],
  },
  id_date: { key: 'id_date', label: 'ID 날짜', type: 'date' },
  // 뉴질랜드 마이크로칩 인증 2차 — 채혈이 출국 3~6개월 전이면 인증을 두 번 받는다(IHS 1.11(4)).
  //   1차는 id_date 를 그대로 쓴다(펫무브워크 상세에서 뉴질랜드는 'ID 1차 날짜'로 표시).
  id_date_2: { key: 'id_date_2', label: 'ID 2차 날짜', type: 'date' },
  sample_received_date: { key: 'sample_received_date', label: '검체 접수일', type: 'date' },
  // ── 절차 ──
  // EU 촌충국가(영국·아일랜드·몰타·노르웨이·핀란드)의 praziquantel 투여 시각.
  // 구충일은 절차정보의 internal_parasite_dates 에 저장되고, 시각은 별도로 추가정보 영역에 표시.
  deworming_time: { key: 'deworming_time', label: '구충시간', type: 'time', placeholder: '00:00' },
  // ── 출국 항공편 (그룹) — 한국 출발 → 도착국 도착. 보호자 시점으로 라벨 통일.
  //    표시 순서: 날짜 → 항공편명 → 출발/도착공항 → 운송방법 → 시간. ──
  //
  // departure_flight_date: 항공권에 적힌 한국 **출발일**. 케이스의 departure_date 컬럼과
  //    양방향 sync 되며, sync 를 실제로 거는 건 `org_auto_fill_rules` **시드 마이그레이션**이다.
  //    (출발시간은 한일 같은 날 노선엔 불필요해 미사용.)
  //
  //    ⚠️ 이 키를 새 목적지의 extraFields 에 넣으면 **시드도 같이 추가**해야 한다. 안 하면
  //    화면엔 출발일 칸이 생기는데 출국일 컬럼이 영영 안 채워져, 목록 정렬·D-day·신고 탭
  //    자동 포함이 그 케이스를 통째로 놓친다(하와이 2026-08-18, 태국 2026-08-24 가 그랬다).
  //    `pnpm lint` 의 `lint-departure-sync.ts` 가 이 짝을 강제한다 — 본보기 시드는
  //    20260824000002_seed_report_departure_sync_rules.sql.
  //    2026-08-24 기준 신고국 14개 전부가 이 키를 쓴다(정보 요청 링크로 출발일을 받기 위해).
  // entry_date / entry_time: 도착국 **도착일·도착시간**. 시차 큰 destination(스위스·태국·미국·하와이)
  //    에서 출국일과 다른 날일 수 있는 경우에 사용. 일본은 사용하지 않음.
  departure_flight_date: { key: 'departure_flight_date', label: '출발일', type: 'date', group: '출국 항공편', shortLabel: '날짜' },
  entry_date: { key: 'entry_date', label: '도착일', type: 'date', group: '출국 항공편', shortLabel: '날짜' },
  entry_flight_number: { key: 'entry_flight_number', label: '항공편명', type: 'text', placeholder: 'KE659', group: '출국 항공편', shortLabel: '항공편명' },
  entry_departure_airport: { key: 'entry_departure_airport', label: '출발공항', type: 'text', placeholder: 'ICN', group: '출국 항공편', shortLabel: '출발공항' },
  entry_airport: { key: 'entry_airport', label: '도착공항', type: 'text', placeholder: 'NRT', group: '출국 항공편', shortLabel: '도착공항' },
  entry_transport: { key: 'entry_transport', label: '운송방법', type: 'select', options: TRANSPORT_OPTIONS, group: '출국 항공편', shortLabel: '운송방법' },
  entry_time: { key: 'entry_time', label: '도착시간', type: 'time', placeholder: 'HH:mm', group: '출국 항공편', shortLabel: '시간' },
  entry_purpose: {
    key: 'entry_purpose',
    label: '입국목적',
    type: 'select',
    options: [
      { value: 'temporary', label: '임시 (Temporary)' },
      { value: 'relocation', label: '이주 (Relocation)' },
      { value: 'reentry', label: '재입국 (Reentry)' },
    ],
  },
  quarantine_location: { key: 'quarantine_location', label: '검역소·도착지', type: 'text' },
  cropped: {
    key: 'cropped',
    label: '단미·단이',
    type: 'select',
    options: [
      { value: 'no', label: '없음' },
      { value: 'tail', label: '단미 (꼬리)' },
      { value: 'ears', label: '단이 (귀)' },
      { value: 'both', label: '둘 다' },
    ],
  },
  // ── 귀국 항공편 (그룹, 일본 reentry 등) — 도착국 출발 → 한국 귀국.
  //    표시 순서: 날짜 → 항공편명 → 출발/도착공항 → 운송방법. ──
  return_date: { key: 'return_date', label: '귀국일', type: 'date', group: '귀국 항공편', shortLabel: '날짜' },
  return_flight_number: { key: 'return_flight_number', label: '귀국 항공편', type: 'text', placeholder: 'KE713', group: '귀국 항공편', shortLabel: '항공편명' },
  return_departure_airport: { key: 'return_departure_airport', label: '귀국 출발공항', type: 'text', placeholder: 'NRT', group: '귀국 항공편', shortLabel: '출발공항' },
  return_arrival_airport: { key: 'return_arrival_airport', label: '귀국 도착공항', type: 'text', placeholder: 'ICN', group: '귀국 항공편', shortLabel: '도착공항' },
  return_transport: { key: 'return_transport', label: '귀국 운송방법', type: 'select', options: TRANSPORT_OPTIONS, group: '귀국 항공편', shortLabel: '운송방법' },
  // ── 일본 수출검역 예약 (그룹) — 왕복 시 일본 출국검역 신청·예약. ──
  jp_export_quarantine_date: { key: 'jp_export_quarantine_date', label: '수출검역 예약일', type: 'date', group: '수출검역 예약', shortLabel: '날짜' },
  jp_export_quarantine_time: { key: 'jp_export_quarantine_time', label: '수출검역 예약시간', type: 'time', placeholder: 'HH:mm', group: '수출검역 예약', shortLabel: '시간' },
}

export const ALL_EXTRA_FIELD_KEYS = Object.keys(EXTRA_FIELD_DEFS) as readonly string[]

export const EXTRA_FIELD_KEY_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(EXTRA_FIELD_DEFS).map(([k, d]) => [k, d.label]),
)

/**
 * 통합 키 → 기존 country-specific 데이터 경로 매핑.
 * 마이그레이션되지 않은 케이스가 새 통합 시스템에서 데이터를 읽을 수 있도록 read-fallback 용.
 * 새 저장은 모두 top-level (`data.{key}`) 로만 이루어짐.
 */
const LEGACY_EXTRA_PATHS: Record<string, string[][]> = {
  email: [
    ['japan_extra', 'email'],
    ['philippines_extra', 'email'],
    ['switzerland_extra', 'email'],
    ['hawaii_extra', 'email_address'],
  ],
  address_overseas: [
    ['japan_extra', 'address_overseas'],
    ['thailand_extra', 'address_overseas'],
    ['philippines_extra', 'address_overseas'],
    ['hawaii_extra', 'address_overseas'],
    // uk는 처음부터 top-level 저장이라 legacy 경로 없음.
  ],
  postal_code: [
    ['philippines_extra', 'postal_code'],
    ['hawaii_extra', 'postal_code'],
  ],
  // 'us_phone' 은 'overseas_phone' 으로 일반화됨 — 기존 데이터 모두 fallback.
  overseas_phone: [
    ['us_phone'],            // top-level data.us_phone
    ['usa_extra', 'us_phone'], // nested data.usa_extra.us_phone
  ],
  passport_number: [
    ['thailand_extra', 'passport_number'],
    ['philippines_extra', 'passport_number'],
    ['usa_extra', 'passport_number'],
    ['hawaii_extra', 'passport_number'],
  ],
  passport_expiry_date: [
    ['thailand_extra', 'passport_expiry_date'],
    ['philippines_extra', 'passport_expiry_date'],
    ['hawaii_extra', 'passport_expiry_date'],
  ],
  passport_issuer: [
    ['thailand_extra', 'passport_issuer'],
    ['hawaii_extra', 'passport_issuing_country'],
  ],
  holder_birth_date: [
    ['usa_extra', 'birth_date'],
    ['hawaii_extra', 'date_of_birth'],
  ],
  // 입국 (목적지 도착)
  entry_date: [
    ['thailand_extra', 'arrival_date'],
    ['usa_extra', 'arrival_date'],
    ['switzerland_extra', 'entry_date'],
    // 일본은 entry_date 미사용 (한일 같은 날 → departure_flight_date 로 통일).
    // legacy 케이스의 japan_extra.inbound.date 는 departure_flight_date fallback 으로 옮김.
  ],
  entry_time: [['thailand_extra', 'arrival_time']],
  // 일본: 한국 출발일. legacy 시절에는 japan_extra.inbound.date 에 저장됐다.
  departure_flight_date: [['japan_extra', 'inbound', 'date']],
  entry_departure_airport: [['japan_extra', 'inbound', 'departure_airport']],
  entry_airport: [
    ['philippines_extra', 'arrival_airport'],
    ['switzerland_extra', 'entry_airport'],
    ['japan_extra', 'inbound', 'arrival_airport'],
  ],
  entry_flight_number: [
    ['thailand_extra', 'arrival_flight_number'],
    ['japan_extra', 'inbound', 'flight_number'],
  ],
  entry_transport: [['japan_extra', 'inbound', 'transport']],
  entry_purpose: [['switzerland_extra', 'entry_purpose']],
  quarantine_location: [['thailand_extra', 'quarantine_location']],
  cropped: [['switzerland_extra', 'cropped']],
  // 귀국
  return_date: [['japan_extra', 'outbound', 'date']],
  return_departure_airport: [['japan_extra', 'outbound', 'departure_airport']],
  return_arrival_airport: [['japan_extra', 'outbound', 'arrival_airport']],
  return_flight_number: [['japan_extra', 'outbound', 'flight_number']],
  return_transport: [['japan_extra', 'outbound', 'transport']],
  // 증명서
  permit_no: [
    ['australia_extra', 'permit_no'],
    ['new_zealand_extra', 'permit_no'],
  ],
  id_date: [['australia_extra', 'id_date']],
  sample_received_date: [['australia_extra', 'sample_received_date']],
  certificate_no: [['japan_extra', 'certificate_no']],
}

/**
 * 통합 키의 효과적 값 — destination 인자가 주어지고 해당 키가 destination-scoped 이면
 * `data.by_dest[destination][key]` 우선 조회. 없으면 top-level → legacy country_extra 순.
 *
 * destination 미지정(단일 목적지 컨텍스트) 시 기존 동작 그대로.
 */
export function readEffectiveExtraValue(
  data: Record<string, unknown> | null | undefined,
  key: string,
  destination?: string | null,
): unknown {
  if (!data) return null
  if (destination) {
    const byDest = data['by_dest'] as Record<string, Record<string, unknown>> | undefined
    const destObj = byDest?.[destination]
    // 키가 명시적으로 존재하면 (null sentinel 포함) 그 값 그대로 반환 — top-level fallback 차단.
    if (destObj && key in destObj) return destObj[key] ?? null
  }
  if (data[key] != null) return data[key]
  const paths = LEGACY_EXTRA_PATHS[key]
  if (!paths) return null
  for (const path of paths) {
    let v: unknown = data
    for (const seg of path) {
      if (v && typeof v === 'object') v = (v as Record<string, unknown>)[seg]
      else { v = undefined; break }
    }
    if (v != null) return v
  }
  return null
}

/**
 * top-level `data[key]` 와 그 key 의 모든 legacy `*_extra` 경로 값을 함께 제거한 새 data 반환.
 * (immutable — 입력 data 와 그 중첩 객체는 변형하지 않는다.)
 *
 * '비우기'(삭제) 액션이 top-level 만 지우면, read(readEffectiveExtraValue)가 legacy country_extra
 * 경로로 fallback 해 옛 값이 부활한다 — 예: 해외주소가 `data.japan_extra.address_overseas` 에
 * 남아 있어 삭제 버튼을 눌러도 되살아나는 버그. 이 헬퍼로 legacy 잔존까지 지워 '삭제'가 실제로
 * 반영되게 한다. (by_dest 경로는 null sentinel 로 이미 차단되므로 top-level clear 전용.)
 */
export function clearExtraValueWithLegacy(
  data: Record<string, unknown> | null | undefined,
  key: string,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(data ?? {}) }
  delete next[key]
  const paths = LEGACY_EXTRA_PATHS[key]
  if (!paths) return next
  for (const path of paths) {
    if (path.length === 0) continue
    // 부모 체인을 얕은 복사하며 내려가 리프만 제거 (원본 중첩 객체는 건드리지 않음).
    let cursor: Record<string, unknown> = next
    let reachable = true
    for (let i = 0; i < path.length - 1; i++) {
      const child = cursor[path[i]]
      if (!child || typeof child !== 'object') { reachable = false; break }
      const cloned = { ...(child as Record<string, unknown>) }
      cursor[path[i]] = cloned
      cursor = cloned
    }
    if (reachable) delete cursor[path[path.length - 1]]
  }
  return next
}

/** 사용자 정의 목적지 1개. */
export interface CustomDestination {
  /** 안정적인 슬러그(소문자 영문 + 숫자 + '_'). 새 추가 시 클라이언트가 생성. */
  id: string
  /** 표시명 (예: '에티오피아'). */
  name: string
  /** 매칭 키워드 (한글/영문/별칭). 케이스의 destination 컬럼과 substring 매칭. */
  keywords: string[]
  /**
   * 절차정보 — 백신/검사 목록. 각 항목별로 species 필터를 가질 수 있음.
   * 같은 목적지 안에서 백신마다 종별 표시를 다르게 하기 위함 (예: 호주 — civ/켄넬은 개만, 광견병은 모두).
   */
  vaccines: DestinationVaccineEntry[]
  /**
   * 추가정보 — 토글 가능한 추가 필드 (예: 해외주소). 각 항목별로 species 필터 가능.
   * extraSection 컴포넌트 (japan/usa/...) 는 코드 레벨 정의라 여기 포함 안 됨 — 디폴트 이름만 표시용으로 남김.
   */
  extraFields?: DestinationExtraFieldEntry[]
  /** 하드코딩 디폴트의 extraSection 키 (japan/usa 등). 사용자 편집 불가, 표시 전용. */
  extraSection?: string
}

/** 전체 오버라이드 상태 (조직 단위). */
export interface DestinationOverridesConfig {
  custom: CustomDestination[]
}

export const EMPTY_DESTINATION_OVERRIDES: DestinationOverridesConfig = {
  custom: [],
}

/** 하드코딩된 백신별 기본 종 필터 — 별도 명시 없으면 적용. */
export const HARDCODED_VACCINE_SPECIES_DEFAULTS: Record<string, SpeciesFilter | undefined> = {
  civ: 'dog',
  kennel: 'dog',
  infectious_disease: 'dog',
}

/**
 * 목적지별 ExtraFieldDef 오버라이드 — 같은 key 라도 destination 에 따라 type/options/label
 * 이 달라지는 경우를 일원화. case-detail 상세 + share-link(매직링크) 양쪽이 같은 정의를 본다.
 *
 * - switzerland.entry_airport: 공항 select (Zürich/Geneva/Basel)
 * - thailand.entry_airport: 공항 select (Bangkok/Phuket/Chiang Mai)
 * - new_zealand.entry_airport: 공항 select (Auckland/Christchurch), 구·신 서식 공통.
 * - philippines.entry_airport: label "도착공항 / 목적지" — 보호자가 도시·지역으로
 *   해석하기 쉽도록 (보홀·세부 등 공항이자 목적지인 케이스가 많음).
 */
export function applyDestinationFieldOverride<T extends ExtraFieldDef>(
  def: T,
  destination: string | null | undefined,
  getOverride: (d: string | null | undefined) => { extraSection?: string } | null,
): T {
  if (!destination) return def
  const override = getOverride(destination)
  if (override?.extraSection === 'switzerland' && def.key === 'entry_airport') {
    return { ...def, type: 'select', options: SWISS_ENTRY_AIRPORT_OPTIONS, placeholder: undefined }
  }
  if (override?.extraSection === 'thailand' && def.key === 'entry_airport') {
    return { ...def, type: 'select', options: THAILAND_ENTRY_AIRPORT_OPTIONS, placeholder: undefined }
  }
  if (override?.extraSection === 'philippines' && def.key === 'entry_airport') {
    return { ...def, label: '도착공항 / 여행지' }
  }
  if (override?.extraSection === 'new_zealand' && def.key === 'entry_airport') {
    // 주소의 도시와 실제 입국항은 다를 수 있으므로, 항공편의 도착공항을 직접 확인한다.
    return { ...def, type: 'select', options: NEW_ZEALAND_ENTRY_AIRPORT_OPTIONS, placeholder: undefined }
  }
  return def
}

/** 슬러그 검증 — 영소문자/숫자/언더스코어, 1자 이상. */
export function isValidDestinationId(id: string): boolean {
  return /^[a-z0-9_]+$/.test(id) && id.length > 0
}

/** 표시명에서 슬러그 자동 생성 (간단한 규칙). 충돌은 호출자가 처리. */
export function suggestDestinationId(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
  return base || `dest_${Date.now()}`
}
