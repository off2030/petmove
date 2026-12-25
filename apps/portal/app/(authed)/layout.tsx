import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createAdminClient } from '@petmove/auth'
import { getCurrentUser } from '@petmove/auth/server'
import { verifyPreviewToken } from '@petmove/auth/preview-token'
import type { CaseRow } from '@petmove/domain'
import { BottomNav } from '@petmove/screens/components/portal-shell/bottom-nav'
import { CaseDataProvider } from '@petmove/screens/components/portal-shell/case-data-provider'
import { CaseSwipe } from '@petmove/screens/components/portal-shell/case-swipe'
import { TabHost } from '@petmove/screens/components/portal-shell/tab-host'
import { TopBar } from '@petmove/screens/components/portal-shell/top-bar'
import { listMyCases } from '@petmove/screens/lib/actions/cases'
import { ensureMyProfile } from '@petmove/screens/lib/actions/profile'
import { getPartnerOrgsByIds, listAvailableOrgs, type PartnerOrg } from '@petmove/screens/lib/actions/partners'
import { TabSkeleton } from '@petmove/screens/components/portal-shell/tab-skeleton'
import { DeskSwitch } from '@petmove/screens/components/desk/desk-switch'
import { DESK_COOKIE } from '@petmove/screens/lib/desk/constants'
import { isOperatorUser } from '@petmove/screens/lib/desk/operator'

export const dynamic = 'force-dynamic'

/**
 * 인증된 보호자 셸. 4탭 (일정/서류/서비스/내 정보) 공통 레이아웃.
 *
 * 콜드 스타트 스트리밍(2026-07-12): 데이터(getUser+cases+profile)를 기다리는 동안 아무것도
 * 안 보이던 것을, 정적 스켈레톤을 먼저 흘려보내고(첫 페인트 즉시) 본체가 준비되면 교체하는
 * 구조로. 네이티브 스플래시가 빈 화면 대신 스켈레톤 위에서 걷힌다.
 *
 * 일반 진입: getUser + listMyCases + getMyProfile (모두 RLS 위 단일 쿼리). CaseDataProvider
 * 가 cases + profile 을 client Context 로 공유 — 모든 탭 페이지가 추가 fetch 없이 메모리에서
 * 조회. Provider 는 (authed) 세션 동안 한 번만 마운트되어 Realtime 구독도 한 번만.
 *
 * 미리보기 진입: 펫무브워크 "고객앱 미리보기" 가 심은 pm_preview 쿠키가 유효하면, 보호자
 * 세션 없이 service-role 로 해당 케이스 한 건만 읽어 같은 셸을 읽기 전용으로 렌더한다.
 * 입력 폼은 <fieldset disabled> 로 일괄 비활성 — 네비게이션(<a>)은 그대로 동작한다.
 */
export default function AuthedLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<BootSkeleton />}>
      <AuthedBody>{children}</AuthedBody>
    </Suspense>
  )
}

/** 데이터 준비 전 첫 페인트 — Shell 과 같은 프레임(배경·상단 여백)에 스켈레톤만. */
function BootSkeleton() {
  return (
    <div
      style={{
        background: 'var(--pm-bg)',
        color: 'var(--pm-ink)',
        height: '100dvh',
        overflow: 'hidden',
        paddingTop: 'calc(var(--pm-top-inset) + 48px)',
      }}
    >
      <TabSkeleton rows={3} />
    </div>
  )
}

async function AuthedBody({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies()
  const previewToken = cookieStore.get('pm_preview')?.value
  const previewPayload = previewToken ? verifyPreviewToken(previewToken) : null
  // PC 배치(비공개 시안)의 직전 폭 판정 — 운영자에게만 쓰인다(DeskSwitch 참고).
  const deskHint = cookieStore.get(DESK_COOKIE)?.value
  const deskInitialWide = deskHint === '1' ? true : deskHint === '0' ? false : null

  if (previewPayload) {
    const cases = await loadPreviewCases(previewPayload.caseId)
    const primary = cases[0] ?? null
    const previewPartners = primary
      ? await loadPreviewPartners(primary)
      : { vet: null, transport: null }
    return (
      <CaseDataProvider
        initialCases={cases}
        initialProfile={null}
        initialPartners={previewPartners}
        initialTransportAvailable={false}
        userEmail={null}
        previewMode
      >
        {/* 미리보기에서 PC 배치는 로컬 개발 확인용으로만 — 운영 배포에선 종전 그대로. */}
        <Shell
          preview
          desk={process.env.NODE_ENV === 'development' ? { initialWide: deskInitialWide } : null}
        >
          {children}
        </Shell>
      </CaseDataProvider>
    )
  }

  const user = await getCurrentUser()
  if (!user) redirect('/login?next=/cases')

  // ensureMyProfile: 프로필 행이 없으면(Apple 로그인이 /auth/callback 을 우회해 생성 안 됨)
  // 진입 시 자가 생성 — 아바타·설정 저장이 "프로파일을 찾을 수 없습니다"로 실패하던 것 해소.
  // listAvailableOrgs 는 cases 와 무관 — 첫 라운드에 같이 태워 왕복 한 번을 줄인다(콜드 스타트).
  // isOperatorUser: PC 화면(비공개 시안) 노출 조건 — 운영자 계정만. 같은 라운드에 병렬로.
  const [casesResult, profileResult, transportOrgsResult, isOperator] = await Promise.all([
    listMyCases(),
    ensureMyProfile(),
    listAvailableOrgs('transport'),
    isOperatorUser(),
  ])
  const cases = casesResult.ok ? casesResult.value : []
  const profile = profileResult.ok ? profileResult.value : null
  // 담당 운송업체 메뉴는 선택 가능한 운송 조직이 하나라도 있을 때만 노출한다(없으면 빈
  // 선택지를 보여주는 미완성 인상 방지). 카탈로그 유무를 미리 읽어 내려보내, client 에서
  // 따로 fetch 하지 않고 깜빡임 없이 섹션을 숨긴다.
  const transportAvailable = transportOrgsResult.ok && transportOrgsResult.value.length > 0

  // 담당 병원·운송 카드도 첫 진입에 같이 채운다 — cases 에 이미 있는 org_id 로 organizations
  // 한 번만 조회. client useEffect 로 따로 fetch 하던 [내 정보] 병원 카드의 "빈칸→이름→로고"
  // 3단 깜빡임을 없애기 위함. 미연결이면 쿼리 자체를 건너뜀.
  const primary = cases[0] ?? null
  const partnersResult = primary
    ? await getPartnerOrgsByIds(primary.org_id ?? null, primary.transport_org_id ?? null)
    : null
  const partners = partnersResult?.ok ? partnersResult.value : { vet: null, transport: null }

  return (
    <CaseDataProvider
      initialCases={cases}
      initialProfile={profile}
      initialPartners={partners}
      initialTransportAvailable={transportAvailable}
      userEmail={user.email ?? null}
    >
      <Shell desk={isOperator ? { initialWide: deskInitialWide } : null}>{children}</Shell>
    </CaseDataProvider>
  )
}

/**
 * 미리보기용 담당 병원·운송 카드 데이터 — 케이스의 org_id/transport_org_id 로
 * organizations 를 읽는다. getPartnerOrgsByIds 는 보호자 인증을 요구해 미리보기(비로그인)
 * 에선 못 쓰므로 service-role 로 같은 규칙(platform=담당 미정 → null)을 적용한다.
 * 안 채우면 [내 정보] 담당 병원 카드가 실제 보호자 화면과 달리 항상 빈칸으로 떴다.
 */
async function loadPreviewPartners(
  caseRow: CaseRow,
): Promise<{ vet: PartnerOrg | null; transport: PartnerOrg | null }> {
  const PLATFORM_ORG_ID = '00000000-0000-0000-0000-000000000002'
  const rawVet = caseRow.org_id ?? null
  const rawTsp = caseRow.transport_org_id ?? null
  const vetId = rawVet && rawVet !== PLATFORM_ORG_ID ? rawVet : null
  const tspId = rawTsp && rawTsp !== PLATFORM_ORG_ID ? rawTsp : null
  const ids = [vetId, tspId].filter((v): v is string => !!v)
  if (ids.length === 0) return { vet: null, transport: null }

  const admin = createAdminClient()
  const { data } = await admin
    .from('organizations')
    .select('id, name, name_en, org_type, avatar_url')
    .in('id', ids)
  const byId = new Map(((data ?? []) as PartnerOrg[]).map((o) => [o.id, o]))
  return {
    vet: vetId ? byId.get(vetId) ?? null : null,
    transport: tspId ? byId.get(tspId) ?? null : null,
  }
}

/**
 * pm_preview 토큰의 caseId 로 케이스를 service-role 로 읽는다 (보호자 RLS 우회).
 * 같은 보호자 계정(case_customer_links.user_id)에 연결된 케이스가 여럿이면 전부 반환 —
 * 실제 보호자가 보는 동물 전환 스위처(OtherCasesRow, 2건 이상일 때만 노출)가 미리보기에서도
 * 동일하게 나타나야 하므로. 연결된 계정이 없으면(관리자가 직접 만든 케이스 등) 그 한 건만.
 */
async function loadPreviewCases(caseId: string): Promise<CaseRow[]> {
  const admin = createAdminClient()
  const { data: link } = await admin
    .from('case_customer_links')
    .select('user_id')
    .eq('case_id', caseId)
    .maybeSingle()

  if (!link) {
    const { data } = await admin
      .from('cases')
      .select('*')
      .eq('id', caseId)
      .is('deleted_at', null)
      .maybeSingle()
    return data ? [data as CaseRow] : []
  }

  const { data } = await admin
    .from('cases')
    .select('*, case_customer_links!inner(user_id)')
    .eq('case_customer_links.user_id', link.user_id)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
  return ((data ?? []) as Array<Record<string, unknown>>).map(
    ({ case_customer_links: _l, ...rest }) => rest as unknown as CaseRow,
  )
}

function Shell({
  children,
  preview = false,
  desk = null,
}: {
  children: React.ReactNode
  preview?: boolean
  /**
   * PC 배치(비공개 시안) — 운영자 계정일 때만 값이 온다. null(보호자)이면 종전 모바일 셸만
   * 그리고 DeskSwitch 를 거치지 않는다. 값이 있으면 넓은 화면에서 PC 겉틀로 바뀐다.
   */
  desk?: { initialWide: boolean | null } | null
}) {
  const mobile = (
    <div
      style={{
        background: 'var(--pm-bg)',
        color: 'var(--pm-ink)',
        // WKWebView 의 루트 문서를 스크롤시키면 iOS rubber-band 중 position:fixed
        // 상·하단 바도 함께 움직여 보인다. 앱 셸은 viewport 에 고정하고 main 만
        // 스크롤시켜 고정 바를 WebView 루트 바운스에서 분리한다.
        height: '100dvh',
        minHeight: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <TopBar />
      {/* 탭 화면들은 TabHost 가 상주 mount — main 은 스크롤하지 않고(overflow hidden)
          각 pane/children 컨테이너가 자기 스크롤을 가진다. iOS 고정바 격리는 동일 유지. */}
      <main
        style={{
          flex: 1,
          minHeight: 0,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* 좌우 스와이프 = 동물 전환 (준비·서류에서만) — 옛 탭 스와이프는 제거,
            탭 이동은 하단 바 탭으로만 (2026-07-12 사용자 확정). */}
        <CaseSwipe>
          {preview ? (
            // 미리보기: 입력 폼(input/textarea/select)과 액션 버튼만 비활성 — 읽기 전용.
            // 단, '세부 정보' 펼침 토글([data-preview-allow])은 동작을 유지해 내용을 볼 수 있게 한다.
            // (이전엔 <fieldset disabled> 라 내부 <button> 까지 모두 막혀 펼침이 안 됐음.)
            // <a> 네비게이션(탭·단계 이동)은 영향 없음. pane 도 함께 읽기 전용이어야
            // 하므로 TabHost 전체를 감싼다.
            <div className="pm-preview-ro" style={{ display: 'contents' }}>
              <TabHost>{children}</TabHost>
            </div>
          ) : (
            <TabHost>{children}</TabHost>
          )}
        </CaseSwipe>
      </main>
      <BottomNav />
    </div>
  )
  if (!desk) return mobile
  return (
    <DeskSwitch initialWide={desk.initialWide} preview={preview} mobile={mobile}>
      {children}
    </DeskSwitch>
  )
}
