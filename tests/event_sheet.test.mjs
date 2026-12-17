// 행사 시트 자리 셈(web/ui/event_sheet.mts): 기기에 적힌 글 · 높이 ↔ 자리
import test from 'node:test';
import assert from 'node:assert/strict';
import {storedPlace, heightOf, placeOf} from '../web/ui/event_sheet.mts';

const STEPS = {head: 130, low: 330, high: 600};
test('적힌 자리: 없음 · 깨진 값은 머리만, 0~1 은 그 몫', () => {
  for (const text of [null, '', ' ', 'head', 'NaN', '-1', '1.2', 'x']) assert.equal(storedPlace(text), 'head', String(text));
  assert.equal(storedPlace('0'), 0);
  assert.equal(storedPlace('0.5'), .5);
});
test('높이 ↔ 자리: 되돌려도 같다 · 화면이 달라져도 같은 몫', () => {
  for (const height of [130, 330, 465, 600]) assert.equal(heightOf(placeOf(height, STEPS), STEPS), height);
  assert.equal(placeOf(465, STEPS), .5);
  assert.equal(heightOf(.5, {head: 130, low: 300, high: 500}), 400);
  assert.equal(placeOf(330, {...STEPS, high: 330}), 0);   // 늘릴 것이 없다
});
