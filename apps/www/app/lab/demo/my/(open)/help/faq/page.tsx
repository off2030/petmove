import type { Metadata } from 'next'
import { FaqView } from '@petmove/screens/components/help/faq-view'

export const metadata: Metadata = { title: '자주 묻는 질문 · 펫무브' }

// 화면 본체는 앱과 같은 부품이다. 높이는 메뉴 아래 칸(.my-page)을 채운다.
export default function HelpFaqPage() {
  return <FaqView minHeight="100%" />
}
