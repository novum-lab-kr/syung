// 층 필터 바꾸기 — 답이 달라지는 타일만 다시 짓는다.
// map.setFilter 는 그 source 의 타일을 모두 Worker 로 보내 다시 짓는다(글자 배치 · 글자 그림판 올리기). 가게 이름표는 타일이 새로 올 때마다 숨길 목록이 늘어
//  기본 지도를 31초 미는 동안 타일 618장을 다시 지었는데 대부분은 새 목록과 상관없는 타일이었다(2026-12-24 잼).
//  · 남는 타일은 옛 필터로 지은 것이지만 그 타일의 feature 에는 두 필터의 답이 같다(touched 가 거짓) — 그림이 같다
//  · 같은 프레임에 그 source 의 다른 것(다른 층 · 이 층의 글꼴 · 색 · 종류 고르기 · 층 다시 만들기 · 새 자료)이 함께 바뀌면 maplibre 대로 모두 다시 짓는다
//  · 안쪽 칸(maplibre 6.11)이 없으면(판이 바뀜 · 시험의 가짜 지도) 보통의 setFilter 와 같다
import type { FilterSpecification, GeoJSONFeature, Map as MapLibre } from 'maplibre-gl';

export interface RefilterTile { state?:string; latestFeatureIndex?:{ rawTileData?:object | null } | null; querySourceFeatures?(result:GeoJSONFeature[], query:object):void }
interface InnerLayer { source?:string; filter?:unknown; serialize?():object }
interface InnerSource { shouldReloadTile?(tile:RefilterTile, options:object):boolean }
interface InnerManager { _paused?:boolean; _source?:InnerSource; reload?(changed?:boolean, options?:object):void }
interface InnerStyle {
  tileManagers?:Record<string, InnerManager | undefined>; _layers?:Record<string, InnerLayer | undefined>;
  _updatedSources?:Record<string, string>; _updatedLayers?:Record<string, boolean>;
}

const looks = (layer:InnerLayer):string => JSON.stringify({ ...layer.serialize?.(), filter: null });

export function refilterTiles(map:MapLibre, layerId:string, filter:FilterSpecification, touched:(tile:RefilterTile)=>boolean):void {
  const style = (map as unknown as { style?:InnerStyle }).style, layer = style?._layers?.[layerId], sourceId = layer?.source;
  const manager = sourceId ? style?.tileManagers?.[sourceId] : undefined, source = manager?._source, waiting = style?._updatedSources;
  const ready = !!(style && layer?.serialize && sourceId && manager?.reload && source && waiting && style._updatedLayers) && !waiting[sourceId] && !Object.hasOwn(manager, 'reload');
  map.setFilter(layerId, filter, { validate: false });   // (긴 목록의 문법 검사가 거는 시간의 큰 몫 — 식은 코드가 만든 정해진 모양이다)
  if (!ready || waiting[sourceId] !== 'reload') return;
  const set = layer.filter, before = looks(layer), reload = manager.reload!;
  let all = false;   // 기다리는 동안 새 자료가 와서 모두 다시 지으라고 했다
  // 다음 그리기 직전 style 이 Worker 에 새 필터를 보낸 뒤 이 reload 를 한 번 부른다
  manager.reload = (changed, options) => {
    if (manager._paused) { all = true; reload.call(manager, changed, options); return }
    delete manager.reload;
    const others = Object.keys(style._updatedLayers!).some(id => id !== layerId && style._layers![id]?.source === sourceId);
    if (all || changed || options || others || style._layers![layerId] !== layer || layer.filter !== set || looks(layer) !== before) { reload.call(manager, changed, options); return }
    const own = Object.getOwnPropertyDescriptor(source, 'shouldReloadTile');
    // 새 자료를 받는 중(loading · reloading · expired)이면 가진 자료가 곧 바뀐다 — 옛 자료로 고르지 않는다
    source.shouldReloadTile = tile => tile.state !== 'loaded' || !tile.latestFeatureIndex?.rawTileData || touched(tile);
    try { reload.call(manager, false, {}) }
    finally { if (own) Object.defineProperty(source, 'shouldReloadTile', own); else delete source.shouldReloadTile }
  };
}

// 타일이 가진 열쇠에 바뀐 것이 있나 — 열쇠는 받은 자료마다 한 번만 푼다(버퍼는 쥐지 않는다)
export function createTouched<Key>(sourceLayer:string, keyOf:(feature:GeoJSONFeature)=>Key | null) {
  const kept = new WeakMap<object, Set<Key>>();
  return (changed:ReadonlySet<Key>) => (tile:RefilterTile):boolean => {
    const raw = tile.latestFeatureIndex?.rawTileData;
    if (!raw || !tile.querySourceFeatures) return true;
    let keys = kept.get(raw);
    if (!keys) {
      const features:GeoJSONFeature[] = [];
      tile.querySourceFeatures(features, { sourceLayer });
      keys = new Set();
      for (const feature of features) { const key = keyOf(feature); if (key !== null) keys.add(key) }
      kept.set(raw, keys);
    }
    for (const key of keys) if (changed.has(key)) return true;
    return false;
  };
}
