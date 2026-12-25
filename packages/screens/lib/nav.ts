'use client'

/**
 * next/navigation 대신 화면 코드가 쓰는 이동 도구 — 주소 앞부분(lib/route-base.ts)을 대신 붙이고 뗀다.
 * 화면 코드는 앱 기준 주소(`/cases/…`)만 다룬다. 앱(base 없음)에서는 Next 것을 그대로 돌려준다.
 */
import { useMemo } from 'react'
import { usePathname as useNextPathname, useRouter as useNextRouter } from 'next/navigation'
import { APP_BASE, stripBase, withBase } from './route-base'

export { useSearchParams } from 'next/navigation'

type AppRouter = ReturnType<typeof useNextRouter>

export function useRouter(): AppRouter {
  const router = useNextRouter()
  return useMemo<AppRouter>(() => {
    if (!APP_BASE) return router
    return {
      ...router,
      push: (href, options) => router.push(withBase(href), options),
      replace: (href, options) => router.replace(withBase(href), options),
      prefetch: (href, options) => router.prefetch(withBase(href), options),
    }
  }, [router])
}

/** 앱 기준 경로 — 구역 앞부분과 끝의 `/` 를 뗀 값. */
export function usePathname(): string {
  const pathname = useNextPathname()
  return APP_BASE ? stripBase(pathname) : pathname
}
