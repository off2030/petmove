// 개편 데모(/lab/demo/*) 맨 위 띠 — 데모 안의 화면을 오가는 길 + 지금 공개 화면과 견주는 길.
// 실제 사이트에는 없는 부분이다. 데모에 화면을 추가하면 SCREENS 에 한 줄 넣는다.

export type DemoScreen = 'home' | 'service' | 'article'

const SCREENS: Array<{ key: DemoScreen; label: string; href?: string }> = [
  { key: 'home', label: '홈', href: '/lab/demo/' },
  { key: 'service', label: '맡기기' },
  { key: 'article', label: '가이드 글' },
]

export function DemoBar({ screen }: { screen: DemoScreen }) {
  return (
    <div className="lab-bar">
      <div className="lab-bar-in">
        <span className="lab-bar-t">비공개 데모 · 개편 시안</span>
        <span className="lab-bar-seg">
          {SCREENS.map((s) =>
            s.href ? (
              <a key={s.key} href={s.href} className={s.key === screen ? 'on' : undefined}>
                {s.label}
              </a>
            ) : (
              <span key={s.key} className="soon" title="아직 만들지 않은 화면이에요">
                {s.label} <small>준비 중</small>
              </span>
            ),
          )}
        </span>
        <span className="demo-bar-links">
          <a href="/" target="_blank" rel="noopener">
            지금 공개 홈
          </a>
          <a href="/lab/">시안 목록</a>
        </span>
      </div>
    </div>
  )
}
