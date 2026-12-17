// 타고 가기(web/ui/ride_along.mts) — 앱이 알린 도착(rideArrived → arrive · 2026-12-04 사용자 선택 B):
// 잠금 화면 Live Activity 가 서버에서 「슝 도착!」으로 끝났으면 앱으로 돌아왔을 때 지금 단계 · 위치 · 시각과 상관없이 평소 도착과 같은 길로 넘긴다.
// 타고 가기가 없거나 이미 도착이면 아무것도 안 한다(같은 도착에 두 번 올 수 있다)
import test from 'node:test';
import assert from 'node:assert/strict';

const shown = [];
globalThis.document = {addEventListener(type, listener) { if (type === 'visibilitychange') shown.push(listener); }, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const at = minutes => { const time = new Date(Date.now() + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
const setHidden = hidden => { document.hidden = hidden; for (const listener of shown) listener(); };

// 가짜 기록기: 판정 · 끝만 적는다(판정은 진짜처럼 바뀔 때만)
function fakeLog() {
  const calls = [];
  let recording = false, last = '';
  return {
    calls,
    begin() { recording = true; last = ''; }, gps() {}, answer() {},
    judge(state) { if (recording && state !== last) { last = state; calls.push(['judge', state]); } },
    end(note) { calls.push(['end', note]); recording = false; },
    async flush() {}, close() {}, setDeveloper() {},
    get developer() { return false; }, get recording() { return recording; }, get answered() { return null; },
  };
}

function ride(context) {
  shown.length = 0;
  const views = [], ends = [], legs = [], walkedAt = [], busCalls = [], log = fakeLog();
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on() {}},
    planner: {plans: []}, trainPose: () => ({dist: 0}), trainLngLat: () => ({lng: 0, lat: 0}), arrivalRank: () => 0, byId: new Map(), animFrame: [],
    drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked: leg => { walkedAt.push(leg); }, ended: arrived => { ends.push(arrived); }, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride: (...args) => { busCalls.push(['ride', ...args]); }, watch: id => { busCalls.push(['watch', id]); }},
    legState: now => legs.push(now), devLog: () => log,
  });
  context.after(() => { rideAlong.stop(); document.hidden = false; });
  return {rideAlong, views, ends, legs, walkedAt, busCalls, log};
}

// 걷기 → 지하철 → 걷기, 도착은 20분 뒤(시각으로는 아직 도착이 아니다) · 위치 없음
const plan = () => ({arrives: at(20), legs: [
  {type: 'walk', metres: 300, minutes: 4},
  {type: 'ride', line: '1호선', from: '시청', to: '남영', departs: at(5), arrives: at(15), direction: '하행', stops: 2, wait: 60, stations: [1, 2, 3], trainNo: '0097'},
  {type: 'walk', metres: 200, minutes: 3},
]});

test('첫 걷기 중에 도착을 알리면 바로 「슝 도착!」 — 연기 · rideLeg null · 기록 도착 판정 · 지나온 걷기 모두 흐리게', context => {
  context.mock.timers.enable({apis: ['setInterval', 'setTimeout']});
  const {rideAlong, views, ends, legs, walkedAt, busCalls, log} = ride(context);
  rideAlong.start(plan(), '남영역');
  assert.match(views.at(-1)?.title ?? '', /./);
  assert.notEqual(views.at(-1)?.title, '슝 도착!', '출발은 걷기');
  assert.deepEqual(legs.at(-1), {leg: 0, step: 'walk', trainNo: null, alightAt: null});
  busCalls.length = 0;
  assert.equal(rideAlong.arrive(), true);
  assert.equal(views.at(-1)?.title, '슝 도착!');
  assert.equal(views.at(-1)?.arrival?.to, '남영역', '보이는 중이면 도착 연기를 바로 붙인다');
  assert.equal(legs.at(-1), null, '앱에는 rideLeg null(도착)');
  assert.deepEqual(log.calls.slice(-2), [['judge', 'done'], ['end', '도착']]);
  assert.ok(walkedAt.includes(2), '마지막 걷기까지 흐리게');
  assert.deepEqual(busCalls.slice(0, 2), [['ride', null, null, false], ['watch', null]]);
  context.mock.timers.tick(15000);
  assert.deepEqual(ends, [true], '평소 도착처럼 15초 뒤 「도착」으로 닫는다');
});

test('두 번 오거나 타고 가기가 없으면 아무것도 안 한다', context => {
  context.mock.timers.enable({apis: ['setInterval', 'setTimeout']});
  const {rideAlong, views, log} = ride(context);
  assert.equal(rideAlong.arrive(), false, '타고 가기 없음');
  assert.equal(views.length, 0);
  rideAlong.start(plan(), '남영역');
  assert.equal(rideAlong.arrive(), true);
  const count = views.length, calls = log.calls.length;
  assert.equal(rideAlong.arrive(), false, '이미 도착');
  assert.equal(views.length, count, '카드를 다시 그리지 않는다');
  assert.equal(log.calls.length, calls, '기록을 다시 남기지 않는다');
  rideAlong.stop();
  assert.equal(rideAlong.arrive(), false, '그만둔 뒤');
});

test('숨김 중에 알리면 평소처럼 연기 · 닫힘을 다시 보일 때로 미룬다', context => {
  context.mock.timers.enable({apis: ['setInterval', 'setTimeout']});
  const {rideAlong, views, ends} = ride(context);
  rideAlong.start(plan(), '남영역');
  setHidden(true);
  assert.equal(rideAlong.arrive(), true);
  assert.equal(views.at(-1)?.title, '슝 도착!');
  assert.equal(views.at(-1)?.arrival, undefined);
  context.mock.timers.tick(60000);
  assert.deepEqual(ends, []);
  setHidden(false);
  assert.equal(views.at(-1)?.arrival?.to, '남영역');
});
