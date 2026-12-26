import { cookies } from 'next/headers'
import { PLAN_COOKIE, readPlan, planParams } from '@/lib/demo-plan'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@petmove/auth'
import { createClient } from '@petmove/auth/server'
import { autoLinkCasesByEmail, ensureCustomerProfile } from '@petmove/screens/lib/supabase/customer'
import { MY_BASE } from '@/lib/lab-links'

// 구글 로그인에서 돌아오는 자리 — 코드를 이 사이트 주소의 세션으로 바꾼다.
// 처음 로그인한 계정이면 앱과 똑같이 프로필을 만들고 이메일이 같은 케이스를 잇는다.
export async function GET(request: Request) {
  const url = new URL(request.url)
  const toLogin = (message?: string | null) =>
    NextResponse.redirect(
      new URL(`${MY_BASE}/login/${message ? `?error=${encodeURIComponent(message)}` : ''}`, url.origin),
    )

  const failed = url.searchParams.get('error_description')
  if (failed) return toLogin(failed)
  const code = url.searchParams.get('code')
  if (!code) return toLogin()

  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error || !data.user) return toLogin(error?.message ?? '로그인하지 못했어요. 다시 시도해 주세요.')

  const profile = await ensureCustomerProfile(supabase, data.user).catch(() => ({ created: false }))
  if (profile.created) {
    try {
      await autoLinkCasesByEmail(createAdminClient(), data.user)
    } catch {
      /* best-effort — 앱과 같다 */
    }
  }
  const resume = (await cookies()).get(PLAN_COOKIE)?.value
  const plan = resume && readPlan(Object.fromEntries(new URLSearchParams(resume)))
  const target = plan ? '/start/?' + planParams(plan) : '/cases/'
  const response = NextResponse.redirect(new URL(MY_BASE + target, url.origin))
  response.cookies.set(PLAN_COOKIE, '', { path: MY_BASE + '/auth/callback/', maxAge: 0 })
  return response
}
