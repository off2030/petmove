import { cookies } from 'next/headers'
import { DemoShell } from '@/components/demo/demo-shell'
import { APP_ORIGIN } from '@/lib/lab-links'
import '@/styles/lab.css'
import '@/styles/demo.css'

// 개편 데모 공통 틀 — 윗줄(메뉴)과 웹앱 화면을 데모 안의 모든 페이지가 함께 쓴다.
// 홈 ↔ 내 여정을 오가도 윗줄과 웹앱이 다시 뜨지 않게 여기(layout)에 둔다.
//
// 웹앱의 PC 화면은 아직 비공개라, 데모를 연 사람이 데모 키를 가졌다는 것을 웹앱에도 알려야 한다.
// 게이트를 통과한 키(pm_lab 쿠키)를 웹앱의 /lab-enter 로 넘기면 웹앱이 같은 키를 확인하고 PC 화면을
// 연다 — 어떤 계정으로 로그인했든 같다. 키는 이 페이지를 연 운영자 본인에게만 나간다(게이트 뒤 · no-store).
export default async function DemoLayout({ children }: { children: React.ReactNode }) {
  const key = (await cookies()).get('pm_lab')?.value
  const appSrc = key ? `${APP_ORIGIN}/lab-enter?key=${encodeURIComponent(key)}` : `${APP_ORIGIN}/`
  return <DemoShell appSrc={appSrc}>{children}</DemoShell>
}
