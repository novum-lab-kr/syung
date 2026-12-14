// 개발자 타고 가기 기록의 앱 몫(계획서 20261203 "공통 스펙" · "추가 요청"): 다리 rideLogSend 검사 · rideBegin 출발 이름(from) · 개발자 회원 알림 값 · Bearer 로 POST /api/me/rides 한 상태 돌려주기.
// 폰 상태(2026-12-10): 보낼 때 최근 사건에 battery · lowPower · thermal 덧붙이기(phoneState.ts).
// 지도 모드(2026-12-14): 사건마다 그 시각에 켜 둔 모드 mapMode(다리 ready · modeChanged 로 적은 것).
// 실제 bridge.ts · rideLog.ts · phoneState.ts · api.ts · token.ts 를 돌리고 바깥(키체인 · fetch · 네이티브 모듈)만 가짜로 둔다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  'expo-secure-store': `
    export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
    export const getItemAsync = async () => 'test-token';
    export const setItemAsync = async () => undefined;
    export const deleteItemAsync = async () => undefined;`,
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
  // 네이티브 모듈: globalThis.phone 으로 시험마다 바꾼다(없으면 모듈 없는 옛 빌드)
  expo: "export const requireOptionalNativeModule = (name) => globalThis.phone?.modules?.[name] ?? null;",
  'expo-battery': "export const getPowerStateAsync = async () => { const power = globalThis.phone.power; if (power instanceof Error) throw power; return power; };",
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

const sent = [];
let reply = 200;
globalThis.fetch = async (url, init) => {
  sent.push({ url: String(url), method: init.method, headers: init.headers, body: JSON.parse(init.body) });
  if (reply === 0) throw new Error('연결 끊김');
  return new Response(JSON.stringify({ ok: true, saved: 1 }), { status: reply, headers: { 'content-type': 'application/json' } });
};

const { parseMapMessage, rideBeginCommand } = await import('../src/map/bridge.ts');
const { noteMapMode, rideLogDeveloperOf, sendRideLog } = await import('../src/map/rideLog.ts');

const EVENTS = [{ kind: 'start', mode: 'bus', ride: 'map-1', t: 1, routeName: '240' }];

// 폰 상태 가짜: 배터리 모듈 · 발열 모듈이 있는 새 빌드
function phoneWith(power, thermal) {
  globalThis.phone = { power, modules: { ExpoBattery: {}, DeviceThermal: { thermalState: () => { if (thermal instanceof Error) throw thermal; return thermal; } } } };
}

test('다리: rideLogSend 는 id(빈 글자 아님) · events(객체 목록)만 받는다', () => {
  assert.deepEqual(parseMapMessage(JSON.stringify({ type: 'rideLogSend', id: 'ride-log-a-1', events: EVENTS })), { type: 'rideLogSend', id: 'ride-log-a-1', events: EVENTS });
  for (const bad of [
    { type: 'rideLogSend', id: '', events: EVENTS },
    { type: 'rideLogSend', id: 3, events: EVENTS },
    { type: 'rideLogSend', id: 'x', events: {} },
    { type: 'rideLogSend', id: 'x', events: [1] },
    { type: 'rideLogSend', id: 'x' },
  ]) assert.equal(parseMapMessage(JSON.stringify(bad)), null, JSON.stringify(bad));
});

test('개발자 회원 알림: 로그인이면 me.developer · 비회원이면 false · 받는 중 · 못 닿음이면 보내지 않는다(null)', () => {
  const me = { id: 1, name: 'A', provider: 'kakao', avatar: null };
  assert.equal(rideLogDeveloperOf({ status: 'in', me: { ...me, developer: true } }), true);
  assert.equal(rideLogDeveloperOf({ status: 'in', me: { ...me, developer: false } }), false);
  assert.equal(rideLogDeveloperOf({ status: 'out' }), false);
  assert.equal(rideLogDeveloperOf({ status: 'loading' }), null);
  assert.equal(rideLogDeveloperOf({ status: 'offline' }), null);
});

test('보내기: Bearer · X-Requested-With 로 POST /api/me/rides {events} 그대로 · HTTP 상태를 돌려준다', async () => {
  sent.length = 0;
  reply = 200;
  assert.equal(await sendRideLog(EVENTS), 200);
  assert.equal(sent.length, 1);
  const [request] = sent;
  assert.equal(request.url, 'https://test.invalid/api/me/rides');
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.Authorization, 'Bearer test-token');
  assert.equal(request.headers['X-Requested-With'], 'syung');
  assert.deepEqual(request.body, { events: EVENTS });
  reply = 403;
  assert.equal(await sendRideLog(EVENTS), 403);
});

test('폰 상태: 보내는 그때 30초 안의 사건에만 battery · lowPower · thermal 을 싣는다(밀린 옛 사건 · 이미 있는 칸 · 객체 아닌 것은 그대로)', async () => {
  phoneWith({ batteryLevel: 0.8, lowPowerMode: true, batteryState: 1 }, 'serious');
  sent.length = 0;
  reply = 200;
  const now = Date.now();
  const events = [
    { kind: 'start', mode: 'subway', ride: 'map-2', t: now - 15000 },
    { kind: 'gps', mode: 'subway', ride: 'map-2', t: now - 31000, lat: 37.5, lng: 127 },
    { kind: 'judge', mode: 'subway', ride: 'map-2', t: now - 1000, state: 'riding', thermal: 'fair' },
    'odd',
  ];
  assert.equal(await sendRideLog(events), 200);
  assert.deepEqual(sent[0].body.events, [
    { battery: 0.8, lowPower: true, thermal: 'serious', kind: 'start', mode: 'subway', ride: 'map-2', t: now - 15000 },
    { kind: 'gps', mode: 'subway', ride: 'map-2', t: now - 31000, lat: 37.5, lng: 127 },
    { battery: 0.8, lowPower: true, kind: 'judge', mode: 'subway', ride: 'map-2', t: now - 1000, state: 'riding', thermal: 'fair' },
    'odd',
  ]);
  assert.equal(events[0].battery, undefined);   // 웹이 넘긴 목록은 건드리지 않는다
  delete globalThis.phone;
});

test('폰 상태: 시뮬레이터 잔량(-1) · 모르는 발열 값은 그 칸만 빼고, 읽다 실패하거나 모듈이 없으면 칸 없이 그대로 보낸다', async () => {
  const event = { kind: 'gps', mode: 'bus', ride: 'map-3', t: Date.now(), lat: 37.5, lng: 127 };
  reply = 200;
  phoneWith({ batteryLevel: -1, lowPowerMode: false, batteryState: 0 }, 'hot');
  sent.length = 0;
  assert.equal(await sendRideLog([event]), 200);
  assert.deepEqual(sent[0].body.events, [{ lowPower: false, ...event }]);
  phoneWith(new Error('배터리 못 읽음'), new Error('발열 못 읽음'));
  sent.length = 0;
  assert.equal(await sendRideLog([event]), 200);
  assert.deepEqual(sent[0].body.events, [event]);
  delete globalThis.phone;
  sent.length = 0;
  assert.equal(await sendRideLog([event]), 200);
  assert.deepEqual(sent[0].body.events, [event]);
});

test('보내기: 연결이 끊기면 0', async () => {
  reply = 0;
  assert.equal(await sendRideLog(EVENTS), 0);
});

test('다리: rideBegin 에 출발 이름(from)을 화면 글자 그대로 싣고, 비었으면 칸을 뺀다(옛 모양)', () => {
  assert.deepEqual(rideBeginCommand('성수역', '내 위치'), { type: 'rideBegin', to: '성수역', from: '내 위치' });
  assert.deepEqual(rideBeginCommand('성수역', '  강남역 '), { type: 'rideBegin', to: '성수역', from: '강남역' });
  assert.deepEqual(rideBeginCommand('성수역', ''), { type: 'rideBegin', to: '성수역' });
  assert.deepEqual(rideBeginCommand('성수역', '   '), { type: 'rideBegin', to: '성수역' });
});

// 모드 기록은 모듈 하나에 쌓이니 맨 끝에 둔다(앞 시험의 본문에 mapMode 가 붙지 않게)
test('지도 모드: 사건 시각에 켜져 있던 모드를 mapMode 로 싣는다(적기 전 사건 · 이미 있는 칸 · 객체 아닌 것은 그대로 · 폰 상태와 같이)', async () => {
  const now = Date.now();
  noteMapMode('basic', now - 60000);
  noteMapMode('basic', now - 40000);   // 같은 모드 다시(지도 다시 뜸) — 바뀐 때를 옮기지 않는다
  noteMapMode('simcity', now - 20000);
  phoneWith({ batteryLevel: 0.5, lowPowerMode: false, batteryState: 1 }, 'fair');
  sent.length = 0;
  reply = 200;
  const events = [
    { kind: 'start', mode: 'subway', ride: 'map-4', t: now - 90000 },
    { kind: 'gps', mode: 'subway', ride: 'map-4', t: now - 50000, lat: 37.5, lng: 127 },
    { kind: 'gps', mode: 'subway', ride: 'map-4', t: now - 1000, lat: 37.5, lng: 127 },
    { kind: 'judge', mode: 'subway', ride: 'map-4', t: now - 1000, state: 'riding', mapMode: 'coaster' },
    'odd',
  ];
  assert.equal(await sendRideLog(events), 200);
  assert.deepEqual(sent[0].body.events, [
    { kind: 'start', mode: 'subway', ride: 'map-4', t: now - 90000 },
    { kind: 'gps', mode: 'subway', ride: 'map-4', t: now - 50000, lat: 37.5, lng: 127, mapMode: 'basic' },
    { battery: 0.5, lowPower: false, thermal: 'fair', kind: 'gps', mode: 'subway', ride: 'map-4', t: now - 1000, lat: 37.5, lng: 127, mapMode: 'simcity' },
    { battery: 0.5, lowPower: false, thermal: 'fair', kind: 'judge', mode: 'subway', ride: 'map-4', t: now - 1000, state: 'riding', mapMode: 'coaster' },
    'odd',
  ]);
  assert.equal(events[1].mapMode, undefined);   // 웹이 넘긴 목록은 건드리지 않는다
  delete globalThis.phone;
});
