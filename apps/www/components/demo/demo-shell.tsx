'use client'

// 개편 데모 공통 틀 — 윗줄(메뉴) + 웹앱 칸. app/lab/demo/layout.tsx 가 감싼다.
//
// 펫무브 페이지와 웹앱(apps/portal)을 한 사이트로 보이게 하는 자리다.
//  - 윗줄은 데모의 모든 페이지에서 같은 한 줄이다. 홈에서도, 내 여정에서도 그대로 있다.
//  - 내 여정(/lab/demo/my/)은 윗줄 아래를 웹앱에 내준다. 웹앱은 자기 구역 메뉴(준비 · 서류 ·
//    내 정보)를 아랫줄로 그린다 → 합쳐서 두 줄. 화면·데이터·로그인은 전부 웹앱의 것이고
//    여기서 다시 만들지 않는다(같은 화면을 두 곳에 만들면 규정이 바뀔 때마다 어긋난다).
//  - 웹앱 칸은 한 번 뜨면 페이지를 오가도 내리지 않는다. 홈을 보는 동안 뒤에서 미리 띄워 두어
//    '내 여정'을 누르면 바로 보인다 — 매번 처음부터 다시 띄우면 전환이 몇 초씩 걸린다.
//
// 데모에서는 끼워 넣는 방식(iframe)으로 잇는다. 고객 로그인·스토어 앱을 건드리지 않고
// 운영자만 합쳐진 모습을 볼 수 있어서다. 실제 공개 때는 주소 연결과 로그인 통합을 따로 한다.
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LogoMark } from '@/components/logo-mark'
import { AppLink } from '@/components/app-link'
import { APP_ORIGIN, DEMO_MY_URL, DEMO_URL } from '@/lib/lab-links'

// 웹앱과 주고받는 신호 — apps/portal/lib/desk/embedded.ts 와 같은 값.
const SECTION_MESSAGE = 'pm-desk:section' // 웹앱 → 여기: 지금 맡기기 화면인지
const GO_MESSAGE = 'pm-desk:go' // 여기 → 웹앱: 윗줄에서 누른 메뉴

/** 홈을 연 뒤 웹앱을 미리 띄우기까지 기다리는 시간 — 홈 화면이 먼저 다 그려지게. */
const PREWARM_DELAY_MS = 1200

export function DemoShell({ appSrc, children }: { appSrc: string; children: React.ReactNode }) {
  const pathname = usePathname()
  const onMy = pathname.startsWith('/lab/demo/my')
  const frame = useRef<HTMLIFrameElement>(null)
  const [drawer, setDrawer] = useState(false)
  // 웹앱이 지금 맡기기 화면인지 — 윗줄에서 '맡기기' / '내 여정' 중 어디를 켤지.
  const [inServices, setInServices] = useState(false)

  // 웹앱 칸을 띄울지 — 내 여정에 한 번이라도 들어왔거나, 홈에서 미리 띄울 때가 됐거나.
  const [visited, setVisited] = useState(onMy)
  if (onMy && !visited) setVisited(true)
  const [prewarmed, setPrewarmed] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setPrewarmed(true), PREWARM_DELAY_MS)
    return () => window.clearTimeout(t)
  }, [])
  const mountApp = visited || prewarmed

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== APP_ORIGIN) return
      const data = e.data as { type?: string; services?: boolean } | null
      if (data?.type === SECTION_MESSAGE) setInServices(data.services === true)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  /** 웹앱 안에서 그 화면으로 가게 한다(내 여정 페이지에 있을 때). */
  const tellApp = (to: 'services' | 'journey') => {
    frame.current?.contentWindow?.postMessage({ type: GO_MESSAGE, to }, APP_ORIGIN)
  }

  const servicesOn = onMy && inServices
  // 맡기기 — 내 여정 안에서는 웹앱의 맡기기 화면(내 일정 기준 비용·신청), 밖에서는 홈의 소개 구역.
  const servicesLink = onMy ? (
    <a
      href={`${DEMO_URL}#service`}
      className={servicesOn ? 'on' : undefined}
      onClick={(e) => {
        e.preventDefault()
        tellApp('services')
      }}
    >
      맡기기
    </a>
  ) : (
    <a href="#service">맡기기</a>
  )
  const myLink = (className: string) => (
    <Link
      href={DEMO_MY_URL}
      className={`${className}${servicesOn ? ' ghost' : ''}`}
      onClick={() => {
        if (onMy) tellApp('journey')
      }}
    >
      내 여정
    </Link>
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
              <a href="/guide/">가이드</a>
              {servicesLink}
              <a href="/contact/">문의</a>
            </nav>
            <span className="lbh-right">
              {myLink('lbh-me')}
              <button className="lbh-burger" aria-label="메뉴" onClick={() => setDrawer(true)}>
                <i className="ti ti-menu-2" />
              </button>
            </span>
          </div>
        </header>
        <div className={`lbh-ov${drawer ? ' open' : ''}`} onClick={() => setDrawer(false)} />
        <aside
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
            <a href="/guide/">가이드</a>
            {servicesLink}
            <a href="/contact/">문의</a>
          </nav>
          {myLink('lbh-dme')}
          <AppLink className="lbh-dapp" fallbackHref="/download/">
            <i className="ti ti-download" />
            일정 알림은 앱으로 · 앱 받기
          </AppLink>
        </aside>
      </div>

      {children}

      {mountApp && (
        <iframe
          ref={frame}
          className={`demo-my${onMy ? ' on' : ''}`}
          src={appSrc}
          title="내 여정"
          allow="clipboard-write"
          // 홈을 보는 동안엔 보이지 않게만 해 둔다 — 크기는 그대로라 웹앱이 PC 배치로 뜬다.
          aria-hidden={!onMy}
          tabIndex={onMy ? undefined : -1}
        />
      )}
    </>
  )
}
