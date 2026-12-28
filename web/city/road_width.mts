// 실폭도로 면(행정안전부 도로명주소 실폭도로 — 서버 /api/roads, 층 road · 칸 w)에서 OFM 도로 중심선의 폭을 잰다.
// 심시티 지도 그리기(map/real_roads.mts 의 길 선 굵기 · 인도) · 도시 생활(city/life.mts 차 · 사람 · 나무) · 버스(bus/roads.mts)가 같은 셈을 쓴다 —
// 셋이 다른 폭을 쓰면 차가 인도로, 사람이 차도로 나간다.
//
//   const areas = roadAreaIndex(polys);                    // polys: [{rings:[[x,y]…]…, w}] — 미터 평면(부르는 쪽 좌표 그대로)
//   const got = measureLines(areas, lines);                // lines: [{pts, oneway}] → 줄마다 {width, sidewalk} | null(면 밖)
//
// 면은 인도까지 든 길 한 토막이다(교차로에서 잘림). 폭 w 는 서버가 넓이 · 둘레로 푼 값이라 곧은 토막은 실제에 가깝고
// 교차로 토막은 작게 나온다 — 그래서 줄 위 점마다 그 점을 담은 면의 w 를 세어 가장 길게 지나간 토막의 값을 쓴다(끝 근처는 교차로라 뺀다).
// OFM 큰길은 한쪽 방향 선 둘(오가는 차로 따로)인데 면은 하나다 — 한 면이 한쪽 방향 선 둘의 몫이면 그 선은 w 의 반을 쓴다.

type XY = readonly number[] | readonly [number, number, ...unknown[]];

// 인도 띠 폭(m): 좁은 골목(8 m 미만)은 인도가 없다. 그 위는 폭에 따라 1.5 m 부터 넓어지다 8 m 에서 멈춘다
// (강남대로 면 약 54 m → 띠 8 m · 차도 약 38 m — 실제 차도 약 35 m). 띠는 시안으로 정한다(계획서 D2)
export const KERB = { minW: 8, baseM: 1.5, perM: .15, maxM: 8 };
export const kerbBand = (w:number):number => w < KERB.minW ? 0 : Math.min(KERB.maxM, KERB.baseM + (w - KERB.minW) * KERB.perM);
// 차로 수(city/life.mts · bus/roads.mts laneCount 와 같은 셈): 오가는 길은 한쪽 차로 수, 한쪽 방향 길은 그 폭 전체의 차로 수
export const laneCount = (width:number, oneway:boolean):number => oneway ? (width < 7 ? 1 : Math.max(2, 2 * Math.round(width / 6.6))) : Math.max(1, Math.round(width / 3.5 / 2));
const MIN_CARRIAGE = 2.5;   // 차가 다니는 폭의 바닥(m) — 이보다 좁게 재지면 이 값

export interface RoadArea { rings:XY[][]; w:number; box:[number, number, number, number] }
// flat: 면마다 고리를 [x, y, x, y …] 로 편 것(안 판정이 점마다 도니 배열 속 배열을 거치지 않게 — 처음 물을 때 만든다)
export interface RoadAreaIndex { areas:RoadArea[]; grid:Map<number, number[]>; cell:number; flat:(Float64Array[] | undefined)[] }
// area: 가장 길게 지난 면 번호 · off: 차도 가운데가 선에서 비켜난 거리(m) · outer: 인도가 있는 쪽(0 = 양쪽, ±1 = 한쪽만).
//  off · outer 의 + 는 선 방향(점 차례) (dx, dy) 의 (−dy, dx) 쪽 — city/traffic.mts poseAt 의 offset 과 같은 쪽(지도 타일 좌표로는 선 방향 오른쪽)
export interface MeasuredRoad { width:number; sidewalk:number; total:number; half:boolean; area:number; off:number; outer:number }

const CELL = 40;
const key = (cx:number, cy:number) => (cx + 1e6) * 2e6 + cy + 1e6;   // 칸 → 숫자 하나: 점마다 글자를 만들지 않는다(칸 번호가 ±1e6 = 4만 km 안이라 겹치지 않는다)

// 면 목록 → 격자(한 칸 40 m). w 가 없거나 0 이하인 면은 뺀다
export function roadAreaIndex(polys:Iterable<{ rings:XY[][]; w:number }>):RoadAreaIndex {
  const areas:RoadArea[] = [], grid = new Map<number, number[]>();
  for (const p of polys) {
    if (!(p.w > 0) || !p.rings[0]?.length) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const ring of p.rings) for (const pt of ring) { x0 = Math.min(x0, pt[0]!); y0 = Math.min(y0, pt[1]!); x1 = Math.max(x1, pt[0]!); y1 = Math.max(y1, pt[1]!) }   // 고리 모두(MultiPolygon 을 고리 목록 하나로 넘기는 쪽도 있다)
    const id = areas.length; areas.push({ rings: p.rings, w: p.w, box: [x0, y0, x1, y1] });
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
      const k = key(cx, cy); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(id);
    }
  }
  return { areas, grid, cell: CELL, flat: [] };
}

// 점이 면 안인가(짝홀 — 구멍 고리도 같이 센다)
function inside(x:number, y:number, rings:readonly Float64Array[]):boolean {
  let hit = false;
  for (const r of rings) {
    let xj = r[r.length - 2]!, yj = r[r.length - 1]!;
    for (let i = 0; i < r.length; i += 2) {
      const xi = r[i]!, yi = r[i + 1]!;
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
      xj = xi; yj = yi;
    }
  }
  return hit;
}
function flatRings(index:RoadAreaIndex, id:number):Float64Array[] {
  return index.flat[id] ??= index.areas[id]!.rings.map(ring => { const out = new Float64Array(ring.length * 2); ring.forEach((pt, i) => { out[i * 2] = pt[0]!; out[i * 2 + 1] = pt[1]! }); return out });
}
// 그 점을 담은 면 번호(여럿이면 w 가 큰 것 — 구 경계에서 겹친 면) · 없으면 -1
export function areaAt(index:RoadAreaIndex, x:number, y:number):number {
  return areaIn(index, index.grid.get(key(Math.floor(x / index.cell), Math.floor(y / index.cell))), x, y);
}
// 그 격자 칸의 면들 가운데서(면이 없는 칸은 undefined). 지금 답보다 w 가 크지 않은 면은 안인지 볼 것도 없다
function areaIn(index:RoadAreaIndex, ids:readonly number[] | undefined, x:number, y:number):number {
  let best = -1, wide = 0; if (!ids) return best;
  for (const id of ids) {
    const A = index.areas[id]!, b = A.box;
    if ((best >= 0 && !(A.w > wide)) || x < b[0] || x > b[2] || y < b[1] || y > b[3] || !inside(x, y, flatRings(index, id))) continue;
    best = id; wide = A.w;
  }
  return best;
}

const STEP = 4;   // 줄 위 점 간격(m)
// 줄 하나가 가장 길게 지나간 면 번호(-1: 면 밖). 양 끝에서 trim m 는 교차로라 뺀다(짧은 줄은 가운데 반만)
function mainArea(index:RoadAreaIndex, pts:readonly XY[]):number {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0]! - pts[i - 1]![0]!, pts[i]![1]! - pts[i - 1]![1]!));
  const len = cum[cum.length - 1]!; if (!(len > 0)) return -1;
  const trim = Math.min(12, len / 4), count = new Map<number, number>();
  let seg = 1, cellX = NaN, cellY = NaN, ids:readonly number[] | undefined;   // 점 간격(4 m)이 칸(40 m)보다 짧아 앞 점과 같은 칸이 많다 — 칸을 다시 찾지 않는다
  for (let s = trim; s <= len - trim + 1e-9; s += STEP) {
    while (seg < pts.length - 1 && cum[seg]! < s) seg++;
    const a = pts[seg - 1]!, b = pts[seg]!, span = cum[seg]! - cum[seg - 1]! || 1, u = (s - cum[seg - 1]!) / span;
    const x = a[0]! + (b[0]! - a[0]!) * u, y = a[1]! + (b[1]! - a[1]!) * u, cx = Math.floor(x / index.cell), cy = Math.floor(y / index.cell);
    if (cx !== cellX || cy !== cellY) { cellX = cx; cellY = cy; ids = index.grid.get(key(cx, cy)) }
    const id = areaIn(index, ids, x, y);
    if (id >= 0) count.set(id, (count.get(id) || 0) + 1);
  }
  let best = -1, most = 0;
  for (const [id, n] of count) if (n > most || (n === most && index.areas[id]!.w > index.areas[best]!.w)) { best = id; most = n }
  return best;
}

// 줄마다 잰 폭: width 차도(차 · 차로가 쓰는 폭) · sidewalk 한쪽 인도 띠 · total 그 줄 몫의 면 폭 · half 오가는 길의 한쪽(면 하나를 둘이 나눔).
// half 는 같은 면을 쓰는 한쪽 방향 줄 가운데 반대로 가는 짝이 있을 때만(같은 방향으로 이어진 토막끼리는 한 길이다).
// 반쪽 줄은 두 줄 사이 가운데까지가 제 몫이라 차도를 짝 쪽으로 밀고(off) 인도는 바깥쪽에만(outer) — 선 가운데로 두면 두 차도 사이가 비고
//  안쪽 인도가 길 한복판에 선다(낙원상가 앞 삼일대로 — 선 사이 9~12 m · 차도 8.2 m). 미는 폭은 차도 반 폭까지(선이 늘 차도 안 — 차는 선을 따라 달린다).
//  지도(map/real_roads.mts) · 도시 생활 · 버스가 이 값을 같이 쓴다.
// 면 밖 줄(수도권 밖 · 자료 없는 길)은 null — 부르는 쪽이 등급 폭을 그대로 쓴다
type Line = { pts:readonly XY[]; oneway?:number };
export function measureLines(index:RoadAreaIndex, lines:readonly Line[]):(MeasuredRoad | null)[] {
  const main = lines.map(l => mainArea(index, l.pts)), byArea = new Map<number, [number, number][]>();
  // 한쪽 방향 줄의 가는 방향(처음 → 끝, oneway -1 은 거꾸로)
  lines.forEach((l, i) => {
    const id = main[i]!, a = l.pts[0], b = l.pts[l.pts.length - 1]; if (!l.oneway || id < 0 || !a || !b) return;
    const sign = Math.sign(l.oneway), list = byArea.get(id) ?? []; list.push([(b[0]! - a[0]!) * sign, (b[1]! - a[1]!) * sign]); byArea.set(id, list);
  });
  const got = lines.map((l, i):MeasuredRoad | null => {
    const id = main[i]!; if (id < 0) return null;
    const [dx, dy] = heading(l);
    const half = !!l.oneway && (byArea.get(id) ?? []).some(([ox, oy]) => dx * ox + dy * oy < 0);
    const w = index.areas[id]!.w, total = half ? w / 2 : w, sidewalk = kerbBand(w);
    return { width: Math.max(MIN_CARRIAGE, total - (half ? 1 : 2) * sidewalk), sidewalk, total, half, area: id, off: 0, outer: 0 };   // 한쪽 몫은 바깥 인도 하나만(가운데는 맞은편 차도)
  });
  // 반쪽 줄: 같은 면 · 반대로 가는 짝 줄까지의 거리(줄 길이 1/4 · 1/2 · 3/4 자리의 가운데 값)와 짝이 있는 쪽으로 off · outer
  const halves = new Map<number, number[]>();
  got.forEach((m, i) => { if (m?.half) { const list = halves.get(m.area) ?? []; list.push(i); halves.set(m.area, list) } });
  for (const list of halves.values()) for (const i of list) {
    const m = got[i]!, [dx, dy] = heading(lines[i]!);
    const partners = list.filter(j => j !== i && (([ox, oy]) => dx * ox + dy * oy < 0)(heading(lines[j]!))).map(j => lines[j]!.pts);
    if (!partners.length) continue;
    const near = [.25, .5, .75].map(u => nearestSide(lines[i]!.pts, u, partners)).filter((x):x is [number, number] => !!x).sort((x, y) => x[0] - y[0]);
    const mid = near[near.length >> 1]; if (!mid) continue;
    const [dist, side] = mid;
    // 짝이 차도 두 배보다 멀면(선 사이가 넓은 교차로 · 갈라진 큰길) 안쪽 끝을 두 선 가운데까지 차도로 넓힌다 — 선은 바깥 끝에 둔다.
    //  예전에는 미는 폭을 차도 반 폭에서 잘라 두 차도 사이가 바닥색 띠로 남았다(2026-12-14 사용자 「다 차도인데 인도 색상이 입혀졌어」 · 망우로×동일로).
    //  짝이 면 폭보다 멀면(큰 면 하나에 멀리 떨어진 두 길) 사이는 그 길 차도가 아니니 넓히지 않는다 — 상한 없이 넓히니 수백 m 가 나왔다(리뷰)
    if (dist > 2 * m.width && dist <= index.areas[m.area]!.w) m.width = dist / 2;
    const push = Math.max(-m.width / 2, Math.min(m.width / 2, m.width / 2 - dist / 2));
    m.off = -side * push; m.outer = -side;   // 짝이 + 쪽(side +1)이면 바깥은 − 쪽
  }
  return got;
}
// 줄이 가는 방향(처음 → 끝 · oneway -1 은 거꾸로)
function heading(l:Line):[number, number] {
  const a = l.pts[0]!, b = l.pts[l.pts.length - 1]!, sign = Math.sign(l.oneway || 0) || 1;
  return [(b[0]! - a[0]!) * sign, (b[1]! - a[1]!) * sign];
}
// 줄 길이 u 자리 점에서 가장 가까운 짝 줄까지 거리와 그 짝이 (−dy, dx) 쪽(+1)인지 반대쪽(−1)인지 · 짝이 없으면 null
function nearestSide(pts:readonly XY[], u:number, partners:readonly (readonly XY[])[]):[number, number] | null {
  let at:[number, number, number, number] | null = null;   // 점 x, y · 방향 dx, dy
  let left = 0; for (let i = 1; i < pts.length; i++) left += Math.hypot(pts[i]![0]! - pts[i - 1]![0]!, pts[i]![1]! - pts[i - 1]![1]!);
  left *= u;
  for (let i = 1; i < pts.length && !at; i++) {
    const a = pts[i - 1]!, b = pts[i]!, len = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
    if (left <= len || i === pts.length - 1) { const t = len ? Math.min(1, left / len) : 0; at = [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, b[0]! - a[0]!, b[1]! - a[1]!] }
    left -= len;
  }
  if (!at) return null;
  const [x, y, dx, dy] = at; let best:[number, number] | null = null;
  for (const line of partners) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, ex = b[0]! - a[0]!, ey = b[1]! - a[1]!, ll = ex * ex + ey * ey;
    const t = ll ? Math.max(0, Math.min(1, ((x - a[0]!) * ex + (y - a[1]!) * ey) / ll)) : 0, px = a[0]! + ex * t - x, py = a[1]! + ey * t - y, d = Math.hypot(px, py);
    if (!best || d < best[0]) best = [d, Math.sign(px * -dy + py * dx) || 1];
  }
  return best;
}

export default { kerbBand, laneCount, roadAreaIndex, areaAt, measureLines, KERB };
