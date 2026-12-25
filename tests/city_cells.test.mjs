// 작은 칸(web/city/mesh.mts Cell): 화면 밖을 건너뛰려고 칸 안의 삼각형 · 기록을 자리 차례로 모은 것 — 빠지거나 겹치지 않고, 상자가 제 것을 다 감싸야 그림이 그대로다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TileBuilder, resolvePack, MODEL_STRIDE } from '../web/city/mesh.mts';
import { XR_GH, XR_GW, sameBytes, xrayCells, xrayFeather } from '../web/city/buildings.mts';
import { SEOUL_CITY_STYLE } from '../web/modes/basic/city.mts';
import { raceTemplates } from '../web/modes/starcraft/race_buildings.mts';
import { BUILDING_MODELS } from '../web/modes/starcraft/building_models.mts';
import { NATION_MODELS } from '../web/modes/nations/models.mts';
import '../web/modes/nations/parts.mts';

const Z = 14, E = 4096;
const square = (cx, cy, half) => [{ x: cx - half, y: cy - half }, { x: cx + half, y: cy - half }, { x: cx + half, y: cy + half }, { x: cx - half, y: cy + half }, { x: cx - half, y: cy - half }];
const feats = []; for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) feats.push({ id: 100 + i * 24 + j, props: { render_height: 6 + (i * 7 + j * 13) % 60 }, rings: [square(100 + i * 160, 100 + j * 160, 30 + (i + j) % 20)] });
const layer = { length: feats.length, extent: E, feature: i => ({ id: feats[i].id, properties: feats[i].props, loadGeometry: () => feats[i].rings }) };
const build = race => { const tb = new TileBuilder({ z: Z, x: 13975, y: 6346, extent: E, buildings: layer, landuse: null }, resolvePack(race ? { ...SEOUL_CITY_STYLE, race } : SEOUL_CITY_STYLE), {}); while (!tb.step(1e9)); return [tb, tb.result()] };
const within = (c, x, y, z) => x >= c.x0 && x <= c.x1 && y >= c.y0 && y <= c.y1 && z <= c.zmax;

test('작은 칸: 삼각형이 원래와 같은 것 그대로 한 번씩, 칸은 구간을 빈틈없이 덮고 상자가 꼭짓점을 감싼다', () => {
  const [tb, r] = build(null), pos = new Float32Array(r.verts.buffer, r.verts.byteOffset, r.verts.byteLength / 4), kept = tb.chunks.filter(c => c.n);
  const keys = list => { const out = []; for (let i = 0; i < list.length; i += 3) out.push(`${list[i]},${list[i + 1]},${list[i + 2]}`); return out.sort() };
  assert.equal(r.chunks.length, kept.length); let split = 0;
  r.chunks.forEach((c, n) => {
    for (const [list, a, b] of [[kept[n].lo, c.i0, c.iLo], [kept[n].walls, c.iLo, c.iW], [kept[n].hi, c.iW, c.i1]]) assert.deepEqual(keys(r.idx.subarray(a, b)), keys(list));
    let at = c.i0; for (const cell of c.cells) { assert.equal(cell.a, at); at = cell.b; for (let i = cell.a; i < cell.b; i++) { const f = r.idx[i] * 8; assert.ok(within(cell, pos[f], pos[f + 1], pos[f + 2])) } }
    assert.equal(at, c.i1); if (c.cells.length > 3) split++;
    for (const edge of [c.iLo, c.iW]) assert.ok(!c.cells.some(cell => cell.a < edge && cell.b > edge), '가까이 · 멀리 구간을 넘는 칸');
  });
  assert.ok(split > 0, '나뉜 칸이 하나도 없다');
});

test('작은 칸: 종족 모형 기록도 묶음마다 한 번씩, 칸 상자가 모형(꼭대기까지)을 감싼다', () => {
  const race = { kind: 'terran', pad: { look: 'accent', slot: 0 } }, [, r] = build(race), T = raceTemplates(race), m = r.models, f = new Float32Array(m.data.buffer, m.data.byteOffset);
  assert.ok(m.data.byteLength / MODEL_STRIDE > 100);
  m.groups.forEach(([t, first, count], n) => {
    let at = first; const part = m.parts[n];
    for (let k = 0; k < part.length; k += 3) {
      assert.equal(part[k + 1], at); at += part[k + 2]; const c = m.cells[part[k]];
      for (let i = part[k + 1]; i < at; i++) { const o = i * MODEL_STRIDE / 4, reach = Math.hypot(f[o + 5], f[o + 6]) * r.mpu; for (const s of [-1, 1]) assert.ok(within(c, f[o] + s * reach, f[o + 1] + s * reach, f[o + 2] + T.tops[t] * f[o + 7])) }
    }
    assert.equal(at, first + count);
  });
});

test('모형 템플릿은 제 칸(±1)에서 MODEL_REACH(1.5) 넘게 나가지 않는다 — 넘으면 화면 가장자리에서 건물이 사라진다', () => {
  for (const kind of [...Object.keys(BUILDING_MODELS), ...Object.keys(NATION_MODELS)]) for (const lod of [undefined, 'low']) {
    const { verts } = raceTemplates({ kind, lod, pad: { look: 'accent', slot: 0 } });
    for (let i = 0; i < verts.length; i += 8) assert.ok(Math.abs(verts[i]) <= 1.5 && Math.abs(verts[i + 1]) <= 1.5, `${kind} ${lod} ${verts[i]} ${verts[i + 1]}`);
  }
});

test('x-ray 유리: 거르는 상자의 여유가 셰이더의 흐림 폭과 같다(화면 배율까지)', () => {
  // 셰이더: u_xv = (너비, 높이, 흐림 px) → fe = u_xv.z * 2 / u_xv.xy
  for (const [w, h, css] of [[390, 844, 390], [1170, 2532, 390], [2880, 1800, 1440], [1000, 700, 0]]) {
    const [fx, fy, px] = xrayFeather(24, w, h, css); assert.equal(px, 24 * w / (css || w)); assert.equal(fx, px * 2 / w); assert.equal(fy, px * 2 / h);
  }
});

test('x-ray 칸: 상자가 흐림 폭까지 닿는 점의 칸에는 그 번호가 꼭 있다 · 닿지 않는 상자는 넣지 않는다', () => {
  let seed = 7; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const [w, h] = [1170, 2532], [fx, fy] = xrayFeather(24, w, h, 390), cells = new Uint8Array(XR_GW * XR_GH * 48).fill(9);
  const boxes = Float32Array.from(Array.from({ length: 48 }, () => { const x = rand() * 2.6 - 1.3, y = rand() * 2.6 - 1.3; return [x, y, x + rand() * .5, y + rand() * .5] }).flat());
  const layers = xrayCells(boxes, 48, [fx, fy], w, h, cells);
  const listed = (x, y) => { const c = Math.floor(y / h * XR_GH) * XR_GW + Math.floor(x / w * XR_GW), out = []; for (let k = 0; k < 48; k++) { const v = cells[k * XR_GW * XR_GH + c]; if (!v) break; out.push(v - 1) } return out };
  let hits = 0, spare = 0;
  for (let y = .5; y < h; y += 13) for (let x = .5; x < w; x += 11) {
    const px = x / w * 2 - 1, py = y / h * 2 - 1, list = listed(x, y); spare += list.length;
    assert.equal(new Set(list).size, list.length); assert.ok(list.length <= layers);
    for (let i = 0; i < 48; i++) { const [a, b, c, d] = boxes.subarray(i * 4, i * 4 + 4); if (px > a - fx && px < c + fx && py > b - fy && py < d + fy) { hits++; assert.ok(list.includes(i), `${x} ${y} ${i}`) } }
  }
  assert.ok(hits > 0 && spare < hits * 1.6, `${hits} ${spare}`);
  assert.equal(xrayCells(boxes, 0, [fx, fy], w, h, cells), 0); assert.ok(cells.every(v => v === 0));
});

test('x-ray 칸 비교: 한 칸이라도 다르면 다르다(같을 때만 텍스처를 안 올린다)', () => {
  const one = new Uint8Array(XR_GW * XR_GH * 48).fill(3), two = one.slice();
  assert.ok(sameBytes(one, two));
  for (const at of [0, 1, 2, 3, one.length - 1]) { two[at] = 4; assert.ok(!sameBytes(one, two), String(at)); two[at] = 3 }
});
