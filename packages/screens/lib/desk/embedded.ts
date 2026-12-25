'use client'

import { useSyncExternalStore } from 'react'

/**
 * 펫무브 페이지(www) 안에 끼워져 열렸는지 — 개편 데모의 '내 여정' 화면이 이 앱을 그대로 담는다.
 *
 * 담겨 있을 때 달라지는 것(desk-shell · login-entry 참고):
 *  - 메뉴 윗줄(로고 · 가이드 · 맡기기 · 문의 · 내 여정)은 바깥 페이지가 그리고, 여기선 아랫줄만 그린다.
 *  - 펫무브 페이지로 가는 링크는 바깥 창 전체를 바꾼다(끼운 칸 안에 사이트가 또 뜨지 않게).
 *  - 로그인은 새 창에서 한다 — 네이버 등 로그인 화면은 끼운 칸 안에서 열리지 않는다.
 *
 * 서버·첫 렌더는 false(= 평소 화면)로 시작해 hydration 뒤에 판정한다. 스토어 앱(WebView)과
 * 일반 접속은 항상 false.
 */
const noSubscribe = () => () => {}

function isFramed(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

export function useEmbedded(): boolean {
  return useSyncExternalStore(noSubscribe, isFramed, () => false)
}

// ── 바깥 페이지와 주고받는 신호 — www 의 components/demo/demo-shell.tsx 가 같은 값을 쓴다 ──
/** 안 → 밖: 지금 맡기기 화면인지 `{ type, services: boolean }`. */
export const EMBED_SECTION_MESSAGE = 'pm-desk:section'
/** 밖 → 안: 바깥 윗줄에서 누른 메뉴 `{ type, to: 'services' | 'journey' }`. */
export const EMBED_GO_MESSAGE = 'pm-desk:go'

/** 신호를 받아 줄 바깥 페이지 주소 — 펫무브 페이지(+ 로컬 개발의 www dev 서버)만. */
export function isEmbedHostOrigin(origin: string): boolean {
  return (
    origin === 'https://www.petmove.co.kr' ||
    origin === 'https://petmove.co.kr' ||
    (process.env.NODE_ENV === 'development' && /^http:\/\/localhost:\d+$/.test(origin))
  )
}
