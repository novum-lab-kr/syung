// 앱이 import 하는 웹 모듈의 글 언어 — 계약 정본 「앱이 웹 모듈 언어 정하기」(계획서 plans/feature/20261209-슝-다국어-영어-일본어-중국어.md).
// 기기 언어를 일본어로 두고 i18n/webLang.ts 를 먼저 읽은 뒤 웹 모듈을 읽어, 맨 위 상수(SHARE_* · RIDE_END_LABEL)와 웹 쪽 역 이름이 일본어인지 본다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ja-JP' }];",   // 일본어 기기
  'expo-secure-store': 'export const getItem = () => null;',   // 설정에서 고른 언어 없음(자동)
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

// names.ts · webLang.ts 는 Metro 처럼 require 로 표 · 사전을 읽는다 — Node ESM 에는 없어 그 파일 자리 기준 require 를 넣어 준다(같은 폴더)
globalThis.require = createRequire(new URL('../src/i18n/webLang.ts', import.meta.url));

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
// 시험의 기대값: 일본어 사전 파일을 따로 돌려 얻은 words(앱이 읽는 것과 같은 파일)
const box = {};
vm.runInNewContext(read('../../web/i18n/ja.js'), box);
const WORDS = box.__syungI18n.words;
const NAMES = JSON.parse(read('../../web/i18n/names/ja.json'));

await import('../src/i18n/webLang.ts');   // 앱 진입점(app/index.ts)이 맨 먼저 하는 일
const i18n = await import('../../web/i18n/index.mts');
const share = await import('../../web/lib/ride-share-send.mts');
const ride = await import('../../web/lib/ride-along.mts');

test('웹 모듈 언어가 앱 언어(일본어)로 정해진다', () => {
  assert.equal(i18n.lang(), 'ja');
  assert.equal(i18n.tr('취소'), WORDS['취소']);
});

test('웹 모듈 맨 위 상수(위치 공유 · 공유 글 · 안내 종료)가 처음 읽을 때 일본어로 정해진다', () => {
  for (const ko of ['위치 공유', '[슝] 지금 이동 중 · 실시간 위치', '안내 종료']) assert.ok(WORDS[ko], `사전에 ${ko} 가 있어야 한다`);
  assert.equal(share.SHARE_LABEL, WORDS['위치 공유']);
  assert.equal(share.SHARE_TEXT.title, WORDS['[슝] 지금 이동 중 · 실시간 위치']);
  assert.equal(ride.RIDE_END_LABEL, WORDS['안내 종료']);
});

test('웹 쪽 역 · 노선 이름 표도 앱과 같은 표를 쓴다', () => {
  assert.equal(i18n.stationName('강남'), NAMES.stations['강남']);
  assert.equal(i18n.lineName('2호선'), NAMES.lines['2호선']);
});

test('앱 진입점은 웹 모듈 언어를 정하는 파일을 맨 먼저 부른다', () => {
  const pkg = JSON.parse(read('../package.json'));
  assert.equal(pkg.main, 'index.ts');
  const imports = [...read('../index.ts').matchAll(/^import\s+'([^']+)';/gm)].map((match) => match[1]);
  assert.deepEqual(imports, ['./src/i18n/webLang', 'expo-router/entry']);
});
