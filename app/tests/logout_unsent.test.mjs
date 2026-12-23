// 로그아웃을 서버에 알리지 못한 채 앱이 꺼져도 앞 계정의 출발 전 알림이 이 기기로 오지 않는지.
// 실제 session.ts · commuteAlert.ts · tickets.ts · token.ts · api.ts 를 돌리고 바깥(키체인 · 서버 · iOS 푸시 등록)만 가짜로 둔다. 실행: app/ 에서 npm test
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",
  react: 'export const useSyncExternalStore = () => undefined;',
  'react-native': "export const Platform = { OS: 'ios' }; export const Linking = { openSettings: async () => undefined };",
  expo: 'export const requireOptionalNativeModule = () => globalThis.__phone;',
  'expo-secure-store': `
    const box = globalThis.__keychain;
    export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
    export const getItemAsync = async key => box.get(key) ?? null;
    export const setItemAsync = async (key, value) => { box.set(key, value); };
    export const deleteItemAsync = async key => { box.delete(key); };`,
  './login': 'export const dropReturnNotice = () => undefined; export const startLogin = async () => null;',
  './toast': 'export const showToast = () => undefined;',
  '../map/stopAlarm': 'export const alertPermitted = async () => true; export const askAlertPermission = async () => true; export const pushToken = async () => null;',
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
};
// 앱을 켠다 = 모듈을 새로 읽는다(?run=N 을 앱 모듈끼리 이어 붙인다)
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const typed = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(typed))) return { url: typed.href + new URL(context.parentURL).search, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    return nextLoad(url, context);
  },
});

const keychain = globalThis.__keychain = new Map();
// 아이폰: registered 가 false 면 서버가 보내도 오지 않는다
const phone = globalThis.__phone = {
  registered: false, cuts: 0,
  addListener: () => ({ remove() {} }), takeOpened: async () => null, signedOut: async () => undefined,
  permission: async () => 'granted', requestPermission: async () => true,
  pushToken: async () => { phone.registered = true; return 'phone-token'; },
  unregister: async () => { phone.registered = false; phone.cuts += 1; },
};
// 서버: 세션마다 기기 한 줄 · 같은 토큰을 다른 세션이 등록하면 앞 줄은 지운다(server/store/members.py)
const server = { sessions: new Set(), devices: new Map(), logout: 'ok', online: true, held: [] };
const answer = (status, body = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, init) => {
  const path = String(url).replace('https://test.invalid', '');
  const session = init.headers.Authorization?.replace('Bearer ', '');
  if (!server.online) throw new Error('연결 끊김');
  if (path === '/api/auth/logout') {
    if (server.logout === 'hang') return new Promise((resolve, reject) => { server.held.push({ resolve, reject }); });
    server.sessions.delete(session); server.devices.delete(session);
    return answer(200);
  }
  if (!server.sessions.has(session)) return answer(401);
  if (path === '/api/me') return answer(200, { id: 1, name: session, provider: 'apple', avatar: null });
  if (path === '/api/me/tickets') {
    const place = { name: '가', lat: 37, lng: 127 };
    return answer(200, { tickets: [{ id: 1, name: '출근', from: place, to: place, depart: '08:00', days: [1], route: null, alert: { before: 10 } }] });
  }
  if (path === '/api/me/push-device') {
    const { token } = JSON.parse(init.body);
    for (const [other, saved] of server.devices) if (saved === token) server.devices.delete(other);
    server.devices.set(session, token);
  }
  return answer(200);
};
const arrives = session => phone.registered && server.devices.has(session);
const settle = () => new Promise(resolve => setTimeout(resolve, 20));

let run = 0;
async function openApp() {
  run += 1;
  const session = await import(`../src/account/session.ts?run=${run}`);
  await import(`../src/account/commuteAlert.ts?run=${run}`);
  await session.bootSession();
  await settle();
  return {
    signOut: async () => { const leaving = session.signOut(); await settle(); return leaving; },
    startSignOut: async () => { void session.signOut(); await settle(); },
    login: async (token) => {
      server.sessions.add(token);
      await session.applyLogin({ kind: 'ok', token, me: { id: 1, name: token, provider: 'apple', avatar: null } });
      await settle();
    },
  };
}
beforeEach(() => {
  keychain.clear();
  Object.assign(phone, { registered: false, cuts: 0 });
  server.sessions.clear(); server.devices.clear(); server.held.length = 0;
  Object.assign(server, { logout: 'ok', online: true });
});

test('로그아웃 답이 오기 전에 앱이 꺼지면 다음에 켤 때 푸시를 끊는다', async () => {
  const first = await openApp();
  await first.login('A');
  assert.equal(arrives('A'), true);
  server.logout = 'hang';
  await first.startSignOut();
  assert.equal(arrives('A'), true);   // 서버는 모르고 답도 없다 — 여기서 앱이 꺼진다
  await openApp();
  assert.equal(arrives('A'), false);
  assert.equal(phone.cuts, 1);
  await openApp();
  assert.equal(phone.cuts, 1);   // 한 번 끊으면 표시도 지운다
});

test('그사이 다시 로그인해 등록한 계정의 알림은 다음에 켤 때 끊지 않는다 — 연결 없이 켜도', async () => {
  const first = await openApp();
  await first.login('A');
  server.logout = 'hang';
  await first.startSignOut();
  await first.login('B');
  assert.equal(arrives('B'), true);
  assert.equal(server.devices.has('A'), false);
  server.online = false;
  await openApp();
  assert.equal(arrives('B'), true);
  assert.equal(phone.cuts, 0);
});

test('다시 로그인했지만 등록은 못 했으면 켤 때 끊고 새 계정으로 다시 등록한다', async () => {
  const first = await openApp();
  await first.login('A');
  server.logout = 'hang';
  await first.startSignOut();
  server.online = false;
  await first.login('B');
  server.online = true;
  await openApp();
  assert.equal(phone.cuts, 1);
  assert.equal(server.devices.has('A'), false);
  assert.equal(arrives('B'), true);
});

test('B 가 등록한 뒤에 A 의 로그아웃이 실패로 끝나도 B 의 알림은 온다', async () => {
  const app = await openApp();
  await app.login('A');
  server.logout = 'hang';
  await app.startSignOut();
  await app.login('B');
  server.held[0].reject(new Error('연결 끊김'));
  await settle();
  assert.equal(arrives('B'), true);
});

test('먼저 한 로그아웃의 답을 못 받았으면 뒤 로그아웃이 성공해도 다음에 끊는다', async () => {
  const app = await openApp();
  await app.login('A');
  server.logout = 'hang';
  await app.startSignOut();
  server.logout = 'ok';
  phone.permission = async () => 'denied';   // B 는 기기를 등록하지 않는다
  await app.login('B');
  await app.signOut();
  phone.permission = async () => 'granted';
  assert.equal(arrives('A'), true);
  await openApp();
  assert.equal(arrives('A'), false);
});

test('서버까지 닿은 로그아웃 뒤에는 켜도 끊지 않고, 닿지 못했으면 그 자리에서 끊는다', async () => {
  const first = await openApp();
  await first.login('A');
  await first.signOut();
  await openApp();
  assert.equal(phone.cuts, 0);
  const second = await openApp();
  await second.login('B');
  server.online = false;
  await second.signOut();
  assert.equal(phone.cuts, 1);
  await openApp();
  assert.equal(phone.cuts, 1);
});

// expo-router 는 화면을 열 때 그 화면 파일만 부른다 — /account 링크로 바로 켜면 지도 화면(index.tsx)이 안 불려, 끊을 곳이 없는데 표시만 지워졌다
test('어느 주소로 켜도 불리는 뿌리 레이아웃이 알림 모듈을 불러 둔다', () => {
  const layout = readFileSync(new URL('../src/app/_layout.tsx', import.meta.url), 'utf8');
  assert.match(layout, /^import '\.\.\/account\/commuteAlert';$/m);
});
