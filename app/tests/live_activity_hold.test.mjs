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
  expo: 'export const requireOptionalNativeModule = () => globalThis.fakeActivity.module;',
  'react-native': 'export const AppState = { get currentState() { return globalThis.fakeAppState.current; }, addEventListener: () => ({ remove() {} }) };',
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
