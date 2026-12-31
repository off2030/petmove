import { DemoShell } from '@/components/demo/demo-shell'
import '@/styles/lab.css'
import '@/styles/demo.css'
import '@/styles/demo-pages.css'

// 개편 데모 공통 틀 — 윗줄(메뉴)을 데모 안의 모든 페이지가 함께 쓴다.
// 홈 ↔ 내 여정을 오가도 윗줄이 다시 뜨지 않게 여기(layout)에 둔다.
export const metadata = { robots: { index: false, follow: false } }

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return <DemoShell>{children}</DemoShell>
}
