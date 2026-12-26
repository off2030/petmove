'use client'

import { useEffect } from 'react'
import { bindDemoUser, syncSession } from '@petmove/screens/lib/supabase/demo-session'
import { supabaseBrowser } from '@petmove/screens/lib/supabase/browser'
import { MY_BASE } from '@/lib/lab-links'
import { rememberReturn } from '@/lib/my-return'

export function MySession({ user }: { user: string }) {
  useEffect(() => {
    try { sessionStorage.removeItem('pm_demo_entry') } catch { /* 저장소가 없는 브라우저 */ }
    const unbind = bindDemoUser(user)
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const check = async () => {
      if (document.hidden) return
      clearTimeout(timer)
      try {
        const session = await syncSession()
        if (!active) return
        if (!session || session.user !== user) {
          // 보던 화면을 적어 두고 로그인 확인으로 — 다시 로그인하면 이 화면으로 돌아온다.
          rememberReturn()
          location.replace(MY_BASE + '/login/?resume=1')
          return
        }
        const delay = Math.min(180000, Math.max(5000, session.expires * 1000 - Date.now() - 30000))
        timer = setTimeout(check, delay)
        await supabaseBrowser.realtime.setAuth(session.access)
      } catch {
        if (active) timer = setTimeout(check, 15000)
      }
    }
    void check()
    window.addEventListener('pageshow', check)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      unbind()
      active = false
      clearTimeout(timer)
      window.removeEventListener('pageshow', check)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [user])
  return null
}
