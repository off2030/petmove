'use client'

// 비공개 홈 시안 공통 겉틀 — 비교 띠 · 상단 줄 · 푸터.
//
// "웹 우선" 시안의 핵심은 펫무브 페이지(www)와 웹앱(app)이 한 서비스로 보이는 것이다.
// 그래서 상단 줄을 웹앱 PC 배치(packages/screens/components/desk/desk-shell.tsx)의 윗줄과
// 같은 구성으로 맞춘다: 로고 · 가이드 · 맡기기 · 문의 … [내 여정].
//   · 공개 헤더의 파란 "앱 다운로드" 자리 = "내 여정"(웹앱으로)
//   · 공개 메뉴의 "서비스" = 웹앱 탭 이름과 같은 "맡기기"
//   · 앱 받기는 서랍 맨 아래 보조 링크로만 남긴다
// 공개 헤더(site-header.tsx)는 건드리지 않는다 — 시안이 확정되면 그때 옮긴다.
import { useState } from 'react'
import Link from 'next/link'
import { LogoMark } from '@/components/logo-mark'
import { AppLink } from '@/components/app-link'
import { APP_URL, DEMO_URL } from '@/lib/lab-links'

export type LabVariant = 'a' | 'b'

const VARIANTS: Array<{ key: LabVariant; href: string; label: string; note: string }> = [
  { key: 'a', href: '/lab/home-a/', label: '가', note: '지금 구조' },
  { key: 'b', href: '/lab/home/', label: '나', note: '검색형' },
]

/** 맨 위 비교 띠 — 두 시안을 한 번에 오갈 수 있게. 실제 홈에는 없는 부분. */
export function LabCompareBar({ variant }: { variant: LabVariant }) {
  return (
    <div className="lab-bar">
      <div className="lab-bar-in">
        <span className="lab-bar-t">비공개 시안 · 홈 비교</span>
        <span className="lab-bar-seg">
          {VARIANTS.map((v) => (
            <a key={v.key} href={v.href} className={v.key === variant ? 'on' : undefined}>
              <b>{v.label}</b> {v.note}
            </a>
          ))}
        </span>
        <a className="lab-bar-list" href="/lab/">
          목록
        </a>
      </div>
    </div>
  )
}

export function LabHeader({ home }: { home: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <header className="lbh">
        <div className="lbh-in">
          <a href={home} className="lbh-logo">
            <LogoMark />
            <span>펫무브</span>
          </a>
          <nav className="lbh-nav" aria-label="주 메뉴">
            <a href="/guide/">가이드</a>
            <a href="#service">맡기기</a>
            <a href="/contact/">문의</a>
          </nav>
          <span className="lbh-right">
            <a className="lbh-me" href={APP_URL}>
              내 여정
            </a>
            <button className="lbh-burger" aria-label="메뉴" onClick={() => setOpen(true)}>
              <i className="ti ti-menu-2" />
            </button>
          </span>
        </div>
      </header>
      <div className={`lbh-ov${open ? ' open' : ''}`} onClick={() => setOpen(false)} />
      <aside
        className={`lbh-drawer${open ? ' open' : ''}`}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a')) setOpen(false)
        }}
      >
        <button className="lbh-close" aria-label="닫기" onClick={() => setOpen(false)}>
          <i className="ti ti-x" />
        </button>
        <nav className="lbh-dnav">
          <a href={home}>홈</a>
          <a href="/guide/">가이드</a>
          <a href="#service">맡기기</a>
          <a href="/contact/">문의</a>
        </nav>
        <a className="lbh-dme" href={APP_URL}>
          내 여정
        </a>
        <AppLink className="lbh-dapp" fallbackHref="/download/">
          <i className="ti ti-download" />
          일정 알림은 앱으로 · 앱 받기
        </AppLink>
      </aside>
    </>
  )
}

/** 푸터 — 공개 푸터(site-footer.tsx)와 같은 뼈대, 메뉴 이름만 상단 줄과 맞춘다. */
/**
 * my — '내 여정'이 가는 곳. 시안 (가)·(나)는 웹앱 주소 그대로, 개편 데모는 데모 안의
 * 내 여정(/lab/demo/my/)으로 넘긴다(같은 틀 안이라 Link 로 — 틀이 다시 뜨지 않게).
 */
export function LabFooter({ home, my }: { home: string; my?: string }) {
  return (
    <footer className="sf">
      <div className="container">
        <a href={home} className="sf-logo">
          <LogoMark size={24} />
          <span>펫무브</span>
        </a>
        <nav className="sf-row sf-nav" aria-label="푸터">
          <a href={my ? home+'guide/' : '/guide/'}>가이드</a>
          <a href={my ? home+'#service' : '#service'}>맡기기</a>
          <a href={my ? home+'contact/' : '/contact/'}>문의</a>
          {my ? <Link href={my}>내 여정</Link> : <a href={APP_URL}>내 여정</a>}
        </nav>
        <div className="sf-row">
          <a href="https://blog.naver.com/petmove" target="_blank" rel="noopener" className="sf-blog">
            <span className="nlogo">N</span>네이버 블로그
          </a>
          {home === DEMO_URL && (
            <a href="https://www.instagram.com/petmove_official/" target="_blank" rel="noopener noreferrer" className="sf-blog">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none" />
              </svg>
              인스타그램
            </a>
          )}
        </div>
        <div className="sf-row sf-legal">
          <a href="https://app.petmove.co.kr/terms">이용약관</a>
          <a href="https://app.petmove.co.kr/privacy">개인정보처리방침</a>
        </div>
        <div className="sf-bottom">
          <span className="sf-biz">
            {home === DEMO_URL && <>
              <span>로잔동물의료센터</span>
              <span>서울시 관악구 관악로 29길 3 1층</span>
              <a href="tel:02-872-7588">02-872-7588</a>
            </>}
            <span>사업자등록번호 124-18-42859</span>
          </span>
          <span suppressHydrationWarning>© {new Date().getFullYear()} 펫무브 · 콘텐츠의 무단 전재·복제·배포를 금합니다</span>
        </div>
      </div>
    </footer>
  )
}
