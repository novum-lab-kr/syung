// 타고 가기(web/ui/ride_along.mts) — 출발지에 서 있는데 버스를 탄 것으로 · 먹골역으로 걷는 중으로 넘어갔다(2026-12-13 운영 · 위치 공유 화면 「먹골역 가는 중」).
//  폰은 바닥에 놓인 채(앱 위치 대역은 5 m 움직여야 새 위치를 준다) 11:06:33 부터 약 10초 화면이 숨은 사이 숨은 tick 하나가
//  walk0 → wait1(버스) → ride1 → walk2 를 계획 시각으로 한 번에 넘겼고, 7호선은 먹골 600 m 앞에서 숨은 동안 받은 위치를 안 보고 「탐」으로 넘어갔다.
//  2026-12-13 사용자 결정(추천대로) ①~④ — 계획서 plans/task/20261213-syung-fe-…버스-.md 「확정」
import test from 'node:test';
import assert from 'node:assert/strict';

const listeners = [];
globalThis.document = {hidden: false, addEventListener: (type, listener) => { if (type === 'visibilitychange') listeners.push(listener); },
  createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const setHidden = hidden => { document.hidden = hidden; for (const listener of listeners) listener(); };
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
// 먹골역 · 출발지(역에서 북동쪽 약 600 m) · 출발지 옆 버스 정류장(약 40 m) · 버스 내리는 곳(역 북쪽 약 50 m)
const STATION = [127.077744, 37.610732], START = [127.0818, 37.6150];
const BUS_STOP = [127.0814, 37.6148], BUS_END = [127.0780, 37.6112];
// 7호선 먹골 → 중화 사이 선로 위(걷는 길에서 먼 곳 — 열차를 탄 사람)
const ON_RAIL = [127.0784, 37.6065];

function setup(context, {watch = 'ACTIVE'} = {}) {
  let onFix = null;
  // 계획 시각 비교는 new Date() 라 Date 도 같이 흘린다
  context.mock.timers.enable({apis: ['setInterval', 'Date'], now: Date.now()});
  const realFetch = globalThis.fetch, views = [];
  globalThis.fetch = async () => ({json: async () => ({arrivals: []})});
  const geolocate = {_watchState: watch, trigger() {}, on: (_type, listener) => { onFix = listener; }};
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 195, y: 300}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate, planner: {plans: []}, trainPose: () => ({dist: 0}), trainLngLat: () => ({lng: 0, lat: 0}), arrivalRank: () => 0,
    byId: new Map([[1, {lat: STATION[1], lon: STATION[0], name: '먹골'}], [2, {lat: 37.602632, lon: 127.079293, name: '중화'}]]),
    animFrame: [], drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); globalThis.fetch = realFetch; document.hidden = false; });
  const at = minutes => { const time = new Date(Date.now() + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
  // 조금씩 흔든 같은 자리(같은 좌표 되풀이는 새 위치로 안 친다 — gotchas)
  let wobble = 0;
  const fix = spot => { wobble = (wobble + 1) % 2; onFix({coords: {longitude: spot[0] + wobble * 0.00002, latitude: spot[1], accuracy: 10}}); };
  const sec = async count => { for (let index = 0; index < count; index++) { context.mock.timers.tick(1000); await settle(); } };
  return {rideAlong, at, fix, sec, geolocate, view: () => views.at(-1)};
}

const subway = (at, {rideArrives = 4} = {}) => ({type: 'ride', line: '7호선', from: '먹골', to: '중화', departs: at(2), arrives: at(rideArrives), direction: '하행', stops: 1, wait: 60, stations: [1, 2], trainNo: null});
const walkToStation = () => ({type: 'walk', seconds: 480, metres: 600, path: [START, [127.0790, 37.6140], [127.0780, 37.6115], STATION]});

// 운영 재현: 걷기(정류장까지) → 버스 → 걷기(먹골까지) → 7호선. 계획 시각은 모두 지났는데 출발지에 서 있다가 화면이 약 10초 숨었다
test('③ 서 있던 채 화면이 10초 숨어도 숨기 전 위치를 믿고 계획 시각으로 한꺼번에 넘기지 않는다', async context => {
  const {rideAlong, at, fix, sec, view} = setup(context);
  const plan = {arrives: at(20), legs: [
    {type: 'walk', seconds: 60, metres: 50, path: [START, BUS_STOP]},
    {type: 'bus', route: '1224', from: '출발 정류장', to: '먹골역', toward: '먹골역', departs: at(1), arrives: at(5), stops: 5, wait: 60, path: [BUS_STOP, [127.0800, 37.6130], BUS_END]},
    {type: 'walk', seconds: 120, metres: 60, path: [BUS_END, STATION]},
    subway(at, {rideArrives: 12}),
  ]};
  plan.legs[3].departs = at(9);
  fix(START);
  rideAlong.start(plan, '중화');
  await settle();
  const walking = view().title;
  // 9분 동안 서 있다(위치는 처음 한 번만 · 화면은 보이는 채) — 걷기 그대로(2026-12-08 결정 A)
  await sec(540);
  assert.equal(view().title, walking, '보이는 동안 서 있으면 걷기 그대로');
  // 약 10초 화면이 숨었다 다시 보임
  setHidden(true);
  await sec(10);
  setHidden(false);
  await sec(1);
  assert.equal(view().title, walking, '짧게 숨은 사이 버스 · 다음 걷기로 넘어가지 않는다');
});

test('① 위치를 한 번도 못 받았으면 화면이 보이는 동안 계획 시각으로 걷기를 끝내지 않는다', async context => {
  const {rideAlong, at, sec, view} = setup(context, {watch: 'WAITING_ACTIVE'});
  rideAlong.start({arrives: at(20), legs: [walkToStation(), subway(at)]}, '중화');
  await settle();
  const walking = view().title;
  assert.match(walking, /먹골역까지 걸어요/);
  await sec(240);
  assert.equal(view().title, walking, '위치를 기다리는 중 — 걷기 그대로');
});

test('② 버스는 차가 들어온 걸 보거나 내 위치가 버스 길을 따라갈 때만 탄 것 — 출발 시각이 지나도 기다리기', async context => {
  const {rideAlong, at, sec, view} = setup(context);
  rideAlong.start({arrives: at(20), legs: [{type: 'bus', route: '1224', from: '출발 정류장', to: '먹골역', toward: '먹골역', departs: at(1), arrives: at(10), stops: 5, wait: 60, path: [BUS_STOP, [127.0800, 37.6130], BUS_END]}]}, '먹골역');
  await settle();
  assert.match(view().title, /1224 먹골역 방면 타는 곳으로/);
  await sec(180);
  assert.match(view().title, /1224 먹골역 방면 타는 곳으로/, '출발 시각 + 1분이 지나도 기다리기');
});

test('③ 숨은 사이 시각으로 기다리기에 들어간 뒤 숨은 동안 받은 위치가 역에서 멀면 「탐」으로 넘기지 않는다', async context => {
  const {rideAlong, at, fix, sec, view} = setup(context);
  fix(START);
  rideAlong.start({arrives: at(30), legs: [walkToStation(), subway(at, {rideArrives: 25})]}, '중화');
  await settle();
  setHidden(true);
  await sec(240);
  fix(START);   // 숨은 동안 받은 위치(역 600 m 앞 — 오래 숨어 걷기로 되돌리지는 않는다)
  await sec(5);
  setHidden(false);
  await sec(1);
  assert.match(view().title, /7호선 중화 방면 타는 곳으로/);
  await sec(600);
  assert.match(view().title, /7호선 중화 방면 타는 곳으로/, '역 600 m 앞에 서 있으면 탈 시각이 지나도 기다리기');
});

test('③ 짧게 숨은 동안 받은 위치가 탈 역에서 멀면 걷기로 되돌린다', async context => {
  const {rideAlong, at, fix, sec, view} = setup(context);
  fix(START);
  rideAlong.start({arrives: at(30), legs: [walkToStation(), subway(at, {rideArrives: 25})]}, '중화');
  await settle();
  setHidden(true);
  await sec(240);
  setHidden(false);
  await sec(1);
  assert.match(view().title, /7호선 중화 방면 타는 곳으로/, '오래 숨은 동안 시각으로 기다리기에');
  setHidden(true);
  await sec(3);
  fix(START);
  await settle();
  setHidden(false);
  await sec(1);
  assert.match(view().title, /먹골역까지 걸어요/);
});

test('④ 시각으로 「탐」에 넘어간 뒤 받은 위치가 탈 역에서 먼 걷는 길 위면 걷기로 되돌린다 · 선로 쪽이면 그대로', async context => {
  for (const [spot, expected, why] of [[START, /먹골역까지 걸어요/, '출발지 그대로 — 걷기로'], [ON_RAIL, /중화에서 내려요/, '열차를 타고 간 자리 — 타는 중 그대로']]) {
    await test(why, async inner => {
      const {rideAlong, at, sec, fix, view} = setup(inner, {watch: 'WAITING_ACTIVE'});
      rideAlong.start({arrives: at(40), legs: [walkToStation(), subway(at, {rideArrives: 35})]}, '중화');
      await settle();
      setHidden(true);   // 위치 없이 오래 숨음 — 걷기 · 기다리기 · 타기를 시각으로
      await sec(900);
      setHidden(false);
      await sec(1);
      assert.match(view().title, /중화에서 내려요/, '숨은 동안 시각으로 탄 것');
      fix(spot);
      await sec(1);
      assert.match(view().title, /중화에서 내려요/, '위치 하나로는 되감지 않는다(2026-12-13 리뷰)');
      await sec(30);
      fix(spot);   // 같은 자리에 30초 넘게 머문 두 번째 위치
      await sec(1);
      assert.match(view().title, expected);
    });
  }
});

// 2026-12-13 PR #343 자동 리뷰 라운드 1 — ③ 길 점이 모자란 걷기 · ④ 버스 한 점 · ⑤ 나란한 선로
test('① 길 점이 하나뿐인 걷기도 첫 위치를 기다리는 동안 계획 시각으로 끝내지 않는다', async context => {
  const {rideAlong, at, sec, view} = setup(context, {watch: 'WAITING_ACTIVE'});
  rideAlong.start({arrives: at(20), legs: [{type: 'walk', seconds: 60, metres: 50, path: [STATION]}, subway(at)]}, '중화');
  await settle();
  const walking = view().title;
  await sec(240);
  assert.equal(view().title, walking, '위치를 기다리는 중 — 걷기 그대로');
});

test('② 정류장에서 진행 방향으로 먼 버스 길 위에 서 있기만 하면 탄 것이 아니다 · 다른 때 위치로 나아가면 탄 것', async context => {
  const {rideAlong, at, fix, sec, view} = setup(context);
  const MID = [127.0800, 37.6130];   // 버스 길 중간(정류장에서 약 200 m)
  fix(MID);
  rideAlong.start({arrives: at(20), legs: [{type: 'bus', route: '1224', from: '출발 정류장', to: '먹골역', toward: '먹골역', departs: at(1), arrives: at(10), stops: 5, wait: 60, path: [BUS_STOP, MID, BUS_END]}]}, '먹골역');
  await settle();
  const waiting = view().title;
  assert.match(waiting, /1224 먹골역 방면 타는 곳으로/);
  for (let index = 0; index < 5; index++) { fix(MID); await sec(20); }
  assert.equal(view().title, waiting, '같은 자리 — 기다리기 그대로');
  fix(BUS_END);   // 버스 길을 따라 200 m 넘게 나아감
  await sec(1);
  assert.notEqual(view().title, waiting, '나아갔으면 탄 것');
});

test('④ 탄 뒤 걷는 길과 나란히 움직이는 위치로는 걷기로 되감지 않는다', async context => {
  const {rideAlong, at, sec, fix, view} = setup(context, {watch: 'WAITING_ACTIVE'});
  rideAlong.start({arrives: at(40), legs: [walkToStation(), subway(at, {rideArrives: 35})]}, '중화');
  await settle();
  setHidden(true);
  await sec(900);
  setHidden(false);
  await sec(1);
  assert.match(view().title, /중화에서 내려요/);
  for (const spot of [START, [127.0790, 37.6140], [127.0785, 37.6128]]) { fix(spot); await sec(31); }
  assert.match(view().title, /중화에서 내려요/, '자리마다 달라 머문 것이 아니다');
});

// 2026-12-13 PR #343 자동 리뷰 라운드 2 — ① 위치 받기를 다시 켜 옛 위치만 남음 · ④ 천천히 가는 열차
test('① 위치 받기를 껐다 다시 켜 옛 위치만 남은 채 첫 위치를 기다리는 동안은 길 점이 하나뿐이어도 시각으로 걷기를 끝내지 않는다', async context => {
  const {rideAlong, at, fix, sec, geolocate, view} = setup(context);
  fix(START);   // 앞서 켜 둔 위치 받기에서 받은 위치
  geolocate._watchState = 'OFF';   // 그 뒤 위치 받기를 끔 — 타고 가기가 다시 켜고 첫 위치를 기다린다
  geolocate.trigger = () => { geolocate._watchState = 'WAITING_ACTIVE'; };
  rideAlong.start({arrives: at(20), legs: [{type: 'walk', seconds: 60, metres: 50, path: [START]}, subway(at)]}, '중화');
  await settle();
  const walking = view().title;
  await sec(240);
  assert.equal(view().title, walking, '새 위치를 기다리는 중 — 걷기 그대로');
});

test('④ 걷는 길과 나란히 측정 오차보다 크고 WALK_OFF_M 보다 작게 천천히 나아가는 위치로는 걷기로 되감지 않는다', async context => {
  const {rideAlong, at, sec, fix, view} = setup(context, {watch: 'WAITING_ACTIVE'});
  rideAlong.start({arrives: at(40), legs: [walkToStation(), subway(at, {rideArrives: 35})]}, '중화');
  await settle();
  setHidden(true);
  await sec(900);
  setHidden(false);
  await sec(1);
  assert.match(view().title, /중화에서 내려요/);
  // 출발지에서 걷는 길 첫 꺾임 쪽으로 15초마다 약 15 m(오차 10 m 보다 크고 WALK_OFF_M 20 m 보다 작다)
  const NEXT = [127.0790, 37.6140], share = 15 / 271;
  for (let index = 0; index < 6; index++) {
    fix([START[0] + (NEXT[0] - START[0]) * share * index, START[1] + (NEXT[1] - START[1]) * share * index]);
    await sec(15);
  }
  assert.match(view().title, /중화에서 내려요/, '머문 것이 아니라 천천히 가는 열차');
});
