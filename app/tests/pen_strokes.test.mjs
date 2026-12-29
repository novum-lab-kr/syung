// 노란 색연필 밑줄 자리(타고 가기 말풍선의 역 이름): 한 줄이면 하나, 긴 이름이 줄을 바꾸면 줄마다 하나. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { penStrokes } from '../src/sheets/penStrokes.ts';

const LINES = [
  { x: 0, y: 0, width: 300, height: 28, ascender: 22 },
  { x: 0, y: 28, width: 280, height: 28, ascender: 22 },
  { x: 0, y: 56, width: 90, height: 28, ascender: 22 },
];

test('한 줄 낱말은 처음부터 끝까지 하나 — 기준선 아래 글자 깊이만큼 내려 긋는다', () => {
  assert.deepEqual(penStrokes({ from: { x: 100, bottom: 21 }, to: { x: 210, bottom: 21 }, descent: 5 }, LINES), [{ left: 100, top: 23, width: 110 }]);
});
test('줄이 바뀐 낱말은 줄마다 하나씩 — 가운데 줄은 줄 너비만큼', () => {
  assert.deepEqual(penStrokes({ from: { x: 100, bottom: 21 }, to: { x: 60, bottom: 77 }, descent: 5 }, LINES), [
    { left: 100, top: 23, width: 200 }, { left: 0, top: 51, width: 280 }, { left: 0, top: 79, width: 60 }]);
});
test('줄을 아직 못 쟀으면 긋지 않는다', () => {
  assert.deepEqual(penStrokes({ from: { x: 100, bottom: 21 }, to: { x: 60, bottom: 77 }, descent: 5 }, []), []);
});
