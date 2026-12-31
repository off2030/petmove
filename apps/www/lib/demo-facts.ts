import { QUICK_FACTS } from './lab-home-data'
import { guideSteps, type GuideStep } from './guide-steps'
import { COUNTRIES, countryGuideSlug } from './site-data'

// 검색은 첫 출국 전 병원 방문까지. 검역소 방문과 귀국 절차는 상세 가이드에 남긴다.
// 나라·종마다 순서가 다르므로 일본의 단계 번호를 기준으로 자르지 않는다.
function preparation(steps: GuideStep[]) {
  const end = steps.findIndex(s => s.id === 'vet-visit')
  return steps.slice(0, end + 1).map(s => ({
    title: s.id === 'vet-visit' ? '출국 전 임상검사 및 서류 준비' : s.title,
    when: s.when,
    roundOnly: s.roundOnly,
  }))
}

// 앱의 단계 카탈로그는 서버에서만 읽고 검색에 쓰는 항목만 전달한다.
export function demoFacts() {
  return COUNTRIES.map(country => {
    const { slug, ko } = country
    const guide = guideSteps(countryGuideSlug(country), '')
    const quick = QUICK_FACTS.find(f => f.slug === slug)
    if (!guide && !quick) return null
    return {
      slug, ko,
      oneWayOnly: guide?.oneWayOnly ?? false,
      minDays: guide?.minDays ?? null,
      steps: guide ? { dog: preparation(guide.steps.dog), cat: preparation(guide.steps.cat) } : null,
      // 유럽 통합 가이드에는 공통 단계가 없다. 기존 요약과 비용 표시 범위를 유지한다.
      rows: guide ? [] : quick?.rows ?? [],
      showPrice: !!quick,
    }
  }).filter(fact => fact !== null)
}
