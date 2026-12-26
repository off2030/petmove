import { MySession } from '@/components/my/my-session'
import { Suspense } from 'react'
import type { Metadata } from 'next'
import { ConfirmProvider } from '@petmove/ui'
import { getCurrentUser } from '@petmove/screens/lib/supabase/server'
import { DeskShell } from '@petmove/screens/components/desk/desk-shell'
import { CaseDataProvider } from '@petmove/screens/components/portal-shell/case-data-provider'
import { MediaViewerProvider } from '@petmove/screens/components/portal-shell/media-viewer'
import { NavGuardProvider } from '@petmove/screens/components/portal-shell/nav-guard'
import { ThemeProvider } from '@petmove/screens/components/portal-shell/theme-provider'
import { THEME_NO_FLASH } from '@petmove/screens/lib/theme-no-flash'
import { listMyCases } from '@petmove/screens/lib/actions/cases'
import { getPartnerOrgsByIds, listAvailableOrgs } from '@petmove/screens/lib/actions/partners'
import { ensureMyProfile } from '@petmove/screens/lib/actions/profile'
import { MY_BASE } from '@/lib/lab-links'
import { MyLogin } from '@/components/my/my-login'
// 고객 화면 스타일 — 앱과 같은 파일. postcss.config.mjs 가 이 화면이 떠 있을 때만 먹게 가둔다.
import '@petmove/screens/styles/app.css'
import '@/styles/my.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '내 여정 · 펫무브',
  robots: { index: false, follow: false },
}

/**
 * 내 여정 — 고객 화면을 이 사이트의 페이지로 그린다(앱을 끼워 넣지 않는다).
 *
 * 화면 부품·데이터 읽기·저장은 전부 앱과 같은 코드(packages/screens)다. 여기선 앱의
 * (authed)/layout 이 하던 일만 한다: 로그인 확인 → 내 케이스·프로필을 한 번 읽어 → 화면에 넘긴다.
 * 겉틀은 PC 배치(DeskShell) — 메뉴 윗줄은 이 사이트(DemoShell)가, 아랫줄부터는 겉틀이 그린다.
 *
 * 로그인은 고객 앱 세션을 따른다.
 * proxy.ts 의 /lab 키 주소 게이트 뒤에 있다(운영자 전용).
 */
export default async function MyLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()
  // 로그인 화면으로 넘기지 않고 이 주소에서 바로 확인한다 — 확인되면 열려던 화면이 그대로 열린다.
  // (넘기면 주소를 잃어, 설정 같은 깊은 주소로 들어와도 늘 준비 화면으로 갔다.)
  if (!user) return <MyLogin here />

  const [casesResult, profileResult, transportOrgsResult] = await Promise.all([
    listMyCases(),
    ensureMyProfile(),
    listAvailableOrgs('transport'),
  ])
  if (!casesResult.ok) return (
    <main className="my-login"><div className="my-login-card" role="alert">
      <h1>여정을 불러오지 못했어요</h1>
      <p>잠시 후 다시 시도해 주세요. 기존 여정은 그대로 유지됩니다.</p>
      <a href={MY_BASE + '/cases/'}>다시 불러오기</a>
    </div></main>
  )
  const cases = casesResult.value
  const profile = profileResult.ok ? profileResult.value : null
  const transportAvailable = transportOrgsResult.ok && transportOrgsResult.value.length > 0
  const primary = cases[0] ?? null
  const partnersResult = primary
    ? await getPartnerOrgsByIds(primary.org_id ?? null, primary.transport_org_id ?? null)
    : null
  const partners = partnersResult?.ok ? partnersResult.value : { vet: null, transport: null }

  return (
    <div className="pm-app-root">
      {/* 고른 화면 모드(다크)를 첫 그림 전에 반영 — 밝게 떴다가 어두워지는 깜빡임 방지. 앱과 같은 스크립트. */}
      <script dangerouslySetInnerHTML={{ __html: THEME_NO_FLASH }} />
      <MySession user={user.id} />
      <ThemeProvider>
        <ConfirmProvider>
          <NavGuardProvider>
            <MediaViewerProvider>
              <CaseDataProvider
                initialCases={cases}
                initialProfile={profile}
                initialPartners={partners}
                initialTransportAvailable={transportAvailable}
                userEmail={user.email ?? null}
              >
                <Suspense fallback={<div className="my-loading" />}>
                  <DeskShell hosted>{children}</DeskShell>
                </Suspense>
              </CaseDataProvider>
            </MediaViewerProvider>
          </NavGuardProvider>
        </ConfirmProvider>
      </ThemeProvider>
    </div>
  )
}
