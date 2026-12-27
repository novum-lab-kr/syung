// 바탕 지도 공공 상가정보 가게 층(web/map/shops.mts)의 고르기 · 셈
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readShopTiles, shopIcon, shopRank, shopName, shopLatinFeatures, addShopLayer, SHOP_LAYER, OSM_SHOP_LAYER, SHOP_SOURCE, hideShops, osmShopFilter, pickTag, showOsmShops, splitPicked } from '../web/map/shops.mts';

const TILEJSON = { tilejson: '3.0.0', name: 'kr-shops', version: 'abcdef012345', tiles: ['/api/shops/abcdef012345/{z}/{x}/{y}.pbf'], minzoom: 15, maxzoom: 16,
  bounds: [124.61892, 35.984229, 129.362227, 38.732946], attribution: '소상공인시장진흥공단 상가(상권)정보', vector_layers: [{ id: 'shop', fields: {} }] };

test('tiles.json: 서버 모양이면 판 주소 · 줌 · 범위 · 출처를, 아니면 null', () => {
  assert.deepEqual(readShopTiles(TILEJSON), { tiles: '/api/shops/abcdef012345/{z}/{x}/{y}.pbf', minzoom: 15, maxzoom: 16, bounds: TILEJSON.bounds });
  assert.equal(readShopTiles({ ...TILEJSON, bounds: undefined }).bounds, null);   // bounds 는 metadata 에 있을 때만
  assert.equal(readShopTiles(null), null);
  assert.equal(readShopTiles({ error: { code: 'unavailable', message: '' } }), null);
  assert.equal(readShopTiles({ ...TILEJSON, tiles: [] }), null);
  assert.equal(readShopTiles({ ...TILEJSON, maxzoom: 15 }), null);   // 가게 줌 16 을 못 그리면 안 붙인다
});

test('종류 아이콘: 카페 · 빵 · 아이스크림 → cafe, 음식 → food, 소매 → shop, 편의점 · 부동산 · 병의원 · 약국 · 숙박은 따로, 그 밖 → other', () => {
  assert.equal(shopIcon({ cat: 'I2', kind: 'I21201' }), 'cafe');
  assert.equal(shopIcon({ cat: 'I2', kind: 'I21001' }), 'cafe');
  assert.equal(shopIcon({ cat: 'I2', kind: 'I20101' }), 'food');
  assert.equal(shopIcon({ cat: 'G2', kind: 'G20405' }), 'conv');
  assert.equal(shopIcon({ cat: 'Q1', kind: 'Q10104' }), 'hospital');
  assert.equal(shopIcon({ cat: 'Q1', kind: 'Q10210' }), 'hospital');
  assert.equal(shopIcon({ cat: 'Q1', kind: 'Q10401' }), 'other');   // 심리상담 · 안마
  assert.equal(shopIcon({ cat: 'G2', kind: 'G21501' }), 'pharmacy');   // 대분류는 소매
  assert.equal(shopIcon({ cat: 'I1', kind: 'I10101' }), 'lodging');
  assert.equal(shopIcon({ cat: 'M1', kind: 'M11101' }), 'other');   // 동물병원
  assert.equal(shopIcon({ cat: 'L1', kind: 'L10201' }), 'estate');
  assert.equal(shopIcon({ cat: 'G2', kind: 'G20901' }), 'clothes');
  assert.equal(shopIcon({ cat: 'G2', kind: 'G20101' }), 'shop');
});

test('겹침 차례: 1층(층 빈 칸 포함) 먼저, 같은 층이면 음식 · 소매 → 병원 등 → 사무', () => {
  assert.equal(shopRank({ cat: 'I2' }), 0);
  assert.equal(shopRank({ cat: 'G2', floor: '1' }), 0);
  assert.equal(shopRank({ cat: 'Q1', floor: '1' }), 1);
  assert.equal(shopRank({ cat: 'L1' }), 2);
  assert.equal(shopRank({ cat: 'I2', floor: '2' }), 3);
  assert.equal(shopRank({ cat: 'I2', floor: 'B1' }), 3);
});

test('이름표 글: 상호 + 지점, 상호가 없으면 null', () => {
  assert.equal(shopName({ name: '스타벅스', branch: '먹골역점' }), '스타벅스 먹골역점');
  assert.equal(shopName({ name: '김밥천국' }), '김밥천국');
  assert.equal(shopName({ name: '  ' }), null);
});

test('가게 층 붙이기: 상가정보 층은 OSM 가게 층 바로 밑 · OSM 가게 필터는 건드리지 않는다(상가정보 점이 온 자리에서도 OSM 가게가 그대로)', async () => {
  // 2026-12-15 회귀: 상가정보 점이 온 z16 칸의 OSM 가게를 지워 강남 · 광화문 · 성수 z16 에서 전에 보이던 가게 60~64곳이 사라졌다
  const osmFilter = ['has', 'name'];
  const layers = [{ id: 'bm-label-shop', paint: { 'text-color': '#8a7f6d' } }], sources = {}, setFilters = [], handlers = {};
  const map = {
    getSource: id => sources[id], addSource: (id, spec) => { sources[id] = spec },
    getLayer: id => layers.find(layer => layer.id === id) && { serialize: () => layers.find(layer => layer.id === id) },
    addLayer: (spec, before) => { layers.splice(before ? layers.findIndex(layer => layer.id === before) : layers.length, 0, spec) },
    getLayoutProperty: () => 'visible', getFilter: () => osmFilter, setFilter: (id, filter) => setFilters.push([id, filter]),
    on: (type, handler) => { (handlers[type] ??= []).push(handler) }, getZoom: () => 17, getBounds: () => ({ getWest: () => 127, getEast: () => 127.1, getSouth: () => 37.5, getNorth: () => 37.6 }),
    querySourceFeatures: () => [{ geometry: { type: 'Point', coordinates: [126.96, 37.577] }, properties: { name: '가게', cat: 'I2', kind: 'I21201' } }],
  };
  const saved = { fetch: globalThis.fetch, location: globalThis.location, window: globalThis.window };
  globalThis.fetch = async () => ({ ok: true, json: async () => TILEJSON });
  globalThis.location = { href: 'http://localhost:8080/' };
  globalThis.window = globalThis;
  try {
    addShopLayer(map, { font: ['Noto Sans Regular'], halo: {}, foreign: false });
    await new Promise(done => setTimeout(done, 50));
    for (const handler of [...(handlers.moveend ?? []), ...(handlers.sourcedata ?? [])]) handler({ sourceId: 'shops', isSourceLoaded: true });
    await new Promise(done => setTimeout(done, 300));   // (옛 코드는 150 ms 뒤 OSM 필터를 좁혔다)
  } finally { Object.assign(globalThis, saved) }
  assert.deepEqual(layers.map(layer => layer.id), [SHOP_LAYER, 'bm-label-shop'], '상가정보 층은 OSM 가게 층 밑 — 위 OSM 이 먼저 자리를 잡는다');
  assert.deepEqual(setFilters.filter(([id]) => id === 'bm-label-shop'), [], 'OSM 가게 필터를 바꾸지 않는다');
});

test('외국어 화면 자료: 범위 안 점만 · 같은 가게 하나만 · 로마자 이름표', () => {
  const point = (props, at = [127.08, 37.61]) => ({ geometry: { type: 'Point', coordinates: at }, properties: props });
  const box = { west: 127, east: 127.2, south: 37.5, north: 37.7 };
  const labels = new Map();
  const found = [
    point({ name: '김밥천국', branch: '먹골점', cat: 'I2', kind: 'I21007', floor: '1' }),
    point({ name: '김밥천국', branch: '먹골점', cat: 'I2', kind: 'I21007', floor: '1' }),   // 이웃 타일에 겹쳐 온 같은 점
    point({ name: '먼곳', cat: 'G2', kind: 'G20405' }, [126, 37.6]),
    point({ name: '', cat: 'G2', kind: 'G20405' }),
  ];
  const features = shopLatinFeatures(found, box, labels);
  assert.equal(features.length, 1);
  assert.equal(features[0].properties.name, '김밥천국 먹골점');
  assert.match(features[0].properties.label, /^Gimbap/);
  assert.deepEqual([features[0].properties.cat, features[0].properties.kind, features[0].properties.floor], ['I2', 'I21007', '1']);
});

test('tiles.json 공용 읽기 · 판 주소: 인도처럼 줌 14 하나인 자료도 읽고, 판 주소는 온전한 주소로', async () => {
  const { readTileJson, tileUrl } = await import('../web/map/tilejson.mts');
  const sidewalks = readTileJson({ tiles: ['/api/sidewalks/968a7c887156/{z}/{x}/{y}.pbf'], minzoom: 14, maxzoom: 14, attribution: '국토지리정보원 국가기본도 보도경계면(V-World)' });
  assert.deepEqual(sidewalks, { tiles: '/api/sidewalks/968a7c887156/{z}/{x}/{y}.pbf', minzoom: 14, maxzoom: 14, bounds: null });
  assert.equal(readShopTiles({ ...sidewalks, tiles: [sidewalks.tiles] }), null);   // 가게는 줌 16 을 그려야
  const had = globalThis.location;
  globalThis.location = { href: 'https://map.syung.novum-lab.com/' };
  try { assert.equal(tileUrl('/api/shops/abc/{z}/{x}/{y}.pbf'), 'https://map.syung.novum-lab.com/api/shops/abc/{z}/{x}/{y}.pbf') } finally { globalThis.location = had }
});

// 필터 식 계산기 — 이 층들이 쓰는 식만(CI 는 npm ci 전에 시험을 돌려 npm 패키지의 해석기를 못 부른다)
function evaluate(expr, feature) {
  if (!Array.isArray(expr)) return expr;
  const [op, ...args] = expr, run = sub => evaluate(sub, feature);
  switch (op) {
    case 'literal': return args[0];
    case 'id': return feature.id ?? null;
    case 'get': return feature.properties[args[0]] ?? null;
    case 'has': return args[0] in feature.properties;
    case '!': return !run(args[0]);
    case 'all': return args.every(run);
    case 'any': return args.some(run);
    case 'in': return run(args[1]).includes(run(args[0]));
    case 'coalesce': { for (const sub of args) { const value = run(sub); if (value !== null) return value } return null }
    case 'concat': return args.map(sub => run(sub) ?? '').join('');
    case 'match': { const [input, labels, hit, miss] = args; assert.equal(args.length, 4, 'match 는 목록 하나만'); return [labels].flat().includes(run(input)) ? run(hit) : run(miss) }
    default: throw new Error(`계산기에 없는 식 ${op}`);
  }
}

test('가게 목록 떼기: 뗀 필터로 읽고 keeps 로 거른 것이 원래 필터의 답과 같고, 목록만 바뀌면 뗀 필터는 그대로다', () => {
  const filters = new Map([[OSM_SHOP_LAYER, osmShopFilter(['has', 'name'])], [SHOP_LAYER, ['has', 'name']]]), sources = new Set([SHOP_SOURCE]);
  const map = { getLayer: id => filters.has(id) ? { id } : undefined, getSource: id => sources.has(id) ? {} : undefined, setFilter: (id, filter) => filters.set(id, filter) };
  const features = [];
  for (const name of ['가집', '나집', '다집', undefined]) for (const branch of [undefined, '본점']) for (const floor of [undefined, '1', '2']) for (const cls of [undefined, 'cafe', 'park'])
    features.push({ type: 1, id: features.length % 7 ? features.length : undefined, properties: { ...(name && { name }), ...(branch && { branch }), ...(floor && { floor }), ...(cls && { class: cls }) } });
  const ask = filter => features.filter(feature => evaluate(filter, feature));
  const same = id => {
    const filter = filters.get(id), { base, keeps } = splitPicked(filter);
    assert.ok(keeps, id);
    const usable = ask(filter);
    assert.deepEqual(ask(base).filter(({ properties, id: number }) => keeps(pickTag(properties, number))), usable);
    assert.ok(usable.length > 0 && usable.length < ask(base).length);
    return JSON.stringify(base);
  };
  hideShops(map, ['가집|'], new Set(), 'a'); const first = same(SHOP_LAYER);
  hideShops(map, ['가집|', '나집|본점'], new Set(), 'b'); assert.equal(same(SHOP_LAYER), first);
  showOsmShops(map, [1, 4], new Set([1, 4]), 'a'); const second = same(OSM_SHOP_LAYER);
  showOsmShops(map, [8, 10, 19], new Set([8, 10, 19]), 'b'); assert.equal(same(OSM_SHOP_LAYER), second);
  // 음식 · 소매가 아닌 가게를 층 조건으로 빼는 동안(also) — 예외 목록만 바뀌면 뗀 필터는 그대로다
  for (const cat of ['I2', 'Q1']) features.push({ type: 1, id: features.length, properties: { name: '라집', cat } }, { type: 1, id: features.length + 1, properties: { name: '마집', cat } });
  hideShops(map, ['가집|'], new Set(), 'd', []); assert.equal(same(SHOP_LAYER), first);
  assert.deepEqual(ask(filters.get(SHOP_LAYER)).map(({ properties }) => properties.name + properties.cat), ['라집I2', '마집I2']);
  hideShops(map, ['가집|'], new Set(), 'd', ['라집|']); assert.equal(same(SHOP_LAYER), first);
  assert.deepEqual(ask(filters.get(SHOP_LAYER)).map(({ properties }) => properties.name + properties.cat), ['라집I2', '마집I2', '라집Q1']);
  showOsmShops(map, null); hideShops(map, [], new Set(), 'c');
  assert.equal(splitPicked(['has', 'name']).keeps, null); assert.equal(splitPicked(undefined).base, undefined);
});
