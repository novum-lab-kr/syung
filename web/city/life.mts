// 심시티 생활 — what makes the miniature city live: street trees and park trees, street lamps (lit after
// dark, with their pools of light), little cars driving the streets, people on the pavements, zebra
// crossings where the real ones are (city/crosswalks.mts — none where the data has none). Drawn on the train overlay canvas (WebGL2), after the building walls have
// written their depth, so everything hides behind the buildings as the trains do.
//
// Everything is placed from the vector tiles' own data: streets (transportation), buildings, water,
// landcover (urban parks are landcover grass/wood in OpenMapTiles), landuse zones and POIs. Placement
// is per z14 tile ("cell"), built once in time slices while the map keeps its frame rate, cached on the
// GPU and culled by a sub-grid of each cell. A tree, a lamp or a crossing never moves once placed: the
// hash of its rounded position decides its look. Every colour, metre and zoom comes from the style pack.
//
//   const life = new CityLife({pack, exits, deck}); life.init(gl, maplibregl, map);   exits: () => [[lon, lat], …] 지하철 출구(표지가 서는 자리),
//   deck: (x, y, r) => ((px, py, m) => bool) | null 고가 상판 · 승강장 밑인지(CityViaduct.deckProbe, 출구를 옮길 때 피한다)
//   life.render(gl, matrix, {now, zoom, pitch, bearing, dark, tone, lampPool, cars, crossings, people, phone, reducedMotion, pixelRatio, bounds, mapOn, moving, sun});
//   tone: 팩의 modes 항목(모드 설정 city.tone), lampPool: 가로등 빛 웅덩이 배수(모드 설정 city.lampPool, null 이면 그 tone 의 lampPool)
//   life.animating(); life.dispose(gl);
//   people: both city modes draw them (the same figures on the same pavements; the mode only tones their colours); false hides them.

import { PAPER_CAR, SketchTrees, inked, inkedVS, paperCarVS, type SketchTreeView } from './watercolor_trees.mts';
import SEOUL from '../modes/basic/city.mts';
import { BULB_FS, bulbSize } from '../modes/coaster/night.mts';
import { toneRGB, hexRgb, MPP } from './style.mts';
import { cityGrow } from './zoom_gate.mts';
import type { CityStylePack } from './style.mts';
import { RoadGraph, TrafficSim, VehicleRenderer, compileProgram, hashi, visibleRanges, sampleS } from './traffic.mts';
import type { Box, Edge, RoadLine, TrafficPack, Visible } from './traffic.mts';
import type { MapGeoJSONFeature } from 'maplibre-gl';
import { roadAreaIndex, measureLines } from './road_width.mts';
import { queryTiles } from '../map/tile_stamp.mts';

type Theme = 'light' | 'dark';
type Hex = string;
type XY = [number, number];
type MinMax = [number, number];
type Tri = [number[], number[], number[]];
type V3 = [number, number, number];
type V6 = [number, number, number, number, number, number];
// 팩(modes/basic/city.mts · 조선 web/modes/joseon/style.mts 가 덧쓴 것)에서 이 파일이 읽는 칸
interface TreesSpec {
  streetSpacingM:Record<string, number | undefined>; streetHeightM:MinMax; streetCrownDiameterM:MinMax; trunkDiameterM:number; shapeWeights:{ upright:number };
  colors:Record<Theme, Hex[]>; weights:number[]; trunk:Record<Theme, Hex>; parkAreaPerTreeM2:number; parkMinSpacingM:number; parkHeightM:MinMax; parkCrownDiameterM:MinMax;
  maxVisible:{ desktop:number; phone:number };
}
// 가로등(조선: torch 횃불 · lantern 초롱은 팩에 있을 때만)
interface LampSpec {
  spacingM:number; minorSpacingM:number; primaryStaggerM:number; intersectionClearanceM:number; heightM:number; armM:number; poleDiameterM:number; pole:Record<Theme, Hex>;
  light:Hex; poolRadiusM:number; poolOpacity:number; simcityPoolMaxOpacity:number;
  torch?:{ basketM:number; basketWidthM:number; flameM:number; flameWidthM:number; glowMul?:number; flame:[Hex, Hex] };
  lantern?:{ widthM:number; heightM:number };
}
interface PeopleSpec {
  heightM:number; per100M:Record<'residential' | 'commercial' | 'retail' | 'industrial' | 'park', number>; clothes:Hex[]; hair?:Hex[]; skin:Record<Theme, Hex>;
  maxVisible:{ desktop:number; phone:number }; speedMps:MinMax; outfits?:{ shirt:Hex; lower:Hex }[]; outfitWeights?:number[];
}
type VehiclesSpec = TrafficPack['props']['vehicles'] & { maxVisible:{ desktop:number; phone:number } };
interface NightLights { lampPool?:{ opacity:number; radiusMul?:number; lod:MinMax }; carBeam?:{ opacity?:number; minZoom?:number } }
// 모드마다 색 맞추기 칸(팩 modes.simcity · coaster) 중 이 파일이 읽는 것 — modes 는 이름 칸과 colorMath 가 섞여 읽는 자리에서만 이 모양으로(D-W11)
interface LifeModeTone { lampPool:number; shadowOpacity:Record<Theme, number> }
export interface LifePack extends CityStylePack {
  props:{ trees:TreesSpec; lamps:LampSpec; people:PeopleSpec; vehicles:VehiclesSpec; toy?:{ tree:number; upright:boolean; car:number; sketch?:'paint' | 'pen' | 'ink'; far?:{ zoom:MinMax; grow:number; leaf:Hex; trunk:Hex }; near?:{ zoom:MinMax; size:number; park:number }; withBuildings?:boolean } };   // toy: 나무 · 차를 장난감처럼 키우는 배수(레트로만). far: 먼 줌 나무(명암 없는 한 색 · 더 크게). sketch: 나무를 붓 그림으로(수채화 — watercolor_trees.mts · ink 는 색 펜). near: 확대할수록 줌 zoom[0] → [1] 동안 나무 크기를 size 배 · 공원 나무 상한을 park 배까지 줄인다(수채화 — 화면을 덮는 정도가 비슷하게). withBuildings: 멀어지면 도시 건물과 같은 줌에서 같이 작아지다 사라진다(수채화 — 건물 없이 나무만 남지 않게)
  roads:CityStylePack['roads'] & { crossing:{ minZoom:number; stripeM:number; gapM:number; depthM:number; cornerSetbackM:number } };
  lighting:Record<Theme, { ambient:number; directional:number; color:Hex }> & { referenceSun:{ azimuthDeg:number; elevationDeg:number }; shadow:{ color:Hex } };
  lod:Record<'streetTrees' | 'parkTrees' | 'lamps' | 'vehicles' | 'people', MinMax>;
  buildingDefaults:{ glass:Record<Theme, Hex> };
  night?:CityStylePack['night'] & { lights?:NightLights };
}
// (팩 기본값 SEOUL 은 JSON 모양 그대로라 [최소, 최대] 칸이 number[] 로 추론된다 — constructor 에서 as unknown as LifePack)
// 지도 피처(maplibre querySourceFeatures 'ofm' — tile: 그 피처가 온 타일) — 층마다 모은 것
type Feature = MapGeoJSONFeature & { tile?:{ z:number; x:number; y:number } };
type LayerName = 'transportation' | 'building' | 'water' | 'landcover' | 'landuse' | 'poi';
type CellFeatures = Record<LayerName, Feature[]> & { road?:Feature[] };   // road: 실폭도로 면(source 'roads' — 바탕 지도가 늘 싣는다 map/layers.mts)
// 셀 하나의 소품을 8×8 칸으로 나눠 GPU 에 올린 것(start: 칸마다 처음 순번, 끝에 전체 수)
interface Binned { b:WebGLBuffer; n:number; start:Int32Array; stride:number; data?:Float32Array }   // data: 그리기 직전에 고르는 나무만(treesInView)
type BinnedKey = 'trees' | 'ptrees' | 'lamps' | 'cross';
// 사람이 걷는 길: 거리 한쪽 보도(e 는 길 그래프의 길) 또는 공원길(e 는 그 자리에서 만든 점 목록 — 마디 없음)
interface PathEdge { xs:Float64Array; ys:Float64Array; cum:Float64Array; len:number; a:null; b:null; width:number; box:number[] }
interface Walk { e:Edge | PathEdge; side:number; off:number; zone:number; live:number; len:number; path:boolean }
// z14 타일 하나(셀): render 가 만들고 build(생성기)가 채운다
interface LifeCell {
  key:string; x:number; y:number; box:Box; state:'pending' | 'building' | 'ready'; tries:number; retryAt?:number; missed?:number; absent?:string; readyAt?:number; bare?:boolean;
  gen?:Generator<undefined, void> | null; s0?:number; cur?:number; maxStep?:number; cpuMs?:number; phases?:[string, number][]; ms?:number;
  counts?:Partial<Record<'trees' | 'street' | 'lamps' | 'cross' | 'edges' | 'walks', number>>;
  inGraph?:boolean; inBuilding?:(x:number, y:number, m:number) => boolean; exitSpots?:Map<string, XY>;
  trees?:Binned; ptrees?:Binned; lamps?:Binned; cross?:Binned; crossAsk?:number; crossIn?:number[]; walks?:Walk[]; hot?:XY[]; sub?:{ SUB:number; sx:number; sy:number };
}
// 보도 위 사람 한 명(x · y · fx · fy 는 만들자마자 at(p) 가 넣는다 · hop: 길모퉁이를 돌아 다음 보도로 가는 중)
interface Person {
  id:number; w:Walk; s:number; dir:number; v:number; ph:number; pause:number; jit:number; shirt:number; pants:number; hair:number; look:number; sc:number; dying:boolean;
  x:number; y:number; fx:number; fy:number; hop?:{ x0:number; y0:number; t:number; T:number } | null;
}
type ExitDeck = ((px:number, py:number, m:number) => boolean) | null;
interface LifeOptions { pack?:LifePack; exits?:() => XY[]; deck?:(x:number, y:number, r:number) => ExitDeck }
// 스타크래프트 유닛(web/modes/starcraft/life_units.mts LifeUnits) — 이 파일이 부르는 draw 만
interface LifeUnitsLayer { draw(gl:WebGL2RenderingContext, MT:Float32Array, mu:number, o:Record<string, unknown>):number }
// render 가 받는 값(map/overlay.mjs 가 넘긴다)
export interface LifeRenderOptions {
  look?:LifePack; night?:{ lights?:unknown } | null; now?:number; zoom?:number; pitch?:number; bearing?:number; dark?:boolean; tone?:string; lampPool?:number | null;
  cars?:boolean; crossings?:boolean; people?:boolean; units?:{ people?:string[]; cars?:string[] } | null; lifeUnits?:LifeUnitsLayer | null; phone?:boolean; reducedMotion?:boolean; pixelRatio?:number;
  bounds?:number[]; mapOn?:boolean; moving?:boolean; sun?:{ azimuth:number; elevation:number } | null;
  treeKeepOut?:((x:number, y:number) => boolean) | null;   // 이 자리(지역 미터)에는 도시 나무를 심지 않는다 — 문화유산 모드의 경복궁 안(전용 나무가 따로 선다, 2026-10-31). 값이 바뀌면 칸을 다시 짓는다
  peopleDeck?:PeopleDeck | null;   // 기념물 월대처럼 땅보다 높은 바닥(있으면 그 위의 사람을 그 높이만큼 들어 올린다 — 광화문 월대, 2026-10-31)
  // 나눠 그리기(열차 캔버스의 정적 캐시 — map/static_layer.mts): 'static' 은 칸 짓기 · 나무 · 가로등 · 횡단보도 · 밤 웅덩이만, 'moving' 은 차 · 사람 · 유닛 · 밤 전구만
  // (전구는 높이 떠 있어 앞을 지나는 열차 · 차보다 나중에 섞여야 해서 움직이는 쪽). 없으면 지금처럼 한 번에 다
  // 'trees' 는 붓 그림 나무(스케치 · 수채화 — 깊이를 안 쓴다)만 색 + 깊이로: 정적 캐시가 나무 층을 따로 담는다. 그때 'static' 은 holdFlat 으로 붓 그림 나무를 빼고 그린다
  part?:'static' | 'moving' | 'trees';
  holdFlat?:boolean;
  treesLater?:boolean;   // 붓 그림 나무(깊이를 안 쓴다)는 이번에 그리지 않고 담아만 둔다 — 부른 쪽이 차 · 버스까지 그린 뒤(고가 앞에서) paintLater 로 그린다
}
export interface PeopleDeck { x:number; y:number; cos:number; sin:number; centerY:number; halfX:number; halfY:number; z:number }
// 한 장면의 셈(점검 스크립트 · 화면 밖 확인용 — window.__subwayWebGL.cityLife.stats)
interface LifeStats {
  cells:number; ready:number; trees:number; lamps:number; cross:number; cars:number; people:number; building:boolean; waiting:number; buildMs:number; cpuMs:number; maxStep:number;
  phases:LifeCell['phases'][]; counts:LifeCell['counts'][]; treeCand?:number; treeDrawn?:number; traffic?:TrafficSim['stats']; units?:number; ms?:number;
}
interface MapLike { querySourceFeatures(source:string, o:{ sourceLayer:string }):Feature[]; isSourceLoaded?(source:string):boolean; areTilesLoaded?():boolean; triggerRepaint?():void }

const EARTH = 40075016.685578488, ORIGIN:XY = [126.978, 37.5665];
const mercX = (lon:number) => lon / 360 + .5, mercY = (lat:number) => .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
const O = { x: mercX(ORIGIN[0]), y: mercY(ORIGIN[1]) }, MU = 1 / (EARTH * Math.cos(ORIGIN[1] * Math.PI / 180));   // one local metre, in mercator units (a mercator metre: true metres × 0.3 % across Seoul)
const toM = (lon:number, lat:number):XY => [(mercX(lon) - O.x) / MU, (mercY(lat) - O.y) / MU];
const GROW_MS = 700;   // 막 지은 칸의 나무가 다 돋는 시간(붓 · 펜 나무만)
const CELL_Z = 14, MINZ = 14.5, RASTER = 4;   // cells are the source's z14 tiles; nothing below MINZ; the water / landcover mask's cell (m)
const smooth = (a:number, b:number, x:number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) };
const ROAD = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']);
const SIDEWALK_TREES = new Set(['primary', 'secondary', 'tertiary']);
// 인도가 있는 쪽(poseAt 의 offset 부호) — 실폭도로 반쪽 길은 바깥쪽 하나만(안쪽은 맞은편 차도)
const kerbSides = (e:Edge):number[] => e.kerbSide ? [e.kerbSide] : [-1, 1];
// 지하철 출구 표지(map/platform.mjs ExitPillars)가 건물 · 나무와 겹치지 않게(덕배 2026-10-15): 출구 점이 건물 외곽선 안이나 벽에
// 붙어 있으면(OSM 출구는 건물 안 입구에 찍힌 게 많다) 가장 가까운 바깥으로 옮기고, 그 둘레엔 나무를 심지 않는다.
// 표지는 화면 크기라 줌 18 기준으로 잰다: 기둥 한 변 약 4 m(반대각 2.8 m), 장승 양옆 횃불은 가운데서 약 5 m.
export const EXIT_CLEAR = { wallM: 3, treeM: 7, maxMoveM: 25 };
// (x, y) 가 blocked(x, y, 여유 m) 면 둘레를 1 m 씩 넓혀 가며(16방향) 처음 비는 곳. 못 찾으면 그대로
export function clearSpot(x:number, y:number, blocked:(x:number, y:number, m:number) => boolean, { wallM = EXIT_CLEAR.wallM, maxMoveM = EXIT_CLEAR.maxMoveM } = {}):XY {
  if (!blocked(x, y, wallM)) return [x, y];
  for (let r = 1; r <= maxMoveM; r++) for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, px = x + r * Math.cos(a), py = y + r * Math.sin(a);
    if (!blocked(px, py, wallM)) return [px, py];
  }
  return [x, y];
}
// 국토부 건물(촘촘)일 때 출구 · 정류장 기둥 자리(CityLife.spotAt — 2026-12-13 사용자 「심시티는 추천으로」): 기둥은 화면 크기라 줌이 낮을수록
// 땅을 넓게 차지한다(출구 줌 16 약 10 m · 17 약 6.6 m 폭) — 그 줌의 기둥 반지름만큼 벽에서 띄우고, 이 거리 안에 빈 곳이 없으면 제자리
export const FIT_MOVE_M = 15;
// spotAt 이 기억하는 답 하나: 물은 조건과 자리
interface SpotKnown { wallM:number; deck:boolean; key:number | null; spot:{ x:number; y:number } | null }
// spotAt 이 더 피할 자리(mercator 를 받아 참이면 막힘) · 그 판이 바뀌면 달라지는 key(기억 칸 열쇠)
export interface SpotAvoid { key:number; at:(mx:number, my:number) => boolean }
const PICK = (weights:number[], r:number) => { let a = 0; for (let i = 0; i < weights.length; i++) { a += weights[i]!; if (r < a) return i } return weights.length - 1 };

// ── meshes ──────────────────────────────────────────────────────────────────────────────────────
// a flat-shaded icosphere (every face its own vertices and normal): the toy tree's crown
function icosphere(subdiv:number):Tri[] {
  const t = (1 + Math.sqrt(5)) / 2, V:number[][] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v => { const l = Math.hypot(...v); return v.map(c => c / l) });
  let F:number[][] = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mid = (a:number[], b:number[]) => { const m = [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2], l = Math.hypot(...m); return m.map(c => c / l) };
  let tris = F.map(f => f.map(i => V[i]!) as Tri);
  for (let s = 0; s < subdiv; s++) { const out:Tri[] = []; for (const [a, b, c] of tris) { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); out.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]) } tris = out }
  return tris;
}
// tree: part 0 the trunk (a prism, radius 1, z 0..1), part 1 the crown (a unit sphere about the origin). 7 floats a vertex.
const trunkSides = (lod:number) => lod ? 5 : 4;   // 줄기 꼭짓점(면마다 6개)이 메시 맨 앞이다 — 그림자는 그 뒤 수관만 그린다
function treeMesh(lod:number):Float32Array {
  const d:number[] = [], push = (p:number[], n:number[], part:number) => d.push(p[0]!, p[1]!, p[2]!, n[0]!, n[1]!, n[2]!, part);
  const sides = trunkSides(lod);
  for (let i = 0; i < sides; i++) { const a0 = i / sides * 2 * Math.PI, a1 = (i + 1) / sides * 2 * Math.PI, n:V3 = [Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0];
    const A:V3 = [Math.cos(a0), Math.sin(a0), 0], B:V3 = [Math.cos(a1), Math.sin(a1), 0], C:V3 = [Math.cos(a1), Math.sin(a1), 1], D:V3 = [Math.cos(a0), Math.sin(a0), 1];
    for (const p of [A, B, C, A, C, D]) push(p, n, 0) }
  for (const tri of icosphere(lod ? 1 : 0)) { const n = tri[0].map((c, k) => (c + tri[1][k]! + tri[2][k]!) / 3), l = Math.hypot(...n); for (const p of tri) push(p, n.map(c => c / l), 1) }
  return new Float32Array(d);
}
const TREE_STRIDE = 9;   // 나무 기록 하나의 칸 수(x, y, 키, 수관 지름 · 모양, 색, 차례, 방향 · 길/공원)
// 나무 기록 from 부터 count 그루 가운데 화면에 나올 수 있는 것만 out[at…] 에 차례 그대로 옮기고 다음 자리를 돌려준다.
// 빼는 것은 셰이더(TREE_VS)가 크기 0 으로 접는 나무(차례가 keep 뒤)와, 그림자까지 화면 네 변 가운데 한 변의 바깥에 통째로 있는 나무뿐 — 남는 그림은 같다.
// fade: 가장 크게 그릴 때의 배수 · shadow: 그림자도 그린다(수관 지름만큼 더 뻗는다) · trunkR: 줄기 반지름(m)
export interface TreeView { matrix:ArrayLike<number>; keep:number; fade:number; shadow:boolean; trunkR:number }
export function treesInView(out:Float32Array, at:number, data:Float32Array, from:number, count:number, { matrix:M, keep, fade, shadow, trunkR }:TreeView):number {
  const last = keep + .0301, reach = fade * (shadow ? 1.53 : .53), least = trunkR * fade, slack = 2;   // slack: 셰이더의 낮은 정밀도 몫(m)
  // 화면 네 변: w ± x · w ± y 가 0 보다 작으면 바깥(M 은 mercator → 화면, 자리는 m). 변마다 [x, y, 위로 뻗는 몫, 상수, 둘레 몫]
  const sides = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([row, sign]) => { const at4 = (k:number) => M[k * 4 + 3]! + sign! * M[k * 4 + row!]!, a = at4(0) * MU, b = at4(1) * MU; return [a, b, Math.max(0, at4(2) * MU), at4(3), Math.abs(a) + Math.abs(b)] as const });
  for (let i = from * TREE_STRIDE, end = i + count * TREE_STRIDE; i < end; i += TREE_STRIDE) {
    if (data[i + 6]! >= last) continue;
    const x = data[i]!, y = data[i + 1]!, high = data[i + 2]! * fade, wide = Math.max(data[i + 3]! * reach, least) + slack;
    let seen = true;
    for (const [a, b, up, d, around] of sides) if (a * x + b * y + up * high + d + around * wide < 0) { seen = false; break }
    if (!seen) continue;
    for (let k = 0; k < TREE_STRIDE; k++) out[at + k] = data[i + k]!;
    at += TREE_STRIDE;
  }
  return at;
}
// lamp: part 0 the pole and the arm, part 2 the head, part 1 the head's underside (the lamp, lit at night). The arm
// points +x. Vertices carry the centre-line point and the offset from it separately, so the shader can thicken a
// post that would otherwise be thinner than a pixel. 10 floats a vertex.
// A lantern post (L.lantern): a wooden post, a short arm on top and a paper 초롱 hanging from it, all lit at night,
// its middle at (armM, heightM − 0.2) where the night's bulb and pool are drawn.
// 횃불 (L.torch, 조선 모드): 나무 기둥 위 쇠 화로(part 2)에 불꽃(part 3). 불꽃은 셰이더가 흔들고(밤낮 모두 타오름), a_nrm.x 에
// 불꽃 안의 높이 몫(0 아래 주황 … 1 끝 노랑)을 싣는다. 밤의 불빛 · 바닥 빛은 기둥 위(armM 0, heightM − 0.2)에.
// 횃불 메시의 맨 끝 꼭짓점들이 불꽃이다(삼각형 8개) — 흔들리는 불꽃만 움직이는 몫으로 따로 그리려고 센다(나머지 기둥 · 화로는 정적 층 캐시에)
const TORCH_FLAME_VERTS = 24;
function lampMesh(L:LampSpec):Float32Array {
  const H = L.heightM, A = L.armM, r = L.poleDiameterM / 2, d:number[] = [];
  const quad = (P:[V6, V6, V6, V6], n:V3, part:number) => { for (const p of [P[0], P[1], P[2], P[0], P[2], P[3]]) d.push(p[0], p[1], p[2], p[3], p[4], p[5], n[0], n[1], n[2], part) };
  // a box about a centre line: c(x,y,z) is the point on the line, the rest the offset; the line runs along `axis`
  const box = (c0:V3, c1:V3, hy:number, hz:number, part:number, bottom = part) => {   // from c0 to c1 (centre points), half extents across (y) and up (z)
    const V = (c:V3, sy:number, sz:number):V6 => [c[0], c[1], c[2], 0, sy * hy, sz * hz];
    quad([V(c1, -1, -1), V(c1, 1, -1), V(c1, 1, 1), V(c1, -1, 1)], [1, 0, 0], part); quad([V(c0, 1, -1), V(c0, -1, -1), V(c0, -1, 1), V(c0, 1, 1)], [-1, 0, 0], part);
    quad([V(c1, 1, -1), V(c0, 1, -1), V(c0, 1, 1), V(c1, 1, 1)], [0, 1, 0], part); quad([V(c0, -1, -1), V(c1, -1, -1), V(c1, -1, 1), V(c0, -1, 1)], [0, -1, 0], part);
    quad([V(c0, -1, 1), V(c1, -1, 1), V(c1, 1, 1), V(c0, 1, 1)], [0, 0, 1], part); quad([V(c0, 1, -1), V(c1, 1, -1), V(c1, -1, -1), V(c0, -1, -1)], [0, 0, -1], bottom) };
  // the pole: a box standing up — centre line (0,0,z), offsets in x and y
  { const V = (z:number, sx:number, sy:number):V6 => [0, 0, z, sx * r, sy * r, 0];
    quad([V(0, 1, -1), V(0, 1, 1), V(H - .25, 1, 1), V(H - .25, 1, -1)], [1, 0, 0], 0); quad([V(0, -1, 1), V(0, -1, -1), V(H - .25, -1, -1), V(H - .25, -1, 1)], [-1, 0, 0], 0);
    quad([V(0, 1, 1), V(0, -1, 1), V(H - .25, -1, 1), V(H - .25, 1, 1)], [0, 1, 0], 0); quad([V(0, -1, -1), V(0, 1, -1), V(H - .25, 1, -1), V(H - .25, -1, -1)], [0, -1, 0], 0) }
  if (L.torch) {
    const F = L.torch, b0 = H + .05, b1 = b0 + F.basketM, fr = F.flameWidthM / 2, fz = b1 - .05, ft = fz + F.flameM;
    box([-F.basketWidthM / 2, 0, b0 + F.basketM / 2], [F.basketWidthM / 2, 0, b0 + F.basketM / 2], F.basketWidthM / 2, F.basketM / 2, 2);   // 화로
    { const V = (z:number, sx:number, sy:number):V6 => [0, 0, z, sx * r, sy * r, 0];   // 기둥 윗부분(화로까지)
      quad([V(H - .25, 1, -1), V(H - .25, 1, 1), V(b0, 1, 1), V(b0, 1, -1)], [1, 0, 0], 0); quad([V(H - .25, -1, 1), V(H - .25, -1, -1), V(b0, -1, -1), V(b0, -1, 1)], [-1, 0, 0], 0);
      quad([V(H - .25, 1, 1), V(H - .25, -1, 1), V(b0, -1, 1), V(b0, 1, 1)], [0, 1, 0], 0); quad([V(H - .25, -1, -1), V(H - .25, 1, -1), V(b0, 1, -1), V(b0, -1, -1)], [0, -1, 0], 0) }
    // 불꽃: 아래가 둥글고 위가 뾰족한 팔면체 꼴(가로 고리 4점 · 끝 · 밑). 고리는 밑에서 0.3 높이
    const ring = [0, 1, 2, 3].map((k):V3 => { const a = k * Math.PI / 2 + Math.PI / 4; return [Math.cos(a) * fr, Math.sin(a) * fr, fz + .3 * F.flameM] });
    const fv = (p:V3, m:number) => d.push(p[0], p[1], p[2], 0, 0, 0, m, 0, 0, 3);
    for (let k = 0; k < 4; k++) { const a = ring[k]!, c = ring[(k + 1) % 4]!; fv(a, .3); fv(c, .3); fv([0, 0, ft], 1); fv(c, .3); fv(a, .3); fv([0, 0, fz], 0) }
    return new Float32Array(d);
  }
  if (L.lantern) {
    const top = H + .25, lw = L.lantern.widthM / 2, lh = L.lantern.heightM / 2, zc = H - .2;
    { const V = (z:number, sx:number, sy:number):V6 => [0, 0, z, sx * r, sy * r, 0];   // the post's top above the pole drawn above (to the arm)
      quad([V(H - .25, 1, -1), V(H - .25, 1, 1), V(top, 1, 1), V(top, 1, -1)], [1, 0, 0], 0); quad([V(H - .25, -1, 1), V(H - .25, -1, -1), V(top, -1, -1), V(top, -1, 1)], [-1, 0, 0], 0);
      quad([V(H - .25, 1, 1), V(H - .25, -1, 1), V(top, -1, 1), V(top, 1, 1)], [0, 1, 0], 0); quad([V(H - .25, -1, -1), V(H - .25, 1, -1), V(top, 1, -1), V(top, -1, -1)], [0, -1, 0], 0) }
    box([-r, 0, top], [A + .05, 0, top], r * .8, r * .8, 0);                  // the arm
    box([A, 0, zc + lh], [A, 0, top], .02, .02, 0);                            // the cord
    box([A - lw, 0, zc], [A + lw, 0, zc], lw, lh, 1, 1);                       // the 초롱: the paper body, lit at night
    box([A - lw * .7, 0, zc + lh + .04], [A + lw * .7, 0, zc + lh + .04], lw * .7, .04, 0);   // its wooden cap
    return new Float32Array(d);
  }
  box([-r, 0, H - .3 + r * .8], [A, 0, H - .3 + r * .8], r * .8, r * .8, 0);   // the arm, out over the road
  box([A - .3, 0, H - .23], [A + .25, 0, H - .23], .14, .11, 2, 1);          // the head: a box, its underside the lamp
  return new Float32Array(d);
}
// a person, drawn face on to the camera: the round little figure the coaster's walkers once had (the runtime's former roundPerson) in
// unit space (f across the screen, z up), each vertex with its part and how far along its limb it is (t), so the
// shader can swing the legs and arms. 4 floats a vertex.
function personMesh():Float32Array {
  const d:number[] = [], v = (f:number, z:number, part:number, t = 0) => d.push(f, z, part, t);
  const disc = (cf:number, cz:number, rf:number, rz:number, part:number, a0 = 0, a1 = 2 * Math.PI, N = 12, t = 0) => { for (let i = 0; i < N; i++) { const t0 = a0 + (a1 - a0) * i / N, t1 = a0 + (a1 - a0) * (i + 1) / N; v(cf, cz, part, t); v(cf + rf * Math.cos(t0), cz + rz * Math.sin(t0), part, t); v(cf + rf * Math.cos(t1), cz + rz * Math.sin(t1), part, t) } };
  const bar = (f0:number, z0:number, f1:number, z1:number, w:number, part:number) => { const dx = f1 - f0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1, nf = -dz / l * w, nz = dx / l * w;
    for (const [f, z, t] of [[f0 - nf, z0 - nz, 0], [f0 + nf, z0 + nz, 0], [f1 + nf, z1 + nz, 1], [f0 - nf, z0 - nz, 0], [f1 + nf, z1 + nz, 1], [f1 - nf, z1 - nz, 1]] as const) v(f, z, part, t) };
  const hip = 1, top = 2.7, hr = .95, hz = top + .75;
  for (const dd of [-1, 1]) { const k = dd < 0 ? 0 : 1; bar(dd * .38, hip, dd * .38, .25, .26, 10 + k); disc(dd * .38 + .08, .2, .3, .2, 12 + k, 0, 2 * Math.PI, 8, 1) }   // legs (parts 10, 11) and feet (12, 13)
  const bw = .85, br = .55; bar(0, hip + br * .6, 0, top - br * .4, bw, 20); disc(0, hip + br * .6, bw, br, 20, Math.PI, 2 * Math.PI, 8); disc(0, top - br * .4, bw, br, 20, 0, Math.PI, 8);   // the body (20)
  for (const dd of [-1, 1]) { const k = dd < 0 ? 0 : 1; bar(dd * .75, top - .45, dd * 1.15, hip + .75, .2, 30 + k); disc(dd * 1.15, hip + .75, .22, .22, 32 + k, 0, 2 * Math.PI, 8, 1) }   // arms (30, 31), hands (32, 33)
  disc(0, hz, hr, hr, 40); disc(0, hz + .12, hr * 1.03, hr * .95, 50, Math.PI * .05, Math.PI * .95, 10);   // head (40), hair (50)
  // 얼굴(2026-10-11 행님: 웃는 얼굴 · 볼 터치 말고 담담하게): 41 눈 두 점 · 42 코 · 43 짧은 일자 입 — 사람이 화면에서 작으면 숨긴다(u_face)
  disc(-.32, hz - .04, .085, .12, 41, 0, 2 * Math.PI, 8); disc(.32, hz - .04, .085, .12, 41, 0, 2 * Math.PI, 8);
  disc(0, hz - .26, .06, .04, 42, 0, 2 * Math.PI, 6); bar(-.13, hz - .44, .13, hz - .44, .035, 43);
  // 머리 모양 · 조선 옷차림(2026-10-11 행님): 모든 부위를 한 판에 넣고 셰이더가 사람마다(i_c.z) 고른 것만 남긴다 — PERSON_VS 의 보임 표
  const poly = (pts:number[][], part:number, t = 0) => { for (let i = 1; i < pts.length - 1; i++) for (const q of [pts[0]!, pts[i]!, pts[i + 1]!]) v(q[0]!, q[1]!, part, t) }, PI = Math.PI;
  // 현대: 61 단발 · 62 긴 머리(뒤) · 63 포니테일(뒤) · 64 똥머리 · 65 야구 모자
  for (const dd of [-1, 1]) poly([[dd * 1.02, hz + .1], [dd * 1.02, hz - .62], [dd * .72, hz - .62], [dd * .72, hz + .1]], 61);
  disc(0, hz + .08, hr * 1.06, hr, 61, 0, PI, 10); bar(-.75, hz + .38, .75, hz + .38, .12, 61);
  poly([[-1.02, hz + .2], [1.02, hz + .2], [1.08, 2.35], [-1.08, 2.35]], 62);
  disc(-1.05, hz - .35, .32, .72, 63, 0, 2 * PI, 10);
  disc(0, hz + 1.02, .38, .36, 64, 0, 2 * PI, 10);
  disc(0, hz + .18, hr * 1.06, hr * .98, 65, PI * .02, PI * .98, 10); bar(.2, hz + .25, 1.55, hz + .25, .1, 65);
  // 조선: 70 매끈한 머리 · 71 망건 · 72 상투 · 73 갓(갓끈) · 75 패랭이 · 76 목화송이 · 77 가르마 머리 · 78 쪽 · 79 비녀 · 80 댕기머리 · 81 댕기 · 82 · 83 아이 댕기
  disc(0, hz + .15, hr * 1.02, hr * .9, 70, PI * .02, PI * .98, 10); bar(-.98, hz + .32, .98, hz + .32, .1, 71);
  disc(0, hz + 1.02, .26, .3, 72, 0, 2 * PI, 8);
  poly([[-.55, hz + .5], [.55, hz + .5], [.45, hz + 1.45], [-.45, hz + 1.45]], 73); disc(0, hz + .5, 1.75, .12, 73, 0, 2 * PI, 14); bar(.55, hz + .4, .62, hz - .75, .025, 73);
  poly([[-.6, hz + .48], [.6, hz + .48], [.25, hz + 1.2], [-.25, hz + 1.2]], 75); disc(0, hz + .48, 1.3, .1, 75, 0, 2 * PI, 12); disc(.55, hz + .75, .2, .2, 76, 0, 2 * PI, 8);
  disc(0, hz + .12, hr * 1.03, hr * .97, 77, 0, PI, 10);
  disc(-.95, hz - .42, .42, .36, 78, 0, 2 * PI, 10); bar(-1.45, hz - .3, -.45, hz - .3, .05, 79);
  bar(-.05, hz - .4, -.25, 1.75, .17, 80); poly([[-.48, 1.85], [-.02, 1.85], [.02, 1.45], [-.52, 1.45]], 81);
  bar(-.1, hz - .4, -.2, 2.4, .13, 82); disc(-.2, 2.35, .2, .12, 83, 0, 2 * PI, 8);
  // 84 도포 자락 · 89 치마(다리를 덮는다) · 85 세조대 · 86 고름 · 87 동정 · 14/15 대님(다리와 같이 흔들림) · 34/35 색동 소매(팔과 같이, t 로 띠 색)
  poly([[-.85, 1.6], [.85, 1.6], [1.15, .32], [-1.15, .32]], 84); poly([[-.75, 2.3], [.75, 2.3], [1.25, .32], [-1.25, .32]], 89);
  bar(-.85, 2, .85, 2, .07, 85); bar(.05, 2.42, .32, 1.95, .07, 86); bar(.05, 2.42, -.12, 1.98, .06, 86);
  bar(-.35, 2.75, 0, 2.28, .06, 87); bar(.35, 2.75, 0, 2.28, .06, 87);
  for (const dd of [-1, 1]) { const k = dd < 0 ? 0 : 1, T = .6, x = dd * .38; poly([[x - .24, .61], [x + .24, .61], [x + .24, .49], [x - .24, .49]], 14 + k, T) }
  for (const dd of [-1, 1]) { const k = dd < 0 ? 0 : 1, A = [dd * .75, top - .45], H = [dd * 1.15, hip + .75], at = (t:number) => [A[0]! + (H[0]! - A[0]!) * t, A[1]! + (H[1]! - A[1]!) * t];
    for (let b = 0; b < 4; b++) { const t0 = .35 + b * .15, a = at(t0), e = at(t0 + .08), w = .21, dx = e[0]! - a[0]!, dz = e[1]! - a[1]!, l = Math.hypot(dx, dz), nf = -dz / l * w, nz = dx / l * w;
      poly([[a[0]! - nf, a[1]! - nz], [a[0]! + nf, a[1]! + nz], [e[0]! + nf, e[1]! + nz], [e[0]! - nf, e[1]! - nz]], 34 + k, t0 + .04) } }
  return new Float32Array(d);
}
const PERSON_UNITS = 2.7 + .75 + .95;   // the figure's height in its own units

// ── shaders ─────────────────────────────────────────────────────────────────────────────────────
const LIT = `float lit(vec3 n, vec3 L, vec2 k){ float d = max(dot(n, L), 0.); return k.x + k.y * (.5 + .5 * d); }`;   // ambient + directional, the far side never darker than the pack allows
const TREE_VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nrm; layout(location=2) in float a_part;
layout(location=3) in vec4 i_a;   // x, y (local m), height m, crown diameter m
layout(location=4) in vec4 i_b;   // shape (0 rounded, 1 upright), colour index, rank, yaw
layout(location=5) in float i_k;  // fade group: 0 street, 1 park
uniform mat4 u_matrix; uniform float u_mu, u_keep, u_trunkR, u_shadow, u_form; uniform vec2 u_fade, u_lit; uniform vec3 u_pal[3], u_trunk, u_light, u_shade;
out vec3 v_col; out float v_a;
${LIT}
void main(){
  float s = (i_k < .5 ? u_fade.x : u_fade.y) * (1. - smoothstep(u_keep - .03, u_keep + .03, i_b.z));
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float H = i_a.z * s, D = i_a.w * s, up = u_form >= 0. ? u_form : i_b.x > .5 ? 1. : 0.;   // u_form: 모양을 하나로(-1 이면 나무마다)
  float rx = D * .5 * (1. - .12 * up), rz = mix(D * .5 * .84, H * .38, up), cz = H - rz;   // the crown: a flattened ball, or a tall egg
  vec3 p, n = a_nrm;
  if (u_shadow > .5) {                                                        // the ground shadow: the crown's disc, sheared off the sun
    if (a_part < .5) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vec2 sh = -u_light.xy / max(u_light.z, .25) * cz; float l = length(sh); if (l > D) sh *= D / l;
    p = vec3(a_pos.xy * rx * 1.05 + sh, .04); v_a = .55;
  } else if (a_part > .5) { p = vec3(a_pos.xy * rx, cz + a_pos.z * rz); n = normalize(a_nrm * vec3(1. / rx, 1. / rx, 1. / rz)); v_a = 1.; }
  else { p = vec3(a_pos.xy * u_trunkR * s, a_pos.z * (cz + rz * .2)); v_a = 1.; }
  float c = cos(i_b.w), sn = sin(i_b.w);
  p.xy = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c); n = vec3(n.x * c - n.y * sn, n.x * sn + n.y * c, n.z);
  gl_Position = u_matrix * vec4((i_a.xy + p.xy) * u_mu, p.z * u_mu, 1.);
  if (u_shadow > .5) { gl_Position.z -= 1.5e-5 * gl_Position.w; v_col = u_shade; return; }
  vec3 base = a_part > .5 ? u_pal[int(i_b.y + .5)] : u_trunk;
  v_col = base * lit(n, u_light, u_lit);
}`;
const FLAT_FS = `#version 300 es
precision highp float; in vec3 v_col; in float v_a; uniform float u_alpha; out vec4 o;
void main(){ float a = v_a * u_alpha; o = vec4(clamp(v_col, 0., 1.) * a, a); }`;
const LAMP_VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_off; layout(location=2) in vec3 a_nrm; layout(location=6) in float a_part;
layout(location=3) in vec4 i_a;   // x, y, yaw, rank
uniform mat4 u_matrix; uniform float u_mu, u_fade, u_keep, u_night, u_thick, u_time; uniform vec2 u_lit; uniform vec3 u_pole, u_glow, u_light, u_flame[2];
out vec3 v_col; out float v_a;
${LIT}
void main(){
  float s = u_fade * (1. - smoothstep(u_keep - .03, u_keep + .03, i_a.w));
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float c = cos(i_a.z), sn = sin(i_a.z);
  vec3 p = a_pos + a_off * (a_part < .5 ? u_thick : sqrt(u_thick));
  if (a_part > 2.5) {   // 횃불의 불꽃: 기둥마다 다른 박자로 키가 들썩이고 끝이 흔들린다. 불꽃은 스스로 빛나서 조명을 받지 않는다
    float h = a_nrm.x, ph = i_a.w * 61.7, t = u_time;
    float f = 1. + .2 * sin(t * 9.3 + ph) + .12 * sin(t * 15.1 + ph * 1.7) + .06 * sin(t * 23.7 + ph * .6);
    p.z = mix(p.z, p.z + (f - 1.) * .35, h); p.xy *= mix(1.1 - .1 * f, 1., h); p.x += h * h * .05 * sin(t * 6.1 + ph); p.y += h * h * .04 * sin(t * 7.9 + ph * 1.3);
    p.z *= s; p.xy = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
    gl_Position = u_matrix * vec4((i_a.xy + p.xy) * u_mu, p.z * u_mu, 1.);
    v_col = mix(u_flame[0], u_flame[1], h) * (u_night > .5 ? 1.25 : 1.); v_a = 1.; return;
  }
  p.z *= s; p.xy = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
  vec3 n = vec3(a_nrm.x * c - a_nrm.y * sn, a_nrm.x * sn + a_nrm.y * c, a_nrm.z);
  gl_Position = u_matrix * vec4((i_a.xy + p.xy) * u_mu, p.z * u_mu, 1.);
  bool glass = a_part > .5 && a_part < 1.5;
  v_col = glass && u_night > .5 ? u_glow * 1.1 : (glass ? mix(u_pole, vec3(1.), .5) : u_pole) * lit(n, u_light, u_lit); v_a = 1.;
}`;
// a soft disc of light on the ground under the lamp head (night)
const POOL_VS = `#version 300 es
layout(location=0) in vec2 a_q;
layout(location=3) in vec4 i_a;
uniform mat4 u_matrix; uniform float u_mu, u_fade, u_keep, u_arm, u_radius; out vec2 v_q; out float v_s;
void main(){
  float s = u_fade * (1. - smoothstep(u_keep - .03, u_keep + .03, i_a.w)); v_s = s;
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float c = cos(i_a.z), sn = sin(i_a.z);
  vec2 p = vec2(u_arm, 0.) + a_q * u_radius; p = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
  gl_Position = u_matrix * vec4((i_a.xy + p) * u_mu, .03 * u_mu, 1.); gl_Position.z -= 2e-5 * gl_Position.w; v_q = a_q;
}`;
const POOL_FS = `#version 300 es
precision highp float; in vec2 v_q; in float v_s; uniform vec3 u_rgb; uniform float u_alpha; out vec4 o;
void main(){ float d2 = dot(v_q, v_q); if (d2 > 1.) discard; float a = u_alpha * v_s * (1. - d2) * (1. - d2); o = vec4(u_rgb * a, a); }`;
const BULB_VS = `#version 300 es
layout(location=3) in vec4 i_a;
uniform mat4 u_matrix; uniform float u_mu, u_fade, u_keep, u_arm, u_h, u_size, u_core; uniform vec3 u_rgb; out vec3 v_rgb; out vec2 v_mix;
void main(){
  float s = u_fade * (1. - smoothstep(u_keep - .03, u_keep + .03, i_a.w));
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; return; }
  float c = cos(i_a.z), sn = sin(i_a.z); vec2 p = vec2(u_arm * c, u_arm * sn);
  gl_Position = u_matrix * vec4((i_a.xy + p) * u_mu, (u_h - .2) * u_mu, 1.); gl_Position.z -= 3e-4 * gl_Position.w;
  gl_PointSize = u_size * s; v_rgb = u_rgb; v_mix = vec2(u_core, .9);
}`;
// a zebra crossing: a band across a road, stripes along the road(자리 · 방향 · 길이는 실제 자료 city/crosswalks.mts)
const CROSS_VS = `#version 300 es
layout(location=0) in vec2 a_q;   // along the band (across the road) -1..1, across the band (along the road) -1..1
layout(location=3) in vec4 i_a;   // x, y, yaw (the road's heading — 걷는 축과 직각), walking length
layout(location=4) in float i_depth;   // 폭 m(걷는 축과 직각 — 흰 줄 길이)
uniform mat4 u_matrix; uniform float u_mu, u_fade; out vec2 v_q; out float v_w;
void main(){
  float c = cos(i_a.z), sn = sin(i_a.z);
  vec2 p = vec2(a_q.y * i_depth * .5, a_q.x * i_a.w * .5); p = vec2(p.x * c - p.y * sn, p.x * sn + p.y * c);
  gl_Position = u_matrix * vec4((i_a.xy + p) * u_mu, .02 * u_mu, 1.); gl_Position.z -= 1e-5 * gl_Position.w;
  v_q = a_q; v_w = i_a.w;
}`;
const CROSS_FS = `#version 300 es
precision highp float; in vec2 v_q; in float v_w; uniform vec3 u_rgb; uniform float u_alpha, u_stripe, u_gap; out vec4 o;
void main(){
  float x = (v_q.x * .5 + .5) * v_w, period = u_stripe + u_gap, m = mod(x + period * .5, period);
  float e = fwidth(x) * .7, bar = smoothstep(0., e, m) * (1. - smoothstep(u_stripe - e, u_stripe, m));
  float edge = 1. - smoothstep(.85, 1., abs(v_q.y)); float a = u_alpha * bar * edge; if (a <= .003) discard; o = vec4(u_rgb * a, a);
}`;
const PERSON_VS = `#version 300 es
layout(location=0) in vec4 a_v;   // f (across), z (up), part, t along the limb
layout(location=3) in vec4 i_a;   // x, y, phase, walking (0..1)
layout(location=4) in vec4 i_b;   // facing fx, fy, shirt index, scale
layout(location=5) in vec3 i_c;   // pants index, hair index, 모양 몫(0..1 — 현대: 머리 6가지, 조선: 옷차림 6가지)
uniform mat4 u_matrix; uniform float u_mu, u_time, u_unit, u_era, u_face; uniform vec2 u_right, u_lit; uniform vec3 u_shirt[4], u_pants[4], u_hair[4], u_skin, u_light, u_jshirt[6], u_jlow[6]; uniform float u_jcum[6]; uniform vec4 u_deck, u_deckR;   // 높은 바닥(월대): (원점 x · y, cos, sin) · (가운데 y, 반 폭, 반 깊이, 높이 — 높이 0 이면 없음)
out vec3 v_col; out float v_a;
bool is(float st, float k) { return abs(st - k) < .5; }
void main(){
  // 모양: 현대(u_era 0)는 머리 6가지 고르게, 조선(1)은 옷차림 6가지를 팩의 비율(u_jcum 누적)대로 — 양반 · 평민 · 보부상 · 부인 · 처녀 · 아이
  float r = i_c.z, J = u_era, st = 0.;
  if (J < .5) st = min(5., floor(r * 6.)); else { for (int k = 0; k < 5; k++) if (r >= u_jcum[k]) st = float(k + 1); }
  bool skirt = J > .5 && (is(st, 0.) || is(st, 3.) || is(st, 4.));
  float part = a_v.z, t = a_v.w;
  int k = int(part + .5); bool show = true; float layer = part;
  if (k == 10 || k == 11) show = !skirt;                                                     // 다리: 치마 · 도포면 숨김(발만)
  else if (k == 14 || k == 15) show = J > .5 && (is(st, 1.) || is(st, 2.) || is(st, 5.));    // 대님
  else if (k == 34 || k == 35) show = J > .5 && is(st, 5.);                                  // 색동 소매
  else if (k == 50) show = J < .5 && (is(st, 0.) || is(st, 2.) || is(st, 3.) || is(st, 4.));
  else if (k >= 61 && k <= 65) show = J < .5 && is(st, float(k - 60));   // 61 단발 · 62 긴 머리 · 63 포니테일 · 64 똥머리 · 65 모자
  else if (k == 70 || k == 71) show = J > .5 && st < 2.5;
  else if (k == 72) show = J > .5 && st < 1.5;
  else if (k == 73 || k == 85 || k == 84) show = J > .5 && is(st, 0.);
  else if (k == 75 || k == 76) show = J > .5 && is(st, 2.);
  else if (k == 77) show = J > .5 && st > 2.5;
  else if (k == 78 || k == 79) show = J > .5 && is(st, 3.);
  else if (k == 80 || k == 81) show = J > .5 && is(st, 4.);
  else if (k == 82 || k == 83) show = J > .5 && is(st, 5.);
  else if (k == 89 || k == 86) show = J > .5 && (is(st, 3.) || is(st, 4.));
  else if (k == 87) show = J > .5;
  else if (k >= 41 && k <= 43) show = u_face > .5;   // 얼굴: 사람 키가 화면에서 12 px 넘을 때만
  if (k == 62 || k == 63 || k == 78 || k == 80 || k == 81 || k == 82 || k == 83) layer = 5.; else if (k == 79) layer = 6.;   // 뒤로 늘어진 머리 · 쪽 · 댕기는 머리 · 몸 뒤
  else if (k == 84 || k == 89) layer = 18.; else if (k >= 85 && k <= 87) layer = 25. + float(k - 85);   // 자락은 다리 위 · 몸 아래, 세조대 · 고름 · 동정은 몸 위 · 팔 아래
  float s = i_b.w * (J > .5 && is(st, 5.) ? .72 : 1.);   // 아이는 작게
  if (s <= .002 || !show) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float ph = i_a.z + u_time * 7.5, sw = i_a.w * sin(ph), bob = i_a.w * abs(sin(ph)) * .18;
  float m = dot(vec2(i_b.x, i_b.y), u_right) >= 0. ? 1. : -1.;   // mirrored to the way it walks
  float f = a_v.x, z = a_v.y + bob;
  if (part < 20.) { float d = mod(part, 2.) < .5 ? -1. : 1.; f += d * sw * .35 * (part < 12. || part >= 14. ? t : 1.); }          // legs swing, feet with them (대님은 다리 몫 t 만큼)
  else if (part >= 30. && part < 40.) { float d = mod(part, 2.) < .5 ? -1. : 1.; f -= d * sw * .4 * (part < 32. || part >= 34. ? t : 1.); }   // arms the other way (색동 띠도 팔 몫 t 만큼)
  f *= m;
  float u = u_unit * s;
  vec2 dd = i_a.xy - u_deck.xy, md = vec2(u_deck.z * dd.x - u_deck.w * dd.y, -u_deck.w * dd.x - u_deck.z * dd.y);
  float lift = u_deckR.w * (1. - smoothstep(-1.2, 0., max(abs(md.x) - u_deckR.y, abs(md.y - u_deckR.x) - u_deckR.z)));   // 월대 가장자리 1.2 m 비탈로 올라선다
  vec3 p = vec3(i_a.xy + u_right * f * u, z * u + lift);
  gl_Position = u_matrix * vec4(p.xy * u_mu, p.z * u_mu, 1.);
  gl_Position.z -= layer * 3e-6 * gl_Position.w;   // 한 평면에 겹친 조각(머리 위 머리카락 · 몸 위 팔): 층 번호가 클수록 조금 앞으로 — 같은 깊이라 머리카락이 깜빡였다(2026-10-11 행님)
  int si = int(i_b.z + .5), pi = int(i_c.x + .5), hi = int(i_c.y + .5), sj = int(st + .5);
  vec3 shirt = J > .5 ? u_jshirt[sj] : u_shirt[si], low = J > .5 ? u_jlow[sj] : u_pants[pi], hair = u_hair[hi];
  vec3 shoe = J > .5 ? (is(st, 3.) || is(st, 4.) ? vec3(.93, .92, .89) : vec3(.29, .23, .17)) : low * .45;
  vec3 c = part < 12. ? low : part < 14. ? shoe : part < 20. ? low * .5 : part < 32. ? shirt : part < 34. ? u_skin : part < 36. ? (t < .45 ? vec3(.85, .26, .23) : t < .6 ? vec3(.91, .72, .24) : t < .75 ? vec3(.24, .56, .37) : vec3(.23, .39, .66)) : part < 50. ? u_skin : hair;
  if (k == 65) c = u_shirt[(si + 2) % 4];                          // 야구 모자
  else if (k == 71) c = vec3(.08);                                 // 망건
  else if (k == 73) c = vec3(.09, .09, .1);                        // 흑립 갓
  else if (k == 75) c = vec3(.75, .63, .42);                       // 패랭이
  else if (k == 76) c = vec3(.95, .94, .9);                        // 목화송이
  else if (k == 79) c = vec3(.79, .64, .23);                       // 비녀
  else if (k == 81 || k == 83) c = vec3(.78, .2, .18);             // 댕기
  else if (k == 84) c = shirt * .96;                               // 도포 자락
  else if (k == 89) c = low;                                       // 치마
  else if (k == 85) c = vec3(.55, .18, .16);                       // 세조대
  else if (k == 86) c = vec3(.7, .23, .23);                        // 고름
  else if (k == 87) c = vec3(.95, .93, .89);                       // 동정
  else if (k == 41) c = vec3(.16, .13, .12);                       // 눈
  else if (k == 42) c = u_skin * .8;                               // 코
  else if (k == 43) c = vec3(.43, .29, .25);                       // 입
  v_col = c * (u_lit.x + u_lit.y * .8); v_a = 1.;
}`;

// ── the layer ───────────────────────────────────────────────────────────────────────────────────
type TreeUniform = 'u_matrix' | 'u_mu' | 'u_keep' | 'u_trunkR' | 'u_shadow' | 'u_form' | 'u_fade' | 'u_lit' | 'u_pal' | 'u_trunk' | 'u_light' | 'u_shade' | 'u_alpha';
type LampUniform = 'u_matrix' | 'u_mu' | 'u_fade' | 'u_keep' | 'u_night' | 'u_thick' | 'u_time' | 'u_lit' | 'u_pole' | 'u_glow' | 'u_light' | 'u_flame' | 'u_alpha';
type PoolUniform = 'u_matrix' | 'u_mu' | 'u_fade' | 'u_keep' | 'u_arm' | 'u_radius' | 'u_rgb' | 'u_alpha';
type BulbUniform = 'u_matrix' | 'u_mu' | 'u_fade' | 'u_keep' | 'u_arm' | 'u_h' | 'u_size' | 'u_core' | 'u_rgb' | 'u_wt';
type CrossUniform = 'u_matrix' | 'u_mu' | 'u_fade' | 'u_rgb' | 'u_alpha' | 'u_stripe' | 'u_gap';
type PersonUniform = 'u_matrix' | 'u_mu' | 'u_time' | 'u_unit' | 'u_right' | 'u_lit' | 'u_shirt' | 'u_pants' | 'u_hair' | 'u_skin' | 'u_light' | 'u_alpha' | 'u_era' | 'u_face' | 'u_jshirt' | 'u_jlow' | 'u_jcum' | 'u_deck' | 'u_deckR';
type Uniforms<K extends string> = Record<K, WebGLUniformLocation | null>;
interface Mesh { b:WebGLBuffer; n:number }
interface LampLook { va:WebGLVertexArrayObject; mesh:Mesh }
// 격자 칸 열쇠(칸 짓기의 길 · 철길 · 산책로 · 건물 격자): 나무 · 사람 자리 하나마다 9~25칸을 물어 글자 열쇠면 칸 하나에 수십만 개가 생겼다(2026-12-27). 칸 번호는 ±52만 안
const gridKey = (cx:number, cy:number):number => cx * 1048576 + cy;
export class CityLife {
  // 필드는 선언만(declare — 실행 코드 없음, 값은 constructor · init · _init · render 가 넣는다)
  declare pack:LifePack; declare exits:() => XY[]; declare deck:(x:number, y:number, r:number) => ExitDeck; declare cells:Map<string, LifeCell>; declare graph:RoadGraph;
  declare spotAtMemo:Map<number, Map<number, SpotKnown[]>>;   // spotAt 결과: 경도 → 위도 → 물은 조건마다(글자 열쇠를 매 장 만들지 않게 — 2026-12-23). spotMemo 와 같이 비운다
  declare spotMemo:Map<string, { x:number; y:number } | null>;   // exitSpot 결과(출구 기둥이 프레임마다 출구마다 묻는다) — 칸이 다 지어지거나 지워질 때 비운다
  declare spotGen:number;   // 그때마다 1 씩 — 자리를 기억해 쓰는 쪽(버스 정류장 배치)이 다시 셈할 때를 안다
  declare stats:Partial<LifeStats> & { idle?:boolean }; declare _anim:boolean; declare _animS:boolean; declare _animM:boolean; declare lastQuery:number; declare building:LifeCell | null; declare M:Float32Array;
  declare keepOut:((x:number, y:number) => boolean) | null; declare people:{ list:Person[]; poses:Float32Array; count:number; max:number; seq:number; simT:number };
  declare map:MapLike; declare gl:WebGL2RenderingContext | null | undefined; declare broken:boolean | undefined;
  declare sketchTrees:SketchTrees | undefined;
  declare treesLater:(() => void) | undefined;   // 담아 둔 붓 그림 나무(opts.treesLater) — paintLater 가 그리고 비운다
  declare flatTrees:boolean | undefined;   // 이번 정적 몫에 깊이를 쓰지 않는 붓 그림 나무를 그렸다 — 열차 캔버스의 정적 캐시는 이런 장을 담지 않는다(건물 지우개가 건물 앞 나무까지 지운다)
  declare pT:WebGLProgram; declare pL:WebGLProgram; declare pP:WebGLProgram; declare pB:WebGLProgram; declare pX:WebGLProgram; declare pH:WebGLProgram;
  declare uT:Uniforms<TreeUniform>; declare uL:Uniforms<LampUniform>; declare uP:Uniforms<PoolUniform>; declare uB:Uniforms<BulbUniform>; declare uX:Uniforms<CrossUniform>; declare uH:Uniforms<PersonUniform>;
  declare meshT:Mesh[]; declare meshL:Mesh; declare meshH:Mesh; declare quad:WebGLBuffer; declare vehicles:VehicleRenderer; declare traffic:TrafficSim;
  declare treeInst:WebGLBuffer[]; declare treePick:Float32Array;   // 이번 장에 보이는 나무만 모은 것(treesInView)
  declare peopleInst:WebGLBuffer[]; declare ping:number; declare treePing:number;
  declare vaH:WebGLVertexArrayObject; declare vaQ:WebGLVertexArrayObject; declare vaL:WebGLVertexArrayObject; declare vaT:WebGLVertexArrayObject[]; declare vaP:WebGLVertexArrayObject;
  declare lamps:Map<LampSpec, LampLook>; declare lastFrame:number | undefined; declare fresh:Map<LifeCell, [number, number]>; declare tick:number | undefined; declare ptick:number | undefined;
  constructor({ pack = SEOUL as unknown as LifePack, exits = () => [], deck = () => null }:LifeOptions = {}) {
    this.fresh = new Map(); this.pack = pack; this.exits = exits; this.deck = deck; this.cells = new Map(); this.spotMemo = new Map(); this.spotAtMemo = new Map(); this.spotGen = 0; this.keepOut = null; this.graph = new RoadGraph(); this.stats = {}; this._anim = false; this._animS = false; this._animM = false; this.lastQuery = 0; this.building = null;
    this.M = new Float32Array(16);
    this.people = { list: [], poses: new Float32Array(400 * 14), count: 0, max: 400, seq: 0, simT: 0 };   // seq: ids; simT: walked time (s)
  }
  // A fault in the city must never take the trains with it: init and render catch their own errors and
  // the layer switches itself off (once, with the error in the console).
  init(gl:WebGL2RenderingContext, maplibregl:unknown, map:MapLike):void {
    if (this.gl || this.broken) return; this.map = map;
    try { this._init(gl) ; this.gl = gl } catch (e) { this.broken = true; console.error('city-life: off —', e) }
  }
  // a lamp mesh's vertex array (the instances are bound per draw)
  lampVA(gl:WebGL2RenderingContext, mesh:Mesh):WebGLVertexArrayObject { const va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b); for (const [loc, k, off] of [[0, 3, 0], [1, 3, 12], [2, 3, 24], [6, 1, 36]] as const) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 40, off) } return va }
  // the posts for a look's lamps (the 조선 pack's torches), built on first use
  lampFor(gl:WebGL2RenderingContext, LM:LampSpec):LampLook { let e = this.lamps.get(LM); if (!e) { const m = lampMesh(LM), b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, m, gl.STATIC_DRAW); const mesh = { b, n: m.length / 10 }; e = { va: this.lampVA(gl, mesh), mesh }; this.lamps.set(LM, e) } return e }
  // 수채화: 나무를 붓 그림으로(처음 그릴 때 프로그램을 짓는다)
  // 수채화(look.props.toy.sketch): 사람 · 가로등 프로그램을 손 선 붙인 것으로 바꿔 끼운다. 다른 모드는 원래 프로그램 그대로(처음 수채화를 켤 때만 짓는다)
  declare inkOn:boolean | undefined; declare inkSkin:WebGLUniformLocation[] | undefined; declare progsPlain:[WebGLProgram, Uniforms<LampUniform>, WebGLProgram, Uniforms<PersonUniform>] | undefined; declare progsInk:[WebGLProgram, Uniforms<LampUniform>, WebGLProgram, Uniforms<PersonUniform>] | undefined;
  useInk(gl:WebGL2RenderingContext, on:boolean):void {
    if (!!this.inkOn === on) return;
    if (on) {
      this.progsPlain = [this.pL, this.uL, this.pH, this.uH];
      if (!this.progsInk) {
        const again = <K extends string>(vs:string, from:Uniforms<K>):[WebGLProgram, Uniforms<K>] => { const prog = compileProgram(gl, inkedVS(vs), FLAT_FS); return [prog, Object.fromEntries(Object.keys(from).map(name => [name, gl.getUniformLocation(prog, name)])) as Uniforms<K>] };
        const lamp = again(LAMP_VS, this.uL), person = again(PERSON_VS, this.uH);
        this.progsInk = [...lamp, ...person]; this.inkSkin = [gl.getUniformLocation(lamp[0], 'u_skInk')!, gl.getUniformLocation(person[0], 'u_skInk')!];
      }
    }
    [this.pL, this.uL, this.pH, this.uH] = (on ? this.progsInk : this.progsPlain)!; this.inkOn = on;
  }
  // 담아 둔 붓 그림 나무를 지금 그린다: 차 · 사람 · 가로등 · 버스가 깊이를 쓴 뒤라, 나무 앞에 선 것은 보이고 뒤에 있는 것은 잎에 가려진다(먼저 그리면 뒤 차까지 잎 위에 덮였다 · 2026-12-27)
  paintLater(gl:WebGL2RenderingContext):void {
    const paint = this.treesLater; if (!paint || this.broken) return; this.treesLater = undefined;
    gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    try { paint() } catch (e) { console.error('city-life: 나무 —', e) }
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthMask(true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  paintTrees(gl:WebGL2RenderingContext, view:SketchTreeView, groups:[[LifeCell, Binned, number, number][], number][], depth = false):void {
    const brush = this.sketchTrees ||= new SketchTrees(gl, compileProgram); brush.begin(gl, view);
    let last = NaN;   // 바뀔 때만 넣는다 — 묶음마다 넣으면 값이 같아도 장마다 2~3ms 더 든다(강남 · 2026-12-27)
    const pass = () => { for (const [at, [list, keep]] of groups.entries()) { for (const [cell, bin, first, count] of list) {
      const own = this.fresh.get(cell)?.[at] ?? keep; if (own !== last) brush.keep(gl, last = own);
      gl.bindBuffer(gl.ARRAY_BUFFER, bin.b); for (const [loc, size, off] of [[3, 4, 0], [4, 4, 16], [5, 1, 32]] as const) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 36, first * 36 + off); gl.vertexAttribDivisor(loc, 1) }
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count) } } };
    pass(); if (depth) { brush.depthOnly(gl); pass() }
    brush.end(gl);
  }
  _init(gl:WebGL2RenderingContext):void {
    const U = <K extends string>(p:WebGLProgram, names:readonly K[]) => Object.fromEntries(names.map(n => [n, gl.getUniformLocation(p, n)])) as Uniforms<K>;
    this.pT = compileProgram(gl, TREE_VS, FLAT_FS); this.uT = U(this.pT, ['u_matrix', 'u_mu', 'u_keep', 'u_trunkR', 'u_shadow', 'u_form', 'u_fade', 'u_lit', 'u_pal', 'u_trunk', 'u_light', 'u_shade', 'u_alpha'] as const);
    this.pL = compileProgram(gl, LAMP_VS, FLAT_FS); this.uL = U(this.pL, ['u_matrix', 'u_mu', 'u_fade', 'u_keep', 'u_night', 'u_thick', 'u_time', 'u_lit', 'u_pole', 'u_glow', 'u_light', 'u_flame', 'u_alpha'] as const);
    this.pP = compileProgram(gl, POOL_VS, POOL_FS); this.uP = U(this.pP, ['u_matrix', 'u_mu', 'u_fade', 'u_keep', 'u_arm', 'u_radius', 'u_rgb', 'u_alpha'] as const);
    this.pB = compileProgram(gl, BULB_VS, BULB_FS); this.uB = U(this.pB, ['u_matrix', 'u_mu', 'u_fade', 'u_keep', 'u_arm', 'u_h', 'u_size', 'u_core', 'u_rgb', 'u_wt'] as const);
    this.pX = compileProgram(gl, CROSS_VS, CROSS_FS); this.uX = U(this.pX, ['u_matrix', 'u_mu', 'u_fade', 'u_rgb', 'u_alpha', 'u_stripe', 'u_gap'] as const);
    this.pH = compileProgram(gl, PERSON_VS, FLAT_FS); this.uH = U(this.pH, ['u_matrix', 'u_mu', 'u_time', 'u_unit', 'u_right', 'u_lit', 'u_shirt', 'u_pants', 'u_hair', 'u_skin', 'u_light', 'u_alpha', 'u_era', 'u_face', 'u_jshirt', 'u_jlow', 'u_jcum', 'u_deck', 'u_deckR'] as const);
    const vbo = (data:Float32Array) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b };
    this.meshT = [0, 1].map(lod => { const m = treeMesh(lod); return { b: vbo(m), n: m.length / 7 } });
    { const m = lampMesh(this.pack.props.lamps); this.meshL = { b: vbo(m), n: m.length / 10 } }
    { const m = personMesh(); this.meshH = { b: vbo(m), n: m.length / 4 } }
    this.quad = vbo(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]));
    this.vehicles = new VehicleRenderer(this.pack); this.vehicles.init(gl);
    this.traffic = new TrafficSim(this.graph, { pack: this.pack });
    this.treeInst = [gl.createBuffer(), gl.createBuffer()]; this.treePing = 0; this.treePick = new Float32Array(0);
    this.peopleInst = [gl.createBuffer(), gl.createBuffer()]; this.ping = 0;
    this.vaH = gl.createVertexArray(); gl.bindVertexArray(this.vaH); gl.bindBuffer(gl.ARRAY_BUFFER, this.meshH.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    this.vaQ = gl.createVertexArray(); gl.bindVertexArray(this.vaQ); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    this.vaL = this.lampVA(gl, this.meshL); this.lamps = new Map([[this.pack.props.lamps, { va: this.vaL, mesh: this.meshL }]]);
    this.vaT = this.meshT.map(m => { const va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, m.b); this.meshPtr(gl); return va });
    this.vaP = gl.createVertexArray(); gl.bindVertexArray(this.vaP); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
  meshPtr(gl:WebGL2RenderingContext):void { gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24) }

  // ── cells ───────────────────────────────────────────────────────────────────────────────────
  cellBox(x:number, y:number, z = CELL_Z):Box { const n = 2 ** z; return [(x / n - O.x) / MU, (y / n - O.y) / MU, ((x + 1) / n - O.x) / MU, ((y + 1) / n - O.y) / MU] }
  // which cells the view needs (local box → z14 tile range)
  needed(box:number[]):[string, number, number][] {
    const n = 2 ** CELL_Z, tx = (v:number) => Math.floor((v * MU + O.x) * n), ty = (v:number) => Math.floor((v * MU + O.y) * n), out:[string, number, number][] = [];
    for (let x = tx(box[0]!); x <= tx(box[2]!); x++) for (let y = ty(box[1]!); y <= ty(box[3]!); y++) out.push([`${CELL_Z}/${x}/${y}`, x, y]);
    return out;
  }
  // 칸을 지을 세 source 가 다 준비됐나(모드 전환으로 'bld' 가 잠깐 없으면 던진다 — 아직으로 본다)
  sourcesReady():boolean { try { return ['ofm', 'bld', 'roads'].every(id => this.map.isSourceLoaded?.(id) !== false) } catch { return false } }
  // the tiles' features by cell: queried for every source layer at once, at most every 400 ms, only while a cell waits
  // keys: 물을 칸(타일 열쇠)만 — 화면의 다른 타일(이미 지은 칸)은 feature 를 만들지 않는다. 안쪽 칸이 없는 지도(시험의 가짜 지도)면 전부 묻는다
  gather(keys:ReadonlySet<string> = new Set()):Map<string, CellFeatures> {
    const map = this.map, by = new Map<string, CellFeatures>(), key = (f:Feature) => { const t = f.tile; return t ? `${t.z}/${t.x}/${t.y}` : '' };
    // 칸 하나를 길 · 물 · 땅('ofm')과 건물('bld') 두 source 에서 모은다 — 한쪽만 와 있으면 다른 쪽이 빈 채로 칸을 지어(건물이 없으면 사람 · 나무가 건물 안에,
    // 길이 없으면 칸이 빈 채로) 다시 짓지 않으니, 둘 다 다 올 때까지 빈 것(칸은 다시 묻는다). 모드 전환으로 'bld' 가 잠깐 없으면 던진다
    // 길 폭을 잴 실폭도로 면 'roads' 도 다 올 때까지(안 오면 등급 폭으로 지어 다시 짓지 않는다)
    if (!this.sourcesReady()) return by;
    const ask = (source:string, sourceLayer:string):Feature[] => (queryTiles(map, source, sourceLayer, keys) as Feature[] | null) ?? map.querySourceFeatures(source, { sourceLayer });
    for (const layer of ['transportation', 'building', 'water', 'landcover', 'landuse', 'poi'] as const) {
      let fs:Feature[] = []; try { fs = ask(layer === 'building' ? 'bld' : 'ofm', layer) } catch { }   // 건물은 지도 건물 source 'bld'(map/buildings.mts — 같은 z14 타일 열쇠)
      for (const f of fs) { const k = key(f); if (!k) continue; let g = by.get(k); if (!g) by.set(k, g = { transportation: [], building: [], water: [], landcover: [], landuse: [], poi: [] }); g[layer].push(f) }
    }
    { let fs:Feature[] = []; try { fs = ask('roads', 'road') } catch { }   // (같은 z14 타일 열쇠 — source 줌 13~14)
      for (const f of fs) { const g = by.get(key(f)); if (g) (g.road || (g.road = [])).push(f) } }
    return by;
  }
  // Build a cell from its features, in slices (a generator): streets → graph, then the buildings' and water's
  // masks, then the trees, lamps and the pavements people walk, then the GPU buffers.
  *build(cell:LifeCell, F:CellFeatures):Generator<undefined, void> {
    const pack = this.pack, P = pack.props, R = pack.roads, box = cell.box, [bx0, by0, bx1, by1] = box, t0 = performance.now();
    const spec = (c:string) => R.classes[R.aliases?.[c] ?? c] || R.classes.service, mark = (n:string) => { const t = performance.now(), cpu = (cell.cur || 0) + (t - (cell.s0 || t)); (cell.phases || (cell.phases = [])).push([n, Math.round(cpu)]); cell.cur = -(t - (cell.s0 || t)) };
    const lanesPerDir = (w:number) => Math.max(1, Math.round(w / 3.5 / 2)), onewayLanes = (w:number) => w < 7 ? 1 : Math.max(2, 2 * Math.round(w / 6.6));
    const lines:RoadLine[] = [], rails:XY[][] = [], paths:{ pts:XY[]; sub:string }[] = [];
    for (const f of F.transportation) {
      const p = f.properties, cls = p.class, g = f.geometry; if (g.type !== 'LineString' && g.type !== 'MultiLineString') continue;
      const parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates, level = p.brunnel === 'tunnel' ? -1 : p.brunnel === 'bridge' ? 1 : 0;
      if (ROAD.has(cls)) { if (level < 0) continue; const S = spec(cls), oneway = p.oneway === 1 ? 1 : p.oneway === -1 ? -1 : 0, ramp = p.ramp === 1, W = S.widthM * (oneway ? .72 : 1) * (ramp ? .55 : 1);
        for (const cs of parts) lines.push({ pts: cs.map(c => toM(c[0]!, c[1]!)), cls, oneway, level, ramp, width: W, lanes: oneway ? onewayLanes(W) : lanesPerDir(W), sidewalk: ramp ? 0 : S.sidewalkM, speed: 8 }) }
      else if ((cls === 'rail' || cls === 'transit') && level === 0) for (const cs of parts) rails.push(cs.map(c => toM(c[0]!, c[1]!)));
      else if ((cls === 'path' || cls === 'track') && p.subclass !== 'steps' && level >= 0) for (const cs of parts) paths.push({ pts: cs.map(c => toM(c[0]!, c[1]!)), sub: p.subclass || cls });
    }
    // 실폭도로: 지도가 칠한 면의 폭으로 차도 · 차로 수 · 인도를 덮어쓴다(버스 bus/roads.mts 와 같은 셈 — 면 밖 줄 · 램프는 등급 폭 그대로)
    if (F.road?.length) {
      const polys:{ rings:XY[][]; w:number }[] = [];
      for (const f of F.road) { const g = f.geometry, w = Number(f.properties.w); if (g.type === 'Polygon') polys.push({ rings: g.coordinates.map(r => r.map(c => toM(c[0]!, c[1]!))), w }); else if (g.type === 'MultiPolygon') for (const pg of g.coordinates) polys.push({ rings: pg.map(r => r.map(c => toM(c[0]!, c[1]!))), w }) }
      const flat = lines.filter(l => !l.ramp), got = measureLines(roadAreaIndex(polys), flat);
      flat.forEach((l, i) => { const m = got[i]; if (!m) return; l.width = m.width; l.lanes = l.oneway ? onewayLanes(m.width) : lanesPerDir(m.width); l.sidewalk = m.sidewalk; l.shift = m.off; l.kerbSide = m.outer });   // 반쪽 길: 차도는 off 만큼 비켜 · 인도는 바깥쪽만(지도와 같이)
    }
    mark('parse-roads'); yield;
    // the street graph for this cell (edges, nodes, signals)
    const G = yield* this.graph.addCellGen(cell.key, lines, box), edges = G.edges; cell.inGraph = true;
    yield;
    // a grid of edge segments for "how close is the nearest street"
    const SG = new Map<number, [Edge, number][]>(), SC = 20, sk = (x:number, y:number) => gridKey(Math.floor(x / SC), Math.floor(y / SC));
    for (const e of edges) for (let i = 0; i + 1 < e.xs.length; i++) { const x0 = Math.min(e.xs[i]!, e.xs[i + 1]!), x1 = Math.max(e.xs[i]!, e.xs[i + 1]!), y0 = Math.min(e.ys[i]!, e.ys[i + 1]!), y1 = Math.max(e.ys[i]!, e.ys[i + 1]!);
      for (let cx = Math.floor(x0 / SC); cx <= Math.floor(x1 / SC); cx++) for (let cy = Math.floor(y0 / SC); cy <= Math.floor(y1 / SC); cy++) { const k = gridKey(cx, cy); let a = SG.get(k); if (!a) SG.set(k, a = []); a.push([e, i]) } }
    yield;
    const segDist = (x:number, y:number, e:Edge, i:number) => { const ax = e.xs[i]!, ay = e.ys[i]!, dx = e.xs[i + 1]! - ax, dy = e.ys[i + 1]! - ay, l2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)); return Math.hypot(ax + dx * u - x, ay + dy * u - y) };
    // clear of every street but `self` by `margin` beyond its half width?
    const roadClear = (x:number, y:number, self:Edge | null, margin:number) => { const cx = Math.floor(x / SC), cy = Math.floor(y / SC);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const [e, i] of SG.get(gridKey(cx + dx, cy + dy)) || []) { if (e === self) continue; if (segDist(x, y, e, i) < e.width / 2 + Math.abs(e.shift || 0) + margin) return false } return true };   // 반쪽 길은 차도가 선에서 비켜난 만큼 넓게
    const railGrid = new Map<number, [XY, XY][]>(); for (const pts of rails) for (let i = 0; i + 1 < pts.length; i++) { const k = sk((pts[i]![0] + pts[i + 1]![0]) / 2, (pts[i]![1] + pts[i + 1]![1]) / 2); let a = railGrid.get(k); if (!a) railGrid.set(k, a = []); a.push([pts[i]!, pts[i + 1]!]) }
    const railClear = (x:number, y:number, m:number) => { const cx = Math.floor(x / SC), cy = Math.floor(y / SC); for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (const [A, B] of railGrid.get(gridKey(cx + dx, cy + dy)) || []) { const ex = B[0] - A[0], ey = B[1] - A[1], l2 = ex * ex + ey * ey || 1, u = Math.max(0, Math.min(1, ((x - A[0]) * ex + (y - A[1]) * ey) / l2)); if (Math.hypot(A[0] + ex * u - x, A[1] + ey * u - y) < m) return false } return true };
    const pathGrid = new Map<number, [XY, XY][]>(); for (const pth of paths) for (let i = 0; i + 1 < pth.pts.length; i++) { const A = pth.pts[i]!, B = pth.pts[i + 1]!; const k = sk((A[0]! + B[0]!) / 2, (A[1]! + B[1]!) / 2); let a = pathGrid.get(k); if (!a) pathGrid.set(k, a = []); a.push([A, B]) }
    const pathClear = (x:number, y:number, m:number) => { const cx = Math.floor(x / SC), cy = Math.floor(y / SC); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const [A, B] of pathGrid.get(gridKey(cx + dx, cy + dy)) || []) { const ex = B[0] - A[0], ey = B[1] - A[1], l2 = ex * ex + ey * ey || 1, u = Math.max(0, Math.min(1, ((x - A[0]) * ex + (y - A[1]) * ey) / l2)); if (Math.hypot(A[0] + ex * u - x, A[1] + ey * u - y) < m) return false } return true };
    mark('graph+grids'); yield;
    // buildings: polygons on a grid, point-in-polygon with a margin to the walls
    const polys:{ rings:XY[][]; box:number[] }[] = [], BG = new Map<number, number[]>(), BC = 30;
    const ringsOf = (g:Feature['geometry']):number[][][][] => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    let nb = 0; for (const f of F.building) { if (++nb % 12 === 0) yield; for (const poly of ringsOf(f.geometry)) { const rings = poly.map(r => r.map(c => toM(c[0]!, c[1]!))); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of rings[0]!) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]) }
      if (x1 < bx0 - 5 || x0 > bx1 + 5 || y1 < by0 - 5 || y0 > by1 + 5) continue; const id = polys.length; polys.push({ rings, box: [x0, y0, x1, y1] });
      for (let cx = Math.floor((x0 - 2) / BC); cx <= Math.floor((x1 + 2) / BC); cx++) for (let cy = Math.floor((y0 - 2) / BC); cy <= Math.floor((y1 + 2) / BC); cy++) { const k = gridKey(cx, cy); let a = BG.get(k); if (!a) BG.set(k, a = []); a.push(id) } } }
    const pip = (x:number, y:number, rings:XY[][]) => { let inside = false; for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const yi = r[i]![1], yj = r[j]![1]; if ((yi > y) !== (yj > y) && x < (r[j]![0] - r[i]![0]) * (y - yi) / (yj - yi) + r[i]![0]) inside = !inside } return inside };
    const edgeNear = (x:number, y:number, rings:XY[][], m:number) => { for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = r[j]![0], ay = r[j]![1], dx = r[i]![0] - ax, dy = r[i]![1] - ay, l2 = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)); if (Math.hypot(ax + dx * u - x, ay + dy * u - y) < m) return true } return false };
    const inGrid = (a:number[] | undefined, x:number, y:number, m:number) => { if (a) for (const id of a) { const P = polys[id]!, b = P.box; if (x < b[0]! - m || x > b[2]! + m || y < b[1]! - m || y > b[3]! + m) continue; if (pip(x, y, P.rings) || (m > 0 && edgeNear(x, y, P.rings, m))) return true } return false };
    // 격자는 건물 둘레 2 m 까지만 담는다 — 여유가 2 m 를 넘으면 그 둘레 칸도 본다(옆 칸 벽을 놓치지 않게 — 2 m 넘는 여유를 한 칸만 보면 경계 너머 벽을 놓쳤다, 리뷰 2026-12-13)
    const inBuilding = (x:number, y:number, m:number) => { if (m <= 2) return inGrid(BG.get(gridKey(Math.floor(x / BC), Math.floor(y / BC))), x, y, m);
      for (let cx = Math.floor((x - m) / BC); cx <= Math.floor((x + m) / BC); cx++) for (let cy = Math.floor((y - m) / BC); cy <= Math.floor((y + m) / BC); cy++) if (inGrid(BG.get(gridKey(cx, cy)), x, y, m)) return true; return false };
    cell.inBuilding = inBuilding;   // kept on the cell: the viaduct's piers ask it (CityLife.inBuilding)
    // 지하철 출구: 건물 안 · 벽에 붙은 표지는 가장 가까운 바깥으로(EXIT_CLEAR), 옮긴 자리를 셀에 둔다(CityLife.exitSpot)
    const exitSpots = new Map<string, XY>(), exitPts:XY[] = [];
    for (const [lon, lat] of this.exits() || []) { const [x, y] = toM(lon, lat); if (x < bx0 || x >= bx1 || y < by0 || y >= by1) continue;
      const deck = this.deck(x, y, EXIT_CLEAR.maxMoveM + EXIT_CLEAR.wallM), q = clearSpot(x, y, deck ? (px:number, py:number, m:number) => inBuilding(px, py, m) || deck(px, py, m) : inBuilding);   // 고가(수로) 상판 · 승강장 밑도 피한다
      exitSpots.set(lon + ',' + lat, q); exitPts.push(q) }
    cell.exitSpots = exitSpots;
    const exitClear = (x:number, y:number) => { for (const [ex, ey] of exitPts) if (Math.abs(ex - x) < EXIT_CLEAR.treeM && Math.abs(ey - y) < EXIT_CLEAR.treeM && Math.hypot(ex - x, ey - y) < EXIT_CLEAR.treeM) return false; return true };
    mark('buildings'); yield;
    // water, wood, park grass and lawns: a 4 m mask by scanline fill (even–odd); landuse zones on a 10 m grid
    const NW = Math.ceil((bx1 - bx0) / RASTER) + 1, NH = Math.ceil((by1 - by0) / RASTER) + 1, mask = new Uint8Array(NW * NH);
    const rasterize = (rings:XY[][], bit:number) => { const rows = new Map<number, number[]>();
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = (r[i]![0] - bx0) / RASTER, ay = (r[i]![1] - by0) / RASTER, bx = (r[j]![0] - bx0) / RASTER, by = (r[j]![1] - by0) / RASTER; if (ay === by) continue;
        const ylo = Math.max(0, Math.ceil(Math.min(ay, by) - .5)), yhi = Math.min(NH - 1, Math.floor(Math.max(ay, by) - .5));
        for (let y = ylo; y <= yhi; y++) { const yc = y + .5; if ((ay > yc) === (by > yc)) continue; const x = ax + (bx - ax) * (yc - ay) / (by - ay); let a = rows.get(y); if (!a) rows.set(y, a = []); a.push(x) } }
      for (const [y, xs] of rows) { xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) { const x0 = Math.max(0, Math.ceil(xs[k]! - .5)), x1 = Math.min(NW - 1, Math.floor(xs[k + 1]! - .5)); for (let x = x0; x <= x1; x++) mask[y * NW + x]! |= bit } } };
    const maskAt = (x:number, y:number) => { const ix = Math.floor((x - bx0) / RASTER), iy = Math.floor((y - by0) / RASTER); return ix < 0 || iy < 0 || ix >= NW || iy >= NH ? 0 : mask[iy * NW + ix]! };
    for (const f of F.water) { for (const poly of ringsOf(f.geometry)) rasterize(poly.map(r => r.map(c => toM(c[0]!, c[1]!))), 1); yield }
    mark('water'); yield;
    const PARKISH = new Set(['park', 'garden', 'recreation_ground', 'village_green', 'golf_course', 'cemetery', 'zoo', 'theme_park']);
    for (const f of F.landcover) { const p = f.properties; if (p.class !== 'wood' && p.class !== 'grass') continue; const bit = p.class === 'wood' ? 2 : PARKISH.has(p.subclass) ? 4 : 8;
      for (const poly of ringsOf(f.geometry)) rasterize(poly.map(r => r.map(c => toM(c[0]!, c[1]!))), bit); if (++nb % 6 === 0) yield }
    mark('landcover'); yield;
    // zones (for how many people walk where): landuse, the bigger first so the smaller win where they overlap
    const ZC = 10, ZW = Math.ceil((bx1 - bx0) / ZC) + 1, ZH = Math.ceil((by1 - by0) / ZC) + 1, zone = new Uint8Array(ZW * ZH);
    const ZONE:Record<string, number | undefined> = { residential: 1, commercial: 2, retail: 3, industrial: 4, railway: 4, school: 5, university: 5, college: 5, hospital: 5, civic: 5, public: 5, cemetery: 6 }, lus:{ rings:XY[][]; z:number; A:number }[] = [];
    for (const f of F.landuse) { const z = ZONE[f.properties.class]; if (!z) continue; for (const poly of ringsOf(f.geometry)) { const rings = poly.map(r => r.map(c => toM(c[0]!, c[1]!))); let A = 0; const r = rings[0]!; for (let i = 0, j = r.length - 1; i < r.length; j = i++) A += (r[j]![0] + r[i]![0]) * (r[j]![1] - r[i]![1]); lus.push({ rings, z, A: Math.abs(A) }) } }
    lus.sort((a, b) => b.A - a.A);
    for (const L of lus) { if (++nb % 8 === 0) yield; const rows = new Map<number, number[]>(); for (const r of L.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const ax = (r[i]![0] - bx0) / ZC, ay = (r[i]![1] - by0) / ZC, bx = (r[j]![0] - bx0) / ZC, by = (r[j]![1] - by0) / ZC; if (ay === by) continue;
        for (let y = Math.max(0, Math.ceil(Math.min(ay, by) - .5)); y <= Math.min(ZH - 1, Math.floor(Math.max(ay, by) - .5)); y++) { const yc = y + .5; if ((ay > yc) === (by > yc)) continue; const x = ax + (bx - ax) * (yc - ay) / (by - ay); let a = rows.get(y); if (!a) rows.set(y, a = []); a.push(x) } }
      for (const [y, xs] of rows) { xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k]! - .5)); x <= Math.min(ZW - 1, Math.floor(xs[k + 1]! - .5)); x++) zone[y * ZW + x] = L.z } }
    const zoneAt = (x:number, y:number) => { const m = maskAt(x, y); if (m & 14) return 7; const ix = Math.floor((x - bx0) / ZC), iy = Math.floor((y - by0) / ZC); return ix < 0 || iy < 0 || ix >= ZW || iy >= ZH ? 0 : zone[iy * ZW + ix]! };   // 7: park / green
    // POIs: how lively a place is (shops, cafés…) on a 50 m grid; stations are hotspots
    const PG = new Map<string, number>(), PC = 50, hot:XY[] = [];
    for (const f of F.poi) { if (++nb % 1500 === 0) yield; const g = f.geometry; if (g.type !== 'Point') continue; const [x, y] = toM(g.coordinates[0]!, g.coordinates[1]!), k = Math.floor(x / PC) + ',' + Math.floor(y / PC); PG.set(k, (PG.get(k) || 0) + 1);
      const c = f.properties.class; if (c === 'railway' || (c === 'bus' && f.properties.subclass === 'bus_station')) hot.push([x, y]) }
    const liveliness = (x:number, y:number) => { let n = 0; const cx = Math.floor(x / PC), cy = Math.floor(y / PC); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) n += PG.get((cx + dx) + ',' + (cy + dy)) || 0; let h = 1; for (const [hx, hy] of hot) if (Math.hypot(hx - x, hy - y) < 160) { h = 2.5; break } return h * (1 + Math.min(2, n / 12)) };
    mark('zones+poi'); yield;
    // street trees along the pavements: both sides, the pack's spacing by class, clear of junctions, buildings, water, other streets
    const T = P.trees, trees:number[] = [], lamps:number[] = [], walks:Walk[] = [];
    const hsh = (x:number, y:number, c:number) => hashi(Math.round(x * 2), Math.round(y * 2), c);
    const treeAt = (x:number, y:number, kind:number, hMin:number, hMax:number, cMin:number, cMax:number) => { const r = hsh(x, y, 1), up = hsh(x, y, 2) < T.shapeWeights.upright ? 1 : 0; trees.push(x, y, hMin + (hMax - hMin) * r, cMin + (cMax - cMin) * hsh(x, y, 3), up, PICK(T.weights, hsh(x, y, 4)), hsh(x, y, 5), hsh(x, y, 6) * 6.283, kind) };
    const keepOut = this.keepOut, okTree = (x:number, y:number, self:Edge | null, margin:number, rail = 4) => !keepOut?.(x, y) && x >= bx0 && x < bx1 && y >= by0 && y < by1 && !(maskAt(x, y) & 1) && !inBuilding(x, y, 1.2) && roadClear(x, y, self, margin) && railClear(x, y, rail) && exitClear(x, y);
    let n = 0;
    for (const e of edges) {
      if (e.level !== 0) continue; const sp = T.streetSpacingM[e.cls]; if (!sp || e.ramp) continue;
      const off = e.width / 2 + e.sidewalk * .55; if (!e.sidewalk) continue;
      for (const side of kerbSides(e)) for (let s = sp * (.4 + .3 * hashi(e.id, side, 11)); s < e.len - 6; s += sp) { if (s < 6) continue; const p = this.graph.poseAt(e, s, side * off + (e.shift || 0), 1); if (okTree(p.x, p.y, e, 1)) treeAt(p.x, p.y, 0, T.streetHeightM[0], T.streetHeightM[1], T.streetCrownDiameterM[0], T.streetCrownDiameterM[1]) }
      if (++n % 60 === 0) yield;
    }
    mark('street-trees'); yield;
    // park trees: a jittered lattice (world-aligned, so a park across two cells is one planting) over the wood / park / lawn mask
    for (const [bit, area] of [[2, T.parkAreaPerTreeM2 * .7], [4, T.parkAreaPerTreeM2], [8, T.parkAreaPerTreeM2 * 3.2]] as const) {
      const sp = Math.sqrt(area), minSp = T.parkMinSpacingM, j = Math.max(0, Math.min(.45, (sp - minSp) / (2 * sp)));   // the jitter keeps the pack's minimum spacing
      for (let gx = Math.floor(bx0 / sp); gx <= Math.floor(bx1 / sp); gx++) { for (let gy = Math.floor(by0 / sp); gy <= Math.floor(by1 / sp); gy++) {
        if ((++n & 31) === 0 && performance.now() - (cell.s0 || 0) > 4) yield;   // 걸음을 시간으로 자른다(공원이 큰 칸은 한 걸음이 CPU 4배에서 240 ms 였다 — 2026-11-27 잼)
        const x = (gx + .5 + (hashi(gx, gy, 21) - .5) * 2 * j) * sp, y = (gy + .5 + (hashi(gx, gy, 22) - .5) * 2 * j) * sp;
        if (!(maskAt(x, y) & bit) || !okTree(x, y, null, 2.5, 5) || !pathClear(x, y, 1.6)) continue;
        treeAt(x, y, 1, T.parkHeightM[0], T.parkHeightM[1], T.parkCrownDiameterM[0], T.parkCrownDiameterM[1]) } }
    }
    mark('park-trees'); yield;
    // lamps along the main streets: every 28 m, primaries both sides staggered, clear of the junctions
    // 골목(minor)도 한쪽에 minorSpacingM 마다(팩에 있을 때, 2026-10-11 행님: 밤 길 빛은 이유 없이 밝지 말고 가로등이 비추게)
    const LM = P.lamps;
    for (const e of edges) {
      const minor = e.cls === 'minor' && LM.minorSpacingM > 0;
      if (e.level !== 0 || e.ramp || !(SIDEWALK_TREES.has(e.cls) || minor)) continue; const off = e.width / 2 + .45, sides = e.kerbSide ? [e.kerbSide] : e.cls === 'primary' ? [1, -1] : [1], step = minor ? LM.minorSpacingM : LM.spacingM;
      for (const side of sides) for (let s = (side > 0 ? step / 2 : step / 2 + LM.primaryStaggerM) % step; s < e.len; s += step) {
        if (s < LM.intersectionClearanceM || e.len - s < LM.intersectionClearanceM) continue; const p = this.graph.poseAt(e, s, side * off + (e.shift || 0), 1);
        if (p.x < bx0 || p.x >= bx1 || p.y < by0 || p.y >= by1 || (maskAt(p.x, p.y) & 1) || inBuilding(p.x, p.y, .5) || !roadClear(p.x, p.y, e, .3)) continue;
        lamps.push(p.x, p.y, Math.atan2(-side * p.fx, side * p.fy), hashi(Math.round(p.x), Math.round(p.y), 31)) }   // yaw: the arm toward the road (−side × right)
    }
    mark('lamps'); yield;
    // the pavements people walk: each street's two sides (streets with a pavement; the alleys themselves), park paths
    for (const e of edges) { if (e.level !== 0 || e.cls === 'motorway' || e.cls === 'trunk' || e.ramp) continue; const p = this.graph.poseAt(e, e.len / 2, 0, 1), z = zoneAt(p.x, p.y), live = liveliness(p.x, p.y);
      for (const side of e.sidewalk ? kerbSides(e) : [1]) walks.push({ e, side, off: e.sidewalk ? e.width / 2 + e.sidewalk * .5 + side * (e.shift || 0) : 0, zone: z, live, len: e.len, path: false }) }   // side × off = 비켜난 차도 끝 너머 인도
    for (const pth of paths) { if (pth.pts.length < 2) continue; const xs = new Float64Array(pth.pts.length), ys = new Float64Array(pth.pts.length), cum = new Float64Array(pth.pts.length);
      const bb:number[] = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < pth.pts.length; i++) { xs[i] = pth.pts[i]![0]; ys[i] = pth.pts[i]![1]; if (i) cum[i] = cum[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, ys[i]! - ys[i - 1]!); if (xs[i]! < bb[0]!) bb[0] = xs[i]!; if (xs[i]! > bb[2]!) bb[2] = xs[i]!; if (ys[i]! < bb[1]!) bb[1] = ys[i]!; if (ys[i]! > bb[3]!) bb[3] = ys[i]! }
      const len = cum[cum.length - 1]!; if (len < 10) continue; const mx = xs[xs.length >> 1]!, my = ys[ys.length >> 1]!; if (mx < bx0 || mx >= bx1 || my < by0 || my >= by1) continue;
      walks.push({ e: { xs, ys, cum, len, a: null, b: null, width: 0, box: bb }, side: 0, off: 0, zone: 7, live: liveliness(mx, my), len, path: true }) }
    mark('walks'); yield;
    // onto the GPU: each prop sorted into an 8×8 sub-grid of the cell, so the view draws only the rows and columns it covers
    const gl = this.gl!, binned = (arr:number[], stride:number) => this.binned(cell, arr, stride);
    const street:number[] = [], park:number[] = []; for (let i = 0; i < trees.length; i += 9) (trees[i + 8]! < .5 ? street : park).push(...trees.slice(i, i + 9));
    cell.trees = binned(street, 9); cell.ptrees = binned(park, 9); cell.lamps = binned(lamps, 4); cell.walks = walks; cell.hot = hot;
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    cell.ms = performance.now() - t0; cell.counts = { trees: trees.length / 9, street: street.length / 9, lamps: lamps.length / 4, edges: edges.length, walks: walks.length };
    mark('gpu'); cell.state = 'ready'; cell.readyAt = performance.now(); this.spotsChanged();
  }
  // 소품 목록을 칸의 8×8 작은 칸 차례로 줄 세워 GPU 에 올린다(cell.sub 도 여기서 정한다)
  binned(cell:LifeCell, arr:number[], stride:number):Binned {
    const gl = this.gl!, SUB = 8, [bx0, by0, bx1, by1] = cell.box, sx = (bx1 - bx0) / SUB, sy = (by1 - by0) / SUB; cell.sub = { SUB, sx, sy };
    const n = arr.length / stride, idx = new Array<number>(n); for (let i = 0; i < n; i++) idx[i] = i;
    const sub = (i:number) => Math.min(SUB - 1, Math.max(0, Math.floor((arr[i * stride + 1]! - by0) / sy))) * SUB + Math.min(SUB - 1, Math.max(0, Math.floor((arr[i * stride]! - bx0) / sx)));
    idx.sort((a, b) => sub(a) - sub(b)); const data = new Float32Array(n * stride), start = new Int32Array(SUB * SUB + 1).fill(-1);
    for (let k = 0; k < n; k++) { const i = idx[k]!; for (let j = 0; j < stride; j++) data[k * stride + j] = arr[i * stride + j]!; const s = sub(i); if (start[s]! < 0) start[s] = k } start[SUB * SUB] = n;
    for (let s = SUB * SUB - 1; s >= 0; s--) if (start[s]! < 0) start[s] = start[s + 1]!;
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return { b, n, start, stride, data: stride === TREE_STRIDE ? data : undefined }
  }
  // (목록 하나 = 5칸: crosswalks.mts CROSS_STRIDE — 첫 화면에서 안 받으려고 정적 import 하지 않는다)
  // 횡단보도: 다 지은 칸마다 실제 위치 자료를 한 번 묻고(못 받으면 비워 두고 1분 뒤 다시), 오면 다음 장에 한 번 올린다. 지어 그리지 않는다
  crossCells(ready:LifeCell[], now:number):void {
    for (const cell of ready) {
      if (cell.bare) continue;
      if (cell.crossIn) { const [bx0, by0, bx1, by1] = cell.box, list = cell.crossIn, cross:number[] = []; delete cell.crossIn;
        // 걷는 축이 진북에서 시계 방향 dir 이면 차도 방향(yaw)은 x 동 · y 남 좌표에서 같은 값이다
        for (let i = 0; i < list.length; i += 5) cross.push(bx0 + list[i]! * (bx1 - bx0), by0 + list[i + 1]! * (by1 - by0), list[i + 2]!, list[i + 3]!, list[i + 4]! || this.pack.roads.crossing.depthM);
        cell.cross = this.binned(cell, cross, 5); this.gl!.bindBuffer(this.gl!.ARRAY_BUFFER, null); (cell.counts ??= {}).cross = cross.length / 5 }
      if (cell.cross || cell.crossAsk! > now) continue;
      cell.crossAsk = Infinity;
      void import('./crosswalks.mts').then(async ({ crosswalksAt, RETRY_MS }) => { const list = await crosswalksAt(cell.x, cell.y);
        if (list) { cell.crossIn = list; this.map.triggerRepaint?.() } else cell.crossAsk = performance.now() + RETRY_MS * 1.1 })   // 지도가 다시 그리면 정적 캐시도 새로 담는다(map/overlay.mts)
        .catch(() => { cell.crossAsk = performance.now() + 60_000 });
    }
  }
  dropCell(cell:LifeCell):void { const gl = this.gl!; for (const k of ['trees', 'ptrees', 'lamps', 'cross'] as const) if (cell[k]?.b) gl.deleteBuffer(cell[k].b); this.graph.removeCell(cell.key); this.cells.delete(cell.key); this.spotsChanged() }
  // the sub-grid ranges of a cell the view box touches: [rowStart, rowEnd) as instance ranges
  ranges(cell:LifeCell, prop:BinnedKey, box:number[]):[number, number][] {
    const B = cell[prop]; if (!B || !B.n) return []; const { SUB, sx, sy } = cell.sub!, [bx0, by0] = cell.box, out:[number, number][] = [];
    const cx0 = Math.max(0, Math.floor((box[0]! - bx0) / sx)), cx1 = Math.min(SUB - 1, Math.floor((box[2]! - bx0) / sx)), cy0 = Math.max(0, Math.floor((box[1]! - by0) / sy)), cy1 = Math.min(SUB - 1, Math.floor((box[3]! - by0) / sy));
    for (let cy = cy0; cy <= cy1; cy++) { const a = B.start[cy * SUB + cx0]!, b = B.start[cy * SUB + cx1 + 1]!; if (b > a) out.push([a, b - a]) }
    return out;
  }
  // 상자 안의 수: 걸친 작은 칸은 걸친 넓이만큼만 센다 — 통째로 세면 지도를 조금 밀어 한 줄이 들고 날 때 수가 뛰고, 남기는 비율(keep)도 뛰어 화면의 나무가 한꺼번에 작아지거나 사라진다(2026-12-26)
  // 상자는 반 칸씩 넓힌다: 통째로 세던 수의 평균과 같아 보이는 나무 수(상한)가 그대로다
  within(cell:LifeCell, prop:BinnedKey, box:number[]):number {
    const B = cell[prop]; if (!B || !B.n) return 0; const { SUB, sx, sy } = cell.sub!, [bx0, by0] = cell.box; let total = 0;
    const part = (at:number, size:number, low:number, high:number) => Math.max(0, Math.min(1, (high - at) / size) - Math.max(0, (low - at) / size));
    for (let cy = 0; cy < SUB; cy++) { const down = part(by0 + cy * sy, sy, box[1]! - sy / 2, box[3]! + sy / 2); if (!down) continue;
      for (let cx = 0; cx < SUB; cx++) total += (B.start[cy * SUB + cx + 1]! - B.start[cy * SUB + cx]!) * down * part(bx0 + cx * sx, sx, box[0]! - sx / 2, box[2]! + sx / 2) }
    return total;
  }
  // 붓 · 펜 나무의 남기는 비율: 길 나무 먼저, 공원 나무는 남은 몫. 막 지은 칸은 GROW_MS 동안 고르게 섞는다 — 이미 보이던 나무는 서서히 줄고, 새 칸의 나무(fresh)는 제 비율까지 하나씩 돋는다
  evenKeep(box:number[], cap:number, fadeStreet:number, fadePark:number, capPark = cap):{ keepS:number; keepP:number; nS:number; nP:number } {
    const cells = [...this.cells.values()].filter(c => c.state === 'ready').sort((a, b) => (a.readyAt ?? 0) - (b.readyAt ?? 0))
      .map(cell => ({ cell, street: this.within(cell, 'trees', box), park: this.within(cell, 'ptrees', box), grown: smooth(0, GROW_MS, this.lastFrame! - (cell.readyAt ?? -Infinity)) }));
    const most = 1.01, blend = (done?:LifeCell) => {   // done: 이 칸은 다 돋은 것으로 친다
      let keepS = most, keepP = most, nS = 0, nP = 0;
      for (const { cell, street, park, grown } of cells) {
        nS += street; nP += park; const part = cell === done ? 1 : grown, used = nS * fadeStreet;
        keepS += (Math.min(most, cap / Math.max(1e-6, used)) - keepS) * part; keepP += (Math.min(most, Math.max(0, Math.min(capPark, cap - used)) / Math.max(1e-6, nP * fadePark)) - keepP) * part;
      }
      return { keepS, keepP, nS, nP };
    };
    this.fresh.clear();
    for (const { cell, grown } of cells) if (grown < 1) { const own = blend(cell), from = (keep:number) => keep * grown - .03 * (1 - grown); this.fresh.set(cell, [from(own.keepS), from(own.keepP)]); this._animS = true }   // -.03: 셰이더의 문턱 폭 밖이라 한 그루도 안 보인다
    return blend();
  }

  // ── the frame ───────────────────────────────────────────────────────────────────────────────
  render(gl:WebGL2RenderingContext, matrix:ArrayLike<number>, opts:LifeRenderOptions = {}):void {
    if (this.broken || !this.gl) return;
    try { this._render(gl, matrix, opts) } catch (e) { this.broken = true; this._anim = this._animS = this._animM = false; console.error('city-life: off —', e); try { gl.bindVertexArray(null); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA) } catch { } }
  }
  _render(gl:WebGL2RenderingContext, matrix:ArrayLike<number>, opts:LifeRenderOptions):void {
    const t0 = performance.now(), { now = t0, zoom = 15, bearing = 0, dark = false, tone = 'simcity', lampPool = 1.4, cars = true, crossings = true, people = true, phone = false, reducedMotion = false, pixelRatio = 1, bounds, mapOn = true, moving = false, sun, peopleDeck = null, treeKeepOut = null } = opts;
    if (!!treeKeepOut !== !!this.keepOut) { this.keepOut = treeKeepOut; this.building = null; for (const cell of [...this.cells.values()]) this.dropCell(cell) }   // 칸의 나무는 지을 때 정해지니 켜고 끌 때 다시 짓는다
    const doT = opts.part === 'trees', doS = opts.part !== 'moving' && !doT, doM = opts.part !== 'static' && !doT;   // 이번에 그릴 몫(doT: 붓 그림 나무만 — 칸 · 셈은 건드리지 않는다): 정적(칸 · 나무 · 가로등 · 바닥 무늬) · 움직이는 것(차 · 사람 · 전구)
    const sketch = (opts.look || this.pack).props.toy?.sketch; this.useInk(gl, !!sketch);
    const look = opts.look || this.pack, LU = opts.units && opts.lifeUnits || null;   // LU: 사람 · 차 대신 유닛(스타크래프트)   // look: the mode's pack for the lamps' look(조선 팩: 횃불); cars · crossings: 모드 설정 city.life(조선: 차 · 횡단보도 없음)
    this.treesLater = undefined; if (doS) { this._animS = false; this.flatTrees = false } if (doM) this._animM = false; this._anim = this._animS || this._animM; if (!bounds || !mapOn || zoom < MINZ) { this._anim = this._animS = this._animM = false; this.stats.idle = true; return }
    const pack = this.pack, box:Box = [(bounds[0]! - O.x) / MU, (bounds[1]! - O.y) / MU, (bounds[2]! - O.x) / MU, (bounds[3]! - O.y) / MU];
    const pad = Math.min(400, (box[2] - box[0]) * .15), vbox:Box = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];   // a little past the edges: props grow in before they are in frame
    const view = bounds.join();   // 칸을 물은 화면(같은 화면에서 지도가 안 받는 칸을 되풀이해 기다리지 않게)
    // cells: wanted, waiting, being built
    if (doS) {   // 칸 고르기 · 짓기 · 버리기는 정적 몫만(움직이는 몫은 지은 칸을 읽기만) — 안쪽 들여쓰기는 그대로 둔다
    const need = this.needed(vbox), wanted = new Set();
    for (const [key, x, y] of need) { wanted.add(key); if (!this.cells.has(key)) this.cells.set(key, { key, x, y, box: this.cellBox(x, y), state: 'pending', tries: 0 }) }
    const pending = [...this.cells.values()].filter(c => c.state === 'pending');
    for (const c of pending) if (c.absent && c.absent !== view) { c.absent = ''; c.missed = 0; c.retryAt = 0 }   // 화면이 바뀌었다 — 이제 받을 수도 있으니 바로 다시 묻는다
    const due = pending.filter(c => !(c.retryAt! > now));   // (retryAt 이 없으면 undefined > now 는 false — 바로 물을 셀)
    // 끄는 동안(moving)에는 칸을 묻지도 짓지도 않는다 — 멈춘 뒤에 짓는다(짓는 칸이 남아 있으면 stillBuilding 이 프레임을 계속 부른다). 끌기 프레임의 12~16 % · 최장 400 ms 멈칫(2026-11-27 잼)
    if (!moving && due.length && now - this.lastQuery > 400) {
      this.lastQuery = now; const by = this.gather(new Set(due.map(c => c.key))), came = by.size > 0 || [...this.cells.values()].some(c => c.state !== 'pending'), loading = !this.sourcesReady() || this.map.areTilesLoaded?.() === false, settled = came && !loading;   // settled: 지도가 받는 중인 타일이 없다(느린 망에서 오는 중인 칸을 없는 칸으로 보지 않게). 안 지은 칸만 물으니 by 가 비어도 이미 온 칸(came)이 있으면 된다
      // a tile that is there but bare (water, say) is finished at once; one whose features have not come (not loaded yet, or
      // only in the padding — the map does not fetch what is off screen) is asked after again, less and less often, and is
      // built when they do come. (Settling for empty after a few tries left whole tiles bare after a pan: no trees, cars or people.)
      for (const c of due) { const F = by.get(c.key); if (F && (F.transportation.length || F.building.length || F.landcover.length)) { c.state = 'building'; c.gen = this.build(c, F) } else if (F) { c.state = 'ready'; c.counts = {}; c.walks = []; c.bare = true; this.spotsChanged() } else { if (loading) c.retryAt = now + 800; else { c.tries++; c.retryAt = now + Math.min(8000, 400 * 2 ** Math.min(c.tries, 5)) }   // 받는 중이면 간격을 벌리지 않는다 — 느린 망에서 기다린 만큼 타일이 온 뒤에도 최대 8초 늦었다(2026-12-28)
        // 지도가 받을 타일을 다 받았는데(settled) 이 칸만 두 번 없으면 지도가 안 받는 귀퉁이다: 화면 네모 경계는 기울고 돌린 화면보다 넓다. 기다리지 않는다 —
        // 기다리면 짓는 중으로 남아 멈춘 화면의 정적 캐시가 끝내 안 담겼다(휴대폰 폭 서울숲 · 심시티도 · 2026-12-27). 화면이 바뀌면 바로, 그대로면 1분 뒤 다시 묻는다
        c.missed = settled ? (c.missed ?? 0) + 1 : 0; if (c.missed === 1) c.retryAt = now + 800;   // 두 번째 확인은 곧 — tries 는 화면을 옮겨도 쌓여 있어 그대로 두면 최대 8초 뒤다
        if (c.missed >= 2) { c.absent = view; c.retryAt = now + 60_000 } } }
    }
    // one cell at a time, nearest the centre first, within this frame's budget
    if (!this.building || this.building.state !== 'building') { const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2; this.building = [...this.cells.values()].filter(c => c.state === 'building').sort((a, b) => Math.hypot((a.box[0] + a.box[2]) / 2 - cx, (a.box[1] + a.box[3]) / 2 - cy) - Math.hypot((b.box[0] + b.box[2]) / 2 - cx, (b.box[1] + b.box[3]) / 2 - cy))[0] || null }
    // (slow frames — a weak device, a software renderer — get a bigger slice: the city should not take a minute to appear)
    if (this.building && !moving) { const deadline = t0 + Math.min(60, Math.max(12, (now - (this.lastFrame || now)) * .4)), c = this.building; let r; do { const s0 = c.s0 = performance.now(); r = c.gen!.next(); const el = performance.now() - s0; c.cur = (c.cur || 0) + el; c.maxStep = Math.max(c.maxStep || 0, el); c.cpuMs = (c.cpuMs || 0) + el } while (!r.done && performance.now() < deadline); if (r.done) { c.gen = null; this.building = null } }
    if (this.cells.size > 10) for (const c of [...this.cells.values()]) { if (this.cells.size <= 8) break; if (!wanted.has(c.key) && c.state !== 'building') this.dropCell(c) }
    this.lastFrame = now;
    }
    const stillBuilding = [...this.cells.values()].some(c => c.state === 'building' || (c.state === 'pending' && c.absent !== view && !(c.box[2] < box[0] || c.box[0] > box[2] || c.box[3] < box[1] || c.box[1] > box[3]))), waiting = [...this.cells.values()].filter(c => c.state === 'pending').length;   // building: the view still lacks props (being built, or its tile not here yet); waiting: cells (in view or not) without their tile
    // the frame's matrix (the local origin folded in, in double precision) and lighting
    const MT = this.M; MT.set(matrix); for (let r = 0; r < 4; r++) MT[12 + r] = matrix[r]! * O.x + matrix[4 + r]! * O.y + matrix[12 + r]!;
    const theme = dark ? 'dark' : 'light', mode = pack.modes![tone] ? tone : 'simcity', Lg = pack.lighting[theme], ref = pack.lighting.referenceSun;
    const az = (sun?.azimuth ?? ref.azimuthDeg) * Math.PI / 180, el = Math.max(sun?.elevation ?? ref.elevationDeg, 12) * Math.PI / 180;
    const light = [Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)], lit = [Lg.ambient, Lg.directional], tint = hexRgb(Lg.color);
    const col = (h:Hex) => { const c = toneRGB(hexRgb(h), pack, mode, theme); return [c[0]! * tint[0]!, c[1]! * tint[1]!, c[2]! * tint[2]!] };
    const lod = pack.lod, fadeStreet = smooth(lod.streetTrees[0], lod.streetTrees[1], zoom), fadePark = smooth(lod.parkTrees[0], lod.parkTrees[1], zoom), fadeLamp = smooth(lod.lamps[0], lod.lamps[1], zoom), fadeCar = smooth(lod.vehicles[0], lod.vehicles[1], zoom), fadePeople = smooth(lod.people[0], lod.people[1], zoom), fadeCross = smooth(pack.roads.crossing.minZoom, pack.roads.crossing.minZoom + .5, zoom);
    const ready = [...this.cells.values()].filter(c => c.state === 'ready' && c.trees && !(c.box[2] < vbox[0] || c.box[0] > vbox[2] || c.box[3] < vbox[1] || c.box[1] > vbox[3]));
    const stats:LifeStats = { cells: this.cells.size, ready: ready.length, trees: 0, lamps: 0, cross: 0, cars: 0, people: 0, building: stillBuilding, waiting, buildMs: Math.round(Math.max(0, ...ready.map(c => c.ms || 0))), cpuMs: Math.round(Math.max(0, ...ready.map(c => c.cpuMs || 0))), maxStep: Math.round(Math.max(0, ...ready.map(c => c.maxStep || 0))), phases: ready.map(c => c.phases), counts: ready.map(c => c.counts) };
    gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    // ── trees (and their shadows by day): the view's sub-grid ranges of each cell, capped by rank ──
    const treeGrow = look.props.toy?.withBuildings ? cityGrow(phone, zoom) : 1;   // 그리는 크기에만 곱한다 — 남기는 비율에 넣으면 자라는 동안 나무가 솎였다 돋았다 한다
    if ((doS || doT) && fadePark > 0 && treeGrow > 0) {
      const toy = look.props.toy, T = toy ? look.props.trees : pack.props.trees, far = toy?.far, farK = far ? 1 - smooth(far.zoom[0], far.zoom[1], zoom) : 0, near = toy?.near, nearK = near ? Math.max(0, Math.min(1, (zoom - near.zoom[0]) / (near.zoom[1] - near.zoom[0]))) : 0, treeK = (toy?.tree ?? 1) * (far ? 1 + (far.grow - 1) * farK : 1) * (near ? near.size ** nearK : 1), cap = T.maxVisible[phone ? 'phone' : 'desktop'], draws:[LifeCell, Binned, number, number][] = [], pdraws:[LifeCell, Binned, number, number][] = []; let nS = 0, nP = 0;
      for (const c of ready) { for (const [a, n] of this.ranges(c, 'trees', box)) nS += n; for (const [a, n] of this.ranges(c, 'ptrees', box)) nP += n;
        for (const r of this.ranges(c, 'trees', vbox)) draws.push([c, c.trees!, ...r]); for (const r of this.ranges(c, 'ptrees', vbox)) pdraws.push([c, c.ptrees!, ...r]) }
      // the cap (what is in frame): the street trees first, the park trees take what is left
      let keepS = nS * fadeStreet > cap ? cap / (nS * fadeStreet) : 1.01, keepP = nP * fadePark > Math.max(0, cap - nS * fadeStreet * Math.min(1, keepS)) ? Math.max(0, cap - nS * fadeStreet * Math.min(1, keepS)) / (nP * fadePark) : 1.01;
      if (toy?.sketch) ({ keepS, keepP, nS, nP } = this.evenKeep(box, cap, fadeStreet, fadePark, near ? cap * near.park ** nearK : cap));
      stats.trees = Math.round(Math.min(nS * fadeStreet, cap) + Math.min(nP * fadePark, Math.max(0, cap - Math.min(nS * fadeStreet, cap)))); stats.treeCand = nS + nP;
      const lodI = zoom >= 16 ? 1 : 0, va = this.vaT[lodI]!, mesh = this.meshT[lodI]!, toFar = (rgb:number[], hex:Hex) => { const flat = hexRgb(hex); return rgb.map((value, i) => value + (flat[i]! - value) * farK) };
      const pal = T.colors[theme].map(hex => far ? toFar(col(hex), far.leaf) : col(hex)), trunk = far ? toFar(col(T.trunk[theme]), far.trunk) : col(T.trunk[theme]), treeLit = far ? [lit[0]! + (1 - lit[0]!) * farK, lit[1]! * (1 - farK)] : lit;
      const treeFade = (fade:number) => far && fade < .35 ? 0 : Math.min(fade, treeGrow) * treeK;   // 막 돋는 나무는 도트 한 칸도 안 돼 점으로만 보인다 — 어느 만큼 자란 뒤부터
      if (toy?.sketch && doS) this.flatTrees = draws.length + pdraws.length > 0;
      if (toy?.sketch) { if (!(doS && opts.holdFlat)) { const paint = () => this.paintTrees(gl, { matrix: MT, mu: MU, fade: [treeFade(fadeStreet), treeFade(fadePark)], keep: 1, bearing, pitch: opts.pitch ?? 50, colors: pal.flat(), trunk, dark, pen: toy.sketch === 'pen', ink: toy.sketch === 'ink', mpp: MPP(zoom) }, [[draws, keepS], [pdraws, keepP]], doT); if (opts.treesLater && !doT) this.treesLater = paint; else paint() } }
      else if (doS) {
      const shadows = !dark && (sun ? sun.elevation > 2 : true) && zoom >= 15.5, trunkR = Math.max(T.trunkDiameterM / 2, .45 * MPP(zoom));
      // 화면에 나올 나무만 한 버퍼에 모은다(길 나무 먼저, 공원 나무 뒤 — 그리던 차례 그대로): 상한에 걸려 크기 0 인 나무 · 기울인 화면 밖 나무까지 꼭짓점을 셈하던 것
      let room = 0; for (const [, , , n] of draws) room += n; for (const [, , , n] of pdraws) room += n;
      if (this.treePick.length < room * TREE_STRIDE) this.treePick = new Float32Array(Math.ceil(room * 1.25) * TREE_STRIDE);
      const pick = (list:typeof draws, at:number, keep:number, fade:number) => { if (fade > 0) for (const [, B, a, n] of list) at = treesInView(this.treePick, at, B.data!, a, n, { matrix: MT, keep, fade, shadow: shadows, trunkR }); return at };
      const streetEnd = pick(draws, 0, keepS, treeFade(fadeStreet)), parkEnd = pick(pdraws, streetEnd, keepP, treeFade(fadePark)), streetN = streetEnd / TREE_STRIDE, parkN = parkEnd / TREE_STRIDE - streetN;
      stats.treeDrawn = streetN + parkN;
      if (parkEnd) {
      gl.useProgram(this.pT); gl.uniformMatrix4fv(this.uT.u_matrix, false, MT); gl.uniform1f(this.uT.u_mu, MU); gl.uniform1f(this.uT.u_trunkR, trunkR);
      gl.uniform2f(this.uT.u_fade, treeFade(fadeStreet), treeFade(fadePark)); gl.uniform1f(this.uT.u_form, toy ? Number(toy.upright) : -1); gl.uniform2fv(this.uT.u_lit, treeLit); gl.uniform3fv(this.uT.u_pal, pal.flat()); gl.uniform3fv(this.uT.u_trunk, trunk); gl.uniform3fv(this.uT.u_light, light);
      gl.uniform3fv(this.uT.u_shade, hexRgb(pack.lighting.shadow.color)); gl.uniform1f(this.uT.u_alpha, 1);
      gl.bindVertexArray(va);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.treeInst[this.treePing ^= 1]!); gl.bufferData(gl.ARRAY_BUFFER, this.treePick, gl.STREAM_DRAW, 0, parkEnd);
      const inst = (a:number) => { const o = a * 36; for (const [loc, n, off] of [[3, 4, 0], [4, 4, 16], [5, 1, 32]] as const) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 36, o + off); gl.vertexAttribDivisor(loc, 1) } };
      const pass = (from:number) => { for (const [a, n, keep] of [[0, streetN, keepS], [streetN, parkN, keepP]] as const) if (n) { gl.uniform1f(this.uT.u_keep, keep); inst(a); gl.drawArraysInstanced(gl.TRIANGLES, from, mesh.n - from, n) } };
      if (shadows) {   // the shadows first, blended onto the ground, no depth written
        gl.uniform1f(this.uT.u_shadow, 1); gl.uniform1f(this.uT.u_alpha, (pack.modes![mode] as LifeModeTone).shadowOpacity[theme] * 1.4); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        pass(trunkSides(lodI) * 6);
        gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(this.uT.u_alpha, 1) }
      gl.uniform1f(this.uT.u_shadow, 0);
      pass(0);
      } }
    }
    if (doT) { gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE); return }
    // ── lamps: the posts by day, glowing heads, pools and bulbs after dark ──
    // 밤 불빛(팩 night.lights, 다크 · 켰을 때): 웅덩이 · 전구는 기둥보다 먼 줌부터(lampPool.lod) 더 넓고 진하게, 차 앞불 줄기도 먼저 · 진하게
    const NL = dark && opts.night?.lights ? (look.night || pack.night)?.lights : null, fadePool = NL?.lampPool ? smooth(NL.lampPool.lod[0], NL.lampPool.lod[1], zoom) : fadeLamp;
    const lampDraws:[LifeCell, number, number][] = []; if (fadeLamp > 0 || (dark && fadePool > 0)) {
      const LM = look.props.lamps, LP = this.lampFor(gl, LM); let total = 0; for (const c of ready) for (const [a, n] of this.ranges(c, 'lamps', vbox)) { lampDraws.push([c, a, n]); total += n }
      const keep = phone ? .5 : 1.01; stats.lamps = Math.round(total * Math.min(1, keep));
      const inst = (c:LifeCell, a:number) => { gl.bindBuffer(gl.ARRAY_BUFFER, c.lamps!.b); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, a * 16); gl.vertexAttribDivisor(3, 1) };
      gl.useProgram(this.pL); gl.uniformMatrix4fv(this.uL.u_matrix, false, MT); gl.uniform1f(this.uL.u_mu, MU); gl.uniform1f(this.uL.u_fade, fadeLamp); gl.uniform1f(this.uL.u_keep, keep); gl.uniform1f(this.uL.u_night, dark ? 1 : 0); gl.uniform1f(this.uL.u_thick, Math.max(1, .55 * MPP(zoom) / (LM.poleDiameterM / 2)));   // never thinner than about half a pixel
      gl.uniform2fv(this.uL.u_lit, lit); gl.uniform3fv(this.uL.u_pole, col(LM.pole[theme])); gl.uniform3fv(this.uL.u_glow, hexRgb(LM.light)); gl.uniform3fv(this.uL.u_light, light); gl.uniform1f(this.uL.u_alpha, 1);
      if (LM.torch) { gl.uniform1f(this.uL.u_time, reducedMotion ? 0 : (now % 1e6) / 1000); gl.uniform3fv(this.uL.u_flame, [...hexRgb(LM.torch.flame[0]), ...hexRgb(LM.torch.flame[1])]); }
      // 횃불은 계속 흔들린다 — 불꽃(메시 끝)만 움직이는 몫이라 기둥 · 화로는 정적 층 캐시에 담긴다(한꺼번에 그릴 땐 기둥 → 불꽃 차례 그대로)
      const flameN = LM.torch && !reducedMotion ? TORCH_FLAME_VERTS : 0, bodyN = LP.mesh.n - flameN;
      if (fadeLamp > 0 && lampDraws.length) { gl.bindVertexArray(LP.va); for (const [c, a, n] of lampDraws) { inst(c, a); if (doS) { const body = () => gl.drawArraysInstanced(gl.TRIANGLES, 0, bodyN, n); if (sketch) inked(gl, this.inkSkin![0]!, (sketch === 'ink' ? 'ink' : sketch === 'pen'), dark, pixelRatio, body); else body() } if (doM && flameN) gl.drawArraysInstanced(gl.TRIANGLES, bodyN, flameN, n) }
        if (doM && flameN) this._animM = true }
    }
    // ── cars: the simulation, then the instanced boxes ──
    if (!doM) { /* 차 · 사람 · 유닛: 움직이는 몫에서 */ }
    else if (fadeCar > 0 && cars && !(phone && zoom < 16.3)) {
      const toy = look.props.toy, V = toy ? look.props.vehicles : pack.props.vehicles, dt = (now - (this.tick || now)) / 1000, grow = Math.max(toy?.car ?? 1, 5 * MPP(zoom) / V.carSizeM[0]!) * (.2 + .8 * fadeCar);
      // 그리는 배수(페이드 포함) 하나를 시뮬레이션 · 그리기에 같이 넘긴다 — 차로에 맞춰 줄이는 셈이 실제로 그린 크기로 하게
      this.traffic.step(dt, { box: vbox, cap: V.maxVisible[phone ? 'phone' : 'desktop'], fade: fadeCar, now: now / 1000, reducedMotion, grow });
      if (!LU) this.vehicles.draw(gl, MT, MU, this.traffic.poses, this.traffic.count, { light, lit, night: dark, glass: col(pack.buildingDefaults.glass[theme]), dark: col('#2a2f33'), grow, sketch: toy?.sketch ? { pen: (sketch === 'ink' ? 'ink' : sketch === 'pen'), skin: sketch === 'ink' ? paperCarVS : inkedVS, paper: sketch === 'ink' ? PAPER_CAR : undefined, inked } : undefined, beams: zoom >= (NL?.carBeam?.minZoom ?? 16.5), beamAlpha: NL?.carBeam?.opacity, pixelRatio });
      stats.cars = this.traffic.count; stats.traffic = this.traffic.stats; if (!reducedMotion && this.traffic.count) this._animM = true;
    } else this.traffic.clear();
    if (doM) this.tick = now;
    // ── people on the pavements ──
    if (!doM) { /* 위와 같이 */ }
    else if (people && fadePeople > 0) { const n = this.stepPeople(now, vbox, ready, fadePeople, phone, reducedMotion); stats.people = n;
      if (n && !LU) { const PP = look.props.people, mpp = MPP(zoom), unit = Math.max(PP.heightM, 6 * mpp) / PERSON_UNITS, b = bearing * Math.PI / 180;
        const buf = this.peopleInst[this.ping ^= 1]!; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, this.people.poses.byteLength, gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.people.poses, 0, n * 14);
        const shirts = PP.clothes.map(col), pants = PP.clothes.map(h => col(h).map(v => v * .55)), hair = (PP.hair ?? ['#1C140F', '#332114', '#121214', '#4D331F']).map(col);   // (hair: the pack's if it has one)
        gl.useProgram(this.pH); gl.uniformMatrix4fv(this.uH.u_matrix, false, MT); gl.uniform1f(this.uH.u_mu, MU); gl.uniform1f(this.uH.u_time, reducedMotion ? 0 : now / 1000); gl.uniform1f(this.uH.u_unit, unit);
        gl.uniform2f(this.uH.u_right, Math.cos(b), Math.sin(b)); gl.uniform2fv(this.uH.u_lit, lit); gl.uniform3fv(this.uH.u_shirt, shirts.flat()); gl.uniform3fv(this.uH.u_pants, pants.flat()); gl.uniform3fv(this.uH.u_hair, hair.flat()); gl.uniform3fv(this.uH.u_skin, col(PP.skin[theme])); gl.uniform3fv(this.uH.u_light, light); gl.uniform1f(this.uH.u_alpha, 1);
        if (peopleDeck) { gl.uniform4f(this.uH.u_deck, peopleDeck.x, peopleDeck.y, peopleDeck.cos, peopleDeck.sin); gl.uniform4f(this.uH.u_deckR, peopleDeck.centerY, peopleDeck.halfX, peopleDeck.halfY, peopleDeck.z) } else gl.uniform4f(this.uH.u_deckR, 0, 0, 0, 0);
        gl.uniform1f(this.uH.u_face, unit * PERSON_UNITS / mpp >= 12 ? 1 : 0);   // 얼굴: 사람 키가 화면 12 px 넘을 때(작으면 점이 뭉친다)
        const OF = PP.outfits; gl.uniform1f(this.uH.u_era, OF ? 1 : 0);   // 조선 팩: 옷차림 6가지(팩 people.outfits · outfitWeights)
        if (OF) { const w = PP.outfitWeights || OF.map(() => 1), tot = w.reduce((a, b) => a + b, 0); let acc = 0; gl.uniform3fv(this.uH.u_jshirt, OF.flatMap(o => col(o.shirt))); gl.uniform3fv(this.uH.u_jlow, OF.flatMap(o => col(o.lower))); gl.uniform1fv(this.uH.u_jcum, w.map(x => (acc += x) / tot)) }
        gl.bindVertexArray(this.vaH); gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [loc, k, off] of [[3, 4, 0], [4, 4, 16], [5, 3, 32]] as const) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, k, gl.FLOAT, false, 56, off); gl.vertexAttribDivisor(loc, 1) }
        const body = () => gl.drawArraysInstanced(gl.TRIANGLES, 0, this.meshH.n, n);
        if (sketch) inked(gl, this.inkSkin![1]!, (sketch === 'ink' ? 'ink' : sketch === 'pen'), dark, pixelRatio, body, true); else body();
        if (!reducedMotion) this._animM = true } }
    else this.people.list.length = 0;
    // 스타크래프트(opts.lifeUnits · opts.units — 모드 설정 city.life.units): 사람 · 차 자리에 유닛 모형(web/modes/starcraft/life_units.mts)
    if (LU && doM) { const PP = look.props.people, nP = people && fadePeople > 0 ? this.people.count : 0, nC = fadeCar > 0 && cars && !(phone && zoom < 16.3) ? this.traffic.count : 0;
      stats.units = LU.draw(gl, MT, MU, { people: this.people.poses, peopleN: nP, cars: this.traffic.poses, carsN: nC, carList: this.traffic.cars, units: opts.units, personH: Math.max(PP.heightM, 6 * MPP(zoom)), carLenM: Math.max(pack.props.vehicles.carSizeM[0]!, 14 * MPP(zoom)), mpp: MPP(zoom), now: reducedMotion ? 0 : now, light, lit });
      if (!reducedMotion && stats.units) this._animM = true }
    // ── decals: zebra crossings close up; after dark the lamps' pools and bulbs ──
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (doS && crossings && !moving && zoom > pack.roads.crossing.minZoom - .5) this.crossCells(ready, now);
    if (doS && fadeCross > 0 && crossings) {
      const X = pack.roads.crossing, draws:[LifeCell, number, number][] = []; let total = 0; for (const c of ready) for (const [a, n] of this.ranges(c, 'cross', vbox)) { draws.push([c, a, n]); total += n } stats.cross = total;
      if (total) { gl.useProgram(this.pX); gl.uniformMatrix4fv(this.uX.u_matrix, false, MT); gl.uniform1f(this.uX.u_mu, MU); gl.uniform1f(this.uX.u_fade, fadeCross);
        gl.uniform3fv(this.uX.u_rgb, col(pack.roads.lane.colors[theme])); gl.uniform1f(this.uX.u_alpha, (dark ? .55 : .9) * fadeCross); gl.uniform1f(this.uX.u_stripe, X.stripeM); gl.uniform1f(this.uX.u_gap, X.gapM);
        gl.bindVertexArray(this.vaQ); for (const [c, a, n] of draws) { gl.bindBuffer(gl.ARRAY_BUFFER, c.cross!.b); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 20, a * 20); gl.vertexAttribDivisor(3, 1); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 20, a * 20 + 16); gl.vertexAttribDivisor(4, 1); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n) }
        gl.disableVertexAttribArray(4) }   // (같은 VAO 를 쓰는 웅덩이 · 전구는 4번을 안 쓴다)
    }
    if (dark && lampDraws.length) {
      const LM = look.props.lamps, keep = phone ? .5 : 1.01, lp = lampPool ?? (pack.modes![mode] as LifeModeTone).lampPool, glow = hexRgb(LM.light), LPn = NL?.lampPool;
      const pool = LPn ? LPn.opacity * Math.max(.5, Math.min(1, lp / 1.4)) : Math.min(LM.poolOpacity * lp, LM.simcityPoolMaxOpacity);   // (밤 불빛: 모드의 웅덩이 배수를 기본 1.4 에 견준 몫만큼, 반 아래로는 안 줄인다)
      if (doS) {   // 웅덩이: 땅에 깔리니 정적
        gl.useProgram(this.pP); gl.uniformMatrix4fv(this.uP.u_matrix, false, MT); gl.uniform1f(this.uP.u_mu, MU); gl.uniform1f(this.uP.u_fade, fadePool); gl.uniform1f(this.uP.u_keep, keep); gl.uniform1f(this.uP.u_arm, LM.armM); gl.uniform1f(this.uP.u_radius, LM.poolRadiusM * (LPn?.radiusMul ?? 1.6));
        gl.uniform3fv(this.uP.u_rgb, glow); gl.uniform1f(this.uP.u_alpha, pool);
        gl.bindVertexArray(this.vaQ); for (const [c, a, n] of lampDraws) { gl.bindBuffer(gl.ARRAY_BUFFER, c.lamps!.b); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, a * 16); gl.vertexAttribDivisor(3, 1); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n) }
      }
      if (doM) {   // 전구: 떠 있으니 앞을 지나는 것보다 나중에
        const sz = bulbSize(zoom, pixelRatio, .9 * (LM.torch?.glowMul ?? 1));   // (횃불: 불빛 점을 더 크게)
        gl.useProgram(this.pB); gl.uniformMatrix4fv(this.uB.u_matrix, false, MT); gl.uniform1f(this.uB.u_mu, MU); gl.uniform1f(this.uB.u_fade, fadePool); gl.uniform1f(this.uB.u_keep, keep); gl.uniform1f(this.uB.u_arm, LM.armM); gl.uniform1f(this.uB.u_h, LM.heightM + (LM.torch ? LM.torch.basketM + .5 * LM.torch.flameM : 0));   // (횃불: 불꽃 가운데)
        gl.uniform1f(this.uB.u_size, sz.point); gl.uniform1f(this.uB.u_core, sz.coreFrac); gl.uniform3fv(this.uB.u_rgb, glow); gl.uniform2f(this.uB.u_wt, .85, .14);
        gl.bindVertexArray(this.vaP); for (const [c, a, n] of lampDraws) { gl.bindBuffer(gl.ARRAY_BUFFER, c.lamps!.b); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 16, a * 16); gl.vertexAttribDivisor(3, 0); gl.drawArrays(gl.POINTS, 0, n) }
      }
    }
    // back to what the track and the trains expect
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
    if (doS && stillBuilding) this._animS = true;   // frames keep coming while a cell is being built
    this._anim = this._animS || this._animM;
    if (doS && doM) { stats.ms = performance.now() - t0; this.stats = stats; return }
    // 나눠 그릴 때: 정적 몫은 차 · 사람 셈을 지난 값 그대로 두고, 움직이는 몫은 그 셈만 바꾼다(점검 스크립트가 읽는 stats 모양은 같게)
    const prev = this.stats;
    if (doS) this.stats = { ...stats, cars: prev.cars ?? 0, people: prev.people ?? 0, units: prev.units, traffic: prev.traffic, ms: performance.now() - t0 };
    else { prev.cars = stats.cars; prev.people = stats.people; prev.units = stats.units; prev.traffic = stats.traffic; prev.idle = false }
  }
  // People: spawned on the pavements in view by zone (the pack's rate per 100 m) and how lively the place is
  // (POIs, stations), walking their side of the street, on to another street at the corner, a pause now and
  // then. Poses: x, y, phase, walking, fx, fy, shirt, scale, pants, hair, look, … (14 floats).
  stepPeople(now:number, box:Box, ready:LifeCell[], fade:number, phone:boolean, reducedMotion:boolean):number {
    const PP = this.pack.props.people, L = this.people.list, dt = Math.min(.1, (now - (this.ptick || now)) / 1000); this.ptick = now; if (!reducedMotion) this.people.simT += dt;
    const RATE:Record<number, number | undefined> = { 1: PP.per100M.residential, 2: PP.per100M.commercial, 3: PP.per100M.retail, 4: PP.per100M.industrial, 5: PP.per100M.residential, 6: 1, 7: PP.per100M.park, 0: 2 };
    const vis:[Walk, number, Visible][] = []; let want = 0;
    for (const c of ready) for (const w of c.walks!) { const e = w.e, B = e.box; if (B && (B[2] < box[0] || B[0] > box[2] || B[3] < box[1] || B[1] > box[3])) continue; const V = visibleRanges(e, box); if (!V.len) continue; const r = (RATE[w.zone] ?? 2) * w.live * (w.path ? 1 : .5); vis.push([w, r, V]); want += V.len / 100 * r }   // the part of each pavement in view (a street's middle vertex was the test: long streets through the view got nobody)
    const cap = PP.maxVisible[phone ? 'phone' : 'desktop'], target = Math.min(cap, Math.round(want * fade));
    const G = this.graph, at = (p:Person) => { const e = p.w.e, q = G.poseAt(e as Edge, p.s, (p.w.side * p.w.off + p.jit) * ((e as Edge).kerbSide ? p.dir : 1), p.dir), h = p.hop; p.fx = q.fx; p.fy = q.fy;
      if (h) { if (!h.T) { h.T = Math.hypot(q.x - h.x0, q.y - h.y0) / p.v; if (h.T < .05) p.hop = null } if (p.hop) { const k = Math.min(1, h.t / h.T); p.x = h.x0 + (q.x - h.x0) * k; p.y = h.y0 + (q.y - h.y0) * k; return } }   // round the corner: from where they were to the next pavement, at walking pace
      p.x = q.x; p.y = q.y };
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]!, e = p.w.e; if (!p.w.path && !G.edges.has(e as Edge)) { L.splice(i, 1); continue }
      if (!reducedMotion) {
        if (p.pause > 0) p.pause -= dt; else if (p.hop) { p.hop.t += dt; if (p.hop.t >= p.hop.T) p.hop = null } else p.s += p.v * dt * p.dir;
        if (Math.random() < dt * .02) p.pause = 1 + Math.random() * 3;
        if (p.s < 0 || p.s > e.len) {   // the end of the street: on to another one here, else back
          const node = p.s < 0 ? e.a : e.b, next = node ? node.out.filter(o => o.e !== e && o.e.level === 0 && (o.e.sidewalk || o.e.cls === 'minor' || o.e.cls === 'service')) : [];
          if (next.length) { const o = next[Math.random() * next.length | 0]!, ne = o.e, dir = o.end === 0 ? 1 : -1; let w:Walk | null = null; for (const c of ready) for (const x of c.walks!) if (x.e === ne && (w == null || Math.random() < .5)) w = x; if (w) { p.hop = { x0: p.x, y0: p.y, t: 0, T: 0 }; p.w = w; p.dir = dir; p.s = dir > 0 ? 0 : ne.len } else { p.dir = -p.dir; p.s = Math.max(0, Math.min(e.len, p.s)) } }
          else { p.dir = -p.dir; p.s = Math.max(0, Math.min(e.len, p.s)); p.pause = Math.random() * 2 }
        }
      }
      if (p.dying) { p.sc -= dt * 2; if (p.sc <= 0) { L.splice(i, 1); continue } } else if (p.sc < 1) p.sc = Math.min(1, p.sc + dt * 2);
      at(p); if (p.x < box[0] - 150 || p.x > box[2] + 150 || p.y < box[1] - 150 || p.y > box[3] + 150) { L.splice(i, 1); continue }
    }
    let visible = 0; for (const p of L) if (!p.dying) visible++;
    if (vis.length && visible < target) for (let k = 0; k < 4 && visible < target && L.length < this.people.max; k++) {
      let r = Math.random() * want, pick = vis[0]!; for (const v of vis) { r -= v[2].len / 100 * v[1]; if (r <= 0) { pick = v; break } }
      const w = pick[0], p = { id: ++this.people.seq, w, s: sampleS(pick[2], Math.random()), dir: Math.random() < .5 ? 1 : -1, v: PP.speedMps[0] + Math.random() * (PP.speedMps[1] - PP.speedMps[0]), ph: Math.random() * 6.283, pause: 0, jit: (Math.random() - .5) * (w.path ? 1.2 : .6), shirt: Math.random() * 4 | 0, pants: Math.random() * 4 | 0, hair: Math.random() * 4 | 0, look: Math.random() * .9999, sc: 0, dying: false } as Person;   // look: 머리 모양 · 조선 옷차림을 고르는 몫(셰이더)
      at(p); L.push(p); visible++;
    } else if (visible > target * 1.3) { let n = Math.min(3, visible - target); for (const p of L) { if (n <= 0) break; if (!p.dying) { p.dying = true; n-- } } }
    const P = this.people.poses; let n = 0;
    for (const p of L) { if (n >= this.people.max) break; const o = n * 14; P[o] = p.x; P[o + 1] = p.y; P[o + 2] = p.ph; P[o + 3] = p.pause > 0 ? 0 : 1; P[o + 4] = p.fx * p.dir; P[o + 5] = p.fy * p.dir; P[o + 6] = p.shirt; P[o + 7] = p.sc * fade; P[o + 8] = p.pants; P[o + 9] = p.hair; P[o + 10] = p.look; P[o + 11] = p.dir; n++ }   // (11: 걷는 쪽 — 4 · 5 의 길 방향은 dir 을 두 번 곱해 길의 정방향이다. 사람 그림은 이것으로 뒤집고, 스타크래프트 유닛은 11 을 곱해 앞을 본다)
    this.people.count = n; return n;
  }
  // Finish building every waiting cell right now, whatever it costs (for tests and screenshots, not for frames).
  flush():number {
    if (!this.gl) return 0; let n = 0;
    for (let round = 0; round < 3; round++) {
      const by = this.gather(new Set([...this.cells.values()].filter(c => c.state === 'pending').map(c => c.key))); for (const c of this.cells.values()) if (c.state === 'pending') { const F = by.get(c.key); if (F && (F.transportation.length || F.building.length || F.landcover.length)) { c.state = 'building'; c.gen = this.build(c, F) } }
      for (const c of this.cells.values()) if (c.state === 'building' && c.gen) { let r; do { c.s0 = performance.now(); r = c.gen.next() } while (!r.done); c.gen = null; if (this.building === c) this.building = null; n++ }
      if (![...this.cells.values()].some(c => c.state === 'pending')) break;
    }
    return n;
  }
  // Is (x, y) (local metres) inside a building footprint: true / false, or undefined where no cell is ready yet (the
  // viaduct's piers wait for that, so none stands in a building whose tile has not come).
  // 출구 표지 자리(mercator): 건물을 피해 옮긴 곳. 그 셀이 아직 안 지어졌거나 그 출구를 모르면 null(원래 자리에 그린다)
  exitSpot(lon:number, lat:number):{ x:number; y:number } | null { const mk = lon + ',' + lat; if (this.spotMemo.has(mk)) return this.spotMemo.get(mk)!; const r = this.findSpot(lon, lat); this.spotMemo.set(mk, r); return r }
  spotsChanged():void { this.spotMemo.clear(); this.spotAtMemo.clear(); this.spotGen++ }
  // 기둥 자리(mercator): (lon, lat) 를 건물 벽에서 wallM 띄운 가장 가까운 곳(FIT_MOVE_M 안, 없으면 제자리). deck: 고가 상판 · 승강장 밑도 피한다(출구).
  // 그 셀이 아직 안 지어졌으면 null(원래 자리에 그린다). wallM 은 부르는 쪽이 줌 단계로 끊어 넘긴다(기억 칸이 줌마다 늘지 않게)
  // avoid: 그 자리(mercator)도 피한다 — 버스 정류장은 차도(버스 층 도로망 · 그 판 번호가 key). 벽에서 띄우다 차도로 나가 기둥이 찻길 위에 섰다(2026-12-13 신촌 · 종로)
  spotAt(lon:number, lat:number, wallM:number, deck = false, avoid:SpotAvoid | null = null):{ x:number; y:number } | null {
    let byLat = this.spotAtMemo.get(lon); if (!byLat) this.spotAtMemo.set(lon, byLat = new Map());
    let known = byLat.get(lat); if (!known) byLat.set(lat, known = []);
    const key = avoid ? avoid.key : null, old = known.find(k => k.wallM === wallM && k.deck === deck && (k.key === null) === (key === null)); if (old && old.key === key) return old.spot;
    const [x, y] = toM(lon, lat); let r:{ x:number; y:number } | null = null;
    for (const c of this.cells.values()) { const b = c.box; if (x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue; if (c.state !== 'ready') break;
      // 건물은 후보마다 그 둘레 셀을 다 본다(셀 경계 너머 벽) · 고가는 deck 이면 이 셀에 건물이 없어도(bare) 본다 — 둘은 따로 막는다(리뷰 2026-12-13)
      const probe = deck ? this.deck(x, y, FIT_MOVE_M + wallM) : null;
      const blocked = (px:number, py:number, m:number) => this.buildingNear(px, py, m) || !!probe?.(px, py, m) || !!avoid?.at(px * MU + O.x, py * MU + O.y);
      // 15 m 안에 기둥 폭만큼 빈 곳이 없을 때 제자리가 건물 속(여유 0)이면 여유를 줄여(¾ · ½ · 0.5 m) 다시 — 건물 속보다 벽에 붙는 게 낫다(홍대입구 출구).
      // 건물 밖(벽에 가깝기만)이면 제자리 그대로(군자역 출구 — 줄여 옮기면 오히려 벽에 붙는다)
      let q:XY = clearSpot(x, y, blocked, { wallM, maxMoveM: FIT_MOVE_M });
      if (q[0] === x && q[1] === y && blocked(x, y, 0)) for (const w of [wallM * .75, wallM * .5, .5]) { q = clearSpot(x, y, blocked, { wallM: w, maxMoveM: FIT_MOVE_M }); if (q[0] !== x || q[1] !== y) break }
      r = { x: q[0] * MU + O.x, y: q[1] * MU + O.y }; break }
    if (old) { old.key = key; old.spot = r } else known.push({ wallM, deck, key, spot: r }); return r }   // 도로 판이 바뀌면 옛 판의 답은 다시 안 쓴다 — 그 자리에 덮는다
  // (x, y)(로컬 m) 둘레 m 안에 건물이 있나 — 그 점과 여유가 닿는 준비된 셀을 다 본다(셀은 제 칸 둘레 5 m 건물까지만 안다). 안 지어진 셀은 모른다(없다고 본다)
  buildingNear(x:number, y:number, m:number):boolean { for (const c of this.cells.values()) { if (c.state !== 'ready' || c.bare || !c.inBuilding) continue; const b = c.box;
    if (x < b[0] - m || x >= b[2] + m || y < b[1] - m || y >= b[3] + m) continue; if (c.inBuilding(x, y, m)) return true } return false }
  // 이 자리(mercator)가 건물 바닥 · 벽 m 안도, 고가 상판 · 승강장 밑도 아닌가 — 버스 정류장을 옆으로 비켜 세울 때 비킨 자리를 거른다
  // (건물만 보면 찻길 위 고가 밑으로 비켜 상판에 가려졌다 — 강남역서초현대타워앞, 2026-12-13). 셀이 아직이면 undefined(모름)
  freeAt(mx:number, my:number, m:number):boolean | undefined { const x = (mx - O.x) / MU, y = (my - O.y) / MU;
    for (const c of this.cells.values()) { const b = c.box; if (x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue; if (c.state !== 'ready') return undefined;
      if (this.buildingNear(x, y, m)) return false; const deck = this.deck(x, y, m + 1); return !deck?.(x, y, m) }
    return undefined }
  findSpot(lon:number, lat:number):{ x:number; y:number } | null { const [x, y] = toM(lon, lat);
    for (const c of this.cells.values()) { const b = c.box; if (x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue; const q = c.state === 'ready' && c.exitSpots?.get(lon + ',' + lat); return q ? { x: q[0] * MU + O.x, y: q[1] * MU + O.y } : null }
    return null }
  inBuilding(x:number, y:number):boolean | undefined { for (const c of this.cells.values()) { const b = c.box; if (x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue; if (c.state !== 'ready') return undefined; return c.bare ? false : c.inBuilding ? c.inBuilding(x, y, 1.3) : false } return undefined }
  animating():boolean { return this._anim }
  dispose(gl:WebGL2RenderingContext):void {
    if (!this.gl) return; for (const c of [...this.cells.values()]) this.dropCell(c);
    this.sketchTrees?.dispose(gl); this.sketchTrees = undefined;
    this.useInk(gl, false); if (this.progsInk) { gl.deleteProgram(this.progsInk[0]); gl.deleteProgram(this.progsInk[2]); this.progsInk = undefined }
    for (const p of [this.pT, this.pL, this.pP, this.pB, this.pX, this.pH]) gl.deleteProgram(p);
    for (const m of [...this.meshT, ...[...this.lamps.values()].map(e => e.mesh), this.meshH]) gl.deleteBuffer(m.b); for (const e of this.lamps.values()) if (e.va !== this.vaL) gl.deleteVertexArray(e.va); gl.deleteBuffer(this.quad); for (const b of [...this.peopleInst, ...this.treeInst]) gl.deleteBuffer(b);
    for (const va of [this.vaH, this.vaQ, this.vaL, this.vaP, ...this.vaT]) gl.deleteVertexArray(va);
    this.vehicles.dispose(gl); this.gl = null;
  }
}
export { ORIGIN, MU, O as MERC_ORIGIN, toM };   // the local metre frame (city_viaduct.mjs shares it)
export default CityLife;
