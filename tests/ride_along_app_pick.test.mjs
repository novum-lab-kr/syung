// 타고 가기 — 앱 다리에서 온 열차 고르기(rideAct pick) · 출발(rideBegin)을 실제 엔진(web/ui/ride_along.mts createRideAlong)으로(PR #211 리뷰):
//  pick 은 지금 카드 목록에 누를 수 있게 그린 다른 열차만 받는다(아무 id 나 받으면 기다리기에서 없는 열차로 「타는 중」이 됐다) ·
//  startChecked 는 타고 가기에 쓸 칸이 빠진 경로를 시작 전에 거절한다(걷기 seconds · metres 가 없으면 카드에 「NaNm · NaN분」이 떴다)
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');
const {ridePlanProblem, ridePickable} = await import('../web/lib/ride-along.mts');

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const at = minutes => { const time = new Date(Date.now() + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };
const CITY_HALL = [126.9770, 37.5658], SEOUL = [126.9723, 37.5563];
// 시청(1) → 서울역(2) → 남영(3) 1호선 하행 — 탄 열차 0097 · 같은 방향 다른 열차 0101(남영에 서 있다)
const MINE = '1호선:0097', OTHER = '1호선:0101';

function setup(context, extra = {}) {
  let onFix = null, clock = Date.now();
  context.mock.timers.enable({apis: ['setInterval']});
  const realNow = Date.now, realFetch = globalThis.fetch, views = [], acts = [], legs = [], dist = new Map([[MINE, 0], [OTHER, 3000]]);
  Date.now = () => clock;
  globalThis.fetch = async () => ({json: async () => ({arrivals: [{line: '1호선', direction: '하행', destination: null, trainNo: '0097', eta: 120, message: '전역 출발', receivedAt: null}]})});
  const seq = [{id: 0}, {id: 1}, {id: 2}, {id: 3}], cum = [0, 1000, 2000, 3000];
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: 'ACTIVE', trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans: [{id: MINE, seq, cum}, {id: OTHER, seq, cum}]}, trainPose: plan => ({dist: dist.get(plan.id) ?? 0}), trainLngLat: () => ({lng: SEOUL[0], lat: SEOUL[1]}), arrivalRank: row => row.eta,
    byId: new Map([[1, {lat: CITY_HALL[1], lon: CITY_HALL[0], name: '시청'}], [2, {lat: SEOUL[1], lon: SEOUL[0], name: '서울역'}], [3, {lat: 37.5547, lon: 126.9707, name: '남영'}]]),
    animFrame: [], drawRideCard: (_host, view, actions) => { views.push(view); acts.push(actions); }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
    legState: now => legs.push(now),
    ...extra,
  });
  context.after(() => { rideAlong.stop(); Date.now = realNow; globalThis.fetch = realFetch; });
  const fix = ([longitude, latitude]) => onFix({coords: {longitude, latitude, accuracy: 10}});
  const plan = {arrives: at(20), legs: [{type: 'ride', line: '1호선', from: '시청', to: '남영', departs: at(-5), arrives: at(10), direction: '하행', stops: 2, wait: 60, stations: [1, 2, 3], trainNo: '0097'}]};
  return {rideAlong, plan, fix, dist, legs, view: () => views.at(-1), pick: id => acts.at(-1).pick(id), pass: seconds => { clock += seconds * 1000; }, tick: () => context.mock.timers.tick(1000)};
}

test('기다리기: 카드에 없는 열차 id(없는 열차 · 지도에 있어도 목록에 안 그린 열차)는 고르지 않는다 — 기다리기 그대로', async context => {
  const {rideAlong, plan, fix, view, pick} = setup(context);
  fix(CITY_HALL);
  rideAlong.start(plan, '남영');
  await settle();
  assert.match(view().title, /타는 곳으로/);
  const before = JSON.stringify(view());
  for (const id of ['1호선:DOES_NOT_EXIST', MINE]) { pick(id); assert.equal(JSON.stringify(view()), before, `${id} — 타는 중으로 넘어가지 않는다`); }
});

test('타는 중: 정보 화면 목록에 그린 다른 열차만 고른다 · 탄 열차 · 없는 열차는 그대로', async context => {
  const {rideAlong, plan, fix, dist, view, pick, pass, tick} = setup(context);
  fix(CITY_HALL);
  rideAlong.start(plan, '남영');
  await settle();
  pass(100); dist.set(MINE, 1000); fix(CITY_HALL);   // 승강장 90초 뒤 0097 이 들어옴 → 탄 것
  dist.set(MINE, 1300); pass(1); tick();              // 시청을 떠나 서울역으로
  const mineOf = () => view().info?.list.rows.flatMap(row => row.marks ?? []).find(mark => mark.mine)?.id;
  assert.equal(mineOf(), MINE);
  assert.ok(ridePickable(view(), OTHER), '목록에 0101 단추가 있다');
  const before = JSON.stringify(view());
  for (const id of ['1호선:DOES_NOT_EXIST', MINE]) { pick(id); assert.equal(JSON.stringify(view()), before, `${id} 는 그대로`); }
  pick(OTHER);
  assert.equal(mineOf(), OTHER, '목록의 0101 을 누르면 그 열차로');
});

test('startChecked: 타고 가기에 쓸 칸이 빠진 경로는 시작 전에 거절 — 타던 길 · 카드 그대로', async context => {
  const {rideAlong, plan, fix, view} = setup(context);
  const noWalk = {arrives: at(20), legs: [{type: 'walk', path: [CITY_HALL, SEOUL]}]};
  assert.throws(() => rideAlong.startChecked(noWalk, '서울역'), /plan\.legs\[0\]\.seconds/);
  assert.equal(rideAlong.active, false, '타고 가는 중이 아니던 그대로');
  fix(CITY_HALL);
  rideAlong.startChecked(plan, '남영');
  await settle();
  const before = JSON.stringify(view());
  assert.throws(() => rideAlong.startChecked({...plan, legs: [{...plan.legs[0], stops: undefined}]}, '남영'), /stops/);
  assert.equal(rideAlong.active, true);
  assert.equal(JSON.stringify(view()), before, '타던 길 그대로');
  assert.doesNotMatch(before, /NaN/);
});

test('ridePlanProblem: 서버 응답 모양은 통과 · 걷기 seconds · metres · 탈 것 글자 · 수 · 역 · 길이 빠지면 그 칸 이름', () => {
  const walk = {type: 'walk', seconds: 300, metres: 240, path: [CITY_HALL, SEOUL]};
  const ride = {type: 'ride', line: '1호선', from: '시청', to: '남영', departs: '08:00', arrives: '08:10', direction: null, stops: 2, wait: 60, stations: [1, 2, 3]};
  const bus = {type: 'bus', route: '472', from: '가', to: '나', departs: '08:00', arrives: '08:10', toward: '개포동', stops: 3, wait: 0, path: [CITY_HALL, SEOUL]};
  assert.equal(ridePlanProblem({arrives: '08:20', legs: [walk, ride, walk, bus, walk]}), null);
  const problem = (leg) => ridePlanProblem({arrives: '08:20', legs: [leg]});
  assert.match(problem({...walk, seconds: undefined}), /legs\[0\]\.seconds/);
  assert.match(problem({...walk, metres: Number.NaN}), /legs\[0\]\.metres/);
  assert.match(problem({...ride, from: undefined}), /\.from 는 글자/);
  assert.match(problem({...ride, direction: 3}), /direction/);
  assert.match(problem({...ride, stations: [1]}), /stations/);
  assert.match(problem({...bus, toward: undefined}), /toward/);
  assert.match(problem({...bus, path: []}), /path/);
  assert.match(problem({type: 'boat'}), /type/);
  assert.match(ridePlanProblem({legs: [walk]}), /arrives/);
  assert.match(ridePlanProblem({arrives: '08:20', legs: []}), /legs/);
});

test('지금 자리(앱 다리 rideLeg · 서버 leg · step · trainNo): 걷기는 열차 없이 · 기다리기는 붙든 열차 · 탄 뒤 타는 중 · 그만두면 null', async context => {
  const {rideAlong, plan, fix, dist, legs, pass, tick} = setup(context);
  const walk = {type: 'walk', path: [[126.9790, 37.5665], CITY_HALL], seconds: 120, metres: 150, departs: at(-7), arrives: at(-5)};
  fix([126.9790, 37.5665]);
  rideAlong.start({...plan, legs: [walk, plan.legs[0]]}, '남영');
  await settle();
  assert.deepEqual(legs.at(-1), {leg: 0, step: 'walk', trainNo: null, alightAt: null});
  for (let second = 0; second < 7; second++) { fix(CITY_HALL); pass(1); tick(); }   // 역 100m 안에 5초 넘게 머묾(NEAR_HOLD_MS) → 기다리기
  await settle();
  assert.deepEqual(legs.at(-1), {leg: 1, step: 'wait', trainNo: MINE, alightAt: null}, '길찾기가 고른 0097 을 붙든다(「노선:번호」 그대로)');
  pass(100); dist.set(MINE, 1000); fix(CITY_HALL);
  dist.set(MINE, 1300); pass(1); tick();
  assert.deepEqual(legs.at(-1), {leg: 1, step: 'ride', trainNo: MINE, alightAt: null});
  rideAlong.stop();
  assert.equal(legs.at(-1), null);
});

// 개발자 기록 탑승 제목 「출발 → 도착」(2026-12-03): 출발 때 찾은 길의 출발 · 도착 이름을 기록기 begin 에 넘긴다(앱 rideBegin 에 from 이 없으면 origin null)
test('개발자 기록: start · startChecked 가 출발 · 도착 이름을 begin 에 넘긴다', async context => {
  const begun = [], log = {begin: (info, ends) => begun.push({info, ends}), judge() {}, gps() {}, end() {}, answer() {}};
  const {rideAlong, plan, fix} = setup(context, {devLog: () => log});
  fix(CITY_HALL);
  rideAlong.startChecked(plan, '남영', '시청');
  rideAlong.start(plan, '남영');
  await settle();
  assert.deepEqual(begun.map(entry => entry.ends), [{origin: '시청', dest: '남영'}, {origin: null, dest: '남영'}]);
  assert.equal(begun[0].info.mode, 'subway');
  assert.equal(begun[0].info.line, '1호선');
});
