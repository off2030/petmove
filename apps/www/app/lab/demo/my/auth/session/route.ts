import { NextResponse } from 'next/server'
import { signProof, WEBSITE } from '@petmove/screens/lib/supabase/demo-proof'
import { DEMO_ACCESS, getCurrentUser } from '@petmove/screens/lib/supabase/server'
import { MY_BASE } from '@/lib/lab-links'

// /lab 게이트 안에서만 요청 가능. 쿠키 값은 다음 요청의 getUser에서 다시 검증한다.
export async function POST(request: Request) {
  if (new URL(request.url).origin !== WEBSITE || request.headers.get('origin') !== WEBSITE) {
    return new Response(null, { status: 403 })
  }
  const action = request.headers.get('x-petmove-demo')
  const headers = { 'Cache-Control': 'private, no-store' }
  if (action === 'sync') return Response.json({ proof: signProof('sync') }, { headers })
  if (action === 'logout') {
    const user = await getCurrentUser()
    if (!user) return new Response(null, { status: 401 })
    if (request.headers.get('x-petmove-account') !== user.id) return new Response(null, { status: 409 })
    return Response.json({ proof: signProof('logout', user.id) }, { headers })
  }
  if (action !== 'store' && action !== 'clear') return new Response(null, { status: 400 })
  const token = action === 'store' ? request.headers.get('authorization')?.slice(7) : ''
  if (action === 'store' && (!token || token.length > 3800 || !/^[\w.-]+$/.test(token))) {
    return new Response(null, { status: 400 })
  }
  const response = new NextResponse(null, { status: 204, headers })
  response.cookies.set(DEMO_ACCESS, token || '', {
    path: MY_BASE + '/', httpOnly: true, secure: true, sameSite: 'lax',
    maxAge: token ? lifetime(token) : 0,
  })
  return response
}

// 쿠키는 토큰이 살아 있는 동안만 둔다(최대 1시간). 5분으로 짧게 두면 잠깐 자리를 비웠다 올 때마다
// '로그인 상태 확인'을 다시 거쳐 진입이 느렸다. 만료 시각은 쿠키 수명에만 쓰고, 토큰 자체는
// 요청마다 getUser 가 검증한다 — 읽지 못하면 종전처럼 5분.
function lifetime(token: string) {
  try {
    const { exp } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString())
    const left = Math.floor(Number(exp) - Date.now() / 1000)
    if (Number.isFinite(left)) return Math.min(3600, Math.max(60, left))
  } catch { /* 형식이 다른 토큰 */ }
  return 300
}
