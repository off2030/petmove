// 비공개 시안 공통 링크 — 서버 컴포넌트(시안 페이지)와 클라이언트 컴포넌트(상단 줄)가 함께 쓴다.
// 'use client' 파일에서 내보낸 상수는 서버 컴포넌트에서 값으로 읽을 수 없어 따로 둔다.

/** 웹앱 — 로그인한 사람은 바로 내 여정으로, 아닌 사람은 로그인 화면으로 간다. */
export const APP_URL = 'https://app.petmove.co.kr/'

/**
 * 웹앱 주소(끝 슬래시 없음) — 데모의 '내 여정'이 이 주소의 화면을 담는다.
 * 로컬 개발에서는 portal dev 서버(3002)를 본다.
 */
export const APP_ORIGIN =
  process.env.NODE_ENV === 'development' ? 'http://localhost:3002' : 'https://app.petmove.co.kr'

/** 개편 데모 홈 — 공개 헤더의 운영자 전용 '데모' 메뉴가 가는 곳. */
export const DEMO_URL = '/lab/demo/'

/** 개편 데모의 '내 여정' — 웹앱의 PC 화면을 펫무브 페이지 주소에서 연다. */
export const DEMO_MY_URL = '/lab/demo/my/'

/**
 * 운영자 표시 쿠키 — proxy.ts 의 /lab 게이트를 통과한 브라우저에만 심는다.
 * 공개 헤더가 이 쿠키를 보고 '데모' 메뉴를 그린다. 값은 비밀이 아니다(그냥 '1'):
 * 메뉴만 보이게 할 뿐이고, /lab 은 여전히 httpOnly 키 쿠키가 있어야 열린다.
 * 공개 페이지는 정적이라 서버에서 가릴 수 없어, 브라우저에서 읽을 수 있는 쿠키로 둔다.
 */
export const LAB_UI_COOKIE = 'pm_lab_ui'
