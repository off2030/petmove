import '@/styles/my.css'

// 내 여정 첫 진입 — 데이터가 준비되는 동안 윗줄 아래를 화면 배경색으로 채워 둔다.
export default function MyLoading() {
  return <div className="my-loading" role="status">내 여정을 불러오는 중입니다…</div>
}
