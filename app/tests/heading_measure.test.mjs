// 측정 상자(2026-12-20 10단계)의 앱 몫: 센서 간격 통계 · 잰 곳(from) · 켠 동안만 실리는 at 이 지도 다리(web/ui/app_bridge)에 그대로 들어가는지.
// 계획서 plans/feature/20261218-슝-도보-회전-안내-나침반.md 「계약 정본」 측정 상자. 바깥(expo · react-native · 방향 모듈)만 가짜. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { parseAppMessage } from '../../web/ui/app_bridge.mts';

// os · 방향 모듈(modules/device-heading) 가짜
const fake = { os: 'ios', module: null };
globalThis.fakeMeasure = fake;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'expo') return { url: 'stub:expo', shortCircuit: true };
    if (specifier === 'react-native') return { url: 'stub:react-native', shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'stub:expo') return { format: 'module', source: "export const requireOptionalNativeModule = (name) => name === 'DeviceHeading' ? globalThis.fakeMeasure.module : null;", shortCircuit: true };
    if (url === 'stub:react-native') return { format: 'module', source: 'export const Platform = { get OS() { return globalThis.fakeMeasure.os; } };', shortCircuit: true };
    return nextLoad(url, context);
  },
});
const { gapStats, noteJsSample, setMeasuring, takeSensorStats, refreshRate, isMeasuring } = await import('../src/map/headingMeasure.ts');

const known = { hasMode: () => true, hasStation: () => true, hasLine: () => true };

test('간격 통계: 평균 · p90 · 최대 · 개수(없으면 null)', () => {
  assert.equal(gapStats([]), null);
  assert.deepEqual(gapStats([20]), { avg: 20, p90: 20, max: 20, n: 1 });
  const gaps = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  assert.deepEqual(gapStats(gaps), { avg: 55, p90: 90, max: 100, n: 10 });
  assert.deepEqual(gapStats([16.66, 16.67, 33.4]), { avg: 22.2, p90: 33.4, max: 33.4, n: 3 });
});

test('iOS: 켠 동안만 JS 가 받은 시각 · 간격을 적고(from js) 가져가면 비운다', () => {
  fake.os = 'ios';
  fake.module = { isAvailable: () => false, refreshRate: async () => 120 };
  assert.equal(noteJsSample(1000), null);   // 꺼져 있으면 안 적는다
  setMeasuring(true);
  assert.equal(isMeasuring(), true);
  assert.equal(noteJsSample(1000), 1000);
  noteJsSample(1050);
  noteJsSample(1150);
  assert.deepEqual(takeSensorStats(), { avg: 75, p90: 100, max: 100, n: 2, from: 'js' });
  assert.equal(takeSensorStats(), null);
  setMeasuring(false);
  assert.equal(noteJsSample(1200), null);
});

test('안드로이드 방향 모듈: 켜고 끔을 모듈에 알리고 센서 간격은 모듈 값(from sensor)', () => {
  const told = [];
  fake.os = 'android';
  fake.module = { isAvailable: () => true, measure: (on) => { told.push(on); return true; }, sensorGaps: () => [20, 20, 40], refreshRate: () => 90 };
  setMeasuring(true);
  noteJsSample(1000); noteJsSample(1500);   // 안드로이드 모듈이 있으면 JS 간격은 쓰지 않는다
  assert.deepEqual(takeSensorStats(), { avg: 26.7, p90: 40, max: 40, n: 3, from: 'sensor' });
  setMeasuring(false);
  assert.deepEqual(told, [true, false]);
});

test('안드로이드에 방향 모듈이 없으면(expo-location 길) JS 간격(from js)', () => {
  fake.os = 'android';
  fake.module = { isAvailable: () => false };
  setMeasuring(true);
  noteJsSample(1000); noteJsSample(1200);
  assert.deepEqual(takeSensorStats(), { avg: 200, p90: 200, max: 200, n: 1, from: 'js' });
  setMeasuring(false);
});

test('주사율: 안드로이드는 바로 · iOS 는 Promise · 모르면 null', async () => {
  fake.module = { isAvailable: () => true, refreshRate: () => 120.00000762939453 };
  assert.equal(await refreshRate(), 120);
  fake.module = { isAvailable: () => false, refreshRate: async () => 60 };
  assert.equal(await refreshRate(), 60);
  fake.module = { isAvailable: () => false, refreshRate: () => 0 };
  assert.equal(await refreshRate(), null);
  fake.module = { isAvailable: () => false };
  assert.equal(await refreshRate(), null);
  fake.module = null;
  assert.equal(await refreshRate(), null);
});

test('앱이 보내는 measure · at 실린 heading 을 지도가 그대로 받는다', () => {
  const sensor = { avg: 20, p90: 21.5, max: 40, n: 50, from: 'sensor' };
  assert.deepEqual(parseAppMessage({ type: 'measure', on: true, sensor, hz: 120 }, known), { ok: true, command: { type: 'measure', on: true, sensor, hz: 120 } });
  assert.deepEqual(parseAppMessage({ type: 'measure', on: true, sensor: null, hz: null }, known), { ok: true, command: { type: 'measure', on: true, sensor: null, hz: null } });
  assert.deepEqual(parseAppMessage({ type: 'measure', on: false }, known), { ok: true, command: { type: 'measure', on: false, sensor: null, hz: null } });
  assert.deepEqual(parseAppMessage({ type: 'heading', heading: 90, accuracy: 20, pitch: 45, at: 1766200000000 }, known), { ok: true, command: { type: 'heading', heading: 90, accuracy: 20, pitch: 45, at: 1766200000000 } });
});
