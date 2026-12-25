import { createHash, timingSafeEqual } from 'node:crypto'

/**
 * 개편 데모 키 — 펫무브 페이지(www)의 /lab 키 주소와 **같은 키**를 웹앱에서도 알아본다.
 *
 * 데모의 '내 여정'(www /lab/demo/my/)은 이 웹앱을 담아 보여주는데, PC 화면은 아직 비공개라
 * "데모에 들어올 수 있는 사람"에게만 보여야 한다. 그래서 운영자 계정 여부와 별개로, 데모 키를
 * 가진 브라우저에도 PC 화면을 연다 — 어떤 계정으로 로그인했든 데모에서 본 그대로 나온다.
 *
 * 저장소가 공개라 키 원문은 두지 않는다 — SHA-256 해시만(128비트 무작위 키라 되돌릴 수 없다).
 * ⚠️ apps/www/proxy.ts 의 LAB_KEY_SHA256 과 같은 값이어야 한다. 키를 바꾸면 두 곳을 함께 바꾼다.
 *    한쪽만 바꾸면 데모 키로는 PC 화면이 안 열릴 뿐(운영자 계정 조건은 그대로) 다른 문제는 없다.
 *
 * 서버 전용 — node:crypto 사용.
 */
const LAB_KEY_SHA256 = 'dc30f30d6f8561b0085f44924508c103ae13e9e7939924b321f99270631005a0'

/** 데모 키를 담아 두는 쿠키(httpOnly, 웹앱 주소 전용). */
export const DESK_LAB_COOKIE = 'pm_desk_lab'

export function isLabKey(key: string | null | undefined): boolean {
  if (!key || key.length > 100) return false
  const actual = createHash('sha256').update(key).digest()
  return timingSafeEqual(actual, Buffer.from(LAB_KEY_SHA256, 'hex'))
}
