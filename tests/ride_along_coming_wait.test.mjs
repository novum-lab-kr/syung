// 타고 가기 기다리기 — 곧 올 열차 줄이 비거나 고른 열차가 줄에서 빠져도, 지도에서 그 열차가 아직 탈 역 전이면(오는 중) 탈 시각이 지났다고 탄 것으로 넘기지 않는다
//  (2026-12-02 16:0x 사용자 · 7호선 군자 → 건대입구: 승강장에서 기다리는데 카드가 「건대입구에서 내려요 · 4정거장」 · 새싹이가 중곡 근처 열차 위에 탐 — 못 탐).
//  운영 기록: 15:56 하행 7257 이 군자를 떠난 뒤 16:05 까지 군자 하행 없음 · 다음 7259 는 16:03~16:04 용마산(군자 두 역 전).
//  같은 때 /api/live?arrivals=군자 는 20초마다 7호선 행이 있다 없다 했다(16:07 세 번 중 두 번 7호선 행 없음).
//  고치기 전: 줄이 빈 그 순간 「줄 없음 + 탈 시각 1분 지남」(boardNow 시각 대체)으로 고른 7259(아직 용마산)를 탄 것으로 확정 → 「4정거장」
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const GUNJA = [127.0795, 37.5572];
// 7호선 하행: 용마산 > 중곡 > 군자 > 어린이대공원 > 건대입구
const byId = new Map([[19, {lat: 37.5737, lon: 127.0866, name: '용마산'}], [20, {lat: 37.5659, lon: 127.0843, name: '중곡'}], [21, {lat: GUNJA[1], lon: GUNJA[0], name: '군자'}],
  [22, {lat: 37.5480, lon: 127.0745, name: '어린이대공원'}], [23, {lat: 37.5405, lon: 127.0702, name: '건대입구'}]]);
const row = (trainNo, eta, message) => ({line: '7호선', direction: '하행', destination: '석남', trainNo, eta, message, receivedAt: null});
const other = {line: '5호선', direction: '하행', destination: '마천', trainNo: '5631', eta: 240, message: '4분 후 (답십리)', receivedAt: null};

test('군자 하행 기다리기(탈 시각 지남): 7호선 줄이 비거나 고른 열차가 빠져도 그 열차가 지도에서 아직 두 역 전이면 기다리고 · 군자에 들어오면 탄다', async context => {
  let onFix = null, clock = Date.now();
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [], dist = new Map([['7호선:7259', 0]]);
  Date.now = () => clock;
  const at = minutes => { const time = new Date(clock + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
  let rows = [row('7259', 420, '7분 후 (사가정)'), other];
  globalThis.fetch = async () => { const snap = rows.map(item => ({...item})); return {json: async () => ({arrivals: snap})}; };
  // 지도 예측: 7259 는 용마산(차례 맨 앞 · dist 0) — 군자는 차례 셋째
  const plans = [{id: '7호선:7259', seq: [{id: 19}, {id: 20}, {id: 21}, {id: 22}, {id: 23}], cum: [0, 1000, 2000, 3000, 4000]}];
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: GUNJA[0], lat: GUNJA[1]}), arrivalRank: item => item.eta, byId,
    animFrame: [], drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; });
  const view = () => views.at(-1);
  const sec = async count => { for (let index = 0; index < count; index++) { clock += 1000; onFix({coords: {longitude: GUNJA[0], latitude: GUNJA[1], accuracy: 10}}); context.mock.timers.tick(1000); await settle(); } };
  onFix({coords: {longitude: GUNJA[0], latitude: GUNJA[1], accuracy: 10}});
  // 길찾기가 정한 탈 시각은 2분 전(그 열차는 이미 떠났다 — 군자에 10분 가까이 하행이 없었다)
  rideAlong.start({arrives: at(10), legs: [{type: 'ride', line: '7호선', from: '군자(능동)', to: '건대입구', departs: at(-2), arrives: at(4), direction: '하행', stops: 2, wait: 60, stations: [21, 22, 23], trainNo: null}]}, '건대입구');
  await settle(); await sec(70);   // 승강장 시간 지남 · 7259 「7분 후」
  assert.match(view().title, /7호선 건대입구 방면 타는 곳으로/);
  assert.equal(rideAlong.rideTrain({id: '7호선:7259'}), true, '7259 를 고름');
  // 줄에서 7호선 행이 통째로 빠짐(16:07 운영 응답 꼴) — 7259 는 아직 용마산
  rows = [other];
  await sec(25);
  assert.match(view().title, /7호선 건대입구 방면 타는 곳으로/, '줄이 비어도 아직 두 역 전인 7259 를 탄 것으로 넘기지 않는다');
  // 다시 나왔다가 · 또 빠짐 — 7259 는 중곡
  rows = [row('7259', 150, '전역 출발'), other]; dist.set('7호선:7259', 1000);
  await sec(25);
  rows = [other];
  await sec(25);
  assert.match(view().title, /7호선 건대입구 방면 타는 곳으로/, '중곡(한 역 전)이어도 기다린다');
  // 7259 가 군자에 들어옴(지도 예측이 닿음) — 줄은 여전히 비었어도 탄다
  dist.set('7호선:7259', 2000);
  await sec(3);
  assert.equal(view().title, '건대입구에서 내려요');
  assert.equal(rideAlong.rideTrain({id: '7호선:7259'}), true);
});
