import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@petmove/auth/server'
import { MyLogin } from '@/components/my/my-login'
import { MY_BASE } from '@/lib/lab-links'
import '@/styles/my.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '로그인 · 펫무브',
  robots: { index: false, follow: false },
}

// 내 여정 로그인 — 이 사이트 주소의 세션을 만든다. 이미 로그인돼 있으면 바로 내 여정으로.
export default async function MyLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  if (await getCurrentUser()) redirect(`${MY_BASE}/`)
  const { error } = await searchParams
  return <MyLogin error={error ?? null} />
}
