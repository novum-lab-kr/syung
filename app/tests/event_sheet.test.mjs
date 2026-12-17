// 상단 줄(행사 + 가게 종류) · 행사 시트 높이 기억 · 행사 번역 칸 — 화면 없이 셈만 본다
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseMapMessage } from '../src/map/bridge.ts';
import { heightOf, placeOf, storedPlace } from '../src/sheets/eventSheetPlace.ts';
import { nextShopKind, SHOP_KINDS } from '../src/sheets/shopKinds.ts';
import { eventWords } from '../../web/lib/course.mts';
import { findEvents } from '../../web/lib/place-search.mts';
import { parseAppMessage, SHOP_KIND_IDS } from '../../web/ui/app_bridge.mts';
import { EVENT_LOW, foldRest, foldTap } from '../../web/ui/sheet_grab.mts';

const known = { hasStation: () => true, hasLine: () => true, hasMode: () => true };
const steps = { head: 149, low: 330, high: 600 };

test('가게 종류: 열네 칸 모두와 null 을 웹 지도가 받고, 모르는 종류는 거절한다', () => {
  assert.deepEqual(SHOP_KINDS, SHOP_KIND_IDS);
  for (const kind of [...SHOP_KINDS, null]) {
    const { command } = parseAppMessage({ type: 'setShopKind', kind }, known);
    assert.deepEqual(command, { type: 'setShopKind', kind });
  }
  assert.equal(parseAppMessage({ type: 'setShopKind', kind: 'zoo' }, known).command, undefined);
});
test('가게 종류: 같은 칸을 다시 누르면 전체로 풀린다', () => {
  assert.equal(nextShopKind(null, 'cafe'), 'cafe');
  assert.equal(nextShopKind('food', 'cafe'), 'cafe');
  assert.equal(nextShopKind('cafe', 'cafe'), null);
});
test('지도 빈 곳 누름(mapTap)을 읽는다', () => {
  assert.deepEqual(parseMapMessage(JSON.stringify({ type: 'mapTap' })), { type: 'mapTap' });
});

test('적어 둔 높이: 없거나 깨졌으면 머리만', () => {
  for (const text of [null, '', 'head', 'NaN', '2', '-1']) assert.equal(storedPlace(text), 'head');
  assert.equal(storedPlace('0'), 0);
  assert.equal(storedPlace('0.5'), 0.5);
});
test('높이 ↔ 자리: 적었다 읽어도 같은 높이', () => {
  for (const height of [steps.head, steps.low, 465, steps.high]) assert.equal(heightOf(storedPlace(String(placeOf(height, steps))), steps), height);
  assert.equal(placeOf(330, { ...steps, high: 330 }), 0);   // 늘릴 것이 없을 때
});
test('손잡이: 누르면 머리 → 낮음 → 높음 → 낮음, 내려 튕기면 한 단계씩 머리까지(닫히지 않는다)', () => {
  assert.equal(EVENT_LOW, 0.44);
  assert.equal(foldTap(steps.head, steps), steps.low);
  assert.equal(foldTap(steps.low, steps), steps.high);
  assert.equal(foldTap(steps.high, steps), steps.low);
  assert.equal(foldRest(steps.high, 540, steps, 60, 1), steps.low);
  assert.equal(foldRest(steps.low, 270, steps, 60, 1), steps.head);
  assert.equal(foldRest(steps.head, steps.head, steps, 300, 1), steps.head);
  assert.equal(foldRest(steps.low, 450, steps, -120, 0.1), 450);
});

const korean = { name: '그림책 작업실', venue: '지하 1층 기획전시실', fee: '무료(입장료 4,000원 별도)' };
const i18n = { en: { name: 'Picture Book Studio', venue: 'Exhibition Room B1', fee: 'Free' }, ja: { name: '絵本の工房' } };
test('행사 번역: 그 언어 글을 쓰고, 빠진 칸 · 언어 · 깨진 값은 한국어 원문', () => {
  assert.deepEqual(eventWords(korean, i18n, 'en'), i18n.en);
  assert.deepEqual(eventWords(korean, i18n, 'ja'), { ...korean, name: '絵本の工房' });
  for (const broken of [undefined, null, 'x', { en: null }, { en: { name: '', venue: 3 } }]) assert.deepEqual(eventWords(korean, broken, 'en'), korean);
  assert.deepEqual(eventWords(korean, i18n, 'ko'), korean);
  assert.deepEqual(eventWords(korean, i18n, 'zh-Hant'), korean);
});
test('행사 검색: 화면 언어 글이 없어도 한국어 원문으로 찾고 자리(i)를 지킨다', () => {
  const [hit] = findEvents([{ ...korean, category: '전시/미술', lat: 37.5, lng: 127, i18n }], '그림책');
  assert.equal(hit.event.i, 0);
});
