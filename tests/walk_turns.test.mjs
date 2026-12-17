// 걷는 구간의 회전 안내(web/lib/walk_turns) · 폰 방향 셈(web/lib/heading)
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTurn, turnList, walkTurns } from '../web/lib/walk_turns.mts';
import { freshWalk, spliceWalk } from '../web/lib/ride-along.mts';
import { routeSteps } from '../web/lib/journey-ui.mts';
import { createHeadingUp } from '../web/ui/heading_up.mts';
import { createHeadingFeed, createHeadingGate, headingYaw, readOrientation, turnDeg, DECLINATION } from '../web/lib/heading.mts';

// 북쪽으로 100m → 오른쪽(동쪽)으로 50m → 왼쪽(북쪽)으로 30m
const M = 1 / 111320, E = M / Math.cos(37.56 * Math.PI / 180), at = (east, north) => [126.98 + east * E, 37.56 + north * M];
const leg = { path: [at(0, 0), at(0, 60), at(0, 100), at(50, 100), at(50, 130)], turns: [{ at: 2, dir: 'right', metres: 100, name: '명동8나길' }, { at: 3, dir: 'left', metres: 50, name: '' }] };

test('회전 칸: 없으면 모름(null) · 빈 목록은 꺾는 곳 없음 · 모르는 방향이 섞이면 모름', () => {
  assert.equal(walkTurns({}), null);
  assert.deepEqual(walkTurns({ turns: [] }), []);
  assert.equal(walkTurns({ turns: [leg.turns[0], { at: 3, dir: 'roundabout', metres: 5, name: '' }] }), null);
  assert.deepEqual(turnList({}), []);
});
test('출발 전 목록: 거리 · 길 이름 · 방향 · 이름 없는 길', () => {
  assert.deepEqual(turnList(leg).map(turn => [turn.dir, turn.text]), [['right', '100m 앞 명동8나길에서 우회전'], ['left', '50m 앞에서 좌회전']]);
  assert.equal(turnList({ turns: [{ at: 1, dir: 'right', metres: 7, name: '' }] })[0].text, '7m 앞에서 우회전');   // 「곧」은 걷는 동안의 말
});
test('걷는 동안: 남은 거리가 줄고 · 꺾은 뒤 다음 회전으로 · 다 꺾으면 없음', () => {
  assert.equal(nextTurn(leg, 0).text, '100m 앞 명동8나길에서 우회전');
  assert.equal(nextTurn(leg, 62).text, '40m 앞 명동8나길에서 우회전');
  assert.equal(nextTurn(leg, 95).text, '곧 명동8나길에서 우회전');
  assert.equal(nextTurn(leg, 103).text, '곧 명동8나길에서 우회전');   // 모퉁이에서 위치가 조금 튀어도 그대로
  assert.equal(nextTurn(leg, 110).text, '40m 앞에서 좌회전');
  assert.equal(nextTurn(leg, 160), null);
  assert.equal(nextTurn({ path: leg.path }, 0), null);
});
test('방향 이벤트: iPhone · 안드로이드(눕힘 · 세움) · 화면 돌림 · 북쪽을 모르는 값', () => {
  const near = (value, want) => assert.ok(Math.abs(turnDeg(value, want)) < 0.01, `${value} ≠ ${want}`);
  near(readOrientation({ webkitCompassHeading: 90, webkitCompassAccuracy: 10 }).heading, 90 + DECLINATION);
  assert.equal(readOrientation({ webkitCompassHeading: 90, webkitCompassAccuracy: -1 }), null);
  for (const beta of [0, 45, 89]) near(readOrientation({ absolute: true, alpha: 270, beta, gamma: 0 }).heading, 90 + DECLINATION);
  near(readOrientation({ absolute: true, alpha: 0, beta: 0, gamma: 0 }, 90).heading, 90 + DECLINATION);
  assert.equal(readOrientation({ absolute: false, alpha: 10, beta: 0, gamma: 0 }), null);
  assert.equal(readOrientation({ absolute: true, alpha: null, beta: null, gamma: null }), null);
});
test('묶기: 조금 돈 것 · 너무 잦은 것 · 못 믿는 값은 새 방향이 아니다(360° 넘김 포함)', () => {
  let time = 1000;
  const gate = createHeadingGate({ now: () => time }), push = (heading, accuracy = 10) => gate.push({ heading, accuracy })?.heading ?? null;
  assert.equal(push(358), 358);
  time += 500; assert.equal(push(1), null);
  time += 500; assert.equal(push(4), 4);
  time += 100; assert.equal(push(90), null);
  time += 100; assert.equal(push(90), 90);
  time += 500; assert.equal(push(200, 80), null);
  time += 500; assert.equal(push(90, 40), 90);   // 흐려졌다
});
test('방위 → 캐릭터 각: 북 · 동', () => {
  assert.ok(Math.abs(headingYaw(0) + Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(headingYaw(90)) < 1e-9);
});
test('다시 찾은 길: 새 회전을 싣고 · 새 답에 회전이 없으면 옛 회전도 버린다', () => {
  const answer = extra => ({ ok: true, leg: { type: 'walk', seconds: 60, metres: 80, exit: '', label: '', path: [at(0, 0), at(0, 80)], ...extra } });
  const plan = { arrives: '09:10', minutes: 5, walkMinutes: 2, legs: [{ type: 'walk', seconds: 120, metres: 180, exit: '', ...leg }] };
  const again = extra => spliceWalk(plan, 0, freshWalk(answer(extra)), { to: [126.98, 37.56] }, new Date(2026, 11, 18, 9, 0)).legs[0];
  assert.deepEqual(again({ turns: [] }).turns, []);
  assert.equal('turns' in again({}), false);
});
test('경로 단계 목록: 길찾기(시각 있음)만 회전을 싣고 · 꺾는 곳이 없으면 칸도 없다', () => {
  const walk = { type: 'walk', seconds: 120, metres: 180, ...leg }, ends = { from: '가', to: '나' }, times = { start: '09:00', end: '09:02' };
  assert.equal(routeSteps([walk], ends, {}, times)[1].turns.length, 2);
  assert.equal('turns' in routeSteps([walk], ends, {})[1], false);
  assert.equal('turns' in routeSteps([{ ...walk, turns: [] }], ends, {}, times)[1], false);
});
test('방향 받기: 못 믿는 값은 1초 이어져야 지운다 · 다시 믿을 만하면 바로 알린다', () => {
  let time = 1000; const seen = [], feed = createHeadingFeed(reading => seen.push(reading?.heading ?? null), { now: () => time });
  feed.push(null); assert.deepEqual(seen, []);
  feed.push({ heading: 10, accuracy: 10 });
  time += 500; feed.push({ heading: 90, accuracy: 80 }); assert.deepEqual(seen, [10]);
  time += 600; feed.push(null); feed.push(null); assert.deepEqual(seen, [10, null]);
  time += 10; feed.push({ heading: 12, accuracy: null }); assert.deepEqual(seen, [10, null, 12]);
});
test('지도 돌리기: 조금 돈 것은 무시 · 내 위치 둘레로 · 손으로 움직이거나 내 위치가 화면 밖이면 꺼진다', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const moves = [], hands = {}, states = []; let bearing = 0, point = { x: 50, y: 50 }, moving = false, spot = [127, 37.5];
  const map = { getBearing: () => bearing, getZoom: () => 14, isMoving: () => moving, project: () => point, getContainer: () => ({ clientWidth: 100, clientHeight: 100 }), easeTo: (options, data) => { bearing = options.bearing; moves.push([options, data]); }, on: (type, listener) => { hands[type] = listener; } };
  const up = createHeadingUp({ map, here: () => spot, paused: () => false, changed: on => states.push(on) });
  up.set(true); assert.equal(up.on, false);   // 방향을 모르면 안 켜진다
  up.push(350); up.set(true); assert.deepEqual([up.on, moves[0][0].zoom, moves[0][1]], [true, 16, { geolocateSource: true }]);
  up.push(355); context.mock.timers.tick(500); assert.equal(moves.length, 1);
  up.push(20); assert.deepEqual([moves.length, moves[1][0].around], [2, spot]);
  up.push(60); assert.equal(moves.length, 2); context.mock.timers.tick(500); assert.equal(bearing, 60);   // 0.5초에 한 번 · 마지막 방향은 놓치지 않는다
  context.mock.timers.tick(500); moving = true; up.push(100); assert.equal(bearing, 60); moving = false; context.mock.timers.tick(500); assert.equal(bearing, 100);   // 다른 이동을 끊지 않는다
  hands.dragstart({}); assert.equal(up.on, true); hands.dragstart({ originalEvent: {} }); assert.equal(up.on, false);
  up.set(true); point = { x: 500, y: 50 }; context.mock.timers.tick(500); up.push(200); assert.equal(up.on, false);
  point = { x: 50, y: 50 }; up.set(true); up.set(false, { north: true }); assert.equal(bearing, 0);
  assert.deepEqual(states, [true, false, true, false, true, false]);
});
