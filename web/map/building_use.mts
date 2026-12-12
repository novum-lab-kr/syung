// 건물 용도 묶음(2026-12-12): 국토부 건물 타일의 주용도 코드(use — 원본 A8, 대분류 5자리만 온다) + 지상층수(floors) → 묶음 하나.
// 원본에는 공동주택이 02000 하나뿐이라(아파트 · 연립 · 다세대 세부 코드 없음) 아파트 · 빌라는 층수로 가른다 —
// 서울 공동주택 이름 표본(아파트류 1.7만 · 빌라류 3만)에서 6층 이상=아파트가 아파트 76% · 빌라 81% 맞았다(5층 필로티 빌라가 많다).
// 용도 칸이 없거나 모르는 코드면(원본 빈 칸 · "JY" · "000" 같은 드문 값 · OpenFreeMap 타일 · use 칸 전 국토부 타일) null — 옛 규칙 그대로.
// 기본 지도(MapLibre 층 식)와 심시티 도시 엔진(mesh.mts — Worker)이 같이 읽는다. 다른 화면 파일을 import 하지 않는다.

export type UseGroup = 'apt' | 'villa' | 'house' | 'shop' | 'public' | 'factory';
export const USE_GROUPS:readonly UseGroup[] = ['apt', 'villa', 'house', 'shop', 'public', 'factory'];
export const APT_MIN_FLOORS = 6;

// 주용도 코드 앞 두 자리 → 묶음(공동주택 02 는 층수로 따로)
const BY_PREFIX:Record<string, UseGroup> = {
  '01': 'house',   // 단독주택(다가구 포함 — 원본에서 못 가름)
  '03': 'shop', '04': 'shop', '07': 'shop', '14': 'shop', '15': 'shop', '16': 'shop', Z3: 'shop', Z6: 'shop',   // 근린생활 · 판매 · 업무 · 숙박 · 위락
  '05': 'public', '06': 'public', '08': 'public', '09': 'public', '10': 'public', '11': 'public', '12': 'public', '13': 'public',   // 문화 · 종교 · 운수 · 의료 · 교육 · 노유자 · 수련 · 운동
  '23': 'public', '24': 'public', '26': 'public', '27': 'public', '29': 'public', Z5: 'public', Z8: 'public', Z9: 'public',   // 교정군사 · 방송 · 묘지 · 관광 · 장례 · 옛 묶음 코드
  '17': 'factory', '18': 'factory', '19': 'factory', '20': 'factory', '21': 'factory', '22': 'factory', '25': 'factory',   // 공장 · 창고 · 위험물 · 자동차 · 동식물 · 분뇨쓰레기 · 발전
};

export function useGroup(use:unknown, floors:unknown):UseGroup | null {
  if (typeof use !== 'string' || use.length < 2) return null;
  const prefix = use.slice(0, 2);
  if (prefix === '02') return typeof floors === 'number' && floors >= APT_MIN_FLOORS ? 'apt' : 'villa';
  return BY_PREFIX[prefix] ?? null;
}

// 높은 상가 · 업무(근생 · 판매 · 업무 코드 중 이 층수 이상)는 사무실 꼴 — 심시티는 원래 유리 재질 그대로, 기본 지도는 사무실 색
// (강남 캡처 범위 z14 3×3 에서 상가 · 업무 묶음이 건물 40% · 연면적 45% — 한 색으로 칠하면 고층이 전부 그 색이 됐다)
export const OFFICE_MIN_FLOORS = 7;

// 묶음 색 한 벌: 묶음마다 변주 몇 개(건물마다 하나 — 한 묶음이 한 색 덩어리가 되지 않게) + 높은 상가 · 업무 색
export interface UseColors { groups:Readonly<Partial<Record<UseGroup, readonly string[]>>>; office:string }   // 색이 없는 묶음(빌라)은 fallback — 원래 색

// MapLibre 색 식: 묶음마다 변주 하나, 용도 칸이 없거나 모르는 코드면 fallback(지금 색).
// 국토부 타일은 건물 id 가 없어 변주는 지상층수로 고른다(층수가 없으면 첫 변주)
export function useColorExpr(colors:UseColors, fallback:string):unknown[] {
  const prefix = ['slice', ['coalesce', ['get', 'use'], ''], 0, 2];
  const floors = ['coalesce', ['get', 'floors'], 0];
  const byGroup = (group:UseGroup) => Object.keys(BY_PREFIX).filter(key => BY_PREFIX[key] === group);
  const variant = (group:UseGroup):unknown => {
    const list = colors.groups[group] ?? [];
    if (list.length < 2) return list[0] ?? fallback;
    const arms:unknown[] = [];
    list.forEach((color, index) => { if (index) arms.push(index, color) });
    return ['match', ['%', floors, list.length], ...arms, list[0]];
  };
  return ['case',
    ['==', prefix, '02'], ['case', ['>=', floors, APT_MIN_FLOORS], variant('apt'), variant('villa')],
    ['in', prefix, ['literal', byGroup('house')]], variant('house'),
    ['in', prefix, ['literal', byGroup('shop')]], ['case', ['>=', floors, OFFICE_MIN_FLOORS], colors.office, variant('shop')],
    ['in', prefix, ['literal', byGroup('public')]], variant('public'),
    ['in', prefix, ['literal', byGroup('factory')]], variant('factory'),
    fallback];
}
