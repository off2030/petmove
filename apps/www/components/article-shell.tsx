// 글 본문 셸 — article-sample.html(손편집 truth)의 crumb·art-head·prose·CTA 구조 이식.
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'
import { AppLink } from '@/components/app-link'
import { Toc } from '@/components/toc'
import type { Article } from '@/lib/content'
import { relatedPosts } from '@/lib/related'
import { demoCountryPosts } from '@/lib/demo-news'
import { COUNTRIES, countryGuideSlug, postPath } from '@/lib/site-data'

/**
 * 본문을 '핵심절차 요약'(번호 목록) 자리에서 둘로 가른다 — 그 자리에 준비 순서 구역이 들어간다
 * (같은 내용이라 번호 목록은 뺀다). 그런 절이 없는 글은 첫 소제목 앞에서 가른다.
 */
function splitAtSummary(html: string): [string, string] {
  const m = /<h2[^>]*>\s*핵심절차 요약\s*<\/h2>[\s\S]*?<\/ol>\s*(?:<hr\s*\/?>)?/.exec(html)
  if (m) return [html.slice(0, m.index), html.slice(m.index + m[0].length)]
  const at = html.indexOf('<h2')
  return at < 0 ? [html, ''] : [html.slice(0, at), html.slice(at)]
}

export function ArticleShell({ article, demo = false, steps }: {
  article: Article
  demo?: boolean
  /** 준비 순서 구역(시안) — 넘기면 본문의 요약 번호 목록 자리에 대신 들어간다. */
  steps?: React.ReactNode
}) {
  const prefix = demo ? '/lab/demo' : ''
  const country = demo && COUNTRIES.find(c => countryGuideSlug(c) === article.slug)
  const start = country ? '/lab/demo/?country=' + country.slug : '/lab/demo/guide/'
  const text = !country ? '전체 가이드 보기' : country.slug === 'eu' ? '유럽 여행 국가 선택하기' : country.ko + ' 출국 준비 확인하기'
  const related = relatedPosts(article.slug, demo ? demoCountryPosts : undefined)
  return (
    <div className="pg pg-article">
      {!demo && <SiteHeader active="guide" />}
      <article className="article">
        <div className="crumb">
          <a href={prefix + '/guide/'}>가이드</a>
          <span className="sep">›</span>
          <a href={prefix + '/guide/'}>{article.category}</a>
        </div>
        <div className="art-head">
          <span className="art-cat">{article.category}</span>
          <h1>{article.title}</h1>
          <div className="art-meta">
            마지막 업데이트 {article.updated} · 읽는 데 약 {article.minutes}분
          </div>
        </div>

        {country && (steps || country.slug === 'eu') && <a className="demo-guide-start" href={start}>{text} →</a>}
        {/* 본문 = 변환기 출력 HTML(자체 콘텐츠, 신뢰 소스). 커버·인트로·유용한 자료 포함. */}
        {steps ? (() => {
          const [before, after] = splitAtSummary(article.html)
          return <>
            <div className="prose" dangerouslySetInnerHTML={{ __html: before }} />
            {steps}
            <div className="prose" dangerouslySetInnerHTML={{ __html: after }} />
          </>
        })() : <div className="prose" dangerouslySetInnerHTML={{ __html: article.html }} />}
        <Toc />

        <hr className="cta-sep" />
        <div className="cta2">
          <a className="svc" href={prefix + '/contact/'}>
            <i className="ti ti-message-circle" />
            전문가에게 맡기기
          </a>
          {demo ? <a className="app" href={start}>{text}</a> : <AppLink className="app">
            <i className="ti ti-download" />
            무료 앱으로 시작하기
          </AppLink>}
        </div>

        {/* 같은 여행지 글 묶음 — CTA 아래(전환 동선을 가리지 않는 위치). 데이터=lib/related.ts */}
        {related.length > 0 && (
          <div className="related">
            <div className="rel-h">함께 보면 좋은 글</div>
            {related.map((p) => (
              <a key={p.slug} href={prefix + postPath(p)}>
                <span>{p.title}</span>
                <i className="ti ti-arrow-right" />
              </a>
            ))}
          </div>
        )}
      </article>
      {!demo && <SiteFooter />}
    </div>
  )
}
