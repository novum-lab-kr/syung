// 가게 층 거르기(시안 A — 2026-12-16): 층 칸 읽기 · 시트 목록 차례 · 점-면 셈 · 지도 이름표 필터(1층만 · 숨긴 가게 빼기)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { readFloor, isGroundFloor, sameShopKind, sortShops, groupByFloor, heightOnSight, headLines, buildingWord, insideRing, grownRing, hiddenShopKeys, shopCellM, keptOsmShops, GROUND_FLOORS } from '../web/map/shop_floors.mts';
import { hideShops, nextPicked, shopKey, shopLatinFeatures, SHOP_LAYER, OSM_SHOP_LAYER, osmShopFilter, showOsmShops } from '../web/map/shops.mts';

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

test('가게 목록: 이름 차례(상호 → 지점) · 같은 상호 · 지점은 하나', () => {
  const shop = (name, branch = '', icon = 'food') => ({ name, branch, icon });
  const list = sortShops([shop('카페', '', 'cafe'), shop('나 식당'), shop('가 식당', '역삼점'), shop('가 식당', '강남점'), shop('나 식당'), shop('약국', '', 'other')]);
  assert.deepEqual(list.map(one => [one.name, one.branch]), [['가 식당', '강남점'], ['가 식당', '역삼점'], ['나 식당', ''], ['약국', ''], ['카페', '']]);
  assert.equal(list[4].icon, 'cafe');
  assert.deepEqual(list[0].floors, []);
  assert.deepEqual(sortShops([]), []);
});

test('가게 목록 줄의 층: 확인된 값만 — 지하 · 1층은 그대로, 위층은 건물 지상 층수 안일 때만', () => {
  const shop = (name, floor, branch = '') => ({ name, branch, icon: 'food', floor });
  const floorsOf = (shops, buildingFloors) => Object.fromEntries(sortShops(shops, buildingFloors).map(one => [one.name, one.floors]));
  const shops = [shop('가', 'B1'), shop('나', '1'), shop('다', '5'), shop('라', '12'), shop('마', ''), shop('바', '지'), shop('사', '101'), shop('아', 'B307'), shop('자', undefined)];
  assert.deepEqual(floorsOf(shops, 10), { 가: ['B1'], 나: ['1층'], 다: ['5층'], 라: [], 마: [], 바: ['지하'], 사: [], 아: [], 자: [] });
  // 건물 층수를 모르면 위층은 적지 않는다(지하 · 1층만)
  assert.deepEqual(floorsOf(shops, 0), { 가: ['B1'], 나: ['1층'], 다: [], 라: [], 마: [], 바: ['지하'], 사: [], 아: [], 자: [] });
  // 같은 가게가 여러 층이면 한 줄에 낮은 층부터 · 같은 층은 한 번 · 모르는 층은 빼고
  assert.deepEqual(floorsOf([shop('카페', '2'), shop('카페', 'B1'), shop('카페', '2'), shop('카페', ''), shop('카페', '1')], 3), { 카페: ['B1', '1층', '2층'] });
});

test('층별 묶기: 낮은 층부터 · 층 안은 이름순 · 여러 층 가게는 가장 낮은 층에 한 번 · 모르는 층은 끝', () => {
  const shop = (name, floor) => ({ name, branch: '', icon: 'food', floor });
  const grouped = (shops, buildingFloors) => groupByFloor(sortShops(shops, buildingFloors)).map(group => [group.label, group.shops.map(one => one.name)]);
  assert.deepEqual(grouped([shop('하', '10'), shop('나', '2'), shop('가', '2'), shop('라', ''), shop('마', '1'), shop('바', 'B2'), shop('사', '지'), shop('아', 'B1'), shop('자', '99'), shop('마', '3')], 12),
    [['B2', ['바']], ['B1', ['아']], ['지하', ['사']], ['1층', ['마']], ['2층', ['가', '나']], ['10층', ['하']], ['층 정보 없음', ['라', '자']]]);
  // 묶음의 줄 수를 더하면 목록 줄 수(머리의 「가게 N곳」)와 같다
  const list = sortShops([shop('가', '1'), shop('가', '2'), shop('나', '')], 5);
  assert.equal(groupByFloor(list).reduce((sum, group) => sum + group.shops.length, 0), list.length);
  // 아는 층이 하나도 없으면 제목 없는 묶음 하나
  assert.deepEqual(grouped([shop('나', ''), shop('가', '3')], 0), [['', ['가', '나']]]);
  assert.deepEqual(groupByFloor([]), []);
});

test('한 건물의 같은 이름 기록: 병원 · 약국이 섞여 있으면 그 종류로 · 아는 층은 그대로(「병원」만 볼 때도)', () => {
  const record = (name, icon, cat, floor) => ({ name, branch: '', icon, cat, floor });
  const list = sameShopKind([record('글로리서울안과의원', 'shop', 'G2', '2'), record('글로리서울안과의원', 'hospital', 'Q1', ''), record('안경점', 'shop', 'G2', '1')]);
  const rows = kind => sortShops(list.filter(shop => !kind || shop.icon === kind), 5).map(shop => [shop.name, shop.icon, shop.floors]);
  assert.deepEqual(rows(null), [['글로리서울안과의원', 'hospital', ['2층']], ['안경점', 'shop', ['1층']]]);
  assert.deepEqual(rows('hospital'), [['글로리서울안과의원', 'hospital', ['2층']]]);
  assert.deepEqual(rows('shop'), [['안경점', 'shop', ['1층']]]);
});

// 지하상가도 같은 규칙으로 묶는다(2026-12-17 리뷰: 이름순 한 묶음이라 층 모르는 가게가 먼저 나왔다). building_shops.mts 는 .tsx 를 import 해 openMall 만 잘라 돌린다
test('지하상가 시트: 확인된 층부터 묶고 층 모르는 가게는 끝 · 아는 층이 없으면 제목 없이', () => {
  const source = stripTypeScriptTypes(fs.readFileSync(new URL('../web/ui/building_shops.mts', import.meta.url), 'utf8'));
  const from = source.search(/const\s+openMall\s*=/), to = source.indexOf('\n  };\n', from);
  assert.ok(from > 0 && to > from, 'building_shops.mts 에 openMall 이 있다');
  const shop = (name, floor) => ({ name, branch: '', icon: 'food', floor });
  const opened = list => {
    const shown = [];
    vm.runInNewContext(`${source.slice(from, to + 5)}\nopenMall('상가')`, { mallShops: new Map([['상가', list]]), MIN_SHOPS: 2, ofKind: shops => shops, sameShopKind, sortShops, groupByFloor, tr: text => text, show: view => shown.push(view) });
    return shown.flatMap(view => Array.from(view.groups, group => [group.label, Array.from(group.shops, one => one.name)]));
  };
  assert.deepEqual(opened([shop('가상점', ''), shop('나상점', 'B1'), shop('다상점', 'B2')]), [['B2', ['다상점']], ['B1', ['나상점']], ['층 정보 없음', ['가상점']]]);
  assert.deepEqual(opened([shop('나상점', ''), shop('가상점', '')]), [['', ['가상점', '나상점']]]);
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

test('줌 18 아래: 순위 0 만 거리 칸마다 하나 · 18 부터는 지금처럼', () => {
  // 서울 위도에서 경도 0.0001° ≈ 8.8 m · 위도 0.0001° ≈ 11 m
  const shop = (key, ring, at, more = {}) => ({ key, name: key.split('|')[0], rank: 0, floor: '1', ring, mall: false, at, ...more });
  const near = [shop('나식당|', 0, [127.02761, 37.49791]), shop('가카페|', 1, [127.02765, 37.49793]), shop('병원|', 2, [127.0278, 37.4979], { rank: 1 })];
  const far = shop('다방|', 3, [127.0400, 37.5100]);
  // 칸 없음(줌 18+): 건물마다 대표라 다 보인다
  assert.deepEqual(hiddenShopKeys([...near, far]), []);
  // 70 m 칸: 가까운 둘 중 이름 앞(가카페)만 · 순위 1 병원은 뺀다 · 먼 다방은 제 칸 대표
  assert.deepEqual(hiddenShopKeys([...near, far], 70), ['나식당|', '병원|']);
  // 건물 면 밖 가게도 같은 칸 규칙 · 지하상가 가게는 그대로 빠진다
  assert.deepEqual(hiddenShopKeys([shop('길가|', -1, [127.02761, 37.49791]), shop('가게|', -1, [127.02762, 37.49791]), shop('지하|', -1, [127.0277, 37.4979], { floor: '', mall: true })], 70), ['길가|', '지하|']);
  // 같은 열쇠가 칸마다 엇갈리면(한 칸에서 떨어지고 다른 칸에서 대표) 그 열쇠는 다 숨긴다 — 떨어진 가게가 되살아나지 않게(타일에 위치 번호가 없다)
  assert.deepEqual(hiddenShopKeys([shop('가편의점|', 0, [127.02761, 37.49791]), shop('나분식|', 1, [127.02762, 37.49791]), shop('나분식|', 2, [127.0400, 37.5100])], 70), ['나분식|']);
  // 칸 없음(줌 18+)은 지금처럼: 건물 고르기에서 떨어진 열쇠도 다른 건물 대표면 살린다
  assert.deepEqual(hiddenShopKeys([shop('가편의점|', 0, [127.02761, 37.49791]), shop('나분식|', 0, [127.02762, 37.49791]), shop('나분식|', 2, [127.0400, 37.5100])]), []);
  assert.deepEqual([15.9, 16, 16.99, 17, 17.5, 18, 19].map(shopCellM), [70, 70, 70, 40, 40, 0, 0]);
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
  hideShops(map(false), ['가|', '나|지점'], new Set(['가|', '나|지점', '다|']), '');
  assert.equal(calls.length, 1);
  const [id, filter] = calls[0];
  assert.equal(id, SHOP_LAYER);
  const text = JSON.stringify(filter);
  assert.match(text, /"in",\["coalesce",\["get","floor"\],""\],\["literal",\["","1","01"\]\]/, '1층(빈 칸 포함)만');
  assert.ok(text.includes('["match",["concat",["get","name"],"|",["coalesce",["get","branch"],""]],["가|","나|지점"],false,true]'), text);
  hideShops(map(false), ['가|', '나|지점'], new Set(['가|', '나|지점', '다|']), '');
  assert.equal(calls.length, 1, '같은 목록이면 건너뛴다');
  hideShops(map(true), ['다|'], new Set(['가|', '나|지점', '다|']), '');
  assert.ok(JSON.stringify(calls[1][1]).includes('["match",["get","key"],["다|"],false,true]'));
  hideShops(map(false), [], new Set(['다|']), '');
  assert.equal(JSON.stringify(calls[2][1]).includes('"match",["concat"'), false, '숨길 것이 없으면 빼기 조건 없음');
});

test('숨기기: 음식 · 소매만 보는 조건은 켜질 때 · 예외가 바뀔 때 · 꺼질 때만 다시 건다', () => {
  const calls = [], map = { getLayer: id => id === SHOP_LAYER, getSource: () => undefined, setFilter: (id, filter) => calls.push(JSON.stringify(filter)) };
  const now = new Set(['가|', '나|']), only = '["match",["get","cat"]';
  hideShops(map, ['가|'], now, 'also', []); const on = calls.length;
  assert.ok(on >= 1 && calls.at(-1).includes(only));
  hideShops(map, ['가|'], now, 'also', []); assert.equal(calls.length, on, '같으면 건너뛴다');
  hideShops(map, ['가|'], now, 'also', ['나|']); assert.equal(calls.length, on + 1);
  assert.ok(calls.at(-1).includes('["literal",["나|"]]'));
  hideShops(map, ['가|'], now, 'also'); assert.equal(calls.length, on + 2);
  assert.equal(calls.at(-1).includes(only), false);
});

test('고른 목록 잇기: 지금 있는 것의 보임이 그대로면 그대로 · 나간 것은 남긴다 · 규칙이 바뀌면 버린다', () => {
  const pick = (was, ...rest) => { const found = nextPicked(new Set(was), ...rest); return found && [[...found.picked], [...found.changed].sort()] };
  assert.equal(pick(['가', '나'], ['가'], new Set(['가', '다']), true), null, '나는 나간 타일의 것 — 필터를 안 바꾼다');
  assert.deepEqual(pick(['가', '나'], ['다'], new Set(['가', '다']), true), [['다', '나'], ['가', '다']]);
  assert.deepEqual(pick(['가', '나'], ['가'], new Set(['가', '다']), false), [['가'], ['나']], '종류 · 칸 크기가 바뀌면 남기지 않는다');
  assert.equal(pick(['가'], ['가'], new Set(['가']), false), null);
  const many = Array.from({ length: 8000 }, (_, index) => `옛${index}`), full = nextPicked(new Set(many), ['새'], new Set(['새']), true), list = [...full.picked];
  assert.deepEqual([list.length, list[0], list.at(-1), [...full.changed]], [8000, '새', '옛7998', ['새', '옛7999']], '너무 길면 오래된 것부터 버린다');
});

const osm = (id, cls, rank, at, name = `가게${id}`, sub = cls) => ({ id, name, cls, sub, rank, at });
test('바탕 지도(OSM) 가게: 순위 0 업종만 칸마다 하나 · 차례 타일 rank → 이름 · 같은 번호는 하나', () => {
  const near = [osm(1, 'restaurant', 5, [127.02761, 37.49791]), osm(2, 'cafe', 2, [127.02765, 37.49793]), osm(3, 'bank', 1, [127.0277, 37.4979]), osm(4, 'hairdresser', 1, [127.0276, 37.4979])];
  // 은행 · 미용실(순위 1)은 rank 가 앞이어도 못 남고, 음식 · 카페 중 타일 rank 앞(2)이 칸 대표
  assert.deepEqual(keptOsmShops(near, 70), [2]);
  // 먼 칸은 제 대표 · 타일 경계로 같은 번호가 두 번 와도 하나
  assert.deepEqual(keptOsmShops([...near, osm(9, 'convenience', 30, [127.04, 37.51]), osm(9, 'convenience', 30, [127.04, 37.51])], 70), [2, 9]);
  // rank 같으면 이름 앞
  assert.deepEqual(keptOsmShops([osm(7, 'bar', 3, [127.02761, 37.49791], '나바'), osm(8, 'bar', 3, [127.02762, 37.49791], '가바')], 70), [8]);
  // class shop 중 네일 · 미용(beauty) 같은 서비스업은 순위 0 이 아니다 · 편의점은 순위 0
  assert.deepEqual(keptOsmShops([osm(5, 'shop', 1, [127.02761, 37.49791], '네일', 'beauty'), osm(6, 'shop', 9, [127.02762, 37.49791], '편의점', 'convenience')], 70), [6]);
  // 순위 0 업종이 없는 칸은 비운다(은행만)
  assert.deepEqual(keptOsmShops([osm(3, 'bank', 1, [127.0277, 37.4979])], 70), []);
});

test('바탕 지도(OSM) 가게 층 필터: 가게만 고른 번호로 거르고 가게 아닌 곳은 그대로 · null 이면 원래대로', () => {
  const base = ['all', ['has', 'name']];
  const calls = [];
  const map = { getLayer: id => id === OSM_SHOP_LAYER, setFilter: (id, filter) => calls.push([id, filter]) };
  assert.deepEqual(osmShopFilter(base), base);
  showOsmShops(map, [5, 3], new Set([3, 5, 7, 8]));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], OSM_SHOP_LAYER);
  // 필터 식을 풀어 본다(CI 는 npm 패키지 없이 시험을 돌린다 — 이 필터에 쓰는 연산만): 고른 가게(5) 보임 · 안 고른 가게(7 · 미용실 8) 숨김 · 경찰 · 도서관(안 고름)은 보임
  const solve = (expr, feature) => {
    if (!Array.isArray(expr)) return expr;
    const [op, ...args] = expr;
    if (op === 'all') return args.every(arg => solve(arg, feature));
    if (op === 'any') return args.some(arg => solve(arg, feature));
    if (op === '!') return !solve(args[0], feature);
    if (op === 'has') return args[0] in feature.properties;
    if (op === 'get') return feature.properties[args[0]];
    if (op === 'id') return feature.id;
    if (op === 'literal') return args[0];
    if (op === 'match') return args[1].includes(solve(args[0], feature)) ? args[2] : args[3];
    if (op === 'in') return solve(args[1], feature).includes(solve(args[0], feature));
    throw new Error(`시험이 모르는 연산: ${op}`);
  };
  const shown = (filter, id, cls) => solve(filter, { id, properties: { name: '이름', class: cls } });
  const filter = calls[0][1];
  assert.equal(shown(filter, 5, 'restaurant'), true);
  assert.equal(shown(filter, 7, 'cafe'), false);
  assert.equal(shown(filter, 8, 'hairdresser'), false);
  assert.equal(shown(filter, 9, 'police'), true);
  assert.equal(shown(filter, 10, 'library'), true);
  showOsmShops(map, [5, 3], new Set([3, 5, 7, 8]));   // 같으면 다시 안 건다
  assert.equal(calls.length, 1);
  // 층을 다시 만들 때(테마 · 언어) 고른 번호가 그대로 붙는다
  assert.deepEqual(osmShopFilter(base), filter);
  showOsmShops(map, null);
  assert.deepEqual(calls.at(-1), [OSM_SHOP_LAYER, base]);
});

test('거리 칸은 기울지 않은 네모: 같은 칸으로 묶인 두 가게는 70 m 칸 대각선(99 m) 안', () => {
  // 강남역 근처 15 m 간격 격자 점 쌍 — 하나만 남으면 같은 칸이다
  const points = [];
  for (let row = 0; row < 12; row++) for (let col = 0; col < 12; col++) points.push([127.0276 + col * 15 / 88_300, 37.4979 + row * 15 / 111_320]);
  const meters = ([lng1, lat1], [lng2, lat2]) => Math.hypot((lng1 - lng2) * 88_300, (lat1 - lat2) * 111_320);
  let worst = 0;
  for (let one = 0; one < points.length; one++) for (let two = one + 1; two < points.length; two++) {
    const kept = keptOsmShops([osm(1, 'cafe', 1, points[one]), osm(2, 'cafe', 1, points[two])], 70);
    if (kept.length === 1) worst = Math.max(worst, meters(points[one], points[two]));
  }
  assert.ok(worst > 0 && worst <= 100, `같은 칸 최대 거리 ${worst.toFixed(0)} m`);
});

test('grownRing: 누른 건물 고리를 바깥으로 넓힌다(바탕 3D 건물 벽과 겹치지 않게) — 방향 · 닫힘 · 오목 꼭짓점', () => {
  const lat = 37.5, lngM = 111_320 * Math.cos(lat * Math.PI / 180), deg = (east, north) => [127 + east / lngM, lat + north / 111_320];
  const square = [deg(0, 0), deg(20, 0), deg(20, 20), deg(0, 20), deg(0, 0)];   // 반시계 20 m 네모
  for (const ring of [square, [...square].reverse()]) {
    const grown = grownRing(ring, 0.6);
    assert.equal(grown.length, ring.length);
    assert.deepEqual(grown[0], grown.at(-1));
    for (const corner of grown.slice(0, -1)) assert.ok(!insideRing(corner, ring), '꼭짓점이 원래 고리 밖');
    assert.ok(insideRing(deg(-0.3, 10), grown) && insideRing(deg(10, 20.3), grown), '넓힌 고리가 0.3 m 밖까지 덮는다');
    assert.ok(!insideRing(deg(-0.9, 10), grown), '0.6 m 보다 멀리는 안 넓힌다');
  }
  // ㄱ 자(오목 꼭짓점 하나): 오목 꼭짓점은 안쪽 칸 쪽으로 물러나지 않고 바깥으로
  const ell = [deg(0, 0), deg(20, 0), deg(20, 10), deg(10, 10), deg(10, 20), deg(0, 20)];
  const grownEll = grownRing(ell, 0.6);
  assert.equal(grownEll.length, ell.length);
  assert.ok(!insideRing(grownEll[3], ell), '오목 꼭짓점도 원래 고리 밖');
  assert.ok(insideRing(deg(10.3, 10.3), grownEll));
  // 이어진 같은 꼭짓점(자료에 겹친 점): 길이 0 변 때문에 튀어나오지 않는다(리뷰 재현 — 전에는 동쪽 21.8 m 까지)
  const doubled = grownRing([deg(0, 0), deg(20, 0), deg(20, 0), deg(20, 20), deg(0, 20), deg(0, 0)], 0.6);
  assert.deepEqual(doubled[0], doubled.at(-1));
  assert.ok(!insideRing(deg(20.9, 0.5), doubled) && !insideRing(deg(20.9, 10), doubled), '0.6 m 보다 멀리는 안 넓힌다');
  assert.ok(insideRing(deg(20.3, 10), doubled));
  // 폭 1 m 홈(넓히면 홈 두 벽이 뒤집혀 윗변이 되돌아 겹친다 — PR #379 리뷰 재현): 자기 겹친 고리 대신 원래 고리 그대로
  const notch = [deg(0, 0), deg(20, 0), deg(20, 20), deg(10.5, 20), deg(10.5, 15), deg(9.5, 15), deg(9.5, 20), deg(0, 20), deg(0, 0)];
  assert.deepEqual(grownRing(notch, 0.6), notch);
  // 넓어도 되는 홈(폭 3 m)은 넓힌다
  const wide = [deg(0, 0), deg(20, 0), deg(20, 20), deg(11.5, 20), deg(11.5, 15), deg(8.5, 15), deg(8.5, 20), deg(0, 20), deg(0, 0)];
  assert.ok(insideRing(deg(-0.3, 10), grownRing(wide, 0.6)));
});

// 머리 띠 두 줄(2026-12-17 사용자 확정 8차 + 9차 C 섞기)
const shopsOf = (...kinds) => kinds.map((kind, index) => ({ name: `가게${index}`, branch: '', icon: kind === 'cafe' ? 'cafe' : 'other', cat: kind === 'cafe' ? 'I2' : kind }));
test('머리 첫 줄: 이름이 있으면 이름 · 숫자만인 이름은 없음으로', () => {
  assert.deepEqual(headLines('마리빌딩', '14000', 10, shopsOf('I2', 'G2')), { title: '마리빌딩', sub: '가게 2곳 · 지상 10층' });
  assert.equal(headLines('00', '14000', 3, shopsOf('I2')).title, '업무 건물');
  assert.equal(headLines(' 1 ', '14000', 3, shopsOf('I2')).title, '업무 건물');
  assert.deepEqual(headLines('', '14000', 0, shopsOf('I2')), { title: '업무 건물', sub: '가게 1곳' });
});
test('머리 첫 줄 공통 말: 상가류 · 용도 없음은 가게 종류(2곳 이상 · 절반 이상) 아니면 용도 말', () => {
  assert.equal(buildingWord('03000', 10, shopsOf('Q1', 'Q1', 'Q1', 'I2')), '병원 건물');
  assert.equal(buildingWord('04000', 5, shopsOf('Q1', 'I2', 'G2')), '상가 건물');   // 가장 많은 종류가 1곳
  assert.equal(buildingWord('07000', 5, shopsOf('Q1', 'Q1', 'I2', 'G2', 'S2')), '상가 건물');   // 절반 못 미침
  assert.equal(buildingWord('03000', 5, shopsOf('I2', 'I2', 'cafe', 'cafe')), '카페 건물');   // 같은 수면 카페 먼저
  assert.equal(buildingWord('03000', 5, shopsOf('ZZ', 'ZZ')), '상가 건물');   // 모르는 대분류
  assert.equal(buildingWord(undefined, 0, shopsOf('P1', 'P1', 'I2')), '학원 건물');
  assert.equal(buildingWord(undefined, 0, shopsOf('P1', 'I2')), null);
});
test('머리 첫 줄 공통 말: 나머지 용도는 용도 말 · 공동주택은 층수로', () => {
  assert.equal(buildingWord('14000', 10, shopsOf('Q1', 'Q1')), '업무 건물');
  assert.equal(buildingWord('17000', 4, shopsOf('P1', 'P1', 'P1')), '공장 건물');
  assert.equal(buildingWord('01000', 2, shopsOf('I2')), '주택');
  assert.equal(buildingWord('02000', 6, shopsOf('I2')), '아파트');
  assert.equal(buildingWord('02000', 5, shopsOf('I2')), '빌라');
  assert.equal(buildingWord('02000', 0, shopsOf('I2')), null);   // 층수 모르는 공동주택 — 빌라로 짐작하지 않음
  assert.equal(buildingWord('06000', 3, shopsOf('I2', 'I2')), null);   // 종교 — 말 없음
});
test('머리: 공통 말도 없으면 첫 줄 가게 수 · 둘째 줄 층수(모르면 없음) · 같은 상호 · 지점은 한 번', () => {
  assert.deepEqual(headLines('', '06000', 4, shopsOf('I2')), { title: '가게 1곳', sub: '지상 4층' });
  assert.deepEqual(headLines(undefined, undefined, 0, shopsOf('I2')), { title: '가게 1곳', sub: '' });
  assert.deepEqual(headLines('', '02000', 0, shopsOf('I2', 'I2')), { title: '가게 2곳', sub: '' });
  const twice = [{ name: '가', branch: '본점', icon: 'food', cat: 'I2' }, { name: '가', branch: '본점', icon: 'food', cat: 'I2' }, { name: '나', branch: '', icon: 'food', cat: 'I2' }];
  assert.deepEqual(headLines('', '03000', 3, twice), { title: '음식점 건물', sub: '가게 2곳 · 지상 3층' });
});

test('눈에서 땅까지 줄이 건물 기둥에 닿는 높이(heightOnSight): 지붕 · 벽 · 빗나감', () => {
  const ring = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], eye = [5, -90];   // 눈 높이 100 — 땅 쪽으로 1 m 내려올 때마다 1 씩 북으로
  assert.equal(heightOnSight([5, 5], 100, [5, 5], ring, 0, 20), 20);   // 바로 위: 지붕
  assert.equal(Math.round(heightOnSight(eye, 100, [5, 10], ring, 0, 20)), 10);   // 남쪽 벽(y=0)에서 높이 10
  assert.equal(heightOnSight(eye, 100, [5, 40], ring, 0, 20), null);   // 지붕 위로 지나간다
  assert.equal(heightOnSight(eye, 100, [5, -5], ring, 0, 20), null);   // 건물 앞 땅
  assert.equal(heightOnSight(eye, 100, [5, 10], ring, 15, 20), null);   // 떠 있는 부분(바닥 15 m) 밑으로 지나간다
});
