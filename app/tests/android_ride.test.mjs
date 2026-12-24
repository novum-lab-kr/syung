// Android 내리기 전 알림(계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md S4 · syung-be FCM 전환 계약 2026-12-13):
// 타는 중이면 서버에 맡긴다(PUT · platform android · fcmToken · alertBefore · alertStops) — 알림은 서버가 FCM 으로 보내 네이티브가 울린다(묻지 않는다 · GET 없음).
// 409(주인 아님)면 새 id 로 바로 · 못 맡기면(429 · 404) 1분 뒤 다시 · 도착 카드면 받은 열쇠로 지운다(DELETE). 토큰 · 권한이 없으면 맡기지 않는다.
// 실제 androidRide.ts · stopAlarm.ts · stopAlert.ts 를 돌리고 바깥(네이티브 모듈 · fetch · 시계)만 가짜로 둔다. 실행: app/ 에서 npm test
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.fakeAlarm = {
  token: 'fcm-token-1',
  allowed: true,
  prefs: [],
  rides: [],
  tokenGate: null,   // 있으면 pushToken 이 이 Promise 를 기다린다(토큰 받는 사이 길을 바꾸는 시험)
  ids: 0,
  module: {
    isSupported: () => true,
    permission: () => (fakeAlarm.allowed ? 'granted' : 'denied'),
    requestPermission: async () => fakeAlarm.allowed,
    async ring() { return true; },
    stop() {},
    setPrefs(...args) { fakeAlarm.prefs.push(args); },
    async pushToken() { if (fakeAlarm.tokenGate) await fakeAlarm.tokenGate; return fakeAlarm.token; },
    setRide(id) { fakeAlarm.rides.push(id); },
  },
};

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  expo: 'export const requireOptionalNativeModule = () => globalThis.fakeAlarm.module;',
  'expo-crypto': "export const randomUUID = () => `11111111-2222-4333-8444-${String(++globalThis.fakeAlarm.ids).padStart(12, '0')}`;",
  'react-native': 'export const Platform = { OS: "android" }; export const AppState = { currentState: "background", addEventListener: () => ({ remove() {} }) };',
  react: 'export const useSyncExternalStore = () => undefined;',
  'expo-secure-store': 'export const getItem = () => null; export const setItem = () => undefined; export const setItemAsync = async () => undefined;',
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
  // 맡기는 길 모양 · 도착 판정은 liveActivity 시험 몫 — 여기서는 그대로 넘긴다
  './liveActivity': 'export const rideForServer = (plan, to) => ({ to, plan }); export const alightForServer = (now) => now?.alightAt ?? null; export const rideCardArrived = (view) => !!view.arrived;',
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

// 서버 흉내: PUT 은 replies 앞에서부터 꺼낸 상태(없으면 200 + readKey) · DELETE 는 204
const calls = [];
const replies = [];
globalThis.fetch = async (url, init = {}) => {
  const method = init.method ?? 'GET';
  calls.push({ method, url, headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : null });
  if (method === 'DELETE') return new Response(null, { status: 204 });
  const status = replies.shift() ?? 200;
  if (status !== 200) return new Response('{"error":{"code":"x","message":""}}', { status });
  return new Response(`{"ok":true,"readKey":"read-key-${calls.length}"}`, { status: 200 });
};

mock.timers.enable({ apis: ['setInterval', 'Date'] });
const ride = await import('../src/map/androidRide.ts');

const PLAN = { arrives: '23:59', legs: [{ type: 'walk', seconds: 300 }, { type: 'ride', line: '2', from: '강남', to: '교대' }] };
const VIEW = { title: '', sub: '', image: '', detour: false, flip: false, following: true };
const ARRIVED = { ...VIEW, arrived: true };
const settle = async () => { for (let round = 0; round < 6; round++) await new Promise((resolve) => setImmediate(resolve)); };
const minute = async () => { for (let step = 0; step < 4; step++) { mock.timers.tick(15_000); await settle(); } };
const puts = () => calls.filter((call) => call.method === 'PUT');

test('설정을 네이티브에 적어 둔다(앱이 꺼져 있어도 FCM 받기가 읽는다)', () => {
  assert.deepEqual(fakeAlarm.prefs.at(-1), [true, false, '내리기 전 알림', '알람으로 울리기']);
});

test('타는 중이면 platform android · fcmToken 으로 맡기고 묻지 않는다(GET 없음)', async () => {
  ride.followAndroidRide(VIEW, PLAN, '교대');
  await settle();
  const put = puts().at(-1);
  assert.equal(put.url, 'https://test.invalid/api/ride/activity');
  assert.equal(put.headers['X-Requested-With'], 'syung');
  assert.equal(put.headers['X-Ride-Key'], undefined);
  assert.equal(put.body.platform, 'android');
  assert.equal(put.body.fcmToken, 'fcm-token-1');
  assert.equal(put.body.pushToken, undefined);
  assert.equal(put.body.alightAt, null, '자리를 몰라도 칸은 싣는다');
  assert.equal(put.body.activityId.length >= 32, true);
  assert.deepEqual([put.body.alerts, put.body.alertBefore, put.body.alertStops], [true, 1, 'all']);
  const count = calls.length;
  await minute();
  await minute();
  assert.equal(calls.length, count);   // 뒤에 있고 자리가 없으면 다시 보내지 않는다
  assert.equal(calls.some((call) => call.method === 'GET'), false);
  assert.equal(fakeAlarm.rides.at(-1), put.body.activityId);   // 네이티브 FCM 받기는 이 길의 알림만 울린다
});

test('자리가 바뀌어 다시 맡길 때는 받은 열쇠를 머리말로 붙인다', async () => {
  const key = `read-key-${calls.length}`;
  ride.followAndroidLeg({ leg: 1, step: 'ride', trainNo: '2234', alightAt: 1_797_500_000 });
  await settle();
  const put = calls.at(-1);
  assert.equal(put.body.alightAt, 1_797_500_000);
  assert.equal(put.method, 'PUT');
  assert.equal(put.headers['X-Ride-Key'], key);
  assert.deepEqual([put.body.leg, put.body.step, put.body.trainNo], [1, 'ride', '2234']);
});

test('409(주인 아님)면 새 activityId 로 열쇠 없이 바로 다시 맡긴다', async () => {
  const before = puts().at(-1).body.activityId;
  replies.push(409);
  ride.followAndroidLeg({ leg: 1, step: 'ride', trainNo: '2234' });
  await settle();
  const [conflicted, again] = puts().slice(-2);
  assert.equal(conflicted.body.activityId, before);
  assert.notEqual(again.body.activityId, before);
  assert.equal(again.headers['X-Ride-Key'], undefined);
  assert.equal(fakeAlarm.rides.at(-1), again.body.activityId);
});

test('도착 카드가 오면 받은 열쇠로 지우고 더 보내지 않는다', async () => {
  const key = `read-key-${calls.length}`;
  const id = puts().at(-1).body.activityId;
  ride.followAndroidRide(ARRIVED, PLAN, '교대');
  await settle();
  const last = calls.at(-1);
  assert.equal(last.method, 'DELETE');
  assert.equal(last.url, `https://test.invalid/api/ride/activity/${id}`);
  assert.equal(last.headers['X-Ride-Key'], key);
  assert.equal(fakeAlarm.rides.at(-1), null);   // 끝난 길에 늦게 온 FCM 은 울리지 않는다
  const count = calls.length;
  await minute();
  assert.equal(calls.length, count);
});

test('자리가 꽉 차면(429) 1분 뒤 다시 맡긴다', async () => {
  replies.push(429);
  ride.followAndroidRide(VIEW, { ...PLAN }, '교대');
  await settle();
  const count = puts().length;
  mock.timers.tick(30_000);
  await settle();
  assert.equal(puts().length, count);
  await minute();
  assert.equal(puts().length, count + 1);
  assert.equal(puts().at(-1).headers['X-Ride-Key'], undefined);
  ride.followAndroidRide(ARRIVED, PLAN, '교대');
  await settle();
});

test('FCM 토큰이 없는 빌드(Firebase 없음) · 알림 거절이면 맡기지 않는다', async () => {
  const count = calls.length;
  fakeAlarm.token = null;
  ride.followAndroidRide(VIEW, { ...PLAN }, '교대');
  await settle();
  await minute();
  assert.equal(calls.length, count);
  ride.followAndroidRide(ARRIVED, PLAN, '교대');
  fakeAlarm.token = 'fcm-token-1';
  fakeAlarm.allowed = false;
  ride.followAndroidRide(VIEW, { ...PLAN }, '교대');
  await settle();
  assert.equal(calls.length, count);
});

test('첫 토큰을 못 받아도 그 길은 두고 1분 뒤 다시 받아 최신 자리로 맡긴다', async () => {
  fakeAlarm.allowed = true;
  fakeAlarm.token = null;
  const count = puts().length;
  ride.followAndroidRide(VIEW, { ...PLAN }, '교대');
  await settle();
  assert.equal(puts().length, count);
  fakeAlarm.token = 'fcm-token-2';   // 연결이 돌아왔다
  ride.followAndroidLeg({ leg: 1, step: 'ride', trainNo: '3001' });
  await settle();
  const put = puts().at(-1);
  assert.equal(puts().length, count + 1);
  assert.equal(put.body.fcmToken, 'fcm-token-2');
  assert.equal(put.body.trainNo, '3001');
  ride.followAndroidRide(ARRIVED, PLAN, '교대');
  await settle();
});

test('토큰이 없으면 앞에 있는 동안 1분마다 다시 받아 본다', async () => {
  fakeAlarm.token = null;
  const count = puts().length;
  ride.followAndroidRide(VIEW, { ...PLAN }, '교대');
  await settle();
  fakeAlarm.token = 'fcm-token-3';
  await minute();
  assert.equal(puts().length, count + 1);
  assert.equal(puts().at(-1).body.fcmToken, 'fcm-token-3');
  ride.followAndroidRide(ARRIVED, PLAN, '교대');
  await settle();
});

test('토큰을 기다리는 사이 길이 바뀌면 옛 길은 보내지 않는다', async () => {
  let open;
  fakeAlarm.tokenGate = new Promise((resolve) => { open = resolve; });
  const count = puts().length;
  const oldPlan = { ...PLAN, arrives: '23:58' };
  ride.followAndroidRide(VIEW, oldPlan, '교대');
  await settle();
  ride.followAndroidRide(VIEW, { ...PLAN }, '서초');   // 다른 길로 바뀌었다
  ride.followAndroidLeg({ leg: 1, step: 'ride', trainNo: '4001' });
  fakeAlarm.tokenGate = null;
  open();
  await settle();
  const sent = puts().slice(count);
  assert.equal(sent.length >= 1, true);
  assert.equal(sent.every((call) => call.body.to === '서초'), true);
  assert.equal(sent.some((call) => call.body.plan === oldPlan || call.body.plan.arrives === '23:58'), false);
  ride.followAndroidRide(ARRIVED, PLAN, '교대');
  await settle();
});
