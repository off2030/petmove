import { cookies } from 'next/headers'
import { createClient } from '@petmove/auth/server'
import { DESK_LAB_COOKIE, isLabKey } from '@petmove/screens/lib/desk/lab-key'

/**
 * PC 화면(비공개 시안)을 보여줄지 — 둘 중 하나면 보여준다.
 *
 *  1. 개편 데모 키를 가진 브라우저 — 펫무브 페이지의 데모 '내 여정'으로 들어온 적이 있다
 *     (/lab-enter 가 pm_desk_lab 쿠키를 심는다). 어떤 계정으로 로그인했든 해당한다.
 *     운영자가 평소 쓰는 보호자 계정은 운영자 표시(is_super_admin)가 없는 다른 계정일 수 있어
 *     계정 조건만으로는 데모에서 PC 화면이 안 열렸다(2026-12-25).
 *  2. 운영자 계정(profiles.is_super_admin) — DB 함수 public.is_super_admin() 을 **본인 세션으로**
 *     호출한다(RLS 정책들이 쓰는 그 함수). 보호자 계정은 profiles 행이 없거나 false.
 *
 * 그 밖의 계정·조회 실패는 false(= 종전 모바일 셸).
 */
export async function isOperatorUser(): Promise<boolean> {
  try {
    if (isLabKey((await cookies()).get(DESK_LAB_COOKIE)?.value)) return true
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('is_super_admin')
    return !error && data === true
  } catch {
    return false
  }
}
