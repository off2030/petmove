import { CARE_COST, DEST_PRICING } from '@petmove/screens/lib/service-pricing'

export function carePrice(slug: string, trip: 'one_way' | 'round') {
  const key = slug === 'newzealand' ? 'new_zealand' : slug
  const offline = key === 'uk' || key === 'eu' ? CARE_COST.eu :
    key === 'japan' || key === 'singapore' ? CARE_COST[key] :
    key === 'thailand' || key === 'philippines' ? CARE_COST[key][trip] : DEST_PRICING[key]?.offlineCost
  const online = ['singapore','thailand','philippines'].includes(key) ? CARE_COST.online : undefined
  return { offline, online }
}

/** 병원 — 공개 사이트 푸터·문의 페이지에 이미 나와 있는 값만. */
export const CLINIC = {
  name: '로잔동물의료센터',
  address: '서울 관악구 관악로29길 3',
  mapHref: 'https://naver.me/GUwSYQ9h',
}
