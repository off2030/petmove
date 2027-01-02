import type { CaseRow } from './types'
import { usesPh2027 } from './philippines-policy'
/**
 * 목적지별 증명서(서류) 설정. client-safe 상수/타입.
 * 실제 load/save 는 @/lib/cert-config 에서 (서버 전용).
 */

import { EU_COUNTRIES } from './inspection-config-defaults'
import { destinationCountry } from './destination-names'

export interface CertDefinition {
  key: string
  label: string
  type: 'single' | 'multi'
  /** 이 버튼을 표시할 동물 종. 생략 시 모든 종에서 표시. */
  species?: 'dog' | 'cat'
}

export interface CertRule {
  /** 이 규칙이 적용되는 목적지 국가(1개 이상). */
  countries: string[]
  /** 디폴트에 더해 추가되는 증명서 키(1개 이상). */
  certs: string[]
}

export interface CertConfig {
  /** 모든 국가 공통 기본 증명서. */
  defaultCerts: string[]
  /** 국가별 추가 규칙. */
  rules: CertRule[]
}

/** 시스템이 지원하는 모든 증명서 유형. UI 선택 풀. */
export const ALL_CERTS: CertDefinition[] = [
  { key: 'phForm1', label: 'PH Form 1', type: 'single' },
  { key: 'form25', label: '별지25', type: 'single' },
  { key: 'form25AuNz', label: '별지25 EX', type: 'single' },
  { key: 'formAC', label: 'Form AC', type: 'single' },
  { key: 'formRE', label: 'Form RE', type: 'single' },
  { key: 'annexIII', label: 'EU (AnnexIII)', type: 'multi' },
  { key: 'ch', label: 'CH', type: 'single' },
  { key: 'uk', label: 'UK', type: 'multi' },
  { key: 'idDeclaration', label: 'ID Declaration', type: 'single' },
  // 호주는 종마다 버튼 하나 — 추가정보 'ID' 경로로 AU / AU 2 / AU 3 양식을 자동 선택한다
  // (au-identity-option.ts). 예전 'au2'·'auCat2' 버튼은 경로 선택으로 대체돼 제거(2026-10-05).
  { key: 'au', label: 'AU', type: 'single', species: 'dog' },
  { key: 'auCat', label: 'AU C', type: 'single', species: 'cat' },
  // 뉴질랜드 — 'nz' 버튼 하나로 구·신 양식을 고른다: '뉴질랜드(구)' = 구 NZ/NZ_2, '뉴질랜드' = 신 IHS 2026
  //   건강증명서(NZ26). 사전 ID 확인서·RCF 는 신 규정에서 새로 생긴 서류(2026-10-06).
  { key: 'nz', label: 'NZ', type: 'multi' },
  { key: 'nzId', label: 'NZ ID', type: 'multi' },
  { key: 'nzDesexing', label: 'NZ 중성화', type: 'single', species: 'dog' },
  { key: 'nzLepto', label: 'NZ 독시사이클린', type: 'single', species: 'dog' },
  { key: 'rcf', label: 'RCF', type: 'single' },
  { key: 'ovd', label: 'OVD', type: 'single' },
  { key: 'vbc', label: 'VBC', type: 'multi', species: 'dog' },
  // R.1/1 은 양식에 동물 칸이 좌·우 두 개 — 같은 보호자·같은 일정이면 두 마리를 한 장에
  // (2026-08-24 사용자 지시). 3마리 이상은 2+1 로 자동 분할된다.
  { key: 'formR11', label: 'R.11', type: 'multi' },
  { key: 'vhc', label: 'VHC', type: 'single' },
  { key: 'sgp', label: 'SGP', type: 'single' },
  { key: 'aqs', label: 'AQS-279', type: 'single' },
  { key: 'tw', label: 'TW', type: 'single' },
  { key: 'in', label: 'IN (인도)', type: 'single', species: 'dog' },
  { key: 'ma', label: 'MA (모로코)', type: 'single' },
  { key: 'tk', label: 'TK', type: 'single' },
]

/** 기본 설정. 기존 하드코딩 규칙(destination-config.ts)에서 이관. */
export const DEFAULT_CERT_CONFIG: CertConfig = {
  // vhc = 국제 반려동물 건강증명서(Veterinary Health Certificate) — 나라 전용 서식이 아니라
  // 목적지가 자체 서식을 요구하지 않을 때 두루 쓰는 일반 양식이라 기본 증명서로 둔다
  // (2026-09-05 사용자 지시 — 인도네시아 전용 규칙에서 승격).
  defaultCerts: ['form25', 'form25AuNz', 'vhc'],
  rules: [
    { countries: ['일본'], certs: ['formAC', 'formRE'] },
    { countries: [...EU_COUNTRIES], certs: ['annexIII'] },
    { countries: ['스위스'], certs: ['annexIII', 'ch'] },
    { countries: ['영국'], certs: ['annexIII', 'uk'] },
    { countries: ['호주'], certs: ['idDeclaration', 'au', 'auCat'] },
    // 신 IHS 2026 — OVD 는 RCF 로 바뀌었다(MPI 서식 목록: OVD 는 2021 IHS 칸에만 남음).
    { countries: ['뉴질랜드'], certs: ['nzId', 'nz', 'rcf', 'vbc', 'nzDesexing', 'nzLepto'] },
    // 뉴질랜드(구) — 구 IHS(2021) 케이스 전용 한시 목적지(2026-10-06). 구 양식 그대로.
    { countries: ['뉴질랜드(구)'], certs: ['nz', 'ovd', 'vbc'] },
    { countries: ['태국'], certs: ['formR11'] },
    { countries: ['튀르키예'], certs: ['tk'] },
    { countries: ['싱가포르'], certs: ['sgp'] },
    { countries: ['하와이'], certs: ['aqs'] },
    { countries: ['대만'], certs: ['tw'] },
    { countries: ['인도'], certs: ['in'] },
    { countries: ['모로코'], certs: ['ma'] },
  ],
}

/**
 * 목적지(콤마 구분 가능) + config → 실제 표시할 증명서 목록.
 * 기본 증명서 + 매칭된 모든 규칙의 추가 증명서(중복 제거, 순서 유지).
 * species 지정 시 해당 종 전용 버튼만 포함.
 */
export function resolveCerts(
  destination: string | null | undefined,
  config: CertConfig,
  species?: string | null,
  caseRow?: CaseRow,
): CertDefinition[] {
  const keys: string[] = []
  for (const k of config.defaultCerts) if (!keys.includes(k)) keys.push(k)
  if (destination) {
    const dests = destination.split(',').map(s => s.trim()).filter(Boolean)
    for (const d of dests) {
      for (const r of config.rules) {
        if (r.countries.includes(destinationCountry(d))) {
          for (const k of r.certs) if (!keys.includes(k)) keys.push(k)
        }
      }
    }
  }
  if (caseRow && usesPh2027(caseRow, destination) && !keys.includes('phForm1')) keys.push('phForm1')
  const all = keys
    .map(k => ALL_CERTS.find(c => c.key === k))
    .filter((c): c is CertDefinition => !!c)
  if (!species) return all.filter(b => !b.species)
  return all.filter(b => !b.species || b.species === species)
}
