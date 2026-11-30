// 타고 가기 기다리기 — 짐작으로 놓친 열차 되살리기(stillComing · 2026-11-30 합정 6호선 「다음 열차 14분」)
import test from 'node:test';
import assert from 'node:assert/strict';

const {stillComing, RUN_S} = await import('../web/lib/ride-along.mts');

test('되살리기: 남은 걷기 1분 이하 · 짐작한 열차 · 줄이 아직 이 역에 안 왔다고 할 때만', () => {
  const rows = [{trainNo: '6327', message: '합정 전역출발'}, {trainNo: '6329', message: '14분 후 (응암)'}, {trainNo: '6331', message: '합정 출발'}, {trainNo: '6333', message: '합정 도착'}];
  const guessed = new Set(['6327', '6331', '6333']);
  assert.deepEqual(stillComing(rows, guessed, RUN_S, '합정'), ['6327']);
  assert.deepEqual(stillComing(rows, guessed, RUN_S + 1, '합정'), [], '아직 걷는 중이면 그대로 놓침');
  assert.deepEqual(stillComing(rows, new Set(), 0, '합정'), [], '「못 탔어요」 · 탄 역에 남아 되돌린 열차는 짐작이 아니다');
  assert.deepEqual(stillComing([{trainNo: '1', message: '서울역 진입'}], new Set(['1']), 0, '서울역(1호선)'), [], '역 이름 괄호는 빼고 본다');
});
