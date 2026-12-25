import test from 'node:test';
import assert from 'node:assert/strict';
import { StationNameLayer } from '../web/map/platform.mts';

// 승강장 막대를 숨기는 줌(track.platformHideZoom — 롤코: 선로가 띠 하나로 보이는 줌)에서는 station-names 층이 아무것도 그리지 않아요.
const matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function drawCount(zoom, platformHideZoom) {
  let draws = 0;
  const gl = new Proxy({}, { get(_, key) { if (key === 'drawArrays') return () => { draws += 1 }; return /^[A-Z_0-9]+$/.test(key) ? key : () => {}; } });
  const layer = new StationNameLayer({ getSelected: () => 'all', getStationAlpha: () => 1, getLabels: () => [], getTrack: () => ({ kind: 'coaster', platformHideZoom }),
    stationWidthPx: () => 12, platformPx: () => 12, PLATFORM_SCALE: 1, EXIT_MINZOOM: 16, EXIT_MAX_M: 600, EXIT_PASSAGES: true,
    getExits: () => ({}), exitCol: new Map(), colors: { A: '#ff0000' }, hexRGB3: () => [1, 0, 0],
    closestPlatformPoint: () => null, platformStroke: () => ({ vertices: [], length: 0 }),
    stationRects: new Map([['A:1', { coords: [[.5, .5], [.500004, .5]], offset: 0, reach: null }]]),
    map: { getZoom: () => zoom, getCenter: () => [.5, .5],
      getBounds: () => ({ getSouthWest: () => [.49, .51], getNorthEast: () => [.51, .49] }),
      project: point => ({ x: point[0], y: point[1] }) },
    maplibregl: { MercatorCoordinate: { fromLngLat: point => ({ x: point[0], y: point[1] }) } },
    matchMedia: () => ({ matches: false }), document: { documentElement: { dataset: { theme: 'light' } } } });
  layer.buildAtlas = () => {};
  layer.attr = Object.fromEntries(['a_px', 'a_local', 'a_size', 'a_uv', 'a_color', 'a_tw'].map(name => [name, name]));
  layer.uni = {};
  layer.render(gl, { defaultProjectionData: { mainMatrix: matrix } });
  return draws;
}

test('숨기는 줌 안에서는 승강장 막대를 그리지 않아요', () => {
  for (const zoom of [13.6, 14.5, 15.39]) assert.equal(drawCount(zoom, [13.6, 15.4]), 0, `줌 ${zoom}`);
});

test('숨기는 줌 밖 · 설정이 없는 모드는 그대로 그려요', () => {
  for (const zoom of [13.59, 15.4, 17]) assert.equal(drawCount(zoom, [13.6, 15.4]), 1, `줌 ${zoom}`);
  for (const zoom of [13.6, 14.5, 17]) assert.equal(drawCount(zoom, null), 1, `설정 없음 줌 ${zoom}`);
});
