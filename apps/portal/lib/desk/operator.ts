import { createClient } from '@petmove/auth/server'

/**
 * 로그인한 계정이 운영자(profiles.is_super_admin)인지 — PC 화면 비공개 시안의 노출 조건.
 *
 * DB 함수 public.is_super_admin() 을 **본인 세션으로** 호출한다(RLS 정책들이 쓰는 그 함수).
 * 보호자 계정은 profiles 행이 없거나 false → false. 조회 실패도 false(= 종전 모바일 셸).
 */
export async function isOperatorUser(): Promise<boolean> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('is_super_admin')
    return !error && data === true
  } catch {
    return false
  }
}
