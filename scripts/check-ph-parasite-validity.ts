import assert from 'node:assert/strict'
import { createVaccineLookups, emptyVaccineProductsData, hasPhParasiteCoverage, phParasiteValidUntil, parasiteValidityDays } from '../packages/domain/src'

const catalog = emptyVaccineProductsData()
catalog.parasite_external_dog = [{ id: 'frontline_plus_dog', product: 'Frontline Plus', manufacturer: 'Boehringer', batch: 'test', expiry: '2029-01-01' }]
catalog.parasite_internal_dog = [{ id: 'drontal_plus_dog', product: 'Drontal Plus', manufacturer: 'Elanco', batch: 'test', expiry: '2029-01-01' }]
const clinic = createVaccineLookups(catalog, { ph_validity_internal_drontal_plus_dog: '14' })
const unconfigured = createVaccineLookups(catalog)
const dog = { species: 'dog', weight: 7 }
const cat = { species: 'cat', weight: 4 }
assert.equal(parasiteValidityDays({}, 'frontline_plus_dog', 'external'), 28)
assert.equal(parasiteValidityDays({}, 'drontal_plus_dog', 'internal'), null)
assert.equal(phParasiteValidUntil(dog, 'external', { date: '2026-10-01' }, clinic), '2026-10-29')
assert.equal(phParasiteValidUntil(cat, 'external', { date: '2026-10-01', product_id: 'frontline_spray_cat' }), '2026-10-29')
assert.equal(phParasiteValidUntil(cat, 'external', { date: '2026-10-01', product_id: 'nexgard_cat_combo_cat' }), '2026-10-29')
assert.equal(phParasiteValidUntil(dog, 'internal', { date: '2026-10-01' }, clinic), '2026-10-15')
assert.equal(phParasiteValidUntil(dog, 'internal', { date: '2026-10-01' }, unconfigured), '', 'One org must not inherit another org period')
assert.equal(phParasiteValidUntil(dog, 'external', { date: '2026-10-01', product: 'Unknown product' }, clinic), '')
assert.equal(phParasiteValidUntil(dog, 'external', { date: '2026-10-01', other_hospital: true }, clinic), '')
assert.equal(phParasiteValidUntil(cat, 'external', { date: '2026-10-01', product_id: 'frontline_plus_dog' }, clinic), '', 'Wrong-species product must not be auto-approved')
assert.equal(phParasiteValidUntil(dog, 'external', { date: '2026-10-01', expiry: '2029-01-01' }), '', 'Batch shelf-life is not duration')
assert.equal(phParasiteValidUntil(dog, 'external', { date: '2026-02-30', product_id: 'frontline_plus_dog' }), '')
assert.equal(phParasiteValidUntil(dog, 'external', { date: '2026-10-01', valid_until: '2026-10-10' }, clinic), '2026-10-10', 'Preserve confirmed historical dates')
const data = { ...dog, internal_parasite_dates: [{ date: '2026-10-01' }, { date: '2026-10-15' }] }
const before = JSON.stringify(data)
assert(hasPhParasiteCoverage(data, 'internal_parasite_dates', '2026-10-02', '2026-10-28', clinic), 'Merge multiple actual treatments')
assert(!hasPhParasiteCoverage(data, 'internal_parasite_dates', '2026-10-02', '2026-10-30', clinic), 'Warn after final expiry')
assert(!hasPhParasiteCoverage({ ...dog, internal_parasite_dates: [{ date: '2026-10-01' }, { date: '2026-10-17' }] }, 'internal_parasite_dates', '2026-10-02', '2026-10-28', clinic), 'Warn for a gap between rounds')
assert(!hasPhParasiteCoverage({ ...dog, internal_parasite_dates: [{ date: '2099-01-01' }] }, 'internal_parasite_dates', '2099-01-01', '2099-01-10', clinic), 'Planned future treatment is not completed protection')
assert.equal(JSON.stringify(data), before)
console.log('PASS: PH product periods, species, org isolation, multi-round coverage, gaps, future doses and no mutation')
