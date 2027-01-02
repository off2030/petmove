// 해외 출국 준비를 시작한 해와 누적 출국 추정치의 기준 연도는 서로 다르다.
const EXPERIENCE_START = 2005
const DEPARTURE_BASE_YEAR = 2026
const BASE_DEPARTURES = 5_300
const ANNUAL_DEPARTURES = 300

const seoulYear = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric' })

export function koreaYear(now = new Date()) {
  return Number(seoulYear.format(now))
}

export function homeStats(year: number) {
  const departures = BASE_DEPARTURES + (year - DEPARTURE_BASE_YEAR) * ANNUAL_DEPARTURES
  return {
    departures: departures.toLocaleString('ko-KR'),
    experienceYears: year - EXPERIENCE_START,
  }
}
