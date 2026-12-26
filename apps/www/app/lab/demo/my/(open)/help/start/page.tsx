import type { Metadata } from 'next'
import { StartGuideView } from '@petmove/screens/components/help/start-guide-view'

export const metadata: Metadata = { title: '펫무브 시작 가이드 · 펫무브' }

// 화면 본체는 앱과 같은 부품이다. 높이는 메뉴 아래 칸(.my-page)을 채운다.
export default function HelpStartPage() {
  return <StartGuideView minHeight="100%" />
}
