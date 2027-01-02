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

// 도시·공항은 검색어에 넣지 않는다. 별칭도 등록된 목적지의 이름만 허용한다.
const aliases: Record<string, string[]> = {
  usa: ['미국 본토', '미합중국', 'united states', 'united states of america'],
  hawaii: ['미국 하와이'], guam: ['미국 괌'], taiwan: ['타이완'],
  singapore: ['싱가폴'], turkey: ['터키'], uk: ['united kingdom'],
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s.]+/g, '')
export const destinationLabel = (country: { slug: string; ko: string }) =>
  country.slug === 'usa' ? '미국 본토' : country.ko

// 검색은 후보만 반환한다. 준비 일정은 목록에서 고른 slug로만 조회한다.
export function destinationSearch<T extends { slug: string; ko: string; isEU: boolean }>(destinations: T[]) {
  const bySlug = (slug: string) => destinations.find(c => c.slug === slug)
  const shortcuts = (slugs: string[]) => slugs.map(bySlug).filter(c => c !== undefined)
  const us = shortcuts(['usa', 'guam', 'hawaii'])
  const names = destinations.map(country => ({
    country,
    terms: [country.ko, country.slug, ...(COUNTRY_ALIASES[country.slug] ?? []), ...(aliases[country.slug] ?? [])].map(normalize),
  })).sort((a, b) => a.country.ko.localeCompare(b.country.ko, 'ko'))
  const europe = names.map(n => n.country).filter(c => COUNTRIES.some(d => d.slug === c.slug && d.region === '유럽'))
  const eu = europe.filter(c => c.isEU)
  const usTerms = ['미', '미국', '미합중국', 'unitedstates', 'unitedstatesofamerica', ...COUNTRY_ALIASES.usa]
  const popular = shortcuts(['japan', 'australia', 'newzealand', 'singapore', 'thailand', 'philippines', 'china'])
    .map(destination => ({ ko: destination.slug === 'singapore' ? '싱가폴' : destination.ko, destination }))
  return {
    bySlug,
    popular,
    lookup(value: string) {
      const q = normalize(value)
      const isUS = usTerms.includes(q)
      const isEurope = q === '유럽' || q === 'europe'
      const isEU = q === '유럽연합' || q === 'eu'
      const suggestions = !q ? [] : isUS ? us : isEU ? eu : isEurope ? europe
        : names.filter(n => n.terms.some(term => term.startsWith(q))).map(n => n.country)
      // ‘인도’와 ‘인도네시아’가 모두 보이더라도 Enter는 정확히 일치하는 목적지를 선택한다.
      if (suggestions.length > 1 && !isUS && !isEU && !isEurope) {
        const match = suggestions.find(c => normalize(c.ko) === q)
        if (match) return { suggestions: [match, ...suggestions.filter(c => c !== match)], isUS, exact: true }
      }
      const exact = !isUS && !isEU && !isEurope && suggestions.length === 1
        && names.some(n => n.country === suggestions[0] && n.terms.includes(q))
      return { suggestions, isUS, exact }
    },
  }
}
