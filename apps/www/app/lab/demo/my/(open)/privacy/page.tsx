import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { renderLegalDoc } from '@petmove/screens/lib/legal'
import { LegalDocView } from '@petmove/screens/components/help/legal-doc-view'
import { APP_URL } from '@/lib/lab-links'

// 앱과 같은 문서(docs/legal/privacy.md)를 요청마다 읽는다 — 이 주소는 next.config.mjs 의
// outputFileTracingIncludes 에 들어 있어야 배포본에서 파일을 찾는다.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: '개인정보 처리방침 · 펫무브' }

export default async function PrivacyPage() {
  let html: string | null = null
  try {
    html = await renderLegalDoc('privacy')
  } catch (error) {
    console.error('[my/privacy] 문서를 읽지 못했습니다', error)
  }
  // 문서를 못 읽으면 빈 화면 대신 앱의 같은 문서로 보낸다.
  if (html === null) redirect(APP_URL + 'privacy')
  return <LegalDocView title="개인정보 처리방침" html={html} />
}
