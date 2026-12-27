import test from 'node:test';
import assert from 'node:assert/strict';
import { MU, treesInView } from '../web/city/life.mts';

// 화면 = 자리 100 m 안쪽(위에서 곧게 내려다본 행렬, w = 1)
const scale = 1 / (100 * MU), matrix = [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
const tree = (x, y, rank = .2, wide = 6) => [x, y, 8, wide, 0, 1, rank, 0, 0];
const view = { matrix, keep: 1.01, fade: 1, shadow: false, trunkR: .2 };
const picked = (trees, more = {}, from = 0, count = trees.length) => { const out = new Float32Array(trees.length * 9 + 9), end = treesInView(out, 0, Float32Array.from(trees.flat()), from, count, { ...view, ...more }); return Array.from({ length: end / 9 }, (_, i) => out[i * 9]) };

test('화면 안 나무는 차례 그대로 남고 밖의 나무만 빠진다', () => {
  assert.deepEqual(picked([tree(50, 0), tree(300, 0), tree(-90, 90), tree(0, -300), tree(10, 10)]), [50, -90, 10]);
});

test('가운데가 화면 밖이어도 수관 · 그림자가 걸치면 남긴다', () => {
  assert.deepEqual(picked([tree(102, 0)]), [102]);
  assert.deepEqual(picked([tree(108, 0)]), []);
  assert.deepEqual(picked([tree(108, 0)], { shadow: true }), [108]);
  assert.deepEqual(picked([tree(108, 0)], { fade: 3 }), [108]);
});

test('위로 뻗어 화면에 드는 나무는 남긴다', () => {
  const tall = [...matrix]; tall[9] = scale;   // 높이가 화면 위쪽으로 보인다
  assert.deepEqual(picked([tree(0, -110)]), []);
  assert.deepEqual(picked([tree(0, -110)], { matrix: tall }), [0]);
});

test('상한에 걸려 크기 0 인 나무만 빼고 작아지는 중인 나무는 남긴다', () => {
  assert.deepEqual(picked([tree(1, 0, .4), tree(2, 0, .52), tree(3, 0, .54), tree(4, 0, .9)], { keep: .5 }), [1, 2]);
});

test('준 구간만 보고 이미 담긴 것 뒤에 잇는다', () => {
  assert.deepEqual(picked([tree(1, 0), tree(2, 0), tree(3, 0), tree(4, 0)], {}, 1, 2), [2, 3]);
  const out = new Float32Array(18).fill(7); assert.equal(treesInView(out, 9, Float32Array.from(tree(5, 0)), 0, 1, view), 18); assert.equal(out[0], 7); assert.equal(out[9], 5);
});
