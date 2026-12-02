// 타고 가기 기다리기 — 2호선 성수 다음 역(건대입구 내선)에서 기다릴 때 고른 열차가 성수에서 번호가 바뀌며 곧 올 열차 줄에서 빠져도
//  뒤 열차를 탄 것으로 넘기지 않는다(2026-12-02 사용자 · 가짜 GPS 경로 재생: 「건대에서 갈아타려고 기다리는데 갑자기 왜 한양대 지하철 위에서 타고있지」).
//  고치기 전: 탈 시각이 1분 넘게 지난 갈아타기면 줄에서 빠진 그 순간 「줄에서 빠짐 + 탈 시각 지남」(boardNow pickedMissing)으로, 방금 새로 고른 뒤 열차(한양대 쪽)를 탄 것으로 확정
//  실제 줄(2026-12-02 11:39 ~ 11:42 건대입구 내선): 3170(성수에 섬) 빠짐 → 1분 40초 뒤 새 번호 3206 「전역 출발」 · 그동안 줄 첫 열차는 2172(왕십리 ~ 한양대 · 3분 50초 뒤)
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');
const {ringSwapAhead} = await import('../web/lib/ride-along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const KONKUK = [127.0702, 37.5405], HANYANG = [127.0437, 37.5557];
const byId = new Map([[10, {lat: HANYANG[1], lon: HANYANG[0], name: '한양대'}], [11, {lat: 37.5474, lon: 127.0474, name: '뚝섬'}], [12, {lat: 37.5446, lon: 127.0559, name: '성수'}],
  [13, {lat: KONKUK[1], lon: KONKUK[0], name: '건대입구'}], [14, {lat: 37.5372, lon: 127.0854, name: '구의'}], [15, {lat: 37.5352, lon: 127.0947, name: '강변'}], [16, {lat: 37.4934, lon: 127.0140, name: '교대'}]]);
const nameOf = id => byId.get(id)?.name;

test('성수에서 번호가 바뀔 열차: 지도 예측 차례가 성수에서 끝나고 탈 역이 차례에 없다', () => {
  assert.equal(ringSwapAhead({seqIds: [10, 11, 12], cum: [0, 1000, 2000], dist: 0}, 13, nameOf), true, '한양대 > 뚝섬 > 성수 — 건대입구에서 기다림');
  assert.equal(ringSwapAhead({seqIds: [12, 13, 14], cum: [0, 1000, 2000], dist: 0}, 13, nameOf), false, '성수를 떠난 새 번호(차례에 건대입구)');
  assert.equal(ringSwapAhead({seqIds: [10, 11], cum: [0, 1000], dist: 0}, 13, nameOf), false, '성수에서 끝나지 않는 차례');
  assert.equal(ringSwapAhead({seqIds: [], cum: [], dist: 0}, 13, nameOf), false);
});

const ringCase = async (context, rows, plans, dist, body) => {
  let onFix = null, clock = Date.now();
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [];
  Date.now = () => clock;
  const at = minutes => { const time = new Date(clock + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
  globalThis.fetch = async () => { const snap = rows.map(item => ({...item})); return {json: async () => ({arrivals: snap})}; };
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: HANYANG[0], lat: HANYANG[1]}), arrivalRank: item => item.eta, byId,
    animFrame: [], drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; });
  const sec = async count => { for (let index = 0; index < count; index++) { clock += 1000; onFix({coords: {longitude: KONKUK[0], latitude: KONKUK[1], accuracy: 10}}); context.mock.timers.tick(1000); await settle(); } };
  onFix({coords: {longitude: KONKUK[0], latitude: KONKUK[1], accuracy: 10}});
  rideAlong.start({arrives: at(25), legs: [{type: 'ride', line: '2호선', from: '건대입구', to: '교대', departs: at(-5), arrives: at(20), direction: '내선', stops: 3, wait: 60, stations: [13, 14, 15, 16], trainNo: null}]}, '교대');
  await settle();
  await body({rideAlong, sec, view: () => views.at(-1)});
};
const ringRow = (trainNo, eta, message) => ({line: '2호선', direction: '내선', destination: '성수', trainNo, eta, message, receivedAt: null});

// 실제 줄(2026-12-02 11:45 ~ 11:46 건대입구 내선): 2208 「전역 출발」 80초 — 지도 예측 차례는 [뚝섬 > 성수] 그대로 · 올 때가 돼 줄에서 빠짐 → 탄 것(고치기 전과 같다)
test('성수를 막 떠난 열차의 예측 차례가 아직 성수에서 끝나도, 올 때가 다 돼 줄에서 빠지면 그 열차를 탄 것', async context => {
  const rows = [ringRow('2208', 100, '전역 출발'), ringRow('3174', 330, '5분 30초 후')];
  const plans = [{id: '2호선:2208', seq: [{id: 11}, {id: 12}], cum: [0, 1000]}, {id: '2호선:3174', seq: [{id: 10}, {id: 11}, {id: 12}], cum: [0, 1000, 2000]}];
  await ringCase(context, rows, plans, new Map([['2호선:2208', 1000]]), async ({rideAlong, sec, view}) => {
    await sec(100);
    assert.equal(rideAlong.rideTrain({id: '2호선:2208'}), true, '2208 을 고름');
    rows[0].eta = 10; await sec(25);   // 곧 도착으로 줄어든 것을 받고
    rows.splice(0, 1); await sec(25);   // 줄에서 빠짐
    assert.equal(view().title, '교대에서 내려요');
    assert.equal(rideAlong.rideTrain({id: '2호선:2208'}), true, '뒤 열차 3174 가 아니라 2208');
  });
});

test('건대입구 내선 기다리기(탈 시각 지남): 고른 열차가 성수에서 줄에서 빠져도 한양대 쪽 뒤 열차를 탄 것으로 넘기지 않고 · 새 번호로 들어오면 그 열차를 탄다', async context => {
  let onFix = null, clock = Date.now();
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [], dist = new Map([['2호선:3170', 1000], ['2호선:2172', 0], ['2호선:3206', 0]]);
  Date.now = () => clock;
  const at = minutes => { const time = new Date(clock + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
  const row = (trainNo, eta, message) => ({line: '2호선', direction: '내선', destination: '성수', trainNo, eta, message, receivedAt: null});
  let rows = [row('3170', 100, '전역 도착'), row('2172', 330, '5분 30초 후')];
  globalThis.fetch = async () => { const snap = rows.map(item => ({...item})); return {json: async () => ({arrivals: snap})}; };
  // 지도 예측: 3170 은 성수에 서 있음(차례가 성수에서 끝남) · 2172 는 한양대 · 새 번호 3206 은 성수를 떠날 때 생긴다
  const plans = [
    {id: '2호선:3170', seq: [{id: 11}, {id: 12}], cum: [0, 1000]},
    {id: '2호선:2172', seq: [{id: 10}, {id: 11}, {id: 12}], cum: [0, 1000, 2000]},
  ];
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: HANYANG[0], lat: HANYANG[1]}), arrivalRank: item => item.eta, byId,
    animFrame: [], drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; });
  const view = () => views.at(-1);
  // 가짜 GPS 재생처럼 기다리는 동안 탈 역 한가운데 같은 좌표만 온다(진짜 GPS 가 지하에서 끊겨도 같다 — 이 판정은 위치를 안 본다)
  const sec = async count => { for (let index = 0; index < count; index++) { clock += 1000; onFix({coords: {longitude: KONKUK[0], latitude: KONKUK[1], accuracy: 10}}); context.mock.timers.tick(1000); await settle(); } };
  onFix({coords: {longitude: KONKUK[0], latitude: KONKUK[1], accuracy: 10}});
  // 갈아타기에 늦게 닿았다: 탈 시각이 5분 전
  rideAlong.start({arrives: at(25), legs: [{type: 'ride', line: '2호선', from: '건대입구', to: '교대', departs: at(-5), arrives: at(20), direction: '내선', stops: 3, wait: 60, stations: [13, 14, 15, 16], trainNo: null}]}, '교대');
  await settle(); await sec(100);   // 승강장 90초 지남 · 3170 은 성수에 선 채 「전역 도착」
  assert.match(view().title, /2호선 교대 방면 타는 곳으로/);
  assert.equal(rideAlong.rideTrain({id: '2호선:3170'}), true, '첫 열차 3170 을 고름');
  // 3170 이 성수에서 번호를 바꾸는 동안 줄에서 빠짐 — 줄 첫 열차는 한양대 쪽 2172
  rows = [row('2172', 230, '3분 50초 후')];
  plans.splice(0, 1);
  await sec(45);
  assert.match(view().title, /2호선 교대 방면 타는 곳으로/, '한양대 쪽 2172 를 탄 것으로 넘기지 않는다(기다리기 그대로)');
  // 새 번호 3206 이 성수를 떠나 줄에 나옴 → 건대입구에 들어옴
  plans.push({id: '2호선:3206', seq: [{id: 12}, {id: 13}, {id: 14}, {id: 15}], cum: [0, 1000, 2000, 3000]});
  rows = [row('3206', 80, '전역 출발'), row('2172', 150, '2분 30초 후')];
  await sec(25);
  assert.match(view().title, /2호선 교대 방면 타는 곳으로/);
  assert.equal(rideAlong.rideTrain({id: '2호선:3206'}), true, '새 번호 3206 을 고름');
  dist.set('2호선:3206', 1000); rows = [row('3206', 0, '건대입구 도착'), row('2172', 150, '2분 30초 후')];
  await sec(25);
  assert.equal(view().title, '교대에서 내려요');
  assert.equal(rideAlong.rideTrain({id: '2호선:3206'}), true, '건대입구에 들어온 3206 을 탄다');
  assert.equal(rideAlong.rideTrain({id: '2호선:2172'}), false);
});
