import { DESTINATION_OVERRIDES } from '@petmove/domain'
import { QUICK_FACTS, type FactRow } from './lab-home-data'
import { guideMinDays } from './guide-steps'
import { REVIEW_PERIOD } from '@petmove/screens/lib/service-pricing'

// 빌드 시에만 앱 프로필을 읽는다. 전체 검역 설정은 브라우저에 싣지 않는다.
// 공통 프로필에 없는 안내(도착 후 절차 등)만 기존 편집 문구를 쓴다.
export function demoFacts() {
  return QUICK_FACTS.map(({ slug, ko, rows }) => {
    const profile = DESTINATION_OVERRIDES[slug === 'newzealand' ? 'new_zealand' : slug]
    const vaccine = profile?.rabies
    const titer = profile?.titer
    const wait = titer?.entryWaitAfterTiter
    const facts: FactRow[] = []
    for (const row of rows) {
      if (row.label === '광견병 접종' && vaccine?.doses) {
        const detail = vaccine.doseIntervalDays ? ' (' + vaccine.doseIntervalDays + '일 이상 간격)'
          : vaccine.oneYearVaccineOnly ? ' (1년 백신만 인정)' : ''
        facts.push({ label: row.label, value: vaccine.doses + '회' + detail })
      } else if (row.label === '항체검사') {
        if (profile?.rabiesTiterForReturnOnly || titer?.need === 'return-only') {
          facts.push({ label: row.label, value: '한국 귀국용 (왕복)' })
        } else if (titer && titer.need !== 'none') {
          facts.push({ label: row.label, value: '입국에 필수' + (slug === 'hawaii' ? ' (FAVN)' : '') })
        }
      } else if (row.label === '대기 기간' && wait) {
        if (REVIEW_PERIOD.has(slug)) continue
        const basis = wait.basisReceivedDate ? '검체 접수일부터 ' : '채혈 후 '
        facts.push({ label: row.label, value: basis + (wait.months ? wait.months + '개월' : wait.days + '일') })
      } else if (row.label !== '접종 기한') {
        // 태국 접종 기한은 가이드와 앱의 전제가 달라 요약에서 제외한다.
        facts.push(row)
      }
    }
    return { slug, ko, rows: facts, oneWayOnly: !!profile?.oneWayOnly, minDays: guideMinDays(slug) }
  })
}
