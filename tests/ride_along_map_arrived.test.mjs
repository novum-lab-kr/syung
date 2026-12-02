// 타고 가기 기다리기 — 곧 올 열차 줄에 없는 열차가 지도에서 탈 역에 들어왔을 때(2026-12-02 13:00 사용자 · 7호선 먹골 하행 · 가짜 GPS:
//  「슝 지도에는 열차가 와있는데 안내 메시지에는 승강장 도착 / 열차 3분 뒤 다음 9분 뒤」).
//  그때 먹골 하행 줄은 12:52 공릉에서 멈춘 7141(「4분 후 (공릉)」 · 지도에는 없음)과 7143(「10분 후 (노원)」) 두 칸뿐이었고,
//  실제로 들어온 7203(13:00:28 진입 → 13:00:48 도착 · 지도에 그려짐)은 줄에 없었다(같은 날 13:05 7205 도 앞 역 태릉입구에 와 있는데 줄에 없음).
//  고르기는 줄에서만 해 7203 을 고르지 못했고 「열차 3분 뒤」(멈춘 7141)인 채 태우지 않았다
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const at = (clock, minutes) => { const time = new Date(clock + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
// 먹골 → 중화 → 상봉 7호선 하행(좌표는 web/index.html)
const MOKGOL = [127.077744, 37.610732];
const byId = new Map([[434, {lat: MOKGOL[1], lon: MOKGOL[0], name: '먹골'}], [435, {lat: 37.602632, lon: 127.079293, name: '중화'}], [135, {lat: 37.596486, lon: 127.085585, name: '상봉'}]]);

function setup(context) {
  let onFix = null, clock = Date.now();
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [];
  Date.now = () => clock;
  // 줄은 그날 받은 모양 그대로: 멈춘 7141 은 받을 때마다 「4분 후」 · 7143 은 「10분 후」(남은 초가 줄지 않는다) — 7203 은 없다
  const rows = () => [
    {line: '7호선', direction: '하행', destination: '온수', trainNo: '7141', eta: 240, message: '4분 후 (공릉(서울산업대입구))', receivedAt: null},
    {line: '7호선', direction: '하행', destination: '석남', trainNo: '7143', eta: 600, message: '10분 후 (노원)', receivedAt: null},
  ];
  globalThis.fetch = async () => { const gotAt = clock; return {json: async () => ({arrivals: rows().map(row => ({...row, recv: gotAt}))})}; };
  // 지도 예측: 7203 은 태릉입구(433 자리 0) → 먹골(1000) → 중화 → 상봉. 7141 · 7143 은 지도에 없다. 상행 7158 은 반대쪽
  const dist = new Map([['7호선:7203', 0], ['7호선:7158', 0]]);
  const plans = [
    {id: '7호선:7203', seq: [{id: 433}, {id: 434}, {id: 435}, {id: 135}], cum: [0, 1000, 2000, 3000]},
    {id: '7호선:7158', seq: [{id: 135}, {id: 435}, {id: 434}, {id: 433}], cum: [0, 1000, 2000, 3000]},
  ];
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: MOKGOL[0], lat: MOKGOL[1]}),
    arrivalRank: row => Math.max(0, row.eta - (clock - row.recv) / 1000), byId,
    animFrame: [], drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; });
  // 가짜 GPS 재생은 기다리는 동안 탈 역 한가운데 같은 좌표를 되풀이한다(진짜 GPS 도 지하 승강장에선 마지막 위치 그대로)
  const fix = () => onFix({coords: {longitude: MOKGOL[0], latitude: MOKGOL[1], accuracy: 10}});
  const sec = async count => { for (let index = 0; index < count; index++) { clock += 1000; context.mock.timers.tick(1000); await settle(); } };
  const plan = {arrives: at(clock, 10), legs: [{type: 'ride', line: '7호선', from: '먹골', to: '상봉', departs: at(clock, 5), arrives: at(clock, 9), direction: '하행', stops: 2, wait: 60, stations: [434, 435, 135], trainNo: null}]};
  return {rideAlong, plan, fix, dist, sec, view: () => views.at(-1)};
}

test('승강장에 닿은 뒤 줄에 없는 같은 방향 열차가 지도에서 탈 역에 들어오면 그 열차를 탄 것 — 멈춘 줄(「열차 3분 뒤」)에 남지 않는다', async context => {
  const {rideAlong, plan, fix, dist, sec, view} = setup(context);
  fix();
  rideAlong.start(plan, '상봉');
  await settle(); await sec(95);
  assert.match(view().title, /7호선 상봉 방면 타는 곳으로/);
  assert.match(view().sub, /^승강장 도착 · 열차 \d분 뒤 · 다음 \d+분 뒤$/, '들어오기 전엔 그날 카드 그대로');
  dist.set('7호선:7158', 2000);   // 반대 방향 열차가 먹골에 서도 타지 않는다
  fix(); await sec(2);
  assert.match(view().title, /7호선 상봉 방면 타는 곳으로/, '반대 방향(상행) 열차는 탈 열차가 아니다');
  dist.set('7호선:7203', 1000);   // 7203 이 먹골에 들어와 섬(지도)
  fix(); await sec(2);
  assert.equal(view().title, '상봉에서 내려요', '지도에서 탈 역에 들어온 7203 을 탄 것');
  assert.equal(rideAlong.rideTrain({id: '7호선:7203'}), true, '탄 열차는 7203');
});

test('남은 걷기 1분 안에 지도에서 들어온 열차도 탄 것(#245 「남은 걷기 1분 이하면 탄다」와 같은 기준)', async context => {
  const {rideAlong, plan, fix, dist, sec, view} = setup(context);
  fix();
  rideAlong.start(plan, '상봉');
  await settle(); await sec(40);   // 남은 걷기 약 50초
  dist.set('7호선:7203', 1000);
  fix(); await sec(2);
  assert.equal(view().title, '상봉에서 내려요');
  assert.equal(rideAlong.rideTrain({id: '7호선:7203'}), true);
});

test('남은 걷기가 1분 넘을 때 이미 지도에서 들어와 있던 열차는 놓친 것 — 승강장 시간이 끝나도 그 열차로 타지 않는다(2026-11-07 규칙 그대로)', async context => {
  const {plan, fix, dist, sec, view, rideAlong} = setup(context);
  dist.set('7호선:7203', 1000);
  fix();
  rideAlong.start(plan, '상봉');
  await settle(); await sec(95);
  fix(); await sec(2);
  assert.match(view().title, /7호선 상봉 방면 타는 곳으로/, '서 있던 열차를 승강장 시간 끝에 새로 골라 타지 않는다');
});
