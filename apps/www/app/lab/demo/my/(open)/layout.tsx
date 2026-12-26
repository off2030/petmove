import type { Metadata } from 'next'
// 고객 화면 스타일 — 앱과 같은 파일. postcss.config.mjs 가 이 화면이 떠 있을 때만 먹게 가둔다.
import '@petmove/screens/styles/app.css'
import '@/styles/my.css'

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

/**
 * 내 여정 구역의 읽을거리 — 이용약관·개인정보 처리방침·시작 가이드·자주 묻는 질문·고객지원.
 *
 * 앱에서처럼 로그인 없이 열리고(가입 전에도 읽어야 한다) 내 여정 겉틀(메뉴 아랫줄) 밖에 놓인다.
 * 화면 본체는 앱과 같은 부품(packages/screens/components/help)이다. 메뉴 윗줄은 이 사이트가 그리고,
 * 그 아래 칸만 스크롤한다(my.css 의 .my-page).
 */
export default function MyOpenLayout({ children }: { children: React.ReactNode }) {
  return <main className="pm-app-root my-page">{children}</main>
}
