import { redirect } from 'next/navigation'
import { MY_BASE } from '@/lib/lab-links'

// 내 여정의 모든 주소(/lab/demo/my/cases/…, /me, /services …)를 받는 자리.
// 화면은 겉틀(layout 의 DeskShell)이 주소를 읽어 그린다 — 앱의 화면 전환 방식과 같다.
// 그래서 여기선 아무것도 그리지 않고, 구역 첫 주소만 내 케이스 쪽으로 넘긴다.
export default async function MyPage({ params }: { params: Promise<{ path?: string[] }> }) {
  const { path } = await params
  if (!path?.length) redirect(`${MY_BASE}/cases/`)
  return null
}
