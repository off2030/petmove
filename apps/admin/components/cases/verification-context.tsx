'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { CaseRow } from '@petmove/domain'
import { DESTINATION_OVERRIDES, matchesDestinationKey } from '@petmove/domain'
import { getChecksForCountry } from '@petmove/domain'
import type { CheckResult, CheckSeverity, ProcedureCheck } from '@petmove/domain'
import { listOrgDisabledChecks } from '@/lib/actions/org-disabled-checks'
import { useCases } from './cases-context'
import { useVaccineLookups } from '@/components/providers/vaccine-data-provider'
import type { VaccineLookups } from '@petmove/domain'

export interface CheckEntry {
  check: ProcedureCheck
  result: CheckResult
}

export interface PathInfo {
  /** 해당 경로에 걸린 체크 중 가장 강한 심각도. */
  severity: CheckSeverity
  entries: CheckEntry[]
}

interface VerificationValue {
  /** 필드 경로별 문제 정보 (없으면 null). */
  getForPath: (path: string) => PathInfo | null
  /** 전체 검증 결과 (상세 섹션·요약 배지용). */
  results: CheckEntry[]
}

const VerificationCtx = createContext<VerificationValue | null>(null)

function severityRank(s: CheckSeverity): number {
  return s === 'blocker' ? 3 : s === 'warning' ? 2 : 1
}

function detectCountryKey(destination: string | null): string | null {
  if (!destination) return null
  for (const key of Object.keys(DESTINATION_OVERRIDES)) {
    if (matchesDestinationKey(destination, key)) return key
  }
  return null
}

export function VerificationProvider({
  caseRow,
  destination,
  children,
}: {
  caseRow: CaseRow
  /** 다중 여행지 케이스에서 현재 활성 여행지 (없으면 caseRow.destination). */
  destination?: string | null
  children: ReactNode
}) {
  // 설정 탭에서 끈 규칙 id (조직 단위). 마운트 후 서버 액션으로 fetch — 잠깐 동안은 모든 체크가 실행될 수 있음.
  const [disabledIds, setDisabledIdsState] = useState<Set<string>>(() => new Set())
  useEffect(() => {
    void (async () => {
      const r = await listOrgDisabledChecks()
      if (r.ok) setDisabledIdsState(new Set(r.value))
    })()
  }, [])

  // cross-case 검증(예: CN 1인 1마리)에 사용. 동일 조직의 모든 케이스 (자기 자신 포함, 룰 내부에서 제외).
  const { cases: relatedCases } = useCases()
  const vaccineLookups = useVaccineLookups()

  const value = useMemo<VerificationValue>(() => {
    const results = evaluateCase(caseRow, destination, disabledIds, relatedCases, vaccineLookups)
    const pathMap = new Map<string, PathInfo>()

    for (const { check, result } of results) {
      if (result.ok) continue
      const paths = result.offendingPaths ?? []
      for (const p of paths) {
        const existing = pathMap.get(p)
        if (!existing) {
          pathMap.set(p, { severity: check.severity, entries: [{ check, result }] })
        } else {
          existing.entries.push({ check, result })
          if (severityRank(check.severity) > severityRank(existing.severity)) {
            existing.severity = check.severity
          }
        }
      }
    }

    return {
      getForPath: (p) => pathMap.get(p) ?? null,
      results,
    }
  }, [caseRow, destination, disabledIds, relatedCases, vaccineLookups])

  return <VerificationCtx.Provider value={value}>{children}</VerificationCtx.Provider>
}

export function useFieldVerification(path: string): PathInfo | null {
  const ctx = useContext(VerificationCtx)
  if (!ctx) return null
  return ctx.getForPath(path)
}

export function useVerificationResults(): CheckEntry[] {
  const ctx = useContext(VerificationCtx)
  return ctx?.results ?? []
}

/**
 * 케이스 + 여행지 + 비활성 규칙 셋을 받아 모든 체크를 실행한 결과 배열 반환.
 * VerificationProvider 내부 계산과 PDF 발급 게이트가 공유한다.
 */
export function evaluateCase(
  caseRow: CaseRow,
  destination: string | null | undefined,
  disabledIds: ReadonlySet<string>,
  relatedCases?: CaseRow[],
  vaccineLookups?: VaccineLookups,
): CheckEntry[] {
  const country = detectCountryKey(destination ?? caseRow.destination)
  const checks = country ? getChecksForCountry(country) : getChecksForCountry('all')
  // destination 인자(활성 여행지 토큰) 를 ctx 로 전달 — 다중 여행지 케이스에서
  // procedure-check 가 by_dest 의 destination-scoped 값을 정확히 읽도록.
  const ctxDestination = destination ?? null
  const results: CheckEntry[] = []
  for (const check of checks) {
    if (!check.run) continue
    if (disabledIds.has(check.id)) continue
    let result: CheckResult
    try {
      result = check.run({ caseRow, relatedCases, destination: ctxDestination, vaccineLookups })
    } catch (e) {
      result = { ok: false, message: `검증 실행 오류: ${e instanceof Error ? e.message : String(e)}` }
    }
    results.push({ check, result })
  }
  return results
}

/** severity → 텍스트 색상 (밝기 대응). */
export function severityTextClass(s: CheckSeverity): string {
  if (s === 'blocker') return 'text-destructive'
  if (s === 'warning') return 'text-pmw-warning'
  return 'text-pmw-info'
}

/** 툴팁 텍스트 (title 속성용) — 체크 메시지만 간결하게. */
export function tooltipText(info: PathInfo): string {
  return info.entries.map(({ result }) => result.message).join('\n')
}
