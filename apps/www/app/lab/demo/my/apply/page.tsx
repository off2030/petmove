import { MySession } from '@/components/my/my-session'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@petmove/screens/lib/supabase/server'
import { DirectApply } from '@petmove/screens/components/apply/direct-apply'
import { isAppDestination } from '@petmove/screens/lib/app-destinations'
import { readPlan, countryKo } from '@/lib/demo-plan'
import { MY_BASE } from '@/lib/lab-links'
import '@petmove/screens/styles/app.css'
import '@/styles/my.css'

export const metadata = { title: '새 여정 등록 · 펫무브', robots: { index: false, follow: false } }

export default async function ApplyPage({searchParams}: {searchParams: Promise<Record<string, unknown>>}) {
  const user = await getCurrentUser()
  if (!user) redirect(MY_BASE + '/login/')
  const plan = readPlan(await searchParams)
  const country = plan ? countryKo(plan.slug) : ''
  return <main className="pm-app-root my-apply">
    <MySession user={user.id} />
    <DirectApply plan={plan ? { destination: isAppDestination(country) ? country : '',
      trip: plan.trip, species: plan.species, depart: plan.depart } : undefined} />
  </main>
}
