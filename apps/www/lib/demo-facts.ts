import { isAppDestination } from '@petmove/screens/lib/app-destinations'
import { offlineCareCost } from '@petmove/screens/lib/offline-care-cost'
import { EU_COUNTRIES, findDestinationKey } from '@petmove/domain'
import { guideSteps, type GuideStep } from './guide-steps'
import { COUNTRIES, countryGuideSlug } from './site-data'

// 병원 방문 뒤에도 인도는 수입 허가까지, 모로코는 24시간 이내 권장하는 한국 수출 검역까지 표시한다.
// 나라·종마다 순서가 다르므로 일본의 단계 번호를 기준으로 자르지 않는다.
function preparation(steps: GuideStep[], ko: string) {
  const end = Math.max(steps.findIndex(s => s.id === 'vet-visit'), steps.findIndex(s => s.id === 'import-permit'),
    ko === '모로코' ? steps.findIndex(s => s.id === 'certificate-issue') : -1)
  return steps.slice(0, end + 1).map(s => ({
    title: s.id === 'vet-visit' ? '출국 전 임상검사 및 서류 준비' : s.title,
    when: ko === '모로코' && s.id === 'vet-visit' && s.due?.from != null
      ? '출국 전 ' + (1 - s.due.from) + '일 이내'
      : s.when,
    roundOnly: s.roundOnly,
  }))
}

// 앱의 단계 카탈로그는 서버에서만 읽고 검색에 쓰는 항목만 전달한다.
export function demoFacts() {
  return COUNTRIES.filter(c => isAppDestination(c.ko)).map(country => {
    const { slug, ko } = country
    const guide = guideSteps(countryGuideSlug(country), '')
    const key = findDestinationKey(ko)
    if (!guide || !key) return null
    // 앱이 EU 공통 비용표를 쓰는 국가도 여정과 가이드 주소는 해당 국가로 유지한다.
    const { pricingKey } = guide
    return {
      slug, ko, pricingKey, isEU: EU_COUNTRIES.includes(ko),
      oneWayOnly: guide.oneWayOnly,
      minDays: guide.minDays,
      steps: { dog: preparation(guide.steps.dog, ko), cat: preparation(guide.steps.cat, ko) },
      cost: {
        one_way: offlineCareCost(key, 'one_way'),
        round: guide.oneWayOnly ? undefined : offlineCareCost(key, 'round'),
      },
    }
  }).filter(fact => fact !== null)
}
