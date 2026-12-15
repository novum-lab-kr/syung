// 바탕 지도 공공 상가정보 가게 층(web/map/shops.mts)의 고르기 · 셈
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readShopTiles, shopIcon, shopRank, shopName, osmShopFilter, shopLatinFeatures, OSM_ONLY_CLASSES } from '../web/map/shops.mts';

const TILEJSON = { tilejson: '3.0.0', name: 'kr-shops', version: 'abcdef012345', tiles: ['/api/shops/abcdef012345/{z}/{x}/{y}.pbf'], minzoom: 15, maxzoom: 16,
  bounds: [124.61892, 35.984229, 129.362227, 38.732946], attribution: '소상공인시장진흥공단 상가(상권)정보', vector_layers: [{ id: 'shop', fields: {} }] };

test('tiles.json: 서버 모양이면 판 주소 · 줌 · 범위 · 출처를, 아니면 null', () => {
  assert.deepEqual(readShopTiles(TILEJSON), { tiles: '/api/shops/abcdef012345/{z}/{x}/{y}.pbf', minzoom: 15, maxzoom: 16, bounds: TILEJSON.bounds, attribution: TILEJSON.attribution });
  assert.equal(readShopTiles({ ...TILEJSON, bounds: undefined }).bounds, null);   // bounds 는 metadata 에 있을 때만
  assert.equal(readShopTiles(null), null);
  assert.equal(readShopTiles({ error: { code: 'unavailable', message: '' } }), null);
  assert.equal(readShopTiles({ ...TILEJSON, tiles: [] }), null);
  assert.equal(readShopTiles({ ...TILEJSON, maxzoom: 15 }), null);   // 가게 줌 16 을 못 그리면 안 붙인다
});

test('종류 아이콘: 카페 · 빵 · 아이스크림 → cafe, 음식 → food, 소매 → shop, 그 밖 → other', () => {
  assert.equal(shopIcon({ cat: 'I2', kind: 'I21201' }), 'cafe');
  assert.equal(shopIcon({ cat: 'I2', kind: 'I21001' }), 'cafe');
  assert.equal(shopIcon({ cat: 'I2', kind: 'I20101' }), 'food');
  assert.equal(shopIcon({ cat: 'G2', kind: 'G20405' }), 'shop');
  assert.equal(shopIcon({ cat: 'L1', kind: 'L10201' }), 'other');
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

test('OSM 가게 필터: 자료 범위 안은 OSM 에만 있는 종류만, 범위 밖은 전과 같게', () => {
  const base = ['has', 'name'];
  const filter = osmShopFilter(base, TILEJSON.bounds);
  assert.equal(filter[0], 'all');
  assert.deepEqual(filter[1], base);
  const [any, onlyOsm, outside] = filter[2];
  assert.equal(any, 'any');
  assert.deepEqual(onlyOsm, ['in', ['get', 'class'], ['literal', OSM_ONLY_CLASSES]]);
  assert.equal(outside[0], '!');
  assert.equal(outside[1][0], 'within');
  assert.deepEqual(outside[1][1].coordinates[0][0], [124.61892, 35.984229]);
  assert.ok(OSM_ONLY_CLASSES.includes('bank') && !OSM_ONLY_CLASSES.includes('cafe') && !OSM_ONLY_CLASSES.includes('restaurant'));
  assert.deepEqual(osmShopFilter(base, null)[2], ['in', ['get', 'class'], ['literal', OSM_ONLY_CLASSES]]);   // 범위를 모르면 어디서나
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
  assert.deepEqual(sidewalks, { tiles: '/api/sidewalks/968a7c887156/{z}/{x}/{y}.pbf', minzoom: 14, maxzoom: 14, bounds: null, attribution: '국토지리정보원 국가기본도 보도경계면(V-World)' });
  assert.equal(readShopTiles({ ...sidewalks, tiles: [sidewalks.tiles] }), null);   // 가게는 줌 16 을 그려야
  const had = globalThis.location;
  globalThis.location = { href: 'https://map.syung.novum-lab.com/' };
  try { assert.equal(tileUrl('/api/shops/abc/{z}/{x}/{y}.pbf'), 'https://map.syung.novum-lab.com/api/shops/abc/{z}/{x}/{y}.pbf') } finally { globalThis.location = had }
});
