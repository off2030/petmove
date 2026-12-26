import { GuideExplorer } from '@/components/guide-explorer'
import { LabFooter } from '@/components/lab/lab-chrome'
import { DEMO_URL, DEMO_MY_URL } from '@/lib/lab-links'

export const metadata = { title: '가이드 · 펫무브' }

export default function Page() {
  return <div className="pg pg-hub">
    <GuideExplorer demo />
    <LabFooter home={DEMO_URL} my={DEMO_MY_URL} />
  </div>
}
