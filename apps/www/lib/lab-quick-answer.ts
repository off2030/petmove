// '바로 답' 계산 — 검색어로 나라 찾기 + 출국 예정일 판정.
// 홈 시안 (나)(/lab/home)와 데모 홈(/lab/demo)이 같은 계산을 쓴다 — 두 화면의 답이 어긋나지 않게.
import { useMemo, useSyncExternalStore } from 'react'
import { QUICK_FACTS, type QuickFact } from '@/lib/lab-home-data'

const noSubscribe = () => () => {}
const localIso = () => {
  const t = new Date()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

/**
 * 오늘 날짜 — 브라우저에서만 값이 생긴다(서버·정적 빌드에서는 null).
 * 빌드 시점 날짜가 화면에 박히면 출국 가능일 계산이 틀어지기 때문이다.
 * iso 는 방문자 시간대 기준 'YYYY-MM-DD'(날짜 입력란의 min 값으로 쓴다).
 */
export function useToday(): { today: Date | null; iso: string | undefined } {
  const iso = useSyncExternalStore(noSubscribe, localIso, () => null)
  const today = useMemo(() => (iso ? new Date(`${iso}T00:00:00`) : null), [iso])
  return { today, iso: iso ?? undefined }
}

export function findFact(q: string): QuickFact | null {
  if (!q) return null
  for (const f of QUICK_FACTS) {
    const names = [f.ko, ...f.aliases]
    // 문장 속 나라 이름("일본 항체검사") 또는 입력 중인 앞부분("일") 둘 다 잡는다.
    if (names.some((n) => q.includes(n) || n.startsWith(q))) return f
  }
  return null
}

function fmt(d: Date) {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`
}

export interface Verdict {
  tone: 'ok' | 'warn' | 'bad'
  title: string
  sub: string
}

export function verdict(fact: QuickFact, depart: string, today: Date | null): Verdict | null {
  if (!depart || !today) return null
  const d = new Date(`${depart}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  const left = Math.round((d.getTime() - today.getTime()) / 86_400_000)
  const earliest = new Date(today.getTime() + fact.prepDays * 86_400_000)
  if (left < 0) return { tone: 'bad', title: '이미 지난 날짜예요', sub: '출국 예정일을 다시 골라 주세요' }
  if (left >= fact.prepDays * 1.2)
    return { tone: 'ok', title: `출국까지 ${left}일, 여유 있어요`, sub: `최소 준비 기간 ${fact.prepLabel}` }
  if (left >= fact.prepDays)
    return { tone: 'warn', title: `출국까지 ${left}일, 빠듯해요`, sub: '오늘 바로 시작하는 게 좋아요' }
  return {
    tone: 'bad',
    title: '이 날짜엔 어려울 수 있어요',
    sub: `처음부터 준비하면 가장 빠른 출국은 ${fmt(earliest)} 무렵이에요`,
  }
}
