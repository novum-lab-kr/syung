// 화면 밖 타일을 쥐는 장수의 한도(휴대폰): maplibre 는 source 마다 화면 크기 × 5줌만큼(휴대폰 30장) 쥔다.
// 심시티를 새 동네로 계속 밀면 도로 약 75 MB · 건물 약 36 MB 가 쌓였다(2026-12-26 크롬 휴대폰 흉내 — 나머지 source 는 다 비워도 몇 MB).
// 그래서 무거운 source 에만 둔다: 지도 옵션 maxTileCacheSize 로 모두에 두면 가벼운 역 · 노선 타일까지 24% 더 받는다.
// 보이는 타일은 이 한도와 상관없다(화면 밖으로 나간 것만 센다). source 를 지우고 다시 넣으면(건물 종류 바꾸기) 관리자도 새것이라 올 때마다 본다.
import type { Map as MapLibre } from 'maplibre-gl';

interface CacheManager { _maxTileCacheSize?:number | null }

export function capTileCache(map:Pick<MapLibre, 'on'>, limits:Readonly<Record<string, number>>):void {
  map.on('sourcedata', ({ sourceId }) => {
    const limit = limits[sourceId];
    if (limit === undefined) return;
    const manager = (map as { style?:{ tileManagers?:Record<string, CacheManager | undefined> } }).style?.tileManagers?.[sourceId];
    if (manager && manager._maxTileCacheSize !== limit) manager._maxTileCacheSize = limit;   // 다음 그리기의 updateCacheSize 가 읽는다
  });
}
