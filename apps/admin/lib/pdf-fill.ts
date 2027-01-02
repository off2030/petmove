/**
 * Shared PDF fill logic driven by data/pdf-field-mappings.json.
 * Reads case row, resolves each field value via the mapping's transform,
 * and fills the PDF form.
 */
import { PDFDocument, PDFName, PDFString, PDFDict, PDFArray, PDFRef, PDFRawStream, PDFBool, PDFNumber, TextAlignment, PDFCheckBox, PDFDropdown, PDFTextField, PDFRadioGroup, drawCheckMark, rgb, pushGraphicsState, popGraphicsState } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { readFile } from 'node:fs/promises'
import zlib from 'node:zlib'
import path from 'node:path'
import mappings from '@/data/pdf-field-mappings.json'
import nz26Strikes from '@/data/pdf-strikes-nz26.json'
import nzLegacyStrikes from '@/data/pdf-strikes-nz-legacy.json'
import { FORM_CAPACITY } from '@/lib/pdf-multi-forms'
import { getParasiteFamily, PARASITE_FAMILIES, splitCustomerNameEn, formatKoreanPhone, looksLikeKoreanPhoneInput, destinationEnglish, destinationCountry } from '@petmove/domain'
import {
  lookupRabies,
  lookupExternalParasite,
  lookupInternalParasite,
  lookupComprehensive,
  lookupCiv,
  lookupKennelCough,
  lookupCovid,
  lookupHeartworm,
  lookupParasiteById,
  runWithOrgLookups,
} from '@/lib/vaccine-lookups-scoped'
import { getOrgVaccineLookups } from '@/lib/vaccine-data'
import { VET_INFO } from '@/lib/vet-info'
import { RABIES_SLOT_CAP } from '@/lib/rabies-slot-cap'
import { resolveNzIdTransform, nz26StrikeFlags, nzLabValue, nzSupportingValue } from '@/lib/pdf-nz2026'
import { mergeParasiticideDoses } from '@/lib/pdf-other-slots'
import { nzImporterName, nzArrivalPort } from '@/lib/pdf-nz-consignment'
import { nzCatParasiteDefaults } from '@/lib/pdf-nz-parasite'
import { resolvePhForm1, appendPhForm1Continuation, collectPhForm1LongFields } from '@/lib/pdf-ph-form1'
import type { CaseRow } from '@petmove/domain'
import { documentOwnerNames, todayKst } from '@petmove/domain'

/* ─── Performance feature flags ────────────────────────────────────────
 * Flip any to `false` to revert to the original slower-but-safe behavior.
 * - SUBSET_FONT: embed only used glyphs (~4MB → ~100KB).
 * - CACHE_ASSETS: cache template + font bytes in memory (first hit hits disk,
 *   later hits reuse). Template/font file changes require server restart.
 * - REMOVE_NEED_APPEARANCES: drop AcroForm's /NeedAppearances so Acrobat
 *   doesn't regenerate APs on every open. We already bake APs via
 *   updateFieldAppearances, so this is the correct final state.
 */
// Optimized for browser-only viewing/editing (Chrome PDFium, Edge, Firefox).
// Browsers render typed text via their own font stack, so the embedded font
// only needs the glyphs we pre-filled. Subset = big speed+size win (~4MB→~100KB).
//
// Rollback:
// - Korean typing in browser breaks → flip SUBSET_FONT to false
// - Fields appear blank in some viewer → flip NEED_APPEARANCES to 'true'
// - Template/font changes not picked up → flip CACHE_ASSETS to false (dev)
const PDF_SUBSET_FONT = true
const PDF_CACHE_ASSETS = true
const PDF_NEED_APPEARANCES: 'false' | 'true' | 'unset' = 'true'

const assetCache: { template: Map<string, Buffer>; font: Buffer | null; signature: Map<string, Buffer> } = {
  template: new Map(),
  font: null,
  signature: new Map(),
}

async function loadSignatureImage(name: string): Promise<Buffer> {
  if (PDF_CACHE_ASSETS) {
    const cached = assetCache.signature.get(name)
    if (cached) return cached
  }
  const buf = await readFile(path.join(process.cwd(), 'public', 'signatures', name))
  if (PDF_CACHE_ASSETS) assetCache.signature.set(name, buf)
  return buf
}

async function loadTemplate(name: string): Promise<Buffer> {
  if (PDF_CACHE_ASSETS) {
    const cached = assetCache.template.get(name)
    if (cached) return cached
  }
  const buf = await readFile(path.join(process.cwd(), 'data', 'pdf-templates', name))
  if (PDF_CACHE_ASSETS) assetCache.template.set(name, buf)
  return buf
}

async function loadFontBytes(): Promise<Buffer> {
  if (PDF_CACHE_ASSETS && assetCache.font) return assetCache.font
  const buf = await readFile(path.join(process.cwd(), 'data', 'fonts', 'NanumGothic.ttf'))
  if (PDF_CACHE_ASSETS) assetCache.font = buf
  return buf
}

type FieldMapping = {
  source: string | null
  transform?: string
  default?: string
  note?: string
  /** Text alignment in the rendered widget. Default is left (PDF default). */
  align?: 'left' | 'center' | 'right'
  /** 케이스의 species 가 이 값일 때만 채움. 다른 종이면 빈 값 (또는 default). */
  speciesOnly?: 'dog' | 'cat'
  /**
   * **동물 슬롯**(0-based) — 한 장에 여러 마리를 적는 폼에서 "이 칸은 N번째 동물 것"이라고
   * 필드마다 직접 지정한다. 지정된 슬롯에 동물이 없으면 빈 칸으로 남는다.
   *
   * 행 이름 규칙(`I28_row2_…`)을 쓰는 Annex III·UK·NZ 와 달리, 템플릿 필드 이름이 임의
   * (`text_15acce`)인 폼을 위한 것 — 태국 R.1/1 이 그 경우다(좌/우 두 마리 칸).
   * 슬롯 0 은 생략해도 되지만(비-슬롯 필드는 대표 케이스로 해석), 좌/우 짝을 눈으로
   * 확인할 수 있게 명시해 두는 편이 낫다.
   */
  animalSlot?: number
}

type SignatureOverlay = {
  image: string
  page?: number
  x: number
  y: number
  w: number
  h: number
}

type FormMapping = {
  template: string
  description: string
  filename: string
  /**
   * Optional date format override for the entire form's output.
   * 'dmy' — convert to dd/mm/yyyy (e.g. Annex III).
   * 'ymd_slash' — normalize to YYYY/MM/DD with zero-padded month/day (e.g. Form25).
   * Default (undefined) preserves the transform's output.
   */
  dateFormat?: 'dmy' | 'mdy_slash' | 'ymd_slash' | 'ymd_dash' | 'dmmmy'
  /**
   * true면 템플릿에 이미 기입된 텍스트 필드 값을 보존 — 매핑에 나열된
   * 필드만 새로 채우고 나머지는 템플릿 원본 appearance 그대로 유지.
   * Invoice처럼 pre-filled content가 많은 서식에 사용.
   */
  preserveTemplateText?: boolean
  /**
   * true면 발급 직전에 pdfForm.flatten() 호출 — 모든 폼 필드(text/checkbox)를
   * 페이지 컨텐트로 평탄화. 발급 후 위변조·우발 편집 방지, 리더별 렌더링
   * 일관성 확보. 단점: 발급 후 수정 불가.
   *
   * 원상복구: 이 키만 매핑 JSON 에서 빼면 해당 form 만 복원. 전체 비활성화는
   * fillPdfCore 의 `if (form.flatten)` 블록만 무력화하면 됨.
   */
  flatten?: boolean
  fields: Record<string, FieldMapping>
  /** Optional signature/stamp image overlays — applied only when caller opts in. */
  signatures?: SignatureOverlay[]
  /**
   * Static text overlays always drawn onto the generated PDF. Use for
   * hard-coded values in cells that have no form field (e.g. AU Babesia row
   * always "N/A" because Korea-origin dogs never visit mainland Africa).
   * Coordinates are PDF user-space (origin = bottom-left), size defaults to 10pt.
   */
  textOverlays?: { page?: number; x: number; y: number; text: string; size?: number }[]
  /**
   * Static line overlays — always drawn. Use to strike out printed template
   * text that has no form field (e.g. TK "Means of Transport (Lorry, rail
   * wagon, ship, or aircraft)": strike every option except aircraft).
   * Coordinates are PDF user-space (origin = bottom-left). thickness 기본 0.8pt.
   */
  lineOverlays?: { page?: number; x1: number; y1: number; x2: number; y2: number; thickness?: number; _at?: string }[]
  /**
   * Conditional ellipse (circle) overlays driven by a data value. For forms
   * where an option must be circled rather than typed — e.g. SGP's
   * "Sex (please circle): Male / Neutered Male / Female / Neutered female",
   * where the labels are baked into the template image so we draw a ring
   * around the matching option. Coordinates are PDF user-space (origin =
   * bottom-left); cx/cy = ellipse center, rx/ry = radii (points).
   * `source` is resolved via readSource; its (lowercased) value selects a case.
   */
  markOverlays?: {
    source: string
    page?: number
    borderWidth?: number
    cases: Record<string, { cx: number; cy: number; rx: number; ry: number }>
  }[]
  /**
   * Conditional line overlays driven by a data value — "(delete as appropriate)"
   * 문구를 자동으로 그어 준다. e.g. SGP 의 "the dog/cat (delete as appropriate)":
   * species 가 dog 면 'cat' 에, cat 이면 'dog' 에 취소선을 긋는다.
   *
   * `cases` 의 키는 **데이터 값**(readSource 결과 소문자)이고, 값은 그 값일 때
   * 그을 선들이다 — 즉 cases.dog 에는 '강아지일 때 지울 것'(= cat)이 들어간다.
   * 좌표는 PDF user-space(원점 좌하단), 선 하나가 취소선 하나.
   */
  conditionalLines?: {
    source: string
    page?: number
    thickness?: number
    cases: Record<string, { page?: number; x1: number; y1: number; x2: number; y2: number; _at?: string }[]>
  }[]
  /**
   * 조건 묶음 취소선 — conditionalLines 가 값 **하나**로 고르는 것과 달리, 여러 조건(종·중성화·
   * 인증 경로 등)이 **모두** 켜졌을 때 긋는다. 'nz26' = 뉴질랜드 신 IHS 건강증명서 — 조건은
   * lib/pdf-nz2026.ts, 좌표는 data/pdf-strikes-nz26.json(scripts/nz2026-layout.py 가 원본 문구
   * 위치에서 계산한 생성물 — 손으로 고치지 말 것). 'nz-legacy'는 구 서식의 종별 항목과
   * 봉인 면제 부분만 처리한다. 여러 마리를 한 장에 쓰면 문서 안의 모든 동물을 확인한다.
   */
  strikeFlags?: 'nz26' | 'nz-legacy'
}

type MappingsJson = Record<string, FormMapping>
const MAPS = mappings as MappingsJson

const LAB_INFO: Record<string, { name: string; country: string }> = {
  krsl:        { name: 'Komipharm Rabies Serology Laboratory', country: 'Republic of Korea' },
  // MAFF 지정기관 목록의 서울지역본부 전염병검사과 정식 명칭 (https://www.maff.go.jp/aqs/animal/dog/lab.html).
  // 일본 FormAC·FormRE, 대만 Form 002 에 공통으로 출력된다.
  apqa_seoul:  { name: 'Infectious Disease Inspection Division, Seoul Regional Office of Animal and Plant Quarantine Agency (APQA)', country: 'Republic of Korea' },
  apqa_hq:     { name: 'Animal and Plant Quarantine Agency (APQA)', country: 'Republic of Korea' },
  apqa_eu:     { name: 'Animal and Plant Quarantine Agency (APQA)', country: 'Republic of Korea' },
  ksvdl_r:     { name: 'Kansas State Rabies Laboratory', country: 'United States of America' },
  ksvdl:       { name: 'Kansas Veterinary Diagnostic Laboratory', country: 'United States of America' },
  vbddl:       { name: 'Vector Borne Disease Diagnostic Laboratory', country: 'United States of America' },
  arc_ovr:     { name: 'ARC-Onderstepoort Veterinary Research', country: 'South Africa' },
}

/**
 * 실험실 배송지 주소 — Invoice/ESD 의 Consignee 필드용.
 * inspection_lab 값으로 조회. 국내 실험실(APQA HQ 등)은 물리적 배송 없이 직접
 * 방문/전달하므로 Invoice 대상이 아님 — US 실험실만 정의.
 */
const LAB_SHIPPING: Record<string, { name: string; country: string; block: string }> = {
  ksvdl: {
    name: 'Kansas State Veterinary Diagnostic Laboratory',
    country: 'United States',
    block: [
      'Kansas State Veterinary Diagnostic Laboratory(KSVDL)',
      '1800 Denison Avenue, Mosier Hall D117',
      'Manhattan, KS, 66506, United States',
      'Tel. +1-866-512-5650 / emal: clientcare@vet.k-state.edu',
      'Tax ID#: 48-0771751',
    ].join('\n'),
  },
  vbddl: {
    name: 'Vector Borne Disease Diagnostic Lab',
    country: 'United States',
    block: [
      'Vector Borne Disease Diagnostic Lab',
      ' CVM Research Building, Room',
      ' 462A, 1060 William Moor Drive, Raleigh, NC 27606, USA',
      'Tel: +1 919-513-8279 / email: ncstatevectorborne@ncsu.edu',
      'Tax ID#: 56-6000756',
    ].join('\n'),
  },
  ksvdl_r: {
    name: 'Kansas State Rabies Laboratory',
    country: 'United States',
    block: [
      'Contact Name: Dr. Dale Claassen',
      'Tel. +1-785-532-4474 / emal: rabies@vet.k-state.edu',
      'Kansas State Rabies Laboratory, 2005 Research Park Circle',
      'Manhattan, KS, 66502, USA',
      'Tax ID#: 48-0771751',
    ].join('\n'),
  },
  arc_ovr: {
    name: 'ARC-Onderstepoort Veterinary Research',
    country: 'South Africa',
    block: [
      'ARC-Onderstepoort Veterinary Research (ARC-OVI)',
      'Diagnostic Registration, 100 Old Soutpan Road',
      'Onderstepoort, 0110, South Africa',
      'Tel. +27-12-529-9272 / email: LopezL@arc.agric.za',
      'VAT No.: 4140125313 / SARS Importers Code: CU01763412',
    ].join('\n'),
  },
}

function formatLabShipping(code: string, attr: string): string {
  const lab = LAB_SHIPPING[code.toLowerCase()]
  if (!lab) return ''
  if (attr === 'name') return lab.name
  if (attr === 'country') return lab.country
  if (attr === 'block' || attr === 'full') return lab.block
  if (attr === 'name_line') return lab.block.split('\n').join(', ')
  // line1/line2/city_state_zip/phone: 매핑에서 사용 안 함 — 호환성 위해 '' 반환.
  return ''
}

const SPECIES_EN: Record<string, string> = { dog: 'Dog', cat: 'Cat' }

/**
 * Hardcoded active ingredient + dose rate strings for parasiticide products
 * used by the AU certificate's parasite rows. Keys match product_id values
 * defined in PARASITE_FAMILIES (lib/vaccine-lookup.ts).
 * Dose strings are per-product manufacturer instructions in English for AU.
 */
const PARASITE_PRODUCT_INFO: Record<string, { ingredient: string; dose: string }> = {
  frontline_plus_dog:  { ingredient: 'Fipronil, (S)-methoprene', dose: '1 vial' },
  frontline_spray_cat: { ingredient: 'Fipronil', dose: '3-6 ml/kg BW' },
  drontal_plus_dog:    { ingredient: 'Pyrantel Pamoate, Praziquantel, Febantel', dose: '1 tablet/10 kg BW' },
  panacur_dog:         { ingredient: 'Fenbendazole', dose: '50 mg/kg BW' },
  panacur_cat:         { ingredient: 'Fenbendazole', dose: '50 mg/kg BW' },
  // Manufacturer's active ingredients; no dose is inferred from the product name.
  // https://www.boehringer-ingelheim.com/animal-health/products/nexgard-combo
  nexgard_cat_combo_cat: { ingredient: 'Esafoxolaner, Eprinomectin, Praziquantel', dose: '' },
}

/** sex code → English label used by Annex III (N. = neutered/spayed). */
const SEX_LABEL_EN: Record<string, string> = {
  male: 'Male',
  female: 'Female',
  neutered_male: 'N. male',
  spayed_female: 'N. female',
}

/** sex code → 한글 축약. 검역본부 혈청검사 신청서 등 한국 서식용. */
const SEX_LABEL_KO: Record<string, string> = {
  male: '수',
  female: '암',
  neutered_male: '중성화수',
  spayed_female: '중성화암',
}

/**
 * Destinations that require echinococcus (tapeworm) treatment for dogs.
 * Annex III's parasite section is only filled when the case destination
 * matches one of these — other EU/EEA destinations leave the rows blank.
 */
const TAPEWORM_REQUIRED_DESTINATIONS = [
  '영국', '아일랜드', '몰타', '북아일랜드', '노르웨이', '핀란드',
]

function destinationRequiresTapeworm(dest: unknown): boolean {
  if (typeof dest !== 'string' || !dest) return false
  return dest.split(',').map(destinationCountry).some(d => TAPEWORM_REQUIRED_DESTINATIONS.includes(d))
}

/** batch + expiry 병기 포맷 ("batch / expiry"). expiry 없으면 batch만. */
function joinBatchExpiry(batch: string, expiry: string): string {
  if (!expiry) return batch
  if (!batch) return expiry
  return `${batch} / ${expiry}`
}

/** Echinococcus treatment is required for dogs only — cats are exempt. */
function requiresTapewormForCase(caseRow: CaseRow, data: Record<string, unknown>): boolean {
  if (!destinationRequiresTapeworm(caseRow.destination)) return false
  const species = String(data.species ?? '').toLowerCase()
  return species === 'dog'
}

/** Destination contains 중국 (transit 케이스 포함, 콤마 분리). */
function destinationIsChina(dest: unknown): boolean {
  if (typeof dest !== 'string' || !dest) return false
  return dest.split(',').map(destinationCountry).includes('중국')
}

/**
 * 별지25 제조번호 칸에 제품 유효기간(사용기한)을 병기하는 여행지 — 호주·뉴질랜드·대만.
 * 대만은 2026-10-07 추가(사용자 지시 — 호주·뉴질랜드와 같은 방식으로 기입).
 */
const PRODUCT_EXPIRY_DESTINATIONS = ['호주', '뉴질랜드', '뉴질랜드(구)', '대만']
function destinationShowsProductExpiry(dest: unknown): boolean {
  if (typeof dest !== 'string' || !dest) return false
  const tokens = dest.split(',').map(destinationCountry)
  return tokens.some((t) => PRODUCT_EXPIRY_DESTINATIONS.includes(t))
}

/** YYYY-MM-DD → YYYY/MM/DD for Japan forms. */
function fmtDate(s: unknown): string {
  if (typeof s !== 'string' || !s) return ''
  return s.replace(/-/g, '/')
}

/** YYYY-MM-DD → dd/mm/yyyy for Australian forms. */
function fmtDateDMY(s: unknown): string {
  if (typeof s !== 'string') return ''
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  return `${m[3]}/${m[2]}/${m[1]}`
}

/** Compute full years + remaining months between birth and a reference date. */
function ageParts(birth: unknown, asOf: Date): { years: number; months: number } | null {
  if (typeof birth !== 'string') return null
  const m = birth.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const by = Number(m[1]); const bm = Number(m[2]) - 1; const bd = Number(m[3])
  let years = asOf.getFullYear() - by
  let months = asOf.getMonth() - bm
  if (asOf.getDate() < bd) months -= 1
  if (months < 0) { years -= 1; months += 12 }
  if (years < 0) return null
  return { years, months }
}

/**
 * 나이 계산 기준일 — 증명서 발행일(= 내원일 vet_visit_date). 없으면 오늘.
 * 발행일 칸이 쓰는 date_or_today 와 같은 기준이라 나이와 발행일이 일치한다.
 */
function issueDateOf(data: Record<string, unknown>): Date {
  const v = data.vet_visit_date
  if (typeof v === 'string') {
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  }
  return new Date()
}

/** Format raw digit string into 010-XXXX-XXXX (10–11 digit Korean mobile). */
function fmtPhoneDash(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  // 해외번호·내선·메모 같은 자유 입력은 **그대로** 찍는다 — 숫자만 남기면 +81 이 81 로 둔갑한다.
  if (!looksLikeKoreanPhoneInput(s)) return s
  // 한국 번호 표기는 domain/phone.ts 단일 출처 — 0507 안심번호(12자리)·서울 9자리 포함.
  // 예전엔 10·11자리만 끊어서 0507 번호가 하이픈 없이 통째로 찍혔다.
  return formatKoreanPhone(s)
}

// Korean phone → +82-AREA-XXXX-YYYY. Seoul (02) keeps 1-digit area code,
// everything else uses 2-digit. Subscriber part splits so the tail is 4 digits
// when ≥7 digits remain, else 3.
function fmtPhoneIntlKr(raw: unknown): string {
  let s = String(raw ?? '').replace(/\D/g, '')
  if (!s) return ''
  if (s.startsWith('82')) s = s.slice(2)
  if (s.startsWith('0')) s = s.slice(1)
  if (!s) return ''
  const areaLen = s.startsWith('2') ? 1 : 2
  const area = s.slice(0, areaLen)
  const rest = s.slice(areaLen)
  if (!rest) return `+82-${area}`
  const tailLen = rest.length >= 7 ? 4 : 3
  if (rest.length <= tailLen) return `+82-${area}-${rest}`
  return `+82-${area}-${rest.slice(0, rest.length - tailLen)}-${rest.slice(-tailLen)}`
}

/** Today's date as YYYY/MM/DD local. */
function todayYMDSlash(): string {
  const d = new Date()
  const y = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}/${mm}/${dd}`
}

/**
 * 임베드 폰트(NanumGothic)에 없는 확장 라틴 글리프(예: ō, é, ñ, ü)를
 * 분해 기반(NFD)으로 기본 글자 + combining mark 로 나눈 뒤 mark를 제거해 폰트가
 * 렌더 가능한 문자로 낮춤. 한글·숫자·기본 라틴·기본 구두점은 영향 없음.
 *
 * 예: "Izumiōtsu" → "Izumiotsu", "São Paulo" → "Sao Paulo".
 * 일본 한자·중국 한자·히라가나·가타카나 등 NFD로 해결 안 되는 글리프는 그대로 둠.
 */
function sanitizeForFont(text: string): string {
  if (!text) return text
  // NFD: 결합형 문자를 기본 글자 + combining mark 로 분해
  // replace: combining mark 영역(U+0300–U+036F) 만 제거 — 한글 자모·한자 등은 영향 없음
  // NFC: 한글 자모 분해된 형태(ㄱ+ㅏ+ㅇ)를 다시 precomposed 글자(강)로 재결합.
  //      이 단계가 없으면 한글이 자모 단위로 PDF에 들어가 폰트가 glyph를 못 찾음.
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
}

/**
 * 해외주소(자유텍스트 한 칸)에서 우편번호를 분리한다.
 * 별도 우편번호 필드가 없는 address_overseas 를 EU/UK 증명서의
 * Address / Address2 / Postal code 3칸으로 쪼갤 때 사용.
 *
 * 오추출 방지를 위해 **마지막 콤마 조각만** 검사한다 (거리번호 "1060 …" 등이
 * 우편번호로 잘못 잡히지 않도록). 조각이 1개뿐이면 손대지 않는다.
 * 지원 형식: 영국(SW7 5RR) → 미국 ZIP(12345/12345-6789) → 일반 숫자(4~6자리,
 * 조각의 맨앞·맨뒤). 독일 "10115 Berlin"·프랑스 "75001 Paris" 는 US ZIP 규칙이 잡음.
 */
/** 한 콤마 조각에서 우편번호를 탐지. 없으면 null. */
function detectPostalInSegment(seg: string): { postal: string; rest: string } | null {
  // 1) 영국 우편번호 (outward + space + inward, 예: SW7 5RR, EC1A 1BB)
  let m = seg.match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s+(\d[A-Z]{2})\b/i)
  if (m) return { postal: `${m[1]} ${m[2]}`.toUpperCase(), rest: seg.replace(m[0], '') }
  // 2) 미국 ZIP (5자리·ZIP+4) — 독일/프랑스 5자리 숫자 우편번호도 포함
  m = seg.match(/\b(\d{5}(?:-\d{4})?)\b/)
  if (m) return { postal: m[1], rest: seg.replace(m[0], '') }
  // 3) 일반 숫자 우편번호 (4~6자리) — 조각의 맨앞 또는 맨뒤일 때만 (거리번호 오추출 방지)
  m = seg.match(/^(\d{4,6})\b/) || seg.match(/\b(\d{4,6})$/)
  if (m) return { postal: m[1], rest: seg.replace(m[1], '') }
  return null
}

function extractOverseasPostal(raw: unknown): { postal: string; rest: string } {
  const s = typeof raw === 'string' ? raw.trim() : ''
  if (!s) return { postal: '', rest: '' }
  const segments = s.split(',').map(x => x.trim()).filter(Boolean)
  if (segments.length < 2) return { postal: '', rest: s } // 단일 조각 — 거리번호 오추출 방지
  // 마지막 조각을 먼저 본다. 마지막이 순수 알파벳(국가명일 확률↑)이고 조각이 3개 이상이면
  // 바로 앞 조각(도시+우편)까지 본다 — "street, 10115 Berlin, Germany" 형태 대응.
  const tryIdx = [segments.length - 1]
  if (segments.length >= 3 && /^[A-Za-z.\s]+$/.test(segments[segments.length - 1])) {
    tryIdx.push(segments.length - 2)
  }
  for (const idx of tryIdx) {
    const d = detectPostalInSegment(segments[idx])
    if (!d) continue
    const newSeg = d.rest.replace(/^[,\s]+|[,\s]+$/g, '').trim()
    const out = segments.slice()
    if (newSeg) out[idx] = newSeg
    else out.splice(idx, 1)
    return { postal: d.postal, rest: out.join(', ') }
  }
  return { postal: '', rest: s }
}

/**
 * 해외주소를 Address / Address2 / Postal code 로 분리.
 * 우편번호를 먼저 떼어낸 나머지를 address_part 와 동일 규칙으로 street/locality 로 쪼갠다
 * (앞부분=street, 뒤 최대 3조각=locality). 우편번호는 locality 에서 빠져 중복 표기 방지.
 */
function splitOverseasAddress(raw: unknown): { street: string; locality: string; postal: string } {
  const { postal, rest } = extractOverseasPostal(raw)
  const segments = rest.split(',').map(x => x.trim()).filter(Boolean)
  if (segments.length <= 1) return { street: rest, locality: '', postal }
  const streetCount = Math.max(1, segments.length - 3)
  return {
    street: segments.slice(0, streetCount).join(', '),
    locality: segments.slice(streetCount).join(', '),
    postal,
  }
}

/** rabies_dates: string[] 또는 {date, ...}[] 둘 다 지원 → 최신순 날짜 배열 */
function sortedDesc(dates: unknown): string[] {
  if (!Array.isArray(dates)) return []
  const normalized = dates
    .map(d => (typeof d === 'string' ? d : (d as { date?: string })?.date))
    .filter((d): d is string => typeof d === 'string' && !!d)
  return normalized.slice().sort((a, b) => b.localeCompare(a))
}

/** Same as sortedDesc but ascending — oldest first. */
function sortedAsc(dates: unknown): string[] {
  return sortedDesc(dates).slice().reverse()
}

interface ParasiteRecord {
  date: string
  product_id?: string | null
  /** Per-record user overrides (from repeatable-date-field.tsx).
   * When present, take precedence over catalog lookup values so PDFs
   * reflect what the user actually typed in the detail page. */
  product?: string | null
  manufacturer?: string | null
  lot?: string | null
  expiry?: string | null
  /** Immunity validity end — displayed as-is. Free text, e.g. '2029-04-20' or '3년'. */
  valid_until?: string | null
  /** 타병원 접종 — true 면 지정 약품(카탈로그) 폴백을 끄고 입력값만 사용. */
  other_hospital?: boolean
}
/** Sort parasite records (objects with date + optional product_id) by date desc. */
function sortedDescRecords(arr: unknown): ParasiteRecord[] {
  if (!Array.isArray(arr)) return []
  return arr
    .map(item => typeof item === 'string' ? { date: item } : (item as ParasiteRecord))
    .filter(r => r && typeof r.date === 'string' && r.date)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
}

/** Same as sortedDescRecords but ascending — oldest first. */
function sortedAscRecords(arr: unknown): ParasiteRecord[] {
  return sortedDescRecords(arr).slice().reverse()
}

/**
 * Resolve "Valid until" (validity_to) from vaccination date + rec.valid_until.
 *
 * - `rec.valid_until = '3년' | '3 yrs' | '3y'` → vaccination date + 3 years → 'YYYY/MM/DD'
 * - `rec.valid_until` empty/null → vaccination date + fallbackYears (default 1)
 * - `rec.valid_until` is a literal date like '2029-04-15' → returned as '2029/04/15'
 *
 * Returns '' when the vaccination date is malformed.
 */
function resolveValidityTo(
  rec: ParasiteRecord | null | undefined,
  date: string,
  fallbackYears = 1,
): string {
  const raw = rec?.valid_until?.trim()
  const yearsMatch = raw?.match(/^(\d+)\s*(?:년|yrs?|years?|y)$/i)
  if (raw && !yearsMatch) return fmtDate(raw)
  const years = yearsMatch ? Number(yearsMatch[1]) : fallbackYears
  const m = date.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  return `${Number(m[1]) + years}/${m[2]}/${m[3]}`
}

/**
 * Parse rec.valid_until as a year count. Defaults to 1 when empty or unparseable.
 * Used by the form25 N-year validity checkboxes.
 */
function parseValidYears(rec: ParasiteRecord | null | undefined): number {
  const raw = rec?.valid_until?.trim()
  const yearsMatch = raw?.match(/^(\d+)\s*(?:년|yrs?|years?|y)$/i)
  return yearsMatch ? Number(yearsMatch[1]) : 1
}

/**
 * Merge per-record user overrides (product/manufacturer/lot/expiry from the detail
 * page) on top of catalog lookup values. User input wins when non-empty.
 * 타병원 접종(other_hospital) record 는 카탈로그 폴백을 끄고 입력값만 사용한다 —
 * 빈 값이면 그대로 공백.
 */
function applyRecOverrides(
  rec: Pick<ParasiteRecord, 'product' | 'manufacturer' | 'lot' | 'expiry' | 'other_hospital'> | null | undefined,
  p: { vaccine?: string; product?: string; manufacturer?: string; batch?: string | null; expiry?: string | null } | null,
): { name: string; manufacturer: string; serial: string; expiry: string } {
  // 타병원 접종은 지정 약품(카탈로그)을 쓰지 않는다.
  const cat = rec?.other_hospital ? null : p
  const name = rec?.product?.trim() || cat?.vaccine || cat?.product || ''
  const manufacturer = rec?.manufacturer?.trim() || cat?.manufacturer || ''
  const serial = rec?.lot?.trim() || cat?.batch || ''
  const expiryRaw = rec?.expiry?.trim() || cat?.expiry || ''
  return { name, manufacturer, serial, expiry: fmtDate(expiryRaw) }
}

/**
 * "기타 예방접종 및 기생충 처치내역" 슬롯 채우기용 시퀀스.
 * 우선순위: 종합백신 → 외부구충 → 내부구충 → (추후) 내외부 합제.
 * 각 타입당 가장 최근 1건만 픽업하고, 없는 타입은 스킵해서 앞으로 당김.
 */
interface OtherVacEntry {
  type: 'Vaccination' | 'Parasiticide'
  /** 세부 종류 — VHC 처럼 행마다 종류명(DHPPL·Kennel Cough…)을 적는 서식용. */
  kind: OtherVacKind
  name: string
  manufacturer: string
  serial: string
  /** Product (batch) expiry — catalog's `expiry` field. Empty when unknown
   * (e.g. parasiticide without batch-level expiry data). Used by Form25AuNz's
   * serial_with_expiry renderer as the fallback (parasiticides) batch-cell suffix. */
  expiry: string
  /** Immunity validity end (면역유효기간) — vaccination date + valid_until (default 1y),
   * as 'YYYY/MM/DD'. Empty for parasiticides (no immunity window). Form25AuNz's
   * serial_with_expiry renderer prefers this over `expiry` so vaccine rows show
   * "batch / 면역유효기간". */
  validity: string
  date: string
}
type OtherVacKind = 'rabies' | 'general' | 'civ' | 'kennel' | 'covid' | 'external' | 'internal' | 'combo' | 'heartworm'

/**
 * 별지 제25호 (Form25 / Form25AuNz) "기타 예방접종 및 기생충 처치내역" 슬롯 시퀀스.
 *
 * 표시 순서 (사용자 요구):
 *   종합백신 → 독감(CIV) → 켄넬코프 → 코로나 → 외부구충 → 내부구충 → 심장사상충
 * (광견병은 별도 dedicated 슬롯이라 여기 포함하지 않음.)
 *
 * 각 타입당 최대 `maxPerType` 회차까지, 슬롯에 들어가는 순서는
 * 과거→최신 (oldest→newest of the latest N). 비어있는 카테고리는 스킵하고
 * 다음 카테고리를 앞으로 당김.
 *
 * 콤보 외/내 구충제는 external 측에서 한 번만 표시 (internal 측 동일 record 스킵).
 *
 * - Form25 (3슬롯): maxPerType=1 — 카테고리당 최신 1건씩
 * - Form25AuNz (8슬롯): maxPerType=3 — 카테고리당 최신 3회차
 */
function buildVaccineSequenceUnified(
  data: Record<string, unknown>,
  maxPerType: number,
  allowedVaccines?: string[],
): OtherVacEntry[] {
  const species = String(data.species ?? '').toLowerCase()
  const hasSpecies = species === 'dog' || species === 'cat'
  const weightKg = Number(String(data.weight ?? '').replace(/[^\d.]/g, '')) || 0
  const out: OtherVacEntry[] = []
  const allowed = (k: string) => !allowedVaccines || allowedVaccines.includes(k)

  // 최근 maxPerType 회차를 과거→최신 순으로 반환.
  const latestAscending = (records: unknown): ParasiteRecord[] => {
    const sorted = sortedDescRecords(records).slice(0, maxPerType)
    return sorted.slice().reverse()
  }

  // 0. 광견병 overflow — dedicated 슬롯 수보다 많이 선택된 광견병 접종 중
  // 슬롯에 못 들어간 더 오래된 것. fillPdfCore 가 사용자 선택(rabiesIndices)에서
  // 최근 N개를 dedicated 로 보낸 뒤 나머지를 desc(최근 → 오래된) 순으로 여기에 둠.
  // 카테고리 cap 적용 안 함 — 받은 순서 그대로 "기타 예방접종" 칸 앞쪽에 prepend.
  const rabiesOverflow = data.rabies_overflow
  if (Array.isArray(rabiesOverflow) && rabiesOverflow.length > 0) {
    for (const rec of rabiesOverflow as ParasiteRecord[]) {
      if (!rec?.date) continue
      const p = lookupRabies(rec.date)
      out.push({ type: 'Vaccination', kind: 'rabies', ...applyRecOverrides(rec, p), validity: resolveValidityTo(rec, rec.date, 1), date: fmtDate(rec.date) })
    }
  }

  // 1. 종합백신 (Vaccination)
  if (allowed('general')) {
    for (const rec of latestAscending(data.general_vaccine_dates)) {
      const p = hasSpecies ? lookupComprehensive(species as 'dog' | 'cat', rec.date) : null
      out.push({ type: 'Vaccination', kind: 'general', ...applyRecOverrides(rec, p), validity: resolveValidityTo(rec, rec.date, 1), date: fmtDate(rec.date) })
    }
  }

  // 2. 독감 CIV (Vaccination)
  if (allowed('civ')) {
    for (const rec of latestAscending(data.civ_dates)) {
      const p = lookupCiv(rec.date)
      out.push({ type: 'Vaccination', kind: 'civ', ...applyRecOverrides(rec, p), validity: resolveValidityTo(rec, rec.date, 1), date: fmtDate(rec.date) })
    }
  }

  // 3. 켄넬코프 (Vaccination)
  if (allowed('kennel')) {
    for (const rec of latestAscending(data.kennel_cough_dates)) {
      const p = lookupKennelCough()
      out.push({ type: 'Vaccination', kind: 'kennel', ...applyRecOverrides(rec, p), validity: resolveValidityTo(rec, rec.date, 1), date: fmtDate(rec.date) })
    }
  }

  // 코로나 — 인도 등에서 표시하는 개 코로나바이러스 접종.
  if (allowed('covid') && species === 'dog') {
    for (const rec of latestAscending(data.covid_dates)) {
      out.push({ type: 'Vaccination', kind: 'covid', ...applyRecOverrides(rec, lookupCovid(rec.date)), validity: resolveValidityTo(rec, rec.date, 1), date: fmtDate(rec.date) })
    }
  }

  // 4. 외부구충 (Parasiticide) — combos included here.
  const externalRecords = allowed('external_parasite') ? latestAscending(data.external_parasite_dates) : []
  const comboKeysFromExternal = new Set<string>()
  for (const rec of externalRecords) {
    if (rec.product_id && getParasiteFamily(rec.product_id)?.kind === 'combo') {
      comboKeysFromExternal.add(`${rec.product_id}@${rec.date}`)
    }
  }
  const pushParasite = (rec: ParasiteRecord, side: 'external' | 'internal' | 'heartworm') => {
    const isCombo = !!rec.product_id && getParasiteFamily(rec.product_id)?.kind === 'combo'
    const kind: OtherVacKind = isCombo && side !== 'heartworm' ? 'combo' : side
    if (rec.product_id) {
      const p = lookupParasiteById(rec.product_id, { date: rec.date, weightKg })
      out.push({ type: 'Parasiticide', kind, ...applyRecOverrides(rec, p), validity: '', date: fmtDate(rec.date) })
      return
    }
    let p: { vaccine?: string; product?: string; manufacturer?: string; batch?: string | null; expiry?: string | null } | null = null
    if (hasSpecies) {
      if (side === 'external') p = lookupExternalParasite(species as 'dog' | 'cat', rec.date, weightKg)
      else if (side === 'internal') p = lookupInternalParasite(species as 'dog' | 'cat', rec.date, weightKg)
      else p = lookupHeartworm(species as 'dog' | 'cat', weightKg)
    }
    out.push({ type: 'Parasiticide', kind, ...applyRecOverrides(rec, p), validity: '', date: fmtDate(rec.date) })
  }
  for (const rec of externalRecords) pushParasite(rec, 'external')

  // 5. 내부구충 (Parasiticide) — external 콤보로 이미 출력된 record 는 스킵.
  if (allowed('internal_parasite')) {
    for (const rec of latestAscending(data.internal_parasite_dates)) {
      if (rec.product_id && getParasiteFamily(rec.product_id)?.kind === 'combo') {
        if (comboKeysFromExternal.has(`${rec.product_id}@${rec.date}`)) continue
      }
      pushParasite(rec, 'internal')
    }
  }

  // 6. 심장사상충 (Parasiticide)
  if (allowed('heartworm')) {
    for (const rec of latestAscending(data.heartworm_dates)) {
      pushParasite(rec, 'heartworm')
    }
  }

  return out
}

/** Form25 — "기타 예방접종" 3칸. */
const FORM25_OTHER_SLOTS = 3
/** Form25AuNz(별지25 EX) — 확장 8칸. */
const FORM25_AUNZ_OTHER_SLOTS = 8

function buildOtherVaccineSequence(data: Record<string, unknown>, allowedVaccines?: string[]): OtherVacEntry[] {
  return mergeParasiticideDoses(buildVaccineSequenceUnified(data, 1, allowedVaccines), FORM25_OTHER_SLOTS)
}

function buildExpandedVaccineSequence(data: Record<string, unknown>, maxPerType = 3, allowedVaccines?: string[]): OtherVacEntry[] {
  return mergeParasiticideDoses(
    buildVaccineSequenceUnified(data, maxPerType, allowedVaccines),
    FORM25_AUNZ_OTHER_SLOTS,
  )
}

/** VHC — 광견병(1행 고정) 아래 "Vaccination & Treatment" 5칸. */
const VHC_OTHER_SLOTS = 5

/**
 * VHC 2~6행 — 별지25 와 같은 순서(종합→독감→켄넬코프→외부→내부→심장사상충),
 * 종류당 최신 1건, 없는 종류는 건너뛰어 앞으로 당긴다. 종전엔 행마다 종류가 고정돼
 * (종합·독감·외부·내부 + 6행 수동) 켄넬코프·심장사상충이 기입되지 않았다.
 *
 * 6종이 다 있으면 5칸을 넘는다 → 마지막 칸에 남은 항목을 전부 " / " 로 병기
 * (AU 서식 vaccine_desc_rest 와 같은 방식 — 잘려서 처치가 증명서에서 빠지는 것보다 낫다).
 */
function vhcSlotEntries(data: Record<string, unknown>, idx: number, allowedVaccines?: string[]): OtherVacEntry[] {
  const seq = buildVaccineSequenceUnified(data, 1, allowedVaccines)
  return idx === VHC_OTHER_SLOTS - 1 ? seq.slice(idx) : seq.slice(idx, idx + 1)
}

function vhcTypeLabel(kind: OtherVacKind, species: string): string {
  switch (kind) {
    case 'rabies': return 'Rabies'
    case 'general': return species === 'cat' ? 'FVRCP' : 'DHPPL'
    case 'civ': return 'CIV'
    case 'kennel': return 'Kennel Cough'
    case 'covid': return 'Canine Coronavirus'
    case 'external': return 'External Parasite'
    case 'internal': return 'Internal Parasite'
    case 'combo': return 'External & Internal Parasite'
    case 'heartworm': return 'Heartworm'
  }
}

interface TiterRec { date: string | null; value: string | null; lab: string | null }

function sortedTiters(records: unknown): TiterRec[] {
  if (!Array.isArray(records)) return []
  return (records as TiterRec[])
    .filter(r => r && r.date)
    .slice()
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}

/** Earliest titer date = 1차 광견병항체검사 */
function firstTiterDate(data: Record<string, unknown>): string | null {
  const recs = sortedTiters(data.rabies_titer_records)
  if (recs.length === 0) return null
  return recs[recs.length - 1].date ?? null
}

/** rabies_dates 중 1차 항체검사일 이후(>)만, 최신순 */
function rabiesDatesAfterFirstTiter(raw: unknown, data: Record<string, unknown>): string[] {
  const after = firstTiterDate(data)
  const all = sortedDesc(raw)
  if (!after) return []
  return all.filter(d => d > after)
}

type Resolved = string | boolean

/** _en 필드가 비어있으면 한글 필드로 폴백 */
const EN_FALLBACK: Record<string, string> = {
  customer_name_en: 'customer_name',
  pet_name_en: 'pet_name',
  breed_en: 'breed',
  color_en: 'color',
  sex_en: 'sex',
  address_en: 'address_kr',
  // address_overseas: 폴백 없음 — 비어있으면 그대로 비움 (여행지 해외 주소는 한국 주소로 대체 불가)
}

export function readSource(
  source: string,
  caseRow: CaseRow,
  data: Record<string, unknown>,
): unknown {
  if (source === 'document_owner_names_en') return documentOwnerNames(caseRow, data, 'en')
  if (source === 'document_owner_names_ko') return documentOwnerNames(caseRow, data, 'ko')
  if (source === 'nz_importer_document_name') return nzImporterName(caseRow, data)
  if (source === 'nz_importer_address') return data.address_overseas ?? ''
  if (source === 'nz_arrival_port') return nzArrivalPort(data.entry_airport)
  // Composite English customer name: "First Last" from split data fields,
  // falling back to the legacy customer_name_en column.
  if (source === 'customer_name_en') {
    const first = ((data.customer_first_name_en as string) ?? '').trim()
    const last = ((data.customer_last_name_en as string) ?? '').trim()
    if (first || last) return [first, last].filter(Boolean).join(' ')
    const legacy = (caseRow as unknown as Record<string, unknown>).customer_name_en
    if (legacy != null && legacy !== '') return legacy
    // Final fallback to Korean name
    return (caseRow as unknown as Record<string, unknown>).customer_name ?? ''
  }

  // Split English name parts — data 분리 필드가 비면 legacy column 을 같은 순서("Last First")
  // 로 분해해 폴백. 예전 share 폼·엑셀 유입분은 합본 column 에만 남아 있다.
  if (source === 'customer_first_name_en' || source === 'customer_last_name_en') {
    const direct = String((data[source] as string | undefined) ?? '').trim()
    if (direct) return direct
    const legacy = (caseRow as unknown as Record<string, unknown>).customer_name_en
    const parts = splitCustomerNameEn(typeof legacy === 'string' ? legacy : '')
    return source === 'customer_last_name_en' ? parts.last : parts.first
  }

  // 여행지의 영문 표기 — 해외 기관 서식의 "Country Being Sent To" 같은 칸에 쓴다.
  // caseRow.destination 은 한글(예: 뉴질랜드)이라 그대로 넣으면 현지에서 못 읽는다.
  if (source === 'destination_en') {
    const dest = (caseRow as unknown as Record<string, unknown>).destination
    return typeof dest === 'string' && dest.trim() ? destinationEnglish(dest) : ''
  }

  // Lab-specific inspection date from infectious_disease_records.
  // Pattern: `infectious_date:<lab>` (e.g. ksvdl, vbddl, apqa_hq).
  // ① 해당 기관 기록 → ② 기관 미지정(lab 비어있음) 기록 → ③ vet_visit_date.
  // ②가 필요한 이유: 자동채움이 검사기관을 못 붙인 기록(2026-08-11 이전 버그 · 펫무브앱에서
  //   보호자가 직접 입력한 검사일)이 있으면 ①이 빈손이라 채혈일 칸이 내원일로 튀거나 비었다.
  //   다른 기관 기록은 절대 끌어오지 않는다 — lab 이 붙어 있으면 그 기관 것이다.
  const infDateMatch = source.match(/^infectious_date:(.+)$/)
  if (infDateMatch) {
    const lab = infDateMatch[1]
    const recs = data.infectious_disease_records
    if (Array.isArray(recs)) {
      const list = recs as Array<{ lab?: string | null; date?: string | null }>
      const rec = list.find(r => r.lab === lab)
      if (rec?.date) return rec.date
      const unlabeled = list.find(r => !r.lab && r.date)
      if (unlabeled?.date) return unlabeled.date
    }
    return data.vet_visit_date ?? ''
  }

  // Lab-specific titer collection date from rabies_titer_records.
  // Pattern: `titer_date:<lab>` (e.g. apqa_hq, krsl, ksvdl_r).
  // 여러 레코드면 최신(date 내림차순 첫 번째) 사용. 매칭 없으면 vet_visit_date.
  const titerDateMatch = source.match(/^titer_date:(.+)$/)
  if (titerDateMatch) {
    const lab = titerDateMatch[1]
    const recs = data.rabies_titer_records
    if (Array.isArray(recs)) {
      const matched = (recs as Array<{ lab?: string; date?: string | null }>)
        .filter(r => r.lab === lab && r.date)
        .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
      if (matched[0]?.date) return matched[0].date
    }
    return data.vet_visit_date ?? ''
  }

  // Direct `address_city`: legacy saves sometimes captured "Republic of Korea"
  // as city because roadAddressEnglish included the country. Re-derive from
  // address_en when we detect that bad value.
  if (source === 'address_city') {
    const stored = String(data.address_city ?? '').trim()
    if (stored && !/^republic of korea$/i.test(stored)) return stored
    const addrEn = String(data.address_en ?? '')
    const parts = addrEn.split(',').map(s => s.trim()).filter(Boolean)
    const cleaned = parts.length > 0 && /^republic of korea$/i.test(parts[parts.length - 1])
      ? parts.slice(0, -1) : parts
    const last = cleaned[cleaned.length - 1] ?? ''
    const secondLast = cleaned[cleaned.length - 2] ?? ''
    return /-do$/i.test(last) && secondLast ? secondLast : last
  }

  // Microchip 계열 — caseRow.microchip 은 컬럼(주칩), microchip_secondary /
  // microchip_tertiary 는 data jsonb(보조칩 최대 2개).
  // 출력 포맷: 3자리 단위 스페이스 그룹핑 (예: "123 456 789 012 345").
  //   microchip_combined       — "주칩 / 보조1 / 보조2" (있는 것만)
  //   microchip_primary        — 주칩만 (별지25/EX 칩 칸 — 보조칩은 각주로 분리)
  //   microchip_secondary_note — "* 보조 마이크로칩 번호: <보조1>[, <보조2>]", 없으면 공란
  if (source === 'microchip_combined' || source === 'microchip_primary' || source === 'microchip_secondary_note') {
    const fmt = (raw: unknown): string => {
      const digits = String(raw ?? '').replace(/\D/g, '')
      if (!digits) return ''
      // 15자리 ISO 11784 표준이면 5그룹 × 3자리. 그 외 길이도 3자리씩 좌→우 그룹핑.
      return digits.replace(/(\d{3})(?=\d)/g, '$1 ')
    }
    const primary = fmt((caseRow as unknown as Record<string, unknown>).microchip)
    const secondaries = [data.microchip_secondary, data.microchip_tertiary].map(fmt).filter(Boolean)
    if (source === 'microchip_primary') return primary
    if (source === 'microchip_secondary_note') {
      return secondaries.length > 0 ? `* 보조 마이크로칩 번호: ${secondaries.join(', ')}` : ''
    }
    return [primary, ...secondaries].filter(Boolean).join(' / ')
  }

  // address_zipcode with fallback: if not stored separately, try to extract
  // "(XXXXX) ..." prefix from address_kr, or numeric-only segment from address_en.
  if (source === 'address_zipcode') {
    const stored = String(data.address_zipcode ?? '').trim()
    if (stored) return stored
    const krAddr = String(data.address_kr ?? '')
    const km = krAddr.match(/^\s*[\(\[]?\s*(\d{5,6})\s*[\)\]]?/)
    if (km) return km[1]
    const enAddr = String(data.address_en ?? '')
    const em = enAddr.match(/(?:^|[\s,])(\d{5,6})(?:[\s,]|$)/)
    if (em) return em[1]
    return ''
  }

  // Composite "Post code / Place" — "<zipcode> <city>" for EU forms that combine
  // both into one field. Falls back gracefully when either part is missing.
  // Legacy: if zipcode isn't stored but address has "(XXXXX) " prefix, extract it.
  if (source === 'postcode_place') {
    let zip = String(data.address_zipcode ?? '').trim()
    if (!zip) {
      const krAddr = String(data.address_kr ?? '')
      const m = krAddr.match(/^\((\d{4,6})\)/)
      if (m) zip = m[1]
    }
    let city = String(data.address_city ?? '').trim()
    // Defensive: older saves sometimes captured "Republic of Korea" as city
    // because roadAddressEnglish included the country at the end. Skip it.
    if (/^republic of korea$/i.test(city)) {
      const addrEn = String(data.address_en ?? '')
      const parts = addrEn.split(',').map(s => s.trim()).filter(Boolean)
      const cleaned = parts.length > 0 && /^republic of korea$/i.test(parts[parts.length - 1])
        ? parts.slice(0, -1) : parts
      const last = cleaned[cleaned.length - 1] ?? ''
      const secondLast = cleaned[cleaned.length - 2] ?? ''
      city = /-do$/i.test(last) && secondLast ? secondLast : last
    }
    return [zip, city].filter(Boolean).join(' ')
  }

  // Composite `address_en_no_country` — address_en with trailing "Republic of
  // Korea" stripped, for forms where the country is labeled separately (e.g.
  // CH §1 Address + static "Country: Republic of Korea" label).
  if (source === 'address_en_no_country') {
    const s = String(data.address_en ?? '').trim()
    if (!s) return ''
    const parts = s.split(',').map(seg => seg.trim()).filter(Boolean)
    const cleaned = parts.length > 0 && /^republic of korea$/i.test(parts[parts.length - 1])
      ? parts.slice(0, -1) : parts
    return cleaned.join(', ')
  }

  // 한국 영문 주소를 4칸 분해 (street/state) — city/zip은 별도 source 활용
  // Daum 표준 영문주소 포맷: "<번지>[,] <도로명>, <구/시>, <시도>" (번지/도로명 사이 콤마 유무 변동).
  // 예) "152, Teheran-ro, Gangnam-gu, Seoul" 또는 "152 Teheran-ro, Gangnam-gu, Seoul"
  if (source === 'address_en_street') {
    const s = String(data.address_en ?? '').trim()
    if (!s) return ''
    let parts = s.split(',').map(seg => seg.trim()).filter(Boolean)
    if (parts.length > 0 && /^republic of korea$/i.test(parts[parts.length - 1])) parts = parts.slice(0, -1)
    // 마지막 2개 토큰(구/시 + 시도)은 CITY/STATE 필드 몫. 그 앞부분이 STREET.
    // 4토큰: ["152","Teheran-ro","Gangnam-gu","Seoul"] → "152 Teheran-ro"
    // 3토큰: ["152 Teheran-ro","Gangnam-gu","Seoul"] → "152 Teheran-ro"
    // 2토큰: ["152 Teheran-ro","Seoul"] → "152 Teheran-ro"
    // 1토큰: ["151"] → "151"
    if (parts.length >= 3) parts = parts.slice(0, parts.length - 2)
    else if (parts.length === 2) parts = parts.slice(0, 1)
    return parts.join(' ')
  }
  if (source === 'address_en_state') {
    const s = String(data.address_en ?? '').trim()
    if (!s) return ''
    const parts = s.split(',').map(seg => seg.trim()).filter(Boolean)
    if (parts.length > 0 && /^republic of korea$/i.test(parts[parts.length - 1])) parts.pop()
    return parts[parts.length - 1] ?? ''
  }

  // 해외 주소(address_overseas) 4칸 분해 — "Street, City, ST" 형식 가정
  if (source === 'address_overseas_street') {
    const s = String(data.address_overseas ?? '').trim()
    if (!s) return ''
    const parts = s.split(',').map(seg => seg.trim()).filter(Boolean)
    return parts[0] ?? ''
  }
  if (source === 'address_overseas_city') {
    const s = String(data.address_overseas ?? '').trim()
    if (!s) return ''
    const parts = s.split(',').map(seg => seg.trim()).filter(Boolean)
    if (parts.length < 2) return ''
    return parts[parts.length - 2] ?? ''
  }
  if (source === 'address_overseas_state') {
    const s = String(data.address_overseas ?? '').trim()
    if (!s) return ''
    const parts = s.split(',').map(seg => seg.trim()).filter(Boolean)
    if (parts.length < 2) return ''
    return parts[parts.length - 1] ?? ''
  }
  // city → 하와이 섬 매핑 (Honolulu → Oahu 등)
  if (source === 'address_overseas_island') {
    const s = String(data.address_overseas ?? '').trim()
    if (!s) return ''
    const parts = s.split(',').map(seg => seg.trim()).filter(Boolean)
    if (parts.length < 2) return ''
    const city = (parts[parts.length - 2] ?? '').toLowerCase()
    const HAWAII_ISLAND_MAP: Record<string, string> = {
      honolulu: 'Oahu', waikiki: 'Oahu', kailua: 'Oahu', kaneohe: 'Oahu',
      'pearl city': 'Oahu', ewa: 'Oahu', waianae: 'Oahu', haleiwa: 'Oahu',
      mililani: 'Oahu', wahiawa: 'Oahu', aiea: 'Oahu',
      lahaina: 'Maui', kahului: 'Maui', wailuku: 'Maui', kihei: 'Maui',
      hana: 'Maui', paia: 'Maui', makawao: 'Maui',
      hilo: 'Hawaii', kona: 'Hawaii', 'kailua-kona': 'Hawaii',
      waimea: 'Hawaii', pahoa: 'Hawaii', volcano: 'Hawaii',
      lihue: 'Kauai', kapaa: 'Kauai', princeville: 'Kauai', poipu: 'Kauai', hanalei: 'Kauai',
      kaunakakai: 'Molokai', 'lanai city': 'Lanai',
    }
    for (const [key, island] of Object.entries(HAWAII_ISLAND_MAP)) {
      if (city.includes(key)) return island
    }
    return ''
  }

  // address_overseas: 국가별로 저장 위치가 top-level(data.address_overseas) vs
  // 나라별 extra 객체(data.{japan,hawaii,philippines,thailand}_extra.address_overseas) 로
  // 갈라져 있어, 두 경로 모두 확인하는 fallback.
  if (source === 'address_overseas') {
    const top = (data.address_overseas as string | null | undefined)
    if (top != null && top !== '') return top
    const nestedKeys = ['japan_extra', 'hawaii_extra', 'philippines_extra', 'thailand_extra']
    for (const key of nestedKeys) {
      const nested = data[key] as { address_overseas?: string | null } | undefined
      const val = nested?.address_overseas
      if (val != null && val !== '') return val
    }
    return ''
  }

  // Composite animal description: "<breed>, <color>, <weight>kg".
  // Used by Identification Declaration's Description / Breed-color-size fields.
  // Drops empty parts; weight gets a "kg" suffix only when present.
  if (source === 'animal_description') {
    const breed = String(data.breed_en ?? '').trim()
    const color = String(data.color_en ?? '').trim()
    const weightRaw = String(data.weight ?? '').trim()
    const parts: string[] = []
    if (breed) parts.push(breed)
    if (color) parts.push(color)
    if (weightRaw) parts.push(`${weightRaw}kg`)
    return parts.join(', ')
  }

  // ── 통합 추가정보 fallback ──
  // 통합 리팩터로 추가정보가 top-level 키(data.entry_date 등)로 이전됐지만,
  // PDF 매핑은 여전히 country_extra 객체 + 레거시 키(arrival_date 등)를 참조.
  // 각 country_extra source 에 대해, nested 우선 + 없으면 unified top-level fallback.
  if (source === 'thailand_extra') {
    const nested = ((data.thailand_extra as Record<string, unknown>) ?? {})
    return {
      ...nested,
      address_overseas: nested.address_overseas ?? data.address_overseas,
      passport_number: nested.passport_number ?? data.passport_number,
      passport_expiry_date: nested.passport_expiry_date ?? data.passport_expiry_date,
      passport_issuer: nested.passport_issuer ?? data.passport_issuer,
      arrival_date: nested.arrival_date ?? data.entry_date,
      arrival_time: nested.arrival_time ?? data.entry_time,
      arrival_flight_number: nested.arrival_flight_number ?? data.entry_flight_number,
      arrival_airport: nested.arrival_airport ?? data.entry_airport,
      // 검역소·도착지 = 입국공항 (Bangkok=BKK, Phuket=HKT, Chiang Mai=CNX 의미적 동일).
      quarantine_location: nested.quarantine_location ?? data.entry_airport,
    }
  }
  if (source === 'switzerland_extra') {
    const nested = ((data.switzerland_extra as Record<string, unknown>) ?? {})
    return {
      ...nested,
      entry_date: nested.entry_date ?? data.entry_date,
      entry_airport: nested.entry_airport ?? data.entry_airport,
      entry_purpose: nested.entry_purpose ?? data.entry_purpose,
      cropped: nested.cropped ?? data.cropped,
      email: nested.email ?? data.email,
    }
  }
  if (source === 'australia_extra') {
    const nested = ((data.australia_extra as Record<string, unknown>) ?? {})
    return {
      ...nested,
      permit_no: nested.permit_no ?? data.permit_no,
      id_date: nested.id_date ?? data.id_date,
      sample_received_date: nested.sample_received_date ?? data.sample_received_date,
    }
  }
  if (source === 'new_zealand_extra') {
    const nested = ((data.new_zealand_extra as Record<string, unknown>) ?? {})
    return {
      ...nested,
      permit_no: nested.permit_no ?? data.permit_no,
    }
  }
  // 일본/필리핀/미국/하와이는 현재 PDF 매핑에 직접 source 사용 안 됨 (있어도 동일 패턴 적용).
  if (source === 'japan_extra') {
    const nested = ((data.japan_extra as Record<string, unknown>) ?? {})
    const inb = (nested.inbound as Record<string, unknown> | undefined) ?? {}
    const outb = (nested.outbound as Record<string, unknown> | undefined) ?? {}
    return {
      ...nested,
      address_overseas: nested.address_overseas ?? data.address_overseas,
      email: nested.email ?? data.email,
      certificate_no: nested.certificate_no ?? data.certificate_no,
      inbound: {
        ...inb,
        date: inb.date ?? data.entry_date,
        departure_airport: inb.departure_airport ?? data.entry_departure_airport,
        arrival_airport: inb.arrival_airport ?? data.entry_airport,
        flight_number: inb.flight_number ?? data.entry_flight_number,
        transport: inb.transport ?? data.entry_transport,
      },
      outbound: {
        ...outb,
        date: outb.date ?? data.return_date,
        departure_airport: outb.departure_airport ?? data.return_departure_airport,
        arrival_airport: outb.arrival_airport ?? data.return_arrival_airport,
        flight_number: outb.flight_number ?? data.return_flight_number,
        transport: outb.transport ?? data.return_transport,
      },
    }
  }
  if (source === 'usa_extra') {
    const nested = ((data.usa_extra as Record<string, unknown>) ?? {})
    return {
      ...nested,
      passport_number: nested.passport_number ?? data.passport_number,
      birth_date: nested.birth_date ?? data.holder_birth_date,
      us_phone: nested.us_phone ?? data.overseas_phone,
      arrival_date: nested.arrival_date ?? data.entry_date,
    }
  }
  if (source === 'philippines_extra') {
    const nested = ((data.philippines_extra as Record<string, unknown>) ?? {})
    return {
      ...nested,
      address_overseas: nested.address_overseas ?? data.address_overseas,
      email: nested.email ?? data.email,
      postal_code: nested.postal_code ?? data.postal_code,
      passport_number: nested.passport_number ?? data.passport_number,
      passport_expiry_date: nested.passport_expiry_date ?? data.passport_expiry_date,
      arrival_airport: nested.arrival_airport ?? data.entry_airport,
    }
  }
  if (source === 'hawaii_extra') {
    const nested = ((data.hawaii_extra as Record<string, unknown>) ?? {})
    return {
      ...nested,
      address_overseas: nested.address_overseas ?? data.address_overseas,
      postal_code: nested.postal_code ?? data.postal_code,
      email_address: nested.email_address ?? data.email,
      passport_number: nested.passport_number ?? data.passport_number,
      passport_expiry_date: nested.passport_expiry_date ?? data.passport_expiry_date,
      passport_issuing_country: nested.passport_issuing_country ?? data.passport_issuing_country ?? data.passport_issuer,
      date_of_birth: nested.date_of_birth ?? data.holder_birth_date,
    }
  }

  const fromRow = (caseRow as unknown as Record<string, unknown>)[source]
  const v = fromRow != null ? fromRow : data[source]
  if (v != null && v !== '') return v
  const fallback = EN_FALLBACK[source]
  if (fallback) {
    const fromRow2 = (caseRow as unknown as Record<string, unknown>)[fallback]
    return fromRow2 != null ? fromRow2 : data[fallback]
  }
  return v
}

/**
 * vaccine_desc 계열 한 회차의 항목값. `vaccine_desc`(행별)과 `vaccine_desc_rest`(나머지 병합)가 공유.
 * kind 별 카탈로그 조회 + 기록 입력값(applyRecOverrides) 우선 규칙은 한 곳에만 둔다.
 */
function resolveVaccineDescAttr(
  kind: string,
  attr: string,
  rec: ParasiteRecord,
  data: Record<string, unknown>,
): string {
  const date = rec.date
  if (!date) return ''
  if (attr === 'date') return fmtDate(date)
  if ((kind === 'civ' || kind === 'comprehensive') && attr === 'validity_from') return fmtDate(date)
  // validity_to: rec.valid_until (예: "3년") 우선, 없으면 접종일 + 1년 기본.
  // rabies/civ/comprehensive는 기본 1년. 다른 kind는 아래 catalog fallback 사용.
  if ((kind === 'civ' || kind === 'comprehensive' || kind === 'rabies') && attr === 'validity_to') {
    return resolveValidityTo(rec, date, 1)
  }
  const species = String(data.species ?? '').toLowerCase()
  const weightKg = Number(String(data.weight ?? '').replace(/[^\d.]/g, '')) || 0
  let p: { vaccine?: string; product?: string; manufacturer?: string; batch?: string | null; expiry?: string | null; validityFrom?: string; validityTo?: string } | null = null
  if (kind === 'rabies') p = lookupRabies(date)
  else if (kind === 'civ') p = lookupCiv(date)
  else if (kind === 'comprehensive' && (species === 'dog' || species === 'cat')) p = lookupComprehensive(species, date)
  else if ((kind === 'ext_parasite' || kind === 'int_parasite') && rec.product_id) p = lookupParasiteById(rec.product_id, { date, weightKg })
  else if (kind === 'ext_parasite' && (species === 'dog' || species === 'cat')) p = lookupExternalParasite(species, date, weightKg)
  else if (kind === 'int_parasite' && (species === 'dog' || species === 'cat')) p = lookupInternalParasite(species, date, weightKg)
  const merged = applyRecOverrides(rec, p)
  if (attr === 'name') return merged.name
  if (attr === 'manufacturer') return merged.manufacturer
  if (attr === 'serial') return merged.serial
  if (attr === 'product_expiry') return merged.expiry
  if (attr === 'validity_from') return fmtDate(p?.validityFrom ?? '')
  if (attr === 'validity_to') return fmtDate(p?.validityTo ?? '')
  return ''
}

function resolveField(
  mapping: FieldMapping,
  caseRow: CaseRow,
  data: Record<string, unknown>,
  allowedVaccines?: string[],
): Resolved {
  const { source, transform, speciesOnly } = mapping
  // species 가드 — 종이 안 맞으면 default(없으면 빈) 반환. 강아지·고양이 공용 양식에서
  // 해당 종 전용 필드(예: SGP 의 Canine/Feline 백신 행)를 제어할 때 사용.
  if (speciesOnly) {
    const sp = String(data.species ?? '').toLowerCase()
    if (sp !== speciesOnly) return mapping.default ?? ''
  }
  const raw = source ? readSource(source, caseRow, data) : null
  if (transform?.startsWith('ph1:')) return resolvePhForm1(transform, data, caseRow)
  if (transform === 'morocco:consignor') {
    return [raw, data.address_en].map(v => String(v ?? '').trim()).filter(Boolean).join(', ')
  }
  if (transform === 'morocco:transport') return String(raw ?? '').trim() ? 'Plane' : ''
  if (transform?.startsWith('india:')) {
    const key = transform.slice(6)
    if (key === 'breed_name') {
      const breed = String(data.breed_en ?? '').trim()
      const name = String(caseRow.pet_name_en ?? '').trim()
      return [breed, name ? `(Name: ${name})` : ''].filter(Boolean).join(' ')
    }
    // Preparation date only: never substitute it for an examination or treatment date.
    if (key === 'issue_date') return fmtDate(todayKst())
    const treatments = buildVaccineSequenceUnified(data, 1, allowedVaccines)
      .filter(r => ['external', 'internal', 'combo', 'heartworm'].includes(r.kind)
        && r.date.replace(/\//g, '-') <= todayKst())
    if (key === 'treatment_type') return treatments.length ? 'Antiparasitic treatment' : ''
    if (key === 'medication') {
      return [...new Set(treatments.map(r => [
        [r.name, r.manufacturer].filter(Boolean).join(' / '),
        [r.serial ? `Batch ${r.serial}` : '', fmtDateDMY(r.date.replace(/\//g, '-'))].filter(Boolean).join('; '),
      ].filter(Boolean).join('\n')))].join('\n')
    }
    return ''
  }

  // APHIA Form 002: the second vaccine is the dose on the import permit,
  // not simply the second-most-recent dose. Never infer it from array order.
  const twPermitRabies = transform?.match(/^tw_permit_rabies:(name|manufacturer|date)$/)
  if (twPermitRabies) {
    const records = sortedDescRecords(data.rabies_dates)
    const permitDate = String(data.tw_permit_rabies_date ?? '').trim()
    if (!permitDate || permitDate === records[0]?.date) return ''
    const rec = records.find(r => r.date === permitDate)
    return rec ? resolveVaccineDescAttr('rabies', twPermitRabies[1], rec, data) : ''
  }

  // ── 뉴질랜드 신 IHS 2026 서식(NZ26·NZ_ID) 변환 ──
  if (transform?.startsWith('nzlab:')) {
    const value = nzLabValue(transform.slice(6), caseRow, data)
    return ['nzlab:draw_date', 'nzlab:apqa_date'].includes(transform) && typeof value === 'string' ? fmtDate(value) : value
  }
  if (transform?.startsWith('nzsupport:')) {
    const key = transform.slice(10)
    const value = nzSupportingValue(key, data)
    return /(?:_date|_start|_end)$/.test(key) ? fmtDate(value) : value
  }
  // 회차 고르기 — `pick:<role>:<안쪽 변환, 인덱스 자리 {i}>`. 기록(최신순)의 개수에 따라 인덱스를 정한다.
  //   ext_first / ext_last / ext_extra — 개 외부구충: 첫 치료 · 마지막 치료 · 추가 치료(3회 이상일 때 가운데)
  //   int_first / int_last            — 내부구충 2회: 1차(이전) · 2차(최근)
  //   latest                          — 가장 최근 1건
  // 고를 회차가 없으면(1회뿐인데 '마지막'을 묻는 등) 빈 칸 — 같은 치료가 두 칸에 찍히지 않게 한다.
  const pickMatch = transform?.match(/^pick:(ext_first|ext_last|ext_extra|int_first|int_last|latest):(.+)$/)
  if (pickMatch) {
    const n = sortedDescRecords(raw).length
    const role = pickMatch[1]
    const idx =
      role === 'latest' ? (n >= 1 ? 0 : -1)
      : role === 'ext_first' ? (n >= 1 ? Math.min(n - 1, 2) : -1)
      : role === 'ext_last' ? (n >= 2 ? 0 : -1)
      : role === 'ext_extra' ? (n >= 3 ? 1 : -1)
      : role === 'int_first' ? (n >= 2 ? 1 : n === 1 ? 0 : -1)
      : (n >= 2 ? 0 : -1)
    if (idx < 0) return mapping.default ?? ''
    return resolveField({ ...mapping, transform: pickMatch[2].replace('{i}', String(idx)) }, caseRow, data, allowedVaccines)
  }
  // 기록 속성 — `rec_desc[N].<prop>`: 최신순 N번째 기록의 입력값(예: 폐충 치료의 제품명은 카탈로그가 없어 입력값뿐).
  const recDescMatch = transform?.match(/^rec_desc\[(\d+)\]\.(\w+)$/)
  if (recDescMatch) {
    const rec = sortedDescRecords(raw)[Number(recDescMatch[1])] as unknown as Record<string, unknown> | undefined
    if (!rec) return ''
    const v = rec[recDescMatch[2]]
    if (recDescMatch[2] === 'date' && typeof v === 'string') return fmtDate(v)
    return typeof v === 'string' ? v.trim() : v == null ? '' : String(v)
  }
  // 면역 기간 — `rabies_doi_desc[N]`: 최신순 N번째 광견병 접종의 면역 기간("1 year" / "3 years").
  const doiMatch = transform?.match(/^rabies_doi_desc\[(\d+)\]$/)
  if (doiMatch) {
    const rec = sortedDescRecords(raw)[Number(doiMatch[1])]
    if (!rec) return ''
    const y = parseValidYears(rec)
    return y === 1 ? '1 year' : `${y} years`
  }
  // 심장사상충 약 이름 — `heartworm_name[N]`: 기록 입력값 → 카탈로그(체중별) 순.
  //   용량은 카탈로그에 없어(PARASITE_PRODUCT_INFO 는 외부·내부구충만) 칸을 비운다.
  const hwMatch = transform?.match(/^heartworm_name\[(\d+)\]$/)
  if (hwMatch) {
    const rec = sortedDescRecords(raw)[Number(hwMatch[1])]
    if (!rec) return ''
    const species = String(data.species ?? '').toLowerCase()
    if (species !== 'dog' && species !== 'cat') return ''
    const weightKg = Number(String(data.weight ?? '').replace(/[^\d.]/g, '')) || 0
    const p = rec.product_id ? lookupParasiteById(rec.product_id, { date: rec.date, weightKg }) : lookupHeartworm(species, weightKg)
    return applyRecOverrides(rec, p).name
  }
  // 조건부 고정 문구 — `if_any:<data 키>:<문구>`: 그 기록(배열·값)이 있을 때만 문구. 검사법 칸('FAVN' 등)용.
  const ifAnyMatch = transform?.match(/^if_any:([a-z_0-9]+):(.+)$/)
  if (ifAnyMatch) {
    const v = data[ifAnyMatch[1]]
    const present = Array.isArray(v) ? v.length > 0 : v != null && v !== ''
    return present ? ifAnyMatch[2] : ''
  }
  // 항체가 결과 — 최신 검사 "0.95 IU/mL".
  if (transform === 'titer_result_iu') {
    const rec = sortedTiters(raw)[0]
    const v = rec?.value != null ? String(rec.value).trim() : ''
    return v ? `${v} IU/mL` : ''
  }
  // 성별(중성화 포함) 영문 — NZ_ID 'Sex (male/desexed male/female/desexed female)' 칸.
  if (transform === 'sex_desexed_en') {
    const s = String(raw ?? '').toLowerCase()
    return s === 'male' ? 'Male' : s === 'neutered_male' ? 'Desexed male'
      : s === 'female' ? 'Female' : s === 'spayed_female' ? 'Desexed female' : ''
  }
  // 전염병검사 채혈일 — 기관 무관 가장 최근 기록(NZ 는 한 번 채혈로 기관별 검사를 함께 보낸다).
  //   infectious_date:<lab> 과 달리 내원일로 폴백하지 않는다 — 채혈일 칸에 내원일이 찍히면 안 된다.
  if (transform === 'nz_infectious_date') {
    const recs = Array.isArray(data.infectious_disease_records) ? data.infectious_disease_records : []
    const dates = (recs as Array<{ date?: string | null; lab?: string }>).filter(r => r?.lab === 'vbddl').map((r) => r?.date ?? '').filter(Boolean).sort()
    return dates.length ? fmtDate(dates[dates.length - 1] as string) : ''
  }
  // 브루셀라 채혈일 — 미중성화견만(중성화견은 42a 가 지워지고 중성화 기록으로 갈음한다).
  if (transform === 'nz_infectious_date_entire') {
    const sx = String(data.sex ?? '').toLowerCase()
    if (sx !== 'male' && sx !== 'female') return ''
    return resolveField({ ...mapping, transform: 'nzlab:apqa_date' }, caseRow, data, allowedVaccines)
  }
  // 체중 — 그 처치 기록이 있을 때만(`weight_if:<data 키>`). 처치가 없는 줄에 체중만 찍히지 않게.
  const weightIfMatch = transform?.match(/^weight_if:([a-z_]+)$/)
  if (weightIfMatch) {
    const v = data[weightIfMatch[1]]
    if (!Array.isArray(v) || v.length === 0) return ''
    const w = String(data.weight ?? '').trim()
    return w
  }
  const nzIdMatch = transform?.match(/^nzid:(\w+)$/)
  if (nzIdMatch) {
    const v = resolveNzIdTransform(nzIdMatch[1], caseRow, data)
    return typeof v === 'string' ? fmtDate(v) : v
  }

  // 한글 도로명 주소를 도로명+번지(base)와 건물명/호수(detail) 로 분리.
  // address_detail_kr 가 저장돼 있으면 그걸로 분리, 없으면 "...로/길 N(-N)?" 패턴 뒤를 detail 로 휴리스틱 분리.
  // 예) "경기도 남양주시 다산순환로333 아이파크 2402-103" → base="…다산순환로333", detail="아이파크 2402-103"
  function splitKrAddress(full: string, stored: string): { base: string; detail: string } {
    const f = full.trim()
    const s = stored.trim()
    if (s && f.endsWith(s)) return { base: f.slice(0, -s.length).trim(), detail: s }
    const m = f.match(/^(.+?[로길]\s*\d+(?:-\d+)?)[,，\s]+(.+)$/)
    if (m) return { base: m[1].trim(), detail: m[2].trim() }
    return { base: f, detail: '' }
  }

  // address_kr_strip_detail — 1줄째 (도로명+번지). detail 부분을 제거.
  // 2-line 한국주소 폼(예: APQA HQ 사육농장)에서 1줄에 도로명, 2줄에 상세주소(동/호수)를 분리해 넣을 때 사용.
  if (transform === 'address_kr_strip_detail') {
    const full = String(raw ?? '').trim()
    const stored = String((data.address_detail_kr ?? '') as string).trim()
    return splitKrAddress(full, stored).base
  }

  // address_kr_detail_only — 2줄째 (상세주소). address_detail_kr 우선, 없으면 휴리스틱 분리.
  if (transform === 'address_kr_detail_only') {
    const full = String(raw ?? '').trim()
    const stored = String((data.address_detail_kr ?? '') as string).trim()
    return splitKrAddress(full, stored).detail
  }

  // Date fallback to today when source is empty (e.g. 내원일 없으면 발급일을 오늘로)
  if (transform === 'date_or_today') {
    if (raw && String(raw).trim()) return String(raw)
    const d = new Date()
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  // Checkboxes
  if (transform === 'checkbox:always_true') return true
  // Exact-match checkbox, e.g. `checkbox:eq:neutered_male`
  const eqMatch = transform?.match(/^checkbox:eq:(.+)$/)
  if (eqMatch) {
    return String(raw ?? '') === eqMatch[1]
  }
  // Membership checkbox, e.g. `checkbox:in:male|neutered_male` — checks if value is any of the listed options
  const inMatch = transform?.match(/^checkbox:in:(.+)$/)
  if (inMatch) {
    const s = String(raw ?? '')
    return inMatch[1].split('|').includes(s)
  }
  // Empty-array checkbox — true when source value is null/undefined/empty array.
  // e.g. `checkbox:empty_array` with source `general_vaccine_dates` ticks when
  // the dog has no recorded general vaccine (used by Leptospira canicola on KSVDL).
  if (transform === 'checkbox:empty_array') {
    if (raw == null) return true
    if (Array.isArray(raw)) return raw.length === 0
    return String(raw) === ''
  }

  // Dropdown sex/neutered — maps DB sex code to dropdown option values
  if (transform === 'dropdown_sex') {
    const s = String(raw ?? '')
    if (s === 'male' || s === 'neutered_male') return 'MALE'
    if (s === 'female' || s === 'spayed_female') return 'FEMALE'
    return ''
  }
  if (transform === 'dropdown_neutered') {
    const s = String(raw ?? '')
    if (s === 'neutered_male' || s === 'spayed_female') return 'NEUTERED'
    if (s === 'male' || s === 'female') return 'ENTIRE'
    return ''
  }

  // Split name into first/middle/last parts
  const splitMatch = transform?.match(/^split_name:(first|middle|last)$/)
  if (splitMatch) {
    const part = splitMatch[1]
    const s = String(raw ?? '').trim()
    const parts = s.split(/\s+/).filter(Boolean)
    if (part === 'first') return parts[0] ?? ''
    if (part === 'middle') return parts.length > 2 ? parts[1][0] : ''
    if (part === 'last') return parts.length > 1 ? parts[parts.length - 1] : ''
    return ''
  }

  // Conditional rabies date — only fill if primary (1 dose) or booster (2+ doses)
  // vaccine_desc:rabies:primary_date[N] — returns date[N] only when total doses == 1
  // vaccine_desc:rabies:booster_date[N] — returns date[N] only when total doses >= 2
  const rabiesCondMatch = transform?.match(/^vaccine_desc:rabies:(primary|booster)_date\[(\d+)\]$/)
  if (rabiesCondMatch) {
    const mode = rabiesCondMatch[1] // 'primary' or 'booster'
    const idx = Number(rabiesCondMatch[2])
    const allDates = sortedDesc(raw)
    const isPrimary = allDates.length <= 1
    if ((mode === 'primary') !== isPrimary) return ''
    const date = allDates[idx]
    return date ? fmtDate(date) : ''
  }

  // NZ Model Veterinary Certificate (10a/10b) — 단일/부스터 분기.
  //  - rabies:primary_date          : 단일 회차일 때만 그 날짜
  //  - rabies:booster_date_latest   : 2회차 이상일 때 가장 최신 접종일
  //  - rabies:booster_date_previous : 2회차 이상일 때 그 직전 접종일
  // 비조건이면 빈 문자열 → 템플릿이 (10a)/(10b) 둘 중 하나만 자연스럽게 채워짐.
  const nzRabiesMatch = transform?.match(/^rabies:(primary_date|booster_date_latest|booster_date_previous)$/)
  if (nzRabiesMatch && source === 'rabies_dates') {
    const allDates = sortedDesc(raw) // 최신순 (newest first)
    const variant = nzRabiesMatch[1]
    if (variant === 'primary_date') {
      if (allDates.length !== 1) return ''
      return fmtDate(allDates[0])
    }
    if (allDates.length < 2) return ''
    if (variant === 'booster_date_latest') return fmtDate(allDates[0])
    if (variant === 'booster_date_previous') return fmtDate(allDates[1])
    return ''
  }

  // Strip trailing country name from address (e.g. ", Republic of Korea" / ", South Korea" / ", Korea")
  if (transform === 'strip_country') {
    return String(raw ?? '').replace(/,?\s*(Republic of Korea|South Korea|Korea)\s*\.?\s*$/i, '').trim()
  }

  // Extract nth char of the raw string (for microchip digit-per-box fields)
  const charMatch = transform?.match(/^char\[(\d+)\]$/)
  if (charMatch) {
    const s = String(raw ?? '')
    return s[Number(charMatch[1])] ?? ''
  }

  // Extract nth digit of the raw string (spaces/dashes stripped first).
  const digitMatch = transform?.match(/^digit\[(\d+)\]$/)
  if (digitMatch) {
    const s = String(raw ?? '').replace(/\D/g, '')
    return s[Number(digitMatch[1])] ?? ''
  }

  // Last N digits of the raw string (spaces/dashes stripped).
  if (transform === 'last_4_digits') {
    const s = String(raw ?? '').replace(/\D/g, '')
    return s.length >= 4 ? s.slice(-4) : s
  }

  // Australian date format: dd/mm/yyyy
  if (transform === 'date_dmy') {
    return fmtDateDMY(raw)
  }

  // Append "(Implant site: Neck)" to date when destination is 중국 (GACC requires
  // implantation site alongside the date on Form25). Date stays at start so the
  // form-level reformatDate can still convert YYYY-MM-DD → YYYY/MM/DD.
  if (transform === 'with_implant_site_if_cn') {
    const date = String(raw ?? '').trim()
    if (!date) return ''
    if (!destinationIsChina(caseRow.destination)) return date
    return `${date} (Implant site: Neck)`
  }

  // Extract a string field from a JSON object source.
  // Pattern: `json:<key>` — returns raw[key] as string, empty if missing.
  // Used by AU form for data.australia_extra.{permit_no, id_date, sample_received_date}.
  const jsonMatch = transform?.match(/^json:(.+)$/)
  if (jsonMatch) {
    if (!raw || typeof raw !== 'object') return ''
    const v = (raw as Record<string, unknown>)[jsonMatch[1]]
    return v == null ? '' : String(v)
  }

  // Last 4 digits of a string field from a JSON object source.
  // Pattern: `json_last_4_digits:<key>` — extracts raw[key], strips non-digits, returns last 4.
  // Used by Hawaii AQS-279 "LAST 4 DIGITS ONLY" field for passport number.
  const jsonLast4Match = transform?.match(/^json_last_4_digits:(.+)$/)
  if (jsonLast4Match) {
    if (!raw || typeof raw !== 'object') return ''
    const v = (raw as Record<string, unknown>)[jsonLast4Match[1]]
    const s = String(v ?? '').replace(/\D/g, '')
    return s.length >= 4 ? s.slice(-4) : s
  }

  // Korean address parser — splits an English-romanized Korean address into
  // No / Street / City / State / Country components for forms that split
  // the destination/origin address into discrete fields (e.g. Thailand R.11).
  //
  // Handles two common Daum Postcode output shapes:
  //   (A) "25 Irwon-ro 14-gil, Gangnam-gu, Seoul, Republic of Korea"
  //       → no="25", street="Irwon-ro 14-gil", city="Gangnam-gu", state="Seoul"
  //   (B) "12-37, Sinhyeon-ro, Gwangju-si, Gyeonggi-do, Republic of Korea"
  //       → no="12-37", street="Sinhyeon-ro", city="Gwangju-si", state="Gyeonggi-do"
  //
  // Algorithm:
  //   1. Strip trailing "Republic of Korea" (keep country separately).
  //   2. Remaining: [street_parts..., city, state?]. Last segment = state (if
  //      it ends with "-do" or is a special city like Seoul/Busan/...), else
  //      treat the last as city with state empty.
  //   3. Second-to-last (after state removal) = city (gu/si).
  //   4. Leftover segments form No + Street. If exactly 1 leftover segment,
  //      split by first whitespace into No + Street (handles "25 Irwon-ro …").
  //      If 2+ segments, first = No, rest joined = Street.
  const krAddrMatch = transform?.match(/^kr_addr:(no|street|city|state|country|postcode)$/)
  if (krAddrMatch) {
    const attr = krAddrMatch[1]
    if (attr === 'country') return 'Republic of Korea'
    if (attr === 'postcode') {
      return String(data.address_zipcode ?? '').trim()
    }
    const s = String(raw ?? '').trim()
    if (!s) return ''
    const all = s.split(',').map(seg => seg.trim()).filter(Boolean)
    const parts = all.length && /^republic of korea$/i.test(all[all.length - 1]) ? all.slice(0, -1) : all
    if (parts.length === 0) return ''
    // Detect province/state: "-do" suffix or special-city names act as state.
    const SPECIAL_CITIES = /^(seoul|busan|incheon|daegu|daejeon|gwangju|ulsan|sejong)$/i
    const last = parts[parts.length - 1]
    const hasState = /-do$/i.test(last) || SPECIAL_CITIES.test(last)
    const state = hasState ? last : ''
    const afterState = hasState ? parts.slice(0, -1) : parts
    const city = afterState.length >= 2 ? afterState[afterState.length - 1] : (afterState[afterState.length - 1] ?? '')
    const streetParts = afterState.length >= 2 ? afterState.slice(0, -1) : []
    // Split No + Street. Two segment patterns need different handling:
    //   "12-37, Sinhyeon-ro"  → first segment is pure digits(+hyphen) = No
    //   "98 Pangyoyeok-ro, Bundang-gu" → first is "number + road", split by whitespace
    let no = '', street = ''
    const numOnly = /^\d+(-\d+)?$/
    if (streetParts.length === 1) {
      const m = streetParts[0].match(/^(\S+)\s+(.+)$/)
      if (m) { no = m[1]; street = m[2] }
      else { street = streetParts[0] }
    } else if (streetParts.length >= 2) {
      if (numOnly.test(streetParts[0])) {
        no = streetParts[0]
        street = streetParts.slice(1).join(', ')
      } else {
        const m = streetParts[0].match(/^(\S+)\s+(.+)$/)
        if (m) {
          no = m[1]
          street = [m[2], ...streetParts.slice(1)].join(', ')
        } else {
          street = streetParts.join(', ')
        }
      }
    }
    if (attr === 'no') return no
    if (attr === 'street') return street
    if (attr === 'city') return city
    if (attr === 'state') return state
    return ''
  }

  // Swiss address parser — splits a free-form "Street, PLZ City, Switzerland"
  // string into street / PLZ City / country components. PLZ is always 4 digits.
  // Heuristic: find the segment starting with 4 digits → that's "PLZ City".
  // Everything before = street, everything after = country (ignored, we always
  // render "Switzerland" as the country).
  //
  // Examples that parse correctly:
  //   "Rue du Lac 12, 1800 Vevey, Switzerland"
  //     → street="Rue du Lac 12", postcode="1800", city="Vevey"
  //   "Bahnhofstrasse 10, 8001 Zürich"
  //     → street="Bahnhofstrasse 10", postcode="8001", city="Zürich"
  //   "Route de Meyrin 15, 1202 Genève"
  //     → street="Route de Meyrin 15", postcode="1202", city="Genève"
  // When parsing fails (no PLZ found), fall back to street=entire input,
  // postcode/city="".
  const swissAddrMatch = transform?.match(/^swiss_addr:(street|postcode_place|postcode|city)$/)
  if (swissAddrMatch) {
    const attr = swissAddrMatch[1]
    const s = String(raw ?? '').trim()
    if (!s) return ''
    const segments = s.split(',').map(seg => seg.trim()).filter(Boolean)
    const plzIdx = segments.findIndex(seg => /^\d{4}(\s|$)/.test(seg))
    if (plzIdx < 0) {
      if (attr === 'street') return s
      return ''
    }
    const plzSeg = segments[plzIdx]
    const m = plzSeg.match(/^(\d{4})\s*(.*)$/)
    const postcode = m?.[1] ?? ''
    const city = (m?.[2] ?? '').trim()
    const street = segments.slice(0, plzIdx).join(', ')
    if (attr === 'street') return street
    if (attr === 'postcode') return postcode
    if (attr === 'city') return city
    if (attr === 'postcode_place') return [postcode, city].filter(Boolean).join(' ')
    return ''
  }

  // Checkbox from JSON object field equality. `json_eq:<key>:<value>`.
  const jsonEqMatch = transform?.match(/^json_eq:([^:]+):(.+)$/)
  if (jsonEqMatch) {
    if (!raw || typeof raw !== 'object') return false
    const v = (raw as Record<string, unknown>)[jsonEqMatch[1]]
    return String(v ?? '') === jsonEqMatch[2]
  }

  // Checkbox from JSON object field membership. `json_in:<key>:<v1>|<v2>|...`.
  const jsonInMatch = transform?.match(/^json_in:([^:]+):(.+)$/)
  if (jsonInMatch) {
    if (!raw || typeof raw !== 'object') return false
    const v = (raw as Record<string, unknown>)[jsonInMatch[1]]
    return jsonInMatch[2].split('|').includes(String(v ?? ''))
  }

  // Age from birth date, as of the certificate issue date (vet_visit_date, else
  // today) — keeps the age consistent with the 발급일 printed on the form.
  if (transform === 'age_years') {
    const a = ageParts(raw, issueDateOf(data))
    return a ? String(a.years) : ''
  }
  if (transform === 'age_months') {
    const a = ageParts(raw, issueDateOf(data))
    return a ? String(a.months) : ''
  }
  // Age in full years as of today — forms whose 발급일 is today (AQS-279).
  if (transform === 'age_years_today') {
    const a = ageParts(raw, new Date())
    return a ? String(a.years) : ''
  }

  // Numeric comparison for weight range checkboxes etc.
  // Examples: `cmp:num:lt:5`, `cmp:num:ge:10`, `cmp:num:between:5:10` (inclusive low, exclusive high).
  const cmpMatch = transform?.match(/^cmp:num:(lt|le|gt|ge|eq|between|gt_lt):(.+)$/)
  if (cmpMatch) {
    const n = Number(String(raw ?? '').replace(/[^\d.]/g, ''))
    if (!Number.isFinite(n)) return false
    const op = cmpMatch[1]
    const args = cmpMatch[2].split(':').map(Number)
    if (op === 'lt') return n < args[0]
    if (op === 'le') return n <= args[0]
    if (op === 'gt') return n > args[0]
    if (op === 'ge') return n >= args[0]
    if (op === 'eq') return n === args[0]
    if (op === 'between') return n >= args[0] && n < args[1]
    if (op === 'gt_lt') return n > args[0] && n < args[1]
    return false
  }

  // Australia disease test gating (AU certificate, p2).
  // Pattern: `au_disease:<leishmania|leptospira|brucella>:(date|result)`
  // Applicability is derived from case state — no UI toggle:
  //   leishmania: always applicable (Australia always tests)
  //   brucella:   only when the dog is NOT neutered/spayed (intact male or female)
  //   leptospira: only when no Leptospira-containing vaccine has been given
  //               (heuristic: no general_vaccine_dates entries)
  // When applicable → date pulled from infectious_disease_records[0].date,
  // result is the literal "Negative". Otherwise returns '' so mapping.default ("N/A") applies.
  const auDiseaseMatch = transform?.match(/^au_disease:(leishmania|leptospira|brucella):(date|result)$/)
  if (auDiseaseMatch) {
    const disease = auDiseaseMatch[1]
    const attr = auDiseaseMatch[2]
    let applicable = false
    if (disease === 'leishmania') {
      applicable = true
    } else if (disease === 'brucella') {
      const sex = String(data.sex ?? '').toLowerCase()
      applicable = sex === 'male' || sex === 'female'
    } else if (disease === 'leptospira') {
      const gv = data.general_vaccine_dates
      applicable = !Array.isArray(gv) || gv.length === 0
    }
    if (!applicable) return ''
    if (attr === 'result') return 'Negative'
    // attr === 'date' — pull the most recent infectious_disease_records date
    const recs = data.infectious_disease_records
    if (!Array.isArray(recs) || recs.length === 0) return ''
    const rec = recs[0] as { date?: string | null }
    return rec.date ? fmtDate(rec.date) : ''
  }

  // Active ingredient / dose-rate lookup for AU parasite rows.
  // Pattern: `parasite_info:(external|internal):(ingredient|dose)[<n>]` (desc order)
  // Resolves the product by (1) rec.product_id when set, (2) catalog lookup via
  // lookupExternal/InternalParasite (matches the Product name column's behavior),
  // (3) species+kind→default product_id fallback.
  const parInfoMatch = transform?.match(/^parasite_info:(external|internal):(ingredient|dose)\[(\d+)\]$/)
  if (parInfoMatch) {
    const side = parInfoMatch[1] as 'external' | 'internal'
    const attr = parInfoMatch[2]
    const idx = Number(parInfoMatch[3])
    const records = sortedDescRecords(raw)
    const rec = records[idx]
    if (!rec) return ''
    const species = String(data.species ?? '').toLowerCase()
    const weightKg = Number(String(data.weight ?? '').replace(/[^\d.]/g, '')) || 0
    const defaultIds: Record<'external' | 'internal', Record<string, string>> = {
      external: { dog: 'frontline_plus_dog', cat: 'frontline_spray_cat' },
      internal: { dog: 'drontal_plus_dog' },
    }
    let catalogId: string | undefined
    if (!rec.product_id && rec.date && (species === 'dog' || species === 'cat')) {
      const p = side === 'external'
        ? lookupExternalParasite(species, rec.date, weightKg)
        : lookupInternalParasite(species, rec.date, weightKg)
      catalogId = p?.id
      if (!catalogId && p) {
        // Org DB 에 parasite_id 가 비어 있어도 product/vaccine 이름으로 family 역추적.
        const target = String(p.product ?? p.vaccine ?? '').trim().toLowerCase()
        if (target) {
          const fam = PARASITE_FAMILIES.find(f =>
            f.species === species && f.kind === side && f.name.toLowerCase() === target
          )
          catalogId = fam?.id
        }
      }
    }
    const pid = rec.product_id || catalogId || defaultIds[side][species]
    const info = pid ? PARASITE_PRODUCT_INFO[pid] : undefined
    if (!info) return ''
    if (attr === 'ingredient') return info.ingredient
    if (attr === 'dose') return info.dose
    return ''
  }

  // Phone formatting: raw digits → 010-XXXX-XXXX.
  if (transform === 'phone_dash') {
    return fmtPhoneDash(raw)
  }

  if (transform === 'phone_intl_kr') {
    return fmtPhoneIntlKr(raw)
  }

  // ESD 종 표기 — extras.species 배열 (['dog'] | ['cat'] | ['dog','cat']) 을 받아
  // 두 가지 포맷으로 변환.
  // - esd_species_list: "dog;" / "cat;" / "dog; cat;"  (기존 템플릿 스타일)
  // - esd_species_adj:  "canine" / "feline" / "canine and feline"
  if (transform === 'esd_species_list' || transform === 'esd_species_adj') {
    const arr: string[] = Array.isArray(raw)
      ? (raw as unknown[]).map(s => String(s).trim().toLowerCase()).filter(Boolean)
      : (typeof raw === 'string' && raw.trim()) ? [raw.trim().toLowerCase()] : []
    if (transform === 'esd_species_list') {
      if (arr.length === 0) return 'pet;'
      return arr.map(s => `${s};`).join(' ')
    }
    const ADJ: Record<string, string> = { dog: 'canine', cat: 'feline' }
    const adjs = arr.map(s => ADJ[s] || s).filter(Boolean)
    if (adjs.length === 0) return 'pet'
    if (adjs.length === 1) return adjs[0]
    return adjs.join(' and ')
  }

  // Today's date (no source needed). Returns YYYY/MM/DD.
  if (transform === 'today_ymd_slash') {
    return todayYMDSlash()
  }

  // Today's day of month (1-31, no padding) — legacy, kept for upstream Form_R11 compat.
  if (transform === 'today_day') {
    return String(new Date().getDate())
  }
  if (transform === 'today_month') {
    return String(new Date().getMonth() + 1)
  }
  // Today's year in Buddhist Era (Gregorian + 543).
  if (transform === 'today_be_year') {
    return String(new Date().getFullYear() + 543)
  }

  // Part of today's date. `today_part:(day|month|year|be_year)`.
  // `be_year` = Gregorian + 543 (Thai Buddhist Era).
  const todayPartMatch = transform?.match(/^today_part:(day|month|year|be_year)$/)
  if (todayPartMatch) {
    const d = new Date()
    const part = todayPartMatch[1]
    if (part === 'day') return String(d.getDate()).padStart(2, '0')
    if (part === 'month') return String(d.getMonth() + 1).padStart(2, '0')
    if (part === 'year') return String(d.getFullYear())
    if (part === 'be_year') return String(d.getFullYear() + 543)
    return ''
  }

  // Part of a YYYY-MM-DD source value. `date_part:(day|month|year)`.
  // 예: source="vet_visit_date" + transform="date_part:year" → "2026"
  // raw 값이 비었거나 형식이 맞지 않으면 빈 문자열 반환.
  const datePartMatch = transform?.match(/^date_part:(day|month|year)$/)
  if (datePartMatch) {
    const s = typeof raw === 'string' ? raw : ''
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (!m) return ''
    const part = datePartMatch[1]
    if (part === 'year') return m[1]
    if (part === 'month') return m[2]
    if (part === 'day') return m[3]
    return ''
  }

  // OVD 전용 — `titer_part[N]:(date_day|date_month|date_year|value_b0|value_b1|value_b2|value_a0|value_a1)`.
  // rabies_titer_records[N] 의 date 를 일/월/년 분리, value 를 XXX.XX 형식으로 5칸 분해.
  const titerPartMatch = transform?.match(/^titer_part\[(\d+)\]:(date_(?:day|month|year)|value_(?:b[0-2]|a[01]))$/)
  if (titerPartMatch && source === 'rabies_titer_records') {
    const idx = Number(titerPartMatch[1])
    const key = titerPartMatch[2]
    const rec = sortedTiters(raw)[idx]
    if (!rec) return ''
    if (key.startsWith('date_')) {
      const dm = (rec.date ?? '').match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
      if (!dm) return ''
      if (key === 'date_year') return dm[1]
      if (key === 'date_month') return dm[2].padStart(2, '0')
      return dm[3].padStart(2, '0')
    }
    const num = Number(String(rec.value ?? '').replace(/[^\d.]/g, ''))
    if (!Number.isFinite(num)) return ''
    const [b, a] = num.toFixed(2).split('.')
    const p = b.padStart(3, ' ')
    if (key === 'value_b0') return p[0]?.trim() ?? ''
    if (key === 'value_b1') return p[1]?.trim() ?? ''
    if (key === 'value_b2') return p[2] ?? ''
    if (key === 'value_a0') return a[0] ?? ''
    if (key === 'value_a1') return a[1] ?? ''
    return ''
  }

  // OVD 전용 — `ovd_vacc[N]:(date_day|date_month|date_year|batch|expiry_day|expiry_month|expiry_year|doi_1y|doi_2y|doi_3y)`.
  // rabies_dates 에서 최근 2회차를 추려 [0]=과거, [1]=최신 슬롯에 매핑. 1회차밖에 없으면 [0]만 채움.
  // DOI(면역기간) 는 record 의 valid_until 우선 (예: "3년"), 없으면 1년 default.
  const ovdVaccMatch = transform?.match(/^ovd_vacc\[(\d+)\]:(date_(?:day|month|year)|batch|expiry_(?:day|month|year)|doi_1y|doi_2y|doi_3y)$/)
  if (ovdVaccMatch && source === 'rabies_dates') {
    const idx = Number(ovdVaccMatch[1])
    const attr = ovdVaccMatch[2]
    const ascRecs = sortedAscRecords(raw)
    const recent2 = ascRecs.length >= 2 ? ascRecs.slice(-2) : ascRecs
    const rec = recent2[idx]
    const isCheckbox = attr.startsWith('doi_')
    if (!rec || !rec.date) return isCheckbox ? false : ''
    if (isCheckbox) {
      const validYears = parseValidYears(rec) ?? 1
      if (attr === 'doi_1y') return validYears === 1
      if (attr === 'doi_2y') return validYears === 2
      if (attr === 'doi_3y') return validYears === 3
      return false
    }
    if (attr === 'batch') {
      const p = lookupRabies(rec.date)
      const merged = applyRecOverrides(rec, p)
      return merged.serial ?? ''
    }
    // date_(day|month|year) → 접종일, expiry_(day|month|year) → 제품 유효기간.
    // 타병원 접종은 카탈로그 폴백 없이 입력값(rec.expiry)만 — 없으면 공백.
    const target = attr.startsWith('date_')
      ? rec.date
      : rec.other_hospital
        ? (rec.expiry ?? '')
        : (lookupRabies(rec.date)?.expiry ?? '')
    const dm = target.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
    if (!dm) return ''
    const part = attr.split('_')[1]
    if (part === 'year') return dm[1]
    if (part === 'month') return dm[2].padStart(2, '0')
    return dm[3].padStart(2, '0')
  }

  // Conditional static label — `label_if:<kind>:<label>`. Returns <label> only
  // when the matching `*_dates` array in `data` has entries, else empty.
  // Used by VHC's 6-row vaccination table so "Rabies"/"CIV"/etc. only appears
  // for rows that actually have data.
  //
  // Species split: if <label> contains `|`, the part before = dog label, after
  // = cat label. E.g. `label_if:general:DHPPL|FVRCP` prints the species-
  // appropriate shorthand for the comprehensive vaccine.
  const labelIfMatch = transform?.match(/^label_if:([a-z_]+):(.+)$/)
  if (labelIfMatch) {
    const KIND_TO_DATES: Record<string, string> = {
      rabies: 'rabies_dates',
      general: 'general_vaccine_dates',
      comprehensive: 'general_vaccine_dates',
      civ: 'civ_dates',
      kennel: 'kennel_cough_dates',
      heartworm: 'heartworm_dates',
      ext_parasite: 'external_parasite_dates',
      int_parasite: 'internal_parasite_dates',
    }
    const key = KIND_TO_DATES[labelIfMatch[1]]
    if (!key) return ''
    const v = data[key]
    if (!Array.isArray(v) || v.length === 0) return ''
    const labelStr = labelIfMatch[2]
    const pipeIdx = labelStr.indexOf('|')
    if (pipeIdx >= 0) {
      const dogLabel = labelStr.slice(0, pipeIdx)
      const catLabel = labelStr.slice(pipeIdx + 1)
      const species = String(data.species ?? '').toLowerCase()
      return species === 'cat' ? catLabel : dogLabel
    }
    return labelStr
  }

  // Boolean-coerce: truthy → checkbox on.
  if (transform === 'checkbox:truthy') {
    return !!(raw != null && raw !== '')
  }
  if (transform === 'checkbox:falsy') {
    return !(raw != null && raw !== '')
  }

  // Boolean: does the nth entry of an array source exist?
  // Uses ascending order (oldest first) to match Form25 vaccine row layout.
  const hasMatch = transform?.match(/^has\[(\d+)\]$/)
  if (hasMatch) {
    return !!sortedAsc(raw)[Number(hasMatch[1])]
  }

  // Boolean: does the nth vaccine record's 유효기간(valid_until) equal the given year?
  // Drives form25-style 1Y/2Y/3Y rabies validity checkboxes.
  // `validity_y_eq:1[0]` → true when record[0] exists AND valid_until is null/"1년".
  // Empty or non-"N년" valid_until counts as 1년 (matches UI default).
  const validityYearMatch = transform?.match(/^validity_y_eq:(\d+)\[(\d+)\]$/)
  if (validityYearMatch) {
    const targetYears = Number(validityYearMatch[1])
    const idx = Number(validityYearMatch[2])
    const rec = sortedAscRecords(raw)[idx]
    if (!rec) return false
    return parseValidYears(rec) === targetYears
  }

  // Form25 "기타 예방접종" slot filler. `other_vacc_seq:<attr>[<n>]`.
  // Pulls the nth entry of the compressed vaccine sequence built from
  // comprehensive → external → internal (skipping missing types).
  // `serial_with_expiry` — 호주·뉴질랜드·대만 여행지에서만 batch + 제품 유효기간(제품 사용기한) 병기.
  // 그 외 여행지는 batch 만. (별지25는 모든 여행지 공용이라 destination gating.)
  // 면역유효기간은 별도 1Y/2Y/3Y 체크박스가 담당하므로 여기 병기하지 않는다.
  const seqMatch = transform?.match(/^other_vacc_seq:(type|name|manufacturer|serial|serial_with_expiry|date)\[(\d+)\]$/)
  if (seqMatch) {
    const attr = seqMatch[1]
    const idx = Number(seqMatch[2])
    const entry = buildOtherVaccineSequence(data, allowedVaccines)[idx]
    if (!entry) return ''
    if (attr === 'serial_with_expiry') {
      const suffix = destinationShowsProductExpiry(caseRow.destination) ? entry.expiry : ''
      return joinBatchExpiry(entry.serial, suffix)
    }
    return entry[attr as keyof OtherVacEntry]
  }

  // VHC 2~6행 filler. `vhc_vacc_seq:<attr>[<n>]` — 종류명(type)은 행별 세부 종류,
  // validity 는 백신만(구충은 지속기간이 일정치 않아 공란, 종전과 동일).
  const vhcSeqMatch = transform?.match(/^vhc_vacc_seq:(type|name|manufacturer|serial|date|validity)\[(\d+)\]$/)
  if (vhcSeqMatch) {
    const attr = vhcSeqMatch[1]
    const entries = vhcSlotEntries(data, Number(vhcSeqMatch[2]), allowedVaccines)
    const species = String(data.species ?? '').toLowerCase()
    const values = entries
      .map(e => attr === 'type' ? vhcTypeLabel(e.kind, species) : e[attr as 'name' | 'manufacturer' | 'serial' | 'date' | 'validity'])
      .filter(Boolean)
    // 날짜는 회차 구분이라 중복 제거하지 않는다. 약품명 등은 같은 약이면 한 번만.
    const list = attr === 'date' || attr === 'type' ? values : Array.from(new Set(values))
    return list.join(' / ')
  }

  // Form25AuNz expanded filler (8 slots, 3 doses per type).
  // Order: 종합백신 → CIV → 켄넬코프(미구현) → 외부구충 → 내부구충.
  // `serial_with_expiry` — 호주·뉴질랜드·대만 한정으로 batch + 제품 유효기간(제품 사용기한)을
  // 한 칸에 병기 (e.g. "G98321 / 2027/10/07"). 면역유효기간은 별도 1Y/2Y/3Y 체크박스가 담당.
  const expSeqMatch = transform?.match(/^expanded_vacc_seq:(type|name|manufacturer|serial|serial_with_expiry|date)\[(\d+)\]$/)
  if (expSeqMatch) {
    const attr = expSeqMatch[1]
    const idx = Number(expSeqMatch[2])
    const entry = buildExpandedVaccineSequence(data, 3, allowedVaccines)[idx]
    if (!entry) return ''
    if (attr === 'serial_with_expiry') {
      const suffix = destinationShowsProductExpiry(caseRow.destination) ? entry.expiry : ''
      return joinBatchExpiry(entry.serial, suffix)
    }
    return entry[attr as keyof OtherVacEntry]
  }

  // Annex III vaccination row — echo microchip/implant date only when Nth rabies dose exists.
  // Pattern: `vacc_row_field:(transponder|implant)[n]`.
  const vaccRowFieldMatch = transform?.match(/^vacc_row_field:(transponder|implant)\[(\d+)\]$/)
  if (vaccRowFieldMatch) {
    const attr = vaccRowFieldMatch[1]
    const idx = Number(vaccRowFieldMatch[2])
    // source provides microchip (string). Need oldest-first rabies date existence check.
    const rabies = sortedAsc(data.rabies_dates)
    if (!rabies[idx]) return ''
    if (attr === 'transponder') return String(raw ?? '')
    if (attr === 'implant') {
      const impl = data.microchip_implant_date
      return typeof impl === 'string' ? fmtDate(impl) : ''
    }
    return ''
  }

  // Annex III titer — oldest-first date at index n.
  const titerAscMatch = transform?.match(/^titer_date_asc\[(\d+)\]$/)
  if (titerAscMatch && source === 'rabies_titer_records') {
    const idx = Number(titerAscMatch[1])
    const asc = sortedTiters(raw).slice().reverse()
    const rec = asc[idx]
    return rec ? fmtDate(rec.date) : ''
  }

  // AU RNATT — lab 샘플 수령일. titer_date_asc[n] 과 같은 회차(오래된 순 n번째)를 골라
  // "Collection date"/"Date arrived at laboratory" 한 쌍이 항상 같은 검사에서 나오게 한다.
  //
  // 2026-07-19 이전 케이스는 이 값이 australia_extra.sample_received_date 라는 별도 칸에만
  // 있었다(회차와 무관한 케이스 단위 단일 필드). 마이그레이션 후에도 옮기지 못한 잔여
  // 데이터가 있어 legacy 폴백을 남긴다 — 새 입력은 전부 record-level 로만 들어간다.
  //
  // 출력 포맷은 구 `json:sample_received_date` 와 동일하게 원문(YYYY-MM-DD) 그대로 둔다.
  // 옆 칸 Collection date(titer_date_asc)는 fmtDate 로 YYYY/MM/DD 를 찍고 있어 서식이 서로
  // 다르지만, 이번 변경은 저장 위치 이전이 목적이라 출력은 건드리지 않는다(별도 판단 필요).
  const titerRecvMatch = transform?.match(/^titer_received_asc\[(\d+)\]$/)
  if (titerRecvMatch && source === 'rabies_titer_records') {
    const idx = Number(titerRecvMatch[1])
    const asc = sortedTiters(raw).slice().reverse()
    const rec = asc[idx] as { received_date?: string | null } | undefined
    if (rec?.received_date) return rec.received_date
    // sortedTiters 는 채혈일 없는 회차를 걸러낸다. 수령일만 먼저 입력되고 채혈일은 아직인
    // 회차가 그렇게 사라지므로, 첫 행(idx 0)에 한해 원본 배열에서 직접 찾는다.
    if (idx === 0 && Array.isArray(raw)) {
      const orphan = (raw as { date?: string | null; received_date?: string | null }[])
        .find(r => r && !r.date && r.received_date)
      if (orphan?.received_date) return orphan.received_date
    }
    const legacy = ((data.australia_extra as Record<string, unknown>) ?? {}).sample_received_date
    return typeof legacy === 'string' && legacy ? legacy : ''
  }

  // AU RNATT 결과값 — titer_date_asc[n]·titer_received_asc[n] 과 같은 회차(오래된 순 n번째).
  // 예전엔 array[0].value(최신순)라 검사가 2건 이상이면 채혈일은 1차 검사, 결과는 최신 검사
  // 값이 섞여 찍혔다(2026-09-11 — KRSL 1/14 채혈일 옆에 APQA EU 6/9 결과 '≥ 0.5').
  const titerValueAscMatch = transform?.match(/^titer_value_asc\[(\d+)\]$/)
  if (titerValueAscMatch && source === 'rabies_titer_records') {
    const idx = Number(titerValueAscMatch[1])
    const rec = sortedTiters(raw).slice().reverse()[idx]
    return rec?.value ?? ''
  }

  // AU RNATT — 선택한 항체검사를 **전부** 한 칸에 " / " 로 병기 (채혈일·도착일·결과 각각).
  // 호주 서류는 RNATT 칸이 한 줄뿐이라 검사가 2건이면 종전엔 1건만 찍히고 나머지는 사라졌다.
  // fillPdfCore 가 titerIndices 로 배열을 사용자 선택분으로 이미 좁혀 두므로, 여기서는
  // 남아 있는 기록 전부(채혈일 오름차순)를 이어 붙이면 된다. 검사 1건이면 종전과 동일.
  const titerSelMatch = transform?.match(/^titer_(date|received|value)_sel$/)
  if (titerSelMatch && source === 'rabies_titer_records') {
    const kind = titerSelMatch[1]
    const asc = sortedTiters(raw).slice().reverse()
    // 2건 이상이면 칸끼리 자리가 맞아야 한다 — 비는 값은 '-' 로 채워
    // "16/Aug/2025 / 27/Jun/2026" 와 "165.57 / -" 가 같은 순서로 읽히게.
    const joinAligned = (values: string[]): string => {
      const filled = values.map(v => v.trim()).filter(Boolean)
      if (filled.length === 0) return ''
      if (values.length === 1) return filled[0]
      return values.map(v => v.trim() || '-').join(' / ')
    }
    if (kind === 'date') {
      return joinAligned(asc.map(r => fmtDate(r.date)))
    }
    if (kind === 'value') {
      return joinAligned(asc.map(r => r.value ?? ''))
    }
    // received — 회차별 수령일. 옛 케이스는 australia_extra.sample_received_date 에만 있어 폴백.
    const received = joinAligned(
      asc.map(r => (r as unknown as { received_date?: string | null }).received_date ?? ''),
    )
    if (received) return received
    if (Array.isArray(raw)) {
      const orphan = (raw as { date?: string | null; received_date?: string | null }[])
        .find(r => r && !r.date && r.received_date)
      if (orphan?.received_date) return orphan.received_date
    }
    const legacy = ((data.australia_extra as Record<string, unknown>) ?? {}).sample_received_date
    return typeof legacy === 'string' && legacy ? legacy : ''
  }

  // Annex III parasite row — echo microchip/product/date/vet from Nth internal parasite entry.
  // Pattern: `annex_parasite:(transponder|product|date|vet)[n]` — oldest-first.
  // Only filled when the destination requires echinococcus treatment (UK/IE/MT/NI/NO/FI).
  // Other EU/EEA destinations leave these rows blank.
  // `raw` comes from the mapping's source — `microchip` for transponder,
  // `internal_parasite_dates` for the rest — so we don't use it directly here.
  const annexParMatch = transform?.match(/^annex_parasite:(transponder|product|date|vet)\[(\d+)\]$/)
  if (annexParMatch) {
    if (!requiresTapewormForCase(caseRow, data)) return ''
    const attr = annexParMatch[1]
    const idx = Number(annexParMatch[2])
    const records = sortedDescRecords(data.internal_parasite_dates).slice().reverse()
    const rec = records[idx]
    if (!rec) return ''
    if (attr === 'transponder') {
      const mc = (caseRow as unknown as Record<string, unknown>).microchip
      return typeof mc === 'string' ? mc : ''
    }
    if (attr === 'date') {
      const dateStr = fmtDate(rec.date)
      // 구충시간 (data.deworming_time, "HH:MM") 을 결합. multi-case path 가
      // newIdx=0 을 강제하므로 행 인덱스에 의존하지 않고 항상 결합 (case-level 1 필드).
      const t = typeof data.deworming_time === 'string' ? data.deworming_time.trim() : ''
      return t ? `${dateStr}, ${t}` : dateStr
    }
    if (attr === 'vet') return 'Jinwon Lee'
    if (attr === 'product') {
      if (rec.product?.trim()) return rec.product.trim()
      const weightKg = Number(String(data.weight ?? '').replace(/[^\d.]/g, '')) || 0
      const species = String(data.species ?? '').toLowerCase()
      if (rec.product_id) {
        const p = lookupParasiteById(rec.product_id, { date: rec.date, weightKg })
        return p?.product ?? ''
      }
      if (species === 'dog' || species === 'cat') {
        const p = lookupInternalParasite(species, rec.date, weightKg)
        return p?.product || p?.vaccine || ''
      }
      return ''
    }
    return ''
  }

  // Desc variant — row 0 = most recent dose. Used by AU form where the first
  // listed row should be the current/latest treatment. Supports the same kinds
  // as `vaccine:...` plus `civ` (CIV uses lookupCiv).
  // For civ, validity_to/validity_from fall back to vaccinationDate ± 1 year
  // because lookupCiv doesn't compute an explicit immunity window.
  // `product_expiry` = 약품(배치) 유효기간 — 기록 입력값 → 카탈로그 expiry (별지25 배치칸과 동일 출처).
  //   AU 서류 종합백신·독감 'Expiry date' 칸용. 면역 유효기간(validity_to)은 'booster due' 칸.
  const vacDescMatch = transform?.match(/^vaccine_desc:(rabies|ext_parasite|int_parasite|civ|comprehensive):(name|manufacturer|serial|product_expiry|date|validity_from|validity_to)\[(\d+)\]$/)
  if (vacDescMatch) {
    const kind = vacDescMatch[1]
    const attr = vacDescMatch[2]
    const idx = Number(vacDescMatch[3])
    const rec = sortedDescRecords(raw)[idx]
    if (!rec?.date) return ''
    return resolveVaccineDescAttr(kind, attr, rec, data)
  }

  // AU 서식 CIV — 칸(2행)보다 접종이 많을 때 마지막 행에 **나머지 회차를 전부** 병기.
  // Pattern: `vaccine_desc_rest:<kind>:<attr>[<n>]` — 최신순 n번째부터 끝까지.
  // 날짜는 회차마다 다르니 그대로 이어 붙이고(최신 → 과거), 이름·배치·유효기간은
  // 같은 약이면 한 번만 (vaccine_combined:rabies 와 같은 dedupe 규칙).
  // 예) 독감 3회 → 1행 = 최신 1회, 2행 = "13/Aug/2025 / 30/Jul/2025".
  const vacDescRestMatch = transform?.match(/^vaccine_desc_rest:(rabies|ext_parasite|int_parasite|civ|comprehensive):(name|manufacturer|serial|product_expiry|date|validity_from|validity_to)\[(\d+)\]$/)
  if (vacDescRestMatch) {
    const kind = vacDescRestMatch[1]
    const attr = vacDescRestMatch[2]
    const from = Number(vacDescRestMatch[3])
    const recs = sortedDescRecords(raw).slice(from)
    if (recs.length === 0) return ''
    const values = recs.map(rec => resolveVaccineDescAttr(kind, attr, rec, data)).filter(Boolean)
    if (values.length === 0) return ''
    // 날짜(회차 구분)는 중복 제거하지 않는다 — 같은 날 두 번 맞았으면 두 번 적힌다.
    const list = attr === 'date' ? values : Array.from(new Set(values))
    return list.join(' / ')
  }

  // AU certificate — combined rabies vaccine info across all doses.
  // Pattern: `vaccine_combined:rabies:(name|serial|product_expiry|booster_due)`
  // Source: rabies_dates. Joins distinct per-dose values with " / " so that
  // certificates with 2 shots show both products/batches when they differ
  // and collapse to a single value when identical.
  //   - product_expiry: catalog batch expiry (same batch → one value, different → joined)
  //   - booster_due: always latest (newest) dose + 1y, regardless of dose count
  //   - others: per-dose values (asc — oldest first), deduped, joined by " / "
  const vacCombinedMatch = transform?.match(/^vaccine_combined:rabies:(name|serial|product_expiry|booster_due)$/)
  if (vacCombinedMatch) {
    const attr = vacCombinedMatch[1]
    const recs = sortedAscRecords(raw)
    if (recs.length === 0) return ''
    if (attr === 'booster_due') {
      const latest = recs[recs.length - 1].date
      const m = latest.match(/^(\d{4})-(\d{2})-(\d{2})$/)
      if (!m) return ''
      return fmtDate(`${Number(m[1]) + 1}-${m[2]}-${m[3]}`)
    }
    const values = recs.map(rec => {
      const p = lookupRabies(rec.date) as (ReturnType<typeof lookupRabies> & { expiry?: string }) | null
      const merged = applyRecOverrides(rec, p)
      if (attr === 'name') return merged.name
      if (attr === 'serial') return merged.serial
      if (attr === 'product_expiry') return merged.expiry
      return ''
    }).filter(Boolean)
    if (values.length === 0) return ''
    const unique = Array.from(new Set(values))
    return unique.join(' / ')
  }

  // Vaccine attribute accessors for rabies / external / internal parasites.
  // Pattern: `vaccine:<kind>:<attr>[<n>]` where
  //   kind = rabies | ext_parasite | int_parasite
  //   attr = name | manufacturer | serial | date | validity_from | validity_to
  // validity_from/to are only defined for rabies (uses lookupRabies's 1-year window).
  // `serial_with_expiry` attr concatenates batch + 면역유효기간 for rabies
  // (vaccination), used by Form25AuNz where rows need "batch / 2027/05/01" in the
  // batch cell. Parasite kinds fall back to the product batch expiry.
  const vacMatch = transform?.match(/^vaccine:(rabies|ext_parasite|int_parasite):(name|manufacturer|name_with_manufacturer|serial|serial_with_expiry|date|validity_from|validity_to)\[(\d+)\]$/)
  if (vacMatch) {
    const kind = vacMatch[1]
    const attr = vacMatch[2]
    const idx = Number(vacMatch[3])
    // Oldest-first ordering: row 1 = first dose, row 2 = second, etc.
    const rec = sortedAscRecords(raw)[idx]
    const date = rec?.date
    if (!date) return ''
    if (attr === 'date') return fmtDate(date)
    // validity_to: rec.valid_until (예: "3년") 우선 적용. rabies는 기본 1년.
    if (kind === 'rabies' && attr === 'validity_to') {
      return resolveValidityTo(rec, date, 1)
    }
    const species = String(data.species ?? '').toLowerCase()
    const weightKg = Number(String(data.weight ?? '').replace(/[^\d.]/g, '')) || 0
    let p: { vaccine?: string; product?: string; manufacturer?: string; batch?: string | null; expiry?: string | null; validityFrom?: string; validityTo?: string } | null = null
    if (kind === 'rabies') p = lookupRabies(date)
    else if ((kind === 'ext_parasite' || kind === 'int_parasite') && rec.product_id) p = lookupParasiteById(rec.product_id, { date, weightKg })
    else if (kind === 'ext_parasite' && (species === 'dog' || species === 'cat')) p = lookupExternalParasite(species, date, weightKg)
    else if (kind === 'int_parasite' && (species === 'dog' || species === 'cat')) p = lookupInternalParasite(species, date, weightKg)
    const merged = applyRecOverrides(rec, p)
    if (attr === 'name') return merged.name
    if (attr === 'manufacturer') return merged.manufacturer
    if (attr === 'name_with_manufacturer') {
      // EU(AnnexIII)·UK 서식의 "Name and manufacturer of vaccine" 단일 칸 —
      // 이름 / 제조사 병기. 칸이 좁아 긴 제조사명은 약어로 축약.
      const MFR_ABBREV: Record<string, string> = { 'Boehringer Ingelheim': 'B.I.' }
      const nm = (merged.name ?? '').trim()
      const mfRaw = (merged.manufacturer ?? '').trim()
      const mf = MFR_ABBREV[mfRaw] ?? mfRaw
      return mf ? (nm ? `${nm} / ${mf}` : mf) : nm
    }
    if (attr === 'serial') return merged.serial
    if (attr === 'serial_with_expiry') {
      // 별지25 제조번호 칸 = 제품 유효기간(입력/카탈로그 제품 사용기한) — 호주·뉴질랜드·대만 한정.
      // 그 외 여행지는 batch 만. 면역유효기간은 별도 1Y/2Y/3Y 체크박스가 담당.
      const suffix = destinationShowsProductExpiry(caseRow.destination) ? (merged.expiry ?? '') : ''
      return joinBatchExpiry(merged.serial, suffix)
    }
    if (attr === 'validity_from') return fmtDate(p?.validityFrom ?? '')
    if (attr === 'validity_to') return fmtDate(p?.validityTo ?? '')
    return ''
  }

  // Text transforms
  if (transform === 'en' && source === 'species') {
    return SPECIES_EN[String(raw ?? '').toLowerCase()] ?? ''
  }

  // 범용 접두어 — `prefix:<라벨>` 형태로 source 값 앞에 고정 라벨을 붙임.
  // 값이 비어도 라벨은 항상 출력(수기 기입용). 예: prefix:"Microchip No. ".
  const prefixMatch = transform?.match(/^prefix:(.+)$/)
  if (prefixMatch) {
    const s = String(raw ?? '').trim()
    return prefixMatch[1] + s
  }

  // 범용 이니셜 — raw 문자열의 각 단어 첫 글자(대문자). ARC-OVI OWNER INITIALS 등.
  // 예: "Jadene Frances Pillay" → "JFP". (수의사용은 vet:initials 별도)
  if (transform === 'initials') {
    const s = String(raw ?? '').trim()
    if (!s) return ''
    return s.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').join('')
  }

  // "Canine(Dog)" / "Feline(Cat)" — ARC-OVI(남아공) 시료제출서 Species 칸 표기.
  if (transform === 'species_paren_en') {
    const s = String(raw ?? '').toLowerCase()
    if (s === 'dog') return 'Canine(Dog)'
    if (s === 'cat') return 'Feline(Cat)'
    return ''
  }

  // ARC-OVI Sender Ref — "{PREFIX}-{YYYYMMDD}-01" (예: LVMC-20260609-01).
  //  - PREFIX: custom_fields 'Ref Prefix'/'참조접두' 우선, 없으면 clinic_en 머리글자
  //            (Lausanne Veterinary Medical Center → LVMC).
  //  - 날짜: raw(채혈일=infectious_date:arc_ovi, 없으면 내원일). YYYYMMDD(구분자 없음).
  //    채혈일·내원일 모두 없으면 Date 칸과 일관되게 빈 값(오늘로 대체하지 않음).
  //  - 일련번호: 01 고정 (케이스당 1건 제출 기준).
  if (transform === 'arc_sender_ref') {
    const s = String(raw ?? '').trim()
    const md = s.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/)
    if (!md) return ''
    const customs = VET_INFO.custom_fields ?? []
    const pref = customs.find((f) => ['ref prefix', 'sender ref', '참조접두', '참조 접두'].includes(f.label.trim().toLowerCase()))?.value
    let prefix = pref && pref.trim() ? pref.trim() : ''
    if (!prefix) {
      const clinic = String(VET_INFO.clinic_en ?? '').trim()
      prefix = clinic.split(/\s+/).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'REF'
    }
    return `${prefix}-${md[1]}${md[2]}${md[3]}-01`
  }

  if (transform === 'sex_label') {
    return SEX_LABEL_EN[String(raw ?? '').toLowerCase()] ?? ''
  }
  if (transform === 'sex_label_ko') {
    return SEX_LABEL_KO[String(raw ?? '').toLowerCase()] ?? ''
  }
  // "Male" / "Female" / "Neutered male" / "Spayed female" — readable English label
  // for lab/dropdown forms. Preserves neuter status; title case, space (no underscore).
  // Just "Male" or "Female" — neutered/spayed status ignored. Used by forms
  // that have a separate SPAY/NEUTERED checkbox/radio (e.g. AQS-279).
  if (transform === 'sex_basic_en') {
    const s = String(raw ?? '').toLowerCase()
    if (s === 'male' || s === 'neutered_male') return 'Male'
    if (s === 'female' || s === 'spayed_female') return 'Female'
    return ''
  }
  // 'YES' / 'NO' — for radio/checkbox to indicate neutered status.
  if (transform === 'sex_neutered_yn') {
    const s = String(raw ?? '').toLowerCase()
    return (s === 'neutered_male' || s === 'spayed_female') ? 'YES' : 'NO'
  }
  if (transform === 'sex_simple_en' || transform === 'sex_simple') {
    const s = String(raw ?? '').toLowerCase()
    if (s === 'male') return 'Male'
    if (s === 'female') return 'Female'
    if (s === 'neutered_male') return 'Neutered male'
    if (s === 'spayed_female') return 'Spayed female'
    return ''
  }
  // 중성화 여부를 빼고 Male/Female 만. NZ 동물 테이블의 Sex 칸은 옆에 별도의
  // Neutered/Entire 드롭다운이 있어 중성화 정보가 중복으로 들어가면 안 됨.
  if (transform === 'sex_mf_only') {
    const s = String(raw ?? '').toLowerCase()
    if (s === 'male' || s === 'neutered_male') return 'Male'
    if (s === 'female' || s === 'spayed_female') return 'Female'
    return ''
  }
  // "Neutered" / "Entire" — used by NZ certificate dropdowns.
  if (transform === 'sex_neutered_status') {
    const s = String(raw ?? '').toLowerCase()
    if (s === 'neutered_male' || s === 'spayed_female') return 'Neutered'
    if (s === 'male' || s === 'female') return 'Entire'
    return ''
  }

  // MM/DD/YYYY with no separators (US lab forms: KSVDL "Date Blood Drawn (mmddyyyy)").
  if (transform === 'date_mdy_compact') {
    const s = String(raw ?? '')
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (!m) return ''
    return `${m[2]}${m[3]}${m[1]}`
  }

  // Korean age label — birth_date 기준 "N살" (만 나이). 검역본부 서식의 '연령' 칸용.
  // 발행일(vet_visit_date, 없으면 오늘) 기준.
  if (transform === 'age_ko') {
    const a = ageParts(raw, issueDateOf(data))
    if (!a) return ''
    return a.years === 0 ? `${a.months}개월` : `${a.years}살`
  }

  // English age label — birth_date 기준 "N years (M months)".
  const fmtAgeEn = (a: { years: number; months: number } | null): string => {
    if (!a) return ''
    const y = a.years === 1 ? '1 year' : `${a.years} years`
    const m = a.months === 1 ? '1 month' : `${a.months} months`
    if (a.years === 0) return m
    if (a.months === 0) return y
    return `${y} ${m}`
  }
  // 발급일(내원일/오늘) 기준 나이.
  if (transform === 'age_en') {
    return fmtAgeEn(ageParts(raw, issueDateOf(data)))
  }
  // 채혈일 기준 나이 — ARC-OVI Age 칸. 폼의 Date(=채혈일)와 동일 기준일로 계산해
  // 나이와 날짜가 일관되게. 채혈일 = arc_ovi 검사일 → 없으면 내원일 → 없으면 오늘.
  if (transform === 'age_en_arc') {
    let asOfStr = ''
    const recs = data.infectious_disease_records
    if (Array.isArray(recs)) {
      const rec = (recs as Array<{ lab?: string; date?: string | null }>).find(r => r.lab === 'arc_ovi')
      if (rec?.date) asOfStr = String(rec.date)
    }
    if (!asOfStr) asOfStr = String(data.vet_visit_date ?? '')
    const m = asOfStr.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    const asOf = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date()
    return fmtAgeEn(ageParts(raw, asOf))
  }

  // 검역본부 EU 시료채취 내역서용 — "축종(품종)". species_ko + "(" + breed + ")".
  // species 가 dog/cat 이 아니면 breed 만 반환. breed 비어 있으면 species_ko 만.
  if (transform === 'species_breed_ko' || transform === 'species_breed_count_ko') {
    const sp = String(data.species ?? '').toLowerCase()
    const speciesKo = sp === 'dog' ? '개' : sp === 'cat' ? '고양이' : ''
    const breed = String(raw ?? '').trim()
    const head = speciesKo && breed
      ? `${speciesKo}(${breed})`
      : speciesKo || breed
    return transform === 'species_breed_count_ko' ? `${head} 1두`.trim() : head
  }

  // Vet info central lookup. `vet:<key>` — returns VET_INFO[key] as string.
  // Special: `vet:invoice_shipper_block` returns a multi-line block formatted
  // for the FedEx Commercial Invoice "SHIPPER/EXPORTER" cell.
  const vetMatch = transform?.match(/^vet:(.+)$/)
  if (vetMatch) {
    const key = vetMatch[1]
    // vet:initials — custom_fields 의 'Initials'/'이니셜' 라벨 우선, 없으면
    // name_en 의 각 단어 첫 글자(대문자)로 도출 (예: "Jinwon Lee" → "JL").
    // ARC-OVI 처럼 수의사 이니셜 칸이 있는 서식용.
    if (key === 'initials') {
      const customs = VET_INFO.custom_fields ?? []
      const found = customs.find((f) => ['initials', '이니셜'].includes(f.label.trim().toLowerCase()))?.value
      if (found && found.trim()) return found.trim()
      const name = String(VET_INFO.name_en ?? '').trim()
      if (!name) return ''
      return name.split(/\s+/).map((t) => t[0]?.toUpperCase() ?? '').join('')
    }
    // vet:name_en_upper — 영문명 대문자. 싱가포르 서식처럼 BLOCK LETTERS 칸용.
    if (key === 'name_en_upper') {
      return String(VET_INFO.name_en ?? '').toUpperCase()
    }
    // vet:mobile_phone_intl — 휴대폰을 한국 국제표기(+82-10-…)로 변환.
    if (key === 'mobile_phone_intl') {
      return fmtPhoneIntlKr(VET_INFO.mobile_phone)
    }
    // ESD "Tel. {phone} / Email. {email}" 한 줄 — 신규 ESD 템플릿 text_8xjgc 용
    if (key === 'esd_contact_block') {
      const v = VET_INFO
      const parts: string[] = []
      if (v.phone_intl) parts.push(`Tel. ${v.phone_intl}`)
      if (v.email) parts.push(`Email. ${v.email}`)
      return parts.join(' / ')
    }

    // ESD "Veterinary License No. {n} ({country})" — 신규 ESD 템플릿 text_13mvqw 용.
    // 국가는 address_en 의 마지막 콤마 segment 에서 추출 (별도 country 필드 없음).
    if (key === 'esd_license_block') {
      const v = VET_INFO
      if (!v.license_no) return ''
      const segs = String(v.address_en || '').split(',').map(s => s.trim()).filter(Boolean)
      const country = segs[segs.length - 1] || ''
      return country
        ? `Veterinary License No. ${v.license_no} (${country})`
        : `Veterinary License No. ${v.license_no}`
    }

    if (key === 'invoice_shipper_block') {
      const v = VET_INFO
      const lines: string[] = []
      if (v.name_en) lines.push(`Contact Name: ${v.name_en}`)

      // 주소: clinic_en + address_en + postal_code (라벨 없이 한 줄)
      const addrParts: string[] = []
      if (v.clinic_en) addrParts.push(v.clinic_en)
      if (v.address_en) addrParts.push(v.address_en)
      let addrLine = addrParts.join(', ')
      if (v.postal_code && !addrLine.includes(v.postal_code)) {
        addrLine = addrLine ? `${addrLine} ${v.postal_code}` : v.postal_code
      }
      if (addrLine) lines.push(addrLine)

      // Tel / email 한 줄 (Mobile 은 셀 오버플로우 방지 위해 SHIPPER 에서 제외)
      const contactParts: string[] = []
      if (v.phone_intl) contactParts.push(`Tel. ${v.phone_intl}`)
      if (v.email) contactParts.push(`email: ${v.email}`)
      if (contactParts.length) lines.push(contactParts.join(' / '))

      // MID — custom_fields 에서 라벨 매칭 (대소문자 무시)
      const customs = v.custom_fields ?? []
      const mid = customs.find((f) => f.label.trim().toLowerCase() === 'mid')?.value
      if (mid) lines.push(`MID: ${mid}`)

      return lines.join('\n')
    }
    // 한 multiline 필드에 도로명 + 도시·국가를 두 줄로 출력 (예: NZ Cert A p4 Text80).
    // street + "\n" + locality 형식.
    if (key === 'address_full_en') {
      const street = (VET_INFO.address_street_en?.trim()) || ''
      const locality = (VET_INFO.address_locality_en?.trim()) || ''
      if (street || locality) {
        return [street, locality].filter(Boolean).join('\n')
      }
      const full = String(VET_INFO.address_en ?? '').trim()
      if (!full) return ''
      const segs = full.split(',').map(s => s.trim()).filter(Boolean)
      if (segs.length <= 1) return full
      const streetCount = Math.max(1, segs.length - 3)
      return [
        segs.slice(0, streetCount).join(', '),
        segs.slice(streetCount).join(', '),
      ].filter(Boolean).join('\n')
    }
    // address_street_en / address_locality_en 가 빈 값이면 address_en 을 콤마로
    // 분리해 반환 (address_part:street/locality 와 동일 규칙).
    if (key === 'address_street_en' || key === 'address_locality_en') {
      const explicit = String((VET_INFO as unknown as Record<string, unknown>)[key] ?? '')
      if (explicit) return explicit
      const full = String(VET_INFO.address_en ?? '').trim()
      if (!full) return ''
      const segs = full.split(',').map(s => s.trim()).filter(Boolean)
      if (segs.length <= 1) return key === 'address_street_en' ? full : ''
      const streetCount = Math.max(1, segs.length - 3)
      return key === 'address_street_en'
        ? segs.slice(0, streetCount).join(', ')
        : segs.slice(streetCount).join(', ')
    }
    // vet:city — address_en 의 끝에서 두 번째 콤마 세그먼트 (한국 주소 기준
    // "..., Gwanak-gu, Seoul, Republic of Korea" → "Seoul"). 마지막 세그먼트는 국가로 가정.
    if (key === 'city') {
      const full = String(VET_INFO.address_en ?? '').trim()
      if (!full) return ''
      const segs = full.split(',').map(s => s.trim()).filter(Boolean)
      if (segs.length < 2) return full
      return segs[segs.length - 2]
    }
    // vet:country — 영문주소(address_en)의 마지막 콤마 세그먼트(국가). 별도 country 필드 없음.
    if (key === 'country') {
      const full = String(VET_INFO.address_en ?? '').trim()
      if (!full) return ''
      const segs = full.split(',').map(s => s.trim()).filter(Boolean)
      return segs[segs.length - 1] ?? ''
    }
    // vet:address_ko — 한글주소에서 leading/trailing 국가명("대한민국"/"한국"/"Republic of Korea"
    // /"Korea") 제거. 국내 신청서(APQA HQ 등) 에서는 국가 표기가 불필요하므로 자동 제거.
    if (key === 'address_ko') {
      const addr = String(VET_INFO.address_ko ?? '').trim()
      return addr
        .replace(/[,，\s]*(?:대한민국|한국|Republic of Korea|South Korea|Korea)\s*$/i, '')
        .replace(/^\s*(?:대한민국|한국|Republic of Korea|South Korea|Korea)[,，\s]+/i, '')
        .trim()
    }
    // vet:address_en_no_country — 영문주소에서 trailing 국가명("Republic of Korea"
    // /"South Korea"/"Korea") 제거. Address·Country 가 분리된 서식(VBC 등)에서
    // 국가명이 두 칸에 중복 출력되는 것을 방지.
    if (key === 'address_en_no_country') {
      const addr = String(VET_INFO.address_en ?? '').trim()
      return addr
        .replace(/[,，\s]*(?:Republic of Korea|South Korea|Korea)\s*$/i, '')
        .trim()
    }
    // vet:custom:<label> — custom_fields 에서 라벨로 값 조회 (대소문자/공백 무시).
    // 여러 라벨을 `|` 로 구분해 fallback 지정 가능 (예: "KSVDL Account No.|Account No.").
    // 첫 매칭 라벨의 값을 반환. 사용자가 라벨을 다르게 적었거나 오타 보정용.
    const customMatch = key.match(/^custom:(.+)$/)
    if (customMatch) {
      const wanted = customMatch[1].split('|').map(s => s.trim().toLowerCase()).filter(Boolean)
      const customs = VET_INFO.custom_fields ?? []
      for (const w of wanted) {
        const field = customs.find((f) => f.label.trim().toLowerCase() === w)
        if (field?.value) return field.value
      }
      return ''
    }
    const v = (VET_INFO as unknown as Record<string, unknown>)[key]
    const str = v == null ? '' : String(v)
    // phone_intl 미설정 시 phone 값을 한국 국제표기(+82-…)로 변환해 폴백.
    // 설정 UI 에는 phone 만 있고 phone_intl 은 노출되지 않아, seed 가 없는 org 는
    // 항상 빈 값으로 출력되던 버그(SGP 등 vet:phone_intl 사용 폼) 회피.
    if (key === 'phone_intl' && !str.trim()) {
      return fmtPhoneIntlKr(VET_INFO.phone)
    }
    return str
  }

  // Lab shipping address lookup (Invoice/ESD consignee).
  // `lab_shipping:<attr>` where attr is name/line1/line2/city_state_zip/country/
  // phone/full/name_line/block. Reads the lab code from raw (source =
  // "consignee_lab" which is passed in via extras).
  const labShipMatch = transform?.match(/^lab_shipping:(name|line1|line2|city_state_zip|country|phone|full|name_line|block)$/)
  if (labShipMatch) {
    const code = String(raw ?? '').toLowerCase()
    const attr = labShipMatch[1]
    if (attr === 'name_line') {
      // ESD 한 줄 표기: "name, line1, city state zip, country"
      const full = formatLabShipping(code, 'full')
      return full.split('\n').filter(s => !s.startsWith('Tel ')).join(', ')
    }
    if (attr === 'block') {
      // Invoice multi-line Consignee 블록
      return formatLabShipping(code, 'full')
    }
    return formatLabShipping(code, attr)
  }

  // Invoice specimen description — "Non-infectious canine serum (0.5 mL × N tubes)"
  // where N comes from the numeric source (tube_count).
  if (transform === 'invoice_specimen_desc') {
    const n = Number(raw)
    const count = Number.isFinite(n) && n > 0 ? Math.trunc(n) : 1
    return `Non-infectious canine serum (0.5 mL × ${count} ${count === 1 ? 'tube' : 'tubes'})`
  }

  // Invoice total value — tube_count × 1.00 USD, formatted "N.00".
  if (transform === 'invoice_total_value') {
    const n = Number(raw)
    const count = Number.isFinite(n) && n > 0 ? Math.trunc(n) : 1
    return `${count}.00`
  }

  // Split an address string into street vs locality portions for forms
  // that expose two address fields (Annex III I1/I5 consignor/consignee).
  // Heuristic: keep the last 3 comma-separated segments (city/region/country)
  // as locality; everything before as street. Degrades gracefully when the
  // address has fewer segments.
  //   parts.length - 3 segments → street, rest → locality (min 1 for street)
  // Examples:
  //   "3, Gwanak-ro 29-gil, Gwanak-gu, Seoul, Republic of Korea"
  //     street   = "3, Gwanak-ro 29-gil"
  //     locality = "Gwanak-gu, Seoul, Republic of Korea"
  //   "10 Berlin Str, 10115 Berlin, Germany"
  //     street   = "10 Berlin Str"
  //     locality = "10115 Berlin, Germany"
  const addrMatch = transform?.match(/^address_part:(street|locality)$/)
  if (addrMatch) {
    const part = addrMatch[1]
    const s = typeof raw === 'string' ? raw.trim() : ''
    if (!s) return ''
    const segments = s.split(',').map(seg => seg.trim()).filter(Boolean)
    if (segments.length <= 1) return part === 'street' ? s : ''
    const streetCount = Math.max(1, segments.length - 3)
    if (part === 'street') return segments.slice(0, streetCount).join(', ')
    return segments.slice(streetCount).join(', ')
  }

  // 해외주소 → street / locality / postal 분리 (우편번호를 자유텍스트에서 추출).
  const ovMatch = transform?.match(/^overseas_addr:(street|locality|postal)$/)
  if (ovMatch) {
    const parts = splitOverseasAddress(raw)
    return parts[ovMatch[1] as 'street' | 'locality' | 'postal']
  }

  if (transform === 'date_or_age') {
    if (typeof raw === 'string' && raw) return fmtDate(raw)
    const age = data.age
    return age ? String(age) : ''
  }

  const arrMatch = transform?.match(/^array\[(\d+)\](?:\.(\w+))?$/)
  if (arrMatch) {
    const idx = Number(arrMatch[1])
    const prop = arrMatch[2]
    if (source === 'rabies_dates') {
      const dates = sortedDesc(raw)
      return fmtDate(dates[idx])
    }
    if (source === 'rabies_titer_records') {
      const rec = sortedTiters(raw)[idx]
      if (!rec) return ''
      if (prop === 'date') return fmtDate(rec.date)
      if (prop === 'value') return rec.value ?? ''
      if (prop === 'lab') return rec.lab ? (LAB_INFO[rec.lab]?.name ?? rec.lab) : ''
      if (prop === 'lab_country') return rec.lab ? (LAB_INFO[rec.lab]?.country ?? '') : ''
    }
    // Generic array of objects with .date / .value etc. (infectious_disease_records, etc.)
    if (Array.isArray(raw) && prop) {
      const rec = raw[idx] as Record<string, unknown> | undefined
      if (!rec) return ''
      const v = rec[prop]
      if (prop === 'date' && typeof v === 'string') return fmtDate(v)
      return v == null ? '' : String(v)
    }
    // Generic string[] / primitive[] fallback (used by e.g. microchip_extra).
    if (Array.isArray(raw) && !prop) {
      const v = raw[idx]
      return v == null ? '' : String(v)
    }
    return ''
  }

  // Rabies records done AFTER the 1st titer test (FormRE)
  const afterTiterMatch = transform?.match(/^after_titer\[(\d+)\]$/)
  if (afterTiterMatch && source === 'rabies_dates') {
    const idx = Number(afterTiterMatch[1])
    return fmtDate(rabiesDatesAfterFirstTiter(raw, data)[idx])
  }
  const afterTiterProductMatch = transform?.match(/^after_titer_product\[(\d+)\]$/)
  if (afterTiterProductMatch && source === 'rabies_dates') {
    const idx = Number(afterTiterProductMatch[1])
    const date = rabiesDatesAfterFirstTiter(raw, data)[idx]
    if (!date) return ''
    const rec = sortedAscRecords(raw).find(r => r.date === date) ?? null
    const p = lookupRabies(date)
    const merged = applyRecOverrides(rec, p)
    if (!merged.name && !merged.manufacturer) return ''
    return merged.name ? (merged.manufacturer ? `${merged.name} (${merged.manufacturer})` : merged.name) : merged.manufacturer
  }
  const afterTiterPeriodMatch = transform?.match(/^after_titer_period\[(\d+)\]$/)
  if (afterTiterPeriodMatch && source === 'rabies_dates') {
    const idx = Number(afterTiterPeriodMatch[1])
    const date = rabiesDatesAfterFirstTiter(raw, data)[idx]
    return date && lookupRabies(date) ? '1' : ''
  }

  // Titer fields rendered only when a 2nd titer exists (FormRE)
  const ifMultiMatch = transform?.match(/^if_multi\[(\d+)\]\.(\w+)$/)
  if (ifMultiMatch && source === 'rabies_titer_records') {
    const idx = Number(ifMultiMatch[1])
    const prop = ifMultiMatch[2]
    const recs = sortedTiters(raw)
    if (recs.length < 2) return ''
    const rec = recs[idx]
    if (!rec) return ''
    if (prop === 'date') return fmtDate(rec.date)
    if (prop === 'value') return rec.value ?? ''
    if (prop === 'lab') return rec.lab ? (LAB_INFO[rec.lab]?.name ?? rec.lab) : ''
    if (prop === 'lab_country') return rec.lab ? (LAB_INFO[rec.lab]?.country ?? '') : ''
    return ''
  }

  const productMatch = transform?.match(/^product\[(\d+)\]$/)
  if (productMatch && source === 'rabies_dates') {
    const idx = Number(productMatch[1])
    const rec = sortedDescRecords(raw)[idx]
    if (!rec?.date) return ''
    const p = lookupRabies(rec.date)
    const merged = applyRecOverrides(rec, p)
    if (!merged.name && !merged.manufacturer) return ''
    return merged.name ? (merged.manufacturer ? `${merged.name} (${merged.manufacturer})` : merged.name) : merged.manufacturer
  }

  const periodMatch = transform?.match(/^period\[(\d+)\]$/)
  if (periodMatch && source === 'rabies_dates') {
    const idx = Number(periodMatch[1])
    const date = sortedDesc(raw)[idx]
    const p = date ? lookupRabies(date) : null
    return p ? '1' : ''
  }

  // No transform — direct value from column or data
  if (source === null) return mapping.default ?? ''
  if (raw == null || raw === '') return mapping.default ?? ''
  if (typeof raw === 'string') {
    // Format date-looking fields (YYYY-MM-DD) for Japan forms
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return fmtDate(raw)
    return raw
  }
  // 시스템 가드 — transform 핸들러 미구현 / 매칭 실패로 객체·배열이 fall-through 되면
  // String() 이 "[object Object]" / "[object Object],..." 출력. 그것보단 빈 문자열이 안전.
  // 매핑에 새 transform 이름을 추가했는데 핸들러가 없으면 PDF 에 나타나지 않으므로 디버깅 용이.
  if (typeof raw === 'object') {
    if (typeof console !== 'undefined' && transform) {
      console.warn(`[pdf-fill] transform "${transform}" 핸들러 미구현 또는 매칭 실패 — 빈 값 반환 (source=${source ?? '?'})`)
    }
    return ''
  }
  return String(raw)
}

/**
 * Compute the largest font size that fits a text field's box for its current text.
 * - Height cap: 85% of widget height (leaves baseline/descender room).
 * - Width cap: linear scale from font.widthOfTextAtSize(text, 1).
 * - For multi-widget fields, uses the most constrained widget.
 * - Multi-line fields: approximates via line-count estimate.
 * - Clamped to [5, 24] pt and rounded down to 0.5pt.
 * Returns 0 when there is no text, which signals pdf-lib to use its default.
 */
function computeMaxFontSize(
  tf: import('pdf-lib').PDFTextField,
  text: string,
  font: import('pdf-lib').PDFFont,
): number {
  if (!text) return 0
  const widgets = tf.acroField.getWidgets()
  if (widgets.length === 0) return 0

  const isMultiline = tf.isMultiline()
  const HORIZ_PAD = 2
  const VERT_PAD = 0.5
  // 셀 높이 대비 폰트 상한 — NanumGothic 의 descender(g, j, ;, p 등)가 셀 하단에서
  // 잘리지 않도록 0.8 까지만 사용. (이전 0.9 는 ESD text_9aivq "dog;" 에서 descender 클리핑.)
  const HEIGHT_MULT = 0.8
  const MIN_SIZE = 5
  const MAX_SIZE = 24

  let minSize = Infinity
  for (const w of widgets) {
    const rect = w.getRectangle()
    const availW = Math.max(1, rect.width - 2 * HORIZ_PAD)
    const availH = Math.max(1, rect.height - 2 * VERT_PAD)

    const widthAt1pt = font.widthOfTextAtSize(text, 1)
    let widthLimit = widthAt1pt > 0.001 ? availW / widthAt1pt : MAX_SIZE

    let heightLimit: number
    if (isMultiline) {
      // Approximation: assume text wraps, estimate line count by total width.
      // lines ≈ ceil((widthAt1pt * size) / availW); require lines * size * 1.2 ≤ availH.
      // Solving for size: quadratic — use a simple iterative fit.
      heightLimit = Math.min(availH * HEIGHT_MULT, MAX_SIZE)
      let s = heightLimit
      for (let i = 0; i < 8; i++) {
        const textW = widthAt1pt * s
        const lines = Math.max(1, Math.ceil(textW / availW))
        const needed = lines * s * 1.2
        if (needed <= availH) break
        s *= (availH / needed) * 0.98
      }
      widthLimit = s
      heightLimit = s
    } else {
      heightLimit = availH * HEIGHT_MULT
    }

    const size = Math.min(heightLimit, widthLimit)
    if (size < minSize) minSize = size
  }

  const clamped = Math.max(MIN_SIZE, Math.min(MAX_SIZE, minSize))
  return Math.floor(clamped * 2) / 2
}

export type FillResult =
  | { ok: true; pdf: string; filename: string }
  | { ok: false; error: string }

/* ─────────────────────────── Multi-case packing ──────────────────────────
 * Annex III (EU) and UK forms accept multiple animals in a single document
 * when the same customer travels with several pets. Rows are a shared
 * resource: each animal consumes 1 rabies-vaccination row per dose it has
 * (minimum 1 even if no rabies record exists). Animal identity rows and
 * parasite rows are allocated 1 per animal.
 *
 * Annex: animals ≤ 3, vacc rows ≤ 5.
 * UK:    animals ≤ 5, vacc rows ≤ 5.
 *
 * Cases that don't fit in one document spill into the next document, etc.
 */

interface VaccSlot { caseIdx: number; doseIdx: number }

interface PackedDoc {
  cases: CaseRow[]
  vaccSlots: VaccSlot[]      // vaccSlots[rowIdx] = {caseIdx within doc, doseIdx}
  animalSlots: number[]      // animalSlots[rowIdx] = caseIdx within doc
  parasiteSlots: number[]    // parasiteSlots[rowIdx] = caseIdx within doc
}



function rabiesDoseCount(c: CaseRow): number {
  const data = (c.data ?? {}) as Record<string, unknown>
  const dates = data.rabies_dates
  if (!Array.isArray(dates)) return 0
  return dates
    .map(d => (typeof d === 'string' ? d : (d as { date?: string })?.date))
    .filter((d): d is string => typeof d === 'string' && !!d)
    .length
}

/** Shared certificate header must agree; an NZ importer can differ from the owners. */
export function pdfDocumentOwnerGroup(formKey: string, row: CaseRow): string | undefined {
  if (['NZ', 'NZ_2', 'NZ26'].includes(formKey)) {
    const data = row.data ?? {}
    return JSON.stringify([
      documentOwnerNames(row, data), nzImporterName(row, data),
      data.address_en ?? '', data.address_overseas ?? '',
      nzArrivalPort(data.entry_airport),
      (readSource('new_zealand_extra', row, data) as Record<string, unknown>).permit_no ?? '',
      row.departure_date ?? '', data.entry_flight_number ?? '',
      // Shared treatment assertions cannot borrow another animal's course or weight.
      ...(formKey === 'NZ26' ? [data.nz_lepto_method, data.nz_lepto_start, data.nz_lepto_end,
        data.nz_lepto_weight, data.nz_lepto_daily_dose, data.sex,
        JSON.stringify(data.infectious_disease_records ?? [])] : []),
    ])
  }
  return Object.values(MAPS[formKey]?.fields ?? {}).some(f => f.source === 'document_owner_names_en')
    ? documentOwnerNames(row, row.data ?? {})
    : undefined
}

export function packCases(formKey: string, cases: CaseRow[]): PackedDoc[] {
  const cap = FORM_CAPACITY[formKey]
  if (!cap) return [{ cases, vaccSlots: [], animalSlots: cases.map((_, i) => i), parasiteSlots: cases.map((_, i) => i) }]

  const docs: PackedDoc[] = []
  let remaining = cases.slice()
  while (remaining.length > 0) {
    const doc: PackedDoc = { cases: [], vaccSlots: [], animalSlots: [], parasiteSlots: [] }
    const leftover: CaseRow[] = []
    for (const c of remaining) {
      const doses = Math.max(1, rabiesDoseCount(c))
      if (doc.cases.length && pdfDocumentOwnerGroup(formKey, doc.cases[0]) !== pdfDocumentOwnerGroup(formKey, c)) {
        leftover.push(c)
        continue
      }
      if (doc.cases.length >= cap.animals || doc.vaccSlots.length + doses > cap.vaccRows) {
        leftover.push(c)
        continue
      }
      const caseIdx = doc.cases.length
      doc.cases.push(c)
      doc.animalSlots.push(caseIdx)
      doc.parasiteSlots.push(caseIdx)
      for (let d = 0; d < doses; d++) doc.vaccSlots.push({ caseIdx, doseIdx: d })
    }
    if (doc.cases.length === 0) {
      // Single case alone exceeds capacity — fail hard.
      throw new Error(`Case exceeds form capacity: ${remaining[0].id}`)
    }
    docs.push(doc)
    remaining = leftover
  }
  return docs
}

/**
 * Parse a row-based field name like `I28_row2_species` or `vacc_row3_vacc_date`.
 * Returns row kind + 0-indexed row number, or null if not a row field.
 */
function parseRowField(fieldName: string): { kind: 'animal' | 'vacc' | 'parasite'; rowIdx: number } | null {
  let m = fieldName.match(/^(?:I28|I12)_row(\d+)_/)
  if (m) return { kind: 'animal', rowIdx: Number(m[1]) - 1 }
  m = fieldName.match(/^vacc_row(\d+)_/)
  if (m) return { kind: 'vacc', rowIdx: Number(m[1]) - 1 }
  m = fieldName.match(/^parasite_row(\d+)_/)
  if (m) return { kind: 'parasite', rowIdx: Number(m[1]) - 1 }
  return null
}

/** Rewrite the `[N]` index at the tail of a transform string. */
function rewriteTransformIndex(transform: string | undefined, newIdx: number): string | undefined {
  if (!transform) return transform
  return transform.replace(/\[\d+\]$/, `[${newIdx}]`)
}

/**
 * Resolve one field for a multi-case document.
 * Row-based fields pick their target case+dose from the pack map and reuse row 1's
 * mapping as a template (with index rewritten). Non-row fields use the primary case.
 */
/** Multi-case aggregate transforms used by Annex III / UK non-row fields. */
function resolveMultiTransform(transform: string | undefined, doc: PackedDoc): string | null {
  if (!transform) return null

  // NZ's RNATT box is shared by the shipment, not by the first animal. Keep
  // every result paired with its animal even when two results happen to match.
  const nzTiter = transform.match(/^multi:nz_titer_(date|value)$/)
  if (nzTiter) {
    const attr = nzTiter[1]
    const values = doc.cases.map(c => {
      const value = resolveField({ source: 'rabies_titer_records', transform: `array[0].${attr}` }, c, (c.data ?? {}) as Record<string, unknown>)
      return typeof value === 'string' ? value : ''
    })
    if (doc.cases.length === 1 || (attr === 'date' && values[0] && values.every(v => v === values[0]))) return values[0] ?? ''
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    return values.map((v, i) => {
      const name = (doc.cases[i].pet_name_en || doc.cases[i].pet_name || String.fromCharCode(65 + i)).trim()
      const value = attr === 'date'
        ? v.replace(/^(\d{4})[-/](\d{2})[-/](\d{2})$/, (_, y, m, d) => `${d}/${months[Number(m) - 1]}/${y}`)
        : v
      return `${name}: ${value || '[not recorded]'}`
    }).join(' / ') + (attr === 'value' ? ' IU/ml' : '')
  }

  if (transform === 'multi:species_en') {
    const kinds = new Set<string>()
    for (const c of doc.cases) {
      const sp = String((c.data as Record<string, unknown>)?.species ?? '').toLowerCase()
      if (SPECIES_EN[sp]) kinds.add(SPECIES_EN[sp])
    }
    if (kinds.size === 0) return ''
    if (kinds.size === 1) return [...kinds][0]
    // Pluralize + join for mixed-species shipments.
    const parts = [...kinds].map(k => `${k}s`)
    return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]
  }

  if (transform === 'multi:count') {
    return String(doc.cases.length)
  }

  const mcMatch = transform.match(/^multi:microchip\[(\d+)\]$/)
  if (mcMatch) {
    const idx = Number(mcMatch[1])
    const c = doc.cases[idx]
    if (!c) return ''
    const mc = (c as unknown as Record<string, unknown>).microchip
    return typeof mc === 'string' ? mc : ''
  }

  // NZ Cert B (4) "The microchip number was confirmed as ..."
  // - 1마리: 마이크로칩 번호만 (Top 정렬되므로 leading `\n` 으로 bottom 라인에 배치
  //   = 인쇄된 "as ___" 베이스라인과 맞춤)
  // - 2마리 이상: "A. <chip> (NAME)\nB. <chip> (NAME)\n..." 다중 라인.
  //   필드 높이가 약 2줄(22pt)이라 3마리 이상은 시각적으로 잘릴 수 있음
  //   (5마리까지 capacity 는 p1 동물 테이블 기준).
  if (transform === 'multi:microchip_with_name_list') {
    const letters = ['A', 'B', 'C', 'D', 'E']
    if (doc.cases.length === 1) {
      const mc = (doc.cases[0] as unknown as Record<string, unknown>).microchip
      const s = typeof mc === 'string' ? mc : ''
      // Text76 은 멀티라인 필드(box y488~510). 문장 "confirmed as ___" 빈칸은
      // 윗줄(baseline≈510)에 있다. 과거엔 앞에 \n 을 붙여 아랫줄로 밀었는데,
      // 그러면 칩이 박스 바닥(점선 아래)으로 내려가 반쯤 잘렸다 → \n 제거해 윗줄에 둠.
      return s
    }
    const lines: string[] = []
    for (let i = 0; i < doc.cases.length; i++) {
      const c = doc.cases[i]
      const mc = (c as unknown as Record<string, unknown>).microchip
      if (typeof mc !== 'string' || !mc) continue
      const name = (c.pet_name_en || c.pet_name || '').trim()
      const prefix = letters[i] ?? String(i + 1)
      lines.push(`${prefix}. ${mc}${name ? ` (${name})` : ''}`)
    }
    return lines.join('\n')
  }

  // VBC — 한 선언서에 여러 마리. Pet/s Name/s · Breed/s 를 ", " 로 join.
  // 같은 인덱스 순서로 출력되므로 이름·품종이 짝을 이룬다.
  const joinMatch = transform.match(/^multi:join\.(pet_name|breed)$/)
  if (joinMatch) {
    const m: FieldMapping = joinMatch[1] === 'breed'
      ? { source: 'breed_en' }
      : { source: 'pet_name_en' }
    const parts: string[] = []
    for (const c of doc.cases) {
      const r = resolveField(m, c, (c.data ?? {}) as Record<string, unknown>)
      const s = typeof r === 'string' ? r.trim() : ''
      if (s) parts.push(s)
    }
    return parts.join(', ')
  }

  // NZ p1 Animal table — Row 2~5 의 7개 셀(species/breed/microchip/name/sex/neutered/age)
  // 을 doc.cases[idx] 로부터 채운다. Row 1 은 mapping 그대로(primary case) 사용.
  // 형식: multi:animal[idx].slot
  // slot ∈ { species, breed, microchip, name, age, dob, sex_simple, sex_neutered_status }
  const animalMatch = transform.match(/^multi:animal\[(\d+)\]\.(.+)$/)
  if (animalMatch) {
    const idx = Number(animalMatch[1])
    const slot = animalMatch[2]
    const c = doc.cases[idx]
    if (!c) return ''
    const slotMap: Record<string, FieldMapping> = {
      species: { source: 'species', transform: 'en' },
      breed: { source: 'breed_en' },
      microchip: { source: 'microchip' },
      name: { source: 'pet_name_en' },
      age: { source: 'birth_date', transform: 'age_years' },
      dob: { source: 'birth_date', transform: 'date_dmy' },
      sex_simple: { source: 'sex', transform: 'sex_simple' },
      sex_mf_only: { source: 'sex', transform: 'sex_mf_only' },
      sex_neutered_status: { source: 'sex', transform: 'sex_neutered_status' },
    }
    const slotMapping = slotMap[slot]
    if (!slotMapping) return ''
    const r = resolveField(slotMapping, c, (c.data ?? {}) as Record<string, unknown>)
    return typeof r === 'string' ? r : ''
  }

  return null
}

function resolveFieldMulti(
  fieldName: string,
  allFields: Record<string, FieldMapping>,
  doc: PackedDoc,
  allowedVaccines?: string[],
): Resolved {
  const mapping = allFields[fieldName]

  // Multi-case aggregates (description, quantity, declaration transponders, …)
  // take precedence before we dispatch by field name.
  const agg = resolveMultiTransform(mapping?.transform, doc)
  if (agg !== null) return agg

  // 필드가 직접 지정한 동물 슬롯 — 행 이름 규칙이 없는 폼(태국 R.1/1)용.
  // 그 슬롯에 동물이 없으면(1마리짜리 문서의 두 번째 칸) 빈 칸으로 둔다.
  // 단일 케이스 경로(fillPdfCore 의 soloDoc)는 animalSlots 가 [0] 뿐이라, 슬롯 1 이상은
  // 자동으로 빈 칸이 된다 — 같은 동물이 좌·우에 두 번 찍히지 않는다.
  if (mapping?.animalSlot != null) {
    const slotCaseIdx = doc.animalSlots[mapping.animalSlot]
    if (slotCaseIdx === undefined) return ''
    const slotCase = doc.cases[slotCaseIdx]
    if (!slotCase) return ''
    return resolveField(mapping, slotCase, (slotCase.data ?? {}) as Record<string, unknown>, allowedVaccines)
  }

  const parsed = parseRowField(fieldName)
  if (!parsed) {
    // Shared species-only boxes must use an animal of that species, including
    // mixed cat/dog shipments whose first animal happens to be a cat.
    const primary = (mapping?.speciesOnly && doc.cases.find(c => String(c.data?.species ?? '').toLowerCase() === mapping.speciesOnly)) || doc.cases[0]
    return resolveField(mapping, primary, (primary.data ?? {}) as Record<string, unknown>, allowedVaccines)
  }

  let targetCaseIdx: number | undefined
  let newIdx: number | null = null
  if (parsed.kind === 'animal') {
    targetCaseIdx = doc.animalSlots[parsed.rowIdx]
  } else if (parsed.kind === 'vacc') {
    const slot = doc.vaccSlots[parsed.rowIdx]
    if (slot) { targetCaseIdx = slot.caseIdx; newIdx = slot.doseIdx }
  } else {
    targetCaseIdx = doc.parasiteSlots[parsed.rowIdx]
    if (targetCaseIdx !== undefined) newIdx = 0  // most recent parasite dose per animal
  }

  if (targetCaseIdx === undefined) return ''

  const templateName = fieldName.replace(/_row\d+_/, '_row1_')
  const templateMapping = allFields[templateName]
  if (!templateMapping) return ''

  const finalMapping: FieldMapping = newIdx != null
    ? { ...templateMapping, transform: rewriteTransformIndex(templateMapping.transform, newIdx) }
    : templateMapping

  const target = doc.cases[targetCaseIdx]
  return resolveField(finalMapping, target, (target.data ?? {}) as Record<string, unknown>, allowedVaccines)
}

type FlagStrikeGroup = { when: string[]; lines: { page: number; x1: number; y1: number; x2: number; y2: number }[] }

/** 조건 묶음 취소선(FormMapping.strikeFlags) — 단일·다중 발급 공통. */
function drawFlagStrikes(pdf: PDFDocument, form: FormMapping, cases: CaseRow[]): void {
  if (!form.strikeFlags) return
  const legacy = form.strikeFlags === 'nz-legacy'
  const groups = (legacy ? nzLegacyStrikes[form.template as keyof typeof nzLegacyStrikes] : nz26Strikes) as FlagStrikeGroup[]
  const flags = legacy
    ? new Set(['always', ...(cases.some(c => String(c.data?.species ?? '').toLowerCase() === 'dog') ? ['dog'] : []), ...(cases.length > 0 && cases.every(c => String(c.data?.species ?? '').toLowerCase() === 'cat') ? ['cat'] : [])])
    : nz26StrikeFlags(cases)
  const pages = pdf.getPages()
  for (const g of groups) {
    if (!g.when.every((f) => flags.has(f))) continue
    for (const l of g.lines) {
      const page = pages[l.page]
      if (!page) continue
      page.drawLine({ start: { x: l.x1, y: l.y1 }, end: { x: l.x2, y: l.y2 }, thickness: 0.7, color: rgb(0, 0, 0) })
    }
  }
}

export async function fillPdfMulti(
  formKey: string,
  cases: CaseRow[],
  options?: { includeVet?: boolean },
): Promise<FillResult[]> {
  if (cases.length === 0) return [{ ok: false, error: '대상 동물이 없습니다' }]
  const lookups = await getOrgVaccineLookups()
  // 본병원/타병원 약품 규칙:
  //  - 본병원(other_hospital !== true): 입력값 있으면 사용, 없으면 카탈로그(지정 약품) 폴백.
  //  - 타병원(other_hospital === true): 입력값만, 카탈로그 폴백 X.
  // NZ cat defaults apply only to otherwise unspecified parasite products;
  // applyRecOverrides still preserves each record's explicit/outside-hospital values.
  return runWithOrgLookups(lookups, async () => {
    let docs: PackedDoc[]
    try { docs = packCases(formKey, cases.map(c => ({ ...c, data: nzCatParasiteDefaults(c.destination, c.data ?? {}) }))) }
    catch (e) { return [{ ok: false, error: (e as Error).message }] }

    const results: FillResult[] = []
    for (let i = 0; i < docs.length; i++) {
      const r = await fillOnePackedDoc(formKey, docs[i], docs.length > 1 ? i + 1 : 0, options)
      results.push(r)
    }
    return results
  })
}

async function fillOnePackedDoc(
  formKey: string,
  doc: PackedDoc,
  partNumber: number,
  options?: { includeVet?: boolean },
): Promise<FillResult> {
  const form = MAPS[formKey]
  if (!form) return { ok: false, error: `Unknown form: ${formKey}` }

  let templateBytes: Buffer
  try { templateBytes = await loadTemplate(form.template) }
  catch { return { ok: false, error: `템플릿을 찾을 수 없습니다: ${form.template}` } }

  const pdf = await PDFDocument.load(templateBytes)
  pdf.registerFontkit(fontkit)
  const fontBytes = await loadFontBytes()
  const customFont = await pdf.embedFont(fontBytes, { subset: PDF_SUBSET_FONT })

  const pdfForm = pdf.getForm()

  // Anchor only at the start so trailing content (예: ", 14:30" 시간 병기) 가 보존된다.
  const toDmy = (s: string): string => s.replace(/^(\d{4})[-/](\d{2})[-/](\d{2})/, '$3/$2/$1')
  const toMdy = (s: string): string =>
    s.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/, (_, y, m, d) => `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}/${y}`)
  const toSlashYmd2 = (s: string): string =>
    s.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/, (_, y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`)
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const toDmmmY = (s: string): string =>
    s.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/, (_, y, m, d) => `${String(d).padStart(2, '0')}/${MONTHS_SHORT[Number(m) - 1] ?? m}/${y}`)
  // vaccine_combined may join multiple dates with " / ". Apply the format to
  // each part so combined expiry/booster fields render in the form's date style.
  const eachPart = (fn: (s: string) => string) => (s: string) =>
    s.includes(' / ') ? s.split(' / ').map(fn).join(' / ') : fn(s)
  const reformatDate = form.dateFormat === 'dmy'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toDmy)(s) : s)
    : form.dateFormat === 'mdy_slash'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toMdy)(s) : s)
    : form.dateFormat === 'ymd_slash'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toSlashYmd2)(s) : s)
    : form.dateFormat === 'dmmmy'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toDmmmY)(s) : s)
    : (s: unknown): unknown => s

  const noVetMulti = options?.includeVet === false
  for (const [fieldName, mapping] of Object.entries(form.fields)) {
    const gated = noVetMulti && isVetGatedField(fieldName, mapping)
    const value = gated ? '' : reformatDate(resolveFieldMulti(fieldName, form.fields, doc))
    let field
    try { field = pdfForm.getField(fieldName) } catch { continue }
    if (field instanceof PDFRadioGroup) {
      if (typeof value === 'string' && value) {
        try { field.select(value) } catch { /* option not found */ }
      }
    } else if (field instanceof PDFCheckBox) {
      if (value === true) field.check()
      else field.uncheck()
    } else if (field instanceof PDFDropdown) {
      if (typeof value === 'string' && value) {
        try { field.select(value) } catch { /* option not found */ }
      } else {
        // 빈 값으로 두면 flatten 시 dropdown ▼ 아이콘이 셀에 그대로 박힌다 (예: NZ
        // Row 2~5 의 Sex/Neutered 컬럼). 옵션 중 whitespace placeholder 가 있으면 그걸
        // 선택해 visually 빈 셀로 만든다. 없으면 빈 문자열 select 시도.
        try {
          const opts = field.getOptions()
          const placeholder = opts.find(o => !o.trim())
          if (placeholder != null) field.select(placeholder)
          else field.select('')
        } catch { /* ignore */ }
      }
    } else if (field instanceof PDFTextField) {
      let text = typeof value === 'string' ? value : ''
      // Fall back to mapping.default when a transform returned empty.
      // This lets us set `"default": "N/A"` on row/slot fields that should
      // show "N/A" whenever the underlying data is missing (e.g. optional
      // test rows, skipped vaccine doses).
      // gated 필드는 default 폴백도 건너뜀.
      if (!text && mapping.default && !gated) text = mapping.default
      text = sanitizeForFont(text)
      // Always setText (even to '') so any template default text is cleared.
      field.setText(text)
      if (mapping.align) {
        field.setAlignment(
          mapping.align === 'center' ? TextAlignment.Center
          : mapping.align === 'right' ? TextAlignment.Right
          : TextAlignment.Left,
        )
      }
    }
  }

  await applyFontFixes(pdf, pdfForm, customFont)

  // Static text overlays — applied in multi-case path too.
  if (form.textOverlays?.length) {
    const pages = pdf.getPages()
    for (const t of form.textOverlays) {
      const page = pages[t.page ?? 0]
      if (!page) continue
      page.drawText(sanitizeForFont(t.text), { x: t.x, y: t.y, size: t.size ?? 10, font: customFont })
    }
  }

  drawFlagStrikes(pdf, form, doc.cases)

  // 평탄화 — solo 경로와 동일.
  if (form.flatten) {
    forceRegenerateButtonAppearances(pdfForm)
    sanitizeMalformedWidgets(pdf, pdfForm)
    pdfForm.flatten()
    removeDanglingAnnots(pdf)
  }

  const bytes = await fixupSubsetFontSfnt(await pdf.save())
  const base64 = Buffer.from(bytes).toString('base64')
  const petNames = doc.cases
    .map(c => (c.pet_name_en || c.pet_name || 'pet').replace(/[^\w가-힣]/g, '_'))
    .join('_')
  const partSuffix = partNumber > 0 ? `_part${partNumber}` : ''
  const filename = form.filename.replace('{pet_name}', `${petNames}${partSuffix}`)
  return { ok: true, pdf: base64, filename }
}

/**
 * Flatten 직전 호출 — AP 엔트리는 있는데 N(Normal Appearance)이 누락되거나
 * 잘못된 타입인 위젯에 빈 XObject Form 외관을 강제로 채워넣는다.
 *
 * Why: 일부 템플릿(예: AQS_279 의 "Signature of Primary Owner" 서명 필드)은
 * AP dict 만 있고 N 키가 비어 있다. pdfForm.flatten() 은 모든 widget 의
 * normal appearance ref 를 요구하므로 이런 위젯에서 즉시 throw:
 *   - "Unexpected N type: undefined" (PDFAnnotation.getNormalAppearance)
 *   - "Failed to extract appearance ref" (PDFForm.findWidgetAppearanceRef — N 이
 *     ref 가 아닌 dict 일 때)
 *
 * AP 자체를 지우거나 빈 dict 를 넣어도 ensureAP/findWidgetAppearanceRef 가
 * 다시 throw 하므로, 위젯 rect 크기의 빈 Form XObject 스트림을 등록해
 * AP/N 에 그 ref 를 박아넣는다. 시각적으로는 빈 칸이라 템플릿 인쇄 그대로.
 */
function sanitizeMalformedWidgets(pdf: PDFDocument, pdfForm: import('pdf-lib').PDFForm): void {
  for (const field of pdfForm.getFields()) {
    for (const widget of field.acroField.getWidgets()) {
      const dict = widget.dict
      const AP = dict.lookupMaybe(PDFName.of('AP'), PDFDict)
      if (!AP) continue
      const N = AP.get(PDFName.of('N'))
      if (N instanceof PDFRef || N instanceof PDFDict) continue
      const rect = widget.getRectangle()
      const xobj = pdf.context.obj({
        Type: 'XObject',
        Subtype: 'Form',
        FormType: 1,
        BBox: [0, 0, rect.width, rect.height],
        Resources: pdf.context.obj({}),
      }) as PDFDict
      const stream = PDFRawStream.of(xobj, new Uint8Array(0))
      AP.set(PDFName.of('N'), pdf.context.register(stream))
    }
  }
}

/**
 * Flatten 직후 호출 — pdfForm.flatten() 은 위젯 외관은 페이지에 구워넣지만
 * 페이지 /Annots 배열에는 삭제된 위젯 객체를 가리키는 죽은 참조를 남긴다.
 *
 * Why: Chrome PDFium 은 죽은 참조를 무시하지만 Adobe Acrobat 의 인쇄 경로는
 * /Annots 를 순회하다 해소 불가 참조에서 실패 → "문서를 인쇄할 수 없습니다".
 * 화면 표시는 양쪽 다 정상이라 인쇄에서만 터진다.
 */
function removeDanglingAnnots(pdf: PDFDocument): void {
  for (const page of pdf.getPages()) {
    const annots = page.node.lookup(PDFName.of('Annots'))
    if (!(annots instanceof PDFArray)) continue
    const kept = PDFArray.withContext(pdf.context)
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i)
      const resolved = ref instanceof PDFRef ? pdf.context.lookup(ref) : ref
      if (resolved instanceof PDFDict) kept.push(ref)
    }
    if (kept.size() === annots.size()) continue
    if (kept.size() === 0) page.node.delete(PDFName.of('Annots'))
    else page.node.set(PDFName.of('Annots'), kept)
  }
}

/**
 * 발급 직후 호출 — pdf-lib/fontkit 서브셋이 임베드한 폰트의 sfnt 버전 태그를
 * 표준 0x00010000 으로 교정하고 누락된 /Length1 을 보강한다.
 *
 * Why: @pdf-lib/fontkit 서브셋 결과는 원본이 0x00010000 이어도 Apple/Mac 방식
 * 'true'(0x74727565) 태그로 출력되고 FontFile2 스트림에 규격 필수 항목
 * /Length1 도 누락한다. Chrome PDFium 은 너그럽게 받아 화면·인쇄 모두
 * 정상이지만 Adobe Acrobat 의 Windows 인쇄 경로는 0x00010000 만 인정 →
 * "문서를 인쇄할 수 없습니다" 로 발급 PDF 가 인쇄 불가가 된다.
 * 'true' 와 0x00010000 은 동일 TrueType 포맷, 4바이트 매직만 다르므로
 * 교체는 무손실이다. 'true' 시그니처가 없으면(서브셋 미사용 등) 원본 그대로 반환.
 */
async function fixupSubsetFontSfnt(bytes: Uint8Array): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes)
  let patched = 0
  for (const [, obj] of pdf.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict)) continue
    if (obj.get(PDFName.of('Type'))?.toString() !== '/FontDescriptor') continue
    const ffRef = obj.get(PDFName.of('FontFile2'))
    if (!ffRef) continue
    const stream = pdf.context.lookup(ffRef)
    if (!(stream instanceof PDFRawStream)) continue
    let raw: Buffer
    try { raw = zlib.inflateSync(Buffer.from(stream.contents)) }
    catch { continue }
    if (raw.length < 4 || raw.readUInt32BE(0) !== 0x74727565) continue
    raw.writeUInt32BE(0x00010000, 0)
    const recompressed = zlib.deflateSync(raw)
    ;(stream as { contents: Uint8Array }).contents = new Uint8Array(recompressed)
    stream.dict.set(PDFName.of('Length'), PDFNumber.of(recompressed.length))
    stream.dict.set(PDFName.of('Length1'), PDFNumber.of(raw.length))
    patched++
  }
  if (!patched) return bytes
  return pdf.save()
}

/**
 * Flatten 직전 호출 — 체크박스 on-state appearance 를 "체크마크만" 그리는
 * 커스텀 provider 로 강제 재생성한다.
 *
 * Why: Acrobat 으로 만든 폼 템플릿의 /Yes_xxxx 외관은 종종 빈 사각형 외곽선만
 * 담고 있다. flatten 은 그 외관을 페이지에 굳히므로 체크 표시가 사라진다.
 * (예: AU.pdf /Yes_gepv = "0 0 224 15 re s" 한 줄)
 *
 * pdf-lib 기본 provider 를 그대로 쓰면 체크마크는 그려지지만 박스 외곽선까지
 * 함께 그려서, 템플릿에 인쇄된 박스와 겹쳐 두 줄로 보인다. 따라서 외곽선 없이
 * 체크마크만 그리는 provider 를 사용한다.
 *
 * Off state: 빈 외관 (템플릿의 인쇄 박스만 보이도록).
 */
function forceRegenerateButtonAppearances(pdfForm: import('pdf-lib').PDFForm): void {
  const black = rgb(0, 0, 0)
  for (const field of pdfForm.getFields()) {
    if (!(field instanceof PDFCheckBox)) continue
    try {
      field.updateAppearances((_cb, widget) => {
        const rect = widget.getRectangle()
        // 회전된 checkbox 는 사용 폼에 없음 — 단순 좌표계 (origin = widget 좌하단).
        const size = Math.min(rect.width, rect.height)
        const onMark = [
          pushGraphicsState(),
          ...drawCheckMark({
            x: rect.width / 2,
            y: rect.height / 2,
            size: size / 2,
            thickness: 1.5,
            color: black,
          }),
          popGraphicsState(),
        ]
        const empty = [pushGraphicsState(), popGraphicsState()]
        return {
          normal: { on: onMark, off: empty },
          down:   { on: onMark, off: empty },
        }
      })
    } catch { /* keep template appearance on failure */ }
  }
  // 라디오 그룹은 일단 손대지 않음 — 현 사용 form 에 라디오 케이스 없고,
  // 라디오는 widget 별 onValue 가 다양해 별도 처리가 필요함.
}

/**
 * `measure` 가 `availW` 안에 들어가도록 글씨 크기를 줄인다(하한 5pt). 이미 들어가면
 * 그대로 — 절대 키우지 않는다(호출부의 size 가 상한).
 */
function shrinkToWidth(
  measure: string,
  size: number,
  availW: number,
  font: import('pdf-lib').PDFFont,
): number {
  if (!measure) return size
  const w = font.widthOfTextAtSize(measure, size)
  if (w <= availW) return size
  // 0.98: 폰트 메트릭 추정 오차 여유. 0.5pt 단위로 내림.
  return Math.max(5, Math.min(size, Math.floor(size * (availW / w) * 0.98 * 2) / 2))
}

/** Shared font/appearance post-processing extracted so both single and multi paths use it.
 *  `touchedFieldNames` limits DA/appearance regeneration to the listed fields — used by
 *  Invoice where template carries pre-filled content that must keep its original look. */
async function applyFontFixes(
  pdf: PDFDocument,
  pdfForm: import('pdf-lib').PDFForm,
  customFont: import('pdf-lib').PDFFont,
  touchedFieldNames?: Set<string>,
): Promise<void> {
  const fontName = 'NanumGothic'
  const fontRef = (customFont as unknown as { ref: import('pdf-lib').PDFRef }).ref
  const acroFormDict = pdf.catalog.lookup(PDFName.of('AcroForm'), PDFDict)
  let dr = acroFormDict.lookup(PDFName.of('DR')) as PDFDict | undefined
  if (!(dr instanceof PDFDict)) {
    dr = pdf.context.obj({}) as PDFDict
    acroFormDict.set(PDFName.of('DR'), dr)
  }
  let drFonts = dr.lookup(PDFName.of('Font')) as PDFDict | undefined
  if (!(drFonts instanceof PDFDict)) {
    drFonts = pdf.context.obj({}) as PDFDict
    dr.set(PDFName.of('Font'), drFonts)
  }
  drFonts.set(PDFName.of(fontName), fontRef)

  for (const field of pdfForm.getFields()) {
    if (!(field instanceof PDFTextField)) continue
    if (touchedFieldNames && !touchedFieldNames.has(field.getName())) continue
    const tf = field
    const text = tf.getText() ?? ''
    // FormAC/FormRE의 한 줄 기관명 칸에서는 APQA 정식 명칭이 오른쪽에서 잘린다.
    // 기존 두 줄 사이의 여백을 활용하고, 실제 글줄 높이와 내부 여백까지 확보한다.
    const wrappedApqaName = text === LAB_INFO.apqa_seoul.name
      && (tf.getName() === 'titer1_lab_name' || tf.getName() === 'titer_lab_name_1')
    if (wrappedApqaName) {
      tf.enableMultiline()
      for (const widget of tf.acroField.getWidgets()) {
        const rect = widget.getRectangle()
        if (rect.height < 16) widget.setRectangle({ ...rect, y: rect.y - 2, height: 16 })
      }
    }
    // preserveTemplateText 모드: 템플릿 DA에 명시된 폰트 크기(>0)를 상한으로 사용.
    // 멀티라인은 폭 기반 wrap 시뮬레이션으로 실제 visual line 수를 반영해 줄여야
    // 마지막 줄이 잘리지 않음 (예: Invoice SHIPPER 블록 — 주소가 길어 wrap 되면 4 logical
    // lines 가 6+ visual lines 로 늘어나서, 단순 height/lines 공식은 과대 추정함).
    let size: number | null = null
    if (touchedFieldNames) {
      const existingDa = field.acroField.dict.get(PDFName.of('DA'))
      const daStr = existingDa instanceof PDFString ? existingDa.asString() : ''
      const m = daStr.match(/\s(\d+(?:\.\d+)?)\s+Tf/)
      const daSize = m ? parseFloat(m[1]) : 0
      if (daSize > 0) {
        size = daSize
        if (tf.isMultiline()) {
          const rect = tf.acroField.getWidgets()[0]?.getRectangle()
          if (rect) {
            // padding 8: 위·아래 여유. leading 1.4: pdf-lib 실제 렌더 leading 에 근접해야
            // 마지막 줄이 셀 밑으로 밀려나지 않음. safety 0.94: width 추정 오차 + 폰트
            // ascent/descent 차 보정.
            const availW = Math.max(1, rect.width - 4)
            const availH = Math.max(1, rect.height - 8)
            const logical = text.split('\n')
            let s = daSize
            for (let i = 0; i < 12; i++) {
              let totalLines = 0
              for (const ln of logical) {
                const w = customFont.widthOfTextAtSize(ln || ' ', s)
                totalLines += Math.max(1, Math.ceil(w / availW))
              }
              const needed = totalLines * s * 1.4
              if (needed <= availH) break
              s *= (availH / needed) * 0.94
            }
            size = Math.max(5, Math.min(daSize, Math.floor(s * 2) / 2))
            // 줄바꿈 불가 토큰(공백 없는 덩어리) 폭 맞춤 — 높이는 남는데 토큰 하나가
            // 칸보다 넓으면 wrap 이 그 안을 못 쪼개 글자가 잘리거나 숫자가 두 줄로
            // 쪼개진다 (Invoice HS 코드 '3002.12.00.6' 이 60pt 칸에서 끝자리 잘리던
            // 케이스 — 2026-08-11). 높이 기준 결과보다 더 줄여야 할 때만 줄인다.
            const longestToken = text.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '')
            size = shrinkToWidth(longestToken, size, availW, customFont)
          }
        } else {
          // 단일 라인: wrap 이 없어 폭을 넘으면 그냥 잘려 나간다 — 전체 문자열이 기준.
          const rect = tf.acroField.getWidgets()[0]?.getRectangle()
          if (rect && text) {
            size = shrinkToWidth(text, size, Math.max(1, rect.width - 4), customFont)
          }
        }
      }
    }
    if (size === null) size = computeMaxFontSize(tf, text, customFont)
    if (wrappedApqaName) size = Math.min(size, 5)
    const da = PDFString.of(`/${fontName} ${size} Tf 0 g`)
    field.acroField.dict.set(PDFName.of('DA'), da)
    for (const w of field.acroField.getWidgets()) {
      w.dict.set(PDFName.of('DA'), da)
    }
  }
  if (touchedFieldNames) {
    // 개별 필드만 다시 그림 — 미리 기입된 필드는 템플릿 원본 그대로 유지.
    for (const name of touchedFieldNames) {
      try {
        const field = pdfForm.getField(name)
        if (field instanceof PDFTextField) {
          field.updateAppearances(customFont)
        }
      } catch { /* missing field — skip */ }
    }
  } else {
    pdfForm.updateFieldAppearances(customFont)
  }

  if (PDF_NEED_APPEARANCES === 'false') {
    acroFormDict.set(PDFName.of('NeedAppearances'), PDFBool.False)
  } else if (PDF_NEED_APPEARANCES === 'true') {
    // Let Acrobat regenerate APs using its own fonts so Korean typing works.
    acroFormDict.set(PDFName.of('NeedAppearances'), PDFBool.True)
  }
  // 'unset' → leave the key as-is from the template.
}

export type FillOptions = {
  includeSignature?: boolean
  /**
   * 수의사/병원 정보 및 발급일/작성일 노출 여부. 기본 true.
   * false 면 vet:* transform, vet_visit_date source, today_ymd_slash 등
   * 발급일 계열 필드 + 필드명이 `vet_` / `hospital_` 접두 / `issue_date` 인
   * 필드를 모두 빈 값으로 출력 (mapping.default 도 무시).
   */
  includeVet?: boolean
  allowedVaccines?: string[]
  /** 추가 필드 (예: Invoice/ESD의 tube_count). caseRow.data 에 병합되어 source 로 읽힘. */
  extras?: Record<string, unknown>
  /**
   * 증명서에 기재할 광견병 접종 인덱스 (rabies_dates sortedAsc 기준).
   * 미지정 시 모든 광견병 접종이 기존 로직대로 처리됨 (별지25호/EX 외 form 포함).
   * 지정 시:
   *  - 선택분 중 최근 N개(N = RABIES_SLOT_CAP[formKey])는 dedicated 광견병
   *    슬롯에 빠른 순(오래된 → 최근)으로 채움.
   *  - 선택분 중 더 오래된 나머지는 "기타 예방접종" 칸 앞쪽에 최근 순(desc)으로 prepend.
   *  - 미선택분은 증명서에 기재되지 않음.
   *  - 빈 배열을 넘기면 광견병 칸 전부 공란.
   */
  rabiesIndices?: number[]
  /**
   * 호주 서류(AU 계열) RNATT 칸에 쓸 광견병 항체검사 — 채혈일 오름차순(날짜 있는 기록) 인덱스.
   * 지정 시 rabies_titer_records 를 선택분으로 좁혀, 채혈일·검체 도착일·결과가 같은 검사(들)에서 나온다.
   * 2건 이상 고르면 RNATT 칸에 " / " 로 병기된다(titer_*_sel transform).
   */
  titerIndices?: number[]
}

/**
 * "수의사 체크 해제" 시 비우는 필드 판별. 다음 조건 중 하나라도 해당하면 true.
 *  - 필드명 접두 `vet_` / `hospital_` (예: vet_name, vet_license_number, hospital_address1)
 *  - 필드명 `issue_date`
 *  - transform 이 `vet:*` (회사·병원·면허·연락처)
 *  - source 가 `vet_visit_date` (모든 증명서의 발급일·서명일·내원일 — date_part/date_or_today 변형 포함)
 *  - source=null + transform 이 today 계열 (`today_ymd_slash`/`today_day`/`today_month`/
 *    `today_be_year`/`today_part:*`) — OVD/CH §6/VHC §IV 등 vet_visit_date 예외로 오늘날짜
 *    를 쓰는 발급·서명일.
 */
function isVetGatedField(fieldName: string, mapping: FieldMapping): boolean {
  if (fieldName.startsWith('vet_')) return true
  if (fieldName.startsWith('hospital_')) return true
  if (fieldName === 'issue_date') return true
  const t = mapping.transform
  if (typeof t === 'string' && t.startsWith('vet:')) return true
  if (mapping.source === 'vet_visit_date') return true
  if (mapping.source === null && typeof t === 'string') {
    if (t === 'today_ymd_slash' || t === 'today_day' || t === 'today_month' || t === 'today_be_year') return true
    if (t.startsWith('today_part:')) return true
  }
  return false
}

export async function fillPdf(formKey: string, caseRow: CaseRow, options?: FillOptions): Promise<FillResult> {
  const lookups = await getOrgVaccineLookups()
  // 본병원/타병원 약품 규칙은 applyRecOverrides 가 record 별로 처리 — 별도 전처리 불필요.
  return runWithOrgLookups(lookups, () => fillPdfCore(formKey, caseRow, options))
}

async function fillPdfCore(formKey: string, caseRow: CaseRow, options?: FillOptions): Promise<FillResult> {
  const form = MAPS[formKey]
  if (!form) return { ok: false, error: `Unknown form: ${formKey}` }
  if (formKey === 'IN' && caseRow.data?.species !== 'dog') {
    return { ok: false, error: 'Annexure 1.1.1은 반려견 전용 서식입니다.' }
  }

  let templateBytes: Buffer
  try {
    templateBytes = await loadTemplate(form.template)
  } catch {
    return { ok: false, error: `템플릿을 찾을 수 없습니다: ${form.template}` }
  }

  const pdf = await PDFDocument.load(templateBytes)
  pdf.registerFontkit(fontkit)
  const fontBytes = await loadFontBytes()
  const customFont = await pdf.embedFont(fontBytes, { subset: PDF_SUBSET_FONT })

  const pdfForm = pdf.getForm()
  const data = nzCatParasiteDefaults(caseRow.destination, { ...(caseRow.data ?? {}), ...(options?.extras ?? {}) })

  if (formKey === 'TW' && data.tw_permit_rabies_date) {
    const date = String(data.tw_permit_rabies_date).trim()
    if (date && !sortedDescRecords(data.rabies_dates).some(r => r.date === date)) {
      return { ok: false, error: '수입허가서 광견병 접종일과 일치하는 접종 기록이 없습니다. 접종 기록을 확인해 주세요.' }
    }
  }

  // 광견병 선택 처리 — rabiesIndices 가 주어지면 sortedAsc 기준 그 인덱스에
  // 해당하는 접종만 증명서에 기재 (미선택분은 드롭).
  //   - 선택분 중 최근 N개 (N = RABIES_SLOT_CAP[formKey]) → rabies_dates
  //     (asc 유지 = 빠른 순으로 dedicated rabies1/2/3 슬롯에 채움)
  //   - 선택분 중 그 이전 (더 오래된) → rabies_overflow, desc(최근 순)로
  //     buildVaccineSequenceUnified 가 "기타 예방접종" 칸에 prepend
  //   - 미선택분 → 증명서에 나오지 않음
  if (options?.rabiesIndices) {
    const allAsc = sortedAscRecords(data.rabies_dates)
    const idxSet = new Set(options.rabiesIndices)
    const selectedAsc = allAsc.filter((_, i) => idxSet.has(i))
    const cap = RABIES_SLOT_CAP[formKey] ?? selectedAsc.length
    const cutoff = Math.max(0, selectedAsc.length - cap)
    const dedicatedAsc = selectedAsc.slice(cutoff)
    const olderAsc = selectedAsc.slice(0, cutoff)
    data.rabies_dates = dedicatedAsc
    data.rabies_overflow = olderAsc.slice().reverse()
  }

  // 호주 서류 RNATT 검사 선택 — titerIndices(채혈일 오름차순, titer_date_asc 와 같은 공간)의
  // 기록만 남겨, 채혈일·검체 도착일·결과 칸이 모두 같은 검사(들)에서 나오게 한다.
  // 2건 이상이면 칸마다 " / " 로 병기 (titer_*_sel).
  const titerPicked = Array.isArray(options?.titerIndices) && options.titerIndices.length > 0
  if (titerPicked) {
    const asc = sortedTiters(data.rabies_titer_records).slice().reverse()
    const idxSet = new Set(options!.titerIndices!)
    const picked = asc.filter((_, i) => idxSet.has(i))
    if (picked.length > 0) data.rabies_titer_records = picked
  }

  // The solo resolver reads caseRow.data: pass the prepared copy for printing
  // defaults, extras and selected records without mutating the stored case.
  const caseRowWithExtras: CaseRow = { ...caseRow, data }

  // Date reformatter for form-level dateFormat override (e.g. Annex III uses dd/mm/yyyy).
  // Converts a stand-alone YYYY-MM-DD or YYYY/MM/DD token to dd/mm/yyyy.
  // Anchor only at start — trailing 시간 병기 (", 14:30") 보존.
  const toDmy = (s: string): string =>
    s.replace(/^(\d{4})[-/](\d{2})[-/](\d{2})/, '$3/$2/$1')
  const toMdy_1 = (s: string): string =>
    s.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/, (_, y, m, d) => `${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}/${y}`)
  const toSlashYmd = (s: string): string =>
    s.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/, (_, y, m, d) => `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`)
  const toDashYmd = (s: string): string =>
    s.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/, (_, y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
  const MONTHS_SHORT_1 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const toDmmmY_1 = (s: string): string =>
    s.replace(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/, (_, y, m, d) => `${String(d).padStart(2, '0')}/${MONTHS_SHORT_1[Number(m) - 1] ?? m}/${y}`)
  // vaccine_combined 은 여러 날짜를 " / " 로 join 한다. 각 조각에 형식 변환을
  // 적용해야 결합 유효기간 필드도 양식 날짜 스타일로 렌더된다 (fillOnePackedDoc 와 동일).
  const eachPart = (fn: (s: string) => string) => (s: string) =>
    s.includes(' / ') ? s.split(' / ').map(fn).join(' / ') : fn(s)
  const reformatDate = form.dateFormat === 'dmy'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toDmy)(s) : s)
    : form.dateFormat === 'mdy_slash'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toMdy_1)(s) : s)
    : form.dateFormat === 'ymd_slash'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toSlashYmd)(s) : s)
    : form.dateFormat === 'ymd_dash'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toDashYmd)(s) : s)
    : form.dateFormat === 'dmmmy'
    ? (s: unknown): unknown => (typeof s === 'string' ? eachPart(toDmmmY_1)(s) : s)
    : (s: unknown): unknown => s

  // Route single-case fills through the same multi-case resolver so
  // aggregate transforms (multi:species_en, multi:count, multi:microchip[n])
  // and row-based resolution stay consistent with fillPdfMulti.
  const soloDoc: PackedDoc = {
    cases: [caseRowWithExtras],
    vaccSlots: [],
    animalSlots: [0],
    parasiteSlots: [0],
  }
  // Populate vacc slots so vacc_rowN_* fields still fill for single-animal docs.
  const doses = Math.max(1, rabiesDoseCount(caseRowWithExtras))
  for (let d = 0; d < doses; d++) soloDoc.vaccSlots.push({ caseIdx: 0, doseIdx: d })

  const missing: string[] = []
  const empty: string[] = []
  const filled: Record<string, string | boolean> = {}
  const touchedFields = new Set<string>()
  const noVet = options?.includeVet === false
  for (const [fieldName, mapping] of Object.entries(form.fields)) {
    const gated = noVet && isVetGatedField(fieldName, mapping)
    const value = gated
      ? ''
      : reformatDate(resolveFieldMulti(fieldName, form.fields, soloDoc, options?.allowedVaccines))
    if (value === '' || value === false) empty.push(fieldName)
    else filled[fieldName] = typeof value === 'string' && value.length > 40 ? value.slice(0, 40) + '…' : value as string | boolean
    let field
    try {
      field = pdfForm.getField(fieldName)
    } catch {
      missing.push(fieldName)
      continue
    }
    if (field instanceof PDFRadioGroup) {
      if (typeof value === 'string' && value) {
        try { field.select(value) } catch { /* option not found */ }
        touchedFields.add(fieldName)
      }
    } else if (field instanceof PDFCheckBox) {
      if (value === true) field.check()
      else field.uncheck()
      touchedFields.add(fieldName)
    } else if (field instanceof PDFDropdown) {
      if (typeof value === 'string' && value) {
        try { field.select(value) } catch { /* option not found */ }
        touchedFields.add(fieldName)
      }
    } else if (field instanceof PDFTextField) {
      let text = typeof value === 'string' ? value : ''
      // Fall back to mapping.default when a transform returned empty.
      // Used for N/A placeholders on row/slot fields that shouldn't be blank.
      // gated 필드는 default 폴백도 건너뜀 (수의사 정보 미노출이 의도).
      if (!text && mapping.default && !gated) text = mapping.default
      // preserveTemplateText: 매핑돼있지만 값이 빈 필드는 템플릿 값 유지.
      // gated 인 경우는 템플릿 텍스트도 지워야 하므로 예외적으로 빈 값을 setText.
      if (form.preserveTemplateText && !text && !gated) continue
      text = sanitizeForFont(text)
      field.setText(text)
      touchedFields.add(fieldName)
      if (mapping.align) {
        field.setAlignment(
          mapping.align === 'center' ? TextAlignment.Center
          : mapping.align === 'right' ? TextAlignment.Right
          : TextAlignment.Left,
        )
      }
    }
  }

  const phLongFields = formKey === 'PH_Form1' ? collectPhForm1LongFields(pdfForm, customFont) : []
  await applyFontFixes(pdf, pdfForm, customFont, form.preserveTemplateText ? touchedFields : undefined)

  if (options?.includeSignature && form.signatures?.length) {
    const pages = pdf.getPages()
    for (const sig of form.signatures) {
      try {
        const imgBytes = await loadSignatureImage(sig.image)
        const img = sig.image.toLowerCase().endsWith('.jpg') || sig.image.toLowerCase().endsWith('.jpeg')
          ? await pdf.embedJpg(imgBytes)
          : await pdf.embedPng(imgBytes)
        const page = pages[sig.page ?? 0]
        if (!page) continue
        page.drawImage(img, { x: sig.x, y: sig.y, width: sig.w, height: sig.h })
      } catch (e) {
        console.warn(`[${formKey}] signature overlay failed:`, (e as Error).message)
      }
    }
  }

  // Static text overlays — unconditional (not gated by includeSignature).
  // Used for cells that are not form fields but must always carry a fixed
  // value (e.g. AU Babesia row always "N/A" for Korea-origin dogs).
  if (form.textOverlays?.length) {
    const pages = pdf.getPages()
    for (const t of form.textOverlays) {
      const page = pages[t.page ?? 0]
      if (!page) continue
      page.drawText(sanitizeForFont(t.text), { x: t.x, y: t.y, size: t.size ?? 10, font: customFont })
    }
  }

  // Static line overlays — strike out printed template text (e.g. TK Means of
  // Transport: strike every mode except aircraft). Drawn on page content so it
  // survives flatten.
  if (form.lineOverlays?.length) {
    const pages = pdf.getPages()
    for (const l of form.lineOverlays) {
      const page = pages[l.page ?? 0]
      if (!page) continue
      page.drawLine({
        start: { x: l.x1, y: l.y1 },
        end: { x: l.x2, y: l.y2 },
        thickness: l.thickness ?? 0.8,
        color: rgb(0, 0, 0),
      })
    }
  }

  // Conditional ellipse overlays — circle the option matching a data value.
  // e.g. SGP "Sex (please circle):" — draw a ring around Male / Neutered Male /
  // Female / Neutered female depending on the case's sex. Drawn on page content
  // so it survives flatten.
  if (form.markOverlays?.length) {
    const pages = pdf.getPages()
    for (const mk of form.markOverlays) {
      const raw = readSource(mk.source, caseRow, data)
      const key = String(raw ?? '').toLowerCase()
      const spec = mk.cases[key]
      if (!spec) continue
      const page = pages[mk.page ?? 0]
      if (!page) continue
      page.drawEllipse({
        x: spec.cx,
        y: spec.cy,
        xScale: spec.rx,
        yScale: spec.ry,
        borderColor: rgb(0, 0, 0),
        borderWidth: mk.borderWidth ?? 1.2,
      })
    }
  }

  // Conditional line overlays — strike the option that does not apply.
  // e.g. SGP "the dog/cat (delete as appropriate)": species 에 맞춰 반대쪽 단어에
  // 취소선. 페이지 컨텐트에 그리므로 flatten 후에도 남는다.
  if (form.conditionalLines?.length) {
    const pages = pdf.getPages()
    for (const cl of form.conditionalLines) {
      const raw = readSource(cl.source, caseRow, data)
      const lines = cl.cases[String(raw ?? '').toLowerCase()]
      if (!lines?.length) continue
      for (const l of lines) {
        const page = pages[l.page ?? cl.page ?? 0]
        if (!page) continue
        page.drawLine({
          start: { x: l.x1, y: l.y1 },
          end: { x: l.x2, y: l.y2 },
          thickness: cl.thickness ?? 1,
          color: rgb(0, 0, 0),
        })
      }
    }
  }

  drawFlagStrikes(pdf, form, [caseRowWithExtras])

  if (missing.length) console.warn(`[${formKey}] missing PDF fields:`, missing)

  // 평탄화 — 폼 필드를 페이지 컨텐트로 굳혀 발급 후 편집·위변조 차단.
  // 적용 form 은 pdf-field-mappings.json 의 form 별 "flatten": true 로 결정.
  // 전체 무력화하려면 이 if 블록만 비활성화. 개별 form 만 끄려면 JSON 에서
  // 해당 키 제거.
  if (formKey === 'PH_Form1') appendPhForm1Continuation(pdf, data, caseRow, customFont, !noVet, phLongFields)
  if (form.flatten) {
    forceRegenerateButtonAppearances(pdfForm)
    sanitizeMalformedWidgets(pdf, pdfForm)
    pdfForm.flatten()
    removeDanglingAnnots(pdf)
  }

  const bytes = await fixupSubsetFontSfnt(await pdf.save())
  const base64 = Buffer.from(bytes).toString('base64')
  const petName = (caseRow.pet_name_en || caseRow.pet_name || 'pet').replace(/[^\w가-힣]/g, '_')
  const filename = form.filename.replace('{pet_name}', petName)

  return { ok: true, pdf: base64, filename }
}
