// 타고 가기(web/ui/ride_along.mts) — 「이 길로 출발」 하자마자 지도가 내 위치로 가는가(2026-12-02 사용자 「한참있다가 내위치로가네」).
// 앱은 출발 때 시트를 닫고 카드를 그리며 곧바로 setPadding 을 보낸다 — 본체가 패딩만 옮기면(easeTo padding) 출발 때의 내 위치 이동이 끊겨
// 경로 전체 보기에 남았다(다음 새 위치가 와야 옮겼다 — 앱 위치 대역은 5 m 움직여야 새로 준다). 본체 setPadding 은 repad() 가 true 면 패딩만 옮기지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';

// ride_along 은 모듈을 읽을 때 카드 자리(div)를 body 에 붙인다 — Node 에는 document 가 없어 최소한만 흉내 낸다(ride_along_follow 와 같다)
globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const ME = [127.0605, 37.5458], FROM = [127.059, 37.5446];
const later = new Date(Date.now() + 30 * 60000), hhmm = `${String(later.getHours()).padStart(2, '0')}:${String(later.getMinutes()).padStart(2, '0')}`;
const WALK = {type: 'walk', seconds: 240, metres: 200, to: '성수', path: [FROM, [127.0578, 37.5442]]};
const plan = {arrives: hhmm, legs: [WALK]};

function setup(watchState = 'ACTIVE_LOCK') {
  let onFix = null, onMove = null, appPad = 480;
  const eased = [], geolocate = {_watchState: watchState, trigger() { geolocate._watchState = 'WAITING_ACTIVE'; }, on: (_type, listener) => { onFix = listener; }};
  const rideAlong = createRideAlong({
    map: {getZoom: () => 11.6, isMoving: () => false, project: () => ({x: 195, y: 300}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo: options => { eased.push(options); }, jumpTo() {}, on: (_type, listener) => { onMove = listener; }},
    geolocate, planner: {plans: []}, trainPose: () => ({dist: 0}), trainLngLat: () => ({lng: 0, lat: 0}), arrivalRank: () => 0, byId: new Map(), animFrame: [],
    drawRideCard() {}, look: () => 'sprout', walked() {}, ended() {}, detour() {}, cardPad: () => appPad,
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
  });
  const fix = spot => onFix({coords: {longitude: spot[0], latitude: spot[1], accuracy: 10}});
  return {rideAlong, eased, geolocate, fix, setPad: next => { appPad = next; }, moved: () => onMove({originalEvent: {}})};
}

test('출발 뒤 앱 패딩이 바뀌면 내 위치를 새 패딩으로 다시 맞춘다(패딩만 옮겨 내 위치 이동을 끊지 않는다)', context => {
  const {rideAlong, eased, fix, setPad} = setup();
  context.after(() => rideAlong.stop());
  assert.equal(rideAlong.repad(), false, '타고 가기 전에는 본체가 패딩만 옮긴다');
  fix(ME);
  rideAlong.start(plan, '강남');
  assert.deepEqual(eased.at(-1).center, ME, '출발하면 내 위치로');
  setPad(0);
  assert.equal(rideAlong.repad(), true);
  assert.deepEqual(eased.at(-1).center, ME, '시트가 닫혀도 내 위치로');
  assert.equal(eased.at(-1).zoom, 16, '따라가기 줌으로');
  assert.deepEqual(eased.at(-1).padding, {top: 0, bottom: 0, left: 0, right: 0}, '새 패딩으로');
  setPad(230);
  assert.equal(rideAlong.repad(), true);
  assert.equal(eased.at(-1).padding.bottom, 230, '카드 높이로');
});

test('손으로 지도를 옮겨 따라가기를 놓았으면 repad 는 false(본체가 패딩만 옮긴다) · 위치가 아직 없으면 출발 때 옮긴 걷는 길 처음으로', context => {
  const {rideAlong, eased, moved} = setup();
  context.after(() => rideAlong.stop());
  rideAlong.start(plan, '강남');
  assert.equal(rideAlong.repad(), true);
  assert.deepEqual(eased.at(-1).center, FROM, '걷는 길 처음');
  moved();
  assert.equal(rideAlong.repad(), false);
});

test('위치를 받는 중이면 30초 지난 마지막 위치도 내 위치로 쓴다(서 있으면 새 위치가 안 온다) · 출발이 켠 위치 받기 전의 옛 위치는 쓰지 않는다', async context => {
  const realNow = Date.now;
  context.after(() => { Date.now = realNow; });
  // 위치를 받는 중: 40초 전 위치
  const watching = setup('ACTIVE_LOCK');
  context.after(() => watching.rideAlong.stop());
  watching.fix(ME);
  Date.now = () => realNow() + 40000;
  watching.rideAlong.start(plan, '강남');
  assert.deepEqual(watching.eased.at(-1).center, ME, '경로 출발점이 아니라 내 위치로');
  watching.rideAlong.stop();
  Date.now = realNow;
  // 위치 받기가 꺼져 있었다: 40초 전 위치는 옛 위치 — 걷는 길 처음으로 가고, 켠 뒤 첫 위치가 오면 그쪽
  const off = setup('OFF');
  context.after(() => off.rideAlong.stop());
  off.fix(ME);
  Date.now = () => realNow() + 40000;
  off.rideAlong.start(plan, '강남');
  assert.deepEqual(off.eased.at(-1).center, FROM, '꺼져 있던 동안의 옛 위치는 쓰지 않는다');
  assert.equal(off.rideAlong.repad(), true);
  assert.deepEqual(off.eased.at(-1).center, FROM, '위치가 오기 전 패딩이 바뀌어도 걷는 길 처음');
});
