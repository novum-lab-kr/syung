// city-build: 국토부 건물 용도(use 칸) · 층수(floors) — 묶음 나누기, 도시 엔진(창 줄 · 간판 상가만 · 색은 용도와 무관),
// 그리고 use 칸이 없는 타일(OpenFreeMap)과 테마 모드는 옛 규칙 그대로(web/map/building_use.mts · web/city/mesh.mts)
// (용도별 건물 색 · 종류는 2026-12-13 되돌림 — 사용자 「건물 색상은 되돌리는게 좋을듯」)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { useGroup, APT_MIN_FLOORS, publicSignName, villaName, schoolSignName } from '../web/map/building_use.mts';
import { TileBuilder, resolvePack, STRIDE, ROOF_SLICES } from '../web/city/mesh.mts';
import { NameSlots } from '../web/city/sign_text.mts';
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
  assert.equal(publicSignName('서울중랑경찰서(본관)(먹골파출소)'), '먹골파출소', '괄호를 모두 보고 시설 이름 괄호를 고른다');
  assert.equal(publicSignName('서울중랑경찰서 중랑교통정보센터 청사(별관동)'), '서울중랑경찰서', '첫 낱말이 경찰서면 그 기관');
  assert.equal(publicSignName('119빌딩'), null, '숫자 119 만으로는 시설 아님');
  assert.equal(publicSignName('우체국앞빌딩'), null, '시설 낱말로 끝나야 시설');
  assert.equal(publicSignName('우체국 앞 상가'), null);
  // 첫 낱말이 경찰서 · 소방서여도 뒤가 부속시설일 때만 그 기관(주변 상가는 아님)
  for (const [name, want] of [['서울중랑경찰서 중랑교통정보센터', '서울중랑경찰서'], ['관악소방서 민원실', '관악소방서'], ['서울중랑경찰서 앞 상가', null], ['서울중랑경찰서 앞 카센터', null], ['서울중랑경찰서 민원센터', '서울중랑경찰서'], ['관악소방서 옆 빌딩', null], ['서울중랑경찰서 맞은편 약국', null]]) assert.equal(publicSignName(name), want, name);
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
  for (const name of ['삼성빌딩', '하우스빌딩', '삼익아파트', '홈플러스', '근린시설및다가구주택', '빌리지상가', '서울관악우체국', null, undefined]) assert.equal(villaName(name), false, String(name));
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

test('도시 엔진: 빌라 이름은 근생(03 · 04)에서만 간판을 빼고, 같은 이름 판매시설(07)은 그대로', () => {
  const row = (use, y) => Array.from({ length: 20 }, (_, i) => ({ props: { height: 10, floors: 3, use, name: '그린하우스' }, rings: [square(400 + i * 120, y, 12 * UPM)] }));
  const signs = tb => { const m = tb.result(), u8 = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength); let n = 0; for (let v = 0; v < m.verts.byteLength / STRIDE; v++) if (u8[v * STRIDE + 15] === 7) n++; return n };
  assert.equal(signs(build(P, row('04000', 2000))), 0, '근생 그린하우스 — 간판 없음');
  assert.ok(signs(build(P, row('07000', 2000))) > 0, '판매 그린하우스 — 간판 그대로');
});

test('도시 엔진: 타일 경계에 걸친 공공 시설은 두 타일을 합쳐 이름 간판 하나', () => {
  const at = (x, feats) => { const tb = new TileBuilder({ z: Z, x, y: TY, extent: E, buildings: layer(feats), landuse: null }, P, {}); while (!tb.step(1e9)); return tb };
  const signVerts = tb => { const m = tb.result(), u8 = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength); let n = 0; for (let v = 0; v < m.verts.byteLength / STRIDE; v++) if (u8[v * STRIDE + 15] === 7) n++; return n };
  // 동서 12 m · 남북 30 m 파출소: 긴 벽(서 · 동)이 한 타일에 하나씩 — 옛 코드는 두 타일이 각자 제 벽에 달아 두 개
  const rect = (cx, cy, hx, hy) => [{ x: cx - hx, y: cy - hy }, { x: cx + hx, y: cy - hy }, { x: cx + hx, y: cy + hy }, { x: cx - hx, y: cy + hy }, { x: cx - hx, y: cy - hy }];
  // 윤곽 시작 꼭짓점을 돌린다(이웃 타일 윤곽이 다른 꼭짓점에서 시작해도 같은 벽을 고르는지 — 동 · 서 벽 길이가 같다)
  const turn = (ring, by) => { const pts = ring.slice(0, -1), out = pts.slice(by).concat(pts.slice(0, by)); return [...out, out[0]] };
  const feat = (cx, by = 0) => [{ id: 7, props: { height: 12, floors: 3, use: '03000', name: '서울중랑경찰서(먹골파출소)' }, rings: [turn(rect(cx, 2000, 6 * UPM, 15 * UPM), by)] }];
  const one = signVerts(at(TX, feat(2000)));
  assert.ok(one > 0, '타일 안 건물엔 간판 하나');
  for (let left = 0; left < 4; left++) for (let right = 0; right < 4; right++)
    assert.equal(signVerts(at(TX, feat(E, left))) + signVerts(at(TX + 1, feat(0, right))), one, `경계 건물(시작 꼭짓점 ${left} · ${right}): 두 타일 합이 간판 하나`);
});

test('이름 칸: 타일마다 차례를 올려, 두 타일에 걸친 이름 51개(칸 50)도 모두 칸을 받는다', () => {
  const S = new NameSlots(50), names = Array.from({ length: 51 }, (_, i) => `시설${i}`);
  S.next(); const first = names.slice(0, 26).map(n => S.take(n).slot);
  S.next(); const second = names.slice(26).map(n => S.take(n).slot);
  assert.ok([...first, ...second].every(s => s >= 0), '모두 칸을 받음');
  assert.equal(new Set(second).size, second.length, '한 타일 안에서는 칸이 겹치지 않음');
  S.next(); assert.equal(S.take('시설30').slot, second[4], '이미 있는 이름은 같은 칸');
  const T = new NameSlots(2); T.next(); T.take('가'); T.take('나'); assert.equal(T.take('다').slot, -1, '한 타일이 칸보다 많으면 넘친 이름은 -1');
});

test('publicKind: 간판 이름 끝 낱말로 경찰 · 우체국 · 소방 모습, 그 밖은 0(예전 남색)', async () => {
  const { publicKind, PUBLIC_KIND, PUBLIC_MARK_PX } = await import('../web/map/building_use.mts');
  for (const [name, kind] of [['먹골파출소', 'police'], ['이문지구대', 'police'], ['서울중랑경찰서', 'police'], ['신림치안센터', 'police'], ['서울관악우체국', 'post'],
    ['공덕119안전센터', 'fire'], ['마포소방서', 'fire'], ['신사동 주민센터', 'none'], ['관악구보건소', 'none'], ['구립 어린이집', 'none']]) assert.equal(publicKind(name), PUBLIC_KIND[kind], name);
  assert.equal(PUBLIC_MARK_PX.length, 4); assert.equal(PUBLIC_MARK_PX[0], 0);
});

test('schoolSignName: 마지막 낱말이 …학교인 건물만 학교 이름(건물 부분은 뗀다)', () => {
  for (const [name, want] of [['서울난우초등학교', '서울난우초등학교'], ['신림고등학교 (본관)', '신림고등학교'], ['서울대학교', '서울대학교'], ['신관중학교', '신관중학교'],
    ['학교법인성보학원', null], ['난우초등학교 앞 문구', null], ['신림동 487-7 교육연구시설 (학교법인영광학원 권혁재)', null], ['중학교', null], [null, null]]) assert.equal(schoolSignName(name), want, String(name));
});

test('도시 엔진: 학교는 가장 넓은 건물 하나에만 옥상 입체 글자(앞면 axis 5 · 옆면 6 · 받침 기둥), 다른 학교 건물 · 가게 간판 없음', () => {
  const verts = tb => { const m = tb.result(), u8 = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength), out = []; for (let v = 0; v < m.verts.byteLength / STRIDE; v++) if (u8[v * STRIDE + 15] === 7) out.push({ axis: u8[v * STRIDE + 20], z: m.verts }); return { list: out, names: m.names } };
  const school = (name, half, x, height = 13.2) => ({ props: { height, floors: 4, use: '10000', name }, rings: [square(x, 2000, half * UPM)] });
  const tb = build(P, [school('서울난우초등학교', 30, 1500), school('서울난우초등학교', 12, 2500), school('서울난우초등학교', 8, 2900)]);
  const got = verts(tb);
  assert.ok(got.list.length > 0, '학교에 옥상 글자');
  assert.ok(got.list.every(v => v.axis === 5 || v.axis === 6), '간판은 옥상 글자(axis 5 · 6)뿐 — 가게 간판 없음');
  assert.equal(got.list.filter(v => v.axis === 5).length, 8, '흰 글자 면은 맨 앞 · 맨 뒤 두 장(판 끝 · 위아래 면 없음)');
  assert.equal(got.list.length, 8 * (ROOF_SLICES + 1), '두께를 채우는 면 ROOF_SLICES + 1 장 × 양쪽');
  assert.deepEqual(got.names, ['서울난우초등학교']);
  // 같은 크기 둘이면 좌표로 하나만
  assert.equal(verts(build(P, [school('신림고등학교', 20, 1500), school('신림고등학교', 20, 2500)])).list.length, 8 * (ROOF_SLICES + 1), '같은 넓이도 하나');
});

test('도시 엔진: 학교 옥상 글자는 학교 땅 안 운동장(pitch · track) 쪽 벽에, 운동장이 없거나 학교 밖이면 가장 긴 벽(2026-12-14)', () => {
  const rect = (cx, cy, hx, hy) => [{ x: cx - hx, y: cy - hy }, { x: cx + hx, y: cy - hy }, { x: cx + hx, y: cy + hy }, { x: cx - hx, y: cy + hy }, { x: cx - hx, y: cy - hy }];
  const lands = areas => ({ length: areas.length, extent: E, feature: i => ({ properties: { class: areas[i][0] }, loadGeometry: () => [areas[i][1]] }) });
  // 가로로 긴 학교 건물(60 × 30 m): 가장 긴 벽은 북 · 남, 동쪽 벽은 그 절반
  const school = { props: { height: 13.2, floors: 4, use: '10000', name: '서울난우초등학교' }, rings: [rect(2000, 2000, 30 * UPM, 15 * UPM)] };
  const campus = ['school', rect(2000, 2000, 150 * UPM, 150 * UPM)];
  // 옥상 글자 앞면(axis 5) 꼭짓점 가운데(타일 단위)
  const signAt = tb => {
    const m = tb.result(), u8 = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength), f32 = new Float32Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength / 4), unit = 1 / N / E;
    let sx = 0, sy = 0, cnt = 0; for (let v = 0; v < m.verts.byteLength / STRIDE; v++) if (u8[v * STRIDE + 15] === 7 && u8[v * STRIDE + 20] === 5) { sx += f32[v * STRIDE / 4] / unit; sy += f32[v * STRIDE / 4 + 1] / unit; cnt++ }
    assert.ok(cnt > 0, '옥상 글자 있음'); return [sx / cnt - 2000, sy / cnt - 2000];
  };
  const [ex, ey] = signAt(build(P, [school], lands([campus, ['pitch', rect(2000 + 80 * UPM, 2000, 30 * UPM, 40 * UPM)]])));
  assert.ok(ex > 25 * UPM && Math.abs(ey) < 1, `운동장이 동쪽이면 동쪽 벽(짧아도) ${ex / UPM} ${ey / UPM}`);
  const [, sy] = signAt(build(P, [school], lands([campus, ['track', rect(2000, 2000 + 90 * UPM, 50 * UPM, 40 * UPM)], ['pitch', rect(2000, 2000 - 50 * UPM, 5 * UPM, 5 * UPM)]])));
  assert.ok(sy > 10 * UPM, '운동장이 여럿이면 가장 넓은 것(남쪽 트랙) 쪽');
  const longest = signAt(build(P, [school]));
  assert.ok(Math.abs(longest[1]) > 10 * UPM, '운동장 자료 없으면 가장 긴 벽(북 · 남) 그대로');
  assert.deepEqual(signAt(build(P, [school], lands([['pitch', rect(2000 + 80 * UPM, 2000, 30 * UPM, 40 * UPM)]]))), longest, '학교 땅이 없으면(운동장이 학교 안인지 모름) 지금대로');
  assert.deepEqual(signAt(build(P, [school], lands([campus, ['pitch', rect(2000 + 400 * UPM, 2000, 30 * UPM, 40 * UPM)]]))), longest, '학교 땅 밖 운동장은 안 본다');
  // 타일 동쪽 경계에 걸친 건물: 이웃 타일은 이 운동장을 못 볼 수 있어 두 타일이 다른 벽을 고르지 않게 가장 긴 벽(북 · 남 — 가운데가 이 타일 안)
  const cx = E - 10 * UPM, edge = { ...school, rings: [rect(cx, 2000, 30 * UPM, 15 * UPM)] };
  const [, edgeY] = signAt(build(P, [edge], lands([['school', rect(cx - 100 * UPM, 2000, 150 * UPM, 150 * UPM)], ['pitch', rect(cx - 80 * UPM, 2000, 30 * UPM, 40 * UPM)]])));
  assert.ok(Math.abs(edgeY) > 10 * UPM, `타일 경계에 걸친 학교 건물은 운동장을 안 보고 가장 긴 벽 ${edgeY / UPM}`);
  // 앞뒤 두 동(2026-12-14 사용자 「운동장 바로 앞 건물에 둬야해」): 운동장(북)에 더 가까운 앞 동(더 작아도)의 북쪽 벽 — 뒤 동 북쪽 벽도 운동장을 보지만 더 멀다
  const front = { ...school, rings: [rect(2000, 2000 - 50 * UPM, 20 * UPM, 10 * UPM)] }, north = ['pitch', rect(2000, 2000 - 110 * UPM, 40 * UPM, 30 * UPM)];
  const [fx, fy] = signAt(build(P, [school, front], lands([campus, north])));
  assert.ok(Math.abs(fx) < 1 && fy < -55 * UPM && fy > -60 * UPM, `운동장 바로 앞 동의 운동장 쪽 벽 ${fx / UPM} ${fy / UPM}`);
  assert.ok(signAt(build(P, [front, school], lands([campus, north])))[1] < -55 * UPM, '건물 차례가 바뀌어도 같은 벽');
  // 학교 땅 · 운동장이 타일 위 경계를 넘어도(당곡고) 건물이 모두 타일 안이면 운동장 쪽 — 뒤 동 남쪽 벽이 아니라 앞 동 북쪽 벽
  const top = { ...school, rings: [rect(2000, 200, 30 * UPM, 15 * UPM)] }, topFront = { ...school, rings: [rect(2000, 200 - 40 * UPM, 20 * UPM, 10 * UPM)] };
  const [, topY] = signAt(build(P, [top, topFront], lands([['school', rect(2000, 150, 150 * UPM, 150 * UPM)], ['pitch', rect(2000, 200 - 90 * UPM, 40 * UPM, 30 * UPM)]])));
  const topWall = 200 - 50 * UPM - 2000;   // 앞 동 북쪽 벽(signAt 은 2000 기준)
  assert.ok(Math.abs(topY - topWall) < 2 * UPM, `학교 땅이 타일 밖으로 넘어도 운동장 바로 앞 벽 ${(topY - topWall) / UPM}`);
  // 들쭉날쭉한 앞면(신묵초): 운동장에 몇 m 더 가까운 짧은 동(16 m)보다 10 m 안이면 긴 동(36 m) · 10 m 넘게 가까우면 짧은 동
  const nub = dy => ({ ...school, rings: [rect(2000 - 40 * UPM, 2000 - (53 + dy) * UPM, 8 * UPM, 7 * UPM)] }), wide = { ...school, rings: [rect(2000 + 10 * UPM, 2000 - 55 * UPM, 18 * UPM, 5 * UPM)] };
  const [wx] = signAt(build(P, [wide, nub(3)], lands([campus, north])));
  assert.ok(Math.abs(wx - 10 * UPM) < 1, `3 m 더 가까운 짧은 동보다 긴 동 ${wx / UPM}`);
  const [nx] = signAt(build(P, [wide, nub(14)], lands([campus, north])));
  assert.ok(Math.abs(nx + 40 * UPM) < 1, `14 m 더 가까우면 짧은 동 ${nx / UPM}`);
  // 운동장 바로 앞 동이 글자가 안 서는 건물(1층 3 m 강당 · 200 m² 아래 창고)이면 그 다음 동 — 고르고도 글자가 사라지지 않게(서울문화고)
  const low = { ...front, props: { ...front.props, height: 3, floors: 1 } }, shed = { ...school, rings: [rect(2000, 2000 - 50 * UPM, 8 * UPM, 5 * UPM)] };
  for (const [what, near] of [['1층', low], ['작은 동', shed]]) {
    const [, by] = signAt(build(P, [school, near], lands([campus, north])));
    assert.ok(by < -14 * UPM && by > -16 * UPM, `${what} 앞 동은 건너뛰고 뒤 동 운동장 쪽 벽 ${by / UPM}`);
  }
  // 운동장이 없으면 지금대로 가장 넓은 건물(뒤 동)
  assert.ok(signAt(build(P, [school, front]))[1] > -20 * UPM, '운동장 없으면 가장 넓은 건물');
});
