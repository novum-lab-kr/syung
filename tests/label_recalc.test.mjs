// 이름 · 가게 계산 되풀이 건너뛰기(web/map/tile_stamp.mts): 들어온 자료가 같으면 타일을 다시 풀지 않고, 결과를 바꾸는 것이 하나라도 바뀌면 다시 센다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTileStamp, joinStamps } from '../web/map/tile_stamp.mts';
import { createBuildingShops } from '../web/ui/building_shops.mts';
import { osmShopFilter } from '../web/map/shops.mts';
import { RoofLabels } from '../web/city/roof_labels.mts';
import { setLang } from '../web/i18n/index.mts';

globalThis.MutationObserver = class { observe() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ style: {}, getContext: () => ({}) }) };

const point = (at, properties, id) => ({ id, geometry: { type: 'Point', coordinates: at }, properties });
const square = (west, south, properties = {}, size = .0002) => ({ geometry: { type: 'Polygon', coordinates: [[[west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south]]] }, properties });

// 가짜 지도: source 마다 타일 { id: { raw, layers } }. 물음(querySourceFeatures)을 센다
function fakeMap() {
  const asked = [], handlers = {}, filters = new Map(), layout = new Map(), tileManagers = {};
  const map = {
    asked, handlers, filters, zoom: 17.5, view: [127, 37.5, 127.004, 37.504], style: { tileManagers },
    layers: new Map(),
    load(source, id, layers) { (tileManagers[source] ??= manager()).tiles.set(id, { latestFeatureIndex: { rawTileData: new ArrayBuffer(1) }, layers }) },
    remake(source) { const old = tileManagers[source]; tileManagers[source] = manager(old.tiles) },
    on: (type, handler) => { handlers[type] = handler }, triggerRepaint() {},
    getZoom: () => map.zoom, getCenter: () => ({ lng: (map.view[0] + map.view[2]) / 2, lat: (map.view[1] + map.view[3]) / 2 }),
    getBounds: () => ({ getWest: () => map.view[0], getSouth: () => map.view[1], getEast: () => map.view[2], getNorth: () => map.view[3] }),
    getSource: id => tileManagers[id], getLayer: id => map.layers.get(id), addLayer: layer => map.layers.set(layer.id, layer), removeLayer: id => map.layers.delete(id),
    getFilter: id => structuredClone(filters.get(id)), setFilter: (id, filter) => filters.set(id, filter),
    getLayoutProperty: (id, name) => layout.get(id + name), setLayoutProperty: (id, name, value) => layout.set(id + name, value),
    querySourceFeatures(source, { sourceLayer }) {
      asked.push(`${source}/${sourceLayer}`);
      return [...tileManagers[source]?.tiles.values() ?? []].flatMap(tile => tile.latestFeatureIndex ? tile.layers[sourceLayer] ?? [] : []);
    },
  };
  return map;
}
const manager = (tiles = new Map()) => ({ tiles, getRenderableIds: () => [...tiles.keys()], getTileByID: id => tiles.get(id) });
const counted = (map, run) => { map.asked.length = 0; run(); return map.asked.length };

// maplibre 판을 올려 안쪽 이름이 바뀌면 열쇠가 멈춰 옛 이름표가 남을 수 있다 — 그때 여기서 먼저 알린다
test('타일 열쇠가 읽는 maplibre 안쪽 이름이 vendor 에 그대로 있다', () => {
  const vendor = readFileSync(new URL('../web/vendor/maplibre-gl.mjs', import.meta.url), 'utf8');
  for (const name of ['tileManagers', 'getRenderableIds', 'getTileByID', 'latestFeatureIndex', 'rawTileData']) assert.match(vendor, new RegExp(`\\.${name}\\b`), name);
});

test('타일 열쇠: 타일 차례 · 새로 받은 자료 · 비워진 타일 · 다시 만든 source 는 다르고, 다시 나누기만 한 타일은 같다', () => {
  const map = fakeMap(), stampOf = createTileStamp(map), stamps = new Set();
  const changed = why => { const stamp = stampOf('ofm'); assert.ok(!stamps.has(stamp), why); stamps.add(stamp); assert.equal(stampOf('ofm'), stamp) };
  map.load('ofm', 'a', {}); changed('처음');
  map.load('ofm', 'b', {}); changed('늦게 온 타일');
  map.load('ofm', 'a', {}); changed('같은 타일의 새 자료');
  const tile = map.style.tileManagers.ofm.tiles.get('a'), before = stampOf('ofm');
  tile.latestFeatureIndex = { rawTileData: tile.latestFeatureIndex.rawTileData };   // 층 필터가 바뀌어 다시 나눔(버퍼 그대로)
  assert.equal(stampOf('ofm'), before);
  tile.latestFeatureIndex = null; changed('비워진 타일');
  map.style.tileManagers.ofm.tiles.delete('a'); changed('빠진 타일');
  map.remake('ofm'); changed('다시 만든 source');
});

test('타일 열쇠: 지도 안쪽을 못 읽으면 모른다(null) — 하나라도 모르면 모두 모른다', () => {
  assert.equal(createTileStamp({})('ofm'), null);
  assert.equal(createTileStamp({ style: { tileManagers: { ofm: {} } } })('ofm'), null);
  assert.equal(joinStamps('1', null, 3), null);
  assert.equal(joinStamps('1', '', 3), '1||3');
});

test('가게 계산: 자료가 같으면 건너뛰고 타일 · 종류 · 칸 크기 · 바탕 필터 · source 가 바뀌면 다시 센다', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const map = fakeMap();
  for (const id of ['bm-label-shop', 'bm-label-shop-kr']) map.layers.set(id, { id });
  osmShopFilter(['has', 'name']);
  map.load('ofm', 'a', { poi: [point([127.001, 37.501], { name: '가카페', class: 'cafe' }, 1)] });
  map.load('shops', 'a', { shop: [point([127.0001, 37.5001], { name: '가집', cat: 'I2', kind: 'I20101', floor: '1' }), point([127.00012, 37.50012], { name: '나집', cat: 'I2', kind: 'I20101', floor: '1' })] });
  map.load('bld', 'a', { building: [square(127, 37.5)] });
  const shops = createBuildingShops({ map, open() {}, sheet: { classList: { contains: () => false } }, sheetPad: () => 0, solid: () => true, dark: () => false, off: () => false });
  const settle = () => counted(map, () => { map.handlers.moveend(); context.mock.timers.tick(300) });
  const ALL = 4, again = why => { assert.equal(settle(), ALL, why); assert.equal(settle(), 0, `${why} 뒤 되풀이`) };
  again('처음');
  assert.match(JSON.stringify(map.filters.get('bm-label-shop-kr')), /나집\|/);
  map.view = map.view.map(value => value + .001);
  assert.equal(settle(), 0, '화면 범위는 결과를 안 바꾼다');

  map.load('shops', 'b', { shop: [point([127.00005, 37.50005], { name: '가가집', cat: 'I2', kind: 'I20101', floor: '1' })] });
  assert.equal(settle(), 3, '늦게 온 가게 타일'); assert.equal(settle(), 0);
  assert.match(JSON.stringify(map.filters.get('bm-label-shop-kr')), /"가집\|"/);   // 새 대표(가가집)에 밀렸다
  map.load('bld', 'a', { building: [] });
  assert.equal(settle(), 3, '새 건물 자료'); assert.equal(settle(), 0);
  map.load('ofm', 'b', { poi: [point([127.003, 37.503], { name: '나카페', class: 'cafe' }, 2)] });
  again('늦게 온 바탕 타일');
  assert.match(JSON.stringify(map.filters.get('bm-label-shop')), /\[1,2\]/);
  assert.equal(counted(map, () => shops.setKind('cafe')), ALL, '가게 종류'); assert.equal(settle(), 0);
  assert.equal(counted(map, () => shops.setKind(null)), ALL, '종류 풀기'); assert.equal(settle(), 0);
  map.zoom = 16.5; again('칸 크기(줌 17 아래)');
  map.zoom = 16.9; assert.equal(settle(), 0, '같은 칸 크기');
  map.zoom = 15; assert.equal(settle(), 0, '가게가 안 보이는 줌');
  map.zoom = 16.5; assert.equal(settle(), 0, '되돌아옴 — 지난 결과가 그대로 걸려 있다');
  map.zoom = 18.2; assert.equal(settle(), 3, '줌 18 위(바탕 가게는 모두 보인다)');
  assert.equal(JSON.stringify(map.filters.get('bm-label-shop')), '["has","name"]');
  map.zoom = 16.5; again('다시 줌 18 아래');
  assert.match(JSON.stringify(map.filters.get('bm-label-shop')), /\[1,2\]/);
  osmShopFilter(['has', 'name']);
  assert.equal(settle(), 1, '바탕 층을 다시 만듦(테마)'); assert.equal(settle(), 0);
  for (const source of ['ofm', 'shops', 'bld']) map.remake(source);
  again('source 를 다시 만듦(모드)');
  delete map.style.tileManagers.bld.getRenderableIds;
  assert.equal(settle(), 3, '모르면 늘 다시'); assert.equal(settle(), 3);
});

test('가게 계산: 같은 자리 · 상호가 두 업종으로 들어 있으면 보일 때 둘 다 층 조건을 지난다', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const map = fakeMap();
  for (const id of ['bm-label-shop', 'bm-label-shop-kr']) map.layers.set(id, { id });
  osmShopFilter(['has', 'name']);
  const shop = (name, cat) => point([127.0001, 37.5001], { name, cat, kind: cat === 'I2' ? 'I20101' : 'Q10101', floor: '1' });
  const settle = tiles => {
    map.load('shops', 'a', { shop: tiles });
    const shops = createBuildingShops({ map, open() {}, sheet: { classList: { contains: () => false } }, sheetPad: () => 0, solid: () => true, dark: () => false, off: () => false });
    map.handlers.moveend(); context.mock.timers.tick(300);
    return JSON.stringify(map.filters.get('bm-label-shop-kr'));
  };
  assert.match(settle([shop('가집', 'I2'), shop('가집', 'Q1')]), /\["literal",\["가집\|"\]\]/);
  assert.doesNotMatch(settle([shop('나집', 'I2')]), /나집\|/);
});

// 지붕 이름표
const NAMES = ['bm-label-poi', 'bm-label-shop', 'bm-label-shop-kr', 'bm-label-bld'];
function roofOn(map, rules, away = () => false) {
  const roof = new RoofLabels({ map, phone: true, before: { before() {} }, poiText: props => props.name ?? null, poiKind: () => 'food', heights: () => rules.heights, lowRise: () => rules.low, turning: () => false, away });
  roof.set(true);
  return roof;
}
const resultOf = roof => JSON.stringify([roof.candidates, [...roof.grid.cells ?? []], roof.grid.count]);

test('지붕 이름표: 같으면 타일을 안 풀고, 입력이 하나씩 바뀔 때마다 새로 센 것과 같다', () => {
  const map = fakeMap(), rules = { heights: { minH: 3, missingH: 9 }, low: null };
  const sources = { 'bm-label-poi': ['ofm', 'poi'], 'bm-label-shop': ['ofm', 'poi'], 'bm-label-shop-kr': ['shops', 'shop'], 'bm-label-bld': ['names', undefined] };
  const addLayers = () => { for (const id of NAMES) map.layers.set(id, { id, source: sources[id][0], sourceLayer: sources[id][1], minzoom: id === 'bm-label-bld' ? 17 : 15 }) };
  addLayers();
  map.load('ofm', 'a', { poi: [point([127.001, 37.501], { name: '가학교', class: 'school' }), point([127.0075, 37.501], { name: '먼카페', class: 'cafe' })] });
  map.load('shops', 'a', { shop: [point([127.002, 37.502], { name: '가집' })] });
  map.load('names', 'a', { undefined: [point([127.0015, 37.5012], { label: '가학교' })] });
  map.load('bld', 'a', { building: [square(127.001, 37.501, { height: 30 }), square(127.002, 37.502)] });
  const roof = roofOn(map, rules);
  let last = resultOf(roof);
  // 바꾼 뒤: 물은 횟수 · 새로 만든 것과 같은 결과 · 그다음 되풀이는 0번 · 자리와 겹침은 늘 다시 본다(dirty)
  const check = (why, asks, differs = true) => {
    roof.dirty = false;
    assert.equal(counted(map, () => roof.collect()), asks, why); assert.equal(roof.dirty, true);
    const now = resultOf(roof);
    assert.equal(now, resultOf(roofOn(map, rules)), `${why}: 새로 센 것과 같다`);
    if (differs) assert.notEqual(now, last, `${why}: 결과가 바뀐다`);
    last = now;
    assert.equal(counted(map, () => roof.collect()), 0, `${why} 뒤 되풀이`); assert.equal(resultOf(roof), last);
  };
  check('그대로', 0, false);
  map.view = [127.003, 37.5, 127.007, 37.504]; check('화면 이동 — 건물만 다시 풀고 이름은 읽어 둔 점에서', 1);
  map.view = [127, 37.5, 127.004, 37.504]; check('되돌아옴', 1);
  map.load('ofm', 'b', { poi: [point([127.0005, 37.5005], { name: '늦은곳', class: 'park' })] }); check('늦게 온 이름 타일', 2);
  map.load('bld', 'b', { building: [square(127.003, 37.503, { height: 50 })] }); check('늦게 온 건물 타일', 1);
  map.load('shops', 'a', { shop: [point([127.002, 37.502], { name: '새집' })] }); check('같은 타일의 새 자료', 1);
  map.filters.set('bm-label-shop', ['==', 'class', 'cafe']); check('가게 거르기', 1, false);
  rules.heights = { minH: 3, missingH: 12 }; check('높이 기본값', 1);
  rules.heights = { minH: 40, missingH: 12 }; check('최저 높이', 1);
  rules.low = { maxHeightM: 45, zoom: [15, 16] }; check('저층 규칙', 1);
  map.zoom = 16.5; check('건물 이름이 안 보이는 줌', 0);
  map.zoom = 17.5; check('다시 보이는 줌', 1);
  setLang('en'); try { check('언어', 4, false) } finally { setLang('ko') }
  check('언어 되돌림', 4, false);
  for (const source of ['ofm', 'shops', 'names', 'bld']) map.remake(source);
  addLayers(); check('모드 · 테마로 다시 만듦', 5, false);
  map.layers.delete('bm-label-shop-kr'); check('층이 빠짐', 0);
});

test('지붕 이름표: 끄면 읽어 둔 것을 비우고 다시 켜면 새로 센다 · 지도 안쪽을 모르면 늘 다시', () => {
  const map = fakeMap(), rules = { heights: { minH: 3, missingH: 9 }, low: null };
  map.layers.set('bm-label-poi', { id: 'bm-label-poi', source: 'ofm', sourceLayer: 'poi', minzoom: 15 });
  map.load('ofm', 'a', { poi: [point([127.001, 37.501], { name: '가공원', class: 'park' })] });
  map.load('bld', 'a', { building: [square(127.001, 37.501)] });
  const roof = roofOn(map, rules), first = resultOf(roof);
  roof.set(false);
  assert.equal(roof.read.size, 0); assert.equal(roof.candidates.length, 0);
  assert.equal(counted(map, () => roof.set(true)), 2); assert.equal(resultOf(roof), first);
  delete map.style.tileManagers.ofm.getTileByID; delete map.style.tileManagers.bld.getTileByID;
  assert.equal(counted(map, () => roof.collect()), 2); assert.equal(counted(map, () => roof.collect()), 2);
  assert.equal(resultOf(roof), first); assert.equal(roof.read.size, 0);
});

test('지붕 이름표: 숨긴 동안(지도 도는 중 · 안드로이드)은 모으기를 미루고, 숨김이 풀리면 다시 모은다', () => {
  const map = fakeMap(), rules = { heights: { minH: 3, missingH: 9 }, low: null };
  for (const id of NAMES) map.layers.set(id, { id, source: 'ofm', sourceLayer: 'poi', minzoom: 15 });
  map.load('ofm', 'a', { poi: [point([127.001, 37.501], { name: '가학교', class: 'school' })] });
  map.load('bld', 'a', { building: [square(127.001, 37.501, { height: 30 })] });
  let away = false;
  const roof = roofOn(map, rules, () => away), before = resultOf(roof);
  assert.ok(roof.candidates.length > 0);
  // 숨긴 동안 본체가 층 minzoom 을 높여 둔다 — 그때 모으면 후보가 0개였다
  away = true; for (const id of NAMES) map.layers.get(id).minzoom = 24;
  map.load('ofm', 'b', { poi: [point([127.0005, 37.5005], { name: '늦은곳', class: 'park' })] });
  assert.equal(counted(map, () => roof.collect()), 0, '숨긴 동안은 안 모은다'); assert.equal(resultOf(roof), before, '모아 둔 것 그대로');
  assert.ok(roof.timer, '다시 볼 차례를 잡아 둔다');
  clearTimeout(roof.timer); roof.timer = 0;
  away = false; for (const id of NAMES) map.layers.get(id).minzoom = 15;
  roof.collect();
  assert.equal(resultOf(roof), resultOf(roofOn(map, rules)), '풀린 뒤엔 새로 센 것과 같다');
  roof.set(false);
});
