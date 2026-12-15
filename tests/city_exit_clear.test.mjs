import test from 'node:test';
import assert from 'node:assert/strict';
import {clearSpot, EXIT_CLEAR} from '../web/city/life.mts';

// 지하철 출구 표지가 건물과 겹치지 않게(덕배 2026-10-15): 건물 안 · 벽 가까이 찍힌 출구는 가장 가까운 바깥으로
const box = (x0, y0, x1, y1) => (x, y, m) => x > x0 - m && x < x1 + m && y > y0 - m && y < y1 + m;

test('an exit inside a building moves just past its nearest wall, with the clearance', () => {
  const inB = box(0, 0, 20, 40);   // 20 × 40 m 건물, 출구는 동쪽 벽에서 2 m 안
  const [x, y] = clearSpot(18, 20, inB);
  assert.ok(!inB(x, y, EXIT_CLEAR.wallM), `바깥으로 (${x}, ${y})`);
  assert.ok(x >= 20 + EXIT_CLEAR.wallM && x < 20 + EXIT_CLEAR.wallM + 1.5 && Math.abs(y - 20) < 1e-9, '가까운 동쪽 벽 너머로, 옆으로 새지 않고');
});

test('an exit already clear stays put; one hemmed in past the limit stays put too', () => {
  const inB = box(0, 0, 20, 40);
  assert.deepEqual(clearSpot(30, 20, inB), [30, 20]);
  const everywhere = () => true;
  assert.deepEqual(clearSpot(5, 5, everywhere), [5, 5], '못 찾으면 원래 자리');
});

test('an exit in the gap between two buildings goes out of the gap, not into the other building', () => {
  const two = (x, y, m) => box(0, 0, 10, 30)(x, y, m) || box(12, 0, 22, 30)(x, y, m);   // 2 m 틈
  const [x, y] = clearSpot(11, 2, two);
  assert.ok(!two(x, y, EXIT_CLEAR.wallM) && y < 0, `틈 밖(남쪽)으로 (${x.toFixed(1)}, ${y.toFixed(1)})`);
});

// 옮긴 출구가 고가(조선은 수로) 상판 밑에 숨지 않게(2026-10-15 조선 종각 9 · 10번): deckProbe 로 상판 둘레를 피한다
test('the deck probe marks the strip under a viaduct, and an exit pushed off a building skips it', async () => {
  const {CityViaduct, toLL} = await import('../web/city/viaduct.mts');
  const pt = (x, y) => { const [lon, lat] = toLL(x, y); const mx = lon / 360 + .5, my = .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI); return {x: mx, y: my} };
  const byId = new Map([1, 2].map(id => [id, {id}]));
  const v = new CityViaduct({net: {paths: {L: [[1, 2]]}, byId, geom: () => ({pts: [pt(0, 0), pt(200, 0)]}), offset: () => 0, bodyPx: () => 26, rects: new Map()}});
  const deck = v.deckProbe(100, 10, 30);
  assert.ok(deck(100, 0) && deck(100, 3), '상판 가운데 · 가장자리 안');
  assert.ok(!deck(100, 25), '상판에서 먼 곳');
  const inB = box(90, 10, 110, 40);   // 상판 바로 북쪽 건물(남쪽 벽이 상판에서 10 m)
  const [x, y] = clearSpot(100, 12, (px, py, m) => inB(px, py, m) || deck(px, py, m));
  assert.ok(!inB(x, y, EXIT_CLEAR.wallM) && !deck(x, y, EXIT_CLEAR.wallM), `건물도 상판도 아닌 곳 (${x.toFixed(1)}, ${y.toFixed(1)})`);
  assert.equal(new CityViaduct({net: {}}).deckProbe(0, 0, 10), null, '노선이 아직 없으면 묻지 않는다');
});

// 도시 생활 칸은 길 · 땅('ofm')과 건물('bld') 두 source 에서 모은다 — 어느 쪽이 먼저 와도 둘 다 다 오기 전엔 칸을 내지 않는다(2026-12-11 자동 리뷰)
test('gather: ofm · bld · roads(실폭도로 면 — 바탕 지도가 늘 싣는다)가 다 와야 칸을 낸다(어느 차례로 와도)', async () => {
  const { CityLife } = await import('../web/city/life.mts');
  const tile = { z: 14, x: 1, y: 2 };
  const fakeMap = loaded => ({
    isSourceLoaded: id => loaded.has(id),
    querySourceFeatures: (id, { sourceLayer }) => (loaded.has(id) && (id === 'bld') === (sourceLayer === 'building') ? [{ tile, properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }] : []),
  });
  const life = new CityLife();
  for (const first of ['bld', 'ofm']) {
    life.map = fakeMap(new Set([first]));
    assert.equal(life.gather().size, 0, `${first} 만 왔을 때는 칸 없음`);
  }
  life.map = fakeMap(new Set(['bld', 'ofm']));
  assert.equal(life.gather().size, 0, 'roads 가 아직이면 칸 없음(길 폭을 등급 폭으로 지어 버리지 않게)');
  life.map = fakeMap(new Set(['bld', 'ofm', 'roads']));
  const cell = life.gather().get('14/1/2');
  assert.ok(cell && cell.building.length === 1 && cell.transportation.length === 1, '둘 다 오면 건물 · 길이 같이 든 칸');
});

// 국토부 건물(심시티)에서 출구 · 정류장 기둥은 줌별 기둥 크기만큼 벽에서 띄운다(2026-12-13) — 최대 15 m, 못 찾으면 건물 속일 때만 여유를 줄여 다시
test('spotAt: 기둥 크기만큼 띄우고, 15 m 안에 없으면 건물 속일 때만 여유를 줄인다', async () => {
  const { CityLife, MU, MERC_ORIGIN, FIT_MOVE_M } = await import('../web/city/life.mts');
  const { toLL } = await import('../web/city/viaduct.mts');
  assert.equal(FIT_MOVE_M, 15);
  const inB = box(-20, -20, 20, 20);   // 40 × 40 m 건물
  const life = new CityLife();
  life.cells.set('c', { box: [-1e4, -1e4, 1e4, 1e4], state: 'ready', bare: false, inBuilding: inB });
  const at = (x, y, wallM) => { const [lon, lat] = toLL(x, y), q = life.spotAt(lon, lat, wallM); return [(q.x - MERC_ORIGIN.x) / MU, (q.y - MERC_ORIGIN.y) / MU] };
  const [x1, y1] = at(18, 0, 5);
  assert.ok(x1 > 24.9 && x1 < 26.5 && Math.abs(y1) < .5, `동쪽 벽 너머 5 m (${x1.toFixed(1)}, ${y1.toFixed(1)})`);
  const [x2] = at(-10, 0, 6.4);   // 서쪽 벽까지 10 m — 6.4 m 띄우면 16.4 m(15 m 넘음) → ¾(4.8 m) 로 14.8 m
  assert.ok(!inB(x2, 0, 4.7) && x2 > -10 - FIT_MOVE_M - .5, `건물 속이면 여유를 줄여서라도 밖으로 (${x2.toFixed(1)})`);
  const [x3, y3] = at(-5, 0, 6.4);   // 어느 벽이든 15 m 넘게 → 제자리
  assert.ok(Math.abs(x3 + 5) < .5 && Math.abs(y3) < .5, '너무 깊으면 제자리');
  const tight = (x, y, m) => m > 4 || inB(x, y, m);   // 여유 4 m 넘으면 어디든 막힘
  life.cells.set('c', { box: [-1e4, -1e4, 1e4, 1e4], state: 'ready', bare: false, inBuilding: tight });
  life.spotsChanged();
  const [x4] = at(23, 0, 6.4);   // 건물 밖(벽에서 3 m) — 줄여 옮기지 않고 제자리
  assert.ok(Math.abs(x4 - 23) < .5, `건물 밖이면 제자리 (${x4.toFixed(1)})`);
  const [x5] = at(20.3, 0, 6.4);   // 벽 바깥 0.3 m — 건물 속이 아니니 줄인 여유(3.2 m)로 옮기지 않는다(리뷰 2026-12-13: 0.5 m 로 재면 건물 속으로 쳤다)
  assert.ok(Math.abs(x5 - 20.3) < .05, `벽에 붙었어도 건물 밖이면 제자리 (${x5.toFixed(2)})`);
});

test('spotAt: 셀 경계 너머 옆 셀의 건물도 피하고, 건물 없는 셀(bare)도 deck 이면 고가 밑을 피한다', async () => {
  const { CityLife, MU, MERC_ORIGIN } = await import('../web/city/life.mts');
  const { toLL } = await import('../web/city/viaduct.mts');
  const life = new CityLife();
  const at = (x, y, wallM, deck = false) => { const [lon, lat] = toLL(x, y), q = life.spotAt(lon, lat, wallM, deck); return [(q.x - MERC_ORIGIN.x) / MU, (q.y - MERC_ORIGIN.y) / MU] };
  // 서쪽 셀 건물(-20…-1) 속 → 동쪽으로 나가면 경계(0) 너머 동쪽 셀 건물(0…30) 속이다. 둘 다 보면 15 m 안에 빈 곳이 없어 제자리
  const west = box(-20, -20, -1, 20), east = box(0, -20, 30, 20);
  life.cells.set('w', { box: [-1e4, -1e4, 0, 1e4], state: 'ready', bare: false, inBuilding: west });
  life.cells.set('e', { box: [0, -1e4, 1e4, 1e4], state: 'ready', bare: false, inBuilding: east });
  const [x1, y1] = at(-3.3, 0, 1);
  assert.ok(!east(x1, y1, 0), `옆 셀 건물 속으로 옮기지 않는다 (${x1.toFixed(1)}, ${y1.toFixed(1)})`);
  // 건물이 없는 셀(bare)이어도 고가 상판(|y| < 5)은 피한다
  life.cells.clear(); life.spotsChanged();
  life.cells.set('b', { box: [-1e4, -1e4, 1e4, 1e4], state: 'ready', bare: true });
  life.deck = () => (x, y, m) => Math.abs(y) < 5 + m;
  const [, y2] = at(0, 0, 1, true);
  assert.ok(Math.abs(y2) >= 6 - .01 && Math.abs(y2) < 7, `상판 밖으로 (${y2.toFixed(1)})`);
  const [, y3] = at(0, 0, 1);
  assert.equal(Math.round(y3 * 100), 0, 'deck 을 안 물으면 그대로');
  // freeAt 도 옆 셀 건물을 본다(기둥 중심은 서쪽 셀, 반지름이 경계를 넘어 동쪽 벽에 닿음)
  life.cells.clear(); life.spotsChanged(); life.deck = () => null;
  life.cells.set('w', { box: [-1e4, -1e4, 0, 1e4], state: 'ready', bare: false, inBuilding: () => false });
  life.cells.set('e', { box: [0, -1e4, 1e4, 1e4], state: 'ready', bare: false, inBuilding: box(1, -20, 30, 20) });
  const [mx, my] = toLL(-.5, 0), q = life.spotAt(mx, my, 0);
  assert.equal(life.freeAt(q.x, q.y, 2), false, '반지름 2 m 이면 경계 너머 1.5 m 벽에 닿는다');
  assert.equal(life.freeAt(q.x, q.y, 1), true);
});

// 정류장 기둥은 벽에서 띄우다 차도로 나가면 안 된다 — avoid(버스 도로망 onRoad)가 막는 곳은 건물처럼 피한다(종로 · 신촌 2026-12-13)
test('spotAt: avoid 가 막는 곳(차도)으로는 띄우지 않고, avoid 판(key)이 바뀌면 다시 셈', async () => {
  const { CityLife, MU, MERC_ORIGIN } = await import('../web/city/life.mts');
  const { toLL } = await import('../web/city/viaduct.mts');
  const life = new CityLife();
  life.cells.set('c', { box: [-1e4, -1e4, 1e4, 1e4], state: 'ready', bare: false, inBuilding: box(-20, -20, 20, 20) });
  const local = q => [(q.x - MERC_ORIGIN.x) / MU, (q.y - MERC_ORIGIN.y) / MU];
  const at = (x, y, avoid) => { const [lon, lat] = toLL(x, y); return local(life.spotAt(lon, lat, 2, true, avoid)) };
  const [x0] = at(18, 0, null);
  assert.ok(x0 > 21.9 && x0 < 23, `avoid 없으면 가까운 동쪽 벽 너머 (${x0.toFixed(1)})`);
  // 동쪽 벽 앞(x > 20)은 차도
  const road = { key: 1, at: mx => (mx - MERC_ORIGIN.x) / MU > 20 };
  const [x1] = at(18, 0, road);
  assert.ok(x1 <= 20, `차도 쪽으로 나가지 않는다 (${x1.toFixed(1)})`);
  // 같은 자리라도 도로망 판이 바뀌면(기억 칸 열쇠) 새로 셈
  const [x2] = at(18, 0, { key: 2, at: () => false });
  assert.ok(Math.abs(x2 - x0) < .01, '판이 바뀌면 다시 셈');
});
