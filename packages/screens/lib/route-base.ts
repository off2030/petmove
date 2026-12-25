/**
 * 화면이 얹히는 주소의 앞부분(base).
 *
 * 이 패키지의 화면은 앱(apps/portal)에서는 사이트 맨 위(`/cases/…`, `/me`)에 놓이고,
 * 홈페이지(apps/www)에서는 한 구역 아래(`/…/my/cases/…`)에 놓인다. 화면 코드는 어느 쪽이든
 * 앱 기준 주소(`/cases/…`)만 쓰고, 실제 주소로 바꾸는 일은 여기와 lib/nav.ts 가 맡는다.
 *
 * 값은 빌드 때 정해진다 — 얹는 쪽의 next.config `env.NEXT_PUBLIC_PM_APP_BASE`.
 * 앱은 지정하지 않는다(= 빈 문자열, 아래 함수는 전부 그대로 돌려준다).
 */
export const APP_BASE = (process.env.NEXT_PUBLIC_PM_APP_BASE ?? '').replace(/\/+$/, '')

/** 앱 기준 주소 → 실제 주소. 바깥 주소(https://…, mailto: 등)는 그대로. */
export function withBase(href: string): string {
  if (!APP_BASE || !href.startsWith('/') || href.startsWith('//')) return href
  if (href === APP_BASE || href.startsWith(APP_BASE + '/') || href.startsWith(APP_BASE + '?')) return href
  return APP_BASE + href
}

/**
 * 실제 주소(경로 또는 경로+쿼리) → 앱 기준 주소. 구역 밖 주소는 그대로.
 * 얹는 쪽이 주소 끝에 `/` 를 붙이는 설정(trailingSlash)이어도 화면이 같은 모양으로 읽게 떼어 준다.
 */
export function stripBase(href: string): string {
  if (!APP_BASE) return href
  const cut = href.search(/[?#]/)
  const path = cut === -1 ? href : href.slice(0, cut)
  const rest = cut === -1 ? '' : href.slice(cut)
  if (path !== APP_BASE && !path.startsWith(APP_BASE + '/')) return href
  let inner = path.slice(APP_BASE.length) || '/'
  if (inner.length > 1 && inner.endsWith('/')) inner = inner.slice(0, -1)
  return inner + rest
}

/** 지금 창의 앱 기준 주소(경로+쿼리) — '이미 그 주소면 이동 생략' 비교용. */
export function currentAppHref(): string {
  return stripBase(window.location.pathname) + window.location.search
}
