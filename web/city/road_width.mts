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
export interface RoadAreaIndex { areas:RoadArea[]; grid:Map<string, number[]>; cell:number }
export interface MeasuredRoad { width:number; sidewalk:number; total:number; half:boolean; area:number }   // area: 가장 길게 지난 면 번호

const CELL = 40;
const key = (cx:number, cy:number) => cx + ',' + cy;

// 면 목록 → 격자(한 칸 40 m). w 가 없거나 0 이하인 면은 뺀다
export function roadAreaIndex(polys:Iterable<{ rings:XY[][]; w:number }>):RoadAreaIndex {
  const areas:RoadArea[] = [], grid = new Map<string, number[]>();
  for (const p of polys) {
    if (!(p.w > 0) || !p.rings[0]?.length) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const pt of p.rings[0]) { x0 = Math.min(x0, pt[0]!); y0 = Math.min(y0, pt[1]!); x1 = Math.max(x1, pt[0]!); y1 = Math.max(y1, pt[1]!) }
    const id = areas.length; areas.push({ rings: p.rings, w: p.w, box: [x0, y0, x1, y1] });
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
      const k = key(cx, cy); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(id);
    }
  }
  return { areas, grid, cell: CELL };
}

// 점이 면 안인가(짝홀 — 구멍 고리도 같이 센다)
function inside(x:number, y:number, rings:XY[][]):boolean {
  let hit = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const yi = r[i]![1]!, yj = r[j]![1]!;
    if ((yi > y) !== (yj > y) && x < (r[j]![0]! - r[i]![0]!) * (y - yi) / (yj - yi) + r[i]![0]!) hit = !hit;
  }
  return hit;
}
// 그 점을 담은 면 번호(여럿이면 w 가 큰 것 — 구 경계에서 겹친 면) · 없으면 -1
export function areaAt(index:RoadAreaIndex, x:number, y:number):number {
  let best = -1;
  for (const id of index.grid.get(key(Math.floor(x / index.cell), Math.floor(y / index.cell))) || []) {
    const A = index.areas[id]!, b = A.box;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3] || !inside(x, y, A.rings)) continue;
    if (best < 0 || A.w > index.areas[best]!.w) best = id;
  }
  return best;
}

const STEP = 4;   // 줄 위 점 간격(m)
// 줄 하나가 가장 길게 지나간 면 번호(-1: 면 밖). 양 끝에서 trim m 는 교차로라 뺀다(짧은 줄은 가운데 반만)
function mainArea(index:RoadAreaIndex, pts:readonly XY[]):number {
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + Math.hypot(pts[i]![0]! - pts[i - 1]![0]!, pts[i]![1]! - pts[i - 1]![1]!));
  const len = cum[cum.length - 1]!; if (!(len > 0)) return -1;
  const trim = Math.min(12, len / 4), count = new Map<number, number>();
  let seg = 1;
  for (let s = trim; s <= len - trim + 1e-9; s += STEP) {
    while (seg < pts.length - 1 && cum[seg]! < s) seg++;
    const a = pts[seg - 1]!, b = pts[seg]!, span = cum[seg]! - cum[seg - 1]! || 1, u = (s - cum[seg - 1]!) / span;
    const id = areaAt(index, a[0]! + (b[0]! - a[0]!) * u, a[1]! + (b[1]! - a[1]!) * u);
    if (id >= 0) count.set(id, (count.get(id) || 0) + 1);
  }
  let best = -1, most = 0;
  for (const [id, n] of count) if (n > most || (n === most && index.areas[id]!.w > index.areas[best]!.w)) { best = id; most = n }
  return best;
}

// 줄마다 잰 폭: width 차도(차 · 차로가 쓰는 폭) · sidewalk 한쪽 인도 띠 · total 그 줄 몫의 면 폭 · half 오가는 길의 한쪽(면 하나를 둘이 나눔).
// half 는 같은 면을 쓰는 한쪽 방향 줄 가운데 반대로 가는 짝이 있을 때만(같은 방향으로 이어진 토막끼리는 한 길이다).
// 면 밖 줄(수도권 밖 · 자료 없는 길)은 null — 부르는 쪽이 등급 폭을 그대로 쓴다
export function measureLines(index:RoadAreaIndex, lines:readonly { pts:readonly XY[]; oneway?:number }[]):(MeasuredRoad | null)[] {
  const main = lines.map(l => mainArea(index, l.pts)), byArea = new Map<number, [number, number][]>();
  // 한쪽 방향 줄의 가는 방향(처음 → 끝, oneway -1 은 거꾸로)
  lines.forEach((l, i) => {
    const id = main[i]!, a = l.pts[0], b = l.pts[l.pts.length - 1]; if (!l.oneway || id < 0 || !a || !b) return;
    const sign = Math.sign(l.oneway), list = byArea.get(id) ?? []; list.push([(b[0]! - a[0]!) * sign, (b[1]! - a[1]!) * sign]); byArea.set(id, list);
  });
  return lines.map((l, i) => {
    const id = main[i]!; if (id < 0) return null;
    const a = l.pts[0]!, b = l.pts[l.pts.length - 1]!, sign = Math.sign(l.oneway || 0), dx = (b[0]! - a[0]!) * sign, dy = (b[1]! - a[1]!) * sign;
    const half = !!l.oneway && (byArea.get(id) ?? []).some(([ox, oy]) => dx * ox + dy * oy < 0);
    const w = index.areas[id]!.w, total = half ? w / 2 : w, sidewalk = kerbBand(w);
    return { width: Math.max(MIN_CARRIAGE, total - (half ? 1 : 2) * sidewalk), sidewalk, total, half, area: id };   // 한쪽 몫은 바깥 인도 하나만(가운데는 맞은편 차도)
  });
}

export default { kerbBand, laneCount, roadAreaIndex, areaAt, measureLines, KERB };
