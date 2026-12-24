// 홈 시안 (가) — 지금 홈(app/page.tsx)의 구조·사진·순서를 그대로 두고, "앱 설치"를 밀던
// 자리만 "웹에서 바로 시작"으로 바꾼 안. 비공개(proxy.ts 의 /lab 키 주소 게이트 뒤).
//
// 지금 홈과 달라지는 곳(전부):
//   1. 상단 줄 — "앱 다운로드" → "내 여정", "서비스" → "맡기기" (lab-chrome.tsx)
//   2. 첫 화면 — "앱으로 쉽게 준비하고" → "웹에서 바로 준비하고", 버튼 "무료 앱으로 시작하기" → "바로 시작하기"
//   3. 기능 소개 — "펫무브 앱 소개" → "펫무브 기능 소개", 버튼 "무료 앱 받기" → "바로 시작하기"
//   4. 서비스 카드 — "펫무브 앱 연동" → "진행 상황 확인"
//   5. 맨 아래 — "무료 앱으로 시작하세요"(스토어 버튼) → "지금 바로 시작하세요"(웹 시작), 앱은 알림용 보조
// 공개 홈은 건드리지 않는다. 문구는 시안이며 확정 전이다.
import type { Metadata } from 'next'
import { LabCompareBar, LabFooter, LabHeader } from '@/components/lab/lab-chrome'
import { APP_URL } from '@/lib/lab-links'
import { AppLink } from '@/components/app-link'
import { APP_FEATURES, SERVICE_CARDS, APP_DEST_TOTAL, REVIEWS, CONTACT } from '@/lib/site-data'
import { STORE_IOS, STORE_ANDROID } from '@/lib/store-links'
import '@/styles/lab.css'

export const metadata: Metadata = {
  title: '홈 시안 (가) · 펫무브',
  robots: { index: false, follow: false },
}

const YEARS = new Date().getFullYear() - 2006
const HOME = '/lab/home-a/'

// 일정 알림만 앱 전용 — 나머지 기능은 웹에서 그대로 된다.
const APP_ONLY_FEATURE = '일정 알림'

const SERVICE_CARDS_WEB = SERVICE_CARDS.map((s) =>
  s.title === '펫무브 앱 연동'
    ? { icon: 'ti-route', title: '진행 상황 확인', desc: 'PC·폰 어디서나 진행 상황을 바로 확인할 수 있어요' }
    : s,
)

export default function LabHomeA() {
  return (
    <div className="pg pg-landing pg-labx">
      <LabCompareBar variant="a" />
      <LabHeader home={HOME} />

      <section className="hero">
        <div className="scrim">
          <div className="container">
            <div className="hero-content">
              <span className="eyebrow">반려동물 해외여행 · 검역 준비</span>
              <h1>
                우리 아이 해외여행,
                <br />
                펫무브가 챙겨줘요
              </h1>
              <p>
                웹에서 바로 준비하고, <br className="mbr" />
                복잡한 절차는 전문가에게 맡기세요
              </p>
              <div className="cta">
                <a className="btn-primary" href={APP_URL}>
                  바로 시작하기
                  <i className="ti ti-arrow-right" style={{ fontSize: 17 }} />
                </a>
                <a className="btn-ghost" href="#service">
                  <i className="ti ti-message-circle" style={{ fontSize: 17 }} />
                  전문가에게 맡기기
                </a>
              </div>
              <p className="hero-note">설치 없이 무료로 시작해요 · 일정 알림은 앱으로 받아요</p>
            </div>
            <div className="hero-photo" />
          </div>
        </div>
      </section>

      <div className="trust">
        <div>
          <div className="n">
            5,300<span>+</span>
          </div>
          <div className="l">누적 출국</div>
        </div>
        <div>
          <a href="/guide" className="trust-link">
            <div className="n">{APP_DEST_TOTAL}</div>
            <div className="l">
              지원 여행지 <i className="ti ti-chevron-right" />
            </div>
          </a>
        </div>
        <div>
          <div className="n">
            {YEARS}년<span>+</span>
          </div>
          <div className="l">경험</div>
        </div>
      </div>

      <section id="app">
        <div className="container">
          <div className="kicker">펫무브 기능 소개</div>
          <h2 className="h2">복잡한 준비, 한곳에서 관리해요</h2>
          <div className="alist">
            {APP_FEATURES.map((f) => (
              <div className="acard" key={f.title}>
                <div className="acard-h">
                  <span className="ai">
                    <i className={`ti ${f.icon}`} />
                  </span>
                  <span className="at">{f.title}</span>
                  {f.title === APP_ONLY_FEATURE && <span className="ftag">앱</span>}
                </div>
                <p className="ad">{f.desc}</p>
              </div>
            ))}
            <div className="acard more">
              <i className="ti ti-dots" />이 외에도 다양한 기능이 있어요
            </div>
          </div>
          <div className="appcta-wrap">
            <a className="appcta" href={APP_URL}>
              바로 시작하기
              <i className="ti ti-arrow-right" />
            </a>
            <p className="app-line">
              일정 알림은 앱으로 받아요 ·{' '}
              <AppLink className="app-line-a" fallbackHref="#start">
                앱 받기
              </AppLink>
            </p>
          </div>
        </div>
      </section>

      <section
        id="service"
        style={{
          background: 'var(--surface)',
          borderTop: '0.5px solid var(--border)',
          borderBottom: '0.5px solid var(--border)',
        }}
      >
        <div className="container">
          <div className="kicker">펫무브 맡기기</div>
          <h2 className="h2">전문가에게 안심하고 맡기세요</h2>
          <div className="score-list">
            {SERVICE_CARDS_WEB.map((s) => (
              <div className="score" key={s.title}>
                <div className="score-h">
                  <i className={`ti ${s.icon} si`} style={{ color: '#E9A800' }} />
                  <span className="st">{s.title}</span>
                </div>
                <p className="sd">{s.desc}</p>
              </div>
            ))}
          </div>
          <div className="svc-cta-wrap">
            <a className="svc-cta" href={CONTACT.kakao} target="_blank" rel="noopener">
              <i className="ti ti-message-circle" />
              서비스 의뢰하기
            </a>
            <div className="svc-sub">
              <a className="nv" href={CONTACT.naverBooking} target="_blank" rel="noopener">
                <span className="nlogo">N</span>네이버예약
              </a>
              <span className="sep">·</span>
              <a href={`tel:${CONTACT.tel}`}>
                <span className="tlogo">TEL</span>
                {CONTACT.tel}
              </a>
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="container">
          <div className="kicker">고객 후기</div>
          <h2 className="h2">펫무브와 함께한 이야기</h2>
          <div className="rlist">
            {REVIEWS.map((r) => (
              <div className="rcard" key={r.initial}>
                <div className="rhead">
                  <span className="ravatar">{r.initial}</span>
                  <div>
                    <div className="rname">{r.name}</div>
                    <div className="rmeta">{r.meta}</div>
                  </div>
                </div>
                <p className="rtext">{r.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="band">
        <div className="scrim">
          <div className="container">
            <h2>가족이니까, 언제나 함께</h2>
            <p>펫무브가 챙길게요</p>
          </div>
        </div>
      </div>

      <div className="final" id="start">
        <div className="container">
          <h2>지금 바로 시작하세요</h2>
          <p>설치 없이 웹에서 무료로 시작할 수 있어요</p>
          <div className="store-row">
            <a className="store start" href={APP_URL}>
              웹에서 시작하기
              <i className="ti ti-arrow-right" style={{ fontSize: 17 }} />
            </a>
          </div>
          {/* 앱은 주인공이 아니라 '알림을 받는 방법' — 스토어 버튼을 작게, QR 은 PC 에서만. */}
          <div className="app-alt">
            <p className="app-alt-t">일정 알림은 앱으로 받아요</p>
            <div className="store-row">
              <a className="store ghost" href={STORE_IOS} target="_blank" rel="noopener">
                <i className="ti ti-brand-apple" style={{ fontSize: 16 }} />
                App Store
              </a>
              <a className="store ghost" href={STORE_ANDROID} target="_blank" rel="noopener">
                <i className="ti ti-brand-google-play" style={{ fontSize: 14 }} />
                Google Play
              </a>
            </div>
            <div className="qr-block">
              <img className="qr" src="/img/qr-download.svg" alt="펫무브 앱 설치 QR코드" width={92} height={92} />
              <p className="qr-cap">폰 카메라로 찍으면 앱을 설치할 수 있어요</p>
            </div>
          </div>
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

      <LabFooter home={HOME} />
    </div>
  )
}
