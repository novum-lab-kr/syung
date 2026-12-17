// 타는 중 내릴 역 시각(2026-12-17 — 앱 카드 · 잠금 화면 · 공유 화면이 4분쯤 달랐다): 탄 열차의 마지막 소식으로 셈해 카드 글 · 앱 다리 · 공유에 같은 시각을 쓴다.
//  셈 규칙은 서버 journey_graph.alight_time 과 같다(tests/test_ride_activity.py) · 엔진은 실제 web/ui/ride_along.mts
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');
const lib = await import('../web/lib/ride-along.mts');

const NOW = 1_800_000_000_000, MIN = 60_000, ROAD = [10, 20, 30, 40];
const hop = () => 120;
const news = (station, status, extra = {}) => ({station, status, atMs: NOW - 30_000, express: false, standS: 50, departsAtMs: null, ...extra});
const secs = row => { const at = lib.alightMs(row, ROAD, hop, NOW); return at === null ? null : (at - NOW) / 1000; };

test('셈: 진입 · 도착 · 출발 · 전역 출발 — 소식 때부터 남은 역 사이 시간', () => {
  assert.equal(secs(news(20, '출발')), -30 + 240);
  assert.equal(secs(news(20, '도착')), -30 + 50 + 240);
  assert.equal(secs(news(20, '진입')), -30 + 75 + 240);
  assert.equal(secs(news(20, '전역출발')), -30 + 360, '전역 출발은 앞 역을 떠난 것');
  assert.equal(secs(news(40, '도착')), -30, '내릴 역에 닿았으면 그때');
  assert.equal(secs(news(40, '진입')), 0, '닿을 때가 지났는데 아직 진입이면 지금');
  assert.equal(secs(news(20, '출발', {atMs: NOW - 10 * MIN})), 120, '다음 역 소식이 늦으면 지금 그 역을 떠난 것으로');
  assert.equal(secs(news(20, '출발', {atMs: NOW + 5 * MIN})), 240, '앞선 시계의 소식은 지금으로');
});

test('셈: 종착역에서 출발을 기다리는 열차는 떠날 때부터 · 떠날 때가 서 있는 시간보다 이르면 서 있는 시간', () => {
  assert.equal(secs(news(10, '도착', {departsAtMs: NOW + 11 * MIN})), 660 + 360);
  assert.equal(secs(news(10, '도착', {departsAtMs: NOW - 5 * MIN})), -30 + 50 + 360);
  assert.equal(secs(news(10, '출발', {departsAtMs: NOW + 11 * MIN})), -30 + 360, '이미 떠났으면 쓰지 않는다');
});

test('셈: 낼 수 없으면 null — 급행 · 모르는 상태 · 구간 밖 · 첫 역의 전역 출발 · 소식 때 · 역 사이 시간 모름', () => {
  for (const row of [news(20, '출발', {express: true}), news(20, '운행중'), news(20, ''), news(99, '도착'), news(10, '전역출발'), news(20, '출발', {atMs: NaN})]) assert.equal(secs(row), null, JSON.stringify(row));
  assert.equal(lib.alightMs(news(20, '출발'), ROAD, from => from === 30 ? null : 120, NOW), null);
});

test('앞 값과 1분 안쪽으로 다르면 그대로 · 1분부터 바꾼다', () => {
  assert.equal(lib.nextAlightMs(NOW, NOW + 59_999), NOW);
  assert.equal(lib.nextAlightMs(NOW, NOW + MIN), NOW + MIN);
  assert.equal(lib.nextAlightMs(NOW, NOW - MIN), NOW - MIN);
});

// ---- 엔진: 시청(1) → 서울역(2) → 남영(3) 1호선 하행, 0097 을 타고 서울역으로 가는 중
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const CITY_HALL = [126.9770, 37.5658], SEOUL = [126.9723, 37.5563], MINE = '1호선:0097', OTHER = '1호선:0101';
async function riding(context) {
  let onFix = null, clock = Math.floor(Date.now() / MIN) * MIN;
  const text = ms => { const at = new Date(ms); return [at.getHours(), at.getMinutes()].map(part => String(part).padStart(2, '0')).join(':'); }, planMs = clock + 12 * MIN, state = {news: new Map(), hops: () => 120, freshAt: () => clock};
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [], acts = [], legs = [], dist = new Map([[MINE, 0], [OTHER, 3000]]);
  Date.now = () => clock;
  globalThis.fetch = async () => ({json: async () => ({arrivals: [{line: '1호선', direction: '하행', destination: null, trainNo: '0097', eta: 120, message: '전역 출발', receivedAt: null}]})});
  const seq = [{id: 0}, {id: 1}, {id: 2}, {id: 3}], cum = [0, 1000, 2000, 3000], station = ([lon, lat], name) => ({lat, lon, name});
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans: [{id: MINE, seq, cum}, {id: OTHER, seq, cum}], alightNews: plan => state.news.get(plan.id) ?? null, hopSeconds: (_line, from, to) => state.hops(from, to)}, feedFreshAt: () => state.freshAt(),
    trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: SEOUL[0], lat: SEOUL[1]}), arrivalRank: row => row.eta,
    byId: new Map([[1, station(CITY_HALL, '시청')], [2, station(SEOUL, '서울역')], [3, station([126.9707, 37.5547], '남영')]]),
    animFrame: [], drawRideCard: (_host, view, actions) => { views.push(view); acts.push(actions); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}}, legState: now => legs.push(now),
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; document.hidden = false; });
  const fix = ([longitude, latitude]) => onFix({coords: {longitude, latitude, accuracy: 10}});
  fix(CITY_HALL);
  rideAlong.start({arrives: text(planMs + 10 * MIN), legs: [{type: 'ride', line: '1호선', from: '시청', to: '남영', departs: text(clock - 5 * MIN), arrives: text(planMs), direction: '하행', stops: 2, wait: 60, stations: [1, 2, 3], trainNo: '0097'}]}, '회사');
  await settle();
  assert.equal(legs.at(-1).step, 'wait'); assert.equal(legs.at(-1).alightAt, null, '기다리기는 null 을 싣는다');
  clock += 100_000; dist.set(MINE, 1000); fix(CITY_HALL);
  const tick = (seconds = 1) => { clock += seconds * 1000; context.mock.timers.tick(1000); };
  dist.set(MINE, 1300); tick();
  assert.equal(legs.at(-1).step, 'ride');
  const view = () => views.at(-1);
  return {
    planMs, text, state, tick, legs, dist, pick: id => acts.at(-1).pick(id),
    // 그 열차가 계획보다 lateMs 늦게 닿게: 지금 시청을 떠났고 역 사이 시간이 그만큼
    late(id, lateMs) { const atMs = clock; state.news.set(id, {station: 1, status: '출발', atMs, express: false, standS: 50, departsAtMs: null}); state.hops = from => from === 2 ? 60 : (planMs + lateMs - atMs) / 1000 - 60; },
    shows(ms, why) {
      assert.match(view().sub, new RegExp(`${text(ms)}$`), why);
      assert.ok(view().info.talk.sub.some(part => part.text === text(ms)), why);
    },
  };
}

test('타는 중 정시: 카드는 계획 시각 · 다리에도 같은 시각(초)', async context => {
  const ride = await riding(context);
  assert.equal(ride.legs.at(-1).alightAt, null, '셈한 적이 없으면 null');
  ride.shows(ride.planMs);
  ride.late(MINE, 40_000); ride.tick();
  ride.shows(ride.planMs, '1분 안쪽이면 계획 시각 그대로');
  assert.equal(ride.legs.at(-1).alightAt, ride.planMs / 1000);
});

test('타는 중 4분 늦음: 카드 글 · 다리가 4분 뒤 시각으로', async context => {
  const ride = await riding(context);
  ride.late(MINE, 4 * MIN); ride.tick();
  ride.shows(ride.planMs + 4 * MIN);
  assert.equal(ride.legs.at(-1).alightAt, (ride.planMs + 4 * MIN) / 1000);
});

test('낼 수 없으면 마지막 값 · 자료가 3분 넘게 묵거나 화면이 숨으면 다리에는 null(서버가 셈한다)', async context => {
  const ride = await riding(context);
  ride.late(MINE, 4 * MIN); ride.tick();
  const lateMs = ride.planMs + 4 * MIN;
  ride.state.news.set(MINE, {station: 1, status: '운행중', atMs: 0, express: false, standS: 50, departsAtMs: null}); ride.tick();
  ride.shows(lateMs); assert.equal(ride.legs.at(-1).alightAt, lateMs / 1000);
  const old = Date.now(); ride.state.freshAt = () => old; ride.late(MINE, 8 * MIN); ride.tick(181);
  ride.shows(lateMs, '묵은 자료로는 셈하지 않는다'); assert.equal(ride.legs.at(-1).alightAt, null);
  ride.state.freshAt = () => Date.now(); document.hidden = true; ride.tick();
  assert.equal(ride.legs.at(-1).alightAt, null);
});

test('다른 열차로 바꾸면 앞 열차의 시각을 버리고 새 열차로 셈한다 · 새 열차를 셈할 수 없으면 계획 시각', async context => {
  const ride = await riding(context);
  ride.late(MINE, 4 * MIN); ride.tick(); ride.shows(ride.planMs + 4 * MIN);
  ride.dist.set(OTHER, 1200); ride.pick(OTHER); ride.tick();   // 목록의 0101 을 누름 · 아직 내릴 역 전
  assert.equal(ride.legs.at(-1).trainNo, OTHER);
  assert.equal(ride.legs.at(-1).alightAt, null);
  ride.shows(ride.planMs, '앞 열차의 4분 늦음을 들고 있지 않는다');
  ride.late(OTHER, 7 * MIN); ride.tick();
  assert.equal(ride.legs.at(-1).alightAt, (ride.planMs + 7 * MIN) / 1000);
});

test('rideLegState: 걷기 · 기다리기 · 버스는 시각을 싣지 않는다(null) — 갈아타면 앞 구간 시각이 남지 않는다', () => {
  const legs = [{type: 'ride'}, {type: 'ride'}, {type: 'bus'}, {type: 'walk'}];
  assert.equal(lib.rideLegState({kind: 'ride', leg: 0}, legs, MINE, 100).alightAt, 100);
  for (const step of [{kind: 'wait', leg: 1}, {kind: 'ride', leg: 2}, {kind: 'walk', leg: 3}]) assert.equal(lib.rideLegState(step, legs, MINE, 100).alightAt, null, JSON.stringify(step));
});
