import { PARASITE_FAMILIES, parasiteValidityDays, type VaccineLookups } from './vaccine-lookup'

const dateValue = (v: unknown): string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return ''
  const date = new Date(v + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === v ? v : ''
}
/** One resolver for warning checks and Form 1. Never treat batch expiry as protection. */
export function phParasiteValidUntil(data: Record<string, unknown>, kind: 'internal' | 'external', record: Record<string, unknown>, lookups?: VaccineLookups): string {
  const date = dateValue(record.date)
  if (!date) return ''
  // Preserve previously confirmed dates without rewriting stored clinical records.
  const explicit = dateValue(record.valid_until)
  if (explicit) return explicit
  const species = data.species === 'dog' || data.species === 'cat' ? data.species : null
  if (!species) return ''
  const eligible = PARASITE_FAMILIES.filter(f => f.species === species && (f.kind === kind || f.kind === 'combo'))
  let family = record.product_id ? eligible.find(f => f.id === record.product_id) : undefined
  const brand = (v: unknown) => typeof v === 'string' ? v.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase() : ''
  if (record.product) family = eligible.find(f => brand(f.name) === brand(record.product))
  // Unknown explicit products and outside-clinic treatments never inherit a default brand.
  if (!family && !record.product_id && !record.product && record.other_hospital !== true && lookups) {
    const weight = Number(data.weight) || 0
    const product = kind === 'internal' ? lookups.lookupInternalParasite(species, date, weight) : lookups.lookupExternalParasite(species, date, weight)
    family = eligible.find(f => f.id === product?.id || brand(f.name) === brand(product?.product || product?.vaccine))
  }
  if (!family) return ''
  const days = lookups?.getParasiteValidityDays ? lookups.getParasiteValidityDays(family.id, kind) : parasiteValidityDays({}, family.id, kind)
  if (!days) return ''
  const end = new Date(date + 'T00:00:00Z'); end.setUTCDate(end.getUTCDate() + days)
  return end.toISOString().slice(0, 10)
}
