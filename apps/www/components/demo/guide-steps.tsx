'use client'

// 가이드 글의 '준비 순서' — 앱의 내 여정과 같은 단계를 글 안에 그린다(시안, 데모판 전용).
// 단계·설명·기한은 서버(빌드)에서 lib/guide-steps.ts 가 앱의 단계 카탈로그로 만들어 넘긴다.
// 글자는 전부 처음부터 HTML 에 들어 있고(검색·스크립트 없는 환경), 여기선 고르기·날짜 계산만 한다.
import { useEffect, useState } from 'react'
import type { GuideStep, GuideStepsData } from '@/lib/guide-steps'
import { savedSearch } from '@/lib/demo-plan'
import { DAY, formatDay as fmt, demoSchedule, belowEstimate } from '@/lib/demo-schedule'
import { useToday } from '@/lib/lab-quick-answer'
import { demoPeriod } from '@/lib/demo-data'
import { CONTACT } from '@/lib/site-data'

/** 단계 옆 칩 — 출국일을 넣었으면 날짜로, 아니면 규정 문구로. late = 이미 지난 날짜. */
function chip(step: GuideStep, depart: number | null, today: number | null) {
  if (depart !== null) {
    const late = (days: number) => today !== null && depart + days * DAY < today
    if (step.due) {
      const { from, to } = step.due
      const end = fmt(depart + to * DAY)
      if (from === undefined) return { text: `${end}까지`, late: late(to) }
      return { text: from === to ? end : `${fmt(depart + from * DAY)} ~ ${end}`, late: false }
    }
    if (step.latest !== null) return { text: `늦어도 ${fmt(depart + step.latest * DAY)}`, late: late(step.latest) }
  }
  return step.when ? { text: step.when, late: false } : null
}

export function GuideSteps({ data }: { data: GuideStepsData }) {
  const [species, setSpecies] = useState<'dog' | 'cat'>('dog')
  const [trip, setTrip] = useState<'round' | 'one_way'>('round')
  const [depart, setDepart] = useState('')
  const { iso } = useToday()
  useEffect(() => {
    const saved = savedSearch()
    if (saved?.slug !== data.plan) return
    const frame = requestAnimationFrame(() => {
      setSpecies(saved.species)
      setTrip(saved.trip)
      setDepart(saved.depart)
    })
    return () => cancelAnimationFrame(frame)
  }, [data.plan])

  // 왕복·편도에 따라 단계가 달라지는 나라만 고르게 한다(편도만 되는 나라·차이가 없는 나라는 숨김).
  const tripChoice = !data.oneWayOnly && data.steps[species].some((s) => s.roundOnly)
  const oneWay = data.oneWayOnly || (tripChoice && trip === 'one_way')
  const steps = data.steps[species].filter((s) => !oneWay || !s.roundOnly)
  // 최소 준비 기간은 규칙이 전부 확인된 나라만 싣는다(lib/guide-steps.ts 의 FULL_CHAIN).
  const minDays = data.minDays
  const schedule = demoSchedule(iso, depart, minDays)
  const { today, start, earliest, status } = schedule
  const changeDate = status === 'past' || status === 'invalid'
  const departMs = changeDate ? null : schedule.departMs
  const period = demoPeriod(data.pricingKey, data.oneWayOnly ? 'one_way' : trip)

  return (
    <section className="gsteps" aria-labelledby="gsteps-title">
      <h2 id="gsteps-title" data-toc>{data.country} 입국 준비 순서</h2>
      <p className="gsteps-sub">
        {minDays !== null ? <>
          처음부터 준비하면 최소 <b>{minDays}일(약 {Math.round(minDays / 30)}개월)</b>이 걸려요.
          출국일을 넣으면 단계마다 날짜를 계산해 드려요.
        </> : <>
          {data.plan === 'philippines' && <>처음부터 준비하면 항체검사와 수입 허가까지 <b>{period}</b>이 걸려요. </>}
          출국일을 넣으면 기한이 정해진 단계의 날짜를 알려 드려요.
        </>}
      </p>

      <div className="gsteps-form">
        <div className="gsteps-seg" role="group" aria-label="반려동물">
          <button type="button" aria-pressed={species === 'dog'} onClick={() => setSpecies('dog')}>강아지</button>
          <button type="button" aria-pressed={species === 'cat'} onClick={() => setSpecies('cat')}>고양이</button>
        </div>
        {tripChoice && (
          <div className="gsteps-seg" role="group" aria-label="여행 유형">
            <button type="button" aria-pressed={trip === 'round'} onClick={() => setTrip('round')}>왕복</button>
            <button type="button" aria-pressed={trip === 'one_way'} onClick={() => setTrip('one_way')}>편도</button>
          </div>
        )}
        <label className="gsteps-date">
          <span>출국일</span>
          <input type="date" min={iso} value={depart} onChange={(e) => setDepart(e.target.value)} />
        </label>
      </div>

      {changeDate && <p className="gsteps-result late" role="status">출국 예정일을 오늘 이후로 다시 골라 주세요.</p>}
      {period && belowEstimate(schedule, period) && (
        <p className="gsteps-result late" role="status">
          출국까지 남은 기간이 예상 준비 기간({period.replace(/^최소\s*/, '')})보다 짧아요.
          지금까지 마친 접종과 검사를 바탕으로 일정을 확인해 보세요.
        </p>
      )}
      {departMs !== null && start !== null && earliest !== null && (
        <p className={'gsteps-result' + (status === 'short' ? ' late' : '')} role="status">
          {status === 'short' ? <>
            처음부터 준비한다면 <b>{fmt(departMs)}</b> 출국은 맞추기 어려워요. 오늘 시작하면 가장 빠른 입국일은{' '}
            <b>{fmt(earliest)}</b>이에요. 이미 마친 접종·검사가 있으면 더 일찍 갈 수 있어요.
          </> : <>
            <b>{fmt(departMs)}</b> 출국이면, 처음부터 준비할 때 늦어도 <b>{fmt(start)}</b>에는 시작해야 해요.
          </>}
        </p>
      )}

      <ol className="gsteps-list">
        {steps.map((step, i) => {
          const c = chip(step, departMs, today)
          const hasMore = step.more.length > 0 || step.links.length > 0 || !!step.anchor
          return (
            <li key={step.id} className="gstep">
              <span className="gstep-n" aria-hidden>{i + 1}</span>
              <div className="gstep-b">
                <div className="gstep-h">
                  <h3>{step.title}</h3>
                  {c && <span className={'gstep-when' + (c.late ? ' late' : '')}>{c.text}{c.late ? ' · 지남' : ''}</span>}
                </div>
                <p className="gstep-lead">{step.lead}</p>
                {hasMore && (
                  <details>
                    <summary>자세히</summary>
                    {step.more.length > 0 && <ul>{step.more.map((line) => <li key={line}>{line}</li>)}</ul>}
                    <div className="gstep-links">
                      {step.links.map((l) => (
                        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{l.label} ↗</a>
                      ))}
                      {step.anchor && <a href={'#' + step.anchor}>본문에서 더 보기 ↓</a>}
                    </div>
                  </details>
                )}
              </div>
            </li>
          )
        })}
      </ol>

      <a className="gsteps-start" href={CONTACT.kakao} target="_blank" rel="noopener noreferrer">
        <i className="ti ti-message-circle" aria-hidden="true" /> 출국 일정 상담하기
      </a>
      <p className="gsteps-note">
        {minDays !== null
          ? '날짜는 아무 준비도 안 된 상태를 기준으로, 입국일을 출국일과 같은 날로 보고 계산했어요. '
          : '날짜는 입국일을 출국일과 같은 날로 보고 계산했어요. '}
      </p>
    </section>
  )
}
