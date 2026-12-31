'use client'

// 개편 데모 공통 틀 — 메뉴 윗줄. app/lab/demo/layout.tsx 가 감싼다.
//
// 펫무브 페이지와 내 여정(고객 화면)이 한 사이트로 보이는 자리다.
//  - 윗줄은 데모의 모든 페이지에서 같은 한 줄이다. 홈에서도, 내 여정에서도 그대로 있다.
//  - 내 여정(/lab/demo/my/…)은 윗줄 아래에 고객 화면을 그린다. 화면 부품은 앱과 같은 것
//    (packages/screens)이고, 자기 구역 메뉴(준비 · 서류 · 내 정보)를 아랫줄로 그린다 → 합쳐서 두 줄.
//    앱을 끼워 넣는 것이 아니라 이 사이트의 페이지라, 데이터와 저장도 이 사이트에서 직접 한다.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogoMark } from '@/components/logo-mark'
import { DEMO_MY_URL, DEMO_URL, MY_BASE } from '@/lib/lab-links'
import { CONTACT } from '@/lib/site-data'

export function DemoShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const onMy = pathname === MY_BASE || pathname.startsWith(`${MY_BASE}/`)
  // 내 여정 안의 맡기기 화면인지 — 윗줄에서 '맡기기' / '내 여정' 중 어디를 켤지.
  const inServices = onMy && /^\/services\/?$/.test(pathname.slice(MY_BASE.length))
  const [drawer, setDrawer] = useState(false)
  const openButton = useRef<HTMLButtonElement>(null)
  const drawerEl = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!drawer) return
    const opener = openButton.current
    drawerEl.current?.querySelector('button')?.focus()
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setDrawer(false)
      if (e.key !== 'Tab') return
      const items = drawerEl.current?.querySelectorAll<HTMLElement>('a,button')
      if (!items?.length) return
      const first = items[0], last = items[items.length - 1]
      if (document.activeElement === (e.shiftKey ? first : last)) {
        e.preventDefault()
        const next = e.shiftKey ? last : first
        next.focus()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('keydown', handleKey)
      opener?.focus({preventScroll: true})
    }
  }, [drawer])

  // 맡기기 — 내 여정 안에서는 고객 화면의 맡기기(내 일정 기준 비용·신청), 밖에서는 홈의 소개 구역.
  const servicesLink = onMy ? (
    <Link href={`${MY_BASE}/services/`} className={inServices ? 'on' : undefined}>
      맡기기
    </Link>
  ) : (
    <Link href="/lab/demo/#service">맡기기</Link>
  )
  const consultLink = (className: string) => (
    <a className={className} href={CONTACT.kakao} target="_blank" rel="noopener noreferrer"
      aria-label="카카오톡 상담하기 (새 창)">상담하기</a>
  )

  return (
    <>
      <div className="pg-lab pg-labx pg-demo demo-top">
        <header className="lbh">
          <div className="lbh-in">
            <Link href={DEMO_URL} className="lbh-logo">
              <LogoMark />
              <span>펫무브</span>
            </Link>
            <nav className="lbh-nav" aria-label="주 메뉴">
              <Link href="/lab/demo/guide/#top">가이드</Link>
              {servicesLink}
              <Link href="/lab/demo/#clinic">병원 소개</Link>
            </nav>
            <span className="lbh-right">
              <Link href={DEMO_MY_URL} className="lbh-journey">내 여정</Link>
              {consultLink('lbh-me')}
              <button ref={openButton} aria-expanded={drawer} aria-controls="demo-drawer" className="lbh-burger" aria-label="메뉴" onClick={() => setDrawer(true)}>
                <i className="ti ti-menu-2" />
              </button>
            </span>
          </div>
        </header>
        <div className={`lbh-ov${drawer ? ' open' : ''}`} onClick={() => setDrawer(false)} />
        <aside id="demo-drawer" ref={drawerEl} inert={!drawer}
          className={`lbh-drawer${drawer ? ' open' : ''}`}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a')) setDrawer(false)
          }}
        >
          <button className="lbh-close" aria-label="닫기" onClick={() => setDrawer(false)}>
            <i className="ti ti-x" />
          </button>
          <nav className="lbh-dnav">
            <Link href={DEMO_URL}>홈</Link>
            <Link href="/lab/demo/guide/#top">가이드</Link>
            {servicesLink}
            <Link href="/lab/demo/#clinic">병원 소개</Link>
            <Link href={DEMO_MY_URL}>내 여정</Link>
            <Link href="/lab/demo/contact/">문의 및 예약</Link>
          </nav>
          {consultLink('lbh-dme')}
        </aside>
      </div>

      {children}
    </>
  )
}
