// 기초 컴포넌트가 같이 쓰는 작은 그림(길찾기 시트 ui/journey_sheet.tsx 의 그림과 같은 모양)
export const WALK = <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="13" cy="4" r="2"/><path d="M10.2 7.6 7 9.4V13h2v-2.4l1.3-.7-1.6 8.1H11l1-4.3 2 2V21h2v-6.2l-2.1-2.1.6-3.1c1 1.3 2.5 2.1 4.2 2.2v-2c-1.4-.1-2.5-.9-3.1-2l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.6.1-.9.2z"/></svg>;
export const BUS = <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-1 1.7V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2.3A2 2 0 0 1 3 16V5a2 2 0 0 1 2-2zm0 3v5h14V6zm2 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>;
// 아래 갈매기(펼치기 — 승차권 '경로 자세히' · 경로 고르기의 자세히 단추)
export const DOWN = <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>;
// 길(「어디로 갈까요?」 단추 route_button.tsx · index.html #routeButton 과 같은 모양) — 행사 모달 「가는 길」
export const ROUTE = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/></svg>;
// 바깥 링크(새 창) — 슝에 이 뜻의 그림이 없어 같은 선 굵기 2 · 둥근 끝으로 그림. 행사 모달 「행사 홈페이지」
export const EXTERNAL = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>;
// 문화행사(핀 + 별) — 설정 메뉴 「문화행사」 줄 · 「지도에 보기」 · 지도 오른쪽 위 행사 단추가 같은 모양을 쓴다(선 굵기 · 크기는 쓰는 곳의 svg 가 정한다)
export const EVENT_PIN = <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><path d="m12 6.6 1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z"/></>;
// 승차권 — 설정 메뉴 「승차권」 줄 · 장소 검색 입력칸의 펼침 목록이 같은 모양을 쓴다
export const TICKET = <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v8a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2z"/><path d="M15 6v12" stroke-dasharray="2 2.4"/></svg>;
// 시계 — 길찾기 출발 시각 줄
export const CLOCK = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>;
// 「어디로 갈까요?」 펼침 목록의 두 그림(2026-12-17 사용자 확정): 선 없이 면으로만, 26px. 색은 syung.css .psc-list 의 .pi-* (앱도 같은 그림을 쓴다 — 고치면 app/ 도 맞춘다)
const STUB = 'M7 6.5H25a5 5 0 0 1 5 5v1.7a2.8 2.8 0 0 0 0 5.6v1.7a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5v-1.7a2.8 2.8 0 0 0 0-5.6v-1.7a5 5 0 0 1 5-5z';
// 저장한 승차권: 주황 · 노랑 두 장이 겹침(pi-gap 은 두 장 사이의 틈 — 줄 배경색)
export const TICKET_PAIR = <svg viewBox="0 0 32 32" aria-hidden="true">
  <path class="pi-back" transform="rotate(12 16 16) translate(4.72 -.84) scale(.76)" d="M7 6.5H25a5 5 0 0 1 5 5V13L2 18v-6.5a5 5 0 0 1 5-5z"/>
  <g transform="rotate(-8 16 16) translate(.2 6.2) scale(.84)"><path class="pi-gap" d={STUB}/><path class="pi-front" d={STUB}/><g class="pi-dots"><circle cx="21.5" cy="11.5" r="1.2"/><circle cx="21.5" cy="16" r="1.2"/><circle cx="21.5" cy="20.5" r="1.2"/></g></g>
</svg>;
// 지난 장소: 통통한 시계
export const PAST_CLOCK = <svg viewBox="0 0 32 32" aria-hidden="true">
  <circle class="pi-rim" cx="16" cy="16" r="13"/><circle class="pi-face" cx="16" cy="16" r="9"/>
  <g class="pi-hands"><rect x="14.5" y="9.2" width="3" height="8.3" rx="1.5"/><rect x="14.5" y="14.5" width="7.5" height="3" rx="1.5"/></g>
</svg>;
