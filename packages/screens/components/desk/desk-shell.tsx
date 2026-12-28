'use client'

import dynamic from 'next/dynamic'
import { usePathname, useRouter, useSearchParams } from '@petmove/screens/lib/nav'
import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import { JOURNEY_STEP_CATALOG, getStepsForCase, resolveDone } from '@petmove/domain'
import { useCase, useCases } from '@petmove/screens/components/portal-shell/case-data-provider'
import {
  readLastCaseId,
  readLastDest,
  writeLastCaseId,
  writeLastDest,
} from '@petmove/screens/components/portal-shell/last-case'
import { LogoMark } from '@petmove/screens/components/portal-shell/logo-mark'
import { useNavGuard } from '@petmove/screens/components/portal-shell/nav-guard'
import { isShellHref } from '@petmove/screens/components/portal-shell/tab-nav'
import { APP_BASE, currentAppHref, stripBase, withBase } from '@petmove/screens/lib/route-base'
import { GUIDE_SCREENS } from '@petmove/screens/components/portal-shell/tab-host'
import { TabSkeleton } from '@petmove/screens/components/portal-shell/tab-skeleton'
import { activeDestinationView } from '@petmove/screens/lib/cases/active-destination'
import { buildDocsView } from '@petmove/screens/lib/docs/catalog'
import { hasJourney } from '@petmove/screens/lib/cases/journey-filter'
import { demoSignOut } from '@petmove/screens/lib/supabase/demo-session'
import { signOut } from '@petmove/screens/lib/actions/profile'
import {
  EMBED_GO_MESSAGE,
  EMBED_SECTION_MESSAGE,
  isEmbedHostOrigin,
  useEmbedded,
} from '@petmove/screens/lib/desk/embedded'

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
 * 겉틀: 메뉴 두 줄(2026-12-25 — 한 줄로 줄였던 것을 되돌림). 윗줄 = 펫무브 페이지(www)와
 *       이어지는 공통 메뉴(가이드·맡기기·문의 + 내 여정), 아랫줄 = 내 여정 구역 메뉴(준비·서류·
 *       내 정보 + 계정 메뉴: 설정·로그아웃). 하단 탭은 없다. 펫무브 페이지 안에 끼워져 열리면
 *       윗줄은 바깥 페이지가 그린다(lib/desk/embedded.ts).
 * 준비·서류 = 왼쪽 목록(준비 목록의 사진·간격은 모바일 화면과 같다) + 오른쪽 상세.
 *       오른쪽 칸에선 '뒤로 가기' 링크를 숨기고(목록이 옆에 있다), 파일을 끌어다 놓으면 첨부된다.
 *
 * 모바일 화면 부품 안의 position:fixed 요소(저장 바·되돌리기 토스트 등)는 칸(DeskPane)의
 * transform 이 컨테이닝 블록이 되어 **그 칸 안에** 붙는다 — 부품을 고치지 않고 칸에 가둔다.
 */

const WWW = 'https://www.petmove.co.kr'

// (next/dynamic 의 options 는 컴파일러 제약상 인라인 객체 리터럴이어야 한다 — tab-host 와 동일.)
const JourneyTab = dynamic(
  () => import('@petmove/screens/components/journey/journey-tab').then((m) => m.JourneyTab),
  { loading: () => <TabSkeleton rows={3} /> },
)
const StepDetailScreen = dynamic(
  () => import('@petmove/screens/components/journey/step-detail-screen').then((m) => m.StepDetailScreen),
  { loading: () => <TabSkeleton rows={3} /> },
)
const DocsTab = dynamic(() => import('@petmove/screens/components/cases/docs-tab').then((m) => m.DocsTab), {
  loading: () => <TabSkeleton rows={3} />,
})
const DocDetailScreen = dynamic(
  () => import('@petmove/screens/components/cases/doc-detail-screen').then((m) => m.DocDetailScreen),
  { loading: () => <TabSkeleton rows={3} /> },
)
const ServicesView = dynamic(
  () => import('@petmove/screens/components/services/services-view').then((m) => m.ServicesView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const SettingsHubView = dynamic(
  () => import('@petmove/screens/components/me/settings-hub-view').then((m) => m.SettingsHubView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const SettingsView = dynamic(
  () => import('@petmove/screens/components/settings/settings-view').then((m) => m.SettingsView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const GuardianEditView = dynamic(
  () => import('@petmove/screens/components/me/guardian-edit-view').then((m) => m.GuardianEditView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const AnimalEditView = dynamic(
  () => import('@petmove/screens/components/me/animal-edit-view').then((m) => m.AnimalEditView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const AccountDeleteView = dynamic(
  () => import('@petmove/screens/components/settings/account-delete-view').then((m) => m.AccountDeleteView),
  { loading: () => <TabSkeleton rows={3} /> },
)
const CasesHubScreen = dynamic(
  () => import('@petmove/screens/components/cases/cases-hub-screen').then((m) => m.CasesHubScreen),
  { loading: () => <TabSkeleton rows={3} /> },
)
const FeedbackScreen = dynamic(
  () => import('@petmove/screens/components/feedback/feedback-screen').then((m) => m.FeedbackScreen),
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
  hosted = false,
  children,
}: {
  preview?: boolean
  /**
   * 펫무브 페이지(apps/www)가 이 겉틀을 자기 페이지 안에 직접 그릴 때 — 메뉴 윗줄은 그 페이지가
   * 그리므로 아랫줄만 그리고, 폭과 높이를 그 페이지에 맞춘다(윗줄 높이 = --pm-host-top).
   * 끼워 넣기(iframe, embedded)와 겉모습은 같고, 창 사이 신호(postMessage)만 쓰지 않는다.
   */
  hosted?: boolean
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { cases, profile, userEmail } = useCases()
  const navGuard = useNavGuard()
  // 펫무브 페이지(www) 안에 끼워져 열렸는지 — 개편 데모의 '내 여정' 화면.
  const embedded = useEmbedded()
  // 메뉴 윗줄을 바깥(펫무브 페이지)이 그리는 경우 — 끼워졌거나, 그 페이지가 직접 그리거나.
  const outerChrome = embedded || hosted

  // 끼워져 있을 때: 앱 밖(펫무브 페이지 등)으로 가는 링크는 바깥 창 전체를 바꾼다.
  // 그대로 두면 끼운 칸 안에 사이트가 또 뜬다(게다가 www 는 끼워 넣기를 막아 빈 칸이 된다).
  useEffect(() => {
    if (!embedded) return
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a')
      if (!a || a.target) return
      const href = a.getAttribute('href')
      if (!href || !/^https?:\/\//.test(href)) return
      try {
        if (new URL(href).origin !== window.location.origin) a.target = '_top'
      } catch {
        // 주소가 깨진 링크는 건드리지 않는다.
      }
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [embedded])

  const section = sectionFromPath(pathname)
  const urlCaseId = section.kind === 'journey' || section.kind === 'docs' ? section.caseId : null
  const destInUrl = searchParams.get('dest')

  // 셸 주소 링크는 pushState 로 — TabHost 의 전역 인터셉터와 같은 규약(이 겉틀에선 TabHost 가
  // mount 되지 않으므로 여기서 맡는다). 미저장 가드(navGuard)도 동일하게 거친다.
  // 이 겉틀이 화면에서 빠진 뒤엔 클릭을 가로채지 않는다. 아래 클릭 처리기는 화면이 빠지고도
  // 아주 잠깐(effect 정리 전) 살아 있어서, 그 순간에 바깥 메뉴(펫무브 페이지의 '내 여정')를 누르면
  // 주소만 바꾸고 진짜 이동을 막아 화면이 그대로 남았다. layout effect 정리는 화면이 빠질 때 바로 돈다.
  const aliveRef = useRef(true)
  useLayoutEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!aliveRef.current) return
      if (e.defaultPrevented || e.button !== 0) return
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.('a')
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return
      const raw = a.getAttribute('href')
      if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return
      // 화면 부품의 링크는 앱 기준 주소(/cases/…)다. 구역 아래에 얹혔을 땐(APP_BASE) 앞부분이
      // 붙은 것(Link)과 안 붙은 것(<a>)이 섞여 있으니 앱 기준으로 맞춰서 본다.
      const href = stripBase(raw)
      if (APP_BASE && !a.closest('.pm-desk') && !raw.startsWith(APP_BASE + '/')) return
      if (isShellHref(href)) {
        e.preventDefault()
        const go = () => {
          if (href !== currentAppHref()) window.history.pushState(null, '', withBase(href))
        }
        if (navGuard) navGuard.guard(go)
        else go()
        return
      }
      // 구역 아래에 얹혔을 때만: 셸 주소가 아닌 앱 주소(<a href="/me/vet"> 등)도 구역 안으로 보낸다.
      // 그대로 두면 구역 밖 주소(사이트의 /me/vet)로 나가 버린다. 앱(base 없음)은 종전 그대로.
      if (APP_BASE && a.closest('.pm-desk')) {
        e.preventDefault()
        const go = () => router.push(href)
        if (navGuard) navGuard.guard(go)
        else go()
      }
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [navGuard, router])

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

  // 펫무브 페이지가 직접 그릴 때: 구역 첫 주소(앱 기준 '/')엔 그릴 화면이 없다 — 내 케이스로 넘긴다.
  // (앱에서는 '/' 가 서버에서 /cases 로 넘어가므로 이 겉틀까지 오지 않는다.)
  useEffect(() => {
    if (hosted && pathname === '/') router.replace('/cases')
  }, [hosted, pathname, router])

  const onboarding = cases.length === 0
  const inServices = section.kind === 'services'
  const go = (href: string) => (e: React.MouseEvent) => {
    if (e.defaultPrevented) return // 인터셉터가 처리(셸 주소)
    e.preventDefault()
    if (href !== currentAppHref()) router.push(href)
  }

  // 끼워져 있을 때 바깥 페이지(윗줄을 그리는 쪽)와 주고받는 신호.
  //  - 보낸다: 지금 맡기기 화면인지 — 바깥 윗줄이 '맡기기' / '내 여정' 중 어디를 켤지 안다.
  //  - 받는다: 바깥 윗줄의 '맡기기' · '내 여정' 을 눌렀다 — 이 안에서 그 화면으로 간다.
  useEffect(() => {
    if (!embedded) return
    window.parent.postMessage({ type: EMBED_SECTION_MESSAGE, services: inServices }, '*')
  }, [embedded, inServices])
  useEffect(() => {
    if (!embedded) return
    const onMessage = (e: MessageEvent) => {
      if (!isEmbedHostOrigin(e.origin)) return
      const data = e.data as { type?: string; to?: string } | null
      if (data?.type !== EMBED_GO_MESSAGE) return
      const href = data.to === 'services' ? '/services' : journeyHref
      const move = () => {
        if (href !== currentAppHref()) router.push(href)
      }
      if (navGuard) navGuard.guard(move)
      else move()
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [embedded, journeyHref, navGuard, router])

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
          return <Single>{Guide ? <Guide /> : children}</Single>
        })()}
      {section.kind === 'other' && <Single>{children}</Single>}
    </main>
  )

  return (
    <div
      className="pm-desk"
      data-detail={hosted && (
        (section.kind === 'journey' && !!section.stepId) ||
        (section.kind === 'docs' && !!section.docId) ||
        (section.kind === 'me' && section.detail !== 'none')
      ) ? 'open' : undefined}
      style={{
        background: 'var(--pm-bg)',
        color: 'var(--pm-ink)',
        // 펫무브 페이지가 직접 그릴 땐 그 페이지의 윗줄 아래만 쓴다.
        height: hosted ? 'calc(100dvh - var(--pm-host-top, 0px))' : '100dvh',
        minHeight: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        // 모바일 부품의 저장 바가 하단 탭 자리(53px)를 비워 두는 값 — PC 엔 하단 탭이 없다.
        ['--pm-nav-clear' as string]: '0px',
        ...(outerChrome
          ? {
              // 폭은 얹은 쪽 페이지가 --pm-host-max 로 정한다(없으면 1080).
              ['--pm-desk-max' as string]: 'var(--pm-host-max, 1080px)',
              ['--pm-desk-pad' as string]: '24px',
            }
          : null),
      }}
    >
      {/* 메뉴 두 줄.
          윗줄 = 펫무브 페이지(www)와 같은 메뉴(가이드 · 맡기기 · 문의 + 내 여정). 내 여정 구역에선
                 '내 여정'이 켜진다. 펫무브 페이지 안에 끼워져 열렸을 땐(embedded) 바깥 페이지가
                 이 줄을 그리므로 여기선 그리지 않는다 — 같은 줄이 두 번 나오지 않게.
          아랫줄 = 내 여정 구역 메뉴(준비 · 서류 · 내 정보 + 계정). 맡기기 화면에선 숨긴다. */}
      <header
        style={{
          flexShrink: 0,
          background: 'var(--pm-surface)',
          borderBottom: '.5px solid var(--pm-line)',
          position: 'relative',
          zIndex: 30,
          // 끼워진 맡기기 화면엔 그릴 줄이 없다 — 빈 머리줄의 밑선만 남지 않게 통째로 감춘다.
          display: outerChrome && inServices ? 'none' : undefined,
        }}
      >
        {!outerChrome && (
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
              <a href={withBase('/services')} onClick={go('/services')} style={topLink(inServices)}>
                맡기기
              </a>
              <a href={`${WWW}/contact/`} style={topLink(false)}>
                문의
              </a>
            </nav>
            <span style={{ flex: 1 }} />
            <span
              title="아직 공개하지 않은 PC 화면 시안이에요"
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
        )}
        {!inServices && (
          <div
            style={{
              ...container,
              height: 46,
              display: 'flex',
              alignItems: 'stretch',
              gap: 28,
              borderTop: outerChrome ? 'none' : '.5px solid var(--pm-line)',
            }}
          >
            {!onboarding && (
              <>
                <a href={withBase(journeyHref)} onClick={go(journeyHref)} style={subLink(section.kind === 'journey')}>
                  준비
                </a>
                <a href={withBase(docsHref)} onClick={go(docsHref)} style={subLink(section.kind === 'docs')}>
                  서류
                </a>
                <a href={withBase('/me')} onClick={go('/me')} style={subLink(section.kind === 'me')}>
                  내 정보
                </a>
              </>
            )}
            <span style={{ flex: 1 }} />
            <div style={{ display: 'flex', alignItems: 'center', fontSize: 14 }}>
              <AccountMenu
                name={profile?.display_name ?? null}
                email={userEmail}
                settingsActive={section.kind === 'settings'}
                onSettings={go('/settings')}
              />
            </div>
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
// 폭·좌우 여백은 변수로 — 펫무브 페이지 안에 끼워졌을 땐 그 페이지의 폭(1080 · 24)에 맞춰
// 바깥 윗줄과 세로 선이 이어지게 한다(겉틀 루트가 변수를 바꾼다).
const container: React.CSSProperties = {
  width: '100%',
  maxWidth: 'var(--pm-desk-max, 1240px)',
  margin: '0 auto',
  padding: '0 var(--pm-desk-pad, 32px)',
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
    fontSize: 15,
    fontWeight: active ? 700 : 500,
    color: active ? 'var(--pm-ink)' : 'var(--pm-ink-2)',
    textDecoration: 'none',
    // 켜진 메뉴 = 잉크 밑줄(하단 탭의 '잉크 반전' 문법을 줄 하나로 옮김). inset 그림자는
    // 배율 150% 화면에서 양옆에 가는 선이 비쳐 실제 테두리로 그린다.
    boxSizing: 'border-box',
    borderTop: '2px solid transparent',
    borderBottom: `2px solid ${active ? 'var(--pm-ink)' : 'transparent'}`,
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
      {/* 스크롤 막대 자리는 늘 비워 둔다 — 내용이 짧은 화면(서류 상세)만 막대가 없어 16px 넓게 그려지면
          탭을 오갈 때 카드 오른쪽 끝이 들쭉날쭉하다. */}
      <div
        style={{
          height: '100%',
          overflowY: 'auto',
          overscrollBehaviorY: 'contain',
          scrollbarGutter: 'stable',
        }}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * 왼쪽 목록에서 지금 열린 행을 짚는 선택자. 앱에선 href 가 앱 기준 주소 그대로다.
 * 구역 아래에 얹혔을 땐(APP_BASE) 링크에 앞부분이 붙고, 얹는 쪽 설정에 따라 끝에 `/` 가 붙기도 한다.
 */
function selectedRowSelector(href: string): string {
  const targets = APP_BASE ? [href, withBase(href), `${withBase(href)}/`] : [href]
  return targets
    .flatMap((h) => [`.pm-desk-list a[href="${h}"]`, `.pm-desk-list a[href^="${h}?"]`])
    .join(',\n          ')
}

/**
 * 목록(왼쪽) + 상세(오른쪽) 나란히. selectedHref = 왼쪽 목록에서 지금 열린 행 표시용.
 *  - tight: 세로 선으로 이어진 목록(준비 단계) — 켜진 행 표시가 위아래 행을 덮지 않게 좌우로만 번진다.
 *  - dropUpload: 오른쪽 칸에 파일을 끌어다 놓으면 그 화면의 '파일 추가'로 넘긴다(준비·서류).
 */
function Split({
  left,
  right,
  selectedHref,
  tight = false,
  dropUpload = false,
}: {
  left: React.ReactNode
  right: React.ReactNode
  selectedHref: string | null
  tight?: boolean
  dropUpload?: boolean
}) {
  return (
    <div
      className="pm-split"
      style={{
        ...container,
        height: '100%',
        display: 'grid',
        gridTemplateColumns: 'minmax(340px, 400px) minmax(0, 1fr)',
        // 줄 높이를 화면 높이에 묶는다 — 안 묶으면 줄이 오른쪽 칸 내용만큼 늘어나, 화면보다 긴
        // 상세(안내 + 입력 + 첨부)의 아래쪽(저장 버튼)이 잘리고 굴려도 닿지 않는다.
        gridTemplateRows: 'minmax(0, 1fr)',
      }}
    >
      {/* 지금 열린 행 표시 — 부품을 고치지 않고 href 로 짚는다(?dest 유무 둘 다).
          목록과 상세가 나란히 보일 때만 — 펫무브 페이지의 좁은 화면(폰)에선 목록만 보여서
          '열린 행'이 없다(apps/www/styles/my.css 의 한 칸 배치와 같은 경계 960px). */}
      {selectedHref && (
        <style>{`
          @media (min-width: 960px) {
            ${selectedRowSelector(selectedHref)} {
              background-color: var(--pm-accent-soft) !important;
              box-shadow: ${
                tight
                  ? '-10px 0 0 var(--pm-accent-soft), 10px 0 0 var(--pm-accent-soft)'
                  : '0 0 0 8px var(--pm-accent-soft)'
              };
              border-radius: ${tight ? '0' : '6px'};
            }
          }
        `}</style>
      )}
      {/* 오른쪽 칸에선 '뒤로 가기'가 필요 없다 — 목록이 바로 옆에 있다. */}
      <style>{`.pm-desk-detail .pm-back-link { display: none !important; }`}</style>
      {/* 탭마다 오른쪽 칸의 첫 줄 위치가 달랐다(준비 132 · 서류 144 · 내 정보 150px, 좌우도 20/24px).
          화면 부품마다 '뒤로 가기' 아래 여백이 다른데, 뒤로 가기를 숨기면 그 차이만 남기 때문이다.
          나란히 볼 때만 왼쪽 목록의 제목 줄(위 32px · 높이 28px · 좌우 24px)에 맞춘다 — 부품은 그대로 둔다. */}
      <style>{`
        @media (min-width: 960px) {
          .pm-desk-detail > div > div > .pm-fade-up { padding-top: 32px !important; }
          .pm-desk-detail > div > div > .pm-fade-up > div:has(> .pm-back-link) {
            padding-left: 24px !important;
            padding-right: 24px !important;
          }
          .pm-desk-detail .pm-back-link + * {
            margin-top: 0 !important;
            min-height: 28px;
            display: flex;
            align-items: center;
          }
          .pm-desk-detail .pm-back-link + * + * { margin-top: 20px !important; }
        }
      `}</style>
      <DeskPane className="pm-desk-list">{left}</DeskPane>
      <div className="pm-detail-pane" style={{ minWidth: 0, height: '100%', borderLeft: '.5px solid var(--pm-line)' }}>
        <DropZone enabled={dropUpload}>
          <DeskPane className="pm-desk-detail">
            <div style={{ maxWidth: 720, margin: '0 auto', minHeight: '100%' }}>{right}</div>
          </DeskPane>
        </DropZone>
      </div>
    </div>
  )
}

/**
 * 파일 끌어다 놓기 — PC 전용 편의. 칸 안의 '파일 추가'(숨은 file input)에 놓인 파일을 넘겨
 * 그 화면이 원래 하던 올리기(크기 검사·서버 저장)를 그대로 태운다 — 올리기 로직을 새로 만들지 않는다.
 * 놓은 자리에서 가장 가까운 '파일 추가'를 고른다. 한 번에 한 개(여러 개를 놓으면 첫 파일).
 * 읽기 전용 미리보기(.pm-preview-ro)와 '파일 추가'가 없는 화면에선 아무 일도 하지 않는다.
 */
function DropZone({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const depth = useRef(0)
  const [over, setOver] = useState(false)

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files')
  const targets = () => {
    const root = ref.current
    if (!root || root.closest('.pm-preview-ro')) return []
    return Array.from(root.querySelectorAll<HTMLInputElement>('input[type="file"]')).filter(
      (i) => !i.disabled && !i.matches(':disabled'),
    )
  }

  if (!enabled) return <>{children}</>
  return (
    <div
      ref={ref}
      style={{ position: 'relative', height: '100%' }}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        depth.current += 1
        if (targets().length > 0) setOver(true)
      }}
      onDragOver={(e) => {
        if (!hasFiles(e)) return
        // 기본 동작(브라우저가 그 파일을 열어 화면을 떠남)을 항상 막는다.
        e.preventDefault()
        e.dataTransfer.dropEffect = targets().length > 0 ? 'copy' : 'none'
      }}
      onDragLeave={(e) => {
        if (!hasFiles(e)) return
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setOver(false)
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        depth.current = 0
        setOver(false)
        const file = e.dataTransfer.files?.[0]
        const inputs = targets()
        if (!file || inputs.length === 0) return
        const y = e.clientY
        const dist = (i: HTMLInputElement) => {
          const r = (i.parentElement ?? i).getBoundingClientRect()
          return y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
        }
        const input = inputs.reduce((best, i) => (dist(i) < dist(best) ? i : best), inputs[0])
        const dt = new DataTransfer()
        dt.items.add(file)
        input.files = dt.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
      }}
    >
      {children}
      {over && (
        <div
          aria-hidden
          style={{
            position: 'absolute',
            inset: 12,
            zIndex: 20,
            pointerEvents: 'none',
            borderRadius: 16,
            border: '2px dashed var(--pm-accent)',
            background: 'color-mix(in srgb, var(--pm-accent-soft) 82%, transparent)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 16,
            fontWeight: 700,
            color: 'var(--pm-accent-ink, var(--pm-ink))',
          }}
        >
          여기에 놓으면 첨부돼요
        </div>
      )}
    </div>
  )
}

/**
 * 계정 메뉴 — 폰의 '더보기'(=설정) 자리. 설정과 로그아웃을 한 번에.
 * 미리보기(로그인 세션 없음)에선 로그아웃을 숨긴다.
 */
function AccountMenu({
  name,
  email,
  settingsActive,
  onSettings,
}: {
  name: string | null
  email: string | null
  settingsActive: boolean
  onSettings: (e: React.MouseEvent) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const label = name?.trim() || '계정'
  const item: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    width: '100%',
    padding: '10px 14px',
    border: 0,
    background: 'transparent',
    fontFamily: 'inherit',
    fontSize: 14,
    color: 'var(--pm-ink)',
    textAlign: 'left',
    textDecoration: 'none',
    cursor: 'pointer',
    boxSizing: 'border-box',
  }
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          height: 34,
          padding: '0 12px',
          borderRadius: 999,
          border: '1px solid var(--pm-line-2)',
          background: settingsActive || open ? 'var(--pm-bg)' : 'transparent',
          fontFamily: 'inherit',
          fontSize: 14,
          fontWeight: 600,
          color: 'var(--pm-ink)',
          cursor: 'pointer',
          maxWidth: 180,
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle cx="12" cy="8" r="3.6" />
          <path d="M4.8 20a7.2 7.2 0 0 1 14.4 0" />
        </svg>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {label}
        </span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          style={{
            position: 'absolute',
            right: 0,
            top: 42,
            minWidth: 200,
            background: 'var(--pm-surface)',
            border: '.5px solid var(--pm-line-2)',
            borderRadius: 12,
            boxShadow: '0 10px 30px rgba(0,0,0,.12)',
            padding: '6px 0',
            overflow: 'hidden',
          }}
        >
          {email && (
            <div
              style={{
                padding: '8px 14px 10px',
                fontSize: 12.5,
                color: 'var(--pm-ink-3)',
                borderBottom: '.5px solid var(--pm-line)',
                marginBottom: 4,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {email}
            </div>
          )}
          <a
            href="/settings"
            role="menuitem"
            onClick={(e) => {
              setOpen(false)
              onSettings(e)
            }}
            style={{ ...item, fontWeight: settingsActive ? 700 : 500 }}
          >
            설정
          </a>
          {email && (
            <form action={APP_BASE ? demoSignOut : signOut}>
              <button type="submit" role="menuitem" style={{ ...item, color: 'var(--pm-ink-2)' }}>
                로그아웃
              </button>
            </form>
          )}
        </div>
      )}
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
      left={<>
        {APP_BASE && caseRow && !caseRow.departure_date &&
          typeof caseRow.data?.planned_departure === 'string' && (
            <div className="my-plan-date">출국 예정일　{caseRow.data.planned_departure} · 미확정</div>
          )}
        {/* '다음 할 일' 카드 — 앱의 PC 배치에선 뺀다(그 단계가 오른쪽 칸에 열려 있다).
            펫무브 페이지에선 폰 폭이면 목록만 보이므로 카드를 그려 두고, 나란히 보이는 폭에서만
            CSS 로 숨긴다(apps/www/styles/my.css). */}
        <JourneyTab caseId={caseId} dest={dest} active compact={!APP_BASE} />
      </>}
      tight
      dropUpload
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
      dropUpload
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
    if (!caseRow) window.history.replaceState(null, '', withBase('/me'))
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
