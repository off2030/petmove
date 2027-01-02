// '함께 보면 좋은 글' — 여행지별 가이드의 묶음을 재사용한다.
import { COUNTRY_POSTS, type PostRef } from './site-data'

/** 현재 글을 뺀 같은 여행지 글 목록. 묶음이 없는 글(주제글·단일 가이드국)은 빈 배열. */
export function relatedPosts(slug: string, countryPosts = COUNTRY_POSTS): PostRef[] {
  const cluster = Object.values(countryPosts).find(posts => posts.some(p => p.slug === slug))
  if (!cluster) return []
  return cluster.filter((p) => p.slug !== slug)
}
