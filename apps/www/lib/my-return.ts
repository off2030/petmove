// 내 여정 로그인 뒤 '처음 열려던 화면'으로 돌아가기 — 브라우저에서만 쓴다.
//
// 내 여정의 로그인 표시(쿠키)는 5분짜리라, 즐겨찾기·새로고침·오랜만의 방문처럼 깊은 주소로 바로
// 들어오면 로그인 확인부터 거친다. 그때 열려던 주소를 잃지 않게 한다.
//  - 앱 로그인이 살아 있으면: 그 주소에서 바로 확인하고 같은 주소를 다시 연다(저장할 것 없음).
//  - 앱 로그인 화면까지 다녀와야 하면: 떠나기 전에 주소를 이 탭의 저장소에 적어 두고, 돌아와서 읽는다.
import { MY_BASE } from '@/lib/lab-links'

const KEY = 'pm_demo_next'
/** 검색 조건(나라·동물·출국일)을 들고 로그인하러 갈 때 적어 두는 자리 — my-login.tsx 가 쓴다. */
export const PLAN_KEY = 'pm_demo_resume'

/** 지금 창의 주소(경로+쿼리). */
export function currentAddress(): string {
  return location.pathname + location.search
}

/** 돌아갈 주소로 쓸 수 있는지 — 내 여정 구역 안의 화면 주소만(로그인·인증 주소 제외). */
function usable(address: string | null): address is string {
  if (!address || !address.startsWith(MY_BASE + '/')) return false
  const inner = address.slice(MY_BASE.length)
  return !/^\/(login|auth)(\/|\?|$)/.test(inner)
}

/** 지금 주소를 돌아올 곳으로 적어 둔다. 전에 적어 둔 검색 조건은 지운다(주소가 이긴다). */
export function rememberReturn(): void {
  try {
    sessionStorage.removeItem(PLAN_KEY)
    const address = currentAddress()
    if (usable(address)) sessionStorage.setItem(KEY, address)
    else sessionStorage.removeItem(KEY)
  } catch { /* 저장소가 없는 브라우저 — 내 여정 첫 화면으로 돌아간다. */ }
}

/** 적어 둔 주소를 읽는다(없거나 못 쓰는 값이면 null). */
export function savedReturn(): string | null {
  try {
    const address = sessionStorage.getItem(KEY)
    return usable(address) ? address : null
  } catch {
    return null
  }
}

export function forgetReturn(): void {
  try { sessionStorage.removeItem(KEY) } catch { /* 저장소가 없는 브라우저 */ }
}
