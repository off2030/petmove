/**
 * 고객 화면 스타일(styles/app.css)을 '화면이 떠 있는 동안에만' 먹게 가두는 PostCSS 플러그인.
 *
 * 앱(apps/portal)은 사이트 전체가 고객 화면이라 app.css 를 그대로 쓴다(이 플러그인을 쓰지 않는다).
 * 홈페이지(apps/www)는 다르다 — app.css 에는 Tailwind 초기화(preflight)와 body·* 규칙이 들어 있어
 * 그대로 불러오면 홈·가이드 같은 다른 페이지의 모양까지 바뀐다(한번 불러온 CSS 는 페이지를
 * 옮겨도 남는다). 그래서 모든 선택자 앞에 "화면 뿌리(.pm-app-root)가 페이지에 있을 때만"을 붙인다.
 *
 *   h1            → :where(html:has(.pm-app-root)) h1
 *   :root / html  → :root:where(:has(.pm-app-root))
 *   .dark .x      → .dark:where(html:has(.pm-app-root)) .x     (.dark 는 html 에 붙는다)
 *
 * :where() 라서 우선순위(특이도)는 원래와 같다. 뿌리를 감싸는 클래스가 아니라 html:has() 로 거는
 * 이유 — 시트·확인창·달력은 body 바로 아래에 그려져서 감싸는 요소의 자손이 아니다.
 */
const ROOT = '.pm-app-root'
const WHEN = `:where(html:has(${ROOT}))`

function scope(selector) {
  const s = selector.trim()
  if (!s || s.includes(ROOT)) return selector
  // html 자신에 거는 선택자 — :root, html, .dark(html 에 붙는 클래스)
  const onHtml = s.match(/^(:root|html|\.dark)(?![\w\\-])/)
  if (onHtml) return `${onHtml[1]}:where(:has(${ROOT}))${s.slice(onHtml[1].length)}`
  if (s.startsWith(':host')) return selector
  return `${WHEN} ${s}`
}

module.exports = (opts = {}) => {
  const match = new RegExp(opts.match || 'screens[\\\\/]styles[\\\\/]app\\.css$')
  return {
    postcssPlugin: 'pm-scope-app',
    OnceExit(root, { result }) {
      const file = (root.source && root.source.input && root.source.input.file) || result.opts.from || ''
      if (!match.test(file)) return
      root.walkRules((rule) => {
        const parent = rule.parent
        if (parent && parent.type === 'atrule' && /keyframes$/.test(parent.name)) return
        rule.selectors = rule.selectors.map(scope)
      })
    },
  }
}
module.exports.postcss = true
