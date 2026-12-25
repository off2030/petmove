'use client'

import { useSyncExternalStore } from 'react'

/**
 * 펫무브 페이지(www) 안에 끼워져 열렸는지 — 개편 데모의 '내 여정' 화면이 이 앱을 그대로 담는다.
 *
 * 담겨 있을 때 달라지는 것(desk-shell · login-entry 참고):
 *  - 로고는 앱 첫 화면이 아니라 바깥 페이지의 홈으로 간다.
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

/** 바깥 페이지에 보내는 신호 이름 — www 의 demo-my.tsx 가 같은 값을 듣는다. */
export const EMBED_HOME_MESSAGE = 'pm-desk:home'
