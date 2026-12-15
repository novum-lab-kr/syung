// 서버 tiles.json(TileJSON 3.0.0 — server/routes/vector_tiles.py) 읽기: 판 주소 · 줌 · 범위 · 출처 중 쓰는 것만. 모양이 다르면 null(그 층을 안 붙인다)
// 쓰는 곳: map/shops.mts(가게) · map/sidewalks.mts(인도)
import { serverUrl } from '../lib/server_url.mts';

export interface TileJson { tiles:string; minzoom:number; maxzoom:number; bounds:[number, number, number, number] | null; attribution:string | null }
export function readTileJson(json:unknown):TileJson | null {
  if (!json || typeof json !== 'object') return null;
  const { tiles, minzoom, maxzoom, bounds, attribution } = json as Record<string, unknown>;
  const first = Array.isArray(tiles) ? tiles[0] : null;
  if (typeof first !== 'string' || !first.includes('{z}') || typeof minzoom !== 'number' || typeof maxzoom !== 'number') return null;
  const box = Array.isArray(bounds) && bounds.length === 4 && bounds.every(value => typeof value === 'number' && Number.isFinite(value)) ? bounds as [number, number, number, number] : null;
  return { tiles: first, minzoom, maxzoom, bounds: box, attribution: typeof attribution === 'string' && attribution ? attribution : null };
}

// 판 주소(서버가 주는 '/api/<종류>/<판>/{z}/{x}/{y}.pbf') → 지도 source 의 tiles 주소. 온전한 주소로 바꾼다 — 상대 주소는 지도 Worker 가 못 받는다(앱 지도 모드는 운영 주소 · lib/server_url.mts)
export function tileUrl(path:string):string {
  return new URL(serverUrl(path.replace(/^\//, './')), globalThis.location?.href).href.replace(/%7B/gi, '{').replace(/%7D/gi, '}');   // ({z} 자리표는 URL 이 %7B…%7D 로 바꾸니 되돌린다)
}
