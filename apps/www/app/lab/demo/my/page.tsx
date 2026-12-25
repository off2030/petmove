import type { Metadata } from 'next'

// 개편 데모의 '내 여정' — 웹앱의 PC 화면을 펫무브 페이지 주소에서 그대로 연다.
// 화면은 공통 틀(layout → DemoShell)이 들고 있는 웹앱 칸이 그린다. 이 페이지는 주소만 맡는다.
// proxy.ts 의 /lab 키 주소 게이트 뒤에 있다(운영자 전용). 사이트맵·내부 링크에 넣지 않는다.
export const metadata: Metadata = {
  title: '내 여정 · 펫무브',
  robots: { index: false, follow: false },
}

export default function DemoMyPage() {
  return null
}
