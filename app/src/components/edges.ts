// 지도 위 첫 줄(카테고리 · 메뉴)과 맨 아래 검색 막대의 자리(2026-12-28 사용자 — 위아래 빈 띠를 줄인다).
// 내 위치 단추와 지도 출처는 웹이 그린다: 웹 syung.css html[data-app=map] 의 같은 식과 함께 고친다.
import { Platform } from 'react-native';
import type { EdgeInsets } from 'react-native-safe-area-context';
import { sceneryHeight } from '../sheets/RideScenery';

// iOS 안전 영역은 시계 아래로 빈 띠를 품고 있어(iPhone 17 Pro 62 — 시계 글자 끝은 39) 3 만큼 들어가 시계와 20 띄운다(2026-12-28 사용자 확정 20pt). 홈 단추 아이폰(20)은 상태 줄 바로 아래.
// Android 는 안전 영역이 상태 줄 높이 그대로라 12 띄운다(2026-12-29 사용자 — 4 는 상태 줄에 붙어 보였다)
export const topRowOf = (insets: EdgeInsets): number => (Platform.OS === 'ios' ? Math.max(24, insets.top - 3) : insets.top + 12);

// 오른쪽 위 단추 한 칸: 44 + 사이 8
export const BUTTON_STEP = 44 + 8;
const RIDE_GAP = 12;   // 풍경 그림 끝에서 첫 칸까지
// 타고 가는 동안 메뉴 · 안내 종료 · 위치 공유(2026-12-30 사용자)의 첫 칸.
// 탄 동안(정보 화면) = 풍경 그림 바로 아래 역 목록 오른쪽 빈 곳에 세로로 — 화면 크기와 상관없이(2026-12-31 사용자가 그린 빨간 칸 · 긴 역 이름은 단추 밑에 깔려도 된다 「역이름 겹쳐져도 갱춘」 · 웹 .rg-end 와 같다)
// 걷는 동안 = 첫 화면 메뉴 단추 자리 그대로(right 10)
export const rideColumnOf = (insets: EdgeInsets, boarded: boolean, width: number, height: number): { top: number; right: number } =>
  (boarded ? { top: insets.top + sceneryHeight(width, height) + RIDE_GAP, right: 12 } : { top: topRowOf(insets), right: 10 });
// 걷는 동안 작은 화면은 두 줄로(메뉴 / 위치 공유 · 안내 종료 — 2026-12-31 「화면이 작을땐 좀 거슬리네」). 기준: 단추 셋 세로(12 + 3칸)가 풍경 그림 높이보다 길 때(높이 840 쯤 아래). 웹 syung.css (max-height:700px) 와 같은 셈(풍경 높이만 다르다)
export const rideTwoRowsOf = (width: number, height: number): boolean => RIDE_GAP + 3 * BUTTON_STEP > sceneryHeight(width, height);

// 막대 아래에는 지도 출처(높이 15)만 들어간다. iOS 는 홈 표시줄(아래에서 13 까지)과 막대 사이, Android 는 내비 줄 바로 위
export const searchBarBottomOf = (insets: EdgeInsets): number => (Platform.OS === 'ios' ? Math.max(22, insets.bottom) : insets.bottom + 22);
