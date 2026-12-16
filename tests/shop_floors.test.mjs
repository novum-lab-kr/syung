// 가게 층 거르기(시안 A — 2026-12-16): 층 칸 읽기 · 층별 묶기 · 점-면 셈 · 지도 이름표 필터(1층만 · 숨긴 가게 빼기)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFloor, isGroundFloor, groupByFloor, insideRing, hiddenShopKeys, GROUND_FLOORS } from '../web/map/shop_floors.mts';
import { hideShops, shopKey, shopLatinFeatures, SHOP_LAYER } from '../web/map/shops.mts';

test('층 칸 읽기: 지하 · 1층 · 위층 · 빈 칸 · 이상값', () => {
  assert.deepEqual(readFloor('B1'), { kind: 'under', level: -1, label: 'B1' });
  assert.deepEqual(readFloor('b02'), { kind: 'under', level: -2, label: 'B2' });
  assert.deepEqual(readFloor('지'), { kind: 'under', level: -1, label: '지하' });
  assert.deepEqual(readFloor('반지층'), { kind: 'under', level: -0.5, label: '반지하' });
  assert.deepEqual(readFloor('1'), { kind: 'ground', level: 1, label: '1층' });
  assert.deepEqual(readFloor('01'), { kind: 'ground', level: 1, label: '1층' });
  assert.deepEqual(readFloor(' 15 '), { kind: 'upper', level: 15, label: '15층' });
  assert.deepEqual(readFloor(3), { kind: 'upper', level: 3, label: '3층' });
  for (const odd of ['', undefined, null, '701', '8279', 'B203', 'B0', '0', '2층A']) assert.equal(readFloor(odd).kind, 'unknown', String(odd));
});

test('지도 이름표의 1층: 빈 칸 · 「1」 · 「01」만', () => {
  assert.deepEqual(GROUND_FLOORS, ['', '1', '01']);
  for (const floor of ['', '1', '01', undefined]) assert.equal(isGroundFloor(floor), true, String(floor));
  for (const floor of ['2', 'B1', '지', '10']) assert.equal(isGroundFloor(floor), false, floor);
});

test('층별 묶기: 지하 깊은 층 → 1층 → 위층 → 층 모름, 묶음 안은 이름 차례 · 같은 가게는 하나', () => {
  const shop = (name, floor, icon = 'food') => ({ name, floor, icon });
  const groups = groupByFloor([shop('카페', '2', 'cafe'), shop('나 식당', '1'), shop('가 식당', '01'), shop('약국', 'B1', 'other'),
    shop('깊은 곳', 'B2'), shop('모름', ''), shop('나 식당', '1'), shop('위', '10')]);
  assert.deepEqual(groups.map(group => [group.label, group.kind, group.shops.map(one => one.name)]), [
    ['B2', 'under', ['깊은 곳']], ['B1', 'under', ['약국']], ['1층', 'ground', ['가 식당', '나 식당']],
    ['2층', 'upper', ['카페']], ['10층', 'upper', ['위']], ['층 모름', 'unknown', ['모름']]]);
  assert.equal(groups[3].shops[0].icon, 'cafe');
  assert.deepEqual(groupByFloor([]), []);
});

test('뺄 가게: 건물마다 1층 대표 하나 · 지하상가 가게는 빼고 · 같은 글자 열쇠의 보여야 할 가게는 살린다', () => {
  const shop = (key, ring, more = {}) => ({ key, name: key.split('|')[0], rank: 0, floor: '1', ring, mall: false, ...more });
  // 한 건물(면 0)에 1층 셋 → 차례(rank → 이름)로 하나만, 위층 · 지하는 지도 필터 몫이라 열쇠에 안 넣는다
  assert.deepEqual(hiddenShopKeys([shop('다방|', 0), shop('가게|', 0, { rank: 1 }), shop('나식당|', 0), shop('위층|', 0, { floor: '3' }), shop('아래|', 0, { floor: 'B1' })]),
    ['가게|', '다방|']);
  assert.deepEqual(hiddenShopKeys([shop('지하가게|', -1, { floor: '', mall: true }), shop('길가|', -1)]), ['지하가게|']);
  // 회귀(리뷰 2026-12-16): 지하상가 가게와 같은 상호의 길가 가게(면 밖 1층)는 살린다
  assert.deepEqual(hiddenShopKeys([shop('편의점|', -1, { floor: '', mall: true }), shop('편의점|', -1)]), []);
  // 회귀: 한 건물에서 대표에 밀린 가게와 같은 상호가 다른 건물의 유일한 대표면 살린다
  assert.deepEqual(hiddenShopKeys([shop('가카페|', 0), shop('스타벅스|', 0), shop('스타벅스|', 1)]), []);
  assert.deepEqual(hiddenShopKeys([]), []);
});

test('점-면 셈: 사각형 · ㄷ자 면 안팎', () => {
  const square = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];
  assert.equal(insideRing([.5, .5], square), true);
  assert.equal(insideRing([1.5, .5], square), false);
  const notch = [[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]];   // 가운데 위가 파인 ㄷ자
  assert.equal(insideRing([1.5, 2], notch), false);
  assert.equal(insideRing([.5, 2], notch), true);
  assert.equal(insideRing([1.5, .5], notch), true);
});

test('가게 열쇠: 상호 + 지점 — 외국어 화면 자료도 같은 열쇠를 담는다(숨긴 가게를 같이 뺀다)', () => {
  assert.equal(shopKey({ name: '스타벅스', branch: '강남역점' }), '스타벅스|강남역점');
  assert.equal(shopKey({ name: '김밥천국' }), '김밥천국|');
  const [latin] = shopLatinFeatures([{ geometry: { type: 'Point', coordinates: [127.03, 37.5] }, properties: { name: '스타벅스', branch: '강남역점', cat: 'I2', floor: '1' } }],
    { west: 127, east: 127.1, south: 37.4, north: 37.6 }, new Map());
  assert.equal(latin.properties.key, '스타벅스|강남역점');
});

test('숨기기: 바뀌었을 때만 필터를 다시 건다 · 1층 거르기는 늘 · 외국어 층은 key 칸으로', () => {
  const calls = [];
  const map = (latin) => ({ getLayer: id => id === SHOP_LAYER, getSource: () => latin ? {} : undefined, setFilter: (id, filter) => calls.push([id, filter]) });
  hideShops(map(false), ['가|', '나|지점']);
  assert.equal(calls.length, 1);
  const [id, filter] = calls[0];
  assert.equal(id, SHOP_LAYER);
  const text = JSON.stringify(filter);
  assert.match(text, /"in",\["coalesce",\["get","floor"\],""\],\["literal",\["","1","01"\]\]/, '1층(빈 칸 포함)만');
  assert.match(text, /\["!",\["in",\["concat",\["get","name"\],"\|",\["coalesce",\["get","branch"\],""\]\],\["literal",\["가\|","나\|지점"\]\]\]\]/);
  hideShops(map(false), ['가|', '나|지점']);
  assert.equal(calls.length, 1, '같은 목록이면 건너뛴다');
  hideShops(map(true), ['다|']);
  assert.match(JSON.stringify(calls[1][1]), /\["!",\["in",\["get","key"\],\["literal",\["다\|"\]\]\]\]/);
  hideShops(map(false), []);
  assert.equal(JSON.stringify(calls[2][1]).includes('"!"'), false, '숨길 것이 없으면 빼기 조건 없음');
});
