// 잠금 중 판정(계획서 plans/feature/20261208-슝-잠금-중에도-아직-이-자리-알리기.md · 2026-12-08 사용자 결정 r-20261208-210737-1c58):
// 앱은 걷기 → 기다리기 · 탈 역 근처인지만 정해 붙들기(hold)를 고르고, 타기 · 내림은 서버에 맡긴다. 판정 규칙은 웹 lib 함수가 정하니 여기선 가짜로 두고 잇는 길만 본다.
// 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIX_FRESH_MS, HOLD_FIX_MAX_MS, boardingStationOf, createLegGate, judgeLocked, sendLocked, walkPath } from '../src/map/rideLockJudge.ts';
import { waitStillHere, walkStepJudge } from '../../web/lib/ride-along.mts';

const WALK = { type: 'walk', seconds: 300, metres: 400, path: [[127.0, 37.6], [127.01, 37.61]] };
const RIDE = { type: 'ride', line: '7호선', stations: [2726, 2727] };
const LEGS = [WALK, RIDE];
const NOW = 1_000_000;
const MUKGOL = { station: [127.08, 37.61], exits: [[127.081, 37.611]] };
const boardingOf = (stationId) => (stationId === 2726 ? MUKGOL : null);

// 부른 인자를 남기는 가짜 판정
function judges({ walk = { advance: false, nearSince: 0 }, still = true } = {}) {
  const calls = { walk: [], wait: [] };
  return {
    calls,
    walkStepJudge: (input) => { calls.walk.push(input); return walk; },
    waitStillHere: (...args) => { calls.wait.push(args); return still; },
  };
}

test('길 · 탈 역 꺼내기: 좌표 둘 이상인 걷기 길 · 다음 지하철 구간의 첫 역', () => {
  assert.equal(walkPath(WALK).length, 2);
  assert.deepEqual(walkPath({ type: 'walk', path: [[1, 2]] }), []);
  assert.deepEqual(walkPath(RIDE), []);
  assert.equal(boardingStationOf(RIDE), 2726);
  assert.equal(boardingStationOf(WALK), null);
  assert.equal(boardingStationOf({ type: 'bus', stations: [1] }), null);
});

test('걷는 중: 새 위치 · 길 · 탈 역 자리를 넘기고 · 안 넘기면 그 자리를 붙든다', () => {
  const fake = judges({ walk: { advance: false, nearSince: NOW - 2000 } });
  const last = { spot: [127.005, 37.605], t: NOW - 1000, accuracy: 8 };
  const outcome = judgeLocked(LEGS, { leg: 0, step: 'walk', trainNo: null }, 0, last, NOW, boardingOf, fake);
  assert.deepEqual(outcome, { place: { leg: 0, step: 'walk', trainNo: null }, hold: true, nearSince: NOW - 2000 });
  const [input] = fake.calls.walk;
  assert.deepEqual(input.spot, last.spot);
  assert.deepEqual(input.last, { spot: last.spot, t: last.t });
  assert.equal(input.hasNext, true);
  assert.equal(input.boarding, MUKGOL);
  assert.equal(input.nowMs, NOW);
});

test('걷는 중 위치가 오래되면 지금 위치 없이(지하 끊김 판정은 lib 가 마지막 위치로) · 서 있어도 붙든다', () => {
  const fake = judges();
  const last = { spot: [127.005, 37.605], t: NOW - FIX_FRESH_MS - 1, accuracy: 8 };
  const outcome = judgeLocked(LEGS, { leg: 0, step: 'walk', trainNo: null }, 0, last, NOW, boardingOf, fake);
  assert.equal(fake.calls.walk[0].spot, null);
  assert.deepEqual(fake.calls.walk[0].last, { spot: last.spot, t: last.t });
  assert.equal(outcome.hold, true);
});

test('걷기가 끝나면 다음 지하철 구간의 기다리기로 넘기고 붙든다 · 목적지 앞이면 풀어 서버에 맡긴다', () => {
  const last = { spot: [127.01, 37.61], t: NOW, accuracy: 8 };
  const advance = { advance: true, why: 'near', leftM: 0, atMs: NOW };
  const moved = judgeLocked(LEGS, { leg: 0, step: 'walk', trainNo: null }, NOW - 6000, last, NOW, boardingOf, judges({ walk: advance }));
  assert.deepEqual(moved, { place: { leg: 1, step: 'wait', trainNo: null }, hold: true, nearSince: 0 });
  const end = judgeLocked([RIDE, WALK], { leg: 1, step: 'walk', trainNo: null }, 0, last, NOW, boardingOf, judges({ walk: advance }));
  assert.deepEqual(end, { place: { leg: 1, step: 'walk', trainNo: null }, hold: false, nearSince: 0, arrived: true }, '목적지 앞 — 잠금 중 위치 받기를 그만두라고 알린다');
});

test('기다리는 중: 앞 걷기 길 끝 · 탈 역 · 정확도로 묻고 · 근처면 붙들고 멀면 푼다', () => {
  const last = { spot: [127.01, 37.61], t: NOW, accuracy: 12 };
  const near = judges({ still: true });
  assert.equal(judgeLocked(LEGS, { leg: 1, step: 'wait', trainNo: null }, 0, last, NOW, boardingOf, near).hold, true);
  assert.deepEqual(near.calls.wait[0], [last.spot, [127.01, 37.61], MUKGOL, 12]);
  const far = judges({ still: false });
  assert.deepEqual(judgeLocked(LEGS, { leg: 1, step: 'wait', trainNo: '7호선:1234' }, 0, last, NOW, boardingOf, far), { place: { leg: 1, step: 'wait', trainNo: '7호선:1234' }, hold: false, nearSince: 0 });
});

test('타는 중 · 위치나 앞 걷기 길을 모르면 정하지 않는다(서버에 맡긴다 · 탐 판정은 만들지 않는다)', () => {
  const last = { spot: [127.01, 37.61], t: NOW, accuracy: 8 };
  const fake = judges();
  assert.equal(judgeLocked(LEGS, { leg: 1, step: 'ride', trainNo: '7호선:1234' }, 0, last, NOW, boardingOf, fake), null);
  assert.equal(judgeLocked(LEGS, { leg: 1, step: 'wait', trainNo: null }, 0, null, NOW, boardingOf, fake), null);
  assert.equal(judgeLocked([RIDE, RIDE], { leg: 1, step: 'wait', trainNo: null }, 0, last, NOW, boardingOf, fake), null);
  assert.equal(fake.calls.walk.length + fake.calls.wait.length, 0);
});

test('마지막 위치를 받은 지 2분이 넘으면 붙들지 않는다 — 걷기 · 기다리기 모두 · 위치가 한 번도 없어도(2026-12-08 사용자 결정 R1)', () => {
  const walk = { leg: 0, step: 'walk', trainNo: null };
  const wait = { leg: 1, step: 'wait', trainNo: null };
  const at = (age) => ({ spot: [127.01, 37.61], t: NOW - age, accuracy: 8 });
  assert.equal(judgeLocked(LEGS, walk, 0, at(HOLD_FIX_MAX_MS), NOW, boardingOf, judges()).hold, true, '걷기: 2분 직전(딱 2분)까지는 붙든다');
  assert.equal(judgeLocked(LEGS, walk, 0, at(HOLD_FIX_MAX_MS + 1), NOW, boardingOf, judges()).hold, false, '걷기: 2분이 넘으면 놓는다');
  assert.equal(judgeLocked(LEGS, wait, 0, at(HOLD_FIX_MAX_MS), NOW, boardingOf, judges({ still: true })).hold, true, '기다리기: 2분 직전');
  assert.equal(judgeLocked(LEGS, wait, 0, at(HOLD_FIX_MAX_MS + 1), NOW, boardingOf, judges({ still: true })).hold, false, '기다리기: 근처라도 2분이 넘으면 놓는다');
  const advance = { advance: true, why: 'gone', leftM: 0, atMs: NOW };
  const moved = judgeLocked(LEGS, walk, 0, at(HOLD_FIX_MAX_MS + 1), NOW, boardingOf, judges({ walk: advance }));
  assert.deepEqual(moved, { place: wait, hold: false, nearSince: 0 }, '끊긴 걷기를 기다리기로 넘겨도 위치가 오래면 붙들지 않는다');
  assert.equal(judgeLocked(LEGS, walk, 0, null, NOW, boardingOf, judges()).hold, false, '걷기: 위치가 한 번도 없으면 붙들지 않는다');
  assert.equal(judgeLocked(LEGS, wait, 0, null, NOW, boardingOf, judges()), null, '기다리기: 위치가 없으면 정하지 않아 놓는다');
});

// 내보내기: 부른 차례를 남기는 가짜(잠금 화면 · 공유 자리 · 공유 붙들기)
function sink() {
  const calls = [];
  return { calls, activity: (now, hold) => calls.push(['activity', now, hold]), shareLeg: (now) => calls.push(['leg', now]), shareHolding: (on) => calls.push(['holding', on]) };
}

test('판정 결과를 잠금 화면 · 공유에 그대로 — 공유는 자리를 먼저 넘기고 붙들기를 그다음에', () => {
  const out = sink();
  const wait = { leg: 1, step: 'wait', trainNo: null };
  sendLocked({ place: wait, hold: true, nearSince: 0 }, { leg: 0, step: 'walk', trainNo: null }, out);
  assert.deepEqual(out.calls, [['activity', wait, true], ['leg', wait], ['holding', true]]);
});

test('판정할 것이 없으면(타는 중 · 모름 · 판정 함수 없음) 풀어서 서버에 맡긴다 — 자리를 모르면 잠금 화면은 건드리지 않는다', () => {
  const riding = { leg: 1, step: 'ride', trainNo: '7호선:1234' };
  const out = sink();
  sendLocked(null, riding, out);
  assert.deepEqual(out.calls, [['activity', riding, false], ['holding', false]]);
  const none = sink();
  sendLocked(null, null, none);
  assert.deepEqual(none.calls, [['holding', false]]);
});

// 실제 웹 lib 판정(#305)으로 잇기 — 앱 rideLock 이 넘기는 그대로. 걷기 길 끝 = 먹골 출구, 탈 역 = 먹골
test('실제 lib 판정: 길 가운데선 붙들고 · 탈 역 출구에 5초 머물면 기다리기로 넘겨 붙들고 · 기다리다 멀어지면 푼다', () => {
  const real = { walkStepJudge, waitStillHere };
  const path = [[127.07, 37.60], MUKGOL.exits[0]];
  const legs = [{ ...WALK, path }, RIDE];
  const walk = { leg: 0, step: 'walk', trainNo: null };
  const middle = judgeLocked(legs, walk, 0, { spot: [127.075, 37.605], t: NOW, accuracy: 8 }, NOW, boardingOf, real);
  assert.deepEqual(middle, { place: walk, hold: true, nearSince: 0 });
  const atExit = { spot: MUKGOL.exits[0], t: NOW, accuracy: 8 };
  const first = judgeLocked(legs, walk, 0, atExit, NOW, boardingOf, real);
  assert.deepEqual(first, { place: walk, hold: true, nearSince: NOW });
  const later = judgeLocked(legs, walk, NOW, { ...atExit, t: NOW + 5000 }, NOW + 5000, boardingOf, real);
  assert.deepEqual(later, { place: { leg: 1, step: 'wait', trainNo: null }, hold: true, nearSince: 0 });
  const wait = { leg: 1, step: 'wait', trainNo: null };
  assert.equal(judgeLocked(legs, wait, 0, atExit, NOW, boardingOf, real).hold, true);
  assert.equal(judgeLocked(legs, wait, 0, { spot: [127.07, 37.60], t: NOW, accuracy: 8 }, NOW, boardingOf, real).hold, false);
});

test('웹이 보낸 지금 자리: 앞이면 바로 넘기고 · 뒤에서 온 것은 마지막 것만 모아 앞에 올 때 넘긴다(잠금 중 판정을 덮지 않게 — 2026-12-08 리뷰)', () => {
  const applied = [];
  const gate = createLegGate((now) => applied.push(now));
  const walk = { leg: 0, step: 'walk', trainNo: null };
  gate.take(walk, true);
  assert.deepEqual(applied, [walk]);
  gate.take({ leg: 1, step: 'wait', trainNo: null }, false);
  gate.take({ leg: 1, step: 'ride', trainNo: '7001' }, false);
  assert.equal(applied.length, 1, '뒤에서는 넘기지 않는다');
  gate.front();
  assert.deepEqual(applied.at(-1), { leg: 1, step: 'ride', trainNo: '7001' }, '앞에 오면 마지막 것만');
  gate.front();
  assert.equal(applied.length, 2, '한 번만');
  gate.take(null, false);
  gate.take(walk, true);
  gate.front();
  assert.deepEqual(applied.slice(2), [walk], '앞에서 새로 오면 모아 둔 옛것은 버린다');
});
