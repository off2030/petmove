import { CARE_COST, DEST_PRICING, carePeriod } from '@petmove/screens/lib/service-pricing'
import { QUICK_FACTS } from './lab-home-data'
import { APP_DEST_EU, COUNTRIES } from './site-data'

// 공통 기간만 묶고 각 나라의 절차와 비용은 원래 키로 조회한다.
const europe = new Set(COUNTRIES.filter(c => APP_DEST_EU.includes(c.ko)).map(c => c.slug))
const europePeriod = QUICK_FACTS.find(f => f.slug === 'eu')?.prepLabel

export function demoPeriod(slug: string, trip: 'one_way' | 'round') {
  if (slug === 'eu' || europe.has(slug)) return europePeriod
  // 필리핀은 편도·왕복 모두 2027년 기준의 홈페이지 예상 기간을 쓴다.
  if (slug === 'philippines') return QUICK_FACTS.find(f => f.slug === slug)?.prepLabel
  return carePeriod(slug, trip)
}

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
