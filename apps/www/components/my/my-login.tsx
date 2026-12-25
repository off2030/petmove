'use client'

// 내 여정 로그인 화면 — 지금은 구글만. 로그인 계정·데이터는 앱과 같다(같은 Supabase).
// 카카오·네이버·이메일은 공개 전에 앱의 로그인 화면과 합치면서 붙인다.
import { useState } from 'react'
import { supabaseBrowser } from '@petmove/screens/lib/supabase/browser'
import { MY_BASE } from '@/lib/lab-links'

export function MyLogin({ error }: { error: string | null }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(error)

  async function google() {
    setBusy(true)
    setMessage(null)
    const { error } = await supabaseBrowser.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${MY_BASE}/auth/callback/` },
    })
    if (error) {
      setMessage(error.message)
      setBusy(false)
    }
  }

  return (
    <main className="my-login">
      <div className="my-login-card">
        <h1>내 여정 로그인</h1>
        <p>앱에서 쓰던 계정으로 로그인하면 준비 중인 여정이 그대로 열려요.</p>
        <button type="button" onClick={google} disabled={busy}>
          {busy ? '구글로 이동하는 중…' : 'Google 계정으로 계속'}
        </button>
        {message && <p className="my-login-error">{message}</p>}
      </div>
    </main>
  )
}
