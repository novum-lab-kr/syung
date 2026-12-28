// 롤러코스터 선로 재기(make.mjs 가 쓴다): 선로가 화면에 서는 건물을 뚫는 자리 · 선로끼리 서로 뚫는 역 사이. 브라우저 없이 자료만 셈한다.
// 선로(track) = {edges:[{id, line, lo, hi, L, mu, loop, off, ex, n, pts:[[x, y, h, roll, 옆 x, 옆 y] m]}], deck:{lane, body}} — make.mjs 의 readTrack 이 화면에서 뽑는다
import { mergeBuildingTiles } from '../../web/map/building_merge.mts';
import { buildingHeightM } from '../../web/map/building_props.mts';
import { readLayer, ringsOf } from '../../web/map/real_roads.mts';

export const ZOOM = 17;   // 상판 폭 · 두께를 재는 줌(가까이서 보는 보통 줌)
const LAT = 37.53, TILE_ZOOM = 14, TILES = 2 ** TILE_ZOOM, EXTENT = 4096;
const UNKNOWN_M = 9;      // 높이를 모르는 건물이 화면에 서는 기본 높이
const FLAT_M = 110;       // 승강장 평평한 구간(geometry.mts COASTER_FLAT) — 그 안은 올리지 않으니 적지 않는다

// 상판 반폭 · 두께 m(두께 = 3 px 이상 · 실물 1.8 m 이상 7 px 까지)
export function deckSize({ lane, body }) {
  const mpp = 40075016.685578488 * Math.cos(LAT * Math.PI / 180) / (512 * 2 ** ZOOM);
  return { mpp, half: (lane + body / 2) * mpp, depth: Math.max(3, Math.min(7, 1.8 / mpp)) * mpp };
}

// ── 건물을 뚫는 자리 ──
// 면 하나 = 바깥 고리 + 그 안의 빈 고리(바깥은 첫 고리와 도는 방향이 같다)
const signedArea = ring => ring.reduce((sum, [x, y], at) => at ? sum + ring[at - 1][0] * y - x * ring[at - 1][1] : 0, 0) / 2;
function splitPolygons(rings) {
  const out = []; let outer = 0;
  for (const ring of rings) { const sign = Math.sign(signedArea(ring)); if (!sign) continue; outer ||= sign; if (sign === outer) out.push([ring]); else out.at(-1).push(ring) }
  return out;
}
function inside(rings, x, y) {
  let odd = false;
  for (const ring of rings) for (let at = 1; at < ring.length; at++) {
    const [ax, ay] = ring[at - 1], [bx, by] = ring[at];
    if ((ay <= y) !== (by <= y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) odd = !odd;
  }
  return odd;
}
// 상판(가운데 · 양옆 다섯 줄)의 밑면이 건물 꼭대기보다 낮은 표본을 모두 준다: {edge 번호, i 표본 번호, s m, top 건물 꼭대기 m}
//  only(역 사이 번호 Set)를 주면 그 역 사이만 잰다. tileOf(x, y) → [국토부 타일, OpenFreeMap 타일] — 화면과 같은 합치기(map/building_merge.mts)를 거친다
export async function pierced(track, tileOf, only) {
  const { half, depth } = deckSize(track.deck), tiles = new Map(), found = new Map(), CELL = 64;
  track.edges.forEach((edge, number) => { if (only && !only.has(number)) return; edge.pts.forEach((point, i) => {
    for (const across of [-1, -.5, 0, .5, 1]) {
      const x = (point[0] + point[4] * across * half) * edge.mu * TILES, y = (point[1] + point[5] * across * half) * edge.mu * TILES, key = `${Math.floor(x)}/${Math.floor(y)}`;
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push({ x: x % 1 * EXTENT, y: y % 1 * EXTENT, low: point[2] - depth, number, i });
    }
  }) });
  const keys = [...tiles.keys()];
  const scan = async key => {
    const [own, extra] = await tileOf(...key.split('/').map(Number));
    if (!own.length) return;
    const cells = new Map(), feats = readLayer(extra.length ? mergeBuildingTiles(own, extra) : own, 'building').feats;
    for (const spot of tiles.get(key)) { const cell = `${Math.floor(spot.x / CELL)},${Math.floor(spot.y / CELL)}`; if (!cells.has(cell)) cells.set(cell, []); cells.get(cell).push(spot) }
    for (const feat of feats) {
      if (feat.type !== 3) continue;
      const height = buildingHeightM(feat.props), top = Number.isFinite(height) ? height : UNKNOWN_M;
      for (const rings of splitPolygons(ringsOf(feat.geom))) {
        const xs = rings[0].map(([x]) => x), ys = rings[0].map(([, y]) => y);
        for (let col = Math.floor(Math.min(...xs) / CELL); col <= Math.max(...xs) / CELL; col++) for (let row = Math.floor(Math.min(...ys) / CELL); row <= Math.max(...ys) / CELL; row++) for (const spot of cells.get(`${col},${row}`) ?? []) {
          if (spot.low >= top || !inside(rings, spot.x, spot.y)) continue;
          const id = `${spot.number}:${spot.i}`, edge = track.edges[spot.number];
          if (top > (found.get(id)?.top ?? 0)) found.set(id, { edge: spot.number, i: spot.i, s: spot.i * edge.L / edge.n, top });
        }
      }
    }
  };
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < keys.length) await scan(keys[next++]) }));
  return [...found.values()];
}
// 뚫는 표본 → 역 사이마다 [시작 m, 끝 m, 꼭대기 m](높이가 1 m 안으로 같은 이웃 표본은 잇는다). 승강장 평평한 구간과 고리(루프) 안은 뺀다
export function spotList(track, hits) {
  const edges = {};
  for (const [number, edge] of track.edges.entries()) {
    const own = hits.filter(hit => hit.edge === number && Math.min(hit.s, edge.L - hit.s) > FLAT_M && !(edge.loop && Math.abs(hit.s - edge.L / 2) < edge.loop / 2)).sort((one, two) => one.s - two.s), runs = [];
    for (const { s, top } of own) { const last = runs.at(-1); if (last && s - last[1] <= 6 && Math.abs(last[2] - top) < 1) { last[1] = s; last[2] = Math.max(last[2], top) } else runs.push([s, s, top]) }
    if (runs.length) edges[edge.id] = { L: Math.round(edge.L), at: runs.map(([from, to, top]) => [Math.floor(from), Math.ceil(to), Math.ceil(top)]) };
  }
  return edges;
}

// ── 선로끼리 뚫는 역 사이 ──
const dot = (one, two) => one[0] * two[0] + one[1] * two[1] + one[2] * two[2], minus = (one, two) => one.map((value, axis) => value - two[axis]);
const cross = (one, two) => [one[1] * two[2] - one[2] * two[1], one[2] * two[0] - one[0] * two[2], one[0] * two[1] - one[1] * two[0]];
const unit = vector => { const length = Math.hypot(...vector) || 1; return vector.map(value => value / length) };
// 선로 한 조각을 상판 폭 · 거더 두께의 상자로: 가운데 c · 세 축 axes · 세 반길이 e. 거더는 레일 아래(고리 안에서는 바깥쪽)로 매달린다
function boxOf(one, two, { half, depth }, shift, outward) {
  const from = [one[0] + one[4] * shift, one[1] + one[5] * shift, one[2]], to = [two[0] + two[4] * shift, two[1] + two[5] * shift, two[2]], along = minus(to, from), ahead = unit(along);
  const flat = [one[4], one[5], 0], lean = dot(flat, ahead); let right = unit(flat.map((value, axis) => value - lean * ahead[axis])), up = cross(ahead, right);
  if (one[3]) { const cos = Math.cos(one[3]), sin = Math.sin(one[3]); [right, up] = [right.map((value, axis) => cos * value + sin * up[axis]), up.map((value, axis) => cos * value - sin * right[axis])] }
  const centre = from.map((value, axis) => (value + to[axis]) / 2), sign = dot(up, outward(centre)) < 0 ? -1 : 1;
  return { c: centre.map((value, axis) => value + sign * up[axis] * depth / 2), axes: [ahead, right, up], e: [Math.hypot(...along) / 2, half, depth / 2] };
}
// 두 상자가 겹치나(분리축)
function overlap(one, two) {
  const apart = minus(two.c, one.c), axes = [...one.axes, ...two.axes];
  for (const mine of one.axes) for (const other of two.axes) { const axis = cross(mine, other); if (Math.hypot(...axis) > 1e-6) axes.push(unit(axis)) }
  return axes.every(axis => { let reach = 0; for (let k = 0; k < 3; k++) reach += one.e[k] * Math.abs(dot(one.axes[k], axis)) + two.e[k] * Math.abs(dot(two.axes[k], axis)); return Math.abs(dot(apart, axis)) <= reach - .01 });
}
// 서로 뚫는 다른 역 사이 짝 → Map('id × id', [id, id]). 둘 다 상판 위인 곳은 원래 나란한 고가라 뺀다
export function crossingPairs(track) {
  const size = deckSize(track.deck), CELL = 40, cells = new Map(), pairs = new Map(), scale0 = track.edges[0].mu;
  for (const edge of track.edges) {
    const step = Math.max(1, Math.round(4 / (edge.L / edge.n))), scale = edge.mu / scale0, at = edge.pts.map(point => [point[0] * scale, point[1] * scale, ...point.slice(2)]), middle = at[edge.n >> 1];
    for (let i = 0; i + 1 < edge.n; i += step) {
      const s = i * edge.L / edge.n, looping = edge.loop && Math.abs(s - edge.L / 2) < edge.loop / 2;
      const box = boxOf(at[i], at[Math.min(edge.n, i + step)], size, (edge.off || 0) * size.mpp, centre => looping ? [centre[0] - middle[0], centre[1] - middle[1], centre[2] - middle[2] + edge.loop / (80 / 38)] : [0, 0, -1]);
      Object.assign(box, { id: edge.id, deck: edge.ex[Math.round(s / edge.L * (edge.ex.length - 1))] <= .4 && !looping });
      const key = `${Math.floor(at[i][0] / CELL)},${Math.floor(at[i][1] / CELL)}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(box);
    }
  }
  for (const [key, list] of cells) {
    const [x, y] = key.split(',').map(Number);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const other of cells.get(`${x + dx},${y + dy}`) ?? []) for (const box of list) {
      if (box.id >= other.id || box.deck && other.deck || pairs.has(`${box.id} × ${other.id}`)) continue;
      if (Math.hypot(...minus(box.c, other.c)) <= 2 * size.half + 6 && overlap(box, other)) pairs.set(`${box.id} × ${other.id}`, [box.id, other.id]);
    }
  }
  return pairs;
}
