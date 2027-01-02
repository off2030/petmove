// 저장소 루트에서 pnpm exec tsx apps/www/scripts/check-destinations.ts
import assert from 'node:assert/strict'
import {
  ALL_PROCEDURE_CHECKS, getStepsForCase, JOURNEY_STEP_CATALOG, type CaseRow,
  validateParasiteDateForDestination, validateVetVisitDate, validateKrExportDate,
  validateEntryDateForDestination, validateIeAdvanceNoticeDate, validateImportPermitFiledDate, validateSgQuarantineReservationDate,
} from '@petmove/domain'
import { APP_DESTINATIONS } from '@petmove/screens/lib/app-destinations'
import { demoPeriod } from '../lib/demo-data'
import { demoFacts } from '../lib/demo-facts'
import { destinationSearch } from '../lib/demo-plan'
import { guideSteps, type GuideStep } from '../lib/guide-steps'
import { APP_DEST_EU, APP_DEST_TOTAL, COUNTRY_COUNT } from '../lib/site-data'

const facts = demoFacts()
const search = destinationSearch(facts)
assert.equal(facts.length, COUNTRY_COUNT)
assert.equal(facts.length, APP_DEST_TOTAL)
assert.equal(facts.length, APP_DESTINATIONS.length)
assert.equal(search.lookup('유럽').suggestions.some(c => c.slug === 'eu'), false)
for (const [term, slug] of [['Czech Republic', 'czech'], ['Czechia', 'czech'], ['인도', 'india'], ['인도네시아', 'indonesia']]) {
  const result = search.lookup(term)
  assert.ok(result.exact, term)
  assert.equal(result.suggestions[0]?.slug, slug, term)
}

let cases = 0
const missingPeriods = new Set<string>()
for (const { ko, en } of APP_DESTINATIONS) {
  const fact = facts.find(c => c.ko === ko)
  assert.ok(fact, ko)
  for (const name of [ko, en]) assert.ok(search.lookup(name).suggestions.includes(fact), name)
  const guide = guideSteps(fact.slug + '-pet-travel-guide', '')
  assert.ok(guide, ko)
  for (const trip of ['one_way', 'round'] as const) {
    if (trip === 'round' && fact.oneWayOnly) continue
    const period = demoPeriod(fact.pricingKey, trip)
    assert.equal(period, demoPeriod(guide.pricingKey, trip), ko)
    if (APP_DEST_EU.includes(ko)) assert.equal(period, '약 4개월', ko)
    if (!period && fact.minDays === null) missingPeriods.add(ko)
  }
  for (const species of ['dog', 'cat'] as const) {
    for (const trip of ['one_way', 'round'] as const) {
      if (trip === 'round' && fact.oneWayOnly) continue
      const row = { destination: ko, departure_date: '2027-09-01', data: {
        species, trip_type: { [ko]: trip },
      } } as unknown as CaseRow
      const app = getStepsForCase(JOURNEY_STEP_CATALOG, row)
        .filter(s => !['intake', 'document-checklist'].includes(s.id))
      const keep = (s: { roundOnly: boolean }) => trip === 'round' || !s.roundOnly
      const ids = app.map(s => s.id)
      const label = [ko, species, trip].join(' / ')
      assert.deepEqual(guide.steps[species].filter(keep).map(s => s.id), ids, label)
      const last = ids.indexOf(ko === '인도' ? 'import-permit' : ko === '모로코' ? 'certificate-issue' : 'vet-visit')
      if (ko === '모로코') {
        assert.equal(app.find(s => s.id === 'vet-visit')?.deadline?.daysBefore, 9, label)
        assert.equal(app[last].deadline, undefined, label)
        const prep: Pick<GuideStep, 'when'>[] = fact.steps[species].filter(keep)
        assert.equal(prep[ids.indexOf('vet-visit')].when, '출국 전 10일 이내', label)
        assert.equal(prep[last].when, '항공기 출발 전 24시간 이내 권장', label)
        assert.match(app[last].description, /선적 전 24시간 이내/, label)
      }
      assert.ok(last > 0, label)
      assert.deepEqual(fact.steps[species].filter(keep).map(s => s.title),
        app.slice(0, last + 1).map(s => s.id === 'vet-visit' ? '출국 전 임상검사 및 서류 준비' : s.title), label)
      if (ko === '인도네시아') {
        const notice = '계류시설 확보, 온라인 검역 신청 및 출발 전 사전 통지도 현지 에이전시를 통해 함께 진행하세요.'
        assert.ok(app.find(s => s.id === 'import-permit')?.description.includes(notice), label)
        assert.ok(guide.steps[species].find(s => s.id === 'import-permit')?.more.includes(notice), label)
      }
      if (ko === '괌') {
        const permit: GuideStep = guide.steps[species].find(s => s.id === 'import-permit')!
        assert.equal(permit.when, '괌 도착 30일 전까지', label)
        assert.equal(permit.due, null, label) // 출국일만으로 날짜를 추정하지 않는다.
        assert.equal(app.find(s => s.id === permit.id)?.deadline?.anchor, 'entry', label)
      }
      if (ko === '브라질' || ko === '아르헨티나') {
        for (const id of ['internal-parasite', 'external-parasite', 'vet-visit']) {
          const step: GuideStep = guide.steps[species].find(s => s.id === id)!
          assert.equal(step.when, 'CVI 발급 전 ' + (id === 'vet-visit' ? 10 : 15) + '일 이내', label)
          assert.equal(step.due, null, label)
          assert.equal(app.find(s => s.id === id)?.deadline?.anchor, 'kr-export', label)
        }
      }
      if (ko === '아일랜드') {
        assert.equal(ids.includes('echinococcus-treatment'), species === 'dog', label)
        assert.match(app.find(s => s.id === 'vet-visit')!.description, /Annex III.*비상업/s)
        const arrival = app.find(s => s.id === 'departure')!
        assert.equal(arrival.description.includes('촌충 치료 기록'), species === 'dog', label)
        const web: GuideStep = guide.steps[species].find(s => s.id === 'departure')!
        assert.equal([web.lead, ...web.more].join('\n'), arrival.description, label)
      }
      if (ko === '싱가포르') {
        assert.ok(fact.steps[species].some(s => s.when?.includes('90일~12개월 사이 출국')), label)
        assert.ok(fact.steps[species].some(s => s.when?.includes('5영업일')), label)
        assert.match(app.find(s => s.id === 'sg-gst-permit')!.description, /10영업일.*면제/s)
        assert.match(app.find(s => s.id === 'flight-purchase')!.description, /AVS 공인/)
      }
      if (ko === '인도') {
        assert.equal(ids[0], 'microchip', label)
        assert.equal(ids.includes('in-eligibility'), false, label)
        assert.equal(fact.steps[species].filter(keep)[0].title, '마이크로칩 삽입', label)
        assert.equal(ids.includes('general-vaccine'), species === 'dog')
        assert.equal(ids.includes('kennel-cough-vaccine'), false)
        assert.equal(ids.includes('rabies-vaccine-2'), false)
        assert.equal(ids.includes('rabies-titer'), trip === 'round')
        assert.equal(ids.includes('in-export-quarantine'), trip === 'round')
        assert.ok(ids.indexOf('certificate-issue') < last && last < ids.indexOf('departure'))
        assert.match(fact.steps[species].filter(keep).at(-1)?.when ?? '', /7영업일/)
      }
      cases++
    }
  }
}
// 4월 30일 밤에 출국해 5월 1일 도착하면 4월 1일까지 신청할 수 있다.
const guPermit = ALL_PROCEDURE_CHECKS.find(c => c.id === 'gu.import-permit-30days-before-arrival')!.run!
for (const [filed, onTime] of [['2028-04-01', true], ['2028-04-02', false]] as const) {
  const caseRow = { destination: '괌', departure_date: '2028-04-30', data: {
    import_permit_application_date: filed, entry_date: '2028-05-01',
  } } as unknown as CaseRow
  assert.equal(guPermit({ caseRow, destination: '괌' }).ok, onTime)
}

for (const [destination, code] of [['브라질', 'br'], ['아르헨티나', 'ar']] as const) {
  const departureDate = '2028-05-23'
  const cviDate = '2028-05-20'
  const ctx = { destination, departureDate, data: { kr_export_quarantine_date: cviDate } }
  assert.equal(validateVetVisitDate('2028-05-10', ctx), null)
  assert.match(validateVetVisitDate('2028-05-09', ctx) ?? '', /CVI/)
  assert.equal(validateVetVisitDate('2028-05-09', { ...ctx, data: {} }), null)
  assert.ok(validateKrExportDate(cviDate, { ...ctx, data: { vet_visit_date: '2028-05-21' } }))
  for (const kind of ['internal', 'external'] as const) {
    const p = { destinationKey: destination, kind, departureDate, cviDate }
    assert.equal(validateParasiteDateForDestination('2028-05-05', p), null)
    assert.match(validateParasiteDateForDestination('2028-05-04', p) ?? '', /CVI/)
    assert.match(validateParasiteDateForDestination('2028-05-21', p) ?? '', /CVI/)
    assert.equal(validateParasiteDateForDestination('2028-05-04', { ...p, cviDate: '' }), null)
    const check = ALL_PROCEDURE_CHECKS.find(c => c.id === code + '.' + kind + '-parasite-within-15days')!.run!
    for (const [issue, ok] of [[cviDate, true], ['2028-05-21', false]] as const) {
      const caseRow = { destination, departure_date: departureDate, data: {
        [kind + '_parasite_dates']: [{ date: '2028-05-05' }], kr_export_quarantine_date: issue,
      } } as unknown as CaseRow
      assert.equal(check({ caseRow, destination }).ok, ok)
    }
  }
}

assert.equal(validateIeAdvanceNoticeDate('2027-04-01', '2027-04-01'), null)
assert.ok(validateIeAdvanceNoticeDate('2027-04-02', '2027-04-01'))

// 자정을 넘겨 싱가포르에 도착해도 대기 기간은 한국 출국일에 충족해야 한다.
const sample = '2027-01-01'
const sg = { destination: '싱가포르', departureDate: '2027-03-31', data: { rabies_titer_records: [{ date: sample }] } }
assert.match(validateEntryDateForDestination('2027-04-01', '2027-03-31', sg) ?? '', /90일.*출국/)
assert.equal(validateEntryDateForDestination('2027-04-02', '2027-04-01', { ...sg, departureDate: '2027-04-01' }), null)
assert.ok(validateEntryDateForDestination('2027-04-01', '2027-03-31', {
  ...sg, data: { general_vaccine_dates: ['2027-03-18'] },
}))
assert.ok(validateSgQuarantineReservationDate('2027-04-01', [sample], '2027-03-31'))
assert.equal(validateSgQuarantineReservationDate('2028-01-02', [sample], '2028-01-01'), null)
assert.equal(validateSgQuarantineReservationDate('2028-01-02', [sample]), null)
assert.ok(validateSgQuarantineReservationDate('2028-01-02', [sample], '2028-01-02'))
assert.ok(validateSgQuarantineReservationDate('2028-01-03', [sample]))
assert.equal(validateImportPermitFiledDate('singapore', '2026-12-01', {
  data: {}, departureDate: '2027-04-01', entryDate: '2027-04-02',
}), null)
const expiry = ALL_PROCEDURE_CHECKS.find(c => c.id === 'sg.departure-within-12months-of-titer')!.run!
for (const eligible of [false, true]) {
  const dates = ['2025-12-31', '2027-03-30', ...(eligible ? [sample] : [])]
  const caseRow = { destination: '싱가포르', departure_date: '2027-04-01', data: {
    rabies_titer_records: dates.map(date => ({ date })),
  } } as unknown as CaseRow
  assert.equal(expiry({ caseRow }).ok, eligible)
}
console.log(`목적지 ${facts.length}곳, 여정 ${cases}개 조합 일치`)
console.log(`준비기간 표시 ${facts.length - missingPeriods.size}곳, 상담 후 안내 ${missingPeriods.size}곳`, [...missingPeriods].join(', '))
