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
// 높이를 모르는 큰 건물인가(바깥 윤곽 넓이 m²). 국토부 자료에 높이 · 층수가 빈 아파트 단지가 있다(수락리버시티 …) — 기본값 9 m 로 세우지만
// 「저층」인지는 모르니 저층 늦게 보이기(모드 설정 city.lowRise)로 숨기지 않는다(2026-12-27 — 롤코 줌 17 에서 단지가 바닥만 보였다).
// 작은 것(경비실 · 창고 — 높이 모르는 건물의 절반 남짓이 50 m² 미만)은 저층처럼 숨긴다. 건물 메시(city/mesh.mts)와 지붕 이름표(city/roof_labels.mts)가 같이 쓴다
export const UNKNOWN_HEIGHT_MIN_M2 = 100;
export const isLargeUnknownHeight = (rawHeightM:number, footprintM2:number):boolean => !Number.isFinite(rawHeightM) && footprintM2 >= UNKNOWN_HEIGHT_MIN_M2;
// 바닥 높이(OSM 의 위층만 있는 부분 — 국토부 자료는 늘 땅에서)
export function buildingBaseM(props:BuildingProps):number {
  const base = Number(props.render_min_height);
  return props.render_min_height != null && Number.isFinite(base) && base > 0 ? base : 0;
}
// 도시 팩이 고층을 누를 때(레트로 마을 — 팩 village.squeeze): aboveM 보다 높은 부분은 ratio 만 남긴다. 값이 없으면 높이 그대로.
// 건물 메시(city/mesh.mts) · 지붕 이름표(city/roof_labels.mts) · 해 그림자(본체 updateSun)가 같은 식을 쓴다
export type HeightSqueeze = { aboveM:number; ratio:number } | null | undefined;
export const squeezeHeight = (heightM:number, spec:HeightSqueeze):number => spec && heightM > spec.aboveM ? spec.aboveM + (heightM - spec.aboveM) * spec.ratio : heightM;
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
  const lng = lng0 + cx / (3 * area) / kx, lat = lat0 + cy / (3 * area), inside = insideAt(ring, lng, lat);
  return { lng: inside[0], lat: inside[1], area: Math.abs(area / 2) * 111320 * 111320 };
}
// 무게중심이 건물 밖이면(ㄱ · ㄷ자 학교 · 휜 건물 — 서울난우초등학교 이름이 운동장 땅에 찍혔다 2026-12-13) 그 위도 가로줄이 건물 안을 지나는 가장 긴 구간의 가운데.
// 그 줄이 건물을 안 지나면 위아래 몇 줄을 더 본다. 끝내 못 찾으면 무게중심 그대로
function insideAt(ring:Ring, lng:number, lat:number):[number, number] {
  if (pointInLngLat(ring, lng, lat)) return [lng, lat];
  let south = Infinity, north = -Infinity;
  for (const point of ring) { if (point[1] < south) south = point[1]; if (point[1] > north) north = point[1] }
  for (const at of [lat, ...[.5, .35, .65, .2, .8].map(part => south + (north - south) * part)]) {
    const cross:number[] = [];
    for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
      const [ax, ay] = ring[prev]!, [bx, by] = ring[index]!;
      if ((ay > at) !== (by > at)) cross.push(ax + (bx - ax) * (at - ay) / (by - ay));
    }
    cross.sort((left, right) => left - right);
    let best = -1, width = 0;
    for (let index = 0; index + 1 < cross.length; index += 2) if (cross[index + 1]! - cross[index]! > width) { width = cross[index + 1]! - cross[index]!; best = index }
    if (best >= 0) return [(cross[best]! + cross[best + 1]!) / 2, at];
  }
  return [lng, lat];
}
function pointInLngLat(ring:Ring, lng:number, lat:number):boolean {
  let inside = false;
  for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
    const [ax, ay] = ring[prev]!, [bx, by] = ring[index]!;
    if ((ay > lat) !== (by > lat) && lng < (bx - ax) * (lat - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
// 화면 근처 건물 피처(querySourceFeatures — 경위도 GeoJSON) → 이름표 점: 이름이 쓸 만한 것만, 가장 큰 외곽의 무게중심에(밖이면 건물 안 점 — insideAt).
// 타일 경계에서 잘린 조각 · 같은 이름이 가까이(sameNameM) 여럿이면 넓은 것 하나만. rank 가 작을수록(넓을수록) 먼저 자리를 잡는다.
// label: 이름표 글로 바꾸기(외국어 화면은 로마자 — 부르는 쪽이 준다)
export function buildingNamePoints(found:Iterable<BuildingFeature>, box:{ west:number; east:number; south:number; north:number },
  label:(name:string) => string | null, sameNameM = 80):NamePoint[] {
  return mergeNameSpots([buildingNameSpots(found)], box, label, sameNameM);
}
// 앞 단계 — 건물마다 이름과 점: 화면 자리와 상관없으니 부르는 쪽이 타일마다 한 번만 하고 되쓴다(map/buildings.mts)
type Spot = { lng:number; lat:number; area:number };
export function buildingNameSpots(found:Iterable<BuildingFeature>):{ name:string; spot:Spot }[] {
  const named:{ name:string; spot:Spot }[] = [];
  for (const feature of found) {
    const geometry = feature.geometry, name = buildingLabel(feature.properties?.name);
    if (!geometry || !name) continue;
    const polygons = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : []) as Ring[][];
    let pick:Spot | null = null;
    for (const polygon of polygons) { const centre = polygon[0] && polygon[0].length >= 3 ? ringCentroid(polygon[0]) : null; if (centre && (!pick || centre.area > pick.area)) pick = centre }
    if (pick) named.push({ name, spot: pick });
  }
  return named;
}
// 뒤 단계 — 화면 상자 안의 것만, 가까운 같은 이름은 하나로(타일 차례 그대로 이어 받는다)
export function mergeNameSpots(tiles:Iterable<{ name:string; spot:Spot }[]>, box:{ west:number; east:number; south:number; north:number },
  label:(name:string) => string | null, sameNameM = 80):NamePoint[] {
  const candidates = new Map<string, Spot[]>();
  for (const tile of tiles) for (const { name, spot } of tile) {
    if (spot.lng < box.west || spot.lng > box.east || spot.lat < box.south || spot.lat > box.north) continue;
    const list = candidates.get(name);
    if (list) list.push(spot); else candidates.set(name, [spot]);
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

// 국토부 서버가 200 으로 준 몸통이 정말 벡터 타일인가(2026-12-11 자동 리뷰 — 프록시의 오류 안내 HTML · 잘린 몸통 · 층 안이 깨진 몸통이면
// MapLibre 가 못 읽어 그 자리 건물이 통째로 빠진다). 벡터 타일 꼴(Mapbox Vector Tile 2.1)대로 끝까지 읽어 본다 — 층 · 키 · 값 · 피처 · 태그 번호 · 도형 명령까지,
// 칸마다 정해진 꼴(varint · 길이 있는 칸 …)이고 길이가 제 범위 안에 꼭 맞는가. 그리고 이름이 building 인 층에 피처가 하나라도 있는가.
// 값을 만들지 않고 자리만 훑는다(지도 본 스레드에서 타일마다 한 번 — 신림 z14 327 KB 약 수 ms)
export function isBuildingTile(bytes:Uint8Array):boolean {
  try { return readTile(bytes) } catch { return false }
}
class TileReader {
  declare bytes:Uint8Array; declare at:number;
  constructor(bytes:Uint8Array, at:number) { this.bytes = bytes; this.at = at }
  varint(end:number):number {
    let value = 0, scale = 1;
    for (let count = 0; count < 10; count++) {
      if (this.at >= end) throw new Error('varint 이 범위 밖');
      const byte = this.bytes[this.at++]!;
      value += (byte & 0x7f) * scale; scale *= 128;
      if (byte < 0x80) return value;
    }
    throw new Error('varint 이 너무 길다');
  }
  // 길이 있는 칸의 [시작, 끝]
  span(end:number):[number, number] {
    const size = this.varint(end), start = this.at;
    if (start + size > end) throw new Error('길이가 범위 밖');
    this.at = start + size;
    return [start, this.at];
  }
  // 칸 머리 [번호, 꼴]
  key(end:number):[number, number] {
    const key = this.varint(end), field = Math.floor(key / 8);
    if (!field) throw new Error('칸 번호 0');
    return [field, key % 8];
  }
  skip(wire:number, end:number):void {
    if (wire === 0) this.varint(end);
    else if (wire === 2) this.span(end);
    else if (wire === 1 || wire === 5) { this.at += wire === 1 ? 8 : 4; if (this.at > end) throw new Error('고정 길이 칸이 범위 밖') }
    else throw new Error(`모르는 꼴 ${wire}`);
  }
}
const expectWire = (wire:number, want:number) => { if (wire !== want) throw new Error(`칸 꼴 ${wire} ≠ ${want}`) };
function readTile(bytes:Uint8Array):boolean {
  const reader = new TileReader(bytes, 0);
  let buildings = 0;
  while (reader.at < bytes.length) {
    const [field, wire] = reader.key(bytes.length);
    if (field !== 3) { reader.skip(wire, bytes.length); continue }
    expectWire(wire, 2);
    const [start, end] = reader.span(bytes.length), layer = readLayer(bytes, start, end);
    if (layer.name === 'building') buildings += layer.features;
  }
  return buildings > 0;
}
// 층 하나: 이름(1) · 피처(2) · 키(3) · 값(4) · 판(15) · 범위(5). 피처의 태그 번호는 키 · 값 개수를 다 센 뒤에 본다(층 안 칸 차례는 정해져 있지 않다)
function readLayer(bytes:Uint8Array, start:number, end:number):{ name:string; features:number } {
  const reader = new TileReader(bytes, start), features:[number, number][] = [];
  let name:string | null = null, keys = 0, values = 0;
  while (reader.at < end) {
    const [field, wire] = reader.key(end);
    if (field === 1) { expectWire(wire, 2); const [from, to] = reader.span(end); name = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(from, to)) }
    else if (field === 2) { expectWire(wire, 2); features.push(reader.span(end)) }
    else if (field === 3) { expectWire(wire, 2); reader.span(end); keys++ }
    else if (field === 4) { expectWire(wire, 2); const [from, to] = reader.span(end); readValue(bytes, from, to); values++ }
    else if (field === 5 || field === 15) { expectWire(wire, 0); reader.varint(end) }
    else reader.skip(wire, end);
  }
  if (!name) throw new Error('층 이름이 없다');
  for (const [from, to] of features) readFeature(bytes, from, to, keys, values);
  return { name, features: features.length };
}
// 값 하나: 글자(1) · float(2) · double(3) · int(4) · uint(5) · sint(6) · 참거짓(7)
function readValue(bytes:Uint8Array, start:number, end:number):void {
  const reader = new TileReader(bytes, start), wires = [-1, 2, 5, 1, 0, 0, 0, 0];
  while (reader.at < end) {
    const [field, wire] = reader.key(end);
    if (field < wires.length) expectWire(wire, wires[field]!);
    reader.skip(wire, end);
  }
}
// 피처 하나: id(1) · 태그(2 — 키 번호 · 값 번호 짝) · 종류(3) · 도형(4 — 명령 MoveTo 1 · LineTo 2 는 점마다 수 둘, ClosePath 7 은 수 없이)
function readFeature(bytes:Uint8Array, start:number, end:number, keys:number, values:number):void {
  const reader = new TileReader(bytes, start);
  while (reader.at < end) {
    const [field, wire] = reader.key(end);
    if (field === 1 || field === 3) { expectWire(wire, 0); reader.varint(end) }
    else if (field === 2) {
      expectWire(wire, 2);
      const [from, to] = reader.span(end);
      readTags(bytes, from, to, keys, values);
    }
    else if (field === 4) { expectWire(wire, 2); const [from, to] = reader.span(end); readGeometry(bytes, from, to) }
    else reader.skip(wire, end);
  }
}
function readTags(bytes:Uint8Array, start:number, end:number, keys:number, values:number):void {
  const reader = new TileReader(bytes, start);
  while (reader.at < end) {
    if (reader.varint(end) >= keys) throw new Error('태그 키 번호가 없는 키');
    if (reader.varint(end) >= values) throw new Error('태그 값 번호가 없는 값');
  }
}
function readGeometry(bytes:Uint8Array, start:number, end:number):void {
  const reader = new TileReader(bytes, start);
  while (reader.at < end) {
    const command = reader.varint(end), id = command & 7, count = Math.floor(command / 8);
    if (id === 1 || id === 2) for (let index = 0; index < count * 2; index++) reader.varint(end);
    else if (id !== 7) throw new Error(`모르는 도형 명령 ${id}`);
  }
}
