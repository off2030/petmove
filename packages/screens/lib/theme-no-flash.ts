/**
 * 최초 paint 전(하이드레이션 전) <html data-theme> + theme-color 를 동기 설정해 다크모드 깜빡임을 막는
 * 인라인 스크립트. 저장된 pm-theme(없으면 light) → 'system' 일 때만 OS 를 따라간다.
 * ThemeProvider(components/portal-shell/theme-provider.tsx)가 이후 상태를 이어받는다 — 결과가 같아야 한다.
 *
 * 서버 컴포넌트에서 `<script dangerouslySetInnerHTML={{ __html: THEME_NO_FLASH }} />` 로 넣는다.
 * ('use client' 파일에 두면 서버에서 문자열이 아니라 참조로 넘어와 쓸 수 없다 — 그래서 따로 둔다.)
 */
export const THEME_NO_FLASH = `(function(){try{var m=localStorage.getItem('pm-theme')||'light';var d=m==='dark'||(m==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.classList.toggle('dark',d);var c=d?'#17171A':'#FFFFFF';var e=document.querySelector('meta[name="theme-color"]');if(!e){e=document.createElement('meta');e.setAttribute('name','theme-color');document.head.appendChild(e);}e.setAttribute('content',c);}catch(_){}})();`
