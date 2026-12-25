// 도시 모드(심시티 · 조선 · 롤코) 승강장은 기본 모드처럼 선로를 따라 휜다(2026-10-11 행님: 버티고개에서 곧은 승강장이 휜 상판 밖으로 나감, '기본 베이스에 맞춰져야')
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { CityViaduct, buildPlatform, STRIDE, MAT } from '../web/city/viaduct.mts';
import SEOUL from '../web/modes/basic/city.mts';
import { toM } from '../web/city/life.mts';
import { platformRuntime, local, distance } from './platform_endpoints_fixture.mjs';

test('심시티 승강장은 전 역에서 상판 중심선(cityCoords) 위에, 기본 승강장과 같은 길이로', () => {
  const r = platformRuntime(), ctx = r.context, build = simcity => { ctx.simcity = simcity; vm.runInContext('stationRects.clear();buildStationFeatures()', ctx); return new Map(vm.runInContext('[...stationRects]', ctx)) };
  const basic = build(false), city = build(true), deck = {};
  for (const [k, c] of Object.entries(r.raw)) { const p = k.split(':'), hi = p.pop(), lo = p.pop(), line = p.join(':'); for (const id of [lo, hi]) (deck[`${line}:${id}`] ??= []).push(c) }
  const len = c => { let m = 0; for (let i = 1; i < c.length; i++) m += Math.hypot(...local(c[i], c[i - 1])); return m };
  let bad = [];
  for (const [key, rc] of city) {
    const d = deck[key]; if (!d) continue;
    if (Math.abs(len(rc.coords) - len(basic.get(key).coords)) > 1) bad.push(`${key} 길이`);
    if (d.length < 2) continue;   // 끝역: 승강장 반은 선로 끝 너머(기본 모드와 같이 곧게 늘림)
    const far = Math.max(...rc.coords.map(p => Math.min(...d.map(e => distance(p, e)))));
    if (far > .5) bad.push(`${key} ${far.toFixed(1)} m`);
  }
  assert.deepEqual(bad, []);
  assert.ok(city.get('6호선:416').coords.length > 2, '버티고개: 휜 선로를 따라 여러 점');
});

test('고가 승강장 바닥 · 지붕은 휜 rows 를 따라 짓는다(곧은 두 점 rect 는 예전 상자 그대로)', () => {
  const V = SEOUL.viaduct, v = new CityViaduct({ pack: SEOUL, net: {} });
  // 반지름 150 m 의 호 위 승강장
  const c0 = [127, 37.5], [ox, oy] = toM(...c0), arc = [];
  for (let i = 0; i <= 20; i++) { const a = -0.6 + 1.2 * i / 20; arc.push([ox + 150 * Math.sin(a), oy + 150 * (1 - Math.cos(a))]) }
  const ll = ([x, y]) => { const k = 1 / (111320 * Math.cos(37.5 * Math.PI / 180)); return [c0[0] + (x - ox) * k, c0[1] - (y - oy) / 111320] };   // toM 은 y 가 남쪽으로
  const p = v.platGeom({ coords: arc.map(ll), offset: 0, plat: 1 });
  assert.ok(p.rows.length > 10 && Math.abs(p.L - 180) < 3, `호 길이 ${p.L}`);
  const d = buildPlatform(p, 0, V, true);
  // 바닥 꼭짓점의 기준점(x, y)은 모두 rows 위 — 곧은 상자처럼 가운데 한 점에서 뻗지 않는다
  let off = 0; for (let i = 0; i < d.length; i += STRIDE) if (d[i + 17] === MAT.FLOOR) off = Math.max(off, Math.min(...p.rows.map(r => Math.hypot(d[i] - r.x, d[i + 1] - r.y))));
  assert.ok(off < .01, String(off));
  const two = v.platGeom({ coords: [ll(arc[0]), ll(arc[20])], offset: 0, plat: .5 });
  assert.equal(two.rows.length, 2); assert.ok(Math.abs(two.L - Math.hypot(arc[20][0] - arc[0][0], arc[20][1] - arc[0][1]) / 2) < 1);
});

test('끝역: 고가 상판 · 교각을 승강장 끝까지 늘리고, 열차가 쓰는 구간(높이 · 길이)은 그대로', async () => {
  const { MU, MERC_ORIGIN: O } = await import('../web/city/life.mts'), { toLL, STRIDE: ST } = await import('../web/city/viaduct.mts');
  // 노선 X: 1 — 2 — 3 (1 · 3 끝역), 동쪽으로 곧게 200 m 씩. 승강장은 역에서 앞뒤 90 m(기본 모드 리본처럼 끝역에서는 선로 끝 너머로 곧게)
  const at = m => ({ x: O.x + m * MU, y: O.y }), seg = { '1:2': [0, 200], '2:3': [200, 400] };
  const rect = c => ({ coords: [toLL(c - 90, 0), toLL(c, 0), toLL(c + 90, 0)], center: toLL(c, 0), offset: 0, plat: 1 });
  const rects = new Map([['X:1', rect(0)], ['X:2', rect(200)], ['X:3', rect(400)]]);
  const net = { paths: { X: [[1, 2, 3]] }, byId: new Map([[1, {}], [2, {}], [3, {}]]), colors: { X: '#3366aa' }, rects, offset: () => 0,
    geom: (l, lo, hi) => { const [a, b] = seg[`${lo}:${hi}`]; return { pts: [at(a), at(b)] } } };
  const v = new CityViaduct({ pack: SEOUL, net });
  const e12 = v.edgeOf('X', 1, 2), e23 = v.edgeOf('X', 2, 3); v.rowsOf(e12); v.rowsOf(e23);
  const s12 = v.stubsOf(e12), s23 = v.stubsOf(e23);
  assert.deepEqual(s12.map(s => s.end), ['lo']); assert.deepEqual(s23.map(s => s.end), ['hi'], '가운데 역(2) 쪽은 늘리지 않는다');
  assert.ok(Math.abs(s12[0].ext - 90) < .5 && Math.abs(s23[0].ext - 90) < .5, String([s12[0].ext, s23[0].ext]));
  assert.ok(e12.box[0] < -89 && e23.box[2] > 489, '보이는 범위도 늘린 끝까지');
  const xs = d => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < d.length; i += ST) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]) } return [lo, hi] };
  const H = v.profileOf(e12), [x0] = xs(v.deckMesh(e12, e12.rows, false, H)), [, x1] = xs(v.deckMesh(e23, e23.rows, true, v.profileOf(e23)));
  assert.ok(Math.abs(x0 + 90) < .5 && Math.abs(x1 - 490) < .5, `상판 끝 ${x0} · ${x1}`);
  assert.ok(Math.abs(e12.rows.at(-1).s - 200) < 1e-6, '열차가 쓰는 구간 길이 그대로');
  assert.equal(v.heightAt('X', 1, 2, 0), v.stationH('X', 1)); assert.equal(v.heightAt('X', 1, 2, 1), v.stationH('X', 2));
  const sp = v.spots(e12, { inBuilding: () => false }).spots;
  assert.ok(sp.some(s => s < -8 && s > -90) && sp.every(s => s >= -82 && s <= 192), String(sp));
  // 승강장이 바뀌면(모드 · 자료) 렌더가 구간마다 부르는 profileOf 에서 알아채고, 낡은 조각은 다음 프레임 첫머리에 지운다
  rects.set('X:1', { ...rect(0), coords: [toLL(-120, 0), toLL(0, 0), toLL(120, 0)] }); v.frame++; v.profileOf(e12);
  assert.ok(Math.abs(v.stubsOf(e12)[0].ext - 120) < .5); assert.equal(v.staleKeys.length, 4);   // deck · det · tie · pier
  v.levelsOf(); assert.equal(v.staleKeys.length, 4, '같은 프레임(렌더 도중 stationH)에는 안 지운다'); v.frame++; v.levelsOf(); assert.equal(v.staleKeys.length, 0);
  // 렌더 승강장 루프가 levelsDirty 를 켠 프레임에는 층을 다시 세우지 않는다(캐시를 지우면 그 프레임 draw 의 VAO 가 지워진 채 그려짐)
  const ver = v.levelsVersion; v.levelsDirty = true; v.levelsOf(); assert.equal(v.levelsVersion, ver, '같은 프레임: 그대로');
  v.frame++; v.levelsOf(); assert.ok(v.levelsVersion > ver && !v.levelsDirty, '다음 프레임 첫머리에 다시');
  // 롤코: gapFn(coasterGaps)이 heightAt → profileOf 를 부른다 — 끝역 조각이 gaps 를 물으면 끝없이 돈다(2026-10-11 운영 롤코 RangeError)
  v.setGaps((l, lo, hi) => { v.heightAt(l, lo, hi, .5); return lo === 1 ? [[0, .1]] : null });   // 1 쪽 끝은 레일이 고가를 떠남
  e12.prof = null; e23.prof = null;
  const H12 = v.profileOf(e12), H23 = v.profileOf(e23);
  const [g0] = xs(v.deckMesh(e12, e12.rows, false, H12)), [, g1] = xs(v.deckMesh(e23, e23.rows, false, H23));
  assert.ok(g0 > 19 && Math.abs(g1 - 490) < .5, `끊긴 끝(1)은 안 늘리고, 3 쪽은 늘린다: ${g0} · ${g1}`);
  assert.ok(v.spots(e12, { inBuilding: () => false }).spots.every(s => s > 0), '끊긴 끝 밑엔 교각 없음');
});

// 롤코 전환(setGaps)마다 상판 · 교각을 전부 지우면 전환 직후 장이 길어진다(2026-12-25): 끊는 구간이 없는 구간의 몸통 · 교각은 같은 모양이라 남긴다
test('setGaps 뒤: 끊는 구간이 없던 · 없는 상판 몸통 · 교각은 남기고, 바닥 띠 · 레일 · 가로대는 다시 짓는다', () => {
  const v = new CityViaduct({ pack: SEOUL, net: {} }), gone = [];
  v.gl = { deleteVertexArray: vao => gone.push(vao), deleteBuffer() {} };
  const flat = { id: 'flat', line: 'X', lo: 1, hi: 2 }, rises = { id: 'rises', line: 'X', lo: 2, hi: 3 }, wasCut = { id: 'wasCut', line: 'X', lo: 3, hi: 4 };
  for (const key of ['deck:flat', 'pier:flat', 'det:flat', 'tie:flat', 'deck:rises', 'deck:wasCut', 'plat:X:1']) v.cache.set(key, { vao: key, b: key, n: 0, bytes: 0, f: 0, gapV: v.gapV, cut: key === 'deck:wasCut' });
  v.setGaps((line, lo) => lo === 2 ? [[.2, .5]] : null);
  assert.deepEqual(gone.sort(), ['det:flat', 'tie:flat'], '바로 지우는 것은 선로 치수가 바뀌는 조각뿐');
  assert.equal(v.kept('deck:rises', rises, false), undefined); assert.ok(v.cache.has('deck:rises'), '물을 시간이 없는 장에는 둔 채 안 그린다');
  assert.ok(v.kept('deck:flat', flat, true) && v.kept('pier:flat', flat, true), '끊는 구간이 없으면 그대로');
  assert.equal(v.kept('deck:rises', rises, true), undefined); assert.ok(!v.cache.has('deck:rises'), '지금 끊기는 구간은 다시');
  assert.equal(v.kept('deck:wasCut', wasCut, true), undefined); assert.ok(!v.cache.has('deck:wasCut'), '지을 때 끊겼던 조각은 다시');
  v.setGaps(null);
  assert.ok(v.kept('deck:flat', flat, true), '끄고 나서도 그대로'); assert.ok(v.cache.has('plat:X:1'));
});

// 롤코: 열차는 줌과 상관없이 제 차선(v.train 의 lanePx)에 서는데 솟은 선로 · 역 상판 폭을 고가의 축소 폭(widthZoom 15~16)으로 줄였더니
// 차선이 따로 보이는 줌 15.4~16 에서 열차가 제 선로 밖으로 나갔다(2026-12-25 신금호 줌 15.6: 차선 가운데가 1.6 px · 줌 15.4 는 2.9 px 어긋남)
test('상판이 끊기는 모드(롤코): 차선이 따로 보이는 줌에서는 선로 차선 자리 · 폭이 열차와 같고, 띠 줌에서만 줄어든다', () => {
  const V = SEOUL.viaduct, [bandZoom, laneZoom] = V.gapTrack.lineTopZoom, v = new CityViaduct({ pack: SEOUL, net: {} });
  v.setGaps(() => null);
  for (const zoom of [laneZoom, 15.6, 15.8, 16, 17.5]) for (const bodyPx of [7, 10, 20]) {
    const train = v.train(zoom, bodyPx), deck = v.deck(zoom, bodyPx);
    assert.ok(Math.abs(deck.lane - train.lanePx) < .01, `줌 ${zoom} · 몸 ${bodyPx} px: 선로 차선 ${deck.lane.toFixed(2)} ≠ 열차 차선 ${train.lanePx.toFixed(2)}`);
    assert.ok(Math.abs(deck.body - bodyPx) < .01, `줌 ${zoom}: 선로 폭 ${deck.body.toFixed(2)} ≠ 열차 폭 ${bodyPx}`);
  }
  assert.deepEqual(v.deck(bandZoom, 10), { lane: V.lowZoomLanePx, body: V.lowZoomBodyPx }, '띠 하나로 보이는 줌은 역 띠와 같은 줄어든 폭');
  v.setGaps(null);
  const plain = v.deck(15.5, 20), full = v.train(15.5, 20).lanePx;
  assert.ok(plain.lane > V.lowZoomLanePx && plain.lane < full, '상판이 안 끊기는 모드(심시티)는 전과 같이 줌 15~16 에 줄어든다');
});

// 롤코: 땅 위 노선 줄을 상판이 나오는 줌 앞 0.1 에 걸쳐 흐리게 했더니 상판이 아직 없는 13.5~13.6 에서 역 · 평지 구간이 거의 안 보였다(2026-12-25 식으로 셈: 13.59 에서 .09)
test('상판이 끊기는 모드(롤코): 땅 위 노선 줄은 상판이 나오는 줌 바로 아래까지 온전하고 그 줌부터 꺼진다 — 다른 모드 식은 그대로', () => {
  const from = SEOUL.viaduct.lod.deck[0], v = new CityViaduct({ pack: SEOUL, net: {} });
  const plainBefore = JSON.stringify(v.routeOpacity(false));
  v.setGaps(() => null);
  // step 식 [step, [zoom], 처음 값, 경계, 다음 값]: 경계 아래는 처음 값, 경계부터 다음 값
  const stepAt = (expr, zoom) => { assert.equal(expr[0], 'step'); assert.deepEqual(expr[1], ['zoom']); assert.equal(expr.length, 5); return zoom < expr[3] ? expr[2] : expr[4] };
  for (const zoom of [12, from - .15, from - .05, from - .001]) { assert.equal(stepAt(v.routeOpacity(false), zoom), .9, `줌 ${zoom}: 온전히 보인다`); assert.equal(stepAt(v.routeOpacity(true), zoom), .25, `줌 ${zoom}: 길찾기 중에는 흐리게`) }
  for (const zoom of [from, from + .1, 16]) { assert.equal(stepAt(v.routeOpacity(false), zoom), 0, `줌 ${zoom}: 꺼진다`); assert.equal(stepAt(v.routeOpacity(true), zoom), 0) }
  // 바탕 철도 점선도 같은 줌에서 꺼진다(노선 줄을 끄면 솟은 선로 옆에 점선만 남았다)
  for (const zoom of [12, from - .001]) assert.equal(stepAt(v.railOpacity(), zoom), 1, `철도 점선 줌 ${zoom}: 보인다`);
  for (const zoom of [from, 16]) assert.equal(stepAt(v.railOpacity(), zoom), 0, `철도 점선 줌 ${zoom}: 꺼진다`);
  v.setGaps(null);
  assert.equal(JSON.stringify(v.routeOpacity(false)), plainBefore, '끄면 옛 식으로 돌아온다');
  assert.equal(v.railOpacity(), 1, '상판이 안 끊기는 모드는 철도 점선을 그대로 둔다');
  assert.deepEqual(v.routeOpacity(false), ['interpolate', ['linear'], ['zoom'], from, .9, SEOUL.viaduct.lod.deck[1], 0], '상판이 안 끊기는 모드는 전과 같이 걸쳐서 사라진다');
});
