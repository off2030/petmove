'use client'

// 개편 데모 홈(/lab/demo/) — 비공개.
//
// 검색 결과에서 준비 단계와 비용을 확인하고, 맡기기 영역에서 병원 방문과 온라인 지원을 비교한다.
// 상단 줄은 데모 공통 틀(demo-shell.tsx)이 그린다 — 홈과 내 여정이 같은 한 줄을 쓴다.
// 푸터는 다른 시안과 같은 lab-chrome.
// 화면에 '데모' 표시는 두지 않는다 — 공개 헤더의 운영자 전용 '데모' 메뉴로 들어오고,
// 여기서 보이는 그대로가 앞으로 쓸 홈이어야 한다.
import { useState, useEffect, useMemo, useRef } from 'react'
import Link from 'next/link'
import { LabFooter } from '@/components/lab/lab-chrome'
import { destinationLabel, destinationSearch, savedSearch } from '@/lib/demo-plan'
import { demoSchedule, formatDay, belowEstimate } from '@/lib/demo-schedule'
import type { demoFacts } from '@/lib/demo-facts'
import { DEMO_MY_URL } from '@/lib/lab-links'
import { useToday } from '@/lib/lab-quick-answer'
import { COUNTRIES, REVIEWS, CONTACT } from '@/lib/site-data'
import type { Species } from '@/lib/lab-home-data'
import { carePrice, demoPeriod, CLINIC } from '@/lib/demo-data'

const HOME = '/lab/demo/'
const YEARS = new Date().getFullYear() - 2006
const guideHref = (slug: string) => `/lab/demo/docs/${slug}-pet-travel-guide/`
const estimatedPeriod = (period: string) => '약 ' + period.replace(/^(최소|약)\s*/, '')

// 펫무브 고객 사진만 쓴다. 첫 장이 크게 놓이고, 같은 아이의 사진 두 장은 떨어뜨려 둔다.
const PETS = [
  { photo: 'ringo', alt: '푸른 바다와 해안 절벽 앞에서 웃는 강아지', position: '66% center' },
  { photo: 'gunyu', alt: '병원 창가에 앉아 있는 강아지', position: 'center 12%' },
  { photo: 'jiman-city', alt: '해외 거리에 앉아 활짝 웃는 강아지', position: 'center 14%' },
  { photo: 'jiman-lake', alt: '산이 보이는 호수에서 배를 탄 강아지', position: 'center 38%' },
  { photo: 'bomi', alt: '잔디밭에서 눈을 감고 웃는 강아지', position: 'center 24%' },
  { photo: 'poodle', alt: '혀를 내밀고 앉아 있는 회색 푸들', position: 'center 45%' },
]

// 공개 홈과 공유하는 후기 원문에서 데모에 보여 줄 문장만 고른다.
const permitExcerpt = '수입허가서 발급이랑 접종 스케줄 짜는 건 저 혼자선 도저히 엄두가 안 났었는데, 덕분에 마음이 든든했습니다.'
const demoReviews = REVIEWS.map(review => {
  const text = review.text.replace('안났었는데', '안 났었는데')
  return text.includes(permitExcerpt) ? { ...review, text, excerpt: permitExcerpt } : review
})

function PetCollage() {
  return (
    <div id="pets">
      <div className="sec-head"><h2>펫무브와 함께한 아이들</h2></div>
      <div className="pet-collage">
        {PETS.map(pet => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={pet.photo} src={`/lab/demo/photos/${pet.photo}/`} alt={pet.alt} loading="lazy"
            style={{ objectPosition: pet.position }} />
        ))}
      </div>
    </div>
  )
}

function GuideLink({ slug, ko }: { slug: string; ko: string }) {
  return (
    <Link className="prep-more" href={guideHref(slug) + '#gsteps-title'}
      aria-label={ko + ' 입국 준비 자세히 보기'}>
      자세히 보기 <i className="ti ti-chevron-right" aria-hidden="true" />
    </Link>
  )
}

function ResultHeading({ country, species, oneWayOnly, minDays, period, left }: {
  country: string
  species: Species
  oneWayOnly?: boolean
  minDays?: number | null
  period?: string
  left: number | null
}) {
  // 안내용 범위와 검증된 최소 일수를 구분한다. 공유 비용표의 문구는 바꾸지 않는다.
  const duration = minDays != null ? `최소 ${minDays}일`
    : period ? estimatedPeriod(period) : '상담 후 안내'
  const countdown = left !== null && left >= 0 ? `출국까지 ${left}일` : null
  return (
    <div className="result-heading">
      <div className="ans-t">
        <span>{country} · {species === 'dog' ? '강아지' : '고양이'}</span>
        {oneWayOnly && <span className="tag">편도 이주형</span>}
      </div>
      {(duration || countdown) && (
        <span className="prep-period" role="status">
          {duration && <span>준비 기간 <strong>{duration}</strong></span>}
          {countdown && <span>{countdown}</span>}
        </span>
      )}
    </div>
  )
}

function ScheduleAnswer({ schedule, pickDate }: {
  schedule: ReturnType<typeof demoSchedule>
  pickDate: () => void
}) {
  const { status, earliest, start, gap } = schedule
  if (status === 'past' || status === 'invalid') return (
    <div className="verdict bad" role="status">
      <div>
        <b>{status === 'past' ? '이미 지난 날짜예요' : '출국일을 확인해 주세요'}</b>
        <button type="button" className="date-action" onClick={pickDate}>출국 예정일 다시 선택하기</button>
      </div>
    </div>
  )
  if (start === null || earliest === null) return null

  const tone = status === 'enough' ? 'ok' : 'warn'
  return (
    <div className={`verdict schedule ${tone}`} role="status">
      <div>
        {gap !== null && gap < 0 ? <>
          <b>처음부터 준비하면 {-gap}일이 더 필요해요</b>
          <span>가장 빠른 예상 입국일은 <strong>{formatDay(earliest)}</strong>입니다.</span>
        </> : status === 'today' ? <>
          <b>처음부터 준비하려면 오늘 시작해야 해요</b>
          <span>출국까지 남은 날이 최소 준비 기간과 같아요. 첫 단계부터 바로 확인하세요.</span>
        </> : <>
          <b>지금 시작하면 최소 준비 기간을 채울 수 있어요</b>
          <span>늦어도 <strong>{formatDay(start)}</strong>까지 준비를 시작하세요.</span>
        </>}
      </div>
    </div>
  )
}

export function DemoHome({ facts }: { facts: ReturnType<typeof demoFacts> }) {
  const [showClinic, setShowClinic] = useState(false)
  const [query, setQuery] = useState('')
  const [species, setSpecies] = useState<Species>('dog')
  const [depart, setDepart] = useState('')
  const searchBox = useRef<HTMLDivElement>(null)
  const resultCard = useRef<HTMLDivElement>(null)
  const { iso: todayIso } = useToday()
  const dateInput = useRef<HTMLInputElement>(null)
  function pickDate() {
    const input = dateInput.current
    if (!input) return
    input.focus()
    try { input.showPicker?.() } catch { /* 달력 열기를 지원하지 않아도 직접 입력할 수 있다. */ }
  }
  const [trip, setTrip] = useState<'one_way' | 'round'>('round')
  const [selectedSlug, setSelectedSlug] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const destinations = useMemo(() => destinationSearch(facts), [facts])
  const fact = destinations.bySlug(selectedSlug)
  const { suggestions, isUS, isEurope, isEU, exact } = destinations.lookup(query)
  const expanded = open && suggestions.length > 0
  useEffect(() => {
    if (!expanded || !list.current) return
    if (active < 0) list.current.scrollTop = 0
    else list.current.children[active]?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [active, expanded, query])
  // 편도 전용 여행지에서만 선택을 제한하고, 다른 나라로 옮기면 사용자가 고른 값을 유지한다.
  const selectedTrip: typeof trip = fact?.oneWayOnly ? 'one_way' : trip
  const period = fact && demoPeriod(fact.pricingKey, selectedTrip)
  const steps = fact?.steps[species].filter(s => !s.roundOnly || selectedTrip === 'round') ?? []
  const schedule = demoSchedule(todayIso, depart, fact?.minDays ?? null)
  const changeDate = schedule.status === 'past' || schedule.status === 'invalid'
  const estimateWarning = belowEstimate(schedule, period)
  const short = schedule.status === 'short' || estimateWarning
  const choice = fact && {slug: fact.slug, species, depart: changeDate ? '' : depart, trip: selectedTrip}
  const price = fact?.showPrice ? carePrice(fact.pricingKey, selectedTrip) : undefined

  useEffect(() => {
    const selected = new URLSearchParams(location.search).get('country')
    const frame = requestAnimationFrame(() => {
      const saved = savedSearch()
      const slug = selected || saved?.slug
      if (!slug) return
      const destination = destinations.bySlug(slug)
      if (!destination) {
        if (selected === 'eu') {
          setQuery('유럽')
          input.current?.focus()
        }
        return
      }
      if (saved && (!selected || selected === saved.slug)) {
        setSpecies(saved.species)
        setDepart(saved.depart)
        setTrip(saved.trip)
      }
      setSelectedSlug(destination.slug)
      setQuery(destinationLabel(destination))
    })
    return () => cancelAnimationFrame(frame)
  }, [destinations])
  function remember() {
    try {
      if (choice) sessionStorage.setItem('demo-search', JSON.stringify(choice))
      else sessionStorage.removeItem('demo-search')
    } catch { /* private browsing */ }
  }
  function revealResult() {
    requestAnimationFrame(() => {
      // 재검색을 시작했다면 이전 선택의 화면 이동을 취소한다.
      if (!resultCard.current || input.current === document.activeElement) return
      // PC에서는 결과가 화면에 거의 안 보일 때만 내려간다.
      if (!window.matchMedia('(max-width: 760px)').matches) {
        const card = resultCard.current.getBoundingClientRect()
        if (window.innerHeight - card.top >= Math.min(card.height, 240)) return
      }
      searchBox.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
  }
  function search(value: string) {
    setQuery(value)
    setSelectedSlug('')
    setActive(-1)
    setOpen(true)
    try { sessionStorage.removeItem('demo-search') } catch { /* 저장소 차단 */ }
  }
  function selectDestination(destination: (typeof facts)[number]) {
    setSelectedSlug(destination.slug)
    setQuery(destinationLabel(destination))
    setActive(-1)
    setOpen(false)
    input.current?.blur()
    revealResult()
  }

  return (
    <div className="pg pg-lab pg-labx pg-demo" onClickCapture={e => { if ((e.target as HTMLElement).closest('a')) remember() }}>

      <section className="lhero">
        <div className="container">
          <link rel="preload" as="image" href="/img/demo-airport.webp" fetchPriority="high" />
          <div className="dhero">
            <div className="dhero-copy" onBlur={e => {
              // 목록을 접을 때 아래 버튼이 이동하므로 같은 폼 안에서는 클릭을 먼저 처리한다.
              if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
            }}>
              <span className="eyebrow">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22c-4-2-8-5-8-11V5l8-3 8 3v6c0 6-4 9-8 11Z" />
                  <path d="m8.5 11.5 2.5 2.5 4.8-5" />
                </svg>
                수의사가 직접 운영하는 반려동물 해외여행 서비스
              </span>
              <h1>함께, 어디로 떠나시나요?</h1>
              <p className="lead">목적지를 선택하면 필요한 접종과 검사,<br />준비 절차와 예상 비용을 알려드려요.</p>
              <div className="dhero-photo" role="img" aria-label="공항에서 보호자와 함께 출국을 기다리는 반려견" />

              <div className="qbox" ref={searchBox}>
                <div className="destination-picker">
                  <div className="qsearch">
                    <i className="ti ti-search" aria-hidden="true" />
                    <input
                      ref={input}
                      type="search"
                      role="combobox"
                      autoComplete="off"
                      aria-label="목적지 검색"
                      aria-autocomplete="list"
                      aria-expanded={expanded}
                      aria-controls={expanded ? 'destination-list' : undefined}
                      aria-activedescendant={expanded && active >= 0 ? 'dest-' + suggestions[active]?.slug : undefined}
                      placeholder="목적지 검색"
                      value={query}
                      enterKeyHint="search"
                      onFocus={e => {
                        setOpen(true)
                        setActive(-1)
                        if (fact) e.currentTarget.select()
                      }}
                      onClick={e => {
                        setOpen(true)
                        if (fact) e.currentTarget.select()
                      }}
                      onKeyDown={e => {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return
                        if (e.key === 'Escape' && open) {
                          e.preventDefault()
                          setOpen(false)
                          setActive(-1)
                        } else if (suggestions.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                          e.preventDefault()
                          setOpen(true)
                          const last = suggestions.length - 1
                          setActive(e.key === 'ArrowDown' ? (!open || active >= last ? 0 : active + 1)
                            : (!open || active <= 0 ? last : active - 1))
                        } else if (e.key === 'Enter') {
                          e.preventDefault()
                          const target = expanded && active >= 0 ? suggestions[active]
                            : exact ? suggestions[0] : undefined
                          if (target) selectDestination(target)
                          else setOpen(true)
                        }
                      }}
                      onChange={e => search(e.target.value)}
                    />
                    {query && (
                      <button type="button" className="qclear" onClick={() => {
                        search('')
                        input.current?.focus()
                      }} aria-label="지우기">
                        <i className="ti ti-x" />
                      </button>
                    )}
                  </div>
                  {expanded && (
                    <div className={isUS ? 'destination-menu us-options' : 'destination-menu'}>
                      {isUS && <p>미국 내 도착 지역을 선택해 주세요.</p>}
                      {(isEurope || isEU) && <p>{isEU ? '유럽연합(EU)' : '유럽'} {suggestions.length}개국 중 도착할 나라를 선택해 주세요.</p>}
                      <div role="listbox" id="destination-list" aria-label="등록된 목적지" ref={list}>
                        {suggestions.map((country, i) => (
                          <button type="button" role="option" tabIndex={-1} key={country.slug}
                            id={'dest-' + country.slug} aria-selected={i === active}
                            onMouseDown={e => e.preventDefault()} onClick={() => selectDestination(country)}>
                            {destinationLabel(country)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {query.trim() && !suggestions.length && (
                    <p className="nohit" role="status">목록에 없는 목적지예요. 나라나 지역 이름으로 검색해 주세요.</p>
                  )}
                </div>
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
                    <span>출국 예정일 (선택)</span>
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

              <div className="popular" role="group" aria-label="추천 목적지">
                {destinations.popular.map(item => {
                  if ('destination' in item) {
                    return (
                      <button type="button" key={item.ko} className={fact === item.destination ? 'on' : undefined}
                        onClick={() => selectDestination(item.destination)}>
                        {item.ko}
                      </button>
                    )
                  }
                  const showing = expanded && suggestions === item.members
                  return (
                    <button type="button" key={item.ko}
                      aria-haspopup="listbox" aria-expanded={showing}
                      aria-controls={showing ? 'destination-list' : undefined}
                      className={showing || (fact && item.members.includes(fact)) ? 'on' : undefined}
                      onClick={() => {
                        if (showing) {
                          setOpen(false)
                          return
                        }
                        search(item.ko)
                        input.current?.focus({ preventScroll: true })
                        requestAnimationFrame(() => {
                          if (document.activeElement !== input.current) return
                          input.current?.select()
                          if (list.current && list.current.getBoundingClientRect().bottom > window.innerHeight) {
                            searchBox.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
                          }
                        })
                      }}>
                      {item.ko}
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                        <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {fact && (
            <div className="answer danswer" ref={resultCard}>
              <div className="dans-info">
                <ResultHeading country={destinationLabel(fact)} species={species} oneWayOnly={fact.oneWayOnly}
                  minDays={fact.minDays} period={period} left={schedule.left} />
                {fact.slug === 'usa' && !period && (
                  <p className="period-note">미국 내 도착하는 주와 한국 귀국 여부에 따라 필요한 서류와 준비 기간이 달라져요.</p>
                )}
                {fact.slug === 'hawaii' && !period && (
                  <p className="period-note">광견병 접종 이력과 항체검사 시점에 따라 준비 기간이 달라져요. 접종 기록이 있다면 상담할 때 알려주세요.</p>
                )}
                <ScheduleAnswer schedule={schedule} pickDate={pickDate} />
                {estimateWarning && (
                  <div className="verdict schedule warn" role="status">
                    <div>
                      <b>예상 준비 기간보다 시간이 부족해요</b>
                      <span>지금까지 마친 접종과 검사를 바탕으로 일정을 확인해 보세요.</span>
                    </div>
                  </div>
                )}
                {schedule.start !== null && !changeDate &&
                  <p className="schedule-basis">출국일과 입국일이 같은 날이라고 보고 계산했어요.</p>}
              </div>

              <div className="path-care">
                <div className="path-t">{price ? '서비스별 예상 비용' : '출국 준비 상담'}</div>
                {price && <dl className="price">
                  <div>
                    <dt>
                      접종·검사부터 서류까지<small>오프라인 올케어</small>
                    </dt>
                    <dd>{price?.offline ? `약 ${price.offline}만원` : '상담 후 안내'}</dd>
                  </div>
                  <div>
                    <dt>
                      신고·신청과 서류 점검<small>온라인 안심케어</small>
                    </dt>
                    <dd>{price?.online ?? '상담 후 안내'}</dd>
                  </div>
                </dl>}
                <p className="path-n">
                  {price ? '정확한 비용은 상담 후 결정돼요' : '준비 방법과 비용을 상담해 보세요.'}
                </p>
                <a className="btn-main" href={CONTACT.kakao} target="_blank" rel="noopener">
                  <i className="ti ti-message-circle" aria-hidden="true" /> {short ? '카카오톡으로 출국 일정 상담하기' : '카카오톡으로 일정·비용 상담하기'}
                </a>
              </div>

              <div className="dans-steps">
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
                </div>
                <GuideLink slug={fact.slug} ko={fact.ko} />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 숫자 줄 — 실제 숫자 세 개만. 숫자가 아닌 칸('수의사 · 직접 준비·감수')은 뺐다(같은 말은
          아래 '운영 병원' 구역에 있다). 라벨에는 그 숫자가 무엇인지 근거를 붙인다. */}
      <div className="ltrust three">
        <div className="container">
          <div><b>5,300+</b><span>누적 출국</span></div>
          <div><b>{YEARS}년+</b><span>검역 경험</span></div>
          <div><b>{COUNTRIES.length}개국</b><span>나라별 준비 가이드</span></div>
        </div>
      </div>

      <section className="lsec" id="service" aria-labelledby="service-title">
        <div className="container care">
          <div className="care-intro">
            <h2 id="service-title">맡기는 방법은 <br />두 가지예요</h2>
            <p>목적지와 출국일을 알려주시면 <br />필요한 절차와 비용을 안내해 드려요.</p>
          </div>

          <div className="care-options">
            <div className="care-option">
              <span className="care-icon" aria-hidden="true"><i className="ti ti-heart-plus" /></span>
              <h3>오프라인 올케어</h3>
              <a href={CONTACT.naverBooking} target="_blank" rel="noopener noreferrer">
                네이버 예약 <i className="ti ti-chevron-right" aria-hidden="true" />
              </a>
              <p>서울 관악구 {CLINIC.name}에 방문해 주세요.<br />
                수의사가 접종과 검사부터 검역 서류 준비까지 맡아요.</p>
            </div>
            <div className="care-option">
              <span className="care-icon" aria-hidden="true"><i className="ti ti-device-mobile" /></span>
              <h3>온라인 안심케어</h3>
              <p>접종과 검사는 가까운 동물병원에서 받으세요.<br />
                펫무브가 서류를 점검하고 목적지에 따라 신고와 신청을 도와드려요.</p>
            </div>
          </div>

          <div className="care-contact">
            <a className="btn-main" href={CONTACT.kakao} target="_blank" rel="noopener noreferrer">
              <i className="ti ti-message-circle" aria-hidden="true" /> 카카오톡 상담하기
            </a>
            <div>
              <a href={`tel:${CONTACT.tel}`}><i className="ti ti-phone" aria-hidden="true" /> {CONTACT.tel}</a>
              <span>{CONTACT.hours}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="lsec" id="clinic" aria-labelledby="clinic-title">
        <div className="container clinic">
          <div className="clinic-copy">
            <div className="dkick">{CLINIC.name} · 2006년 개원</div>
            <h2 id="clinic-title">반려동물의 출국 준비,<br />수의사가 직접 챙깁니다</h2>
            <p className="clinic-p">
              먼저 접종 기록과 출국일을 살펴봅니다. 이미 마친 검사와 앞으로 필요한 검사를 구분하고, 목적지에 맞춰 진료 일정과 서류를 함께 준비합니다.
            </p>
            <div className="clinic-bio">
              <strong>이진원 대표원장</strong>
              <span>펫무브 동물검역 컨설턴트</span>
              <p>서울대학교 수의과대학 학사·석사<br />전 서울대학교 수의과대학 동물병원 내과 팀장</p>
              <div className="clinic-links">
                <a href="https://blog.naver.com/elvmc/221335007976" target="_blank" rel="noopener noreferrer">
                  의료진 소개 <i className="ti ti-chevron-right" aria-hidden="true" />
                </a>
                <button type="button" aria-expanded={showClinic} aria-controls="clinic-info" onClick={() => setShowClinic(!showClinic)}>
                  병원 위치 및 상담 안내 <i className={showClinic ? 'ti ti-chevron-up' : 'ti ti-chevron-right'} aria-hidden="true" />
                </button>
              </div>
              <div id="clinic-info" hidden={!showClinic}>
                <p>{CLINIC.address}<br />{CONTACT.hours} · <a href={`tel:${CONTACT.tel}`}>{CONTACT.tel}</a></p>
                <div className="clinic-links">
                  <a href={CLINIC.mapHref} target="_blank" rel="noopener noreferrer">지도 보기 <i className="ti ti-chevron-right" aria-hidden="true" /></a>
                  <Link href="/lab/demo/contact/">상담 방법 보기 <i className="ti ti-chevron-right" aria-hidden="true" /></Link>
                </div>
              </div>
            </div>
          </div>
          {/* /lab 쿠키가 필요한 사진은 이미지 최적화 프록시를 거치지 않는다. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="clinic-lobby" src="/lab/demo/photos/lobby/" alt={`${CLINIC.name} 로비와 접수대`} width={1720} height={775} loading="lazy" />
        </div>
      </section>

      <section className="lsec stories" aria-label="여행 사진과 보호자 후기">
        <div className="container">
          <PetCollage />
          <div className="dreviews">
            <div className="sec-head"><h2>보호자들이 전해온 이야기</h2></div>
            {demoReviews.map(r => (
              <details className="drev" key={r.meta}>
                <summary>
                  <span className="drev-m">{r.meta}</span>
                  <span className="drev-quote">“{r.excerpt}”</span>
                  <i className="ti ti-chevron-right" aria-hidden="true" />
                </summary>
                <p>{r.text}</p>
                <div className="drev-by">{r.name} · 카카오톡</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="consult" id="start" aria-labelledby="consult-title">
        <div className="container">
          <h2 id="consult-title">출국 준비, 어디서부터 시작할까요?</h2>
          <a className="btn-main" href={CONTACT.kakao} target="_blank" rel="noopener noreferrer">
            <i className="ti ti-message-circle" aria-hidden="true" /> 카카오톡 상담하기
          </a>
        </div>
      </section>

      <LabFooter home={HOME} my={DEMO_MY_URL} />
    </div>
  )
}
