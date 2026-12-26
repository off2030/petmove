import assert from 'node:assert/strict'
import { COUNTRIES } from '../apps/www/lib/site-data'
import { findCountry, planParams, readPlan, type Plan } from '../apps/www/lib/demo-plan'
import { carePrice } from '../apps/www/lib/demo-data'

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
