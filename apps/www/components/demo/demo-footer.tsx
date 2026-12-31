import { LabFooter } from '@/components/lab/lab-chrome'
import { DEMO_MY_URL, DEMO_URL } from '@/lib/lab-links'

/** 가이드·글·문의의 푸터 — 홈 푸터의 배치(demo.css 의 .pg-demo .sf)를 그대로 받게 감싼다. */
export function DemoFooter() {
  return (
    <div className="demo-foot pg-lab pg-labx pg-demo">
      <LabFooter home={DEMO_URL} my={DEMO_MY_URL} />
    </div>
  )
}
