import { RULE_NEWS } from './lab-home-data'
import { COUNTRIES, COUNTRY_POSTS, countryGuideSlug, postPath, type PostRef } from './site-data'

// RULE_NEWS의 newsSlug가 있는 소식만 상세 글을 갖는다. href는 기존 시안과 전체 가이드 링크에 쓴다.
interface NewsDetail {
  effective: string
  headline: string
  summary: string
  applicability: string
  preparation: string
  source: { name: string; url: string }
}

const details: Record<string, NewsDetail> = {
  'philippines-rabies-test-2027': {
    effective: '2027-01-01',
    headline: '필리핀 입국 시 광견병 항체검사 의무화',
    summary: '강아지나 고양이와 함께 필리핀에 갈 때는 편도라도 광견병 항체검사가 필요합니다. 수입허가증(SPSIC)을 신청할 때는 동물마다 새 양식(Form 1)에 검사 결과를 적어 제출해야 합니다.',
    applicability: '2027년 1월 1일부터 수입허가증을 승인받은 경우에 적용됩니다. 2026년 12월 31일까지 승인받았다면 허가증의 60일 유효기간 안에 항체검사와 Form 1 없이 출발할 수 있습니다.',
    preparation: '광견병 첫 접종 후 최소 30일이 지나야 채혈할 수 있습니다. 채혈 전에 마이크로칩을 삽입해야 하며, 항체 수치는 0.5 IU/mL 이상이어야 합니다. 허가 신청 전에 결과를 받을 수 있도록 동물병원과 채혈 일정을 먼저 정해 두세요.',
    source: { name: '필리핀 동물산업국(BAI) 반려동물 수입 안내', url: 'https://www.bai.gov.ph/Stakeholders/NewPetImport' },
  },
}

export const demoNews = RULE_NEWS.map(item => {
  const slug = item.newsSlug
  if (!slug) return item
  const country = COUNTRIES.find(c => c.ko === item.country)
  const detail = details[slug]
  if (!country || !detail) throw new Error(`검역 소식의 여행지 또는 본문 누락: ${slug}`)
  const post: PostRef = { kind: 'news', slug, title: detail.headline }
  return { ...item, href: postPath(post), detail: { ...detail, slug, guide: item.href }, destination: country, post }
})

export const newsArticles = demoNews.flatMap(item => 'detail' in item ? [item] : [])

// 최신 목록의 표시 개수와 무관하게 여행지 목록과 검색에는 모든 상세 글을 남긴다.
export const demoCountryPosts = { ...COUNTRY_POSTS }
for (const { destination, post } of newsArticles) {
  const posts = demoCountryPosts[destination.slug] ?? [
    { kind: 'docs', slug: countryGuideSlug(destination), title: `${destination.ko} 입국 준비 총정리` },
  ]
  demoCountryPosts[destination.slug] = [...posts, post]
}
