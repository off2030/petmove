import { ContactContent } from '@/components/contact-content'
import { LabFooter } from '@/components/lab/lab-chrome'
import { DEMO_URL, DEMO_MY_URL } from '@/lib/lab-links'

export const metadata = { title: '문의 · 펫무브' }

export default function Page() {
  return <div className="pg pg-hub">
    <ContactContent />
    <LabFooter home={DEMO_URL} my={DEMO_MY_URL} />
  </div>
}
