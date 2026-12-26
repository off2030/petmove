import { MySession } from '@/components/my/my-session'
import { getCurrentUser } from '@petmove/screens/lib/supabase/server'
import { DirectApply } from '@petmove/screens/components/apply/direct-apply'
import { isAppDestination } from '@petmove/screens/lib/app-destinations'
import { readPlan, countryKo } from '@/lib/demo-plan'
import { MyLogin } from '@/components/my/my-login'
import { ConfirmProvider } from '@petmove/ui'
import '@petmove/screens/styles/app.css'
import '@/styles/my.css'

export const metadata = { title: '새 여정 등록 · 펫무브', robots: { index: false, follow: false } }

export default async function ApplyPage({searchParams}: {searchParams: Promise<Record<string, unknown>>}) {
  const user = await getCurrentUser()
  // 이 주소(검색 조건 포함)에서 바로 로그인을 확인한다 — 확인되면 같은 조건의 등록 화면이 열린다.
  if (!user) return <MyLogin here />
  const plan = readPlan(await searchParams)
  const country = plan ? countryKo(plan.slug) : ''
  return <main className="pm-app-root my-apply">
    <MySession user={user.id} />
    {/* 등록 폼의 날짜 칸(DateTextField)이 확인창을 쓴다 — 앱은 최상위 겉틀이 감싸 주지만
        이 페이지는 내 여정 겉틀((authed)) 밖이라 여기서 감싼다. 빠지면 2단계에서 화면이 죽는다. */}
    <ConfirmProvider>
      <DirectApply plan={plan ? { destination: isAppDestination(country) ? country : '',
        trip: plan.trip, species: plan.species, depart: plan.depart } : undefined} />
    </ConfirmProvider>
  </main>
}
