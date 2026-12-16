// 공공 상가정보 가게의 층 — 층 칸(floor)은 층정보 원본 글자다(운영 타일 2026-12-16 강남 · 태릉 · 광화문 · 성수 z16 3×3 읽음):
//  빈 칸(칸 없음) 9604 · "1" 5865 · 숫자 "2"~"37" · "B1"~"B4" 209 · "지" 145 · "반지층" 1 · 이상값("8279" · "701" · "B203" …) 몇 개.
//  빈 칸은 지도 이름표에서 1층으로 본다(map/shops.mts — 빈 칸 46 %). 층 목록(시트)에서는 「층 모름」으로 따로 둔다.
// 고르기 · 셈만 둔다(Node 시험이 읽는다) — 그리기는 ui/building_shops_sheet.tsx
import { tr } from '../i18n/index.mts';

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

// 시트 목록: 가게들 → 층마다 한 묶음(지하 깊은 층 → 1층 → 위층 → 층 모름), 묶음 안은 이름 차례. 같은 이름 · 지점 · 층은 하나만(타일 경계에서 겹쳐 온다)
export interface FloorShop { name:string; icon:string; floor:unknown }
export interface FloorGroup { label:string; kind:FloorKind; shops:{ name:string; icon:string }[] }
export function groupByFloor(shops:Iterable<FloorShop>):FloorGroup[] {
  const groups = new Map<string, FloorGroup & { level:number }>(), seen = new Set<string>();
  for (const shop of shops) {
    const floor = readFloor(shop.floor), key = floor.kind === 'unknown' ? 'unknown' : floor.label;   // (「지」 · 「B1」 은 따로 — 같은 층인지 모른다)
    const seenKey = `${key}|${shop.name}`;
    if (seen.has(seenKey)) continue;
    seen.add(seenKey);
    let group = groups.get(key);
    if (!group) { group = { label: floor.kind === 'unknown' ? tr('층 모름') : floor.label, kind: floor.kind, level: floor.kind === 'unknown' ? Infinity : floor.level, shops: [] }; groups.set(key, group) }
    group.shops.push({ name: shop.name, icon: shop.icon });
  }
  return [...groups.values()].sort((one, two) => one.level - two.level)
    .map(({ label, kind, shops: list }) => ({ label, kind, shops: list.sort((one, two) => one.name.localeCompare(two.name, 'ko')) }));
}

// 지도에서 뺄 가게 열쇠(상호|지점): 건물마다 1층 대표 하나(차례 rank → 이름)만 남기고 나머지 1층 가게 · 지하상가로 본 가게를 뺀다.
//  열쇠가 글자라 같은 상호 · 지점이 여러 자리에 있으면 같이 빠진다 — 보여야 하는 가게(건물 대표 · 건물 면 밖 1층 가게 중 지하상가가 아닌 것)의 열쇠는 끝에 다시 살린다
//  ring: 가게 점이 든 건물 면 번호(없으면 -1) · mall: 지하상가로 본 가게
export interface PlacedShop { key:string; name:string; rank:number; floor:unknown; ring:number; mall:boolean }
export function hiddenShopKeys(shops:Iterable<PlacedShop>):string[] {
  const hidden = new Set<string>(), shown = new Set<string>(), best = new Map<number, PlacedShop>();
  for (const shop of shops) {
    if (shop.mall) { hidden.add(shop.key); continue }
    if (!isGroundFloor(shop.floor)) continue;   // (지하 · 위층은 지도 필터가 뺀다)
    if (shop.ring < 0) { shown.add(shop.key); continue }
    const kept = best.get(shop.ring);
    if (!kept || shop.rank < kept.rank || (shop.rank === kept.rank && shop.name < kept.name)) { if (kept) hidden.add(kept.key); best.set(shop.ring, shop) }
    else hidden.add(shop.key);
  }
  for (const shop of best.values()) shown.add(shop.key);
  return [...hidden].filter(key => !shown.has(key)).sort();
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
