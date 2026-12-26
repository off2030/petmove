import type { Metadata } from 'next'
import { SiteHeader } from '@/components/site-header'
import { SiteFooter } from '@/components/site-footer'
import { ContactContent } from '@/components/contact-content'

export const metadata: Metadata = {
  title: '문의 · 펫무브',
  description: '펫무브 상담·문의 - 카카오톡 상담·전화·네이버 예약으로 편하게 연락주세요.',
  alternates: { canonical: '/contact/' },
}

export default function ContactPage() {
  return (
    <div className="pg pg-hub">
      <SiteHeader active="contact" />

      <ContactContent />
      <SiteFooter />
    </div>
  )
}
