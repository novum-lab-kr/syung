// 타고 가기(web/ui/ride_along.mts) — 지하철 → 지하철 갈아타기를 기다리다 화면을 숨겼다(앱 백그라운드) 돌아왔을 때(2026-12-03 사용자 · 가짜 GPS:
//  「그냥 그자리 머물러있고 열차 6분 뒤 다음 10분 뒤 이렇게 바뀌었어」). 숨은 동안 탈 열차가 들어왔다 떠났는데 기다리기에 머물고 다음 열차로 바뀌었다.
//  곧 올 열차 줄의 남은 초는 eta 가 없으면 글(「[N]번째 전역」 → N×120초 — ui/popups arrivalRank)로만 셈해 시간이 지나도 줄지 않는다.
//  다시 보인 첫 tick 이 숨기 전에 받은 줄로 탈 열차의 올 때를 「지금 + 남은 초」로 다시 써, 새 줄에서 그 열차가 빠져도 올 때가 지나 사라진 것(trainGone)으로 안 봤다
import test from 'node:test';
import assert from 'node:assert/strict';

const listeners = [];
globalThis.document = {hidden: false, addEventListener: (type, listener) => { if (type === 'visibilitychange') listeners.push(listener); },
  createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const setHidden = hidden => { document.hidden = hidden; for (const listener of listeners) listener(); };
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const at = minutes => { const time = new Date(Date.now() + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
const CITY_HALL = [126.9770, 37.5658], SEOUL = [126.9723, 37.5563];
// 남은 초: ui/popups arrivalRank 와 같은 셈(eta 가 있으면 받은 뒤 지난 만큼 깎고, 없으면 글로 — 글은 시간이 지나도 그대로)
const rank = (row, clock) => {
  if (row.eta > 0) return Math.max(0, row.eta - (clock - row.gotAt) / 1000);
  if (/도착|진입/.test(row.message) && !/전역/.test(row.message)) return 0;
  const count = Number((row.message.match(/\[(\d+)\]/) ?? [])[1]);
  return count ? count * 120 : /전역/.test(row.message) ? 90 : 600;
};
const row4 = (trainNo, message) => ({line: '4호선', direction: '하행', destination: '오이도', trainNo, eta: 0, message, receivedAt: null});

function setup(context) {
  let clock = Date.now();
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [];
  Date.now = () => clock;
  // 서울역 4호선 하행 줄(위치로 채운 줄처럼 eta 0 · 글만): 처음엔 4401 이 두 역 전 · 4403 이 다섯 역 전
  const board = {rows4: [row4('4401', '[2]번째 전역 (회현)'), row4('4403', '[5]번째 전역 (동대문)')]};
  globalThis.fetch = async url => {
    const gotAt = clock, rows = String(url).includes(encodeURIComponent('서울역')) ? board.rows4
      : [{line: '1호선', direction: '하행', destination: null, trainNo: '0097', eta: 120, message: '전역 출발', receivedAt: null}];
    return {json: async () => ({arrivals: rows.map(row => ({...row, gotAt}))})};
  };
  // 지도 예측: 0097(1호선) 시청 → 서울역 → 남영 · 4401(4호선)은 고를 때 아직 멀어 차례에 서울역이 없다(앞 역들만)
  const dist = new Map([['1호선:0097', 0], ['4호선:4401', 0]]);
  const plans = [
    {id: '1호선:0097', seq: [{id: 0}, {id: 1}, {id: 2}, {id: 3}], cum: [0, 1000, 2000, 3000]},
    {id: '4호선:4401', seq: [{id: 20}, {id: 21}], cum: [0, 1000]},
  ];
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 195, y: 300}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on() {}},
    planner: {plans}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: SEOUL[0], lat: SEOUL[1]}), arrivalRank: row => rank(row, clock),
    byId: new Map([[1, {lat: CITY_HALL[1], lon: CITY_HALL[0], name: '시청'}], [2, {lat: SEOUL[1], lon: SEOUL[0], name: '서울역'}], [3, {lat: 37.5547, lon: 126.9707, name: '남영'}]]),
    animFrame: [], drawRideCard: (_host, view) => { views.push(view); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; document.hidden = false; });
  // 시청에서 1호선을 타고 서울역에서 4호선으로 갈아탄다(사이 걷기 구간 없음 · 환승 30초)
  const plan = {arrives: at(30), legs: [
    {type: 'ride', line: '1호선', from: '시청', to: '서울역', departs: at(-5), arrives: at(5), direction: '하행', stops: 1, wait: 60, stations: [1, 2], trainNo: '0097'},
    {type: 'ride', line: '4호선', from: '서울역', to: '남영', departs: at(20), arrives: at(25), direction: '하행', stops: 1, wait: 60, stations: [2, 3], trainNo: null, transfer: 30},
  ]};
  const pass = seconds => { clock += seconds * 1000; };
  const sec = async count => { for (let index = 0; index < count; index++) { pass(1); context.mock.timers.tick(1000); await settle(); } };
  return {rideAlong, plan, plans, board, dist, pass, sec, view: () => views.at(-1), timers: context.mock.timers};
}

// 0097 을 타고 서울역에 내려 4호선 기다리기 · 4401 을 고른 채로
async function waitAtSeoul({rideAlong, plan, dist, pass, sec, view}) {
  rideAlong.start(plan, '남영');
  await settle();
  pass(100); dist.set('1호선:0097', 1300); await sec(1); await sec(31);   // 0097 이 시청을 떠남 · 위치 없음 → 탄 것
  assert.equal(view().title, '서울역에서 내려요');
  dist.set('1호선:0097', 2000);   // 서울역 도착 → 4호선 기다리기
  await sec(1);
  await sec(40);   // 환승 30초가 지나 승강장 도착
  assert.equal(view().title, '4호선 남영 방면 타는 곳으로');
  assert.equal(view().sub, '승강장 도착 · 열차 4분 뒤 · 다음 10분 뒤', '4401(두 역 전 · 4분)을 고른 채');
}
// 숨은 동안 4401 이 서울역에 들어왔다 떠났다: 새 줄은 다음 열차들 · 지도 예측의 4401 은 서울역 다음(남영 → 숙대입구)으로
function trainPassedWhileHidden({board, plans, dist}) {
  board.rows4 = [row4('4403', '[3]번째 전역 (혜화)'), row4('4405', '[5]번째 전역 (성신여대입구)')];
  plans[1] = {id: '4호선:4401', seq: [{id: 3}, {id: 22}], cum: [0, 1000]};
  dist.set('4호선:4401', 300);
}

test('앱이 멈춘 동안(숨김 중 tick 없음) 탈 열차가 지나갔으면 다시 보일 때 그 열차를 탄 것으로 — 다음 열차(6분 뒤)로 바꾸지 않는다', async context => {
  const ctx = setup(context), {pass, sec, view} = ctx;
  await waitAtSeoul(ctx);
  setHidden(true);
  pass(300);   // 앱 백그라운드: 웹뷰 JS 가 멈춰 숨은 동안 tick 이 한 번도 돌지 않는다
  trainPassedWhileHidden(ctx);
  setHidden(false);
  await settle();
  await sec(1);
  assert.equal(view().title, '남영에서 내려요', '숨은 동안 지나간 4401 을 탄 것으로');
});

test('숨은 동안 5초 tick 이 돌았어도(브라우저 탭) 같다', async context => {
  const ctx = setup(context), {pass, sec, view, timers} = ctx;
  await waitAtSeoul(ctx);
  setHidden(true);
  for (let count = 0; count < 60; count++) { pass(5); timers.tick(5000); await settle(); }   // 숨은 동안 5초마다 판정(받기는 멈춤)
  trainPassedWhileHidden(ctx);
  setHidden(false);
  await settle();
  await sec(1);
  assert.equal(view().title, '남영에서 내려요');
});

test('숨은 동안 탈 열차가 아직 안 왔으면 다시 보여도 그 열차를 그대로 기다린다', async context => {
  const ctx = setup(context), {board, pass, sec, view} = ctx;
  await waitAtSeoul(ctx);
  setHidden(true);
  pass(30);
  board.rows4 = [row4('4401', '전역 출발'), row4('4403', '[4]번째 전역 (동대문)')];
  setHidden(false);
  await settle();
  await sec(1);
  assert.equal(view().title, '4호선 남영 방면 타는 곳으로');
  assert.match(view().sub, /^승강장 도착 · 열차 (곧|1분|2분)/);
});
