// 번역 빠짐 검사(2026-12-09 다국어): en · ja · zh-Hans · zh-Hant 표가 ko.ts 와 같은 키 · 같은 {자리} 를 갖는지,
// 빈 글이 없는지(한국어가 빈 키만 빼고), 폰 언어 고르기(pickLang)가 계약 정본 「언어 코드」 · 「언어 판정」대로인지 본다.
// 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { ko } from '../src/i18n/ko.ts';
import { en } from '../src/i18n/en.ts';
import { ja } from '../src/i18n/ja.ts';
import { zhHans } from '../src/i18n/zhHans.ts';
import { zhHant } from '../src/i18n/zhHant.ts';
import { pickLang, storedLang } from '../src/i18n/lang.ts';

const TABLES = { en, ja, 'zh-Hans': zhHans, 'zh-Hant': zhHant };
const slots = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((found) => found[1]).sort();

for (const [lang, table] of Object.entries(TABLES)) {
  test(`${lang} 표는 ko 와 키가 같다`, () => {
    assert.deepEqual(Object.keys(table).sort(), Object.keys(ko).sort());
  });

  test(`${lang} 표는 키마다 {자리} 가 ko 와 같다`, () => {
    const wrong = Object.keys(ko).filter((key) => slots(table[key] ?? '').join() !== slots(ko[key]).join());
    assert.deepEqual(wrong, []);
  });

  test(`${lang} 표에 빈 글이 없다(ko 가 빈 키만 빼고)`, () => {
    const empty = Object.keys(ko).filter((key) => ko[key] !== '' && !(table[key] ?? '').trim());
    assert.deepEqual(empty, []);
  });
}

test('pickLang — 처음 맞는 언어 · 없으면 en', () => {
  const cases = [
    [['ko-KR'], 'ko'],
    [['en-US'], 'en'],
    [['ja-JP'], 'ja'],
    [['zh-Hans-CN'], 'zh-Hans'],
    [['zh-CN'], 'zh-Hans'],
    [['zh-SG'], 'zh-Hans'],
    [['zh'], 'zh-Hans'],
    [['zh-TW'], 'zh-Hant'],
    [['zh-HK'], 'zh-Hant'],
    [['zh-MO'], 'zh-Hant'],
    [['zh-Hant-TW'], 'zh-Hant'],
    [['zh-Hant'], 'zh-Hant'],
    [['zh_HK'], 'zh-Hant'],
    [['zh-Hans-HK'], 'zh-Hans'],   // 글자 표시가 지역보다 먼저(계약 「언어 코드」 12-09 확정)
    [['fr-FR'], 'en'],
    [[], 'en'],
    [['fr-FR', 'ja-JP', 'ko-KR'], 'ja'],
    [['de-DE', 'zh-Hant-HK'], 'zh-Hant'],
  ];
  for (const [tags, want] of cases) assert.equal(pickLang(tags), want, tags.join(','));
});

test('설정에서 고른 언어: 아는 코드만 그 언어 · 없음 · 모르는 값은 자동(null)', () => {
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'zh-Hant']) assert.equal(storedLang(lang), lang);
  for (const value of [null, '', 'fr', 'zh', 'EN', 'auto']) assert.equal(storedLang(value), null, String(value));
});
