import { GuideExplorer } from '@/components/guide-explorer'
import { DemoFooter } from '@/components/demo/demo-footer'

export const metadata = { title: '가이드 · 펫무브', description: '반려견과 고양이의 여행지별 검역 절차와 출국 서류를 찾아보세요.', alternates: { canonical: '/guide/' } }

export default function Page() {
  return <div className="pg pg-hub">
    <GuideExplorer demo />
    <DemoFooter />
  </div>
}
