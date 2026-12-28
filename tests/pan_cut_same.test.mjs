// 지도를 밀 때 되풀이하던 셈을 덜 하게 고친 곳들: 덜 하기 전의 셈과 답이 똑같은지(그림이 그대로여야 한다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { CityBuildings } from '../web/city/buildings.mts';
import { visibleRanges } from '../web/city/traffic.mts';
import { roadAreaIndex, areaAt } from '../web/city/road_width.mts';
import { ExitPillars } from '../web/map/platform.mts';

const seeded = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let mix = Math.imul(seed ^ (seed >>> 15), 1 | seed); mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix; return ((mix ^ (mix >>> 14)) >>> 0) / 4294967296 };
const times = (a, b) => Array.from({ length: 16 }, (_, i) => { let sum = 0; for (let k = 0; k < 4; k++) sum += a[k * 4 + i % 4] * b[(i >> 2) * 4 + k]; return sum });
// 기울인 원근 카메라(열 우선): (x, y) 를 가운데 두고 bearing 만큼 돌고 pitch 만큼 눕혀 dist 떨어져 본다
function camera(x, y, dist, pitch, bearing) {
  const f = 1 / Math.tan(.3218), near = dist / 50, far = dist * 100, cp = Math.cos(pitch), sp = Math.sin(pitch), cb = Math.cos(bearing), sb = Math.sin(bearing);
  const steps = [[f / 1.6, 0, 0, 0, 0, -f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -dist, 1],
    [1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1], [cb, sb, 0, 0, -sb, cb, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, 0, 1]];
  return steps.reduce(times);
}

test('건물 조각이 화면 · 유리 상자에 드는지: 모서리 여덟 개를 끝까지 보던 때와 답이 같다', () => {
  const { inView, hitsBox } = CityBuildings.prototype, random = seeded(7), count = { in: 0, out: 0, hit: 0, miss: 0, behind: 0 };
  const corner = (M, c, zs, i) => { const x = i & 1 ? c.x1 : c.x0, y = i & 2 ? c.y1 : c.y0, z = i & 4 ? c.zmax * zs : 0; return [0, 1, 2, 3].map(r => M[r] * x + M[4 + r] * y + M[8 + r] * z + M[12 + r]) };
  const all = (M, c, zs) => [0, 1, 2, 3, 4, 5, 6, 7].map(i => corner(M, c, zs, i));
  const oldInView = pts => { const front = pts.filter(p => !(p[3] <= 0)); if (!front.length) return false; if (front.length < 8) { count.behind++; return true }
    return ![p => p[0] < -p[3], p => p[0] > p[3], p => p[1] < -p[3], p => p[1] > p[3], p => p[2] > p[3]].some(beyond => front.every(beyond)) };
  const oldHits = (pts, U) => { if (pts.some(p => p[3] <= 1e-9)) return true; const xs = pts.map(p => p[0] / p[3]), ys = pts.map(p => p[1] / p[3]);
    return !(Math.max(...xs) < U[0] || Math.min(...xs) > U[2] || Math.max(...ys) < U[1] || Math.min(...ys) > U[3]) };
  for (let shot = 0; shot < 60; shot++) {
    const M = camera(random() * 1000, random() * 1000, 200 + random() * 900, random() * 1.45, random() * 6.3), U = [-.6 + random() * .5, -.6 + random() * .5, .1 + random() * .5, .1 + random() * .5];
    for (let k = 0; k < 500; k++) {
      const x0 = random() * 4000 - 1500, y0 = random() * 4000 - 1500, c = { x0, y0, x1: x0 + random() * 300, y1: y0 + random() * 300, zmax: random() * 200 }, zs = .2 + random(), pts = all(M, c, zs);
      const seen = oldInView(pts), hit = oldHits(pts, U); count[seen ? 'in' : 'out']++; count[hit ? 'hit' : 'miss']++;
      assert.equal(inView(M, c, zs), seen); assert.equal(hitsBox(M, c, zs, U), hit);
    }
  }
  assert.ok(Object.values(count).every(n => n > 1000), JSON.stringify(count));
});

test('길에서 화면에 든 구간: 네 변을 배열로 돌던 때와 값이 똑같다', () => {
  const random = seeded(11); let found = 0, cut = 0;
  const before = (e, [x0, y0, x1, y1]) => { const { xs, ys, cum } = e, r = []; let len = 0;
    for (let i = 1; i < xs.length; i++) { const ax = xs[i - 1], ay = ys[i - 1], dx = xs[i] - ax, dy = ys[i] - ay; let t0 = 0, t1 = 1, ok = true;
      for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) { if (p === 0) { if (q < 0) { ok = false; break } continue } const t = q / p; if (p < 0) { if (t > t1) { ok = false; break } if (t > t0) t0 = t } else { if (t < t0) { ok = false; break } if (t < t1) t1 = t } }
      if (!ok) continue; const L = cum[i] - cum[i - 1], s0 = cum[i - 1] + t0 * L, s1 = cum[i - 1] + t1 * L; if (s1 <= s0) continue;
      if (r.length && Math.abs(r[r.length - 1][1] - s0) < 1e-6) r[r.length - 1][1] = s1; else r.push([s0, s1]); len += s1 - s0 }
    return { r, len } };
  for (let k = 0; k < 20000; k++) {
    const xs = [random() * 100], ys = [random() * 100], cum = [0];
    for (let i = 1; i < 6; i++) { const turn = Math.floor(random() * 4); xs.push(xs[i - 1] + (turn === 0 ? 0 : (random() - .5) * 80)); ys.push(ys[i - 1] + (turn === 1 ? 0 : (random() - .5) * 80)); cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])) }
    const edge = { xs, ys, cum }, box = [20 + random() * 20, 20 + random() * 20, 60 + random() * 20, 60 + random() * 20], want = before(edge, box);
    if (want.len) found++; if (want.r.length > 1) cut++; assert.deepEqual(visibleRanges(edge, box), want);
  }
  assert.ok(found > 5000 && cut > 500, `${found} · ${cut}`);
});

test('길 면 찾기: 고리를 펴고 좁은 면을 건너뛰어도 고르는 면이 같다', () => {
  const random = seeded(3), polys = [];
  for (let k = 0; k < 300; k++) { const cx = random() * 600, cy = random() * 600, size = 10 + random() * 60, n = 3 + Math.floor(random() * 8);
    const ring = scale => Array.from({ length: n }, (_, i) => [cx + Math.cos(i / n * 6.283) * size * scale * (.6 + random() * .4), cy + Math.sin(i / n * 6.283) * size * scale * (.6 + random() * .4)]);
    polys.push({ rings: k % 3 ? [ring(1)] : [ring(1), ring(.4)], w: Math.floor(random() * 12) }) }   // 폭이 같은 면이 겹치면 먼저 온 면
  const index = roadAreaIndex(polys); let inner = 0, many = 0;
  const inside = (x, y, rings) => { let hit = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const yi = r[i][1], yj = r[j][1]; if ((yi > y) !== (yj > y) && x < (r[j][0] - r[i][0]) * (y - yi) / (yj - yi) + r[i][0]) hit = !hit } return hit };
  for (let k = 0; k < 30000; k++) {
    const x = random() * 640 - 20, y = random() * 640 - 20, ids = index.areas.map((_, id) => id).filter(id => inside(x, y, index.areas[id].rings));
    let best = -1; for (const id of ids) if (best < 0 || index.areas[id].w > index.areas[best].w) best = id;
    if (best >= 0) inner++; if (ids.length > 1) many++; assert.equal(areaAt(index, x, y), best);
  }
  assert.ok(inner > 5000 && many > 2000, `${inner} · ${many}`);
});

// ── 출구 기둥 ──
const merc = ([lon, lat]) => ({ x: (180 + lon) / 360, y: (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360, meterInMercatorCoordinateUnits: () => 1 / 40030000 / Math.cos(lat * Math.PI / 180) });
function pillars() {
  const random = seeded(5), exits = {}; for (let id = 0; id < 300; id++) { const lon = 126.8 + random() * .4, lat = 37.4 + random() * .3; exits[id] = Array.from({ length: 10 }, (_, i) => [lon + (random() - .5) * .006, lat + (random() - .5) * .006, String(i + 1)]) }
  const view = { zoom: 16.6, center: [127, 37.55] }; let drawn = null;
  const gl = new Proxy({}, { get: (_, name) => name === 'bufferData' ? (_target, data, _usage, from = 0, size = data.length) => { drawn = [...data.subarray(from, from + size)] } : /^[A-Z_0-9]+$/.test(String(name)) ? 1 : () => 1 });
  const layer = new ExitPillars({ map: { getZoom: () => view.zoom, getPitch: () => 55, getCenter: () => view.center }, maplibregl: { MercatorCoordinate: { fromLngLat: merc } }, stations: [], exitCol: new Map(), colors: {}, hexRGB3: () => [.3, .4, .5], EXIT_MINZOOM: 14, document: { documentElement: { dataset: {} } }, getExits: () => exits, getSelected: () => 'all' });
  layer.init = function () { this.p = 1; this.look = undefined; this.verts = new Float32Array(20 * 4096); this.attr = {}; this.uv = new Map() }; layer.atlas = () => {}; layer.verts = new Float32Array(20 * 4096); layer.uv = new Map(); layer.attr = {};
  return { exits, view, draw: (M, spot, stamp) => { drawn = null; layer.render(gl, M, 390, 844, 2, false, spot, stamp); return drawn }, all: () => { for (const group of layer.flat.groups) { group.x0 = group.y0 = -1; group.x1 = group.y1 = 2 } } };
}
test('출구 기둥: 멀리 있는 묶음을 통째로 걸러도 · 옮긴 자리를 기억해 써도 그리는 꼭짓점이 똑같다', () => {
  const now = pillars(), old = pillars(), random = seeded(9); let asked = 0, shown = 0;
  const spotOf = gen => (id, lon, lat) => { asked++; const at = merc([lon, lat]); return +id % 3 ? { x: at.x + (gen + 1) * 2e-7, y: at.y - 2e-7 } : null };
  const list = Object.values(now.exits); let stamp = {}, gen = 0, askedNow = 0, askedOld = 0;
  for (let shot = 0; shot < 120; shot++) {
    const [lon, lat] = list[Math.floor(random() * list.length)][0], at = merc([lon, lat]), zoom = 14.5 + random() * 3; now.view.zoom = old.view.zoom = zoom;
    const M = camera(at.x + (random() - .5) * 1e-5, at.y + (random() - .5) * 1e-5, 844 / (512 * 2 ** zoom) * 1.5, random() * 1.4, random() * 6.3);
    if (shot % 20 === 19) { stamp = {}; gen++ }
    for (const spot of [null, spotOf(gen)]) {
      old.draw(M, spot, null); old.all();   // 첫 장이 묶음을 만들고 — 상자를 온 세상으로 넓혀 아무것도 통째로 안 거르게 한 것이 옛 셈
      asked = 0; const want = old.draw(M, spot, null); askedOld += asked; asked = 0; const got = now.draw(M, spot, spot && stamp); askedNow += asked;
      assert.deepEqual(got, want, `${shot}`); if (want?.length) shown++;
    }
  }
  assert.ok(shown > 100, `기둥이 보인 장 ${shown}`); assert.ok(askedNow < askedOld, `다시 묻는 수 ${askedOld} → ${askedNow}`);
});

test('열차 가림 벽: 타일마다 푼 외곽선을 되써도 벽 · 지붕 배열이 그대로다', async () => {
  const { buildingDepthClass } = await import('../web/trains/draw.mts'), { buildingHeightM, buildingBaseM, nearBox } = await import('../web/map/building_props.mts');
  const random = seeded(21), LNG = 127.02, LAT = 37.5;
  const ring = (lng, lat, size) => { const pts = Array.from({ length: 5 }, (_, i) => [lng + Math.cos(i * 1.25) * size, lat + Math.sin(i * 1.25) * size]); return [...pts, pts[0]] };
  const makeTile = () => Array.from({ length: 60 }, (_, i) => {
    const lng = LNG + (random() - .5) * .03, lat = LAT + (random() - .5) * .03, size = .0002 + random() * .0004, one = [ring(lng, lat, size), ...(i % 4 ? [] : [ring(lng, lat, size / 3)])];
    return { properties: i % 7 ? { height: 5 + random() * 80 } : {}, geometry: i % 5 ? { type: 'Polygon', coordinates: one } : { type: 'MultiPolygon', coordinates: [one, [ring(lng + .002, lat, size)], [[]]] } };
  });
  const tiles = new Map(); let decoded = 0;
  const put = id => { const features = makeTile(); tiles.set(id, { latestFeatureIndex: { rawTileData: {} }, tileID: { canonical: { key: id }, overscaledZ: 14 }, features, querySourceFeatures(result) { decoded++; result.push(...features) } }) };
  for (const id of ['a', 'b', 'c']) put(id);
  let centre = [LNG, LAT];
  const manager = { getRenderableIds: () => [...tiles.keys()], getTileByID: id => tiles.get(id) };
  const map = { style: { tileManagers: { bld: manager } }, getZoom: () => 17, getLayer: () => ({}), getLayoutProperty: () => 'visible', getCenter: () => centre,
    getBounds: () => ({ getWest: () => centre[0] - .002, getEast: () => centre[0] + .002, getSouth: () => centre[1] - .002, getNorth: () => centre[1] + .002 }) };
  const lngLatToMerc = ([lng, lat]) => ({ x: (lng + 180) / 360, y: (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360, meterInMercatorCoordinateUnits: () => 1 / 40075016.7 / Math.cos(lat * Math.PI / 180) });
  const gl = new Proxy({}, { get: (_, name) => name === 'getShaderParameter' ? () => true : () => ({}) });
  const Depth = buildingDepthClass({ cityOn: () => false, map, PHONE: true, maplibregl: { MercatorCoordinate: { fromLngLat: lngLatToMerc } }, live: {}, triangulate: () => null }), depth = new Depth(gl);
  const before = () => {   // 옛 셈: 화면의 건물을 모두 다시 푼다
    const O = lngLatToMerc(centre), mpu = O.meterInMercatorCoordinateUnits(), out = [], roofs = [], X = l => (l + 180) / 360 - O.x, Y = a => (180 - 180 / Math.PI * Math.log(Math.tan(Math.PI / 4 + a * Math.PI / 360))) / 360 - O.y;
    const near = nearBox({ west: centre[0] - .002, east: centre[0] + .002, south: centre[1] - .002, north: centre[1] + .002 }, 400);
    for (const { features } of tiles.values()) for (const f of features) {
      const g = f.geometry, top = (buildingHeightM(f.properties) || 10) * mpu, base = buildingBaseM(f.properties) * mpu; if (top <= base) continue;
      for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) {
        const rings = []; let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
        for (const line of poly) { if (!line.length || !near(line)) continue; rings.push(out.length);
          for (let i = 0; i + 1 < line.length; i++) { const x0 = X(line[i][0]), y0 = Y(line[i][1]), x1 = X(line[i + 1][0]), y1 = Y(line[i + 1][1]); bx0 = Math.min(bx0, x0); by0 = Math.min(by0, y0); bx1 = Math.max(bx1, x0); by1 = Math.max(by1, y0);
            out.push(x0, y0, base, x1, y1, base, x1, y1, top, x0, y0, base, x1, y1, top, x0, y0, top) } }
        if (rings.length) roofs.push({ top, rings, to: out.length, box: [bx0, by0, bx1, by1] });
      }
    }
    return { walls: new Float32Array(out), roofs };
  };
  const check = () => { depth.rebuild(); const old = before(); assert.ok(old.roofs.length > 5, `건물 ${old.roofs.length}`); assert.deepEqual(depth.walls, old.walls); assert.deepEqual(depth.roofs, old.roofs); assert.equal(depth.n, old.walls.length / 3) };
  check(); assert.equal(decoded, 3);
  centre = [LNG + .003, LAT - .002]; check(); assert.equal(decoded, 3, '같은 타일은 다시 풀지 않는다');
  tiles.delete('a'); put('d'); check(); assert.equal(decoded, 4, '새 타일만 푼다');
});

test('건물 이름: 타일마다 고른 것을 되써 합쳐도 한 번에 고른 것과 같다', async () => {
  const { buildingNamePoints, buildingNameSpots, mergeNameSpots, buildingLabel } = await import('../web/map/building_props.mts'), random = seeded(33);
  const label = name => name.startsWith('숨김') ? null : buildingLabel(name), names = ['한빛빌딩', '푸른타워', '숨김건물', '새봄상가', '101동', ''];
  const tiles = Array.from({ length: 6 }, () => Array.from({ length: 80 }, () => { const lng = 127.02 + (random() - .5) * .02, lat = 37.5 + (random() - .5) * .02, size = .0001 + random() * .0004;
    const ring = [[lng, lat], [lng + size, lat], [lng + size, lat + size], [lng, lat + size], [lng, lat]];
    return { properties: { name: names[Math.floor(random() * names.length)] }, geometry: random() < .2 ? { type: 'MultiPolygon', coordinates: [[ring], [ring.map(([x, y]) => [x + .001, y])]] } : { type: 'Polygon', coordinates: [ring] } } }));
  const kept = tiles.map(buildingNameSpots); let most = 0;
  for (let k = 0; k < 20; k++) { const west = 127.01 + random() * .01, south = 37.49 + random() * .01, box = { west, east: west + .008, south, north: south + .008 };
    const together = buildingNamePoints(tiles.flat(), box, label), apart = mergeNameSpots(kept, box, label); assert.deepEqual(apart, together); most = Math.max(most, apart.length) }
  assert.ok(most > 5, `이름 ${most}`);
});
