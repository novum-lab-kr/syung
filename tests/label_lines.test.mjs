import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { breakJapanese, linesText, linesWidth, withLines } from '../web/lib/label-lines.mts';
import { setLang } from '../web/i18n/index.mts';

const point = label => ({ type: 'Feature', properties: { label } });

test('짧은 이름은 한 줄 · 긴 이름은 띄어쓰기에서 먼저 끊는다', () => {
  for (const name of ['コンチャ', 'コピエスペラント', 'カンナミョクサゴリ', 'KEB Hana Bank']) assert.equal(breakJapanese(name, 8), name);
  assert.equal(breakJapanese('ヤンジェヨク チョゲマッチプ', 8), 'ヤンジェヨク\nチョゲマッチプ');
  assert.equal(breakJapanese('ウルチロイック(乙支路入口)', 8), 'ウルチロイック\n(乙支路入口)');
});

test('작은 글자 · 장음 · 닫는 괄호는 줄 첫머리에, 여는 괄호는 줄 끝에 오지 않고 글자도 빠지지 않는다', () => {
  const names = Object.values(JSON.parse(readFileSync(new URL('../web/i18n/names/ja.json', import.meta.url), 'utf8')).stations);
  let broken = 0;
  for (let index = 0; index + 1 < names.length; index++) {
    const name = `${names[index]}${names[index + 1]}ショッピングセンター`;
    for (const width of [7, 8, 9, 10]) {
      const lines = breakJapanese(name, width).split('\n');
      broken += lines.length - 1;
      assert.equal(lines.join('').replace(/\s/g, ''), name.replace(/\s/g, ''), name);
      for (const line of lines.slice(1)) assert.doesNotMatch(line, /^[ァィゥェォャュョッヮー・、。)）」]/, `${name} ${width}`);
      for (const line of lines.slice(0, -1)) assert.doesNotMatch(line, /[(（「]$/, `${name} ${width}`);
    }
  }
  assert.ok(broken > 1000);
});

test('일본어 화면에서만 lines 칸 · 넓은 폭을 쓰고 다른 언어는 그대로', () => {
  const long = [point('ヤンジェヨク チョゲマッチプ'), point('コンチャ')];
  for (const code of ['ko', 'en', 'zh-Hans', 'zh-Hant']) {
    setLang(code);
    assert.equal(withLines(long, 'label', 8), long);
    assert.deepEqual([linesText('label'), linesWidth(8)], [['get', 'label'], 8]);
  }
  setLang('ja');
  try {
    assert.deepEqual(withLines(long, 'label', 8).map(({ properties }) => properties), [{ label: 'ヤンジェヨク チョゲマッチプ', lines: 'ヤンジェヨク\nチョゲマッチプ' }, { label: 'コンチャ' }]);
    assert.deepEqual(linesText('label'), ['coalesce', ['get', 'lines'], ['get', 'label']]);
  } finally { setLang('ko'); }
});
