// 지도 누름(web/ui/building_shops.mts tap): 가게 이름표는 그 가게가 든 건물만 연다 — 건물을 모르면 손가락 밑 건물을 대신 열지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuildingShops } from '../web/ui/building_shops.mts';

globalThis.MutationObserver = class { observe() {} };
globalThis.requestAnimationFrame = () => 0;
globalThis.window = globalThis;

const point = (at, properties) => ({ geometry: { type: 'Point', coordinates: at }, properties });
const square = (west, south, size = .0002) => [[west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south]];
const building = (ring, name) => ({ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { name, floors: 3 } });
const shop = (name, at) => point(at, { name, cat: 'I2', kind: 'I20101', floor: '1' });

// 건물 셋: 큰집(가게 2곳) · 한집(1곳) · 빈집(0곳). OUTSIDE 는 어느 건물 면에도 안 든다. 누른 자리(TAP)는 늘 큰집 위
const BIG = building(square(127, 37.5), '큰집'), ONE = building(square(127.001, 37.5), '한집'), EMPTY = building(square(127.002, 37.5), '빈집');
const IN_BIG = [127.0001, 37.5001], IN_ONE = [127.0011, 37.5001], IN_EMPTY = [127.0021, 37.5001], OUTSIDE = [127.0005, 37.5005];
const TAP = { lng: IN_BIG[0], lat: IN_BIG[1] };
const SHOPS = [shop('가집', IN_BIG), shop('나집', [127.00012, 37.50012]), shop('홀로집', IN_ONE), shop('길가집', OUTSIDE)];

// city: 도시 모드 — 바탕 3D 층이 꺼져 있고 눈(eye)에서 손가락까지 곧은 줄로 건물을 찾는다
function tapOn(labels, pois = [], off = false, city = null) {
  const opened = [], layers = new Set(['bm-label-shop-kr', 'bm-label-shop', 'bm-label-poi', 'bm-bld3d', 'bm-bld']);
  const handlers = {};
  const map = {
    on: (type, handler) => { handlers[type] = handler }, getZoom: () => 17.6, getSource: () => ({ setData() {} }), getLayer: id => layers.has(id) ? {} : undefined, getFilter: id => id === 'bm-bld3d' ? city?.filter : undefined,
    addLayer: layer => layers.add(layer.id), addSource() {}, getStyle: () => ({ layers: [] }), setPaintProperty() {}, setFilter() {}, getLayoutProperty: id => city && id === 'bm-bld3d' ? 'none' : 'visible', setLayoutProperty() {},
    painter: { transform: { getCameraLngLat: () => ({ lng: city?.eye[0], lat: city?.eye[1] }), getCameraAltitude: () => 100 } },
    querySourceFeatures: (source, { sourceLayer, filter }) => ({ building: [BIG, ONE, EMPTY, ...city?.more ?? []].filter(item => filter !== city?.filter || item !== city?.hidden), shop: SHOPS, poi: pois })[sourceLayer],
    queryRenderedFeatures: (_, options) => options.layers.includes('bm-bld') ? (city ? [] : [BIG]) : labels.map(([layer, at, properties]) => ({ ...point(at, properties), layer: { id: layer } })),
  };
  const shops = createBuildingShops({ map, open: view => opened.push(view.title), sheet: { classList: { contains: () => false } }, sheetPad: () => 0, solid: () => true, dark: () => false, off: () => off });
  shops.setKind('food'); shops.setKind(null);   // 지하상가 셈(refresh)을 한 번 돌린다
  return { result: shops.tap([0, 0], city ? { lng: city.at[0], lat: city.at[1] } : TAP), opened };
}
const NOTHING = { result: false, opened: [] }, BIG_LIST = { result: true, opened: ['큰집'] };

test('건물을 모르는 가게 이름표: 손가락 밑 건물 목록을 열지 않는다', () => {
  assert.deepEqual(tapOn([['bm-label-shop-kr', OUTSIDE, { name: '길가집', cat: 'I2', kind: 'I20101' }]]), NOTHING);   // 상가정보 가게
  assert.deepEqual(tapOn([['bm-label-shop', OUTSIDE, { name: '길가카페', class: 'cafe' }]]), NOTHING);   // 바탕 지도 가게
  assert.deepEqual(tapOn([['bm-label-shop', IN_EMPTY, { name: '빈집카페', class: 'cafe' }]]), NOTHING);   // 건물은 있는데 가게 자료가 없다
  assert.deepEqual(tapOn([['bm-label-poi', OUTSIDE, { name: '길가의원', class: 'hospital' }]]), NOTHING);   // 병원도 가게 종류다
});

test('그대로인 것: 건물을 아는 가게 · 1곳뿐인 건물 · 가게 아닌 이름표 · 건물 면', () => {
  assert.deepEqual(tapOn([['bm-label-shop-kr', IN_BIG, { name: '가집', cat: 'I2', kind: 'I20101' }]]), BIG_LIST);
  assert.deepEqual(tapOn([['bm-label-shop-kr', IN_ONE, { name: '홀로집', cat: 'I2', kind: 'I20101' }]]), NOTHING);
  assert.deepEqual(tapOn([['bm-label-poi', OUTSIDE, { name: '길가공원', class: 'park' }]]), BIG_LIST);
  assert.deepEqual(tapOn([['bm-label-shop', OUTSIDE, { name: '길가도서관', class: 'library' }]]), BIG_LIST);
  assert.deepEqual(tapOn([]), BIG_LIST);
});

test('행사가 켜져 있는 동안: 가게 이름표 · 건물 · 지하상가 모두 열지 않는다', () => {
  assert.deepEqual(tapOn([['bm-label-shop-kr', IN_BIG, { name: '가집', cat: 'I2', kind: 'I20101' }]], [], true), NOTHING);
  assert.deepEqual(tapOn([], [], true), NOTHING);
  const under = [point(OUTSIDE, { name: '땅속집', cat: 'I2', kind: 'I20101' }), point(OUTSIDE, { name: '땅밑집', cat: 'I2', kind: 'I20101' })];
  SHOPS.push(...under);
  try { assert.deepEqual(tapOn([['bm-label-shop', OUTSIDE, { name: '역지하상가', class: 'shop' }]], [point(OUTSIDE, { name: '역지하상가', layer: -1, class: 'shop' })], true), NOTHING) } finally { SHOPS.splice(-under.length) }
});

test('지하상가 이름표: 그 상가 목록 · 상가 가게를 못 찾았으면 전처럼 손가락 밑 건물', () => {
  const mall = (name, at) => point(at, { name, layer: -1, class: 'shop' }), label = (name, at) => [['bm-label-shop', at, { name, class: 'shop' }]];
  const under = [point(OUTSIDE, { name: '땅속집', cat: 'I2', kind: 'I20101' }), point(OUTSIDE, { name: '땅밑집', cat: 'I2', kind: 'I20101' })];
  SHOPS.push(...under);
  try { assert.deepEqual(tapOn(label('역지하상가', OUTSIDE), [mall('역지하상가', OUTSIDE)]), { result: true, opened: ['역지하상가'] }) } finally { SHOPS.splice(-under.length) }
  assert.deepEqual(tapOn(label('먼지하상가', [127.01, 37.51]), [mall('먼지하상가', [127.01, 37.51])]), BIG_LIST);
});

test('도시 모드(바탕 3D 층 끔): 손가락이 닿은 벽 · 지붕의 건물을 연다', () => {
  const behind = [127.0001, 37.50022], south = [127.0001, 37.498];   // 큰집(3층 9.6 m) 바로 북쪽 땅 · 남쪽 하늘의 눈(높이 100 m)
  assert.deepEqual(tapOn([], [], false, { at: behind, eye: south }), BIG_LIST);   // 땅은 건물 밖이지만 벽 · 지붕에 가린다
  assert.deepEqual(tapOn([], [], false, { at: IN_BIG, eye: IN_BIG }), BIG_LIST);   // 똑바로 위에서
  assert.deepEqual(tapOn([], [], false, { at: [127.0001, 37.5009], eye: south }), NOTHING);   // 줄이 지붕보다 높이 지나간다
});

test('도시 모드: 3D 층 필터가 빼는 건물은 앞에 있어도 건너뛰고 뒤의 건물을 연다', () => {
  const hidden = building(square(127, 37.4995), '숨은앞집');   // 눈과 큰집 사이 — 가게 2곳
  const inside = [shop('숨은가집', [127.0001, 37.4996]), shop('숨은나집', [127.00012, 37.49962])];
  const view = { at: [127.0001, 37.50022], eye: [127.0001, 37.498], more: [{ ...hidden, properties: { name: '숨은앞집', floors: 30 } }] };
  SHOPS.push(...inside);
  try {
    assert.deepEqual(tapOn([], [], false, view), { result: true, opened: ['숨은앞집'] });   // 필터가 없으면 앞 건물
    assert.deepEqual(tapOn([], [], false, { ...view, filter: ['시험 필터'], hidden: view.more[0] }), BIG_LIST);
  } finally { SHOPS.splice(-inside.length) }
});
