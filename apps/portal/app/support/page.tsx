import type { Metadata } from 'next'
import { SupportView } from '@petmove/screens/components/help/support-view'

// 고객지원 (/support) — 앱스토어 지원 URL. 화면 본체는 packages/screens(홈페이지와 같이 쓴다).
export const metadata: Metadata = {
  title: '고객지원 — 펫무브',
  description: '펫무브 고객지원 · 문의 안내',
}

export default function SupportPage() {
  return <SupportView />
}
