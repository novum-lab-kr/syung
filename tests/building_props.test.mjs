// 지도 건물 값(web/map/building_props.mts): 높이 규칙 · 이름표 거르기 · 이름 점(2026-12-11 국토부 건물 타일)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildingHeightM, buildingBaseM, buildingLabel, buildingNamePoints, FLOOR_M } from '../web/map/building_props.mts';

test('높이: height → 층당 10 m 넘으면 층수 × 3.2 → 층수 × 3.2 → OSM render_height → 모름', () => {
  assert.equal(buildingHeightM({ height: 21.5, floors: 6 }), 21.5);
  assert.equal(buildingHeightM({ height: 120, floors: 3 }), 3 * FLOOR_M);
  assert.equal(buildingHeightM({ floors: 5 }), 5 * FLOOR_M);
  assert.equal(buildingHeightM({ height: 0, floors: 2 }), 2 * FLOOR_M);
  assert.equal(buildingHeightM({ height: 33 }), 33);
  assert.equal(buildingHeightM({ render_height: 14 }), 14);
  assert.ok(Number.isNaN(buildingHeightM({})));
  assert.equal(buildingBaseM({ render_min_height: 6 }), 6);
  assert.equal(buildingBaseM({ height: 10 }), 0);
});

test('이름표: 짧은 것 · 숫자 · 기호 · 동 번호 · 쓰임새 이름은 뺀다', () => {
  for (const name of ['.', '-', '1', '가', '101', '가동', '나동', '비동', '에이동', 'A동', '101동', '제1동', '1동', '제1호', '다세대주택', '다세대주택(8세대)', '역삼동 다세대주택', '역삼동다가구주택', '공동주택', '근린생활시설', '제2종근린생활시설', '다세대주택 및 근린생활시설', '일반음식점', '섭)', '신림동 1433-127 제1종근린생활시설 (김귀옥)', '봉천동 오피스텔', '역삼동 123 다세대주택', '신림동 1576-15', '역삼 601-12', '논현277-5', '문성로 205-2 단독주택', '신림동 92-261 (김치승)', '봉천동다가구용단독주택신축공사', '○○초등학교 증축공사', '역삼동 근린생활시설 철거공사', '논현동 164-14 제2종근린생활시설 ((주)씨머스)', '논현동 근생주택', '윤선자씨다세대주택', '제2종근린생활시설', '다세대주택(3세대)나동', '논현동Y씨주택', '강남구 역삼동 다가구주택', '역삼동741-35 근생시설', '역삼동 670-19 다가구주택 신축', 'k씨 다가구 근생주택', '역삼동 776-24 빌딩', '역삼동빌딩', '묵동 다중주택', null, 3])
    assert.equal(buildingLabel(name), null, String(name));
  for (const name of ['한신아파트', '한국전력공사', '한국자산관리공사', '중랑중학교', '역삼빌딩', "도곡1차 I'PARK", '동아불암아파트', '재현고', '라온', '(주)우리은행 신림역지점', '센트레빌 12', '스튜디오 93', '롯데캐슬 아파트', '신림동 522-3 유성빌딩', '진철주택', '피씨주택', '리츠 오피스텔 & 도시형생활주택', '역삼동', '강남빌딩', '역삼동 828-11 예지인 아파트'])
    assert.equal(buildingLabel(name), name);
  assert.equal(buildingLabel('  묵동   아이파크 '), '묵동 아이파크');
});

test('이름 점: 넓은 외곽의 가운데, 같은 이름이 가까이 여럿이면 넓은 것 하나, 범위 밖 · 쓸모없는 이름은 뺀다', () => {
  const box = { west: 126.9, east: 127.1, south: 37.4, north: 37.6 };
  const square = (lng, lat, half) => ({ type: 'Polygon', coordinates: [[[lng - half, lat - half], [lng + half, lat - half], [lng + half, lat + half], [lng - half, lat + half], [lng - half, lat - half]]] });
  const points = buildingNamePoints([
    { geometry: square(127.0, 37.5, .0002), properties: { name: '한신아파트' } },
    { geometry: square(127.0003, 37.5, .0004), properties: { name: '한신아파트' } },   // 30 m 옆 · 더 넓다 — 이것만
    { geometry: square(127.01, 37.5, .0002), properties: { name: '한신아파트' } },     // 900 m 떨어짐 — 따로
    { geometry: square(127.0, 37.51, .0002), properties: { name: '가동' } },
    { geometry: square(127.5, 37.5, .0002), properties: { name: '먼빌딩' } },
    { geometry: null, properties: { name: '빈자리' } },
  ], box, name => `[${name}]`);
  assert.equal(points.length, 2);
  const near = points.find(point => point.geometry.coordinates[0] < 127.005);
  assert.ok(Math.abs(near.geometry.coordinates[0] - 127.0003) < 1e-6 && Math.abs(near.geometry.coordinates[1] - 37.5) < 1e-6);
  assert.equal(near.properties.label, '[한신아파트]');
  assert.ok(near.properties.rank < 0, '넓을수록 작은 차례(먼저 자리를 잡는다)');
});

test('이름 점: 무게중심이 건물 밖인 ㄱ자 건물은 건물 안 점에(학교 이름이 운동장에 찍히던 것)', () => {
  const box = { west: 126.9, east: 127.1, south: 37.4, north: 37.6 }, d = .0004, w = .0001;
  // ㄱ자: 위쪽 가로 막대 + 오른쪽 세로 막대 — 무게중심은 둘 사이 빈 곳
  const ring = [[127, 37.5 + d], [127 + d, 37.5 + d], [127 + d, 37.5], [127 + d - w, 37.5], [127 + d - w, 37.5 + d - w], [127, 37.5 + d - w], [127, 37.5 + d]];
  const [point] = buildingNamePoints([{ geometry: { type: 'Polygon', coordinates: [ring] }, properties: { name: '서울난우초등학교' } }], box, name => name);
  const [lng, lat] = point.geometry.coordinates;
  const inTop = lat >= 37.5 + d - w && lat <= 37.5 + d && lng >= 127 && lng <= 127 + d, inSide = lng >= 127 + d - w && lng <= 127 + d && lat >= 37.5 && lat <= 37.5 + d;
  assert.ok(inTop || inSide, `건물 안이어야 — ${lng}, ${lat}`);
});

test('nearBox: 외곽선 상자가 화면 상자 둘레 padM 미터와 겹치는 것만(첫 꼭짓점만 보지 않는다)', async () => {
  const { nearBox } = await import('../web/map/building_props.mts');
  const near = nearBox({ west: 127, east: 127.01, south: 37.5, north: 37.51 }, 400), mLng = 1 / (111320 * Math.cos(37.505 * Math.PI / 180));
  const at = (lng, lat) => [[lng, lat], [lng + 1e-5, lat], [lng + 1e-5, lat + 1e-5], [lng, lat]];
  assert.equal(near(at(127.005, 37.505)), true, '안');
  assert.equal(near(at(127.01 + 300 * mLng, 37.505)), true, '동쪽 300 m — 둘레 안');
  assert.equal(near(at(127.01 + 600 * mLng, 37.505)), false, '동쪽 600 m — 밖');
  assert.equal(near(at(127.005, 37.5 - 500 / 111320)), false, '남쪽 500 m — 밖');
  const long = [[127.01 + 900 * mLng, 37.505], [127.005, 37.505], [127.005, 37.5051], [127.01 + 900 * mLng, 37.5051], [127.01 + 900 * mLng, 37.505]];   // 첫 꼭짓점은 900 m 밖 · 반대쪽 끝은 화면 안
  assert.equal(near(long), true, '긴 건물의 한쪽 끝만 화면 안이어도');
});

test('쓰임새 이름 거르기는 긴 이름에도 금방 끝난다(정규식 되짚기 없음)', () => {
  const long = '다세대주택'.repeat(40) + '가나';
  const started = performance.now();
  assert.equal(buildingLabel(long), long);
  assert.equal(buildingLabel('다세대주택'.repeat(40)), null);
  assert.equal(buildingLabel('다가구용단독주택'), null);
  assert.ok(performance.now() - started < 200, `${performance.now() - started} ms`);
});

test('이름 점: 같은 이름은 넓은 것부터 · 잡은 점에서 sameNameM 안은 버림 — 받은 차례와 상관없이 같다', () => {
  const box = { west: 126.9, east: 127.1, south: 37.4, north: 37.6 }, mLng = 1 / (111320 * Math.cos(37.5 * Math.PI / 180));
  const square = (lng, lat, half) => ({ geometry: { type: 'Polygon', coordinates: [[[lng - half, lat - half], [lng + half, lat - half], [lng + half, lat + half], [lng - half, lat + half], [lng - half, lat - half]]] }, properties: { name: '한신아파트' } });
  const feats = [square(127, 37.5, .0001), square(127 + 100 * mLng, 37.5, .0001), square(127 + 50 * mLng, 37.5, .0003)];   // 0 · 100 m(작음) · 50 m(가장 넓음)
  const spots = list => buildingNamePoints(list, box, name => name).map(point => point.geometry.coordinates[0].toFixed(7)).sort();
  const want = spots(feats);
  assert.equal(want.length, 1, '가장 넓은 50 m 것 하나 — 0 m · 100 m 는 둘 다 80 m 안');
  for (const order of [[0, 2, 1], [1, 0, 2], [2, 1, 0], [1, 2, 0]]) assert.deepEqual(spots(order.map(index => feats[index])), want, String(order));
});

// 벡터 타일 조각(시험용): 칸 머리 · varint · 길이 있는 칸
const varint = value => { const out = []; while (value >= 0x80) { out.push(value & 0x7f | 0x80); value = Math.floor(value / 128) } out.push(value); return out };
const field = (number, wire, body) => wire === 2 ? [...varint(number * 8 + 2), ...varint(body.length), ...body] : [...varint(number * 8 + wire), ...body];
const text = value => [...new TextEncoder().encode(value)];
// 층: 이름 · 피처 하나(태그 0,0 · 다각형 종류 3 · 네모 도형) · 키 'height' · 값 12 · 판 2 · 범위 4096
const square = [9, 0, 0, 26, 20, 0, 0, 20, 19, 0, 15];   // MoveTo(0,0) · LineTo ×3 · ClosePath
const feature = (extra = []) => field(2, 2, [...field(2, 2, [0, 0]), ...field(3, 0, [3]), ...field(4, 2, square), ...extra]);
const layer = (name, features = [feature()]) => field(3, 2, [...field(15, 0, [2]), ...field(1, 2, text(name)), ...features.flat(), ...field(3, 2, text('height')), ...field(4, 2, field(5, 0, [12])), ...field(5, 0, varint(4096))]);

test('isBuildingTile: building 층(피처 있음)이 있는 벡터 타일을 끝까지 읽혀야 — HTML · 잘린 몸통 · 층 안이 깨진 몸통 · 빈 것은 아니다', async () => {
  const { isBuildingTile } = await import('../web/map/building_props.mts');
  const tile = (...parts) => new Uint8Array(parts.flat());
  assert.equal(isBuildingTile(tile(layer('building'))), true);
  assert.equal(isBuildingTile(tile(layer('water'), layer('building'))), true, '층 여럿 중 building');
  assert.equal(isBuildingTile(tile(layer('water'))), false, 'building 층 없음');
  assert.equal(isBuildingTile(tile(layer('building', []))), false, 'building 층에 피처 없음');
  const whole = layer('building');
  assert.equal(isBuildingTile(new Uint8Array(whole.slice(0, whole.length - 2))), false, '잘린 몸통');
  assert.equal(isBuildingTile(tile(field(3, 2, [...field(1, 2, text('building')), 0x0f, 0x01]))), false, '이름 뒤 칸이 깨짐(바깥 길이는 맞음 · 모르는 꼴 7)');
  assert.equal(isBuildingTile(tile(field(3, 2, [...field(1, 2, text('building')), ...field(2, 2, [...field(4, 2, [9, 0])])]))), false, '도형 MoveTo 의 수가 모자람');
  assert.equal(isBuildingTile(tile(field(3, 2, [...field(1, 2, text('building')), ...field(2, 2, field(2, 2, [5, 0])), ...field(3, 2, text('height')), ...field(4, 2, field(5, 0, [1]))]))), false, '태그가 없는 키 번호');
  assert.equal(isBuildingTile(tile(field(3, 2, [...field(1, 0, [1]), ...feature()]))), false, '이름 칸 꼴이 다름');
  assert.equal(isBuildingTile(new TextEncoder().encode('<html><body>502 Bad Gateway</body></html>')), false, '오류 안내 HTML');
  assert.equal(isBuildingTile(new Uint8Array(0)), false, '빈 몸통');
  assert.equal(isBuildingTile(new Uint8Array([0x1f, 0x8b, 0x08, 0])), false, '풀지 않은 gzip');
});

test('loadTile: 국토부 200 이라도 층 안이 깨진 몸통이면 같은 z/x/y 의 OpenFreeMap 타일', async () => {
  const { loadTile } = await import('../web/map/buildings.mts');
  const broken = new Uint8Array(field(3, 2, [...field(1, 2, text('building')), 0x0f, 0x01])), good = new Uint8Array(layer('building')), ofm = new Uint8Array([1, 2, 3]);
  const map = { getSource: () => ({ tiles: ['https://ofm.test/{z}/{x}/{y}.pbf'] }) };
  const asked = [], realFetch = globalThis.fetch;
  try {
    for (const [body, want] of [[broken, 'ofm'], [good, 'kr']]) {
      asked.length = 0;
      globalThis.fetch = async url => { asked.push(String(url)); return String(url).includes('/api/buildings/') ? new Response(body, { status: 200 }) : new Response(ofm, { status: 200 }) };
      const { data } = await loadTile(map, 'syung-bld://kr/14/13969/6349', new AbortController().signal);
      if (want === 'ofm') { assert.deepEqual(asked, ['./api/buildings/14/13969/6349.pbf', 'https://ofm.test/14/13969/6349.pbf']); assert.deepEqual([...new Uint8Array(data)], [...ofm]) }
      else { assert.deepEqual(asked.sort(), ['./api/buildings/14/13969/6349.pbf', 'https://ofm.test/14/13969/6349.pbf']); assert.equal(data.byteLength, good.length, '합치기 없이 부르면 국토부 그대로') }
    }
  } finally { globalThis.fetch = realFetch }
});

// 3단계(2026-12-15): 국토부 + 겹치지 않는 OSM 건물 합치기
const box = (x, y, size) => [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]];
test('mergeBuildingTiles: 국토부 건물은 그대로, OSM 은 국토부 윤곽과 겹치지 않는 것만(번호 · 칸 그대로) — 좌표는 국토부 extent 로', async () => {
  const { mergeBuildingTiles } = await import('../web/map/building_merge.mts');
  const { encodeLayer, readLayer, ringsOf } = await import('../web/map/real_roads.mts');
  const kr = encodeLayer('building', [{ type: 3, parts: box(1000, 1000, 400), props: { name: '국토부', floors: 5 } }], 4096);
  // OFM 은 extent 8192(두 배) — 같은 자리 건물(겹침) · 떨어진 새 건물 · 아주 작은데 국토부 안에 든 것
  const ofm = encodeLayer('building', [
    { id: 11, type: 3, parts: box(2100, 2100, 600), props: { render_height: 12 } },
    { id: 22, type: 3, parts: box(6000, 6000, 400), props: { render_height: 80 } },
    { id: 33, type: 3, parts: box(2400, 2400, 6), props: { render_height: 3 } }], 8192);
  const { feats, extent } = readLayer(mergeBuildingTiles(kr, ofm), 'building');
  assert.equal(extent, 4096);
  assert.equal(feats.length, 2, '국토부 하나 + 겹치지 않는 OSM 하나');
  assert.equal(feats[0].props.name, '국토부');
  assert.equal(feats[0].id, undefined, '국토부 건물은 번호 없음 그대로');
  assert.equal(feats[1].id, 22);
  assert.equal(feats[1].props.render_height, 80);
  assert.deepEqual(ringsOf(feats[1].geom)[0][0], [3000, 3000], 'OSM 좌표를 국토부 extent 로');
});
// OpenFreeMap 은 칸 값(높이)이 같은 건물을 타일 전체에서 한 피처로 묶어 준다 — 묶음째 가리던 때 화랑대 새 아파트 13동 중 5동만 섰다(2026-12-28)
test('mergeBuildingTiles: OSM 이 높이가 같은 여러 건물을 한 피처로 묶어 줘도 건물마다 가린다(번호 · 칸은 묶음 것 그대로)', async () => {
  const { mergeBuildingTiles } = await import('../web/map/building_merge.mts');
  const { encodeLayer, readLayer, ringsOf } = await import('../web/map/real_roads.mts');
  const kr = encodeLayer('building', [{ type: 3, parts: [...box(1000, 1000, 400), ...box(2000, 1000, 400)], props: { floors: 5 } }], 4096);
  const left = parts => readLayer(mergeBuildingTiles(kr, encodeLayer('building', [{ id: 7, type: 3, parts, props: { render_height: 40 } }], 4096)), 'building').feats.slice(1);
  const corners = feats => feats.map(feat => ringsOf(feat.geom).map(ring => ring[0]));
  // 묶음의 대부분이 국토부와 겹친다 — 새 건물은 그래도 선다. 안쪽 고리(중정)는 제 건물을 따라간다
  const yard = [...box(3000, 3000, 300), [[3100, 3100], [3100, 3200], [3200, 3200], [3200, 3100], [3100, 3100]]];
  const mostlyKnown = left([...box(1000, 1000, 400), ...yard, ...box(2000, 1000, 400)]);
  assert.deepEqual(corners(mostlyKnown), [[[3000, 3000], [3100, 3100]]]);
  assert.deepEqual([mostlyKnown[0].id, mostlyKnown[0].props.render_height], [7, 40]);
  // 묶음의 대부분이 새 건물이다 — 국토부에 있는 하나는 그래도 두 겹으로 서지 않는다
  const mostlyNew = left([...box(1000, 1000, 400), ...box(3000, 3000, 400), ...box(3000, 2000, 400), ...box(2000, 3000, 400), ...box(1000, 3000, 400)]);
  assert.deepEqual(corners(mostlyNew), [[[3000, 3000]], [[3000, 2000]], [[2000, 3000]], [[1000, 3000]]]);
  assert.deepEqual(mostlyNew.map(feat => feat.id), [7, 7, 7, 7]);
});
test('mergeBuildingTiles: 타일 경계에 걸치거나 여백에만 있는 OSM 건물도 여백의 국토부 건물과 견준다(이웃 타일 건물 위에 두 겹으로 서지 않게)', async () => {
  const { mergeBuildingTiles } = await import('../web/map/building_merge.mts');
  const { encodeLayer, readLayer, ringsOf } = await import('../web/map/real_roads.mts');
  const kr = encodeLayer('building', [{ type: 3, parts: box(-80, 2000, 80), props: { floors: 5 } }], 4096);
  // 차례로 경계에 걸침(안쪽은 8 칸뿐) · 여백에만 · 국토부에 없는 여백 건물
  const parts = [...box(-64, 2004, 72), ...box(-60, 2020, 40), ...box(-60, 3000, 40)];
  const left = readLayer(mergeBuildingTiles(kr, encodeLayer('building', [{ id: 7, type: 3, parts, props: { render_height: 40 } }], 4096)), 'building').feats.slice(1);
  assert.deepEqual(left.map(feat => ringsOf(feat.geom)[0][0]), [[-60, 3000]]);
});
// OFM 건물 타일의 hide_3d 는 불리언 값(field 7) — encodeLayer 는 불리언을 못 쓰니 손으로 짠다(층 building · 건물 둘 · 칸 hide_3d true / false)
function ofmBoolTile() {
  const varint = num => { const out = []; while (num >= 0x80) { out.push((num & 0x7f) | 0x80); num = Math.floor(num / 128) } out.push(num); return out };
  const bytes = (field, body) => [...varint(field * 8 + 2), ...varint(body.length), ...body];
  const zig = num => num < 0 ? -2 * num - 1 : 2 * num;
  const square = (x, y, size) => [9, zig(x), zig(y), (3 << 3) | 2, zig(size), 0, 0, zig(size), zig(-size), 0, 15];
  const feature = (id, valueIndex, x) => [...varint(8), ...varint(id), ...bytes(2, [0, valueIndex]), 0x18, 3, ...bytes(4, square(x, 6000, 400).flatMap(varint))];
  const text = word => [...new TextEncoder().encode(word)];
  const layer = [0x78, 2, ...bytes(1, text('building')), ...bytes(2, feature(44, 0, 5000)), ...bytes(2, feature(55, 1, 7000)),
    ...bytes(3, text('hide_3d')), ...bytes(4, [0x38, 1]), ...bytes(4, [0x38, 0]), 0x28, ...varint(8192)];
  return new Uint8Array(bytes(3, layer));
}
test('mergeBuildingTiles: OSM 건물의 불리언 hide_3d 를 글자로 남긴다(도시 모드가 부품 자리 외곽선을 짓지 않게 — city/mesh.mts)', async () => {
  const { mergeBuildingTiles } = await import('../web/map/building_merge.mts');
  const { encodeLayer, readLayer } = await import('../web/map/real_roads.mts');
  assert.deepEqual(readLayer(ofmBoolTile(), 'building').feats.map(feat => feat.props.hide_3d), ['true', 'false']);
  const kr = encodeLayer('building', [{ type: 3, parts: box(100, 100, 300), props: { name: '국토부' } }], 4096);
  const { feats } = readLayer(mergeBuildingTiles(kr, ofmBoolTile()), 'building');
  assert.deepEqual(feats.map(feat => [feat.id, feat.props.hide_3d]), [[undefined, undefined], [44, 'true'], [55, 'false']]);
});
test('mergeBuildingTiles: 더할 OSM 건물이 없으면 국토부 타일 바이트 그대로', async () => {
  const { mergeBuildingTiles } = await import('../web/map/building_merge.mts');
  const { encodeLayer } = await import('../web/map/real_roads.mts');
  const kr = encodeLayer('building', [{ type: 3, parts: box(0, 0, 4096), props: { floors: 1 } }], 4096);
  assert.equal(mergeBuildingTiles(kr, encodeLayer('building', [{ id: 1, type: 3, parts: box(100, 100, 300), props: {} }], 4096)), kr);
  assert.equal(mergeBuildingTiles(kr, encodeLayer('water', [{ type: 3, parts: box(0, 0, 10), props: {} }], 4096)), kr);
});
test('loadTile: 합치기를 넘기면 국토부 · OFM 을 합친 것, 합치기가 실패하면 국토부만 · 국토부가 없으면 OFM 그대로', async () => {
  const { loadTile } = await import('../web/map/buildings.mts');
  const kr = new Uint8Array(layer('building')), ofm = new Uint8Array([9, 9]);
  const map = { getSource: () => ({ tiles: ['https://ofm.test/{z}/{x}/{y}.pbf'] }) };
  const realFetch = globalThis.fetch, url = 'syung-bld://kr/14/13969/6349';
  try {
    globalThis.fetch = async u => String(u).includes('/api/buildings/') ? new Response(kr, { status: 200 }) : new Response(ofm, { status: 200 });
    let got = null;
    const merged = await loadTile(map, url, new AbortController().signal, async (a, b) => { got = [[...a], [...b]]; return new Uint8Array([7]) });
    assert.deepEqual(got, [[...kr], [...ofm]]);
    assert.deepEqual([...new Uint8Array(merged.data)], [7]);
    const failed = await loadTile(map, url, new AbortController().signal, async () => { throw new Error('x') });
    assert.deepEqual([...new Uint8Array(failed.data)], [...kr]);
    globalThis.fetch = async u => String(u).includes('/api/buildings/') ? new Response(null, { status: 204 }) : new Response(ofm, { status: 200 });
    const none = await loadTile(map, url, new AbortController().signal, async () => { throw new Error('부르면 안 된다') });
    assert.deepEqual([...new Uint8Array(none.data)], [...ofm]);
  } finally { globalThis.fetch = realFetch }
});
