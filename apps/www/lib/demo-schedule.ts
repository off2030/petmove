// 방문자의 현지 날짜를 UTC 자정으로 변환해 일광절약시간과 관계없이 달력 일수로 계산한다.
export const DAY = 86_400_000

function midnight(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const ms = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : null
}

export function formatDay(ms: number) {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1}.${d.getUTCDate()}`
}

// 단일 예상 기간 또는 예상 범위의 하한보다 짧은 경우만 주의 문구를 띄운다.
// 이 비교는 검역상 최단 입국일이나 부족한 일수를 계산하는 데 쓰지 않는다.
export function belowEstimate(schedule: ReturnType<typeof demoSchedule>, period?: string) {
  const { status, today, departMs } = schedule
  if (status !== 'unknown' || today === null || departMs === null || !period) return false
  const range = /^(?:최소\s*|약\s*)?(\d+(?:\.5)?)(?:~\d+)?(주|개월)$/.exec(period)
  if (!range) return false
  const lower = Number(range[1])
  if (range[2] === '주') return departMs < today + lower * 7 * DAY

  // 달력 기준으로 더하고, 같은 날짜가 없는 달은 말일에 맞춘다.
  const d = new Date(today)
  const addMonths = (months: number) => {
    const month = d.getUTCMonth() + months
    const end = Date.UTC(d.getUTCFullYear(), month + 1, 0)
    return Math.min(Date.UTC(d.getUTCFullYear(), month, d.getUTCDate()), end)
  }
  // 1.5개월은 한 달 뒤와 두 달 뒤의 중간으로 본다.
  return departMs < (addMonths(Math.floor(lower)) + addMonths(Math.ceil(lower))) / 2
}

// 입국일과 출국일이 같다고 보고 계산한다. 서비스 예상 기간은 일정 판정에 사용하지 않는다.
export function demoSchedule(todayIso: string | undefined, depart: string, minDays: number | null) {
  const today = midnight(todayIso)
  const departMs = midnight(depart)
  const left = today !== null && departMs !== null ? (departMs - today) / DAY : null
  const earliest = today !== null && minDays !== null ? today + minDays * DAY : null
  const start = departMs !== null && minDays !== null ? departMs - minDays * DAY : null
  const gap = left !== null && minDays !== null ? left - minDays : null
  const status = depart && departMs === null ? 'invalid'
    : left !== null && left < 0 ? 'past'
    : minDays === null || today === null ? 'unknown'
    : gap === null ? 'undated'
    : gap < 0 ? 'short'
    : gap === 0 ? 'today' : 'enough'
  return { today, departMs, left, earliest, start, status, gap }
}
