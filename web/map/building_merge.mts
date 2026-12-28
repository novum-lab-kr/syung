// 지도 건물 타일 합치기(2026-12-15 바탕 지도 정밀화 3단계): 국토부 건물 타일(서버 /api/buildings — 층 building · 칸 name · floors · height)에
// 같은 자리 OpenFreeMap(OSM) 건물 중 국토부 윤곽과 겹치지 않는 것만 더해 층 building 하나로 다시 쓴다.
//  국토부 자료에 아직 없는 새 건물(송도 새 아파트 등)이 OSM 으로 채워진다. 두 자료가 같은 건물을 그리면 국토부 것만(계획서 위험 「국토부 우선」).
//  겹침 판정: 국토부 면을 격자에 칠해 두고, OSM 건물 하나(피처 하나에 여럿이 묶여 온다 — 면마다 따로)가 덮는 칸 중 국토부가 칠한 칸의 비율이 OVERLAP_SHARE 이상이면 버린다
//  (격자 칸 한 변 = 타일 한 변 / GRID — z14 에서 약 3.8 m · 타일 밖 여백 PAD 칸까지. 칸 가운데가 하나도 안 드는 작은 건물은 고리 꼭짓점 평균 자리 칸 하나로 본다).
//  높이 채우기(2026-12-28 — 수락리버시티 등): 국토부 건물에 높이 · 층수가 둘 다 없을 때만, 버리는 OSM 건물 중 같은 건물의 높이를 render_height 칸으로 붙인다(높이 규칙 map/building_props.mts).
//  같은 건물 = 두 윤곽이 서로 SAME_SHARE 이상 겹치고, 둘 중 어느 쪽에도 다른 건물이 OTHER_SHARE 넘게 걸리지 않는 것 — 애매하면 모르는 채로 둔다.
//  높이가 같은 OSM 면이 더 걸리는 것은 애매로 보지 않는다(어느 쪽이든 붙일 값이 같다). 타일 경계에서 잘린 조각만 보고 정하므로 드물게 이웃 타일과 갈린다
//  (2026-12-28 노선이 지나는 619장 · 채운 1,750채 중 1채).
// Worker(map/tile_worker.mts)와 화면 쪽(Worker 가 없을 때 · map/tile_jobs.mts)이 같이 부른다 — DOM 을 쓰지 않는다.
// 본체가 직접 import 하는 모듈(real_roads.mts · building_props.mts)만 부른다(본체에 같은 단계 import 줄 — 첫 화면 요청 한 단계).
import { buildingBaseM, buildingHeightM } from './building_props.mts';
import { encodeLayer, readLayer, ringsOf, type TileWriteFeature } from './real_roads.mts';

const GRID = 512;
// 타일 밖 여백까지 칠한다(칸 수): 두 자료 모두 경계 밖 조각이 온다(z14 에서 국토부 80 · OSM 64 / 4096 — 한 칸 8). 안쪽만 보면 경계에 걸친 건물이
//  안쪽 조각만으로 살아남아 이웃 타일의 국토부 건물 위에 두 겹으로 서고, 여백에만 있는 건물은 늘 더해진다(2026-12-28)
const PAD = 12, SIDE = GRID + PAD * 2;
const OVERLAP_SHARE = 0.3;
// 수도권 18곳 타일에서 국토부 높이를 아는 건물에 같은 짝짓기를 해 보고 정한 값(2026-12-28): 서로 절반 이상이면 짝이 하나뿐이고 90 % 가 국토부 높이의 ±30 % 안.
//  0.7 로 조여도 91 % 라 맞는 비율은 거의 같고 채우는 수만 1/3 줄었다
const SAME_SHARE = 0.5, OTHER_SHARE = 0.2;
// OpenFreeMap(planetiler-openmaptiles Building.java)이 높이 · 층수가 없는 건물에 넣는 기본값 — 18곳 OSM 건물의 69 %. 진짜 5 m 와 가릴 수 없어 높이로 쓰지 않는다
const OFM_DEFAULT_M = 5;

type Ring = [number, number][];
// 고리들(짝홀 규칙 — 중정은 비운다)이 덮는 격자 칸마다 visit(칸 번호 — 여백 PAD 칸 포함). 칸 가운데가 면 안이면 덮은 칸
function eachCell(rings:readonly Ring[], cell:number, visit:(index:number) => void) {
  let top = Infinity, bottom = -Infinity;
  for (const ring of rings) for (const [, y] of ring) { if (y < top) top = y; if (y > bottom) bottom = y }
  const rowFrom = Math.max(-PAD, Math.ceil(top / cell - .5)), rowTo = Math.min(GRID + PAD - 1, Math.floor(bottom / cell - .5));
  const cross:number[] = [];
  for (let row = rowFrom; row <= rowTo; row++) {
    const y = (row + .5) * cell;
    cross.length = 0;
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1]!, [bx, by] = ring[i]!;
        if ((ay <= y) !== (by <= y)) cross.push(ax + (y - ay) / (by - ay) * (bx - ax));
      }
    }
    cross.sort((left, right) => left - right);
    for (let k = 0; k + 1 < cross.length; k += 2) {
      const colFrom = Math.max(-PAD, Math.ceil(cross[k]! / cell - .5)), colTo = Math.min(GRID + PAD - 1, Math.floor(cross[k + 1]! / cell - .5));
      for (let col = colFrom; col <= colTo; col++) visit((row + PAD) * SIDE + col + PAD);
    }
  }
}
// 고리 첫째(바깥)의 꼭짓점 평균이 든 칸(격자 밖이면 -1)
function centerCell(rings:readonly Ring[], cell:number):number {
  const outer = rings[0];
  if (!outer?.length) return -1;
  let sumX = 0, sumY = 0;
  for (const [x, y] of outer) { sumX += x; sumY += y }
  const col = Math.floor(sumX / outer.length / cell) + PAD, row = Math.floor(sumY / outer.length / cell) + PAD;
  return col >= 0 && col < SIDE && row >= 0 && row < SIDE ? row * SIDE + col : -1;
}

interface Shape { rings:readonly Ring[]; area:number; x0:number; y0:number; x1:number; y1:number }
function signedArea(ring:Ring):number {
  let twice = 0;
  for (let i = 1; i < ring.length; i++) twice += ring[i - 1]![0] * ring[i]![1] - ring[i]![0] * ring[i - 1]![1];
  return twice / 2;
}
function shapeOf(rings:readonly Ring[]):Shape {
  let area = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const ring of rings) {
    area += signedArea(ring);
    for (const [x, y] of ring) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  }
  return { rings, area: Math.abs(area), x0, y0, x1, y1 };
}
// 피처 하나를 건물 면마다 나눈다: OpenFreeMap 은 칸 값이 같은 건물을 한 피처로 묶어 준다(18곳에서 피처 1,237개에 건물 25,152면). 바깥 고리는 첫 고리와 도는 방향이 같다
function splitPolygons(rings:readonly Ring[]):Ring[][] {
  const out:Ring[][] = [];
  let outerSign = 0;
  for (const ring of rings) {
    const sign = Math.sign(signedArea(ring));
    if (!sign) continue;
    outerSign ||= sign;
    if (sign === outerSign) out.push([ring]); else out.at(-1)!.push(ring);
  }
  return out;
}
// 가로줄 y 가 면 안을 지나는 구간들(짝홀 — 들어감, 나옴, …)
function crossings(rings:readonly Ring[], y:number):number[] {
  const cross:number[] = [];
  for (const ring of rings) for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]!, [bx, by] = ring[i]!;
    if ((ay <= y) !== (by <= y)) cross.push(ax + (y - ay) / (by - ay) * (bx - ax));
  }
  return cross.sort((left, right) => left - right);
}
// 두 면이 겹친 넓이: 타일 좌표 한 칸(z14 에서 약 0.5 m)마다 가로줄로 잰다 — 폭 12 m 남짓한 아파트에는 위의 3.8 m 격자가 너무 굵다
function sharedArea(one:Shape, two:Shape):number {
  const top = Math.max(one.y0, two.y0), bottom = Math.min(one.y1, two.y1);
  if (bottom <= top || Math.min(one.x1, two.x1) <= Math.max(one.x0, two.x0)) return 0;
  const rows = Math.ceil(bottom - top), step = (bottom - top) / rows;
  let sum = 0;
  for (let row = 0; row < rows; row++) {
    const y = top + (row + .5) * step, left = crossings(one.rings, y), right = crossings(two.rings, y);
    // 두 줄의 구간을 나란히 훑는다(먼저 끝나는 쪽을 넘긴다)
    for (let i = 0, k = 0; i + 1 < left.length && k + 1 < right.length;) {
      sum += Math.max(0, Math.min(left[i + 1]!, right[k + 1]!) - Math.max(left[i]!, right[k]!));
      if (left[i + 1]! < right[k + 1]!) i += 2; else k += 2;
    }
  }
  return sum * step;
}
// 자리로 찾기: 타일을 INDEX × INDEX 칸으로 나눠 네모 범위가 걸치는 칸마다 담는다(타일 밖 버퍼는 가장자리 칸에)
const INDEX = 32;
function shapeIndex<Item extends { shape:Shape }>(items:readonly Item[], extent:number):(at:Shape) => Set<Item> {
  const cells = new Map<number, Item[]>(), slot = (value:number) => Math.min(INDEX - 1, Math.max(0, Math.floor(value / extent * INDEX)));
  const visit = (at:Shape, each:(key:number) => void) => {
    for (let row = slot(at.y0); row <= slot(at.y1); row++) for (let col = slot(at.x0); col <= slot(at.x1); col++) each(row * INDEX + col);
  };
  for (const item of items) visit(item.shape, key => { const list = cells.get(key); if (list) list.push(item); else cells.set(key, [item]) });
  return at => { const found = new Set<Item>(); visit(at, key => { for (const item of cells.get(key) ?? []) found.add(item) }); return found };
}
interface OwnBuilding { shape:Shape; feat:TileWriteFeature }
interface OsmBuilding { shape:Shape; heightM:number; baseM:number }
// 높이를 모르는 국토부 건물에 같은 건물인 OSM 건물의 높이(render_height)를 붙인다. 돌려주는 것은 붙인 수
function fillHeights(own:readonly OwnBuilding[], osm:readonly OsmBuilding[], extent:number):number {
  const unknown = own.filter(({ shape, feat }) => shape.area > 0 && Number.isNaN(buildingHeightM(feat.props)));
  if (!unknown.length || !osm.length) return 0;
  const osmNear = shapeIndex(osm, extent), ownNear = shapeIndex(own, extent), found:[OwnBuilding, number][] = [];
  for (const building of unknown) {
    const { shape } = building, shares = [...osmNear(shape)].map(item => ({ item, area: sharedArea(shape, item.shape) }));
    const match = shares.find(({ item, area }) => area >= shape.area * SAME_SHARE && area >= item.shape.area * SAME_SHARE);
    if (!match) continue;
    const { heightM, baseM, shape: osmShape } = match.item;
    if (!(heightM > 0) || heightM === OFM_DEFAULT_M || baseM > 0) continue;   // baseM: 땅에서 서지 않는 위층 조각
    if (shares.some(({ item, area }) => item.heightM !== heightM && area > shape.area * OTHER_SHARE)) continue;
    if ([...ownNear(osmShape)].some(other => other !== building && sharedArea(other.shape, osmShape) > osmShape.area * OTHER_SHARE)) continue;
    found.push([building, heightM]);
  }
  for (const [{ feat }, heightM] of found) feat.props = { ...feat.props, render_height: heightM };
  return found.length;
}
const cleanProps = (props:Record<string, string | number | null>):Record<string, string | number> =>
  Object.fromEntries(Object.entries(props).filter((entry):entry is [string, string | number] => entry[1] !== null));

// kr: 국토부 건물 타일(층 building 이 든 것 — 부른 쪽이 isBuildingTile 로 확인) · ofm: 같은 z/x/y 의 OpenFreeMap 타일(층 여럿 — building 만 본다).
//  결과는 층 building 하나(국토부 extent). 더할 OSM 건물도 채울 높이도 없으면 국토부 타일 그대로
export function mergeBuildingTiles(kr:Uint8Array, ofm:Uint8Array):Uint8Array {
  const own = readLayer(kr, 'building'), extra = readLayer(ofm, 'building');
  if (!extra.feats.length) return kr;
  const extent = own.extent, cell = extent / GRID, scale = extent / extra.extent;
  const taken = new Uint8Array(SIDE * SIDE), ownBuildings:OwnBuilding[] = [];
  for (const feat of own.feats) {
    if (feat.type !== 3) continue;
    const rings = ringsOf(feat.geom);
    eachCell(rings, cell, index => { taken[index] = 1 });
    ownBuildings.push({ shape: shapeOf(rings), feat: { type: 3, parts: rings, props: cleanProps(feat.props) } });
  }
  const added:TileWriteFeature[] = [], osm:OsmBuilding[] = [];
  for (const feat of extra.feats) {
    if (feat.type !== 3) continue;
    const rings = ringsOf(feat.geom).map(ring => ring.map(([x, y]):[number, number] => [Math.round(x * scale), Math.round(y * scale)]));
    const heightM = buildingHeightM(feat.props), baseM = buildingBaseM(feat.props), props = cleanProps(feat.props);
    // 피처가 아니라 건물 면마다 가린다(splitPolygons 참고) — 묶음째 보면 국토부에 없는 새 건물이 같은 높이의 다른 건물 때문에 버려지고, 이미 있는 건물이 두 겹으로 선다.
    //  번호는 원래 피처 것을 그대로 물려준다(도시 건물의 색 · 모양이 번호와 자리로 정해진다 — city/mesh.mts seedOf)
    for (const polygon of splitPolygons(rings)) {
      osm.push({ shape: shapeOf(polygon), heightM, baseM });
      let cells = 0, covered = 0;
      eachCell(polygon, cell, index => { cells++; covered += taken[index]! });
      if (!cells) { const index = centerCell(polygon, cell); cells = 1; covered = index >= 0 ? taken[index]! : 0 }
      if (covered / cells >= OVERLAP_SHARE) continue;
      added.push({ ...(feat.id === undefined ? {} : { id: feat.id }), type: 3, parts: polygon, props });
    }
  }
  const filled = fillHeights(ownBuildings, osm, extent);
  if (!added.length && !filled) return kr;
  return encodeLayer('building', [...ownBuildings.map(({ feat }) => feat), ...added], extent);
}
