// 층 필터 바꾸기(web/map/tile_refilter.mts): 답이 달라지는 타일만 다시 짓고, 다른 것이 함께 바뀌면 모두 다시 짓는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTouched, refilterTiles } from '../web/map/tile_refilter.mts';
import { shopTouched } from '../web/map/shops.mts';

// maplibre 6.11 의 순서 그대로: setFilter → 관리자 멈춤 · 표시 → 그리기 직전 resume · reload
const fakeMap = () => {
  const built = [], source = {};
  class Manager {
    constructor() { this._source = source; this._paused = false; this.again = false; this.tiles = {} }
    pause() { this._paused = true }
    resume() { if (!this._paused) return; const again = this.again; this._paused = false; this.again = false; if (again) this.reload() }
    reload(changed, options) {
      if (this._paused) { this.again = true; return }
      for (const [id, tile] of Object.entries(this.tiles)) if (!options || this._source.shouldReloadTile(tile, options)) built.push(id);
    }
  }
  const manager = new Manager();
  const layer = (source, more = {}) => ({ source, filter: null, more, serialize() { return { filter: this.filter, ...this.more } } });
  const style = { tileManagers: { shops: manager }, _layers: { shop: layer('shops'), other: layer('shops'), far: layer('ofm') }, _updatedSources: {}, _updatedLayers: {} };
  const update = id => { style._updatedLayers[id] = true; const from = style._layers[id].source; if (from === 'shops' && !style._updatedSources[from]) { style._updatedSources[from] = 'reload'; manager.pause() } };
  const map = { style, setFilter(id, filter) { if (JSON.stringify(style._layers[id].filter) === JSON.stringify(filter)) return; style._layers[id].filter = structuredClone(filter); update(id) } };
  const draw = () => { built.length = 0; for (const id of Object.keys(style._updatedSources)) { style.tileManagers[id].resume(); style.tileManagers[id].reload() } style._updatedSources = {}; style._updatedLayers = {}; return [...built] };
  const tile = (...names) => ({ state: 'loaded', reads: 0, latestFeatureIndex: { rawTileData: new ArrayBuffer(1) }, querySourceFeatures(result, query) { this.reads++; assert.equal(query.sourceLayer, 'shop'); result.push(...names.map(name => ({ name }))) } });
  return { map, style, manager, source, update, draw, tile };
};
const touched = createTouched('shop', feature => feature.name);

test('바뀐 열쇠를 가진 타일만 다시 짓는다 · 받는 중이거나 자료를 모르는 타일은 늘', () => {
  const { map, manager, source, draw, tile } = fakeMap();
  manager.tiles = { a: tile('가', '나'), b: tile('다'), c: { ...tile('다'), state: 'loading' }, d: { state: 'loaded' } };
  refilterTiles(map, 'shop', ['x', 1], touched(new Set(['가'])));
  assert.deepEqual(draw(), ['a', 'c', 'd']);
  refilterTiles(map, 'shop', ['x', 2], touched(new Set(['다'])));
  assert.deepEqual(draw(), ['b', 'c', 'd']);
  assert.equal(manager.tiles.a.reads, 1, '열쇠는 자료마다 한 번만 푼다');
  assert.deepEqual([Object.hasOwn(manager, 'reload'), 'shouldReloadTile' in source], [false, false], '끼운 것을 남기지 않는다');
  manager.reload();
  assert.equal(draw().length, 0, '필터가 그대로면 아무것도 안 한다');
  refilterTiles(map, 'shop', ['x', 2], touched(new Set(['가'])));
  assert.deepEqual([draw(), Object.hasOwn(manager, 'reload')], [[], false]);
});

test('같은 프레임에 다른 것이 함께 바뀌면 모두 다시 짓는다', () => {
  const cases = {
    '같은 source 의 다른 층': ({ update }) => update('other'),
    '이 층의 글꼴 · 색': ({ style }) => { style._layers.shop.more = { layout: { 'text-size': 12 } } },
    '층을 다시 만듦': ({ style }) => { style._layers.shop = { ...style._layers.shop } },
    '필터를 한 번 더(종류 고르기)': ({ map }) => map.setFilter('shop', ['y']),
    '한 프레임에 두 번 거르기': ({ map }) => refilterTiles(map, 'shop', ['z'], () => false),
    '새 자료': ({ manager }) => manager.reload(),
  };
  for (const [name, also] of Object.entries(cases)) {
    const fake = fakeMap();
    fake.manager.tiles = { a: fake.tile('가'), b: fake.tile('나') };
    refilterTiles(fake.map, 'shop', ['x'], touched(new Set(['가'])));
    also(fake);
    assert.deepEqual([...new Set(fake.draw())], ['a', 'b'], name);
    refilterTiles(fake.map, 'shop', ['다음'], touched(new Set(['나'])));
    assert.deepEqual(fake.draw(), ['b'], `${name} 뒤에는 다시 그 타일만`);
  }
  const fake = fakeMap();
  fake.manager.tiles = { a: fake.tile('가'), b: fake.tile('나') };
  fake.update('other'); refilterTiles(fake.map, 'shop', ['x'], () => false);
  assert.deepEqual(fake.draw(), ['a', 'b'], '먼저 표시된 다시 짓기는 줄이지 않는다');
  const far = fakeMap();
  far.manager.tiles = { a: far.tile('가') };
  refilterTiles(far.map, 'shop', ['x'], touched(new Set(['나']))); far.style._updatedLayers.far = true;
  assert.deepEqual(far.draw(), [], '다른 source 의 층은 상관없다');
});

test('안쪽 칸이 없으면 보통의 setFilter', () => {
  const calls = [];
  refilterTiles({ setFilter: (...args) => calls.push(args) }, 'shop', ['x'], () => false);
  assert.deepEqual(calls, [['shop', ['x'], { validate: false }]]);
});

test('새 자료를 받는 중(reloading · expired)인 타일은 옛 자료로 건너뛰지 않는다', () => {
  const { map, manager, draw, tile } = fakeMap();
  manager.tiles = { a: tile('나'), b: { ...tile('나'), state: 'reloading' }, c: { ...tile('나'), state: 'expired' } };
  refilterTiles(map, 'shop', ['x'], touched(new Set(['가'])));
  assert.deepEqual(draw(), ['b', 'c']);
});

test('가게 열쇠: 외국어 화면(key 칸)도 필터와 같은 열쇠로 지점 있는 가게를 찾는다', () => {
  const tile = properties => ({ state: 'loaded', latestFeatureIndex: { rawTileData: new ArrayBuffer(1) }, querySourceFeatures: result => result.push({ properties }) });
  const changed = shopTouched(new Set(['스타벅스|강남역점']));
  assert.equal(changed(tile({ name: '스타벅스', branch: '강남역점', floor: '1' })), true, '한국어');
  assert.equal(changed(tile({ name: '스타벅스 강남역점', key: '스타벅스|강남역점', floor: '1' })), true, '외국어');
  assert.equal(changed(tile({ name: '스타벅스 역삼점', key: '스타벅스|역삼점', floor: '1' })), false);
});
