// 타고 가기 기다리기 — 승강장 걷기가 1분(RUN_S) 안쪽에 들어오는 열차를 자동으로 태우기(2026-12-02 사용자 · 개발자 모드 가짜 GPS:
//  「쟈철 와있는데 자동으로 안태우네 내가 선택해서 탐」). 들어온 순간 남은 걷기 1분 이하면 탄 것(arriveOutcome · 2026-11-26 사용자)인데
//  고르기는 「남은 초 ≥ 남은 걷기 × 0.8」만 봐서, 걷기 90초 중 30 ~ 90초 사이에 들어오는 열차는 고르지도 놓치지도 않은 채 역에 서 있다가 떠났다
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const at = (clock, minutes) => { const time = new Date(clock + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
// 합정 → 신촌 2호선 내선(재현한 구간 — 좌표는 web/index.html)
const HAPJEONG = [126.9139, 37.5495];
const byId = new Map([[1, {lat: HAPJEONG[1], lon: HAPJEONG[0], name: '합정'}], [2, {lat: 37.5571, lon: 126.9245, name: '홍대입구'}], [3, {lat: 37.5552, lon: 126.9368, name: '신촌'}]]);

// 승강장 90초를 세기 시작한 때에 first 초 뒤 들어올 열차 3180 · 8분 뒤 열차 3182
function setup(context, first) {
  let onFix = null, clock = Date.now(), recv = clock;
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [], acts = [], dist = new Map([['2호선:3180', 0], ['2호선:3182', 0]]);
  Date.now = () => clock;
  // 곧 올 열차 줄은 받은 때 기준 남은 초(arrivalRank 가 받은 뒤 지난 시간을 깎는다) — 열차가 들어오면 「합정 도착」
  const rows = () => [
    {line: '2호선', direction: '내선', destination: '성수', trainNo: '3180', eta: Math.max(0, first - (clock - recv) / 1000), message: dist.get('2호선:3180') >= 1000 ? '합정 도착' : '전역 출발', receivedAt: null},
    {line: '2호선', direction: '내선', destination: '성수', trainNo: '3182', eta: 480 - (clock - recv) / 1000, message: '[4]번째 전역', receivedAt: null},
  ];
  globalThis.fetch = async () => { const snap = rows(), gotAt = clock; return {json: async () => ({arrivals: snap.map(row => ({...row, recv: gotAt}))})}; };
  const plans = [
    {id: '2호선:3180', seq: [{id: 0}, {id: 1}, {id: 2}, {id: 3}], cum: [0, 1000, 2000, 3000]},
    {id: '2호선:3182', seq: [{id: 0}, {id: 1}, {id: 2}, {id: 3}], cum: [0, 1000, 2000, 3000]},
  ];
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: HAPJEONG[0], lat: HAPJEONG[1]}),
    arrivalRank: row => Math.max(0, row.eta - (clock - row.recv) / 1000), byId,
    animFrame: [], drawRideCard: (_host, view, actions) => { views.push(view); acts.push(actions); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; });
  // 가짜 GPS 재생은 기다리는 동안 탈 역 한가운데 같은 좌표를 되풀이한다
  const fix = () => onFix({coords: {longitude: HAPJEONG[0], latitude: HAPJEONG[1], accuracy: 10}});
  const sec = async count => { for (let index = 0; index < count; index++) { clock += 1000; context.mock.timers.tick(1000); await settle(); } };
  const plan = {arrives: at(clock, 10), legs: [{type: 'ride', line: '2호선', from: '합정', to: '신촌', departs: at(clock, 1), arrives: at(clock, 5), direction: '내선', stops: 2, wait: 60, stations: [1, 2, 3], trainNo: '3180'}]};
  return {rideAlong, plan, fix, dist, sec, view: () => views.at(-1), arrive: () => dist.set('2호선:3180', 1000), now: () => clock};
}

for (const first of [40, 60]) {
  test(`승강장 걷기 90초 가운데 ${first}초에 들어오는 열차(남은 걷기 1분 이하)는 자동으로 탄 것 — 고르지 않은 채 서 있다 떠나지 않는다`, async context => {
    const {rideAlong, plan, fix, sec, view, arrive} = setup(context, first);
    fix();
    rideAlong.start(plan, '신촌');
    await settle(); await sec(1);
    assert.match(view().title, /2호선 신촌 방면 타는 곳으로/);
    assert.equal(rideAlong.rideTrain({id: '2호선:3180'}), true, '걸어서(뛰어서) 탈 수 있는 열차 3180 을 탈 열차로 고른다');
    await sec(first);
    arrive(); fix(); await sec(2);
    assert.equal(view().title, '신촌에서 내려요', '들어온 순간 남은 걷기 1분 이하 — 탄 것');
    assert.equal(rideAlong.rideTrain({id: '2호선:3180'}), true);
  });
}

test('남은 걷기가 1분 넘게 남았을 때 들어오는 열차는 그대로 놓침 — 다음 열차', async context => {
  const {rideAlong, plan, fix, sec, view, arrive} = setup(context, 20);
  fix();
  rideAlong.start(plan, '신촌');
  await settle(); await sec(1);
  await sec(20);
  arrive(); fix(); await sec(2);
  assert.match(view().title, /2호선 신촌 방면 타는 곳으로/);
  assert.match(view().sub, /다음 열차 8분 뒤/);
});
