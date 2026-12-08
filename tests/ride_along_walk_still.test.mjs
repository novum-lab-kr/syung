// 타고 가기(web/ui/ride_along.mts) — 걷기 중 가만히 서 있으면 「승강장 도착」으로 넘어갔다(2026-12-08 운영 · 7호선 먹골 · 사용자 「걷지도 않고 가만히 있는데 역에 도착했대」).
//  서버 타고 가기 기록: 역에서 약 590 m 떨어진 자리에서 움직이지 않음 · 위치는 1~4분에 한 번만 옴(브라우저는 움직이지 않으면 새 위치를 잘 안 준다)
//  · 마지막 위치 65초 뒤 걷기 → 기다리기. 위치가 30초 넘게 안 오면 위치 없음으로 보고 계획 시각(탈 시각 − 기다림)으로 걷기를 끝냈다
import test from 'node:test';
import assert from 'node:assert/strict';

const listeners = [];
globalThis.document = {hidden: false, addEventListener: (type, listener) => { if (type === 'visibilitychange') listeners.push(listener); },
  createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const setHidden = hidden => { document.hidden = hidden; for (const listener of listeners) listener(); };
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
// 먹골역 · 걷기 출발점(역에서 북동쪽 약 600 m)
const STATION = [127.077744, 37.610732], START = [127.0818, 37.6150];

function setup(context) {
  let onFix = null;
  // 계획 시각 비교는 new Date() 라 Date 도 같이 흘린다(Date.now 만 바꾸면 시각 판정이 실제 시계로 돈다)
  context.mock.timers.enable({apis: ['setInterval', 'Date'], now: Date.now()});
  const realFetch = globalThis.fetch, views = [];
  globalThis.fetch = async () => ({json: async () => ({arrivals: []})});
  const geolocate = {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }};
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 195, y: 300}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate, planner: {plans: []}, trainPose: () => ({dist: 0}), trainLngLat: () => ({lng: 0, lat: 0}), arrivalRank: () => 0,
    byId: new Map([[1, {lat: STATION[1], lon: STATION[0], name: '먹골'}], [2, {lat: 37.602632, lon: 127.079293, name: '중화'}]]),
    animFrame: [], drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); globalThis.fetch = realFetch; document.hidden = false; });
  // 시각 hh:mm(분 단위 — 계획 시각은 분까지만 온다)
  const at = minutes => { const time = new Date(Date.now() + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
  // 걷기 600 m(8분) → 먹골에서 7호선 · 탈 시각은 지금부터 2분 뒤(기다림 1분 — 1분 뒤면 계획상 승강장에 닿을 시각)
  const plan = {arrives: at(20), legs: [
    {type: 'walk', seconds: 480, metres: 600, path: [START, [127.0790, 37.6140], [127.0780, 37.6115], STATION]},
    {type: 'ride', line: '7호선', from: '먹골', to: '중화', departs: at(2), arrives: at(4), direction: '하행', stops: 1, wait: 60, stations: [1, 2], trainNo: null},
  ]};
  // 조금씩 흔든 같은 자리(같은 좌표 되풀이는 새 위치로 안 친다 — gotchas)
  let wobble = 0;
  const fix = spot => { wobble = (wobble + 1) % 2; onFix({coords: {longitude: spot[0] + wobble * 0.00002, latitude: spot[1], accuracy: 35}}); };
  const sec = async count => { for (let index = 0; index < count; index++) { context.mock.timers.tick(1000); await settle(); } };
  return {rideAlong, plan, fix, sec, geolocate, view: () => views.at(-1)};
}

test('걷기 중 위치를 받는 채로 가만히 서 있으면(새 위치가 안 옴) 계획 시각이 지나도 승강장 도착으로 넘기지 않는다', async context => {
  const {rideAlong, plan, fix, sec, view} = setup(context);
  fix(START);
  rideAlong.start(plan, '중화');
  await settle();
  assert.match(view().title, /먹골역까지 걸어요/, '걷기 카드로 시작');
  const walking = view().title;
  // 4분 동안 위치가 한 번도 안 온다(서 있음 · 화면은 보이는 채)
  await sec(240);
  assert.equal(view().title, walking, '역에서 600 m 떨어진 채 서 있으면 걷기 그대로');
  // 그 자리 그대로 새 위치가 한 번 와도 걷기 그대로
  fix(START);
  await sec(70);
  assert.equal(view().title, walking, '다시 위치가 끊겨도 걷기 그대로');
});

// 시각으로 끝내기는 그대로 남는 경우(2026-12-08 결정 A): 화면이 숨은 동안 · 위치 받기 오류
test('화면이 숨은 동안 새 위치가 끊기면 지금처럼 계획 시각으로 걷기를 끝낸다(화면 끄고 걸어가 타는 경우)', async context => {
  const {rideAlong, plan, fix, sec, view} = setup(context);
  fix(START);
  rideAlong.start(plan, '중화');
  await settle();
  setHidden(true);
  await sec(240);
  setHidden(false);
  await sec(1);
  assert.match(view().title, /7호선 중화 방면 타는 곳으로/, '숨은 동안 계획 시각이 지나 기다리기로');
});

test('위치 받기가 오류면 서 있는 것으로 보지 않고 계획 시각으로 걷기를 끝낸다', async context => {
  const {rideAlong, plan, fix, sec, geolocate, view} = setup(context);
  fix(START);
  rideAlong.start(plan, '중화');
  await settle();
  geolocate._watchState = 'ACTIVE_ERROR';
  await sec(240);
  assert.match(view().title, /7호선 중화 방면 타는 곳으로/);
});
