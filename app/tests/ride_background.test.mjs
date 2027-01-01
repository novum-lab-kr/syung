// 잠금 중 위치 받기(계획서 plans/feature/20261208-슝-잠금-중에도-아직-이-자리-알리기.md · 2026-12-08 리뷰 수정):
// 실제로 서버가 따라가는 것(공유 중 · 잠금 화면 활동을 실제로 띄움)이 있을 때만 켜고, 앱을 안 연 채 끝나도(수명 · 도착) 위치가 올 때 끄고,
// 끄기에 실패하면 다음에 다시 끈다. Android 는 거리 0(서 있어도 위치 사건이 와야 멈춘 JS 타이머가 돈다).
// 실제 rideBackground.ts 를 돌리고 바깥(expo-location · expo-task-manager · AppState · 공유 · 잠금 화면)만 가짜로 둔다. 실행: app/ 에서 npm test
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const fake = {
  os: 'android',
  appState: 'active',
  appListeners: [],
  share: { state: { stage: 'off' }, listeners: [] },
  activityShown: false,
  activityListeners: [],
  serverChecks: 0,
  task: null,
  started: 0,
  startOptions: null,
  running: false,
  stopFails: 0,
  stops: 0,
};
globalThis.fakeBackground = fake;
globalThis.__DEV__ = false;   // RN 이 주는 개발 표시

const location = {
  Accuracy: { High: 4 },
  ActivityType: { OtherNavigation: 4 },
  getForegroundPermissionsAsync: async () => ({ granted: true }),
  startLocationUpdatesAsync: async (_task, options) => { fake.started++; fake.startOptions = options; fake.running = true; },
  hasStartedLocationUpdatesAsync: async () => fake.running,
  stopLocationUpdatesAsync: async () => {
    fake.stops++;
    if (fake.stopFails > 0) { fake.stopFails--; throw new Error('끄기 실패'); }
    fake.running = false;
  },
};
const taskManager = { defineTask: (_name, task) => { fake.task = task; } };
// rideBackground 는 새 네이티브 모듈이 있을 때만 require 로 부른다(옛 빌드 대비) — 그 require 를 가짜로
globalThis.require = (name) => (name === 'expo-task-manager' ? taskManager : location);

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  // 설정에서 고른 언어 없음(i18n/t.ts) → 기기 언어 · 위치 동의는 이미 한 기기(실제 locationConsent.ts 가 읽는다)
  'expo-secure-store': `const box = new Map([['syung.location-consent', '2026-12-01T00:00:00.000Z']]);
export const getItem = (key) => box.get(key) ?? null; export const setItem = (key, value) => { box.set(key, value); };
export const setItemAsync = async (key, value) => { box.set(key, value); }; export const deleteItemAsync = async (key) => { box.delete(key); };`,
  react: 'export const useSyncExternalStore = () => undefined;',
  '../account/session': 'export const recordLocationConsent = () => undefined; export const whenSignedIn = () => undefined;',
  expo: 'export const requireOptionalNativeModule = () => ({});',
  'react-native': `export const AppState = { get currentState() { return globalThis.fakeBackground.appState; }, addEventListener: (_event, listener) => { globalThis.fakeBackground.appListeners.push(listener); return { remove() {} }; } };
export const Platform = { get OS() { return globalThis.fakeBackground.os; } };`,
  // Android 내리기 전 알림(서버에 맡기고 묻기)은 맡긴 것이 없는 것으로 — 켤 조건은 위치 공유 · 잠금 화면 활동으로 본다
  './rideShare': 'export const rideShare = { get state() { return globalThis.fakeBackground.share.state; }, subscribe: (listener) => { globalThis.fakeBackground.share.listeners.push(listener); return () => {}; } };',
  // 「HH:MM」 도착 시각: 시험은 지금(가짜 시계)부터 그 분만큼 뒤로 셈한다(서울 시각 셈은 live_activity 시험 몫)
  './liveActivity': `export const arrivalTime = (clock, now) => { const [hours, minutes] = clock.split(':').map(Number); return now + (hours * 60 + minutes) * 60000; };
export const rideActivityShown = () => globalThis.fakeBackground.activityShown;
export const onActivityChange = (listener) => { globalThis.fakeBackground.activityListeners.push(listener); return () => {}; };
export const checkServerArrival = () => { globalThis.fakeBackground.serverChecks++; return Promise.resolve(); };`,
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

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
mock.timers.enable({ apis: ['Date'], now: 1_000_000_000 });
const background = await import('../src/map/rideBackground.ts');
const consent = await import('../src/map/locationConsent.ts');

const settle = async () => { for (let round = 0; round < 8; round++) await new Promise((resolve) => setImmediate(resolve)); };
const shareOn = (on) => { fake.share.state = { stage: on ? 'on' : 'off' }; for (const listener of fake.share.listeners) listener(); };
const activity = (on) => { fake.activityShown = on; for (const listener of fake.activityListeners) listener(); };
const fix = () => fake.task({ data: { locations: [{ coords: { latitude: 37.6, longitude: 127.07, accuracy: 8 }, timestamp: Date.now() }] }, error: null });
// 타고 가기 하나(도착 「00:30」 = 가짜 시계로 30분 뒤)
const plan = () => ({ arrives: '00:30', legs: [{ type: 'walk' }] });

async function reset() {
  fake.appState = 'active';
  background.setRideBackground(null);
  shareOn(false);
  activity(false);
  await settle();
  fake.started = 0; fake.stops = 0; fake.stopFails = 0; fake.running = false;
}

test('켜는 조건: 타는 중이어도 공유 중이거나 잠금 화면 활동을 실제로 띄웠을 때만 · Android 는 거리 0 · 5초', async () => {
  await reset();
  background.setRideBackground(plan());
  await settle();
  assert.equal(fake.started, 0, '띄울 수 있는 기기여도 실제 활동이 없으면 받지 않는다');
  activity(true);
  await settle();
  assert.equal(fake.started, 1);
  assert.equal(fake.startOptions.distanceInterval, 0, 'Android 는 서 있어도 위치 사건이 오게');
  assert.equal(fake.startOptions.timeInterval, 5000);
  activity(false);
  await settle();
  assert.equal(fake.running, false, '활동이 내려가면 끈다');
  shareOn(true);
  await settle();
  assert.equal(fake.running, true, '공유 중이면 켠다');
  await reset();
});

test('앱을 안 연 채 서버 수명(계획 도착 + 1시간)이 지나면 다음 위치가 올 때 끈다', async () => {
  await reset();
  background.setRideBackground(plan());
  shareOn(true);
  await settle();
  assert.equal(fake.running, true);
  fake.appState = 'background';
  mock.timers.tick(HOUR);
  await fix();
  await settle();
  assert.equal(fake.running, true, '도착 + 1시간 전에는 그대로');
  mock.timers.tick(31 * MINUTE);
  await fix();
  await settle();
  assert.equal(fake.running, false, '수명이 지나면 위치 콜백에서 끈다');
  assert.ok(fake.serverChecks > 0, '위치가 올 때 서버 도착도 본다');
  await reset();
});

test('수명은 도착 시각을 모르면 시작 + 6시간 · 길이 바뀌어도 시작 시각은 이어 간다', () => {
  const start = 5_000_000;
  assert.equal(background.rideEndsAt({ legs: [] }, start), start + 6 * HOUR);
  assert.equal(background.rideEndsAt({ arrives: '00:30', legs: [] }, start), start + 30 * MINUTE + HOUR);
  assert.equal(background.rideEndsAt({ arrives: '09:00', legs: [] }, start), start + 6 * HOUR, '6시간을 넘지 않는다');
});

test('잠금 중 판정이 목적지 앞이라 하면 끄고 · 앞에 오면 웹이 다시 정한다(아직 타는 중이면 다시 켠다)', async () => {
  await reset();
  background.setRideBackground(plan());
  shareOn(true);
  await settle();
  fake.appState = 'background';
  background.rideBackgroundArrived();
  await settle();
  assert.equal(fake.running, false);
  fake.appState = 'active';
  for (const listener of fake.appListeners) listener('active');
  await settle();
  assert.equal(fake.running, true);
  await reset();
});

test('끄기에 실패하면 꺼졌다고 적지 않고 다음 위치가 올 때 다시 끈다', async () => {
  await reset();
  background.setRideBackground(plan());
  shareOn(true);
  await settle();
  fake.appState = 'background';
  fake.stopFails = 1;
  background.setRideBackground(null);
  await settle();
  assert.equal(fake.running, true, '한 번 실패');
  await fix();
  await settle();
  assert.equal(fake.stops, 2, '다시 끈다');
  assert.equal(fake.running, false);
  await reset();
});

// 2026-12-31 이슈: 타고 가는 중에 위치 동의를 철회해도 그 타고 가기가 끝날 때까지 잠금 중 위치를 받았다
const agreeAgain = async () => { const asked = consent.ensureLocationConsent(); consent.answerConsent(true); await asked; };
for (const os of ['ios', 'android']) {
  for (const [name, follow] of [['공유 중', shareOn], ['잠금 화면 활동', activity]]) {
    test(`${os} · ${name}: 위치 동의를 철회하면 바로 끄고 · 다시 동의하면 이어서 받는다`, async () => {
      await reset();
      fake.os = os;
      background.setRideBackground(plan());
      follow(true);
      await settle();
      assert.equal(fake.running, true, '동의한 상태에서는 받는다');
      try {
        consent.withdrawConsent();
        await settle();
        assert.equal(fake.running, false, '철회하면 바로 끈다');
        fake.appState = 'background';
        for (const listener of fake.appListeners) listener('background');
        fake.appState = 'active';
        for (const listener of fake.appListeners) listener('active');
        await settle();
        assert.equal(fake.started, 1, '잠갔다 열어도 동의 없이는 다시 켜지 않는다');
      } finally { await agreeAgain(); }
      await settle();
      assert.equal(fake.running, true, '다시 동의하면 같은 타고 가기를 이어 받는다');
      assert.equal(fake.started, 2);
      fake.os = 'android';
      await reset();
    });
  }
}

test('철회 때 끄기에 실패해도 그 뒤 온 위치는 쓰지 않고 다시 끈다', async () => {
  await reset();
  const heard = [];
  const stopHearing = background.onRideFix((spot) => heard.push(spot));
  background.setRideBackground(plan());
  shareOn(true);
  await settle();
  await fix();
  assert.equal(heard.length, 1, '동의한 상태에서는 판정에 넘긴다');
  try {
    fake.stopFails = 1;
    consent.withdrawConsent();
    await settle();
    assert.equal(fake.running, true, '한 번 실패');
    await fix();
    await settle();
    assert.equal(heard.length, 1, '철회 뒤 위치는 버린다');
    assert.equal(fake.running, false, '다시 끈다');
  } finally { stopHearing(); await agreeAgain(); }
  await reset();
});

// 2026-12-08 재리뷰: iOS 가 5 m 움직일 때만 받으면 서 있는 동안 위치가 안 와 R1(2분) 뒤 붙들기를 놓아 서버가 「탐」으로 넘겼다(#294 재발)
test('iOS 도 거리 0 — 서 있어도 위치가 온다', async () => {
  await reset();
  fake.os = 'ios';
  // Platform 은 모듈을 부를 때 읽으니 iOS 로 새로 부른다(같은 파일 · 다른 주소)
  const iosBackground = await import('../src/map/rideBackground.ts?ios');
  iosBackground.setRideBackground(plan());
  shareOn(true);
  await settle();
  assert.equal(fake.started, 1);
  assert.equal(fake.startOptions.distanceInterval, 0, 'iOS 도 서 있어도 위치가 오게');
  assert.equal(fake.startOptions.pausesUpdatesAutomatically, false, '서 있어도 iOS 가 저절로 멈추지 않게');
  iosBackground.setRideBackground(null);
  await settle();
  fake.os = 'android';
});
