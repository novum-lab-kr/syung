// 아래 시트 손잡이 공용 규칙(web/ui/sheet_grab.mts — 웹 · 앱 같은 값): 늘릴 수 있나 · 놓을 때 머물 높이 · 닫나
import test from 'node:test';
import assert from 'node:assert/strict';
import {growSteps, restHeight, shouldClose, foldRest, foldTap, SHEET_HIGH, bodyStep, flickSpeed, speedAlong} from '../web/ui/sheet_grab.mts';

test('높은 높이 한도는 화면의 80%', () => assert.equal(SHEET_HIGH, .8));

test('내용이 넘치면 내용 다 보이는 높이까지만 늘린다(높은 한도)', () => {
  assert.deepEqual(growSteps(400, 720, 100), {low: 400, high: 500});   // 내용이 100 더 길다
  assert.deepEqual(growSteps(400, 720, 900), {low: 400, high: 720});   // 한도에서 멈춘다
});

test('내용이 짧으면(24px 이하로 남으면) 늘릴 것이 없다', () => {
  assert.equal(growSteps(400, 720, 0), null);
  assert.equal(growSteps(400, 720, 24), null);
  assert.equal(growSteps(720, 720, 300), null);   // 이미 한도
});

test('높이가 정해진 시트(장소 검색)는 내용과 상관없이 한도까지', () => {
  assert.deepEqual(growSteps(450, 720, null), {low: 450, high: 720});
});

test('천천히 끌어 놓으면 놓은 그 높이에 머문다(낮은 높이 ~ 높은 높이 사이)', () => {
  assert.equal(restHeight(500, 400, 720, -100, .2), 500);   // 위로 100 끌어 놓음
  assert.equal(restHeight(650, 400, 720, 70, .2), 650);     // 늘린 데서 70 내려 놓음
  assert.equal(restHeight(380, 400, 720, 20, .2), 400);     // 최소 · 최대는 그대로
  assert.equal(restHeight(760, 400, 720, -400, .2), 720);
});

test('끝에서 1px 안이면 그 끝으로 붙인다(80% 가 소수 px — 맨 위까지 끌면 중간으로 남지 않게)', () => {
  assert.equal(restHeight(719.4, 400, 719.6, -300, .2), 719.6);
  assert.equal(restHeight(718.6, 400, 719.6, -300, .2), 719.6);
  assert.equal(restHeight(400.8, 400, 720, 5, .2), 400);
  assert.equal(restHeight(718, 400, 719.6, -300, .2), 718);   // 1px 넘게 떨어지면 놓은 높이
});

test('빠르게(0.6px/ms 넘게) 24px 넘게 튕기면 끈 쪽 끝으로', () => {
  assert.equal(restHeight(440, 400, 720, -40, .7), 720);
  assert.equal(restHeight(680, 400, 720, 40, .7), 400);
  assert.equal(restHeight(420, 400, 720, -20, .7), 420);    // 짧으면 놓은 높이
  assert.equal(restHeight(440, 400, 720, -40, .5), 440);    // 느리면 놓은 높이
});

test('낮은 높이에서 내려 끌면 min(120px, 시트 높이 30%) 넘게 · 또는 빠르고 24px 넘게면 닫는다', () => {
  assert.equal(shouldClose(121, 600, 0), true);
  assert.equal(shouldClose(119, 600, 0), false);
  assert.equal(shouldClose(61, 200, 0), true);   // 작은 시트: 30% = 60
  assert.equal(shouldClose(30, 600, .7), true);
  assert.equal(shouldClose(20, 600, .7), false);
});

// 행사 시트(머리만 · 낮음 · 높음 — 닫기 없음): 웹 ui/event_sheet.mts · 앱 sheets/eventSheetPlace.ts 같은 셈
const FOLD = {head: 130, low: 330, high: 600};
test('행사 시트 놓기: 낮은 높이 아래면 가까운 쪽(머리 · 낮음) · 위면 놓은 높이', () => {
  assert.equal(foldRest(330, 200, FOLD, 130, .1), 130);
  assert.equal(foldRest(330, 260, FOLD, 70, .1), 330);
  assert.equal(foldRest(330, 480, FOLD, -150, .1), 480);
});
test('행사 시트 튕기기: 한 칸씩', () => {
  assert.equal(foldRest(330, 290, FOLD, 40, .9), 130);
  assert.equal(foldRest(600, 560, FOLD, 40, .9), 330);
  assert.equal(foldRest(130, 170, FOLD, -40, .9), 330);
  assert.equal(foldRest(330, 370, FOLD, -40, .9), 600);
});
test('행사 시트 손잡이 누르기: 머리 → 낮음 → 높음 → 낮음 · 늘릴 것이 없으면 머리', () => {
  assert.equal(foldTap(130, FOLD), 330);
  assert.equal(foldTap(330, FOLD), 600);
  assert.equal(foldTap(600, FOLD), 330);
  assert.equal(foldTap(330, {...FOLD, high: 330}), 130);
});

// ---- 본문 끌기(목록 · 내용을 밀어도 높이가 따라온다) ----
const range = {low: 400, high: 600, scrollMax: 300, canPull: true};

test('위로 밀면 시트가 먼저 커지고, 다 커지면 남은 만큼 이어서 목록이 스크롤된다', () => {
  assert.deepEqual(bodyStep({pull: 0, height: 400, scroll: 0}, -150, range), {pull: 0, height: 550, scroll: 0});
  assert.deepEqual(bodyStep({pull: 0, height: 550, scroll: 0}, -150, range), {pull: 0, height: 600, scroll: 100});
  assert.deepEqual(bodyStep({pull: 0, height: 600, scroll: 250}, -150, range), {pull: 0, height: 600, scroll: 300});   // 목록 끝
});

test('아래로 당기면 목록이 맨 위까지 온 뒤 이어서 시트가 작아진다', () => {
  assert.deepEqual(bodyStep({pull: 0, height: 600, scroll: 100}, 60, range), {pull: 0, height: 600, scroll: 40});
  assert.deepEqual(bodyStep({pull: 0, height: 600, scroll: 40}, 90, range), {pull: 0, height: 550, scroll: 0});
});

test('닫기로 밀리는 것은 낮은 높이에서 시작한 끌기만 — 높은 데서 내려온 끌기는 낮은 높이에서 멈춘다', () => {
  assert.deepEqual(bodyStep({pull: 0, height: 400, scroll: 0}, 80, range), {pull: 80, height: 400, scroll: 0});
  assert.deepEqual(bodyStep({pull: 0, height: 500, scroll: 0}, 300, {...range, canPull: false}), {pull: 0, height: 400, scroll: 0});
  assert.deepEqual(bodyStep({pull: 80, height: 400, scroll: 0}, -100, range), {pull: 0, height: 420, scroll: 0});   // 밀던 것을 되돌린 뒤 커진다
});

test('늘릴 것도 스크롤할 것도 없으면 위로 밀어도 그대로', () => {
  assert.deepEqual(bodyStep({pull: 0, height: 300, scroll: 0}, -200, {low: 300, high: 300, scrollMax: 0, canPull: true}), {pull: 0, height: 300, scroll: 0});
});

test('놓을 때 빠르기는 마지막 0.1초로 — 멈췄다 놓으면 튕긴 것이 아니다', () => {
  const spots = [{y: 500, t: 0}, {y: 480, t: 900}, {y: 400, t: 1000}];
  assert.equal(flickSpeed(spots, 1010), -.8);
  assert.equal(flickSpeed(spots, 1200), 0);
  assert.equal(flickSpeed([{y: 5, t: 1}], 2), 0);
  assert.equal(flickSpeed([], 2), 0);
});

test('끈 쪽과 놓는 순간의 쪽이 다르면 튕긴 것이 아니다', () => {
  assert.equal(speedAlong(-100, -.8), .8);
  assert.equal(speedAlong(-100, .8), 0);
  assert.equal(speedAlong(0, .8), 0);
});
