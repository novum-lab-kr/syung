// 문화유산 구역에서 되살릴 도시 건물 목록(web/city/monuments_keep_data.mts)을 만든다 — node 내장만(설치 없이 · 국토부 · OpenFreeMap 타일을 받는다)
//   node tools/monument_keep/make.mjs
// 되살릴 건물은 타일 윤곽 안의 점으로 고르니, 국토부 건물 타일을 갱신하면 이 도구도 다시 돌린다(안 돌리면 새 윤곽과 점이 어긋나 건물이 숨거나 상자와 겹친다).
// 구역 둘레 안의 원래 건물은 전용 모델과 겹치지 않게 통째로 숨긴다(monuments_data.mts MONUMENT_HIDES). 그 가운데 전용 모델과 겹치지 않는 것은
// 창 없는 중립 상자보다 그 모드의 도시 건물이 낫다 — 그런 건물마다 안쪽 점 하나(points)를 내고, 엔진(mesh.mts landmarkPart)이 점이 든 건물을 숨기지 않는다.
// 도시 건물이 덮지 않는 중립 상자는 빈자리가 되지 않게 그대로 짓는다(frames — OSM id). 타일이 높이 · 층수를 몰라 아는 높이보다 낮아질 상자도 그대로 짓고 그 자리 타일을 숨긴다.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as places from '../../web/city/monuments_data.mts';
import { BC_BUILDINGS } from '../../web/city/monuments_bukchon_data.mts';
import { MD_BUILDINGS } from '../../web/city/monuments_myeongdong_data.mts';
import { JG_BUILDINGS } from '../../web/city/monuments_jogyesa_data.mts';
import { SD_BUILDINGS } from '../../web/city/monuments_seodaemun_data.mts';
import { HIN_BUILDINGS } from '../../web/city/monuments_heonin_data.mts';
import { interiorPoint, pointInRing, bbox, area } from '../../web/city/geom.mts';
import { heightOf } from '../../web/city/monument_modern.mts';
import { buildingHeightM } from '../../web/map/building_props.mts';
import { mergeBuildingTiles } from '../../web/map/building_merge.mts';
import { readLayer, ringsOf } from '../../web/map/real_roads.mts';

const OUT = fileURLToPath(new URL('../../web/city/monuments_keep_data.mts', import.meta.url));
const KR = 'https://map.syung.novum-lab.com/api/buildings', OFM = 'https://tiles.openfreemap.org/planet';
const ZOOM = 14, STEP_M = .7, EDGE_M = .4;   // EDGE_M: 점이 벽에서 떨어질 거리(좌표를 1e-6 도로 줄여도 안팎이 안 바뀌게)
const HIDE_SHARE = .3;    // 건물의 이만큼을 전용 모델이 덮거나, 건물이 전용 모델 하나의 이만큼을 덮으면 숨긴다(북촌에서 겹치는 비율이 10% 아래 · 30% 위 두 무리로 갈린다)
const COVER_SHARE = .3;   // 중립 상자의 이만큼을 되살린 건물이 덮으면 상자를 짓지 않는다
const MISSING_M = 9, STOREY_M = 3.3;   // 높이를 모르는 도시 건물이 서는 높이(mesh.mts missingHeightM 기본값) · 이보다 한 층 넘게 높은 상자만 남긴다
const OFFICE = 682119245; // 헌인릉 관리사무소

// 한옥 틀로 골랐지만 국토부 원본으로 한옥이 아닌 것이 확인된 집(not_hanok.mjs) — 전용 모델에서 빼고 다른 일반 건물처럼 다룬다
const NOT_HANOK = new Set(JSON.parse(readFileSync(new URL('not_hanok.json', import.meta.url), 'utf8')).map(each => each.id));

// neutral: 중립 상자로 짓던 건물(나머지는 전용 모델) · only: 이 건물 자리의 도시 건물만 되살린다(왕릉 — 나머지는 비각 · 재실이라 한옥 틀이 선다)
const ZONES = [
  { zone: 'bukchon', pre: 'BC', buildings: BC_BUILDINGS, neutral: each => each.name !== '한옥' || NOT_HANOK.has(each.id) },
  { zone: 'myeongdong', pre: 'MD', buildings: MD_BUILDINGS, neutral: each => ![210335697, 1139745172].includes(each.id) },
  { zone: 'jogyesa', pre: 'JG', buildings: JG_BUILDINGS, neutral: each => !['대웅전', '일주문'].includes(each.name) },
  { zone: 'seodaemun', pre: 'SD', buildings: SD_BUILDINGS, neutral: each => ['', '한센병사', '쉼터', '자동발권기'].includes(each.name) },
  { zone: 'heonin', pre: 'HIN', buildings: HIN_BUILDINGS, neutral: each => each.id === OFFICE, only: [OFFICE] },
];

const get = async url => { const res = await fetch(url); if (!res.ok) throw new Error(`${res.status} ${url}`); return new Uint8Array(await res.arrayBuffer()) };
const template = (await (await fetch(OFM)).json()).tiles[0];
const tiles = new Map();
async function tile(x, y) {
  const key = `${x}/${y}`;
  if (!tiles.has(key)) {
    const [kr, ofm] = await Promise.all([get(`${KR}/${ZOOM}/${x}/${y}.pbf`), get(template.replace('{z}', ZOOM).replace('{x}', x).replace('{y}', y))]);
    tiles.set(key, readLayer(mergeBuildingTiles(kr, ofm), 'building'));
  }
  return tiles.get(key);
}
const count = 2 ** ZOOM;
const mercX = lng => (lng + 180) / 360 * count, mercY = lat => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * count;
const lngOf = x => x / count * 360 - 180, latOf = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / count))) * 180 / Math.PI;
const inRings = (x, y, rings) => rings.reduce((inside, ring) => inside !== pointInRing(x, y, ring), false);
const center = ring => { const [x0, y0, x1, y1] = bbox(ring); return [(x0 + x1) / 2, (y0 + y1) / 2] };

// shape 면적 가운데 others 가 덮는 비율
function share(shape, others) {
  const [x0, y0, x1, y1] = bbox(shape.rings[0]); let all = 0, hit = 0;
  const near = others.filter(({ rings: [ring] }) => { const b = bbox(ring); return b[0] < x1 && b[2] > x0 && b[1] < y1 && b[3] > y0 });
  for (let x = x0 + STEP_M / 2; x < x1; x += STEP_M) for (let y = y0 + STEP_M / 2; y < y1; y += STEP_M) {
    if (!inRings(x, y, shape.rings)) continue;
    all++; if (near.some(each => inRings(x, y, each.rings))) hit++;
  }
  return all ? hit / all : 0;
}
// 지물의 고리들 → 다각형들(바깥 고리 뒤에 그 안의 구멍): 바깥 고리 안에 든 고리는 구멍으로 본다
function polygonsOf(rings) {
  const out = [];
  for (const ring of [...rings].sort((a, b) => area(b) - area(a))) {
    const owner = out.find(([outer]) => pointInRing(ring[0], ring[1], outer));
    if (owner) owner.push(ring); else out.push([ring]);
  }
  return out;
}

// 건물 안쪽 점: 겹쳐 있는 숨길 건물(hidden) 안에는 들지 않게 — 벽에서 떨어진 점 → 그냥 빈 점 차례로, 가운데에 가장 가까운 것을 고른다(빈 점이 없으면 undefined)
function pointOf(rings, hidden) {
  const first = interiorPoint(rings[0], rings.slice(1)), [x0, y0, x1, y1] = bbox(rings[0]), spots = [first];
  for (let x = x0 + STEP_M / 2; x < x1; x += STEP_M) for (let y = y0 + STEP_M / 2; y < y1; y += STEP_M) spots.push([x, y]);
  spots.sort((a, b) => Math.hypot(a[0] - first[0], a[1] - first[1]) - Math.hypot(b[0] - first[0], b[1] - first[1]));
  const free = (x, y) => inRings(x, y, rings) && !hidden.some(each => inRings(x, y, each.rings));
  const clear = ([x, y]) => free(x, y) && free(x + EDGE_M, y) && free(x - EDGE_M, y) && free(x, y + EDGE_M) && free(x, y - EDGE_M);
  return spots.find(clear) ?? spots.find(([x, y]) => free(x, y));
}

const result = {};
for (const { zone, pre, buildings, neutral, only } of ZONES) {
  const at = places[`${pre}_AT`], origin = places[`${pre}_ORIGIN`], kx = 111320 * Math.cos(at[1] * Math.PI / 180), ky = 110574;
  const areas = places.MONUMENT_HIDES.filter(hide => hide.area && hide.lngLat === at).map(hide => hide.area);
  const own = buildings.map(each => ({ each, rings: [each.p.map((v, i) => i % 2 ? (v * 1e-6 + origin[1] - at[1]) * ky : (v * 1e-6 + origin[0] - at[0]) * kx)] }));
  const models = own.filter(({ each }) => !neutral(each)), boxes = own.filter(({ each }) => neutral(each));
  const target = only && own.filter(({ each }) => only.includes(each.id));
  const lngs = areas.flat().map(p => p[0]), lats = areas.flat().map(p => p[1]), pieces = [];
  for (let x = Math.floor(mercX(Math.min(...lngs))); x <= Math.floor(mercX(Math.max(...lngs))); x++)
    for (let y = Math.floor(mercY(Math.max(...lats))); y <= Math.floor(mercY(Math.min(...lats))); y++) {
      const { feats, extent } = await tile(x, y);
      for (const feat of feats) if (feat.type === 3) for (const poly of polygonsOf(ringsOf(feat.geom).filter(ring => ring.length > 3).map(ring => ring.flat()))) {
        const rings = poly.map(ring => ring.map((v, i) => i % 2 ? (latOf(y + v / extent) - at[1]) * ky : (lngOf(x + v / extent) - at[0]) * kx));
        const [cx, cy] = center(rings[0]);
        if (!areas.some(ring => pointInRing(cx / kx + at[0], cy / ky + at[1], ring.flat()))) continue;
        const shape = { rings, tile: `${x}/${y}`, props: feat.props };
        shape.model = share(shape, models);
        shape.keep = target ? share(shape, target) >= .5 : shape.model < HIDE_SHARE && !models.some(model => share(model, [shape]) >= HIDE_SHARE);
        pieces.push(shape);
      }
    }
  // 높이를 아는 상자의 자리를 높이 모르는 타일이 차지하면 건물이 낮아진다(현대엔지니어링 35 → 9 m) — 상자를 남기고, 겹치는 타일은 전용 모델과 같은 기준으로 숨긴다
  const blank = pieces.filter(piece => piece.keep && !Number.isFinite(buildingHeightM(piece.props)));
  const tall = target ? [] : boxes.filter(box => heightOf(box.each, 0) > MISSING_M + STOREY_M && share(box, blank) >= COVER_SHARE);
  for (const piece of pieces) if (piece.keep && (share(piece, tall) >= HIDE_SHARE || tall.some(box => share(box, [piece]) >= HIDE_SHARE))) piece.keep = false;
  for (const box of tall) console.log(`  상자로 둠(타일이 높이를 몰라 낮아짐) ${box.each.id} ${box.each.name} ${heightOf(box.each, 0).toFixed(1)} m`);
  const kept = pieces.filter(piece => piece.keep), hidden = pieces.filter(piece => !piece.keep), points = [];
  for (const piece of kept) {
    const { rings } = piece;
    if (points.some(([px, py]) => inRings(px, py, rings))) continue;   // (옆 타일의 같은 건물 조각)
    const point = pointOf(rings, hidden);
    // 숨길 건물 안에 다 든 부스러기 조각(1 m² 아래)은 점을 내면 그 숨길 건물까지 되살아나 한옥과 겹친다 — 되살리지 않는다
    if (point) points.push(point); else piece.keep = false;
  }
  const packed = points.map(([px, py]) => [Math.round((px / kx + at[0] - origin[0]) * 1e6), Math.round((py / ky + at[1] - origin[1]) * 1e6)]);
  const back = packed.map(([px, py]) => [(px * 1e-6 + origin[0] - at[0]) * kx, (py * 1e-6 + origin[1] - at[1]) * ky]);
  const bare = boxes.filter(box => share(box, kept) < COVER_SHARE);
  // 한옥이 아니어도 그 자리 도시 건물이 옆 한옥을 덮어 숨겨진 집은 창 없는 상자가 되느니 한옥 틀로 둔다
  const asHanok = bare.filter(({ each }) => NOT_HANOK.delete(each.id)), frames = bare.filter(box => !asHanok.includes(box));
  for (const { each } of asHanok) console.log(`  한옥 틀로 둠(도시 건물이 옆 한옥을 덮어 숨겨짐) ${each.id}`);
  result[zone] = { points: packed.flat(), frames: frames.map(({ each }) => each.id).sort((a, b) => a - b) };
  // 점만으로 다시 고른 결과가 위 판정과 같은지 · 되살린 건물이 덮는 모델 수
  const wrong = pieces.filter(piece => piece.keep !== back.some(([px, py]) => inRings(px, py, piece.rings)));
  const swallowed = models.filter(model => share(model, kept) >= HIDE_SHARE);
  console.log(`${zone}: 숨기던 건물 ${pieces.length} → 되살림 ${kept.length}(점 ${points.length}) · 중립 상자 ${boxes.length} → 남김 ${frames.length} · 점 판정이 다른 조각 ${wrong.length} · 되살린 건물이 30% 넘게 덮는 전용 모델 ${swallowed.length}`);
  for (const piece of wrong) console.log('  다름', piece.tile, piece.keep, Math.round(area(piece.rings[0])), 'm²', JSON.stringify(piece.props));
  if (process.argv.includes('--list')) {
    const place = shape => { const [cx, cy] = center(shape.rings[0]); return `${(cx / kx + at[0]).toFixed(6)},${(cy / ky + at[1]).toFixed(6)} ${Math.round(area(shape.rings[0]))}m²` };
    for (const model of swallowed) console.log('  덮임', place(model), model.each.id, model.each.name, share(model, kept).toFixed(2));
    for (const box of frames) console.log('  상자', place(box), box.each.id, box.each.name, share(box, kept).toFixed(2));
    if (zone !== 'bukchon') for (const piece of pieces) console.log(piece.keep ? '  되살림' : '  숨김', place(piece), JSON.stringify(piece.props), piece.model.toFixed(2));
  }
}

const body = Object.entries(result).map(([zone, { points, frames }]) => `  ${zone}: { points: [${points}], frames: [${frames}] },`).join('\n');
writeFileSync(OUT, `// 생성물 — 직접 고치지 말 것. node tools/monument_keep/make.mjs 가 만든다(규칙은 그 파일 머리).
// points: 문화유산 구역 둘레 안이지만 숨기지 않을 도시 건물마다 안쪽 점 하나 — (경도 − 구역 원점) × 1e6 · (위도 − 원점) × 1e6 짝(원점 monuments_data.mts *_ORIGIN).
// frames: 도시 건물이 덮지 않아 그대로 짓는 중립 상자의 OSM id. 출처: 국토교통부 GIS건물통합정보(CC BY) · © OpenStreetMap contributors (ODbL).
export const MONUMENT_KEEP:Record<${Object.keys(result).map(zone => `'${zone}'`).join(' | ')}, { points:number[]; frames:number[] }> = {
${body}
};
// 북촌 한옥 틀(monuments_bukchon_data.mts name '한옥') 가운데 짓지 않을 집의 OSM id — 국토부 원본에서 목구조가 아닌 건물로 확인된 것(tools/monument_keep/not_hanok.json · 도시 건물이 서지 못하는 자리는 뺌)
export const BC_NOT_HANOK:number[] = [${[...NOT_HANOK]}];
`);
