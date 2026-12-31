import { demoFacts } from '../apps/www/lib/demo-facts'
import { carePeriod, REVIEW_PERIOD } from '../packages/screens/lib/service-pricing'
import { DESTINATION_OVERRIDES } from '../packages/domain/src/destination-config'
import assert from 'node:assert/strict'
import { COUNTRIES } from '../apps/www/lib/site-data'
import { findCountry, planParams, readPlan, type Plan } from '../apps/www/lib/demo-plan'
import { carePrice } from '../apps/www/lib/demo-data'
import { demoSchedule, formatDay } from '../apps/www/lib/demo-schedule'
import { guideSteps } from '../apps/www/lib/guide-steps'

for (const country of COUNTRIES) {
  assert.equal(findCountry(country.ko)?.slug, country.slug)
  assert.equal(findCountry(country.ko + ' 고양이')?.slug, country.slug)
  const plan: Plan = {slug: country.slug, species:'cat', trip:'one_way', depart:'2027-03-01'}
  assert.deepEqual(readPlan(Object.fromEntries(new URLSearchParams(planParams(plan)))), plan)
  assert.equal(readPlan({...plan, depart:'2027-02-29'}), null)
  assert.equal(readPlan({...plan, species:'other'}), null)
}
assert.equal(findCountry('타이완')?.slug, 'taiwan')
assert.equal(findCountry('싱가폴')?.slug, 'singapore')
assert.equal(findCountry('busan'), undefined)
assert.equal(findCountry('미국 하와이')?.slug, 'hawaii')
assert.equal(findCountry('일본 항체검사')?.slug, 'japan')
assert.equal(carePrice('thailand','one_way').offline,'20~32')
assert.equal(carePrice('thailand','round').offline,'20~60')
console.log('Demo country lookup and plan round trips passed:', COUNTRIES.length)

for (const fact of demoFacts()) {
  const guide = guideSteps(fact.slug + '-pet-travel-guide', '')
  assert.equal(fact.minDays, guide?.minDays ?? null, fact.slug)
  const key = fact.slug === 'newzealand' ? 'new_zealand' : fact.slug
  const profile = DESTINATION_OVERRIDES[key]
  assert.equal(fact.oneWayOnly, !!profile.oneWayOnly)
  assert.ok(fact.rows.every(row => !row.value.includes('undefined')))
  const dose = fact.rows.find(row => row.label === '광견병 접종')
  if (dose) assert.ok(dose.value.startsWith(profile.rabies?.doses + '회'))
}
for (const key of REVIEW_PERIOD) assert.equal(carePeriod(key, 'round'), undefined)
assert.equal(carePeriod('thailand', 'one_way'), '2~4주')
assert.equal(carePeriod('thailand', 'round'), '최소 2~6주')
assert.equal(carePeriod('newzealand', 'round'), '최소 7~8개월')

const minDays = demoFacts().find(f => f.slug === 'japan')!.minDays
assert.equal(minDays, 210)
const japan = (depart: string) => demoSchedule('2026-12-31', depart, minDays)
assert.equal(japan('').status, 'undated')
assert.equal(formatDay(japan('').earliest!), '2027.7.29')
assert.equal(japan('2026-12-30').status, 'past')
assert.equal(japan('2027-02-29').status, 'invalid')
assert.equal(japan('2027-07-28').status, 'short')
assert.equal(japan('2027-02-01').gap, -178)
assert.equal(japan('2027-07-29').status, 'today')
assert.equal(japan('2027-07-30').status, 'enough')
assert.equal(formatDay(japan('2027-07-30').start!), '2027.1.1')
assert.equal(demoSchedule('2028-02-28', '2028-03-01', null).left, 2)
assert.equal(demoSchedule(undefined, '2027-07-29', minDays).status, 'unknown')
const unverified = demoSchedule('2026-12-31', '2027-08-01', null)
assert.equal(unverified.status, 'unknown')
assert.equal(unverified.start, null)
assert.equal(unverified.earliest, null)
console.log('Demo schedule matches guide minimums and date boundaries')
