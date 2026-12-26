import { CARE_COST, DEST_PRICING } from '@petmove/screens/lib/service-pricing'

export function carePrice(slug: string, trip: 'one_way' | 'round') {
  const key = slug === 'newzealand' ? 'new_zealand' : slug
  const offline = key === 'uk' || key === 'eu' ? CARE_COST.eu :
    key === 'japan' || key === 'singapore' ? CARE_COST[key] :
    key === 'thailand' || key === 'philippines' ? CARE_COST[key][trip] : DEST_PRICING[key]?.offlineCost
  const online = ['singapore','thailand','philippines'].includes(key) ? CARE_COST.online : undefined
  return { offline, online }
}

export interface Way {
  key: 'self' | 'online' | 'offline'
  icon: string
  tag: string
  title: string
  desc: string
  /** '이런 분께' — 온라인·오프라인은 웹앱 맡기기 카드(buildOffers.forWhom)의 문구 그대로. */
  forWhom: string[]
  recommended?: boolean
}

/**
 * 준비하는 세 가지 방법 — 가벼운 것부터 전부 맡기는 것까지 한 줄로.
 * 온라인 안심케어·오프라인 올케어의 이름·꼬리표·소개는 웹앱 맡기기 카드와 같은 문구다.
 */
export const WAYS: Way[] = [
  {
    key: 'self',
    icon: 'ti-route',
    tag: '무료 · 직접 준비',
    title: '내 여정으로 직접 준비',
    desc: '언제 무엇을 해야 할지 단계별로 알려드려요.',
    forWhom: ['직접 챙기고 싶어요', '일정과 서류를 한곳에서 보고 싶어요', '규정에 맞는지 확인받고 싶어요'],
  },
  {
    key: 'online',
    icon: 'ti-device-mobile',
    tag: '셀프 준비 · 부분 의뢰',
    title: '온라인 안심케어',
    desc: '안심하고 준비할 수 있도록 곁에서 도와드려요.',
    forWhom: ['직접 해본 경험이 있어요', '멀어서 방문이 힘들어요', '어려운 부분만 도움받고 싶어요'],
  },
  {
    key: 'offline',
    icon: 'ti-heart-plus',
    tag: '병원 방문 · 전체 의뢰',
    title: '오프라인 올케어',
    desc: '수의사가 모든 절차를 준비·관리해 드려요.',
    forWhom: ['검역이 처음이라 막막해요', '바빠서 직접 챙기기 어려워요', '전문가에게 맡기고 안심하고 싶어요'],
    recommended: true,
  },
]

/** 병원 — 공개 사이트 푸터·문의 페이지에 이미 나와 있는 값만. */
export const CLINIC = {
  name: '로잔동물의료센터',
  address: '서울 관악구 관악로29길 3',
  mapHref: 'https://naver.me/GUwSYQ9h',
}
