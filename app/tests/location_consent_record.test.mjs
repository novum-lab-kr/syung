// 위치 동의 서버 기록(계획서 20261201 · 서버 POST /api/me/location-consent): 실제 locationConsent.ts · session.ts · api.ts · token.ts 를 돌리고 바깥(키체인 · fetch · 화면)만 가짜로 둔다.
// 로그인 중일 때만 보낸다 · 익명은 안 보낸다 · 로그인한 때 기기에 있던 동의를 한 번 올린다 · 실패해도 동의 흐름은 그대로
// 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  react: 'export const useSyncExternalStore = () => undefined;',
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

const CONSENT_KEY = 'syung.location-consent';
const STORED_AT = '2026-11-20T03:00:00.000Z';
// 로그인 전에 이 기기에서 이미 동의해 둔 상태로 시작한다(D2 — 로그인 때 올릴 기록)
globalThis.__keychain = new Map([[CONSENT_KEY, STORED_AT]]);
const ME = { id: 7, name: 'C', provider: 'kakao', avatar: null };

// 보낸 요청을 모두 적어 두고 곧바로 답한다(동의 기록은 서버가 막혀도 동의 흐름이 이어져야 하니 답 상태를 바꿔 본다)
const sent = [];
let consentStatus = 204;
globalThis.fetch = async (url, init) => {
  const path = String(url).replace('https://test.invalid', '');
  sent.push({ path, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
  if (path === '/api/me/location-consent' && consentStatus === 0) throw new Error('연결 끊김');
  const status = path === '/api/me/location-consent' ? consentStatus : 204;
  return new Response(status === 204 ? null : JSON.stringify({ error: { code: 'bad_request', message: '틀림' } }), { status, headers: { 'content-type': 'application/json' } });
};
const settle = () => new Promise(resolve => setTimeout(resolve, 5));
const consentRequests = () => sent.filter(item => item.path === '/api/me/location-consent');

const { LOCATION_TERMS_VERSION, answerConsent, ensureLocationConsent, hasConsent, subscribeConsent, withdrawConsent } = await import('../src/map/locationConsent.ts');
const { applyLogin, signOut } = await import('../src/account/session.ts');

test('약관 판 상수는 공통 스펙 값(웹과 같은 이름 · 같은 값)', () => {
  assert.equal(LOCATION_TERMS_VERSION, '2026-12-22');
});

test('익명: 철회 · 동의를 해도 서버에 보내지 않는다(기기에만)', async () => {
  withdrawConsent();
  const asking = ensureLocationConsent();
  answerConsent(true);
  assert.equal(await asking, true);
  await settle();
  assert.equal(consentRequests().length, 0);
  assert.ok(globalThis.__keychain.get(CONSENT_KEY), '기기에는 동의 날짜');
});

test('로그인한 때 기기에 있던 동의를 그 날짜 그대로 한 번 올린다(migrated · 약관 판 없음)', async () => {
  const deviceAt = globalThis.__keychain.get(CONSENT_KEY);
  sent.length = 0;
  await applyLogin({ kind: 'ok', token: 'token-C', me: ME });
  await settle();
  const requests = consentRequests();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].method, 'POST');
  assert.equal(requests[0].headers['X-Requested-With'], 'syung', 'CSRF 머리말');
  assert.equal(requests[0].headers.Authorization, 'Bearer token-C');
  assert.deepEqual(requests[0].body, { action: 'agree', at: deviceAt, migrated: true, source: 'app' });
});

test('로그인 중: 철회 줄 → withdraw 1회 · 동의 버튼 → agree 1회(약관 판 · 기기에 적은 날짜와 같은 시각)', async () => {
  sent.length = 0;
  withdrawConsent();
  await settle();
  let requests = consentRequests();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.action, 'withdraw');
  assert.equal(requests[0].body.source, 'app');
  assert.ok(!Number.isNaN(Date.parse(requests[0].body.at)) && requests[0].body.at.endsWith('Z'), '시간대가 붙은 ISO 시각');
  assert.equal(requests[0].body.migrated, undefined);

  sent.length = 0;
  const asking = ensureLocationConsent();
  answerConsent(true);
  assert.equal(await asking, true);
  await settle();
  requests = consentRequests();
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].body, { action: 'agree', at: globalThis.__keychain.get(CONSENT_KEY), termsVersion: LOCATION_TERMS_VERSION, source: 'app' });

  sent.length = 0;
  const again = ensureLocationConsent();   // 이미 동의 — 시트 없이 바로 true · 다시 보내지 않는다
  assert.equal(await again, true);
  await settle();
  assert.equal(consentRequests().length, 0);
});

test('서버가 거절하거나 연결이 끊겨도 동의 · 철회는 기기에서 그대로 된다', async () => {
  for (const status of [400, 0]) {
    consentStatus = status;
    withdrawConsent();
    assert.equal(hasConsent(), false);
    const asking = ensureLocationConsent();
    answerConsent(true);
    assert.equal(await asking, true);
    await settle();
    assert.equal(hasConsent(), true);
    assert.ok(globalThis.__keychain.get(CONSENT_KEY));
  }
  consentStatus = 204;
});

test('로그아웃 뒤에는 다시 보내지 않는다', async () => {
  await signOut();
  await settle();
  sent.length = 0;
  withdrawConsent();
  await settle();
  assert.equal(consentRequests().length, 0);
});

test('철회 · 다시 동의하면 보고 있는 화면에 바로 알린다(메뉴의 철회 줄이 사라지고 나타난다)', async () => {
  if (!hasConsent()) { const first = ensureLocationConsent(); answerConsent(true); await first; }
  const seen = [];
  const stop = subscribeConsent(() => seen.push(hasConsent()));
  withdrawConsent();
  assert.deepEqual(seen, [false]);
  const asking = ensureLocationConsent();
  answerConsent(true);
  await asking;
  assert.equal(seen.at(-1), true);
  stop();
});
