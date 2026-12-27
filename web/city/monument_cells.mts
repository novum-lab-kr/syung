// 문화유산 구역을 공간 칸(약 150 m)으로 나눈다: 건물 메시 · 나무 · 횃불이 칸마다 따로 그려져, 폰에서 도시 건물처럼 칸마다 거리 줄이기(cityFarFade)를 받는다.
// 궁 전체에 한 번만 걸면 가까운 한 모서리 때문에 먼 나무까지 모두 남는다(폰 줌 15 에서 1332그루 · 프레임당 약 161만 정점 — Codex 지적).
export const CELL_M = 150;
export type Rect4 = [number, number, number, number];   // 지역 미터 [x0, x1, y0, y1]
const cellOf = (x:number, y:number) => `${Math.floor(x / CELL_M)},${Math.floor(y / CELL_M)}`;
export interface Cell<T> { rect:Rect4; items:T }

// 점 목록(0.1 m 정수 짝 · 기준점에서 동 · 북)을 칸으로 나눈다. lists: 종류별(수종 · 한 종류) 목록. at: 기준점(지역 미터)
export function splitPoints(at:[number, number], lists:readonly (readonly number[])[]):Cell<number[][]>[] {
  const cells = new Map<string, Cell<number[][]>>();
  lists.forEach((points, kind) => {
    for (let i = 0; i < points.length; i += 2) {
      const wx = at[0] + points[i]! / 10, wy = at[1] - points[i + 1]! / 10, key = cellOf(wx, wy);
      let cell = cells.get(key); if (!cell) { cell = { rect: [Infinity, -Infinity, Infinity, -Infinity], items: lists.map(() => []) }; cells.set(key, cell) }
      cell.items[kind]!.push(points[i]!, points[i + 1]!);
      const r = cell.rect; r[0] = Math.min(r[0], wx - 3); r[1] = Math.max(r[1], wx + 3); r[2] = Math.min(r[2], wy - 3); r[3] = Math.max(r[3], wy + 3);
    }
  });
  return [...cells.values()];
}

// 메시(삼각형 3개 단위 = stride 3개)를 칸으로 나눈다. world: 정점 i 의 지역 미터 (x, y)
export function splitTriangles(data:Float32Array, stride:number, world:(index:number) => [number, number]):Cell<Float32Array>[] {
  // 삼각형마다 칸 번호를 먼저 정하고 칸마다 딱 맞는 배열에 옮긴다 — 숫자 배열에 하나씩 넣으면 큰 건물 하나에 수십 MB 의 임시 배열이 생겼다(2026-12-27)
  const groups = new Map<string, { count:number; at:number; rect:Rect4; items:Float32Array | null }>(), size = stride * 3, owner:{ count:number; at:number; rect:Rect4; items:Float32Array | null }[] = [];
  for (let i = 0; i < data.length; i += size) {
    const a = world(i), b = world(i + stride), c = world(i + stride * 2), key = cellOf((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
    let group = groups.get(key); if (!group) { group = { count: 0, at: 0, rect: [Infinity, -Infinity, Infinity, -Infinity], items: null }; groups.set(key, group) }
    group.count++; owner.push(group);
    const r = group.rect;
    r[0] = Math.min(r[0], a[0], b[0], c[0]); r[1] = Math.max(r[1], a[0], b[0], c[0]); r[2] = Math.min(r[2], a[1], b[1], c[1]); r[3] = Math.max(r[3], a[1], b[1], c[1]);
  }
  owner.forEach((group, triangle) => { (group.items ??= new Float32Array(group.count * size)).set(data.subarray(triangle * size, (triangle + 1) * size), group.at); group.at += size });
  return [...groups.values()].map(group => ({ rect: group.rect, items: group.items! }));
}

// 칸(사각 · 높이 zTop m)이 화면 밖이면 거짓 — 여덟 모서리가 모두 같은 쪽(왼 · 오 · 위 · 아래)으로 벗어나거나 모두 카메라 뒤면 그리지 않는다.
// 보이는 것은 그대로고(밖은 어차피 잘린다) 정점 처리와 그리기 호출만 덜어 준다. 깊이(z) 쪽은 보지 않는다(보수적으로 남김).
// MT: 도시 그리기 행렬(지역 미터 → 클립) · mu: 미터 → 지도 단위 배율(셰이더 u_mu)
export function cellInView(MT:ArrayLike<number>, mu:number, rect:Rect4, zTop:number):boolean {
  let outside = 63, behind = true;
  for (let corner = 0; corner < 8; corner++) {
    const x = (corner & 1 ? rect[1] : rect[0]) * mu, y = (corner & 2 ? rect[3] : rect[2]) * mu, z = (corner & 4 ? zTop : 0) * mu;
    const cx = MT[0]! * x + MT[4]! * y + MT[8]! * z + MT[12]!, cy = MT[1]! * x + MT[5]! * y + MT[9]! * z + MT[13]!, cw = MT[3]! * x + MT[7]! * y + MT[11]! * z + MT[15]!;
    if (cw > 0) behind = false;
    outside &= (cx < -cw ? 1 : 0) | (cx > cw ? 2 : 0) | (cy < -cw ? 4 : 0) | (cy > cw ? 8 : 0);
    if (!outside && !behind) return true;
  }
  return !(behind || outside);
}

// 손그림 모드의 모서리 펜 선(lib/shader_look.mts edges): 삼각형마다 「선을 그을 변」 표시(비트 i = 꼭짓점 i 의 맞은편 변).
// 긋는 변 = 이웃 면이 없거나(끝) · 꺾였거나(면 법선 각이 약 37° 넘게) · 재질이 다른 변. 한 평면을 나눈 대각선 · 둥근 면의 잔 모서리는 긋지 않는다.
// data: 정점마다 stride 칸(앞 셋이 자리 m) · kindAt: 재질 번호 칸(없으면 −1). 한 번(메시 지을 때)만 돈다 — 정점 수에 비례
const EDGE_COS = .8;
export function edgeMasks(data:ArrayLike<number>, stride:number, kindAt = -1):Uint8Array {
  const triangles = Math.floor(data.length / (stride * 3)), masks = new Uint8Array(triangles), ids = new Map<string, number>(), corner = new Int32Array(triangles * 3), normals = new Float32Array(triangles * 3);
  for (let vertex = 0; vertex < triangles * 3; vertex++) {   // 같은 자리(㎜)의 정점은 한 번호
    const at = vertex * stride, key = `${Math.round(data[at]! * 1000)},${Math.round(data[at + 1]! * 1000)},${Math.round(data[at + 2]! * 1000)}`;
    let id = ids.get(key); if (id === undefined) { id = ids.size; ids.set(key, id) }
    corner[vertex] = id;
  }
  for (let tri = 0; tri < triangles; tri++) {   // 면 법선(자리로 — 둥글게 보이려고 정점 법선을 고르게 한 면도 실제 꺾임으로 본다)
    const a = tri * 3 * stride, b = a + stride, c = b + stride;
    const ux = data[b]! - data[a]!, uy = data[b + 1]! - data[a + 1]!, uz = data[b + 2]! - data[a + 2]!, vx = data[c]! - data[a]!, vy = data[c + 1]! - data[a + 1]!, vz = data[c + 2]! - data[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz) || 1;
    normals.set([nx / length, ny / length, nz / length], tri * 3);
  }
  const count = ids.size, first = new Map<number, number>();   // 변(작은 번호 · 큰 번호) → 처음 본 삼각형 × 4 + 변 번호
  const sharp = (one:number, other:number) => Math.abs(normals[one * 3]! * normals[other * 3]! + normals[one * 3 + 1]! * normals[other * 3 + 1]! + normals[one * 3 + 2]! * normals[other * 3 + 2]!) < EDGE_COS   // 감긴 방향이 섞여 있어 부호는 보지 않는다
    || (kindAt >= 0 && data[one * 3 * stride + kindAt] !== data[other * 3 * stride + kindAt]);
  for (let tri = 0; tri < triangles; tri++) {
    for (let edge = 0; edge < 3; edge++) {
      const from = corner[tri * 3 + (edge + 1) % 3]!, to = corner[tri * 3 + (edge + 2) % 3]!;
      if (from === to) continue;   // 찌그러진 삼각형
      const key = Math.min(from, to) * count + Math.max(from, to), seen = first.get(key);
      masks[tri]! |= 1 << edge;   // 이웃을 만나기 전까지는 끝 변
      if (seen === undefined) { first.set(key, tri * 4 + edge); continue }
      if (seen < 0) continue;   // 셋 이상이 만나는 변: 그대로 긋는다
      const other = seen >> 2;
      if (!sharp(tri, other)) { masks[tri]! &= ~(1 << edge); masks[other]! &= ~(1 << (seen & 3)) }
      first.set(key, -1);
    }
  }
  return masks;
}
// 정점 자료 끝에 변 표시 한 칸을 붙인다(stride + 1) — 칸으로 나눠도 삼각형을 따라간다
export function withEdges(data:ArrayLike<number>, stride:number, kindAt = -1):Float32Array {
  const masks = edgeMasks(data, stride, kindAt), vertices = masks.length * 3, out = new Float32Array(vertices * (stride + 1));
  for (let vertex = 0; vertex < vertices; vertex++) {
    for (let k = 0; k < stride; k++) out[vertex * (stride + 1) + k] = data[vertex * stride + k]!;
    out[vertex * (stride + 1) + stride] = masks[Math.floor(vertex / 3)]!;
  }
  return out;
}
