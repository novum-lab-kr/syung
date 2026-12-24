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

export function createTileStamp(map:object):TileStamp {
  const numbers = new WeakMap<object, number>();
  let last = 0;
  const numberOf = (thing:object):number => {
    let found = numbers.get(thing);
    if (!found) { found = ++last; numbers.set(thing, found) }
    return found;
  };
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
