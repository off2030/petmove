import { type NextRequest, NextResponse } from 'next/server'
import { DESK_LAB_COOKIE, isLabKey } from '@petmove/screens/lib/desk/lab-key'

export const dynamic = 'force-dynamic'

/**
 * 개편 데모에서 넘어오는 입구 — /lab-enter?key=<데모 키>.
 *
 * 펫무브 페이지의 데모 '내 여정'이 웹앱을 담을 때 이 주소로 연다. 키가 맞으면 httpOnly 쿠키로
 * 기억하고 내 여정(/cases)으로 보낸다(주소에 키가 남지 않게). 이후 이 브라우저에는 로그인한 계정과
 * 무관하게 PC 화면이 열린다(lib/desk/operator.ts).
 *
 * 키가 없거나 틀리면 404 — 이런 주소가 있다는 것 자체를 드러내지 않는다.
 * proxy.ts PUBLIC_PREFIXES 에 등록돼 있다(로그인 전에도 통과해야 로그인 안내까지 이어진다).
 */
export function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get('key')
  if (!isLabKey(key)) {
    return new NextResponse('Not Found', {
      status: 404,
      headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    })
  }
  // '/' 를 거치지 않고 바로 /cases 로 — '/' 는 로그인 확인만 하고 다시 넘기는 한 번의 왕복이다.
  // 로그인 전이면 proxy 가 /login 으로 보낸다.
  const res = NextResponse.redirect(new URL('/cases', request.url))
  res.cookies.set(DESK_LAB_COOKIE, key as string, {
    httpOnly: true,
    secure: request.nextUrl.protocol === 'https:',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
  res.headers.set('Cache-Control', 'private, no-store')
  res.headers.set('Referrer-Policy', 'no-referrer')
  res.headers.set('X-Robots-Tag', 'noindex, nofollow')
  return res
}
