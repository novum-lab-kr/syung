// 바탕 지도 가게 이름표 — 공공 상가정보(2026-12-15 바탕 지도 정밀화 4단계 · 사용자 「가게 정보가 너무 없고」).
// 자료: 소상공인시장진흥공단 상가(상권)정보(서버 /api/shops — 층 shop · 칸 name · branch · cat(대분류 2자) · kind(소분류 6자) · floor · z15~16).
// 서버가 자료를 내주면(tiles.json 200) 가게 층 bm-label-shop-kr 을 OpenFreeMap 가게 층(bm-label-shop) 바로 밑에 붙인다 — OSM 가게는 하나도 거르지 않고
//  먼저 자리를 잡고, 상가정보 가게는 남은 빈자리만 채운다(같은 가게가 겹치면 위 OSM 이 이겨 두 번 보이는 일이 드물다). 자료가 없으면(503 · 404 · 끊김) OpenFreeMap 가게만.
//  (OSM 가게를 상가정보로 바꿔 끼우지 않는다 — 상가정보 좌표는 가게 자리가 아니라 건물 대표점이라 한 건물 가게가 한 점에 겹쳐 이름표가 건물마다 하나만 놓였다.
//   상가정보 점이 온 칸의 OSM 가게를 지우던 때 강남 · 광화문 · 성수 z16 에서 전에 보이던 가게 60~64곳이 사라졌다 · 2026-12-15 사용자 「옛날부터 있던 가게들도 안 보여」)
// 모든 모드가 같이 쓰는 바탕 층이다. 다른 화면 파일을 import 하지 않는다(본체가 같은 단계에서 요청 — map/layers.mts 가 부른다).

import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MapLibre, SymbolLayerSpecification } from 'maplibre-gl';
import { serverUrl } from '../lib/server_url.mts';
import { nameReader } from '../lib/place-name.mts';
import { linesText, linesWidth, withLines } from '../lib/label-lines.mts';
import { readTileJson, tileUrl, type TileJson } from './tilejson.mts';
import { GROUND_FLOORS, OSM_REDUCED_CLASSES } from './shop_floors.mts';
import { OSM_ICON_EXPR, SHOP_ICON_EXPR, type ShopKind } from './shop_kinds.mts';
import { createTouched, refilterTiles } from './tile_refilter.mts';
import { afterTurn } from '../ui/heading_up.mts';

type Expr = ExpressionSpecification;
export const SHOP_SOURCE = 'shops';
const NAME_EM = 8;   // 이름표 최대 폭(글자)
export const SHOP_LAYER = 'bm-label-shop-kr';
const SHOP_LATIN_SOURCE = 'bm-shop-latin';
const SHOP_LOAD_LAYER = 'bm-shop-load';   // 외국어 화면: 이름표는 GeoJSON 을 읽으니 타일을 받게 하는 보이지 않는 층
const MINZOOM = 16;   // 가게 이름표 줌(지금 bm-label-shop 과 같다)

// 서버 tiles.json 에서 쓰는 것(map/tilejson.mts) — 가게 줌(16)을 못 그리는 자료면 null(가게 층을 안 붙인다)
export type ShopTiles = TileJson;
export function readShopTiles(json:unknown):ShopTiles | null {
  const tiles = readTileJson(json);
  return tiles && tiles.maxzoom >= MINZOOM ? tiles : null;
}

// 종류 아이콘(map/layers.mts poi-<종류>) · 종류 칸 거르기는 map/shop_kinds.mts 표
export { shopIcon } from './shop_kinds.mts';
// 겹칠 때 먼저 자리를 잡는 차례(작을수록 앞): 1층(층 칸이 비었으면 1층으로 본다 — 빈 칸 46 %) → 음식 · 소매 → 병원 · 숙박 · 수리 · 교육 · 운동 → 사무(과학·기술 · 시설관리 · 부동산)
//  길에서 보이는 가게부터(카카오맵처럼 거리에 나온 가게가 먼저 보이게)
const CAT_FIRST = ['I2', 'G2'], CAT_NEXT = ['Q1', 'I1', 'S2', 'P1', 'R1'];
export function shopRank(props:Readonly<Record<string, unknown>>):number {
  const floor = GROUND_FLOORS.includes(typeof props.floor === 'string' ? props.floor : '') ? 0 : 3;
  const cat = String(props.cat);
  return floor + (CAT_FIRST.includes(cat) ? 0 : CAT_NEXT.includes(cat) ? 1 : 2);
}
const RANK_EXPR:Expr = ['+', ['match', ['coalesce', ['get', 'floor'], ''], GROUND_FLOORS, 0, 3], ['match', ['get', 'cat'], CAT_FIRST, 0, CAT_NEXT, 1, 2]];
// 이름표 글: 상호 + 지점(「스타벅스 먹골역점」)
export function shopName(props:Readonly<Record<string, unknown>>):string | null {
  const name = typeof props.name === 'string' ? props.name.trim() : '';
  if (!name) return null;
  const branch = typeof props.branch === 'string' ? props.branch.trim() : '';
  return branch ? `${name} ${branch}` : name;
}
const NAME_EXPR:Expr = ['case', ['has', 'branch'], ['concat', ['get', 'name'], ' ', ['get', 'branch']], ['get', 'name']];

// 층 거르기(2026-12-16 사용자 「지하 · 층마다 있는 게 겹쳐 뒤죽박죽」 → 시안 A 고름): 모든 줌에서 1층(빈 칸 포함)만 이름표,
//  그것도 건물마다 하나(ui/building_shops.mts 가 대표 하나만 남기고 나머지를 hideShops 로 뺀다 — 줌 18 아래는 순위 0 만 거리 칸마다 하나 · map/shop_floors.mts shopCellM).
//  다른 가게는 건물을 누르면 목록 시트
const FLOOR_EXPR:Expr = ['coalesce', ['get', 'floor'], ''];
const GROUND_EXPR:Expr = ['in', FLOOR_EXPR, ['literal', GROUND_FLOORS]];
// 숨길 가게는 상호 + 지점 글자로 고른다(타일에 가게 번호가 없다) — 외국어 화면 자료는 같은 글자를 key 칸에 담아 둔다(shopLatinFeatures)
export const shopKey = (props:Readonly<Record<string, unknown>>):string => `${String(props.name)}|${typeof props.branch === 'string' ? props.branch : ''}`;
let hiddenKeys:ReadonlySet<string> = new Set();
// 거리 칸으로 고르는 줌(18 아래 · 종류를 안 골랐을 때)에서는 음식 · 소매가 아닌 가게가 끝에 모두 숨는다(shop_floors.mts hiddenShopKeys — 순위 0 만). 그 가게를 숨길 목록에 하나씩 적는 대신
//  층 조건으로 처음부터 뺀다: 새 타일이 이름표 300~1100 개를 다 짓고 곧 45 개만 남겨 다시 짓던 양이 절반으로 줄고, 숨길 목록도 짧아져 되돌아온 타일이 처음부터 맞는다(2026-12-27 강남 밀기에서 잼).
//  alsoKeys: 그래도 보이는 가게(고른 가게와 상호 · 지점이 같은 다른 업종 — 강남 화면에 0~2 곳). null = 이 조건을 안 쓴다
let alsoKeys:ReadonlySet<string> | null = null;
// 상단 줄에서 고른 가게 종류(2026-12-17 사용자 「선택 안하면 전체」 — null = 전체): 가게 층 셋이 그 종류만 그린다. 층을 다시 만들어도(테마 · 언어) 그대로 붙는다
let shownKind:ShopKind | null = null;
// 가게를 숨기는 모드(설정 map.shops 거짓 — 스타크래프트 · 2026-12-24 사용자 「가게 이름도 뺄까?」): 종류를 고르지 않은 동안 가게를 그리지 않는다. 종류를 고르면 그 종류만 보인다
let shopsQuiet = false;
const kindOnly = (icon:Expr):Expr[] => shownKind ? [['==', icon, shownKind]] : [];
// 바탕 지도(OSM) 두 층: 숨기는 동안 남길 공공장소만 적는다(「가게가 아닌 것」으로 거르면 방탈출 · 빨래방 · 주유소 · 회사 이름이 남는다). 서점은 class 가 library 라 subclass 로 뺀다.
// 큰 곳 층은 병원도 남긴다 — 의원 · 클리닉(subclass clinic)은 가게처럼 숨긴다
const PUBLIC_CLASSES:readonly string[] = ['school', 'college', 'library', 'town_hall', 'police', 'fire_station', 'post', 'park', 'stadium', 'castle', 'monument', 'museum', 'attraction', 'place_of_worship'];
const NOT_SHOP:Expr = ['all', ['in', ['get', 'class'], ['literal', PUBLIC_CLASSES]], ['!=', ['get', 'subclass'], 'books']];
const BIG_NOT_SHOP:Expr = ['any', NOT_SHOP, ['==', ['get', 'subclass'], 'hospital']];
// 건물 이름(국토부 「메디타워」 같은 회색 글자)도 같이 숨긴다(2026-12-24 사용자 「추천으로해!」) — 이 모드에는 그 건물이 없다. 종류를 골라도 숨긴 채 둔다
const BUILDING_NAME_LAYER = 'bm-label-bld';   // map/buildings.mts 가 만드는 층
export const buildingNameFilter = ():Expr => shopsQuiet ? ['all', ['has', 'label'], false] as unknown as Expr : ['has', 'label'];
const osmKindOnly = (notShop:Expr):Expr[] => shopsQuiet && !shownKind ? [notShop] : kindOnly(OSM_ICON_EXPR);
const FIRST_EXPR:Expr = ['match', ['get', 'cat'], CAT_FIRST, true, false];
export const isFirstCat = (cat:unknown):boolean => CAT_FIRST.includes(String(cat));
const FOREIGN_KEY:Expr = ['get', 'key'], OWN_KEY:Expr = ['concat', ['get', 'name'], '|', ['coalesce', ['get', 'branch'], '']];
function shopFilter(foreign:boolean):Expr {
  if (shopsQuiet && !shownKind) return ['all', ['has', 'name'], false] as unknown as Expr;   // 상가정보 층은 모두 가게
  const keyExpr = foreign ? FOREIGN_KEY : OWN_KEY;
  return ['all', ['has', 'name'], GROUND_EXPR, ...(alsoKeys && !shownKind ? [['any', FIRST_EXPR, ['in', keyExpr, ['literal', [...alsoKeys]]]] as Expr] : []), ...(hiddenKeys.size ? [['match', keyExpr, [...hiddenKeys], false, true] as unknown as Expr] : []), ...kindOnly(SHOP_ICON_EXPR)];
}
// 숨길 목록은 타일이 드나들 때마다 달라진다. 지금 있는 가게(present)의 보임이 그대로면 필터를 안 바꾸고, 바꿀 때는 답이 달라지는 타일만 다시 짓는다(tile_refilter.mts).
//  나간 타일의 결정은 목록에 남겨 둔다 — 되돌아오면 처음부터 맞게 지어진다. scope(고른 종류 · 칸 크기)가 바뀌면 남긴 것은 버리고, KEEP_MAX 를 넘으면 오래된 것부터 버린다. 바꿀 것이 없으면 null
const KEEP_MAX = 8000;   // 강남 화면 하나에 숨길 1층 가게 3~6천 곳. 길수록 되돌아온 타일이 처음부터 맞지만 필터를 거는 값이 는다(16천이면 31초 미는 동안 메인 0.25초 더)
export function nextPicked<Key>(was:ReadonlySet<Key>, wanted:readonly Key[], present:ReadonlySet<Key>, keep:boolean):{ picked:Set<Key>; changed:Set<Key> } | null {
  const next = new Set(wanted), changed = new Set<Key>();
  if (keep) {
    let same = true;
    for (const key of present) if (was.has(key) !== next.has(key)) { same = false; break }
    if (same) return null;
  }
  for (const key of next) if (!was.has(key)) changed.add(key);
  // 넣은 차례가 새것 먼저라 오래된 것부터 버려진다
  for (const key of was) if (!next.has(key)) { if (keep && !present.has(key) && next.size < KEEP_MAX) next.add(key); else changed.add(key) }
  return changed.size ? { picked: next, changed } : null;
}
// (위층 · 지하 가게는 열쇠가 어느 쪽이든 GROUND_EXPR 가 빼니 셈하지 않는다 — 이미 온 타일이 거듭 다시 지어진 것은 대부분 같은 상호의 위층 가게 때문이었다)
export const shopTouched = createTouched('shop', ({ properties }) => {
  if (!GROUND_FLOORS.includes(properties.floor ?? '')) return null;
  return typeof properties.key === 'string' ? properties.key : shopKey(properties);   // 외국어 화면은 name 에 지점까지 붙어 있어 필터(shopFilter)처럼 key 칸을 본다
});
const osmTouched = createTouched('poi', feature => feature.id ?? null);
let hiddenScope = '', shownScope = '';
// also: 순위 0 이 아닌데 보이는 가게 열쇠(null = 순위를 가리지 않는다)
export function hideShops(map:MapLibre, keys:string[], present:ReadonlySet<string>, scope:string, also:readonly string[] | null = null):void {
  const turned = (also === null) !== (alsoKeys === null), next = nextPicked(hiddenKeys, keys, present, scope === hiddenScope && !turned);
  const wasAlso = alsoKeys ?? new Set<string>(), nextAlso = new Set(also ?? []), changed = new Set(next?.changed);
  for (const key of nextAlso) if (!wasAlso.has(key)) changed.add(key);
  for (const key of wasAlso) if (!nextAlso.has(key)) changed.add(key);
  hiddenScope = scope;
  if (!changed.size && !turned) return;
  if (next) hiddenKeys = next.picked;
  alsoKeys = also && nextAlso;
  if (!map.getLayer(SHOP_LAYER)) return;
  const filter = shopFilter(map.getSource(SHOP_LATIN_SOURCE) !== undefined);
  if (turned) map.setFilter(SHOP_LAYER, filter, { validate: false });   // 조건 자체가 켜지고 꺼지면 모든 타일의 답이 달라진다
  else refilterTiles(map, SHOP_LAYER, filter as FilterSpecification, shopTouched(changed));
}

// 바탕 지도(OSM) 가게 층도 같은 기준으로 줄인다(2026-12-16 사용자 「OSM 이름표도 같이 줄여」): 줌 18 아래는 ui/building_shops.mts 가 고른 번호(keptOsmShops)만 보인다.
//  가게 class 만 타일 feature 번호(id)로 거른다(경찰 · 도서관 같은 가게 아닌 곳은 그대로) — 외국어 화면 GeoJSON(lib/romanize.mts latinPoiFeatures)도 같은 번호를 feature id 로 싣는다. null = 거르지 않음(줌 18+ · 처음)
//  base: map/layers.mts 가 층을 만들 때 넘긴 원래 필터(테마 · 언어로 층을 다시 만들면 그때 고른 번호를 그대로 붙인다)
export const OSM_SHOP_LAYER = 'bm-label-shop';
const BIG_POI_LAYER = 'bm-label-poi';   // 큰 곳(rank 앞자리) — 줄이지는 않고 고른 종류로만 거른다
let shownOsm:ReadonlySet<number | string> | null = null, osmBase:Expr | null = null, bigBase:Expr | null = null;
// 번호 고르기: 모두 숫자면 match(표에서 바로 찾기), 아니면 · 비었으면 in(목록 훑기)
const pickedIds = (ids:(number | string)[]):Expr => ids.length && ids.every(id => Number.isSafeInteger(id)) ? ['match', ['id'], ids, true, false] as unknown as Expr : ['in', ['id'], ['literal', ids]];
const NOT_REDUCED:Expr = ['!', ['in', ['get', 'class'], ['literal', OSM_REDUCED_CLASSES]]];
export function osmShopFilter(base:Expr):Expr {
  osmBase = base;
  // 가게(OSM_REDUCED_CLASSES)만 고른 번호로 거르고 가게가 아닌 곳은 그대로 통과
  const kept:Expr[] = shownOsm ? [['any', NOT_REDUCED, pickedIds([...shownOsm])]] : [], kind = osmKindOnly(NOT_SHOP);
  return kept.length || kind.length ? ['all', base, ...kept, ...kind] as Expr : base;
}
// 가게 층 필터 = 늘 같은 조건 + 지도가 멈출 때마다 바뀌는 목록(숨길 가게 · 고른 번호). 읽는 쪽(city/roof_labels.mts)이 목록을 떼고 읽어 두면 목록이 바뀌어도
//  타일을 다시 풀지 않는다: 심시티 24초 밀기에서 이 두 층이 가게 55만 개를 풀어 8만 7천 개만 썼다(2026-12-26). keeps 가 뗀 목록과 같은 답을 낸다
export interface PickTag { key:string; id:number | string | undefined; reduced:boolean; first:boolean }
export const pickTag = (props:Readonly<Record<string, unknown>>, id:number | string | undefined):PickTag =>
  ({ key: typeof props.key === 'string' ? props.key : shopKey(props), id, reduced: OSM_REDUCED_CLASSES.includes(String(props.class)), first: isFirstCat(props.cat) });
export function splitPicked(filter:FilterSpecification | undefined):{ base:FilterSpecification | undefined; keeps:((tag:PickTag)=>boolean) | null } {
  if (!Array.isArray(filter) || filter[0] !== 'all') return { base: filter, keeps: null };
  const same = (one:unknown, other:Expr) => JSON.stringify(one) === JSON.stringify(other), tests:((tag:PickTag)=>boolean)[] = [];
  const base = (filter as unknown[]).filter(part => {
    if (!Array.isArray(part)) return true;
    if (part[0] === 'match' && Array.isArray(part[2]) && part[3] === false && part[4] === true && (same(part[1], OWN_KEY) || same(part[1], FOREIGN_KEY))) {
      const hidden = new Set<unknown>(part[2]); tests.push(tag => !hidden.has(tag.key)); return false;
    }
    if (part[0] === 'any' && part.length === 3 && same(part[1], FIRST_EXPR)) {
      const [, input, list] = part[2] as [string, unknown, unknown[]];
      if (!same(input, OWN_KEY) && !same(input, FOREIGN_KEY)) return true;
      const also = new Set<unknown>(list[1] as unknown[]); tests.push(tag => tag.first || also.has(tag.key)); return false;
    }
    if (part[0] === 'any' && part.length === 3 && same(part[1], NOT_REDUCED)) {
      const [name, input, list] = part[2] as [string, unknown, unknown], ids = name === 'match' ? list : (list as unknown[] | undefined)?.[1];
      if (!same(input, ['id']) || !Array.isArray(ids)) return true;
      const shown = new Set<unknown>(ids); tests.push(tag => !tag.reduced || shown.has(tag.id)); return false;
    }
    return true;
  });
  return tests.length ? { base: base as unknown as FilterSpecification, keeps: tag => tests.every(test => test(tag)) } : { base: filter, keeps: null };
}
export function bigPoiFilter(base:Expr):Expr {
  bigBase = base;
  const kind = osmKindOnly(BIG_NOT_SHOP);
  return kind.length ? ['all', base, ...kind] as Expr : base;
}
export function setShopKind(map:MapLibre, kind:ShopKind | null):void {
  if (kind === shownKind) return;
  shownKind = kind;
  refilter(map);
}
export function setShopsQuiet(map:MapLibre, on:boolean):void {
  if (on === shopsQuiet) return;
  shopsQuiet = on;
  if (map.getLayer(BUILDING_NAME_LAYER)) map.setFilter(BUILDING_NAME_LAYER, buildingNameFilter());
  if (!shownKind) refilter(map);   // 종류를 고른 동안은 그 종류만 보이는 것이 같다
}
function refilter(map:MapLibre):void {
  if (map.getLayer(SHOP_LAYER)) map.setFilter(SHOP_LAYER, shopFilter(map.getSource(SHOP_LATIN_SOURCE) !== undefined));
  if (osmBase && map.getLayer(OSM_SHOP_LAYER)) map.setFilter(OSM_SHOP_LAYER, osmShopFilter(osmBase));
  if (bigBase && map.getLayer(BIG_POI_LAYER)) map.setFilter(BIG_POI_LAYER, bigPoiFilter(bigBase));
}
export const osmShopBase = ():Expr | null => osmBase;
export function showOsmShops(map:MapLibre, ids:(number | string)[] | null, present:ReadonlySet<number | string> = new Set(), scope = ''):void {
  if (!ids || !shownOsm) {   // 고르기를 켜고 끌 때는 모든 타일의 답이 달라진다
    if (!ids && !shownOsm) return;
    shownOsm = ids && new Set(ids); shownScope = scope;
    if (osmBase && map.getLayer(OSM_SHOP_LAYER)) map.setFilter(OSM_SHOP_LAYER, osmShopFilter(osmBase));
    return;
  }
  const next = nextPicked(shownOsm, ids, present, scope === shownScope);
  shownScope = scope;
  if (!next) return;
  shownOsm = next.picked;
  if (osmBase && map.getLayer(OSM_SHOP_LAYER)) refilterTiles(map, OSM_SHOP_LAYER, osmShopFilter(osmBase) as FilterSpecification, osmTouched(next.changed));
}

// 외국어 화면 자료: 화면 근처 가게 점 → 로마자 이름표 GeoJSON 점(타일 경계에서 겹쳐 오는 같은 가게는 하나만). labels 는 옮긴 이름 기억
export interface TileShop { geometry:{ type:string; coordinates?:unknown }; properties:Record<string, unknown> }
export function shopLatinFeatures(found:Iterable<TileShop>, box:{ west:number; east:number; south:number; north:number }, labels:Map<string, string>) {
  const seen = new Set<string>();
  const features:{ type:'Feature'; geometry:{ type:'Point'; coordinates:[number, number] }; properties:Record<string, unknown> }[] = [];
  for (const shop of found) {
    const name = shopName(shop.properties);
    if (shop.geometry.type !== 'Point' || !name) continue;
    const [lng, lat] = shop.geometry.coordinates as [number, number];
    if (lng < box.west || lng > box.east || lat < box.south || lat > box.north) continue;
    const key = `${name}|${lng}|${lat}`;
    if (seen.has(key)) continue;
    seen.add(key);
    let label = labels.get(name);
    if (label === undefined) { label = nameReader().korean(name); labels.set(name, label); }
    if (!label) continue;
    const { cat, kind, floor } = shop.properties;
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: { name, label, key: shopKey(shop.properties), cat, kind, ...(floor === undefined ? {} : { floor }) } });
  }
  return features;
}

// 외국어 화면: 지도가 멈추거나 가게 타일이 다 오면 화면(가로 · 세로 반씩 더) 안 가게를 로마자 GeoJSON 으로(보낼 것이 전과 같으면 건너뛴다 — map/layers.mts followLatinPoi 와 같은 틀)
function followLatinShops(map:MapLibre) {
  const labels = new Map<string, string>();
  let lastKey = '', timer = 0;
  const rebuild = () => {
    timer = 0;
    const source = map.getSource<GeoJSONSource>(SHOP_LATIN_SOURCE);
    if (!source || map.getZoom() < MINZOOM - .5) return;
    const bounds = map.getBounds(), padLng = (bounds.getEast() - bounds.getWest()) / 2, padLat = (bounds.getNorth() - bounds.getSouth()) / 2;
    const box = { west: bounds.getWest() - padLng, east: bounds.getEast() + padLng, south: bounds.getSouth() - padLat, north: bounds.getNorth() + padLat };
    const features = withLines(shopLatinFeatures(map.querySourceFeatures(SHOP_SOURCE, { sourceLayer: 'shop' }), box, labels), 'label', NAME_EM);
    const setKey = JSON.stringify(features);
    if (setKey === lastKey) return;
    lastKey = setKey;
    source.setData({ type: 'FeatureCollection', features });
  };
  const soon = () => { if (!timer) timer = window.setTimeout(rebuild, 150) };
  const later = afterTurn(soon);   // 지도 돌리기 · 따라가기의 프레임 이동 · 그동안 온 타일은 멈춘 뒤 한 번(ui/heading_up afterTurn)
  map.on('moveend', later);
  map.on('sourcedata', event => { if (event.sourceId === SHOP_SOURCE && event.isSourceLoaded) later() });
  soon();
}

// 가게 층 붙이기(map/layers.mts addBasemap 이 한 번): tiles.json 을 받아 되면 source · 층을 OpenFreeMap 가게 층(bm-label-shop) 바로 밑에 붙인다.
// 붙이는 때는 바탕 지도가 다 올라간 뒤라, 그 사이 바뀐 OpenFreeMap 가게 층의 모양(테마 색 · 길찾기 흐림 · 심시티 지붕 이름표가 숨긴 것)을 그대로 옮겨 받는다
let tilesAsk:Promise<ShopTiles | null> | null = null;
export function addShopLayer(map:MapLibre, { font, halo, foreign }:{ font:string[]; halo:SymbolLayerSpecification['paint']; foreign:boolean }) {
  tilesAsk ??= fetch(serverUrl('./api/shops/tiles.json')).then(res => res.ok ? res.json() as Promise<unknown> : null).then(readShopTiles).catch(() => null);
  void tilesAsk.then(tiles => {
    if (!tiles || map.getSource(SHOP_SOURCE) || !map.getLayer('bm-label-shop')) return;
    map.addSource(SHOP_SOURCE, { type: 'vector', tiles: [tileUrl(tiles.tiles)], minzoom: Math.max(MINZOOM, tiles.minzoom), maxzoom: tiles.maxzoom,
      ...(tiles.bounds ? { bounds: tiles.bounds } : {}) });   // 출처는 메뉴 「데이터 출처」에(지도 아래 줄은 OFM 만)
    const osm = 'bm-label-shop', was = (map.getLayer(osm)?.serialize() as SymbolLayerSpecification | undefined)?.paint ?? {};
    const { 'text-color': textColor = '#8a7f6d', 'text-halo-color': haloColor, 'text-opacity': textOpacity, 'icon-opacity': iconOpacity } = was;
    const source = foreign ? { source: SHOP_LATIN_SOURCE } : { source: SHOP_SOURCE, 'source-layer': 'shop' };
    if (foreign) {
      map.addSource(SHOP_LATIN_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: SHOP_LOAD_LAYER, type: 'circle', source: SHOP_SOURCE, 'source-layer': 'shop', minzoom: MINZOOM, paint: { 'circle-opacity': 0, 'circle-stroke-opacity': 0, 'circle-radius': 0 } }, osm);
    }
    map.addLayer({ id: SHOP_LAYER, type: 'symbol', ...source, minzoom: MINZOOM, filter: shopFilter(foreign),
      layout: { 'text-field': foreign ? linesText('label') : NAME_EXPR, 'text-font': font, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, .75], 'text-max-width': linesWidth(NAME_EM),
        'icon-image': ['concat', 'poi-', SHOP_ICON_EXPR], 'icon-size': 1, 'symbol-sort-key': RANK_EXPR, visibility: map.getLayoutProperty(osm, 'visibility') === 'none' ? 'none' : 'visible' },
      paint: { ...halo, 'text-color': textColor, ...(haloColor === undefined ? {} : { 'text-halo-color': haloColor }), ...(textOpacity === undefined ? {} : { 'text-opacity': textOpacity }), ...(iconOpacity === undefined ? {} : { 'icon-opacity': iconOpacity }) } }, osm);
    if (foreign) followLatinShops(map);
  });
}
