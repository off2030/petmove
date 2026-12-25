'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useEmbedded } from '@petmove/screens/lib/desk/embedded'
import { LoginForm } from './login-form'

/**
 * 로그인 화면 진입 — 평소엔 LoginForm 그대로.
 *
 * 펫무브 페이지 안에 끼워져 열렸을 때만(useEmbedded) 로그인 폼 대신 "새 창에서 로그인" 안내를
 * 보여준다. 네이버·카카오 등의 로그인 화면은 끼운 칸 안에서 열리지 않기 때문이다.
 * 새 창에서 로그인하고 돌아오면(창에 다시 초점) 화면을 새로 읽어 원래 가려던 곳으로 간다.
 */
export function LoginEntry({ next, initialError }: { next: string; initialError: string | null }) {
  const embedded = useEmbedded()
  const router = useRouter()

  useEffect(() => {
    if (!embedded) return
    const recheck = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [embedded, router])

  if (!embedded) return <LoginForm next={next} initialError={initialError} />

  return (
    <main
      style={{
        minHeight: '100dvh',
        background: 'var(--pm-bg)',
        color: 'var(--pm-ink)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 380,
          background: 'var(--pm-surface)',
          border: '.5px solid var(--pm-line)',
          borderRadius: 18,
          padding: '32px 28px',
          textAlign: 'center',
        }}
      >
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 8px' }}>로그인이 필요해요</h1>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--pm-ink-2)', margin: '0 0 22px' }}>
          로그인하면 내 여정이 여기에 바로 열려요
        </p>
        <a
          href="/login"
          target="_blank"
          rel="noopener"
          style={{
            display: 'block',
            background: 'var(--pm-accent)',
            color: '#fff',
            fontSize: 15,
            fontWeight: 600,
            borderRadius: 12,
            padding: '13px 16px',
            textDecoration: 'none',
          }}
        >
          로그인하기
        </a>
      </div>
    </main>
  )
}
