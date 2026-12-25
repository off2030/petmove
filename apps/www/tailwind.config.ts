import type { Config } from 'tailwindcss'
import base from '../../packages/screens/tailwind.base'

// 고객 화면('내 여정')용 — 테마는 앱과 같은 것(packages/screens/tailwind.base.ts).
// 클래스는 화면 부품과 공용 UI 에서만 찾는다. 홈·가이드는 Tailwind 를 쓰지 않는다.
const config: Config = {
  ...base,
  content: [
    './app/lab/demo/my/**/*.{ts,tsx}',
    './components/my/**/*.{ts,tsx}',
    '../../packages/screens/components/**/*.{ts,tsx}',
    '../../packages/screens/lib/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
}

export default config
