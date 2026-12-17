// 공공 상가정보 가게의 층 — 층 칸(floor)은 층정보 원본 글자다(운영 타일 2026-12-16 강남 · 태릉 · 광화문 · 성수 z16 3×3 읽음):
//  빈 칸(칸 없음) 9604 · "1" 5865 · 숫자 "2"~"37" · "B1"~"B4" 209 · "지" 145 · "반지층" 1 · 이상값("8279" · "701" · "B203" …) 몇 개.
//  빈 칸은 지도 이름표에서 1층으로 본다(map/shops.mts — 빈 칸 46 %). 가게 목록 시트는 확인된 층만 쓴다(sortShops) — 그 층으로 묶고 모르는 가게는 끝에(groupByFloor).
// 고르기 · 셈만 둔다(Node 시험이 읽는다) — 그리기는 ui/building_shops_sheet.tsx
import { tr } from '../i18n/index.mts';
import { APT_MIN_FLOORS } from './building_use.mts';

export type FloorKind = 'under' | 'ground' | 'upper' | 'unknown';
export interface Floor { kind:FloorKind; level:number; label:string }   // level: 차례(B2 = -2 · 1층 = 1 · 2층 = 2) · label: 화면 글(「B1」 · 「지하」 · 「2층」 — 지금 화면 언어)

const MAX_FLOOR = 130;   // 이보다 큰 숫자는 층이 아니다(호수 · 잘못 넣은 값 — "701" · "8279")
const MAX_BASEMENT = 9;   // B10 이상은 호수로 본다("B203" · "B307")

// 층 칸 글자 → 층. 빈 칸은 unknown(지도 이름표는 따로 1층으로 본다 — isGroundFloor)
export function readFloor(floor:unknown):Floor {
  const text = typeof floor === 'string' ? floor.trim() : typeof floor === 'number' ? String(floor) : '';
  if (!text) return { kind: 'unknown', level: 0, label: '' };
  const basement = /^B0*(\d{1,2})$/i.exec(text);
  if (basement) {
    const depth = Number(basement[1]);
    if (depth >= 1 && depth <= MAX_BASEMENT) return { kind: 'under', level: -depth, label: `B${depth}` };
  }
  if (text === '지' || text === '지하') return { kind: 'under', level: -1, label: tr('지하') };
  if (text === '반지층' || text === '반지하') return { kind: 'under', level: -0.5, label: tr('반지하') };
  const above = /^0*(\d{1,3})$/.exec(text);
  if (above) {
    const level = Number(above[1]);
    if (level === 1) return { kind: 'ground', level: 1, label: tr('{n}층', { n: 1 }) };
    if (level >= 2 && level <= MAX_FLOOR) return { kind: 'upper', level, label: tr('{n}층', { n: level }) };
  }
  return { kind: 'unknown', level: 0, label: '' };
}

// 지도 이름표에서 1층으로 보는 층 칸(빈 칸 포함 — 빈 칸 46 %)
export const GROUND_FLOORS = ['', '1', '01'];
export const isGroundFloor = (floor:unknown):boolean => GROUND_FLOORS.includes(typeof floor === 'string' ? floor.trim() : '');

// 한 건물에서 같은 상호 · 지점으로 합쳐질 기록들의 종류 맞추기(2026-12-17 글로리서울안과의원 — 소매(2층) · 의원(층 없음) 두 기록이라 먼저 온 소매 그림으로 나왔다):
//  그중 병원 · 약국(인허가를 받아야 여는 업종)이 있으면 모두 그 종류로. 층은 기록마다 그대로 — sortShops 가 아는 층을 모은다.
//  종류 거르기 앞에서 부른다(뒤에 부르면 층을 아는 기록이 먼저 빠진다). 한 건물 가게만 넘긴다 — 다른 건물의 같은 이름은 다른 가게다
const LICENSED = ['hospital', 'pharmacy'];
export function sameShopKind<T extends { name:string; branch:string; icon:string; cat?:unknown }>(shops:readonly T[]):T[] {
  const licensed = new Map<string, T>();
  for (const shop of shops) { const key = `${shop.name}|${shop.branch}`; if (LICENSED.includes(shop.icon) && !licensed.has(key)) licensed.set(key, shop) }
  return shops.map(shop => { const sure = licensed.get(`${shop.name}|${shop.branch}`); return sure ? { ...shop, icon: sure.icon, cat: sure.cat } : shop });
}

// 시트 목록: 가게들 → 이름 차례(상호 → 지점) 한 줄 목록 — 층 묶기는 아래 groupByFloor.
//  같은 상호 · 지점은 하나만(타일 경계에서 겹쳐 온다 · 한 건물에 같은 이름 가게가 층마다 있어도 한 줄 — 층 글은 모아 낮은 층부터)
// 확인된 층(2026-12-16 사용자 「층수 아는거 있으면 리스트에」 · 정확도 우선 — 모르면 안 적는다): 층 칸을 읽은 값(readFloor) 중
//  지하 · 1층은 그대로, 2층 이상은 건물 지상 층수(buildingFloors — 국토부 건물 floors)를 알고 그 안일 때만.
//  운영 타일 2026-12-16(강남역 · 성수역 z16.5): 건물 층수를 아는 2층 이상 값 중 층수를 넘는 것이 강남 119/4251 · 성수 285/1716
//  (지상 1층 건물에 「9」 — 가게 점이 같은 지번 다른 건물에 붙었거나 호수를 적은 것)이라 확인 못 하는 위층 값은 적지 않는다
export interface ListShop { name:string; branch:string; icon:string; floors:string[]; level:number | null }   // floors: 층 글(낮은 층부터) · level: 그중 가장 낮은 층의 차례(readFloor — 모르면 null)
export interface ShopInput { name:string; branch:string; icon:string; floor?:unknown }
export function sortShops(shops:Iterable<ShopInput>, buildingFloors:number = 0):ListShop[] {
  const found = new Map<string, { shop:ListShop; levels:Map<string, number> }>();
  for (const shop of shops) {
    const key = `${shop.name}|${shop.branch}`;
    let entry = found.get(key);
    if (!entry) { entry = { shop: { name: shop.name, branch: shop.branch, icon: shop.icon, floors: [], level: null }, levels: new Map() }; found.set(key, entry) }
    const floor = readFloor(shop.floor);
    const sure = floor.kind === 'under' || floor.kind === 'ground' || (floor.kind === 'upper' && buildingFloors > 0 && floor.level <= buildingFloors);
    if (sure) entry.levels.set(floor.label, floor.level);
  }
  return [...found.values()].map(({ shop, levels }) => { const sorted = [...levels].sort((one, two) => one[1] - two[1]); return { ...shop, floors: sorted.map(([label]) => label), level: sorted[0]?.[1] ?? null } })
    .sort((one, two) => one.name.localeCompare(two.name, 'ko') || one.branch.localeCompare(two.branch, 'ko'));
}

// 목록을 층으로 묶기(2026-12-17 사용자 「층별로 정리해줘」): 낮은 층부터(지하 → 1층 → 2층 …), 층 안은 받은 차례(sortShops — 이름순) 그대로.
//  여러 층을 쓰는 가게는 가장 낮은 층에 한 번(줄 수가 머리의 「가게 N곳」과 같게) · 층을 모르는 가게는 맨 끝 「층 정보 없음」.
//  아는 층이 하나도 없으면 제목 없는 묶음 하나(label '') — 「층 정보 없음」만 덩그러니 적지 않는다. 글이 다르면(「B1」 · 「지하」) 따로 묶는다(「지하」가 몇 층인지 모른다)
export interface FloorGroup { label:string; shops:ListShop[] }
export function groupByFloor(shops:readonly ListShop[]):FloorGroup[] {
  const groups = new Map<string, { level:number; shops:ListShop[] }>(), unknown:ListShop[] = [];
  for (const shop of shops) {
    const label = shop.floors[0];
    if (label === undefined || shop.level === null) { unknown.push(shop); continue }
    const group = groups.get(label);
    if (group) group.shops.push(shop); else groups.set(label, { level: shop.level, shops: [shop] });
  }
  const known = [...groups].sort(([one, first], [two, second]) => first.level - second.level || (one < two ? -1 : 1)).map(([label, group]) => ({ label, shops: group.shops }));
  return unknown.length ? [...known, { label: known.length ? tr('층 정보 없음') : '', shops: unknown }] : known;
}

// 가게 시트 머리 띠 두 줄(2026-12-17 사용자 확정 「추천으로 진행」 — 8차 화면 + 9차 C 섞기):
//  첫 줄 = 건물 이름 → 이름이 없으면(빈 칸 · 「1」 「00」처럼 숫자만) 공통 말(buildingWord) · 둘째 줄 「가게 N곳 · 지상 N층」(층수 모르면 「가게 N곳」).
//  공통 말도 못 채우면 첫 줄 「가게 N곳」 · 둘째 줄 「지상 N층」(층수도 모르면 둘째 줄 없음). N곳은 목록 줄 수(상호 · 지점이 같으면 한 번 — sortShops)
export interface KindShop { name:string; branch:string; icon:string; cat?:unknown }
export function headLines(name:unknown, use:unknown, floors:number, shops:readonly KindShop[]):{ title:string; sub:string } {
  const unique = uniqueShops(shops), count = tr('가게 {n}곳', { n: unique.length });
  const realName = typeof name === 'string' && !/^[\d\s]*$/.test(name) ? name.trim() : '';
  const title = realName || buildingWord(use, floors, unique);
  if (title) return { title, sub: floors > 0 ? tr('가게 {n}곳 · 지상 {floors}층', { n: unique.length, floors }) : count };
  return { title: count, sub: floors > 0 ? tr('지상 {floors}층', { floors }) : '' };
}
const uniqueShops = (shops:readonly KindShop[]):KindShop[] => [...new Map(shops.map(shop => [`${shop.name}|${shop.branch}`, shop])).values()];

// 이름 없는 건물의 공통 말(9차 C 섞기): 상가류 용도(근린생활 03 · 04 · 판매 07)나 용도 칸이 없으면 가게 종류 —
//  2곳 이상이 같은 종류이고 그게 절반 이상이면 「병원 건물」처럼 그 종류, 아니면 용도 말(「상가 건물」 · 용도 칸도 없으면 없음).
//  나머지 용도(업무 · 공장 · 주택 …)는 용도 말. 못 채우면 null
// 운영 타일 2026-12-17 셈(강남 · 성수 · 광화문 z16.6 · 가게 있는 이름 없는 건물 476채): 채움 446(94%) — 못 채운 것은 대부분 용도 칸 없음
export function buildingWord(use:unknown, floors:number, shops:readonly KindShop[]):string | null {
  const prefix = typeof use === 'string' && use.length >= 2 ? use.slice(0, 2) : null;
  if (prefix === null || SHOP_USES.includes(prefix)) return sureKindWord(shops) ?? useWord(prefix, floors);
  return useWord(prefix, floors);
}
const aptWord = (floors:number):string => floors >= APT_MIN_FLOORS ? tr('아파트') : tr('빌라');
const SHOP_USES = ['03', '04', '07'];
// 용도 말: 주용도 코드 앞 두 자리(map/building_use.mts BY_PREFIX — 건축법 시행령 별표1 차례) · 공동주택(02)은 층수로 아파트 · 빌라(같은 파일 APT_MIN_FLOORS)
function useWord(prefix:string | null, floors:number):string | null {
  if (prefix === '02') return floors > 0 ? aptWord(floors) : null;   // 층수를 모르면 아파트인지 빌라인지 모른다 — 말 없음(첫 줄 「가게 N곳」)
  const words:Record<string, string> = { '01': tr('주택'), '03': tr('상가 건물'), '04': tr('상가 건물'), '07': tr('상가 건물'), '10': tr('교육 건물'), '14': tr('업무 건물'),
    '15': tr('숙박 건물'), '17': tr('공장 건물'), '18': tr('창고 건물'), '20': tr('자동차 시설') };
  return prefix === null ? null : words[prefix] ?? null;
}
// 가게 종류: 카페(map/shops.mts shopIcon — 소분류) 아니면 상가정보 대분류(pipeline/build_kr_shops.py 머리 주석). 같은 수면 이 차례(카페 · 음식 · 소매 먼저)
const KIND_ORDER = ['cafe', 'I2', 'G2', 'Q1', 'I1', 'S2', 'P1', 'R1', 'M1', 'N1', 'L1'];
function sureKindWord(shops:readonly KindShop[]):string | null {
  const counts = new Map<string, number>();
  for (const shop of shops) { const kind = shop.icon === 'cafe' ? 'cafe' : String(shop.cat ?? ''); counts.set(kind, (counts.get(kind) ?? 0) + 1) }
  const rank = (kind:string):number => { const at = KIND_ORDER.indexOf(kind); return at < 0 ? KIND_ORDER.length : at };
  const [top] = [...counts].sort((one, two) => two[1] - one[1] || rank(one[0]) - rank(two[0]));
  if (!top || top[1] < 2 || top[1] * 2 < shops.length) return null;
  const words:Record<string, string> = { cafe: tr('카페 건물'), I2: tr('음식점 건물'), G2: tr('상점 건물'), Q1: tr('병원 건물'), I1: tr('숙박 건물'), S2: tr('생활 서비스 건물'),
    P1: tr('학원 건물'), R1: tr('운동 · 여가 건물'), M1: tr('사무실 건물'), N1: tr('시설관리 · 임대 건물'), L1: tr('부동산 건물') };
  return words[top[0]] ?? null;
}

const M_PER_DEG = 111_320;   // 위도 1도 m
const LNG_M_PER_DEG = M_PER_DEG * Math.cos(37.5 * Math.PI / 180);   // 경도 1도 m — 수도권 가운데 위도 하나로 고정(점마다 cos 를 쓰면 칸이 기운 평행사변형이 된다)
// 거리 칸(경도 · 위도를 m 로 나눈 칸 — 땅에 박혀 있어 지도를 옮겨도 같은 칸)
const cellOf = ([lng, lat]:readonly [number, number], cellM:number):string =>
  `${Math.floor(lng * LNG_M_PER_DEG / cellM)}/${Math.floor(lat * M_PER_DEG / cellM)}`;

// 지도에서 뺄 가게 열쇠(상호|지점): 건물마다 1층 대표 하나(차례 rank → 이름)만 남기고 나머지 1층 가게 · 지하상가로 본 가게를 뺀다.
//  열쇠가 글자라 같은 상호 · 지점이 여러 자리에 있으면 같이 빠진다 — 보여야 하는 가게(건물 대표 · 건물 면 밖 1층 가게 중 지하상가가 아닌 것)의 열쇠는 끝에 다시 살린다
//  ring: 가게 점이 든 건물 면 번호(없으면 -1) · mall: 지하상가로 본 가게 · at: 가게 점(경도, 위도)
//  cellM(2026-12-16 사용자 「순위 높은 것만 남겨」 → 「순위 + 70 m 마다 하나」): 0 보다 크면 그렇게 남은 가게 중 순위 0(1층 음식 · 소매)만,
//  그것도 cellM 칸(경도 · 위도를 m 로 나눈 칸)마다 하나(rank → 이름). 칸은 땅에 박혀 있어 지도를 옮겨도 고른 가게가 그대로다
export interface PlacedShop { key:string; name:string; rank:number; floor:unknown; ring:number; mall:boolean; at:readonly [number, number] }
export function hiddenShopKeys(shops:Iterable<PlacedShop>, cellM:number = 0):string[] {
  const hidden = new Set<string>(), loose:PlacedShop[] = [], best = new Map<number, PlacedShop>();
  const wins = (shop:PlacedShop, kept:PlacedShop | undefined):boolean => !kept || shop.rank < kept.rank || (shop.rank === kept.rank && shop.name < kept.name);
  for (const shop of shops) {
    if (shop.mall) { hidden.add(shop.key); continue }
    if (!isGroundFloor(shop.floor)) continue;   // (지하 · 위층은 지도 필터가 뺀다)
    if (shop.ring < 0) { loose.push(shop); continue }
    const kept = best.get(shop.ring);
    if (wins(shop, kept)) { if (kept) hidden.add(kept.key); best.set(shop.ring, shop) }
    else hidden.add(shop.key);
  }
  let shown = [...best.values(), ...loose];
  // 칸 고르기에서 떨어진 열쇠(2026-12-16 PR #378 자동 리뷰): 열쇠가 글자라 다른 칸의 같은 열쇠 대표를 살리면 떨어진 가게도 같이 산다 —
  //  타일에 가게 위치 번호가 없어(이슈 20261216-syung-가게-타일-위치-번호) 같은 열쇠가 칸마다 엇갈리면 그 열쇠는 다 숨긴다(빈틈 막기 · 그 칸 대표가 빠질 수 있다)
  const cellDropped = new Set<string>();
  if (cellM > 0) {
    const cells = new Map<string, PlacedShop>();
    for (const shop of shown) {
      if (shop.rank > 0) { cellDropped.add(shop.key); continue }
      const cell = cellOf(shop.at, cellM), kept = cells.get(cell);
      if (wins(shop, kept)) { if (kept) cellDropped.add(kept.key); cells.set(cell, shop) }
      else cellDropped.add(shop.key);
    }
    shown = [...cells.values()];
  }
  const shownKeys = new Set(shown.map(shop => shop.key));
  return [...new Set([...[...hidden].filter(key => !shownKeys.has(key)), ...cellDropped])].sort();
}
// 바탕 지도(OpenFreeMap · OpenMapTiles 꼴 poi) 가게 중 「순위 0」 업종 — 상가정보 순위 0(음식 I2 · 소매 G2)에 맞는 class(map/layers.mts POI_KINDS 카페 · 음식 · 가게 묶음에서
//  미용실(hairdresser — 상가정보는 개인서비스 S2 · 순위 1)만 뺀 것). OSM 타일은 층 칸(level)이 거의 없어(강남 z16 9993곳 중 271곳 · 2026-12-16) 층은 보지 않는다
export const OSM_FIRST_CLASSES:readonly string[] = ['cafe', 'bakery', 'ice_cream', 'restaurant', 'fast_food', 'bar', 'beer', 'shop', 'grocery', 'clothing_store', 'convenience',
  'butcher', 'alcohol_shop', 'jewelry', 'furniture', 'florist', 'hardware', 'mobile_phone', 'music', 'optician', 'shoe', 'toys', 'books', 'gift', 'electronics', 'sports', 'cosmetics'];
// class shop 은 OSM shop=* 의 나머지를 다 받아 서비스업이 섞인다 — 상가정보 개인서비스(S2 · 순위 1)에 맞는 subclass 는 순위 0 에서 뺀다
//  (강남 z16 타일 shop 중 beauty 723 · massage 15 — 화면 남은 OSM 가게 70곳 중 네일 · 미용 17곳 · 2026-12-16)
export const OSM_SERVICE_SUBCLASSES:readonly string[] = ['beauty', 'massage', 'hairdresser', 'tailor', 'locksmith', 'copyshop', 'laundry', 'dry_cleaning', 'travel_agency', 'tattoo'];
// 줄이는 대상 class(map/layers.mts POI_KINDS — 카페 · 음식 · 가게 그림이 붙는 것): 그 밖(경찰 · 도서관 · 우체국 · 종교 · 학교 · 병원 …)은 줄이지 않고 그대로 보인다
export const OSM_REDUCED_CLASSES:readonly string[] = [...OSM_FIRST_CLASSES, 'hairdresser'];
const osmFirst = (shop:OsmShop):boolean => OSM_FIRST_CLASSES.includes(shop.cls) && !OSM_SERVICE_SUBCLASSES.includes(shop.sub);
// 지도에 남길 바탕 지도 가게 번호(2026-12-16 사용자 「OSM 이름표도 같이 줄여」 — 상가정보와 같은 기준): 순위 0 업종(osmFirst)만, cellM 칸마다 하나.
//  칸 안 차례: 타일 rank(OpenMapTiles — 타일 안 중요도, 작을수록 앞 · 지금 층의 symbol-sort-key) → 이름 → 번호. 같은 번호가 타일 경계로 여러 번 와도 하나
export interface OsmShop { id:number | string; name:string; cls:string; sub:string; rank:number; at:readonly [number, number] }
//  firstOnly false: 상단 줄에서 가게 종류를 골랐다(부르는 쪽이 그 종류로 이미 걸렀다 — 미용실처럼 순위 0 이 아닌 업종도 남긴다)
export function keptOsmShops(shops:Iterable<OsmShop>, cellM:number, firstOnly:boolean = true):(number | string)[] {
  const cells = new Map<string, OsmShop>();
  const wins = (shop:OsmShop, kept:OsmShop | undefined):boolean => !kept || shop.rank < kept.rank
    || (shop.rank === kept.rank && (shop.name < kept.name || (shop.name === kept.name && String(shop.id) < String(kept.id))));
  for (const shop of shops) {
    if (firstOnly && !osmFirst(shop)) continue;
    const cell = cellOf(shop.at, cellM), kept = cells.get(cell);
    if (wins(shop, kept)) cells.set(cell, shop);
  }
  return [...new Set([...cells.values()].map(shop => shop.id))].sort((one, two) => String(one).localeCompare(String(two)));
}

// 줌 → 거리 칸(m): 16~17 70 m · 17~18 40 m · 18 부터는 칸 없이 지금처럼(1층 · 건물마다 하나 · 순위 가리지 않음)
//  (강남역 · 성수 · 태릉 z16 이름표 23 · 44 · 59 → 9 · 19 · 35 — 계획서 20261216 잰 값)
export function shopCellM(zoom:number):number {
  if (zoom >= 18) return 0;
  return zoom >= 17 ? 40 : 70;
}

// 점이 다각형(바깥 고리) 안인가 — 경도 · 위도 그대로(건물 한 채 크기라 왜곡은 상관없다)
export function insideRing(point:readonly [number, number], ring:readonly (readonly number[])[]):boolean {
  let inside = false;
  for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
    const [ax, ay] = ring[index] as [number, number], [bx, by] = ring[prev] as [number, number];
    if ((ay > point[1]) !== (by > point[1]) && point[0] < (bx - ax) * (point[1] - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

// 눈에서 손가락 밑 땅까지 곧은 줄이 처음 닿는 높이(m) — 고리를 base~top 으로 세운 기둥에. 안 닿으면 null.
//  클수록 눈에 가깝다(건물 여럿이 겹치면 높은 차례가 앞). eye 는 눈 바로 밑 땅 자리, eyeM 은 눈 높이
export function heightOnSight(eye:readonly [number, number], eyeM:number, ground:readonly [number, number], ring:readonly (readonly number[])[], base:number, top:number):number | null {
  if (!(eyeM > 0) || top < base) return null;
  const at = (meters:number):[number, number] => [ground[0] + (eye[0] - ground[0]) * meters / eyeM, ground[1] + (eye[1] - ground[1]) * meters / eyeM];
  const high = Math.min(top, eyeM), from = at(high), to = at(base);
  if (insideRing(from, ring)) return high;   // 지붕
  const runX = to[0] - from[0], runY = to[1] - from[1];
  let first = Infinity;   // 벽: 위(0)에서 아래(1)로 내려오며 처음 만나는 변
  for (let index = 0; index < ring.length; index++) {
    const one = ring[index]!, two = ring[(index + 1) % ring.length]!, sideX = two[0]! - one[0]!, sideY = two[1]! - one[1]!, cross = runX * sideY - runY * sideX;
    if (!cross) continue;
    const gapX = one[0]! - from[0], gapY = one[1]! - from[1], along = (gapX * sideY - gapY * sideX) / cross, side = (gapX * runY - gapY * runX) / cross;
    if (along >= 0 && along <= 1 && side >= 0 && side <= 1 && along < first) first = along;
  }
  return first === Infinity ? null : high - (high - base) * first;
}
// 고리를 바깥으로 넓히기(누른 건물 칠하기 — ui/building_shops.mts): 바탕 3D 건물과 같은 벽 자리에 겹쳐 그리면 두 벽이 앞뒤를 다퉈
//  지도를 끌 때 벽에 줄무늬가 깜빡였다(2026-12-16 강남 재현). 꼭짓점마다 두 변의 바깥 법선을 합친 쪽으로 meters 만큼(뾰족한 모서리는 MITER_MAX 배까지).
//  경도 · 위도 고리(닫힌 고리 — 끝점 = 첫 점 · 아니어도 된다) → 같은 꼴의 고리
const MITER_MAX = 3;
export function grownRing(ring:readonly (readonly number[])[], meters:number):[number, number][] {
  const closed = ring.length > 1 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1];
  // 이어진 같은 점은 하나로(자료 고리에 겹친 꼭짓점이 있으면 길이 0 변의 법선이 틀려 그 자리가 3배까지 튀어나온다)
  const points = (closed ? ring.slice(0, -1) : ring).map(([lng, lat]) => [lng!, lat!] as [number, number])
    .filter((point, index, all) => { const next = all[(index + 1) % all.length]!; return all.length === 1 || point[0] !== next[0] || point[1] !== next[1] });
  const count = points.length;
  if (count < 3) return ring.map(([lng, lat]) => [lng!, lat!]);
  const lngM = M_PER_DEG * Math.cos(points[0]![1] * Math.PI / 180);
  const local = points.map(([lng, lat]) => [lng * lngM, lat * M_PER_DEG] as [number, number]);
  // 넓이 부호로 방향(반시계 > 0) — 바깥 법선은 반시계면 변 방향의 오른쪽
  let area = 0;
  for (let index = 0; index < count; index++) { const [ax, ay] = local[index]!, [bx, by] = local[(index + 1) % count]!; area += ax * by - bx * ay }
  const side = area > 0 ? 1 : -1;
  const normal = (from:[number, number], to:[number, number]):[number, number] => {
    const dx = to[0] - from[0], dy = to[1] - from[1], length = Math.hypot(dx, dy) || 1;
    return [side * dy / length, -side * dx / length];
  };
  const grown = local.map((point, index) => {
    const before = normal(local[(index - 1 + count) % count]!, point), after = normal(point, local[(index + 1) % count]!);
    const sumX = before[0] + after[0], sumY = before[1] + after[1], sumLength = Math.hypot(sumX, sumY);
    if (sumLength < 1e-9) return [point[0] + before[0] * meters, point[1] + before[1] * meters] as [number, number];   // (되돌아가는 변)
    const cos = (sumX * before[0] + sumY * before[1]) / sumLength, reach = Math.min(meters / Math.max(cos, 1e-9), meters * MITER_MAX);
    return [point[0] + sumX / sumLength * reach, point[1] + sumY / sumLength * reach] as [number, number];
  });
  // 넓힌 고리가 자기와 겹치면(폭 1.2 m 미만 홈 — 홈 두 벽이 뒤집혀 윗변이 되돌아 겹친다 · 2026-12-16 PR #379 리뷰) 원래 고리 그대로.
  //  그런 건물만 끌 때 벽 깜빡임이 남는다(드문 모양 — 다각형 합치기는 새 버그 위험이라 안 한다)
  if (selfTouches(grown)) return ring.map(([lng, lat]) => [lng!, lat!]);
  const lngLat = grown.map(([x, y]) => [x / lngM, y / M_PER_DEG] as [number, number]);
  return closed ? [...lngLat, lngLat[0]!] : lngLat;
}

// 닫힌 고리(끝점 반복 없음)의 이웃 아닌 두 변이 만나거나(교차 · 닿음 · 같은 줄 겹침) 하는지 — 건물 고리 수십~수백 점 · 누를 때 한 번이라 모든 쌍을 본다
const TOUCH_M = 1e-6;
function selfTouches(points:readonly [number, number][]):boolean {
  const count = points.length;
  const turn = (from:[number, number], to:[number, number], at:[number, number]) => {
    const value = (to[0] - from[0]) * (at[1] - from[1]) - (to[1] - from[1]) * (at[0] - from[0]);
    return Math.abs(value) < TOUCH_M ? 0 : Math.sign(value);
  };
  const within = (from:[number, number], to:[number, number], at:[number, number]) =>
    Math.min(from[0], to[0]) - TOUCH_M <= at[0] && at[0] <= Math.max(from[0], to[0]) + TOUCH_M && Math.min(from[1], to[1]) - TOUCH_M <= at[1] && at[1] <= Math.max(from[1], to[1]) + TOUCH_M;
  const meet = (start1:[number, number], end1:[number, number], start2:[number, number], end2:[number, number]) => {
    const turn1 = turn(start1, end1, start2), turn2 = turn(start1, end1, end2), turn3 = turn(start2, end2, start1), turn4 = turn(start2, end2, end1);
    if (turn1 * turn2 < 0 && turn3 * turn4 < 0) return true;
    return (turn1 === 0 && within(start1, end1, start2)) || (turn2 === 0 && within(start1, end1, end2))
      || (turn3 === 0 && within(start2, end2, start1)) || (turn4 === 0 && within(start2, end2, end1));
  };
  for (let first = 0; first < count; first++) {
    for (let second = first + 2; second < count; second++) {
      if (first === 0 && second === count - 1) continue;   // (첫 변과 끝 변은 이웃)
      if (meet(points[first]!, points[(first + 1) % count]!, points[second]!, points[(second + 1) % count]!)) return true;
    }
  }
  return false;
}
