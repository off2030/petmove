import { APP_BASE } from '../route-base'

const portal = 'https://app.petmove.co.kr'
export const demoLogin = portal + '/login?next=%2Fapi%2Fauth%2Fdemo-return'

type Session = { user: string; access: string; expires: number }
let pending: Promise<Session | null> | undefined
let last: Session | null = null
let signingOut = false
let displayedUser: string | undefined

export function bindDemoUser(user: string) {
  displayedUser = user
  return () => { if (displayedUser === user) displayedUser = undefined }
}

function website(action: string, token?: string) {
  return fetch(APP_BASE + '/auth/session/', {
    method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
    headers: {
      'X-Petmove-Demo': action,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(action === 'logout' && displayedUser ? { 'X-Petmove-Account': displayedUser } : {}),
    },
  })
}

async function exchange(action: 'sync' | 'logout') {
  const request = await website(action)
  if (action === 'logout' && request.status === 409) return request
  if (!request.ok) throw new Error('demo unavailable')
  const { proof } = await request.json()
  return fetch(portal + '/api/auth/demo-session', {
    method: 'POST', headers: { 'X-Petmove-Demo': proof }, credentials: 'include',
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000),
  })
}

async function update() {
  const response = await exchange('sync')
  if (!response.ok && response.status !== 401) throw new Error('session unavailable')
  const session: Session | null = response.ok ? await response.json() : null
  const result = await website(session ? 'store' : 'clear', session?.access)
  if (!result.ok) throw new Error('session unavailable')
  last = session
  return session
}

// 실시간 구독·화면 복귀가 겹쳐도 한 번만 갱신한다. 네트워크 오류는 로그아웃으로 취급하지 않는다.
export function syncSession() {
  if (signingOut) return Promise.resolve(null)
  return pending ??= update().finally(() => { pending = undefined })
}

export async function browserAccess() {
  if (typeof window === 'undefined' || signingOut) return null
  if (last && last.expires * 1000 > Date.now() + 30000) return last.access
  return (await syncSession())?.access ?? null
}

export async function demoSignOut() {
  if (signingOut) return
  signingOut = true
  try {
    await pending
    const response = await exchange('logout')
    if (![204, 401, 409].includes(response.status)) throw new Error('logout unavailable')
    last = null
    if (!(await website('clear')).ok) throw new Error('logout unavailable')
    location.replace(APP_BASE + '/login/')
  } catch {
    signingOut = false
    window.alert('로그아웃을 확인하지 못했어요. 새로고침 후 다시 시도해 주세요.')
  }
}
