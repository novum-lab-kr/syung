// 지도 길게 눌러 출발 · 도착의 앱 몫(계획서 20261210 「계약 정본」): 다리 mapLongPress 검사 · GET /api/place/reverse 주소 받기(못 받으면 null).
// 실제 bridge.ts · data/reverse.ts 를 돌리고 바깥(언어 · 키체인 · fetch)만 가짜로 둔다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'en-US' }];",   // 외국어 화면 — Accept-Language 가 실리는지 본다
  'expo-secure-store': `
    export const getItemAsync = async () => null;
    export const setItemAsync = async () => undefined;`,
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

const asked = [];
let answer = () => new Response(JSON.stringify({ address: '서울 중구 세종대로 110', kind: 'road' }), { status: 200 });
globalThis.fetch = async (url, init) => {
  asked.push({ url: String(url), headers: init.headers });
  return answer();
};

const { parseMapMessage } = await import('../src/map/bridge.ts');
const { addressOf, fetchAddress } = await import('../src/data/reverse.ts');

test('다리: mapLongPress 는 숫자 lat · lng(지구 범위 안)만 받는다', () => {
  assert.deepEqual(parseMapMessage(JSON.stringify({ type: 'mapLongPress', lat: 37.5665, lng: 126.978 })), { type: 'mapLongPress', lat: 37.5665, lng: 126.978 });
  for (const bad of [
    { type: 'mapLongPress', lat: '37.5', lng: 126.9 },
    { type: 'mapLongPress', lat: 37.5 },
    { type: 'mapLongPress', lat: 91, lng: 126.9 },
    { type: 'mapLongPress', lat: 37.5, lng: -181 },
    { type: 'mapLongPress', lat: null, lng: 126.9 },
  ]) assert.equal(parseMapMessage(JSON.stringify(bad)), null, JSON.stringify(bad));
});

test('주소 칸: 글이면 그대로(앞뒤 빈칸 뺌) · null · 빈 글 · 모양이 다르면 null', () => {
  assert.equal(addressOf({ address: ' 서울 중구 세종대로 110 ', kind: 'road' }), '서울 중구 세종대로 110');
  assert.equal(addressOf({ address: null, kind: null }), null);
  assert.equal(addressOf({ address: '  ', kind: 'road' }), null);
  assert.equal(addressOf({ error: { code: 'unavailable', message: '주소를 받지 못했어요' } }), null);
  assert.equal(addressOf(null), null);
});

test('주소 받기: 소수 5자리 좌표 · 화면 언어로 묻고 주소를 돌려준다', async () => {
  asked.length = 0;
  assert.equal(await fetchAddress(37.566535123, 126.977969876, new AbortController().signal), '서울 중구 세종대로 110');
  assert.equal(asked.length, 1);
  assert.equal(asked[0].url, 'https://test.invalid/api/place/reverse?lat=37.56654&lng=126.97797');
  assert.equal(asked[0].headers['Accept-Language'], 'en');
});

test('주소 받기: 503 · 400 · 연결 실패 · 깨진 JSON 은 null(화면은 「지도에서 고른 곳」)', async () => {
  const replies = [
    () => new Response(JSON.stringify({ error: { code: 'unavailable', message: 'x' } }), { status: 503 }),
    () => new Response(JSON.stringify({ error: { code: 'bad_coordinates', message: 'x' } }), { status: 400 }),
    () => { throw new TypeError('Network request failed'); },
    () => new Response('<html>', { status: 200 }),
  ];
  for (const reply of replies) {
    answer = reply;
    assert.equal(await fetchAddress(37.5, 126.9, new AbortController().signal), null);
  }
});
