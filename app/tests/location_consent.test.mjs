// 위치 동의의 취소 기억(2026-12-18 사용자 피드백 「언어 바꿀 때마다 위치 모달이 다시 뜨는 것도 거슬려」) — 웹 tests/location_consent.test.mjs 와 같은 뜻.
// 실제 locationConsent.ts 를 돌리고 저장소 · 서버 기록만 가짜로 둔다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const saved = new Map();
globalThis.fakeSaved = saved;
globalThis.fakeRecords = [];
const STUBS = {
  'expo-secure-store': `const saved = globalThis.fakeSaved;
    export const getItem = key => saved.get(key) ?? null;
    export const setItemAsync = async (key, value) => { saved.set(key, value); };
    export const deleteItemAsync = async key => { saved.delete(key); };`,
  react: 'export const useSyncExternalStore = (_subscribe, read) => read();',
  '../account/session': 'export const recordLocationConsent = entry => { globalThis.fakeRecords.push(entry.action); }; export const whenSignedIn = () => {};',
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier === './consentEdge') return { url: new URL('./consentEdge.ts', context.parentURL).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    return nextLoad(url, context);
  },
});

// 앱을 새로 켠 것처럼 모듈을 다시 읽는다(저장한 값은 그대로)
let launches = 0;
const launch = () => import(`../src/map/locationConsent.ts?launch=${++launches}`);
const fresh = () => { saved.clear(); globalThis.fakeRecords.length = 0; return launch(); };

test('취소하면 다음 실행에도 저절로 묻지 않고, 손으로 누르면 묻는다', async () => {
  const first = await fresh();
  const auto = first.ensureLocationConsentQuietly();
  assert.equal(first.isConsentOpen(), true, '처음에는 저절로 묻는다');
  first.answerConsent(false);
  assert.equal(await auto, false);
  assert.equal(await first.ensureLocationConsentQuietly(), false);
  assert.equal(first.isConsentOpen(), false);
  assert.deepEqual(globalThis.fakeRecords, [], '취소는 서버 기록이 아니다');

  const second = await launch();
  assert.equal(await second.ensureLocationConsentQuietly(), false);
  assert.equal(second.isConsentOpen(), false);
  const pressed = second.ensureLocationConsent();
  assert.equal(second.isConsentOpen(), true);
  const joined = second.ensureLocationConsentQuietly();   // 떠 있는 시트의 답을 같이 기다린다
  second.answerConsent(true);
  assert.deepEqual(await Promise.all([pressed, joined]), [true, true]);
  assert.equal(saved.has('syung.location-declined'), false, '동의하면 취소 기억을 지운다');
});

test('동의를 철회한 것은 취소로 치지 않는다', async () => {
  const consent = await fresh();
  const asked = consent.ensureLocationConsent();
  consent.answerConsent(true);
  await asked;
  consent.withdrawConsent();
  void consent.ensureLocationConsentQuietly();
  assert.equal(consent.isConsentOpen(), true);
});
