import { redirect } from 'next/navigation'
import Link from 'next/link'
import { PartnerEditView } from '@petmove/screens/components/me/partner-edit-view'
import { TravelRedirect } from '@petmove/screens/components/me/travel-redirect'
import { getPartnerOrgInfo } from '@petmove/screens/lib/actions/partners'
import { isShellHref } from '@petmove/screens/components/portal-shell/tab-nav'
import { MY_BASE } from '@/lib/lab-links'

/**
 * 내 여정 구역의 주소를 받는 한 곳 — 앱(apps/portal)의 (authed) 아래 페이지들과 같은 일을 한다.
 *  - 겉틀이 그리는 주소(준비·서류·내 정보·설정·맡기기 …)는 빈 페이지(겉틀이 주소를 보고 그린다).
 *  - 서버에서 먼저 읽어야 하는 화면(담당 병원·운송업체)은 여기서 읽어 넘긴다.
 *  - 옛 주소는 앱과 같은 곳으로 넘긴다.
 * 약관·도움말·고객지원은 로그인 없이 여는 별도 페이지다((open) 폴더).
 */
export default async function MyPage({ params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params
  const href = '/' + path.join('/')
  if (href === '/') redirect(MY_BASE + '/cases/')
  if (isShellHref(href)) return null
  if (href === '/me/vet' || href === '/me/agency') {
    const role = href === '/me/vet' ? 'vet' : 'transport'
    const info = await getPartnerOrgInfo(role)
    return <PartnerEditView role={role} initialOrgInfo={info.ok ? info.value : null} />
  }
  // 옛 주소 — 앱과 같은 곳으로.
  if (href === '/me/travel') return <TravelRedirect />
  if (href === '/me/animal' || href === '/profile' || /^\/cases\/[^/]+\/info$/.test(href)) {
    redirect(MY_BASE + '/me/')
  }
  if (href === '/info' || href === '/journey' || href === '/docs') redirect(MY_BASE + '/cases/')
  return <section className="my-login-card">
    <h1>이 화면을 찾을 수 없어요</h1>
    <Link href={MY_BASE + '/cases/'}>내 여정으로 돌아가기</Link>
  </section>
}
