// 폰 따르기(2026-12-08 사용자 결정 「폰이 살아 있으면 폰 따르기」 · 서버 계약 hold — syung-be PR #300): 잠금 화면 Live Activity 맡기기(PUT /api/ride/activity)에
// 앱이 앞에 있고 지금 자리를 알 때만 hold:true 를 싣고, 띄운 활동이 있는 동안 1분마다 같은 자리를 다시 맡긴다. 뒤에 있으면 보내지 않는다.
// 실제 liveActivity.ts 를 돌리고 바깥(네이티브 모듈 · AppState · fetch · 시계)만 가짜로 둔다. 실행: app/ 에서 npm test
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.fakeActivity = {
  nextId: 1,
  module: {
    isEnabled: () => true,
    async start() { return { id: `act-${fakeActivity.nextId++}`, ended: [] }; },
    async update() {},
    async end() { return []; },
    status: () => null,
    addListener(event, listener) { fakeActivity.onPush = listener; return { remove() {} }; },
  },
};
globalThis.fakeAppState = { current: 'active' };

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  expo: 'export const requireOptionalNativeModule = () => globalThis.fakeActivity.module;',
  'react-native': 'export const Platform = { OS: "ios" }; export const AppState = { get currentState() { return globalThis.fakeAppState.current; }, addEventListener: () => ({ remove() {} }) };',
  react: 'export const useSyncExternalStore = () => true;',
  'expo-secure-store': 'export const getItem = () => null; export const setItem = () => undefined;',
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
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
globalThis.fetch = async (url, init) => {
  if (init.method === 'PUT') puts.push(JSON.parse(init.body));
  return new Response(init.method === 'PUT' ? '{"ok":true}' : null, { status: init.method === 'PUT' ? 200 : 204 });
};

mock.timers.enable({ apis: ['setInterval'] });
const live = await import('../src/map/liveActivity.ts');

const PLAN = { arrives: '23:59', legs: [{ type: 'walk', seconds: 480 }, { type: 'ride', line: '7', from: '먹골', to: '중화' }] };
const card = (title) => ({ title, sub: '', image: '', detour: false, flip: false, following: true });
const settle = async () => { for (let round = 0; round < 5; round++) await new Promise((resolve) => setImmediate(resolve)); };
const MINUTE = 60_000;

async function startRide() {
  live.endRideActivity();
  live.followRideLeg(null);
  fakeAppState.current = 'active';
  live.followRideCard(card('먹골역까지 걸어요'), PLAN, '중화');
  await settle();
  const id = `act-${fakeActivity.nextId - 1}`;
  fakeActivity.onPush({ activityId: id, token: 'aa'.repeat(32) });
  await settle();
  return id;
}

test('웹이 지금 자리를 알려 주기 전 맡기기는 hold 를 싣지 않는다(서버가 첫 구간부터 셈)', async () => {
  puts.length = 0;
  await startRide();
  assert.equal(puts.length, 1);
  assert.equal('hold' in puts[0], false);
  assert.equal('leg' in puts[0], false);
  mock.timers.tick(2 * MINUTE);
  await settle();
  assert.equal(puts.length, 1, '자리를 모르면 1분 알림으로 다시 맡기지 않는다');
});

test('앱이 앞에 있고 자리를 알면 hold:true · 자리가 안 바뀌어도 1분마다 같은 자리를 다시 맡긴다', async () => {
  await startRide();
  puts.length = 0;
  live.followRideLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.deepEqual(puts.map(({ leg, step, hold }) => [leg, step, hold]), [[0, 'walk', true]]);
  mock.timers.tick(MINUTE);
  await settle();
  mock.timers.tick(MINUTE);
  await settle();
  assert.equal(puts.length, 3);
  assert.deepEqual(puts.at(-1), puts[0]);
});

test('앱이 뒤에 있으면 1분 알림을 보내지 않고 · 뒤에서 온 토큰 갱신도 붙들지 않는다', async () => {
  const id = await startRide();
  live.followRideLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  puts.length = 0;
  fakeAppState.current = 'background';
  mock.timers.tick(3 * MINUTE);
  await settle();
  assert.equal(puts.length, 0);
  fakeActivity.onPush({ activityId: id, token: 'bb'.repeat(32) });
  await settle();
  assert.equal(puts.length, 1);
  assert.equal('hold' in puts[0], false);
  fakeAppState.current = 'active';
  mock.timers.tick(MINUTE);
  await settle();
  assert.equal(puts.at(-1).hold, true);
});

test('타고 가기를 끝내면 1분 알림도 멈춘다', async () => {
  await startRide();
  live.followRideLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  live.endRideActivity();
  puts.length = 0;
  mock.timers.tick(3 * MINUTE);
  await settle();
  assert.equal(puts.length, 0);
});

// 잠금 중(2026-12-08 계획서 「잠금 중에도 아직 이 자리 알리기」): 앱이 뒤에 있으면 hold 의 주인은 잠금 중 판정(followLockedPlace) 하나
test('잠금 중 판정이 붙들면 뒤에서도 hold:true 로 1분마다 · 풀면 hold 없이 한 번만 보내고 멈춘다', async () => {
  await startRide();
  live.followRideLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  fakeAppState.current = 'background';
  puts.length = 0;
  live.followLockedPlace({ leg: 1, step: 'wait', trainNo: null }, true);
  await settle();
  assert.deepEqual(puts.map(({ leg, step, hold }) => [leg, step, hold]), [[1, 'wait', true]], '자리가 바뀌면 바로 hold 로');
  live.followLockedPlace({ leg: 1, step: 'wait', trainNo: null }, true);
  await settle();
  assert.equal(puts.length, 1, '같은 자리 · 같은 붙들기는 바로 다시 보내지 않는다(1분 알림 몫)');
  mock.timers.tick(MINUTE);
  await settle();
  assert.equal(puts.length, 2);
  assert.equal(puts.at(-1).hold, true);
  live.followLockedPlace({ leg: 1, step: 'wait', trainNo: null }, false);
  await settle();
  assert.equal(puts.length, 3);
  assert.equal('hold' in puts.at(-1), false, '풀 때는 hold 없이 한 번');
  live.followLockedPlace({ leg: 1, step: 'wait', trainNo: null }, false);
  mock.timers.tick(3 * MINUTE);
  await settle();
  assert.equal(puts.length, 3, '푼 뒤로는 같은 자리를 다시 보내지 않는다(서버가 구간 시각을 다시 세지 않게)');
});

test('앞에 오면 잠금 중 붙들기를 놓고 웹 자리로 돌아간다 · 앞에서는 잠금 중 판정을 받지 않는다', async () => {
  await startRide();
  live.followRideLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  fakeAppState.current = 'background';
  live.followLockedPlace({ leg: 0, step: 'walk', trainNo: null }, false);
  await settle();
  puts.length = 0;
  fakeAppState.current = 'active';
  live.followLockedPlace({ leg: 1, step: 'wait', trainNo: null }, true);
  await settle();
  assert.equal(puts.length, 0, '앱이 앞이면 웹이 자리를 정한다');
  mock.timers.tick(MINUTE);
  await settle();
  assert.deepEqual(puts.map(({ leg, hold }) => [leg, hold]), [[0, true]]);
  live.endRideActivity();
});

test('앞에서 hold:true 로 맡긴 채 잠갔는데 잠금 중 판정이 같은 자리로 풀면 hold 없이 한 번 보낸다(2026-12-08 리뷰 — 마지막 보낸 hold 기준)', async () => {
  await startRide();
  live.followRideLeg({ leg: 1, step: 'wait', trainNo: null });
  await settle();
  assert.equal(puts.at(-1).hold, true, '앞에서는 hold:true');
  fakeAppState.current = 'background';
  puts.length = 0;
  live.followLockedPlace({ leg: 1, step: 'wait', trainNo: null }, false);
  await settle();
  assert.deepEqual(puts.map(({ leg, step, hold }) => [leg, step, hold]), [[1, 'wait', undefined]], '자리가 같아도 풀기 PUT 한 번');
  live.followLockedPlace({ leg: 1, step: 'wait', trainNo: null }, false);
  mock.timers.tick(3 * MINUTE);
  await settle();
  assert.equal(puts.length, 1, '푼 뒤로는 다시 안 보낸다');
  fakeAppState.current = 'active';
  live.endRideActivity();
});

test('잠금 화면 활동을 실제로 띄우고 · 끝내고 · 서버가 도착으로 끝내면 알린다(잠금 중 위치 받기가 켜고 끌 때 본다)', async () => {
  live.endRideActivity();
  let calls = 0;
  const stop = live.onActivityChange(() => { calls++; });
  assert.equal(live.rideActivityShown(), false);
  await startRide();
  assert.equal(live.rideActivityShown(), true, '시작이 끝나 id 가 생기면 띄운 것');
  assert.equal(calls, 1);
  live.endRideActivity();
  assert.equal(live.rideActivityShown(), false);
  assert.equal(calls, 2);
  await startRide();
  const status = fakeActivity.module.status;
  fakeActivity.module.status = () => ({ state: 'ended', step: 'done', destination: '중화' });
  live.checkServerArrival();
  fakeActivity.module.status = status;
  assert.equal(live.rideActivityShown(), false, '서버가 도착으로 끝냈으면 내린다');
  assert.equal(calls, 4);
  stop();
  live.followRideCard(null, null, '');
});
