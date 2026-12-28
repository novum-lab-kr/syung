// 열차 캔버스가 프레임마다 되풀이하던 셈을 기억해 쓰는 곳들: 기억하지 않던 옛 셈과 답이 같은지 · 입력이 바뀌면 새로 셈하는지 · 기억이 끝없이 늘지 않는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import * as traffic from '../web/city/traffic.mts';
import { Monuments } from '../web/city/monuments.mts';
import { createTrainPlanner } from '../web/trains/plan.mts';
import SNAP from '../web/city/viaduct_snap.mjs';
import CITY from '../web/modes/basic/city.mts';

const code = path => stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), 'utf8'));
const swap = (text, from, to) => { assert.equal(text.split(from).length, 2, `본 코드에 한 번만 있어야 한다: ${from}`); return text.replace(from, () => to) };
const seeded = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let mix = Math.imul(seed ^ (seed >>> 15), 1 | seed); mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix; return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296 };

// ── 차 움직임 ──
// 옛 셈 = 지금 코드에서 '차가 있는 길만' 을 '모든 길' 로 되돌린 것
async function allStreetsTraffic(){
  let text = code('../web/city/traffic.mts');
  text = text.replace(/const busy\s+= \[\];/, 'const busy = G.edges; for (const e of busy) e.q.length = 0;');
  assert.ok(text.includes('const busy = G.edges;'), '지금 코드의 busy 자리를 찾지 못했다');
  text = swap(text, 'if (!e.q.length) busy.push(e);', '');
  const dir = mkdtempSync(join(tmpdir(), 'syung-traffic-'));
  try { writeFileSync(join(dir, 'traffic.mjs'), text); return await import(pathToFileURL(join(dir, 'traffic.mjs')).href) } finally { rmSync(dir, { recursive: true }) }
}
function drive({ RoadGraph, TrafficSim }, seed){
  const random = Math.random; Math.random = seeded(seed);
  try {
    const graph = new RoadGraph(), classes = ['primary', 'secondary', 'tertiary', 'minor'], SIZE = 600;
    const street = (pts, index) => ({ pts, cls: classes[index % 4], oneway: index % 5 ? 0 : 1, level: 0, width: 12, lanes: 1 + index % 3 });
    const addCell = (cx, cy) => {
      const left = cx * SIZE, top = cy * SIZE, lines = [];
      for (let index = 0; index < 6; index++) {
        const at = index * 100 + 20;
        lines.push(street([[left, top + at], [left + SIZE, top + at]], index), street([[left + at, top], [left + at, top + SIZE]], index + 1));
      }
      graph.addCell(`${cx}:${cy}`, lines, [left, top, left + SIZE, top + SIZE]);
    };
    for (let cx = 0; cx < 3; cx++) for (let cy = 0; cy < 3; cy++) addCell(cx, cy);
    const sim = new TrafficSim(graph, { pack: CITY }), log = []; let most = 0, followed = 0;
    for (let frame = 0; frame < 1500; frame++) {
      const left = 300 + 400 * Math.sin(frame / 200), top = 300 + 400 * Math.cos(frame / 270);
      sim.step(.033, { box: [left, top, left + 700, top + 700], cap: 200, fade: 1, now: frame * .033 });
      if (frame === 500) graph.removeCell('1:1');   // 차가 달리던 칸이 사라지고
      if (frame === 700) addCell(1, 1);             // 다시 온다
      if (frame === 900) sim.clear();               // 낮은 줌에 갔다 온 것
      most = Math.max(most, sim.count);
      followed += sim.cars.filter(car => car.brake).length;
      if (frame % 10 === 0) log.push([...sim.poses.subarray(0, sim.count * 10)], sim.cars.map(car => [car.s, car.v, car.lane, car.dir, car.e.id]));
    }
    return { log, most, followed };
  } finally { Math.random = random }
}
test('차 움직임: 차가 있는 길만 훑어도 모든 길을 훑던 때와 자리 · 빠르기가 똑같다', async () => {
  const before = await allStreetsTraffic();
  for (const seed of [1, 2, 3]) {
    const now = drive(traffic, seed), old = drive(before, seed);
    assert.ok(now.most > 50 && now.followed > 100, `차가 넉넉히 나오고 앞차를 따라 선다 ${now.most} · ${now.followed}`);
    assert.deepEqual(now.log, old.log, `시드 ${seed}`);
  }
});

// ── 궁궐 · 왕릉 안인지 ──
test('궁궐 검사: 네모로 먼저 거르기 전과 안 · 밖 답이 같다', () => {
  const city = new Monuments(), { inPalace } = city; inPalace(0, 0);
  const rings = city.palaceM.map(({ ring }) => ring), gates = city.gateM;
  const before = (x, y) => gates.some(([gx, gy, radius]) => Math.hypot(x - gx, y - gy) < radius) || rings.some(ring => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside }
    return inside;
  });
  let points = 0, inner = 0;
  const same = (x, y) => { const want = before(x, y); points++; if (want) inner++; if (inPalace(x, y) !== want) assert.fail(`(${x}, ${y}) 옛 답 ${want}`) };
  for (const ring of rings) {
    const near = [-1.5, -.01, -1e-9, 0, 1e-9, .01, 1.5], xs = ring.map(([x]) => x), ys = ring.map(([, y]) => y);
    for (const [x, y] of ring) for (const dx of near) for (const dy of near) same(x + dx, y + dy);
    const left = Math.min(...xs) - 20, right = Math.max(...xs) + 20, top = Math.min(...ys) - 20, bottom = Math.max(...ys) + 20;
    for (let col = 0; col <= 60; col++) for (let row = 0; row <= 60; row++) same(left + (right - left) * col / 60, top + (bottom - top) * row / 60);
  }
  for (let x = -12000; x <= 12000; x += 211) for (let y = -12000; y <= 12000; y += 223) same(x, y);
  assert.ok(inner > 10000 && points - inner > 10000, `안 ${inner} · 전체 ${points}`);
});

// ── 시각 글자 ──
test('시각 글자: 기억해 쓴 값이 새로 셈한 값과 같고, 새 시각이 계속 와도 기억은 한도 안', t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false }));
  const station = { id: 1, name: '나', lines: [{ name: '9호선' }] };
  const planner = createTrainPlanner({ stations: [station], stationByLine: new Map([['9호선:나', station]]), key: String, normStatus: String, getTrains: () => [], isRide: () => false });
  const before = v => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5], +m[6]) : NaN };
  const ms = receivedAt => planner.alightNews({ t: { line: '9호선', station: '나', status: '도착', receivedAt } }).atMs;
  let largest = 0; const set = Map.prototype.set;
  t.mock.method(Map.prototype, 'set', function (key, value) { const out = set.call(this, key, value); if (typeof key === 'string' && /^2026-12-17 /.test(key)) largest = Math.max(largest, this.size); return out });
  for (let second = 0; second < 7000; second++) {
    const text = `2026-12-17 ${[second / 3600, second / 60 % 60, second % 60].map(part => String(Math.floor(part)).padStart(2, '0')).join(':')}`;
    assert.equal(ms(text), before(text)); assert.equal(ms(text), before(text));
    if (second % 500 === 0) assert.equal(ms('2026-12-17 23:59:59'), before('2026-12-17 23:59:59'));
  }
  for (const odd of ['', '2026-12-17', '2026-12-17T01:02:03', null, undefined, 0, '2026-02-30 25:61:61']) { assert.deepEqual(ms(odd), before(odd)); assert.deepEqual(ms(odd), before(odd)) }
  assert.ok(largest > 0 && largest <= 2000, `기억한 개수 ${largest}`);
});

// ── 본체: 구간 도형 · 역 점 · 승강장 끝 ──
const body = code('../web/maplibre_runtime.mts');
const part = (from, to) => { const start = body.indexOf(from), end = body.indexOf(to, start); assert.ok(start >= 0 && end > start, from); return body.slice(start, end) };
class MercatorCoordinate { constructor(x, y){ this.x = x; this.y = y } static made = 0; static fromLngLat([lng, lat]){ this.made++; return new this(lng, lat) } }
function runtime(){
  const context = vm.createContext({ SNAP, maplibregl: { MercatorCoordinate }, stops: {}, stationRects: new Map(), cityViaduct: { snapped: (line, lo, hi) => SNAP[`${line}:${lo}:${hi}`] || null, stationH: () => 0 },
    edgeCoords: (line, lo, hi) => [[lo, context.bend], [hi, context.bend]], bend: 0, stopPos: (line, station) => context.stops[`${line}:${station.id}`] || [station.lon, station.lat] });
  vm.runInContext([part('const edgeGeom', '// 역 사이 열차 경로는'), part('function cityGeom(', 'function basicDrawGeom('), part('const withCum=', '// Point and heading'),
    part('const stopMerc=', '// OSM track polylines'), part('function xrayPlatforms(', '// 고가가 지나는 건물')].join('\n'), context);
  return { context, run: text => vm.runInContext(text, context) };
}
const stationIds = [...readFileSync(new URL('../web/index.html', import.meta.url), 'utf8').matchAll(/"id":\s*(\d+)/g)].map(([, id]) => +id);

test('구간 도형: 도로에 맞춘 구간 모두 · 양방향에서 옛 글자 열쇠 셈과 같은 도형', () => {
  const { context, run } = runtime(), keys = Object.keys(SNAP); assert.ok(keys.length > 300);
  const cityGeom = run('cityGeom'), slow = run('snappedGeom'), seen = new Map();
  const all = [...new Set([...keys, ...keys.map(key => `없는 노선:${key.split(':').slice(1).join(':')}`)])];   // 스냅 없는 구간은 원래 선로
  for (let round = 0; round < 2; round++) for (const key of all) {
    const [line, lo, hi] = key.split(':'), got = cityGeom(line, +hi, +lo);
    assert.equal(got, cityGeom(line, +lo, +hi)); assert.equal(got, slow(line, +lo, +hi), key);
    assert.deepEqual(got.pts.map(({ x, y }) => [x, y]), (SNAP[key] || context.edgeCoords(line, +lo, +hi)).map(([x, y]) => [x, y]), key);
    seen.set(got, key);
  }
  assert.equal(seen.size, all.length, '서로 다른 구간은 서로 다른 도형');
});
test('구간 도형: 숫자 열쇠가 겹치지 않고 · 선로 자료를 새로 받으면 새 도형 · 기억은 한도 안', () => {
  const { context, run } = runtime(), limit = run('STATION_IDS');
  assert.ok(stationIds.length > 600 && stationIds.every(id => Number.isInteger(id) && id >= 0 && id < limit), '역 번호가 열쇠 자리 안의 정수');
  const top = Math.max(...stationIds), used = new Set(); for (let lo = 0; lo <= top; lo++) for (let hi = lo; hi <= top; hi++) used.add(lo * limit + hi);
  assert.equal(used.size, (top + 1) * (top + 2) / 2);
  assert.ok((limit - 1) * limit + limit - 1 < 2 ** 30, '열쇠가 작은 정수(Smi) 안');
  const cityGeom = run('cityGeom'), first = cityGeom('가', 1, 2);
  context.bend = 5; run(part('edgeGeom.clear();', 'coasterMotion.clear();'));   // 본체 shapesReady 가 비우는 그 줄
  assert.notEqual(cityGeom('가', 1, 2), first); assert.equal(cityGeom('가', 1, 2).pts[0].y, 5);
  for (let hi = 2; hi < 3000; hi++) cityGeom('가', 1, hi);
  assert.ok(run("cityGeoms.get('가').size") <= run('CITY_GEOMS_MAX'));
  assert.equal(cityGeom('가', 1, 2).pts[1].x, 2);
});
test('역 점: 노선 · 역마다 따로 기억하고 비우면 새 자리', () => {
  const { context, run } = runtime(), mercStop = run('mercStop'), station = { id: 1, lon: 127, lat: 37 };
  context.stops['2호선:1'] = [127.5, 37.5];
  assert.deepEqual([mercStop('1호선', station).x, mercStop('2호선', station).x, mercStop('1호선', { id: 11, lon: 128, lat: 38 }).x], [127, 127.5, 128]);
  assert.equal(mercStop('1호선', station), mercStop('1호선', station));
  context.stops['1호선:1'] = [126, 36]; run('stopMerc.clear()');
  assert.equal(mercStop('1호선', station).x, 126);
});
test('승강장 유리 자리: 끝 좌표를 기억해도 새로 셈한 것과 같고 · 다시 지은 승강장은 새 좌표', () => {
  const { context, run } = runtime(), xray = run('xrayPlatforms'), X = { platformBelowM: 1, platformAboveM: 4, platformMarginM: 2, pieceM: 30 }, inV = x => x < 300;
  const rects = shift => [['1호선:1', { coords: [[100 + shift, 1], [101 + shift, 2]], offset: 1, widthM: 12, plat: .5 }], ['2호선:1', { coords: [[200 + shift, 1], [201, 3], [203, 4]], center: [201, 3], offset: 0, widthM: 0, plat: 1 }], ['3호선:7', { coords: [[400, 1], [401, 1]], offset: 0, widthM: 9, plat: 1 }]];
  const draw = () => JSON.stringify(xray(X, inV, .01, .001)), load = shift => { for (const [key, rect] of rects(shift)) context.stationRects.set(key, rect) };
  load(0); const fresh = draw(); assert.ok(JSON.parse(fresh).length > 5);
  MercatorCoordinate.made = 0; assert.equal(draw(), fresh); assert.equal(MercatorCoordinate.made, 0, '끝 좌표도 휜 승강장의 호도 다시 셈하지 않는다');
  load(.5); const moved = draw(); assert.notEqual(moved, fresh); load(.5); assert.equal(draw(), moved);
});
