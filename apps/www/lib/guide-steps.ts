// 가이드 글에 넣는 '준비 순서' — 앱의 내 여정과 같은 단계 목록(@petmove/domain 의 단계 카탈로그)을
// 빌드 때 읽어 글에 싣는다. 규정 숫자(간격·기한)를 여기서 다시 적지 않는다 — 카탈로그가 출처다.
// 서버(빌드)에서만 부른다: 카탈로그 전체를 브라우저에 싣지 않는다.
import {
  JOURNEY_STEP_CATALOG,
  getStepsForCase,
  type CaseRow,
  type StepDefinition,
} from '@petmove/domain'

export type GuideStep = {
  id: string
  title: string
  /** 설명 첫 줄 — 무엇을 하는가. */
  lead: string
  /** 나머지 설명 줄. */
  more: string[]
  /** 왕복일 때만 있는 단계. */
  roundOnly: boolean
  /** 날짜를 넣기 전에 보여 주는 시점 문구(예: '입국 40일 전까지'). */
  when: string | null
  /** 출국일 기준 날짜(일). from 이 있으면 'from ~ to' 구간, 없으면 'to 까지'. */
  due: { from?: number; to: number } | null
  /** 늦어도 이 날까지(출국일 기준, 0 이하) — 뒤 단계의 간격 규칙을 거꾸로 따라 계산한 값. */
  latest: number | null
  /** 글 본문에서 이 단계를 설명하는 절의 id. */
  anchor: string | null
  links: { url: string; label: string }[]
}

export type GuideStepsData = {
  /** 검색 조건의 나라 slug(lib/demo-plan 의 Plan.slug). */
  plan: string
  country: string
  steps: Record<'dog' | 'cat', GuideStep[]>
  /** 아무 준비도 안 된 상태에서 입국까지 걸리는 최소 일수. */
  minDays: number
}

// 글마다: 어느 목적지의 단계를 싣는지 + 각 단계를 본문의 어느 절(h2 제목)과 잇는지.
// 시안 — 일본 글 하나만. 다른 나라는 여기에 한 줄씩 더한다.
const GUIDES: Record<string, { plan: string; country: string; sections: Record<string, string> }> = {
  'japan-pet-travel-guide': {
    plan: 'japan',
    country: '일본',
    sections: {
      microchip: '마이크로칩 이식',
      'rabies-vaccine-1': '광견병 예방접종 1차',
      'rabies-vaccine-2': '광견병 예방접종 2차',
      'rabies-titer': '광견병 항체검사',
      'flight-purchase': '항공권 구매',
      'advance-notification': '일본 입국 사전신고',
      'jp-export-quarantine': '일본 수출동물검역신청',
      'vet-visit': '출국 전 임상검사 및 서류 준비',
      'certificate-issue': '수출동물검역',
      departure: '일본 도착 및 수입동물검역',
    },
  },
}

// 앱 안에서만 뜻이 있는 단계(가입 완료 표시·앱의 서류 보관함 안내)는 글에 싣지 않는다.
const APP_ONLY = new Set(['intake', 'document-checklist'])

function stepsFor(country: string, species: 'dog' | 'cat', trip: 'round' | 'one_way') {
  const row = {
    id: 'guide',
    destination: country,
    departure_date: null,
    data: { species, trip_type: { [country]: trip } },
  } as unknown as CaseRow
  return getStepsForCase(JOURNEY_STEP_CATALOG, row).filter((s) => !APP_ONLY.has(s.id))
}

/** 날짜 없이 보여 줄 시점 문구 + 출국일 기준 날짜. 입국일은 출국일과 같은 날로 본다(일본은 당일 도착). */
function timing(step: StepDefinition, titles: Map<string, string>) {
  const d = step.deadline
  if (d && d.anchor !== 'created') {
    const base = d.anchor === 'entry' ? '입국' : '출국'
    // 'N일 이내'는 출국일을 포함해 센다 — 카탈로그의 9일 전 구간 = '10일 이내'.
    if (d.window) return { when: `${base} 전 ${d.daysBefore + 1}일 이내`, due: { from: -d.daysBefore, to: 0 } }
    if (d.daysBefore === 0) return { when: '도착한 날', due: { from: 0, to: 0 } }
    return { when: `${base} ${d.daysBefore}일 전까지`, due: { to: -d.daysBefore } }
  }
  const e = step.earliest
  if (e?.anchor === 'birth') {
    return { when: e.monthsAfter ? `생후 ${e.monthsAfter}개월 이후` : `생후 ${e.daysAfter}일 이후`, due: null }
  }
  if (e) {
    const prev = titles.get(e.anchor.slice(5)) ?? '앞 단계'
    // 항공권 단계의 날짜는 '타는 날'이다 — 간격 규칙은 구매일이 아니라 입국일에 걸린다.
    const subject = step.done === 'has-flight-date' ? '입국은 ' : ''
    return { when: `${subject}${prev} ${e.daysAfter}일 뒤부터`, due: null }
  }
  return { when: null, due: null }
}

/**
 * 늦어도 언제까지 — 뒤 단계의 '앞 단계 N일 뒤부터' 규칙을 거꾸로 따라간다.
 * 예(일본): 입국(0) ← 항체 검사 180일 뒤 → 항체 검사는 -180 ← 2차는 그 전 → 2차 -180
 *           ← 1차 30일 뒤 → 1차 -210. 규칙이 없는 앞 단계(마이크로칩)는 바로 뒤 단계 값을 따른다.
 */
function latestDays(steps: StepDefinition[]) {
  const chain = new Map<string, number>()
  const out = new Map<string, number>()
  let carry: number | undefined
  for (const s of [...steps].reverse()) {
    const own = s.deadline && s.deadline.anchor !== 'created' ? -s.deadline.daysBefore
      : s.done === 'has-flight-date' ? 0 : undefined
    let bound = chain.get(s.id)
    if (bound === undefined && own === undefined) bound = carry
    const point = bound ?? own
    if (point !== undefined && s.earliest && s.earliest.anchor !== 'birth') {
      const prev = s.earliest.anchor.slice(5)
      chain.set(prev, Math.min(chain.get(prev) ?? Infinity, point - s.earliest.daysAfter))
    }
    if (bound !== undefined) {
      out.set(s.id, bound)
      carry = bound
    }
  }
  return out
}

function describe(text: string) {
  const lines = text.split('\n').map((l) => l.replace(/^(## |- )/, '').trim()).filter(Boolean)
  return { lead: lines[0] ?? '', more: lines.slice(1) }
}

/** 글 본문(h2)의 제목 → id. */
function headingIds(html: string) {
  const ids = new Map<string, string>()
  for (const m of html.matchAll(/<h2[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/g)) {
    ids.set(m[2].replace(/<[^>]+>/g, '').trim(), m[1])
  }
  return ids
}

export function guideSteps(slug: string, html: string): GuideStepsData | null {
  const guide = GUIDES[slug]
  if (!guide) return null
  const ids = headingIds(html)
  let minDays = 0
  const build = (species: 'dog' | 'cat') => {
    const round = stepsFor(guide.country, species, 'round')
    const oneWay = new Set(stepsFor(guide.country, species, 'one_way').map((s) => s.id))
    const titles = new Map(round.map((s) => [s.id, s.title]))
    const latest = latestDays(round)
    minDays = Math.max(minDays, -Math.min(0, ...latest.values()))
    return round.map((s): GuideStep => {
      const section = guide.sections[s.id]
      return {
        id: s.id,
        title: s.title,
        ...describe(s.description),
        roundOnly: !oneWay.has(s.id),
        ...timing(s, titles),
        latest: latest.get(s.id) ?? null,
        anchor: (section && ids.get(section)) || null,
        // 앱 안의 화면으로 가는 링크(/guide/…)는 이 사이트에 없다 — 바깥 사이트만 싣는다.
        links: (s.links ?? []).filter((l) => /^https?:\/\//.test(l.url)),
      }
    })
  }
  return { plan: guide.plan, country: guide.country, steps: { dog: build('dog'), cat: build('cat') }, minDays }
}
