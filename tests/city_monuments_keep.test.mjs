import test from 'node:test';
import assert from 'node:assert/strict';
import { MONUMENT_HIDES, monumentHides, withMonumentHides, BC_AT, MD_AT, JG_AT, SD_AT, HIN_AT, WG_AT, BC_ORIGIN, MD_ORIGIN, JG_ORIGIN, SD_ORIGIN, WG_ORIGIN, bcRing } from '../web/city/monuments_data.mts';
import { MONUMENT_KEEP, BC_NOT_HANOK } from '../web/city/monuments_keep_data.mts';
import { pointInRing, edgeDistance } from '../web/city/geom.mts';
import { toM } from '../web/city/life.mts';
import { TileBuilder } from '../web/city/mesh.mts';
import { BC_BUILDINGS } from '../web/city/monuments_bukchon_data.mts';
import { JG_BUILDINGS } from '../web/city/monuments_jogyesa_data.mts';
import { MD_BUILDINGS } from '../web/city/monuments_myeongdong_data.mts';
import { SD_BUILDINGS } from '../web/city/monuments_seodaemun_data.mts';
import { WG_BUILDINGS } from '../web/city/monuments_wongaksa_data.mts';
import { buildMonument as bukchon } from '../web/city/monuments_bukchon.mts';
import { buildMonument as myeongdong } from '../web/city/monuments_myeongdong.mts';
import { buildMonument as jogyesa } from '../web/city/monuments_jogyesa.mts';
import { buildMonument as seodaemun } from '../web/city/monuments_seodaemun.mts';
import { buildMonument as wongaksa } from '../web/city/monuments_wongaksa.mts';
import { neutralBuilding } from '../web/city/monument_modern.mts';
import { MeshWriter, K } from '../web/city/monument_parts.mts';

const ZONES = { bukchon: BC_AT, myeongdong: MD_AT, jogyesa: JG_AT, seodaemun: SD_AT, heonin: HIN_AT };

// (둘레 안인지는 건물 가운데로 정한다 — 둘레에 걸친 건물은 안쪽 점이 조금 밖일 수 있다)
test('되살릴 건물의 점은 거의 모두 그 구역 숨김 둘레 안에 있고, 다른 구역에는 붙지 않아요', () => {
  const hides = monumentHides(MONUMENT_KEEP), kept = hides.filter(hide => hide.keep);
  assert.equal(hides.length, MONUMENT_HIDES.length);
  assert.ok(MONUMENT_HIDES.every(hide => !hide.keep));   // 원본은 그대로
  for (const [zone, at] of Object.entries(ZONES)) {
    const own = kept.filter(hide => hide.lngLat === at), points = own[0].keep;
    assert.equal(points.length * 2, MONUMENT_KEEP[zone].points.length, zone);
    const outside = points.filter(([lng, lat]) => !own.some(hide => pointInRing(lng, lat, hide.area.flat())));
    assert.ok(outside.length <= points.length * .05, `${zone} 둘레 밖 점 ${outside.length}`);
  }
  assert.ok(kept.every(hide => Object.values(ZONES).includes(hide.lngLat)));
});

test('되살릴 점이 한옥 윤곽에 드는 것은 드물어요(한옥과 겹치는 도시 건물은 생성 도구가 숨기는 쪽으로 가른다)', () => {
  const { points } = MONUMENT_KEEP.bukchon, homes = BC_BUILDINGS.filter(each => each.name === '한옥' && !BC_NOT_HANOK.includes(each.id));
  let inside = 0;
  for (let i = 0; i < points.length; i += 2) if (homes.some(home => pointInRing(points[i], points[i + 1], home.p))) inside++;
  assert.ok(inside <= 4, `한옥 안 점 ${inside}`);   // 지금 4개(한옥 가장자리에 걸친 점) — 늘면 생성 자료가 나빠진 것
});

test('중립 상자는 남길 목록(frames)만큼만 짓고, 한옥은 상자로 짓지 않아요', () => {
  const homes = new Set(BC_BUILDINGS.filter(each => each.name === '한옥').map(each => each.id));
  assert.ok(MONUMENT_KEEP.bukchon.frames.length > 0 && MONUMENT_KEEP.bukchon.frames.every(id => !homes.has(id) && BC_BUILDINGS.some(each => each.id === id)));
  assert.ok(bukchon('bc-frames').length > 0);
});

// 건물 윤곽 안에 든 되살릴 점 수
const pointsIn = (zone, { p }) => { const { points } = MONUMENT_KEEP[zone]; let count = 0; for (let i = 0; i < points.length; i += 2) if (pointInRing(points[i], points[i + 1], p)) count++; return count };
const PLACES = [[BC_AT, BC_ORIGIN], [MD_AT, MD_ORIGIN], [JG_AT, JG_ORIGIN], [SD_AT, SD_ORIGIN], [WG_AT, WG_ORIGIN]].map(([at, origin]) => ({ at, origin }));   // 아래 groups 와 같은 차례
// 메시에서 그 재질의 삼각형 가운데 점(구역 기준점 기준 m)
const centersOf = (mesh, kind) => { const out = []; for (let i = 0; i < mesh.length; i += 24) if (mesh[i + 6] === kind) out.push([(mesh[i] + mesh[i + 8] + mesh[i + 16]) / 3, (mesh[i + 1] + mesh[i + 9] + mesh[i + 17]) / 3]); return out };
test('중립 건물은 쉼터 · 자동발권기만 빼고 모두 창이 있고, 지붕은 모두 평지붕 재질이에요', () => {
  const framesOf = (buildings, zone) => buildings.filter(each => MONUMENT_KEEP[zone].frames.includes(each.id));
  const parks = WG_BUILDINGS.filter(each => ['', '탑골공원 관리실'].includes(each.name));
  const groups = [[bukchon('bc-frames'), framesOf(BC_BUILDINGS, 'bukchon')], [myeongdong('md-frames'), framesOf(MD_BUILDINGS, 'myeongdong')], [jogyesa('jg-frames'), framesOf(JG_BUILDINGS, 'jogyesa')], [seodaemun('sd-frames'), framesOf(SD_BUILDINGS, 'seodaemun')], [wongaksa('wg-frames'), parks]];
  for (const [mesh, buildings] of groups) {
    const roofs = centersOf(mesh, K.flatRoof), corners = buildings.reduce((sum, each) => sum + each.p.length / 2, 0);
    assert.ok(roofs.length >= buildings.length * 2 && roofs.length <= corners, `지붕 ${roofs.length}`);
    assert.equal(centersOf(mesh, K.stone).length, 0, '옛 무늬 없는 지붕');
  }
  // 건물마다: 윤곽 둘레(창은 벽에서 0.08 m 앞) 0.3 m 안에 창 유리가 있나 — 구역 기준점 기준 m 로 옮겨 본다
  const bare = [];
  for (const [[mesh, buildings], { at, origin }] of groups.map((group, i) => [group, PLACES[i]])) {
    const panes = centersOf(mesh, K.pane), [ox, oy] = toM(at[0], at[1]);
    for (const each of buildings) {
      const ring = Array.from({ length: each.p.length / 2 }, (_, i) => { const [x, y] = toM(origin[0] + each.p[i * 2] / 1e6, origin[1] + each.p[i * 2 + 1] / 1e6); return [x - ox, oy - y] }).flat();
      if (!panes.some(([x, y]) => edgeDistance(x, y, [ring]) < .3)) bare.push(each.name);
    }
  }
  // 창 없는 상자는 쉼터 · 자동발권기만 될 수 있다 — 상자로 남지 않았으면 그 자리에 되살릴 도시 건물이 있다
  for (const name of ['쉼터', '자동발권기']) {
    const each = SD_BUILDINGS.find(building => building.name === name), boxed = MONUMENT_KEEP.seodaemun.frames.includes(each.id);
    assert.equal(bare.includes(name), boxed, name);
    assert.equal(pointsIn('seodaemun', each) > 0, !boxed, `${name} 되살릴 점`);
  }
  assert.deepEqual(bare.filter(name => !['쉼터', '자동발권기'].includes(name)), []);
});

test('낮은 건물 · 변이 모두 짧은 건물에도 창이 있고, 옥탑은 높고 넓은 건물에만 있어요', () => {
  const box = (size, height, opts) => { const w = new MeshWriter(); neutralBuilding(w, [[0, 0], [size, 0], [size, size], [0, size]], height, opts); return w.data };
  assert.ok(centersOf(box(6, 4.3), K.pane).length > 0);
  assert.ok(centersOf(box(2.5, 8), K.pane).length > 0);
  assert.equal(centersOf(box(6, 4.5, { windows: false }), K.pane).length, 0);
  assert.equal(centersOf(box(20, 8), K.ridge).length, 0);
  assert.ok(centersOf(box(20, 20), K.ridge).length > 0);
});

// (2026-12-28 건물 자료부터 타일이 현대엔지니어링 35 m · 조계사 옆 건물 15 m 를 안다 — 상자 대신 도시 건물이 제 높이로 선다)
test('타일이 높이를 몰라 낮아질 건물은 상자로 남아 되살릴 점이 없고, 타일이 높이를 아는 건물은 도시 건물로 서요', () => {
  for (const [zone, buildings, id, boxed] of [['bukchon', BC_BUILDINGS, 170199437, false], ['jogyesa', JG_BUILDINGS, 446665397, false], ['jogyesa', JG_BUILDINGS, 471351367, true]]) {
    assert.equal(MONUMENT_KEEP[zone].frames.includes(id), boxed, `${id} 상자`);
    assert.equal(pointsIn(zone, buildings.find(each => each.id === id)) > 0, !boxed, `${id} 안 점`);
  }
});

test('한옥이 아닌 것으로 확인된 집은 한옥 틀에서 빠지고, 그 자리에 되살릴 건물이 있어요', async () => {
  const { default: found } = await import('../tools/monument_keep/not_hanok.json', { with: { type: 'json' } });
  const homes = BC_BUILDINGS.filter(each => each.name === '한옥'), ids = new Set(homes.map(each => each.id));
  assert.ok(BC_NOT_HANOK.length > 0 && BC_NOT_HANOK.every(id => ids.has(id) && found.some(row => row.id === id)));
  assert.ok(found.every(row => row.structure && !row.structure.includes('목구조') && (row.home >= .5 || row.land >= .5 || found.some(other => other.uid === row.uid && other !== row))));
  assert.ok(BC_NOT_HANOK.every(id => !MONUMENT_KEEP.bukchon.frames.includes(id)));
  const each = bukchon('bc-halls').length / (homes.length - BC_NOT_HANOK.length);
  assert.ok(Number.isInteger(each), '한옥마다 같은 꼭짓점 수');
});

// 엔진 판정: 구역 가운데 타일에 네모 건물을 놓고 숨김 여부를 본다
test('엔진은 둘레 안 건물을 숨기되, 남길 점이 든 건물은 두고 중정(구멍)에 든 점은 치지 않아요', () => {
  const z = 14, count = 2 ** z, [lng, lat] = BC_AT;
  const tx = (lng + 180) / 360 * count, ty = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * count;
  const extent = 4096, x = Math.floor(tx), y = Math.floor(ty), cx = (tx - x) * extent, cy = (ty - y) * extent;
  const square = (px, py, half) => [px - half, py - half, px + half, py - half, px + half, py + half, px - half, py + half];
  const builder = keep => Object.assign(Object.create(TileBuilder.prototype), { marks: [{ x: cx, y: cy, r: 1000, minH: 0, area: square(cx, cy, 500), keep }] });
  assert.equal(builder(undefined).landmarkPart([square(cx, cy, 20)], 10), true);
  assert.equal(builder([[cx, cy]]).landmarkPart([square(cx, cy, 20)], 10), false);
  assert.equal(builder([[cx + 100, cy]]).landmarkPart([square(cx, cy, 20)], 10), true);
  assert.equal(builder([[cx, cy]]).landmarkPart([square(cx, cy, 20), square(cx, cy, 8)], 10), true);
  assert.equal(builder([[cx + 14, cy]]).landmarkPart([square(cx, cy, 20), square(cx, cy, 8)], 10), false);
  assert.ok(bcRing().length > 3);
});

test('기념물 자리 비우기를 덧붙인 팩은 같은 팩이면 한 번만 만들어요', () => {
  const pack = {};
  assert.equal(withMonumentHides(pack, MONUMENT_KEEP), withMonumentHides(pack, MONUMENT_KEEP));
});
