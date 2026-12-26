import { NextResponse } from 'next/server'
import { createClient } from '@petmove/auth/server'
import { checkProof, WEBSITE, PORTAL } from '@petmove/screens/lib/supabase/demo-proof'

const headers = {
  'Access-Control-Allow-Origin': WEBSITE,
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': 'X-Petmove-Demo',
  'Access-Control-Allow-Methods': 'POST',
  'Cache-Control': 'private, no-store',
  'Vary': 'Origin',
}

function allowed(request: Request) {
  return new URL(request.url).origin === PORTAL && request.headers.get('origin') === WEBSITE
}

function empty(status: number) {
  return new Response(null, { status, headers })
}

export function OPTIONS(request: Request) {
  return empty(allowed(request) ? 204 : 403)
}

// 앱만 refresh token을 보유하고 회전시킨다. 데모에는 검증한 access token만 전달한다.
export async function POST(request: Request) {
  if (!allowed(request)) return empty(403)
  const proof = checkProof(request.headers.get('x-petmove-demo') ?? '')
  if (!proof) return empty(403)
  const client = await createClient()
  const { data: { session }, error } = await client.auth.getSession()
  if (error) return empty(error.status && error.status < 500 ? 401 : 503)
  if (!session) return empty(401)
  const { data: { user }, error: invalid } = await client.auth.getUser(session.access_token)
  if (invalid || !user) return empty(invalid?.status && invalid.status < 500 ? 401 : 503)
  if (proof.action === 'logout') {
    if (proof.user !== user.id) return empty(409)
    const result = await client.auth.signOut({ scope: 'local' })
    if (result.error) return empty(503)
    // 다른 앱 탭이 복귀할 때 이전 계정 화면을 버리도록 한다. 계정이나 인증 정보는 담지 않는다.
    const response = new NextResponse(null, { status: 204, headers })
    response.cookies.set('__Host-pm_demo_logout', String(Date.now()), {
      secure: true, path: '/', sameSite: 'lax', maxAge: 86400,
    })
    return response
  }
  return Response.json({ access: session.access_token, user: user.id,
    expires: session.expires_at }, { headers })
}
