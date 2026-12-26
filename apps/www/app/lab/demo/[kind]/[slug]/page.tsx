import { notFound } from 'next/navigation'
import { ArticleShell } from '@/components/article-shell'
import { LabFooter } from '@/components/lab/lab-chrome'
import { DEMO_MY_URL, DEMO_URL } from '@/lib/lab-links'
import { getArticle, listSlugs } from '@/lib/content'

export const dynamicParams = false
export function generateStaticParams() {
  return (['docs','blog'] as const).flatMap(kind => listSlugs(kind).map(slug => ({kind,slug})))
}

export default async function Page({params}: {params: Promise<{kind:string;slug:string}>}) {
  const {kind, slug} = await params
  if (kind !== 'docs' && kind !== 'blog') notFound()
  const article = getArticle(kind, slug)
  if (!article) notFound()
  const html = article.html.replace(/href="\/(docs|blog)\/(?!pet-transport-quote\/)/g, 'href="/lab/demo/$1/')
  return <>
    <ArticleShell demo article={{...article, html}} />
    <div className="pg"><LabFooter home={DEMO_URL} my={DEMO_MY_URL}/></div>
  </>
}
