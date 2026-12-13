// city-build: 국토부 건물 용도(use 칸) · 층수(floors) — 묶음 나누기, 도시 엔진(창 줄 · 간판 상가만 · 색은 용도와 무관),
// 그리고 use 칸이 없는 타일(OpenFreeMap)과 테마 모드는 옛 규칙 그대로(web/map/building_use.mts · web/city/mesh.mts)
// (용도별 건물 색 · 종류는 2026-12-13 되돌림 — 사용자 「건물 색상은 되돌리는게 좋을듯」)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useGroup, APT_MIN_FLOORS, publicSignName, villaName } from '../web/map/building_use.mts';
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
  assert.equal(misc[1], 4, '층수 4');
  assert.ok(misc[3] >= 128, '층수 있음 비트');
  assert.equal(((misc[3] & 127) * 256 + misc[2]) / 10, 12, '높이는 그대로');
  const noFloors = wallMisc(build(P, [{ props: { render_height: 12 }, rings: [square(2000, 2000, 10 * UPM)] }]));
  assert.equal(noFloors[1], 0); assert.ok(noFloors[3] < 128, '층수 없으면 옛 창 줄 규칙');
});

test('도시 엔진: 건물 종류 · 재질 · 지붕은 #337 전처럼 모양 · 높이로만(용도로 종류를 바꾸지 않음 — 2026-12-13 의도된 되돌림), 간판만 상가 · 업무에만', () => {
  const villa = build(P, [{ props: { height: 12, floors: 4, use: '02000' }, rings: [square(2000, 2000, 10 * UPM)] }]);
  assert.equal(villa.hasUse, true); assert.equal(villa.items[0].use, 'villa');
  assert.ok(P.materials.every(m => !m.family.startsWith('use-')), '용도 묶음 재질 칸 없음');
  // 같은 자리 · 같은 높이 건물은 용도가 무엇이든(없어도) 같은 종류 · 재질 · 지붕 — #337 전 모습. 사용자 결정 「#337 전 색으로 되돌리기」:
  // 용도로 종류(빌라 → house · 교육 → civic)만 정하고 종류 색을 쓰는 조합은 #337 전에도 #337 에도 없어 색이 달라지므로 넣지 않는다
  for (const [props, half] of [[{ height: 12, floors: 4 }, 10], [{ height: 40, floors: 12 }, 15], [{ height: 8, floors: 2 }, 6]]) {
    const plain = wallMisc(build(P, [{ props, rings: [square(2000, 2000, half * UPM)] }]))[0];
    for (const use of ['01000', '02000', '04000', '14000', '10000', '17000']) assert.equal(wallMisc(build(P, [{ props: { ...props, use }, rings: [square(2000, 2000, half * UPM)] }]))[0], plain, `${use} ${props.height} m 재질`);
  }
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

test('테마 모드(조선 · 스타 · 레트로 · 나라)는 용도(간판 상가만) · 1층 문이 꺼지고, 모든 모드 팩이 셰이더 칸 안에 든다', async () => {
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
    assert.equal(RP.useLook, !plain, `${id} 용도(간판 상가만)`); assert.equal(RP.doors, !plain, `${id} 1층 문`);
  }
  // 테마 모드: use 칸이 있어도 옛 규칙(용도 null · 간판 옛 규칙)
  const retro = resolvePack(R.settings('retro').city.pack);   // (조선은 한옥 부품이 필요해 레트로로)
  const tb = build(retro, [{ props: { height: 12, floors: 4, use: '02000' }, rings: [square(2000, 2000, 10 * UPM)] }]);
  assert.equal(tb.hasUse, false); assert.equal(tb.items[0].use, null);
});

// 간판을 이름으로 가르기(2026-12-13): 공공 시설은 제 이름 간판, 빌라 이름이면 간판 없음 — 운영 국토부 타일의 실제 이름들
test('publicSignName: 공공 시설 이름을 간판 글자로 줄인다', () => {
  assert.equal(publicSignName('서울중랑경찰서(먹골파출소)'), '먹골파출소', '괄호 안이 시설 이름이면 그것');
  assert.equal(publicSignName('서울동대문경찰서 이문지구대 청사(본관)'), '이문지구대', '청사 · (본관) 은 떼고 마지막 시설 낱말');
  assert.equal(publicSignName('당곡 1 어린이집'), '당곡 1 어린이집', '앞이 한 글자면 하나 더 붙인다');
  assert.equal(publicSignName('행운동 구립어린이집'), '행운동 구립어린이집', '구립어린이집 뿐이면 동 이름을 붙인다');
  assert.equal(publicSignName('중화1동 자치회관 별관'), '중화1동 자치회관');
  assert.equal(publicSignName('서울관악우체국'), '서울관악우체국');
  assert.equal(publicSignName('신림119안전센터'), '신림119안전센터');
  assert.equal(publicSignName('나이스빌'), null);
  assert.equal(publicSignName('삼성빌딩'), null);
  assert.equal(publicSignName(null), null);
  assert.equal(publicSignName(3), null);
});

test('villaName: 근생빌라 이름만 가린다', () => {
  for (const name of ['나이스빌', '우리빌 2', '신림빌라', '그린하우스', '해피홈', '대림맨션', '행복원룸', '고시원', '삼성빌(A동)']) assert.equal(villaName(name), true, name);
  for (const name of ['삼성빌딩', '삼익아파트', '홈플러스', '근린시설및다가구주택', '빌리지상가', '서울관악우체국', null, undefined]) assert.equal(villaName(name), false, String(name));
});

test('도시 엔진: 공공 시설은 제 이름 간판 하나(axis 3 · 이름 번호), 빌라 이름 근생은 간판 없음', () => {
  const kinds = tb => { const m = tb.result(), u8 = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength), out = []; for (let v = 0; v < m.verts.byteLength / STRIDE; v++) if (u8[v * STRIDE + 15] === 7) out.push({ slot: u8[v * STRIDE + 28], m }); return out };
  const one = (name, use = '03000') => [{ props: { height: 15.4, floors: 3, use, name }, rings: [square(2000, 2000, 12 * UPM)] }];
  const pol = kinds(build(P, one('서울중랑경찰서(먹골파출소)')));
  assert.ok(pol.length > 0, '파출소에 간판');
  assert.deepEqual(pol[0].m.names, ['먹골파출소'], '타일 이름 목록');
  assert.ok(pol.every(s => s.slot === 7), '모두 이름 번호 0 · 색 칸 7 — 가게 간판(무작위 색 · 낱말)은 없음');
  const shopsNamed = n => Array.from({ length: n }, (_, i) => ({ props: { height: 10, floors: 3, use: '04000', name: '나이스빌' }, rings: [square(400 + i * 120, 2000, 12 * UPM)] }));
  assert.equal(kinds(build(P, shopsNamed(20))).length, 0, '근생이어도 빌라 이름이면 간판 없음');
  assert.ok(kinds(build(P, shopsNamed(20).map(f => ({ ...f, props: { ...f.props, name: '삼성빌딩' } })))).length > 0, '…빌딩 은 상가 그대로');
});
