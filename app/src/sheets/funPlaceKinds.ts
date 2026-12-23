// 즐길 곳 종류 표(웹 web/map/fun_places.mts FUN_PLACE_LOOK 와 같은 색 · 그림 — tests/fun_places.test.mjs 가 같은지 본다). 이름은 i18n 「funPlaceKind.<종류>」.
// 색은 비슷한 곳끼리 다섯 묶음(명소 파랑 · 초록 · 전통 갈색 · 전시 보라 · 시장 주황)이고 종류는 그림으로 가른다.
import type { EventIconPart } from './eventKinds';

const SIGHT = '#2563c9', GREEN = '#2f8f46', OLD = '#96561c', SHOW = '#7048e8', SHOP = '#d9560b';
const HANOK: EventIconPart = { d: 'M2.5 11c3.5-.6 7-2.6 9.5-6 2.5 3.4 6 5.4 9.5 6z', fill: true };
export const FUN_PLACE_LOOK = {
  landmark: { color: SIGHT, icon: [{ d: 'M12 2v6M10 12l-2 9.5M14 12l2 9.5M9 21.5h6' }, { d: 'M7 8h10l-1.5 4h-7z', fill: true }] },   // 전망 탑
  park: { color: GREEN, icon: [{ d: 'M12 13v8.5' }, { d: 'M12 2.5a5 5 0 0 1 4.8 6.2A4 4 0 0 1 16 16H8a4 4 0 0 1-.8-7.3A5 5 0 0 1 12 2.5z', fill: true }] },   // 나무
  nature: { color: GREEN, icon: [{ d: 'M2 19.5L9 6l4.5 8L16 10.5l6 9z', fill: true }] },   // 산
  heritage_site: { color: OLD, icon: [HANOK, { d: 'M5.5 11v9M18.5 11v9M3 20.5h18M10 20v-5h4v5' }] },   // 궁궐 문
  modern_heritage: { color: SIGHT, icon: [{ d: 'M3 9l9-6 9 6z', fill: true }, { d: 'M6 10v8M12 10v8M18 10v8M3 20.5h18' }] },   // 기둥 건물
  temple: { color: OLD, icon: [{ d: 'M7 5.5L12 2l5 3.5zM5 11.5l7-4 7 4zM3 17.5l9-4 9 4z', fill: true }, { d: 'M12 17v4.5' }] },   // 탑
  temple_stay: { color: OLD, icon: [{ d: 'M12 5c3 3 3.5 8 0 13-3.5-5-3-10 0-13z', fill: true }, { d: 'M3 11c.5 5 4 8 9 8s8.5-3 9-8c-2.5 0-4.5 1-6 2.5M3 11c2.5 0 4.5 1 6 2.5' }] },   // 연꽃
  traditional_experience: { color: OLD, icon: [{ d: 'M12 21L3 9.5a13 13 0 0 1 18 0z' }, { d: 'M12 21L8 7M12 21l4-14' }] },   // 부채
  heritage_center: { color: OLD, icon: [{ d: 'M5 5.5l14 13M19 5.5l-14 13' }, { d: 'M2.5 5h4v14h-4zM17.5 5h4v14h-4z', fill: true }] },   // 장구
  museum: { color: SHOW, icon: [{ d: 'M9 3h6M10 3v3.5C6 8 5 11 5 13.5c0 4 3 7.5 7 7.5s7-3.5 7-7.5c0-2.5-1-5.5-5-7V3' }, { d: 'M6 12.5h12v3H6z', fill: true }] },   // 항아리
  art_museum: { color: SHOW, icon: [{ d: 'M4 5h16v14H4z' }, { d: 'M4 18l5.5-6 4 4 2.5-2.5 4 4.5z', fill: true }] },   // 액자
  market: { color: SHOP, icon: [{ d: 'M4 4h16l1.5 6h-19z', fill: true }, { d: 'M5 11v9.5h14V11' }] },   // 차양 가게
  etc: { color: SIGHT, icon: [{ d: 'm12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z', fill: true }] },   // 서버가 새 종류를 더했을 때
} satisfies Record<string, { color: string; icon: EventIconPart[] }>;
export type FunPlaceLookId = keyof typeof FUN_PLACE_LOOK;
export const funPlaceLookId = (kind: string): FunPlaceLookId => (Object.hasOwn(FUN_PLACE_LOOK, kind) ? (kind as FunPlaceLookId) : 'etc');

// 명소 탭의 종류 줄(전체 + 핀 색과 같은 다섯 묶음 — 2026-12-23 사용자 결정 시안 A · 웹 SIGHT_GROUPS 와 같은지 시험이 본다). 묶음에 없는 새 종류(etc)는 전체에만. look: 칸의 그림 · 색을 빌려 올 종류
export type SightGroup = 'all' | 'landmark' | 'park' | 'history' | 'art' | 'market';
export const SIGHT_GROUPS: { id: SightGroup; look: FunPlaceLookId; kinds: FunPlaceLookId[] }[] = [
  { id: 'all', look: 'etc', kinds: [] },
  { id: 'landmark', look: 'landmark', kinds: ['landmark', 'modern_heritage'] },
  { id: 'park', look: 'park', kinds: ['park', 'nature'] },
  { id: 'history', look: 'heritage_site', kinds: ['heritage_site', 'temple', 'temple_stay', 'traditional_experience', 'heritage_center'] },
  { id: 'art', look: 'museum', kinds: ['museum', 'art_museum'] },
  { id: 'market', look: 'market', kinds: ['market'] },
];
export const inSightGroup = (kind: string, group: SightGroup): boolean =>
  group === 'all' || SIGHT_GROUPS.some(({ id, kinds }) => id === group && kinds.some((one) => one === kind));
