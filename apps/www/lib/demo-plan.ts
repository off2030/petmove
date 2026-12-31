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

const names = COUNTRIES.flatMap(country => {
  const aliases = COUNTRY_ALIASES[country.slug] ?? []
  return [country.ko, country.slug, ...aliases, ...(country.slug === 'taiwan' ? ['타이완'] :
    country.slug === 'singapore' ? ['싱가폴'] : country.slug === 'turkey' ? ['터키'] : [])]
    .map(name => ({ name, country }))
}).sort((a,b) => b.name.length - a.name.length)

export function findCountry(query: string) {
  const q = query.trim().toLowerCase()
  if (!q) return
  const exact = names.find(n => n.name === q)
  if (exact) return exact.country
  const words = ' ' + q.replace(/[^a-z]+/g, ' ').trim() + ' '
  const match = names.find(({name}) => /^[a-z]/.test(name) ? words.includes(' '+name+' ') : q.includes(name))
  return match?.country
}
