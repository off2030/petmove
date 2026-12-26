import { NextResponse } from 'next/server'
import { MY_BASE } from '@/lib/lab-links'

// 이전 구글 로그인 도중 돌아온 브라우저도 앱 계정으로 다시 확인한다.
export function GET(request: Request) {
  return NextResponse.redirect(new URL(MY_BASE + '/login/', request.url))
}
