// 폰 방향(나침반)의 앱 몫: expo-location 값 읽기 · 듣기 시작과 그만두기 · 다리 메시지를 웹과 같은 모양으로 주고받는지.
// 계획서 plans/feature/20261218-슝-도보-회전-안내-나침반.md 「계약 정본」. 바깥(expo-location)만 가짜. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { trueHeading } from '../../web/lib/heading.mts';
import { parseAppMessage } from '../../web/ui/app_bridge.mts';
import { parseMapMessage } from '../src/map/bridge.ts';

const fake = { callback: null, fail: null, started: 0, removed: 0, missing: false };
globalThis.fakeHeading = fake;
// 안드로이드 전용 모듈(modules/device-heading) 가짜 — os 가 'android' 이고 module 이 있으면 phoneHeading 이 그것을 쓴다
const android = { os: 'ios', module: null, listener: null, removed: 0 };
globalThis.fakeAndroidHeading = android;
globalThis.fakeHeadingLocation = {
  watchHeadingAsync: async (callback, onError) => {
    if (fake.missing) throw new Error('센서 없음');
    fake.callback = callback;
    fake.fail = onError;
    fake.started++;
    return { remove() { fake.removed++; } };
  },
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './useMyLocation') return { url: 'stub:location', shortCircuit: true };
    if (specifier === 'expo') return { url: 'stub:expo', shortCircuit: true };
    if (specifier === 'react-native') return { url: 'stub:react-native', shortCircuit: true };
    if (specifier === '../config') return { url: 'stub:config', shortCircuit: true };
    if (specifier === './headingMeasure') return nextResolve('./headingMeasure.ts', context);   // 측정 상자(진짜 · 확장자만 붙인다)
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'stub:location') return { format: 'module', source: 'export const loadLocation = async () => globalThis.fakeHeadingLocation;', shortCircuit: true };
    if (url === 'stub:expo') return { format: 'module', source: "export const requireOptionalNativeModule = (name) => name === 'DeviceHeading' ? globalThis.fakeAndroidHeading.module : null;", shortCircuit: true };
    if (url === 'stub:config') return { format: 'module', source: 'export const MAP_PORT = 38127;', shortCircuit: true };
    if (url === 'stub:react-native') return { format: 'module', source: 'export const Platform = { get OS() { return globalThis.fakeAndroidHeading.os; } };', shortCircuit: true };
    return nextLoad(url, context);
  },
});
const { followPhoneHeading, readHeading, readAndroidHeading } = await import('../src/map/phoneHeading.ts');
const { setMeasuring } = await import('../src/map/headingMeasure.ts');
const settle = async () => { for (let round = 0; round < 10; round++) await Promise.resolve(); };

test('정확도 등급을 ± 도로 바꾸고, 진북을 모르면 자북에서 센다 · 못 믿는 값은 버린다', () => {
  assert.deepEqual(readHeading({ trueHeading: 90, magHeading: 98, accuracy: 3 }), { heading: 90, accuracy: 20 });
  assert.deepEqual(readHeading({ trueHeading: 0, magHeading: 8, accuracy: 2 }), { heading: 0, accuracy: 35 });
  assert.deepEqual(readHeading({ trueHeading: -1, magHeading: 4, accuracy: 1 }), { heading: trueHeading(4), accuracy: 50 });
  assert.equal(readHeading({ trueHeading: 90, magHeading: 98, accuracy: 0 }), null);
  assert.equal(readHeading({ trueHeading: -1, magHeading: -1, accuracy: 3 }), null);
});

test('그만 들으면 센서를 놓고, 알던 방향이 있을 때만 모름(null)을 알린다', async () => {
  const seen = [], stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  fake.callback({ trueHeading: 90, magHeading: 98, accuracy: 3 });
  stop();
  fake.callback({ trueHeading: 180, magHeading: 188, accuracy: 3 });
  assert.deepEqual(seen, [{ heading: 90, accuracy: 20, pitch: null }, null]);
  assert.equal(fake.removed, 1);

  const quiet = [], stopEarly = followPhoneHeading(reading => quiet.push(reading));
  stopEarly();   // 걸기가 끝나기 전
  await settle();
  assert.deepEqual(quiet, []);
});

// 2026-12-18 리뷰: iOS 는 나침반 오류 한 번이면 센서 스트림을 끝낸다 — 다시 걸지 않으면 앱을 뒤로 보냈다 올 때까지 방향이 사라졌다
test('센서가 오류로 끊기면 모름을 알리고 5초 뒤 다시 건다 · 그만 들었으면 다시 걸지 않는다', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const seen = [], started = fake.started, removed = fake.removed;
  const stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  fake.callback({ trueHeading: 90, magHeading: 98, accuracy: 3 });
  fake.fail('나침반 오류');
  assert.deepEqual(seen, [{ heading: 90, accuracy: 20, pitch: null }, null]);
  assert.equal(fake.removed, removed + 1);
  context.mock.timers.tick(4999);
  await settle();
  assert.equal(fake.started, started + 1);
  context.mock.timers.tick(1);
  await settle();
  assert.equal(fake.started, started + 2);
  fake.callback({ trueHeading: 180, magHeading: 188, accuracy: 3 });
  assert.deepEqual(seen.at(-1), { heading: 180, accuracy: 20, pitch: null });

  fake.fail('나침반 오류');
  stop();
  context.mock.timers.tick(5000);
  await settle();
  assert.equal(fake.started, started + 2);
  assert.equal(fake.removed, removed + 2);
});

test('센서가 없으면 아무것도 알리지 않는다', async () => {
  fake.missing = true;
  const seen = [], stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  stop();
  assert.deepEqual(seen, []);
});

test('안드로이드 모듈 값: 자북에 편각을 더하고 오차 추정(도)이 있으면 그것, 없으면 등급 · 못 믿는 등급은 버린다', () => {
  assert.deepEqual(readAndroidHeading({ magHeading: 98.6, level: 3, estimate: 12 }), { heading: 90, accuracy: 12, pitch: null });
  assert.deepEqual(readAndroidHeading({ magHeading: 98.6, level: 2, estimate: null }), { heading: 90, accuracy: 35, pitch: null });
  assert.equal(readAndroidHeading({ magHeading: 98.6, level: 0, estimate: null }), null);
  assert.equal(readAndroidHeading({ magHeading: Number.NaN, level: 3, estimate: null }), null);
});

// 2026-12-18 7단계: 폰 앞뒤 기울기 — 0 평평 · 90 세움 · 0~180 밖은 끝으로 · 수가 아니면 모름
test('안드로이드 모듈 값: 기울기를 0~180 으로 싣고, 없으면(옛 빌드) 모름', () => {
  assert.deepEqual(readAndroidHeading({ magHeading: 98.6, pitch: 62.5, level: 3, estimate: null }), { heading: 90, accuracy: 20, pitch: 62.5 });
  assert.equal(readAndroidHeading({ magHeading: 98.6, pitch: 190, level: 3, estimate: null }).pitch, 180);
  assert.equal(readAndroidHeading({ magHeading: 98.6, pitch: Number.NaN, level: 3, estimate: null }).pitch, null);
});

// 2026-12-20 10단계 측정 상자: 켠 동안만 센서 시각 at(유닉스 ms)이 실린다
test('안드로이드 모듈 값: at 이 수일 때만 싣는다(측정 상자를 끄면 모듈이 null)', () => {
  assert.deepEqual(readAndroidHeading({ magHeading: 98.6, pitch: 30, level: 3, estimate: null, at: 1766200000123.5 }), { heading: 90, accuracy: 20, pitch: 30, at: 1766200000123.5 });
  assert.deepEqual(readAndroidHeading({ magHeading: 98.6, pitch: 30, level: 3, estimate: null, at: null }), { heading: 90, accuracy: 20, pitch: 30 });
});

test('iOS 측정 상자: 켠 동안 방향 값에 JS 가 받은 시각 at · 기울기만 바뀐 값에는 안 싣는다 · 끄면 안 싣는다', async context => {
  let tilt = null;
  android.module = {
    isAvailable() { return false; },
    canTilt() { return true; },
    addListener(name, listener) { tilt = listener; return { remove() {} }; },
  };
  fake.missing = false;
  context.mock.method(Date, 'now', () => 1766200000000);
  setMeasuring(true);
  const seen = [], stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  fake.callback({ trueHeading: 90, magHeading: 98, accuracy: 3 });
  await new Promise(resolve => setTimeout(resolve, 40));   // 묶기 문턱 지나기
  tilt({ pitch: 70 });
  assert.deepEqual(seen, [{ heading: 90, accuracy: 20, pitch: null, at: 1766200000000 }, { heading: 90, accuracy: 20, pitch: 70 }]);
  setMeasuring(false);
  await new Promise(resolve => setTimeout(resolve, 40));
  fake.callback({ trueHeading: 120, magHeading: 128, accuracy: 3 });
  assert.deepEqual(seen.at(-1), { heading: 120, accuracy: 20, pitch: 70 });
  stop();
  android.module = null;
});

test('iOS: 방향은 expo-location · 기울기는 모듈 — 기울기는 방향이 온 뒤에 켜고, 마지막 방향에 붙여 기울기만 바뀌어도 보낸다 · 그만 들으면 둘 다 푼다', async () => {
  let tilt = null, tiltAdded = 0, tiltRemoved = 0;
  android.module = {
    isAvailable() { return false; },
    canTilt() { return true; },
    addListener(name, listener) { assert.equal(name, 'onTilt'); tilt = listener; tiltAdded++; return { remove() { tiltRemoved++; } }; },
  };
  fake.missing = false;
  const removed = fake.removed, seen = [], stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  assert.equal(tiltAdded, 0);   // 방향을 아직 모른다 — 기울기 센서를 켜지 않는다
  fake.callback({ trueHeading: 90, magHeading: 98, accuracy: 3 });
  assert.equal(tiltAdded, 1);
  await new Promise(resolve => setTimeout(resolve, 40));   // 묶기 문턱(lib/heading STEP_MS 33ms) 지나기
  tilt({ pitch: 70 });
  fake.callback({ trueHeading: 90, magHeading: 98, accuracy: 3 });   // 같은 방향이 다시 와도 한 번만 켠다
  assert.deepEqual(seen, [{ heading: 90, accuracy: 20, pitch: null }, { heading: 90, accuracy: 20, pitch: 70 }]);
  assert.equal(tiltAdded, 1);
  fake.fail('나침반 오류');   // 방향 걸기가 끊기면 기울기 센서도 끈다
  assert.equal(tiltRemoved, 1);
  assert.equal(seen.length, 3);   // 끊기면 모름(null)
  assert.equal(seen.at(-1), null);
  stop();
  tilt({ pitch: 10 });
  assert.equal(seen.length, 3);
  assert.equal(tiltRemoved, 1);
  assert.equal(fake.removed, removed + 1);
  android.module = null;
});

test('안드로이드에 모듈이 있으면 그것을 듣고(expo-location 은 걸지 않는다) · 그만 들으면 구독을 푼다 · 모듈이 센서가 없다고 하면 expo-location', async () => {
  android.os = 'android';
  android.module = {
    available: true,
    isAvailable() { return this.available; },
    addListener(name, listener) { assert.equal(name, 'onHeading'); android.listener = listener; return { remove() { android.removed++; } }; },
  };
  fake.missing = false;
  const started = fake.started, seen = [], stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  android.listener({ magHeading: 98.6, level: 3, estimate: null });
  stop();
  assert.deepEqual(seen, [{ heading: 90, accuracy: 20, pitch: null }, null]);
  assert.equal(android.removed, 1);
  assert.equal(fake.started, started);

  android.module.available = false;
  const stopFallback = followPhoneHeading(() => {});
  await settle();
  stopFallback();
  assert.equal(fake.started, started + 1);
  android.os = 'ios';
  android.module = null;
});

test('안드로이드 바로 넣기: 모듈에 지도 출처를 알리고 · 모듈이 넣은 값(direct)은 넣었다고 알리고 · 그만 들을 땐 구독보다 먼저 멈춘다', async () => {
  android.os = 'android';
  const calls = [];
  android.module = {
    isAvailable() { return true; },
    aim(origin, declination) { calls.push(['aim', origin, declination]); return true; },
    addListener(name, listener) { android.listener = listener; return { remove() { calls.push(['remove']); } }; },
  };
  const seen = [], stop = followPhoneHeading((reading, delivered) => seen.push([reading, delivered]));
  assert.deepEqual(calls, [['aim', 'http://127.0.0.1:38127', -8.6]]);
  android.listener({ magHeading: 98.6, level: 3, estimate: null, direct: false });   // 웹뷰를 아직 못 찾음 → 다리로
  android.listener({ magHeading: 128.6, level: 3, estimate: null, direct: true });
  await new Promise(resolve => setTimeout(resolve, 40));   // 묶기 간격(33ms) 지나기
  android.listener({ magHeading: 158.6, level: 3, estimate: null, direct: true });
  stop();
  assert.deepEqual(seen.map(([reading, delivered]) => [reading && Math.round(reading.heading), delivered]), [[90, false], [150, true], [null, false]]);
  assert.deepEqual(calls.slice(1), [['aim', null, -8.6], ['remove']]);
  android.os = 'ios';
  android.module = null;
});

test('다리: 앱이 보내는 heading · headingUp 을 웹이 받고, 지도의 headingUp 을 앱이 읽는다', () => {
  const known = { hasStation: () => false, hasLine: () => false, hasMode: () => false };
  for (const command of [{ type: 'heading', heading: 90, accuracy: 20, pitch: 55, at: null }, { type: 'heading', heading: null, accuracy: null, pitch: null, at: null }, { type: 'headingUp', on: true }]) {
    assert.deepEqual(parseAppMessage(command, known), { ok: true, command });
  }
  // 기울기 · 시각 칸이 없는 옛 앱 · 방향 모름(앱은 칸을 뺀다) → 지도는 모름(null)으로 읽는다
  assert.deepEqual(parseAppMessage({ type: 'heading', heading: 90, accuracy: 20 }, known), { ok: true, command: { type: 'heading', heading: 90, accuracy: 20, pitch: null, at: null } });
  assert.deepEqual(parseMapMessage('{"type":"headingUp","on":false}'), { type: 'headingUp', on: false });
  assert.equal(parseMapMessage('{"type":"headingUp"}'), null);
});
