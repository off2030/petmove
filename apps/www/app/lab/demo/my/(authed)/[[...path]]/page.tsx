import { redirect } from 'next/navigation'
import Link from 'next/link'
import { PartnerEditView } from '@petmove/screens/components/me/partner-edit-view'
import { getPartnerOrgInfo } from '@petmove/screens/lib/actions/partners'
import { isShellHref } from '@petmove/screens/components/portal-shell/tab-nav'
import { MY_BASE, APP_URL } from '@/lib/lab-links'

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
  if (['/me/travel', '/me/animal', '/profile', '/info'].includes(href)) redirect(MY_BASE + '/me/')
  if (['/terms', '/privacy', '/help/start', '/help/faq', '/support'].includes(href)) {
    redirect(APP_URL + href.slice(1))
  }
  return <section className="my-login-card">
    <h1>이 화면을 찾을 수 없어요</h1>
    <Link href={MY_BASE + '/cases/'}>내 여정으로 돌아가기</Link>
  </section>
}
