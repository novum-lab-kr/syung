// 출발 전 알림의 셈(src/account/alert/time.ts) — 돌리기: node --test app/tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { alertOf, alertTime } from '../src/account/alert/time.ts';

test('서버 alert 칸: 5 · 10 · 15 · 30 만 켜짐, 그 밖은 꺼짐', () => {
  for (const before of [5, 10, 15, 30]) assert.deepEqual(alertOf({ before }), { before });
  for (const wrong of [undefined, null, {}, 10, { before: 7 }, { before: '10' }, { before: null }]) assert.equal(alertOf(wrong), null);
});

test('알림 시각: 출발에서 빼고, 자정을 넘기면 전날 밤', () => {
  assert.equal(alertTime('08:10', 10), '08:00');
  assert.equal(alertTime('08:10', 30), '07:40');
  assert.equal(alertTime('00:05', 10), '23:55');
  assert.equal(alertTime('00:10', 10), '00:00');
});
