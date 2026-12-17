// 외국어 화면의 끝 이름: 역은 역 이름 표(「역」 이 없어도), 장소는 로마자 + 한국어 원문 · 한국어 화면은 그대로. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { setLang, setPublicWords } from '../../web/i18n/index.mts';

const json = kind => JSON.parse(readFileSync(new URL(`../../web/i18n/${kind}/en.json`, import.meta.url), 'utf8'));
const names = json('names');
registerHooks({
  resolve(specifier, context, nextResolve) {
    // 앱 역 이름 표 대신 같은 자료를 쓰는 웹 것
    if (specifier === './names') return { url: new URL('../../web/i18n/index.mts', import.meta.url).href, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const { endLabel, endWords } = await import('../src/i18n/placeName.ts');

test('영어 화면: 역 이름 번역 · 장소 로마자에 원문을 같이 준다', () => {
  setPublicWords(names, json('live'));
  setLang('en');
  assert.deepEqual(endWords('명동'), { main: names.stations['명동'], ko: '명동' });
  assert.deepEqual(endWords('명동역 4호선'), { main: names.stations['명동'], ko: '명동역 4호선' });
  assert.deepEqual(endWords('명동거리'), { main: 'Myeongdong-geori', ko: '명동거리' });
  assert.deepEqual(endWords('My location'), { main: 'My location', ko: '' });
  assert.equal(endLabel(''), '');
});

test('한국어 화면은 원문 그대로', () => {
  setLang('ko');
  assert.deepEqual(endWords('명동거리'), { main: '명동거리', ko: '' });
});
