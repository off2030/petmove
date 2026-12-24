import type { Metadata } from 'next'
import { DemoHome } from '@/components/demo/demo-home'
import '@/styles/lab.css'
import '@/styles/demo.css'

// 개편 데모 — 지금 사이트는 그대로 두고, 새로 설계한 화면을 여기서만 본다.
// proxy.ts 의 /lab 키 주소 게이트 뒤에 있다(운영자 전용). 사이트맵·내부 링크에 넣지 않는다.
export const metadata: Metadata = {
  title: '개편 데모 · 펫무브',
  robots: { index: false, follow: false },
}

export default function DemoHomePage() {
  return <DemoHome />
}
