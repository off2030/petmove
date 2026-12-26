import { MySession } from '@/components/my/my-session'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@petmove/screens/lib/supabase/server'
import { listMyCases } from '@petmove/screens/lib/actions/cases'
import { isAppDestination } from '@petmove/screens/lib/app-destinations'
import { readPlan, countryKo, planLabel, planParams } from '@/lib/demo-plan'
import { DEMO_URL, MY_BASE } from '@/lib/lab-links'
import { MyLogin } from '@/components/my/my-login'
import '@/styles/my.css'

export const metadata = { title: '준비 시작 · 펫무브', robots: { index: false, follow: false } }

export default async function Start({ searchParams }: {searchParams: Promise<Record<string, unknown>>}) {
  const plan = readPlan(await searchParams)
  if (!plan) redirect(DEMO_URL)
  const user = await getCurrentUser()
  if (!user) return <MyLogin plan={plan}/>
  const result = await listMyCases()
  const country = countryKo(plan.slug)
  const query = planParams(plan)
  const supported = isAppDestination(country)
  const related = result.ok ? result.value.filter(c => c.destination?.split(',').some(v => v.trim() === country)
    && (!c.data?.species || c.data.species === plan.species)) : []
  return <main className="my-login"><div className="my-login-card my-start">
    <MySession user={user.id} />
    <h1>{planLabel(plan)}</h1>
    {!result.ok ? <a href={MY_BASE + '/start/?' + query}>여정을 다시 불러오기</a> : <>
      <p>{related.length ? '같은 목적지의 여정이 있어요. 이어서 준비하거나 새로 등록하세요.'
        : !supported && plan.slug !== 'eu' ? '이 여행지는 아직 웹에서 등록할 수 없어요. 준비 방법은 상담으로 안내해 드려요.'
        : supported ? '이 조건으로 새 여정을 등록할 수 있어요.' : '등록 화면에서 실제 여행할 나라를 선택해 주세요.'}</p>
      {related.map(c => <Link key={c.id} href={MY_BASE + '/cases/' + c.id + '/journey/?dest=' + encodeURIComponent(country)}>
        {c.pet_name} · {c.departure_date || '출국일 미확정'} 이어서 준비
      </Link>)}
      {(supported || plan.slug === 'eu') && <Link className="primary" href={MY_BASE+'/apply/?'+query}>새 여정 등록</Link>}
      {!supported && plan.slug !== 'eu' && <Link href={DEMO_URL+'contact/'}>등록 가능 여부 문의하기</Link>}
      <Link href={MY_BASE+'/cases/'}>내 여정 전체 보기</Link>
    </>}
    <Link href={DEMO_URL}>검색 조건 변경</Link>
  </div></main>
}
