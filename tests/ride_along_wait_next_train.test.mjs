// 타고 가기 기다리기 — 늦은 곧 올 열차 줄로 놓친 것으로 본 열차 되살리기 · 「벌써 탔어요」가 앞 역 열차를 고르기(2026-11-30 사용자 · 당산→합정 2호선 → 합정 6호선 태릉입구 방면 23:52)
//  고치기 전: 「승강장 도착 · 다음 열차 14분 뒤」(진짜 다음 열차는 앞 역 망원) · 「벌써 탔어요」가 14분 전 떠난 광흥창 열차를 골라 위치 3번 뒤 기다리기로 되돌아감
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
globalThis.localStorage = {getItem: () => null, setItem() {}, removeItem() {}};
const {createRideAlong} = await import('../web/ui/ride_along.mts');
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const HAP = [126.9139, 37.5495];
const byId = new Map([[1, {lat: 37.5349, lon: 126.9025, name: '당산'}], [2, {lat: HAP[1], lon: HAP[0], name: '합정'}],
  [20, {lat: HAP[1], lon: HAP[0], name: '합정'}], [21, {lat: 37.5477, lon: 126.9229, name: '상수'}], [22, {lat: 37.5474, lon: 126.9319, name: '광흥창'}], [23, {lat: 37.5477, lon: 126.9425, name: '대흥'}], [24, {lat: 37.6179, lon: 127.0751, name: '태릉입구'}], [19, {lat: 37.5559, lon: 126.9101, name: '망원'}], [18, {lat: 37.5634, lon: 126.9035, name: '마포구청'}]]);
test('합정 6호선: 늦은 줄로 놓친 것으로 본 열차가 아직 앞 역이면 승강장에서 되살리고 · 「벌써 탔어요」는 그 열차를 고른다', async context => {
  let onFix = null, clock = Date.now();
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now; Date.now = () => clock;
  const at = minutes => { const time = new Date(clock + minutes * 60000); return String(time.getHours()).padStart(2, '0') + ':' + String(time.getMinutes()).padStart(2, '0'); };
  let rows = [], fetchedAt = clock;
  globalThis.fetch = async () => { fetchedAt = clock; const snap = rows.map(row => ({...row})); return {json: async () => ({arrivals: snap})}; };
  const views = [], acts = [], dist = new Map();
  const plans = [
    {id: '2호선:2001', seq: [{id: 1}, {id: 2}], cum: [0, 1000]},
    {id: '6호선:6325', seq: [{id: 20}, {id: 21}, {id: 22}, {id: 23}], cum: [0, 1000, 2000, 3000]},
    {id: '6호선:6327', seq: [{id: 18}, {id: 19}, {id: 20}, {id: 21}, {id: 22}], cum: [0, 1000, 2000, 3000, 4000]},
    {id: '6호선:6329', seq: [{id: 18}, {id: 19}, {id: 20}, {id: 21}], cum: [0, 1000, 2000, 3000]},
  ];
  dist.set('2호선:2001', 0); dist.set('6호선:6325', 2600); dist.set('6호선:6327', 0); dist.set('6호선:6329', 0);
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: HAP[0], lat: HAP[1]}),
    arrivalRank: row => Math.max(0, row.eta - (clock - (row.recv ?? fetchedAt)) / 1000), byId, animFrame: [],
    drawRideCard: (_host, view, actions) => { views.push(view); acts.push(actions); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; });
  const view = () => views.at(-1);
  const sec = async count => { for (let index = 0; index < count; index++) { clock += 1000; context.mock.timers.tick(1000); await settle(); } };
  onFix({coords: {longitude: 126.9025, latitude: 37.5349, accuracy: 10}});
  // 갈아타기 걷기 = 6호선 탈 시각(7분 뒤) − 대기 60 − 2호선 도착(지금) + 60 = 420초
  rideAlong.start({arrives: at(30), legs: [
    {type: 'ride', line: '2호선', from: '당산', to: '합정', departs: at(-3), arrives: at(0), direction: '내선', stops: 1, wait: 60, stations: [1, 2], trainNo: '2001'},
    {type: 'ride', line: '6호선', from: '합정', to: '태릉입구', departs: at(7), arrives: at(28), direction: '하행', stops: 4, wait: 60, stations: [20, 21, 22, 23, 24], trainNo: '6327'},
  ]}, '태릉입구');
  await settle();
  acts.at(-1).fix('boarded'); await settle();
  rows = [
    {line: '6호선', direction: '하행', destination: '신내', trainNo: '6327', eta: 340, message: '[3]번째 전역 (새절)', receivedAt: null},
    {line: '6호선', direction: '하행', destination: '봉화산', trainNo: '6329', eta: 1200, message: '20분 후 (응암)', receivedAt: null},
  ];
  dist.set('2호선:2001', 1000); await sec(2); await settle();
  assert.equal(view().title, '6호선 태릉입구 방면 타는 곳으로');
  await sec(275);
  // 「[2]번째 전역」 240초로 바뀜 — 걸어서 탈 수 있는 첫 열차로 6327 을 고름
  rows = [{...rows[0], eta: 240, message: '[2]번째 전역 (마포구청)', recv: clock}, {...rows[1], eta: 900, recv: clock}];
  await sec(20);
  assert.match(view().sub, /걸어서 2분 · 열차 4분 뒤/);
  // 다음 받기: 「합정 전역출발」 eta 60 인데 받은 지 65초 지난 줄(피드는 20초~1분 늦다) → 남은 초 0
  rows = [{...rows[0], eta: 60, message: '합정 전역출발', recv: clock - 65000}, {...rows[1], eta: 840, message: '14분 후 (응암)', recv: clock}];
  const subs = [];
  for (let step = 0; step < 8; step++) { await sec(20); rows = rows.map(row => ({...row, recv: row.trainNo === '6327' ? clock - 30000 : clock})); subs.push(view().sub); }
  assert.match(subs[0], /걸어서 2분 · 다음 열차 14분 뒤/, '걷기가 1분 넘게 남았을 땐 놓친 것으로 본다(그대로)');
  assert.equal(subs.at(-1), '승강장 도착 · 열차 1분 뒤 · 다음 14분 뒤', '승강장에 닿았는데 새 줄이 아직 「합정 전역출발」이면 그 열차를 되살린다');
  // 지도 예측은 6327 을 아직 망원에 둠(실제로는 사용자가 이미 탐) · 「벌써 탔어요」
  dist.set('6호선:6327', 1000);
  acts.at(-1).fix('boarded'); await settle();
  assert.equal(rideAlong.rideTrain({id: '6호선:6327'}), true, '앞 역(망원)에서 오던 열차를 탄 것으로');
  assert.equal(rideAlong.rideTrain({id: '6호선:6325'}), false, '14분 전 떠난 광흥창 열차가 아니다');
  for (let count = 0; count < 4; count++) {
    clock += 5000; onFix({coords: {longitude: HAP[0] + (count % 2 ? 0.00002 : -0.00002), latitude: HAP[1], accuracy: 30}}); await settle();
    assert.equal(view().title, '태릉입구에서 내려요', '탄 열차가 아직 합정 전이라 합정 위치가 이어져도 기다리기로 되돌리지 않는다');
  }
});
