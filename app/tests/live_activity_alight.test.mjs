// 잠금 화면 도착 시각 맞추기(2026-12-17 사용자 「내릴 역 시각으로 맞추자」): 타는 중이면 잠금 화면의 시각 · 이름이 앱 카드와 같은 내릴 역 것이 되고,
// 걷기 · 기다리기 · 도착은 목적지다. 맡기기 본문에는 alightAt 칸을 늘 싣는다(앞 = 웹이 준 값 · 뒤 = null).
// 실제 bridge · rideLock · liveActivity 를 돌리고 바깥(네이티브 모듈 · AppState · fetch · 시계)만 가짜로 둔다. 실행: app/ 에서 npm test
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
  './rideShare': 'export const rideShare = { holding(on) { globalThis.shareHolds.push({ on, alightAt: globalThis.sharedLeg?.alightAt ?? null }); } }; export const rideShareLeg = (now) => { globalThis.sharedLeg = now; globalThis.shareLegs++; }; export const sharedHomeWalk = async () => false;',
  './rideBackground': 'export const onRideFix = () => {}; export const rideBackgroundArrived = () => {};',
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

// 선릉 → 교대(2호선 08:14) → 걷기 → 교대 → 양재(3호선 08:25) → 버스 → 목적지 08:40
const PLAN = { arrives: '08:40', legs: [
  { type: 'walk', seconds: 300 },
  { type: 'ride', line: '2호선', from: '선릉', to: '교대', arrives: '08:14' },
  { type: 'walk', seconds: 120 },
  { type: 'ride', line: '3호선', from: '교대', to: '양재', arrives: '08:25' },
  { type: 'bus', route: '9404', from: '양재역', to: '강남역12번출구', arrives: '08:38' },
] };
const card = (title) => ({ title, sub: '', image: '', detour: false, flip: false, following: true });
const settle = async () => { for (let round = 0; round < 12; round++) await new Promise((resolve) => setImmediate(resolve)); };
const shown = () => [fakeActivity.card.arrivalAt, fakeActivity.card.arrivalName];
// 웹이 보낸 글 그대로 다리를 거친다
async function leg(now) {
  const message = parseMapMessage(JSON.stringify({ type: 'rideLeg', now }));
  assert.ok(message);
  lock.followWebLeg(message.now);
  await settle();
}
async function startRide(now = null) {
  go('active');
  live.endRideActivity();
  lock.setLockRide(null);
  await leg(now);
  live.followRideCard(card('걷기'), PLAN, '서울숲');
  await settle();
  fakeActivity.onPushToken({ activityId: `act-${fakeActivity.nextId - 1}`, token: 'aa'.repeat(32) });
  await settle();
}
const RIDE = { leg: 1, step: 'ride', trainNo: '2호선:2234', alightAt: seoul('08:18') };

test('다리 rideLeg: alightAt 은 수만 받고 칸이 없거나 틀린 값이면 null', () => {
  const parse = (extra) => parseMapMessage(JSON.stringify({ type: 'rideLeg', now: { leg: 1, step: 'ride', trainNo: null, ...extra } })).now.alightAt;
  assert.equal(parse({ alightAt: 1_797_500_000 }), 1_797_500_000);
  assert.deepEqual([parse({}), parse({ alightAt: null }), parse({ alightAt: '1797500000' }), parse({ alightAt: true })], [null, null, null, null]);
});

test('타는 중이면 잠금 화면 시각 · 이름이 웹이 준 내릴 역 것, 걷기 · 기다리기로 바뀌면 목적지로 돌아간다', async () => {
  await startRide({ leg: 0, step: 'walk', trainNo: null, alightAt: null });
  assert.deepEqual(shown(), [seoul('08:40'), null]);
  await leg({ leg: 1, step: 'wait', trainNo: '2호선:2234', alightAt: null });
  assert.deepEqual(shown(), [seoul('08:40'), null]);
  await leg(RIDE);
  assert.deepEqual(shown(), [seoul('08:18'), '교대역'], '4분 늦은 열차');
  await leg({ ...RIDE, alightAt: seoul('08:19') });
  assert.deepEqual(shown(), [seoul('08:19'), '교대역']);
  await leg({ leg: 2, step: 'walk', trainNo: null, alightAt: null });
  assert.deepEqual(shown(), [seoul('08:40'), null]);
});

test('웹이 시각을 못 주면 계획의 내릴 역 시각(앱 카드와 같다) · 버스는 정류장 이름 그대로 · 갈아타면 새 내릴 역', async () => {
  await startRide();
  await leg({ ...RIDE, alightAt: null });
  assert.deepEqual(shown(), [seoul('08:14'), '교대역']);
  await leg({ leg: 3, step: 'ride', trainNo: '3호선:3100', alightAt: seoul('08:29') });
  assert.deepEqual(shown(), [seoul('08:29'), '양재역']);
  await leg({ leg: 4, step: 'ride', trainNo: null, alightAt: null });
  assert.deepEqual(shown(), [seoul('08:38'), '강남역12번출구']);
});

test('같은 열차의 시각을 잠깐 못 받으면 보이던 시각을 두고, 다른 열차로 바꾸면 계획 시각부터 다시', async () => {
  await startRide();
  await leg(RIDE);
  await leg({ ...RIDE, alightAt: null });
  assert.deepEqual(shown(), [seoul('08:18'), '교대역']);
  await leg({ ...RIDE, trainNo: '2호선:2236', alightAt: null });
  assert.deepEqual(shown(), [seoul('08:14'), '교대역']);
});

test('타는 중에 잠금 화면을 새로 띄워도 처음부터 내릴 역 시각 · 띄우는 사이 바뀐 자리도 따라간다', async () => {
  await startRide(RIDE);
  assert.deepEqual(shown(), [seoul('08:18'), '교대역']);
  live.endRideActivity();
  await leg({ leg: 0, step: 'walk', trainNo: null, alightAt: null });
  live.followRideCard(card('걷기'), PLAN, '서울숲');
  lock.followWebLeg(RIDE);
  await settle();
  assert.deepEqual(shown(), [seoul('08:18'), '교대역']);
});

test('단계 글과 시각이 같은 순간 바뀌어도 서로 덮지 않는다', async () => {
  await startRide();
  live.followRideCard(card('교대역에서 내려요'), PLAN, '서울숲');
  lock.followWebLeg(RIDE);
  await settle();
  assert.deepEqual([fakeActivity.card.title, ...shown()], ['교대역에서 내려요', seoul('08:18'), '교대역']);
});

test('도착이면 마지막 모양은 목적지 시각 · 목적지 이름', async () => {
  await startRide(RIDE);
  live.followRideCard({ ...card('슝 도착!'), done: true }, PLAN, '서울숲');
  await settle();
  assert.deepEqual([fakeActivity.ended.step, fakeActivity.ended.arrivalAt, fakeActivity.ended.arrivalName], ['done', seoul('08:40'), null]);
  live.followRideCard(null, null, '');
});

test('맡기기 본문에 alightAt 칸을 늘 싣는다: 앞 = 웹 값 · 자리 모름 · 걷기 = null · 뒤 = null', async () => {
  await startRide();
  assert.equal(puts.at(-1).alightAt, null);
  assert.equal('alightAt' in puts.at(-1), true);
  await leg({ leg: 0, step: 'walk', trainNo: null, alightAt: null });
  assert.equal(puts.at(-1).alightAt, null);
  await leg(RIDE);
  assert.deepEqual([puts.at(-1).alightAt, puts.at(-1).hold], [seoul('08:18'), true]);
  go('background');
  const count = puts.length;
  live.followLockedPlace(RIDE, false);   // 잠금 중 판정이 붙들기를 푼다
  await settle();
  assert.equal(puts.length, count + 1);
  assert.deepEqual([puts.at(-1).step, puts.at(-1).alightAt, 'hold' in puts.at(-1)], ['ride', null, false]);
});

test('뒤에 3분 넘게 있다 오면 전에 받은 시각을 버리고 서버가 그사이 고친 시각을 둔다 · 짧게 다녀오면 그대로 쓴다', async () => {
  await startRide();
  await leg(RIDE);
  go('background');
  mock.timers.tick(60_000);
  go('active');
  await settle();
  mock.timers.tick(60_000);
  await settle();
  assert.equal(puts.at(-1).alightAt, seoul('08:18'));
  go('background');
  mock.timers.tick(200_000);
  fakeActivity.card.arrivalAt = seoul('08:21');   // 서버 푸시
  go('active');
  await settle();
  assert.deepEqual(shown(), [seoul('08:21'), '교대역']);
  mock.timers.tick(5000);   // 웹이 따라잡기를 기다린 뒤 공유를 다시 붙든다
  assert.deepEqual(globalThis.shareHolds.at(-1), { on: true, alightAt: null }, '위치 공유도 붙들기 전에 옛 값을 버린다');
  mock.timers.tick(60_000);
  await settle();
  assert.equal(puts.at(-1).alightAt, null);
});

// 잠근 사이 서버가 다음 단계로 넘어갔는데 앱을 열자마자 지난 구간을 다시 맡겨 되돌리던 것(2026-12-17 리뷰)
for (const [name, away, held] of [['3분 넘게', 200_000, false], ['짧게 · 숨을 때 웹이 시각만 비워 보냄', 60_000, true], ['3분 넘게 · 숨을 때 웹이 시각만 비워 보냄', 200_000, true]]) {
  test(`앞에 올 때 자리가 그대로면 지난 구간을 다시 맡기거나 그리지 않는다: ${name}`, async () => {
    await startRide();
    await leg(RIDE);
    go('background');
    if (held) await leg({ ...RIDE, alightAt: null });
    mock.timers.tick(away);
    await settle();
    Object.assign(fakeActivity.card, { title: '3호선으로 갈아타요', arrivalAt: seoul('08:40'), arrivalName: null });   // 서버 푸시
    const [count, legs] = [puts.length, globalThis.shareLegs];
    go('active');
    await settle();
    assert.deepEqual([fakeActivity.card.title, ...shown()], ['3호선으로 갈아타요', seoul('08:40'), null]);
    assert.equal(puts.length, count, '맡기기를 다시 보내지 않는다');
    assert.equal(globalThis.shareLegs, legs, '공유에 자리를 새로 알리지 않는다');
    assert.equal(globalThis.shareHolds.at(-1).on, false, '공유는 웹이 새 자리를 알릴 때까지 지난 구간을 다시 붙들지 않는다');
    await leg({ leg: 2, step: 'walk', trainNo: null, alightAt: null });   // 웹이 새 자리를 알리면 바로 맡긴다
    assert.deepEqual([puts.length, puts.at(-1).leg], [count + 1, 2]);
    assert.equal(globalThis.shareHolds.at(-1).on, true);
  });
}

test('뒤에 있는 동안 웹이 다른 자리를 보냈으면 앞에 올 때 그 자리로 맡긴다', async () => {
  await startRide();
  await leg(RIDE);
  go('background');
  await leg({ leg: 2, step: 'walk', trainNo: null, alightAt: null });
  go('active');
  await settle();
  assert.deepEqual([puts.at(-1).leg, ...shown()], [2, seoul('08:40'), null]);
});

test('다른 언어: 번역 이름 + 역 · 이미 역으로 끝나는 이름에는 다시 붙이지 않는다(서버 station_place 와 같다)', async () => {
  setLang('en', { '{station}역': '{station} Station' });
  setPublicWords({ stations: { 교대: 'Seoul Nat’l Univ. of Education', 양재: 'Yangjae station' } }, null);
  try {
    await startRide(RIDE);
    assert.equal(shown()[1], 'Seoul Nat’l Univ. of Education Station');
    await leg({ leg: 3, step: 'ride', trainNo: null, alightAt: null });
    assert.equal(shown()[1], 'Yangjae station');
  } finally { setLang('ko'); live.endRideActivity(); await settle(); }
});
