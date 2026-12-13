// 길찾기 시트가 떠 있을 때 지도를 길게 누름(다리 mapLongPress): 시트 안에서 받을지 정한다(웹 lib/journey-ui pickPoint · syung PR #352 와 같은 규칙).
// 경로를 찾기 전이고 한쪽이 정해진 검색이면 그 끝은 두고 반대쪽(돌려주는 값) 단추 하나만 보인다 — 「지도에서 고르기」와 같다(계획서 20261210 D3).
// null 이면 지금처럼 지난 길찾기를 접고 출발 · 도착 둘 다 묻는 작은 시트(MapPointSheet).
// (2026-12-13 사용자 「우클릭으로 출발로 하고 다시 도착지를 우클릭으로 했는데 출발지가 내위치로 바뀌네?」 — 앱도 길찾기 시트를 통째로 바꿔 정한 출발이 사라졌다)
import type { EndKind } from './JourneySheet';

// fixed: 지금 검색에서 정해진 끝(없으면 null) · routed: 경로를 이미 찾았거나 찾는 중 · 실패(결과 단계)
export function pressedOther(fixed: EndKind | null, routed: boolean): EndKind | null {
  if (!fixed || routed) return null;
  return fixed === 'from' ? 'to' : 'from';
}
