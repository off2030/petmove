'use client'

import Link from '@petmove/screens/components/app-link'
import { useRouter } from '@petmove/screens/lib/nav'
import { useEffect } from 'react'
import { getTripType } from '@petmove/domain'
import { useCases } from '@petmove/screens/components/portal-shell/case-data-provider'
import { hasJourney } from '@petmove/screens/lib/cases/journey-filter'
import { replaceTab } from '@petmove/screens/components/portal-shell/tab-nav'
import { PAGE_TOP, pageTitle } from '@petmove/screens/lib/tokens'

/**
 * 내 케이스 목록 본체 (/cases) — TabHost detail 레이어. (구 server page 를 client 로 이관 —
 * cases 는 Context 에 이미 있어 서버 재조회가 불필요했다.)
 *
 * - 0건: 신청서 안내 (Empty)
 * - 1건: 그 케이스의 /journey 로 즉시 replace (다중 케이스 UI 불필요)
 * - 2건+: 카드 목록. 다묘다견 보호자 시나리오.
 */
export function CasesHubScreen() {
  const { cases } = useCases()
  const router = useRouter()
  // 여정(목적지) 있는 동물만 — 목적지 0개 동물은 '반려동물'(내 정보)엔 남지만 여정 목록엔 안 뜬다.
  const journeyCases = cases.filter(hasJourney)
  const soleId = journeyCases.length === 1 ? journeyCases[0].id : null

  useEffect(() => {
    // 구 server page 의 redirect() 에 해당 — client 셸에선 effect + replace.
    if (soleId) replaceTab(router, `/cases/${soleId}/journey`)
  }, [soleId, router])

  if (cases.length === 0) return <EmptyState />
  if (journeyCases.length === 0) return <NoJourneyState />
  if (soleId) return null

  return (
    <div
      style={{
        padding: `${PAGE_TOP}px 24px 32px`,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {/* 전 탭 공통 제목·리듬(pageTitle·PAGE_TOP) — 제목→첫 카드 4+gap12=16 (타 탭과 동일). */}
      <h1 style={{ ...pageTitle, margin: '0 0 4px' }}>내 여정</h1>
      {journeyCases.map((c) => {
        const petName = c.pet_name ?? '이름 미정'
        const tokens = (c.destination ?? '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
        // 화살표(⇄/→)는 raw 맵이 아니라 getTripType 으로 — 편도 전용 목적지(호주 등)는
        // 저장값과 무관하게 편도라서, raw 맵을 읽으면 "한국 ⇄ 호주"로 잘못 표시된다.
        return (
          <Link
            key={c.id}
            href={`/cases/${c.id}/journey`}
            style={{
              display: 'block',
              padding: '18px 18px',
              borderRadius: 14,
              background: 'var(--pm-card-soft)',
              textDecoration: 'none',
              color: 'var(--pm-ink)',
            }}
          >
            <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>{petName}</div>
            {tokens.length > 0 && (
              <div
                style={{
                  fontSize: 13,
                  color: 'var(--pm-ink-2)',
                  marginTop: 4,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                }}
              >
                {tokens.map((t, i) => {
                  const arrow = getTripType(c.data, t) === 'round' ? '⇄' : '→'
                  return (
                    <span key={t} style={{ display: 'inline-flex', alignItems: 'center' }}>
                      {i > 0 && (
                        <span style={{ margin: '0 8px', color: 'var(--pm-ink-3)' }}>·</span>
                      )}
                      한국 {arrow} {t}
                    </span>
                  )
                })}
              </div>
            )}
          </Link>
        )
      })}
    </div>
  )
}

function EmptyState() {
  return (
    <div
      className="pm-welcome-fade"
      style={{
        // main 본문 영역(100dvh − 상단 safe+48 − 하단 88)을 채워 세로 중앙 정렬.
        minHeight: 'calc(100dvh - var(--pm-top-inset) - 48px - 88px)',
        padding: '24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: 18,
      }}
    >
      <h1
        style={{
          fontFamily: 'var(--pm-font-display)',
          fontSize: 21,
          fontWeight: 500,
          letterSpacing: '-0.01em',
          lineHeight: 1.4,
          margin: 0,
          color: 'var(--pm-ink)',
        }}
      >
        펫무브에 오신 것을 환영합니다
      </h1>
      <Link
        href="/apply"
        style={{
          padding: '11px 22px',
          borderRadius: 999,
          background: 'var(--pm-accent)',
          color: 'var(--pm-surface)',
          fontSize: 13,
          fontWeight: 600,
          letterSpacing: '-0.005em',
          textDecoration: 'none',
        }}
      >
        시작하기
      </Link>
      {/* 사용 안내(/help/start) — 가이드가 가장 필요한 신규 사용자가 마주치는 자리.
          설정>지원에도 같은 링크가 있지만 거기는 '찾으러 오는 사람'용이다. */}
      <Link
        href="/help/start"
        style={{
          fontSize: 12.5,
          color: 'var(--pm-ink-3)',
          textDecoration: 'underline',
          textUnderlineOffset: 3,
        }}
      >
        처음이신가요? 사용 안내 보기
      </Link>
    </div>
  )
}

/**
 * 동물(반려동물)은 있는데 여정(목적지)이 하나도 없을 때 — '내 여정' 탭의 빈 상태.
 * 동물이 0마리인 EmptyState(환영)와 구분. 목적지 추가 진입로는 내 정보 → 반려동물.
 */
function NoJourneyState() {
  return (
    <div
      className="pm-fade-up"
      style={{
        minHeight: 'calc(100dvh - var(--pm-top-inset) - 48px - 88px)',
        padding: '24px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: 14,
      }}
    >
      <h1
        style={{
          fontFamily: 'var(--pm-font-display)',
          fontSize: 21,
          fontWeight: 500,
          letterSpacing: '-0.01em',
          lineHeight: 1.4,
          margin: 0,
          color: 'var(--pm-ink)',
        }}
      >
        아직 준비 중인 여정이 없어요
      </h1>
      <p style={{ fontSize: 14, color: 'var(--pm-ink-3)', margin: 0, lineHeight: 1.5 }}>
        여행지를 추가해보세요
      </p>
      <Link
        href="/me"
        style={{
          marginTop: 4,
          padding: '11px 22px',
          borderRadius: 999,
          background: 'var(--pm-accent)',
          color: 'var(--pm-surface)',
          fontSize: 13,
          fontWeight: 600,
          letterSpacing: '-0.005em',
          textDecoration: 'none',
        }}
      >
        반려동물 보기
      </Link>
    </div>
  )
}
