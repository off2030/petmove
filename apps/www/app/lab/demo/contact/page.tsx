import { ContactContent } from '@/components/contact-content'
import { DemoFooter } from '@/components/demo/demo-footer'

export const metadata = { title: '문의 · 펫무브', description: '로잔동물의료센터의 펫무브 상담 시간과 방문 방법, 온라인 문의 채널을 안내합니다.', alternates: { canonical: '/contact/' } }

export default function Page() {
  return <div className="pg pg-hub">
    <ContactContent />
    <DemoFooter />
  </div>
}
