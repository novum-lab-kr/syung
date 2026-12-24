// 역 · 노선 외국어 이름(D2) · 공공 자료 글(D7) 바꾸기 — 계약 정본(계획서 plans/feature/20261209-슝-다국어-영어-일본어-중국어.md)의 찾는 차례를 실제 표(web/i18n/names · live)로 본다.
// 기기 언어를 영어로 두고 실제 i18n/names.ts · data/arrivals.ts 를 돌린다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'en-US' }];",   // 영어 기기
  'expo-secure-store': 'export const getItem = () => null;',   // 설정에서 고른 언어 없음(자동)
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

// names.ts 는 Metro 처럼 require 로 표를 읽는다 — Node ESM 에는 없어 그 파일 자리 기준 require 를 넣어 준다
globalThis.require = createRequire(new URL('../src/i18n/names.ts', import.meta.url));

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const NAMES = readJson('../../web/i18n/names/en.json');
const LIVE = readJson('../../web/i18n/live/en.json');
await import('../src/i18n/webLang.ts');   // 앱 진입점(app/index.ts)과 같은 차례 — 역 이름은 웹 stationName 이 읽는다
const { stationName, lineName, liveText, towardText } = await import('../src/i18n/names.ts');
const { arrivalText, arrivalCards } = await import('../src/data/arrivals.ts');

test('역 이름: 그대로 → 바뀐 이름 → 끝 괄호 → 끝 「역」 · 없으면 한국어', () => {
  assert.equal(stationName('강남'), NAMES.stations['강남']);
  assert.equal(stationName('불암산'), NAMES.stations[LIVE.stationAliases['불암산']]);
  assert.equal(stationName('군자(능동)'), NAMES.stations['군자']);
  assert.equal(stationName('서울역'), NAMES.stations['서울']);
  assert.equal(stationName('화전'), '화전');   // 표에 없는 역(계약 「없는 이름」 다섯 곳)
  assert.equal(stationName('어딘가 정류장'), '어딘가 정류장');
});

test('노선 이름: 우리 노선 이름이 열쇠 · 없으면 그대로', () => {
  assert.equal(lineName('2호선'), NAMES.lines['2호선']);
  assert.equal(lineName('경의중앙선'), NAMES.lines['경의중앙선']);
  assert.equal(lineName('없는선'), '없는선');
});

test('공공 자료 글: 낱말 → 꼴(역 칸은 역 이름 표) → 한국어', () => {
  assert.equal(liveText('상행'), LIVE.words['상행']);
  assert.equal(liveText(' 내선 '), LIVE.words['내선']);
  assert.equal(liveText('[3]번째 전역 (신도림)'), `3 stops away (${NAMES.stations['신도림']})`);
  assert.equal(liveText('당고개행 - 서울역방면'), `To ${NAMES.stations['당고개']} via ${NAMES.stations['서울']}`);
  assert.equal(liveText('전시/미술'), LIVE.words['전시/미술']);
  assert.equal(liveText('처음 보는 글'), '처음 보는 글');
});

test('도착 줄: 서버 글은 보일 때만 바꾸고 「지금 들어옴」은 한국어 원문으로 센다', () => {
  const base = { line: '2호선', direction: '내선', heading: '성수행 - 신도림방면', destination: '성수', eta: null, express: false, last: false, receivedAt: null };
  assert.equal(arrivalText({ ...base, message: '[2]번째 전역 (신도림)' }, 0), `2 stops away (${NAMES.stations['신도림']})`);
  const [card] = arrivalCards({ id: 1, name: '대림', lines: ['2호선'], lat: 0, lon: 0 }, [{ ...base, message: '대림 도착' }], 0);
  assert.equal(card.line, '2호선');   // 비교 · 색 열쇠는 한국어 그대로
  assert.equal(card.rows[0].text, `At ${NAMES.stations['대림']}`);
  assert.equal(card.rows[0].arriving, true);
});

test('방면: 역 이름만 바꿔 다시 적고 급행 꼬리는 뗀다', () => {
  assert.equal(towardText('서울역방면'), `Toward ${NAMES.stations['서울']}`);
  assert.equal(towardText('신도림방면 (급행)'), `Toward ${NAMES.stations['신도림']}`);
  assert.equal(towardText('어딘가'), '어딘가');
});
