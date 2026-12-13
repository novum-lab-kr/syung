// 타고 가기(web/ui/ride_along.mts) — 화면이 숨겨진 동안 목적지에 도착하면 도착 연기 · 닫힘 시간을 다시 보일 때로 미룬다
// (30초 뒤 돌아오면 15초 닫힘이 이미 지나 연기를 못 보던 것 — 2026-12-03 사용자 「돌아오면 다시 틀기」). 보이는 중 도착은 그대로
import test from 'node:test';
import assert from 'node:assert/strict';

const shown = [];
globalThis.document = {addEventListener(type, listener) { if (type === 'visibilitychange') shown.push(listener); }, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const at = minutes => { const time = new Date(Date.now() + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
const setHidden = hidden => { document.hidden = hidden; for (const listener of shown) listener(); };

function ride(context) {
  shown.length = 0;
  const views = [], ends = [];
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'OFF', trigger() {}, on() {}},   // 위치 받기 꺼짐(「위치가 없다」 — 켜진 채 첫 위치를 기다리면 시각으로 끝내지 않는다 · 2026-12-13 결정 ①)
    planner: {plans: []}, trainPose: () => ({dist: 0}), trainLngLat: () => ({lng: 0, lat: 0}), arrivalRank: () => 0, byId: new Map(), animFrame: [],
    drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked() {}, ended: arrived => { ends.push(arrived); }, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); document.hidden = false; });
  return {rideAlong, views, ends};
}

// 걷기 하나뿐 · 도착 시각이 지났고 위치가 없다 → 다음 판정에 도착
const plan = () => ({arrives: at(-1), legs: [{type: 'walk', metres: 200, minutes: 3}]});

test('숨김 중 도착: 연기 없이 기다렸다가 다시 보일 때 연기를 붙이고 그때부터 15초 뒤 닫는다', context => {
  context.mock.timers.enable({apis: ['setInterval', 'setTimeout']});
  const {rideAlong, views, ends} = ride(context);
  rideAlong.start(plan(), '아차산역');
  setHidden(true);
  context.mock.timers.tick(30000);   // 숨김 판정 주기를 넉넉히 넘긴다
  assert.equal(views.at(-1)?.title, '슝 도착!');
  assert.equal(views.at(-1)?.arrival, undefined, '숨김 중에는 연기를 틀지 않는다');
  assert.equal(views.at(-1)?.done, true, '연기를 미룬 도착 카드도 done — 앱이 도착을 안다(다리 rideCard)');
  context.mock.timers.tick(60000);
  assert.deepEqual(ends, [], '숨김 중에는 닫힘 시간을 세지 않는다');
  setHidden(false);
  assert.equal(views.at(-1)?.arrival?.to, '아차산역', '다시 보이면 연기를 붙여 그린다');
  assert.equal(views.at(-1)?.done, true);
  context.mock.timers.tick(14000);
  assert.deepEqual(ends, []);
  context.mock.timers.tick(1000);
  assert.deepEqual(ends, [true], '보인 때부터 15초 뒤 닫는다');
});

test('보이는 중 도착: 바로 연기 · 15초 뒤 닫힘(지금 동작 그대로)', context => {
  context.mock.timers.enable({apis: ['setInterval', 'setTimeout']});
  const {rideAlong, views, ends} = ride(context);
  rideAlong.start(plan(), '아차산역');
  context.mock.timers.tick(1000);
  assert.equal(views.at(-1)?.arrival?.to, '아차산역');
  context.mock.timers.tick(15000);
  assert.deepEqual(ends, [true]);
});

test('미룬 도착 중에 그만두면 다시 보여도 연기하지 않는다', context => {
  context.mock.timers.enable({apis: ['setInterval', 'setTimeout']});
  const {rideAlong, views} = ride(context);
  rideAlong.start(plan(), '아차산역');
  setHidden(true);
  context.mock.timers.tick(30000);
  rideAlong.stop();
  const count = views.length;
  setHidden(false);
  assert.equal(views.slice(count).some(view => view?.arrival), false);
});
