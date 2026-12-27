// 열차 캔버스용 깊이 도형(mesh.mts depthMesh): 원래 도형과 같은 삼각형이 같은 차례로, 셰이더가 읽는 값까지 같아야 한다 — 가려지는 모양이 달라지지 않게
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TileBuilder, resolvePack, depthMesh, STRIDE, DEPTH_STRIDE, DEPTH_CLASS, KIND } from '../web/city/mesh.mts';
import { SEOUL_CITY_STYLE } from '../web/modes/basic/city.mts';

const E = 4096, N = 2 ** 14, TX = 13975, TY = 6346, UPM = E * N / (40075016.685578488 * Math.cos(37.54 * Math.PI / 180));
const square = (cx, cy, half) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([dx, dy]) => ({ x: cx + dx * half, y: cy + dy * half }));
const lngLat = (x, y) => [((TX + x / E) / N) * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * (TY + y / E) / N))) * 180 / Math.PI];
// FS_DEPTH · VS 가 원래 32바이트 점에서 읽는 값
const fromFull = (r, v) => {
  const F = new Float32Array(r.verts.buffer, r.verts.byteOffset), B = new Uint8Array(r.verts.buffer, r.verts.byteOffset), o = v * STRIDE, kind = B[o + 15], top = B[o + 31];
  return [F[v * 8], F[v * 8 + 1], F[v * 8 + 2], [KIND.EQUIP, KIND.AWNING, KIND.SIGN, KIND.HALL].includes(kind) ? kind : 0, B[o + 24] + B[o + 25] * 256, B[o + 30] + top % (top >= 128 ? 64 : 128) * 256,
    kind === KIND.EQUIP || kind === KIND.AWNING ? F[v * 8 + 4] : 0, kind === KIND.SIGN ? B[o + 29] : 0, kind === KIND.SIGN && B[o + 20] >= 5, kind === KIND.HALL ? B[o + 26] : 0, kind === KIND.HALL ? B[o + 27] : 0];
};
// VS_DEPTH 가 20바이트 점에서 푸는 값
const fromDepth = (d, v) => {
  const U = d.verts, F = new Float32Array(U.buffer, U.byteOffset, U.length), o = v * DEPTH_STRIDE / 4, cell = U[o + 3], pack = U[o + 4], cls = pack >>> 29, C = DEPTH_CLASS;
  const kind = { [C.PLAIN]: 0, [C.EQUIP]: KIND.EQUIP, [C.AWNING]: KIND.AWNING, [C.SIGN]: KIND.SIGN, [C.LETTERS]: KIND.SIGN, [C.HALL]: KIND.HALL }[cls];
  return [F[o], F[o + 1], F[o + 2], kind, pack & 65535, pack >>> 16 & 8191, cls === C.EQUIP || cls === C.AWNING ? F[o + 3] : 0, kind === KIND.SIGN ? cell : 0, cls === C.LETTERS, cls === C.HALL ? cell & 255 : 0, cls === C.HALL ? cell >> 8 & 255 : 0];
};
const same = r => r.chunks.forEach((c, i) => { for (let k = c.i0; k < c.i1; k++) assert.deepEqual(fromDepth(r.depth, r.depth.base[i] + r.depth.idx[k]), fromFull(r, r.idx[k]), `조각 ${i} 색인 ${k}`) });

test('깊이 도형은 원래 도형과 같은 삼각형 · 같은 차례 · 같은 값이고 더 작다', () => {
  const [lng, lat] = lngLat(2000, 2000), through = new Map([[7, [{ lng, lat, railM: 18, path: [lngLat(2000 - 60 * UPM, 2000), lngLat(2000 + 60 * UPM, 2000)] }]]]);
  const feats = [{ id: 7, properties: { render_height: 40 }, rings: [square(2000, 2000, 30 * UPM)] }, { id: 9, properties: { height: 14, floors: 4, name: '슝초등학교', use: 'public' }, rings: [square(1200, 1200, 25 * UPM)] }];
  for (let i = 0; i < 60; i++) feats.push({ id: 100 + i, properties: { render_height: 5 + i * 3 % 60 }, rings: [square(300 + i % 10 * 380, 2500 + Math.floor(i / 10) * 260, (6 + i % 9) * UPM)] });
  const P = resolvePack(SEOUL_CITY_STYLE), buildings = { length: feats.length, extent: E, feature: i => ({ id: feats[i].id, properties: feats[i].properties, loadGeometry: () => feats[i].rings }) };
  const landuse = { length: 1, extent: E, feature: () => ({ properties: { class: 'commercial' }, loadGeometry: () => [square(2048, 2048, 2048)] }) };
  const tb = new TileBuilder({ z: 14, x: TX, y: TY, extent: E, buildings, landuse }, P, { through }); while (!tb.step(1e9)); const r = tb.result();
  same(r); assert.ok(r.chunks.length > 1); assert.equal(r.depth.idx.length, r.idx.length); assert.equal(r.depth.idx.BYTES_PER_ELEMENT, 2);
  const kinds = new Set(Array.from({ length: r.depth.verts.length / 5 }, (_, v) => r.depth.verts[v * 5 + 4] >>> 29)); assert.ok(kinds.has(DEPTH_CLASS.EQUIP) && kinds.has(DEPTH_CLASS.HALL), [...kinds].join());
  assert.ok(r.depth.verts.byteLength + r.depth.idx.byteLength < .6 * (r.verts.byteLength + r.idx.byteLength), `${r.depth.verts.byteLength + r.depth.idx.byteLength} / ${r.verts.byteLength + r.idx.byteLength}`);
});

// 종류마다 읽는 칸이 다르다: 아무 값이나 넣은 점으로도 그대로 풀려야 하고, 한 조각의 점이 65535 개를 넘으면 색인이 Uint32
const random = (n, count) => {
  let seed = 7; const rnd = m => (seed = Math.imul(seed, 1103515245) + 12345 >>> 0) % m, bytes = new Uint8Array(n * STRIDE), F = new Float32Array(bytes.buffer), kinds = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let v = 0; v < n; v++) { for (let b = 20; b < 32; b++) bytes[v * STRIDE + b] = rnd(256); bytes[v * STRIDE + 31] = rnd(2) * 128 + rnd(30); bytes[v * STRIDE + 15] = kinds[rnd(8)]; F[v * 8] = v; F[v * 8 + 1] = rnd(1000) / 7; F[v * 8 + 2] = rnd(900) / 7; F[v * 8 + 4] = rnd(900) / 7 }
  const idx = Uint32Array.from({ length: count }, (_, i) => i < n ? i : rnd(n)), chunks = [{ i0: 0, i1: 300 }, { i0: 300, i1: 300 }, { i0: 300, i1: count }];
  return { verts: bytes, idx, chunks, depth: depthMesh(bytes, idx, chunks) };
};
test('모든 종류의 점이 그대로 풀리고, 큰 조각은 Uint32 색인을 쓴다', () => {
  const small = random(3000, 6000), big = random(66000, 66000 + 300);
  same(small); assert.equal(small.depth.idx.BYTES_PER_ELEMENT, 2); same(big); assert.equal(big.depth.idx.BYTES_PER_ELEMENT, 4);
});
