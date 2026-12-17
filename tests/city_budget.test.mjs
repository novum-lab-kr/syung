// 휴대폰 도시 메시 안전망(web/city/buildings.mts farFirstDrops · readmitHeld): 화면 안 타일만으로 한도를 넘으면
// 중심에서 먼 것부터 버리고, 버린 타일은 자리가 날 때만 다시 짓는다(버리고 짓기를 번갈아 돌지 않게)
import test from 'node:test';
import assert from 'node:assert/strict';
import { farFirstDrops, readmitHeld } from '../web/city/buildings.mts';

const MB = 1e6, MAX = 56 * MB;
const tile = (key, mb, prio, state = 'ready') => ({ key, bytes: mb * MB, prio, state });

test('한도 안이면 아무것도 버리지 않는다', () => {
  assert.deepEqual(farFirstDrops([tile('a', 20, 0), tile('b', 30, 1)], MAX), []);
  assert.deepEqual(farFirstDrops([tile('a', 90, 0)], Infinity), []);
});

test('넘으면 중심에서 먼 타일부터, 한도 안이 될 때까지만 버린다', () => {
  const near = tile('near', 20, 0.1), mid = tile('mid', 20, 0.5), far = tile('far', 13, 0.9), farther = tile('farther', 5, 1.2);
  const drops = farFirstDrops([near, far, mid, farther], MAX);   // 58 MB
  assert.deepEqual(drops.map(e => e.key), ['farther']);
  assert.deepEqual(farFirstDrops([near, far, mid, tile('big', 15, 1.2)], MAX).map(e => e.key), ['big']);   // 68 → 53
  assert.deepEqual(farFirstDrops([tile('n2', 30, 0), mid, far, tile('x', 10, 1.5)], MAX).map(e => e.key), ['x', 'far']);   // 73 → 63 → 50
});

test('가장 가까운 한 장은 남기고, 짓는 중인 타일은 버리지 않는다', () => {
  assert.deepEqual(farFirstDrops([tile('only', 80, 0)], MAX), []);
  const drops = farFirstDrops([tile('near', 40, 0), tile('wip', 0, 2, 'building'), tile('far', 30, 1)], MAX);
  assert.deepEqual(drops.map(e => e.key), ['far']);
});

test('버린 타일은 자리가 날 때만, 가까운 것부터 다시 짓는다', () => {
  const over = new Map([['far', 13 * MB], ['farther', 20 * MB]]);
  const held = [{ key: 'farther', prio: 1.2 }, { key: 'far', prio: 0.9 }];
  assert.deepEqual(readmitHeld(held, over, 45 * MB, MAX), []);   // 45 + 13 > 56
  assert.deepEqual(readmitHeld(held, over, 40 * MB, MAX), ['far']);   // 40 + 13 = 53, 그다음 20 은 넘는다
  assert.deepEqual(readmitHeld(held, over, 10 * MB, MAX), ['far', 'farther']);
  assert.deepEqual(readmitHeld(held, over, null, MAX), []);   // 화면 안에 짓는 중인 타일이 있어 크기를 모르면 기다린다
});

test('같은 화면에서는 버리고 다시 짓기를 번갈아 돌지 않는다', () => {
  // 한 프레임씩 흉내: 화면 안 = 남은 타일 + 다시 지은 타일(같은 자료는 같은 크기로 지어진다)
  const sizes = { a: 20, b: 18, c: 13, d: 10 }, prio = { a: 0.1, b: 0.4, c: 0.8, d: 1.1 };
  const built = new Set(Object.keys(sizes)), over = new Map(), events = [];
  for (let frame = 0; frame < 10; frame++) {
    const inView = [...built].map(k => tile(k, sizes[k], prio[k]));
    const drops = farFirstDrops(inView, MAX);
    for (const e of drops) { built.delete(e.key); over.set(e.key, e.bytes); events.push(`${frame} 버림 ${e.key}`) }
    if (!drops.length) {
      const used = inView.reduce((s, e) => s + e.bytes, 0);
      for (const k of readmitHeld([...over.keys()].map(key => ({ key, prio: prio[key] })), over, used, MAX)) { over.delete(k); built.add(k); events.push(`${frame} 다시 ${k}`) }
    }
  }
  assert.deepEqual(events, ['0 버림 d']);   // 61 MB → d 를 버리고 51 MB 로 멈춘다
});
