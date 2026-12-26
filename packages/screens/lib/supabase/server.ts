import { cache } from 'react'
import { cookies } from 'next/headers'
import { createClient as createSupabase } from '@supabase/supabase-js'
import * as app from '@petmove/auth/server'
import { APP_BASE } from '../route-base'

export const DEMO_ACCESS = '__Secure-pm_demo_access'
const access = cache(async () => (await cookies()).get(DEMO_ACCESS)?.value)

// 데모에서는 기존 www 로그인 쿠키를 무시한다. 앱이 전달한 고객 토큰으로 RLS를 적용한다.
export const createClient = !APP_BASE ? app.createClient : cache(async () => {
  const token = await access()
  return createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: token ? { Authorization: 'Bearer ' + token } : {} },
    })
})

export const getCurrentUser = !APP_BASE ? app.getCurrentUser : cache(async () => {
  const token = await access()
  if (!token) return null
  const client = await createClient()
  const { data } = await client.auth.getUser(token)
  return data.user
})
