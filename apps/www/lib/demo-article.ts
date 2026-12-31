// 내보낸 글의 정해진 홍보 문구만 데모에서 바꾼다. 공개 글과 앱의 계산 기준 설명은 유지한다.
export function demoArticleHtml(html: string) {
  return html
    .replace('<br/><br/>펫무브 앱을 설치하시면 단계별 가이드에 따라 준비를 하실 수 있습니다. <a href="/#download">[무료 앱 받기]</a>', '')
    .replace(' 펫무브 앱을 이용하면 도착 37일 전과 30일 전에 신청 마감을 알려드립니다.', '')
    .replace(
      '<span class="ce">🛠️</span>이 페이지의 자동 계산 도구는 새 사이트로 이전 중이에요. 같은 기능(일정 자동 계산·알림)은 <a href="/#download">펫무브 앱</a>에서 사용할 수 있어요.',
      '<a href="/docs/japan-pet-travel-guide/#gsteps-title">일본 입국 준비 순서</a>에서 출국일을 선택하면 단계별 일정을 확인할 수 있어요.',
    )
    .replace(/href="\/(docs|blog)\/(?!pet-transport-quote\/)/g, 'href="/lab/demo/$1/')
}
