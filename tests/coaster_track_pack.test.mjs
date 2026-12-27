// 롤코 선로를 GPU 용으로 줄인 도형(packCoasterTrack)이 풀어 쓴 도형과 같은 삼각형 · 같은 값인지
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCoasterTrackMesh, packCoasterTrack, quadIndex, toHalf, TRACK_STRIDE, TRACK_FLOATS } from '../web/modes/coaster/track_mesh.mts';

const fromHalf = bits => {
  const sign = bits & 0x8000 ? -1 : 1, exp = bits >> 10 & 31, man = bits & 1023;
  return sign * (exp ? 2 ** (exp - 15) * (1 + man / 1024) : man * 2 ** -24);
};

test('half: 흔한 값은 그대로, 나머지는 1/2000 안', () => {
  for (const value of [0, 1, -1, .5, -.5, 2, -7, -17, -18, 23]) assert.equal(fromHalf(toHalf(value)), value);
  for (let k = 0; k < 4000; k++) { const value = Math.sin(k) * 10 ** (k % 5 - 3); assert.ok(Math.abs(fromHalf(toHalf(value)) - value) <= Math.abs(value) / 2000 + 2 ** -24, String(value)) }
});

test('줄인 선로 도형: 삼각형 차례와 값이 같고 1/3 크기', () => {
  const mu = 1e-8, angle = .3;
  const at = s => ({ x: s * Math.cos(angle), y: s * Math.sin(angle), h: (30 + 8 * Math.sin(s / mu / 40)) * mu, R: [-Math.sin(angle), Math.cos(angle)], F: [Math.cos(angle), Math.sin(angle), .1], U: [.05, -.1, .99], G: [Math.cos(angle), Math.sin(angle), 0], s });
  for (const height of [1, .2, 3]) for (const fine of [false, true]) {
    const spot = s => ({ ...at(s), h: at(s).h * height });
    const mesh = buildCoasterTrackMesh({ points: Array.from({ length: 26 }, (_, k) => spot(k * 8 * mu)), at: spot, columns: [40 * mu, 120 * mu], s0: 0, s1: 200 * mu, mu, offset: 3.5, lvl: 8, color: [.2, .66, .31], fine });
    const count = mesh.length / TRACK_FLOATS; assert.equal(count % 6, 0);
    const packed = packCoasterTrack(mesh), idx = quadIndex(count / 6), view = new DataView(packed.buffer); assert.equal(packed.length, count / 6 * 4 * TRACK_STRIDE);
    assert.ok(packed.length < mesh.byteLength * .37);
    const half = at => fromHalf(view.getUint16(at, true)), unit = at => view.getInt16(at, true) / 32767;
    for (let k = 0; k < count; k++) {
      const was = mesh.subarray(k * TRACK_FLOATS, (k + 1) * TRACK_FLOATS), o = idx[k] * TRACK_STRIDE;
      assert.deepEqual([0, 4, 8, 12].map(d => view.getFloat32(o + d, true)), [was[0], was[1], was[2], was[19]]);
      assert.equal(was[6], 3.5);   // 조각마다 하나 — 따로 준다
      const near = (now, then, eps) => assert.ok(Math.abs(now - then) <= eps, `${k}: ${now} ${then}`);
      [4, 5, 12, 13, 14, 15, 16, 17].forEach((from, i) => near(unit(o + 16 + i * 2), was[from], 2e-5));
      [3, 7, 8, 9, 10, 11, 18, 21].forEach((from, i) => near(half(o + 32 + i * 2), was[from], Math.abs(was[from]) / 2000));
      if (was[18] >= 0) assert.equal(was[20], was[18]);   // 레일: 파랑 = 빨강(셰이더가 채운다)
    }
  }
});
