// 마지막 걷기의 도착 시각(2026-12-17 사용자 「내리고 다시 걷는 길에 시간을 다시 계산하는 그 기준에 맞춰야」): 잠금 화면 · 맡기기 · 공유가 앱 카드와 같은
// 「지금 + 남은 걷기」의 목적지 시각이 된다. 앞이면 웹이 준 값, 폰이 잠긴 동안은 앱이 받은 위치로 같은 웹 함수(walkGoalMs)가 낸 값.
// 실제 bridge · rideLock · liveActivity 를 돌리고 바깥만 가짜로 둔다. 좌표는 지어낸 것(0도 부근 곧은 길). 실행: app/ 에서 npm test
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// 네이티브 흉내: LiveActivityModule.swift update 와 같은 규칙(title null = 글 그대로 · arrivalAt null = 시각 · 이름 그대로)
globalThis.fakeActivity = {
  nextId: 1, card: null, ended: null,
  module: {
    isEnabled: () => true,
    async start(destination, state) { fakeActivity.card = { destination, ...JSON.parse(state) }; return { id: `act-${fakeActivity.nextId++}`, ended: [] }; },
    async update(title, arrivalAt, arrivalName) {
      const before = { ...fakeActivity.card };
      await new Promise((resolve) => setImmediate(resolve));   // 읽고 쓰는 사이 — 겹쳐 부르면 앞 것을 덮는다
      if (title !== null) before.title = title;
      if (arrivalAt !== null) Object.assign(before, { arrivalAt, arrivalName });
      fakeActivity.card = before;
    },
    async end(state) { fakeActivity.ended = state && JSON.parse(state); fakeActivity.card = null; return []; },
    status: () => fakeActivity.card && { state: 'active', ...fakeActivity.card },
    addListener(event, listener) { fakeActivity[event] = listener; return { remove() {} }; },
  },
};
globalThis.fakeAppState = { current: 'active', listeners: [] };
const go = (state) => { fakeAppState.current = state; for (const listener of fakeAppState.listeners) listener(state); };

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",
  expo: 'export const requireOptionalNativeModule = () => globalThis.fakeActivity.module;',
  'react-native': 'export const Platform = { OS: "ios" }; export const AppState = { get currentState() { return globalThis.fakeAppState.current; }, addEventListener: (event, listener) => { globalThis.fakeAppState.listeners.push(listener); return { remove() {} }; } };',
  react: 'export const useSyncExternalStore = () => true;',
  'expo-secure-store': 'export const getItem = () => null; export const setItem = () => undefined;',
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
  // 공유 · 안드로이드 · 뒤 위치는 이 시험의 대상이 아니다
  './androidRide': 'export const followAndroidLeg = () => {}; export const followAndroidLockedPlace = () => {};',
  './rideShare': 'export const rideShare = { holding(on) { globalThis.shareHolds.push({ on, ...globalThis.sharedLeg }); } }; export const rideShareLeg = (now) => { globalThis.sharedLeg = now; globalThis.shareLegs++; }; export const sharedHomeWalk = async () => { throw new Error("iOS 는 공유를 조회하지 않는다"); };',
  './rideBackground': 'export const onRideFix = (listener) => { globalThis.sendFix = listener; }; export const rideBackgroundArrived = () => { globalThis.lockArrived = true; };',
  '../data/exits': 'export const loadExitSpots = async () => [];',
  '../data/stations': 'export const loadStations = async () => [];',
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const typed = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    return nextLoad(url, context);
  },
});

const puts = [];
globalThis.shareHolds = [];   // 공유 붙들기를 부른 순간 공유가 쥔 시각
globalThis.shareLegs = 0;
globalThis.fetch = async (url, init) => {
  if (init.method === 'PUT') puts.push(JSON.parse(init.body));
  return new Response(init.method === 'PUT' ? '{"ok":true}' : null, { status: init.method === 'PUT' ? 200 : 204 });
};

const seoul = (clock) => Date.parse(`2026-12-17T${clock}:00+09:00`) / 1000;
mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: seoul('08:00') * 1000 });
const { setLang, setPublicWords } = await import('../../web/i18n/index.mts');
setLang('ko');
const live = await import('../src/map/liveActivity.ts');
const lock = await import('../src/map/rideLock.ts');
const { parseMapMessage } = await import('../src/map/bridge.ts');


// 0도 부근 북쪽으로 곧은 길 600m · 600초(승강장 90초 + 걷기 510초 = 약 1.18 m/s) — 열차 08:14 도착 계획 → 걷기 10분 → 목적지 08:24
const M_LAT = 1 / 111_195;
const spotAt = (metres) => [0, metres * M_LAT];
const PLAN = { arrives: '08:24', legs: [
  { type: 'ride', line: '2호선', from: '선릉', to: '교대', arrives: '08:14', stations: [1, 2] },
  { type: 'walk', seconds: 600, metres: 600, path: [spotAt(0), spotAt(300), spotAt(600)] },
] };
const RIDE = { leg: 0, step: 'ride', trainNo: '2호선:2234', alightAt: seoul('08:18') };
const WALK = { leg: 1, step: 'walk', trainNo: null, alightAt: seoul('08:28') };
const card = (title, more = {}) => ({ title, sub: '', image: '', detour: false, flip: false, following: true, ...more });
const settle = async () => { for (let round = 0; round < 12; round++) await new Promise((resolve) => setImmediate(resolve)); };
const shown = () => [fakeActivity.card.arrivalAt, fakeActivity.card.arrivalName];
const near = (actual, clock, slackS = 60) => assert.ok(Math.abs(actual - seoul(clock)) <= slackS, `${new Date(actual * 1000).toISOString()} 는 ${clock} 근처여야 한다`);
async function leg(now) {
  const message = parseMapMessage(JSON.stringify({ type: 'rideLeg', now }));
  assert.ok(message);
  lock.followWebLeg(message.now);
  await settle();
}
async function startRide(now, clock) {
  go('active');
  await leg(null);
  live.endRideActivity();
  lock.setLockRide(null);
  mock.timers.setTime(seoul(clock) * 1000);
  lock.setLockRide(PLAN);
  await leg(now);
  live.followRideCard(card('타고 가기'), PLAN, '서울숲');
  await settle();
  fakeActivity.onPushToken({ activityId: `act-${fakeActivity.nextId - 1}`, token: 'aa'.repeat(32) });
  await settle();
}
async function fix(metres) {
  const [longitude, latitude] = spotAt(metres);
  sendFix({ longitude, latitude, timestamp: Date.now(), accuracy: 5 });
  await settle();
}
// 잠근 채 걷기: from m 부터 stepS 초마다 speed m/s
async function walk(from, seconds, speed, stepS = 5) {
  for (let passed = stepS; passed <= seconds; passed += stepS) {
    mock.timers.tick(stepS * 1000);
    await fix(from + passed * speed);
  }
  return from + seconds * speed;
}
// 서버가 잠금 화면을 마지막 걷기로 넘김(푸시)
const serverWalks = (clock) => Object.assign(fakeActivity.card, { step: 'walk', leg: 1, arrivalAt: seoul(clock), arrivalName: null });

test('한 줄: 타는 중 → 내림 → 걷기 → 도착 — 잠금 화면 · 맡기기가 계획 시각(08:24)으로 튀지 않는다', async () => {
  await startRide(RIDE, '08:10');
  assert.deepEqual(shown(), [seoul('08:18'), '교대역']);
  mock.timers.setTime(seoul('08:18') * 1000);
  await leg(WALK);
  assert.deepEqual(shown(), [seoul('08:28'), null], '4분 늦게 내림');
  assert.deepEqual([puts.at(-1).leg, puts.at(-1).alightAt], [1, seoul('08:28')]);
  await leg({ ...WALK, alightAt: seoul('08:26') });
  assert.deepEqual(shown(), [seoul('08:26'), null], '빨리 걸음');
  live.followRideCard(card('슝 도착!', { done: true }), PLAN, '서울숲');
  await settle();
  assert.deepEqual([fakeActivity.ended.step, fakeActivity.ended.arrivalAt, fakeActivity.ended.arrivalName], ['done', seoul('08:26'), null]);
});

for (const [name, speed, clock] of [['빨리 걸으면 당겨진다', 2, '08:24'], ['천천히 걸으면 밀린다', 0.8, '08:32']]) {
  test(`폰이 잠긴 채 걷기: ${name}`, async () => {
    await startRide(WALK, '08:18');
    go('background');
    await walk(0, 120, speed);
    near(fakeActivity.card.arrivalAt, clock);
    assert.equal(fakeActivity.card.arrivalName, null);
    assert.deepEqual([puts.at(-1).leg, puts.at(-1).step, puts.at(-1).hold], [1, 'walk', true]);
    assert.equal(puts.at(-1).alightAt, fakeActivity.card.arrivalAt, '맡기기 = 잠금 화면');
    assert.equal(globalThis.sharedLeg.alightAt, fakeActivity.card.arrivalAt, '공유 = 잠금 화면');
  });
}

test('계획대로 걸으면 시각 · 요청이 그대로다(1분 알림만)', async () => {
  await startRide(WALK, '08:18');
  go('background');
  const count = puts.length;
  await walk(0, 180, 600 / 510);
  assert.deepEqual(shown(), [seoul('08:28'), null]);
  assert.ok(puts.length - count <= 3, `3분에 ${puts.length - count}번`);
});

test('걷다 서 있으면 서 있는 만큼 밀린다 · 시각은 1분에 한 번만 바뀐다', async () => {
  await startRide(WALK, '08:18');
  go('background');
  await walk(0, 60, 600 / 510);
  const times = new Set();
  for (let passed = 0; passed < 110; passed += 10) { mock.timers.tick(10_000); await settle(); times.add(shown()[0]); }
  near(shown()[0], '08:30', 70);
  assert.ok(times.size <= 3, `${times.size}번 바뀜`);
});

test('웹이 걷는 길을 다시 찾았으면 잠긴 뒤에도 새 길로 셈한다', async () => {
  await startRide(WALK, '08:18');
  const again = { seconds: 1020, metres: 1200, path: [spotAt(0), spotAt(1200)] };   // 두 배 긴 길 — 승강장 시간 없이 17분
  await leg({ ...WALK, alightAt: seoul('08:35'), walk: again });
  go('background');
  await walk(0, 60, 1200 / 1020);
  near(shown()[0], '08:35', 5);
  live.followRideCard(card('타고 가기 '), PLAN, '서울숲');
  assert.equal('walk' in puts.at(-1), false, '새 길은 서버로 보내지 않는다');
});

test('다리 rideLeg: 다시 찾은 길(walk)은 모양이 맞을 때만 받는다', () => {
  const parse = (walk) => parseMapMessage(JSON.stringify({ type: 'rideLeg', now: { ...WALK, walk } })).now.walk;
  const good = { seconds: 60, metres: 70, path: [[0, 0], [0, 0.001]] };
  assert.deepEqual(parse(good), good);
  for (const bad of [null, {}, { ...good, path: [[0, 0]] }, { ...good, path: [[0, 0], ['0', 1]] }, { ...good, seconds: '60' }]) assert.equal(parse(bad), undefined);
});

test('위치가 끊기면 마지막 값을 두고 붙들기를 푼다 — 푸는 맡기기에도 그 값을 싣는다', async () => {
  await startRide(WALK, '08:18');
  go('background');
  await walk(0, 120, 2);
  mock.timers.tick(125_000);
  await settle();
  const [last] = shown();
  mock.timers.tick(300_000);
  await settle();
  assert.equal(shown()[0], last);
  assert.deepEqual(['hold' in puts.at(-1), puts.at(-1).alightAt], [false, last]);
});

test('탄 채 잠갔다 내림: 서버가 마지막 걷기로 넘기고 위치가 그 길 위면 앱이 이어받아 시각을 낸다', async () => {
  await startRide(RIDE, '08:10');
  go('background');
  mock.timers.setTime(seoul('08:18') * 1000);
  await fix(0);
  assert.notEqual(puts.at(-1).step, 'walk', '서버가 넘기기 전에는 앱이 내림을 정하지 않는다');
  serverWalks('08:28');
  await walk(0, 120, 2);
  near(shown()[0], '08:24');
  assert.deepEqual([puts.at(-1).leg, puts.at(-1).step, puts.at(-1).alightAt], [1, 'walk', shown()[0]]);
  const [walked] = shown();
  // 앱을 다시 연다: 웹은 아직 지난 타기 — 따라올 때까지 걷는 자리를 덮지 않는다
  const count = puts.length;
  go('active');
  await leg({ ...RIDE, alightAt: seoul('08:19') });
  assert.deepEqual([puts.slice(count).some((body) => body.step === 'ride'), shown()[0], globalThis.sharedLeg.step], [false, walked, 'walk']);
  await leg({ ...WALK, alightAt: walked });
  assert.deepEqual([puts.at(-1).step, puts.at(-1).alightAt], ['walk', walked]);
  const after = puts.length;
  mock.timers.tick(6000);
  await settle();
  assert.equal(puts.slice(after).some((body) => body.step === 'ride'), false, '모아 둔 지난 자리는 버린다');
});

test('길에서 먼 위치면 서버가 걷기로 넘겼어도 이어받지 않는다(아직 열차 안일 수 있다)', async () => {
  await startRide(RIDE, '08:10');
  go('background');
  serverWalks('08:28');
  const count = puts.length;
  sendFix({ longitude: 0.01, latitude: 0, timestamp: Date.now(), accuracy: 5 });
  await settle();
  assert.equal(puts.slice(count).some((body) => body.step === 'walk'), false);
});

test('탄 채 잠갔다 앱을 열면 공유는 웹이 자리를 알릴 때까지 지난 타기를 다시 붙들지 않는다 · 5초 지나도 그대로면 붙든다', async () => {
  await startRide(RIDE, '08:10');
  go('background');
  mock.timers.tick(10_000);
  globalThis.shareHolds.length = 0;
  go('active');
  await settle();
  assert.deepEqual(globalThis.shareHolds, []);
  await leg(WALK);
  assert.deepEqual(globalThis.shareHolds.at(-1), { on: true, ...WALK });
  await leg(RIDE);
  go('background');
  mock.timers.tick(10_000);
  globalThis.shareHolds.length = 0;
  go('active');
  mock.timers.tick(5000);
  await settle();
  assert.deepEqual([globalThis.shareHolds.at(-1)?.on, globalThis.shareHolds.at(-1)?.step], [true, 'ride']);
});

test('잠긴 사이 서버가 걷기로 넘긴 시각은 앱을 열어 바로 도착해도 계획 시각으로 안 돌아간다', async () => {
  await startRide(RIDE, '08:10');
  go('background');
  serverWalks('08:27');
  go('active');
  live.followRideCard(card('슝 도착!', { done: true }), PLAN, '서울숲');
  await settle();
  assert.equal(fakeActivity.ended.arrivalAt, seoul('08:27'));
});

// 앱을 다시 열었는데 웹이 5초 넘게 지난 타기에 머문다(위치 · 열차 소식을 다시 받는 중) — adopted: 잠긴 동안 앱이 위치로 걷기를 이어받았나
for (const adopted of [true, false]) {
  test(`서버가 걷기로 넘긴 뒤 앱을 열면 웹이 5초 넘게 타는 중이어도 걷기 시각을 덮지 않는다(${adopted ? '앱도 이어받음' : '서버만 넘김'})`, async () => {
    await startRide(RIDE, '08:10');
    go('background');
    mock.timers.setTime(seoul('08:18') * 1000);
    serverWalks('08:28');
    if (adopted) await walk(0, 60, 600 / 510);
    const [walked] = shown(), count = puts.length;
    go('active');
    await leg({ ...RIDE, alightAt: seoul('08:19') });
    for (let passed = 0; passed < 25; passed += 5) { mock.timers.tick(5000); await settle(); }
    assert.deepEqual([shown(), puts.slice(count).some((body) => body.step === 'ride'), globalThis.sharedLeg.step], [[walked, null], false, 'walk']);
    await leg({ ...WALK, alightAt: seoul('08:27') });
    assert.deepEqual([shown()[0], puts.at(-1).step, puts.at(-1).alightAt], [seoul('08:27'), 'walk', seoul('08:27')]);
  });
}

for (const again of [{ ...RIDE, alightAt: seoul('08:19') }, null]) {
  test(`30초를 기다려도 웹이 타는 중이면 앱 카드에 맞춘다 — 서버가 일찍 넘긴 것(${again ? '웹이 새 시각을 보냄' : '웹이 보낸 것 없음'})`, async () => {
    await startRide(RIDE, '08:10');
    go('background');
    serverWalks('08:24');
    go('active');
    if (again) await leg(again);
    mock.timers.tick(30_000);
    await settle();
    const { alightAt } = again ?? RIDE;
    assert.deepEqual([shown(), puts.at(-1).step, puts.at(-1).alightAt, globalThis.sharedLeg.step], [[alightAt, '교대역'], 'ride', alightAt, 'ride']);
  });
}

test('기다리는 사이 다시 잠갔다 열어도 걷기에 갇히지 않는다 — 웹이 계속 타는 중이면 30초 뒤 앱 카드에 맞춘다', async () => {
  await startRide(RIDE, '08:10');
  go('background');
  serverWalks('08:24');
  go('active');
  mock.timers.tick(10_000);
  const count = puts.length;
  go('background');
  mock.timers.tick(60_000);
  await settle();
  assert.equal(puts.slice(count).some((body) => body.step === 'ride'), false);
  go('active');
  mock.timers.tick(30_000);
  await settle();
  assert.deepEqual([shown(), puts.at(-1).step, globalThis.sharedLeg.step], [[RIDE.alightAt, '교대역'], 'ride', 'ride']);
});
