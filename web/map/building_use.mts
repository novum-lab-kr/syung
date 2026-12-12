// 건물 용도 묶음(2026-12-12): 국토부 건물 타일의 주용도 코드(use — 원본 A8, 대분류 5자리만 온다) + 지상층수(floors) → 묶음 하나.
// 원본에는 공동주택이 02000 하나뿐이라(아파트 · 연립 · 다세대 세부 코드 없음) 아파트 · 빌라는 층수로 가른다 —
// 서울 공동주택 이름 표본(아파트류 1.7만 · 빌라류 3만)에서 6층 이상=아파트가 아파트 76% · 빌라 81% 맞았다(5층 필로티 빌라가 많다).
// 용도 칸이 없거나 모르는 코드면(원본 빈 칸 · "JY" · "000" 같은 드문 값 · OpenFreeMap 타일 · use 칸 전 국토부 타일) null — 옛 규칙 그대로.
// 심시티 도시 엔진(mesh.mts — Worker)이 간판을 상가 · 업무에만 달 때 읽는다. 용도별 건물 색(기본 · 심시티)은 2026-12-13 되돌렸다(사용자 「건물 색상은 되돌리는게 좋을듯」).
// 다른 화면 파일을 import 하지 않는다.

export type UseGroup = 'apt' | 'villa' | 'house' | 'shop' | 'public' | 'factory';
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
