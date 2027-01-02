import { GuideExplorer } from '@/components/guide-explorer'
import { DemoFooter } from '@/components/demo/demo-footer'
import { demoCountryPosts, demoNews } from '@/lib/demo-news'
import { demoFacts } from '@/lib/demo-facts'

export const metadata = { title: '가이드 · 펫무브', description: '반려견과 고양이의 여행지별 검역 절차와 출국 서류를 찾아보세요.', alternates: { canonical: '/guide/' } }

export default function Page() {
  return <div className="pg pg-hub">
    <GuideExplorer demo countryPosts={demoCountryPosts} destinations={demoFacts().map(({ slug, ko, isEU }) => ({ slug, ko, isEU }))}>
      <aside className="guide-news" id="news" aria-labelledby="news-title">
        <h2 className="sec-h" id="news-title">최신 검역 소식</h2>
        <ul>
          {demoNews.slice(0, 4).map(n => (
            <li key={n.href}>
              <a href={'/lab/demo' + n.href}>
                <time dateTime={n.when.replace('.', '-')}>{n.when}</time>
                <span><strong>{n.country}</strong> {n.title}</span>
                <i className="ti ti-chevron-right" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      </aside>
    </GuideExplorer>
    <DemoFooter />
  </div>
}
