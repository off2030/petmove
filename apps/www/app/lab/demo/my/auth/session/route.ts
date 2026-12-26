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
    maxAge: token ? 300 : 0,
  })
  return response
}
