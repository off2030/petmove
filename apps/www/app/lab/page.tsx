import type { Metadata } from 'next'

// /lab/ — 비공개 시안 목록. 새 시안을 만들면 여기에 한 줄 추가한다.
export const metadata: Metadata = {
  title: '시안 · 펫무브',
  robots: { index: false, follow: false },
}

const DRAFTS = [
  {
    href: '/lab/demo/',
    title: '개편 데모 · 새 홈',
    note: '검색 → 직접 준비 / 맡기기 두 갈래, 준비하는 세 가지 방법, 운영 병원. 데모 안에 화면을 계속 채워요',
  },
  {
    href: '/lab/home-a/',
    title: '홈 (가) · 지금 구조',
    note: '지금 홈의 사진·순서는 그대로, "앱 설치" 자리만 "웹에서 바로 시작"으로 바꿨어요',
  },
  {
    href: '/lab/home/',
    title: '홈 (나) · 검색형',
    note: '"어디로 떠나시나요?" 검색이 첫 화면. 나라를 고르면 요건과 준비 기간을 바로 보여줘요',
  },
]

// 두 안을 견줄 때 볼 곳 — 화면을 열기 전에 차이를 먼저 알 수 있게.
const DIFF: Array<[string, string, string]> = [
  ['첫 화면', '사진 + "바로 시작하기" 버튼', '나라 검색창 + 바로 답'],
  ['방문자가 먼저 하는 일', '시작 버튼 누르기', '나라·출국일 넣어 보기'],
  ['지금 홈과의 거리', '가까워요 (문구·버튼만 바뀜)', '멀어요 (구성이 새로움)'],
  ['채울 것', '거의 없어요', '바로 답 14개국 → 전체, 준비 중 도구·업체'],
  ['앱의 자리', '맨 아래 "일정 알림은 앱으로"', '맨 아래 카드의 "앱 받기"'],
]

const card: React.CSSProperties = {
  display: 'block',
  background: '#fff',
  border: '0.5px solid var(--border)',
  borderRadius: 14,
  padding: '16px 18px',
  marginBottom: 10,
}

export default function LabIndex() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '48px 18px' }}>
      <h1 style={{ fontSize: 24, margin: '0 0 6px' }}>비공개 시안</h1>
      <p style={{ color: 'var(--ink2)', margin: '0 0 24px', fontSize: 14 }}>
        키 주소로만 열리는 페이지예요. 검색엔진에 노출되지 않아요.
      </p>
      {DRAFTS.map((d) => (
        <a key={d.href} href={d.href} style={card}>
          <b style={{ display: 'block', fontSize: 16 }}>{d.title}</b>
          <span style={{ fontSize: 13, color: 'var(--ink2)' }}>{d.note}</span>
        </a>
      ))}

      <h2 style={{ fontSize: 17, margin: '30px 0 10px' }}>두 안의 차이</h2>
      <div style={{ ...card, padding: '4px 18px', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5, minWidth: 460 }}>
          <thead>
            <tr style={{ textAlign: 'left' }}>
              <th style={{ padding: '12px 8px 12px 0', fontWeight: 600, color: 'var(--ink3)' }} />
              <th style={{ padding: '12px 8px', fontWeight: 700 }}>(가) 지금 구조</th>
              <th style={{ padding: '12px 0 12px 8px', fontWeight: 700 }}>(나) 검색형</th>
            </tr>
          </thead>
          <tbody>
            {DIFF.map(([k, a, b]) => (
              <tr key={k} style={{ borderTop: '0.5px solid var(--border)', verticalAlign: 'top' }}>
                <td style={{ padding: '11px 8px 11px 0', color: 'var(--ink2)', whiteSpace: 'nowrap' }}>{k}</td>
                <td style={{ padding: '11px 8px' }}>{a}</td>
                <td style={{ padding: '11px 0 11px 8px' }}>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ color: 'var(--ink3)', margin: '14px 0 0', fontSize: 12.5, lineHeight: 1.6 }}>
        두 안 모두 상단 줄은 같아요(가이드 · 맡기기 · 문의 + 내 여정). 웹앱 PC 화면의 윗줄과 같은 구성이에요.
      </p>
    </main>
  )
}
