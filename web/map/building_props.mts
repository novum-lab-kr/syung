// 지도 건물 한 채의 값(높이 · 이름표 글) — 지도 · 해 그림자 · 열차 깊이(첫 화면)와 도시 건물 Worker(city/mesh.mts)가 같이 쓴다.
// 그래서 DOM · 지도 · 다른 화면 파일을 import 하지 않는다(Worker 에서도 읽힌다 · Node 시험이 그대로 부른다).
// 건물 자료는 둘이다(map/buildings.mts 가 타일마다 하나를 고른다): 국토교통부 GIS건물통합정보(서버 /api/buildings — 칸 name · floors · height,
// 피처 id 없음)와 그 밖의 OpenFreeMap(OpenMapTiles 꼴 — 칸 render_height · render_min_height · hide_3d, OSM id).

export type BuildingProps = Readonly<Record<string, unknown>>;

// 높이 규칙(2026-12-11 사용자 답 「이상하면 층수로」): 높이가 있으면 높이 — 단 층수가 있고 층당 10 m 를 넘으면 층수 × 3.2 m,
// 높이가 없으면 층수 × 3.2 m, 둘 다 없으면 OSM render_height, 그것도 없으면 모름(NaN — 쓰는 쪽이 기본값을 고른다)
export const FLOOR_M = 3.2;
export const MAX_M_PER_FLOOR = 10;
const positive = (value:unknown):number => { const n = Number(value); return value != null && Number.isFinite(n) && n > 0 ? n : NaN };
export function buildingHeightM(props:BuildingProps):number {
  const height = positive(props.height), floors = positive(props.floors);
  if (height > 0 && !(floors > 0 && height / floors > MAX_M_PER_FLOOR)) return height;
  if (floors > 0) return floors * FLOOR_M;
  const osm = Number(props.render_height);
  return props.render_height != null && Number.isFinite(osm) ? osm : NaN;
}
// 바닥 높이(OSM 의 위층만 있는 부분 — 국토부 자료는 늘 땅에서)
export function buildingBaseM(props:BuildingProps):number {
  const base = Number(props.render_min_height);
  return props.render_min_height != null && Number.isFinite(base) && base > 0 ? base : 0;
}
// 같은 규칙의 지도 스타일 식(bm-bld3d · 값이 없으면 missingM). to-number 는 없는 값을 0 으로 읽는다
export function buildingHeightExpr(missingM:number):unknown[] {
  const height = ['to-number', ['get', 'height'], 0], floors = ['to-number', ['get', 'floors'], 0];
  return ['case',
    ['all', ['>', height, 0], ['!', ['all', ['>', floors, 0], ['>', ['/', height, ['max', floors, 1]], MAX_M_PER_FLOOR]]]], height,
    ['>', floors, 0], ['*', floors, FLOOR_M],
    ['to-number', ['coalesce', ['get', 'render_height'], missingM], missingM]];
}

// 건물 이름표로 쓸 이름(2026-12-11 사용자 답 「걸러낸다」): 2글자 미만 · 숫자 · 기호뿐 · 동 번호뿐(가동 · 101동 · A동 · 제1동)
// · 쓰임새 이름뿐(다세대주택 · 근린생활시설 … 앞의 「역삼동」 같은 동 이름 · 「1433-127」 같은 번지 · 괄호 안 설명은 떼고 본다)
// · 「…씨」 집주인 이름 · 「…공사」 공사 안내 · 번지 · 도로명 주소뿐인 것 · 괄호 짝이 안 맞아 잘린 이름(「섭)」)은 null. (「신림동 1433-127 제1종근린생활시설 (김귀옥)」처럼 번지 · 쓰임새 뒤에 사람 이름이 붙은 것도 빠진다)
const SYMBOLS_ONLY = /^[\p{N}\p{P}\p{S}\s]+$/u;
const UNIT_ONLY = /^제?(?:\d+|[A-Za-z]{1,2}|[가-힣]|에이|비|씨|디|이|에프)(?:-?\d+)?[동호]$/;
// 쓰임새 낱말(긴 것 먼저 — 어느 차례든 결과는 같다). 「근린생활시설」은 앞에 「제1종」 · 「2종」이 붙은 꼴도
const USE_WORDS = ['근린생활시설', '근생', '다세대주택', '다가구주택', '단독주택', '공동주택', '연립주택', '주택', '다세대', '다가구', '연립', '일반음식점', '휴게음식점', '음식점',
  '사무소', '사무실', '업무시설', '창고시설', '창고', '공장', '상가', '점포', '주차장', '경비실', '관리동', '관리사무소', '부속건물', '부속동', '화장실', '기계실', '전기실',
  '노유자시설', '교육연구시설', '판매시설', '숙박시설', '위락시설', '종교시설', '의료시설', '운동시설', '축사', '차고', '오피스텔', '아파트', '빌라', '원룸', '도시형생활주택',
  '근생시설', '빌딩', '임대주택', '복합주택', '다중주택'].flatMap(word => word === '근린생활시설' ? ['제1종', '제2종', '1종', '2종', ''].map(kind => kind + word) : [word])
  .sort((left, right) => right.length - left.length);
// 글 전체가 쓰임새 낱말(뒤에 「용」 하나 붙을 수 있다)을 이어 붙인 것뿐인가 — 「근생주택」 · 「다가구용단독주택」.
// 정규식 (낱말용?)+ 은 「다세대주택」을 한 낱말로도 「다세대」+「주택」으로도 읽어 끝에 다른 글자가 오면 되짚기가 지수로 늘어
// 지도가 멈출 수 있다(2026-12-11 리뷰) — 뒤에서부터 「여기서부터 끝까지 낱말로만 나뉘나」를 자리마다 한 번씩만 셈한다
function useName(text:string):boolean {
  if (!text) return false;
  const fits = new Array<boolean>(text.length + 1).fill(false);
  fits[text.length] = true;
  for (let at = text.length - 1; at >= 0; at--) {
    fits[at] = USE_WORDS.some(word => {
      if (!text.startsWith(word, at)) return false;
      const end = at + word.length;
      return fits[end] || (text[end] === '용' && fits[end + 1] === true);
    });
  }
  return fits[0] === true;
}
export function buildingLabel(name:unknown):string | null {
  if (typeof name !== 'string') return null;
  const text = name.trim().replace(/\s+/g, ' ');
  if ([...text].length < 2 || SYMBOLS_ONLY.test(text)) return null;
  const bare = text.replace(/\s/g, '');
  if (UNIT_ONLY.test(bare)) return null;
  if ((bare.match(/\(/g)?.length ?? 0) !== (bare.match(/\)/g)?.length ?? 0)) return null;
  if (/(?:신축|증축|개축|재축|대수선|건축|조성|철거|보수|리모델링|온실|가설)공사$/.test(bare)) return null;   // 「…신축공사」 — 공사 안내(「한국전력공사」 같은 이름은 남긴다)
  let plain = text.replace(/^(?:[가-힣]{1,4}[시도]\s)?[가-힣]{1,4}[시구군]\s/, '').replace(/\s/g, ''); while (/\([^()]*\)/.test(plain)) plain = plain.replace(/\([^()]*\)/g, '');   // 괄호 안(겹친 괄호까지)
  plain = plain.replace(/(?:신축|증축)$/, '')   // 「… 신축」(앞의 「서울시 강남구 」는 띄어 쓴 것만 — 붙여 쓰면 「교육연구시설」과 못 가른다)
    .replace(/^[가-힣]{2,5}(?:(?:동|로|길|가)산?\d+(?:-\d+)?|산?\d+-\d+)(?:번지)?/, '')   // 「신림동 1433-127」 · 「역삼 601-12」 · 「문성로 205-2」 — 번지 · 도로명 주소
    .replace(/^[가-힣]{1,4}동(?=.)/, '').replace(/^(?:[가-힣]{2,4}|[A-Za-z])씨(?=.)/, '');   // 앞의 동 이름 · 「윤선자씨」(집주인 이름)
  const parts = plain.split(/및|,|·|\/|&/).filter(Boolean);
  const useOnly = (part:string) => useName(part) || useName(part.replace(/(?:제?\d+|[A-Za-z]|[가-힣])[동호]$/, ''));   // 「다세대주택나동」
  if (!parts.length || parts.every(useOnly)) return null;
  return text;
}

// 화면 둘레(경위도 상자 + padM 미터)와 외곽선이 겹치는가: 해 그림자 · 열차 깊이가 querySourceFeatures(받아 둔 타일 전부)를 다 돌지 않게.
// 국토부 건물은 OSM 보다 약 15배 촘촘해 둘레 밖까지 돌면 지도가 멈출 때마다 멈칫한다(2026-12-11 리뷰).
// 첫 꼭짓점 하나가 아니라 외곽선 상자로 본다 — 긴 건물의 한쪽 끝만 화면에 있어도 그 건물 그림자 · 벽이 빠지지 않게(2026-12-11 자동 리뷰)
export function nearBox(box:{ west:number; east:number; south:number; north:number }, padM:number):(ring:readonly (readonly number[])[]) => boolean {
  const dLat = padM / 111320, dLng = padM / (111320 * Math.cos((box.south + box.north) / 2 * Math.PI / 180));
  const west = box.west - dLng, east = box.east + dLng, south = box.south - dLat, north = box.north + dLat;
  return ring => {
    let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const point of ring) {
      const lng = point[0]!, lat = point[1]!;
      if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng; if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
    return maxLng >= west && minLng <= east && maxLat >= south && minLat <= north;
  };
}

export interface BuildingFeature { geometry:{ type:string; coordinates?:unknown } | null; properties:BuildingProps | null }
export interface NamePoint { type:'Feature'; geometry:{ type:'Point'; coordinates:[number, number] }; properties:{ name:string; label:string; rank:number } }
type Ring = [number, number][];
function ringCentroid(ring:Ring):{ lng:number; lat:number; area:number } | null {
  let area = 0, cx = 0, cy = 0;
  const [lng0, lat0] = ring[0] ?? [0, 0], kx = Math.cos(lat0 * Math.PI / 180);   // 첫 점 기준(큰 경위도 그대로 곱하면 자릿수가 모자란다) · 경도 간격을 위도에 맞춰 줄인 평면(m 에 비례)
  for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
    const ax = (ring[prev]![0] - lng0) * kx, ay = ring[prev]![1] - lat0, bx = (ring[index]![0] - lng0) * kx, by = ring[index]![1] - lat0, cross = ax * by - bx * ay;
    area += cross; cx += (ax + bx) * cross; cy += (ay + by) * cross;
  }
  if (!area) return null;
  return { lng: lng0 + cx / (3 * area) / kx, lat: lat0 + cy / (3 * area), area: Math.abs(area / 2) * 111320 * 111320 };
}
// 화면 근처 건물 피처(querySourceFeatures — 경위도 GeoJSON) → 이름표 점: 이름이 쓸 만한 것만, 가장 큰 외곽의 무게중심에.
// 타일 경계에서 잘린 조각 · 같은 이름이 가까이(sameNameM) 여럿이면 넓은 것 하나만. rank 가 작을수록(넓을수록) 먼저 자리를 잡는다.
// label: 이름표 글로 바꾸기(외국어 화면은 로마자 — 부르는 쪽이 준다)
export function buildingNamePoints(found:Iterable<BuildingFeature>, box:{ west:number; east:number; south:number; north:number },
  label:(name:string) => string | null, sameNameM = 80):NamePoint[] {
  type Spot = { lng:number; lat:number; area:number };
  const candidates = new Map<string, Spot[]>();
  for (const feature of found) {
    const geometry = feature.geometry, name = buildingLabel(feature.properties?.name);
    if (!geometry || !name) continue;
    const polygons = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []) as Ring[][];
    let pick:Spot | null = null;
    for (const polygon of polygons) { const centre = polygon[0] && polygon[0].length >= 3 ? ringCentroid(polygon[0]) : null; if (centre && (!pick || centre.area > pick.area)) pick = centre }
    if (!pick || pick.lng < box.west || pick.lng > box.east || pick.lat < box.south || pick.lat > box.north) continue;
    const list = candidates.get(name);
    if (list) list.push(pick); else candidates.set(name, [pick]);
  }
  // 같은 이름은 넓은 것부터 자리를 잡고, 이미 잡은 점에서 sameNameM 안의 것은 버린다 — 받은 차례와 상관없이 같은 결과(넓이가 같으면 경도 · 위도 차례)
  const best = new Map<string, Spot[]>();
  for (const [name, spots] of candidates) {
    spots.sort((left, right) => right.area - left.area || left.lng - right.lng || left.lat - right.lat);
    const kept:Spot[] = [];
    for (const spot of spots) {
      const kx = Math.cos(spot.lat * Math.PI / 180);
      if (kept.every(other => Math.hypot((other.lng - spot.lng) * kx, other.lat - spot.lat) * 111320 >= sameNameM)) kept.push(spot);
    }
    best.set(name, kept);
  }
  const points:NamePoint[] = [];
  for (const [name, kept] of best) {
    const text = label(name);
    if (!text) continue;
    for (const spot of kept) points.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [spot.lng, spot.lat] }, properties: { name, label: text, rank: -Math.round(spot.area) } });
  }
  return points;
}

// 국토부 서버가 200 으로 준 몸통이 정말 벡터 타일인가(2026-12-11 자동 리뷰 — 프록시의 오류 안내 HTML · 잘린 몸통이면 MapLibre 가 못 읽어
// 그 자리 건물이 통째로 빠진다). 맨 바깥만 훑는다: 칸이 모두 「층(3번 · 길이 있는 칸)」이고 길이가 몸통 끝에 꼭 맞으며, 그중 이름이 building 인 층이 있는가.
// 층 안쪽은 MapLibre 가 읽는다(바깥 길이가 맞으면 잘린 몸통은 여기서 걸린다)
export function isBuildingTile(bytes:Uint8Array):boolean {
  const varint = (from:number):[number, number] | null => {
    let value = 0, scale = 1;
    for (let at = from; at < bytes.length && at < from + 8; at++) {
      const byte = bytes[at]!;
      value += (byte & 0x7f) * scale; scale *= 128;
      if (byte < 0x80) return [value, at + 1];
    }
    return null;
  };
  const layerName = (start:number, end:number):string | null => {   // 층 안의 1번 칸(이름 — 길이 있는 칸)
    let at = start;
    while (at < end) {
      const key = varint(at); if (!key) return null;
      const wire = key[0] % 8; at = key[1];
      if (wire === 0) { const skip = varint(at); if (!skip) return null; at = skip[1]; continue }
      if (wire !== 2) return null;
      const size = varint(at); if (!size || size[1] + size[0] > end) return null;
      if (key[0] >>> 3 === 1) return new TextDecoder().decode(bytes.subarray(size[1], size[1] + size[0]));
      at = size[1] + size[0];
    }
    return null;
  };
  let at = 0, building = false;
  while (at < bytes.length) {
    const key = varint(at); if (!key || key[0] !== (3 << 3 | 2)) return false;
    const size = varint(key[1]); if (!size) return false;
    const end = size[1] + size[0]; if (end > bytes.length) return false;
    if (!building && layerName(size[1], end) === 'building') building = true;
    at = end;
  }
  return building;
}
