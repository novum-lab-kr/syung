// 지도 위 첫 줄(카테고리 · 메뉴)과 맨 아래 검색 막대의 자리(2026-12-28 사용자 — 위아래 빈 띠를 줄인다).
// 내 위치 단추와 지도 출처는 웹이 그린다: 웹 syung.css html[data-app=map] 의 같은 식과 함께 고친다.
import { Platform } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';

// iOS 안전 영역은 시계 아래로 빈 띠를 품고 있어(iPhone 17 Pro 62 — 시계 글자 끝은 39) 3 만큼 들어가 시계와 20 띄운다(2026-12-28 사용자 확정 20pt). 홈 단추 아이폰(20)은 상태 줄 바로 아래.
// Android 는 안전 영역이 상태 줄 높이 그대로라 12 띄운다(2026-12-29 사용자 — 4 는 상태 줄에 붙어 보였다)
export const topRowOf = (insets: EdgeInsets): number => (Platform.OS === 'ios' ? Math.max(24, insets.top - 3) : insets.top + 12);

// 막대 아래에는 지도 출처(높이 15)만 들어간다. iOS 는 홈 표시줄(아래에서 13 까지)과 막대 사이, Android 는 내비 줄 바로 위
export const searchBarBottomOf = (insets: EdgeInsets): number => (Platform.OS === 'ios' ? Math.max(22, insets.bottom) : insets.bottom + 22);
