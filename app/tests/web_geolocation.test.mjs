// 지도 웹뷰 위치 대역의 따라가기(watch) 오류 처리(계획서 plans/task/20261213-syung-fe-슝-위치-공유-화면-버스-안-타고-출발지에-있는데-먹골역-가는-중-버스-.md · 2026-12-13 사용자 「추천대로」).
// iOS 위치 스트림이 오류로 끝나거나 watch 걸기가 실패하면 웹에 「못 구함」(2)을 알리고 같은 번호로 다시 건다 — 웹(MapLibre 내 위치 단추)은 켜진 채(ACTIVE_ERROR) 기다리다
// 다시 온 위치로 풀린다. 다시 걸 때 OS 권한이 없어졌으면 「거부」(1)로 알려 웹이 끄게 한다. 웹이 그만두면(geoStop) 다시 걸지 않는다.
// 실제 webGeolocation.ts 를 돌리고 바깥(expo-location · 동의 · 권한 안내)만 가짜로 둔다. 실행: app/ 에서 npm test
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const fake = {
  granted: true,
  watchThrows: 0,     // 이만큼 watchPositionAsync 가 던진다
  watches: [],        // 건 따라가기 { callback, errorHandler, removed }
};
globalThis.fakeGeo = fake;

const location = {
  Accuracy: { High: 4, Balanced: 3 },
  watchPositionAsync: async (_options, callback, errorHandler) => {
    if (fake.watchThrows > 0) { fake.watchThrows--; throw new Error('걸기 실패'); }
    const watch = { callback, errorHandler, removed: false };
    fake.watches.push(watch);
    return { remove() { watch.removed = true; } };
  },
  getCurrentPositionAsync: async () => null,
};
globalThis.fakeLocation = location;

const STUBS = {
  // 버그 신고 기록(diag/ride → store)이 부른다 — 파일 저장 모듈 없는 빌드로 두어 메모리에만 쌓는다
  expo: 'export const requireOptionalNativeModule = () => null;',
  './useMyLocation': 'export const loadLocation = async () => globalThis.fakeLocation;',
  './locationConsent': 'export const ensureLocationConsent = async () => true; export const ensureLocationConsentQuietly = async () => globalThis.fakeGeo.quiet ?? true; export const hasConsent = () => true; export const subscribeConsent = () => () => {};',
  './locationSettings': 'export const grantLocation = async () => globalThis.fakeGeo.granted;',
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

mock.timers.enable({ apis: ['setTimeout'] });
const { createGeoAnswer } = await import('../src/map/webGeolocation.ts');

// 웹뷰에 넣은 글에서 fix · fail 부름만 뽑는다
function webView() {
  const calls = [];
  const inject = script => {
    const fixed = /__syungGeo\.fix\((\d+),/.exec(script);
    if (fixed) { calls.push(['fix', Number(fixed[1])]); return; }
    const failed = /__syungGeo\.fail\((\d+),(\d)\)/.exec(script);
    if (failed) calls.push(['fail', Number(failed[1]), Number(failed[2])]);
  };
  return { calls, inject };
}
const settle = async () => { for (let round = 0; round < 10; round++) await Promise.resolve(); };
const position = { coords: { latitude: 37.6, longitude: 127.07, accuracy: 5, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: 1 };
const ask = (id = 1) => ({ type: 'geoAsk', page: 'p1', id, watch: true, high: true, pressed: false });
const reset = () => { fake.quiet = true; fake.granted = true; fake.watchThrows = 0; fake.watches = []; };

test('스트림이 오류로 끝나면 웹에 못 구함(2)을 알리고 다시 걸어 새 위치를 준다', async () => {
  reset();
  const web = webView(), answer = createGeoAnswer(web.inject);
  answer.handle(ask());
  await settle();
  assert.equal(fake.watches.length, 1);
  fake.watches[0].callback(position);
  assert.deepEqual(web.calls, [['fix', 1]]);
  assert.equal(typeof fake.watches[0].errorHandler, 'function', '오류 처리기를 건다');
  fake.watches[0].errorHandler('LocationUnavailable');
  await settle();
  assert.deepEqual(web.calls.at(-1), ['fail', 1, 2]);
  assert.equal(fake.watches[0].removed, true, '끝난 스트림은 치운다');
  mock.timers.tick(30000);
  await settle();
  assert.equal(fake.watches.length, 2, '같은 번호로 다시 건다');
  fake.watches[1].callback(position);
  assert.deepEqual(web.calls.at(-1), ['fix', 1]);
  answer.close();
});

test('걸기가 실패해도 다시 걸고, 그 사이 웹이 그만두면 다시 걸지 않는다', async () => {
  reset();
  fake.watchThrows = 1;
  const web = webView(), answer = createGeoAnswer(web.inject);
  answer.handle(ask());
  await settle();
  assert.deepEqual(web.calls, [['fail', 1, 2]]);
  mock.timers.tick(30000);
  await settle();
  assert.equal(fake.watches.length, 1, '실패 뒤 다시 건다');
  fake.watches[0].callback(position);
  assert.deepEqual(web.calls.at(-1), ['fix', 1]);

  // 다시 실패 → 기다리는 사이 웹이 clearWatch
  fake.watches[0].errorHandler('LocationUnavailable');
  await settle();
  answer.handle({ type: 'geoStop', page: 'p1', id: 1 });
  mock.timers.tick(60000);
  await settle();
  assert.equal(fake.watches.length, 1, '그만둔 따라가기는 다시 걸지 않는다');
  answer.close();
});

test('다시 걸 때 OS 권한이 없어졌으면 거부(1)로 알리고 멈춘다', async () => {
  reset();
  const web = webView(), answer = createGeoAnswer(web.inject);
  answer.handle(ask());
  await settle();
  fake.watches[0].errorHandler('LocationUnavailable');
  await settle();
  fake.granted = false;
  mock.timers.tick(30000);
  await settle();
  assert.deepEqual(web.calls.at(-1), ['fail', 1, 1]);
  mock.timers.tick(120000);
  await settle();
  assert.equal(fake.watches.length, 1, '권한이 없으면 더 걸지 않는다');
  answer.close();
});

test('웹뷰가 사라지면(close) 기다리던 다시 걸기도 멈춘다', async () => {
  reset();
  const web = webView(), answer = createGeoAnswer(web.inject);
  answer.handle(ask());
  await settle();
  fake.watches[0].errorHandler('LocationUnavailable');
  await settle();
  answer.close();
  mock.timers.tick(120000);
  await settle();
  assert.equal(fake.watches.length, 1);
});

test('걸기가 끝나기 전에 온 오류도 끝난 스트림을 치우고 하나만 다시 건다', async () => {
  reset();
  const web = webView(), answer = createGeoAnswer(web.inject);
  const watchPositionAsync = location.watchPositionAsync;
  location.watchPositionAsync = async (options, callback, errorHandler) => {
    const subscription = await watchPositionAsync(options, callback, errorHandler);
    if (fake.watches.length === 1) errorHandler('LocationUnavailable');   // 첫 스트림만 걸자마자 끝난다
    return subscription;
  };
  answer.handle(ask());
  await settle();
  assert.equal(fake.watches[0].removed, true);
  assert.deepEqual(web.calls, [['fail', 1, 2]]);
  mock.timers.tick(30000);
  await settle();
  assert.equal(fake.watches.length, 2);
  assert.equal(fake.watches[1].removed, false);
  fake.watches[1].callback(position);
  assert.deepEqual(web.calls.at(-1), ['fix', 1]);
  location.watchPositionAsync = watchPositionAsync;
  answer.close();
});

// 폰 방향 센서는 지도가 위치를 따라가는 동안만 켠다(plans/feature/20261218-슝-도보-회전-안내-나침반.md)
test('따라가기가 걸리면 켜짐, 다 없어지면 잠시 뒤 꺼짐을 한 번씩 알린다 — 끊고 바로 다시 거는 사이와 끊김은 켜진 채', async () => {
  reset();
  const seen = [], web = webView(), answer = createGeoAnswer(web.inject, on => seen.push(on));
  answer.handle({ ...ask(), watch: false });
  await settle();
  assert.deepEqual(seen, [], '한 번 받기는 따라가기가 아니다');
  answer.handle(ask(2));
  await settle();
  assert.deepEqual(seen, [true]);
  // 웹이 정확도를 바꿀 때: 끊고 곧 다시 건다
  answer.handle({ type: 'geoStop', page: 'p1', id: 2 });
  answer.handle(ask(3));
  await settle();
  mock.timers.tick(3000);
  assert.deepEqual(seen, [true]);
  fake.watches.at(-1).errorHandler('LocationUnavailable');
  mock.timers.tick(3000);
  assert.deepEqual(seen, [true], '끊겨 다시 거는 중');
  answer.handle({ type: 'geoStop', page: 'p1', id: 3 });
  mock.timers.tick(3000);
  assert.deepEqual(seen, [true, false]);
  answer.close();
});

test('권한을 거절한 따라가기는 켜짐을 알리지 않는다', async () => {
  reset();
  fake.granted = false;
  const seen = [], answer = createGeoAnswer(webView().inject, on => seen.push(on));
  answer.handle(ask());
  await settle();
  mock.timers.tick(3000);
  assert.deepEqual(seen, []);
  answer.close();
});

test('동의를 취소한 기기: 지도가 저절로 부르면 묻지 않고 거부(1), 손으로 누르면 동의를 묻는 길로 간다', async () => {
  reset();
  fake.quiet = false;
  const web = webView(), answer = createGeoAnswer(web.inject);
  answer.handle(ask());
  await settle();
  assert.deepEqual(web.calls, [['fail', 1, 1]]);
  assert.equal(fake.watches.length, 0);
  answer.handle({ ...ask(2), pressed: true });
  await settle();
  assert.equal(fake.watches.length, 1);
  answer.close();
});
