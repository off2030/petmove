'use client'


import { COAT_COLOR_HEX as COLOR_HEX } from '@petmove/screens/lib/coat-colors'
import { useState, useEffect, useRef } from 'react'
import { useRouter } from '@petmove/screens/lib/nav'
import { APP_BASE, withBase } from '@petmove/screens/lib/route-base'
import { cn } from '@petmove/ui'
import { DateTextField } from '@petmove/ui'
import { applyCase } from '@petmove/screens/lib/actions/apply-case'
import { clearApplyDraft, saveApplyDraft } from '@petmove/screens/lib/actions/apply-draft'
import { BottomSheet } from '@petmove/screens/components/fields/bottom-sheet'
import destsData from '@petmove/domain/data/destinations.json'
import { isOneWayOnlyDestination, formatKoreanPhone, phoneDigits, phoneInputError, KOREAN_PHONE_MAX_DIGITS } from '@petmove/domain'
import { APP_DESTINATIONS_SORTED } from '@petmove/screens/lib/app-destinations'
import breedsData from '@petmove/domain/data/breeds.json'
import colorsData from '@petmove/domain/data/colors.json'

function capitalize(s: string) {
  return s.split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
}

interface Dest { ko: string; en: string; staffOnly?: boolean }
const DESTS = destsData as Dest[]
// 전체 국가 가나다순 (펫무브워크 성격의 조직 공개폼용). 지원 국가만 쓰는 직영 앱은 APP_DESTINATIONS_SORTED.
//   staffOnly(예: '뉴질랜드(구)' — 구 규정 케이스 전용 한시 목적지)는 보호자가 고르는 신청서에서 뺀다.
const DESTS_SORTED: Dest[] = DESTS.filter(d => !d.staffOnly).sort((a, b) => a.ko.localeCompare(b.ko, 'ko'))
interface Breed { ko: string; en: string; type: string; alias?: string[] }
const BREEDS = breedsData as Breed[]
interface Color { ko: string; en: string; alias?: string[] }
const COLORS = colorsData as Color[]

// 이메일 형식 — portal 의 다른 이메일 입력(내 정보 > 보호자 정보)과 같은 기준.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// Cloudflare Turnstile site key (공개 신청폼 봇 차단). 미설정 시 위젯 미표시 + 서버 검증도 스킵.
const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

type Lang = 'ko' | 'en'

const messages = {
  ko: {
    eyebrow: 'PetMove · Registration',
    title: '펫무브 등록 신청서',
    sec1: '어디로 가시나요?',
    destination: '여행지',
    required: '필수',
    destPlaceholder: '예: 일본 · Japan',
    noResults: '검색 결과 없음',
    tripType: '왕복 · 편도',
    tripRound: '왕복',
    tripOneWay: '편도',
    sec2: '보호자 정보',
    // 펫무브 앱 전용 — 마지막 단계이자 선택 입력임을 알려준다.
    sec2OptionalLead: "검역을 위해 필요한 정보입니다. 지금 입력하거나 나중에 '내 정보' 탭에서 넣을 수 있어요.",
    skipOwner: '건너뛰고 시작하기',
    name: '이름',
    namePlaceholder: '예: 홍길동',
    nameEn: '영문 이름',
    nameEnHint: '여권과 동일하게',
    lastNameEnPlaceholder: '성 · Hong',
    firstNameEnPlaceholder: '이름 · Gildong',
    enOnlyWarning: '영문만 입력 가능합니다',
    phone: '전화번호',
    phonePlaceholder: '010-1234-5678',
    addressKr: '주소',
    addressSearch: '주소 검색',
    addressClickToSearch: '클릭하여 검색',
    addressDetail: '상세주소 · 동/호수 등',
    email: '이메일',
    emailPlaceholder: 'example@email.com',
    emailHint: '앱 연결에 사용',
    sec3: '동반 마리수',
    petCount: '마리수',
    petInfo: '반려동물 정보',
    petInfoN: (n: number) => `반려동물 · ${n}`,
    petAdd: '반려동물 추가',
    petRemove: '삭제',
    petName: '이름',
    petNamePlaceholder: '예: 마루',
    petNameEn: '영문 이름',
    petNameEnPlaceholder: '예: Maru',
    birthDate: '생년월일',
    species: '종',
    speciesDog: '강아지',
    speciesCat: '고양이',
    speciesOther: '기타',
    breed: '품종',
    breedPlaceholder: '품종 검색 · 말티즈 / Maltese',
    breedSelectSpeciesFirst: '종을 먼저 선택하세요',
    color: '모색',
    colorHint: '가장 비슷한 색상을 최대 3개까지 선택',
    sex: '성별',
    sexSpayedFemale: '중성화 암컷',
    sexNeuteredMale: '중성화 수컷',
    sexFemale: '암컷',
    sexMale: '수컷',
    weight: '몸무게',
    weightHint: 'kg',
    weightPlaceholder: '예: 5.2',
    optional: 'Optional',
    optionalHint: '아시는 부분만 작성하세요',
    microchip: '마이크로칩 번호',
    microchipHint: '15자리',
    microchipDate: '마이크로칩 삽입일',
    rabiesDate: '최근 광견병 접종일',
    rabiesHint: '최근 1년 이내',
    submitting: '제출 중…',
    submit: '정보 등록',
    submitFooter: '등록하신 정보는 서류 발급에 사용됩니다',
    next: '다음',
    back: '이전',
    optionalStepTitle: '추가 정보 (선택)',
    addressModalTitle: '주소 검색',
    fillRequest: '작성 요청',
    phoneFormatError: '전화번호 형식을 확인해주세요. (010-1234-5678 · 02-123-4567 · 0507-1400-4069, 해외는 +81-90-1234-5678)',
    emailFormatError: '이메일 형식을 확인해주세요. (example@email.com)',
    microchipFormatErrorPrefixSingle: '',
    microchipFormatErrorPrefixN: (n: number) => `반려동물 ${n}: `,
    microchipFormatError: '15자리 숫자를 입력하세요.',
    topLabels: {
      destination: '여행지',
      customerName: '이름',
      customerNameEn: '영문 이름',
      phone: '전화번호',
      addressKr: '주소',
      email: '이메일',
    } as Record<string, string>,
    petLabels: {
      petName: '이름',
      petNameEn: '영문 이름',
      birthDate: '생년월일',
      species: '종',
      breed: '품종',
      colors: '모색',
      sex: '성별',
      weight: '몸무게',
    } as Record<string, string>,
    petPrefixSingle: '반려동물 ',
    petPrefixN: (n: number) => `반려동물 ${n} `,
    summarize(parts: string[]): string {
      if (parts.length === 0) return ''
      const last = parts[parts.length - 1].slice(-1)
      const code = last.charCodeAt(0)
      const hasJongseong = code >= 0xAC00 && code <= 0xD7A3 && (code - 0xAC00) % 28 !== 0
      const particle = hasJongseong ? '을' : '를'
      return `${parts.join(', ')}${particle} 입력하세요.`
    },
  },
  en: {
    eyebrow: 'PetMove · Registration',
    title: 'PETMOVE Application Form',
    sec1: 'Where are you going?',
    destination: 'Destination',
    required: 'Required',
    destPlaceholder: 'e.g. Japan',
    noResults: 'No results',
    tripType: 'Round-trip · One-way',
    tripRound: 'Round-trip',
    tripOneWay: 'One-way',
    sec2: 'Owner Information',
    sec2OptionalLead: 'Needed for quarantine. If you prefer not to enter it now, you can add it later in My Info.',
    skipOwner: 'Skip and start',
    name: 'Name',
    namePlaceholder: 'e.g. 홍길동',
    nameEn: 'English Name',
    nameEnHint: 'as on passport',
    lastNameEnPlaceholder: 'Last · Hong',
    firstNameEnPlaceholder: 'First · Gildong',
    enOnlyWarning: 'English only',
    phone: 'Phone',
    phonePlaceholder: '010-1234-5678',
    addressKr: 'Korean Address',
    addressSearch: 'Search address',
    addressClickToSearch: 'Click to search',
    addressDetail: 'Detail · unit / floor',
    email: 'Email',
    emailPlaceholder: 'example@email.com',
    emailHint: 'Used to link the app',
    sec3: 'Number of Pets',
    petCount: 'Pets',
    petInfo: 'Pet Information',
    petInfoN: (n: number) => `Pet · ${n}`,
    petAdd: 'Add a pet',
    petRemove: 'Remove',
    petName: 'Name',
    petNamePlaceholder: 'e.g. 마루',
    petNameEn: 'English Name',
    petNameEnPlaceholder: 'e.g. Maru',
    birthDate: 'Date of Birth',
    species: 'Species',
    speciesDog: 'Dog',
    speciesCat: 'Cat',
    speciesOther: 'Other',
    breed: 'Breed',
    breedPlaceholder: 'Search breed · Maltese',
    breedSelectSpeciesFirst: 'Select species first',
    color: 'Color',
    colorHint: 'Up to 3 closest colors',
    sex: 'Sex',
    sexSpayedFemale: 'Spayed female',
    sexNeuteredMale: 'Neutered male',
    sexFemale: 'Female',
    sexMale: 'Male',
    weight: 'Weight',
    weightHint: 'kg',
    weightPlaceholder: 'e.g. 5.2',
    optional: 'Optional',
    optionalHint: 'Fill in what you know',
    microchip: 'Microchip number',
    microchipHint: '15 digits',
    microchipDate: 'Microchip implant date',
    rabiesDate: 'Latest rabies vaccination',
    rabiesHint: 'within 1 year',
    submitting: 'Submitting…',
    submit: 'Submit',
    submitFooter: 'Your information will be used to prepare documents',
    next: 'Next',
    back: 'Back',
    optionalStepTitle: 'Additional (optional)',
    addressModalTitle: 'Address search',
    fillRequest: 'Required',
    phoneFormatError: 'Check the phone number format (010-1234-5678, 02-123-4567, or +81-90-1234-5678 for overseas).',
    emailFormatError: 'Check the email format (example@email.com).',
    microchipFormatErrorPrefixSingle: '',
    microchipFormatErrorPrefixN: (n: number) => `Pet ${n}: `,
    microchipFormatError: 'Microchip number must be 15 digits.',
    topLabels: {
      destination: 'Destination',
      customerName: 'Korean Name',
      customerNameEn: 'English Name',
      phone: 'Phone',
      addressKr: 'Korean Address',
      email: 'Email',
    } as Record<string, string>,
    petLabels: {
      petName: 'Name',
      petNameEn: 'English Name',
      birthDate: 'Date of Birth',
      species: 'Species',
      breed: 'Breed',
      colors: 'Color',
      sex: 'Sex',
      weight: 'Weight',
    } as Record<string, string>,
    petPrefixSingle: 'Pet ',
    petPrefixN: (n: number) => `Pet ${n} `,
    summarize(parts: string[]): string {
      if (parts.length === 0) return ''
      return `Please fill in: ${parts.join(', ')}.`
    },
  },
} satisfies Record<Lang, unknown>

type Messages = (typeof messages)[Lang]

function speciesOptions(m: Messages) {
  return [
    { value: 'dog', label: m.speciesDog },
    { value: 'cat', label: m.speciesCat },
  ]
}

function sexOptions(m: Messages) {
  return [
    { value: 'spayed_female', label: m.sexSpayedFemale },
    { value: 'neutered_male', label: m.sexNeuteredMale },
    { value: 'female', label: m.sexFemale },
    { value: 'male', label: m.sexMale },
  ]
}


interface PetForm {
  petName: string
  petNameEn: string
  birthDate: string
  species: string
  breed: string
  breedEn: string
  breedQuery: string
  selectedColors: string[]
  sex: string
  weight: string
  microchip: string
  microchipDate: string
  rabiesDate: string
}

function emptyPet(): PetForm {
  return { petName: '', petNameEn: '', birthDate: '', species: '', breed: '', breedEn: '', breedQuery: '', selectedColors: [], sex: '', weight: '', microchip: '', microchipDate: '', rabiesDate: '' }
}

const pageShellClass =
  'min-h-screen bg-white text-[#212124]'
const pageInnerClass =
  'mx-auto w-full max-w-[680px] px-6 py-12 sm:px-8 lg:px-10'
const sectionCardClass = 'rounded-xl bg-[#F7F7F8] p-lg'
const sectionTitleClass =
  'font-display text-[15px] font-medium uppercase tracking-[0.4px] text-[#212124]'
// Field row: vertical container with top divider between rows (first row has no top border)
const fieldRowClass = 'py-4 border-t border-[rgba(33,33,36,0.1)] first:border-t-0 first:pt-1'
// Header row: label left, REQ badge + hint on right
const fieldHeaderClass = 'flex items-baseline justify-between gap-3 mb-2'
const labelClass =
  'font-display text-[15px] text-[#212124]'
// Right meta (REQ + hint) — stacked horizontally, right-aligned
const fieldMetaClass = 'flex items-baseline gap-2 shrink-0'
// Optional hint text on the right of header
const hintRightClass =
  'font-display text-[12px] text-[#97979C]'
// Borderless input — no box, relies on row divider
const placeholderClass =
  'placeholder:font-normal placeholder:text-[14px] placeholder:text-[#97979C]/70'
const inputClass =
  `w-full h-10 bg-transparent px-0 font-display font-semibold text-[17px] leading-tight text-[#212124] ${placeholderClass} focus:outline-none transition-colors`
const inputEnClass =
  `w-full h-10 bg-transparent px-0 font-display text-[17px] text-[#212124] ${placeholderClass} focus:outline-none transition-colors`
const numericInputClass =
  `w-full h-10 bg-transparent px-0 font-display text-[15px] tracking-[0.3px] tabular-nums text-[#212124] ${placeholderClass} focus:outline-none transition-colors`
// 강조 = 브랜드 하늘 파랑(#0BAEFF) — 선택 칩·진행 바·주 버튼 3곳만(과하지 않게, 2026-07-14).
const chipButtonActive =
  'border-[#0BAEFF] bg-[#0BAEFF] text-white'
const chipButtonInactive =
  'border-[rgba(33,33,36,0.14)] bg-white text-[#212124] hover:bg-[#F2F2F4]'
const destructiveBoxClass =
  'rounded-md border border-[#C26A4A]/30 bg-[#C26A4A]/10 px-md py-2.5 text-sm text-[#C26A4A]'
const primaryButtonClass = cn(
  'inline-flex items-center justify-center rounded-md font-medium transition-colors',
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#0BAEFF]/40',
  'disabled:pointer-events-none disabled:opacity-50 select-none',
  'w-full h-12 text-base tracking-[0.1px]',
  'bg-[#0BAEFF] text-white hover:bg-[#0999E5]',
)
const secondaryButtonClass = cn(
  'inline-flex items-center justify-center rounded-md font-medium transition-colors',
  'focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#212124]/30',
  'disabled:pointer-events-none disabled:opacity-50 select-none',
  'h-12 px-6 text-base tracking-[0.1px]',
  'border border-[rgba(33,33,36,0.16)] bg-white text-[#212124] hover:bg-[#F2F2F4]',
)

/**
 * 보호자 정보 prefill — 직영 '동물 추가' 시 기존 케이스에서 가져온 소유주 정보.
 * 있으면 소유주 입력 단계를 건너뛰고(이미 아는 정보) 목적지→동물→선택만 진행.
 */
export interface OwnerPrefill {
  customerName: string
  lastNameEn: string
  firstNameEn: string
  phone: string
  addressKr: string
  addressEn: string
  zipcode: string
  sido: string
  sigungu: string
}

/* ── Field Row helper — label(left) + REQ/hint(right) + input(below) ── */
function FieldRow({
  label,
  hint,
  children,
  className,
  fieldKey,
  missing = false,
  m,
}: {
  label: React.ReactNode
  /** 필수 항목 여부. 현재 신청 플로우에선 배지 미표시(검증은 missing 으로). */
  required?: boolean
  hint?: string
  children: React.ReactNode
  className?: string
  /** 누락 시 scroll 대상으로 쓰는 식별자. */
  fieldKey?: string
  /** true 면 "작성 요청" 배지 + 좌측 accent 표시. */
  missing?: boolean
  m: Messages
}) {
  return (
    <div
      className={cn(fieldRowClass, className, missing && 'relative pl-3 -ml-3 bg-[#212124]/10 rounded-sm')}
      data-field-key={fieldKey}
    >
      {missing && (
        <span aria-hidden className="absolute left-0 top-2 bottom-2 w-[3px] bg-[#212124] rounded" />
      )}
      <div className={fieldHeaderClass}>
        <span className={labelClass}>{label}</span>
        <span className={fieldMetaClass}>
          {hint && !missing && <span className={hintRightClass}>{hint}</span>}
          {missing && (
            <span className="font-display text-[12px] text-[#212124]">{m.fillRequest}</span>
          )}
        </span>
      </div>
      {children}
    </div>
  )
}

/* ── Search-sheet select (목적지·품종) — 탭하면 하단 시트: 검색창 상단 고정 + 목록 스크롤.
   모바일에서 키보드가 목록을 가리지 않음. 정보 탭 DestinationField 와 동일 패턴. ── */
function SearchSheetField({
  title, selected, items, query, onQuery, onPick, open, onOpen, onClose,
  placeholder, searchPlaceholder, noResults, disabled = false, disabledPlaceholder, lang,
}: {
  title: string
  selected: { ko: string; en: string } | null
  items: { ko: string; en: string }[]
  query: string
  onQuery: (v: string) => void
  onPick: (item: { ko: string; en: string }) => void
  open: boolean
  onOpen: () => void
  onClose: () => void
  placeholder: string
  searchPlaceholder: string
  noResults: string
  disabled?: boolean
  disabledPlaceholder?: string
  lang: Lang
}) {
  const triggerPrimary = selected ? (lang === 'en' ? (selected.en || selected.ko) : selected.ko) : ''
  const triggerSecondary = selected ? (lang === 'en' ? selected.ko : selected.en) : ''
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={onOpen}
        className={cn(
          'w-full h-10 flex items-center justify-between gap-2 text-left transition-opacity',
          disabled ? 'opacity-50' : 'hover:opacity-70',
        )}
      >
        {selected ? (
          <span className="min-w-0 flex items-baseline gap-2">
            <span className="font-display font-semibold text-[17px] leading-tight text-[#212124] truncate">{triggerPrimary}</span>
            {triggerSecondary && <span className="font-display text-[15px] text-[#97979C] truncate">{triggerSecondary}</span>}
          </span>
        ) : (
          <span className="font-display text-[17px] text-[#97979C]/70 truncate">
            {disabled ? (disabledPlaceholder ?? placeholder) : placeholder}
          </span>
        )}
        <svg aria-hidden viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px] shrink-0 text-[#97979C]">
          <path d="M8 10l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <BottomSheet open={open} onClose={onClose} title={title}>
        <input
          autoFocus
          type="text"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={searchPlaceholder}
          className="mb-2.5 w-full rounded-lg border border-[rgba(33,33,36,0.16)] bg-white px-3 py-2.5 text-[15px] text-[#212124] placeholder:text-[#97979C]/70 focus:outline-none focus:ring-1 focus:ring-[#212124]/40"
        />
        <div className="pm-noscroll flex flex-col gap-1 overflow-y-auto" style={{ height: '52vh' }}>
          {items.length === 0 ? (
            <p className="px-1 py-3 text-[13px] text-[#97979C]">{noResults}</p>
          ) : (
            items.map((it) => {
              const primary = lang === 'en' ? (it.en || it.ko) : it.ko
              const secondary = lang === 'en' ? it.ko : it.en
              const isSel = selected?.ko === it.ko
              return (
                <button
                  key={`${it.ko}|${it.en}`}
                  type="button"
                  onClick={() => onPick(it)}
                  className={cn(
                    'flex w-full items-baseline justify-between gap-2 rounded-md px-3 py-3 text-left transition-colors',
                    isSel ? 'bg-[#F2F2F4]' : 'hover:bg-[#F2F2F4]',
                  )}
                >
                  <span className="min-w-0 flex items-baseline gap-2">
                    <span className="text-[16px] text-[#212124] truncate">{primary}</span>
                    {secondary && <span className="text-[13px] text-[#97979C] truncate">{secondary}</span>}
                  </span>
                  {isSel && (
                    <svg aria-hidden viewBox="0 0 24 24" fill="none" className="h-4 w-4 shrink-0 text-[#212124]">
                      <path d="M5 13l4 4L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </button>
              )
            })
          )}
        </div>
      </BottomSheet>
    </>
  )
}

/* ── Color swatch (for 모색 chips) ── */
function ColorSwatch({ hex, selected }: { hex: string; selected?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block h-[14px] w-[14px] shrink-0 rounded-full ring-1',
        selected ? 'ring-white/40' : 'ring-black/15 dark:ring-white/20',
      )}
      style={{ backgroundColor: hex }}
    />
  )
}

/* ── Step progress — thin segmented bar + "n / total" ── */
function StepProgress({ step, total }: { step: number; total: number }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex flex-1 gap-1.5">
        {Array.from({ length: total }).map((_, i) => (
          <span
            key={i}
            className={cn(
              'h-1 flex-1 rounded-full transition-colors',
              i < step ? 'bg-[#0BAEFF]' : 'bg-[rgba(33,33,36,0.14)]',
            )}
          />
        ))}
      </div>
      <span className="shrink-0 font-display text-[11px] tracking-[1.3px] tabular-nums text-[#97979C]">
        {step} / {total}
      </span>
    </div>
  )
}

export function ApplyForm({
  orgId,
  orgName,
  isPublic,
  appDestinationsOnly = false,
  prefillOwner,
  prefillName,
  isAppleLogin = false,
  initialDraft = null,
  plan,
}: {
  plan?: { destination: string; species: 'dog' | 'cat'; depart: string; trip: 'one_way' | 'round' }
  orgId: string
  orgName: string
  isPublic: boolean
  /**
   * 목적지를 앱 지원 국가(APP_DESTINATIONS: 일본·태국·필리핀·EU 24개국)로 제한할지.
   * 직영 펫무브(B2C 앱 서비스)는 여정·가이드가 구성된 국가만 → true.
   * 펫무브워크 병원·업체 신청서(/apply/<slug>)는 전 목적지 취급 → false(기본).
   */
  appDestinationsOnly?: boolean
  /** 직영 '동물 추가' — 기존 보호자 정보. 있으면 소유주 단계 건너뜀. */
  prefillOwner?: OwnerPrefill | null
  /**
   * 로그인 계정 이름(소셜 provider 제공) — 소유주 케이스 prefill 이 없는 첫 신청에서
   * 이름 칸 초기값. Apple 로그인 후 이름 재입력을 강요하지 않기 위함(Guideline 4.0).
   * prefillOwner 가 있으면 소유주 단계를 건너뛰므로 이 값은 무시된다.
   */
  prefillName?: string | null
  /**
   * Apple 로그인 사용자 여부. true 면 온보딩(step 2)에서 영문 이름을 필수 검사에서 제외한다.
   * App Store Guideline 4.0(Sign in with Apple): Apple 로그인 직후 이름 재입력을 강요하지 말 것.
   * 영문 이름(여권 로마자 실명)은 Apple 이 제공할 수 없어 자동 채움이 불가 → 로그인 후
   * '내 정보 > 보호자 정보'에서 입력·수정 가능(서류 생성 시 반영). 다른 provider 는 기존대로 필수.
   */
  isAppleLogin?: boolean
  /**
   * 작성하다 만 내용(서버 임시 저장). 있으면 그 상태로 복원하고 안내 줄을 띄운다.
   * 로그인 직영 신청에만 쓰인다 — 공개 조직폼은 저장하지 않는다.
   */
  initialDraft?: { step: number; data: Record<string, unknown> } | null
}) {
  const router = useRouter()
  // 복원값 꺼내기 — 없거나 타입이 안 맞으면 기본값. 폼 필드가 바뀌어도 안전하게.
  const d = initialDraft?.data ?? null
  const dStr = (k: string, fallback = ''): string =>
    d && typeof d[k] === 'string' ? (d[k] as string) : fallback
  const [lang, setLang] = useState<Lang>('ko')
  const m = messages[lang]
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [missing, setMissing] = useState<Set<string>>(() => new Set())
  // honeypot — 사람에겐 숨김. 봇이 채우면 서버가 미접수로 응답.
  const [website, setWebsite] = useState('')
  // Cloudflare Turnstile token (공개 폼 + site key 설정 시만; 위젯 콜백에서 갱신).
  const [turnstileToken, setTurnstileToken] = useState('')
  const [verificationAttempt, setVerificationAttempt] = useState(0)
  const turnstileRef = useRef<HTMLDivElement>(null)
  // 보호자 정보가 prefill 되면 소유주(step 2) 를 건너뛴 흐름.
  // 펫무브앱(직영·로그인)은 추가 정보(마이크로칩·광견병 등 선택 입력)를 등록 시 받지 않는다 —
  // 목적지→(소유주)→반려동물 필수 정보까지만. 추가 정보는 등록 후 앱에서 입력.
  // 조직 공개폼(isPublic — 병원·업체 신청서, 예: /apply/lvmc)은 마지막에 추가 정보(step 4)를
  // 선택 입력으로 더 받는다. (펫무브워크와 분리)
  const skipOwner = !!prefillOwner
  /**
   * 펫무브 앱(직영) 순서 = 목적지 → 반려동물 → **보호자(건너뛰기 가능)** (2026-08-06).
   *
   * 보호자 정보(이름·영문성명·전화·주소)는 전부 서류를 만들 때 필요한 값이지 일정을
   * 그리는 데 필요한 값이 아니다. 그런데 앞에 두는 바람에, 아무것도 보여주기 전에
   * 13칸을 요구하는 꼴이었다(직접 등록 3개월에 3건). 뒤로 보내고 선택으로 바꾼다 —
   * 지금 쓸 사람은 여기서 끝내고, 아닌 사람은 건너뛰고 일정부터 본다.
   * 건너뛴 정보는 '내 정보 > 보호자'와 서류 단계에서 받는다.
   *
   * skipOwner(동물 추가 — 기존 보호자) 는 이미 아는 정보라 그 단계 자체가 없다.
   * 펫무브워크 병원·업체 신청서(/apply/<slug>)는 접수 창구라 종전대로 앞에서 전부 받는다.
   */
  const visibleSteps = isPublic ? [1, 2, 3, 4] : skipOwner ? [1, 3] : [1, 3, 2]
  const [rawStep, setStep] = useState(() =>
    initialDraft && visibleSteps.includes(initialDraft.step) ? initialDraft.step : 1,
  )
  /**
   * 단계 목록에 없는 값이 남아 있으면 첫 단계로 되돌린다.
   * 그냥 두면 `step === 2` 화면이 뜨는데 진행 표시는 '1 / 2' 라고 하는 어긋남이 생긴다
   * (indexOf 가 -1 이라 위치가 0 으로 계산됨). 임시저장 복원·조건 변화 등으로 실제 발생.
   */
  const step = visibleSteps.includes(rawStep) ? rawStep : visibleSteps[0]
  // 복원했음을 알리는 줄 — 사용자가 '처음부터'를 누르면 감춘다.
  const [restored, setRestored] = useState(!!initialDraft)
  /** 펫무브 앱의 보호자 단계 = 마지막 + 선택(건너뛰기 가능). */
  const ownerOptional = !isPublic && !skipOwner
  const stepPos = Math.max(0, visibleSteps.indexOf(step))
  const isFirstStep = stepPos === 0
  const isLastStep = stepPos === visibleSteps.length - 1
  const [submitted, setSubmitted] = useState(false)  // 공개(조직별) 폼 제출 후 '접수 완료' 화면
  // 마지막 단계 도착 시각 — 단계 전환 직후의 모바일 ghost click/더블탭으로 인한 자동 제출 방지.
  const lastAdvanceRef = useRef(0)

  // Form state — 임시 저장이 있으면 그 값이 prefill 보다 우선(사용자가 직접 쓴 값이므로).
  const [destination, setDestination] = useState(dStr('destination', plan?.destination ?? ''))
  const [destQuery, setDestQuery] = useState('')
  const [destSheetOpen, setDestSheetOpen] = useState(false)
  const [tripType, setTripType] = useState<'round' | 'one_way'>(
    dStr('tripType', plan?.trip) === 'one_way' ? 'one_way' : 'round',
  )
  const [customerName, setCustomerName] = useState(
    dStr('customerName', prefillOwner?.customerName ?? prefillName ?? ''),
  )
  const [customerLastNameEn, setCustomerLastNameEn] = useState(
    dStr('customerLastNameEn', prefillOwner?.lastNameEn ?? ''),
  )
  const [customerFirstNameEn, setCustomerFirstNameEn] = useState(
    dStr('customerFirstNameEn', prefillOwner?.firstNameEn ?? ''),
  )
  const [phone, setPhone] = useState(dStr('phone', prefillOwner?.phone ?? ''))
  const [email, setEmail] = useState('')  // 공개(조직별) 폼만 — 직영은 계정 이메일 사용
  // prefill 의 address_kr 은 이미 상세주소 합본 — addressDetail 은 비우고 그대로 제출.
  const [addressKr, setAddressKr] = useState(dStr('addressKr', prefillOwner?.addressKr ?? ''))
  const [addressDetail, setAddressDetail] = useState(dStr('addressDetail'))
  const [addressEn, setAddressEn] = useState(dStr('addressEn', prefillOwner?.addressEn ?? ''))
  const [addressZipcode, setAddressZipcode] = useState(dStr('addressZipcode', prefillOwner?.zipcode ?? ''))
  const [addressSido, setAddressSido] = useState(dStr('addressSido', prefillOwner?.sido ?? ''))
  const [addressSigungu, setAddressSigungu] = useState(dStr('addressSigungu', prefillOwner?.sigungu ?? ''))

  /**
   * 선택 단계인데 사용자가 아직 아무것도 안 넣은 상태 — 제출 버튼이 '건너뛰고 시작'으로 바뀐다.
   * 이름(customerName)은 로그인 계정에서 자동으로 채워지므로 판정에서 뺀다. 그걸 세면
   * 손도 안 댔는데 버튼이 '정보 등록'으로 떠서, 건너뛸 수 있다는 걸 알 수 없다.
   */
  const ownerSkipping =
    ownerOptional &&
    !customerLastNameEn.trim() &&
    !customerFirstNameEn.trim() &&
    !phone.trim() &&
    !addressKr.trim()

  // Daum Postcode
  const [scriptLoaded, setScriptLoaded] = useState(false)
  const [showAddrModal, setShowAddrModal] = useState(false)
  const addrModalRef = useRef<HTMLDivElement>(null)
  const addrDetailRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (typeof window !== 'undefined' && window.daum?.Postcode) {
      setScriptLoaded(true)
      return
    }
    const script = document.createElement('script')
    script.src = '//t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js'
    script.async = true
    script.onload = () => setScriptLoaded(true)
    document.head.appendChild(script)
  }, [])

  useEffect(() => {
    if (!showAddrModal) return
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') setShowAddrModal(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showAddrModal])

  // Cloudflare Turnstile — 공개(조직별) 폼 + site key 설정 시에만 로드·렌더.
  // appearance:'interaction-only' = 평상시 투명(고객에겐 안 보임), 봇 의심 시에만 챌린지 표시.
  // 마지막 단계 진입 시 실행, 떠나면 제거(뒤로갔다 다시 와도 재실행). 키 미설정/직영은 no-op.
  useEffect(() => {
    if (!isPublic || !TURNSTILE_SITE_KEY || !isLastStep) return
    interface TurnstileGlobal {
      render(el: HTMLElement, opts: {
        sitekey: string
        appearance?: 'always' | 'execute' | 'interaction-only'
        callback?: (token: string) => void
        'expired-callback'?: () => void
        'error-callback'?: () => void
      }): string | undefined
      remove(widgetId: string): void
    }
    type WindowWithTurnstile = Window & { turnstile?: TurnstileGlobal }
    const w = window as WindowWithTurnstile
    let widgetId: string | undefined
    function render() {
      if (!w.turnstile || !turnstileRef.current) return false
      widgetId = w.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY!,
        // 투명 모드 — 정상 고객에겐 위젯이 안 뜨고 백그라운드 검증만. 수상할 때만 챌린지 노출.
        appearance: 'interaction-only',
        callback: (token) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      })
      return true
    }
    if (!render()) {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile"]',
      )
      if (existing) {
        existing.addEventListener('load', render, { once: true })
      } else {
        const script = document.createElement('script')
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'
        script.async = true
        script.defer = true
        script.onload = render
        document.head.appendChild(script)
      }
    }
    return () => {
      if (widgetId && w.turnstile?.remove) {
        try { w.turnstile.remove(widgetId) } catch { /* 이미 제거됨 */ }
      }
      setTurnstileToken('')
    }
  }, [isPublic, isLastStep, verificationAttempt])

  function handleAddrSearch() {
    if (!scriptLoaded || !window.daum?.Postcode) return
    setShowAddrModal(true)
    setTimeout(() => {
      if (!addrModalRef.current) return
      new window.daum.Postcode({
        width: '100%',
        height: '100%',
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        oncomplete(data: any) {
          setAddressKr(data.roadAddress)
          setAddressDetail('')
          setAddressEn(data.roadAddressEnglish)
          setAddressZipcode(data.zonecode)
          setAddressSido(data.sido)
          setAddressSigungu(data.sigungu)
          setShowAddrModal(false)
          setTimeout(() => addrDetailRef.current?.focus(), 100)
        },
      }).embed(addrModalRef.current)
    }, 100)
  }
  const [pets, setPets] = useState<PetForm[]>(() => {
    const saved = d?.pets
    if (Array.isArray(saved) && saved.length > 0) {
      // 저장분에 없는 필드는 빈 폼 값으로 메운다(폼 필드가 늘어난 뒤 복원해도 안전).
      return saved.map((p) => ({ ...emptyPet(), ...(p as Partial<PetForm>) }))
    }
    return [{ ...emptyPet(), species: plan?.species ?? '' }]
  })
  const MAX_PETS = 5

  function updatePet(idx: number, field: keyof PetForm, value: PetForm[keyof PetForm]) {
    setPets(prev => prev.map((p, i) => i === idx ? { ...p, [field]: value } : p))
  }

  function addPet() {
    setPets(prev => (prev.length >= MAX_PETS ? prev : [...prev, emptyPet()]))
  }
  function removePet(idx: number) {
    setPets(prev => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)))
  }
  const [enWarnings, setEnWarnings] = useState<Record<string, string | null>>({})
  const composingRef = useRef(false)

  /* ── 작성 중 임시 저장 ────────────────────────────────────────────────
   * 3~4단계짜리 폼이라 중간에 나가면 전부 날아갔다. 1.5초 멈출 때마다 서버에
   * 저장해 두고, 다시 들어오면 이어서 쓰게 한다.
   * 로그인 직영 신청만 — 공개 조직폼(미로그인)은 저장할 주인이 없다.
   * 저장 실패는 무시한다(보조 기능이 신청을 막으면 안 된다).
   */
  const draftEnabled = !isPublic
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 아무것도 안 쓴 빈 폼까지 저장하면 '시도했다'는 신호가 오염된다 → 첫 입력 후부터.
  const draftTouched = useRef(false)
  // 단순히 데모에서 양식을 열어 본 것만으로 앱의 임시저장을 변경하지 않는다.
  const edited = useRef(false)
  const [depart, setDepart] = useState(dStr('plannedDeparture', plan?.depart ?? ''))

  useEffect(() => {
    if (!draftEnabled || submitted || (APP_BASE && !edited.current)) return
    const hasInput =
      destination.trim() !== '' ||
      customerName.trim() !== '' ||
      phone.trim() !== '' ||
      pets.some((p) => p.petName.trim() !== '' || p.petNameEn.trim() !== '')
    if (!hasInput && !draftTouched.current) return
    draftTouched.current = true

    if (draftTimer.current) clearTimeout(draftTimer.current)
    draftTimer.current = setTimeout(() => {
      void saveApplyDraft({
        orgId,
        step,
        data: {
          destination,
          ...(APP_BASE ? { plannedDeparture: depart } : {}),
          tripType,
          customerName,
          customerLastNameEn,
          customerFirstNameEn,
          phone,
          addressKr,
          addressDetail,
          addressEn,
          addressZipcode,
          addressSido,
          addressSigungu,
          pets,
        },
      })
    }, 1500)
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current)
    }
  }, [
    draftEnabled, submitted, orgId, step, destination, depart, tripType, customerName,
    customerLastNameEn, customerFirstNameEn, phone, addressKr, addressDetail,
    addressEn, addressZipcode, addressSido, addressSigungu, pets,
  ])

  /** '처음부터 다시' — 저장분을 지우고 폼을 새로 연다. */
  async function discardDraft() {
    if (draftTimer.current) clearTimeout(draftTimer.current)
    draftTouched.current = false
    if (APP_BASE) {
      if (!window.confirm('앱과 웹에서 작성하던 임시 저장을 지우고 새로 시작할까요?')) return
      const result = await clearApplyDraft()
      if (!result.ok) { setError('임시 저장을 지우지 못했어요. 다시 시도해 주세요.'); return }
      window.location.reload()
      return
    }
    void clearApplyDraft()
    setRestored(false)
    router.refresh()
  }

  function showEnWarning(field: string, msg: string) {
    setEnWarnings(prev => ({ ...prev, [field]: msg }))
    setTimeout(() => setEnWarnings(prev => ({ ...prev, [field]: null })), 2000)
  }

  function handleEnInput(
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (v: string) => void,
    field: string,
  ) {
    if (composingRef.current) { setter(e.target.value); return }
    const raw = e.target.value
    const hasKorean = /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(raw)
    const filtered = raw.replace(/[ㄱ-ㅎㅏ-ㅣ가-힣]/g, '').replace(/\b[a-z]/g, c => c.toUpperCase())
    setter(filtered)
    if (hasKorean) showEnWarning(field, m.enOnlyWarning)
  }

  function handleEnCompositionEnd(
    e: React.CompositionEvent<HTMLInputElement>,
    setter: (v: string) => void,
    field: string,
  ) {
    composingRef.current = false
    const raw = (e.target as HTMLInputElement).value
    const hasKorean = /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(raw)
    const filtered = raw.replace(/[ㄱ-ㅎㅏ-ㅣ가-힣]/g, '').replace(/\b[a-z]/g, c => c.toUpperCase())
    setter(filtered)
    if (hasKorean) showEnWarning(field, m.enOnlyWarning)
  }
  function getFilteredBreeds(pet: PetForm) {
    return BREEDS.filter(b => {
      if (pet.species && b.type !== pet.species) return false
      if (!pet.breedQuery.trim()) return true
      const q = pet.breedQuery.toLowerCase()
      return b.ko.includes(q) || b.en.toLowerCase().includes(q) || b.alias?.some(a => a.toLowerCase().includes(q))
    })
  }

  // 목적지 선택지: 직영 펫무브(B2C 앱)는 여정·가이드가 구성된 국가(APP_DESTINATIONS) 한정,
  // 펫무브워크 병원·업체 신청서는 전체 국가(DESTS). appDestinationsOnly 로 분기.
  const destSource = appDestinationsOnly ? APP_DESTINATIONS_SORTED : DESTS_SORTED
  const filteredDests = destSource.filter(d => {
    if (!destQuery.trim()) return true
    const q = destQuery.toLowerCase()
    return d.ko.includes(q) || d.en.toLowerCase().includes(q)
  })

  // 단계별 누락 수집 — step 에 해당하는 필드만 검사.
  function collectMissing(s: number): { miss: Set<string>; formatError: string | null } {
    const miss = new Set<string>()
    let formatError: string | null = null
    if (s === 1) {
      if (!destination) miss.add('destination')
    } else if (s === 2) {
      // 펫무브 앱은 보호자 단계가 마지막이고 선택이다 — 빈칸은 통과시키고,
      // 적은 값의 형식만 본다(잘못된 전화번호가 서류로 흘러가지 않게).
      if (ownerOptional) {
        // 형식은 domain/phone.ts 단일 출처 — 0507 안심번호·02 유선·국제번호도 통과.
        if (phone.trim() && phoneInputError(phone)) {
          formatError = m.phoneFormatError
          miss.add('phone')
        }
        return { miss, formatError }
      }
      if (!customerName.trim()) miss.add('customerName')
      // Apple 로그인은 영문 이름을 필수로 강요하지 않는다(App Store Guideline 4.0).
      // 비워도 다음 단계 진행 가능 → 로그인 후 '내 정보 > 보호자 정보'에서 입력.
      if (!isAppleLogin && (!customerLastNameEn.trim() || !customerFirstNameEn.trim())) miss.add('customerNameEn')
      if (!phone.trim()) miss.add('phone')
      if (!addressKr.trim()) miss.add('addressKr')
      // 조직 공개폼은 계정이 없다 — 이메일이 비면 나중에 보호자가 가입해도
      //   케이스가 자동으로 연결되지 않는다(트리거 매칭키가 data.email). 그래서 필수.
      if (isPublic && !email.trim()) miss.add('email')
      if (!miss.has('phone') && phoneInputError(phone)) {
        formatError = m.phoneFormatError
        miss.add('phone')
      }
      if (isPublic && !miss.has('email') && !EMAIL_RE.test(email.trim())) {
        formatError = formatError ? `${formatError} ${m.emailFormatError}` : m.emailFormatError
        miss.add('email')
      }
    } else if (s === 3) {
      for (let i = 0; i < pets.length; i++) {
        const p = pets[i]
        if (!p.petName.trim()) miss.add(`pet${i}.petName`)
        if (!p.petNameEn.trim()) miss.add(`pet${i}.petNameEn`)
        if (!p.birthDate) miss.add(`pet${i}.birthDate`)
        if (!p.species) miss.add(`pet${i}.species`)
        if (!p.breed.trim()) miss.add(`pet${i}.breed`)
        if (p.selectedColors.length === 0) miss.add(`pet${i}.colors`)
        if (!p.sex) miss.add(`pet${i}.sex`)
        if (!p.weight.trim()) miss.add(`pet${i}.weight`)
      }
    } else if (s === 4) {
      // 추가 정보(선택) — 마이크로칩 번호는 입력했다면 15자리여야 함. 나머지는 자유 입력.
      for (let i = 0; i < pets.length; i++) {
        const p = pets[i]
        if (p.microchip && p.microchip.length !== 15) {
          const prefix = pets.length > 1 ? m.microchipFormatErrorPrefixN(i + 1) : m.microchipFormatErrorPrefixSingle
          formatError = `${prefix}${m.microchipFormatError}`
          break
        }
      }
    }
    return { miss, formatError }
  }

  function buildErrorMessage(miss: Set<string>, formatError: string | null): string {
    const topMissing: string[] = []
    const petMissing = new Map<number, string[]>()
    for (const k of miss) {
      const mm = k.match(/^pet(\d+)\.(.+)$/)
      if (mm) {
        const idx = Number(mm[1])
        const label = m.petLabels[mm[2]] ?? mm[2]
        if (!petMissing.has(idx)) petMissing.set(idx, [])
        petMissing.get(idx)!.push(label)
      } else if (m.topLabels[k]) {
        topMissing.push(m.topLabels[k])
      }
    }
    const parts: string[] = []
    if (topMissing.length > 0) parts.push(topMissing.join(', '))
    const petIdxs = Array.from(petMissing.keys()).sort((a, b) => a - b)
    for (const i of petIdxs) {
      const labels = petMissing.get(i)!
      const prefix = pets.length > 1 ? m.petPrefixN(i + 1) : m.petPrefixSingle
      parts.push(`${prefix}${labels.join(', ')}`)
    }
    const summary = m.summarize(parts)
    return formatError ? `${summary} ${formatError}`.trim() : summary
  }

  function scrollToFirstMissing(miss: Set<string>) {
    if (miss.size === 0) return
    setTimeout(() => {
      const first = Array.from(miss)[0]
      const el = document.querySelector(`[data-field-key="${first}"]`) as HTMLElement | null
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 50)
  }

  function goNext() {
    const { miss, formatError } = collectMissing(step)
    if (miss.size > 0 || formatError) {
      setMissing(miss)
      setError(buildErrorMessage(miss, formatError))
      scrollToFirstMissing(miss)
      return
    }
    setMissing(new Set())
    setError(null)
    setStep(visibleSteps[Math.min(stepPos + 1, visibleSteps.length - 1)])
    lastAdvanceRef.current = Date.now()  // 방금 단계 전환 — 직후 자동 제출(ghost click) 차단용
    if (typeof window !== 'undefined') (document.querySelector('.my-apply') ?? window).scrollTo({ top: 0, behavior: 'smooth' })
  }

  function goBack() {
    setMissing(new Set())
    setError(null)
    setStep(visibleSteps[Math.max(stepPos - 1, 0)])
    if (typeof window !== 'undefined') (document.querySelector('.my-apply') ?? window).scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    // 마지막 단계가 아니면 Enter/submit 은 다음 단계로.
    if (!isLastStep) { goNext(); return }
    // 막 마지막 단계로 전환된 직후(모바일 ghost click/더블탭)의 자동 제출 차단.
    // 사용자가 '제출'을 의도적으로 누르려면 단계 전환 후 잠깐(>0.6s) 뒤여야 함.
    if (Date.now() - lastAdvanceRef.current < 600) return
    // 공개 폼 + Turnstile 활성 시 토큰이 아직 안 왔으면 제출 보류 (위젯이 곧 해결, 버튼도 disabled).
    if (isPublic && TURNSTILE_SITE_KEY && !turnstileToken) return

    // 최종 제출 — 보이는 단계만 재검증(skipOwner 면 소유주 단계 제외), 이상 있으면 해당 단계로 이동.
    for (const s of visibleSteps) {
      const { miss, formatError } = collectMissing(s)
      if (miss.size > 0 || formatError) {
        setStep(s)
        setMissing(miss)
        setError(buildErrorMessage(miss, formatError))
        scrollToFirstMissing(miss)
        return
      }
    }

    setMissing(new Set())
    setError(null)
    setSubmitting(true)
    // 한 신청 = 여러 동물 = 여러 case. 봇 검증(Turnstile 1회용)을 제출당 1회만 하도록 배치 호출.
    const result = await applyCase({
      org_id: orgId,
      ...(APP_BASE && depart ? { plannedDeparture: depart } : {}),
      destination,
      // 편도 전용 목적지는 토글이 없으니 저장값도 편도로 — 읽기(getTripType)는 어차피
      //   프로파일이 단일 판정하지만, 저장값까지 맞춰야 펫무브워크 표시가 어긋나지 않는다.
      trip_type: isOneWayOnlyDestination(destination) ? 'one_way' : tripType,
      customer_name: customerName.trim(),
      customer_last_name_en: capitalize(customerLastNameEn.trim()),
      customer_first_name_en: capitalize(customerFirstNameEn.trim()),
      phone: phone.trim(),
      email: isPublic ? email.trim() : undefined,
      address_kr: addressDetail.trim() ? `${addressKr.trim()} ${addressDetail.trim()}` : addressKr.trim(),
      address_en: addressEn.trim(),
      address_zipcode: addressZipcode,
      address_sido: addressSido,
      address_sigungu: addressSigungu,
      pets: pets.map((p) => ({
        pet_name: p.petName.trim(),
        pet_name_en: capitalize(p.petNameEn.trim()),
        birth_date: p.birthDate,
        species: p.species,
        breed: p.breed.trim(),
        breed_en: p.breedEn.trim(),
        color: p.selectedColors.map(ko => COLORS.find(c => c.ko === ko)?.ko ?? ko).join(', '),
        color_en: p.selectedColors.map(ko => COLORS.find(c => c.ko === ko)?.en ?? ko).join(', '),
        sex: p.sex,
        weight: p.weight.trim(),
        microchip: (() => {
          const d = p.microchip.replace(/\D/g, '')
          return d.length === 15
            ? `${d.slice(0,3)} ${d.slice(3,6)} ${d.slice(6,9)} ${d.slice(9,12)} ${d.slice(12)}`
            : undefined
        })(),
        microchip_implant_date: p.microchipDate || undefined,
        rabies_date: p.rabiesDate || undefined,
      })),
      website,
      cf_turnstile_token: turnstileToken || undefined,
    })
    // 실제 케이스 ID가 없는 과거 가짜 성공 응답도 완료 화면으로 보내지 않는다.
    const allOk = result.ok && result.caseIds.length > 0
      && result.caseIds.every(id => !!id && id !== '00000000-0000-0000-0000-000000000000')
    if (!result.ok) setError(result.error)
    else if (!allOk) setError('신청이 접수되지 않았습니다. 입력 내용을 확인하고 다시 등록해 주세요.')

    if (allOk) {
      // 제출 성공 = 임시 저장의 역할 끝. 개인정보를 남겨둘 이유가 없다.
      if (draftTimer.current) clearTimeout(draftTimer.current)
      if (draftEnabled) await clearApplyDraft()
      // 조직별 공개폼(미로그인): /me 는 로그인 필요 → '접수 완료' 화면을 보여준다.
      // 첫 등록(직영·신규): 방금 만든 여정의 '일정' 탭으로 — /cases 가 1건이면 그 여정으로
      //   자동 이동(다묘면 목록). 등록하자마자 준비 일정을 보게 하는 게 자연스러움.
      // 동물 추가(직영·기존 보호자, skipOwner): 내 정보 hub 로 — 추가된 동물이 카드 목록에
      //   바로 보이고, 동물 삭제 직후 흐름과 동일한 도착지(mental model 일관).
      if (isPublic) {
        setSubmitted(true)
        setSubmitting(false)
      } else if (APP_BASE) {
        // 등록 이전의 목록 캐시를 재사용하지 않고 방금 등록한 여정으로 간다.
        window.location.replace(withBase(result.ok && result.caseIds.length === 1
          ? '/cases/' + result.caseIds[0] + '/journey/' : '/cases/'))
      } else if (skipOwner) {
        router.push('/me')
        router.refresh()
      } else {
        router.push('/cases')
        router.refresh()
      }
    } else {
      setSubmitting(false)
      // 서버 검증에 쓴 토큰은 1회용이다. 실패 후에는 새 토큰으로 다시 제출한다.
      if (isPublic) {
        setTurnstileToken('')
        setVerificationAttempt(attempt => attempt + 1)
      }
    }
  }

  // 공개(조직별) 폼 제출 완료 — 로그인이 없어 케이스 화면으로 못 보내므로 접수 안내.
  if (submitted) {
    return (
      <div className={pageShellClass}>
        <div className={pageInnerClass}>
          <div className="min-h-[70vh] flex flex-col items-center justify-center text-center gap-3">
            <p className="font-display text-[20px] font-semibold text-[#212124]">신청이 접수되었습니다</p>
            <p className="font-display text-[14px] text-[#97979C] leading-relaxed">
              {orgName}에서 확인 후 연락드릴게요.<br />감사합니다.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={pageShellClass} onChangeCapture={() => { edited.current = true }}
      onClickCapture={() => { edited.current = true }}>
      <div className={pageInnerClass}>
        {APP_BASE && step === 1 && (
          <div className="mb-6">
            <h1 className="text-xl font-bold mb-4">새 여정 등록</h1>
            <label className="block text-sm">출국 예정일 (선택)
              <input className="block mt-2 rounded-xl border p-3 w-full" type="date"
                value={depart} onChange={e => setDepart(e.target.value)} />
            </label>
            <p className="mt-2 text-sm text-slate-600">예정일은 계획용이에요. 항공권이 확정되면 준비 단계에서 따로 입력해 주세요.</p>
          </div>
        )}
        {/* Header — lang toggle + step progress */}
        <header className="mb-8">
          <div className="mb-5 flex items-baseline justify-between gap-3">
            <p className="font-display text-[14px] font-semibold tracking-[0.2px] text-[#212124] truncate">
              {orgName}
            </p>
            <div className="shrink-0 flex items-baseline gap-2 font-display text-[11px] uppercase tracking-[1.5px]">
              <button
                type="button"
                onClick={() => setLang('ko')}
                className={cn(
                  'transition-colors',
                  lang === 'ko' ? 'text-[#212124]' : 'text-[#97979C] hover:text-[#212124]',
                )}
                aria-pressed={lang === 'ko'}
              >
                한국어
              </button>
              <span className="text-[#97979C]/60">·</span>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={cn(
                  'transition-colors',
                  lang === 'en' ? 'text-[#212124]' : 'text-[#97979C] hover:text-[#212124]',
                )}
                aria-pressed={lang === 'en'}
              >
                English
              </button>
            </div>
          </div>
          <StepProgress step={stepPos + 1} total={visibleSteps.length} />
        </header>

        {/* 임시 저장 복원 안내 — 이어서 쓰는 게 기본, 원하면 처음부터. */}
        {restored && (
          <div
            className="mb-md flex items-center justify-between gap-sm rounded-xl px-4 py-3"
            style={{ background: 'rgba(11,174,255,0.08)' }}
          >
            <span className="text-[13px] text-[#212124]">
              {APP_BASE ? '작성하던 신청서를 불러왔어요. 검색한 조건으로 바꾸려면 처음부터 시작하세요.' : '작성하던 내용을 불러왔어요.'}
            </span>
            <button
              type="button"
              onClick={discardDraft}
              className="shrink-0 text-[13px] text-[#0BAEFF] underline underline-offset-2"
            >
              처음부터
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-md"
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            const target = e.target as HTMLElement
            // submit 버튼에서 Enter는 제출 허용
            if (target.tagName === 'BUTTON' && (target as HTMLButtonElement).type === 'submit') return
            // 검색 드롭다운에서 Enter는 선택 로직에서 처리
            if (target.tagName === 'BUTTON') return
            // 검색 드롭다운 input에서는 선택 완료 전까지 다음 필드 이동 차단
            if ((target as HTMLInputElement).dataset.searchField === 'dest' && !destination) { e.preventDefault(); return }
            if ((target as HTMLInputElement).dataset.searchField === 'breed') { e.preventDefault(); return }
            // date input: Enter로 값 확정 + 다음 필드 이동
            // 단, 생년월일은 다음이 버튼(종)이라 이동 안 함
            if ((target as HTMLInputElement).type === 'date') {
              e.preventDefault()
              const form = e.currentTarget
              const focusable = Array.from(form.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([disabled]), button[type="submit"]'))
              const idx = focusable.indexOf(target)
              const next = idx >= 0 && idx < focusable.length - 1 ? focusable[idx + 1] : null
              if (next && next.tagName === 'INPUT') { next.focus() } else { (target as HTMLInputElement).blur() }
              return
            }
            // input/select에서 Enter → 다음 필드로 이동
            if (target.tagName === 'INPUT' || target.tagName === 'SELECT') {
              e.preventDefault()
              const form = e.currentTarget
              const focusable = Array.from(form.querySelectorAll<HTMLElement>('input:not([type="hidden"]):not([disabled]), select:not([disabled]), button[type="submit"]'))
              const idx = focusable.indexOf(target)
              if (idx >= 0 && idx < focusable.length - 1) {
                focusable[idx + 1].focus()
              }
            }
          }}>
          {/* Step 1 · 목적지 */}
          {step === 1 && (
          <section className={sectionCardClass}>
            <div className="flex items-baseline gap-[10px] pb-3 border-b border-[rgba(33,33,36,0.12)] mb-1">
              <h2 className={sectionTitleClass}>{m.sec1}</h2>
            </div>
            <FieldRow m={m} label={m.destination} required fieldKey="destination" missing={missing.has('destination')}>
              <SearchSheetField
                title={m.destination}
                selected={destination ? (DESTS.find(x => x.ko === destination) ?? { ko: destination, en: '' }) : null}
                items={filteredDests}
                query={destQuery}
                onQuery={setDestQuery}
                onPick={(it) => { setDestination(it.ko); setDestQuery(''); setDestSheetOpen(false) }}
                open={destSheetOpen}
                onOpen={() => { setDestQuery(''); setDestSheetOpen(true) }}
                onClose={() => { setDestSheetOpen(false); setDestQuery('') }}
                placeholder={m.destPlaceholder}
                searchPlaceholder={m.destPlaceholder}
                noResults={m.noResults}
                lang={lang}
              />
            </FieldRow>
            {/* 편도 전용 목적지(호주·뉴질랜드·싱가포르·남아공)는 고를 게 없어 숨긴다 —
                판정은 domain getTripType 이 프로파일(oneWayOnly)에서 단일 결정한다. */}
            {!isOneWayOnlyDestination(destination) && (
            <FieldRow m={m} label={m.tripType} required>
              <div className="flex gap-sm">
                <button type="button" onClick={() => setTripType('round')}
                  className={`h-9 px-5 rounded-full border text-[13px] font-medium transition-colors ${tripType === 'round' ? chipButtonActive : chipButtonInactive}`}>
                  {m.tripRound}
                </button>
                <button type="button" onClick={() => setTripType('one_way')}
                  className={`h-9 px-5 rounded-full border text-[13px] font-medium transition-colors ${tripType === 'one_way' ? chipButtonActive : chipButtonInactive}`}>
                  {m.tripOneWay}
                </button>
              </div>
            </FieldRow>
            )}
          </section>
          )}

          {/* Step 2 · 소유주 */}
          {step === 2 && (
          <section className={sectionCardClass}>
            {/* 안내문은 제목 블록 안(구분선 위)에 — 밖에 두면 첫 필드 행이 first-child 를
                잃어 윗선이 하나 더 생긴다(fieldRowClass 의 first:border-t-0). */}
            <div className="pb-3 border-b border-[rgba(33,33,36,0.12)] mb-1">
              <div className="flex items-baseline gap-[10px]">
                <h2 className={sectionTitleClass}>{m.sec2}</h2>
              </div>
              {ownerOptional && (
                <p className="mt-2 text-[13px] leading-relaxed text-[#97979C]">
                  {m.sec2OptionalLead}
                </p>
              )}
            </div>
            <FieldRow m={m} label={m.name} required fieldKey="customerName" missing={missing.has('customerName')}>
              <input type="text" autoComplete="name" value={customerName} onChange={(e) => setCustomerName(e.target.value.replace(/\b[a-z]/g, c => c.toUpperCase()))}
                placeholder={m.namePlaceholder} className={inputClass} />
            </FieldRow>
            <FieldRow m={m} label={m.nameEn} required hint={m.nameEnHint} fieldKey="customerNameEn" missing={missing.has('customerNameEn')}>
              <div className="flex gap-sm">
                <input type="text" autoComplete="family-name" value={customerLastNameEn}
                  onCompositionStart={() => { composingRef.current = true }}
                  onChange={(e) => handleEnInput(e, setCustomerLastNameEn, 'lastNameEn')}
                  onCompositionEnd={(e) => handleEnCompositionEnd(e, setCustomerLastNameEn, 'lastNameEn')}
                  placeholder={m.lastNameEnPlaceholder} className={inputEnClass + ' flex-1'} />
                <input type="text" autoComplete="given-name" value={customerFirstNameEn}
                  onCompositionStart={() => { composingRef.current = true }}
                  onChange={(e) => handleEnInput(e, setCustomerFirstNameEn, 'firstNameEn')}
                  onCompositionEnd={(e) => handleEnCompositionEnd(e, setCustomerFirstNameEn, 'firstNameEn')}
                  placeholder={m.firstNameEnPlaceholder} className={inputEnClass + ' flex-1'} />
              </div>
              {(enWarnings.lastNameEn || enWarnings.firstNameEn) && <p className="mt-1.5 text-xs text-[#C26A4A]">{enWarnings.lastNameEn || enWarnings.firstNameEn}</p>}
            </FieldRow>
            <FieldRow m={m} label={m.phone} required fieldKey="phone" missing={missing.has('phone')}>
              {/* 표기·자릿수는 domain/phone.ts 단일 출처 — 0507 안심번호(12자리)·서울 9자리 포함.
                  신청폼은 유입 경로라 형식 미달을 제출 차단까지 하지는 않는다(정보 요청 링크와 다름). */}
              <input type="tel" inputMode="tel" autoComplete="tel"
                value={formatKoreanPhone(phone)}
                maxLength={KOREAN_PHONE_MAX_DIGITS + 2}
                onChange={(e) => setPhone(phoneDigits(e.target.value).slice(0, KOREAN_PHONE_MAX_DIGITS))}
                placeholder={m.phonePlaceholder} className={numericInputClass} />
            </FieldRow>
            <FieldRow m={m} label={m.addressKr} required fieldKey="addressKr" missing={missing.has('addressKr')}>
              <div className="flex gap-sm items-center">
                <input type="text" autoComplete="off" value={addressKr} onChange={(e) => setAddressKr(e.target.value)}
                  placeholder={m.addressClickToSearch} className={inputClass + ' flex-1 cursor-pointer'} readOnly
                  onFocus={() => { if (!addressKr) handleAddrSearch() }} />
                <button type="button" onClick={handleAddrSearch}
                  className="shrink-0 h-8 rounded-full border border-[rgba(33,33,36,0.12)] bg-transparent px-3 font-display text-[12px] text-[#212124] transition-colors hover:bg-[#F2F2F4]">
                  {m.addressSearch}
                </button>
              </div>
              {addressKr && (
                <input ref={addrDetailRef} type="text" autoComplete="address-line2" value={addressDetail} onChange={(e) => setAddressDetail(e.target.value)}
                  placeholder={m.addressDetail}
                  className={inputClass + ' mt-1'} />
              )}
              {addressEn && (
                <p className="mt-1 font-display text-[15px] text-[#212124]">{addressEn}</p>
              )}
            </FieldRow>
            {isPublic && (
              <FieldRow m={m} label={m.email} required hint={m.emailHint} fieldKey="email" missing={missing.has('email')}>
                <input type="email" inputMode="email" autoComplete="email" value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={m.emailPlaceholder} className={inputClass} />
              </FieldRow>
            )}
          </section>
          )}

          {/* Step 3 · 반려동물 (필수) — 한 마리부터, 필요하면 '추가' 버튼으로 더. */}
          {step === 3 && (<>
          {pets.map((pet, pi) => (
          <section key={pi} className={sectionCardClass}>
            <div className="flex items-baseline justify-between gap-[10px] pb-3 border-b border-[rgba(33,33,36,0.12)] mb-1">
              <h2 className={sectionTitleClass}>
                {pets.length > 1 ? m.petInfoN(pi + 1) : m.petInfo}
              </h2>
              {pi > 0 && (
                <button type="button" onClick={() => removePet(pi)}
                  className="shrink-0 text-[12px] text-[#97979C] transition-colors hover:text-[#C26A4A]">
                  {m.petRemove}
                </button>
              )}
            </div>
            <PetFormSection
              part="required"
              pet={pet}
              index={pi}
              updatePet={updatePet}
              enWarnings={enWarnings}
              composingRef={composingRef}
              handleEnInput={handleEnInput}
              handleEnCompositionEnd={handleEnCompositionEnd}
              getFilteredBreeds={getFilteredBreeds}
              missing={missing}
              m={m}
              lang={lang}
            />
          </section>
          ))}
          {pets.length < MAX_PETS && (
            <button type="button" onClick={addPet}
              className="w-full rounded-xl border border-dashed border-[rgba(33,33,36,0.25)] bg-transparent py-3.5 text-center text-[14px] font-medium text-[#5C5C60] transition-colors hover:bg-[#F7F7F8] hover:text-[#212124]">
              + {m.petAdd}
            </button>
          )}
          </>)}

          {/* Step 4 · 추가 정보 (선택) — 마이크로칩 번호·삽입일·최근 광견병 접종일. 아는 만큼만.
              조직 공개폼(isPublic)에서만 노출. 직영 앱은 등록 후 앱에서 입력. */}
          {step === 4 && (<>
          {pets.map((pet, pi) => (
          <section key={pi} className={sectionCardClass}>
            <div className="flex items-baseline justify-between gap-[10px] pb-3 border-b border-[rgba(33,33,36,0.12)] mb-1">
              <h2 className={sectionTitleClass}>
                {pets.length > 1 ? `${m.petInfoN(pi + 1)} · ${m.optionalStepTitle}` : m.optionalStepTitle}
              </h2>
              <span className="shrink-0 text-[12px] text-[#97979C]">{m.optionalHint}</span>
            </div>
            <PetFormSection
              part="optional"
              pet={pet}
              index={pi}
              updatePet={updatePet}
              enWarnings={enWarnings}
              composingRef={composingRef}
              handleEnInput={handleEnInput}
              handleEnCompositionEnd={handleEnCompositionEnd}
              getFilteredBreeds={getFilteredBreeds}
              missing={missing}
              m={m}
              lang={lang}
            />
          </section>
          ))}
          </>)}

          {/* Cloudflare Turnstile (투명 모드) — 평상시엔 비어 있고(고객에겐 안 보임), 봇 의심
              시에만 이 자리에 챌린지가 뜬다. key 미설정 시 미표시(서버도 스킵). */}
          {isPublic && TURNSTILE_SITE_KEY && isLastStep && (
            <div className="flex justify-center">
              <div ref={turnstileRef} />
            </div>
          )}

          {/* Error */}
          {error && (
            <div className={destructiveBoxClass}>
              {error}
            </div>
          )}

          {/* Navigation — 이전 / 다음 · 마지막 단계는 제출 */}
          <div className="flex gap-sm pt-2">
            {!isFirstStep && (
              <button type="button" onClick={goBack} className={secondaryButtonClass}>
                {m.back}
              </button>
            )}
            {!isLastStep ? (
              <button type="button" onClick={goNext} className={cn(primaryButtonClass, 'flex-1')}>
                {m.next}
              </button>
            ) : (
              <button
                type="submit"
                disabled={submitting || (isPublic && !!TURNSTILE_SITE_KEY && !turnstileToken)}
                className={cn(primaryButtonClass, 'flex-1')}
              >
                {/* 보호자 정보를 안 채웠으면 버튼이 '건너뛰고 시작' 이라고 말한다 —
                    빈칸으로 넘어가도 되는지 눈치 보지 않게. 버튼은 하나로 유지. */}
                {submitting ? m.submitting : ownerSkipping ? m.skipOwner : m.submit}
              </button>
            )}
          </div>

          {/* honeypot — 사람에겐 보이지 않는 필드. 봇이 자동 채우면 서버가 미접수 응답.
              화면 밖으로 보내고 tabIndex/autoComplete 로 사람·브라우저는 건드리지 않게 함. */}
          <div aria-hidden="true" className="absolute -left-[9999px] top-0 h-0 w-0 overflow-hidden" tabIndex={-1}>
            <label>
              Website
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </label>
          </div>

          {/* submitFooter 폐기 — 마지막 단계의 안내 문구는 표시하지 않음. */}
        </form>
      </div>

      {/* Daum Postcode Modal */}
      {showAddrModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto py-[6vh] bg-[#212124]/40 backdrop-blur-[2px] sm:items-center sm:py-0 sm:overflow-y-visible" onClick={() => setShowAddrModal(false)}>
          <div className="relative mx-4 w-full max-w-lg overflow-hidden rounded-xl border border-[rgba(33,33,36,0.12)] bg-[#F7F7F8] shadow-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-md py-3 border-b border-[rgba(33,33,36,0.12)]">
              <span className="font-display text-[12px] uppercase tracking-[1.3px] text-[#97979C]">{m.addressModalTitle}</span>
              <button type="button" onClick={() => setShowAddrModal(false)}
                className="text-[#97979C] hover:text-[#212124] text-lg leading-none">&times;</button>
            </div>
            <div ref={addrModalRef} className="h-[450px]" />
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Pet Form Section (동물정보 + 선택항목) ── */

function PetFormSection({ part, pet, index, updatePet, enWarnings, composingRef, handleEnInput, handleEnCompositionEnd, getFilteredBreeds, missing, m, lang }: {
  part: 'required' | 'optional'
  pet: PetForm
  index: number
  updatePet: (idx: number, field: keyof PetForm, value: PetForm[keyof PetForm]) => void
  enWarnings: Record<string, string | null>
  composingRef: React.RefObject<boolean>
  handleEnInput: (e: React.ChangeEvent<HTMLInputElement>, setter: (v: string) => void, field: string) => void
  handleEnCompositionEnd: (e: React.CompositionEvent<HTMLInputElement>, setter: (v: string) => void, field: string) => void
  getFilteredBreeds: (pet: PetForm) => Breed[]
  missing: Set<string>
  m: Messages
  lang: Lang
}) {
  const filteredBreeds = getFilteredBreeds(pet)
  const [breedSheetOpen, setBreedSheetOpen] = useState(false)
  const warnKey = (f: string) => `pet${index}_${f}`
  const mk = (f: string) => `pet${index}.${f}`
  const isMissing = (f: string) => missing.has(mk(f))
  const SPECIES = speciesOptions(m)
  const SEX = sexOptions(m)

  return (
    <>
      {part === 'required' && (
      <>
      {/* 이름 */}
      <FieldRow m={m} label={m.petName} required fieldKey={mk('petName')} missing={isMissing('petName')}>
        <input type="text" value={pet.petName} onChange={(e) => updatePet(index, 'petName', e.target.value.replace(/\b[a-z]/g, c => c.toUpperCase()))}
          placeholder={m.petNamePlaceholder} className={inputClass} />
      </FieldRow>

      {/* 영문이름 */}
      <FieldRow m={m} label={m.petNameEn} required fieldKey={mk('petNameEn')} missing={isMissing('petNameEn')}>
        <input type="text" value={pet.petNameEn}
          onCompositionStart={() => { composingRef.current = true }}
          onChange={(e) => handleEnInput(e, (v) => updatePet(index, 'petNameEn', v), warnKey('en'))}
          onCompositionEnd={(e) => handleEnCompositionEnd(e, (v) => updatePet(index, 'petNameEn', v), warnKey('en'))}
          placeholder={m.petNameEnPlaceholder} className={inputEnClass} />
        {enWarnings[warnKey('en')] && <p className="mt-1.5 text-xs text-[#C26A4A]">{enWarnings[warnKey('en')]}</p>}
      </FieldRow>

      {/* 생년월일 */}
      <FieldRow m={m} label={m.birthDate} required fieldKey={mk('birthDate')} missing={isMissing('birthDate')}>
        <DateTextField
          value={pet.birthDate}
          onChange={(v) => updatePet(index, 'birthDate', v)}
          placeholder="YYYY-MM-DD"
          className={numericInputClass}
        />
      </FieldRow>

      {/* 종 */}
      <FieldRow m={m} label={m.species} required fieldKey={mk('species')} missing={isMissing('species')}>
        <div className="flex flex-wrap gap-sm">
          {SPECIES.map(o => (
            <button key={o.value} type="button"
              onClick={() => { updatePet(index, 'species', o.value); if (pet.breed) { updatePet(index, 'breed', ''); updatePet(index, 'breedEn', ''); updatePet(index, 'breedQuery', '') } }}
              className={`h-9 px-5 rounded-full border text-[13px] font-medium transition-colors ${pet.species === o.value ? chipButtonActive : chipButtonInactive}`}>
              {o.label}
            </button>
          ))}
        </div>
      </FieldRow>

      {/* 품종 */}
      <FieldRow m={m} label={m.breed} required fieldKey={mk('breed')} missing={isMissing('breed')}>
        <SearchSheetField
          title={m.breed}
          selected={pet.breed ? { ko: pet.breed, en: pet.breedEn } : null}
          items={filteredBreeds}
          query={pet.breedQuery}
          onQuery={(v) => updatePet(index, 'breedQuery', v)}
          onPick={(it) => { updatePet(index, 'breed', it.ko); updatePet(index, 'breedEn', it.en); updatePet(index, 'breedQuery', ''); setBreedSheetOpen(false) }}
          open={breedSheetOpen}
          onOpen={() => { updatePet(index, 'breedQuery', ''); setBreedSheetOpen(true) }}
          onClose={() => { setBreedSheetOpen(false); updatePet(index, 'breedQuery', '') }}
          placeholder={m.breedPlaceholder}
          searchPlaceholder={m.breedPlaceholder}
          noResults={m.noResults}
          disabled={!pet.species}
          disabledPlaceholder={m.breedSelectSpeciesFirst}
          lang={lang}
        />
      </FieldRow>

      {/* 모색 */}
      <FieldRow m={m} label={m.color} required hint={m.colorHint} fieldKey={mk('colors')} missing={isMissing('colors')}>
        <div className="flex flex-wrap gap-sm">
          {COLORS.map(c => {
            const selected = pet.selectedColors.includes(c.ko)
            const disabled = !selected && pet.selectedColors.length >= 3
            const label = lang === 'en' ? c.en : c.ko
            return (
              <button key={c.ko} type="button"
                onClick={() => {
                  if (selected) updatePet(index, 'selectedColors', pet.selectedColors.filter(v => v !== c.ko))
                  else if (pet.selectedColors.length < 3) updatePet(index, 'selectedColors', [...pet.selectedColors, c.ko])
                }}
                className={cn(
                  'h-9 pl-2 pr-4 inline-flex items-center gap-2 rounded-full border text-[13px] font-medium transition-colors',
                  selected ? chipButtonActive : chipButtonInactive,
                  disabled && 'opacity-40 cursor-not-allowed',
                )}>
                <ColorSwatch hex={COLOR_HEX[c.ko] ?? '#999999'} selected={selected} />
                {label}
              </button>
            )
          })}
        </div>
      </FieldRow>

      {/* 성별 */}
      <FieldRow m={m} label={m.sex} required fieldKey={mk('sex')} missing={isMissing('sex')}>
        <div className="flex flex-wrap gap-sm">
          {SEX.map(o => (
            <button key={o.value} type="button"
              onClick={() => updatePet(index, 'sex', o.value)}
              className={`h-9 px-md rounded-full border text-[13px] font-medium transition-colors ${pet.sex === o.value ? chipButtonActive : chipButtonInactive}`}>
              {o.label}
            </button>
          ))}
        </div>
      </FieldRow>

      {/* 몸무게 */}
      <FieldRow m={m} label={m.weight} required hint={m.weightHint} fieldKey={mk('weight')} missing={isMissing('weight')}>
        <input type="text" inputMode="decimal" value={pet.weight}
          onChange={(e) => updatePet(index, 'weight', e.target.value.replace(/[^\d.]/g, ''))}
          placeholder={m.weightPlaceholder} className={numericInputClass} />
      </FieldRow>
      </>
      )}

      {part === 'optional' && (
      <>
      {/* 마이크로칩 번호 */}
      <FieldRow m={m} label={m.microchip} hint={m.microchipHint}>
        <input type="text" inputMode="numeric"
          value={pet.microchip.replace(/(\d{3})(?=\d)/g, '$1 ')}
          onChange={(e) => updatePet(index, 'microchip', e.target.value.replace(/\D/g, '').slice(0, 15))}
          placeholder="000 000 000 000 000" maxLength={19} className={numericInputClass} />
      </FieldRow>

      {/* 마이크로칩 삽입일 */}
      <FieldRow m={m} label={m.microchipDate}>
        <DateTextField
          value={pet.microchipDate}
          onChange={(v) => updatePet(index, 'microchipDate', v)}
          placeholder="YYYY-MM-DD"
          className={numericInputClass}
        />
      </FieldRow>

      {/* 광견병 접종일 */}
      <FieldRow m={m} label={m.rabiesDate} hint={m.rabiesHint}>
        <DateTextField
          value={pet.rabiesDate}
          onChange={(v) => updatePet(index, 'rabiesDate', v)}
          placeholder="YYYY-MM-DD"
          className={numericInputClass}
        />
      </FieldRow>
      </>
      )}
    </>
  )
}
