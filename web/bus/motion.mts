// Bus geometry in local metres. Pure functions: no MapLibre, DOM, clock or network.
const M = 111320;
// [경도, 위도] · 지역 미터 [x, y]
export type LngLatPt = [number, number];
type XY = [number, number];
export type Box = [number, number, number, number];
// 노선 선 하나: 꼭짓점 · 지역 미터 · 누적 거리(m) · 전체 길이 · 기준점 · 경도 1도의 m · 경계 상자
export interface BusPath { points:LngLatPt[]; xy:XY[]; distances:Float64Array; total:number; origin:LngLatPt; kx:number; bbox:Box }
export interface BusPoint { coordinate:LngLatPt; heading:number; distance:number }
export interface BusPass { distance:number; error:number }
export interface BusSnap extends BusPass { score:number; segment:number; heading:number }
// leave: 멀리 바로잡은 움직임이면 방금까지 그리던 자리(m) — 그 자리에서 흐려지고 새 자리에서 나타난다(busFade)
// 화면의 움직임: from → to(m)를 startedAt 부터 duration ms 동안
// track: 시각마다 있을 자리(startedAt 부터 ms · m, 앞으로만) — 있으면 from → to 를 고르게 잇지 않고 이것을 따라간다(followBusPace)
export interface BusMotion { from:number; to:number; startedAt:number; duration:number; track?:readonly { t:number; d:number }[]; leave?:number }
const clamp = (n:number, lo:number, hi:number) => Math.max(lo, Math.min(hi, n));
export const validCoordinate = (p:unknown):p is LngLatPt => Array.isArray(p) && p.length >= 2 &&
  Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85;
export const intersects = (a:Readonly<Box> | null | undefined, b:Readonly<Box> | null | undefined) => !!a && !!b && a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export const contains = (box:Readonly<Box>, p:Readonly<LngLatPt>) => p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3];

export function buildBusPath(coordinates:unknown):BusPath | null {
  // Do not join across broken coordinates: that would invent a road through a gap.
  if (!Array.isArray(coordinates) || coordinates.length < 2 || !coordinates.every(validCoordinate)) return null;
  const points = coordinates.filter((p, i) => !i || p[0] !== coordinates[i - 1]![0] || p[1] !== coordinates[i - 1]![1]);
  if (points.length < 2) return null;
  const origin = points[0]!, kx = M * Math.cos(origin[1] * Math.PI / 180);
  const xy = points.map((p):XY => [(p[0] - origin[0]) * kx, (p[1] - origin[1]) * M]);
  const distances = new Float64Array(points.length), bbox:Box = [Infinity, Infinity, -Infinity, -Infinity];
  points.forEach((p, i) => {
    if (i) distances[i] = distances[i - 1]! + Math.hypot(xy[i]![0] - xy[i - 1]![0], xy[i]![1] - xy[i - 1]![1]);
    bbox[0] = Math.min(bbox[0], p[0]); bbox[1] = Math.min(bbox[1], p[1]);
    bbox[2] = Math.max(bbox[2], p[0]); bbox[3] = Math.max(bbox[3], p[1]);
  });
  return {points, xy, distances, total: distances[points.length - 1]!, origin, kx, bbox};
}

export function busPointAt(path:BusPath, distance:number, direction = 1):BusPoint {
  const s = clamp(distance, 0, path.total);
  let lo = 0, hi = path.points.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (path.distances[mid]! <= s) lo = mid; else hi = mid; }
  const a = path.points[lo]!, b = path.points[hi]!, length = path.distances[hi]! - path.distances[lo]!;
  const t = length ? (s - path.distances[lo]!) / length : 0;
  const dx = (b[0] - a[0]) * path.kx * direction, dy = (b[1] - a[1]) * M * direction;
  return {coordinate: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
    heading: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360, distance: s};
}

// 선의 from ~ to(m) 구간만: 양 끝은 그 거리의 점, 가운데는 원래 꼭짓점
export function busPathSlice(path:BusPath, from:number, to:number) {
  const a = clamp(from, 0, path.total), b = clamp(to, a, path.total), out = [busPointAt(path, a).coordinate];
  for (let i = 0; i < path.points.length; i++) if (path.distances[i]! > a && path.distances[i]! < b) out.push(path.points[i]!);
  out.push(busPointAt(path, b).coordinate);
  return out;
}

// 점이 선을 지나는 자리마다 가장 가까운 곳 하나씩(오가는 노선은 같은 정류장을 두 번 지난다): [{distance, error}]
// 선을 따라 점까지의 거리가 골짜기를 이룰 때마다 한 번 — 회차해 같은 길을 되돌아와도 회차점에서 rise m 넘게 멀어졌다 오면 둘로 센다.
export function busPathPasses(path:BusPath | null | undefined, coordinate:unknown, maxError = 250, rise = 20):BusPass[] {
  if (!path || !validCoordinate(coordinate)) return [];
  const x = (coordinate[0] - path.origin[0]) * path.kx, y = (coordinate[1] - path.origin[1]) * M, out:BusPass[] = [];
  let best:BusPass | null = null, peak = 0, falling = true;
  const visit = (error:number, distance:number) => {
    if (error > maxError) { if (best && falling) out.push(best); best = null; falling = true; return; }
    if (!best) { best = {distance, error}; falling = true; return; }
    if (falling) {
      if (error < best.error) best = {distance, error};
      else if (error > best.error + rise) { out.push(best); falling = false; peak = error; }
    } else if (error > peak) peak = error;
    else if (error < peak - rise) { best = {distance, error}; falling = true; }
  };
  for (let i = 1; i < path.xy.length; i++) {
    const start = path.distances[i - 1]!, end = path.distances[i]!, a = path.xy[i - 1]!, b = path.xy[i]!, dx = b[0] - a[0], dy = b[1] - a[1];
    if (i === 1) visit(Math.hypot(x - a[0], y - a[1]), start);
    const t = end > start ? clamp(((x - a[0]) * dx + (y - a[1]) * dy) / ((end - start) ** 2), 0, 1) : 0;
    if (t > 0 && t < 1) visit(Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t), start + (end - start) * t);
    visit(Math.hypot(x - b[0], y - b[1]), end);
  }
  if (best && falling) out.push(best);
  return out;
}

export function snapBusToPath(path:BusPath | null | undefined, coordinate:unknown, {hint = null, min = 0, max = path?.total, heading = null, maxError = 250}:{ hint?:number | null; min?:number; max?:number; heading?:number | null; maxError?:number } = {}):BusSnap | null {
  if (!path || !validCoordinate(coordinate)) return null;
  const x = (coordinate[0] - path.origin[0]) * path.kx, y = (coordinate[1] - path.origin[1]) * M;
  let best:BusSnap | null = null;
  for (let i = 1; i < path.xy.length; i++) {
    const start = path.distances[i - 1]!, end = path.distances[i]!;
    if (end < min || start > max! || end === start) continue;
    const a = path.xy[i - 1]!, b = path.xy[i]!, dx = b[0] - a[0], dy = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / ((end - start) ** 2),
      clamp((min - start) / (end - start), 0, 1), clamp((max! - start) / (end - start), 0, 1));
    const error = Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t), distance = start + (end - start) * t;
    if (error > maxError) continue;
    const bearing = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
    const angle = Number.isFinite(heading) ? Math.abs(((bearing - heading! + 540) % 360) - 180) : 0;
    // At a crossing/overlapping outbound and inbound path, prefer continuity and heading.
    const score = error + (Number.isFinite(hint) ? Math.min(160, Math.abs(distance - hint!) * .03) : 0) + angle * .3;
    if (!best || score < best.score) best = {distance, error, score, segment: i - 1, heading: bearing};
  }
  return best;
}

export function busMotionDistance(motion:BusMotion | null | undefined, now:number) {
  if (!motion) return 0;
  if (motion.track) {
    const at = now - motion.startedAt, k = motion.track.findIndex(p => p.t > at);
    if (k < 0) return motion.to;
    if (!k) return motion.from;
    const a = motion.track[k - 1]!, b = motion.track[k]!;
    return a.d + (b.d - a.d) * (at - a.t) / (b.t - a.t);
  }
  const t = motion.duration > 0 ? clamp((now - motion.startedAt) / motion.duration, 0, 1) : 1;
  // Linear in travelled distance: bends stay on the route and stale feeds never extrapolate.
  return motion.from + (motion.to - motion.from) * t;
}

// interval: 이 관측에 닿을 때까지(ms) — 화면은 그 노선의 다음 새 응답이 올 때로 준다(layer busRouteRefreshMs + 왕복). 원자료 시각 차로 주면
// 차례마다 15~45초로 들쭉날쭉해 받기 주기(30초)보다 짧은 차례엔 길 한가운데 서서 다음 응답을 기다렸다(2026-10-11).
// hold: 화면은 앞지른 자리(busLeadDistance)를 그리므로 새 목표가 그려진 자리보다 조금 뒤(350 m 안)면 뒤로 가지 않고 그 자리에 선다(신호 · 정류장에서 서듯이)
// along: 지난 정류소 자리만 아는 버스(경기) — 정류소 사이가 멀어 한 번에 350 m 를 자주 넘는다. 앞으로 가는 것은 멀어도 옮겨 놓지 않고 선을 따라간다
export function nextBusMotion(previous:BusMotion | null | undefined, distance:number, now:number, {interval = 15000, reduced = false, stale = false, hold = false, along = false} = {}):BusMotion {
  const from = previous ? busMotionDistance(previous, now) : distance;
  const duration = clamp(interval, 1000, 90000), delta = distance - from;
  if (hold && previous && !reduced && !stale && delta < 0 && delta >= -350) return {from, to: from, startedAt: now, duration: 0};
  // One path contains its whole service order. A wrap/branch correction must not race backwards.
  const reset = !previous || reduced || stale || delta < -30 || (!along && Math.abs(delta) > Math.max(350, duration / 1000 * 28));
  return {from: reset ? distance : from, to: distance, startedAt: now, duration: reset ? 0 : duration};
}

// 화면이 이 자리에 닿을 때(at, ms) 버스가 있을 곳: 원자료 시각(observed) 뒤로 최근 2분 평균 속도만큼 앞지른다(2026-10-12 덕배: 3011 GPS 보다 많이 늦음).
// 원자료가 15~40초 늦고 화면은 다음 응답 때 닿게 움직여서 그대로 두면 약 50~70초 뒤를 그렸다. 다음 정류장은 넘지 않고(서는지 모른다) 400 m · 90초까지만.
// history: 같은 운행의 지난 관측 [{t, d}](오래된 것부터), stops: 노선 정류장 거리(오름차순)
export function busLeadDistance(history:readonly { t:number; d:number }[] | null | undefined, distance:number, observed:number, at:number, stops:readonly number[] = [], {window = 120000, horizon = 90000, cap = 400} = {}) {
  const base = history?.find(h => h.t < observed && observed - h.t <= window);
  if (!base || !Number.isFinite(observed) || !Number.isFinite(at)) return distance;
  const speed = Math.max(0, (distance - base.d) / (observed - base.t));
  let target = distance + Math.min(cap, speed * clamp(at - observed, 0, horizon));
  for (const s of stops) if (s > distance + 1) { target = Math.min(target, s); break; }
  return target;
}

// 배운 구간 빠르기로 앞지르기(덕배 2026-10-14): pace = 그 노선 · 그 시간대(KST, 원자료 시각 기준)의 bin m 칸마다 1 m 에 걸린 ms
// (밤마다 지난 버스 기록으로 배운 것, pipeline/bus_pace.mjs). 정류장 · 신호에서 선 시간도 그 칸에 들어 있어 다음 정류장에서 멈추지 않는다.
// 기록 재생(pipeline/bus_replay.mjs, 10-12~14): 30초마다 받을 때 거리 오차 평균 119~138 → 100~124 m, 늘 40~60 m 뒤이던 치우침이 거의 0.
// 모르면 null — 그땐 busLeadDistance.
export const busKstHour = (ms:number) => new Date(ms + 9 * 3600000).getUTCHours();
export function busPaceLead(pace:unknown, bin:number, distance:number, observed:number, at:number, {horizon = 90000, cap = 800} = {}) {
  if (!Array.isArray(pace) || !pace.length || !(bin > 0) || !Number.isFinite(distance) || !Number.isFinite(observed) || !Number.isFinite(at)) return null;
  let pos = distance, left = clamp(at - observed, 0, horizon);
  while (left > 0 && pos - distance < cap) {
    const k = Math.floor(pos / bin), p = pace[k];
    if (!(p > 0)) break;   // 선 끝(또는 이상한 값)
    const need = ((k + 1) * bin - pos) * p;
    if (need >= left) { pos += left / p; break; }
    pos = (k + 1) * bin; left -= need;
  }
  return Math.min(pos, distance + cap);
}

// 배운 빠르기를 따라가는 움직임: 화면이 어느 순간에도 '그 시각에 있을 자리'(lead(지금부터 ms))를 그린다.
// 다음 응답까지 고르게 가면 어긋난 만큼을 그동안 내내 안고 가고, 새 자리가 늦으면(노선 8개 70~90초) 먼저 닿아 섰다 — 실제보다 중앙 113 m 뒤(2026-12-28).
// 그려 온 자리와 다르면 초속 10 m 로 좁힌다: 뒤였으면 조금 빨리, 앞이었으면 뒤로 가지 않고 서서 기다린다. 350 m 넘게 다르면 바로 옮긴다. closing: 좁히는 빠르기(m/s).
export function followBusPace(previous:BusMotion | null | undefined, now:number, lead:(ahead:number) => number | null, until:number, closing = 10):BusMotion | null {
  const first = lead(0);
  if (first == null) return null;
  const shown = previous ? busMotionDistance(previous, now) : first, gap = Math.abs(shown - first) > 350 ? 0 : shown - first;
  const track = [{t: 0, d: first + gap}];
  for (let t = 2000; t <= until; t += 2000) {
    const rest = Math.sign(gap) * Math.max(0, Math.abs(gap) - t / 1000 * closing);
    track.push({t, d: Math.max(track.at(-1)!.d, (lead(t) ?? first) + rest)});
  }
  const last = track.at(-1)!;
  return {from: track[0]!.d, to: last.d, startedAt: now, duration: last.t, track};
}

// 새 자리로 크게 바로잡을 때(뒤로 가거나 350 m 넘게 앞 등 — 한 순간에 옮겨지는 것): 길 위를 휙 지나가거나 뒤로 달리는 것처럼 보이지 않게
// 옛 자리에서 0.3초 흐려진 뒤 새 자리에서 0.4초에 걸쳐 나타난다. 그릴 자리와 불투명도(0~1)를 준다
const FADE_OUT_MS = 300, FADE_IN_MS = 400, JUMP_M = 30;
export function withBusFade(motion:BusMotion, previous:BusMotion | null | undefined, now:number):BusMotion {
  if (!previous || motion === previous) return motion;
  const shown = busFade(previous, now).distance;
  return Math.abs(busMotionDistance(motion, now) - shown) > JUMP_M ? {...motion, leave: shown} : motion;
}
export function busFade(motion:BusMotion, now:number):{ distance:number; alpha:number; fading:boolean } {
  const distance = busMotionDistance(motion, now), age = now - motion.startedAt;
  if (motion.leave == null || age >= FADE_OUT_MS + FADE_IN_MS) return {distance, alpha: 1, fading: false};
  return age < FADE_OUT_MS ? {distance: motion.leave, alpha: 1 - clamp(age / FADE_OUT_MS, 0, 1), fading: true} : {distance, alpha: (age - FADE_OUT_MS) / FADE_IN_MS, fading: true};
}

// 새 관측이 없는 응답(그 차의 원자료가 안 바뀜 · 서버가 이번엔 못 받음): 가던 길은 이미 아는 목표까지만, 다음 새 응답 때 닿게 늦춘다.
// 당기지는 않고(일찍 닿아 서지 않게) 이미 닿았으면 그대로 — 목표 너머로 지어내지 않는다.
export function retimeBusMotion<T extends BusMotion | null | undefined>(motion:T, now:number, interval:number):T | BusMotion {
  if (!motion || motion.track || motion.duration <= 0) return motion;   // track 은 자료가 낡을 때까지의 자리를 이미 안다 — 끝 자리만 남기지 않는다
  const left = motion.startedAt + motion.duration - now;
  if (left <= 0 || left >= interval) return motion;
  return {from: busMotionDistance(motion, now), to: motion.to, startedAt: now, duration: clamp(interval, 1000, 90000)};
}

// Conservative fallback only. Matched roads use busRoadLane's actual profile.
// Zoom must never push a vehicle outside the carriageway.
export function busLaneMeters(zoom:number, latitude:number, roadWidth = 6) {
  return Math.min(3,Math.max(0,roadWidth/2-1.5));
}

export function offsetBusPath(path:BusPath, metres:number) {
  const {points, xy, kx} = path;
  return points.map((p, i) => {
    const normal = (a:XY, b:XY):XY => { const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1; return [dy / len, -dx / len]; };
    const before = normal(xy[Math.max(0, i - 1)]!, xy[i === 0 ? 1 : i]!);
    const after = normal(xy[i === xy.length - 1 ? i - 1 : i]!, xy[Math.min(xy.length - 1, i + 1)]!);
    const sx = before[0] + after[0], sy = before[1] + after[1], length = Math.hypot(sx, sy);
    // Bound mitres at sharp corners; a U-turn uses the outgoing lane rather than a spike.
    const n:XY = length > .1 ? [sx / length, sy / length] : after;
    const scale = metres / Math.max(.5, n[0] * after[0] + n[1] * after[1]);
    return [p[0] + n[0] * scale / kx, p[1] + n[1] * scale / M] as LngLatPt;
  });
}

export function offsetBusPointAt(path:BusPath, distance:number, lane:readonly LngLatPt[]):BusPoint {
  const s = clamp(distance, 0, path.total); let lo = 0, hi = path.points.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (path.distances[mid]! <= s) lo = mid; else hi = mid; }
  const a = lane[lo]!, b = lane[hi]!, t = (s - path.distances[lo]!) / (path.distances[hi]! - path.distances[lo]! || 1);
  return {coordinate: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
    heading: (Math.atan2((b[0] - a[0]) * path.kx, (b[1] - a[1]) * M) * 180 / Math.PI + 360) % 360, distance: s};
}
