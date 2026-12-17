// 지난 장소(src/account/placeHistory.ts): 로그아웃 · 만료 · 다른 회원이면 다음 사람에게 남지 않는다. 바깥(키체인 · fetch)만 가짜. 실행: app/ 에서 npm test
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
    export const setItem = (key, value) => { box.set(key, value); };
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

globalThis.__keychain = new Map([['syung.placeHistory', JSON.stringify({ owner: 7, places: [{ name: '앞사람 집', lat: 37.5, lng: 127 }] })]]);
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' });
const session = await import('../src/account/session.ts');
const { keepPlace, pastPlaces } = await import('../src/account/placeHistory.ts');
const member = id => ({ id, name: 'A', provider: 'apple', avatar: null });
const names = () => pastPlaces().map(hit => hit.name);
const stored = () => globalThis.__keychain.get('syung.placeHistory');

test('누구인지 확인하기 전에는 앞 회원의 것을 보이지 않고, 켤 때 로그인이 끝나 있으면 지운다', async () => {
  assert.equal(session.sessionNow().status, 'loading');
  assert.deepEqual(names(), []);
  await session.bootSession();   // 토큰 없음 → out(whenSignedOut 은 불리지 않는다)
  assert.equal(session.sessionNow().status, 'out');
  assert.deepEqual(names(), []);
  assert.doesNotMatch(stored(), /앞사람/);
});

test('고른 곳은 맨 앞에 남고, 로그인 전에 고른 것은 이어 쓰며, 다른 회원이면 지운다', () => {
  keepPlace({ name: '서울숲', lat: 37.544, lng: 127.037 });
  keepPlace({ name: '강남', lat: 37.498, lng: 127.028, lines: [{ name: '2호선', color: '#0a0' }] });
  assert.deepEqual(names(), ['강남', '서울숲']);
  session.setMe(member(1));
  assert.deepEqual(names(), ['강남', '서울숲']);
  session.setMe(member(2));
  assert.deepEqual(names(), []);
  assert.doesNotMatch(stored(), /서울숲/);
});

test('로그아웃하면 저장소까지 바로 비운다', async () => {
  keepPlace({ name: '서울숲', lat: 37.544, lng: 127.037 });
  await session.signOut();
  assert.doesNotMatch(stored(), /서울숲/);
  assert.deepEqual(names(), []);
});
