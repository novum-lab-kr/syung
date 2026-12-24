// 횡단보도 실제 위치 자료 받기 — 서버 /api/crosswalks(층 crosswalk · 점 = 횡단보도 한가운데 · 줌 14 하나 · 서울시 교통안전시설물 + OpenStreetMap).
// 도시 생활(city/life.mts)이 가까이 볼 때만 import() 로 부른다 — 첫 화면에서는 받지 않는다.
// 칸 하나는 한 번만 받아 기억한다(칸을 버렸다 다시 지어도 다시 안 받는다). 자료 없는 칸(204)은 빈 것, 자료 파일 없음(503) · 끊김은 null —
//  지어 그리지 않고 비워 두고, RETRY_MS 뒤에 다시 물으면 그때 다시 받는다.
import { serverUrl } from '../lib/server_url.mts';
import { readTileJson, tileUrl } from '../map/tilejson.mts';
import { decodeTile } from './mvt.mts';

const ZOOM = 14, TIMEOUT_MS = 15_000;
export const RETRY_MS = 60_000;
export const CROSS_STRIDE = 5;   // 횡단보도 하나: x, y(칸 안 0~1), 걷는 축(라디안 · 진북에서 시계 방향), 걷는 길이 m, 폭 m(모르면 0)

// 타일 → 칸 안 자리 목록. 칸 테두리 밖(이웃 칸과 겹쳐 실린 점)은 뺀다 — 이웃 칸이 그린다
export function readCrosswalks(buffer:ArrayBuffer | Uint8Array):number[] {
  const out:number[] = [], layer = decodeTile(buffer, new Set(['crosswalk'])).crosswalk; if (!layer) return out;
  for (let index = 0; index < layer.length; index++) {
    const feature = layer.feature(index), { dir, len, dep } = feature.properties;
    if (typeof dir !== 'number' || typeof len !== 'number' || !(len > 0)) continue;
    for (const [point] of feature.loadGeometry()) {
      if (!point || point.x < 0 || point.y < 0 || point.x >= layer.extent || point.y >= layer.extent) continue;
      out.push(point.x / layer.extent, point.y / layer.extent, dir * Math.PI / 180, len, typeof dep === 'number' && dep > 0 ? dep : 0);
    }
  }
  return out;
}

export function createCrosswalks(get:typeof fetch = (input, init) => fetch(input, init), clock = () => performance.now()) {
  // 받은 것은 두고, 못 받은 것(null)은 RETRY_MS 뒤에 버린다
  const once = <Value,>(ask:() => Promise<Value | null>) => { let held:Promise<Value | null> | null = null, failedAt = -Infinity;
    return () => { if (!held || clock() - failedAt > RETRY_MS && failedAt > -Infinity) { failedAt = -Infinity; held = ask().catch(() => null).then(value => { if (value === null) failedAt = clock(); return value }) } return held } };
  const ask = (url:string) => get(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const address = once(async () => { const res = await ask(serverUrl('./api/crosswalks/tiles.json')); const tiles = res.ok ? readTileJson(await res.json()) : null; return tiles && tiles.minzoom <= ZOOM && tiles.maxzoom >= ZOOM ? tileUrl(tiles.tiles) : null });
  const cells = new Map<string, () => Promise<number[] | null>>();
  return (x:number, y:number):Promise<number[] | null> => {
    const key = `${x}/${y}`; let cell = cells.get(key);
    if (!cell) cells.set(key, cell = once(async () => {
      const template = await address(); if (!template) return null;
      const res = await ask(template.replace('{z}', String(ZOOM)).replace('{x}', String(x)).replace('{y}', String(y)));
      if (res.status === 204) return [];
      return res.ok ? readCrosswalks(await res.arrayBuffer()) : null;
    }));
    return cell();
  };
}
// 도시 생활은 화면에 하나 — 창구도 하나
export const crosswalksAt = createCrosswalks();
