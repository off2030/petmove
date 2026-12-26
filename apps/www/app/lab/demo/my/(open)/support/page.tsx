import type { Metadata } from 'next'
import { SupportView } from '@petmove/screens/components/help/support-view'

export const metadata: Metadata = { title: '고객지원 · 펫무브' }

// 화면 본체는 앱과 같은 부품이다. 높이는 메뉴 아래 칸(.my-page)을 채운다.
export default function SupportPage() {
  return <SupportView minHeight="100%" />
}
