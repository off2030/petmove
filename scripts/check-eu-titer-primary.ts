import assert from 'node:assert/strict'
import { getChecksForCountry, validateEuTiterAfterVaccine, type CaseRow } from '../packages/domain/src'

const doses = [{ date: '2026-11-07', other_hospital: true }, { date: '2026-11-28' }]
const fixture = (rabies = doses, date = '2026-12-12') => ({
  destination: '영국, 프랑스', data: { rabies_dates: rabies, rabies_titer_records: [{ date, lab: 'apqa_eu' }] },
}) as unknown as CaseRow
const check = (country: string, row: CaseRow) => getChecksForCountry(country).find(c => c.id === 'eu.titer-min-30days-after-vaccine')!.run!({ caseRow: row, destination: country === 'uk' ? '영국' : '프랑스' })
for (const country of ['uk', 'eu']) {
  assert(check(country, fixture()).ok, `${country}: valid outside-clinic primary must count`)
  assert(!check(country, fixture(doses, '2026-12-06')).ok, `${country}: 29 days must fail`)
  assert(check(country, fixture(doses, '2026-12-07')).ok, `${country}: 30 days must pass`)
  assert(!check(country, fixture([{ date: '2026-11-28' }])).ok, 'Single dose less than 30 days must fail')
  assert(check(country, fixture([...doses, { date: '2026-12-20' }])).ok, 'Vaccination after sampling must not change the basis')
  const noPrior = fixture([{ date: '2026-12-20' }])
  assert(!check(country, noPrior).ok, 'Sampling before the first vaccine must still fail')
}
const broken = [{ date: '2025-11-07', valid_until: '2026-11-07' }, { date: '2026-11-28' }]
assert(validateEuTiterAfterVaccine(broken, '2026-12-12'), 'Lapsed vaccination restarts the primary wait')
assert.equal(validateEuTiterAfterVaccine([{ date: '2025-11-28' }, { date: '2026-11-28' }], '2026-12-12'), null, 'Renewing on the final valid day preserves continuity')
assert(validateEuTiterAfterVaccine([{ date: '2025-11-28' }, { date: '2026-11-29' }], '2026-12-12'), 'One day late restarts the wait')
assert(validateEuTiterAfterVaccine([{ date: '2025-11-07' }], '2026-12-12'), 'Expired vaccine at sampling must not pass')
assert.equal(validateEuTiterAfterVaccine([{ date: '2023-12-01', valid_until: '3년' }, { date: '2026-11-28' }], '2026-12-12'), null, 'Three-year products retain the valid primary')
assert.equal(validateEuTiterAfterVaccine([...doses].reverse(), '2026-12-12'), null, 'Storage order does not change the basis')
assert(validateEuTiterAfterVaccine(doses, '2026-12-12', 28, false), 'Singapore/latest-dose profiles retain their own wait')
assert.equal(validateEuTiterAfterVaccine([{ date: '2026-11-14' }], '2026-12-12', 28, false), null, '28-day profile boundary remains valid')
const before = JSON.stringify(doses)
validateEuTiterAfterVaccine(doses, '2026-12-12')
assert.equal(JSON.stringify(doses), before, 'Validation must not rewrite clinical records')
console.log('PASS: UK/EU primary basis, outside-clinic records, 29/30-day boundary, continuity/lapse, future doses and other-country isolation')
