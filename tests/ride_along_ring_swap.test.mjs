// 타고 가기(web/ui/ride_along.mts) — 2호선 성수에서 번호가 바뀐 열차 이어 타기(자동 리뷰 권장 지적 #184).
// 탄 열차(옛 번호)의 예측이 성수에서 끝난 순간 지도에 있던 열차는 ringSeen 에 들어가 이어 탈 후보에서 빠진다(앞차 · 앞차의 새 번호를 고르지 않게).
// 그 순간 실제 후속 번호가 이미 지도에 있었어도, 피드의 성수 도착 · 출발 기록으로 짝지은 새 번호(live_feed ringRenames → trainRenamed)는 ringSeen 보다 먼저 이어 탄다
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const at = minutes => { const time = new Date(Date.now() + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
const CITY_HALL = [126.9770, 37.5658];
// 시청 → 잠실(2호선 내선) — 시험용 구간 · 성수(19)에서 번호가 바뀐다
const STATIONS = [[1, '시청', CITY_HALL], [19, '성수', [127.0560, 37.5446]], [20, '건대입구', [127.0702, 37.5403]], [24, '잠실', [127.1000, 37.5133]], [25, '잠실새내', [127.0863, 37.5116]]];
const OLD = '2호선:3078', NEW = '2호선:3132', FRONT = '2호선:3076';

function setup(context) {
  let clock = Date.now(), renamed = null;
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [], acts = [];
  Date.now = () => clock;
  globalThis.fetch = async () => ({json: async () => ({arrivals: [
    {line: '2호선', direction: '내선', destination: null, trainNo: '3078', eta: 120, message: '전역 출발', receivedAt: null},
  ]})});
  // 탄 열차 3078: 예측이 성수에서 끝난다(행선지 성수) · 앞차 3076: 이미 성수 너머 · 3132: 내 열차의 새 번호(성수에 서 있다가 떠난다)
  const plans = [
    {id: OLD, seq: [{id: 0}, {id: 1}, {id: 19}], cum: [0, 1000, 2000]},
    {id: FRONT, seq: [{id: 19}, {id: 20}, {id: 24}, {id: 25}], cum: [0, 1000, 2000, 3000]},
    {id: NEW, seq: [{id: 19}, {id: 20}, {id: 24}, {id: 25}], cum: [0, 1000, 2000, 3000]},
  ];
  const dist = new Map([[OLD, 1000], [FRONT, 1500], [NEW, 0]]);
  const rideAlong = createRideAlong({
    trainRenamed: id => id === OLD ? renamed : null,
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on() {}},
    planner: {plans}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: CITY_HALL[0], lat: CITY_HALL[1]}), arrivalRank: row => row.eta,
    byId: new Map(STATIONS.map(([id, name, [lon, lat]]) => [id, {lat, lon, name}])),
    animFrame: [], drawRideCard: (_host, view, actions) => { views.push(view); acts.push(actions); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; });
  const plan = {arrives: at(30), legs: [{type: 'ride', line: '2호선', from: '시청', to: '잠실', departs: at(-5), arrives: at(20), direction: '내선', stops: 3, wait: 60, stations: [1, 19, 20, 24], trainNo: '3078'}]};
  // 위치 없이 시간만 흐름: 1초 tick 을 부른다
  const quiet = seconds => { clock += seconds * 1000; context.mock.timers.tick(1000); };
  return {rideAlong, plan, dist, quiet, view: () => views.at(-1), press: act => acts.at(-1).fix(act), pairInFeed: () => { renamed = NEW; }};
}

// 시청에서 3078 을 탔다(「벌써 탔어요」) → 3078 예측이 성수에 닿아 끝남. 그 순간 3132 가 이미 지도(성수)에 있다 — ringSeen 에 든다
async function rideToSeongsu(ctx, pairOnLeave) {
  const {rideAlong, plan, dist, quiet, view, press} = ctx;
  rideAlong.start(plan, '잠실');
  await settle();
  press('boarded');
  assert.equal(view().title, '잠실에서 내려요');
  assert.ok(rideAlong.rideTrain({id: OLD}));
  dist.set(OLD, 2000);   // 성수에 닿음 — 예측이 여기서 끝난다
  quiet(1);
  assert.ok(rideAlong.rideTrain({id: OLD}), '이어 탈 열차가 성수 너머로 떠나기 전에는 그대로');
  dist.set(NEW, 300);    // 3132 가 성수를 떠남
  if (pairOnLeave) ctx.pairInFeed();   // 피드: 3078 성수종착 도착 뒤 3132 성수 출발 → live_feed 가 짝짓는다
  quiet(1);
}

test('성수 이어 타기: 끝난 순간 이미 지도에 있던 실제 후속 번호도 피드가 성수 도착 · 출발로 짝지으면(trainRenamed) 이어 탄다', async context => {
  const ctx = setup(context);
  await rideToSeongsu(ctx, true);
  assert.ok(ctx.rideAlong.rideTrain({id: NEW}), 'ringSeen 에 있어도 짝지은 새 번호로');
  assert.equal(ctx.view().title, '잠실에서 내려요');
});

test('성수 이어 타기: 피드 짝이 없으면 끝난 때 지도에 있던 번호는 고르지 않고(앞차의 새 번호와 못 가른다) 짝이 늦게라도 생기면 바로 이어 탄다', async context => {
  const ctx = setup(context);
  await rideToSeongsu(ctx);
  assert.ok(ctx.rideAlong.rideTrain({id: OLD}), '피드 짝이 없으면 끝난 때 지도에 있던 3132 는 앞차의 새 번호와 가를 수 없어 고르지 않는다');
  ctx.pairInFeed();
  ctx.quiet(1);
  assert.ok(ctx.rideAlong.rideTrain({id: NEW}));
});
