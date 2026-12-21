// 걷는 구간의 회전 안내(web/lib/walk_turns) · 폰 방향 셈(web/lib/heading)
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTurn, turnList, walkTurns } from '../web/lib/walk_turns.mts';
import { freshWalk, spliceWalk } from '../web/lib/ride-along.mts';
import { routeSteps } from '../web/lib/journey-ui.mts';
import { createHeadingUp } from '../web/ui/heading_up.mts';
import { compassPoint, createHeadingFeed, createHeadingGate, headingYaw, readOrientation, steadyCompassPoint, turnDeg, DECLINATION } from '../web/lib/heading.mts';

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
  time += 500; assert.equal(push(358.5), null);   // 1° 안
  time += 500; assert.equal(push(1), 1);   // 360° 넘어 3°
  time += 20; assert.equal(push(90), null);   // 33 ms 안
  time += 20; assert.equal(push(90), 90);
  time += 500; assert.equal(push(200, 80), null);
  time += 500; assert.equal(push(90, 40), 90);   // 흐려졌다
});
test('기울기(7단계): 방향 이벤트 beta 가 pitch(앞으로 숙임은 0) · 기울기만 1° 넘게 바뀌어도 새 값', () => {
  const close = (value, want) => assert.ok(Math.abs(value - want) < 0.01, `${value} ≠ ${want}`);
  close(readOrientation({ webkitCompassHeading: 90, webkitCompassAccuracy: 10, beta: 60 }).pitch, 60);
  assert.equal(readOrientation({ absolute: true, alpha: 270, beta: -20, gamma: 0 }).pitch, 0);
  assert.equal(readOrientation({ webkitCompassHeading: 90, webkitCompassAccuracy: 10 }).pitch, null);
  close(readOrientation({ absolute: true, alpha: 0, beta: 120, gamma: 0 }).pitch, 120);   // 뒤로 젖힘
  close(readOrientation({ absolute: true, alpha: 0, beta: 0, gamma: -60 }, 90).pitch, 60);   // 가로(왼쪽으로 돌림) — gamma 쪽이 기울기
  close(readOrientation({ absolute: true, alpha: 0, beta: 0, gamma: 60 }, 270).pitch, 60);
  close(readOrientation({ absolute: true, alpha: 0, beta: 50, gamma: 0 }, 90).pitch, 0);   // 가로로 든 폰의 beta 는 기울기가 아니다
  let time = 1000;
  const gate = createHeadingGate({ now: () => time }), push = pitch => { const next = gate.push({ heading: 90, accuracy: 10, pitch }); return next ? next.pitch : 'none'; };
  assert.equal(push(30), 30);
  time += 500; assert.equal(push(30.5), 'none');   // 1° 안
  time += 500; assert.equal(push(32), 32);
  time += 20; assert.equal(push(50), 'none');   // 33 ms 안
  time += 500; assert.equal(push(null), null);   // 기울기를 모르게 됐다
});
test('방위 글자: 경계 근처 떨림에는 보이던 글자를 지킨다', () => {
  assert.equal(steadyCompassPoint(23, null), '북동');
  assert.equal(steadyCompassPoint(21, '북동'), '북동');   // 북 쪽으로 넘었지만 머뭇 안
  assert.equal(steadyCompassPoint(17, '북동'), '북');   // 머뭇(5°)을 넘었다
  assert.equal(steadyCompassPoint(340, '북'), '북');
  assert.equal(steadyCompassPoint(330, '북'), '북서');   // 360° 넘김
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
// 프레임을 손으로 넘긴다: frames(n) 은 n 프레임(16ms 씩) 돌리고 남은 부탁 수를 돌려준다(0 = 다 닿아 쉰다 — 발열)
function frameClock() {
  let queue = [], time = 0;
  return { frame: run => { queue.push(run); }, frames(count = 1) { for (let index = 0; index < count && queue.length; index++) { const runs = queue; queue = []; time += 16; for (const run of runs) run(time); } return queue.length; } };
}
test('지도 돌리기: 프레임마다 조금씩 쫓고 닿으면 쉰다 · 내 위치 둘레로 · 다른 이동은 기다린다 · 손으로 움직이거나 내 위치가 화면 밖이면 꺼진다', () => {
  const moves = [], hands = {}, states = [], clock = frameClock(); let bearing = 0, point = { x: 50, y: 50 }, moving = false, spot = [127, 37.5];
  const map = { getBearing: () => bearing, getZoom: () => 14, isMoving: () => moving, project: () => point, getContainer: () => ({ clientWidth: 100, clientHeight: 100 }), easeTo: (options, data) => { if (options.bearing !== undefined) bearing = options.bearing; moves.push([options, data]); }, on: (type, listener) => { hands[type] = listener; } };
  const up = createHeadingUp({ map, here: () => spot, paused: () => false, changed: on => states.push(on), frame: clock.frame });
  up.set(true); assert.equal(up.on, false);   // 방향을 모르면 안 켜진다
  up.push(350); up.set(true); assert.deepEqual([up.on, moves[0][0].zoom, moves[0][1]], [true, 16, { geolocateSource: true }]);
  bearing = 340; clock.frames(1); assert.ok(bearing > 340 && bearing < 350, String(bearing));   // 한 번에 툭이 아니라 조금씩
  assert.deepEqual([moves.at(-1)[0].around, moves.at(-1)[0].duration, moves.at(-1)[1]], [spot, 0, { geolocateSource: true, headingFrame: true }]);
  assert.equal(clock.frames(100), 0); assert.equal(bearing, 350);   // 닿으면 프레임을 멈춘다
  up.push(351.5); up.push(348.5); up.push(351.9); assert.equal(clock.frames(100), 0); assert.equal(bearing, 350);   // 손 떨림(HOLD_DEG 안)에는 쉰다
  up.push(20); clock.frames(1); assert.ok(bearing > 350 || bearing < 20, String(bearing));   // 북쪽을 지나 짧은 쪽으로
  clock.frames(100); assert.equal(bearing, 18);   // 센서보다 HOLD_DEG 덜 가서 쉰다
  moving = true; up.push(100); const count = moves.length; clock.frames(10); assert.deepEqual([bearing, moves.length], [18, count]);   // 다른 이동을 끊지 않는다
  moving = false; clock.frames(100); assert.equal(bearing, 98);
  up.set(false); up.push(200); assert.equal(clock.frames(100), 0); assert.equal(bearing, 98);   // 끄면 안 돈다
  up.set(true); hands.dragstart({}); assert.equal(up.on, true); hands.dragstart({ originalEvent: {} }); assert.equal(up.on, false);
  up.set(true); clock.frames(100); point = { x: 500, y: 50 }; up.push(150); clock.frames(1); assert.equal(up.on, false);
  point = { x: 50, y: 50 }; up.set(true); up.set(false, { north: true }); assert.equal(bearing, 0);
  assert.deepEqual(states, [true, false, true, false, true, false, true, false]);
});
test('내 위치 따라가기: 지도 가운데를 슝이 그려진 자리에 붙인다 · 서 있을 때 GPS 흔들림은 무시 · 따라가지 않으면 안 옮긴다', () => {
  const moves = [], clock = frameClock(); let center = { lng: 127, lat: 37.5 }, spot = null;
  const map = { getBearing: () => 0, getZoom: () => 16, isMoving: () => false, getCenter: () => center, project: () => ({ x: 50, y: 50 }), getContainer: () => ({ clientWidth: 100, clientHeight: 100 }), easeTo: (options, data) => { if (options.center) center = { lng: options.center[0], lat: options.center[1] }; moves.push([options, data]); }, on() {} };
  const up = createHeadingUp({ map, here: () => [127, 37.5], paused: () => false, changed() {}, follow: () => spot, frame: clock.frame });
  up.wake(); assert.equal(clock.frames(5), 0); assert.equal(moves.length, 0);   // 따라가지 않는다
  spot = { at: [127.00001, 37.5], walking: false }; up.wake(); clock.frames(5); assert.equal(moves.length, 0);   // 약 0.9 m — 서 있으면 흔들림
  spot = { at: [127.0001, 37.5], walking: false }; up.wake(); clock.frames(1);   // 약 9 m — 따라간다 · 한 번에 옮기지 않고 미끄러진다
  assert.ok(center.lng > 127 && center.lng < 127.00005, String(center.lng)); assert.deepEqual([moves[0][0].duration, moves[0][1]], [0, { geolocateSource: true, headingFrame: true }]);
  assert.equal(clock.frames(200), 0); assert.equal(center.lng, 127.0001);   // 닿으면 쉰다
  spot = { at: [127.00011, 37.5], walking: true }; up.wake(); clock.frames(1); assert.ok(center.lng > 127.0001, String(center.lng));   // 걷는 동안은 1 m 도 따라간다
  spot = { at: [127.00011, 37.50001], walking: false }; clock.frames(200); assert.deepEqual([center.lng, center.lat], [127.00011, 37.50001]);   // 따라가기 시작한 것은 끝까지(멈춘 뒤 흔들림만 무시)
  assert.equal(clock.frames(5), 0);
});
test('8방위(지도 돌리기 단추 글자): 45° 씩 · 경계는 가까운 쪽 · 360° 넘김', () => {
  assert.deepEqual([0, 22, 23, 90, 180, 225, 315, 338, 359, -10, 370].map(compassPoint), ['북', '북', '북동', '동', '남', '남서', '북서', '북', '북', '북', '북']);
});
