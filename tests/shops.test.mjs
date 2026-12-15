// 바탕 지도 공공 상가정보 가게 층(web/map/shops.mts)의 고르기 · 셈
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readShopTiles, shopIcon, shopRank, shopName, osmShopFilter, shopCells, shopLatinFeatures, OSM_ONLY_CLASSES } from '../web/map/shops.mts';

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

test('가게 칸: 상가정보 가게 점이 든 z16 타일만(겹친 것 하나 · 정렬) — 점이 없는 곳(대전 등 빈 타일)은 칸이 없다', () => {
  const point = at => ({ geometry: { type: 'Point', coordinates: at }, properties: { name: '가게' } });
  // 광화문 둘레 z16 타일 55880/25376(경도 126.9580~126.9635 · 위도 37.5751~37.5794) 안 두 점 + 동쪽 옆 타일 한 점 + 점 아닌 것
  const cells = shopCells([point([126.960, 37.577]), point([126.961, 37.578]), point([126.965, 37.577]), { geometry: { type: 'LineString', coordinates: [] }, properties: {} }]);
  assert.deepEqual(cells, ['55880/25376', '55881/25376']);
  assert.deepEqual(shopCells([]), []);
});

test('OSM 가게 필터: 상가정보 가게가 온 칸 안은 OSM 에만 있는 종류만, 칸 밖 · 칸이 없으면 전과 같게(bounds 네모로 거르지 않는다)', () => {
  const base = ['has', 'name'];
  assert.deepEqual(osmShopFilter(base, []), base, '받은 가게가 없으면 OSM 가게 그대로');
  const filter = osmShopFilter(base, ['55880/25376']);
  assert.equal(filter[0], 'all');
  assert.deepEqual(filter[1], base);
  const [any, onlyOsm, outside] = filter[2];
  assert.equal(any, 'any');
  assert.deepEqual(onlyOsm, ['in', ['get', 'class'], ['literal', OSM_ONLY_CLASSES]]);
  assert.equal(outside[0], '!');
  assert.equal(outside[1][0], 'within');
  const area = outside[1][1];
  assert.equal(area.type, 'MultiPolygon');
  assert.equal(area.coordinates.length, 1);
  const [west, south] = area.coordinates[0][0][0], [east, , north] = [area.coordinates[0][0][2][0], 0, area.coordinates[0][0][2][1]];
  assert.ok(Math.abs(west - 126.9580078) < 1e-6 && Math.abs(east - 126.9635010) < 1e-6 && Math.abs(south - 37.5750590) < 1e-6 && Math.abs(north - 37.5794125) < 1e-6, '칸 네모 = 그 타일 경계');
  assert.ok(OSM_ONLY_CLASSES.includes('bank') && !OSM_ONLY_CLASSES.includes('cafe') && !OSM_ONLY_CLASSES.includes('restaurant'));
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
