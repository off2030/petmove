import { MyLogin } from '@/components/my/my-login'
import '@/styles/my.css'

export const metadata = {
  title: '로그인 · 펫무브',
  robots: { index: false, follow: false },
}

export default async function MyLoginPage({ searchParams }: {
  searchParams: Promise<{ resume?: string }>
}) {
  return <MyLogin resume={(await searchParams).resume === '1'} />
}
