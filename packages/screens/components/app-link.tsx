'use client'

/**
 * next/link 대신 화면 코드가 쓰는 링크 — 앱 기준 주소에 구역 앞부분(lib/route-base.ts)을 붙여 준다.
 * 앱(base 없음)에서는 next/link 그 자체다.
 */
import NextLink from 'next/link'
import type { ComponentProps } from 'react'
import { APP_BASE, withBase } from '@petmove/screens/lib/route-base'

function BasedLink({ href, ...rest }: ComponentProps<typeof NextLink>) {
  return <NextLink href={typeof href === 'string' ? withBase(href) : href} {...rest} />
}

const AppLink: typeof NextLink = APP_BASE ? (BasedLink as typeof NextLink) : NextLink

export default AppLink
