// 시트 본문 끌기 셈(앱) — 같은 손가락 움직임에 웹(bodyStep)과 같은 높이 · 같은 밀림이 나와야 한다
import assert from 'node:assert/strict';
import test from 'node:test';
import { bodyMove, holdsList } from '../src/components/bodyMove.ts';
import { bodyStep } from '../../web/ui/sheet_grab.mts';

const low = 400, high = 600, scrollMax = 300;
const run = (moves, canPull, start = {}) => {
  let web = { pull: 0, height: low, scroll: 0, ...start }, app = { pull: web.pull, height: web.height };
  for (const dy of moves) {
    app = bodyMove(app, dy, web.scroll, { low, high, canPull });
    web = bodyStep(web, dy, { low, high, scrollMax, canPull });
    assert.deepEqual(app, { pull: web.pull, height: web.height });
    if (web.scroll > 0 && dy < 0) assert.equal(holdsList(app, high), false);   // 웹이 목록을 올린 장면이면 앱도 목록을 풀어 준다
  }
  return { ...app, scroll: web.scroll };
};

test('위로: 시트가 먼저 커지고 다 커진 뒤에야 목록 차례', () => {
  assert.deepEqual(run([-150], false), { pull: 0, height: 550, scroll: 0 });
  assert.equal(holdsList({ pull: 0, height: 550 }, high), true);
  assert.deepEqual(run([-150, -80], false), { pull: 0, height: 600, scroll: 30 });
});

test('아래로: 목록이 맨 위까지 온 뒤 시트가 작아진다 · 늘린 데서 시작한 끌기는 낮은 높이에서 멈춘다', () => {
  assert.deepEqual(run([40, 40, 40], false, { height: high, scroll: 100 }), { pull: 0, height: 580, scroll: 0 });
  assert.deepEqual(run([500], false, { height: high }), { pull: 0, height: low, scroll: 0 });
});

test('낮은 높이에서 시작한 끌기만 아래로 밀리고, 되돌리면 민 것부터 되돌린다', () => {
  assert.deepEqual(run([90], true), { pull: 90, height: low, scroll: 0 });
  assert.equal(holdsList({ pull: 90, height: low }, low), true);
  assert.deepEqual(run([90, -130], true), { pull: 0, height: 440, scroll: 0 });
});

test('늘릴 것이 없는 시트는 목록을 붙잡지 않는다', () => {
  assert.equal(holdsList({ pull: 0, height: low }, low), false);
});
