// 타일 자료 열쇠: 「지금 map.querySourceFeatures 로 물으면 지난번과 같은 것이 나오는가」를 feature 를 풀지 않고 가린다.
// 이름 · 가게 계산(ui/building_shops.mts · city/roof_labels.mts)은 지도가 멈추거나 타일이 올 때마다 도는데, 절반 넘게는 같은 타일로 되풀이였다(2026-12-17 심시티 서울 왕복에서 잼).
//  · 답을 정하는 것(maplibre 6.11 querySourceFeatures): 그 source 의 타일 관리자 → 그리는 타일 번호 차례 → 타일마다 받은 원자료 버퍼
//  · 층 필터만 바뀌어 타일을 다시 나눌 때는 버퍼가 그대로다(열쇠도 그대로) · 새로 받으면 새 버퍼 · source 를 다시 넣으면(모드 · 테마) 새 관리자
//  · 버퍼는 쥐지 않고 번호만 붙인다(WeakMap) — 화면 밖 타일 원자료가 이 때문에 메모리에 남지 않게
// 안쪽 칸이 없으면(판이 바뀜 · 시험의 가짜 지도) null = 모른다 → 부르는 쪽은 늘 다시 계산한다
import type { FilterSpecification, GeoJSONFeature, Map as MapLibre } from 'maplibre-gl';

interface StampTile { latestFeatureIndex?:{ rawTileData?:object | null } | null }
interface StampManager { getRenderableIds?():string[]; getTileByID?(id:string):StampTile | undefined }
export type TileStamp = (sourceId:string) => string | null;

const createNumbers = ():((thing:object) => number) => {
  const numbers = new WeakMap<object, number>();
  let last = 0;
  return thing => {
    let found = numbers.get(thing);
    if (!found) { found = ++last; numbers.set(thing, found) }
    return found;
  };
};
export function createTileStamp(map:object):TileStamp {
  const numberOf = createNumbers();
  return sourceId => {
    const manager = (map as { style?:{ tileManagers?:Record<string, StampManager | undefined> } }).style?.tileManagers?.[sourceId];
    if (!manager?.getRenderableIds || !manager.getTileByID) return null;
    let stamp = `${numberOf(manager)}`;
    for (const id of manager.getRenderableIds()) {
      const raw = manager.getTileByID(id)?.latestFeatureIndex?.rawTileData;
      stamp += `,${id}:${raw ? numberOf(raw) : 0}`;
    }
    return stamp;
  };
}
// 열쇠 여럿을 하나로 — 하나라도 모르면(null) 모른다
export const joinStamps = (...parts:(string | number | null)[]):string | null => parts.includes(null) ? null : parts.join('|');

// 타일 하나씩 읽기: map.querySourceFeatures 와 같은 feature 를 같은 차례로 타일마다 나눠 parse 에 넘기고, 받은 자료가 그대로인 타일은 지난번에 푼 것을 되쓴다.
// 지도를 밀면 새 타일이 한두 장 올 때마다 화면의 타일을 모두 다시 풀었다(2026-12-24 심시티 · 레트로 · 롤코 왕복에서 잼). 돌려준 배열을 이으면 전체를 한 번에 읽은 것과 같다
//  · slot: 읽는 일마다 하나(지난 결과를 이 이름으로 하나만 쥔다) · version: 타일 말고 parse 의 답을 바꾸는 것(언어 …). null = 모른다 → 늘 다시 푼다
//  · 지금 그리는 타일의 것만 쥔다(나간 타일은 다음 읽기에서 놓는다 — 휴대폰 메모리). parse 가 돌려준 값은 되쓰니 부르는 쪽이 고치지 않는다
//  · 안쪽 칸이 없으면(판이 바뀜 · 시험의 가짜 지도) 지도에 한 번에 묻는다
export interface TileQuery { sourceLayer?:string; filter?:FilterSpecification }
export type TileReader = <Part>(slot:string, sourceId:string, query:TileQuery, version:string | null, parse:(features:GeoJSONFeature[])=>Part) => Part[];
interface ReadTile extends StampTile { tileID?:{ canonical:{ key:string }; overscaledZ:number }; querySourceFeatures?(result:GeoJSONFeature[], query:object):void }
interface ReadStyle { _globalState?:object; tileManagers?:Record<string, { getRenderableIds?():string[]; getTileByID?(id:string):ReadTile | undefined } | undefined> }

export function createTileReader(map:Pick<MapLibre, 'querySourceFeatures'>):TileReader {
  const kept = new Map<string, { version:string; parts:WeakMap<object, { zoom:number; part:unknown }> }>();
  return <Part,>(slot:string, sourceId:string, query:TileQuery, version:string | null, parse:(features:GeoJSONFeature[])=>Part):Part[] => {
    const style = (map as { style?:ReadStyle }).style, manager = style?.tileManagers?.[sourceId];
    const tiles = manager?.getRenderableIds && manager.getTileByID ? manager.getRenderableIds().map(id => manager.getTileByID!(id)) : null;
    if (!tiles?.every(tile => tile?.tileID && tile.querySourceFeatures)) { kept.delete(slot); return [parse(map.querySourceFeatures(sourceId, query as never))] }
    const full = version === null ? null : joinStamps(sourceId, version, JSON.stringify(query)), before = kept.get(slot), old = full !== null && before?.version === full ? before.parts : null;
    const parts = new WeakMap<object, { zoom:number; part:unknown }>(), seen = new Set<string>(), found:Part[] = [];
    for (const tile of tiles as Required<ReadTile>[]) {
      const { canonical: { key }, overscaledZ: zoom } = tile.tileID, raw = tile.latestFeatureIndex?.rawTileData;
      if (seen.has(key)) continue;   // (같은 타일이 두 번 그려지면 한 번만 — maplibre 와 같다)
      seen.add(key);
      if (!raw) continue;
      let read = old?.get(raw);
      if (!read || read.zoom !== zoom) {   // (필터는 타일의 줌으로 셈한다)
        const features:GeoJSONFeature[] = [];
        tile.querySourceFeatures(features, { ...query, globalState: style?._globalState });
        read = { zoom, part: parse(features) };
      }
      parts.set(raw, read); found.push(read.part as Part);
    }
    if (full === null) kept.delete(slot); else kept.set(slot, { version: full, parts });
    return found;
  };
}

// 고른 타일만 묻기: map.querySourceFeatures 와 같은 feature 를 지금 그리는 타일 가운데 keys('z/x/y')의 것만 받는다. 안쪽 칸이 없으면 null = 모른다 → 부르는 쪽이 전부 묻는다
//  (도시 생활은 아직 안 지은 칸 하나를 물으려고 화면의 타일 모두의 길 · 건물을 feature 로 만들었다 — 2026-12-27)
interface KeyedTile extends StampTile { tileID?:{ canonical:{ z:number; x:number; y:number } }; querySourceFeatures?(result:GeoJSONFeature[], query:object):void }
const drawnTiles = (map:object, sourceId:string):Map<string, KeyedTile> | null => {
  const manager = (map as { style?:{ tileManagers?:Record<string, { getRenderableIds?():string[]; getTileByID?(id:string):KeyedTile | undefined } | undefined> } }).style?.tileManagers?.[sourceId];
  if (!manager?.getRenderableIds || !manager.getTileByID) return null;
  const found = new Map<string, KeyedTile>();
  for (const id of manager.getRenderableIds()) {
    const tile = manager.getTileByID(id);
    if (!tile?.tileID || !tile.querySourceFeatures) return null;
    const { z, x, y } = tile.tileID.canonical, key = `${z}/${x}/${y}`;
    if (!found.has(key)) found.set(key, tile);   // (같은 타일이 두 번 그려지면 한 번만 — maplibre 와 같다)
  }
  return found;
};
export function queryTiles(map:object, sourceId:string, sourceLayer:string, keys:ReadonlySet<string>):GeoJSONFeature[] | null {
  const tiles = drawnTiles(map, sourceId);
  if (!tiles) return null;
  const features:GeoJSONFeature[] = [];
  for (const [key, tile] of tiles) if (keys.has(key)) tile.querySourceFeatures!(features, { sourceLayer });
  return features;
}

// 지난번 뒤로 받은 자료가 바뀐 타일만 읽기(버스 도로망 — 멈출 때마다 화면의 도로를 모두 다시 풀었다 · 2026-12-27).
// 첫 source 의 타일마다, 같은 타일의 source 원자료 가운데 하나라도 바뀌었으면 changed 에 넣고 모든 source 를 다시 읽는다(둘이 늦게 따로 오면 두 번).
//  · keys: 지금 그리는 첫 source 의 타일(차례 그대로) · 화면에서 나갔다 오면 다시 바뀐 것으로 본다 · null = 모른다 → 부르는 쪽이 전부 묻는다
export interface ChangedTiles { keys:string[]; changed:Set<string>; features:GeoJSONFeature[][] }
export function createChangedTiles(map:object, sources:readonly (readonly [sourceId:string, sourceLayer:string])[]):() => ChangedTiles | null {
  const numberOf = createNumbers();
  let before = new Map<string, string>();
  return () => {
    const drawn = sources.map(([sourceId]) => drawnTiles(map, sourceId)), first = drawn[0];
    if (!first) { before = new Map(); return null }
    const now = new Map<string, string>(), changed = new Set<string>();
    for (const [key, tile] of first) {
      if (!tile.latestFeatureIndex?.rawTileData) continue;   // (아직 안 온 타일)
      const stamp = drawn.map(tiles => { const raw = tiles?.get(key)?.latestFeatureIndex?.rawTileData; return raw ? numberOf(raw) : 0 }).join();
      if (before.get(key) !== stamp) changed.add(key);
      now.set(key, stamp);
    }
    const features = sources.map(([sourceId, sourceLayer]) => changed.size ? queryTiles(map, sourceId, sourceLayer, changed) ?? [] : []);
    before = now;   // (다 읽은 뒤에 — 읽다가 던지면 다음에 다시 바뀐 것으로 본다)
    return { keys: [...now.keys()], changed, features };
  };
}
