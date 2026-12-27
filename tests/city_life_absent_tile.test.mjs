import test from 'node:test';
import assert from 'node:assert/strict';
import { CityLife } from '../web/city/life.mts';
import CITY_STYLE from '../web/modes/basic/city.mts';

// 화면 네모 경계에는 드는데 지도가 끝내 안 받는 칸(기울고 돌린 화면의 귀퉁이) — 기다리면 멈춘 화면의 정적 캐시가 끝내 안 담긴다
const gl = new Proxy({}, { get: (_, name) => ['getShaderParameter', 'getProgramParameter'].includes(name) ? () => true : name === 'getAttribLocation' ? () => 0 : /^[A-Z_0-9]+$/.test(String(name)) ? 1 : () => ({}) });
const BARE = { transportation: [], building: [], landcover: [] };   // 왔지만 빈 타일(강 …) — 바로 다 지은 칸이 된다
const N = 2 ** 14, VIEW = [13970.3 / N, 6345.3 / N, 13971.7 / N, 6345.7 / N];   // 나란한 두 칸(13970 · 13971)에 걸친 화면
function scene() {
  const map = { loaded: true, areTilesLoaded: () => map.loaded, triggerRepaint() {}, querySourceFeatures: () => [] };
  const life = new CityLife({ pack: CITY_STYLE }), tiles = new Map(); life.init(gl, null, map); life.gather = () => tiles;
  assert.ok(!life.broken);
  const frame = (now, bounds = VIEW) => { life.render(gl, new Float32Array(16), { now, zoom: 15, bounds, part: 'static', cars: false, people: false }); assert.ok(!life.broken); return life._animS };
  return { map, life, tiles, frame };
}
const run = (s, from, to, bounds) => { let busy; for (let now = from; now <= to; now += 500) busy = s.frame(now, bounds); return busy };

test('지도가 다 받았는데 끝내 없는 칸은 기다리지 않는다', () => {
  const s = scene(); s.frame(1000); const [first, second] = [...s.life.cells.keys()]; assert.ok(second);
  s.tiles.set(first, BARE);
  assert.equal(run(s, 1500, 8000), false);
  assert.equal(s.life.cells.get(second).state, 'pending');
});

test('느린 망: 지도가 아직 받는 중이면 계속 기다리고, 오면 채운다', () => {
  const s = scene(); s.map.loaded = false; s.frame(1000); const [first, second] = [...s.life.cells.keys()];
  s.tiles.set(first, BARE);
  assert.equal(run(s, 1500, 30000), true);
  s.tiles.set(second, BARE); run(s, 30500, 40000);
  assert.equal(s.life.cells.get(second).state, 'ready');
});

test('없는 칸으로 본 뒤에도 화면이 바뀌면 바로 다시 묻는다', () => {
  const s = scene(); s.frame(1000); const [first, second] = [...s.life.cells.keys()];
  s.tiles.set(first, BARE); run(s, 1500, 8000);
  s.tiles.set(second, BARE); assert.equal(s.life.cells.get(second).state, 'pending');
  s.frame(9000, VIEW.map(v => v + .01 / N));
  assert.equal(s.life.cells.get(second).state, 'ready');
});

test('화면을 여러 번 옮긴 뒤에도 멈추면 2초 안에 기다림을 끝낸다', () => {
  const s = scene(); s.frame(1000); const [first] = [...s.life.cells.keys()]; s.tiles.set(first, BARE); run(s, 1500, 8000);
  let now = 9000; for (let step = 1; step <= 6; step++, now += 2500) assert.equal(run(s, now, now + 2000, VIEW.map(v => v + step * .01 / N)), false, `${step}번째 이동`);
});

// 위 시험은 gather 를 바꿔 끼운다 — 아래는 진짜 gather(안 지은 칸만 묻는다)를 타일 관리자가 있는 가짜 지도에서
function realScene() {
  const have = new Set();
  const tileOf = key => {
    const [z, x, y] = key.split('/').map(Number);
    return {
      tileID: { canonical: { z, x, y, key }, overscaledZ: z }, latestFeatureIndex: { rawTileData: {} },
      querySourceFeatures(out, query) { if (query.sourceLayer === 'poi') out.push({ tile: { z, x, y }, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }) },
    };
  };
  const manager = { getRenderableIds: () => [...have], getTileByID: tileOf };
  const map = {
    ready: true, style: { tileManagers: { ofm: manager, bld: manager, roads: manager } },
    isSourceLoaded: () => map.ready, areTilesLoaded: () => true, triggerRepaint() {}, querySourceFeatures: () => [],
  };
  const life = new CityLife({ pack: CITY_STYLE }); life.init(gl, null, map);
  const frame = now => { life.render(gl, new Float32Array(16), { now, zoom: 15, bounds: VIEW, part: 'static', cars: false, people: false }); assert.ok(!life.broken); return life._animS };
  return { have, map, life, frame };
}

test('안 지은 칸만 물어도: 하나는 다 짓고 하나는 끝내 없으면 기다림이 끝난다', () => {
  const s = realScene(); s.frame(1000); const [first] = [...s.life.cells.keys()]; s.have.add(first); run(s, 1500, 4000);
  assert.equal(s.life.cells.get(first).state, 'ready');
  assert.equal(run(s, 4500, 40000), false);
});

test('안 지은 칸만 물어도: source 가 준비 안 됐으면 계속 기다린다', () => {
  const s = realScene(); s.frame(1000); const [first] = [...s.life.cells.keys()]; s.have.add(first); run(s, 1500, 2500);
  s.map.ready = false;
  assert.equal(run(s, 3000, 40000), true);
});

// 느린 망에서 기다린 시간이 묻는 간격(최대 8초)으로 쌓이면 타일이 온 뒤에도 나무 · 차가 그만큼 늦게 나온다(2026-12-28)
for (const [name, hold] of [['source 가 받는 중', (s, on) => { s.map.ready = !on }], ['지도 타일을 받는 중', (s, on) => { s.map.areTilesLoaded = () => !on }]]) test(`오래 기다린 뒤에도 타일이 오면 1초 안에 짓기 시작한다 — ${name}`, () => {
  const s = realScene(); hold(s, true); for (let now = 1000; now <= 31000; now += 100) s.frame(now);
  const keys = [...s.life.cells.keys()]; assert.ok(keys.length > 1);
  hold(s, false); for (const key of keys) s.have.add(key);
  let now = 31000; while (now < 45000 && keys.some(key => s.life.cells.get(key).state === 'pending')) s.frame(now += 100);
  assert.ok(now - 31000 <= 1000, `${now - 31000} ms 늦음`);
});

test('받는 중이 아닌데 끝내 없는 칸은 30초에 몇 번만 묻는다', () => {
  const s = realScene(); s.frame(1000); const [first] = [...s.life.cells.keys()]; s.have.add(first);
  for (let now = 1100; now <= 5000; now += 100) s.frame(now);
  let asked = 0; const { gather } = s.life; s.life.gather = keys => { asked++; return gather.call(s.life, keys) };
  for (let now = 5100; now <= 35000; now += 100) assert.equal(s.frame(now), false);
  assert.ok(asked <= 1, `${asked}번`);
});
