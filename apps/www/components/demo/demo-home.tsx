'use client'

// 개편 데모 홈(/lab/demo/) — 비공개. 방향: "정보로 들어와서, 직접 해보다가, 맡기게 되는 한 사이트".
//
// 홈 시안 (나) 검색형을 뼈대로 하되 세 가지를 바꿨다.
//   1. 답 카드에 두 갈래 — "직접 준비"와 "맡기기(비용)"를 나란히. (나)안은 맡기기가 맨 아래였다.
//   2. 검색 바로 아래에 준비하는 세 가지 방법(직접 · 온라인 안심케어 · 오프라인 올케어).
//      멀어서 못 오는 사람에게 온라인 안심케어가 답이라는 걸 첫 화면 근처에서 말한다.
//   3. 운영 병원을 드러낸다. '업체 찾기·협찬 자리'와 '준비 중' 도구는 뺐다.
// 상단 줄은 데모 공통 틀(demo-shell.tsx)이 그린다 — 홈과 내 여정이 같은 한 줄을 쓴다.
// 푸터는 다른 시안과 같은 lab-chrome.
// '내 여정'·'웹에서 시작하기'는 웹앱 주소로 내보내지 않고 데모 안의 내 여정(/lab/demo/my/)으로
// 간다 — 펫무브 페이지와 웹앱이 한 사이트로 이어진 모습을 보기 위해서다.
// 화면에 '데모' 표시는 두지 않는다 — 공개 헤더의 운영자 전용 '데모' 메뉴로 들어오고,
// 여기서 보이는 그대로가 앞으로 쓸 홈이어야 한다.
import { useMemo, useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { LabFooter } from '@/components/lab/lab-chrome'
import { AppLink } from '@/components/app-link'
import { findCountry, planParams, savedSearch } from '@/lib/demo-plan'
import { demoSchedule, formatDay } from '@/lib/demo-schedule'
import type { demoFacts } from '@/lib/demo-facts'
import { carePeriod, REVIEW_PERIOD } from '@petmove/screens/lib/service-pricing'
import { DEMO_MY_URL, MY_BASE } from '@/lib/lab-links'
import { useToday } from '@/lib/lab-quick-answer'
import { COUNTRIES, OTHER_GROUPS, REVIEWS, CONTACT, buildSearchIndex, postPath } from '@/lib/site-data'
import {
  TIER_LABEL,
  TIER_COUNTRIES,
  POPULAR,
  RULE_NEWS,
  type Species,
  type PrepTier,
} from '@/lib/lab-home-data'
import { carePrice, WAYS, CLINIC } from '@/lib/demo-data'

const HOME = '/lab/demo/'
const demoPath = (path: string) => path === '/docs/pet-transport-quote/' ? path : '/lab/demo' + path
const YEARS = new Date().getFullYear() - 2006
const TIERS: PrepTier[] = ['long', 'mid', 'short']

const countryKo = (slug: string) => COUNTRIES.find((c) => c.slug === slug)?.ko ?? slug
const guideHref = (slug: string) => `/lab/demo/docs/${slug}-pet-travel-guide/`

function ScheduleAnswer({ schedule, slug, pickDate }: {
  schedule: ReturnType<typeof demoSchedule>
  slug: string
  pickDate: () => void
}) {
  const { status, left, earliest, start, gap } = schedule
  if (status === 'past' || status === 'invalid') return (
    <div className="verdict bad" role="status">
      <div>
        <b>{status === 'past' ? '이미 지난 날짜예요' : '출국일을 확인해 주세요'}</b>
        <button type="button" className="date-action" onClick={pickDate}>출국 예정일 다시 선택하기</button>
      </div>
    </div>
  )
  if (earliest === null) return (
    <div className="verdict info" role="status">
      <i className="ti ti-calendar-plus" aria-hidden />
      <div>
        <b>{left === null ? '접종·검사 기록에 따라 준비 기간이 달라져요' : `출국까지 ${left}일`}</b>
        <span>내 여정에 접종·검사 기록을 입력해 필요한 절차와 일정을 확인하세요.</span>
      </div>
    </div>
  )

  const tone = status === 'undated' ? 'info' : status === 'enough' ? 'ok' : 'warn'
  return (
    <div className={`verdict schedule ${tone}`} role="status">
      <div>
        {gap !== null && gap < 0 ? <>
          <b>처음부터 준비하면 {-gap}일이 더 필요해요</b>
          <span>가장 빠른 예상 입국일은 <strong>{formatDay(earliest)}</strong>입니다.</span>
          <span>이미 마친 접종이나 검사가 있으면 더 일찍 갈 수 있어요.</span>
        </> : start !== null ? <>
          {status === 'today' ? <>
            <b>처음부터 준비하려면 오늘 시작해야 해요</b>
            <span>출국까지 남은 날이 최소 준비 기간과 같아요. 첫 단계부터 바로 확인하세요.</span>
          </> : <>
            <b>지금 시작하면 최소 준비 기간을 채울 수 있어요</b>
            <span>늦어도 <strong>{formatDay(start)}</strong>까지 준비를 시작하세요.</span>
          </>}
        </> : <>
          <b>가장 빠른 예상 입국일은 {formatDay(earliest)}입니다</b>
          <span>오늘 처음 준비하는 경우예요. 출국일을 고르면 언제 시작해야 하는지 알려드려요.</span>
          <button type="button" className="date-action" onClick={pickDate}>출국 예정일 선택하기</button>
        </>}
        {start !== null && <Link className="date-action" href={guideHref(slug) + '#gsteps-title'}>
          단계별 준비 일정 보기 →
        </Link>}
      </div>
    </div>
  )
}

export function DemoHome({ facts }: { facts: ReturnType<typeof demoFacts> }) {
  const [query, setQuery] = useState('')
  const [species, setSpecies] = useState<Species>('dog')
  const [depart, setDepart] = useState('')
  const { iso: todayIso } = useToday()
  const dateInput = useRef<HTMLInputElement>(null)
  function pickDate() {
    const input = dateInput.current
    if (!input) return
    input.focus()
    try { input.showPicker?.() } catch { /* 달력 열기를 지원하지 않아도 직접 입력할 수 있다. */ }
  }
  const index = useMemo(() => buildSearchIndex().map(entry => ({
    ...entry, search: (entry.t + ' ' + entry.g).toLowerCase(),
  })), [])

  const [trip, setTrip] = useState<'one_way' | 'round'>('round')
  const q = query.trim().toLowerCase()
  const country = findCountry(q)
  const fact = country && facts.find(f => f.slug === country.slug)
  const plainCountry = !fact && country
  // 편도 전용 여행지에서만 선택을 제한하고, 다른 나라로 옮기면 사용자가 고른 값을 유지한다.
  const selectedTrip: typeof trip = fact?.oneWayOnly ? 'one_way' : trip
  const period = country && carePeriod(country.slug, selectedTrip)
  const steps = fact?.steps?.[species].filter(s => !s.roundOnly || selectedTrip === 'round')
  const schedule = demoSchedule(todayIso, depart, fact?.minDays ?? null)
  const changeDate = schedule.status === 'past' || schedule.status === 'invalid'
  const short = schedule.status === 'short'
  const startLabel = short ? '접종·검사 기록으로 다시 계산하기'
    : schedule.start !== null && !changeDate ? '이 일정으로 내 여정 만들기' : '내 여정으로 준비 시작'
  const choice = country && {slug: country.slug, species, depart: changeDate ? '' : depart, trip: selectedTrip}
  const start = choice ? MY_BASE + '/start/?' + planParams(choice) : DEMO_MY_URL
  const words = q.split(/\s+/)
  const specific = words.filter(word => word !== country?.ko)
  const hits = q ? index.filter(p => {
    if (country && p.u === '/docs/' + country.slug + '-pet-travel-guide/') return false
    return (country && p.g === country.ko) || words.every(word => p.search.includes(word))
  }).sort((a,b) => {
    const score = (title: string) => specific.filter(word => title.includes(word)).length
    return score(b.t) - score(a.t)
  }).slice(0,6) : []
  const price = fact?.showPrice ? carePrice(fact.slug, selectedTrip) : undefined

  useEffect(() => {
    const selected = new URLSearchParams(location.search).get('country')
    const frame = requestAnimationFrame(() => {
      const saved = savedSearch()
      if (saved && (!selected || selected === saved.slug)) {
        setSpecies(saved.species)
        setDepart(saved.depart)
        setTrip(saved.trip)
      }
      const slug = selected || saved?.slug
      if (slug && COUNTRIES.some(c => c.slug === slug)) setQuery(countryKo(slug))
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  function remember() {
    try {
      if (choice) sessionStorage.setItem('demo-search', JSON.stringify(choice))
      else sessionStorage.removeItem('demo-search')
    } catch { /* private browsing */ }
  }
  function search(value: string) {
    setQuery(value)
    if (!value) {
      try { sessionStorage.removeItem('demo-search') } catch { /* 저장소 차단 */ }
    }
    if (value.includes('고양이') && !value.includes('강아지')) setSpecies('cat')
    if (value.includes('강아지') && !value.includes('고양이')) setSpecies('dog')
  }

  return (
    <div className="pg pg-lab pg-labx pg-demo" onClickCapture={e => { if ((e.target as HTMLElement).closest('a')) remember() }}>

      <section className="lhero">
        <div className="container">
          <link rel="preload" as="image" href="/img/hero-card.jpg" media="(min-width: 960px)" fetchPriority="high" />
          <div className="dhero">
            <div className="dhero-copy">
              <span className="eyebrow">{CLINIC.name}가 운영하는 검역 준비 서비스</span>
              <h1>어디로 떠나시나요?</h1>
              <p className="lead">나라별 준비 방법을 확인하세요. 주요 여행지는 예상 기간과 비용도 알려드려요.</p>

              <div className="qbox">
                <label className="qsearch">
                  <i className="ti ti-search" />
                  <input
                    type="search"
                    placeholder="나라 또는 궁금한 점 (일본 항체검사)"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    aria-label="나라 또는 궁금한 점 검색"
                  />
                  {query && (
                    <button className="qclear" onClick={() => search('')} aria-label="지우기">
                      <i className="ti ti-x" />
                    </button>
                  )}
                </label>
                <div className="qopts">
                  <div className="seg" role="group" aria-label="반려동물 종류">
                    <button aria-pressed={species === 'dog'} className={species === 'dog' ? 'on' : ''} onClick={() => setSpecies('dog')}>강아지</button>
                    <button aria-pressed={species === 'cat'} className={species === 'cat' ? 'on' : ''} onClick={() => setSpecies('cat')}>고양이</button>
                  </div>
                  <div className="seg trip" role="group" aria-label="여행 유형">
                    <button
                      type="button"
                      disabled={fact?.oneWayOnly}
                      aria-pressed={selectedTrip === 'round'}
                      className={selectedTrip === 'round' ? 'on' : ''}
                      onClick={() => setTrip('round')}
                    >왕복</button>
                    <button
                      type="button"
                      aria-pressed={selectedTrip === 'one_way'}
                      className={selectedTrip === 'one_way' ? 'on' : ''}
                      onClick={() => setTrip('one_way')}
                    >편도</button>
                  </div>
                  <label className="qdate">
                    <span>출국 예정일</span>
                    <input
                      ref={dateInput}
                      type="date"
                      value={depart}
                      min={todayIso}
                      onChange={(e) => setDepart(e.target.value)}
                    />
                  </label>
                </div>
              </div>

              <div className="popular">
                {POPULAR.map((s) => (
                  <button
                    key={s}
                    className={fact?.slug === s ? 'on' : undefined}
                    onClick={() => setQuery(countryKo(s))}
                  >
                    {countryKo(s)}
                  </button>
                ))}
              </div>
            </div>
            <div className="dhero-photo" role="img" aria-label="반려견과 함께 떠나는 여행" />
          </div>

          {fact && (
            <div className="answer danswer">
              <div className="dans-info">
                <div className="ans-h">
                  <div>
                    <div className="ans-t">
                      {fact.ko} · {species === 'dog' ? '강아지' : '고양이'}
                      {fact.oneWayOnly && <span className="tag">편도 이주형</span>}
                    </div>
                    {fact.minDays !== null ? <div className="ans-s">
                      {schedule.left !== null && !changeDate && `출국까지 ${schedule.left}일 · `}
                      처음부터 최소 {fact.minDays}일
                    </div> : period && <div className="ans-s">올케어 예상 준비 기간 {period}</div>}
                  </div>
                  <Link className="ans-link" href={guideHref(fact.slug)}>
                    총정리 <i className="ti ti-chevron-right" />
                  </Link>
                </div>
                <ScheduleAnswer schedule={schedule} slug={fact.slug} pickDate={pickDate} />
                {schedule.start !== null && !changeDate &&
                  <p className="schedule-basis">출국일과 입국일이 같은 날이라고 보고 계산했어요.</p>}
                {!changeDate && <Link className="btn-main mobile-start" href={start}>{startLabel} →</Link>}
                {steps?.length ? (
                  <div className="prep">
                    <h3>출국 준비 <span>{steps.length}단계</span></h3>
                    <ol className="prep-list">
                      {steps.map((s, i) => (
                        <li key={s.title}>
                          <span className="prep-number" aria-hidden>{i + 1}</span>
                          <span>{s.title}</span>
                          {s.when && <small>{s.when}</small>}
                        </li>
                      ))}
                    </ol>
                    <Link className="prep-more" href={guideHref(fact.slug) + '#gsteps-title'}>
                      검역을 포함한 전체 절차 보기 →
                    </Link>
                  </div>
                ) : (
                  <dl className="facts">
                    {fact.rows.map((r) => (
                      <div key={r.label}>
                        <dt>{r.label}</dt>
                        <dd>{r.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}

              </div>

              {/* 두 갈래 — 같은 답을 본 사람이 여기서 '직접'과 '맡기기' 중에 고른다. */}
              <div className="paths">
                <div className="path">
                  <div className="path-t">{short ? '이미 접종이나 검사를 마쳤나요?' : '직접 준비하기'}</div>
                  <p className="path-s">{short ? '로그인 후 기록을 입력하면 내 일정에 맞춰 다시 계산해요.' : '무료 · 설치 없이 웹에서 바로 시작해요'}</p>
                  {changeDate ? (
                    <button type="button" className="btn-main" onClick={pickDate}>출국 예정일 다시 선택하기</button>
                  ) : (
                    <Link className="btn-main" href={start}>
                      {startLabel} <i className="ti ti-arrow-right" />
                    </Link>
                  )}
                </div>
                <div className="path path-care">
                  <div className="path-t">{short ? '출국일을 바꾸기 어려우신가요?' : '펫무브에 맡기기'}</div>
                  {price && <dl className="price">
                    <div>
                      <dt>
                        병원에서 전부<small>오프라인 올케어</small>
                      </dt>
                      <dd>{price?.offline ? `약 ${price.offline}만원` : '상담 후 안내'}</dd>
                    </div>
                    <div>
                      <dt>
                        멀리서 어려운 부분만<small>온라인 안심케어</small>
                      </dt>
                      <dd>{price?.online ?? '상담 후 안내'}</dd>
                    </div>
                  </dl>}
                  <p className="path-n">
                    {price ? '정확한 비용은 상담 후 결정돼요' : '준비 방법과 비용을 상담해 보세요.'}
                  </p>
                  <a className="btn-ink" href={CONTACT.kakao} target="_blank" rel="noopener">
                    <i className="ti ti-message-circle" /> {short ? '출국 일정 상담하기' : '상담하기'}
                  </a>
                </div>
              </div>
            </div>
          )}

          {!fact && plainCountry && (
            <div className="answer plain-pair"><Link className="answer-plain" href={guideHref(plainCountry.slug)}>
              <span>{plainCountry.ko} 입국 준비 총정리{period && <small className="plain-period">올케어 예상 준비 기간 {period}</small>}</span>
              <i className="ti ti-chevron-right" />
            </Link><Link className="btn-main" href={start}>이 나라로 준비 시작</Link></div>
          )}

          {q && hits.length > 0 && (
            <div className="hits">
              <div className="hits-h">관련 글</div>
              {hits.map((h) => (
                <Link key={h.u} prefetch={false} href={demoPath(h.u)}>
                  <span>{h.t}</span>
                  <span className="rtag">{h.g}</span>
                </Link>
              ))}
            </div>
          )}
          {q && !fact && !plainCountry && hits.length === 0 && (
            <p className="nohit">찾는 내용이 없어요. 나라 이름으로 검색해 보세요.</p>
          )}
        </div>
      </section>

      {/* 숫자 줄 — 실제 숫자 세 개만. 숫자가 아닌 칸('수의사 · 직접 준비·감수')은 뺐다(같은 말은
          아래 '운영 병원' 구역에 있다). 라벨에는 그 숫자가 무엇인지 근거를 붙인다. */}
      <div className="ltrust three">
        <div className="container">
          <div><b>5,300+</b><span>누적 출국</span></div>
          <div><b>{YEARS}년+</b><span>검역 경험 · 2006년 개원</span></div>
          <div><b>{COUNTRIES.length}개국</b><span>나라별 준비 가이드</span></div>
        </div>
      </div>

      <section className="lsec" id="service">
        <div className="container">
          <div className="dhead">
            <h2>준비하는 세 가지 방법</h2>
            <p>직접 하다가 어려워지면 언제든 맡길 수 있어요</p>
          </div>
          <div className="ways">
            {WAYS.map((w) => (
              <div className={`way way-${w.key}`} key={w.key}>
                <div className="way-h">
                  <span className="way-i">
                    <i className={`ti ${w.icon}`} />
                  </span>
                  <span className="way-tag">{w.tag}</span>
                  {w.recommended && <span className="way-rec">추천</span>}
                </div>
                <h3>{w.title}</h3>
                <p className="way-d">{w.desc}</p>
                <ul>
                  {w.forWhom.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                {w.key === 'online' && (
                  <p className="way-far">
                    <b>멀어도 괜찮아요</b>
                    접종·검사는 가까운 병원에서 받고, 어려운 신청과 서류 점검은 펫무브에 맡겨요
                  </p>
                )}
                {w.key === 'offline' && (
                  <p className="way-far plain">
                    <b>{CLINIC.name}</b>
                    {CLINIC.address}
                  </p>
                )}
                {/* 버튼 강약 — 색을 채운 버튼은 추천 카드(오프라인 올케어)에만 준다. */}
                {w.key === 'self' ? (
                  <Link className="btn-line" href={start}>
                    웹에서 시작하기 <i className="ti ti-arrow-right" />
                  </Link>
                ) : (
                  <a className={w.key === 'offline' ? 'btn-main' : 'btn-line'} href={CONTACT.kakao} target="_blank" rel="noopener">
                    <i className="ti ti-message-circle" /> {w.key === 'online' ? '온라인 서류 상담' : '방문 준비 상담'}
                  </a>
                )}
              </div>
            ))}
          </div>
          <div className="ways-sub">
            <a href={CONTACT.naverBooking} target="_blank" rel="noopener">
              <span className="nlogo">N</span> 네이버예약
            </a>
            <span className="sep">·</span>
            <a href={`tel:${CONTACT.tel}`}>
              <i className="ti ti-phone" /> {CONTACT.tel}
            </a>
            <span className="sep">·</span>
            <span>{CONTACT.hours}</span>
          </div>
        </div>
      </section>

      <section className="lsec alt" id="clinic">
        <div className="container clinic">
          <div className="clinic-copy">
            <div className="dkick">운영 병원</div>
            <h2>동물병원이 직접 운영해요</h2>
            <p className="clinic-p">
              펫무브는 2006년에 문을 연 {CLINIC.name}가 운영해요. 접종과 검사부터 서류 준비까지 수의사가 직접 챙겨요.
            </p>
            <dl className="clinic-dl">
              <div>
                <dt>주소</dt>
                <dd>{CLINIC.address}</dd>
              </div>
              <div>
                <dt>전화</dt>
                <dd>
                  <a href={`tel:${CONTACT.tel}`}>{CONTACT.tel}</a>
                </dd>
              </div>
              <div>
                <dt>상담</dt>
                <dd>{CONTACT.hours}</dd>
              </div>
            </dl>
            <a className="clinic-map" href={CLINIC.mapHref} target="_blank" rel="noopener">
              병원 위치 보기 <i className="ti ti-chevron-right" />
            </a>
          </div>
          {/* 병원 사진 — 접수대(크게) · 건물 외관 · 벽 간판. 원본은 병원 인테리어 촬영본(2025-11),
              public/img/clinic 의 파일은 잘라서 위치 정보 없이 다시 저장한 것. PC 에선 왼쪽 칸. */}
          <div className="clinic-photos">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="big" src="/img/clinic/reception.webp" alt={`${CLINIC.name} 접수대`} width={1600} height={900} loading="lazy" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/clinic/exterior.webp" alt={`${CLINIC.name} 건물 외관`} width={960} height={700} loading="lazy" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/img/clinic/sign.webp" alt={`병원 안 벽의 ${CLINIC.name} 글자`} width={960} height={720} loading="lazy" />
          </div>
          <div className="clinic-options">
            <h3>수의사가 어떻게 도와주나요?</h3>
            <div className="clinic-steps">
            <div className="clinic-step">
              <i className="ti ti-calendar-plus" aria-hidden="true" />
              <div><b>출국 전 일정을 함께 짜요</b>
                <p>목적지와 출국일, 접종 기록을 보고 필요한 검사와 방문 시기를 안내해요.</p></div>
            </div>
            <div className="clinic-step">
              <i className="ti ti-heart-plus" aria-hidden="true" />
              <div><b>병원 방문부터 서류 준비까지</b>
                <p>진료와 검사 후에는 목적지에 맞춰 증명서와 신청 서류를 준비해요.</p></div>
            </div>
            </div>
            <p>방문이 어렵다면 가까운 병원에서 검사하고 온라인으로 서류 검토만 의뢰할 수 있어요.</p>
            <Link href="/lab/demo/contact/">상담 방법 확인하기 →</Link>
          </div>
        </div>
      </section>

      <section className="lsec">
        <div className="container">
          <div className="sec-head">
            <h2>준비 기간으로 보는 나라</h2>
            <Link href="/lab/demo/guide/">전체 {COUNTRIES.length}개국 <i className="ti ti-chevron-right" /></Link>
          </div>
          <div className="tiers">
            {TIERS.map((t) => (
              <div className={`tier tier-${t}`} key={t}>
                <div className="tier-t">{t === 'mid' ? '3~6개월' : t === 'short' ? '1~2개월 안팎' : TIER_LABEL[t].title}</div>
                <div className="tier-s">{t === 'mid' ? '검사 후 대기 기간을 확인하세요' : TIER_LABEL[t].sub}</div>
                <div className="chips">
                  {TIER_COUNTRIES[t].filter(s => !REVIEW_PERIOD.has(s)).map((s) => (
                    <Link key={s} prefetch={false} href={guideHref(s)}>{countryKo(s)}</Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lsec alt">
        <div className="container">
          {/* 출처 — 실제 카카오톡 후기를 익명화·각색한 것(packages/screens services-view 의 주석과 같은 글).
              어디서 온 글인지, 무엇을 손봤는지를 제목 아래에 밝힌다. */}
          <div className="dhead">
            <h2>펫무브와 함께한 이야기</h2>
            <p>출국한 보호자들이 카카오톡으로 보내 주신 인사예요. 이름은 가리고 글은 조금 다듬었어요</p>
          </div>
          <div className="dreviews">
            {REVIEWS.map((r) => (
              <div className="drev" key={r.initial}>
                <p>{r.text}</p>
                <div className="drev-h">
                  <span className="drev-a">{r.initial}</span>
                  <div>
                    <div className="drev-n">{r.name}</div>
                    <div className="drev-m">{r.meta}</div>
                  </div>
                  <span className="drev-src"><i className="ti ti-message-circle" /> 카카오톡</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lsec">
        <div className="container two">
          <div id="news">
            <div className="sec-head">
              <h2>규정 변경 소식</h2>
            </div>
            <div className="news">
              {RULE_NEWS.slice(0,4).map((n) => (
                <a key={n.href} href={demoPath(n.href)}>
                  <span className="when">{n.when}</span>
                  <span className="what"><b>{n.country}</b> {n.title}</span>
                  <i className="ti ti-chevron-right" />
                </a>
              ))}
            </div>
          </div>
          <div>
            <div className="sec-head">
              <h2>주제별 가이드</h2>
            </div>
            <div className="topics">
              {OTHER_GROUPS.map((g) => (
                <div key={g.label}>
                  <div className="topic-t">{g.label}</div>
                  {g.items.map((p) => (
                    <Link key={p.slug} prefetch={false} href={demoPath(postPath(p))}>{p.title}</Link>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="final" id="start">
        <div className="container">
          {/* 상담 우선 — 채운 버튼은 상담, 직접 시작은 테두리 버튼(이전엔 반대였다). */}
          <h2>검역 준비, 펫무브에 먼저 물어보세요</h2>
          <p>카카오톡으로 편하게 상담하세요. 혼자 준비하고 싶다면 웹에서 무료로 시작할 수 있어요</p>
          <div className="store-row">
            <a className="store start" href={CONTACT.kakao} target="_blank" rel="noopener">
              <i className="ti ti-message-circle" style={{ fontSize: 17 }} />
              카카오톡 상담하기
            </a>
            <Link className="store ghost dfinal-care" href={start}>
              웹에서 직접 시작하기
              <i className="ti ti-arrow-right" style={{ fontSize: 16 }} />
            </Link>
          </div>
          <AppLink className="dfinal-app" fallbackHref="/download/">
            <i className="ti ti-download" />
            일정 알림은 앱으로 · 앱 받기
          </AppLink>
        </div>
        <svg className="clouds" viewBox="-6 92 208 68" aria-hidden>
          <g transform="translate(0,26)">
            <circle cx="46" cy="168" r="52" fill="#fff" />
            <circle cx="72" cy="120" r="48" fill="#fff" />
            <circle cx="112" cy="148" r="34" fill="#fff" />
            <circle cx="146" cy="138" r="38" fill="#fff" />
            <circle cx="178" cy="154" r="24" fill="#fff" />
          </g>
        </svg>
      </div>

      <LabFooter home={HOME} my={DEMO_MY_URL} />
    </div>
  )
}
