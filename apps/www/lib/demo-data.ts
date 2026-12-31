import { CARE_COST, DEST_PRICING, carePeriod } from '@petmove/screens/lib/service-pricing'
import { QUICK_FACTS } from './lab-home-data'

// 필리핀은 편도·왕복 모두 2027년 기준의 홈페이지 예상 기간을 쓴다.
// 서비스 앱의 별도 배포 시점에 관계없이 데모 홈과 상세 가이드에 같은 값을 표시한다.
export function demoPeriod(slug: string, trip: 'one_way' | 'round') {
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
