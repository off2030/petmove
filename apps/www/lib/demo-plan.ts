import { COUNTRIES } from './site-data'
import { COUNTRY_ALIASES } from './country-aliases'
import type { Species } from './lab-home-data'

export type Plan = { slug: string; species: Species; depart: string; trip: 'one_way' | 'round' }
export function planParams({ slug, species, depart, trip }: Plan) {
  return new URLSearchParams({ slug, species, depart, trip }).toString()
}

export function readPlan(query: Record<string, unknown>): Plan | null {
  const { slug, species, depart } = query
  if (typeof slug !== 'string' || !COUNTRIES.some(c => c.slug === slug)) return null
  if (species !== 'cat' && species !== 'dog') return null
  if (typeof depart !== 'string' || (depart && (!/^\d{4}-\d{2}-\d{2}$/.test(depart)
    || !Number.isFinite(Date.parse(depart)) || new Date(depart).toISOString().slice(0,10) !== depart))) return null
  return { slug, species, depart, trip: query.trip === 'one_way' ? 'one_way' : 'round' }
}

export const countryKo = (slug: string) => COUNTRIES.find(c => c.slug === slug)?.ko ?? ''
export function savedSearch() {
  try {
    return readPlan(JSON.parse(sessionStorage.getItem('demo-search') || '{}') ?? {})
  } catch {
    return null
  }
}

export const planLabel = (p: Plan) =>
  [countryKo(p.slug), p.species === 'dog' ? '강아지' : '고양이', p.depart].filter(Boolean).join(' · ')

const extraAliases: Record<string, string[]> = {
  japan: ['도쿄', '동경', '오사카', '교토', '후쿠오카', '삿포로', '오키나와', '나리타', '하네다', '나고야',
    'tokyo', 'osaka', 'kyoto', 'fukuoka', 'sapporo', 'okinawa', 'narita', 'haneda', 'nagoya'],
  usa: ['뉴욕', '로스앤젤레스', '엘에이', '샌프란시스코', '시애틀', '시카고', '보스턴', '애틀랜타', '댈러스',
    'new york', 'nyc', 'los angeles', 'la', 'san francisco', 'seattle', 'chicago', 'boston', 'atlanta', 'dallas'],
  hawaii: ['미국 하와이', '호놀룰루', '오아후', 'honolulu', 'oahu'],
  thailand: ['방콕', '치앙마이', '푸껫', '푸켓', 'bangkok', 'chiang mai', 'phuket'],
  philippines: ['마닐라', '세부', '클락', '보라카이', 'manila', 'cebu', 'clark', 'boracay'],
  china: ['상하이', '상해', '베이징', '북경', '광저우', '칭다오', 'shanghai', 'beijing', 'guangzhou', 'qingdao'],
  taiwan: ['타이완', '타이베이', '타이페이', 'taipei'],
  vietnam: ['하노이', '호치민', '다낭', '나트랑', 'hanoi', 'ho chi minh', 'da nang', 'nha trang'],
  singapore: ['싱가폴'], turkey: ['터키', '이스탄불', 'istanbul'],
  malaysia: ['쿠알라룸푸르', '코타키나발루', 'kuala lumpur', 'kota kinabalu'],
  canada: ['밴쿠버', '토론토', '몬트리올', 'vancouver', 'toronto', 'montreal'],
  australia: ['시드니', '멜버른', '브리즈번', '퍼스', 'sydney', 'melbourne', 'brisbane', 'perth'],
  newzealand: ['오클랜드', 'auckland'],
  france: ['파리', '니스', 'paris', 'nice'], uk: ['런던', '맨체스터', 'london', 'manchester'],
  germany: ['프랑크푸르트', '베를린', '뮌헨', 'frankfurt', 'berlin', 'munich'],
  italy: ['로마', '밀라노', 'rome', 'milan'], spain: ['마드리드', '바르셀로나', 'madrid', 'barcelona'],
  netherlands: ['암스테르담', 'amsterdam'], switzerland: ['취리히', '제네바', 'zurich', 'geneva'],
  uae: ['두바이', '아부다비', 'dubai', 'abu dhabi'],
}

const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, '')

// 서버가 앱 목록과 대조한 목적지만 검색과 추천에 사용한다.
export function destinationSearch<T extends { slug: string; ko: string }>(destinations: T[]) {
  const names = destinations.map(country => ({
    country,
    terms: [country.ko, country.slug, ...(COUNTRY_ALIASES[country.slug] ?? []), ...(extraAliases[country.slug] ?? [])].map(normalize),
  }))
  const bySlug = (slug: string) => destinations.find(c => c.slug === slug)
  const shortcuts = (slugs: string[]) => slugs.map(bySlug).filter(c => c !== undefined)
  const popular = shortcuts(['japan', 'usa', 'france', 'thailand', 'hawaii', 'australia'])
  const europe = shortcuts(['france', 'germany', 'spain', 'italy', 'netherlands', 'belgium'])
  return {
    bySlug,
    popular,
    lookup(value: string) {
      const q = normalize(value)
      const isEurope = q === '유럽' || COUNTRY_ALIASES.eu.includes(q)
      const fact = names.find(n => n.terms.includes(q))?.country
      const suggestions = !q || fact ? [] : isEurope ? europe
        : names.filter(n => n.terms.some(term => term.startsWith(q))).map(n => n.country)
      return { fact, suggestions, isEurope }
    },
  }
}
