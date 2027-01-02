// 검색에 필요한 별칭만 가져와서 검역 안내 전체가 로그인 화면에 포함되지 않도록 한다.
export const COUNTRY_ALIASES: Record<string, string[]> = {
  czech: ['czech republic', 'czechia'],
  japan: ['japan', '재팬'],
  australia: ['australia'],
  newzealand: ['new zealand', 'newzealand', 'nz'],
  taiwan: ['taiwan'],
  eu: ['eu', '유럽연합', 'europe'],
  uk: ['uk', 'england', '잉글랜드'],
  singapore: ['singapore'],
  hawaii: ['hawaii'],
  usa: ['usa', 'us', 'america', '아메리카'],
  thailand: ['thailand', '타이'],
  philippines: ['philippines'],
  vietnam: ['vietnam'],
  canada: ['canada'],
}
