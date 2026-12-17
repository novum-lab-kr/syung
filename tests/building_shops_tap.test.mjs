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

function tapOn(labels, pois = [], off = false) {
  const opened = [], layers = new Set(['bm-label-shop-kr', 'bm-label-shop', 'bm-label-poi', 'bm-bld3d', 'bm-bld']);
  const handlers = {};
  const map = {
    on: (type, handler) => { handlers[type] = handler }, getZoom: () => 17.6, getSource: () => ({ setData() {} }), getLayer: id => layers.has(id) ? {} : undefined,
    addLayer: layer => layers.add(layer.id), addSource() {}, getStyle: () => ({ layers: [] }), setPaintProperty() {}, setFilter() {}, getLayoutProperty: () => 'visible', setLayoutProperty() {},
    querySourceFeatures: (source, { sourceLayer }) => ({ building: [BIG, ONE, EMPTY], shop: SHOPS, poi: pois })[sourceLayer],
    queryRenderedFeatures: (_, options) => options.layers.includes('bm-bld') ? [BIG] : labels.map(([layer, at, properties]) => ({ ...point(at, properties), layer: { id: layer } })),
  };
  const shops = createBuildingShops({ map, open: view => opened.push(view.title), sheet: { classList: { contains: () => false } }, sheetPad: () => 0, dark: () => false, off: () => off });
  shops.setKind('food'); shops.setKind(null);   // 지하상가 셈(refresh)을 한 번 돌린다
  return { result: shops.tap([0, 0], TAP), opened };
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
