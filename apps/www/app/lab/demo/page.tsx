import { demoFacts } from '@/lib/demo-facts'
import { koreaYear } from '@/lib/home-stats'
import type { Metadata } from 'next'
import { DemoHome } from '@/components/demo/demo-home'

// 개편 데모 — 지금 사이트는 그대로 두고, 새로 설계한 화면을 여기서만 본다.
// proxy.ts 의 /lab 키 주소 게이트 뒤에 있다(운영자 전용). 사이트맵·내부 링크에 넣지 않는다.
export const metadata: Metadata = {
  title: '펫무브 · 반려동물 해외여행과 이사 준비',
  description: '강아지와 고양이의 목적지별 출국 절차를 확인하고, 준비 일정과 비용을 수의사에게 상담하세요.',
  robots: { index: false, follow: false },
}

export default function DemoHomePage() {
  return <DemoHome facts={demoFacts()} initialYear={koreaYear()} />
}
