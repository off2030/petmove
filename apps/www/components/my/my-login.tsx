'use client'

import { useEffect, useState } from 'react'
import { demoLogin, syncSession } from '@petmove/screens/lib/supabase/demo-session'
import { planLabel, planParams, readPlan, type Plan } from '@/lib/demo-plan'
import { DEMO_MY_URL, MY_BASE } from '@/lib/lab-links'
import { PLAN_KEY as resumeKey, forgetReturn, rememberReturn, savedReturn } from '@/lib/my-return'

function savedPlan() {
  const query = sessionStorage.getItem(resumeKey)
  return query ? readPlan(Object.fromEntries(new URLSearchParams(query))) : null
}

/**
 * 내 여정 로그인 확인 — 앱 로그인이 살아 있으면 바로 들여보내고, 아니면 앱 로그인으로 보낸다.
 *  - plan:   검색 조건을 들고 온 경우 — 로그인 뒤 그 조건의 '준비 시작'으로.
 *  - here:   내 여정의 어느 화면 주소에서 바로 그려진 경우 — 로그인 뒤 그 주소 그대로(lib/my-return.ts).
 *  - resume: 앱 로그인 화면에서 막 돌아온 경우 — 떠나기 전에 적어 둔 조건·주소를 이어 간다.
 */
export function MyLogin({ plan, resume, here }: { plan?: Plan; resume?: boolean; here?: boolean }) {
  const [state, setState] = useState<'checking' | 'login' | 'error'>('checking')
  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const session = await syncSession()
        if (!active) return
        if (!session) return setState('login')
        let next = plan
        let back: string | null = null
        try {
          if (!next && resume) next = savedPlan() || undefined
          if (!next && resume) back = savedReturn()
          sessionStorage.removeItem(resumeKey)
          forgetReturn()
          // 쿠키가 차단된 브라우저에서 로그인 화면과 여정 사이의 무한 이동 방지.
          const last = Number(sessionStorage.getItem('pm_demo_entry'))
          if (Date.now() - last < 4000) return setState('error')
          sessionStorage.setItem('pm_demo_entry', String(Date.now()))
        } catch { /* 저장소가 없어도 로그인은 진행한다. */ }
        if (next) location.replace(MY_BASE + '/start/?' + planParams(next))
        // 열려던 화면 주소에 그대로 있다 — 같은 주소를 다시 열면 이번엔 화면이 나온다.
        else if (here) location.reload()
        else location.replace(back ?? DEMO_MY_URL)
      } catch {
        if (active) setState('error')
      }
    }
    void check()
    window.addEventListener('focus', check)
    return () => {
      active = false
      window.removeEventListener('focus', check)
    }
  }, [plan, resume, here])

  function login() {
    if (state === 'error') return location.reload()
    try {
      if (plan) sessionStorage.setItem(resumeKey, planParams(plan))
      else if (!resume) sessionStorage.removeItem(resumeKey)
    } catch { /* 저장소가 없는 브라우저 */ }
    // 앱 로그인 화면을 다녀오면 이 주소를 잃는다 — 떠나기 전에 적어 둔다.
    if (plan) forgetReturn()
    else if (here) rememberReturn()
    else if (!resume) forgetReturn()
    location.assign(demoLogin)
  }

  return (
    <main className="my-login">
      <div className="my-login-card">
        <h1>내 여정 로그인</h1>
        {plan && <p><b>{planLabel(plan)}</b></p>}
        <p role="status">{state === 'checking' ? '펫무브 앱 로그인 상태를 확인하고 있어요.'
          : state === 'error' ? '로그인 상태를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.'
          : '앱에서 쓰는 계정으로 로그인하면 홈페이지에서도 같은 여정을 이어갈 수 있어요.'}</p>
        {state !== 'checking' && <button type="button" onClick={login}>
          {state === 'error' ? '다시 시도' : '펫무브 계정으로 로그인'}
        </button>}
      </div>
    </main>
  )
}
