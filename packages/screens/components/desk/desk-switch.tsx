'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import { DESK_COOKIE, DESK_MIN_WIDTH } from '@petmove/screens/lib/desk/constants'

/**
 * PC 배치 스위치 — 운영자 전용 비공개 시안 (2026-12).
 *
 * (authed) layout 이 **운영자 계정일 때만** 이 컴포넌트로 셸을 감싼다. 보호자(고객)는
 * 이 파일을 거치지 않고 종전 모바일 셸을 그대로 받는다.
 *
 * 화면 폭이 넓고(≥1024px) 스토어 앱(WebView)이 아니면 PC 겉틀(DeskShell)을, 아니면
 * 넘겨받은 모바일 셸을 그대로 그린다. 같은 주소·같은 데이터(CaseDataProvider)를 쓰고
 * 배치만 다르다 — 창 폭을 줄이면 그 자리에서 모바일 배치로 돌아간다.
 *
 * 첫 페인트: 폭은 서버가 알 수 없어 직전 판정을 pm_desk 쿠키로 기억해 내려받는다
 * (initialWide). 쿠키가 없는 첫 방문만 빈 캔버스를 한 프레임 보여주고 판정한다.
 */

const DeskShell = dynamic(() => import('./desk-shell').then((m) => m.DeskShell), {
  loading: () => <DeskBlank />,
})

function DeskBlank() {
  return <div style={{ background: 'var(--pm-bg)', height: '100dvh' }} />
}

export function DeskSwitch({
  initialWide,
  preview = false,
  mobile,
  children,
}: {
  /** 직전 방문의 판정(pm_desk 쿠키). 없으면 null — mount 후 판정. */
  initialWide: boolean | null
  /** 펫무브워크 미리보기(읽기 전용) — DeskShell 이 입력을 비활성으로 감싼다. */
  preview?: boolean
  /** 종전 모바일 셸(서버가 그린 그대로). */
  mobile: React.ReactNode
  /** 라우트 children — PC 겉틀이 셸 밖 주소(/me/vet 등)를 그릴 때 쓴다. */
  children: React.ReactNode
}) {
  const [wide, setWide] = useState<boolean | null>(initialWide)

  useEffect(() => {
    // 스토어 앱(WebView)은 태블릿이어도 항상 모바일 배치 — capacitor.config 의 UA 표식.
    const native = /PetmoveApp/.test(navigator.userAgent)
    const mq = window.matchMedia(`(min-width: ${DESK_MIN_WIDTH}px)`)
    const apply = () => {
      const next = !native && mq.matches
      setWide(next)
      document.cookie = `${DESK_COOKIE}=${next ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])

  if (wide === null) return <DeskBlank />
  if (!wide) return <>{mobile}</>
  return <DeskShell preview={preview}>{children}</DeskShell>
}
