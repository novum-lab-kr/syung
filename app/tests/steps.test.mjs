// 내 통계 걸음 수: 권한 상태별 결과 · 날짜 나누기 · 0 과 기록 없음. 네이티브 모듈만 가짜. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { barHeights, dayStarts, readSteps } from '../src/account/steps.ts';

const NOW = new Date(2026, 2, 3, 15, 20);
const counter = (access, read = async () => []) => ({ access: async () => access, request: async () => 'granted', read });

test('지난 달로 넘어가는 7일의 0시', () => {
  const starts = dayStarts(NOW);
  assert.equal(starts.length, 7);
  assert.deepEqual(starts[0], new Date(2026, 1, 25));
  assert.deepEqual(starts[6], new Date(2026, 2, 3));
});

test('묻기 전 · 거절 · 못 세는 폰 · 옛 빌드는 읽지 않는다', async () => {
  const never = async () => { throw new Error('읽으면 안 된다'); };
  assert.deepEqual(await readSteps(counter('ask', never), false, NOW), { status: 'ask' });
  assert.deepEqual(await readSteps(counter('denied', never), false, NOW), { status: 'denied' });
  assert.deepEqual(await readSteps(counter('unavailable', never), false, NOW), { status: 'unavailable' });
  assert.deepEqual(await readSteps(null, false, NOW), { status: 'unavailable' });
});

test('누르면 묻고 읽는다 — 끝은 지금, 0 과 기록 없음을 가른다', async () => {
  let edges = [];
  const state = await readSteps(counter('ask', async asked => { edges = asked; return [null, null, 0, 10, 20, 30, 40]; }), true, NOW);
  assert.equal(edges.length, 8);
  assert.equal(edges[7], NOW.getTime());
  assert.equal(state.status, 'ready');
  assert.deepEqual(state.days.map(day => day.steps), [null, null, 0, 10, 20, 30, 40]);
});

test('읽다가 실패하면 걸음 칸만 숨긴다', async () => {
  assert.deepEqual(await readSteps(counter('granted', async () => { throw new Error('실패'); }), false, NOW), { status: 'unavailable' });
});

test('막대 높이: 가장 많은 날 100 · 조금 걸은 날도 6 · 0 과 기록 없음은 없음', () => {
  assert.deepEqual(barHeights([null, 0, 10, 10000].map(steps => ({ date: NOW, steps }))), [0, 0, 6, 100]);
});
