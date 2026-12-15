// 바탕 지도 가게 이름표 — 공공 상가정보(2026-12-15 바탕 지도 정밀화 4단계 · 사용자 「가게 정보가 너무 없고」).
// 자료: 소상공인시장진흥공단 상가(상권)정보(서버 /api/shops — 층 shop · 칸 name · branch · cat(대분류 2자) · kind(소분류 6자) · floor · z15~16).
// 서버가 자료를 내주면(tiles.json 200) 가게 층 bm-label-shop-kr 을 붙이고, 상가정보 가게가 실제로 온 z16 타일 칸 안의 OpenFreeMap 가게 층(bm-label-shop)은
//  상가정보에 없는 종류(은행 · 우체국 · 관공서 · 학교 …)만 남긴다. 자료가 없으면(503 · 404 · 끊김) 지금처럼 OpenFreeMap 가게 그대로.
//  (bounds 네모로 거르지 않는다 — 네모 안 대전 · 청주 · 세종 · 안동은 상가정보 타일이 비어 OSM 가게까지 사라졌다 · 2026-12-15 리뷰)
// 모든 모드가 같이 쓰는 바탕 층이다. 다른 화면 파일을 import 하지 않는다(본체가 같은 단계에서 요청 — map/layers.mts 가 부른다).

import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MapLibre, SymbolLayerSpecification } from 'maplibre-gl';
import { serverUrl } from '../lib/server_url.mts';
import { romanizeKorean } from '../lib/romanize.mts';
import { readTileJson, tileUrl, type TileJson } from './tilejson.mts';

type Expr = ExpressionSpecification;
export const SHOP_SOURCE = 'shops';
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

// 종류 아이콘(map/layers.mts poi-<종류>): 카페(카페 · 빵 · 아이스크림 — OSM cafe 와 같은 묶음) · 음식(대분류 I2) · 가게(G2) · 그 밖
const CAFE_KINDS = ['I21201', 'I21001', 'I21008'];
export function shopIcon(props:Readonly<Record<string, unknown>>):string {
  if (CAFE_KINDS.includes(String(props.kind))) return 'cafe';
  if (props.cat === 'I2') return 'food';
  if (props.cat === 'G2') return 'shop';
  return 'other';
}
const ICON_EXPR:Expr = ['match', ['get', 'kind'], CAFE_KINDS, 'cafe', ['match', ['get', 'cat'], 'I2', 'food', 'G2', 'shop', 'other']];
// 겹칠 때 먼저 자리를 잡는 차례(작을수록 앞): 1층(층 칸이 비었으면 1층으로 본다 — 빈 칸 46 %) → 음식 · 소매 → 병원 · 숙박 · 수리 · 교육 · 운동 → 사무(과학·기술 · 시설관리 · 부동산)
//  길에서 보이는 가게부터(카카오맵처럼 거리에 나온 가게가 먼저 보이게)
const GROUND_FLOORS = ['', '1', '01'];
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

// OpenFreeMap 가게 중 상가정보에 없는 종류(OpenMapTiles poi class): 가게 자료 범위 안에서도 이것들은 OSM 으로 남긴다
export const OSM_ONLY_CLASSES = ['bank', 'post', 'police', 'fire_station', 'library', 'place_of_worship', 'town_hall', 'townhall', 'school', 'college', 'kindergarten', 'museum', 'art_gallery', 'information', 'embassy', 'prison', 'cemetery', 'attraction', 'castle', 'monument', 'stadium', 'zoo', 'park'];
// 가게 칸 = 가게 층 타일 줌(16)의 타일 하나. 상가정보 가게 점이 하나라도 온 칸만 '자료 있는 칸'으로 친다(204 · 빈 타일은 점이 없어 빠진다)
const CELL_Z = 16, CELL_N = 2 ** CELL_Z;
const cellLng = (x:number) => x / CELL_N * 360 - 180;
const cellLat = (y:number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / CELL_N))) * 180 / Math.PI;
// 가게 점들 → 그 점이 든 칸 열쇠 'x/y'(겹친 것 하나 · 정렬 — 전과 같은지 글자로 견준다)
export function shopCells(found:Iterable<TileShop>):string[] {
  const cells = new Set<string>();
  for (const shop of found) {
    if (shop.geometry.type !== 'Point') continue;
    const [lng, lat] = shop.geometry.coordinates as [number, number];
    const x = Math.floor((lng + 180) / 360 * CELL_N), y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * CELL_N);
    if (x >= 0 && x < CELL_N && y >= 0 && y < CELL_N) cells.add(`${x}/${y}`);
  }
  return [...cells].sort();
}
// 칸들 → 'within' 식이 읽는 GeoJSON MultiPolygon(칸마다 네모 하나)
function cellsPolygon(cells:readonly string[]) {
  const coordinates = cells.map(cell => {
    const [x, y] = cell.split('/').map(Number) as [number, number];
    const west = cellLng(x), east = cellLng(x + 1), north = cellLat(y), south = cellLat(y + 1);
    return [[[west, south], [east, south], [east, north], [west, north], [west, south]]];
  });
  return { type: 'MultiPolygon' as const, coordinates };
}
// OpenFreeMap 가게 층 필터: 상가정보 가게가 온 칸 안은 OSM 에만 있는 종류만, 그 밖(칸이 없으면 어디서나)은 전과 같게
export function osmShopFilter(base:FilterSpecification, cells:readonly string[]):FilterSpecification {
  if (!cells.length) return base;
  const osmOnly:Expr = ['in', ['get', 'class'], ['literal', OSM_ONLY_CLASSES]];
  return ['all', base as Expr, ['any', osmOnly, ['!', ['within', cellsPolygon(cells)]]]] as FilterSpecification;
}
// 지도가 멈추거나 가게 타일이 오면 받아 둔 가게 타일의 칸을 다시 세어, 바뀌었을 때만 OpenFreeMap 가게 층 필터를 고친다(base = 붙이기 전 필터)
function followShopCells(map:MapLibre, osm:string, base:FilterSpecification) {
  let lastKey = '', timer = 0;
  const rebuild = () => {
    timer = 0;
    if (!map.getLayer(osm) || map.getZoom() < MINZOOM - .5) return;
    const cells = shopCells(map.querySourceFeatures(SHOP_SOURCE, { sourceLayer: 'shop' })), key = cells.join(',');
    if (key === lastKey) return;
    lastKey = key;
    map.setFilter(osm, osmShopFilter(base, cells));
  };
  const soon = () => { if (!timer) timer = window.setTimeout(rebuild, 150) };
  map.on('moveend', soon);
  map.on('sourcedata', event => { if (event.sourceId === SHOP_SOURCE && event.isSourceLoaded) soon() });
  soon();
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
    if (label === undefined) { label = romanizeKorean(name); labels.set(name, label); }
    if (!label) continue;
    const { cat, kind, floor } = shop.properties;
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: { name, label, cat, kind, ...(floor === undefined ? {} : { floor }) } });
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
    const features = shopLatinFeatures(map.querySourceFeatures(SHOP_SOURCE, { sourceLayer: 'shop' }), box, labels);
    const setKey = JSON.stringify(features);
    if (setKey === lastKey) return;
    lastKey = setKey;
    source.setData({ type: 'FeatureCollection', features });
  };
  const soon = () => { if (!timer) timer = window.setTimeout(rebuild, 150) };
  map.on('moveend', soon);
  map.on('sourcedata', event => { if (event.sourceId === SHOP_SOURCE && event.isSourceLoaded) soon() });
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
    map.addLayer({ id: SHOP_LAYER, type: 'symbol', ...source, minzoom: MINZOOM, filter: ['has', 'name'],
      layout: { 'text-field': foreign ? ['get', 'label'] : NAME_EXPR, 'text-font': font, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, .75], 'text-max-width': 8,
        'icon-image': ['concat', 'poi-', ICON_EXPR], 'icon-size': 1, 'symbol-sort-key': RANK_EXPR, visibility: map.getLayoutProperty(osm, 'visibility') === 'none' ? 'none' : 'visible' },
      paint: { ...halo, 'text-color': textColor, ...(haloColor === undefined ? {} : { 'text-halo-color': haloColor }), ...(textOpacity === undefined ? {} : { 'text-opacity': textOpacity }), ...(iconOpacity === undefined ? {} : { 'icon-opacity': iconOpacity }) } }, osm);
    followShopCells(map, osm, map.getFilter(osm) as FilterSpecification);
    if (foreign) followLatinShops(map);
  });
}
