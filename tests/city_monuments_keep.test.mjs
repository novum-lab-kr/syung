import test from 'node:test';
import assert from 'node:assert/strict';
import { MONUMENT_HIDES, monumentHides, withMonumentHides, BC_AT, MD_AT, JG_AT, SD_AT, HIN_AT, bcRing } from '../web/city/monuments_data.mts';
import { MONUMENT_KEEP, BC_NOT_HANOK } from '../web/city/monuments_keep_data.mts';
import { pointInRing } from '../web/city/geom.mts';
import { TileBuilder } from '../web/city/mesh.mts';
import { BC_BUILDINGS } from '../web/city/monuments_bukchon_data.mts';
import { JG_BUILDINGS } from '../web/city/monuments_jogyesa_data.mts';
import { buildMonument as bukchon } from '../web/city/monuments_bukchon.mts';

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

test('타일이 높이를 몰라 낮아질 건물은 상자로 남고, 그 자리에 되살릴 점이 없어요', () => {
  for (const [zone, buildings, id] of [['bukchon', BC_BUILDINGS, 170199437], ['jogyesa', JG_BUILDINGS, 446665397], ['jogyesa', JG_BUILDINGS, 471351367]]) {
    const { points, frames } = MONUMENT_KEEP[zone], box = buildings.find(each => each.id === id);
    assert.ok(frames.includes(id), `${id} 상자`);
    for (let i = 0; i < points.length; i += 2) assert.ok(!pointInRing(points[i], points[i + 1], box.p), `${id} 안 점`);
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
