import type { Metadata } from 'next'
import { DemoMy } from '@/components/demo/demo-my'
import '@/styles/demo.css'

// 개편 데모의 '내 여정' — 웹앱의 PC 화면을 펫무브 페이지 주소에서 그대로 연다.
// proxy.ts 의 /lab 키 주소 게이트 뒤에 있다(운영자 전용). 사이트맵·내부 링크에 넣지 않는다.
export const metadata: Metadata = {
  title: '내 여정 · 펫무브',
  robots: { index: false, follow: false },
}

export default function DemoMyPage() {
  return <DemoMy />
}
