// 누른 출발 전 알림을 여는 때(src/account/alert/openTicket.ts). 화면(app/index.tsx)이 resuming 을 들고 부르는 모양을 흉내 낸다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { openWhenKnown, RESUME_WAIT_MS } from '../src/account/alert/openTicket.ts';

function screen(resuming) {
  const opened = [];
  const state = { resuming };
  const press = ticketId => openWhenKnown({ resuming: state.resuming, stopWaiting: () => { state.resuming = false; }, open: () => opened.push(ticketId) });
  return { opened, press };
}

test('이어 가기가 카드 없이 실패하면 첫 누름만 기다리고 다음 누름은 바로 연다', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const { opened, press } = screen(true);
  press(1);
  context.mock.timers.tick(RESUME_WAIT_MS - 1);
  assert.deepEqual(opened, []);
  context.mock.timers.tick(1);
  assert.deepEqual(opened, [1]);
  press(2);
  context.mock.timers.tick(1);
  assert.deepEqual(opened, [1, 2]);
});

test('이어 가는 타고 가기가 없으면 바로 열고, 그만두면 열지 않는다', (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const { opened, press } = screen(false);
  press(1);
  context.mock.timers.tick(1);
  press(2)();
  context.mock.timers.tick(RESUME_WAIT_MS);
  assert.deepEqual(opened, [1]);
});
