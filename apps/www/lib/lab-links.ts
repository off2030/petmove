// 비공개 시안 공통 링크 — 서버 컴포넌트(시안 페이지)와 클라이언트 컴포넌트(상단 줄)가 함께 쓴다.
// 'use client' 파일에서 내보낸 상수는 서버 컴포넌트에서 값으로 읽을 수 없어 따로 둔다.

/** 웹앱 — 로그인한 사람은 바로 내 여정으로, 아닌 사람은 로그인 화면으로 간다. */
export const APP_URL = 'https://app.petmove.co.kr/'

/** 개편 데모 홈 — 공개 헤더의 운영자 전용 '데모' 메뉴가 가는 곳. */
export const DEMO_URL = '/lab/demo/'

/**
 * 내 여정(고객 화면)이 놓이는 구역 주소(끝 슬래시 없음) — 앱과 같은 화면 부품을 이 사이트가 직접 그린다.
 * next.config.mjs 의 NEXT_PUBLIC_PM_APP_BASE 와 같은 값이어야 한다(화면 부품이 그 값을 주소 앞에 붙인다).
 * 공개할 때 두 값과 app/lab/demo/my 폴더 위치를 함께 옮긴다.
 */
export const MY_BASE = '/lab/demo/my'

/**
 * 개편 데모의 '내 여정' 입구 — 내 케이스 주소로 바로 간다(화면이 마지막에 보던 여정을 연다).
 * 구역 첫 주소(`${MY_BASE}/`)는 서버에서 한 번 더 넘겨야 해서 링크로는 쓰지 않는다.
 */
export const DEMO_MY_URL = `${MY_BASE}/cases/`

/**
 * 운영자 표시 쿠키 — proxy.ts 의 /lab 게이트를 통과한 브라우저에만 심는다.
 * 공개 헤더가 이 쿠키를 보고 '데모' 메뉴를 그린다. 값은 비밀이 아니다(그냥 '1'):
 * 메뉴만 보이게 할 뿐이고, /lab 은 여전히 httpOnly 키 쿠키가 있어야 열린다.
 * 공개 페이지는 정적이라 서버에서 가릴 수 없어, 브라우저에서 읽을 수 있는 쿠키로 둔다.
 */
export const LAB_UI_COOKIE = 'pm_lab_ui'
