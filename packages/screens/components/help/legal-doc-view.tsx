import { LegalBackBar } from '@petmove/screens/components/legal-back-bar'

/**
 * 약관·개인정보 처리방침 본문 — docs/legal/*.md 를 lib/legal.ts 가 HTML 로 바꾼 것을 그린다.
 * 앱(/terms, /privacy)과 홈페이지의 내 여정 구역이 같이 쓴다.
 * (Tailwind 클래스는 두 쪽 모두 이 패키지의 components 를 훑어 만든다 — 여기 두어야 양쪽에서 먹는다.)
 */
export function LegalDocView({ title, html }: { title: string; html: string }) {
  return (
    <>
      <LegalBackBar title={title} />
      <article
        className="legal-prose mx-auto max-w-2xl px-md py-xl md:py-2xl"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </>
  )
}
