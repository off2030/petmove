import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { APP_ORIGIN } from '@/lib/lab-links'
import { DemoMy } from '@/components/demo/demo-my'
import '@/styles/demo.css'

// 개편 데모의 '내 여정' — 웹앱의 PC 화면을 펫무브 페이지 주소에서 그대로 연다.
// proxy.ts 의 /lab 키 주소 게이트 뒤에 있다(운영자 전용). 사이트맵·내부 링크에 넣지 않는다.
export const metadata: Metadata = {
  title: '내 여정 · 펫무브',
  robots: { index: false, follow: false },
}

// 웹앱의 PC 화면은 아직 비공개라, 이 페이지를 연 사람이 데모 키를 가졌다는 것을 웹앱에도 알려야
// 한다. 게이트를 통과한 키(pm_lab 쿠키)를 웹앱의 /lab-enter 로 넘기면 웹앱이 같은 키를 확인하고
// PC 화면을 연다 — 어떤 계정으로 로그인했든 같다. 키는 이 페이지를 연 운영자 본인에게만 나간다
// (게이트 뒤 · no-store).
export default async function DemoMyPage() {
  const key = (await cookies()).get('pm_lab')?.value
  const src = key ? `${APP_ORIGIN}/lab-enter?key=${encodeURIComponent(key)}` : `${APP_ORIGIN}/`
  return <DemoMy src={src} />
}
