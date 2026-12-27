// 롤코 → 심시티: 열차 캔버스의 깊이 도형(Uint16 색인)을 유리용 색 도형(Uint32 색인)으로 바꿔 끼우는 장(buildings.mts draw · fullReady).
// 바꿔 끼운 바로 그 장부터 색인을 맞는 크기로 읽고, 한 장에 올리는 양이 한도를 지켜야 한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CityBuildings } from '../web/city/buildings.mts';
import { STRIDE, DEPTH_STRIDE } from '../web/city/mesh.mts';

const MB = 1e6, FIXED = { ELEMENT_ARRAY_BUFFER: 'EL', ARRAY_BUFFER: 'AR', COPY_READ_BUFFER: 'CR', COPY_WRITE_BUFFER: 'CW', UNSIGNED_SHORT: 'U16', UNSIGNED_INT: 'U32', TIMEOUT_EXPIRED: 'late', WAIT_FAILED: 'fail' };
// 버퍼 · 정점 배열 묶기와 올린 바이트만 따라가는 가짜 GL. draws: 그린 형식과 그때 묶인 색인 버퍼에 든 값의 크기(바이트)
const fakeGl = () => {
  const state = { sent: 0, draws: [], elementIn: null, bound: new Map() };
  const elements = () => state.elementIn || state;
  const calls = {
    createBuffer: () => ({}), createVertexArray: () => ({ element: null }), createProgram: () => ({}),
    bindVertexArray: vao => { state.elementIn = vao },
    bindBuffer: (target, buf) => { if (target === 'EL') elements().element = buf; else state.bound.set(target, buf) },
    bufferSubData: (target, at, data, from, count) => {
      const size = data.BYTES_PER_ELEMENT; state.sent += count == null ? data.byteLength : count * size;
      if (target === 'EL') elements().element.unit = data instanceof Uint8Array ? 4 : size;   // 되읽은 색인은 바이트로 온다(원래 Uint32)
    },
    drawElements: (mode, count, type) => state.draws.push({ type, unit: elements().element.unit }),
    clientWaitSync: () => 'ok', fenceSync: () => ({}), getParameter: () => null,
  };
  const gl = new Proxy(calls, { get: (own, name) => own[name] || FIXED[name] || (/^[A-Z0-9_]+$/.test(String(name)) ? name : () => null) });
  return { gl, state };
};
const POINTS = 60000, INDICES = 90000;   // 타일 하나: 색 도형 1.92 + 0.36 MB
const tile = key => {
  const chunk = { i0: 0, iLo: 0, iW: INDICES, i1: INDICES, x0: 0, y0: 0, x1: 1, y1: 1, k: {}, cells: [] };
  const verts = new Uint8Array(POINTS * STRIDE), idx = new Uint32Array(INDICES);
  return { key, state: 'ready', readyAt: -1e9, gpu: new Map(), mesh: { verts, idx, vBytes: verts.byteLength, chunks: [chunk], mpu: 1, ox: 0, oy: 0, wox: 0, woy: 0,
    depth: { verts: new Uint32Array(POINTS * DEPTH_STRIDE / 4), idx: new Uint16Array(INDICES), base: [0] } } };
};
// 셰이더 · 화면 자르기는 빼고(시험거리가 아니다) 올리기와 그리기는 진짜 코드로
const city = (tiles, phone) => {
  const made = new CityBuildings({ worker: false, phone }), map = fakeGl(), train = fakeGl(), prog = { p: {}, u: {} };
  made.map = { getZoom: () => 17, getCenter: () => ({ lng: 127, lat: 37.5 }), triggerRepaint() {} }; made.gl = map.gl; made.on = true; made.now = 1; made.xr = { U: [0, 0, 1, 1] };
  Object.assign(made, { context: () => ({ color: prog, depth: prog, depthSlim: prog }), colorProg: () => prog, uniforms() {}, inView: () => true, hitsBox: () => true, cellRuns: (matrix, cells, a, b) => [a, b], farLimit: () => null });
  made.visible = tiles; for (const entry of tiles) made.tiles.set(entry.key, entry);
  const matrix = new Float32Array(16), frame = (canvas, run) => { canvas.state.sent = 0; canvas.state.draws = []; run(); return { sent: canvas.state.sent, draws: canvas.state.draws } };
  const depth = () => frame(train, () => made.draw(train.gl, matrix, true)), glass = () => frame(train, () => { made.glassWait = false; made.draw(train.gl, matrix, false, true) });
  const color = () => frame(map, () => made.draw(map.gl, matrix, false));
  made.xrayOn = false; for (let n = 0; n < 40; n++) { color(); depth() }   // 롤코: 유리 없음 → 열차 캔버스는 깊이 도형만
  assert.ok(tiles.every(entry => entry.gpu.get(train.gl).depth && entry.gpu.get(train.gl).done), '롤코에서는 깊이 도형만 올라간다');
  made.xrayOn = true; return { made, train, depth, glass };
};
const rightSize = draws => { for (const { type, unit } of draws) assert.equal(type, unit === 4 ? 'U32' : 'U16', `${unit}바이트 색인을 ${type} 로 읽었다`) };

for (const phone of [false, true]) test(`롤코 → 심시티: 바꿔 끼운 첫 장부터 맞는 색인 크기 · 한 장 올리기 한도(${phone ? '휴대폰' : '컴퓨터'})`, () => {
  const tiles = Array.from({ length: 6 }, (_, i) => tile('t' + i)), { made, train, depth, glass } = city(tiles, phone);
  if (phone) assert.ok(tiles.every(entry => !entry.mesh.verts), '휴대폰은 JS 원본을 놓았다 — 지도 캔버스에서 되읽는다');
  const cap = phone ? 1.5 * MB + (1 << 20) : 3 * MB; let first = null, frames = 0;   // 되읽기는 토막(1 MB) 하나까지 넘칠 수 있다
  for (; frames < 60; frames++) {
    rightSize(depth().draws); const { sent, draws } = glass();
    assert.ok(sent <= cap, `${frames}번째 장에 ${(sent / MB).toFixed(1)} MB`); rightSize(draws);
    if (draws.length && !first) first = draws;
    if (!made.glassWait) break;
  }
  assert.equal(first?.[0].type, 'U32'); assert.ok(frames > 1 && frames < 60, `${frames}장`);
  assert.ok(tiles.every(entry => !entry.gpu.get(train.gl).depth)); assert.equal(glass().draws.length, tiles.length);
});

test('깊이 도형: 유리가 없는 모드에서만, 기본 모드의 미리 짓기에는 휴대폰만 붙인다', () => {
  const want = (on, phone, xrayOn) => { const made = new CityBuildings({ worker: false, phone }); made.on = on; made.xrayOn = xrayOn; made.P = { ...made.P, xray: made.P.xray || {} }; return made.wantDepth };
  assert.equal(want(true, false, false), true); assert.equal(want(false, false, false), false); assert.equal(want(false, true, false), true); assert.equal(want(true, false, true), false);
});
