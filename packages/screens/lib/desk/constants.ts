/**
 * PC 배치(비공개 시안) 공용 상수 — 서버(layout)와 client(DeskSwitch)가 함께 쓴다.
 * ('use client' 모듈의 상수는 서버에서 값으로 읽을 수 없어 별도 파일.)
 */

/** 이 폭 이상이면 PC 배치. 태블릿 세로·작은 창은 모바일 배치. */
export const DESK_MIN_WIDTH = 1024

/** 직전 방문의 폭 판정('1' | '0') — 서버 첫 페인트가 올바른 배치로 시작하도록. */
export const DESK_COOKIE = 'pm_desk'
