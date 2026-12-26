import type { Metadata } from 'next'
import { StartGuideView } from '@petmove/screens/components/help/start-guide-view'

// 화면 본체는 packages/screens(홈페이지와 같이 쓴다) — 문구 수정은 그쪽 STEPS.
export const metadata: Metadata = {
  title: '펫무브 시작 가이드 — 펫무브',
  description: '펫무브 앱 시작 가이드 — 등록부터 알림까지',
}

export default function HelpStartPage() {
  return <StartGuideView />
}
