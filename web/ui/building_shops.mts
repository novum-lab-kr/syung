// 층 거르기(시안 A — 2026-12-16 사용자 고름): 건물 · 가게 이름표를 누르면 그 건물 가게를 층별 목록 시트로(ui/building_shops_sheet.tsx — 층 안은 이름순 · 층 모르는 가게는 끝에).
// 가게가 1곳뿐인 건물 · 지하상가는 열지 않는다(2026-12-17 사용자 「가게 하나만 있는곳은 클릭안되게」 — 칠하지도 않고 빈 곳 누름과 같다).
// 건물과 가게 잇기: 가게 점이 든 국토부 건물 면. 가게 자료는 가게 지번에 국토부 건물이 딱 하나일 때만 그 건물로 붙인다(원래 점이 안이면 그대로 · 밖이면 면 안 대표점),
//  건물이 여럿 · 못 맞춤 · 지번코드와 건물관리번호 지번이 다르면 원래 좌표 — pipeline/build_kr_shops.py #375. 가게 타일에 건물 번호 · 주소 칸은 없다(name · branch · cat · kind · floor 뿐).
// 지하상가(웹 임시 셈): 타일에 지하상가 표시가 없어(지하상가 가게는 층 칸도 비어 있다) OSM 의 지하 쇼핑 점(layer < 0 · 이름에 지하상가 · 쇼핑센터) 둘레
//  MALL_RADIUS_M 안에서 건물 면 밖에 놓인 가게를 그 상가 가게로 본다 → 이름표에서 빼고(map/shops.mts hideShops) 상가 이름표를 누르면 같은 시트에 목록.
//  제대로 하려면 자료 쪽(가게 자료가 건물 면 밖 · 지하상가 가게를 표시)이 필요하다 — syung-be 후속.

import type { FilterSpecification, GeoJSONSource, Map as MapLibre, MapGeoJSONFeature, PointLike } from 'maplibre-gl';
import { BUILDING_SOURCE } from '../map/buildings.mts';
import { buildingBaseM, buildingHeightExpr, buildingHeightM } from '../map/building_props.mts';
import { tr } from '../i18n/index.mts';
import { grownRing, groupByFloor, headLines, heightOnSight, hiddenShopKeys, insideRing, isGroundFloor, keptOsmShops, readFloor, sameShopKind, shopCellM, sortShops, type OsmShop, type ShopInput } from '../map/shop_floors.mts';
import { hideShops, isFirstCat, OSM_SHOP_LAYER, osmShopBase, SHOP_LAYER, SHOP_SOURCE, shopIcon, shopKey, shopName, shopRank, setShopKind, setShopsQuiet, showOsmShops } from '../map/shops.mts';
import { osmKind, type ShopKind } from '../map/shop_kinds.mts';
import { createTileReader, createTileStamp, joinStamps } from '../map/tile_stamp.mts';
import type { BuildingShopsView } from './building_shops_sheet.tsx';
import { afterTurn } from './heading_up.mts';

const MALL_NAME = /지하\s*(쇼핑|상가)|쇼핑\s*센터|지하상가|지하도\s*상가/;
const MALL_RADIUS_M = 120;   // 강남역지하쇼핑센터 점 둘레(건물 면 밖 가게만 — 넓히면 길가 가게까지 든다: 220 m 에 270~425곳)
const MIN_SHOPS = 2;         // 이보다 적으면 시트를 열지 않는다
const GRID_DEG = 0.0005;     // 건물 면 칸 크기(약 45 m)
const M_PER_DEG_LAT = 111_320;
type Ring = [number, number][];
interface Shop extends ShopInput { floor:unknown; cat:unknown; at:[number, number]; key:string; rank:number }
interface SightView { getCameraLngLat():{ lng:number; lat:number }; getCameraAltitude():number }   // 지금 그린 카메라(map.painter.transform — city/roof_labels.mts 와 같은 길)
interface Mall { name:string; at:[number, number] }

const metersBetween = (one:readonly [number, number], two:readonly [number, number]):number =>
  Math.hypot((one[0] - two[0]) * M_PER_DEG_LAT * Math.cos(one[1] * Math.PI / 180), (one[1] - two[1]) * M_PER_DEG_LAT);
const ringsOf = (feature:{ geometry:GeoJSON.Geometry }):Ring[] => {
  const geometry = feature.geometry;
  if (geometry.type === 'Polygon') return geometry.coordinates[0] ? [geometry.coordinates[0] as Ring] : [];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flatMap(polygon => polygon[0] ? [polygon[0] as Ring] : []);
  return [];
};
const box = (ring:Ring) => {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const [lng, lat] of ring) { if (lng < west) west = lng; if (lng > east) east = lng; if (lat < south) south = lat; if (lat > north) north = lat }
  return { west, east, south, north };
};

// 타일 하나의 건물 면 묶음: 점은 배열 하나에 잇고(경도 · 위도 차례) 면마다 시작 자리와 상자(서 · 동 · 남 · 북)만 — 타일이 화면에 있는 동안 쥐니 작게
interface PackedRings { points:Float64Array; starts:Uint32Array; edges:Float64Array; cells:Map<number, number[]> }
const ringCell = (col:number, row:number):number => col * 1048576 + row;
const packRings = (features:{ geometry:GeoJSON.Geometry }[]):PackedRings => {
  const rings = features.flatMap(ringsOf), starts = new Uint32Array(rings.length + 1), edges = new Float64Array(rings.length * 4), cells = new Map<number, number[]>();
  rings.forEach((ring, index) => { starts[index + 1] = starts[index]! + ring.length });
  const points = new Float64Array(starts[rings.length]! * 2);
  rings.forEach((ring, index) => {
    let to = starts[index]! * 2;
    for (const [lng, lat] of ring) { points[to++] = lng; points[to++] = lat }
    const edge = box(ring);
    edges.set([edge.west, edge.east, edge.south, edge.north], index * 4);
    for (let col = Math.floor(edge.west / GRID_DEG); col <= Math.floor(edge.east / GRID_DEG); col++)
      for (let row = Math.floor(edge.south / GRID_DEG); row <= Math.floor(edge.north / GRID_DEG); row++) {
        const cell = ringCell(col, row), list = cells.get(cell);
        if (list) list.push(index); else cells.set(cell, [index]);
      }
  });
  return { points, starts, edges, cells };
};
// 그 점이 묶음의 index 번째 면 안인가(map/shop_floors.mts insideRing 과 같은 셈)
const insidePacked = ({ points, starts, edges }:PackedRings, index:number, at:readonly [number, number]):boolean => {
  const edge = index * 4;
  if (at[0] < edges[edge]! || at[0] > edges[edge + 1]! || at[1] < edges[edge + 2]! || at[1] > edges[edge + 3]!) return false;
  const from = starts[index]!, to = starts[index + 1]!;
  let inside = false;
  for (let corner = from, prev = to - 1; corner < to; prev = corner++) {
    const ax = points[corner * 2]!, ay = points[corner * 2 + 1]!, bx = points[prev * 2]!, by = points[prev * 2 + 1]!;
    if ((ay > at[1]) !== (by > at[1]) && at[0] < (bx - ax) * (at[1] - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};

// 누른 건물 칠하기(2026-12-16 사용자 「누른 건물 진하게 칠하게」): 시트가 열린 동안 그 건물 면 · 테두리를 진하게.
//  건물 타일에 feature id 가 없어(운영 'bld' 타일 2026-12-16 — id null · promoteId 없음) feature-state 대신 고른 고리만 따로 GeoJSON 층으로 덧그린다.
//  평면(3D 건물 끔)은 바닥 면 + 테두리, 3D 는 같은 높이 식(map/building_props.mts)으로 솟은 진한 건물 + 바닥 테두리
const PICK_SOURCE = 'bshop-pick', PICK_SOURCE_3D = 'bshop-pick-solid', PICK_FILL = 'bshop-pick-fill', PICK_LINE = 'bshop-pick-line', PICK_3D = 'bshop-pick-3d';
// 색(2026-12-16 사용자 A안 「노란색」): 슝 노랑 칠 + 라이트는 먹 테두리 · 다크는 연노랑 테두리
const PICK_COLOR = { light: { fill: '#ffd400', line: '#141414', solid: '#ffd400' }, dark: { fill: '#ffd400', line: '#fff6c2', solid: '#ffd400' } };
const SHEET_GAP_PX = 40;   // 시트 윗변과 건물 사이 띄울 거리(옮길 때)
const PICK_GROW_M = .6;    // 솟은 칠(PICK_3D)만 고리를 바깥으로 넓히는 거리 — 바탕 3D 건물 벽과 같은 자리면 끌 때 벽이 줄무늬로 깜빡인다(map/shop_floors.mts grownRing)
                           //  평면 면 · 테두리는 원래 고리(넓히면 벽 맞댄 이웃 건물 안으로 들어간다)

export interface BuildingShopsDeps {
  map:MapLibre;
  // 시트 열기(본체 — openSheetView). closed: 시트가 다른 것으로 바뀌거나 닫히면 부른다(칠한 건물 지우기)
  open(view:BuildingShopsView, closed:()=>void):void;
  sheet:HTMLElement;   // 아래 시트 — 닫힘('open' 클래스가 빠짐)을 보고 칠한 것을 지운다
  sheetPad():number;   // 시트가 가리는 아래 높이(px)
  solid():boolean;     // 지금 건물이 솟아 보이는가(모드 설정 map.buildings3d — 도시 모드는 바탕 3D 층 bm-bld3d 를 끄고 도시 건물이 대신 솟는다)
  dark():boolean;      // 지금 화면이 어두운 테마인가
  off():boolean;       // 지금 가게 목록을 열지 않는가(행사가 켜져 있다 — 아래에 행사 시트가 떠 있어 겹친다 · 2026-12-17 사용자)
  onShown?(shown:boolean):void;   // 가게 시트가 열렸다(열 때마다) · 닫혔다(손으로 닫음 · 다른 시트로 바뀜 — 다른 건물로 바뀌는 사이에는 부르지 않는다). 앱 다리가 쓴다
}
export function createBuildingShops({ map, open, sheet, sheetPad, solid, dark, off, onShown }:BuildingShopsDeps) {
  let malls:Mall[] = [], mallShops = new Map<string, Shop[]>();
  let kind:ShopKind | null = null;   // 상단 줄에서 고른 가게 종류(null = 전체)
  const ofKind = <T extends { icon:string }>(list:T[]):T[] => kind ? list.filter(shop => shop.icon === kind) : list;
  let quiet = false;                 // 가게를 숨기는 모드(설정 map.shops 거짓): 건물 · 가게를 눌러도 열지 않고, 종류를 고르지 않은 동안은 가게를 고르는 셈도 쉰다
  let picked = false, shown = false, swapping = false;   // shown: 가게 시트가 열려 있다 · swapping: 가게 시트를 새 내용으로 바꾸는 중

  // 칠할 층 셋(처음 칠할 때 한 번 — 평면 · 3D 중 보이는 쪽만 켠다)
  const pickLayers = () => {
    const colors = PICK_COLOR[dark() ? 'dark' : 'light'];
    for (const id of [PICK_SOURCE, PICK_SOURCE_3D]) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    if (!map.getLayer(PICK_FILL)) map.addLayer({ id: PICK_FILL, type: 'fill', source: PICK_SOURCE, paint: { 'fill-color': colors.fill, 'fill-opacity': .6 } }, map.getLayer('routes') ? 'routes' : undefined);
    if (!map.getLayer(PICK_LINE)) map.addLayer({ id: PICK_LINE, type: 'line', source: PICK_SOURCE, paint: { 'line-color': colors.line, 'line-width': 2.5 } }, map.getLayer('routes') ? 'routes' : undefined);
    if (!map.getLayer(PICK_3D)) {
      // 바탕 3D 건물(bm-bld3d) 바로 위 · 같은 높이에 조금 더(지붕이 겹쳐 깜빡이지 않게 — 벽은 pick 이 고리를 넓혀 겹치지 않게)
      const order = map.getStyle().layers.map(layer => layer.id), after = order[order.indexOf('bm-bld3d') + 1];
      map.addLayer({ id: PICK_3D, type: 'fill-extrusion', source: PICK_SOURCE_3D,
        paint: { 'fill-extrusion-color': colors.solid, 'fill-extrusion-opacity': .9,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, ['+', buildingHeightExpr(10), .4]] as never,
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0] } }, order.includes('bm-bld3d') && after ? after : undefined);
    }
    for (const [id, prop, value] of [[PICK_FILL, 'fill-color', colors.fill], [PICK_LINE, 'line-color', colors.line], [PICK_3D, 'fill-extrusion-color', colors.solid]] as const) map.setPaintProperty(id, prop, value);
    syncPick();
  };
  // 건물이 솟아 보이면 솟은 건물, 아니면 바닥 면(평면 모드 · 3D 끔)
  const syncPick = () => {
    if (!map.getLayer(PICK_3D)) return;
    const raised = !!map.getLayer('bm-bld3d') && solid();
    const want = (id:string, on:boolean) => { const value = on ? 'visible' : 'none'; if (map.getLayoutProperty(id, 'visibility') !== value) map.setLayoutProperty(id, 'visibility', value) };
    want(PICK_3D, picked && raised); want(PICK_FILL, picked && !raised); want(PICK_LINE, picked);
  };
  map.on('styledata', () => { if (picked) syncPick() });
  const unpick = () => {
    if (!picked) return;
    picked = false;
    for (const id of [PICK_SOURCE, PICK_SOURCE_3D]) map.getSource<GeoJSONSource>(id)?.setData({ type: 'FeatureCollection', features: [] });
    syncPick();
  };
  // 가게 시트가 사라졌다: 칠을 지우고 알린다
  const gone = () => { unpick(); if (shown && !swapping) { shown = false; onShown?.(false) } };
  const show = (view:BuildingShopsView) => {
    swapping = true;
    try { open(view, gone) } finally { swapping = false }
    shown = true; onShown?.(true);
  };
  // 시트가 닫히면(✕ · Esc · 끌어내리기 · 빈 곳 누름 — 'open' 이 빠진다) 지운다. 다른 시트로 바뀌는 것은 open 의 closed 가
  //  (열려 있다가 빠진 때만 — 새로 여는 동안의 클래스 바꿈 기록은 칠한 뒤에 늦게 온다)
  const wasOpen = (record:MutationRecord) => /(^|\s)open(\s|$)/.test(record.oldValue ?? '');
  new MutationObserver(records => { if (shown && !sheet.classList.contains('open') && records.some(wasOpen)) gone() })
    .observe(sheet, { attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  const pick = (ring:Ring, props:Record<string, unknown>) => {
    pickLayers();
    picked = true;
    // 높이 칸만 새 객체로(타일 feature 의 값을 그대로 넘기면 Worker 로 보내다 「_classRegistryKey」 오류 — 2026-12-16 로컬 확인)
    const heights = Object.fromEntries(['height', 'floors', 'render_height', 'render_min_height'].filter(key => props[key] != null).map(key => [key, Number(props[key])]));
    map.getSource<GeoJSONSource>(PICK_SOURCE)?.setData({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring.map(([lng, lat]) => [lng, lat])] } });
    map.getSource<GeoJSONSource>(PICK_SOURCE_3D)?.setData({ type: 'Feature', properties: heights, geometry: { type: 'Polygon', coordinates: [grownRing(ring, PICK_GROW_M)] } });
    syncPick();
    // 시트에 가리지 않게: 건물 둘레가 시트 위 보이는 칸 밖이면 그 칸 가운데로(줌은 그대로 · 시트 높이는 그린 뒤에 잰다)
    requestAnimationFrame(() => {
      if (!picked) return;
      const edge = box(ring), height = map.getContainer().clientHeight, pad = sheetPad();
      const corners = [[edge.west, edge.north], [edge.east, edge.north], [edge.west, edge.south], [edge.east, edge.south]].map(at => map.project(at as [number, number]).y);
      if (Math.max(...corners) <= height - pad - SHEET_GAP_PX && Math.min(...corners) >= SHEET_GAP_PX) return;
      map.easeTo({ center: [(edge.west + edge.east) / 2, (edge.south + edge.north) / 2], padding: { top: 0, bottom: pad, left: 0, right: 0 }, duration: 500 });
    });
  };

  const readTiles = createTileReader(map);   // 타일마다 푼 것을 되쓴다(map/tile_stamp.mts)
  // 같은 자리 · 같은 상호가 음식 · 소매와 다른 업종으로 두 번 든 가게의 열쇠(아래 겹침 거르기가 한쪽만 남기니 따로 적어 둔다 — 층 필터는 둘을 따로 본다)
  let twoCats = new Set<string>();
  const shops = ():Shop[] => {
    const parts = readTiles('shops', SHOP_SOURCE, { sourceLayer: 'shop' }, '', features => {
      const list:{ shop:Shop; twin:string }[] = [];
      for (const feature of features) {
        const name = shopName(feature.properties);
        if (feature.geometry.type !== 'Point' || !name) continue;
        // (겹침 열쇠에 층도 — 같은 자리 같은 이름이 9층 · 1층 두 줄로 오면 1층 줄이 빠져 지도 거르기에서 안 숨겨졌다 · 2026-12-16 강남 베리굿성형외과의원)
        const at = feature.geometry.coordinates as [number, number], twin = `${name}|${String(feature.properties.floor ?? '')}|${at[0].toFixed(6)},${at[1].toFixed(6)}`;
        // (name 은 상호만 · 지점은 branch 로 따로 — 시트가 지점을 옅게 그린다. 숨길 열쇠 · 겹침 열쇠는 상호 + 지점 그대로)
        const branch = typeof feature.properties.branch === 'string' ? feature.properties.branch.trim() : '';
        list.push({ twin, shop: { name: String(feature.properties.name).trim(), branch, icon: shopIcon(feature.properties), floor: feature.properties.floor, cat: feature.properties.cat, at, rank: shopRank(feature.properties),
          key: shopKey(feature.properties) } });
      }
      return list;
    });
    const found:Shop[] = [], seen = new Map<string, Shop>();
    twoCats = new Set();
    for (const list of parts) for (const { shop, twin } of list) {
      const kept = seen.get(twin);
      if (!kept) { seen.set(twin, shop); found.push(shop) }
      else if (isFirstCat(kept.cat) !== isFirstCat(shop.cat)) twoCats.add(shop.key);
    }
    return found;
  };
  // 건물 면 칸 나누기(타일마다 GRID_DEG 칸에 걸친 면 번호) — 가게 수 × 면 수를 다 대 보지 않게
  const ringGrid = () => {
    const parts = readTiles('rings', BUILDING_SOURCE, { sourceLayer: 'building' }, '', packRings);
    // 그 점이 든 면 번호(없으면 -1 — 타일 경계에서 같은 건물이 조각나면 조각마다 다른 번호다)
    return (at:[number, number]):number => {
      const cell = ringCell(Math.floor(at[0] / GRID_DEG), Math.floor(at[1] / GRID_DEG));
      let first = 0;   // 앞 타일들의 면 수
      for (const part of parts) {
        for (const index of part.cells.get(cell) ?? []) if (insidePacked(part, index, at)) return first + index;
        first += part.starts.length - 1;
      }
      return -1;
    };
  };

  // 지도가 멈추거나 가게 · 건물 타일이 오면: ① 건물마다 1층 가게 이름표 하나(차례 shopRank → 이름 — 카카오맵 강남역 밀도 참고)
  //  — 줌 18 아래는 그중 순위 0 만 거리 칸마다 하나(shopCellM — 나머지는 건물을 누르면 시트에) ② 지하상가 셈(상가 점 → 둘레의 건물 면 밖 가게)
  // 바탕 지도(OSM) 가게 층: 같은 칸 크기로 순위 0 업종만 칸마다 하나(map/shop_floors.mts keptOsmShops). 상가정보 자료가 없어도 한다
  //  (지금 층 필터를 통과하는 것만 후보 — 정류장 · 큰 곳처럼 원래 안 그리는 점이 칸을 차지하지 않게)
  // 되풀이 건너뛰기: 결과를 정하는 것(타일 자료 · 고른 종류 · 칸 크기 · 바탕 층 필터)이 지난번과 모두 같으면 다시 세지 않는다 — 지난 결과가 층 필터 · malls 에 그대로 있다.
  //  화면 범위는 안 본다(타일 전체로 센다). 줌 16 아래 · source 없음으로 일찍 끝날 때는 지난 결과도 그대로라 열쇠를 안 건드린다
  const stampOf = createTileStamp(map);
  let osmDone:string | null = null, osmDoneBase:unknown = null, shopsDone:string | null = null;
  const refreshOsm = () => {
    const zoom = map.getZoom(), cellM = shopCellM(zoom), base = osmShopBase();
    if (zoom < 16) return;   // (가게 층 minzoom — 다시 들어올 때 고른다)
    if (!cellM || !base || !map.getSource('ofm')) { osmDone = null; showOsmShops(map, null); return }
    const stamp = joinStamps(stampOf('ofm'), kind ?? '', cellM);
    if (stamp !== null && stamp === osmDone && base === osmDoneBase) return;
    const found:OsmShop[] = readTiles('osm', 'ofm', { sourceLayer: 'poi', filter: base as FilterSpecification }, kind ?? '', features => {
      const list:OsmShop[] = [];
      for (const feature of features) {
        const props = feature.properties, id = feature.id;
        if (feature.geometry.type !== 'Point' || id == null) continue;
        if (kind && osmKind(props.class, props.subclass) !== kind) continue;
        list.push({ id, name: String(props.name), cls: String(props.class), sub: String(props.subclass ?? ''), rank: Number(props.rank) || 0, at: feature.geometry.coordinates as [number, number] });
      }
      return list;
    }).flat();
    showOsmShops(map, keptOsmShops(found, cellM, !kind), new Set(found.map(shop => shop.id)), `${kind ?? ''}|${cellM}`);
    osmDone = stamp; osmDoneBase = base;
  };

  // 붙잡기(지도 돌리기를 켠 동안 — 본체가 가게 이름표 층 둘을 숨긴다 · 18단계): 숨은 층의 필터를 다시 거는 것도 바탕 타일을 통째로 다시 지어
  //  안드로이드 흉내(CPU 4배 · z16)에서 그리기가 17~20 → 30장/초로 갈렸다. 붙잡은 동안은 세지 않고, 놓을 때 한 번 센다
  let held = false, missed = false;
  const refresh = () => {
    if (quiet && !kind) return;
    if (held) { missed = true; return }
    refreshOsm();
    if (!map.getSource(SHOP_SOURCE) || map.getZoom() < 16) return;   // (가게 타일이 없는 곳 · 줌)
    const cellM = shopCellM(map.getZoom()), stamp = joinStamps(stampOf('ofm'), stampOf(SHOP_SOURCE), stampOf(BUILDING_SOURCE), kind ?? '', cellM);
    if (stamp !== null && stamp === shopsDone) return;
    const found = new Map<string, Mall>();
    for (const mall of readTiles('malls', 'ofm', { sourceLayer: 'poi' }, '', features => {
      const list:Mall[] = [];
      for (const feature of features) {
        const props = feature.properties, name = typeof props.name === 'string' ? props.name : '';
        if (feature.geometry.type !== 'Point' || !MALL_NAME.test(name) || !(Number(props.layer) < 0 || Number(props.level) < 0)) continue;
        list.push({ name, at: feature.geometry.coordinates as [number, number] });
      }
      return list;
    }).flat()) if (!found.has(mall.name)) found.set(mall.name, mall);
    malls = [...found.values()];
    const all = shops(), ringOf = ringGrid(), next = new Map<string, Shop[]>();
    const where = new Map<Shop, number>(all.map(shop => [shop, ringOf(shop.at)]));
    // (층 칸이 비었거나 지하인 것만 — 강남역 지하상가 가게 26곳 중 25곳이 빈 칸 · 「1」 「2」 층이 적힌 것은 면이 잘린 길가 건물 가게다)
    const mallFloor = (floor:unknown):boolean => { const level = readFloor(floor).kind; return level === 'under' || (level === 'unknown' && !String(floor ?? '').trim()) };
    for (const mall of malls) next.set(mall.name, all.filter(shop => where.get(shop) === -1 && mallFloor(shop.floor) && metersBetween(shop.at, mall.at) <= MALL_RADIUS_M));
    mallShops = next;
    const inMall = new Set<Shop>([...next.values()].flat());
    // (종류를 골랐으면 그 종류만 놓고 건물 · 칸마다 하나를 고른다 — 모두 같은 종류라 순위는 0 으로 맞춘다. 다른 종류는 층 필터가 뺀다)
    const hidden = hiddenShopKeys(ofKind(all).map(shop => ({ ...shop, rank: kind ? 0 : shop.rank, name: shop.branch ? `${shop.name} ${shop.branch}` : shop.name, ring: where.get(shop) ?? -1, mall: inMall.has(shop) })), cellM);
    const present = new Set(all.map(shop => shop.key)), scope = `${kind ?? ''}|${cellM}`;
    if (kind || !cellM) hideShops(map, hidden, present, scope);
    else {
      // 거리 칸으로 고를 때는 순위 0 만 남는다 — 나머지는 층 조건이 빼고(map/shops.mts alsoKeys), 목록에는 그 조건을 지나는 가게만 적는다
      const gone = new Set(hidden), ground = all.filter(shop => isGroundFloor(shop.floor));
      const firsts = new Set([...ground.filter(shop => isFirstCat(shop.cat)).map(shop => shop.key), ...twoCats]);
      const also = [...new Set([...ground.filter(shop => !isFirstCat(shop.cat)).map(shop => shop.key), ...twoCats])].filter(key => !gone.has(key)).sort();
      hideShops(map, hidden.filter(key => firsts.has(key)), present, scope, also);
    }
    shopsDone = stamp;
  };
  let timer = 0;
  const soon = () => { if (!timer) timer = window.setTimeout(() => { timer = 0; refresh() }, 300) };
  const later = afterTurn(soon);   // 지도 돌리기 · 따라가기의 프레임 이동 · 그동안 온 타일은 멈춘 뒤 한 번(ui/heading_up afterTurn)
  map.on('moveend', later);
  map.on('sourcedata', event => { if (event.isSourceLoaded && [SHOP_SOURCE, BUILDING_SOURCE, 'ofm'].includes(event.sourceId)) later() });

  const openMall = (name:string):boolean => {
    const list = sameShopKind(mallShops.get(name) ?? []);
    if (!list.length) return false;
    if (sortShops(list).length < MIN_SHOPS) return false;   // (전체 수로 본다 — 종류를 골라도 열리는 곳은 같다)
    const shopsSorted = sortShops(ofKind(list));
    if (!shopsSorted.length) return false;   // 고른 종류가 없는 곳
    // 층 묶기는 건물과 같다(층 칸이 거의 비어 있어 — 강남역 26곳 중 25곳 — 아는 층이 없으면 제목 없는 한 묶음) · 칠할 건물 없음
    show({ title: name, sub: tr('지하상가 · 가게 {n}곳', { n: shopsSorted.length }), floors: 0, groups: groupByFloor(shopsSorted) });
    return true;
  };
  // 열었으면 'opened' · 가게가 1곳뿐이라 안 열었으면 'few'(그 건물을 누른 것이니 뒤 · 옆 건물로 넘어가지 않는다) · 가게가 없으면 'none'
  const openBuilding = (ring:Ring, props:Record<string, unknown>):'opened' | 'few' | 'none' => {
    const edge = box(ring);
    const list = sameShopKind(shops().filter(shop => shop.at[0] >= edge.west && shop.at[0] <= edge.east && shop.at[1] >= edge.south && shop.at[1] <= edge.north && insideRing(shop.at, ring)));
    if (!list.length) return 'none';
    // 머리 두 줄: 건물 이름 칸(국토부 GIS건물통합정보 — 근처 건물의 약 1/4 만 있다) → 없으면 용도 · 가게 종류 공통 말(map/shop_floors.mts headLines — 타일에 주소 칸이 없다)
    const floors = Number(props.floors) > 0 ? Number(props.floors) : 0;
    if (sortShops(list, floors).length < MIN_SHOPS) return 'few';   // (전체 수로 본다 — 종류를 골라도 열리는 건물은 같다)
    const ofThat = ofKind(list), shopsSorted = sortShops(ofThat, floors);   // (위층 글은 건물 층수 안일 때만)
    if (!shopsSorted.length) return 'few';   // 고른 종류가 없는 건물
    show({ ...headLines(props.name, props.use, floors, ofThat), floors, groups: groupByFloor(shopsSorted) });
    pick(ring, props);   // (show 뒤 — 앞 시트의 closed 가 먼저 돈다)
    return 'opened';
  };
  const ringAt = (at:[number, number]):{ ring:Ring; props:Record<string, unknown> } | null => {
    const pad = 1e-6, rings:{ ring:Ring; props:Record<string, unknown> }[] = [];
    for (const feature of map.querySourceFeatures(BUILDING_SOURCE, { sourceLayer: 'building' })) for (const ring of ringsOf(feature)) {
      const edge = box(ring);
      if (at[0] >= edge.west - pad && at[0] <= edge.east + pad && at[1] >= edge.south - pad && at[1] <= edge.north + pad && insideRing(at, ring)) rings.push({ ring, props: feature.properties });
    }
    return rings[0] ?? null;
  };
  // 손가락이 닿은 솟은 건물들(눈에 가까운 차례) — 도시 모드에서 바탕 3D 층 대신. 그 층은 투명도 0 이어도 타일마다 벽을 지어 GL 에 올려서
  //  (서울 한 바퀴에 약 160 MB — 2026-12-17 잼) 끄고, 같은 높이로 건물 타일을 직접 찾는다
  const solidsAt = (at:[number, number]):{ ring:Ring; props:Record<string, unknown> }[] => {
    const view = (map as MapLibre & { painter:{ transform:SightView } }).painter.transform, eye = view.getCameraLngLat(), eyeM = view.getCameraAltitude(), hits:{ ring:Ring; props:Record<string, unknown>; seen:number }[] = [];
    const sight = box([at, [eye.lng, eye.lat]]);
    const drawn = map.getFilter('bm-bld3d');   // 층에 걸린 필터 그대로 — 층에 물을 때와 같은 건물만 찾게
    for (const feature of map.querySourceFeatures(BUILDING_SOURCE, { sourceLayer: 'building', ...drawn && { filter: drawn as FilterSpecification } })) for (const ring of ringsOf(feature)) {
      const edge = box(ring);
      if (edge.west > sight.east || edge.east < sight.west || edge.south > sight.north || edge.north < sight.south) continue;
      const height = buildingHeightM(feature.properties), seen = heightOnSight([eye.lng, eye.lat], eyeM, at, ring, buildingBaseM(feature.properties), Number.isFinite(height) ? height : 10);   // (높이를 모르면 10 m — map/layers.mts bm-bld3d 와 같다)
      if (seen != null) hits.push({ ring, props: feature.properties, seen });
    }
    return hits.sort((one, two) => two.seen - one.seen);
  };
  // 가게 이름표인가: 상가정보 층은 모두 · 바탕 지도(OSM) 두 층은 가게 종류 표에 드는 것만(공원 · 학교 · 도서관 · 경찰 같은 곳은 아니다)
  const isShopLabel = (label:MapGeoJSONFeature):boolean => label.layer.id === SHOP_LAYER || osmKind(label.properties.class, label.properties.subclass) !== 'other';
  const layersHere = (ids:string[]):string[] => ids.filter(id => map.getLayer(id));

  return {
    // 상단 줄에서 가게 종류를 골랐다(null = 전체): 지도 이름표를 바로 거르고 칸마다 하나를 다시 고른다(열려 있던 목록은 그대로 — 부르는 쪽이 정한다)
    hold(on:boolean):void { held = on; if (!on && missed) { missed = false; refresh() } },
    setKind(next:ShopKind | null):void { if (next === kind) return; kind = next; setShopKind(map, next); refresh() },
    setQuiet(on:boolean):void { if (on === quiet) return; quiet = on; setShopsQuiet(map, on); refresh() },   // 나가면 그동안 쉰 셈을 한 번 한다
    get kind():ShopKind | null { return kind },
    // 지도 누름(본체 click — 역 · 열차 · 행사 · 버스 다음): 가게 이름표 → 그 가게가 든 건물(모르면 열지 않는다 — 2026-12-17 사용자 「건물 모르는 가게 누르는 것도 고쳐줘」), 지하상가 이름표 → 상가 목록, 건물 → 그 건물. 열었으면 true
    tap(point:PointLike, lngLat:{ lng:number; lat:number }):boolean {
      if (quiet || off() || !map.getSource(SHOP_SOURCE) || map.getZoom() < 16) return false;
      const labels:MapGeoJSONFeature[] = map.queryRenderedFeatures(point, { layers: layersHere([SHOP_LAYER, OSM_SHOP_LAYER, 'bm-label-poi']) });
      for (const label of labels) {
        const name = typeof label.properties.name === 'string' ? label.properties.name : '';
        const isMall = malls.some(mall => mall.name === name);
        if (isMall && mallShops.get(name)?.length) return openMall(name);
        if (label.geometry.type === 'Point') {
          const found = ringAt(label.geometry.coordinates as [number, number]);
          const result = found ? openBuilding(found.ring, found.props) : 'none';
          if (result !== 'none') return result === 'opened';
        }
        if (!isMall && isShopLabel(label)) return false;   // 건물을 못 찾은 가게 — 손가락 밑 건물(3D 벽 등)은 이 가게의 건물이 아니다
      }
      if (solid() && map.getLayer('bm-bld3d') && map.getLayoutProperty('bm-bld3d', 'visibility') === 'none') for (const { ring, props } of solidsAt([lngLat.lng, lngLat.lat])) {
        const result = openBuilding(ring, props);
        if (result !== 'none') return result === 'opened';
      }
      for (const building of map.queryRenderedFeatures(point, { layers: layersHere(['bm-bld3d', 'bm-bld']) })) {
        const found = ringsOf(building).find(ring => insideRing([lngLat.lng, lngLat.lat], ring)) ?? ringsOf(building)[0];
        const result = found ? openBuilding(found, building.properties) : 'none';
        if (result !== 'none') return result === 'opened';
      }
      const found = ringAt([lngLat.lng, lngLat.lat]);
      return !!found && openBuilding(found.ring, found.props) === 'opened';
    },
  };
}
