// 타일 하나씩 읽기(web/map/tile_stamp.mts createTileReader): 한 번에 물은 것과 같은 차례 · 새 타일만 다시 푼다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTileReader } from '../web/map/tile_stamp.mts';
import { createBuildingShops } from '../web/ui/building_shops.mts';
import { hideShops } from '../web/map/shops.mts';

// maplibre 6.11 처럼: 그리는 타일 차례로, 같은 canonical 은 한 번만, 원자료가 없으면 건너뛴다
const fakeMap = () => {
  const tiles = new Map(), asked = [];
  const manager = { getRenderableIds: () => [...tiles.keys()], getTileByID: id => tiles.get(id) };
  return {
    tiles, asked, style: { tileManagers: { src: manager } },
    load(id, features, key = id, overscaledZ = 14) {
      tiles.set(id, { tileID: { canonical: { key }, overscaledZ }, latestFeatureIndex: { rawTileData: new ArrayBuffer(1) }, querySourceFeatures(result) { asked.push(id); if (this.latestFeatureIndex?.rawTileData) result.push(...features) } });
    },
    querySourceFeatures() { const result = [], seen = new Set(); for (const tile of tiles.values()) { const { key } = tile.tileID.canonical; if (!seen.has(key)) { seen.add(key); tile.querySourceFeatures(result) } } return result },
  };
};
const readAll = (read, version = '') => read('slot', 'src', { sourceLayer: 'any' }, version, features => [...features]).flat();

test('타일마다 읽어 이은 것은 한 번에 물은 것과 같다(차례 · 겹친 타일 · 빈 타일)', () => {
  const map = fakeMap(), read = createTileReader(map);
  map.load('a', [1, 2]); map.load('b', [3]); map.load('a2', [1, 2], 'a'); map.load('empty', [9]); map.tiles.get('empty').latestFeatureIndex = null;
  assert.deepEqual(readAll(read), map.querySourceFeatures());
  map.tiles.delete('a'); map.load('c', [4, 5]);
  assert.deepEqual(readAll(read), map.querySourceFeatures());
});

test('받은 자료가 그대로인 타일은 다시 풀지 않는다 — 새 자료 · 다른 줌 · 다른 version 은 다시', () => {
  const map = fakeMap(), read = createTileReader(map), asks = version => { map.asked.length = 0; readAll(read, version); return map.asked.join() };
  map.load('a', [1]); map.load('b', [2]);
  assert.equal(asks('ko'), 'a,b'); assert.equal(asks('ko'), '');
  map.load('c', [3]); assert.equal(asks('ko'), 'c');
  map.load('a', [7]); assert.equal(asks('ko'), 'a');
  map.tiles.get('b').tileID.overscaledZ = 15; assert.equal(asks('ko'), 'b');
  assert.equal(asks('en'), 'a,b,c');
  assert.equal(asks(null), 'a,b,c'); assert.equal(asks(null), 'a,b,c');
  const kept = map.tiles.get('b'); map.tiles.delete('b'); asks('en'); asks('en'); map.tiles.set('b', kept);
  assert.equal(asks('en'), 'b', '나간 타일의 것은 쥐지 않는다');
});

test('지도 안쪽을 못 읽으면 지도에 한 번에 묻는다', () => {
  const read = createTileReader({ querySourceFeatures: () => [1, 2] });
  assert.deepEqual(readAll(read), [1, 2]);
});

// 가게 계산이 타일을 나눠 읽어도 한 번에 읽은 것과 같은 가게를 숨긴다(아무렇게나 만든 건물 · 가게)
test('가게 이름표 거르기: 나눠 읽기 = 한 번에 읽기', context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.window ??= globalThis;
  let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const batch = () => {
    const lng = 127 + random() * .004, lat = 37.5 + random() * .004, building = [], shop = [];
    for (let index = 0; index < 40; index++) {
      const x = lng + random() * .002, y = lat + random() * .002, w = .0001 + random() * .0006, h = .0001 + random() * .0004;
      building.push({ properties: {}, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + w, y + h * .2], [x + w * .8, y + h], [x, y + h * .7], [x, y]]] } });
    }
    for (let index = 0; index < 120; index++) shop.push({ properties: { name: `가게${Math.floor(random() * 90)}`, floor: ['1', '', 'B1', '2'][Math.floor(random() * 4)], cat: random() < .5 ? 'I2' : 'Q1' }, geometry: { type: 'Point', coordinates: [lng + random() * .002, lat + random() * .002] } });
    return { building, shop, poi: [{ id: 1, properties: { name: '강남역 지하상가', layer: -1, class: 'shop' }, geometry: { type: 'Point', coordinates: [lng, lat] } }] };
  };
  const make = split => {
    const handlers = {}, filters = new Map(), managers = {};
    for (const source of ['bld', 'shops', 'ofm']) { const tiles = new Map(); managers[source] = { tiles, getRenderableIds: () => [...tiles.keys()], getTileByID: id => tiles.get(id) } }
    const map = {
      filters, style: split ? { tileManagers: managers } : {},
      load(id, layers) { for (const source of Object.keys(managers)) managers[source].tiles.set(id, { tileID: { canonical: { key: id }, overscaledZ: 14 }, latestFeatureIndex: { rawTileData: new ArrayBuffer(1) }, querySourceFeatures(result, { sourceLayer }) { result.push(...layers[sourceLayer] ?? []) } }) },
      drop(id) { for (const { tiles } of Object.values(managers)) tiles.delete(id) },
      querySourceFeatures(source, query) { const result = []; for (const tile of managers[source].tiles.values()) tile.querySourceFeatures(result, query); return result },
      on: (name, run) => { (handlers[name] ??= []).push(run) }, moved() { for (const run of handlers.moveend) run(); context.mock.timers.tick(5000) },
      getZoom: () => 17, getSource: id => managers[id], getLayer: id => ({ id }), getFilter: id => filters.get(id), setFilter: (id, filter) => filters.set(id, filter),
      getLayoutProperty: () => undefined, isMoving: () => false, isEasing: () => false,
    };
    createBuildingShops({ map, open() {}, sheet: { classList: { contains: () => false } }, sheetPad: () => 0, solid: () => false, dark: () => false, off: () => false });
    return map;
  };
  globalThis.MutationObserver ??= class { observe() {} };
  const split = make(true), whole = make(false);
  for (let step = 0; step < 8; step++) {
    const layers = batch();
    for (const map of [split, whole]) { map.load(`t${step}`, layers); if (step > 3) map.drop(`t${step - 4}`); hideShops(map, [], new Set(), `비우기${step}`); map.filters.clear(); map.moved() }   // (숨긴 열쇠는 모듈이 하나로 쥔다 — 비우고 견준다)
    assert.ok(split.filters.size > 0, '필터가 걸렸다');
    assert.deepEqual([...split.filters], [...whole.filters], `${step}번째`);
  }
});
