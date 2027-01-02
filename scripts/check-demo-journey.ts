import { demoFacts } from '../apps/www/lib/demo-facts'
import { demoArticleHtml } from '../apps/www/lib/demo-article'
import { readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { COUNTRIES, REVIEWS } from '../apps/www/lib/site-data'
import { APP_DESTINATIONS_KO } from '../packages/screens/lib/app-destinations'
import { destinationLabel, destinationSearch, planParams, readPlan, type Plan } from '../apps/www/lib/demo-plan'
import { demoPeriod } from '../apps/www/lib/demo-data'
import { belowEstimate, demoSchedule, formatDay } from '../apps/www/lib/demo-schedule'
import { guideSteps } from '../apps/www/lib/guide-steps'

const facts = demoFacts()
for (const kind of ['docs', 'blog']) {
  const folder = new URL('../apps/www/content/' + kind + '/', import.meta.url)
  for (const file of readdirSync(folder).filter(name => name.endsWith('.json'))) {
    const { html } = JSON.parse(readFileSync(new URL(file, folder), 'utf8'))
    const demo = demoArticleHtml(html)
    assert.doesNotMatch(demo, /#download|무료 앱 받기|앱을 설치하시면/, file)
    if (/^japan-pet-entry-(scheduler|self-check)\.json$/.test(file)) {
      assert.ok(demo.includes('/lab/demo/docs/japan-pet-travel-guide/#gsteps-title'), file)
    }
  }
}
for (const review of REVIEWS) assert.ok(review.text.includes(review.excerpt))
const search = destinationSearch(facts)
const findCountry = (q: string) => {
  const { suggestions, exact } = search.lookup(q)
  return exact ? suggestions[0] : undefined
}
const destinationSuggestions = (q: string) => search.lookup(q).suggestions.map(c => c.slug)
assert.deepEqual(facts.map(f => f.ko).sort(), [...APP_DESTINATIONS_KO].sort())
assert.deepEqual(search.popular.map(item => item.ko), ['일본', '호주', '뉴질랜드', '싱가폴', '태국', '필리핀', '중국'])
for (const item of search.popular) {
  assert.equal(findCountry(item.ko), item.destination)
}
for (const country of COUNTRIES) {
  if (!APP_DESTINATIONS_KO.includes(country.ko)) {
    assert.equal(search.bySlug(country.slug), undefined)
    assert.ok(!destinationSuggestions(country.ko).includes(country.slug))
    assert.ok(!destinationSuggestions(country.slug).includes(country.slug))
    assert.ok(!destinationSuggestions(country.ko.slice(0, 1)).includes(country.slug))
    continue
  }
  assert.equal(findCountry(destinationLabel(country))?.slug, country.slug)
  assert.equal(search.bySlug(country.slug)?.ko, country.ko)
  assert.equal(findCountry(country.ko + ' 고양이'), undefined)
  if (country.ko.length > 1) assert.ok(destinationSuggestions(country.ko.slice(0, 1)).includes(country.slug), country.ko)
  const plan: Plan = {slug: country.slug, species:'cat', trip:'one_way', depart:'2027-03-01'}
  assert.deepEqual(readPlan(Object.fromEntries(new URLSearchParams(planParams(plan)))), plan)
  assert.equal(readPlan({...plan, depart:'2027-02-29'}), null)
  assert.equal(readPlan({...plan, species:'other'}), null)
}
assert.equal(findCountry('타이완')?.slug, 'taiwan')
assert.equal(findCountry('싱가폴')?.slug, 'singapore')
assert.equal(findCountry('busan'), undefined)
assert.equal(findCountry('미국 하와이')?.slug, 'hawaii')
assert.equal(findCountry('미국 괌')?.slug, 'guam')
for (const query of ['미', '미국', 'US', 'u.s.a.', 'United States', 'america', '미합중국']) {
  assert.deepEqual(destinationSuggestions(query), ['usa','guam','hawaii'])
  assert.ok(search.lookup(query).isUS)
  assert.equal(findCountry(query), undefined)
}
assert.deepEqual(destinationSearch(facts.filter(f => f.slug !== 'guam')).lookup('미국').suggestions.map(c => c.slug), ['usa','hawaii'])
for (const query of ['도쿄','오사','오사카','방콕','뉴욕',' New York ','호놀룰루','마닐라','세부','Cebu','파리',
  '시드니','발리','Bali','hawaii city','인도네시아 발리','Denpasar','미국 뉴욕']) {
  assert.deepEqual(destinationSuggestions(query), [], query)
}
for (const empty of ['', '   ', '.']) assert.deepEqual(destinationSuggestions(empty), [])
assert.deepEqual(destinationSuggestions('LA'), ['latvia'])
assert.equal(search.lookup('LA').exact, false)
assert.equal(search.lookup('미국').exact, false)
assert.equal(search.lookup('일본').exact, true)
assert.equal(findCountry('괌')?.slug, 'guam')
assert.deepEqual(destinationSuggestions('하와'), ['hawaii'])
assert.equal(findCountry('하와'), undefined)
assert.equal(findCountry('도쿄 상담'), undefined)
assert.equal(findCountry('일본 항체검사'), undefined)
assert.equal(findCountry('기내반입'), undefined)
assert.equal(findCountry('인도네'), undefined)
assert.deepEqual(destinationSuggestions('인도네'), ['indonesia'])
assert.deepEqual(destinationSuggestions('JAP'), ['japan'])
assert.deepEqual(findCountry('태국')?.cost, { one_way: '20~32', round: '20~60' })
assert.deepEqual(findCountry('필리핀')?.cost, { one_way: '45~56', round: '45~56' })
assert.equal(findCountry('일본')?.cost.round, '50~60')
assert.equal(findCountry('스위스')?.cost.round, '36~56')
assert.equal(findCountry('포르투갈')?.cost.round, '36~51')
assert.deepEqual(findCountry('이스라엘')?.cost, { one_way: '45~56', round: '45~56' })
assert.equal(findCountry('홍콩')?.cost.one_way, '21~27')
for (const q of ['유럽', '유럽연합', 'EU', 'Europe']) {
  const union = q === '유럽연합' || q === 'EU'
  const slugs = destinationSuggestions(q)
  assert.equal(slugs.length, union ? 27 : 32)
  for (const slug of ['uk', 'switzerland', 'norway', 'ukraine', 'russia']) {
    assert.equal(slugs.includes(slug), !union, slug)
  }
  assert.equal(findCountry(q), undefined)
  assert.ok(destinationSuggestions(q).includes('france'))
  assert.ok(search.lookup(q).suggestions.every(c => APP_DESTINATIONS_KO.includes(c.ko)))
}
assert.deepEqual(destinationSuggestions('인도'), ['india', 'indonesia'])
assert.equal(findCountry('인도')?.slug, 'india')
assert.equal(findCountry('프랑스')?.pricingKey, 'eu')
assert.equal(findCountry('프랑스')?.slug, 'france')
assert.equal(findCountry('스위스')?.pricingKey, 'switzerland')
console.log('Demo country lookup and plan round trips passed:', facts.length)

for (const { slug } of COUNTRIES) {
  const guide = guideSteps(slug + '-pet-travel-guide', '')
  const fact = facts.find(f => f.slug === slug)
  if (!guide) {
    assert.ok(!fact?.steps, slug)
    continue
  }
  assert.ok(fact?.steps, slug)
  assert.equal(fact.minDays, guide.minDays, slug)
  assert.equal(fact.pricingKey, guide.pricingKey, slug)
  assert.equal(fact.oneWayOnly, guide.oneWayOnly, slug)
  for (const species of ['dog', 'cat'] as const) {
    for (const trip of ['round', 'one_way'] as const) {
      if (guide.oneWayOnly && trip === 'round') continue
      const include = (s: { roundOnly: boolean }) => trip === 'round' || !s.roundOnly
      const all = guide.steps[species].filter(include)
      const prep = fact.steps[species].filter(include)
      const last = all.findIndex(s => s.id === 'vet-visit')
      assert.ok(last >= 0, slug)
      const end = slug === 'india' ? all.findIndex(s => s.id === 'import-permit')
        : slug === 'morocco' ? all.findIndex(s => s.id === 'certificate-issue') : last
      assert.ok(end >= last, slug)
      assert.deepEqual(prep.map(s => s.title), all.slice(0, end + 1).map(s =>
        s.id === 'vet-visit' ? '출국 전 임상검사 및 서류 준비' : s.title), slug)
      assert.equal(all[last + 1].id, 'certificate-issue', slug)
      if (slug === 'japan') {
        assert.equal(prep.length, trip === 'round' ? 8 : 7)
        assert.equal(prep.some(s => s.title === '일본 수출 검역 신청'), trip === 'round')
      }
    }
  }
}
console.log('Demo preparation steps:', facts.filter(f => f.steps).length)
for (const { ko, pricingKey, oneWayOnly, cost } of facts) {
  for (const trip of ['one_way', 'round'] as const) {
    if (oneWayOnly && trip === 'round') continue
    assert.ok(demoPeriod(pricingKey, trip), ko + ' ' + trip + ' 준비기간')
    const range = cost[trip] ?? ''
    assert.match(range, /^\d+~\d+$/, ko + ' ' + trip + ' 예상 비용')
    const [low, high] = range.split('~').map(Number)
    assert.ok(low > 0 && low <= high, ko + ' ' + trip + ' 비용 범위')
  }
}
for (const ko of ['태국', '베트남', '캄보디아', '몽골', '인도', '카자흐스탄', '우즈베키스탄', '러시아',
  '멕시코', '브라질', '아르헨티나', '모로코']) {
  const { pricingKey } = findCountry(ko)!
  assert.equal(demoPeriod(pricingKey, 'one_way'), '1개월', ko)
  assert.equal(demoPeriod(pricingKey, 'round'), '2개월', ko)
}
for (const trip of ['one_way', 'round'] as const) {
  assert.equal(demoPeriod('malaysia', trip), '2개월')
  assert.equal(demoPeriod('ukraine', trip), '4개월')
  assert.equal(demoPeriod(findCountry('하와이')!.pricingKey, trip), '3개월')
  assert.equal(demoPeriod(findCountry('괌')!.pricingKey, trip), '6개월')
  assert.equal(demoPeriod(findCountry('아랍에미리트')!.pricingKey, trip), '2개월')
  assert.equal(demoPeriod(findCountry('튀르키예')!.pricingKey, trip), '4개월')
  assert.equal(demoPeriod(findCountry('대만')!.pricingKey, trip), '7개월')
}
assert.equal(demoPeriod('indonesia', 'one_way'), '2개월')
assert.equal(demoPeriod(findCountry('뉴질랜드')!.pricingKey, 'one_way'), '7개월')
assert.equal(demoPeriod(findCountry('남아프리카공화국')!.pricingKey, 'one_way'), '2개월')

const minDays = facts.find(f => f.slug === 'japan')!.minDays
assert.equal(minDays, 210)
const japan = (depart: string) => demoSchedule('2026-12-31', depart, minDays)
const estimate = (date: string, period?: string) => belowEstimate(demoSchedule('2026-12-31', date, null), period)
for (const trip of ['round', 'one_way'] as const) {
  const period = demoPeriod(findCountry('필리핀')!.pricingKey, trip)
  assert.equal(period, '약 2개월')
  assert.ok(estimate('2027-02-27', period))
  assert.ok(!estimate('2027-02-28', period))
  assert.equal(findCountry('필리핀')!.minDays, null)
}
for (const ko of ['미국 본토', '캐나다']) {
  const { pricingKey } = findCountry(ko)!
  const oneWay = demoPeriod(pricingKey, 'one_way')
  assert.equal(oneWay, '2주', ko)
  assert.equal(demoPeriod(pricingKey, 'round'), '2개월', ko)
  assert.ok(estimate('2027-01-13', oneWay))
  assert.ok(!estimate('2027-01-14', oneWay))
}
const australia = demoPeriod('australia', 'one_way')
assert.equal(australia, '8개월')
assert.ok(estimate('2027-08-30', australia))
assert.ok(!estimate('2027-08-31', australia))
assert.ok(estimate('2027-02-27', '2~3개월'))
assert.ok(!estimate('2027-02-28', '2~3개월'))
assert.ok(estimate('2027-01-13', '최소 2~6주'))
assert.ok(!estimate('2027-01-14', '최소 2~6주'))
assert.ok(estimate('2027-02-01', '최소 1.5~2개월'))
assert.ok(!estimate('', '1~2개월'))
assert.ok(!estimate('2026-12-30', '1~2개월'))
assert.ok(!estimate('2027-01-01', undefined))
assert.ok(!belowEstimate(japan('2027-03-05'), '최소 6~7개월'))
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
