import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DemoFooter } from '@/components/demo/demo-footer'
import { newsArticles } from '@/lib/demo-news'
import { DEMO_URL } from '@/lib/lab-links'
import styles from './news.module.css'

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false
export function generateStaticParams() {
  return newsArticles.map(({ detail }) => ({ slug: detail.slug }))
}

async function getNews({ params }: Props) {
  const { slug } = await params
  return newsArticles.find(item => item.detail.slug === slug) ?? notFound()
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { detail, href } = await getNews(props)
  const title = `${detail.headline} | 펫무브 검역 소식`
  const url = DEMO_URL + href.slice(1)
  return {
    title, description: detail.summary, alternates: { canonical: url },
    openGraph: { type: 'article', siteName: '펫무브', title, description: detail.summary, url },
  }
}

export default async function NewsPage(props: Props) {
  const { country, detail } = await getNews(props)
  return (
    <div className={`pg ${styles.page}`}>
      <main>
        <article>
          <header className={styles.header}>
            <div className={styles.column}>
              <a className={styles.back} href={`${DEMO_URL}guide/#news`}>
                <i className="ti ti-chevron-right" aria-hidden="true" /> 최신 검역 소식
              </a>
              <h1>{detail.headline}</h1>
              <div className={styles.meta}>
                <strong>{country}</strong>
                <time dateTime={detail.effective}>{detail.effective.replaceAll('-', '.')} 시행</time>
              </div>
            </div>
          </header>
          <div className={`${styles.column} ${styles.body}`}>
            <section>
              <h2>무엇이 달라졌나요?</h2>
              <p>{detail.summary}</p>
            </section>
            <section>
              <h2>누구에게 적용되나요?</h2>
              <p>{detail.applicability}</p>
            </section>
            <section>
              <h2>어떻게 준비하면 되나요?</h2>
              <p>{detail.preparation}</p>
            </section>
            <div className={styles.source}>
              출처
              <a href={detail.source.url} target="_blank" rel="noopener noreferrer">
                {detail.source.name} <span aria-hidden="true">↗</span>
              </a>
            </div>
            <a className={styles.guide} href={DEMO_URL + detail.guide.slice(1)}>
              {country} 입국 준비 전체 가이드 보기 <i className="ti ti-arrow-right" aria-hidden="true" />
            </a>
          </div>
        </article>
      </main>
      <DemoFooter />
    </div>
  )
}
