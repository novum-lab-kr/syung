// city-build: 국토부 건물 용도(use 칸) · 층수(floors) — 묶음 나누기, 기본 지도 색 식, 도시 엔진(종류 · 색 · 창 줄 · 간판),
// 그리고 use 칸이 없는 타일(지금 운영 타일 · OpenFreeMap)과 테마 모드는 옛 규칙 그대로(web/map/building_use.mts · web/city/mesh.mts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useGroup, useColorExpr, APT_MIN_FLOORS, OFFICE_MIN_FLOORS } from '../web/map/building_use.mts';
import { TileBuilder, resolvePack, STRIDE } from '../web/city/mesh.mts';
import { SEOUL_CITY_STYLE } from '../web/modes/basic/city.mts';
import { createModeRegistry } from '../web/modes/index.mts';

test('용도 묶음: 대분류 코드 앞 두 자리 · 공동주택은 층수로 아파트 / 빌라 · 모르는 코드와 빈 칸은 null', () => {
  assert.equal(useGroup('01000', 2), 'house');
  assert.equal(useGroup('02000', APT_MIN_FLOORS), 'apt');
  assert.equal(useGroup('02000', APT_MIN_FLOORS - 1), 'villa');
  assert.equal(useGroup('02000', undefined), 'villa', '층수가 없으면 빌라');
  assert.equal(useGroup('04000', 3), 'shop');
  assert.equal(useGroup('Z3000', 3), 'shop');
  assert.equal(useGroup('10000', 3), 'public');
  assert.equal(useGroup('17000', 1), 'factory');
  for (const odd of ['JY', 'b0000', '000', '30000', '', ' ', undefined, null, 1000]) assert.equal(useGroup(odd, 3), null, String(odd));
});

// MapLibre 식을 작게 풀어 보기(이 파일이 쓰는 연산만)
const evalExpr = (expr, props) => {
  const ev = e => {
    if (!Array.isArray(e)) return e;
    const [op, ...a] = e;
    switch (op) {
      case 'get': return props[a[0]] ?? null;
      case 'coalesce': for (const x of a) { const v = ev(x); if (v != null) return v } return null;
      case 'slice': return String(ev(a[0])).slice(a[1], a[2]);
      case 'literal': return a[0];
      case '==': return ev(a[0]) === ev(a[1]);
      case '>=': return ev(a[0]) >= ev(a[1]);
      case '%': return ev(a[0]) % ev(a[1]);
      case 'in': return ev(a[1]).includes(ev(a[0]));
      case 'case': for (let i = 0; i + 1 < a.length; i += 2) if (ev(a[i])) return ev(a[i + 1]); return ev(a[a.length - 1]);
      case 'match': { const v = ev(a[0]); for (let i = 1; i + 1 < a.length; i += 2) if (a[i] === v) return ev(a[i + 1]); return ev(a[a.length - 1]) }
      default: throw new Error('모르는 연산 ' + op);
    }
  };
  return ev(expr);
};

test('기본 지도 색 식: 용도 칸이 없거나 모르는 코드면 원래 색, 높은 상가 · 업무는 사무실 색', () => {
  const colors = { groups: { apt: ['#aaaaaa'], villa: ['#bbbbbb'], house: ['#cccccc', '#dddddd'], shop: ['#eeeeee'], public: ['#111111'] }, office: '#222222' };
  const expr = useColorExpr(colors, '#999999');
  assert.equal(evalExpr(expr, {}), '#999999', 'use 칸 없음(지금 운영 타일 · OpenFreeMap)');
  assert.equal(evalExpr(expr, { use: 'JY', floors: 3 }), '#999999');
  assert.equal(evalExpr(expr, { use: '17000', floors: 1 }), '#999999', '공장은 색이 없어 원래 색');
  assert.equal(evalExpr(expr, { use: '02000', floors: 15 }), '#aaaaaa');
  assert.equal(evalExpr(expr, { use: '02000' }), '#bbbbbb');
  assert.equal(evalExpr(expr, { use: '01000', floors: 1 }), '#dddddd', '변주는 층수로');
  assert.equal(evalExpr(expr, { use: '04000', floors: OFFICE_MIN_FLOORS }), '#222222');
  assert.equal(evalExpr(expr, { use: '04000', floors: 2 }), '#eeeeee');
});

// 합성 타일 한 장(city_mesh.test.mjs 와 같은 자리)
const Z = 14, TX = 13975, TY = 6346, E = 4096, N = 2 ** Z;
const UPM = E * N / (40075016.685578488 * Math.cos(37.54 * Math.PI / 180));
const square = (cx, cy, half) => [{ x: cx - half, y: cy - half }, { x: cx + half, y: cy - half }, { x: cx + half, y: cy + half }, { x: cx - half, y: cy + half }, { x: cx - half, y: cy - half }];
const layer = feats => ({ length: feats.length, extent: E, feature: i => ({ id: feats[i].id, properties: feats[i].props, loadGeometry: () => feats[i].rings }) });
const build = (P, feats, landuse = null) => { const tb = new TileBuilder({ z: Z, x: TX, y: TY, extent: E, buildings: layer(feats), landuse }, P, {}); while (!tb.step(1e9)); return tb };
// 건물 벽(kind 0) 꼭짓점의 a_misc 네 바이트 하나
const wallMisc = tb => { const m = tb.result(), u8 = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength); for (let v = 0; v < m.verts.byteLength / STRIDE; v++) if (u8[v * STRIDE + 15] === 0) return [...u8.slice(v * STRIDE + 28, v * STRIDE + 32)]; return null };
const P = resolvePack(SEOUL_CITY_STYLE);

test('도시 엔진: use 칸 없는 타일은 옛 규칙(종류 · 재질 · 간판), 층수만 있으면 창 줄 = 층수', () => {
  const old = build(P, [{ props: { height: 12, floors: 4 }, rings: [square(2000, 2000, 10 * UPM)] }]);
  assert.equal(old.hasUse, false);
  assert.equal(old.items[0].use, null);
  const misc = wallMisc(old);
  assert.ok(P.materials[misc[0]].family.startsWith('use-') === false, '용도 재질 아님');
  assert.equal(misc[1], 4, '층수 4');
  assert.ok(misc[3] >= 128, '층수 있음 비트');
  assert.equal(((misc[3] & 127) * 256 + misc[2]) / 10, 12, '높이는 그대로');
  const noFloors = wallMisc(build(P, [{ props: { render_height: 12 }, rings: [square(2000, 2000, 10 * UPM)] }]));
  assert.equal(noFloors[1], 0); assert.ok(noFloors[3] < 128, '층수 없으면 옛 창 줄 규칙');
});

test('도시 엔진: use 칸이 있으면 묶음 재질 · 종류, 간판은 상가 · 업무에만', () => {
  const villa = build(P, [{ props: { height: 12, floors: 4, use: '02000' }, rings: [square(2000, 2000, 10 * UPM)] }]);
  assert.equal(villa.hasUse, true); assert.equal(villa.items[0].use, 'villa');
  assert.equal(P.materials[wallMisc(villa)[0]].family, 'use-villa');
  const office = build(P, [{ props: { height: 40, floors: 12, use: '14000' }, rings: [square(2000, 2000, 15 * UPM)] }]);
  assert.ok(!P.materials[wallMisc(office)[0]].family.startsWith('use-'), '높은 업무는 사무실 재질 그대로');
  // 간판: 같은 상가 땅 위 낮은 건물 여러 채 — 용도 칸이 있는 타일에서 빌라엔 없고 상가엔 있다
  const shops = n => Array.from({ length: n }, (_, i) => ({ props: { height: 10, floors: 3, use: '04000' }, rings: [square(400 + i * 120, 2000, 12 * UPM)] }));
  const villas = n => Array.from({ length: n }, (_, i) => ({ props: { height: 10, floors: 3, use: '02000' }, rings: [square(400 + i * 120, 2600, 12 * UPM)] }));
  const signs = tb => { const m = tb.result(), u8 = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength); let n = 0; for (let v = 0; v < m.verts.byteLength / STRIDE; v++) if (u8[v * STRIDE + 15] === 7) n++; return n };
  const shopSigns = signs(build(P, shops(20))), villaSigns = signs(build(P, villas(20)));
  assert.ok(shopSigns > 0, '상가에는 간판');
  assert.equal(villaSigns, 0, '빌라에는 간판 없음');
  assert.ok(signs(build(P, villas(20).map(f => ({ ...f, props: { height: 10, floors: 3 } })))) > 0, 'use 칸 없는 타일은 옛 규칙 — 같은 건물에 간판');
});

test('도시 엔진: 병원 땅 불빛 비율과 국토부 층수를 둘 다 싣는다', () => {
  const T = P.types.find(t => t.litByLanduse), [landuseKey] = Object.keys(T.litByLanduse);
  assert.equal(P.litLand, Math.round(T.litByLanduse[landuseKey] * 255));
  const landuse = { length: 1, extent: E, feature: () => ({ properties: { class: landuseKey }, loadGeometry: () => [square(2000, 2000, 1500)] }) };
  const tb = build(P, [{ props: { height: 30, floors: 8 }, rings: [square(2000, 2000, 15 * UPM)] }], landuse), misc = wallMisc(tb);
  assert.equal(tb.items[0].landuse, landuseKey);
  assert.equal(misc[1], 8, '층수 8');
  assert.ok(misc[3] >= 128, '층수 있음 비트');
  assert.ok((misc[3] & 64) !== 0, '땅 불빛 비율 비트');
  assert.equal(((misc[3] & 63) * 256 + misc[2]) / 10, 30, '높이 14비트');
  const noFloors = wallMisc(build(P, [{ props: { height: 30 }, rings: [square(2000, 2000, 15 * UPM)] }], landuse));
  assert.equal(noFloors[1], P.litLand, '층수가 없으면 불빛 비율은 a_misc.y 그대로'); assert.ok(noFloors[3] < 128);
});

test('도시 엔진: 상가 · 업무가 사무실 꼴인지는 층수가 있으면 층수로(기본 지도 색 식과 같은 기준)', () => {
  const fam = (props) => P.materials[wallMisc(build(P, [{ props, rings: [square(2000, 2000, 15 * UPM)] }]))[0]].family;
  assert.ok(!fam({ height: 22, floors: OFFICE_MIN_FLOORS, use: '14000' }).startsWith('use-'), '7층 22 m 업무 = 사무실 재질');
  assert.ok(fam({ height: 30, floors: OFFICE_MIN_FLOORS - 1, use: '14000' }).startsWith('use-'), '6층 30 m = 낮은 상가 재질');
  assert.ok(!fam({ height: 30, use: '14000' }).startsWith('use-'), '층수가 없으면 높이로 어림(30 m = 사무실)');
});

test('테마 모드(조선 · 스타 · 레트로 · 나라)는 용도 모습 · 1층 문이 꺼지고, 모든 모드 팩이 셰이더 칸 안에 든다', async () => {
  const src = readFileSync(new URL('../web/city/buildings.mts', import.meta.url), 'utf8');
  const [, MAT, ROOF] = src.match(/export const MAT_SLOTS = (\d+), ROOF_SLOTS = (\d+);/).map(Number);
  const mods = await Promise.all(['basic', 'simcity', 'joseon', 'coaster', 'retro'].map(n => import(`../web/modes/${n}/index.mts`).then(m => m.default)));
  const more = await Promise.all(['starcraft', 'nations'].map(n => import(`../web/modes/${n}/index.mts`)));
  for (const m of more) for (const v of Object.values(m)) for (const d of [v].flat()) if (d && typeof d === 'object' && typeof d.id === 'string' && d.settings) mods.push(d);
  const defs = [...new Map(mods.map(d => [d.id, d])).values()], R = createModeRegistry(defs);
  const themed = defs.map(d => d.id).filter(id => !['basic', 'simcity', 'coaster'].includes(id));
  assert.ok(themed.length >= 9, themed.join(','));
  for (const { id } of defs) {
    const pack = R.settings(id).city.pack; if (!pack) continue;
    const RP = resolvePack(pack);
    assert.ok(RP.materials.length <= MAT, `${id} 재질 ${RP.materials.length} ≤ ${MAT}`);
    assert.ok(RP.roofs.length <= ROOF, `${id} 지붕 ${RP.roofs.length} ≤ ${ROOF}`);
    const plain = themed.includes(id);
    assert.equal(RP.useLook, !plain, `${id} 용도 모습`); assert.equal(RP.doors, !plain, `${id} 1층 문`);
  }
  // 테마 모드: use 칸이 있어도 옛 규칙(용도 null · 간판 옛 규칙)
  const retro = resolvePack(R.settings('retro').city.pack);   // (조선은 한옥 부품이 필요해 레트로로)
  const tb = build(retro, [{ props: { height: 12, floors: 4, use: '02000' }, rings: [square(2000, 2000, 10 * UPM)] }]);
  assert.equal(tb.hasUse, false); assert.equal(tb.items[0].use, null);
});
