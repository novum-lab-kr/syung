// 개발자 타고 가기 기록의 앱 몫(계획서 20261203 "공통 스펙" · "추가 요청"): 다리 rideLogSend 검사 · rideBegin 출발 이름(from) · 개발자 회원 알림 값 · Bearer 로 POST /api/me/rides 한 상태 돌려주기.
// 실제 bridge.ts · rideLog.ts · api.ts · token.ts 를 돌리고 바깥(키체인 · fetch)만 가짜로 둔다. 실행: app/ 에서 npm test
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
const { rideLogDeveloperOf, sendRideLog } = await import('../src/map/rideLog.ts');

const EVENTS = [{ kind: 'start', mode: 'bus', ride: 'map-1', t: 1, routeName: '240' }];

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
