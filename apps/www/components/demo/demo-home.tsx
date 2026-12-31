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
import { destinationSearch, savedSearch } from '@/lib/demo-plan'
import { demoSchedule, formatDay, belowEstimate } from '@/lib/demo-schedule'
import type { demoFacts } from '@/lib/demo-facts'
import { DEMO_MY_URL } from '@/lib/lab-links'
import { useToday } from '@/lib/lab-quick-answer'
import { COUNTRIES, REVIEWS, CONTACT } from '@/lib/site-data'
import { RULE_NEWS, type Species } from '@/lib/lab-home-data'
import { carePrice, demoPeriod, CLINIC } from '@/lib/demo-data'

const HOME = '/lab/demo/'
const demoPath = (path: string) => path === '/docs/pet-transport-quote/' ? path : '/lab/demo' + path
const YEARS = new Date().getFullYear() - 2006
const guideHref = (slug: string) => `/lab/demo/docs/${slug}-pet-travel-guide/`
const estimatedPeriod = (period: string) => '약 ' + period.replace(/^(최소|약)\s*/, '')

// 사진 속 동물의 개별 소요 기간과 구분해서 목적지별 예상 기간을 표시한다.
function guideLabel(country: string, slug: string) {
  const period = demoPeriod(slug, 'one_way')
  return period ? `${country} 준비 기간 ${estimatedPeriod(period)}` : `${country} 입국 준비`
}

const PETS = [
  {
    photo: '/lab/demo/photos/ringo/', caption: '링고의 미국 서부 여행',
    guide: '미국 입국 서류 확인하기', href: guideHref('usa'),
    alt: '푸른 바다와 해안 절벽 앞에서 웃는 링고', position: 'center',
  },
  {
    // 고양이 사진은 가이드 표지다. 내원 사례로 소개하지 않는다.
    photo: '/content/images/thumbnail/yerlin-matu-GtwiBmtJvaU-unsplash.jpg', caption: '고양이와 미국에 가려면?',
    guide: '고양이 출국 가이드', href: '/lab/demo/blog/cat-travel-to-usa/',
    alt: '턱을 쓰다듬는 손에 기댄 고양이', position: 'center',
  },
  {
    photo: '/lab/demo/photos/bomi/', caption: '봄이의 유럽 여행',
    guide: guideLabel('EU', 'eu'), href: guideHref('eu'),
    alt: '잔디밭에서 눈을 감고 웃는 봄이', position: 'center 21%',
  },
  {
    photo: '/lab/demo/photos/gunyu/', caption: '구뉴의 중국 출국 전 검역 준비',
    guide: guideLabel('중국', 'china'), href: guideHref('china'),
    alt: '병원 창가에 앉아 있는 구뉴', position: 'center top',
  },
]

function PetGallery() {
  const strip = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  function move(to: number) {
    strip.current?.children[to]?.scrollIntoView({ block: 'nearest', inline: 'start' })
  }
  return (
    <section className="lsec pet-gallery" id="pets" aria-labelledby="pets-title">
      <div className="container">
        <div className="sec-head">
          <h2 id="pets-title">아이들의 여행과 준비 가이드</h2>
          <div className="pet-controls">
            <button type="button" aria-label="이전 사진" disabled={index === 0} onClick={() => move(index - 1)}>
              <i className="ti ti-chevron-right" aria-hidden="true" />
            </button>
            <button type="button" aria-label="다음 사진" disabled={index === PETS.length - 1} onClick={() => move(index + 1)}>
              <i className="ti ti-chevron-right" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div ref={strip} className="pet-grid" onScroll={event => {
          const el = event.currentTarget
          const stride = el.children[1].getBoundingClientRect().left - el.children[0].getBoundingClientRect().left
          if (stride > 0) setIndex(Math.round(el.scrollLeft / stride))
        }}>
          {PETS.map(pet => (
            <figure key={pet.photo}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pet.photo} alt={pet.alt} loading="lazy"
                style={{ objectPosition: pet.position }} />
              <figcaption>
                {pet.caption}
                <Link href={pet.href}>{pet.guide} <i className="ti ti-chevron-right" aria-hidden="true" /></Link>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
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
  const { iso: todayIso } = useToday()
  const dateInput = useRef<HTMLInputElement>(null)
  function pickDate() {
    const input = dateInput.current
    if (!input) return
    input.focus()
    try { input.showPicker?.() } catch { /* 달력 열기를 지원하지 않아도 직접 입력할 수 있다. */ }
  }
  const [trip, setTrip] = useState<'one_way' | 'round'>('round')
  const q = query.trim()
  const destinations = useMemo(() => destinationSearch(facts), [facts])
  const { fact, suggestions, isEurope } = destinations.lookup(q)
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
        if (selected === 'eu') setQuery('유럽')
        return
      }
      if (saved && (!selected || selected === saved.slug)) {
        setSpecies(saved.species)
        setDepart(saved.depart)
        setTrip(saved.trip)
      }
      setQuery(destination.ko)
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
    if (!window.matchMedia('(max-width: 760px)').matches) return
    requestAnimationFrame(() => {
      searchBox.current?.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    })
  }
  function search(value: string) {
    setQuery(value)
    if (destinations.lookup(value).fact) revealResult()
    if (!value) {
      try { sessionStorage.removeItem('demo-search') } catch { /* 저장소 차단 */ }
    }
  }

  return (
    <div className="pg pg-lab pg-labx pg-demo" onClickCapture={e => { if ((e.target as HTMLElement).closest('a')) remember() }}>

      <section className="lhero">
        <div className="container">
          <link rel="preload" as="image" href="/img/demo-airport.webp" fetchPriority="high" />
          <div className="dhero">
            <div className="dhero-copy">
              <span className="eyebrow">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22c-4-2-8-5-8-11V5l8-3 8 3v6c0 6-4 9-8 11Z" />
                  <path d="m8.5 11.5 2.5 2.5 4.8-5" />
                </svg>
                수의사가 직접 운영하는 반려동물 해외여행 서비스
              </span>
              <h1>함께, 어디로 떠나시나요?</h1>
              <p className="lead">목적지를 입력하면 필요한 접종과 검사,<br />준비 절차와 예상 비용을 알려드려요.</p>
              <div className="dhero-photo" role="img" aria-label="공항에서 보호자와 함께 출국을 기다리는 반려견" />

              <div className="qbox" ref={searchBox}>
                <label className="qsearch">
                  <i className="ti ti-search" />
                  <input
                    type="search"
                    placeholder="나라·도시 입력 (예: 일본, 방콕)"
                    value={query}
                    enterKeyHint="search"
                    onKeyDown={e => {
                      if (e.key !== 'Enter' || e.nativeEvent.isComposing || !fact) return
                      e.currentTarget.blur()
                      revealResult()
                    }}
                    onChange={(e) => search(e.target.value)}
                    aria-label="목적지 검색"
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

              {isEurope && <p className="nohit" role="status">도착할 나라를 선택하거나 나라 이름을 입력해 주세요.</p>}
              <div className={isEurope ? 'popular europe' : suggestions.length ? 'popular suggestions' : 'popular'}>
                {(suggestions.length ? suggestions : destinations.popular).map(({ slug, ko }) => (
                  <button
                    key={slug}
                    className={fact?.slug === slug ? 'on' : undefined}
                    onClick={() => search(ko)}
                  >
                    {ko}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {fact && (
            <div className="answer danswer">
              <div className="dans-info">
                <ResultHeading country={fact.ko} species={species} oneWayOnly={fact.oneWayOnly}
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

          {q && !fact && !suggestions.length && (
            <p className="nohit" role="status">
              목적지 목록에 없어요. 다른 나라나 지역 이름을 입력해 주세요.
            </p>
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
            <h2 id="service-title">출국 준비, <br />펫무브와 함께</h2>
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

      <PetGallery />

      <section className="lsec stories" aria-labelledby="reviews-title">
        <div className="container">
          <div className="dhead">
            <h2 id="reviews-title">보호자들이 보내온 후기</h2>
            <p>카카오톡으로 받은 후기에서 이름을 가리고 문장을 조금 다듬었어요.</p>
          </div>
          <div className="dreviews">
            {REVIEWS.map(r => (
              <details className="drev" key={r.meta}>
                <summary>
                  <span className="drev-m">{r.meta}</span>
                  <span className="drev-quote">“{r.excerpt}”</span>
                  <span className="drev-action">
                    <span className="read">후기 전체 보기</span><span className="fold">접기</span>
                    <i className="ti ti-chevron-right" aria-hidden="true" />
                  </span>
                </summary>
                <p>{r.text}</p>
                <div className="drev-by">{r.name} · 카카오톡</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="lsec" id="news" aria-labelledby="news-title">
        <div className="container">
          <div className="sec-head">
            <h2 id="news-title">최신 검역 소식</h2>
            <Link href="/lab/demo/guide/#top">전체 가이드 보기 <i className="ti ti-chevron-right" aria-hidden="true" /></Link>
          </div>
          <div className="news">
            {RULE_NEWS.slice(0, 4).map(n => (
              <a key={n.href} href={demoPath(n.href)}>
                <span className="when">{n.when}</span>
                <span className="what"><b>{n.country}</b> {n.title}</span>
                <i className="ti ti-chevron-right" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      </section>

      <section className="consult" id="start" aria-labelledby="consult-title">
        <div className="container">
          <div>
            <h2 id="consult-title">검역 준비, 펫무브에 물어보세요</h2>
            <p>목적지와 출국 예정일, 지금까지 준비한 내용을 알려주세요.</p>
          </div>
          <a className="btn-main" href={CONTACT.kakao} target="_blank" rel="noopener noreferrer">
            <i className="ti ti-message-circle" aria-hidden="true" /> 카카오톡 상담하기
          </a>
        </div>
      </section>

      <LabFooter home={HOME} my={DEMO_MY_URL} />
    </div>
  )
}
