// 북촌 한옥 틀 591동(OSM 크기로 고른 근사) 가운데 한옥이 아닌 것을 국토부 원본으로 가려 not_hanok.json 을 만든다 — 그다음 make.mjs 를 돌린다.
//   ogr2ogr -f GeoJSONSeq 북촌.geojsonl /vsizip/<AL_D010_11_….zip>/<AL_D010_11_….shp> -oo ENCODING=CP949 -spat_srs EPSG:4326 -spat 126.980 37.576 126.992 37.587 -t_srs EPSG:4326
//   node tools/monument_keep/not_hanok.mjs 북촌.geojsonl
// 원본(V-World GIS건물통합정보 — 받는 법은 pipeline/build_kr_buildings.py)에는 타일에 싣지 않은 구조(A11)가 있다.
// 한옥이 아님 = 집을 가장 많이 덮는 건물의 구조가 목구조가 아니며(층수는 따지지 않는다 · 값이 없거나 「기타구조」면 모르는 것으로 본다), 그 건물이 이 집 자리의 것(집의 절반 이상을 덮거나 건물의 절반 이상이 이 집 안 —
// 또는 그렇게 확인된 같은 건물에 30% 이상 걸친 집: OSM 이 한 건물을 둘로 나눈 것). 겹침이 모자라면 근거 부족으로 한옥 틀 그대로 둔다.
import { readFileSync, writeFileSync } from 'node:fs';
import { BC_BUILDINGS } from '../../web/city/monuments_bukchon_data.mts';
import { BC_ORIGIN } from '../../web/city/monuments_data.mts';
import { pointInRing, bbox } from '../../web/city/geom.mts';

const STEP_M = .5, TOUCH = .3, SAME = .5;
const kx = 111320 * Math.cos(BC_ORIGIN[1] * Math.PI / 180), ky = 110574;
const inRings = (x, y, rings) => rings.reduce((inside, ring) => inside !== pointInRing(x, y, ring), false);
function cells(rings) {
  const [x0, y0, x1, y1] = bbox(rings[0]), out = [];
  for (let x = x0 + STEP_M / 2; x < x1; x += STEP_M) for (let y = y0 + STEP_M / 2; y < y1; y += STEP_M) if (inRings(x, y, rings)) out.push([x, y]);
  return out;
}
const lands = readFileSync(process.argv[2], 'utf8').split('\n').filter(line => line.trim()).flatMap(line => {
  const { geometry, properties } = JSON.parse(line.replace(/^\x1e/, ''));
  return (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates).map(poly => {
    const rings = poly.map(ring => ring.flatMap(([lng, lat]) => [(lng - BC_ORIGIN[0]) * kx, (lat - BC_ORIGIN[1]) * ky]));
    return { rings, box: bbox(rings[0]), props: properties };
  });
});
const rows = BC_BUILDINGS.filter(each => each.name === '한옥').map(each => {
  const ring = each.p.map((v, i) => v * 1e-6 * (i % 2 ? ky : kx)), [x0, y0, x1, y1] = bbox(ring), own = cells([ring]);
  const best = lands.filter(({ box }) => box[0] < x1 && box[2] > x0 && box[1] < y1 && box[3] > y0)
    .map(land => ({ land, hit: own.filter(([x, y]) => inRings(x, y, land.rings)).length })).sort((a, b) => b.hit - a.hit)[0];
  if (!best?.hit) return { id: each.id, home: 0 };
  const { A1, A11, A26, A16, A9, A13 } = best.land.props;
  return { id: each.id, home: best.hit / own.length, land: best.hit / cells(best.land.rings).length, uid: A1, structure: A11, floors: A26, height: A16, use: A9, approved: A13 };
});
const seated = rows.filter(row => row.home >= TOUCH), unknown = seated.filter(row => !row.structure || row.structure === '기타구조');
const other = seated.filter(row => !unknown.includes(row) && !row.structure.includes('목구조'));
const sure = other.filter(row => row.home >= SAME || row.land >= SAME), uids = new Set(sure.map(row => row.uid));
const picked = other.filter(row => uids.has(row.uid)), left = other.filter(row => !picked.includes(row));
const show = row => ({ ...row, home: +row.home.toFixed(2), land: +row.land.toFixed(2) });
const split = list => `${list.length}(3층 이상 ${list.filter(row => row.floors >= 3).length} · 1~2층 ${list.filter(row => row.floors < 3).length})`;
console.log(`한옥 틀 ${rows.length} · 목구조 ${seated.length - unknown.length - other.length} · 구조 모름 ${unknown.length} · 겹치는 건물 모자람 ${rows.length - seated.length} · 목구조 아님 ${split(other)} → 한옥 아님 ${split(picked)} · 그대로 ${split(left)}`);
for (const row of left) console.log('  그대로', JSON.stringify(show(row)));
writeFileSync(new URL('not_hanok.json', import.meta.url), `[\n${picked.sort((a, b) => a.id - b.id).map(row => '  ' + JSON.stringify(show(row))).join(',\n')}\n]\n`);
