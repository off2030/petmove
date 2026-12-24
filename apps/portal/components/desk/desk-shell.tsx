'use client'

import dynamic from 'next/dynamic'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { JOURNEY_STEP_CATALOG, getStepsForCase, resolveDone } from '@petmove/domain'
import { useCase, useCases } from '@/components/portal-shell/case-data-provider'
import {
  readLastCaseId,
  readLastDest,
  writeLastCaseId,
  writeLastDest,
} from '@/components/portal-shell/last-case'
import { LogoMark } from '@/components/portal-shell/logo-mark'
import { useNavGuard } from '@/components/portal-shell/nav-guard'
import { isShellHref } from '@/components/portal-shell/tab-nav'
import { GUIDE_SCREENS } from '@/components/portal-shell/tab-host'
import { TabSkeleton } from '@/components/portal-shell/tab-skeleton'
import { activeDestinationView } from '@/lib/cases/active-destination'
import { buildDocsView } from '@/lib/docs/catalog'
import { hasJourney } from '@/lib/cases/journey-filter'

/**
 * PC 겉틀 — 운영자 전용 비공개 시안 (2026-12). DeskSwitch 가 넓은 화면에서만 mount.
 *
 * 원칙: **주소·데이터·화면 부품은 모바일과 같고 배치만 다르다.**
 *  - 주소: /cases/<id>/journey, /cases/<id>/journey/<stepId>, /me … 모바일과 동일. 화면 안의
 *    링크·저장 후 이동(replaceTab)이 전부 그대로 동작한다.
 *  - 데이터: 같은 CaseDataProvider(같은 계정·같은 케이스·Realtime).
 *  - 부품: JourneyTab·StepDetailScreen·DocsTab … 모바일 화면을 그대로 가져다 놓는다.
 *  - 배치: 모바일은 '목록 → 눌러서 상세'(한 번에 한 화면), PC 는 목록과 상세를 나란히.
 *
 * 겉틀: 윗줄 = 펫무브 페이지(www)와 이어지는 공통 메뉴(가이드·맡기기·문의 + 내 여정),
 *       아랫줄 = 내 여정 구역 메뉴(준비·서류·내 정보 + 설정). 하단 탭은 없다.
 *
 * 모바일 화면 부품 안의 position:fixed 요소(저장 바·되돌리기 토스트 등)는 칸(DeskPane)의
 * transform 이 컨테이닝 블록이 되어 **그 칸 안에** 붙는다 — 부품을 고치지 않고 칸에 가둔다.
 */

const WWW = 'https://www.petmove.co.kr'

// (next/dynamic 의 options 는 컴파일러 제약상 인라인 객체 리터럴이어야 한다 — tab-host 와 동일.)
const JourneyTab = dynamic(
  () => import('@/components/journey/journey-tab').then((m) => m.JourneyTab),
  { loading: () => <TabSkeleton rows={3} /> },
)
const StepDetailScreen = dynamic(
  () => import('@/components/journey/step-detail-screen').then((m) => m.StepDetailScreen),
  { loading: () => <TabSkeleton rows={3} /> },
)
const DocsTab = dynamic(() => import('@/components/cases/docs-tab').then((m) => m.DocsTab), {
  loading: () => <TabSkeleton rows={3} />,
})
const DocDetailScreen = dynamic(
  () => import('@/components/cases/doc-detail-screen').then((m) => m.DocDetailScreen),
  { loading: () => <TabSkeleton rows={3} /> },
)
const ServicesView = dynamic(
  () => import('@/components/services/services-view').then((m) => m.ServicesView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const SettingsHubView = dynamic(
  () => import('@/components/me/settings-hub-view').then((m) => m.SettingsHubView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const SettingsView = dynamic(
  () => import('@/components/settings/settings-view').then((m) => m.SettingsView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const GuardianEditView = dynamic(
  () => import('@/components/me/guardian-edit-view').then((m) => m.GuardianEditView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const AnimalEditView = dynamic(
  () => import('@/components/me/animal-edit-view').then((m) => m.AnimalEditView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const AccountDeleteView = dynamic(
  () => import('@/components/settings/account-delete-view').then((m) => m.AccountDeleteView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const CasesHubScreen = dynamic(
  () => import('@/components/cases/cases-hub-screen').then((m) => m.CasesHubScreen),
  { loading: () => <TabSkeleton rows={3} /> },
)
const FeedbackScreen = dynamic(
  () => import('@/components/feedback/feedback-screen').then((m) => m.FeedbackScreen),
  { loading: () => <TabSkeleton rows={3} /> },
)

// ── 주소 → 화면 판정 (tab-host 의 paneFromPath·detailFromPath 와 같은 주소 체계) ──
type Section =
  | { kind: 'journey'; caseId: string; stepId: string | null }
  | { kind: 'docs'; caseId: string; docId: string | null }
  | { kind: 'me'; detail: 'none' | 'guardian' | 'route' | { animal: string } }
  | { kind: 'settings'; detail: 'none' | 'account-delete' }
  | { kind: 'services' }
  | { kind: 'cases' }
  | { kind: 'feedback'; caseId: string }
  | { kind: 'guide'; slug: string }
  | { kind: 'other' }

function sectionFromPath(pathname: string): Section {
  if (pathname === '/me') return { kind: 'me', detail: 'none' }
  if (pathname === '/me/guardian') return { kind: 'me', detail: 'guardian' }
  const animal = pathname.match(/^\/me\/animal\/([^/]+)\/?$/)
  if (animal) return { kind: 'me', detail: { animal: animal[1] } }
  if (pathname.startsWith('/me/')) return { kind: 'me', detail: 'route' }
  if (pathname === '/settings') return { kind: 'settings', detail: 'none' }
  if (pathname === '/settings/account-delete') return { kind: 'settings', detail: 'account-delete' }
  if (pathname === '/services') return { kind: 'services' }
  if (pathname === '/cases') return { kind: 'cases' }
  const guide = pathname.match(/^\/guide\/([^/]+)\/?$/)
  if (guide && GUIDE_SCREENS[guide[1]]) return { kind: 'guide', slug: guide[1] }
  const feedback = pathname.match(/^\/cases\/([^/]+)\/feedback\/?$/)
  if (feedback) return { kind: 'feedback', caseId: feedback[1] }
  const c = pathname.match(/^\/cases\/([^/]+)\/(journey|docs)(?:\/([^/]+))?\/?$/)
  if (c && c[1] !== 'page') {
    return c[2] === 'journey'
      ? { kind: 'journey', caseId: c[1], stepId: c[3] ?? null }
      : { kind: 'docs', caseId: c[1], docId: c[3] ?? null }
  }
  return { kind: 'other' }
}

export function DeskShell({
  preview = false,
  children,
}: {
  preview?: boolean
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { cases } = useCases()
  const navGuard = useNavGuard()

  const section = sectionFromPath(pathname)
  const urlCaseId = section.kind === 'journey' || section.kind === 'docs' ? section.caseId : null
  const destInUrl = searchParams.get('dest')

  // 셸 주소 링크는 pushState 로 — TabHost 의 전역 인터셉터와 같은 규약(이 겉틀에선 TabHost 가
  // mount 되지 않으므로 여기서 맡는다). 미저장 가드(navGuard)도 동일하게 거친다.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.('a')
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return
      const href = a.getAttribute('href')
      if (!href || !href.startsWith('/') || !isShellHref(href)) return
      e.preventDefault()
      const go = () => {
        if (href !== window.location.pathname + window.location.search) {
          window.history.pushState(null, '', href)
        }
      }
      if (navGuard) navGuard.guard(go)
      else go()
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [navGuard])

  // 마지막으로 본 동물·목적지 기억 — 모바일에선 BottomNav 가 하던 일(같은 sessionStorage 키).
  const [remembered, setRemembered] = useState<{ id: string; dest: string | null } | null>(null)
  useEffect(() => {
    if (urlCaseId) {
      writeLastCaseId(urlCaseId)
      if (destInUrl) writeLastDest(urlCaseId, destInUrl)
      setRemembered({ id: urlCaseId, dest: destInUrl ?? readLastDest(urlCaseId) })
    } else {
      const id = readLastCaseId()
      if (id) setRemembered((prev) => (prev?.id === id ? prev : { id, dest: readLastDest(id) }))
    }
  }, [urlCaseId, destInUrl])

  // 메뉴가 가리킬 동물 — URL > 마지막으로 본 동물(유효할 때) > 첫 여정 동물.
  const journeyCases = cases.filter(hasJourney)
  const candidate = urlCaseId ?? remembered?.id ?? null
  const navCaseId =
    candidate && journeyCases.some((c) => c.id === candidate)
      ? candidate
      : journeyCases[0]?.id ?? null
  const navDest =
    urlCaseId && navCaseId === urlCaseId
      ? destInUrl ?? (remembered?.id === urlCaseId ? remembered.dest : null)
      : remembered && remembered.id === navCaseId
        ? remembered.dest
        : null
  const destQuery = navDest ? `?dest=${encodeURIComponent(navDest)}` : ''
  const journeyHref = navCaseId ? `/cases/${navCaseId}/journey${destQuery}` : '/cases'
  const docsHref = navCaseId ? `/cases/${navCaseId}/docs${destQuery}` : '/cases'

  // 화면 안 목적지(?dest=) — URL 에 없으면 그 동물의 마지막 목적지.
  const paneDest = urlCaseId
    ? destInUrl ?? (remembered?.id === urlCaseId ? remembered.dest : null)
    : null

  const onboarding = cases.length === 0
  const inServices = section.kind === 'services'
  const go = (href: string) => (e: React.MouseEvent) => {
    if (e.defaultPrevented) return // 인터셉터가 처리(셸 주소)
    e.preventDefault()
    if (href !== window.location.pathname + window.location.search) router.push(href)
  }

  const body = (
    <main style={{ flex: 1, minHeight: 0, position: 'relative' }}>
      {section.kind === 'journey' && (
        <JourneyDesk
          key={section.caseId}
          caseId={section.caseId}
          stepId={section.stepId}
          dest={paneDest}
        />
      )}
      {section.kind === 'docs' && (
        <DocsDesk
          key={section.caseId}
          caseId={section.caseId}
          docId={section.docId}
          dest={paneDest}
        />
      )}
      {section.kind === 'me' && (
        <Split
          left={<SettingsHubView />}
          right={
            // 아무것도 고르지 않았으면 보호자 편집을 연다 — 오른쪽 칸을 비워 두지 않는다.
            section.detail === 'route' ? (
              children
            ) : typeof section.detail === 'object' ? (
              <AnimalDetail key={section.detail.animal} caseId={section.detail.animal} />
            ) : (
              <GuardianDetail />
            )
          }
          selectedHref={
            typeof section.detail === 'object'
              ? `/me/animal/${section.detail.animal}`
              : section.detail === 'route'
                ? pathname
                : '/me/guardian'
          }
        />
      )}
      {section.kind === 'settings' && (
        <Single surface>
          {section.detail === 'account-delete' ? <AccountDeleteView /> : <SettingsView />}
        </Single>
      )}
      {section.kind === 'services' && (
        <Single wide>
          {/* 서비스 카드를 2칸으로 나란히 — 모바일은 세로 한 줄(인라인 flex)이라 !important. */}
          <style>{`
            .pm-desk .pm-svc-offers {
              display: grid !important;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 18px !important;
              align-items: stretch;
            }
          `}</style>
          <ServicesView caseId={navCaseId} dest={navDest} />
        </Single>
      )}
      {section.kind === 'cases' && (
        <Single>
          <CasesHubScreen />
        </Single>
      )}
      {section.kind === 'feedback' && (
        <Single>
          <FeedbackScreen
            caseId={section.caseId}
            dest={searchParams.get('dest')}
            rating={searchParams.get('rating')}
          />
        </Single>
      )}
      {section.kind === 'guide' &&
        (() => {
          const Guide = GUIDE_SCREENS[section.slug]
          return <Single>{Guide ? <Guide /> : null}</Single>
        })()}
      {section.kind === 'other' && <Single>{children}</Single>}
    </main>
  )

  return (
    <div
      className="pm-desk"
      style={{
        background: 'var(--pm-bg)',
        color: 'var(--pm-ink)',
        height: '100dvh',
        minHeight: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        // 모바일 부품의 저장 바가 하단 탭 자리(53px)를 비워 두는 값 — PC 엔 하단 탭이 없다.
        ['--pm-nav-clear' as string]: '0px',
      }}
    >
      {/* 윗줄 — 펫무브 페이지(www)와 같은 메뉴. 내 여정 구역에선 '내 여정' 이 켜진다. */}
      <header
        style={{
          flexShrink: 0,
          background: 'var(--pm-surface)',
          borderBottom: '.5px solid var(--pm-line)',
        }}
      >
        <div style={{ ...container, height: 60, display: 'flex', alignItems: 'center', gap: 36 }}>
          <a
            href={journeyHref}
            onClick={go(journeyHref)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontWeight: 700,
              fontSize: 18,
              letterSpacing: '0.02em',
              color: 'var(--pm-ink)',
              textDecoration: 'none',
            }}
          >
            <LogoMark size={26} />
            <span>펫무브</span>
          </a>
          <nav style={{ display: 'flex', alignItems: 'center', gap: 28, fontSize: 15 }}>
            <a href={`${WWW}/guide/`} style={topLink(false)}>
              가이드
            </a>
            <a href="/services" onClick={go('/services')} style={topLink(inServices)}>
              맡기기
            </a>
            <a href={`${WWW}/contact/`} style={topLink(false)}>
              문의
            </a>
          </nav>
          <span style={{ flex: 1 }} />
          <span
            title="운영자 계정으로 로그인했을 때만 보이는 PC 화면 시안이에요"
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--pm-ink-2)',
              background: 'var(--pm-bg)',
              border: '.5px solid var(--pm-line-2)',
              borderRadius: 999,
              padding: '4px 10px',
            }}
          >
            비공개 시안
          </span>
          <a
            href={journeyHref}
            onClick={go(journeyHref)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              height: 36,
              padding: '0 16px',
              borderRadius: 999,
              fontSize: 14,
              fontWeight: 700,
              textDecoration: 'none',
              // 내 여정 구역 안 = 채움(현재 위치), 밖(맡기기) = 테두리(돌아가는 길).
              background: inServices ? 'transparent' : 'var(--pm-accent)',
              color: inServices ? 'var(--pm-ink)' : '#fff',
              border: inServices ? '1px solid var(--pm-line-2)' : '1px solid var(--pm-accent)',
            }}
          >
            내 여정
          </a>
        </div>
        {/* 아랫줄 — 내 여정 구역 메뉴. 공개 성격의 맡기기와 동물 등록 전(환영)엔 숨긴다. */}
        {!inServices && !onboarding && (
          <div
            style={{
              ...container,
              height: 46,
              display: 'flex',
              alignItems: 'stretch',
              gap: 28,
              borderTop: '.5px solid var(--pm-line)',
            }}
          >
            <a href={journeyHref} onClick={go(journeyHref)} style={subLink(section.kind === 'journey')}>
              준비
            </a>
            <a href={docsHref} onClick={go(docsHref)} style={subLink(section.kind === 'docs')}>
              서류
            </a>
            <a href="/me" onClick={go('/me')} style={subLink(section.kind === 'me')}>
              내 정보
            </a>
            <span style={{ flex: 1 }} />
            <a href="/settings" onClick={go('/settings')} style={subLink(section.kind === 'settings')}>
              설정
            </a>
          </div>
        )}
        {onboarding && (
          <div
            style={{
              ...container,
              height: 46,
              display: 'flex',
              alignItems: 'stretch',
              justifyContent: 'flex-end',
              borderTop: '.5px solid var(--pm-line)',
            }}
          >
            <a href="/settings" onClick={go('/settings')} style={subLink(section.kind === 'settings')}>
              설정
            </a>
          </div>
        )}
      </header>
      {preview ? (
        <div className="pm-preview-ro" style={{ display: 'contents' }}>
          {body}
        </div>
      ) : (
        body
      )}
    </div>
  )
}

// ── 겉틀 치수·링크 스타일 ──
const container: React.CSSProperties = {
  width: '100%',
  maxWidth: 1240,
  margin: '0 auto',
  padding: '0 32px',
  boxSizing: 'border-box',
}

function topLink(active: boolean): React.CSSProperties {
  return {
    color: active ? 'var(--pm-ink)' : 'var(--pm-ink-2)',
    fontWeight: active ? 700 : 500,
    textDecoration: 'none',
  }
}

function subLink(active: boolean): React.CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    fontSize: 14.5,
    fontWeight: active ? 700 : 500,
    color: active ? 'var(--pm-ink)' : 'var(--pm-ink-2)',
    textDecoration: 'none',
    // 켜진 메뉴 = 잉크 밑줄(하단 탭의 '잉크 반전' 문법을 줄 하나로 옮김).
    boxShadow: active ? 'inset 0 -2px 0 var(--pm-ink)' : 'none',
  }
}

/**
 * 한 칸 — 모바일 화면 부품 하나가 들어가는 자리. 바깥(transform)이 fixed 요소의 컨테이닝
 * 블록이 되어 저장 바·토스트가 이 칸 안에 붙고, 안쪽만 스크롤한다.
 */
function DeskPane({
  surface = false,
  className,
  children,
}: {
  surface?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={className}
      style={{
        position: 'relative',
        minWidth: 0,
        height: '100%',
        overflow: 'hidden',
        transform: 'translateZ(0)',
        background: surface ? 'var(--pm-surface)' : undefined,
      }}
    >
      <div style={{ height: '100%', overflowY: 'auto', overscrollBehaviorY: 'contain' }}>
        {children}
      </div>
    </div>
  )
}

/** 목록(왼쪽) + 상세(오른쪽) 나란히. selectedHref = 왼쪽 목록에서 지금 열린 행 표시용. */
function Split({
  left,
  right,
  selectedHref,
}: {
  left: React.ReactNode
  right: React.ReactNode
  selectedHref: string | null
}) {
  return (
    <div
      style={{
        ...container,
        height: '100%',
        display: 'grid',
        gridTemplateColumns: 'minmax(360px, 440px) minmax(0, 1fr)',
      }}
    >
      {/* 지금 열린 행 표시 — 부품을 고치지 않고 href 로 짚는다(?dest 유무 둘 다). */}
      {selectedHref && (
        <style>{`
          .pm-desk-list a[href="${selectedHref}"],
          .pm-desk-list a[href^="${selectedHref}?"] {
            background-color: var(--pm-accent-soft) !important;
            box-shadow: 0 0 0 8px var(--pm-accent-soft);
            border-radius: 6px;
          }
        `}</style>
      )}
      <DeskPane className="pm-desk-list">{left}</DeskPane>
      <div style={{ minWidth: 0, height: '100%', borderLeft: '.5px solid var(--pm-line)' }}>
        <DeskPane>
          <div style={{ maxWidth: 720, margin: '0 auto', minHeight: '100%' }}>{right}</div>
        </DeskPane>
      </div>
    </div>
  )
}

/** 한 칸짜리 화면 — 가운데 정렬. */
function Single({
  surface = false,
  wide = false,
  children,
}: {
  surface?: boolean
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <DeskPane surface={surface}>
      <div style={{ maxWidth: wide ? 980 : 640, margin: '0 auto', minHeight: '100%' }}>
        {children}
      </div>
    </DeskPane>
  )
}

/** 준비 — 왼쪽 단계 목록, 오른쪽 단계 상세. 주소에 단계가 없으면 '다음 할 일'을 연다. */
function JourneyDesk({
  caseId,
  stepId,
  dest,
}: {
  caseId: string
  stepId: string | null
  dest: string | null
}) {
  const caseRow = useCase(caseId)
  let shownStepId = stepId
  if (!shownStepId && caseRow && hasJourney(caseRow)) {
    // 서류 체크리스트는 상세 화면이 없다(서류 메뉴로 보냄) — 후보에서 뺀다.
    const view = activeDestinationView(caseRow, dest)
    const steps = getStepsForCase(JOURNEY_STEP_CATALOG, view).filter(
      (s) => s.id !== 'document-checklist',
    )
    shownStepId = (steps.find((s) => !resolveDone(s.done, view)) ?? steps[0])?.id ?? null
  }
  return (
    <Split
      left={<JourneyTab caseId={caseId} dest={dest} active />}
      right={
        shownStepId ? (
          <StepDetailScreen key={shownStepId} caseId={caseId} stepId={shownStepId} dest={dest} />
        ) : (
          <Hint icon="list" title="단계를 선택하세요" body="왼쪽 준비 단계를 누르면 여기에 내용이 열려요" />
        )
      }
      selectedHref={shownStepId ? `/cases/${caseId}/journey/${shownStepId}` : null}
    />
  )
}

/** 서류 — 왼쪽 서류 목록, 오른쪽 서류 내용. 주소에 서류가 없으면 첫 필수 서류를 연다. */
function DocsDesk({
  caseId,
  docId,
  dest,
}: {
  caseId: string
  docId: string | null
  dest: string | null
}) {
  const caseRow = useCase(caseId)
  let shownDocId = docId
  if (!shownDocId && caseRow && hasJourney(caseRow)) {
    shownDocId = buildDocsView(caseRow, dest).requiredDocs?.[0]?.id ?? null
  }
  return (
    <Split
      left={<DocsTab caseId={caseId} dest={dest} active />}
      right={
        shownDocId ? (
          <DocDetailScreen key={shownDocId} caseId={caseId} docId={shownDocId} dest={dest} />
        ) : (
          <Hint icon="doc" title="서류를 선택하세요" body="왼쪽 목록에서 서류를 누르면 여기에 내용이 열려요" />
        )
      }
      selectedHref={shownDocId ? `/cases/${caseId}/docs/${shownDocId}` : null}
    />
  )
}

/** 보호자 편집 — tab-host 의 GuardianDetail 과 같은 가드. */
function GuardianDetail() {
  const { cases } = useCases()
  if (cases.length === 0) return <Hint icon="user" title="보호자" body="먼저 반려동물을 등록하세요" />
  return <GuardianEditView />
}

/** 동물 편집 — 케이스가 없으면(삭제 직후 등) 내 정보로 복귀. tab-host 의 AnimalDetail 과 동일. */
function AnimalDetail({ caseId }: { caseId: string }) {
  const caseRow = useCase(caseId)
  useEffect(() => {
    if (!caseRow) window.history.replaceState(null, '', '/me')
  }, [caseRow])
  if (!caseRow) return null
  return <AnimalEditView caseRow={caseRow} caseId={caseId} />
}

/** 오른쪽 칸이 비었을 때의 안내. */
function Hint({ icon, title, body }: { icon: 'list' | 'doc' | 'user'; title: string; body: string }) {
  const p = {
    width: 26,
    height: 26,
    viewBox: '0 0 24 24',
    fill: 'none' as const,
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  return (
    <div
      style={{
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: 32,
        textAlign: 'center',
        color: 'var(--pm-ink-3)',
      }}
    >
      {icon === 'list' && (
        <svg {...p}>
          <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
        </svg>
      )}
      {icon === 'doc' && (
        <svg {...p}>
          <path d="M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8z" />
          <path d="M14 3v3.5A1.5 1.5 0 0 0 15.5 8H19M9 14.5h6" />
        </svg>
      )}
      {icon === 'user' && (
        <svg {...p}>
          <circle cx="12" cy="8" r="3.6" />
          <path d="M4.8 20a7.2 7.2 0 0 1 14.4 0" />
        </svg>
      )}
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--pm-ink-2)' }}>{title}</div>
      <div style={{ fontSize: 14 }}>{body}</div>
    </div>
  )
}
