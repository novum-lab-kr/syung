// 내리기 전 알람 — iOS 에서 상태를 볼 때(heardAlarm · 계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md S3):
// 같은 열쇠로 겹쳐 부르면 같은 울리기를 기다린다(잠금 중 위치 사건이 알람 예약을 다 마칠 때까지 붙들게) ·
// 보통 알림(서버 푸시가 이미 울림)으로 받은 열쇠도 안내한 것으로 적어, 같은 구간에서 「알람으로 울리기」를 켜도 그 역을 또 울리지 않는다.
// 실제 stopAlarm.ts · stopAlert.ts 를 돌리고 바깥(네이티브 모듈)만 가짜로 둔다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.fakeAlarm = {
  rings: [],
  gate: null,   // 있으면 ring 이 이 Promise 를 기다린다(네이티브 예약이 걸리는 사이)
  module: {
    isSupported: () => true,
    permission: () => 'granted',
    requestPermission: async () => true,
    async ring(title, body, alarm) { fakeAlarm.rings.push({ title, alarm }); if (fakeAlarm.gate) await fakeAlarm.gate; return true; },
    stop() {},
  },
};

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",
  expo: 'export const requireOptionalNativeModule = () => globalThis.fakeAlarm.module;',
  'react-native': 'export const Platform = { OS: "ios" }; export const AppState = { currentState: "background", addEventListener: () => ({ remove() {} }) };',
  react: 'export const useSyncExternalStore = () => undefined;',
  'expo-secure-store': 'export const getItem = () => null; export const setItem = () => undefined; export const setItemAsync = async () => undefined;',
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

const { heardAlarm } = await import('../src/map/stopAlarm.ts');
const { setStopAlert } = await import('../src/map/stopAlert.ts');
const state = (alarm) => ({ step: 'ride', leg: 1, alarm, alarmTitle: '교대까지 1역 남았어요', alarmBody: '' });

test('보통 알림으로 받은 역은 「알람으로 울리기」를 켠 뒤 다시 봐도 울리지 않는다', async () => {
  setStopAlert({ on: true, alarm: false });
  await heardAlarm('ride-a', state('1:3'));
  assert.equal(fakeAlarm.rings.length, 0);   // iOS 보통 알림은 서버 푸시가 울렸다
  setStopAlert({ alarm: true });
  await heardAlarm('ride-a', state('1:3'));
  assert.equal(fakeAlarm.rings.length, 0);
  await heardAlarm('ride-a', state('1:4'));   // 다음 역은 알람으로
  assert.deepEqual(fakeAlarm.rings, [{ title: '교대까지 1역 남았어요', alarm: true }]);
});

test('같은 열쇠로 겹쳐 부르면 둘 다 울리기가 끝날 때까지 기다리고 한 번만 울린다', async () => {
  let open;
  fakeAlarm.gate = new Promise((resolve) => { open = resolve; });
  let done = 0;
  const first = heardAlarm('ride-b', state('1:3')).then(() => { done++; });
  const second = heardAlarm('ride-b', state('1:3')).then(() => { done++; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(done, 0);   // 알람 예약이 끝나기 전에 끝났다고 하지 않는다
  open();
  await Promise.all([first, second]);
  assert.equal(done, 2);
  assert.equal(fakeAlarm.rings.length, 2);   // 앞 시험의 1 + 이번 1
});
