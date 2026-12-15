// 바탕 지도 인도 면 — 국토지리정보원 국가기본도 보도경계면(2026-12-15 바탕 지도 정밀화 · 서버 /api/sidewalks — 층 sidewalk(면) · 칸 없음 · 줌 14 하나).
// 서버가 자료를 내주면(tiles.json 200) 인도 면 층 bm-sidewalk 을 바탕 길 층 밑에 붙인다(차도 선이 겹치는 곳은 덮는다). 자료가 없으면(503 · 끊김) 붙이지 않는다 —
//  그때는 지금처럼 실폭도로에서 잰 인도 띠(bm-road-walk)만. 색은 인도 띠와 같은 palette walk(map/theme.mts) · 도시 모드면 도시 땅이 대신한다(city/style.mts).
// 모든 모드가 같이 쓰는 바탕 층이다. 본체가 같은 단계에서 요청한다(map/layers.mts 가 부른다).

import type { LineLayerSpecification, Map as MapLibre } from 'maplibre-gl';
import { serverUrl } from '../lib/server_url.mts';
import { readTileJson, tileUrl, type TileJson } from './tilejson.mts';

export const SIDEWALK_SOURCE = 'sidewalks';
export const SIDEWALK_LAYER = 'bm-sidewalk';
const MINZOOM = 14;   // 자료 줌(14 하나 — 그 위는 키워 그린다)
// 받는 범위: 수도권 · 강원 · 충남(map/real_roads.mts KR_BOX 와 같은 네모 — tiles.json bounds 는 원본 좌표 오류로 부풀 수 있어 안 쓴다)
const BOX:[number, number, number, number] = [124.5, 35.9, 129.6, 38.7];

// 인도 층 붙이기(map/layers.mts addBasemap 이 한 번): tiles.json 을 받아 되면 source · 층을 바탕 길 맨 아래(bm-road-far) 밑에 붙인다.
//  붙이는 때는 바탕 지도가 다 올라간 뒤라, 그 사이 정해진 인도 띠(bm-road-walk)의 색 · 투명도(테마 · 도시 모드가 0)를 그대로 옮겨 받는다
let tilesAsk:Promise<TileJson | null> | null = null;
const BEFORE = 'bm-road-far', LOOK = 'bm-road-walk';
export function addSidewalkLayer(map:MapLibre) {
  tilesAsk ??= fetch(serverUrl('./api/sidewalks/tiles.json')).then(res => res.ok ? res.json() as Promise<unknown> : null).then(readTileJson).catch(() => null);
  void tilesAsk.then(tiles => {
    if (!tiles || tiles.maxzoom < MINZOOM || map.getSource(SIDEWALK_SOURCE) || !map.getLayer(BEFORE) || !map.getLayer(LOOK)) return;
    map.addSource(SIDEWALK_SOURCE, { type: 'vector', tiles: [tileUrl(tiles.tiles)], minzoom: tiles.minzoom, maxzoom: tiles.maxzoom, bounds: BOX,
      ...(tiles.attribution ? { attribution: tiles.attribution } : {}) });
    const paint = (map.getLayer(LOOK)?.serialize() as LineLayerSpecification | undefined)?.paint ?? {};
    const color = typeof paint['line-color'] === 'string' ? paint['line-color'] : '#e2ddd3', opacity = typeof paint['line-opacity'] === 'number' ? paint['line-opacity'] : 1;
    map.addLayer({ id: SIDEWALK_LAYER, type: 'fill', source: SIDEWALK_SOURCE, 'source-layer': 'sidewalk', minzoom: MINZOOM, paint: { 'fill-color': color, 'fill-opacity': opacity } }, BEFORE);
  });
}
