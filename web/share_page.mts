// 위치 공유 받는 화면 페이지(share.html)의 진입 — 지도 앱(maplibre_runtime)을 받지 않는다(2026-12-08 사용자 「새로고침해도 평소 지도 안 뜨게」 · d1 지도 없이).
// 주소 /share/<번호> · 옛 /s/<번호>(이미 보낸 링크) → 주소 칸은 /share/<번호> 로 고친다(새로고침 · 다시 공유해도 새 주소).
// 번호 모양이 틀리면(잘린 링크) 서버에 묻지 않고 끝난 화면 그대로(d2 A). 화면은 ui/ride_watch(타고 가기 정보 화면 · 끝난 화면) 그대로
import { localizeDom } from './i18n/index.mts';
import { drawRideCard } from './components/ride_card.tsx';
import { startAnalytics } from './lib/analytics.mts';
import { LINE_COLORS } from './lib/line_colors.mts';
import { shareIdFromPath } from './lib/ride-share.mts';
import { createRideWatch } from './ui/ride_watch.mts';

localizeDom(document);   // 정적 글(제목 · noscript)을 고른 언어로
const { id, path } = shareIdFromPath(location.pathname);
if (path) history.replaceState(history.state, '', path + location.search);
// 방문 통계: page_view 만(주소는 번호를 뺀 /share · 받는 화면은 syung:* 이벤트를 내지 않는다 — 2026-12-08 R1 사용자)
startAnalytics();
createRideWatch({
  id,
  drawRideCard,
  // 캐릭터: 기본 모드의 새싹이(modes/basic me.look 'sprout' — 모드 설정은 지도 앱 것이라 받지 않는다 · 빈 값이면 ride-along characterOf 가 새싹이)
  look: () => undefined,
  lineColor: line => LINE_COLORS[line],
});
