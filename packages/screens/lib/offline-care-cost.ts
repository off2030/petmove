import { ADVANCE_NOTICE_DESTINATIONS, DESTINATION_OVERRIDES } from '@petmove/domain'
import { CARE_COST, DEST_PRICING } from './service-pricing'

// 홍콩은 화물 운송업체가 사전 통지를 담당한다.
export const SERVICE_ADVANCE_NOTICE_DESTINATIONS = ADVANCE_NOTICE_DESTINATIONS.filter(
  key => key !== 'hongkong',
)

/** 홈페이지 예상 비용과 앱 오프라인 올케어가 공통으로 쓰는 전체 의뢰 금액(만원). */
export function offlineCareCost(key: string, trip: 'one_way' | 'round') {
  if (key === 'thailand' || key === 'philippines') return CARE_COST[key][trip]
  if (key === 'japan' || key === 'singapore') return CARE_COST[key]
  if (key === 'switzerland') return '36~56'
  // 이스라엘처럼 국가별 금액이 있으면 사전 통지 공통 요금보다 우선한다.
  const individual = DEST_PRICING[key]?.offlineCost
  if (individual) return individual
  if (SERVICE_ADVANCE_NOTICE_DESTINATIONS.includes(key)) return '36~51'
  if (DESTINATION_OVERRIDES[key]?.archetype === 'eu-family') return CARE_COST.eu
  return undefined
}
