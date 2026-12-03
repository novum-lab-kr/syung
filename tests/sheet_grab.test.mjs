// 아래 시트 손잡이 공용 규칙(web/ui/sheet_grab.mts — 웹 · 앱 같은 값): 늘릴 수 있나 · 놓을 때 단계를 바꾸나 · 닫나
import test from 'node:test';
import assert from 'node:assert/strict';
import {growSteps, shouldSwitch, shouldClose, SHEET_HIGH} from '../web/ui/sheet_grab.mts';

test('높은 높이는 화면의 72%', () => assert.equal(SHEET_HIGH, .72));

test('내용이 넘치면 내용 다 보이는 높이까지만 늘린다(72% 한도)', () => {
  assert.deepEqual(growSteps(400, 720, 100), {low: 400, high: 500});   // 내용이 100 더 길다
  assert.deepEqual(growSteps(400, 720, 900), {low: 400, high: 720});   // 72% 에서 멈춘다
});

test('내용이 짧으면(24px 이하로 남으면) 늘릴 것이 없다', () => {
  assert.equal(growSteps(400, 720, 0), null);
  assert.equal(growSteps(400, 720, 24), null);
  assert.equal(growSteps(720, 720, 300), null);   // 이미 72%(길찾기 입력)
});

test('높이가 정해진 시트(장소 검색)는 내용과 상관없이 72% 까지', () => {
  assert.deepEqual(growSteps(450, 720, null), {low: 450, high: 720});
});

test('두 높이 차의 30% 넘게 끌면 단계를 바꾼다', () => {
  assert.equal(shouldSwitch(91, 300, 0), true);
  assert.equal(shouldSwitch(89, 300, 0), false);
});

test('빠르게(0.6px/ms 넘게) 24px 넘게 끌어도 단계를 바꾼다', () => {
  assert.equal(shouldSwitch(30, 300, .7), true);
  assert.equal(shouldSwitch(20, 300, .7), false);
  assert.equal(shouldSwitch(30, 300, .5), false);
});

test('낮은 높이에서 내려 끌면 min(120px, 시트 높이 30%) 넘게 · 또는 빠르고 24px 넘게면 닫는다', () => {
  assert.equal(shouldClose(121, 600, 0), true);
  assert.equal(shouldClose(119, 600, 0), false);
  assert.equal(shouldClose(61, 200, 0), true);   // 작은 시트: 30% = 60
  assert.equal(shouldClose(30, 600, .7), true);
  assert.equal(shouldClose(20, 600, .7), false);
});
