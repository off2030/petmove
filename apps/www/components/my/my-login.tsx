'use client'

import { useEffect, useState } from 'react'
import { demoLogin, syncSession } from '@petmove/screens/lib/supabase/demo-session'
import { planLabel, planParams, readPlan, type Plan } from '@/lib/demo-plan'
import { DEMO_MY_URL, MY_BASE } from '@/lib/lab-links'

const resumeKey = 'pm_demo_resume'

function savedPlan() {
  const query = sessionStorage.getItem(resumeKey)
  return query ? readPlan(Object.fromEntries(new URLSearchParams(query))) : null
}

export function MyLogin({ plan, resume }: { plan?: Plan; resume?: boolean }) {
  const [state, setState] = useState<'checking' | 'login' | 'error'>('checking')
  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const session = await syncSession()
        if (!active) return
        if (!session) return setState('login')
        let next = plan
        try {
          if (!next && resume) next = savedPlan() || undefined
          sessionStorage.removeItem(resumeKey)
          // 쿠키가 차단된 브라우저에서 로그인 화면과 여정 사이의 무한 이동 방지.
          const last = Number(sessionStorage.getItem('pm_demo_entry'))
          if (Date.now() - last < 4000) return setState('error')
          sessionStorage.setItem('pm_demo_entry', String(Date.now()))
        } catch { /* 저장소가 없어도 로그인은 진행한다. */ }
        location.replace(next ? MY_BASE + '/start/?' + planParams(next) : DEMO_MY_URL)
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
  }, [plan, resume])

  function login() {
    if (state === 'error') return location.reload()
    try {
      if (plan) sessionStorage.setItem(resumeKey, planParams(plan))
      else if (!resume) sessionStorage.removeItem(resumeKey)
    } catch { /* 저장소가 없는 브라우저 */ }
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
