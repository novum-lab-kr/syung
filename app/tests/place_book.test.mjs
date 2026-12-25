// 외국어 화면의 행사 · 명소 이름(src/data/placeBook.ts · i18n/placeName.ts): 목록이 늦게 와도 바뀌고, 같은 이름의 다른 곳은 자리로 가르고, 정류장은 소리대로.
// 앱 언어는 모듈을 처음 읽을 때 정해져 여기서는 영어로 돌린다(바깥만 가짜). 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { setLang } from '../../web/i18n/index.mts';

const STUBS = {
  react: 'export const useSyncExternalStore = (subscribe, read) => { globalThis.heard ??= subscribe(() => { globalThis.redraws = (globalThis.redraws ?? 0) + 1; }); return read(); };',
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
  '../i18n/t': "export const LANG = 'en'; export const LANG_HEADERS = { 'X-Test': 'en' };",
};
const WEB_I18N = new URL('../../web/i18n/index.mts', import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './names') return { url: WEB_I18N, shortCircuit: true };
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    return url.startsWith('stub:') ? { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true } : nextLoad(url, context);
  },
});
setLang('en');
const asked = [];
let online = false;
const PALACE = { name: '가짜궁', lat: 37.58, lng: 126.99, i18n: { en: { name: 'Fake Palace' } } };
const TWINS = [{ name: '쌍둥이절', lat: 37.5, lng: 127, i18n: { en: { name: 'South Temple' } } }, { name: '쌍둥이절', lat: 37.7, lng: 127, i18n: { en: { name: 'North Temple' } } }];
globalThis.fetch = async (url) => {
  asked.push(new URL(url).pathname);
  if (!online) throw new Error('끊김');
  return Response.json(url.endsWith('/fun-places') ? { places: [PALACE, ...TWINS] } : { events: [{ name: '가짜 전시', lat: 37.57, lng: 126.97, i18n: { en: { name: 'Fake Exhibition' } } }] });
};
const { loadPlaceNames, noteRideGoal, usePlaceNames } = await import('../src/data/placeBook.ts');
const { endLabel, endWords, stopLabel } = await import('../src/i18n/placeName.ts');

test('못 받으면 소리대로, 다음에 받으면 바뀌고 다시 그리라고 알린다 · 받은 뒤에는 다시 묻지 않는다', async () => {
  usePlaceNames();
  await loadPlaceNames();
  const sound = endLabel('가짜궁', PALACE);
  assert.doesNotMatch(sound, /[가-힣]|Fake/);
  online = true;
  const before = globalThis.redraws ?? 0, version = usePlaceNames();
  await Promise.all([loadPlaceNames(), loadPlaceNames()]);
  assert.equal(asked.length, 4);   // 끊김 2 + 겹쳐 불러도 2
  assert.ok(globalThis.redraws > before && usePlaceNames() > version);
  assert.deepEqual(endWords('가짜궁', PALACE), { main: 'Fake Palace', ko: '가짜궁' });
  assert.equal(endLabel('가짜 전시'), 'Fake Exhibition');
  await loadPlaceNames();
  assert.equal(asked.length, 4);
  // 이미 바꾼 이름을 한 번 더 거쳐도 그대로(승차권 단계 목록)
  assert.equal(endLabel(endLabel('가짜궁', PALACE)), 'Fake Palace');
  // 같은 이름의 정류장은 소리대로
  assert.equal(stopLabel('가짜궁'), sound);
});

test('같은 이름의 다른 곳은 자리로 가르고, 멀면 붙이지 않는다', () => {
  assert.equal(endLabel('쌍둥이절', TWINS[0]), 'South Temple');
  assert.equal(endLabel('쌍둥이절', TWINS[1]), 'North Temple');
  assert.doesNotMatch(endLabel('쌍둥이절'), /Temple/);
  assert.doesNotMatch(endLabel('쌍둥이절', { lat: 36, lng: 127 }), /Temple/);
});

test('이어 가는 타고 가기: 지하철로 끝나거나 자리가 이상하면 적지 않고, 걷기로 끝나면 길 끝 자리로 가른다', () => {
  for (const legs of [[], [null], [{ type: 'walk', path: [[127, 37.7]] }, { type: 'ride', stations: [1] }], [{ type: 'walk', path: [['x', 1]] }]]) noteRideGoal('쌍둥이절', { legs });
  assert.doesNotMatch(endLabel('쌍둥이절'), /Temple/);
  noteRideGoal('쌍둥이절', { legs: [{ type: 'walk', path: [[127, 37.6], [127, 37.7]] }] });
  assert.equal(endLabel('쌍둥이절'), 'North Temple');
});
