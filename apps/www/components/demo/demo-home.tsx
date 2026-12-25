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
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { LabFooter } from '@/components/lab/lab-chrome'
import { AppLink } from '@/components/app-link'
import { DEMO_MY_URL } from '@/lib/lab-links'
import { findFact, verdict, useToday } from '@/lib/lab-quick-answer'
import { COUNTRIES, OTHER_GROUPS, REVIEWS, CONTACT, buildSearchIndex, postPath } from '@/lib/site-data'
import {
  TIER_LABEL,
  TIER_COUNTRIES,
  POPULAR,
  RULE_NEWS,
  type Species,
  type PrepTier,
} from '@/lib/lab-home-data'
import { CARE_PRICE, WAYS, CLINIC } from '@/lib/demo-data'

const HOME = '/lab/demo/'
const YEARS = new Date().getFullYear() - 2006
const TIERS: PrepTier[] = ['long', 'mid', 'short']

const countryKo = (slug: string) => COUNTRIES.find((c) => c.slug === slug)?.ko ?? slug
const guideHref = (slug: string) => `/docs/${slug}-pet-travel-guide/`

export function DemoHome() {
  const [query, setQuery] = useState('')
  const [species, setSpecies] = useState<Species>('dog')
  const [depart, setDepart] = useState('')
  const { today, iso: todayIso } = useToday()
  const index = useMemo(() => buildSearchIndex(), [])

  const q = query.trim().toLowerCase()
  const fact = findFact(q)
  const plainCountry = !fact && q ? COUNTRIES.find((c) => c.ko.startsWith(q) || q.includes(c.ko)) : undefined
  const hits = q
    ? index
        .filter((p) => {
          const hay = `${p.t} ${p.g}`.toLowerCase()
          return q.split(/\s+/).every((w) => hay.includes(w)) || (fact && p.g === fact.ko)
        })
        .slice(0, 6)
    : []
  const v = fact ? verdict(fact, depart, today) : null
  const price = fact ? CARE_PRICE[fact.slug] : undefined

  return (
    <div className="pg pg-lab pg-labx pg-demo">

      <section className="lhero">
        <div className="container">
          <div className="dhero">
            <div className="dhero-copy">
              <span className="eyebrow">{CLINIC.name}가 운영하는 검역 준비 서비스</span>
              <h1>어디로 떠나시나요?</h1>
              <p className="lead">나라를 고르면 필요한 준비와 기간, 맡겼을 때 비용까지 바로 알려드려요</p>

              <div className="qbox">
                <label className="qsearch">
                  <i className="ti ti-search" />
                  <input
                    type="search"
                    placeholder="나라 또는 궁금한 점 (일본 항체검사)"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="나라 또는 궁금한 점 검색"
                  />
                  {query && (
                    <button className="qclear" onClick={() => setQuery('')} aria-label="지우기">
                      <i className="ti ti-x" />
                    </button>
                  )}
                </label>
                <div className="qopts">
                  <div className="seg" role="group" aria-label="반려동물 종류">
                    <button className={species === 'dog' ? 'on' : ''} onClick={() => setSpecies('dog')}>강아지</button>
                    <button className={species === 'cat' ? 'on' : ''} onClick={() => setSpecies('cat')}>고양이</button>
                  </div>
                  <label className="qdate">
                    <span>출국 예정일</span>
                    <input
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
                    <div className="ans-s">처음부터 준비하면 최소 {fact.prepLabel}</div>
                  </div>
                  <a className="ans-link" href={guideHref(fact.slug)}>
                    총정리 <i className="ti ti-chevron-right" />
                  </a>
                </div>
                <dl className="facts">
                  {fact.rows
                    .filter((r) => !r.species || r.species === species)
                    .map((r) => (
                      <div key={r.label}>
                        <dt>{r.label}</dt>
                        <dd>{r.value}</dd>
                      </div>
                    ))}
                </dl>
                {v ? (
                  <div className={`verdict ${v.tone}`}>
                    <i className="ti ti-calendar-plus" />
                    <div>
                      <b>{v.title}</b>
                      <span>{v.sub}</span>
                    </div>
                  </div>
                ) : (
                  <p className="ans-hint">
                    <i className="ti ti-calendar-plus" /> 출국 예정일을 넣으면 일정이 되는지 알려드려요
                  </p>
                )}
              </div>

              {/* 두 갈래 — 같은 답을 본 사람이 여기서 '직접'과 '맡기기' 중에 고른다. */}
              <div className="paths">
                <div className="path">
                  <div className="path-t">직접 준비하기</div>
                  <p className="path-s">무료 · 설치 없이 웹에서 바로 시작해요</p>
                  <Link className="btn-main" href={DEMO_MY_URL}>
                    이 일정으로 준비 시작 <i className="ti ti-arrow-right" />
                  </Link>
                </div>
                <div className="path path-care">
                  <div className="path-t">펫무브에 맡기기</div>
                  <dl className="price">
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
                  </dl>
                  <p className="path-n">
                    {price?.offlineNote ? `${price.offlineNote} · ` : ''}정확한 비용은 상담 후 결정돼요
                  </p>
                  <a className="btn-ink" href={CONTACT.kakao} target="_blank" rel="noopener">
                    <i className="ti ti-message-circle" /> 상담하기
                  </a>
                </div>
              </div>
            </div>
          )}

          {!fact && plainCountry && (
            <a className="answer answer-plain" href={guideHref(plainCountry.slug)}>
              <span>{plainCountry.ko} 입국 준비 총정리</span>
              <i className="ti ti-chevron-right" />
            </a>
          )}

          {q && hits.length > 0 && (
            <div className="hits">
              <div className="hits-h">관련 글</div>
              {hits.map((h) => (
                <a key={h.u} href={h.u}>
                  <span>{h.t}</span>
                  <span className="rtag">{h.g}</span>
                </a>
              ))}
            </div>
          )}
          {q && !fact && !plainCountry && hits.length === 0 && (
            <p className="nohit">찾는 내용이 없어요. 나라 이름으로 검색해 보세요.</p>
          )}
        </div>
      </section>

      <div className="ltrust">
        <div className="container">
          <div><b>5,300+</b><span>누적 출국</span></div>
          <div><b>{YEARS}년+</b><span>검역 경험</span></div>
          <div><b>{COUNTRIES.length}개국</b><span>나라별 가이드</span></div>
          <div><b>수의사</b><span>직접 준비 · 감수</span></div>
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
                {w.key === 'self' ? (
                  <Link className="btn-main" href={DEMO_MY_URL}>
                    웹에서 시작하기 <i className="ti ti-arrow-right" />
                  </Link>
                ) : (
                  <a className="btn-line" href={CONTACT.kakao} target="_blank" rel="noopener">
                    <i className="ti ti-message-circle" /> 상담하기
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
          <div>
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
          <div className="clinic-ph">
            <div className="ph">
              <b>병원 사진 자리</b>
              <span>시안 · 사진을 받으면 넣어요</span>
            </div>
            <div className="ph">
              <b>수의사 소개 자리</b>
              <span>시안 · 이름 · 사진 · 한 줄 소개</span>
            </div>
          </div>
        </div>
      </section>

      <section className="lsec">
        <div className="container">
          <div className="sec-head">
            <h2>준비 기간으로 보는 나라</h2>
            <a href="/guide/">전체 {COUNTRIES.length}개국 <i className="ti ti-chevron-right" /></a>
          </div>
          <div className="tiers">
            {TIERS.map((t) => (
              <div className={`tier tier-${t}`} key={t}>
                <div className="tier-t">{TIER_LABEL[t].title}</div>
                <div className="tier-s">{TIER_LABEL[t].sub}</div>
                <div className="chips">
                  {TIER_COUNTRIES[t].map((s) => (
                    <a key={s} href={guideHref(s)}>{countryKo(s)}</a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lsec alt">
        <div className="container">
          <div className="sec-head">
            <h2>펫무브와 함께한 이야기</h2>
          </div>
          <div className="dreviews">
            {REVIEWS.map((r) => (
              <div className="drev" key={r.initial}>
                <div className="drev-h">
                  <span className="drev-a">{r.initial}</span>
                  <div>
                    <div className="drev-n">{r.name}</div>
                    <div className="drev-m">{r.meta}</div>
                  </div>
                </div>
                <p>{r.text}</p>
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
              {RULE_NEWS.map((n) => (
                <a key={n.href} href={n.href}>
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
                    <a key={p.slug} href={postPath(p)}>{p.title}</a>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="final" id="start">
        <div className="container">
          <h2>출국일부터 확인해 보세요</h2>
          <p>설치 없이 웹에서 무료로 시작하고, 어려우면 맡기세요</p>
          <div className="store-row">
            <Link className="store start" href={DEMO_MY_URL}>
              웹에서 시작하기
              <i className="ti ti-arrow-right" style={{ fontSize: 17 }} />
            </Link>
            <a className="store ghost dfinal-care" href={CONTACT.kakao} target="_blank" rel="noopener">
              <i className="ti ti-message-circle" style={{ fontSize: 16 }} />
              상담하기
            </a>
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
