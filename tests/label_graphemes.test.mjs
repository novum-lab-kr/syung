import assert from 'node:assert/strict';
import test from 'node:test';
import { plainFirst } from '../web/map/label_graphemes.mts';

const original = Intl.Segmenter.prototype.segment;
const grapheme = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const word = new Intl.Segmenter(undefined, { granularity: 'word' });
const expected = (segmenter, text) => [...original.call(segmenter, text)];

test('시험(본체) 쪽 Intl.Segmenter 는 그대로다 — Worker 에서만 바꾼다', () => {
  assert.equal(Intl.Segmenter.prototype.segment, original);
});

test('바로 자르는 글자는 원래 나누기와 답이 같다', () => {
  const fast = plainFirst(() => { throw new Error('느린 길'); });
  const syllables = Array.from({ length: 0xD7A3 - 0xAC00 + 1 }, (_, at) => String.fromCharCode(0xAC00 + at)).join('');
  const ascii = '\n' + Array.from({ length: 95 }, (_, at) => String.fromCharCode(32 + at)).join('');
  // 묶임은 이웃한 두 글자의 종류로 정해진다: 받침 없음 · 있음 · ASCII · 줄바꿈의 모든 짝
  const kinds = ['가', '각', '힣', '하', 'A', '1', ' ', '#', '*', '\n'];
  const pairs = kinds.flatMap(left => kinds.map(right => left + right));
  for (const text of ['', syllables, ascii, ...pairs, '강남역 11번출구', 'GS25 역삼점\n(주)슝'])
    assert.deepEqual([...fast.call(grapheme, text)], expected(grapheme, text));
});

test('묶일 수 있는 글자가 있으면 원래 나누기에 맡긴다', () => {
  const calls = [];
  const wrapped = plainFirst(function (text) { calls.push(text); return original.call(this, text); });
  const texts = ['\u1100\u1161', '가\u11a8', 'e\u0301', '\r\n', '👨‍👩‍👧 강남', '1\ufe0f\u20e3', '新宿駅', 'مترو'];
  for (const text of texts) assert.deepEqual([...wrapped.call(grapheme, text)], expected(grapheme, text));
  assert.deepEqual(calls, texts);
});

test('낱말 나누기는 한글이어도 원래대로다', () => {
  const wrapped = plainFirst(original);
  assert.deepEqual([...wrapped.call(word, '강남역 11번출구')], expected(word, '강남역 11번출구'));
});
