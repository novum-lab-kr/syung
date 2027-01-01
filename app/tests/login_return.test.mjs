// 로그인 복귀 주소 해석(2026-12-03 구글 앱 로그인 실패): 실제 login.ts 를 돌리고 바깥(브라우저 창 · 서버 호출 · 기기 모듈)만 가짜로 둔다.
// 구글 로그인은 복귀 주소 끝에 #조각이 붙어 와(syung://login?code=…#) code 에 '#' 가 섞여 서버가 invalid_code 로 거절했다.
// 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const VERIFIER = 'v'.repeat(43);
const CODE = 'c'.repeat(43);   // 서버 일회용 코드(secrets.token_urlsafe(32) — 43자)

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  'expo-secure-store': 'export const getItem = () => null; export const setItem = () => undefined;',   // 설정에서 고른 언어 없음(i18n/t.ts) → 기기 언어
  'expo-apple-authentication': 'export const isAvailableAsync = async () => true; export const signInAsync = async (options) => { globalThis.__asked = options; return { identityToken: "apple-token", fullName: { givenName: "민", familyName: null }, ...globalThis.__appleMore }; }; export const AppleAuthenticationScope = { FULL_NAME: 0, EMAIL: 1 };',
  'expo-crypto': 'export const CryptoDigestAlgorithm = {}; export const digestStringAsync = async () => "";',
  'expo-web-browser': 'export const openAuthSessionAsync = async () => globalThis.__opened;',
  'react-native': "export const Platform = { OS: 'ios' };",
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
  './api': `
    export const isRecord = value => typeof value === 'object' && value !== null && !Array.isArray(value);
    export const meOf = value => value;
    export const errorCode = body => body?.error?.code ?? null;
    export const errorMessage = () => null;
    export const call = async (method, path, body) => { globalThis.__calls.push({ method, path, body }); return globalThis.__reply; };`,
  './pkce': `export const makeVerifier = () => '${VERIFIER}'; export const challengeOf = async () => 'x'.repeat(43);`,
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

globalThis.__calls = [];
const ME = { id: 1, name: 'A', provider: 'google', avatar: null, developer: false };
globalThis.__reply = { ok: true, status: 200, body: { token: 'token-A', expiresAt: 1, new: false, me: ME } };

const { parseReturn, startLogin } = await import('../src/account/login.ts');

test('복귀 주소 끝의 #조각은 code · error 에 섞이지 않는다', () => {
  assert.deepEqual(parseReturn(`syung://login?code=${CODE}#`), { code: CODE });
  assert.deepEqual(parseReturn(`syung://login?code=${CODE}#_=_`), { code: CODE });
  assert.deepEqual(parseReturn('syung://login?error=denied#'), { error: 'denied' });
  assert.deepEqual(parseReturn('syung://login#'), {});
});

test('#조각이 없는 주소는 그대로 푼다 · 다른 주소는 null', () => {
  assert.deepEqual(parseReturn(`syung://login?code=${CODE}`), { code: CODE });
  assert.deepEqual(parseReturn('syung://login?error=provider'), { error: 'provider' });
  assert.equal(parseReturn('syung://login-x?code=1'), null);
});

test('구글처럼 # 가 붙어 돌아와도 서버에 43자 code 그대로 보내 로그인된다', async () => {
  globalThis.__calls = [];
  globalThis.__opened = { type: 'success', url: `syung://login?code=${CODE}#` };
  const result = await startLogin({ provider: 'google', browser: true, native: false });
  assert.equal(result.kind, 'ok');
  assert.deepEqual(globalThis.__calls, [{ method: 'POST', path: '/api/auth/app/token', body: { code: CODE, codeVerifier: VERIFIER } }]);
});

// 2027-01-01: 이메일은 쓰지 않으니 Apple 창에서 묻지 않는다(처리방침과 같게)
test('기본 Apple 로그인은 이름만 묻고 · 받은 이름은 그대로 서버에 보낸다', async () => {
  globalThis.__calls = [];
  const result = await startLogin({ provider: 'apple', browser: true, native: true });
  assert.equal(result.kind, 'ok');
  assert.deepEqual(globalThis.__asked.requestedScopes, [0], 'FULL_NAME 만');
  assert.deepEqual(globalThis.__calls, [{ method: 'POST', path: '/api/auth/apple/native', body: { identityToken: 'apple-token', nonce: VERIFIER, fullName: { givenName: '민' } } }]);
});

// 2027-01-01: 탈퇴할 때 Apple 연결을 끊게 서버가 쓸 코드(한 번 · 5분) — 선택 칸이라 없으면 칸째 뺀다
test('Apple 이 준 authorizationCode 를 그대로 서버에 보내고 · 없으면 칸을 빼고 로그인한다', async () => {
  const base = { identityToken: 'apple-token', nonce: VERIFIER, fullName: { givenName: '민' } };
  for (const [given, sent] of [
    [{ authorizationCode: 'apple-code' }, { ...base, authorizationCode: 'apple-code' }],
    [{ authorizationCode: null }, base],
    [{ authorizationCode: '' }, base],
    [{}, base],
  ]) {
    globalThis.__calls = [];
    globalThis.__appleMore = given;
    const result = await startLogin({ provider: 'apple', browser: true, native: true });
    assert.equal(result.kind, 'ok');
    assert.equal(globalThis.__calls.length, 1);
    assert.deepEqual(globalThis.__calls[0].body, sent);
    assert.equal('authorizationCode' in globalThis.__calls[0].body, 'authorizationCode' in sent);
    assert.ok(!JSON.stringify(result).includes('apple-code'), '코드는 로그인 결과에 남기지 않는다');
  }
  delete globalThis.__appleMore;
});
