// 로그인이 끝나면(로그아웃 · 만료 401 · 탈퇴) 지도 화면이 길찾기 · 타고 가기를 비우도록 부르는 whenSignedOut(2026-12-03 사용자 「길찾기 도중 로그아웃하면 그대로 남아」).
// 실제 session.ts · token.ts · api.ts 를 돌리고 바깥(키체인 · fetch · 화면)만 가짜로 둔다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  react: 'export const useSyncExternalStore = () => undefined; export const useEffect = () => undefined;',
  'expo-secure-store': `
    const box = globalThis.__keychain;
    export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
    export const getItem = key => box.get(key) ?? null;
    export const getItemAsync = async key => box.get(key) ?? null;
    export const setItemAsync = async (key, value) => { box.set(key, value); };
    export const deleteItemAsync = async key => { box.delete(key); };`,
  './login': 'export const dropReturnNotice = () => undefined; export const startLogin = async () => null;',
  './toast': 'export const showToast = () => undefined;',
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

globalThis.__keychain = new Map();
const ME = { id: 2, name: 'B', provider: 'apple', avatar: null };
// 서버 답: /api/me 는 그때 정한 상태로, 나머지(사용 횟수 · 로그아웃)는 200
let meStatus = 200;
globalThis.fetch = async (url) => {
  const path = String(url).replace('https://test.invalid', '');
  const status = path === '/api/me' ? meStatus : 200;
  const body = path === '/api/me' && status === 200 ? ME : {};
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
};

const { applyLogin, bootSession, dropSession, refreshMe, signOut, whenSignedOut } = await import('../src/account/session.ts');
const { setDevMode } = await import('../src/map/devMode.ts');
const DEV_KEY = 'syung.dev-mode';

let ended = 0;
whenSignedOut(() => { ended += 1; });
const login = () => applyLogin({ kind: 'ok', token: `token-${Math.random()}`, me: ME });

test('처음부터 로그인 안 한 채 켜면(loading → out) 부르지 않는다 — 비회원 길찾기는 그대로', async () => {
  ended = 0;
  await bootSession();
  assert.equal(ended, 0);
});

test('로그아웃하면 한 번 부른다', async () => {
  ended = 0;
  await login();
  await signOut();
  assert.equal(ended, 1);
});

test('탈퇴(dropSession)도 부른다', async () => {
  ended = 0;
  await login();
  await dropSession('탈퇴했어요');
  assert.equal(ended, 1);
});

test('토큰이 만료돼 /api/me 가 401 이어도 부른다', async () => {
  ended = 0;
  await login();
  meStatus = 401;
  await refreshMe();
  meStatus = 200;
  assert.equal(ended, 1);
});

test('로그아웃하면 개발자 모드 켬 값도 지운다(다음 개발자 계정이 켜진 채로 시작하지 않게)', async () => {
  await login();
  setDevMode(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(globalThis.__keychain.get(DEV_KEY), 'on');
  await signOut();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(globalThis.__keychain.has(DEV_KEY), false);
});
