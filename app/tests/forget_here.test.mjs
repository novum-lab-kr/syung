// 위치 동의를 철회하면 웹뷰에 쌓인 개발자 타고 가기 기록의 좌표도 비우게 forgetHere 를 보낸다(2026-12-17).
// 화면(app/index.tsx)의 철회 · 개발자 알림 effect 구간을 잘라 그대로 돌린다 — React 는 흉내만, 동의(locationConsent)는 실제 코드. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseAppMessage } from '../../web/ui/app_bridge.mts';

const STUBS = {
  react: 'export const useSyncExternalStore = () => undefined;',
  'expo-secure-store': `
    const box = globalThis.__keychain;
    export const getItem = key => box.get(key) ?? null;
    export const setItem = (key, value) => { if (globalThis.__keychainBlocked) throw new Error('막힘'); box.set(key, value); };
    export const setItemAsync = async (key, value) => { box.set(key, value); };
    export const deleteItemAsync = async key => { box.delete(key); };`,
  '../account/session': 'export const recordLocationConsent = () => undefined; export const whenSignedIn = () => undefined;',
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const typed = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(typed))) return { url: `${typed.href}${new URL(context.parentURL).search}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    return nextLoad(url, context);
  },
});
globalThis.__keychain = new Map();

const source = readFileSync(new URL('../src/app/index.tsx', import.meta.url), 'utf8');
const from = source.indexOf('  // 위치 동의를 철회하면 길찾기 시트가');
const to = source.indexOf('  // Android 웹뷰는 env(safe-area-inset-*)', from);
assert.ok(from > 0 && to > from, '화면의 철회 구간 표지');
const body = stripTypeScriptTypes(source.slice(from, to));

const AGREED = 'syung.location-consent';
let launches = 0;
// 앱 한 번 켜기: 기기 저장소(__keychain)만 남고 모듈 상태는 새로 — 글(sent)은 지도가 받은 차례대로
async function launch() {
  const query = `?launch=${++launches}`;
  const consent = await import(`../src/map/locationConsent.ts${query}`);
  const forget = existsSync(new URL('../src/map/forgetHere.ts', import.meta.url)) ? await import(`../src/map/forgetHere.ts${query}`) : {};
  const sent = [], effects = [];
  const readyNow = { current: false };
  const map = { current: { send: (command) => sent.push(command) } };
  const render = (ready) => {
    let index = 0;
    readyNow.current = ready;   // 화면에서는 이 구간보다 앞의 effect 가 적는다
    const send = effects.sendFor === ready ? effects.send : (command) => { if (ready) map.current.send(command); };
    effects.sendFor = ready; effects.send = send;
    const useEffect = (run, deps) => {
      const slot = index++, before = effects[slot];
      if (before && deps.every((value, at) => Object.is(value, before.deps[at]))) return;
      before?.stop?.();
      effects[slot] = { deps, stop: run() };
    };
    const names = {
      useEffect, ready, readyNow, map, send, ...forget, whenWithdrawn: consent.whenWithdrawn,
      setJourney: () => undefined, setSelected: () => undefined, forgetLiveMemory: () => null,
      rideShareWithdrawn: () => undefined, forgetLockFix: () => undefined,
      useSession: () => ({ status: 'in' }), rideLogDeveloperOf: () => true, bootSession: () => undefined,
    };
    new Function(...Object.keys(names), body)(...Object.values(names));
  };
  return { render, sent, consent };
}
const start = (agreed = true) => {
  globalThis.__keychain.clear();
  if (agreed) globalThis.__keychain.set(AGREED, '2026-12-01T00:00:00.000Z');
};
const DEVELOPER = { type: 'rideLogDeveloper', on: true };
const FORGET = { type: 'forgetHere' };
// 폰 방향 · 지도 돌리기도 같이 끈다(2026-12-18 나침반)
const NO_HEADING = [{ type: 'heading', heading: null, accuracy: null }, { type: 'headingUp', on: false }];

test('지도가 떠 있을 때 철회하면 바로 한 번 보낸다 · 타고 가기를 끊는 글은 보내지 않는다', async () => {
  start();
  const app = await launch();
  app.render(false); app.render(true);
  assert.deepEqual(app.sent, [DEVELOPER], '철회하지 않으면 보내지 않는다');
  app.consent.withdrawConsent();
  assert.deepEqual(app.sent, [DEVELOPER, FORGET, ...NO_HEADING]);
  app.render(false); app.render(true);
  assert.deepEqual(app.sent.filter(({ type }) => type === 'forgetHere').length, 1, '지도가 다시 떠도 또 보내지 않는다');
});

test('지도가 뜨기 전에 철회하면 준비된 뒤, 쌓인 기록을 보내게 하는 rideLogDeveloper 보다 먼저 보낸다', async () => {
  start();
  const app = await launch();
  app.render(false);
  app.consent.withdrawConsent();
  assert.deepEqual(app.sent, []);
  app.render(true);
  assert.deepEqual(app.sent, [FORGET, DEVELOPER]);
});

test('지도가 뜨기 전에 철회하고 앱을 꺼도 다음에 켤 때 한 번 보낸다', async () => {
  start();
  const before = await launch();
  before.render(false);
  before.consent.withdrawConsent();
  const after = await launch();
  after.render(false); after.render(true);
  assert.deepEqual(after.sent, [FORGET, DEVELOPER]);
  const later = await launch();
  later.render(false); later.render(true);
  assert.deepEqual(later.sent, [DEVELOPER]);
});

test('저장소가 막혀도 이번 실행에서는 준비된 뒤 보낸다', async () => {
  start();
  const app = await launch();
  app.render(false);
  globalThis.__keychainBlocked = true;
  try { app.consent.withdrawConsent(); } finally { globalThis.__keychainBlocked = false; }
  app.render(true);
  assert.deepEqual(app.sent, [FORGET, DEVELOPER]);
});

test('동의한 적 없는 기기에는 보내지 않는다(가짜 GPS 로 쌓은 기록은 그대로)', async () => {
  start(false);
  const app = await launch();
  app.render(false); app.render(true);
  assert.deepEqual(app.sent, [DEVELOPER]);
});

test('웹 다리가 forgetHere 를 받는다', () => {
  const parsed = parseAppMessage(FORGET, { hasStation: () => false, hasLine: () => false, hasMode: () => false });
  assert.deepEqual(parsed, { ok: true, command: FORGET });
});
