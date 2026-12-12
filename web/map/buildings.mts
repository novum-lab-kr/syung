// 지도 건물 자료(2026-12-11): 수도권은 국토교통부 GIS건물통합정보(V-World · CC BY — 서버 /api/buildings/{z}/{x}/{y}.pbf, 층 building · 칸 name · floors · height),
// 그 밖 · 서버에 자료가 없을 때는 지금처럼 OpenFreeMap(OSM). 타일마다 둘 중 하나만 쓴다(겹쳐 그리지 않는다).
// 건물을 읽는 모두(바탕 건물 bm-bld · 3D bm-bld3d · 해 그림자 · 열차 깊이 · 도시 건물 · 도시 생활)가 source 'bld' 하나를 읽는다.
// 모드 설정 map.buildings: 'kr'(국토부 먼저) · 'osm'(OpenFreeMap 그대로 — 조선 · 레트로 · 나라 · 스타 · 롤코는 지금 건물 처리 그대로).
// 종류가 바뀌면 source 를 지우고 다시 넣는다: setTiles 는 다시 받는 동안 옛 타일이 남아 도시 건물이 옛 자료로 지을 틈이 있다.
// 다른 화면 파일을 import 하지 않는다(본체가 직접 import — 첫 화면 요청 한 단계).

import type { GeoJSONSource, LayerSpecification, Map as MapLibre, SymbolLayerSpecification, VectorSourceSpecification } from 'maplibre-gl';
import { serverUrl } from '../lib/server_url.mts';
import { romanizeKorean } from '../lib/romanize.mts';
import { tr } from '../i18n/index.mts';
import { buildingNamePoints, isBuildingTile } from './building_props.mts';

export type BuildingKind = 'kr' | 'osm';
export const BUILDING_SOURCE = 'bld';
export const BUILDING_NAME_LAYER = 'bm-label-bld';
const BUILDING_NAME_SOURCE = 'bm-bld-name';
const PROTOCOL = 'syung-bld';
const OFM_TILEJSON = 'https://tiles.openfreemap.org/planet';
// 출처 표시는 자료 조건(CC BY)이라 국토부 자료를 쓰는 동안 늘 지도에 보인다. 글은 화면 언어로(언어를 바꾸면 페이지를 다시 열어 이 값도 다시 정해진다)
export const KR_BUILDINGS_ATTRIBUTION = `<a href="https://www.vworld.kr/" target="_blank" rel="noopener">${tr('국토교통부 GIS건물통합정보(V-World)')}</a>`;
// 국토부 타일이 있을 수 있는 곳(서울 · 인천 · 경기 — 서해 섬까지 넉넉히): 밖은 서버에 묻지 않고 바로 OpenFreeMap
const KR_BOX = { west: 124.5, east: 127.9, south: 36.8, north: 38.4 };
const NAME_MINZOOM = 17;

// 그 줌 · 자리 타일의 경위도 범위가 국토부 상자와 겹치는가
function inKrBox(z:number, x:number, y:number):boolean {
  const n = 2 ** z, lng = (tx:number) => tx / n * 360 - 180, lat = (ty:number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI;
  return lng(x + 1) > KR_BOX.west && lng(x) < KR_BOX.east && lat(y) > KR_BOX.south && lat(y + 1) < KR_BOX.north;
}

// OpenFreeMap 타일 주소 틀: 바탕 source 'ofm' 이 받은 TileJSON 의 것(아직이면 TileJSON 을 직접 — 브라우저 캐시를 같이 쓴다)
let tileJsonAsk:Promise<string> | null = null;
function ofmTemplate(map:MapLibre):Promise<string> {
  const known = (map.getSource('ofm') as { tiles?:string[] } | undefined)?.tiles?.[0];
  if (known) return Promise.resolve(known);
  tileJsonAsk ??= fetch(OFM_TILEJSON).then(res => res.json()).then((json:{ tiles?:unknown[] }) => {
    const first = json.tiles?.[0];
    if (typeof first !== 'string') throw new Error('OpenFreeMap TileJSON 에 tiles 가 없다');
    return first;
  }).catch(err => { tileJsonAsk = null; throw err });
  return tileJsonAsk;
}

// 타일 한 장(시험이 부르니 export): kr 이면 국토부(200 이고 몸통이 건물 벡터 타일일 때만 — isBuildingTile) → 아니면(204 빈 타일 · 503 자료 없음 · 오류 안내 HTML · 잘린 몸통 · 그 밖 오류) 같은 z/x/y 의 OpenFreeMap 타일
export async function loadTile(map:MapLibre, url:string, signal:AbortSignal):Promise<{ data:ArrayBuffer }> {
  const [kind, ...rest] = url.slice(`${PROTOCOL}://`.length).split('/'), [z, x, y] = rest.map(Number) as [number, number, number];
  if (kind === 'kr' && inKrBox(z, x, y)) {
    try {
      const res = await fetch(serverUrl(`./api/buildings/${z}/${x}/${y}.pbf`), { signal });
      if (res.status === 200) { const data = await res.arrayBuffer(); if (isBuildingTile(new Uint8Array(data))) return { data } }
    } catch (err) { if (signal.aborted) throw err }   // 끊긴 연결 · 서버 오류는 OpenFreeMap 으로(지도에서 건물이 사라지지 않게)
  }
  const template = await ofmTemplate(map);
  const res = await fetch(template.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), { signal });
  if (res.status === 204 || res.status === 404) return { data: new ArrayBuffer(0) };   // (그 자리에 아무것도 없음)
  if (!res.ok) throw new Error(`건물 타일 ${z}/${x}/${y}: ${res.status}`);
  return { data: await res.arrayBuffer() };
}

// 'bld' source 정의: 국토부 · OpenFreeMap 모두 z14 타일 하나만(더 가까이는 MapLibre 가 늘려 그린다 — 건물 층은 줌 14 부터)
function sourceSpec(kind:BuildingKind):VectorSourceSpecification {
  return { type: 'vector', tiles: [`${PROTOCOL}://${kind}/{z}/{x}/{y}`], minzoom: 14, maxzoom: 14, ...(kind === 'kr' ? { attribution: KR_BUILDINGS_ATTRIBUTION } : {}) };
}
interface ProtocolHost { addProtocol(name:string, load:(params:{ url:string }, abort:AbortController) => Promise<{ data:ArrayBuffer }>):void }
let current:BuildingKind | null = null;
// 바탕 지도를 올릴 때 한 번(layers.mts addBasemap): 받는 길 등록 + source. kind 는 지금 모드의 map.buildings
export function addBuildingSource(map:MapLibre, maplibre:ProtocolHost, kind:BuildingKind) {
  maplibre.addProtocol(PROTOCOL, (params, abort) => loadTile(map, params.url, abort.signal));
  map.addSource(BUILDING_SOURCE, sourceSpec(kind));
  current = kind;
}
// 모드가 바뀌어 종류가 바뀌면: 'bld' 를 읽는 층을 지금 모양(색 · 필터 · 투명도 그대로) · 자리로 기억해 두고 source 를 갈아 끼운 뒤 같은 자리에 다시 넣는다
export function setBuildingKind(map:MapLibre, kind:BuildingKind) {
  if (kind === current || !map.getSource(BUILDING_SOURCE)) return;
  const order = map.getLayersOrder();
  const saved = order.flatMap((id, index) => {
    const layer = map.getLayer(id);
    return layer && 'source' in layer && layer.source === BUILDING_SOURCE ? [{ id, spec: layer.serialize() as LayerSpecification, before: order[index + 1] }] : [];
  });
  for (const { id } of saved) map.removeLayer(id);
  map.removeSource(BUILDING_SOURCE);
  map.addSource(BUILDING_SOURCE, sourceSpec(kind));
  current = kind;
  for (const { spec, before } of saved.reverse()) map.addLayer(spec, before && map.getLayer(before) ? before : undefined);   // 뒤에서부터: 바로 뒤 층이 먼저 돌아와 있다
}

// 건물 이름표(2026-12-11 사용자 답 「가게 먼저 · 건물 이름 줌 17」): 아이콘 없이 작은 회색 글자, 가게 · 큰 곳 이름표 밑(그들이 먼저 자리를 잡는다).
// 이름 거르기 · 같은 이름 하나만은 JS 에서(스타일 식에는 정규식이 없다 — map/building_props.mts). 외국어 화면은 한글을 로마자로(#333 과 같은 규칙).
// 자료는 지도가 멈추거나 건물 타일이 다 오면 화면(가로 · 세로 반씩 더) 안 'bld' 타일에서 다시 — 보낼 것이 전과 같으면 setData 를 건너뛴다
export function addBuildingNames(map:MapLibre, { before, font, halo, foreign }:{ before:string; font:string[]; halo:SymbolLayerSpecification['paint']; foreign:boolean }) {
  map.addSource(BUILDING_NAME_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: BUILDING_NAME_LAYER, type: 'symbol', source: BUILDING_NAME_SOURCE, minzoom: NAME_MINZOOM,
    // 가게 이름표(11 · 아이콘)보다 한 단계 작게 · 둘레를 넓혀 덜 빽빽하게, 글자는 진하게 · 테두리 두껍게(어두운 건물 면 위에서도 읽히게 — 2026-12-11 design). 색은 테마가(palette bldName)
    layout: { 'text-field': ['get', 'label'], 'text-font': font, 'text-size': ['interpolate', ['linear'], ['zoom'], 17, 9, 19, 10.5], 'text-max-width': 7, 'text-padding': 6, 'symbol-sort-key': ['get', 'rank'] },
    paint: { ...halo, 'text-halo-width': 1.6, 'text-color': '#66737a' } }, before);
  const label = foreign ? (name:string) => romanizeKorean(name) : (name:string) => name;
  let lastKey = '', timer = 0;
  const rebuild = () => {
    timer = 0;
    const source = map.getSource<GeoJSONSource>(BUILDING_NAME_SOURCE);
    if (!source || map.getZoom() < NAME_MINZOOM - .5) return;
    const bounds = map.getBounds(), padLng = (bounds.getEast() - bounds.getWest()) / 2, padLat = (bounds.getNorth() - bounds.getSouth()) / 2;
    const box = { west: bounds.getWest() - padLng, east: bounds.getEast() + padLng, south: bounds.getSouth() - padLat, north: bounds.getNorth() + padLat };
    let found:ReturnType<MapLibre['querySourceFeatures']> = [];
    try { found = map.querySourceFeatures(BUILDING_SOURCE, { sourceLayer: 'building', filter: ['has', 'name'] }) } catch { return }   // (source 를 갈아 끼우는 중)
    const features = buildingNamePoints(found, box, label);
    const setKey = JSON.stringify(features);
    if (setKey === lastKey) return;
    lastKey = setKey;
    source.setData({ type: 'FeatureCollection', features });
  };
  const soon = () => { if (!timer) timer = window.setTimeout(rebuild, 150) };
  map.on('moveend', soon);
  map.on('sourcedata', event => { if (event.sourceId === BUILDING_SOURCE && event.isSourceLoaded) soon() });
  soon();
}
