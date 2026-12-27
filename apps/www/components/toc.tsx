'use client'

// 목차 — 본문(.prose)의 h2(부족하면 h3)가 3개 이상이면 맨 위에 자동 삽입.
// 본문이 dangerouslySetInnerHTML 이라 마운트 후 DOM 에서 생성(article-sample 스크립트 이식).
import { useEffect } from 'react'

export function Toc() {
  useEffect(() => {
    const p = document.querySelector('.prose')
    if (!p || p.querySelector('.toc')) return
    // 본문이 둘로 갈려 있을 수 있다(사이에 준비 순서 구역, article-shell.tsx) — 글 전체에서 모은다.
    const root = p.parentElement ?? p
    let hs = root.querySelectorAll('.prose h2, h2[data-toc]')
    if (hs.length < 3) hs = root.querySelectorAll('.prose h3')
    if (hs.length < 3) return
    const t = document.createElement('nav')
    t.className = 'toc'
    const h = document.createElement('div')
    h.className = 'toc-h'
    h.textContent = '목차'
    t.appendChild(h)
    hs.forEach((el, i) => {
      if (!el.id) el.id = `sec-${i + 1}`
      const a = document.createElement('a')
      a.href = `#${el.id}`
      a.textContent = el.textContent ?? ''
      t.appendChild(a)
    })
    p.insertBefore(t, p.firstChild)
  }, [])
  return null
}
