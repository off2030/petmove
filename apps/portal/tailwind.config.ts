import type { Config } from 'tailwindcss'
import base from '../../packages/screens/tailwind.base'

// 테마·safelist 는 packages/screens/tailwind.base.ts (홈페이지와 같이 쓴다). 여기선 찾을 위치만.
const config: Config = {
  ...base,
  content: [
    './app/**/*.{ts,tsx}',
    // 화면 부품·저장 코드는 packages/screens 로 옮겼다(앱과 홈페이지가 같이 쓴다).
    '../../packages/screens/components/**/*.{ts,tsx}',
    '../../packages/screens/lib/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
}

export default config
