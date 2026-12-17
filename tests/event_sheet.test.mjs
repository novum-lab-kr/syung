// 행사 시트 자리 셈(web/ui/event_sheet.mts): 높이 ↔ 자리
import test from 'node:test';
import assert from 'node:assert/strict';
import {heightOf, placeOf} from '../web/ui/event_sheet.mts';

const STEPS = {head: 130, low: 330, high: 600};
test('높이 ↔ 자리: 되돌려도 같다 · 화면이 달라져도 같은 몫', () => {
  for (const height of [130, 330, 465, 600]) assert.equal(heightOf(placeOf(height, STEPS), STEPS), height);
  assert.equal(placeOf(465, STEPS), .5);
  assert.equal(heightOf(.5, {head: 130, low: 300, high: 500}), 400);
  assert.equal(placeOf(330, {...STEPS, high: 330}), 0);   // 늘릴 것이 없다
});
