// 안드로이드 — 탄 채 잠갔다 내려서 걷는 중 앱을 다시 열 때 위치 공유(이슈 20261217-syung-안드로이드-앱-다시-열면-공유가-잠깐-타기로-돌아갈-수-있음).
// 안드로이드에는 서버가 넘긴 자리를 읽을 잠금 화면 카드가 없다(rideCardSpot 은 늘 null) — 공유가 이미 걷기로 넘어갔는지는 공유 조회로 안다.
// 실제 rideLock · rideShare · 웹 ride_share_send 를 돌리고 바깥(네이티브 · 서버)만 가짜로 둔다. 실행: app/ 에서 npm test
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.__os = 'android';
globalThis.__keychain = new Map([['syung.session', 'tok-test']]);   // 가짜 토큰(이 시험 안에서만)
globalThis.__app = { current: 'active', listeners: [] };
const go = (state) => { __app.current = state; for (const listener of __app.listeners) listener(state); };
const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",
  react: 'export const useSyncExternalStore = () => undefined;',
  expo: 'export const requireOptionalNativeModule = () => null;',   // 안드로이드에는 LiveActivity 모듈이 없다
  'react-native': `
    export const Platform = { get OS() { return globalThis.__os; } };
    export const AppState = { get currentState() { return globalThis.__app.current; }, addEventListener: (event, listener) => { globalThis.__app.listeners.push(listener); return { remove() {} }; } };
    export const Share = { share: async () => ({ action: 'sharedAction' }) };`,
  'expo-router': 'export const router = { push: () => {} };',
  'expo-secure-store': `
    const box = globalThis.__keychain;
    export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
    export const getItem = key => box.get(key) ?? null;
    export const setItem = (key, value) => { box.set(key, value); };
    export const getItemAsync = async key => box.get(key) ?? null;
    export const setItemAsync = async (key, value) => { box.set(key, value); };
    export const deleteItemAsync = async key => { box.delete(key); };`,
  '../account/toast': 'export const showToast = () => {};',
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
  './androidRide': 'export const followAndroidLeg = () => {}; export const followAndroidLockedPlace = () => {};',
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

// 시각은 모두 유닉스 ms — 실행한 날 · 시간대에 기대지 않는다
const START = Date.parse('2026-12-18T08:10:00+09:00');
mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: START });
const atS = (minutes) => START / 1000 + minutes * 60;
const M_LAT = 1 / 111_195;
const PLAN = { arrives: '08:24', legs: [
  { type: 'ride', line: '2호선', from: '선릉', to: '교대', departs: '08:08', arrives: '08:14', stations: [1, 2] },
  { type: 'walk', seconds: 600, metres: 600, path: [[0, 0], [0, 600 * M_LAT]] },
] };
const RIDE = { leg: 0, step: 'ride', trainNo: '2234', alightAt: atS(5) };
const WALK = { leg: 1, step: 'walk', trainNo: null, alightAt: atS(16) };
const SHARE = 'A'.repeat(22);

// 가짜 서버(server/services/ride_share.py 와 같은 규칙): PUT 은 그 자리로 덮고, 조회는 지금 자리를 준다(마지막 걷기면 board null)
const server = {
  spot: null, calls: [], viewing: 'ok',
  passAlight() { this.spot = { leg: 1, step: 'walk' }; },   // 내릴 시각이 지나 서버가 걷기로 넘겼다
  async handle(path, method, body) {
    if (method === 'GET' && path === '/api/ride/share') return [200, { enabled: true, share: null }];
    if (method === 'GET') {
      if (this.viewing === 'offline') throw new TypeError('Network request failed');
      if (this.viewing === 'never') return new Promise(() => {});
      if (this.viewing === 'limit') return [429, { error: { code: 'limit', message: '잠시 뒤에' } }];
      return [200, { ok: true, status: this.spot.step, board: null }];
    }
    if (method === 'DELETE') return [204, null];
    this.spot = { leg: body.leg, step: body.step };
    return method === 'POST' ? [201, { id: SHARE, url: `https://syung.test/share/${SHARE}`, expiresAt: atS(180) }] : [200, { ok: true }];
  },
};
globalThis.fetch = async (url, init = {}) => {
  const { pathname } = new URL(url), method = init.method ?? 'GET', body = init.body ? JSON.parse(init.body) : undefined;
  server.calls.push({ path: pathname, method, body });
  const [status, answer] = await server.handle(pathname, method, body);
  return new Response(answer === null ? null : JSON.stringify(answer), { status });
};

const lock = await import('../src/map/rideLock.ts');
const share = await import('../src/map/rideShare.ts');
const settle = async () => { for (let round = 0; round < 12; round++) await new Promise((resolve) => setImmediate(resolve)); };
const pass = async (seconds) => { for (let done = 0; done < seconds; done++) { mock.timers.tick(1000); await settle(); } };
const leg = async (now) => { lock.followWebLeg(now); await settle(); };
const views = () => server.calls.filter((call) => call.method === 'GET' && call.path !== '/api/ride/share').length;
const puts = () => server.calls.filter((call) => call.method === 'PUT').map((call) => [call.body.step, call.body.hold]);

// 공유하며 타다가 잠근다 → 서버가 내릴 시각에 걷기로 넘긴다(넘기지 않는 시험은 alighted false)
async function rideThenLock({ os = 'android', alighted = true, viewing = 'ok' } = {}) {
  globalThis.__os = os;
  go('active');
  share.rideShareEnded(false);
  lock.setLockRide(null);
  await leg(null);
  mock.timers.setTime(START);
  share.rideShareBegin(null);
  lock.setLockRide(PLAN);
  share.rideShareFollow(PLAN, '서울숲');
  await leg(RIDE);
  share.rideShare.press();
  await share.rideShare.start();
  await settle();
  assert.equal(share.rideShare.state.stage, 'on');
  go('background');
  await pass(10);
  assert.deepEqual(puts().at(-1), ['ride', false], '잠그면 타기를 풀어 서버가 따라간다');
  await pass(480);
  if (alighted) server.passAlight();
  server.viewing = viewing;
  server.calls.length = 0;
}

test('내려서 걷는 중 앱을 열면 웹이 5초 넘게 타는 중이어도 공유는 걷기 그대로 · 웹이 걷기를 알리면 그 자리로 붙든다', async () => {
  await rideThenLock();
  go('active');
  await settle();
  for (let second = 0; second < 20; second++) {
    await pass(1);
    assert.equal(server.spot.step, 'walk', `앱을 연 지 ${second + 1}초 — 지난 타기로 돌아가면 안 된다`);
  }
  await leg(WALK);
  assert.deepEqual([server.spot.step, puts()], ['walk', [['walk', true]]]);
});

test('30초를 기다려도 웹이 타는 중이면 앱 카드에 맞춘다(서버가 일찍 넘긴 것)', async () => {
  await rideThenLock();
  go('active');
  await pass(29);
  assert.equal(server.spot.step, 'walk');
  await pass(2);
  assert.deepEqual([server.spot.step, puts()], ['ride', [['ride', true]]]);
});

test('서버도 아직 타는 중이면 전처럼 5초 뒤 타기를 붙든다', async () => {
  await rideThenLock({ alighted: false });
  go('active');
  await pass(4);
  assert.deepEqual(puts(), []);
  await pass(2);
  assert.deepEqual(puts(), [['ride', true]]);
});

for (const viewing of ['offline', 'limit', 'never']) {
  test(`공유 조회 답이 없으면(${viewing}) 멈추지 않고 전처럼 5초 뒤 붙든다`, async () => {
    await rideThenLock({ viewing });
    go('active');
    await pass(6);
    assert.deepEqual([views(), puts()], [1, [['ride', true]]]);
  });
}

test('답을 기다리는 사이 웹이 걷기를 알리면 웹 자리 그대로 · 다시 잠그면 늦은 답은 버린다', async () => {
  await rideThenLock();
  go('active');
  await leg(WALK);
  await pass(40);
  assert.deepEqual([server.spot.step, puts().every(([step]) => step === 'walk')], ['walk', true]);
  await rideThenLock();
  go('active');
  go('background');
  await pass(40);
  assert.equal(puts().some(([step, hold]) => step === 'ride' && hold), false);
});

test('iOS 는 공유를 조회하지 않는다(잠금 화면 카드로 안다)', async () => {
  await rideThenLock({ os: 'ios' });
  go('active');
  await pass(6);
  assert.equal(views(), 0);
});
