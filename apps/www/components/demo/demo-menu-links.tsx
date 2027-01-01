import Link from 'next/link'
import { DEMO_MY_URL, DEMO_URL } from '@/lib/lab-links'
import { CONTACT } from '@/lib/site-data'

export function DemoConsultLink({ className }: { className: string }) {
  return (
    <a className={className} href={CONTACT.kakao} target="_blank" rel="noopener noreferrer"
      aria-label="카카오톡 상담하기 (새 창)">상담하기</a>
  )
}

/** 데모 상단과 푸터에서 같은 순서와 주소를 사용한다. */
export function DemoMenuLinks({ footer = false }: { footer?: boolean }) {
  return (
    <>
      <Link href={`${DEMO_URL}guide/#top`} className="lbh-link lbh-guide">가이드</Link>
      <Link href={DEMO_MY_URL} className="lbh-link">내 여정</Link>
      <DemoConsultLink className={footer ? 'lbh-link' : 'lbh-me'} />
    </>
  )
}
