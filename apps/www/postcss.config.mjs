// 고객 화면('내 여정')만 Tailwind 를 쓴다 — packages/screens/styles/app.css.
// 홈·가이드의 CSS 에는 Tailwind 문법이 없어 그대로 통과한다. 두 번째 플러그인은 app.css 의
// 규칙이 내 여정 화면이 떠 있을 때만 먹게 가둔다(다른 페이지 모양이 바뀌지 않게).
/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    tailwindcss: {},
    '@petmove/screens/postcss-scope.cjs': {},
  },
}

export default config
