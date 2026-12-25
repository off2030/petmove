'use client'

// 개편 데모의 '내 여정'(/lab/demo/my/) — 웹앱(apps/portal)의 PC 화면을 이 주소에서 그대로 보여준다.
//
// 화면·데이터·로그인은 전부 웹앱의 것이다. 여기서 다시 만들지 않는다 — 같은 화면을 두 곳에
// 만들면 규정이 바뀔 때마다 어긋난다. 이 페이지는 창 전체를 웹앱에 내주는 틀일 뿐이고,
// 윗줄(준비 · 서류 · 맡기기 · 내 정보 … 가이드 · 문의 · 계정)도 웹앱이 그린다.
//
// 데모에서는 끼워 넣는 방식(iframe)으로 잇는다. 고객 로그인·스토어 앱을 건드리지 않고
// 운영자만 합쳐진 모습을 볼 수 있어서다. 실제 공개 때는 주소 연결과 로그인 통합을 따로 한다.
import { useEffect } from 'react'
import { APP_ORIGIN, DEMO_URL } from '@/lib/lab-links'

/** 웹앱이 로고를 눌렀을 때 보내는 신호 — apps/portal/lib/desk/embedded.ts 와 같은 값. */
const EMBED_HOME_MESSAGE = 'pm-desk:home'

export function DemoMy({ src }: { src: string }) {
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== APP_ORIGIN) return
      if ((e.data as { type?: string } | null)?.type === EMBED_HOME_MESSAGE) {
        window.location.href = DEMO_URL
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  return (
    <iframe
      className="demo-my"
      src={src}
      title="내 여정"
      allow="clipboard-write"
    />
  )
}
