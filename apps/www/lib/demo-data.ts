// /lab/demo(개편 데모) 전용 데이터 — 맡겼을 때 비용 · 준비하는 세 가지 방법.
//
// ⚠️ 비용은 웹앱 '맡기기' 화면의 값을 손으로 옮겨 적었다. 출처는 한 곳뿐이다:
//   packages/screens/components/services/services-view.tsx
//     · OFFLINE_DETAIL / ONLINE_DETAIL 의 cost
//     · DEST_PRICING 의 offlineCost
// 숫자를 여기서 새로 만들지 않는다. 웹앱 값이 바뀌면 여기도 같이 바꿔야 하고,
// 실제 공개로 승격할 때는 두 앱이 함께 읽는 한 곳(packages/domain)으로 옮겨야 한다.
// 비용 공개 여부 자체가 아직 미정이다 — 데모(운영자 전용)에서만 보여 준다.

export interface CarePrice {
  /** 오프라인 올케어(병원 방문 · 전체 의뢰) — 만원 범위. */
  offline?: string
  /** 범위가 왕복·편도를 합친 값일 때 덧붙이는 설명. */
  offlineNote?: string
  /** 온라인 안심케어(비대면 · 부분 의뢰) — 웹앱에 고정값이 있는 나라만. 없으면 '상담 후 안내'. */
  online?: string
}

/** 키 = lab-home-data QUICK_FACTS 의 slug. */
export const CARE_PRICE: Record<string, CarePrice> = {
  japan: { offline: '50~60' },
  australia: { offline: '107~142' },
  newzealand: { offline: '126~149' },
  taiwan: { offline: '45~56' },
  eu: { offline: '36~46' },
  uk: { offline: '36~46' },
  singapore: { offline: '76~92', online: '15만원 정도' },
  hawaii: { offline: '36~63' },
  usa: { offline: '10~51' },
  thailand: { offline: '20~60', offlineNote: '편도는 20~32만원', online: '15만원 정도' },
  philippines: { offline: '20~60', offlineNote: '편도는 20~32만원', online: '15만원 정도' },
  vietnam: { offline: '36~46' },
  canada: { offline: '36~46' },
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
