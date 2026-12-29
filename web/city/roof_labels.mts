// 지붕 이름표(심시티 — 국토부 건물일 때): 건물 · 가게 · 큰 곳 이름을 도시 건물 지붕 높이에 우리 캔버스로 그린다.
// MapLibre 6.11 의 symbol 층은 이름표에 높이를 줄 수 없어, 도시 모드에선 땅 높이 이름표가 도시 건물(불투명) 밑에 깔려 거의 안 보였다
// (2026-12-10 「가려져야 할 이름 노출」 뒤 건물 밑으로 내린 것 — 본체 placeShopLabels). 그래서 켜져 있는 동안은 세 층(bm-label-bld · shop · poi)을
// 숨기고 같은 자료 · 같은 글 · 같은 색을 여기서 그린다:
//  · 자리: 그 점을 담은 건물 중 가장 높은 것의 지붕(도시 건물과 같은 높이 규칙 · 자라기 · 폰 먼 곳 가라앉기 · 저층 늦게 보이기). 건물 밖이면 땅
//  · 가림: 지붕 점에서 카메라 쪽으로 광선을 걸어 더 높은 건물 바닥 안을 지나면 뺀다(앞 건물 벽에 남의 이름이 붙지 않게)
//  · 겹침: 큰 곳 → 가게 → 건물 차례(지도 층 "위가 먼저"와 같다), 같은 묶음 안은 전에 보이던 것 → rank. 역 팻말 자리는 피한다
//  · 층: 지도 캔버스(도시 건물)와 열차 캔버스 사이 — 열차 · 고가 노선 · 나무 · 차는 전처럼 이름표를 덮는다(2026-12-13 사용자 결정 「열차·노선이 위」)
// 고르기 · 셈(격자 · 가림 · 겹침 · 줄 나누기)은 위쪽 순수 함수 — Node 시험(tests/roof_labels.test.mjs)이 그대로 부른다.
// 모드 코드 묶음(본체 loadModeKit)으로 받는다 — 첫 화면에서 받지 않는다.
import type { Map as MapLibre, FilterSpecification } from 'maplibre-gl';
import { buildingHeightM, isLargeUnknownHeight, squeezeHeight, type BuildingProps, type HeightSqueeze } from '../map/building_props.mts';
import { schoolSignName, SCHOOL_SIGN_ZOOM } from '../map/building_use.mts';   // 학교 건물 이름(옥상 글자 간판과 같은 판정)
import { lang } from '../i18n/index.mts';
import { placeLookFor, type PlaceLook } from '../lib/station_signs.mts';   // 레트로 도트 이름(다른 모드는 null — 아래 글자 그대로)
import { createTileReader, createTileStamp, joinStamps, type TileReader, type TileStamp } from '../map/tile_stamp.mts';
import { pickTag, splitPicked, type PickTag } from '../map/shops.mts';
import { cityGrow, cityFarFade, smoothstep } from './zoom_gate.mts';
import { RoofLabelGL, type LabelImage, type LabelPiece, type LabelSprite } from './roof_label_gl.mts';

const EARTH_M = 40075016.686;   // 적도 둘레(MapLibre MercatorCoordinate 와 같은 값)
export const mercX = (lng:number):number => (180 + lng) / 360;
export const mercY = (lat:number):number => (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;
// 메르카토르 1 단위 = 몇 m 의 역수(그 위도에서 1 m 가 메르카토르로 얼마)
export const mercPerMeter = (lat:number):number => 1 / (EARTH_M * Math.cos(lat * Math.PI / 180));

// ── 건물 격자 ─────────────────────────────────────────────────────────────
// 바닥 하나(외곽선 — 메르카토르 x,y 차례) · 상자 · 높이(m, 이미 기본값 · 최저값을 맞춘 값) · 저층 여부(lowRise)
export interface Footprint { ring:Float64Array; x0:number; y0:number; x1:number; y1:number; h:number; low:boolean }
// 타일 하나의 건물 바닥들(범위 · 높이 규칙을 보기 전 — raw 는 자료의 높이 그대로). 타일이 화면에 있는 동안 되쓴다
type RawFootprint = Omit<Footprint, 'h' | 'low'> & { raw:number };
const packFootprints = (features:{ geometry:GeoJSON.Geometry; properties:Record<string, unknown> }[]):RawFootprint[] => {
  const found:RawFootprint[] = [];
  for (const { geometry, properties } of features) {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
    const raw = buildingHeightM(properties as BuildingProps);
    for (const polygon of polygons) {
      const outer = polygon[0];
      if (!outer || outer.length < 3) continue;
      const ring = new Float64Array(outer.length * 2);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      outer.forEach((point, index) => {
        const x = mercX(point[0]!), y = mercY(point[1]!); ring[index * 2] = x; ring[index * 2 + 1] = y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      });
      found.push({ ring, x0, y0, x1, y1, raw });
    }
  }
  return found;
};
// 윤곽 넓이(메르카토르 단위² — 첫 꼭짓점 기준이라 자릿수를 잃지 않는다)
function ringArea(ring:Float64Array):number {
  let twice = 0; const ox = ring[0]!, oy = ring[1]!;
  for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) twice += (ring[prev]! - ox) * (ring[index + 1]! - oy) - (ring[index]! - ox) * (ring[prev + 1]! - oy);
  return Math.abs(twice) / 2;
}
export function pointInRing(ring:Float64Array, x:number, y:number):boolean {
  let inside = false;
  for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) {
    const ax = ring[prev]!, ay = ring[prev + 1]!, bx = ring[index]!, by = ring[index + 1]!;
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
// 선분 (x,y)+(dx,dy)·t 가 바닥 테두리를 처음 지나는 t(tMin~tMax 안 · 없으면 null)
export function entryT(ring:Float64Array, x:number, y:number, dx:number, dy:number, tMin:number, tMax:number):number | null {
  let best = Infinity;
  for (let index = 0, prev = ring.length - 2; index < ring.length; prev = index, index += 2) {
    const ax = ring[prev]!, ay = ring[prev + 1]!, ex = ring[index]! - ax, ey = ring[index + 1]! - ay, denom = dx * ey - dy * ex;
    if (denom === 0) continue;   // 나란한 변(스치기만 한다)
    const qx = ax - x, qy = ay - y, t = (qx * ey - qy * ex) / denom, along = (qx * dy - qy * dx) / denom;
    if (along >= 0 && along <= 1 && t >= tMin && t <= tMax && t < best) best = t;
  }
  return best === Infinity ? null : best;
}
// 높이 배율(자라기 · 가라앉기 · 저층) — 그리는 때마다 바뀐다
export type HeightScale = (footprint:Footprint) => number;
export class BuildingGrid {
  declare cell:number; declare cells:Map<number, Footprint[]>; declare maxH:number; declare count:number;
  constructor(cell:number) { this.cell = cell; this.cells = new Map(); this.maxH = 0; this.count = 0 }
  key(ix:number, iy:number):number { return ix * 1048576 + iy }
  add(footprint:Footprint):void {
    const C = this.cell;
    for (let ix = Math.floor(footprint.x0 / C); ix <= Math.floor(footprint.x1 / C); ix++) for (let iy = Math.floor(footprint.y0 / C); iy <= Math.floor(footprint.y1 / C); iy++) {
      const key = this.key(ix, iy), list = this.cells.get(key);
      if (list) list.push(footprint); else this.cells.set(key, [footprint]);
    }
    if (footprint.h > this.maxH) this.maxH = footprint.h;
    this.count++;
  }
  // 그 점을 담은 건물 중 지금 가장 높은 것(없으면 null)
  roofAt(x:number, y:number, scale:HeightScale):Footprint | null {
    let best:Footprint | null = null, bestH = 0;
    for (const footprint of this.cells.get(this.key(Math.floor(x / this.cell), Math.floor(y / this.cell))) ?? []) {
      if (x < footprint.x0 || x > footprint.x1 || y < footprint.y0 || y > footprint.y1) continue;
      const h = footprint.h * scale(footprint);
      if (h > bestH && pointInRing(footprint.ring, x, y)) { best = footprint; bestH = h }
    }
    return best;
  }
  // 지붕점 (x,y,zM) 에서 카메라(cx,cy,czM)로 가는 광선이 그보다 높은 건물을 지나는가. mpu: 1 m 의 메르카토르 길이
  // 지나는 칸을 차례로 따라가며(DDA) 건물마다 바닥 테두리에 처음 들어서는 점의 광선 높이를 건물 높이와 견준다 — 광선은 올라가기만 하니 들어서는 점이 가장 낮다
  // (일정 간격으로 걷던 것은 얇은 모서리 사이로 빠졌다 — 2 m 간격에 명동 2개 · 0.25 m 에도 종로 1개)
  blocked(x:number, y:number, zM:number, cx:number, cy:number, czM:number, mpu:number, scale:HeightScale):boolean {
    const dx = cx - x, dy = cy - y, distM = Math.hypot(dx, dy) / mpu, rise = czM - zM;
    if (!(distM > 0) || rise <= 0 || zM >= this.maxH) return false;
    const tEnd = Math.min(1, (this.maxH - zM) / rise), tMin = .05 / distM;   // 어떤 건물보다 높아지는 곳까지 · 제자리(5 cm)는 빼고
    const C = this.cell, stepX = Math.sign(dx), stepY = Math.sign(dy), seen = new Set<Footprint>();
    let ix = Math.floor(x / C), iy = Math.floor(y / C);
    const lastX = Math.floor((x + dx * tEnd) / C), lastY = Math.floor((y + dy * tEnd) / C);
    const deltaX = stepX ? C / Math.abs(dx) : Infinity, deltaY = stepY ? C / Math.abs(dy) : Infinity;
    let tx = stepX ? ((ix + (stepX > 0 ? 1 : 0)) * C - x) / dx : Infinity, ty = stepY ? ((iy + (stepY > 0 ? 1 : 0)) * C - y) / dy : Infinity;
    for (;;) {
      for (const footprint of this.cells.get(this.key(ix, iy)) ?? []) {
        if (seen.has(footprint)) continue;
        seen.add(footprint);
        const h = footprint.h * scale(footprint);
        if (h <= zM) continue;
        const t = entryT(footprint.ring, x, y, dx, dy, tMin, tEnd);
        if (t !== null && zM + rise * t < h) return true;
      }
      if (ix === lastX && iy === lastY) return false;
      if (tx < ty) { if (tx > tEnd) return false; ix += stepX; tx += deltaX } else { if (ty > tEnd) return false; iy += stepY; ty += deltaY }
    }
  }
}

// ── 겹침 ───────────────────────────────────────────────────────────────────
export interface Box { left:number; top:number; right:number; bottom:number }
// 차례대로 자리를 잡는다 — 앞서 잡은 상자 · 피할 상자와 겹치면 뺀다. 화면을 칸으로 나눠 가까운 상자만 본다. 잡은 것의 차례 번호를 돌려준다
// skip: 앞서 잡은 것(차례 번호)을 보고 빼기로 하면 참
export function placeBoxes(boxes:readonly Box[], avoid:readonly Box[] = [], cellPx = 64, skip?:(index:number, placed:readonly number[]) => boolean):number[] {
  const cells = new Map<number, Box[]>(), placed:number[] = [];
  const span = (box:Box, visit:(key:number) => boolean | void):boolean => {
    for (let ix = Math.floor(box.left / cellPx); ix <= Math.floor(box.right / cellPx); ix++) for (let iy = Math.floor(box.top / cellPx); iy <= Math.floor(box.bottom / cellPx); iy++) if (visit(ix * 65536 + iy)) return true;
    return false;
  };
  const hits = (one:Box, two:Box) => one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom;
  const put = (box:Box) => { span(box, key => { const list = cells.get(key); if (list) list.push(box); else cells.set(key, [box]) }) };
  for (const box of avoid) put(box);
  boxes.forEach((box, index) => {
    if (span(box, key => cells.get(key)?.some(other => hits(box, other)))) return;
    if (skip?.(index, placed)) return;
    put(box); placed.push(index);
  });
  return placed;
}

// ── 줄 나누기 ──────────────────────────────────────────────────────────────
// 띄어쓰기에서만 나눈다(지도 text-max-width 와 같은 뜻 — 넓이 maxPx 를 넘으면 다음 줄). 한 낱말이 길면 그대로 한 줄
export function wrapText(text:string, maxPx:number, measure:(part:string) => number):string[] {
  const words = text.split(' ').filter(Boolean), lines:string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > maxPx) { lines.push(line); line = word } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// ── 고르는 차례 ────────────────────────────────────────────────────────────
export type LabelKind = 'poi' | 'shop' | 'bld';
export const KIND_ORDER:Record<LabelKind, number> = { poi: 0, shop: 1, bld: 2 };
export interface Ranked { kind:LabelKind; rank:number; id:string }
// 큰 곳 → 가게 → 건물, 같은 묶음 안은 전에 보이던 것 → rank 작은 것 → id(같은 결과)
export function labelOrder(shown:ReadonlySet<string>):(one:Ranked, two:Ranked) => number {
  return (one, two) => KIND_ORDER[one.kind] - KIND_ORDER[two.kind] || Number(shown.has(two.id)) - Number(shown.has(one.id)) || one.rank - two.rank || (one.id < two.id ? -1 : one.id > two.id ? 1 : 0);
}

// ── 학교 이름 ──────────────────────────────────────────────────────────────
// 학교 · 대학 점(OSM — 차례 8 이하는 큰 곳 층, 그 밖은 가게 층에 온다)은 학교 땅 가운데라 운동장 땅에 찍힌다(2026-12-13 사용자 「학교는 건물 위에 무슨 학교 라고 써주고」).
// 같은 이름의 건물 이름 점(국토부 — 같은 이름 건물이 80 m 넘게 떨어지면 점이 여럿, building_props.mts sameNameM)이 near 안에 있으면 학교 이름표를 가장 가까운 그 자리(지붕)로
// 옮기고 near 안의 같은 이름 건물 이름표는 모두 뺀다 — 두 번 나오던 것(사용자 「초등학교는 왜 두번 작성되져있고」 2026-12-13). 학교 점이 없는 학교 건물 이름도 near 안에서
// 차례(rank — 넓은 것)가 앞선 하나만. 이렇게 남은 학교 이름표는 signed — 가까이서는 옥상 글자 간판(mesh.mts roofSign)이 이름을 대신해 숨긴다(SCHOOL_SIGN_ZOOM).
// 지운 차례 번호를 돌려준다
export interface NamedSpot { kind:LabelKind; text:string; x:number; y:number; rank?:number; school?:boolean; signed?:boolean }
export function snapSchools(list:NamedSpot[], near:number):Set<number> {
  const byText = new Map<string, number[]>(), drop = new Set<number>();
  list.forEach((spot, index) => { if (spot.kind !== 'bld') return; const found = byText.get(spot.text); if (found) found.push(index); else byText.set(spot.text, [index]) });
  for (const spot of list) {
    if (spot.kind === 'bld' || !spot.school) continue;
    const x = spot.x, y = spot.y, same = (byText.get(spot.text) ?? []).filter(index => !drop.has(index) && Math.hypot(list[index]!.x - x, list[index]!.y - y) <= near);
    if (!same.length) continue;
    let best = same[0]!; for (const index of same) if (Math.hypot(list[index]!.x - x, list[index]!.y - y) < Math.hypot(list[best]!.x - x, list[best]!.y - y)) best = index;
    spot.x = list[best]!.x; spot.y = list[best]!.y; spot.signed = true;
    for (const index of same) drop.add(index);
  }
  const schoolBld = list.map((spot, index) => index).filter(index => !drop.has(index) && list[index]!.kind === 'bld' && schoolSignName(list[index]!.text))
    .sort((one, two) => (list[one]!.rank ?? 0) - (list[two]!.rank ?? 0) || one - two);
  for (const index of schoolBld) {
    if (drop.has(index)) continue;
    const spot = list[index]!; spot.signed = true;
    for (const other of byText.get(spot.text)!) if (other !== index && !drop.has(other) && Math.hypot(list[other]!.x - spot.x, list[other]!.y - spot.y) <= near) drop.add(other);
  }
  return drop;
}

// ── 지도에 붙이기 ──────────────────────────────────────────────────────────
const LAYERS:Record<LabelKind, string> = { poi: 'bm-label-poi', shop: 'bm-label-shop', bld: 'bm-label-bld' };   // 모양(색 · 줌)을 읽는 층
// 자료를 모으고 숨기는 층: 가게는 OSM 층과 공공 상가정보 층(map/shops.mts — 서버 자료가 있을 때만 생긴다) 둘이 같은 묶음
const SOURCES:readonly (readonly [LabelKind, string])[] = [['poi', 'bm-label-poi'], ['shop', 'bm-label-shop'], ['shop', 'bm-label-shop-kr'], ['bld', 'bm-label-bld']];
const PAD:Record<LabelKind, number> = { poi: 2, shop: 2, bld: 4 };   // 이름표 둘레 여백 px
const KEEP = 'roof-keep-';   // 자료 받기만 하는 보이지 않는 층 이름 앞머리
const SCHOOL = new Set(['school', 'college']);   // OSM 학교 · 대학 class(큰 곳 층 · 가게 층 어느 쪽이든)
const SCHOOL_NEAR_M = 300;   // 학교 점에서 같은 이름 건물을 찾는 거리(학교 땅 한 변 — 신림 학교들 100~250 m)
const TWIN_M = 500;   // 레트로: 이 거리 안의 같은 이름은 하나만
const LIFT_M = .5;   // 지붕 바로 위
const FADE_MS = 200;
const PLACE_MS = 120;   // 움직이는 동안 가림 · 겹침을 다시 셈하는 간격(위치는 매 프레임)
// 폰 방향으로 지도가 도는 동안(안드로이드만 — 본체 turning): 지도 돌리기가 프레임마다 easeTo 라 moveend 도 프레임마다 와 가림 검사가 매 프레임 돌았다(심시티 z16 회전 렌더 초당 10번 · 2026-12-21 12단계 잼).
//  도는 동안은 moveend 로 바로 다시 셈하지 않고 이 간격으로만 — 멈추면 모으기(COLLECT_WAIT_MS)가 다시 셈한다
const TURN_PLACE_MS = 400;
const FONT = '"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif';
interface Candidate extends Ranked { x:number; y:number; text:string; icon:string | null; school?:boolean; signed?:boolean }
interface Shown { c:Candidate; sx:number; sy:number; size:number; lines:string[]; width:number; box:Box }
// 글자 하나씩 떼어 그려도 모양이 같은 글(한글 · 한자 · 가나 · 라틴 · 숫자 · 부호). 이어 쓰거나 합쳐지는 글자가 있으면 줄째 한 그림
const APART = /^[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}가-힣ㄱ-ㆎ\p{N}\p{P}\p{Sc}\p{Sm}\p{Zs}]*$/u;
const PHASES = 2, SOON_READ = 12;   // 글자 자리는 반 화소까지 맞춘다 · 한 장에 이름 몇 개의 글자를 미리 살피나
interface Look { color:string; halo:string; haloWidth:number; opacity:number }
export interface RoofLabelsDeps {
  map:MapLibre; phone:boolean;
  before:HTMLElement;   // 이 캔버스 바로 앞에 끼운다(열차 캔버스 — 열차 · 고가 노선 · 역 팻말이 이름표 위)
  poiText:(props:BuildingProps) => string | null;   // 가게 · 큰 곳 글(화면 언어 — 본체가 지도 층과 같은 규칙으로)
  poiKind:(props:Readonly<Record<string, unknown>>) => string;   // 종류 아이콘(OSM class · 상가정보 kind — map/layers.mts poiKind)
  heights:() => { minH:number; missingH:number; squeeze?:HeightSqueeze };   // 도시 팩 높이 기본값(missingHeightM · minimumHeightM)
  lowRise:() => { maxHeightM:number; zoom:readonly [number, number] } | null;
  turning:() => boolean;   // 폰 방향으로 지도가 도는 중(안드로이드만 참 — 아이폰은 늘 거짓이라 그대로)
  away:() => boolean;   // 폰 방향으로 지도 돌리기가 켜진 동안 가게 이름표와 같이 숨긴다(아이폰 · 안드로이드 · 끄면 거짓 — 본체 placesAway · 17단계)
}
// 멈추거나 타일이 온 뒤 이름 후보를 다시 모으기까지 기다리는 시간 — 모으기(건물 모양 풀기)가 휴대폰 이동 중 가장 큰 몫이라(2026-12-14 잼 약 15%) 잇단 이동 · 타일 도착을 한 번으로 묶는다(150 → 400 ms · 사용자 선택 M1)
const COLLECT_WAIT_MS = 400;
export interface RoofLabelStats { on:boolean; candidates:number; buildings:number; onScreen:number; hidden:number; placed:number; collectMs:number; placeMs:number; sprites?:{ count:number; bytes:number } }
// 계산 범위: 화면 + 사방 절반 여백(메르카토르) · 그 위도의 1 m
export interface Area { west:number; east:number; north:number; south:number; mpu:number }
// 읽은 점 → 범위 안 후보(타일 경계에서 겹쳐 오는 같은 점은 하나만 · 학교 이름은 같은 이름 건물 지붕으로).
// 새 객체로 낸다 — snapSchools 가 자리를 고치므로, 다시 쓸 읽은 점은 그대로 남게
export function nearby(lists:Iterable<Iterable<Candidate>>, { west, east, north, south, mpu }:Area):Candidate[] {
  const candidates:Candidate[] = [], seen = new Set<string>();
  for (const points of lists) for (const point of points) {
    if (point.x < west || point.x > east || point.y < north || point.y > south || seen.has(point.id)) continue;
    seen.add(point.id); candidates.push({ ...point });
  }
  const drop = snapSchools(candidates, SCHOOL_NEAR_M * mpu);
  return drop.size ? candidates.filter((_, index) => !drop.has(index)) : candidates;
}

export class RoofLabels {
  declare deps:RoofLabelsDeps; declare canvas:HTMLCanvasElement; declare pen:CanvasRenderingContext2D;
  declare on:boolean; declare grid:BuildingGrid; declare candidates:Candidate[]; declare dirty:boolean; declare timer:ReturnType<typeof setTimeout> | 0;
  declare lastM:number[] | null; declare placedAt:number; declare placed:Shown[]; declare alpha:Map<string, number>; declare fading:boolean; declare frameAt:number;
  declare leaving:Map<string, Shown>; declare measures:Map<string, { lines:string[]; width:number }>; declare icons:Map<string, HTMLCanvasElement | null>; declare shown:boolean; declare stat:RoofLabelStats; declare lookKey:string;
  declare stampOf:TileStamp; declare readTiles:TileReader; declare gridDone:string | null; declare pointsDone:string | null; declare read:Map<string, { key:string; points:Candidate[] }>;
  declare texts:Map<string, LabelPiece[]>; declare images:Map<string, LabelImage>; declare soon:Candidate[]; declare soonKey:string; declare soonOf:Candidate[] | null; declare style:string;   // 이름 → 그림 조각 · 글자 그림 · 글자를 미리 만들 후보
  declare glass:RoofLabelGL | null;   // 열차 캔버스에 그리는 쪽(첫 그리기에서 만든다)
  declare pixel:PlaceLook | null; declare pr:number; declare sweep:boolean;   // 도트 이름 모양(레트로만) · 화소 배율 · 안 보이는 이름 그림을 지울 차례
  constructor(deps:RoofLabelsDeps) {
    this.deps = deps; this.on = false; this.grid = new BuildingGrid(1); this.candidates = []; this.dirty = false; this.timer = 0;
    this.lastM = null; this.placedAt = 0; this.placed = []; this.alpha = new Map(); this.fading = false; this.frameAt = 0;
    this.leaving = new Map(); this.measures = new Map(); this.icons = new Map(); this.shown = false; this.lookKey = '';
    this.pixel = null; this.pr = 1; this.sweep = false; this.glass = null;
    this.texts = new Map(); this.images = new Map(); this.soon = []; this.soonKey = ''; this.soonOf = null; this.style = '';
    this.stampOf = createTileStamp(deps.map); this.readTiles = createTileReader(deps.map); this.gridDone = null; this.pointsDone = null; this.read = new Map();
    this.stat = { on: false, candidates: 0, buildings: 0, onScreen: 0, hidden: 0, placed: 0, collectMs: 0, placeMs: 0 };
    this.canvas = document.createElement('canvas'); this.canvas.className = 'roof-labels';
    this.canvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;visibility:hidden';
    deps.before.before(this.canvas); this.pen = this.canvas.getContext('2d')!;
    const soon = () => { if (this.on && !this.timer) this.timer = setTimeout(() => { this.timer = 0; this.collect() }, COLLECT_WAIT_MS) };
    deps.map.on('moveend', () => { if (!this.on) return; if (!deps.turning()) { this.dirty = true; deps.map.triggerRepaint() } soon() });   // 멈춘 자리에서 가림 · 겹침을 바로 다시
    deps.map.on('sourcedata', event => { if (event.isSourceLoaded && ['bld', 'ofm', 'bm-bld-name', 'bm-poi-latin', 'shops', 'bm-shop-latin'].includes(event.sourceId)) soon() });
  }
  stats():RoofLabelStats { return { ...this.stat, on: this.on, placed: this.placed.length, ...(this.pixel ? { sprites: this.pixel.stats() } : {}) } }
  // 켬 · 끔(본체 syncCity — 심시티 국토부 건물일 때만): 켜면 지도 이름표 세 층을 숨기고 끄면 되돌린다
  set(on:boolean):void {
    if (on === this.on) { if (on) { this.hideLayers(); this.dirty = true; this.deps.map.triggerRepaint() } return }   // (테마가 바뀌었을 수 있다 — 색을 다시 읽어 그린다)
    this.on = on;
    for (const [, id] of SOURCES) if (this.deps.map.getLayer(id)) this.deps.map.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible');
    if (on) this.collect(); else { this.pixel?.clear(); this.glass?.clear(); this.dropKeep(); this.candidates = []; this.placed = []; this.alpha.clear(); this.leaving.clear(); this.lastM = null; this.grid = new BuildingGrid(1); this.gridDone = null; this.pointsDone = null; this.read.clear(); this.readTiles = createTileReader(this.deps.map); this.show(false) }
    this.deps.map.triggerRepaint();
  }
  hideLayers():void {   // 바탕 지도를 다시 그리면(테마 · 언어) 층이 새로 생긴다
    const map = this.deps.map;
    for (const [, id] of SOURCES) {
      const layer = map.getLayer(id);
      if (!layer) continue;
      if (map.getLayoutProperty(id, 'visibility') !== 'none') map.setLayoutProperty(id, 'visibility', 'none');
      // 숨긴 층만 쓰던 소스(bm-bld-name · bm-poi-latin)는 보이는 층이 없으면 타일을 안 받아 querySourceFeatures 가 비었다 — 같은 소스 · 필터의 보이지 않는 원 층으로 받게 둔다
      const keep = KEEP + id, sourceLayer = (layer as { sourceLayer?:string }).sourceLayer, filter = map.getFilter(id) as FilterSpecification | undefined;
      if (!map.getLayer(keep)) map.addLayer({ id: keep, type: 'circle', source: layer.source, ...(sourceLayer ? { 'source-layer': sourceLayer } : {}), minzoom: layer.minzoom, ...(filter ? { filter } : {}), paint: { 'circle-opacity': 0, 'circle-stroke-opacity': 0 } });
    }
  }
  dropKeep():void { for (const [, id] of SOURCES) if (this.deps.map.getLayer(KEEP + id)) this.deps.map.removeLayer(KEEP + id) }
  show(on:boolean):void { if (on !== this.shown) { this.shown = on; this.canvas.style.visibility = on ? '' : 'hidden' } }
  // 화면 근처 건물 → 격자, 세 층 자료 → 후보(지도가 멈추거나 타일이 오면).
  // 되풀이 건너뛰기(map/tile_stamp.mts): 격자는 건물 타일 · 범위 · 높이 규칙이, 후보는 층마다 읽은 점 · 범위가 지난번과 같으면 그대로 둔다
  collect():void {
    if (!this.on) return;
    // 숨긴 동안(deps.away)은 미룬다: 본체가 그 층 minzoom 을 높여 두어 후보를 0개로 모았고, 멈춘 뒤엔 카메라가 안 움직여 다시 모으지 않았다(13단계 잼) — 도는 동안 무거운 모으기도 쉰다
    if (this.deps.away()) { if (!this.timer) this.timer = setTimeout(() => { this.timer = 0; this.collect() }, COLLECT_WAIT_MS); return }
    this.hideLayers();
    const t0 = performance.now(), map = this.deps.map, bounds = map.getBounds();
    const padLng = (bounds.getEast() - bounds.getWest()) / 2, padLat = (bounds.getNorth() - bounds.getSouth()) / 2;
    const west = mercX(bounds.getWest() - padLng), east = mercX(bounds.getEast() + padLng), north = mercY(bounds.getNorth() + padLat), south = mercY(bounds.getSouth() - padLat);
    const area:Area = { west, east, north, south, mpu: mercPerMeter(map.getCenter().lat) }, areaKey = Object.values(area).join();
    const { minH, missingH, squeeze } = this.deps.heights(), lowMax = this.deps.lowRise()?.maxHeightM ?? null;
    const gridKey = joinStamps(this.stampOf('bld'), areaKey, minH, missingH, lowMax ?? 'none', squeeze ? `${squeeze.aboveM}x${squeeze.ratio}` : 'flat');
    if (gridKey === null || gridKey !== this.gridDone) { this.grid = this.readGrid(area, minH, missingH, lowMax, squeeze); this.gridDone = gridKey }
    const layers = this.readPoints(), pointsKey = joinStamps(areaKey, ...layers.map(layer => layer.key));
    if (pointsKey === null || pointsKey !== this.pointsDone) { this.candidates = nearby(layers.map(layer => layer.points), area); this.pointsDone = pointsKey }
    this.dirty = true; this.sweep = true;
    this.stat.candidates = this.candidates.length; this.stat.buildings = this.grid.count; this.stat.collectMs = Math.round((performance.now() - t0) * 10) / 10;
    map.triggerRepaint();
  }
  readGrid({ west, east, north, south, mpu }:Area, minH:number, missingH:number, lowMax:number | null, squeeze?:HeightSqueeze):BuildingGrid {
    const grid = new BuildingGrid(24 * mpu);
    for (const part of this.readTiles('grid', 'bld', { sourceLayer: 'building' }, '', packFootprints)) for (const { ring, x0, y0, x1, y1, raw } of part) {
      if (x1 < west || x0 > east || y1 < north || y0 > south) continue;
      const h = squeezeHeight(Math.max(minH, Number.isFinite(raw) ? raw : missingH), squeeze);
      grid.add({ ring, x0, y0, x1, y1, h, low: lowMax !== null && h < lowMax && !isLargeUnknownHeight(raw, ringArea(ring) / (mpu * mpu)) });
    }
    return grid;
  }
  // 층마다 그 층이 그릴 점 전부(범위 거르기 전). 타일 · 필터 · 언어가 그대로면 지난번에 읽은 점을, 가게 목록만 바뀌면 타일마다 읽어 둔 점을 쓴다 — 지금 그리는 타일의 것만 쥔다(바뀌면 갈아 끼운다)
  readPoints():{ key:string | null; points:Candidate[] }[] {
    const map = this.deps.map, zoom = map.getZoom(), found:{ key:string | null; points:Candidate[] }[] = [];
    for (const [kind, layerId] of SOURCES) {
      const layer = map.getLayer(layerId);
      if (!layer || zoom < layer.minzoom) { this.read.delete(layerId); continue }
      const filter = map.getFilter(layerId) as FilterSpecification | undefined, sourceLayer = (layer as { sourceLayer?:string }).sourceLayer;
      const key = joinStamps(layerId, layer.source, sourceLayer ?? '', this.stampOf(layer.source), lang(), JSON.stringify(filter ?? null)), before = this.read.get(layerId);
      if (key !== null && before?.key === key) { found.push(before); continue }
      const { base, keeps } = splitPicked(filter);   // (멈출 때마다 바뀌는 가게 목록은 떼고 읽는다 — 목록만 바뀌면 타일을 다시 풀지 않는다)
      const read = this.readTiles(layerId, layer.source, { ...(sourceLayer ? { sourceLayer } : {}), ...(base ? { filter: base } : {}) }, lang(), features => {
        const list:{ point:Candidate; tag:PickTag | null }[] = [];
        for (const feature of features) {
          if (feature.geometry.type !== 'Point') continue;
          const [lng, lat] = feature.geometry.coordinates as [number, number];
          const props = feature.properties, text = kind === 'bld' ? (typeof props.label === 'string' ? props.label : null) : this.deps.poiText(props);
          if (!text) continue;
          const id = `${kind}|${text}|${lng.toFixed(5)},${lat.toFixed(5)}`;
          list.push({ tag: kind === 'shop' ? pickTag(props, feature.id) : null, point: { kind, id, x: mercX(lng), y: mercY(lat), text, rank: Number(props.rank) || 0, icon: kind === 'shop' || (kind === 'poi' && props.class === 'hospital') ? this.deps.poiKind(props) : null, school: kind !== 'bld' && SCHOOL.has(String(props.class)) } });
        }
        return list;
      }).flat();
      const points = read.filter(({ tag }) => !keeps || !tag || keeps(tag)).map(({ point }) => point);
      if (key === null) this.read.delete(layerId); else this.read.set(layerId, { key, points });
      found.push({ key, points });
    }
    return found;
  }
  // 지금 높이 배율: 자라기 × (폰) 먼 곳 가라앉기 × (저층) 늦게 보이기 — 도시 건물 그리기와 같은 셈(city/buildings.mts draw · zoom_gate)
  scaleNow(zoom:number):HeightScale {
    const map = this.deps.map, grow = cityGrow(this.deps.phone, zoom), low = this.deps.lowRise(), lowK = low ? smoothstep(low.zoom[0], low.zoom[1], zoom) : 1;
    const centre = map.getCenter(), cx = mercX(centre.lng), cy = mercY(centre.lat), mpu = mercPerMeter(centre.lat), phone = this.deps.phone;
    return footprint => grow * (footprint.low ? lowK : 1) * (phone ? cityFarFade(Math.hypot((footprint.x0 + footprint.x1) / 2 - cx, (footprint.y0 + footprint.y1) / 2 - cy) / mpu, zoom) : 1);
  }
  look(kind:LabelKind):Look {
    const map = this.deps.map, id = LAYERS[kind];
    const color = map.getPaintProperty(id, 'text-color'), halo = map.getPaintProperty(id, 'text-halo-color'), width = map.getPaintProperty(id, 'text-halo-width'), opacity = map.getPaintProperty(id, 'text-opacity');
    return { color: typeof color === 'string' ? color : '#8a7f6d', halo: typeof halo === 'string' ? halo : 'rgba(255,255,255,.9)', haloWidth: typeof width === 'number' ? width : 1.4, opacity: typeof opacity === 'number' ? opacity : 1 };
  }
  textSize(kind:LabelKind, zoom:number):number { return kind === 'bld' ? 9 + 1.5 * Math.max(0, Math.min(1, (zoom - 17) / 2)) : 11 }   // 지도 층과 같은 크기(건물 17→9, 19→10.5)
  measure(text:string, size:number, kind:LabelKind):{ lines:string[]; width:number } {
    if (this.pixel) return this.pixel.measure(text, size, kind === 'shop' ? 8 : 7, this.pr, wrapText);
    const key = `${size}|${kind}|${text}`;
    let found = this.measures.get(key);
    if (!found) {
      if (this.measures.size > 3000) this.measures.clear();
      this.pen.font = `${size}px ${FONT}`;
      const lines = wrapText(text, (kind === 'shop' ? 8 : 7) * size, part => this.pen.measureText(part).width);
      found = { lines, width: Math.max(...lines.map(line => this.pen.measureText(line).width)) };
      this.measures.set(key, found);
    }
    return found;
  }
  lineH(size:number):number { return this.pixel ? this.pixel.lineHeight(size, this.pr) : size * 1.2 }
  icon(kind:string):HTMLCanvasElement | null {
    if (this.icons.has(kind)) return this.icons.get(kind)!;
    const image = this.deps.map.getImage(`poi-${kind}`);
    let canvas:HTMLCanvasElement | null = null;
    if (image) {
      const { width, height, data } = image.data;
      canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
      canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    }
    if (canvas && this.pixel) canvas = this.pixel.icon(canvas);
    this.icons.set(kind, canvas);
    return canvas;
  }
  // 매 프레임(열차 캔버스 그리기 끝 — 역 팻말 그리기 바로 앞). avoid: 역 팻말 상자(CSS px)
  // gl: 열차 캔버스 — 있으면 그 그림 밑에 깐다. 도트 · 스케치 같은 이름 모양(pixel)이거나 캔버스 배율이 다르면 이 캔버스(2D)에 그린다
  draw(M:ArrayLike<number>, avoid:() => Box[], gl:WebGL2RenderingContext | null = null):void {
    if (!this.on) return;
    if (this.deps.away()) { this.show(false); this.lastM = null; return }   // 숨긴 동안은 가림 검사 · 그리기를 다 건너뛴다 — 다시 보일 때 움직인 것으로 쳐 다시 셈한다
    const pixel = placeLookFor(this.canvas);
    if (pixel !== this.pixel) { this.pixel?.clear(); this.pixel = pixel; this.icons.clear(); this.dirty = true }   // 레트로에 들어오고 나갈 때: 글 폭이 달라 자리를 다시 잡는다
    const map = this.deps.map, view = map.getCanvas(), W = view.clientWidth, H = view.clientHeight, now = performance.now();
    const moved = !this.lastM || this.lastM.some((value, index) => value !== M[index]);
    const looks = new Map((Object.keys(LAYERS) as LabelKind[]).map(kind => [kind, this.look(kind)])), lookKey = JSON.stringify([...looks.values()]);
    const restyled = lookKey !== this.lookKey; this.lookKey = lookKey;   // 색 · 투명도(길찾기 흐리게 · 테마)가 바뀌었으면 카메라가 그대로여도 다시 그린다
    const ratio = Math.min(globalThis.devicePixelRatio || 1, this.deps.phone ? 2 : 3), onGlass = !!gl && !pixel && Math.abs(gl.canvas.width - W * ratio) <= 1 && Math.abs(gl.canvas.height - H * ratio) <= 1 && !gl.isContextLost() && !this.glass?.broken;   // 열차 캔버스가 컨텍스트를 잃은 동안에는 옛 2D 로 — 이름표까지 사라지지 않게
    const swapped = onGlass === !this.glass?.last.length && this.placed.length > 0;   // 그리는 곳이 바뀌었다(배율 · 모양)
    if (!moved && !this.dirty && !this.fading && !restyled && !swapped) { if (onGlass && this.glass) this.glass.redraw(); return }   // 카메라 · 자료 · 페이드 · 모양이 그대로면 지난 그림 그대로(열차 캔버스는 장마다 비우니 다시 놓는다)
    const zoom = map.getZoom(), pr = ratio, CW = Math.round(W * pr), CH = Math.round(H * pr);
    this.pr = pr;
    const boardW = onGlass ? 1 : CW, boardH = onGlass ? 1 : CH;   // 열차 캔버스에 그리는 동안 이 캔버스는 글 폭 재기에만 쓴다
    if (this.canvas.width !== boardW || this.canvas.height !== boardH) { this.canvas.width = boardW; this.canvas.height = boardH }
    this.canvas.style.width = view.style.width; this.canvas.style.height = view.style.height;
    const scale = this.scaleNow(zoom), centre = map.getCenter(), mpu = mercPerMeter(centre.lat);
    const project = (candidate:Candidate):{ sx:number; sy:number; zM:number } | null => {
      const roof = this.grid.roofAt(candidate.x, candidate.y, scale), zM = (roof ? roof.h * scale(roof) : 0) + LIFT_M, z = zM * mpu, { x, y } = candidate;
      const cx = M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, cy = M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, cw = M[3]! * x + M[7]! * y + M[11]! * z + M[15]!;
      if (!(cw > 0)) return null;
      return { sx: (cx / cw * .5 + .5) * W, sy: (.5 - cy / cw * .5) * H, zM };
    };
    // 가림 · 겹침: 자료가 새로 왔거나, 움직이는 동안 PLACE_MS 마다 · 멈추면 바로
    if (this.dirty || (moved && now - this.placedAt > (this.deps.turning() ? TURN_PLACE_MS : PLACE_MS))) {
      const t0 = performance.now(), eye = map.painter.transform, camera = eye.getCameraLngLat(), camX = mercX(camera.lng), camY = mercY(camera.lat), camZ = eye.getCameraAltitude();   // 지금 그린 카메라(열차 층 투영과 같은 것)
      const shownBefore = new Set(this.placed.map(item => item.c.id)), order = [...this.candidates].sort(labelOrder(shownBefore)), items:Shown[] = [];
      let onScreen = 0, hidden = 0;
      for (const candidate of order) {
        const layer = map.getLayer(LAYERS[candidate.kind]);
        if (!layer || zoom < layer.minzoom) continue;
        if (candidate.signed && zoom >= SCHOOL_SIGN_ZOOM) continue;   // 가까이선 옥상 글자 간판이 학교 이름
        const at = project(candidate);
        if (!at) continue;
        if (at.sx < -40 || at.sx > W + 40 || at.sy < -40 || at.sy > H + 40) continue;
        onScreen++;
        if (this.grid.blocked(candidate.x, candidate.y, at.zM, camX, camY, camZ, mpu, scale)) { hidden++; continue }
        items.push(this.layout(candidate, at.sx, at.sy, zoom));
      }
      // 레트로: 가까운 같은 이름은 먼저 자리 잡은 하나만(같은 공원이 자료에 두 점이면 이름이 나란히 둘 떴다)
      const twin = (index:number, placed:readonly number[]) => placed.some(other => { const one = items[index]!.c, two = items[other]!.c; return one.text === two.text && Math.hypot(one.x - two.x, one.y - two.y) < TWIN_M * mpu });
      this.placed = placeBoxes(items.map(item => item.box), avoid(), 64, pixel ? twin : undefined).map(index => items[index]!);
      this.placedAt = now; this.dirty = false;
      this.stat.onScreen = onScreen; this.stat.hidden = hidden; this.stat.placeMs = Math.round((performance.now() - t0) * 10) / 10;
    } else {
      // 사이 프레임: 잡은 이름표만 지금 카메라로 다시 투영(자리 · 상자는 따라 옮긴다)
      this.placed = this.placed.flatMap(item => { const at = project(item.c); return at ? [this.layout(item.c, at.sx, at.sy, zoom)] : [] });
    }
    this.lastM = Array.from(M);
    // 페이드: 잡힌 것은 1 로, 빠진 것은 0 으로(빠지는 동안도 지금 카메라로 따라 옮긴다)
    const dt = this.frameAt ? Math.min(100, now - this.frameAt) : FADE_MS, step = dt / FADE_MS, live = new Map(this.placed.map(item => [item.c.id, item]));
    this.frameAt = now; this.fading = false;
    const drawn:[Shown, number][] = [];
    for (const item of this.placed) if (!this.alpha.has(item.c.id)) this.alpha.set(item.c.id, 0);
    for (const [id, value] of this.alpha) {
      const target = live.has(id) ? 1 : 0, next = target ? Math.min(1, value + step) : Math.max(0, value - step);
      let item = live.get(id);
      if (!item) { const old = this.leaving.get(id), at = old && project(old.c); item = at ? this.layout(old.c, at.sx, at.sy, zoom) : undefined }
      if (!item || (next <= 0 && !target)) { this.alpha.delete(id); this.leaving.delete(id); continue }
      this.alpha.set(id, next); this.leaving.set(id, item); if (next !== target) this.fading = true;
      drawn.push([item, next]);
    }
    if (pixel && this.sweep && !this.fading) { this.sweep = false; pixel.keepOnly(drawn.map(([item]) => item.lines)) }   // 멈춰 다시 모은 뒤 한 번: 지금 안 그리는 이름 그림을 지운다
    if (onGlass) {
      this.show(false);
      drawn.sort((one, two) => one[0].sy - two[0].sy);
      const style = JSON.stringify([pr, ...[...looks.values()].map(({ color, halo, haloWidth, opacity }) => [color, halo, haloWidth, opacity])]);
      if (style !== this.style) { this.style = style; this.texts.clear(); this.images.clear() }
      const glass = this.glass ??= new RoofLabelGL(gl);
      glass.draw(drawn.map(([item, value]) => this.sprite(item, looks.get(item.c.kind)!, value, pr)), style);
      this.prepare(glass, looks, zoom, pr);
      if (this.fading) map.triggerRepaint();
      return;
    }
    if (this.glass) { if (pixel) { if (this.glass.texture) this.glass.clear() } else this.glass.last = [] }   // 레트로 · 스케치로 바로 넘어가면(보이는 이름이 없어도) 텍스처를 놓는다(배율만 잠깐 다를 땐 곧 다시 쓴다)
    const pen = this.pen;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, CW, CH);
    this.show(drawn.length > 0);
    if (!drawn.length) return;
    pen.setTransform(pr, 0, 0, pr, 0, 0); pen.textAlign = 'center'; pen.textBaseline = 'top'; pen.lineJoin = 'round';
    drawn.sort((one, two) => one[0].sy - two[0].sy);   // 먼 것(화면 위)부터
    for (const [item, value] of drawn) {
      const look = looks.get(item.c.kind)!;
      pen.globalAlpha = value * look.opacity;
      if (item.c.icon) { const icon = this.icon(item.c.icon); if (icon) { const snap = (px:number) => pixel ? Math.round(px * pr) / pr : px; pen.imageSmoothingEnabled = !pixel || !!pixel.smooth; pen.drawImage(icon, snap(item.sx - 8), snap(item.sy - 8), 16, 16) } }
      if (pixel) { pixel.draw(pen, item.lines, item.sx, this.textTop(item.c.kind, item.sy, item.size, item.lines.length), item.size, pr); continue }
      pen.font = `${item.size}px ${FONT}`; pen.lineWidth = look.haloWidth * 2; pen.strokeStyle = look.halo; pen.fillStyle = look.color;
      const lineH = item.size * 1.2, top = this.textTop(item.c.kind, item.sy, item.size, item.lines.length);
      item.lines.forEach((line, index) => { pen.strokeText(line, item.sx, top + index * lineH); pen.fillText(line, item.sx, top + index * lineH) });
    }
    pen.globalAlpha = 1;
    if (this.fading) map.triggerRepaint();
  }
  // 이름표 하나를 그림 조각(아이콘 · 글자 테두리 · 글자)으로. 건물 이름 크기는 줌마다 조금씩 달라 .25 px 단위로 만들고 나머지는 늘려 놓는다
  sprite({ c, lines, size, sx, sy }:Shown, look:Look, value:number, pr:number):LabelSprite {
    const step = Math.round(size * 4) / 4;
    return { pieces: this.pieces(c, lines, step, look, pr), x: sx * pr, y: sy * pr, scale: size / step, alpha: value };
  }
  pieces({ kind, icon: iconKind }:Candidate, lines:readonly string[], size:number, look:Look, pr:number):LabelPiece[] {
    const key = `${kind}|${size}|${iconKind ?? ''}|${lines.join('\n')}`, known = this.texts.get(key);
    if (known) return known;
    if (this.texts.size > 3000) { this.texts.clear(); this.images.clear() }
    const icon = iconKind ? this.icon(iconKind) : null, first = this.textTop(kind, 0, size, lines.length), found:LabelPiece[] = [];
    if (icon) {
      const edge = Math.ceil(8 * pr) + 1;
      found.push({ x: 0, y: 0, image: { key: `${kind}|icon|${iconKind}`, left: -edge, top: -edge, width: edge * 2, height: edge * 2, paint: pen => {
        pen.scale(pr, pr); pen.globalAlpha = look.opacity; pen.imageSmoothingEnabled = true; pen.drawImage(icon, -8, -8, 16, 16);
      } } });
    }
    lines.forEach((line, index) => {
      const y = Math.round((first + index * size * 1.2) * pr), marks = this.marks(line, size, pr);
      for (const halo of [true, false]) for (const { text, width, x, phase } of marks) found.push({ x, y, image: this.image(text, width, size, phase, halo, look, pr) });   // 테두리를 다 깐 위에 글자 — 옆 글자의 테두리가 글자를 덮지 않게
    });
    this.texts.set(key, found);
    return found;
  }
  // 한 줄을 글자마다 놓을 자리로(가운데 맞춤 · 글자 사이 당김 그대로). phase = 화소 안 자리(1/PHASES)
  marks(line:string, size:number, pr:number):{ text:string; width:number; x:number; phase:number }[] {
    const { pen } = this; pen.font = `${size}px ${FONT}`;
    const widthOf = (text:string) => pen.measureText(text).width, start = -widthOf(line) / 2; let before = '';
    return (APART.test(line) ? [...line] : [line]).flatMap(text => {
      before += text;
      if (!text.trim()) return [];
      const width = widthOf(text), at = Math.round((start + widthOf(before) - width) * pr * PHASES), x = Math.floor(at / PHASES);
      return [{ text, width, x, phase: at - x * PHASES }];
    });
  }
  // 열쇠는 모양으로 — 색이 같은 가게 · 큰 곳은 글자 그림을 같이 쓴다
  image(text:string, width:number, size:number, phase:number, halo:boolean, look:Look, pr:number):LabelImage {
    const key = `${halo ? `halo|${look.halo}|${look.haloWidth}` : `text|${look.color}`}|${look.opacity}|${size}|${phase}|${text}`, known = this.images.get(key);
    if (known) return known;
    const edge = (halo ? look.haloWidth : 0) + 1.5, shift = phase / PHASES, left = -Math.ceil(edge * pr), top = left;
    const image:LabelImage = { key, left, top, width: Math.ceil(shift + (width + edge) * pr) - left, height: Math.ceil((size * 1.2 + edge) * pr) - top, paint: pen => {
      pen.translate(shift, 0); pen.scale(pr, pr); pen.globalAlpha = look.opacity;   // 흐리게는 테두리 · 글자에 따로 — 겹친 자리가 더 진한 옛 그림 그대로
      pen.textAlign = 'left'; pen.textBaseline = 'top'; pen.lineJoin = 'round'; pen.font = `${size}px ${FONT}`;
      if (halo) { pen.lineWidth = look.haloWidth * 2; pen.strokeStyle = look.halo; pen.strokeText(text, 0, 0) } else { pen.fillStyle = look.color; pen.fillText(text, 0, 0) }
    } };
    this.images.set(key, image);
    return image;
  }
  // 둘레 후보 이름의 글자를 한 장에 조금씩 미리 만들게 맡긴다 — 나타나는 장에 몰아 칠하지 않게. 후보 · 글자색 · 크기가 바뀌면 처음부터
  prepare(glass:RoofLabelGL, looks:Map<LabelKind, Look>, zoom:number, pr:number):void {
    const step = (kind:LabelKind) => Math.round(this.textSize(kind, zoom) * 4) / 4, kinds = [...looks.keys()].filter(kind => zoom >= (this.deps.map.getLayer(LAYERS[kind])?.minzoom ?? Infinity)), key = `${this.style}|${kinds.map(kind => kind + step(kind)).join()}`;
    if (this.soonOf !== this.candidates || this.soonKey !== key) { this.soonOf = this.candidates; this.soonKey = key; this.soon = this.candidates.filter(({ kind }) => kinds.includes(kind)); glass.waiting = [] }
    if (glass.waiting.length) return;
    for (const candidate of this.soon.splice(-SOON_READ)) {
      const size = step(candidate.kind);
      for (const { image } of this.pieces(candidate, this.measure(candidate.text, size, candidate.kind).lines, size, looks.get(candidate.kind)!, pr)) if (!glass.slots.has(image.key)) glass.waiting.push(image);
    }
  }
  // 글 첫 줄 위 끝: 건물은 점에 가운데, 가게는 아이콘 밑(.75em), 큰 곳은 점 밑(.3em) — 지도 층 text-anchor · text-offset 그대로
  textTop(kind:LabelKind, sy:number, size:number, lines:number):number {
    if (kind === 'bld') return sy - lines * this.lineH(size) / 2;
    return sy + (kind === 'shop' ? .75 : .3) * size;
  }
  layout(candidate:Candidate, sx:number, sy:number, zoom:number):Shown {
    const size = this.textSize(candidate.kind, zoom), { lines, width } = this.measure(candidate.text, size, candidate.kind), pad = PAD[candidate.kind];
    const top = this.textTop(candidate.kind, sy, size, lines.length), bottom = top + lines.length * this.lineH(size);
    const box = { left: sx - width / 2 - pad, right: sx + width / 2 + pad, top: Math.min(top, candidate.icon ? sy - 8 : top) - pad, bottom: bottom + pad };
    if (candidate.icon) { box.left = Math.min(box.left, sx - 8 - pad); box.right = Math.max(box.right, sx + 8 + pad) }
    return { c: candidate, sx, sy, size, lines, width, box };
  }
}
