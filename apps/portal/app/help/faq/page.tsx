import type { Metadata } from 'next'
import { FaqView } from '@petmove/screens/components/help/faq-view'

// 화면 본체는 packages/screens(홈페이지와 같이 쓴다) — 문구 수정은 그쪽 FAQS.
export const metadata: Metadata = {
  title: '자주 묻는 질문 — 펫무브',
  description: '펫무브 앱 자주 묻는 질문(FAQ)',
}

export default function HelpFaqPage() {
  return <FaqView />
}
