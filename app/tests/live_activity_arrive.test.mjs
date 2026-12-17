// 타고 가기 도착 맞추기(2026-12-04 사용자 결정 B · 계획서 "공통 스펙" rideArrived): 잠금 화면 Live Activity 를 서버가 뒤에서
// 「슝 도착!」(end + step done)으로 끝냈으면 앱이 앞에 올 때 · 지도가 이어 가기로 다시 뜰 때 알아 지도에 알리고, 그동안 걷기 카드로 다시 띄우거나 다시 맡기지 않는다.
// 실제 liveActivity.ts 를 돌리고 바깥(네이티브 모듈 · AppState · 키체인 · fetch)만 가짜로 둔다. 실행: app/ 에서 npm test
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// 가짜 ActivityKit: 활동 목록(id → 상태) · 부른 차례
globalThis.fakeActivity = {
  list: new Map(),
  calls: [],
  nextId: 1,
  module: {
    isEnabled: () => true,
    async start(destination, state) {
      const ended = [...fakeActivity.list.keys()];
      fakeActivity.list.clear();
      const id = `act-${fakeActivity.nextId++}`;
      fakeActivity.list.set(id, { state: 'active', step: JSON.parse(state).step, destination });
      fakeActivity.calls.push(['start', destination]);
      return { id, ended };
    },
    async update(title) { fakeActivity.calls.push(['update', title]); },
    async end(state, dismissAfter) {
      fakeActivity.calls.push(['end', state ? JSON.parse(state).step : null, dismissAfter]);
      const ended = [...fakeActivity.list.keys()];
      fakeActivity.list.clear();
      return ended;
    },
    status(id) {
      const found = id === null ? [...fakeActivity.list.values()][0] : fakeActivity.list.get(id);
      return found ? { ...found } : null;
    },
    addListener(event, listener) { fakeActivity.onPush = listener; return { remove() {} }; },
  },
};
globalThis.fakeAppState = { listeners: [] };

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  expo: 'export const requireOptionalNativeModule = () => globalThis.fakeActivity.module;',
  'react-native': 'export const Platform = { OS: "ios" }; export const AppState = { addEventListener: (event, listener) => { globalThis.fakeAppState.listeners.push(listener); return { remove() {} }; } };',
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

const live = await import('../src/map/liveActivity.ts');
// 띄운 활동이 남으면 1분 다시 맡기기 타이머가 시험을 끝내지 못하게 붙든다
after(() => { live.endRideActivity(); });

const PLAN = { arrives: '23:59', legs: [{ type: 'ride', line: '7', from: '군자', to: '태릉입구' }, { type: 'walk', seconds: 300 }] };
const card = (title, extra = {}) => ({ title, sub: '', image: '', detour: false, flip: false, following: true, ...extra });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const foreground = () => { for (const listener of fakeAppState.listeners) listener('active'); };

let arrivals = 0;
live.onServerArrival(() => { arrivals += 1; });

// 타고 가기를 하나 띄운 뒤 그 활동 id(앱이 기억하는 것)
async function startRide(to = '태릉입구') {
  live.followRideCard(card('태릉입구에서 내려요'), PLAN, to);
  await settle();
  return [...fakeActivity.list.keys()][0];
}
// 서버가 APNs 로 「슝 도착!」(end + step done)으로 끝낸 것과 같은 상태로 바꾼다
const serverEnds = (id, step = 'done') => { Object.assign(fakeActivity.list.get(id), { state: 'ended', step }); };

function reset() {
  live.endRideActivity();
  live.followRideCard(null, null, '');
  fakeActivity.list.clear();
  fakeActivity.calls.length = 0;
  puts.length = 0;
  arrivals = 0;
}

test('앱이 앞에 올 때 서버가 도착으로 끝냈으면 알리고, 뒤이어 오는 걷기 카드로 다시 띄우거나 글을 바꾸지 않는다', async () => {
  reset();
  const id = await startRide();
  serverEnds(id);
  foreground();
  assert.equal(arrivals, 1);
  live.followRideCard(card('목적지까지 걸어요'), PLAN, '태릉입구');
  await settle();
  assert.deepEqual(fakeActivity.calls.filter(([kind]) => kind !== 'start'), []);
  assert.equal(fakeActivity.list.get(id).step, 'done');
  // 웹이 도착 카드 → 끝(null)을 보내도 서버의 「슝 도착!」은 치우지 않는다(5분은 서버가 정한다)
  live.followRideCard(card('슝 도착!', { arrival: {} }), PLAN, '태릉입구');
  live.followRideCard(null, null, '');
  await settle();
  assert.deepEqual(fakeActivity.calls.filter(([kind]) => kind === 'end'), []);
});

test('서버가 아직 안 끝냈거나 시간이 다 돼 끝낸 것(step 그대로)은 도착이 아니다', async () => {
  reset();
  const id = await startRide();
  foreground();
  assert.equal(arrivals, 0);
  serverEnds(id, 'walk');
  foreground();
  assert.equal(arrivals, 0);
  live.followRideCard(card('목적지까지 걸어요'), PLAN, '태릉입구');
  await settle();
  assert.deepEqual(fakeActivity.calls.at(-1), ['update', '목적지까지 걸어요']);
});

test('복귀 직후 웹이 rideLeg 를 먼저 보내도 서버가 끝낸 활동을 다시 맡기지 않고 도착으로 맞춘다', async () => {
  reset();
  const id = await startRide();
  fakeActivity.onPush({ activityId: id, token: 'push-token' });
  await settle();
  assert.equal(puts.length, 1);
  serverEnds(id);
  live.followRideLeg({ leg: 1, step: 'walk', trainNo: null });
  await settle();
  assert.equal(puts.length, 1);
  assert.equal(arrivals, 1);
});

test('지도가 이어 가기로 다시 뜨면 앞서 알린 도착을 다시 알린다', async () => {
  reset();
  const id = await startRide();
  serverEnds(id);
  foreground();
  live.resumeRideActivity('태릉입구');
  assert.equal(arrivals, 2);
});

test('앱도 새로 떴으면 남은 활동이 그 목적지로 서버가 도착으로 끝낸 것일 때만 알리고, 새로 띄우지 않는다', async () => {
  reset();
  fakeActivity.list.set('left-1', { state: 'ended', step: 'done', destination: '태릉입구' });
  live.resumeRideActivity('공릉');
  assert.equal(arrivals, 0);
  live.resumeRideActivity('태릉입구');
  assert.equal(arrivals, 1);
  live.followRideCard(card('목적지까지 걸어요'), PLAN, '태릉입구');
  await settle();
  assert.deepEqual(fakeActivity.calls, []);
});

test('지도가 아직 안 떴다(not_ready)는 답에는 기다림을 두어 이어 가기 때 다시 알린다', async () => {
  reset();
  const id = await startRide();
  serverEnds(id);
  foreground();
  live.serverArrivalRefused('not_ready');
  live.resumeRideActivity('태릉입구');
  assert.equal(arrivals, 2);
  live.followRideCard(card('목적지까지 걸어요'), PLAN, '태릉입구');
  await settle();
  assert.deepEqual(fakeActivity.calls.filter(([kind]) => kind !== 'start'), []);
});

test('옛 지도가 rideArrived 를 모르면(unknown_type) 다시 평소대로 띄운다', async () => {
  reset();
  const id = await startRide();
  serverEnds(id);
  foreground();
  live.serverArrivalRefused('unknown_type');
  live.followRideCard(card('목적지까지 걸어요'), PLAN, '태릉입구');
  await settle();
  assert.deepEqual(fakeActivity.calls.at(-1), ['start', '태릉입구']);
});

// 2026-12-10 노원(계획서 plans/task/20261210-syung-fe-…-도착-.md ④): 화면이 숨은 채 도착하면 웹은 연기를 미루려 도착 카드에서 arrival 을 빼고 보낸다
// (web/ui/ride_along.mts arrivalHeld). 그래도 done:true 가 있으면 도착이다 — 제목만 「슝 도착!」으로 바꾸고 활동을 살려 두면 앱을 열 때까지 잠금 화면에 남았다
test('숨은 채 도착한 카드(arrival 없음 · done:true)도 「슝 도착!」으로 끝내고 5분 뒤 치운다', async () => {
  reset();
  await startRide();
  live.followRideCard(card('슝 도착!', { done: true }), PLAN, '태릉입구');
  await settle();
  assert.deepEqual(fakeActivity.calls.filter(([kind]) => kind !== 'start'), [['end', 'done', 300]]);
  assert.equal(live.rideActivityShown(), false);
  // 다시 보여 연기를 붙인 카드 → 끝(null)이 와도 다시 띄우거나 바로 치우지 않는다
  live.followRideCard(card('슝 도착!', { done: true, arrival: {} }), PLAN, '태릉입구');
  live.followRideCard(null, null, '');
  await settle();
  assert.deepEqual(fakeActivity.calls.filter(([kind]) => kind !== 'start'), [['end', 'done', 300]]);
});

test('도착 카드인지: arrival 이 있거나 done:true 일 때만', () => {
  assert.equal(live.rideCardArrived(card('슝 도착!', { arrival: {} })), true);
  assert.equal(live.rideCardArrived(card('슝 도착!', { done: true })), true);
  assert.equal(live.rideCardArrived(card('슝 도착!')), false);   // 옛 지도(칸 없음)는 지금처럼
  assert.equal(live.rideCardArrived(card('목적지까지 걸어요')), false);
  assert.equal(live.rideCardArrived(null), false);
});
