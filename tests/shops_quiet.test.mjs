// 가게를 숨기는 모드(설정 map.shops 거짓 — 스타크래프트 셋): 평소엔 가게가 안 보이고, 상단 줄에서 고른 종류만 보이며, 나가면 전처럼 돌아온다
import test from 'node:test';
import assert from 'node:assert/strict';
import { bigPoiFilter, buildingNameFilter, osmShopFilter, setShopKind, setShopsQuiet, SHOP_LAYER } from '../web/map/shops.mts';
import { createBuildingShops } from '../web/ui/building_shops.mts';

globalThis.MutationObserver = class { observe() {} };
globalThis.window = globalThis;

// 지도 식 계산기(이 필터들이 쓰는 것만) — npm 패키지를 부르지 않는다(npm ci 전에 도는 배포 시험 · tests/real_roads.test.mjs 와 같은 방식).
// 지도가 받지 않을 식도 잡는다: 모르는 식 · 참/거짓이 아닌 조건 · 글자가 아닌 slice · literal 없이 적은 목록은 오류
function evaluate(expr, props) {
  const run = sub => evaluate(sub, props);
  const bool = sub => { const value = run(sub); assert.equal(typeof value, 'boolean', `조건이 참/거짓이 아니다: ${JSON.stringify(sub)}`); return value };
  if (!Array.isArray(expr)) return expr;
  const [op, ...args] = expr;
  switch (op) {
    case 'literal': return args[0];
    case 'get': return props[args[0]] ?? null;
    case 'has': return args[0] in props;
    case '!': return !bool(args[0]);
    case '==': return run(args[0]) === run(args[1]);
    case '!=': return run(args[0]) !== run(args[1]);
    case 'all': return args.map(bool).every(Boolean);
    case 'any': return args.map(bool).some(Boolean);
    case 'in': { const list = run(args[1]); assert.ok(Array.isArray(list), 'in 의 목록'); return list.includes(run(args[0])) }
    case 'slice': { const text = run(args[0]); assert.equal(typeof text, 'string', 'slice 는 글자만'); return text.slice(run(args[1]), run(args[2])) }
    case 'coalesce': { for (const sub of args) { const value = run(sub); if (value !== null) return value } return null }
    case 'case': { assert.equal(args.length % 2, 1, 'case 의 나머지 값'); for (let index = 0; index + 1 < args.length; index += 2) if (bool(args[index])) return run(args[index + 1]); return run(args.at(-1)) }
    case 'match': { assert.equal(args.length % 2, 0, 'match 의 나머지 값'); const value = run(args[0]); for (let index = 1; index + 1 < args.length; index += 2) if ([args[index]].flat().includes(value)) return run(args[index + 1]); return run(args.at(-1)) }
    default: throw new Error(`계산기에 없는 식 ${op}`);
  }
}
const seen = (filter, properties) => { const value = evaluate(filter, properties); assert.equal(typeof value, 'boolean'); return value };
const CAFE = { name: '카페', class: 'cafe', subclass: 'cafe' }, FOOD = { name: '밥집', class: 'restaurant', subclass: 'restaurant' }, POLICE = { name: '경찰서', class: 'police', subclass: 'police' };
const SCHOOL = { name: '학교', class: 'school', subclass: 'school' }, HOSPITAL = { name: '큰병원', class: 'hospital', subclass: 'hospital' };
const PRIVATE = [['escape_game', 'escape_game'], ['laundry', 'laundry'], ['fuel', 'fuel'], ['office', 'company'], ['atm', 'atm'], ['library', 'books'], ['cinema', 'cinema'], ['hospital', 'clinic']].map(([cls, subclass]) => ({ name: subclass, class: cls, subclass }));
const KR_CAFE = { name: '동네카페', cat: 'I2', kind: 'I21201', floor: '1' }, KR_FOOD = { name: '동네밥집', cat: 'I2', kind: 'I20101', floor: '1' };

// 층 셋의 필터만 들고 있는 가짜 지도(필터는 진짜 식 셈으로 견준다). reads: 타일을 읽은 횟수
function fakeMap() {
  const filters = { 'bm-label-shop': osmShopFilter(['has', 'name']), 'bm-label-poi': bigPoiFilter(['has', 'name']), [SHOP_LAYER]: null, 'bm-label-bld': buildingNameFilter() }, handlers = {};
  const map = {
    reads: 0, filters, handlers, on: (type, run) => { (handlers[type] ??= []).push(run) }, getZoom: () => 17.6,
    getLayer: id => id in filters ? {} : undefined, getSource: id => id === 'bm-shop-latin' ? undefined : {}, setFilter: (id, filter) => { filters[id] = filter }, getFilter: id => filters[id],
    querySourceFeatures: () => { map.reads++; return [] }, queryRenderedFeatures: () => { map.reads++; return [] },
  };
  return map;
}
const make = map => createBuildingShops({ map, open() {}, sheet: {}, sheetPad: () => 0, solid: () => true, dark: () => false, off: () => false });
const shown = map => ({ cafe: seen(map.filters['bm-label-shop'], CAFE), food: seen(map.filters['bm-label-shop'], FOOD), police: seen(map.filters['bm-label-shop'], POLICE),
  school: seen(map.filters['bm-label-poi'], SCHOOL), hospital: seen(map.filters['bm-label-poi'], HOSPITAL), krCafe: seen(map.filters[SHOP_LAYER], KR_CAFE), krFood: seen(map.filters[SHOP_LAYER], KR_FOOD) });
const QUIET = { cafe: false, food: false, police: true, school: true, hospital: true, krCafe: false, krFood: false };
const ONLY_CAFE = { cafe: true, food: false, police: false, school: false, hospital: false, krCafe: true, krFood: false };

test('평소엔 가게 셋 다 숨고 학교 · 경찰 · 큰 병원은 남는다 → 카페를 고르면 카페만 → 풀면 다시 숨는다 → 나가면 다 보인다', () => {
  const map = fakeMap();
  setShopsQuiet(map, true); assert.deepEqual(shown(map), QUIET);
  for (const place of PRIVATE) for (const id of ['bm-label-shop', 'bm-label-poi']) assert.equal(seen(map.filters[id], place), false, `${id} ${place.name}: 종류 표에 없는 영업장 · 회사 · 의원도 숨는다`);
  setShopKind(map, 'cafe'); assert.deepEqual(shown(map), ONLY_CAFE);
  setShopKind(map, null); assert.deepEqual(shown(map), QUIET);
  setShopKind(map, 'cafe'); setShopsQuiet(map, false); assert.deepEqual(shown(map), ONLY_CAFE, '고른 채 다른 모드로 가도 그 종류만');
  setShopKind(map, null); assert.ok(Object.values(shown(map)).every(Boolean));
});

test('층을 다시 만들어도(테마 · 언어) 숨긴 채로 붙는다', () => {
  const map = fakeMap(); setShopsQuiet(map, true);
  assert.equal(seen(osmShopFilter(['has', 'name']), CAFE), false); assert.equal(seen(bigPoiFilter(['has', 'name']), SCHOOL), true);
  setShopsQuiet(map, false); assert.equal(seen(osmShopFilter(['has', 'name']), CAFE), true);
});

test('숨긴 동안: 지도를 멈춰도 타일을 읽지 않고 눌러도 열지 않는다 — 종류를 고르거나 나가면 다시 센다', async () => {
  const map = fakeMap(), shops = make(map), rest = () => new Promise(done => setTimeout(done, 350));
  shops.setQuiet(true); map.reads = 0;
  for (const run of map.handlers.moveend) run(); await rest(); assert.equal(map.reads, 0);
  assert.equal(shops.tap([0, 0], { lng: 127, lat: 37.5 }), false); assert.equal(map.reads, 0);
  shops.setKind('cafe'); assert.ok(map.reads > 0, '고른 종류는 칸마다 하나를 고른다');
  map.reads = 0; assert.equal(shops.tap([0, 0], { lng: 127, lat: 37.5 }), false); assert.equal(map.reads, 0, '종류를 골라도 건물은 안 열린다');
  shops.setKind(null); map.reads = 0;
  shops.setQuiet(false); assert.ok(map.reads > 0);
});

test('건물 이름도 숨는다 — 종류를 골라도, 층을 다시 만들어도 숨은 채고 나가면 돌아온다', () => {
  const map = fakeMap(), name = { label: '메디타워', rank: 1 }, now = () => seen(map.filters['bm-label-bld'], name);
  assert.equal(now(), true);
  setShopsQuiet(map, true); assert.equal(now(), false); assert.equal(seen(buildingNameFilter(), name), false);
  setShopKind(map, 'cafe'); assert.equal(now(), false);
  setShopsQuiet(map, false); assert.equal(now(), true, '종류를 고른 채 나가도 건물 이름은 돌아온다');
  setShopKind(map, null);
});
