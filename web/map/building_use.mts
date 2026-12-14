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

// 간판을 이름으로 다시 가른다(2026-12-13): 원본 용도는 대분류뿐이라 파출소 · 주민센터 · 우체국 · 119안전센터가 제1종근린생활시설(03)로,
// 근생빌라 · 원룸이 제2종근린생활시설(04)로 와 상가(shop)로 묶인다(운영 먹골파출소 03000 · 신림 「나이스빌」 04000). 이름이 있는 것만 가를 수 있다.
// 공공 시설은 무작위 가게 간판 대신 제 이름 간판 하나(사용자 「공공 시설에는 이름있으니 그이름으로 간판을 두는건」), 빌라 이름은 간판 없음(「빌라는 간판 안해도댜」).
// 시설 낱말은 낱말 끝에 와야 시설 이름이다(「119빌딩」 · 「우체국앞빌딩」은 상가 — 리뷰 2026-12-13). 119 는 「…119안전센터」로만
const FACILITY = '경찰서|파출소|지구대|치안센터|주민센터|행정복지센터|자치회관|119안전센터|소방서|우체국|어린이집|보건소|보건지소|변전소';
const FACILITY_END = new RegExp(`(${FACILITY})$`);
const OWNER_END = /(경찰서|소방서)$/;   // 첫 낱말이 이것이고 마지막 낱말이 기관 부속시설이면 그 기관 건물(「서울중랑경찰서 중랑교통정보센터」 → 서울중랑경찰서)
const OWNER_PART = /(교통정보센터|민원센터|민원실|기동대)$/;   // 기관 부속시설 이름만 — 「…앞 상가」 · 「…앞 카센터」 같은 주변 가게는 아니다(넓은 「센터」 금지 · 리뷰 2026-12-13)
const GENERIC_PUBLIC = new RegExp(`^(구립|국공립|시립)?(${FACILITY})$`);   // 이 낱말뿐이면 앞 낱말(동 이름)을 붙인다(앞이 「1」처럼 한 글자면 하나 더)
const BUILDING_PART = /\s*\((본관|별관|신관|구관|본관동|별관동|신관동|[가-하]동|[A-Z]동|\d+동)\)\s*$|\s+(청사|본관|별관|신관|구관)$/;   // 이름 끝의 건물 부분 · 「청사」
const VILLA_NAME = /빌라|빌리지|하우스|맨션|원룸|고시원|고시텔|다세대|다가구|연립|단독주택|빌(?=$|[\s\d(A-Za-z])|홈(?=$|[\s\d(])/;

// 공공 시설이면 간판에 쓸 짧은 이름, 아니면 null. 시설 낱말로 끝나는 괄호가 있으면 그것(「서울중랑경찰서(본관)(먹골파출소)」 → 먹골파출소),
// 아니면 시설 낱말로 끝나는 마지막 낱말(「서울동대문경찰서 이문지구대 청사(본관)」 → 이문지구대 — 그 뒤엔 건물 부분만 올 수 있다), 그 낱말이 일반어뿐이면
// 앞 낱말과 함께(「신사동 주민센터」), 그래도 없으면 첫 낱말이 경찰서 · 소방서이고 마지막 낱말이 부속시설(교통정보센터 · 민원센터 · 민원실 · 기동대)일 때 그 기관 이름
export function publicSignName(name:unknown):string | null {
  if (typeof name !== 'string') return null;
  let s = name.trim();
  for (let prev = ''; prev !== s;) { prev = s; s = s.replace(BUILDING_PART, '').trim() }
  for (const m of s.matchAll(/\(([^()]+)\)/g)) { const inner = m[1]!.trim(); if (FACILITY_END.test(inner)) return inner }
  const words = s.replace(/\([^()]*\)/g, ' ').split(/\s+/).filter(Boolean), last = words.length - 1;
  if (last < 0) return null;
  if (FACILITY_END.test(words[last]!)) {
    let from = last;
    if (GENERIC_PUBLIC.test(words[last]!)) while (from > 0 && words.slice(from, last).join('').length < 2) from--;
    return words.slice(from).join(' ');
  }
  return last > 0 && OWNER_END.test(words[0]!) && OWNER_PART.test(words[last]!) ? words[0]! : null;
}

// 학교 건물이면 옥상 글자 간판에 쓸 학교 이름, 아니면 null(2026-12-13 사용자 「이렇게 건물 위에 이름만 있는 간판」 — 옥상 난간 위 판 없는 입체 글자).
// 국토부 학교 건물은 본관 · 별관 · 체육관이 모두 같은 이름(「서울난우초등학교」)이라 어느 건물인지는 이름으로 못 가른다 — 고르기는 mesh.mts(가장 넓은 것).
// 마지막 낱말이 「…학교」(초 · 중 · 고 · 대학교)일 때만(「학교법인성보학원」 · 「…학교 앞 문구」는 아니다). 건물 부분(본관 · 괄호 동)은 떼고 본다
// 이 줌부터 학교 이름은 옥상 글자 간판이, 그 아래는 지붕 이름표 하나가 맡는다(이름은 어느 줌에서나 한 번만 — 글자 셰이더 buildings.mts · 이름표 roof_labels.mts 가 같은 값)
export const SCHOOL_SIGN_ZOOM = 18;
// 학교 옥상 글자의 글자 사이(글자 높이 비) — 글자 그림(sign_text.mts drawNameCell)과 간판 폭(mesh.mts roofSign)이 같은 값(2026-12-14 사용자 「글자 자간도 좀 띄워줘」)
export const SCHOOL_TRACKING = .3;

export function schoolSignName(name:unknown):string | null {
  if (typeof name !== 'string') return null;
  let s = name.trim();
  for (let prev = ''; prev !== s;) { prev = s; s = s.replace(BUILDING_PART, '').trim() }
  const words = s.replace(/\([^()]*\)/g, ' ').split(/\s+/).filter(Boolean), last = words[words.length - 1];
  return last && last.length >= 4 && /학교$/.test(last) ? last : null;
}

// 간판 이름(publicSignName 결과) → 간판 모습 종류: 1 경찰(파출소 · 지구대 · 치안센터 · 경찰서) · 2 우체국 · 3 소방(119안전센터 · 소방서) · 0 그 밖(주민센터 · 보건소 …
// — 전국 공통 간판 색을 확인 못 해 예전 남색 그대로). 색 · 표시 그림은 sign_text.mts PUBLIC_LOOK · drawNameCell
export const PUBLIC_KIND = { none: 0, police: 1, post: 2, fire: 3 } as const;
export function publicKind(signName:string):number {
  if (/(경찰서|파출소|지구대|치안센터)$/.test(signName)) return PUBLIC_KIND.police;
  if (/우체국$/.test(signName)) return PUBLIC_KIND.post;
  if (/(119안전센터|소방서)$/.test(signName)) return PUBLIC_KIND.fire;
  return PUBLIC_KIND.none;
}
// 간판 왼쪽 표시 칸 폭(이름 글자 그림 px — 글자 높이 40 px 기준, 0 = 칸 없음). 간판 길이(mesh.mts nameSign)와 셰이더의 칸 나누기가 같이 쓴다
export const PUBLIC_MARK_PX = [0, 44, 50, 66];

// 원본 용도가 근린생활시설(03 · 04)인가 — 빌라 이름으로 간판을 빼는 것은 이 두 코드에서만(판매 07 「그린하우스」 등은 그대로)
export function nbhdUse(use:unknown):boolean {
  return typeof use === 'string' && (use.startsWith('03') || use.startsWith('04'));
}

// 이름이 빌라 · 원룸 · 고시원 · 주택류인가(원본이 근생으로 적은 근생빌라 — 간판을 달지 않는다). 이름에 빌딩 · 근린 · 상가가 같이 있으면 상가라 아니다
export function villaName(name:unknown):boolean {
  return typeof name === 'string' && !/빌딩|근린|근생|상가|점포/.test(name) && VILLA_NAME.test(name);   // 「하우스빌딩」 · 「근린시설및다가구주택」은 상가 — 간판 그대로   // 「근린시설및다가구주택」 같은 상가주택은 간판 그대로
}
