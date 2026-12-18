/**
 * 백신/구충제 제품 조회.
 *
 * Phase 2: 데이터 소스가 org 별 DB (org_vaccine_products) 로 이전됨.
 * - Factory `createVaccineLookups(data)` 를 사용해 org 별 데이터 바인딩.
 * - 레거시 named exports (lookupRabies 등) 는 기존 JSON seed 를 기본값으로 유지 (테스트 스크립트용).
 *   실제 admin 앱에서는 provider/서버 helper 로 org-scoped lookups 를 사용해야 함.
 */
import productsData from './data/vaccine-products.json'

export interface VaccineProduct {
  id?: string  // parasite_id — parasite family 식별자. 접종 카테고리에는 없음.
  vaccine?: string
  product?: string
  manufacturer: string
  batch: string | null
  expiry: string | null  // YYYY-MM-DD or YYYY-MM
  year?: number
  weightMin?: number
  weightMax?: number
  size?: string
  /** DB 등록 시각(ISO). 정적 JSON 시드 등 출처가 없는 데이터는 undefined — 그 경우 등록일 우선순위 없이 기존 만료일 순으로만 정렬됨. */
  createdAt?: string
}

export interface VaccineProductsData {
  rabies: VaccineProduct[]
  comprehensive_dog: VaccineProduct[]
  comprehensive_cat: VaccineProduct[]
  civ: VaccineProduct[]
  kennel_cough: VaccineProduct[]
  covid: VaccineProduct[]
  parasite_combo_dog: VaccineProduct[]
  parasite_combo_cat: VaccineProduct[]
  parasite_external_dog: VaccineProduct[]
  parasite_external_cat: VaccineProduct[]
  parasite_internal_dog: VaccineProduct[]
  parasite_internal_cat: VaccineProduct[]
  heartworm_dog: VaccineProduct[]
  heartworm_cat: VaccineProduct[]
}

export function emptyVaccineProductsData(): VaccineProductsData {
  return {
    rabies: [],
    comprehensive_dog: [],
    comprehensive_cat: [],
    civ: [],
    kennel_cough: [],
    covid: [],
    parasite_combo_dog: [],
    parasite_combo_cat: [],
    parasite_external_dog: [],
    parasite_external_cat: [],
    parasite_internal_dog: [],
    parasite_internal_cat: [],
    heartworm_dog: [],
    heartworm_cat: [],
  }
}

/** Parse YYYY-MM-DD or YYYY-MM string into a Date (end of month if YYYY-MM) */
function parseDate(s: string | null | undefined): Date | null {
  if (!s) return null
  const parts = s.split('-')
  if (parts.length < 2) return null
  const y = Number(parts[0])
  const m = Number(parts[1]) - 1
  const d = parts.length === 3 ? Number(parts[2]) : 0
  const date = parts.length === 3 ? new Date(y, m, d) : new Date(y, m + 1, 0) // end of month
  return isNaN(date.getTime()) ? null : date
}

/** Add N years to YYYY-MM-DD, return YYYY-MM-DD */
function addYears(dateStr: string, years: number): string {
  const d = parseDate(dateStr)
  if (!d) return ''
  d.setFullYear(d.getFullYear() + years)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// ─── Expiry status ───

export type ExpiryStatus = 'expired' | 'urgent' | 'warning' | 'ok' | 'unknown'

/** 만료 상태: expired / urgent(<=30d) / warning(<=90d) / ok / unknown */
export function getExpiryStatus(expiry: string | null | undefined, now = new Date()): ExpiryStatus {
  if (!expiry) return 'unknown'
  const exp = parseDate(expiry)
  if (!exp) return 'unknown'
  const diff = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  if (diff < 0) return 'expired'
  if (diff <= 30) return 'urgent'
  if (diff <= 90) return 'warning'
  return 'ok'
}

/**
 * 만료일 자유입력 정규화 — 바이알 인쇄 형식이 제각각이라 흔한 변형을 표준형으로 바꾼다.
 * "20281011"→"2028-10-11", "202810"→"2028-10", "2028.10.11"→"2028-10-11",
 * "10/2028"→"2028-10", "11.10.2028"(D.M.Y)→"2028-10-11", "2028-1-3"→"2028-01-03".
 * 인식 불가한 입력은 원문 그대로 반환 (호출부가 isValidExpiryDate 로 판별).
 */
export function normalizeExpiryDate(input: string): string {
  const s = input.trim()
  if (!s) return ''
  const groups = s.split(/\D+/).filter(Boolean)
  let y: string | undefined, m: string | undefined, d: string | undefined
  if (groups.length === 1) {
    const g = groups[0]
    if (g.length === 8) { y = g.slice(0, 4); m = g.slice(4, 6); d = g.slice(6, 8) }
    else if (g.length === 6) { y = g.slice(0, 4); m = g.slice(4, 6) }
    else return s
  } else if (groups.length === 2) {
    if (groups[0].length === 4) [y, m] = groups
    else if (groups[1].length === 4) [m, y] = groups // "10/2028" 월-연 인쇄
    else return s
  } else if (groups.length === 3) {
    if (groups[0].length === 4) [y, m, d] = groups
    else if (groups[2].length === 4) [d, m, y] = groups // 유럽식 D.M.Y
    else return s
  } else return s
  const yn = Number(y), mn = Number(m), dn = d != null ? Number(d) : null
  if (yn < 2000 || yn > 2099 || mn < 1 || mn > 12) return s
  if (dn != null && (dn < 1 || dn > new Date(yn, mn, 0).getDate())) return s
  const mm = String(mn).padStart(2, '0')
  return dn != null ? `${y}-${mm}-${String(dn).padStart(2, '0')}` : `${y}-${mm}`
}

/** 정규화된 만료일이 저장 가능한 표준형(YYYY-MM-DD 또는 YYYY-MM)인지 */
export function isValidExpiryDate(s: string): boolean {
  if (!/^\d{4}-\d{2}(-\d{2})?$/.test(s)) return false
  return parseDate(s) != null
}

/** 일수 계산 (음수 = 이미 만료) */
export function daysUntilExpiry(expiry: string | null | undefined, now = new Date()): number | null {
  if (!expiry) return null
  const exp = parseDate(expiry)
  if (!exp) return null
  return Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
}

// ─── Lookup results (shared types) ───

export interface RabiesLookupResult extends VaccineProduct {
  validityFrom: string
  validityTo: string
}

// ─── Parasite families (static registry, unaffected by org data) ───

export type ParasiteKind = 'external' | 'internal' | 'combo'
export interface ParasiteFamily {
  id: string
  name: string
  manufacturer: string
  species: 'dog' | 'cat'
  kind: ParasiteKind
  /**
   * 같은 family 안에 체중대(tier)별 batch 가 다를 수 있는지.
   * true 면 catalog 폼에서 체중 최소/최대/표기(size) 입력칸 노출.
   * false 면 한 batch 가 모든 체중을 커버 (Drontal Plus, Frontline Spray 등).
   */
  hasWeightTiers: boolean
}

export const PARASITE_FAMILIES: ParasiteFamily[] = [
  { id: 'frontline_plus_dog',   name: 'Frontline Plus',    manufacturer: 'Boehringer Ingelheim', species: 'dog', kind: 'external', hasWeightTiers: true },
  { id: 'frontline_spray_cat',  name: 'Frontline Spray',   manufacturer: 'Boehringer Ingelheim', species: 'cat', kind: 'external', hasWeightTiers: false },
  { id: 'drontal_plus_dog',     name: 'Drontal Plus',      manufacturer: 'Elanco',                species: 'dog', kind: 'internal', hasWeightTiers: false },
  { id: 'panacur_dog',          name: 'Panacur',           manufacturer: 'Intervet',              species: 'dog', kind: 'internal', hasWeightTiers: false },
  { id: 'panacur_cat',          name: 'Panacur',           manufacturer: 'Intervet',              species: 'cat', kind: 'internal', hasWeightTiers: false },
  { id: 'nexgard_spectra_dog',  name: 'NexGard Spectra',   manufacturer: 'Boehringer Ingelheim', species: 'dog', kind: 'combo',    hasWeightTiers: true },
  { id: 'nexgard_cat_combo_cat', name: 'NexGard Cat Combo', manufacturer: 'Boehringer Ingelheim', species: 'cat', kind: 'combo',   hasWeightTiers: true },
]

export function getParasiteFamily(id: string): ParasiteFamily | null {
  return PARASITE_FAMILIES.find(p => p.id === id) ?? null
}

export type ParasiteValidityKey = `ph_validity_${'internal' | 'external'}_${string}`
/** PH document review periods, distinct from batch expiry and dosing instructions.
 * External 28 days uses the conservative four-week tick window. Internal
 * treatment periods must be set by the issuing clinic, not inferred from dosing frequency.
 */
export const PARASITE_VALIDITY_SLOTS = PARASITE_FAMILIES.flatMap(family =>
  (family.kind === 'combo' ? ['internal', 'external'] as const : [family.kind]).map(kind => ({
    key: `ph_validity_${kind}_${family.id}` as ParasiteValidityKey,
    productId: family.id,
    kind,
    label: `${family.species === 'dog' ? '개' : '고양이'} · ${family.name} · ${kind === 'internal' ? '내부' : '외부'}`,
    defaultDays: kind === 'external' ? 28 : null,
  })),
)
export function parasiteValidityDays(defaults: VaccineDefaults, productId: string, kind: 'internal' | 'external'): number | null {
  const slot = PARASITE_VALIDITY_SLOTS.find(s => s.productId === productId && s.kind === kind)
  if (!slot) return null
  const raw = defaults[slot.key]
  if (raw == null || raw === '') return slot.defaultDays
  const days = Number(raw)
  return Number.isInteger(days) && days >= 1 && days <= 365 ? days : null
}

/**
 * Families applicable to a (species, kind) — defaults + combo (combo applies to both kinds).
 *
 * 'heartworm' 탭은 콤보 제품 (NexGard Spectra / NexGard Cat Combo) 만 노출.
 * 단일 heartworm 제품 (Heartgard Plus 등) 은 PARASITE_FAMILIES 에 등록돼 있지 않아도
 * heartworm_* 카탈로그의 weight 매칭 fallback (lookupHeartworm) 으로 default 자동 표시됨.
 */
export function listParasiteFamilies(species: 'dog' | 'cat', kind: 'external' | 'internal' | 'heartworm'): ParasiteFamily[] {
  if (kind === 'heartworm') {
    return PARASITE_FAMILIES.filter(p => p.species === species && p.kind === 'combo')
  }
  return PARASITE_FAMILIES.filter(p =>
    p.species === species && (p.kind === kind || p.kind === 'combo')
  )
}

// ─── Flat product display types (used by management page) ───

export type ProductSection = '접종' | '구충'
export type ProductSpecies = 'common' | 'dog' | 'cat'

export interface FlatProduct {
  category: string
  categoryLabel: string
  section: ProductSection
  species: ProductSpecies
  displayName: string
  manufacturer: string
  batch: string | null
  expiry: string | null
  status: ExpiryStatus
  daysLeft: number | null
  meta: string
}

interface CategoryMeta {
  label: string
  section: ProductSection
  species: ProductSpecies
}
const CATEGORY_META: Record<string, CategoryMeta> = {
  rabies:                { label: '광견병',                  section: '접종', species: 'common' },
  comprehensive_dog:     { label: '종합백신 (강아지)',       section: '접종', species: 'dog' },
  comprehensive_cat:     { label: '종합백신 (고양이)',       section: '접종', species: 'cat' },
  civ:                   { label: 'CIV 독감',                section: '접종', species: 'dog' },
  kennel_cough:          { label: '켄넬코프 (강아지)',       section: '접종', species: 'dog' },
  covid:                 { label: '코로나 (강아지)',          section: '접종', species: 'dog' },
  parasite_internal_dog: { label: '내부 구충',               section: '구충', species: 'common' },
  parasite_internal_cat: { label: '내부 구충',               section: '구충', species: 'common' },
  parasite_external_dog: { label: '외부 구충 (강아지)',      section: '구충', species: 'dog' },
  parasite_external_cat: { label: '외부 구충 (고양이)',      section: '구충', species: 'cat' },
  parasite_combo_dog:    { label: '내외부 구충 합제 (강아지)', section: '구충', species: 'dog' },
  parasite_combo_cat:    { label: '내외부 구충 합제 (고양이)', section: '구충', species: 'cat' },
  heartworm_dog:         { label: '심장사상충 (강아지)',     section: '구충', species: 'dog' },
  heartworm_cat:         { label: '심장사상충 (고양이)',     section: '구충', species: 'cat' },
}

function isParasiteCategory(category: string): boolean {
  return category.startsWith('parasite_') || category.startsWith('heartworm_')
}
function isOtherVaccineCategory(category: string): boolean {
  return (
    category.startsWith('comprehensive_') ||
    category === 'civ' ||
    category === 'kennel_cough'
  )
}

// ─── Factory: org-scoped lookup bundle ───

/**
 * 약품관리 — 기본 약품 설정. 케이스 상세 외부/내부/심장사상충 row 에 날짜만
 * 입력했을 때 자동 채울 브랜드명을 (kind, species) 별로 지정.
 *
 * 값은 catalog row 의 product/vaccine 필드와 brand-normalized 매칭됨
 * (trailing `(...)` 성분 표기는 매칭 시 무시).
 */
export type VaccineDefaults = Partial<Record<ParasiteValidityKey, string>> & {
  external_dog?: string
  external_cat?: string
  internal_dog?: string
  internal_cat?: string
  heartworm_dog?: string
  heartworm_cat?: string
}

/** Catalog product/vaccine 이름에서 trailing 괄호 (성분·용량 표기) 제거. */
function brandKey(name: string | undefined | null): string {
  if (!name) return ''
  return name.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase()
}

export interface VaccineLookups {
  getParasiteValidityDays?: (productId: string, kind: 'internal' | 'external') => number | null
  lookupRabies: (vaccinationDate: string) => RabiesLookupResult | null
  lookupComprehensive: (species: 'dog' | 'cat', vaccinationDate: string) => VaccineProduct | null
  lookupCiv: (vaccinationDate: string) => VaccineProduct | null
  lookupKennelCough: () => VaccineProduct | null
  lookupCovid: (vaccinationDate: string) => VaccineProduct | null
  lookupExternalParasite: (species: 'dog' | 'cat', vaccinationDate: string, weightKg?: number) => VaccineProduct | null
  lookupInternalParasite: (species: 'dog' | 'cat', vaccinationDate: string, weightKg?: number) => VaccineProduct | null
  lookupParasiteCombo: (species: 'dog' | 'cat', weightKg: number) => VaccineProduct | null
  lookupHeartworm: (species: 'dog' | 'cat', weightKg: number) => VaccineProduct | null
  lookupParasiteById: (id: string, ctx: { date?: string; weightKg?: number }) => VaccineProduct | null
  getAllProducts: (now?: Date) => FlatProduct[]
  getLatestProducts: (now?: Date) => FlatProduct[]
  countExpiringProducts: (now?: Date) => number
}

export function createVaccineLookups(data: VaccineProductsData, defaults: VaccineDefaults = {}): VaccineLookups {
  const byExpiryAsc = (a: VaccineProduct, b: VaccineProduct) => (a.expiry! < b.expiry! ? -1 : 1)

  /**
   * 만료일이 접종일을 커버하는 배치 중 선택.
   * 등록일(createdAt)이 접종일 이전인(= 접종 시점에 실제 존재했던) 배치만 우선 후보로 놓고,
   * 그중 "가장 최근에 등록된" 배치를 고른다 — 새 배치를 등록하면 등록일 이후 접종부터
   * 곧바로 우선 적용되고(유효기간이 더 남아있는 옛 배치가 있어도), 과거 접종 건은 그 시점에
   * 아직 등록 전이었던 배치 후보에서 자동으로 제외되므로 결과가 바뀌지 않는다.
   * createdAt 이 없거나(정적 JSON 시드) 전부 접종일보다 나중에 등록됐다면(이 표 도입 이전 접종 재계산 등)
   * 등록일 우선순위를 포기하고 기존 방식(만료일 빠른 순)으로 폴백.
   */
  function lookupByDateRange(list: VaccineProduct[], vaccinationDate: string): VaccineProduct | null {
    if (!vaccinationDate) return null
    const valid = list.filter(p => p.expiry && vaccinationDate <= p.expiry)
    if (valid.length === 0) return null
    const existedAtVaccination = valid.filter(p => !p.createdAt || p.createdAt.slice(0, 10) <= vaccinationDate)
    if (existedAtVaccination.length > 0) {
      return existedAtVaccination.slice().sort((a, b) => {
        const ca = a.createdAt ?? '', cb = b.createdAt ?? ''
        if (ca !== cb) return ca > cb ? -1 : 1
        return byExpiryAsc(a, b)
      })[0]
    }
    return valid.slice().sort(byExpiryAsc)[0]
  }

  function lookupByWeightAndDate(
    list: VaccineProduct[],
    vaccinationDate: string,
    weightKg = 0,
  ): VaccineProduct | null {
    if (list.length === 0) return null
    if (list.length === 1) return list[0]
    const hasWeightEntries = list.some(p => p.weightMin !== undefined || p.weightMax !== undefined)
    if (hasWeightEntries && weightKg > 0) {
      const strictlyWeighted = list.filter(p =>
        (p.weightMin !== undefined || p.weightMax !== undefined) &&
        (p.weightMin === undefined || weightKg >= p.weightMin) &&
        (p.weightMax === undefined || weightKg <= p.weightMax)
      )
      if (strictlyWeighted.length > 0) {
        return lookupByDateRange(strictlyWeighted, vaccinationDate) ?? strictlyWeighted[0]
      }
    }
    return lookupByDateRange(list, vaccinationDate)
  }

  function lookupRabies(vaccinationDate: string): RabiesLookupResult | null {
    if (!vaccinationDate) return null
    const year = Number(vaccinationDate.slice(0, 4))
    if (!year) return null

    // 광견병은 두 시대의 데이터가 혼재.
    // (1) year 필드를 가진 구세대 레코드 — maxYear 이전(완전히 지난 해)은 접종 연도로 엄격 매칭,
    //     등록일과 무관하게 고정. "이미 지난 것"이라 새 배치 등록에 영향받지 않아야 함.
    // (2) maxYear 이후(현재 진행 중인 해 포함) — 그 해의 yearBased 레코드(예: G98321)와
    //     year 필드 없는 신규 레코드(예: 새로 등록한 배치)를 한 풀에 놓고 lookupByDateRange 로
    //     등록일 우선순위 매칭. 새 배치를 등록하면 등록일 이후 접종부터 곧바로 우선 적용되고,
    //     등록 이전 접종 건은 아직 존재하지 않았던 배치라 자동으로 후보에서 빠짐.
    const yearBased = data.rabies.filter(r => r.year != null)
    const maxYear = yearBased.reduce((m, r) => Math.max(m, r.year!), 0)

    let entry: VaccineProduct | undefined
    if (year < maxYear) {
      entry = yearBased.find(r => r.year === year)
    } else {
      const candidates = [...yearBased.filter(r => r.year === maxYear), ...data.rabies.filter(r => r.year == null)]
      entry = lookupByDateRange(candidates, vaccinationDate) ?? undefined
    }

    if (!entry) return null
    return {
      ...entry,
      validityFrom: vaccinationDate,
      validityTo: addYears(vaccinationDate, 1),
    }
  }

  function lookupComprehensive(species: 'dog' | 'cat', vaccinationDate: string): VaccineProduct | null {
    const list = species === 'dog' ? data.comprehensive_dog : data.comprehensive_cat
    return lookupByDateRange(list, vaccinationDate)
  }

  function lookupCiv(vaccinationDate: string): VaccineProduct | null {
    return lookupByDateRange(data.civ, vaccinationDate)
  }

  function lookupKennelCough(): VaccineProduct | null {
    return data.kennel_cough[0] ?? null
  }

  function lookupCovid(vaccinationDate: string): VaccineProduct | null {
    const list = data.covid ?? []
    // 제품 유효기한을 모르는 배치도 등록 가능. 유효기한은 추정하지 않는다.
    return lookupByDateRange(list, vaccinationDate) ?? list.find(p => !p.expiry) ?? null
  }

  /**
   * 카탈로그 list 와 콤보 list 에서 디폴트 브랜드명 매칭되는 entry 를 우선 시도.
   * 디폴트 매칭 실패 시 strict list 만으로 weight fallback.
   *
   * 콤보 카테고리도 옵션에 포함하는 이유: 사용자가 "외부구충 디폴트" 로 NexGard
   * Spectra 같은 콤보 제품을 지정할 수 있게 함.
   */
  function lookupParasiteWithDefault(
    strictList: VaccineProduct[],
    comboList: VaccineProduct[],
    defaultName: string | undefined,
    vaccinationDate: string,
    weightKg: number,
  ): VaccineProduct | null {
    if (defaultName) {
      const target = brandKey(defaultName)
      const candidates = [...strictList, ...comboList].filter(
        p => brandKey(p.product) === target || brandKey(p.vaccine) === target,
      )
      if (candidates.length > 0) {
        const match = lookupByWeightAndDate(candidates, vaccinationDate, weightKg)
        if (match) return match
      }
    }
    return lookupByWeightAndDate(strictList, vaccinationDate, weightKg)
  }

  function lookupExternalParasite(
    species: 'dog' | 'cat',
    vaccinationDate: string,
    weightKg = 0,
  ): VaccineProduct | null {
    const strict = species === 'dog' ? data.parasite_external_dog : data.parasite_external_cat
    const combo = species === 'dog' ? data.parasite_combo_dog : data.parasite_combo_cat
    const def = species === 'dog' ? defaults.external_dog : defaults.external_cat
    return lookupParasiteWithDefault(strict, combo, def, vaccinationDate, weightKg)
  }

  function lookupInternalParasite(
    species: 'dog' | 'cat',
    vaccinationDate: string,
    weightKg = 0,
  ): VaccineProduct | null {
    // 내부구충은 `parasite_internal_dog` 가 강아지·고양이 공용 catch-all 풀 (CATEGORY_META
    // species='common'). `parasite_internal_cat` 는 거의 안 쓰임. 양쪽 species 모두 두 풀
    // 합쳐서 검색해야 Drontal Plus 같은 공용 제품이 고양이 케이스에도 잡힘.
    const strict = [...data.parasite_internal_dog, ...data.parasite_internal_cat]
    const combo = species === 'dog' ? data.parasite_combo_dog : data.parasite_combo_cat
    const def = species === 'dog' ? defaults.internal_dog : defaults.internal_cat
    return lookupParasiteWithDefault(strict, combo, def, vaccinationDate, weightKg)
  }

  function lookupParasiteCombo(species: 'dog' | 'cat', weightKg: number): VaccineProduct | null {
    if (!weightKg || weightKg <= 0) return null
    const list = species === 'dog' ? data.parasite_combo_dog : data.parasite_combo_cat
    return list.find(p =>
      (p.weightMin === undefined || weightKg >= p.weightMin) &&
      (p.weightMax === undefined || weightKg <= p.weightMax)
    ) ?? null
  }

  function lookupHeartworm(species: 'dog' | 'cat', weightKg: number): VaccineProduct | null {
    if (!weightKg || weightKg <= 0) return null
    const strict = species === 'dog' ? data.heartworm_dog : data.heartworm_cat
    const combo = species === 'dog' ? data.parasite_combo_dog : data.parasite_combo_cat
    const def = species === 'dog' ? defaults.heartworm_dog : defaults.heartworm_cat
    if (def) {
      const target = brandKey(def)
      const candidates = [...strict, ...combo].filter(
        p => brandKey(p.product) === target || brandKey(p.vaccine) === target,
      )
      const match = candidates.find(p =>
        (p.weightMin === undefined || weightKg >= p.weightMin) &&
        (p.weightMax === undefined || weightKg <= p.weightMax),
      )
      if (match) return match
    }
    const direct = strict.find(p =>
      (p.weightMin === undefined || weightKg >= p.weightMin) &&
      (p.weightMax === undefined || weightKg <= p.weightMax),
    ) ?? null
    if (direct) return direct
    // 디폴트도 strict 카탈로그도 매치 안되면 콤보로 fallback (heartworm_cat=[] 시드 대응).
    return lookupParasiteCombo(species, weightKg)
  }

  function lookupParasiteById(id: string, ctx: { date?: string; weightKg?: number }): VaccineProduct | null {
    const family = getParasiteFamily(id)
    if (!family) return null
    const sectionKey = `parasite_${family.kind}_${family.species}` as keyof VaccineProductsData
    const list = (data[sectionKey] ?? []) as VaccineProduct[]
    const matches = list.filter(p => p.id === id)

    let pick: VaccineProduct | undefined
    const hasWeightEntries = matches.some(p => p.weightMin !== undefined || p.weightMax !== undefined)
    if (hasWeightEntries && ctx.weightKg) {
      const strictlyWeighted = matches.filter(p =>
        (p.weightMin !== undefined || p.weightMax !== undefined) &&
        (p.weightMin === undefined || ctx.weightKg! >= p.weightMin) &&
        (p.weightMax === undefined || ctx.weightKg! <= p.weightMax)
      )
      if (strictlyWeighted.length > 0) {
        if (ctx.date) {
          pick = strictlyWeighted
            .filter(p => p.expiry && ctx.date! <= p.expiry)
            .sort((a, b) => (a.expiry! < b.expiry! ? -1 : 1))[0] ?? strictlyWeighted[0]
        } else {
          pick = strictlyWeighted[0]
        }
      }
    }
    if (!pick && ctx.date) {
      const candidates = matches
        .filter(p => p.expiry && ctx.date! <= p.expiry)
        .sort((a, b) => (a.expiry! < b.expiry! ? -1 : 1))
      pick = candidates[0] ?? matches[0]
    }
    if (!pick) pick = matches[0]

    return {
      product: pick?.product ?? family.name,
      manufacturer: pick?.manufacturer ?? family.manufacturer,
      batch: pick?.batch ?? null,
      expiry: pick?.expiry ?? null,
    }
  }

  function getAllProducts(now = new Date()): FlatProduct[] {
    const currentYear = now.getFullYear()
    const minYear = currentYear - 2

    const result: FlatProduct[] = []
    for (const [category, list] of Object.entries(data)) {
      if (!Array.isArray(list)) continue
      const meta = CATEGORY_META[category]
      if (!meta) continue
      const label = meta.label

      let items = list as VaccineProduct[]

      if (isOtherVaccineCategory(category)) {
        items = items.filter((p) => {
          if (!p.expiry) return false
          const y = Number(p.expiry.slice(0, 4))
          return y >= minYear
        })
      }

      if (isParasiteCategory(category)) {
        const latestByKey = new Map<string, VaccineProduct>()
        for (const p of items) {
          const weightKey = p.size ?? `${p.weightMin ?? ''}-${p.weightMax ?? ''}`
          const key = `${p.product || p.vaccine || ''}|${p.manufacturer}|${weightKey}`
          const cur = latestByKey.get(key)
          if (!cur) {
            latestByKey.set(key, p)
            continue
          }
          const a = cur.expiry ?? ''
          const b = p.expiry ?? ''
          if (b > a) latestByKey.set(key, p)
        }
        items = Array.from(latestByKey.values())
      }

      for (const p of items) {
        const metaParts: string[] = []
        if (p.year) metaParts.push(`${p.year}년`)
        if (p.size) metaParts.push(p.size)
        result.push({
          category,
          categoryLabel: label,
          section: meta.section,
          species: meta.species,
          displayName: p.vaccine || p.product || '(이름 없음)',
          manufacturer: p.manufacturer,
          batch: p.batch,
          expiry: p.expiry,
          status: getExpiryStatus(p.expiry, now),
          daysLeft: daysUntilExpiry(p.expiry, now),
          meta: metaParts.join(' · '),
        })
      }
    }

    const dedupKey = (p: FlatProduct) =>
      `${p.categoryLabel}|${p.displayName}|${p.manufacturer}|${p.meta}`
    const latest = new Map<string, FlatProduct>()
    const passthrough: FlatProduct[] = []
    for (const p of result) {
      if (!isParasiteCategory(p.category)) {
        passthrough.push(p)
        continue
      }
      const k = dedupKey(p)
      const cur = latest.get(k)
      if (!cur || (p.expiry ?? '') > (cur.expiry ?? '')) latest.set(k, p)
    }
    return [...passthrough, ...latest.values()]
  }

  function getLatestProducts(now = new Date()): FlatProduct[] {
    const all = getAllProducts(now)
    const latest = new Map<string, FlatProduct>()
    for (const p of all) {
      const sizeOnly = p.meta.split(' · ').filter(part => !/년$/.test(part)).join(' · ')
      const key = isParasiteCategory(p.category)
        ? `${p.category}|${sizeOnly}`
        : p.category
      const cur = latest.get(key)
      if (!cur || (p.expiry ?? '') > (cur.expiry ?? '')) latest.set(key, p)
    }
    return Array.from(latest.values())
  }

  function countExpiringProducts(now = new Date()): number {
    return getLatestProducts(now).filter(p => p.status === 'expired' || p.status === 'urgent').length
  }

  return {
    getParasiteValidityDays: (productId, kind) => parasiteValidityDays(defaults, productId, kind),
    lookupRabies,
    lookupComprehensive,
    lookupCiv,
    lookupKennelCough,
    lookupCovid,
    lookupExternalParasite,
    lookupInternalParasite,
    lookupParasiteCombo,
    lookupHeartworm,
    lookupParasiteById,
    getAllProducts,
    getLatestProducts,
    countExpiringProducts,
  }
}

// ─── Legacy default exports (JSON seed) ───
// 테스트 스크립트 및 아직 factory 로 이전 안 된 caller 용 fallback.
// 실제 admin 앱 runtime 에서는 org-scoped lookups (provider / 서버 helper) 를 사용.

const DEFAULT_DATA = productsData as unknown as VaccineProductsData
const defaults = createVaccineLookups(DEFAULT_DATA)

export const lookupRabies = defaults.lookupRabies
export const lookupComprehensive = defaults.lookupComprehensive
export const lookupCiv = defaults.lookupCiv
export const lookupKennelCough = defaults.lookupKennelCough
export const lookupCovid = defaults.lookupCovid
export const lookupExternalParasite = defaults.lookupExternalParasite
export const lookupInternalParasite = defaults.lookupInternalParasite
export const lookupParasiteCombo = defaults.lookupParasiteCombo
export const lookupHeartworm = defaults.lookupHeartworm
export const lookupParasiteById = defaults.lookupParasiteById
export const getAllProducts = defaults.getAllProducts
export const getLatestProducts = defaults.getLatestProducts
export const countExpiringProducts = defaults.countExpiringProducts
