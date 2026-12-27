import test from 'node:test';
import assert from 'node:assert/strict';
import { CityViaduct } from '../web/city/viaduct.mts';
import { MERC_ORIGIN, MU } from '../web/city/life.mts';

// 건물 칸이 아직 없어 비워 둔 교각: 그 칸이 지어지면 바로 그 장에 선다. 멈춘 화면은 다음 장이 안 오므로 "1.5초 뒤에 다시"를 기다리면 빠진 채 남는다
const gl = new Proxy({}, { get: (_, name) => ['getShaderParameter', 'getProgramParameter'].includes(name) ? () => true : name === 'getAttribLocation' ? () => 0 : /^[A-Z_0-9]+$/.test(String(name)) ? 1 : () => ({}) });
function scene() {
  const pt = (x, y) => ({ x: MERC_ORIGIN.x + x * MU, y: MERC_ORIGIN.y + y * MU }), byId = new Map([1, 2].map(id => [id, { id }]));
  const line = { pts: [pt(0, 0), pt(600, 0)] };   // 본체처럼 늘 같은 객체(바뀌면 구간을 다시 짓는다)
  const v = new CityViaduct({ net: { paths: { L: [[1, 2]] }, byId, geom: () => line, offset: () => 0, bodyPx: () => 26, rects: new Map(), colors: { L: '#00a84d' } } });
  v.init(gl); const budget = buildMs => { v.V = { ...v.V, performance: { ...v.V.performance, buildMs } } }; budget(Infinity);   // 한 장의 짓기 시간은 시험이 정한다(바쁜 기계에서 흔들리지 않게)
  const life = { known: false, spotGen: 0, _animS: true, inBuilding: () => life.known ? false : undefined }, bounds = [MERC_ORIGIN.x - 900 * MU, MERC_ORIGIN.y - 900 * MU, MERC_ORIGIN.x + 900 * MU, MERC_ORIGIN.y + 900 * MU];
  let laid = 0; const spots = v.spots; v.spots = function (...args) { laid++; return spots.apply(this, args) };
  const frame = now => { const pending = v.render(gl, new Float32Array(16), { now, zoom: 16, bounds, life, bodyPx: 26 }); assert.ok(!v.broken); return { pending: !!pending, piers: v.stats.piers, open: v.stats.open } };
  return { v, life, frame, budget, get laid() { return laid } };
}

test('마지막 칸이 지어진 그 장에 비워 둔 교각이 선다 — 다음 장을 기다리지 않는다', () => {
  const s = scene(); assert.deepEqual(s.frame(1000), { pending: false, piers: 0, open: 1 });
  s.life.known = true; s.life.spotGen++; s.life._animS = false;
  const last = s.frame(1100); assert.ok(last.piers > 0); assert.equal(last.open, 0); assert.equal(last.pending, false);
});

test('그 장에 시간이 모자라면 장을 더 부른다', () => {
  const s = scene(); s.frame(1000); s.life.known = true; s.life.spotGen++; s.life._animS = false;
  s.budget(-1); assert.equal(s.frame(1100).pending, true);
});

test('새로 지은 칸이 없으면 다시 놓지도, 장을 부르지도 않는다(끝내 안 오는 칸)', () => {
  const s = scene(); s.life._animS = false; s.frame(1000); const before = s.laid;
  for (let now = 2000; now < 200_000; now += 2000) assert.equal(s.frame(now).pending, false);
  assert.equal(s.laid, before);
});

test('칸을 짓는 동안에는 장마다 다시 놓지 않는다', () => {
  const s = scene(); s.frame(1000); const before = s.laid;
  for (let now = 1020; now < 2000; now += 20) { s.life.spotGen++; s.frame(now) }
  assert.equal(s.laid, before);
  s.life.spotGen++; s.frame(2600); assert.equal(s.laid, before + 1);
});
