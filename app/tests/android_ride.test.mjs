// Android 내리기 전 알림(계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md S4 · syung-be 계약 변경 2026-12-13):
// 타는 중이면 서버에 맡기고(PUT · platform android · alertBefore · alertStops) 받은 readKey 를 머리말 X-Ride-Key 로 20초마다 묻는다(GET).
// content-state 의 alarm 열쇠가 처음이고 그 구간을 타는 중일 때만 한 번 울린다 · 404 면 다시 맡긴다 · 도착 카드면 지운다(DELETE).
// 실제 androidRide.ts · stopAlarm.ts · stopAlert.ts 를 돌리고 바깥(네이티브 모듈 · fetch · 시계)만 가짜로 둔다. 실행: app/ 에서 npm test
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.fakeAlarm = {
  rings: [],
  module: {
    isSupported: () => true,
    permission: () => 'granted',
    requestPermission: async () => true,
    async ring(title, body, alarm, channel) { fakeAlarm.rings.push({ title, body, alarm, channel }); return true; },
    stop() {},
  },
};

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  expo: 'export const requireOptionalNativeModule = () => globalThis.fakeAlarm.module;',
  'expo-crypto': "export const randomUUID = () => '11111111-2222-4333-8444-555555555555';",
  'react-native': 'export const Platform = { OS: "android" }; export const AppState = { currentState: "background", addEventListener: () => ({ remove() {} }) };',
  react: 'export const useSyncExternalStore = () => undefined;',
  'expo-secure-store': 'export const getItem = () => null; export const setItem = () => undefined; export const setItemAsync = async () => undefined;',
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
  // 맡기는 길 모양 · 도착 판정은 liveActivity 시험 몫 — 여기서는 그대로 넘긴다
  './liveActivity': 'export const planForServer = (plan) => plan; export const rideCardArrived = (view) => !!view.arrived;',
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

// 서버 흉내: PUT 은 readKey 를 주고, GET 은 열쇠가 맞으면 지금 상태(answer) · 아니면 404
const calls = [];
let answer = { step: 'ride', leg: 1, alarm: null, alarmTitle: null, alarmBody: null };
let forgotten = false;
globalThis.fetch = async (url, init = {}) => {
  const method = init.method ?? 'GET';
  calls.push({ method, url, headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : null });
  if (method === 'PUT') { forgotten = false; return new Response('{"ok":true,"readKey":"read-key-1"}', { status: 200 }); }
  if (method === 'DELETE') return new Response(null, { status: 204 });
  if (forgotten || init.headers['X-Ride-Key'] !== 'read-key-1') return new Response('{"error":{"code":"not_found","message":""}}', { status: 404 });
  return new Response(JSON.stringify({ state: answer, expiresAt: 0 }), { status: 200 });
};

mock.timers.enable({ apis: ['setInterval', 'Date'] });
const ride = await import('../src/map/androidRide.ts');

const PLAN = { arrives: '23:59', legs: [{ type: 'walk', seconds: 300 }, { type: 'ride', line: '2', from: '강남', to: '교대' }] };
const VIEW = { title: '', sub: '', image: '', detour: false, flip: false, following: true };
const settle = async () => { for (let round = 0; round < 5; round++) await new Promise((resolve) => setImmediate(resolve)); };
const tick = async () => { mock.timers.tick(20_000); await settle(); };
const gets = () => calls.filter((call) => call.method === 'GET');

test('타는 중이면 platform android 로 맡기고 readKey 를 머리말로 물어 새 알람 열쇠에만 한 번 울린다', async () => {
  ride.followAndroidRide(VIEW, PLAN, '교대');
  await settle();
  const put = calls.find((call) => call.method === 'PUT');
  assert.equal(put.url, 'https://test.invalid/api/ride/activity');
  assert.equal(put.headers['X-Requested-With'], 'syung');
  assert.equal(put.body.platform, 'android');
  assert.equal(put.body.activityId.length >= 32, true);
  assert.equal(put.body.pushToken, undefined);
  assert.deepEqual([put.body.alerts, put.body.alertBefore, put.body.alertStops], [true, 1, 'all']);
  assert.equal(ride.androidRideShown(), true);

  await tick();
  const first = gets().at(-1);
  assert.equal(first.url, `https://test.invalid/api/ride/activity/${put.body.activityId}`);
  assert.equal(first.headers['X-Ride-Key'], 'read-key-1');
  assert.equal(first.headers['X-Requested-With'], 'syung');
  assert.equal(fakeAlarm.rings.length, 0);   // 아직 알람 열쇠 없음

  answer = { step: 'ride', leg: 1, alarm: '1:3', alarmTitle: '교대까지 1역 남았어요', alarmBody: '서초 다음' };
  await tick();
  await tick();   // 같은 열쇠를 다시 봐도 한 번만
  assert.deepEqual(fakeAlarm.rings, [{ title: '교대까지 1역 남았어요', body: '서초 다음', alarm: false, channel: '내리기 전 알림' }]);
});

test('자리가 바뀌어 다시 맡길 때는 받은 열쇠를 머리말로 붙인다', async () => {
  ride.followAndroidLeg({ leg: 1, step: 'ride', trainNo: '2234' });
  await settle();
  const put = calls.at(-1);
  assert.equal(put.method, 'PUT');
  assert.equal(put.headers['X-Ride-Key'], 'read-key-1');
  assert.deepEqual([put.body.leg, put.body.step, put.body.trainNo], [1, 'ride', '2234']);
});

test('늦게 본 알람(이미 다음 구간)은 울리지 않는다', async () => {
  answer = { step: 'walk', leg: 2, alarm: '1:4', alarmTitle: '늦음', alarmBody: '' };
  await tick();
  assert.equal(fakeAlarm.rings.length, 1);
});

test('서버가 잊으면(404) 다음 차례에 같은 activityId 로 다시 맡긴다', async () => {
  const putsBefore = calls.filter((call) => call.method === 'PUT').length;
  forgotten = true;
  await tick();
  assert.equal(ride.androidRideShown(), false);
  await tick();
  const puts = calls.filter((call) => call.method === 'PUT');
  assert.equal(puts.length, putsBefore + 1);
  assert.equal(puts.at(-1).body.activityId, puts[0].body.activityId);
  assert.equal(puts.at(-1).headers['X-Ride-Key'], undefined);   // 잊힌 열쇠는 붙이지 않는다 — 새 열쇠를 받는다
  assert.equal(ride.androidRideShown(), true);
  // 다시 맡긴 서버는 울린 역 기록이 새로 시작해 이미 울린 열쇠를 또 보낼 수 있다 — 기기에 적은 열쇠로 거른다(사이에 늦은 열쇠를 봤어도)
  answer = { step: 'ride', leg: 1, alarm: '1:3', alarmTitle: '교대까지 1역 남았어요', alarmBody: '서초 다음' };
  await tick();
  assert.equal(fakeAlarm.rings.length, 1);
});

test('도착 카드가 오면 서버에서 지우고 더 묻지 않는다', async () => {
  ride.followAndroidRide({ ...VIEW, arrived: true }, PLAN, '교대');
  await settle();
  const last = calls.at(-1);
  assert.equal(last.method, 'DELETE');
  assert.equal(ride.androidRideShown(), false);
  const count = calls.length;
  await tick();
  assert.equal(calls.length, count);
});

test('서버가 도착(done)이라 하면 맡긴 길을 끝내고 같은 길은 다시 맡기지 않는다', async () => {
  const plan = { ...PLAN };
  ride.followAndroidRide(VIEW, plan, '교대');
  await settle();
  answer = { step: 'done', leg: 1, alarm: null, alarmTitle: null, alarmBody: null };
  await tick();
  assert.equal(calls.at(-1).method, 'DELETE');
  assert.equal(ride.androidRideShown(), false);
  const count = calls.length;
  ride.followAndroidRide(VIEW, plan, '교대');   // 지도 카드는 아직 타는 중
  await tick();
  assert.equal(calls.length, count);
});
