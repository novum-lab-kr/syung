// 실폭도로 source 'roads'(2026-12-13): 행정안전부 도로명주소 실폭도로 면 — 서버 GET /api/roads/{z}/{x}/{y}.pbf(줌 13~14 · 층 road · 칸 w = 그 토막 폭 m).
// 심시티 모드(설정 city.realRoads)는 길 자리 · 모양을 지도 도로 선(OFM) 그대로 두고 굵기만 이 면에서 잰 폭으로 그린다(city/style.mts) —
//  2026-12-14 사용자 「길은 도로길에 맞게 그리고 폭만 가져가야지」: 면을 그대로 칠하면 원자료가 인도 · 보행 공간까지 넓게 그린 면이 차도로 보이고
//  차선이 면 안을 비스듬히 지났다. 그래서 받은 타일에 층 line 을 더 붙인다(lineRuns) — OFM 차 길 선에 잰 폭 칸(cw · sb · n)을 단 것.
//  면 층 road 는 그대로 넘긴다(도시 생활 · 버스가 같은 면으로 같은 셈을 한다 — city/life.mts · bus/roads.mts). 다른 모드는 이 source 를 읽는 층이 숨어 있어 받지도 않는다.
// 다른 화면 파일을 import 하지 않는다(본체가 직접 import — 첫 화면 요청 한 단계).

import type { Map as MapLibre, VectorSourceSpecification } from 'maplibre-gl';
import { serverUrl } from '../lib/server_url.mts';
import { laneCount, roadAreaIndex, areaAt, measureLines } from '../city/road_width.mts';

export const ROAD_SOURCE = 'roads';
const PROTOCOL = 'syung-road';
// 출처 표시(공공누리 1유형 — 출처 표시): 이 source 를 읽는 층이 보이는 동안(심시티) 지도 아래 출처에 나온다
export const ROAD_ATTRIBUTION = '<a href="https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=30057" target="_blank" rel="noopener">행정안전부 도로명주소 실폭도로(V-World)</a>';
// 자료가 있는 곳(서울 · 인천 · 경기 — 섬까지 넉넉히): 밖은 서버에 묻지 않는다
const KR_BOX = { west: 124.5, east: 127.9, south: 36.8, north: 38.4 };

function inKrBox(z:number, x:number, y:number):boolean {
  const n = 2 ** z, lng = (tx:number) => tx / n * 360 - 180, lat = (ty:number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI;
  return lng(x + 1) > KR_BOX.west && lng(x) < KR_BOX.east && lat(y) > KR_BOX.south && lat(y + 1) < KR_BOX.north;
}

// ── 벡터 타일(MVT) 읽고 쓰기: 이 파일이 쓰는 만큼만 ─────────────────────────────────────────────
// 읽기: 층 road 의 면(고리 목록 · 타일 좌표 정수)과 w, 그 층의 extent
interface RoadTilePoly { rings:[number, number][][]; w:number }
function readVarint(buf:Uint8Array, at:{ i:number }):number {
  let value = 0, mul = 1, byte = 0;
  do { byte = buf[at.i++]!; value += (byte & 0x7f) * mul; mul *= 128 } while (byte >= 0x80 && at.i < buf.length);
  return value;
}
// 메시지 하나의 칸들을 차례로: [번호, 형식, 값(정수) 또는 몸통(바이트)]
function* fieldsOf(buf:Uint8Array):Generator<[number, number, number, Uint8Array | null]> {
  const at = { i: 0 };
  while (at.i < buf.length) {
    const tag = readVarint(buf, at), field = Math.floor(tag / 8), type = tag & 7;
    if (type === 0) yield [field, type, readVarint(buf, at), null];
    else if (type === 2) { const len = readVarint(buf, at); yield [field, type, 0, buf.subarray(at.i, at.i + len)]; at.i += len }
    else if (type === 5) { yield [field, type, 0, buf.subarray(at.i, at.i + 4)]; at.i += 4 }
    else if (type === 1) { yield [field, type, 0, buf.subarray(at.i, at.i + 8)]; at.i += 8 }
    else return;   // (모르는 형식 — 그만 읽는다)
  }
}
const packed = (buf:Uint8Array) => { const at = { i: 0 }, out:number[] = []; while (at.i < buf.length) out.push(readVarint(buf, at)); return out };
const unzig = (n:number) => n % 2 ? -(n + 1) / 2 : n / 2;
function readValue(buf:Uint8Array):string | number | null {
  for (const [field, , num, body] of fieldsOf(buf)) {
    if (field === 1 && body) return new TextDecoder().decode(body);
    if (field === 3 && body) return new DataView(body.buffer, body.byteOffset, 8).getFloat64(0, true);
    if (field === 2 && body) return new DataView(body.buffer, body.byteOffset, 4).getFloat32(0, true);
    if (field === 4 || field === 5) return num;
    if (field === 6) return unzig(num);
  }
  return null;
}
// 도형 명령 → 고리들(타일 좌표). ClosePath 는 첫 점을 다시 붙인다
function ringsOf(cmds:number[]):[number, number][][] {
  const rings:[number, number][][] = []; let x = 0, y = 0, i = 0, cur:[number, number][] | null = null;
  while (i < cmds.length) {
    const c = cmds[i++]!, id = c & 7, count = c >> 3;
    if (id === 7) { if (cur?.length) cur.push(cur[0]!); continue }
    for (let k = 0; k < count && i + 1 < cmds.length; k++) {
      x += unzig(cmds[i++]!); y += unzig(cmds[i++]!);
      if (id === 1) rings.push(cur = [[x, y]]); else cur?.push([x, y]);
    }
  }
  return rings;
}
// 층 하나의 지물들(도형 명령 · 속성) — 없으면 빈 목록
interface TileFeature { type:number; geom:number[]; props:Record<string, string | number | null> }
function readLayer(tile:Uint8Array, want:string):{ feats:TileFeature[]; extent:number } {
  for (const [field, , , layer] of fieldsOf(tile)) {
    if (field !== 3 || !layer) continue;
    let name = '', ext = 4096; const keys:string[] = [], values:(string | number | null)[] = [], raw:Uint8Array[] = [];
    for (const [f, , num, body] of fieldsOf(layer)) {
      if (f === 1 && body) name = new TextDecoder().decode(body);
      else if (f === 3 && body) keys.push(new TextDecoder().decode(body));
      else if (f === 4 && body) values.push(readValue(body));
      else if (f === 2 && body) raw.push(body);
      else if (f === 5) ext = num;
    }
    if (name !== want) continue;
    const feats = raw.map(feat => {
      let tags:number[] = [], geom:number[] = [], type = 0;
      for (const [f, , num, body] of fieldsOf(feat)) { if (f === 2 && body) tags = packed(body); else if (f === 3) type = num; else if (f === 4 && body) geom = packed(body) }
      const props:TileFeature['props'] = {};
      for (let t = 0; t + 1 < tags.length; t += 2) props[keys[tags[t]!] ?? ''] = values[tags[t + 1]!] ?? null;
      return { type, geom, props };
    });
    return { feats, extent: ext };
  }
  return { feats: [], extent: 4096 };
}
export function readRoadTile(tile:Uint8Array):{ polys:RoadTilePoly[]; extent:number } {
  const { feats, extent } = readLayer(tile, 'road');
  return { polys: feats.filter(f => f.type === 3).map(f => ({ rings: ringsOf(f.geom), w: Number(f.props.w ?? 0) })), extent };
}

// 선 층 읽기(OFM transportation): 지물마다 속성 · 선들(타일 좌표)
export interface TileLines { props:Record<string, string | number | null>; lines:[number, number][][] }
export function readLines(tile:Uint8Array, layer:string):{ feats:TileLines[]; extent:number } {
  const { feats, extent } = readLayer(tile, layer);
  return { feats: feats.filter(f => f.type === 2).map(f => ({ props: f.props, lines: ringsOf(f.geom) })), extent };
}

// OFM 건물 면(층 building): 고리 목록들(타일 좌표)
export function readPolygons(tile:Uint8Array, layer:string):{ polys:[number, number][][][]; extent:number } {
  const { feats, extent } = readLayer(tile, layer);
  return { polys: feats.filter(f => f.type === 3).map(f => ringsOf(f.geom)), extent };
}

// 선 위 점(step 간격 · 토막 가운데)마다 fn(x, y, 그 점이 맡은 길이, 가로 방향 단위 벡터)
function eachPoint(pts:readonly (readonly number[])[], step:number, fn:(x:number, y:number, len:number, nx:number, ny:number) => void) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!, b = pts[i]!, seg = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!), n = Math.max(1, Math.ceil(seg / step));
    for (let k = 0; k < n; k++) { const u = (k + .5) / n; fn(a[0]! + (b[0]! - a[0]!) * u, a[1]! + (b[1]! - a[1]!) * u, seg / n, -(b[1]! - a[1]!) / (seg || 1), (b[0]! - a[0]!) / (seg || 1)) }
  }
}
// 차 다니는 길 등급(style.mts 의 등급 층과 같은 것)
export const ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service'];
export interface LineRun { pts:[number, number][]; props:Record<string, string | number> }

// 길 선(line): OFM 차 길 선(굴 빼고 — 건물 밑 통로는 passages 로 따로 받는다)을 그대로 싣고, 실폭도로 면 위를 지나는 선에는 그 면에서 잰 폭을 칸으로 단다 —
//  cw 차도 폭 · sb 한쪽 인도 띠 · n 차로 수(m · 도시 생활 · 버스와 같은 셈 city/road_width.mts measureLines · laneCount — 지도에 그린 차도 위를 차가 달린다).
//  매칭: 선 위 4 m 마다(양 끝 교차로 12 m 빼고) 그 점을 담은 면을 세어 가장 많이 지난 면의 w(교차로 토막은 w 가 작게 나와서), 오가는 길이 한쪽 방향 선 둘이면 반씩.
//  칸이 없는 선(면 밖 — 자료가 빠진 길 · 수도권 밖, 램프)은 지도가 등급 폭으로 그린다. 램프는 재지 않는다(도시 생활도 등급 폭 — 같은 면의 큰길이 반쪽 폭이 되지 않게).
//  metersPerUnit: 타일 좌표 한 칸이 몇 m(없으면 재지 않는다)
export function lineRuns(polys:readonly RoadTilePoly[], roads:readonly TileLines[], scale:number, metersPerUnit:number | null, passages:readonly LineRun[] = []):LineRun[] {
  const out:LineRun[] = [], flat:{ run:LineRun; oneway:number }[] = [];
  for (const f of roads) {
    const cls = String(f.props.class ?? ''); if (!ROAD_CLASSES.includes(cls) || f.props.brunnel === 'tunnel') continue;
    const props:LineRun['props'] = { class: cls };
    for (const k of ['brunnel', 'oneway', 'ramp'] as const) { const v = f.props[k]; if (v != null) props[k] = v }
    for (const raw of f.lines) {
      if (raw.length < 2) continue;
      const run = { pts: raw.map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)] as [number, number]), props: { ...props } };
      out.push(run); if (props.ramp !== 1) flat.push({ run, oneway: Number(props.oneway ?? 0) || 0 });
    }
  }
  if (metersPerUnit && polys.length && flat.length) {
    const toM = (pt:readonly number[]):[number, number] => [pt[0]! * metersPerUnit, pt[1]! * metersPerUnit];
    const got = measureLines(roadAreaIndex(polys.map(p => ({ rings: p.rings.map(r => r.map(toM)), w: p.w }))), flat.map(l => ({ pts: l.run.pts.map(toM), oneway: l.oneway })));
    const r1 = (v:number) => Math.round(v * 10) / 10;
    flat.forEach((l, i) => { const m = got[i]; if (m) Object.assign(l.run.props, { cw: r1(m.width), sb: r1(m.sidewalk), n: laneCount(m.width, !!l.oneway) }) });
    // 반쪽(오가는 길의 한쪽 방향 선 둘이 면 하나를 나눔): 두 선 사이 가운데까지가 이 선 몫이라 차도를 짝 쪽으로 밀고(off) 인도는 바깥쪽에만(co).
    //  선 가운데로 그리면 두 차도 사이가 비고 안쪽 인도 띠가 길 한복판에 선다(낙원상가 앞 삼일대로 — 선 사이 9~12 m · 차도 8.2 m).
    //  off · co: 지도 line-offset 과 같은 쪽(선 방향 오른쪽 +) m. 미는 폭은 차도 반 폭까지(선이 늘 차도 안 — 도시 생활의 차는 선을 따라 달린다)
    flat.forEach((l, i) => {
      const m = got[i]; if (!m?.half) return;
      const pts = l.run.pts.map(toM), partners = flat.filter((o, j) => j !== i && got[j]?.half && got[j]!.area === m.area && facing(l, o) < 0).map(o => o.run.pts.map(toM));
      const near = [.25, .5, .75].map(u => nearestSide(pts, u, partners)).filter((x):x is [number, number] => !!x).sort((x, y) => x[0] - y[0]);
      const mid = near[near.length >> 1]; if (!mid) return;
      const [dist, side] = mid, push = Math.max(-m.width / 2, Math.min(m.width / 2, m.width / 2 - dist / 2));
      const off = -side * push;   // 짝이 오른쪽(side +1)이면 바깥은 왼쪽
      Object.assign(l.run.props, { off: r1(off), co: r1(off - side * m.sidewalk / 2) });
    });
  }
  return [...out, ...passages];
}

// 두 한쪽 방향 선이 가는 쪽의 내적(음수 = 서로 반대로 — oneway -1 은 거꾸로)
function facing(a:{ run:LineRun; oneway:number }, b:{ run:LineRun; oneway:number }):number {
  const dir = (l:{ run:LineRun; oneway:number }):[number, number] => { const p = l.run.pts, s = Math.sign(l.oneway); return [(p[p.length - 1]![0] - p[0]![0]) * s, (p[p.length - 1]![1] - p[0]![1]) * s] };
  const [ax, ay] = dir(a), [bx, by] = dir(b); return ax * bx + ay * by;
}
// 선 길이 u 자리 점에서 가장 가까운 짝 선까지 거리와 그 짝이 선 방향의 어느 쪽인지(+1 오른쪽 — 타일 좌표 y 아래) · 짝이 없으면 null
function nearestSide(pts:readonly [number, number][], u:number, partners:readonly [number, number][][]):[number, number] | null {
  let at:[number, number, number, number] | null = null;   // 점 x, y · 방향 dx, dy
  let left = u * pts.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]), 0);
  for (let i = 1; i < pts.length && !at; i++) {
    const a = pts[i - 1]!, b = pts[i]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= len || i === pts.length - 1) { const t = len ? Math.min(1, left / len) : 0; at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, b[0] - a[0], b[1] - a[1]] }
    left -= len;
  }
  if (!at) return null;
  const [x, y, dx, dy] = at; let best:[number, number] | null = null;
  for (const line of partners) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!, ex = b[0] - a[0], ey = b[1] - a[1], ll = ex * ex + ey * ey;
    const t = ll ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / ll)) : 0, px = a[0] + ex * t - x, py = a[1] + ey * t - y, d = Math.hypot(px, py);
    if (!best || d < best[0]) best = [d, Math.sign(px * -dy + py * dx) || 1];
  }
  return best;
}

// 건물 밑 통로(passage · 2026-12-13 사용자 「낙원상가 밑으로 삼일대로가 이어지게」 — 카카오맵처럼): 원자료(도로명주소 실폭도로)는 건물 밑 토막에 면이 없고
//  OFM 은 그 길을 굴(brunnel tunnel)로 둔다. 차 다니는 굴 선을 끝점이 이어진 묶음으로 모아, 묶음 길이의 PASSAGE_SHARE 넘게 · UNDER_MIN 넘게 건물 면 안을 지나면
//  건물 밑 통로로 본다(진짜 지하차도는 길 밑이라 건물 안 비율이 낮다). 돌려주는 것은 그 선(칸은 OFM 그대로 · brunnel 만 뺌) — line 층(땅 위 길처럼 등급 폭)에 싣고,
//  도시 건물은 그 선이 지나는 건물 몸통을 띄운다(passagePoints → web/city/mesh.mts overPassage — 2026-12-13 사용자 고름 「통로 건물만 바닥 띄우기」)
const UNDER_MIN = 16, PASSAGE_SHARE = .8, PASSAGE_STEP_M = 8;   // 타일 좌표(z14 ≈ 8 m · 4 m) — 길이 셀 때 점 간격 PASSAGE_STEP_M
export function passageRuns(roads:readonly TileLines[], buildings:readonly [number, number][][][], scale = 1):LineRun[] {
  if (!buildings.length) return [];
  const index = roadAreaIndex(buildings.map(rings => ({ rings: rings.map(r => r.map(([x, y]) => [x * scale, y * scale])), w: 1 })));
  const pieces:LineRun[] = [];
  for (const f of roads) {
    if (!ROAD_CLASSES.includes(String(f.props.class ?? '')) || f.props.brunnel !== 'tunnel') continue;
    const props:LineRun['props'] = { class: String(f.props.class) };
    for (const k of ['oneway', 'ramp'] as const) { const v = f.props[k]; if (v != null) props[k] = v }   // 땅 위 길과 같은 칸(굴 표시만 뺀다)
    for (const raw of f.lines) if (raw.length > 1) pieces.push({ pts: raw.map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)]), props });
  }
  // 끝점이 같은 조각끼리 한 묶음(union-find)
  const root = pieces.map((_, i) => i), find = (i:number):number => root[i] === i ? i : (root[i] = find(root[i]!));
  const ends = new Map<string, number>();
  pieces.forEach((piece, i) => { for (const [x, y] of [piece.pts[0]!, piece.pts.at(-1)!]) { const key = x + ',' + y, j = ends.get(key); if (j == null) ends.set(key, i); else root[find(i)] = find(j) } });
  const total = new Map<number, number>(), inside = new Map<number, number>();
  pieces.forEach((piece, i) => eachPoint(piece.pts, PASSAGE_STEP_M, (x, y, len) => {
    const g = find(i); total.set(g, (total.get(g) || 0) + len); if (areaAt(index, x, y) >= 0) inside.set(g, (inside.get(g) || 0) + len);
  }));
  return pieces.filter((_, i) => { const g = find(i), inB = inside.get(g) || 0; return inB >= UNDER_MIN && inB >= PASSAGE_SHARE * (total.get(g) || 1) });
}

// 건물 바닥 띄우기(도시 건물 — web/city/mesh.mts passageAt): 바탕 타일(OFM transportation)의 건물 통로(passageRuns)를 건물 타일 좌표의 점으로.
//  건물은 지도 건물 타일(수도권 국토부 · 그 밖 OFM)이라 통로도 그 건물 면으로 가린다. 점 사이 PASSAGE_STEP(타일 좌표) · 없으면 null
// 띄우는 것은 차 길(service 빼고) 통로가 지나는 건물만(2026-12-13 사용자 「건물 밑 통로 높은 건물은 걍 전으로」 — 서비스 통로 위 88~132 m 건물까지 뜨던 것 · 낙원상가만 남김)
const PASSAGE_STEP = 4;
export function passagePoints(base:Uint8Array, bld:Uint8Array):Float32Array | null {
  const lines = readLines(base, 'transportation'), polys = readPolygons(bld, 'building');
  if (!lines.feats.length || !polys.polys.length) return null;
  // passageRuns 의 길이 기준(UNDER_MIN)은 4096 칸 타일 좌표라 두 타일을 4096 칸으로 맞춰 고르고, 점은 건물 타일 좌표로 되돌린다
  const k = polys.extent / lines.extent, unit = 4096 / polys.extent, feats = lines.feats.map(f => ({ props: f.props, lines: f.lines.map(line => line.map(([x, y]):[number, number] => [x * k, y * k])) }));
  const out:number[] = [];
  for (const run of passageRuns(feats, polys.polys, unit)) if (run.props.class !== 'service') eachPoint(run.pts, PASSAGE_STEP, (x, y) => { out.push(x / unit, y / unit) });
  return out.length ? new Float32Array(out) : null;
}

// 쓰기: 층 하나(선 · 면)를 MVT 층 메시지로. 타일은 층 메시지를 이어 붙인 것이라 받은 타일 뒤에 붙이면 된다
function writeVarint(out:number[], value:number) { let v = value; while (v >= 0x80) { out.push((v % 128) | 0x80); v = Math.floor(v / 128) } out.push(v) }
const zig = (n:number) => n < 0 ? -2 * n - 1 : 2 * n;
function writeBytes(out:number[], field:number, body:ArrayLike<number>) { writeVarint(out, field * 8 + 2); writeVarint(out, body.length); for (let i = 0; i < body.length; i++) out.push(body[i]!) }
function writeValue(value:string | number):number[] {
  const msg:number[] = [];
  if (typeof value === 'string') writeBytes(msg, 1, new TextEncoder().encode(value));
  else if (Number.isInteger(value)) { writeVarint(msg, 6 * 8); writeVarint(msg, zig(value)) }   // sint
  else { const v = new Uint8Array(8); new DataView(v.buffer).setFloat64(0, value, true); writeVarint(msg, 3 * 8 + 1); for (const c of v) msg.push(c) }   // double
  return msg;
}
// type 2 선(parts = 선들) · 3 면(parts = 고리들 — 끝점이 첫 점과 같으면 빼고 ClosePath)
export interface TileWriteFeature { type:2 | 3; parts:readonly (readonly [number, number])[][]; props:Record<string, string | number> }
export function encodeLayer(name:string, feats:readonly TileWriteFeature[], extent = 4096):Uint8Array {
  const layer:number[] = [], keys = new Map<string, number>(), values = new Map<string, [number, string | number]>();
  writeVarint(layer, 15 * 8); writeVarint(layer, 2);   // version 2
  writeBytes(layer, 1, new TextEncoder().encode(name));
  for (const f of feats) {
    const geom:number[] = []; let x = 0, y = 0;
    for (const part of f.parts) {
      const pts = f.type === 3 && part.length > 1 && part[0]![0] === part[part.length - 1]![0] && part[0]![1] === part[part.length - 1]![1] ? part.slice(0, -1) : part;
      if (pts.length < (f.type === 3 ? 3 : 2)) continue;
      geom.push(1 | (1 << 3), zig(pts[0]![0] - x), zig(pts[0]![1] - y)); [x, y] = pts[0]!;
      geom.push(2 | ((pts.length - 1) << 3));
      for (let i = 1; i < pts.length; i++) { geom.push(zig(pts[i]![0] - x), zig(pts[i]![1] - y)); [x, y] = pts[i]! }
      if (f.type === 3) geom.push(7 | (1 << 3));
    }
    if (!geom.length) continue;
    const tags:number[] = [];
    for (const [k, v] of Object.entries(f.props)) {
      if (!keys.has(k)) keys.set(k, keys.size);
      const vk = typeof v + ':' + v; if (!values.has(vk)) values.set(vk, [values.size, v]);
      writeVarint(tags, keys.get(k)!); writeVarint(tags, values.get(vk)![0]);
    }
    const feat:number[] = [], g:number[] = []; for (const v of geom) writeVarint(g, v);
    writeBytes(feat, 2, tags); writeVarint(feat, 3 * 8); writeVarint(feat, f.type); writeBytes(feat, 4, g);
    writeBytes(layer, 2, feat);
  }
  for (const k of keys.keys()) writeBytes(layer, 3, new TextEncoder().encode(k));
  for (const [, v] of values.values()) writeBytes(layer, 4, writeValue(v));
  writeVarint(layer, 5 * 8); writeVarint(layer, extent);
  const out:number[] = []; writeBytes(out, 3, layer);
  return new Uint8Array(out);
}
// 지도에 넘길 타일: 받은 면 타일(없으면 빈 것) + line(OFM 차 길 선 + 건물 밑 통로 — 면 위 선은 잰 폭 칸). ofm 이 없으면 면만.
// at: 타일 줌 · 세로 번호(미터 환산용 — 없으면 폭 칸 없이 선만)
export function buildRoadTile(roads:Uint8Array | null, ofm:Uint8Array | null, at?:{ z:number; y:number }):Uint8Array {
  const { polys, extent } = roads ? readRoadTile(roads) : { polys: [], extent: 4096 }, parts:Uint8Array[] = roads ? [roads] : [];
  if (ofm) {
    const lines = readLines(ofm, 'transportation'), bld = readPolygons(ofm, 'building'), scale = extent / lines.extent;
    const metersPerUnit = at ? 40075016.686 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * (at.y + .5) / 2 ** at.z)))) / (2 ** at.z * extent) : null;
    const runs = lineRuns(polys, lines.feats, scale, metersPerUnit, passageRuns(lines.feats, bld.polys, extent / bld.extent));
    if (runs.length) parts.push(encodeLayer('line', runs.map(run => ({ type: 2 as const, parts: [run.pts], props: run.props })), extent));
  }
  if (parts.length === 1) return parts[0]!;
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at0 = 0;
  for (const p of parts) { out.set(p, at0); at0 += p.length }
  return out;
}

// 타일 한 장: 실폭도로 면(200 일 때만 — 204 자료 없음 · 503 · 오류 · 수도권 밖은 없음)과 같은 자리 OFM 타일(지도가 이미 받은 것 — 브라우저 캐시)을 같이 받아 buildRoadTile
const asBuffer = (bytes:Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
async function fetchTile(url:string, signal:AbortSignal):Promise<Uint8Array | null> {
  try { const res = await fetch(url, { signal }); return res.status === 200 ? new Uint8Array(await res.arrayBuffer()) : null }
  catch (err) { if (signal.aborted) throw err; return null }
}
export async function loadRoadTile(url:string, signal:AbortSignal, ofmTiles:() => string | null = () => null):Promise<{ data:ArrayBuffer }> {
  const [z, x, y] = url.slice(`${PROTOCOL}://`.length).split('/').map(Number) as [number, number, number], ofmUrl = ofmTiles();
  const [roads, ofm] = await Promise.all([
    inKrBox(z, x, y) ? fetchTile(serverUrl(`./api/roads/${z}/${x}/${y}.pbf`), signal) : null,
    ofmUrl ? fetchTile(ofmUrl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), signal) : null]);
  return { data: asBuffer(buildRoadTile(roads, ofm, { z, y })) };
}

interface ProtocolHost { addProtocol(name:string, load:(params:{ url:string }, abort:AbortController) => Promise<{ data:ArrayBuffer }>):void }
// 바탕 지도를 올릴 때 한 번(layers.mts addBasemap): 받는 길 등록 + source(줌 13~14 — 더 가까이는 MapLibre 가 z14 를 키워 그린다)
export function addRoadSource(map:MapLibre, maplibre:ProtocolHost) {
  // 길 선을 가져올 OFM 타일 주소(바탕 지도 source 'ofm' 의 TileJSON 이 온 뒤에야 있다 — 없으면 면만)
  const ofmTiles = () => (map.getSource('ofm') as { tiles?:string[] } | undefined)?.tiles?.[0] ?? null;
  maplibre.addProtocol(PROTOCOL, (params, abort) => loadRoadTile(params.url, abort.signal, ofmTiles));
  const spec:VectorSourceSpecification = { type: 'vector', tiles: [`${PROTOCOL}://{z}/{x}/{y}`], minzoom: 13, maxzoom: 14, attribution: ROAD_ATTRIBUTION };
  map.addSource(ROAD_SOURCE, spec);
}
