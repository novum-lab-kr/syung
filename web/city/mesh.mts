// The miniature city's building meshes (web/city/buildings.mjs draws them; web/city/worker.mjs builds them off the
// main thread). One canonical z14 tile in → one vertex buffer, one index buffer in 4×4 chunks, each chunk's indices
// ordered [far-LOD roofs][walls][near-LOD roofs, parapets, roof plant, awnings]. Every look value comes from the style
// pack (resolvePack flattens it); the building type is one replaceable estimate, classifyBuilding. No GL, no DOM.

import { LANDMARKS, landmarkMerc } from './landmarks_data.mts';
import type { WatercolorSpec } from './watercolor_skin.mts';
import { villageRise, VILLAGE_EAVE_M, VILLAGE_TOP, type VillageSpec } from './village_skin.mts';
import { cityPart } from './parts.mts';   // 조선 모드: every footprint as 기와집 when the pack carries `hanok` — 한옥 짓기는 부품 'hanok'(web/modes/joseon/hanok.mts 가 등록)
// vertex kinds after the city's (0–7), for the 조선 pieces (web/modes/joseon/hanok.mts): 기와 (roofs, ridges, wall caps), a house's walls (a_bld.z type 1: mud walls of a
// 초가), the 기와 담장's walls, 초가 thatch, 돌담 (fieldstone) — 메시 형식의 몫이라 여기에 둔다
export const HANOK_KIND = { ROOF: 8, WALL: 9, DAM: 10, THATCH: 11, STONE: 12 };
export const POSTS = 12;   // (조선) 벽 한 면에 세울 수 있는 기둥 수(칸 + 1): 이보다 칸이 많으면 그 면은 기둥 없이 — 한옥 상자 템플릿 · 셰이더가 같이 쓴다
import { signedArea2, area as ringArea, bbox as ringBbox, pointInPolygon, pointInRing, edgeDistance, interiorPoint, simplifyRing, classifyRings, clipRing, ringInBox, insetRing, orientedBox, deepestPoint, triangulate } from './geom.mts';
import type { OrientedBox, Ring, RingPolygon } from './geom.mts';
import type { Layer } from './mvt.mts';
import { buildingBaseM, buildingHeightM, isLargeUnknownHeight, squeezeHeight } from '../map/building_props.mts';   // 건물 높이 규칙(국토부 height · floors / OSM render_height — 지도 3D 건물과 같다)
import { useGroup, publicSignName, publicKind, PUBLIC_MARK_PX, villaName, nbhdUse, schoolSignName, SCHOOL_TRACKING, type UseGroup } from '../map/building_use.mts';   // 국토부 건물 용도 묶음(간판 상가만) · 이름으로 공공 시설 · 빌라 · 학교 가르기

// ── 타입(이 파일이 읽는 칸만 — 도시 팩은 web/modes/basic/city.mts, 모드가 다른 값만 덮는다) ──────────────────
type LightDark = { light:string; dark:string };
type ColorLists = { light?:string[]; dark?:string[] };
// 벽 한 면의 창 정책(facadeFaces.byType): 'full' | 'sparse' | 'single' | 'blank' | 'same'(짧은 면을 다르게 하지 않음)
interface FacePolicy { glass?:string; masonry?:FacePolicy; abutting?:string; shortFaces?:string; near?:string; primaryOnly?:boolean; open?:string; windowScale?:number }
interface PitchedSpec { areaM2?:[number, number]; maxHeightM?:number; probability?:number; riseMaxM?:number; riseHeightRatio?:number; weights?:number[]; boxFit?:number }
interface AwningSpec { baseM?:number; landuse?:string[]; probability?:number; frontageRatio?:[number, number]; depthM?:number; heightM?:number; weights?:number[] }
interface SetbackSpec { minHeightM?:number; minAreaM2?:number; probability?:number; maxInsetM?:number; topHeightRatio?:number }
interface ArticulationSpec {
  minHeightM?:number; crownWeights?:{ flatBand?:number; insetCap?:number; steppedCap?:number }; maxInsetM?:number;
  beltEveryFloors?:number | number[]; beltHeightM?:number | number[]; cornerWidthM?:number | number[]; maxAccentFacadeAreaRatio?:number;
  topZoneHeightRatio?:number[]; maxTopZoneHeightM?:number;
}
interface BuildingSpec {
  floorM?:number; bayM?:number; windowRatio?:number[]; pattern?:string;
  groundFloor?:{ heightM?:number; glassRatio?:number; colors?:unknown; storefrontLanduse?:string[] };
  night?:{
    litRatio?:number; groundFloorLitRatio?:number; temperatureWeights?:number[]; landuseLitRatio?:Record<string, number>; emission?:number; groundFloorEmission?:number;
    floorProbabilityMultiplier?:number[]; windowRatio?:unknown; brightnessTiers?:unknown; maxContiguousLitBays?:number;
  };
  roof?:{ flat?:LightDark; parapetM?:number; pitched?:PitchedSpec; panel?:unknown; variants?:ColorLists; variantWeights?:number[] };
  wall?:ColorLists; glass?:unknown; mullionM?:number; beltEveryFloors?:number; beltHeightM?:number; balconyEveryBays?:number; balconyBrightness?:number;
  spandrelM?:number; ribSpacingM?:number; baysPerGroup?:unknown; awning?:AwningSpec; setback?:SetbackSpec;
  materialMix?:{ family:string; weight?:number }[]; articulation?:ArticulationSpec; dayReflection?:unknown;
}
interface FamilySpec {
  wall:ColorLists; glass?:ColorLists; roof?:ColorLists; kind?:string; variantWeights?:number[];
  facade?:{ pattern?:string; windowRatio?:number[]; reflectionScale?:number; bayM?:number };
}
interface ClassRule { type:string; landuse?:string[]; excludedLanduse?:string[]; minHeightM?:number | null; maxHeightM?:number | null; minAreaM2?:number | null; maxAreaM2?:number | null }
interface SignsSpec {
  minHeightM?:number; maxHeightM?:number; types?:string[]; probability?:number; minWallM?:number; weights?:number[]; maxWalls?:number;
  fascia?:{ belowM?:number; heightM?:number; maxShops?:number; shopM?:number; gapM?:number; depthM?:number };
  upper?:{ maxFloors?:number; probability?:number; offsetM?:number; heightM?:number; frontage?:[number, number]; depthM?:number };
  blade?:{ minHeightM?:number; probability?:number; heightM?:[number, number]; baseAboveM?:number; insetM?:number; outM?:number; widthM?:number };
}
type LightSpec = { ambient:number; directional:number; color:string; maxSideDarken?:number; maxRoofBrighten?:number };
export interface MeshPack {
  buildings?:Record<string, BuildingSpec>;
  useLook?:boolean;   // 국토부 타일 use 칸을 읽나(true 면 간판은 상가 용도에만) — false 면 옛 규칙(테마 모드). 용도별 색 · 종류는 2026-12-13 되돌림(사용자 「건물 색상은 되돌리는게 좋을듯」)
  village?:VillageSpec | null;   // 레트로 게임 마을: 내민 처마의 기와 지붕 · 옥상 물건 + 셰이더 무늬(village_skin.mts). 없으면 지금 그대로
  watercolor?:WatercolorSpec | null;   // 수채화: 건물 색 위에 번짐 · 펜 선(watercolor_skin.mts). 도형은 그대로. 없으면 지금 그대로
  groundDoors?:boolean;   // 1층 문(셰이더 u_door)
  buildingDefaults?:{
    equipment?:{ minZoom?:number; minHeightM?:number; minAreaM2?:number; penthouseAreaRatio?:[number, number]; penthouseHeightM?:number; hvacCount?:[number, number]; hvacSizeM?:[number, number, number]; colors?:LightDark };
    litWindows?:{ colors?:string[]; emission?:number; groundFloorEmission?:number; floorProbabilityMultiplier?:number[] };
    waterproofRoof?:{ maxHeightM?:number; probability?:number; colors?:LightDark };
    wallWeights?:number[]; parapetThicknessM?:number; roofEquipmentEdgeClearanceM?:number; glass?:LightDark; windowBandMinPx?:number; windowCellMinPx?:number;
    floorsPerWindowRow?:number;   // 몇 층을 창 한 줄로 묶나(레트로 — 없으면 층마다 한 줄)
  };
  classification?:{ rules?:ClassRule[]; minimumHeightM?:number; missingHeightM?:number; mergedLowrise?:{ maxHeightM?:number; areaGreaterThanM2?:number }; equalAreaPriority?:string[]; landuseAliases?:Record<string, string> };
  lighting?:{ light?:LightSpec; dark?:LightSpec; ao?:{ opacity:number; widthM:number }; referenceSun?:{ azimuthDeg:number; elevationDeg:number } };
  modes?:{ colorMath?:{ lumaWeights?:readonly number[] }; [mode:string]:unknown };
  lod?:{ roofEquipment?:number[]; windows?:number[] };
  throughBuildings?:{
    railHeightM?:number; bandBelowM?:number; bandAboveM?:number; glass?:Record<string, unknown>; frame?:Record<string, unknown>; insideLight?:Record<string, unknown>;
    mullionEveryM?:number; mullionM?:number; portalHalfM?:number; alongsideM?:number; skyMix?:number; insideMix?:number; nightEmission?:number; depthOpen?:boolean;
  };
  facadeFaces?:{ byType?:Record<string, FacePolicy>; windowScale?:Record<string, number>; minPierM?:Record<string, number>; neighbourGapM?:number; openDistanceM?:number; minFaceWidthM?:number; slabAspect?:number; primaryOnlyMaxAreaM2?:number };
  materialFamilies?:Record<string, FamilySpec> | null;
  materialAssignment?:{ variantSeedSalt?:number; roofSeedSalt?:number; roofPriority?:string[]; roofPriorityByType?:Record<string, string[]>; facadePolicyByType?:Record<string, string> };
  signs?:SignsSpec | null; hanok?:unknown; race?:unknown; nation?:unknown;
  xray?:{ alpha?:number; edgeAlpha?:number; edgePx?:number; featherPx?:number; fadeMs?:number; maxTargets?:number; pieceM?:number; platformMarginM?:number; platformBelowM?:number; platformAboveM?:number; trainHalfWidthM?:number; trainBelowM?:number; trainAboveM?:number; trains?:boolean } | null;
  viaduct?:{ railHeightM?:number };
  landmarkHide?:{ lngLat:[number, number]; radiusM:number; minH:number; area?:[number, number][]; keep?:[number, number][] }[];   // 그 팩에서만 빼는 랜드마크 자리
  passageLift?:boolean;   // 길이 밑으로 지나는 건물(낙원상가처럼 · 실폭도로 모드)은 몸통을 PASSAGE_CLEAR_M 위로 띄운다(web/city/buildings.mts withPassageLift)
}
// 재질 칸 하나(가족 × 변형, 또는 가족 없이 유형마다 벽 넷) — bayEff 는 다 모은 뒤 덧붙인다
interface Material {
  family:string; kind:string; wall:{ light:string | null | undefined; dark:string | null | undefined }; glass:{ light:string | null; dark:string | null } | null; roof:{ light:string | null; dark:string | null } | null;
  pattern:number; winW:number; winH:number; refl:number; bayM:number; glassKind:boolean; bayEff:number;
}
// 건물 유형 하나(팩의 buildings.<유형>을 펼친 것) — mats · famFacade · bayEff · roofVarBase · legacyRoofSlot 는 다 모은 뒤 덧붙인다
interface BuildingType {
  key:string; floorM:number; bayM:number; winW:number; winH:number; pattern:number; minPier:number; facePolicy:FacePolicy | null;
  groundM:number; groundGlass:number; groundColor:unknown; storefront:string[] | null;
  litRatio:number; groundLit:number; tempW:number[]; litByLanduse:Record<string, number> | null;
  wall:ColorLists; roof:LightDark; parapetM:number; pitched:PitchedSpec | null; panel:unknown;
  glass:unknown; mullionM:number; beltEvery:number; beltM:number; balconyEvery:number; balconyBright:number;
  spandrelM:number; ribM:number; baysPerGroup:unknown; awning:AwningSpec | null; setback:SetbackSpec | null;
  mix:{ family:string; weight?:number }[] | null; roofVariants:ColorLists | null; roofVariantW:number[] | null;
  nightEmission:number; nightGroundEmission:number; nightFloorMul:number[] | null; nightWin:unknown; tiers:unknown; maxContig:number;
  articulation:ArticulationSpec | null; dayReflection:unknown;
  mats:[number, number][]; famFacade:boolean; bayEff:number; roofVarBase:number; legacyRoofSlot:number;
}
export type ResolvedPack = ReturnType<typeof resolvePack>;
// 건물 유형 추정에 넘기는 것(classifyBuilding · opts.classify)
interface BuildingInfo { heightM:number; areaM2:number; landuse:string; id:number; props:unknown }
interface Estimate { type:string; mergedLowrise:boolean }
// 고가가 지나는 건물(buildings.mjs throughIndex): osm id → 지나는 점들, 또는 "z/x/y/feature/ring" → 그 외곽
interface ThroughEntry { lng:number; lat:number; railM?:number; line?:string; path?:[number, number][] | null }
type ThroughById = Map<number, ThroughEntry[]>;
interface ThroughMaps { byId?:ThroughById; byRing?:Map<string, ThroughEntry | ThroughEntry[]>; size?:number }
export interface TileSource { z:number; x:number; y:number; extent?:number; buildings:Layer | null; landuse:Layer | null; passages?:Float32Array | null }   // passages: 건물 통로 점(x, y 건물 타일 좌표 — web/map/real_roads.mts passagePoints)
export interface BuilderOptions { phone?:boolean; through?:ThroughMaps | ThroughById | null; classify?:((info:BuildingInfo, est:Estimate) => string | null | undefined) | null }
type InstLists = Record<string, ArrayBufferView[]>;   // 종류(skirt · roof · box)마다 인스턴스 바이트(조선 — hanok.mjs 가 넣는다)
interface Chunk { lo:number[]; walls:number[]; hi:number[]; inst:InstLists; instFar:InstLists; reach:Record<string, number[]>; reachFar:Record<string, number[]>; x0:number; y0:number; x1:number; y1:number; zmax:number; n:number }
// 1단계에서 읽은 외곽 하나
interface Item {
  item:number; outer:Ring; holes:Ring[]; clipped:boolean; A:number; H:number; minH:number; landuse:string; seed:number; ix:number; iy:number;
  idLo:number; idHi:number; use:UseGroup | null; floors:number; name:string | null; nbhd:boolean; unknownH:boolean; raw:Ring; rawHoles:Ring[]; fi:number; ri:number; drop?:boolean; containers?:Set<number>; depth?:number; lower?:number;
}
interface LanduseArea { cls:string; outer:Ring; holes:Ring[]; bbox:[number, number, number, number]; area:number }
interface FaceView { abut:number; near:number; dist:number; short?:boolean }
// 건물 하나를 짓는 동안의 칸(부품 race · nation 도 받는다) — slab · roofSlot · th 는 만든 바로 뒤에 넣는다
export interface BuildCtx {
  outer:Ring; holes:Ring[]; A:number; H:number; minH:number; T:BuildingType; ti:number; seed:number; chunk:Chunk; clipped:boolean; landuse:string;
  storefront:boolean; merged:boolean; mat:number; item:number; ignore:Set<number> | null; floors:number; use:UseGroup | null; name:string | null; nbhd:boolean; raw:Ring;   // nbhd: 원본 용도가 근생(03 · 04)인가 · raw: 자르기 전 윤곽(타일 버퍼까지 — 이름 간판 자리를 이웃 타일과 같게) · name: 국토부 건물 이름(용도 모습이 꺼졌으면 null — 간판 가르기만) · floors: 창 줄에 쓰는 국토부 지상층수(없으면 0 — 창 줄은 높이 ÷ 종류 층 높이) · use: 용도 묶음(용도 모습이 꺼졌으면 null)
  slab:{ ux:number; uy:number } | null; roofSlot:number; th:{ segs:number[]; half:number; near:number; rq:number } | null;
  cuts?:number[] | null; roofZ?:number; roofRing?:Ring; roofHoles?:Ring[];
}
// 부품(cityPart)의 건물 짓기: 지었으면 true
type BuildingPart = { building:(tb:TileBuilder, it:Item | BuildCtx, unit:(h:number, k:number) => number) => boolean | void };
type Quad = [number, number, number, number];

export const EARTH = 40075016.685578488, RAD = Math.PI / 180;
const PASSAGE_CLEAR_M = 6, PASSAGE_HITS = 3;   // 통로 건물을 띄우는 높이(m · 낙원상가 밑 길 높이쯤 — 기울여 보면 밑 길이 보인다) · 외곽 안에 든 통로 점 수(점 사이 4 칸 ≈ 2 m)
const CITY_LNG = 126.98, CITY_LAT = 37.53;   // the metre frame's origin (windows are placed in world metres, kept small for float precision)
export const G:[number, number] = [CITY_LNG / 360 + .5, .5 - Math.log(Math.tan(Math.PI / 4 + CITY_LAT * RAD / 2)) / (2 * Math.PI)], S = EARTH * Math.cos(CITY_LAT * RAD);   // mercator → metres
const TYPES = ['house', 'apartment', 'shop', 'office', 'industrial', 'civic'];
const PATTERNS:Record<string, number> = { punched: 0, 'vertical-balconies': 1, 'horizontal-bands': 2, 'curtain-wall': 3, clerestory: 4, 'regular-grid': 5 };
export const KIND = { WALL: 0, ROOF: 1, PARAPET: 2, EQUIP: 3, PITCHED: 4, AWNING: 5, HALL: 6, SIGN: 7, GIWA: HANOK_KIND.ROOF, HANOK: HANOK_KIND.WALL, DAM: HANOK_KIND.DAM };   // HALL: the piece of a wall the viaduct passes through — the shader opens the glass band there, nowhere else; SIGN: 간판(signs())
export const RAIL_Q = { base: 10, step: .25 };   // a HALL piece carries the deck's rail height there in 6 bits (a_bld.z bits 6–7 high, a_bld.w bits 4–7 low): base + code × step, 10–25.75 m
const FLAG = { ABS_U: 1, MERGED: 2, STOREFRONT: 4, NO_AO: 8 };
export const CHUNKS = 4;   // sub-chunks a tile side
export const ROOF_SLICES = 8;   // 학교 옥상 입체 글자(roofSign)의 두께를 채우는 면 사이 수 — 면 ROOF_SLICES + 1 장(맨 앞 · 맨 뒤는 흰 글자, 사이는 짙은 옆면)
export const LOD_HI = 16;   // from here: roofs set back behind the parapet, roof plant, awnings
export const GROW_MS = 420;
// footprints over one another (resolveOverlaps): the share of sample points inside the other that counts as overlapping at all /
// nested / a mere duplicate, and how far the inner one is pulled in (m per nesting) and the smaller down (m, when the heights match)
// so the two never share a plane
export const OVERLAP = { touchShare: .1, nestedShare: .6, redundantShare: .9, insetM: .05, lowerM: .08 };
// 층 나누기(셰이더 buildings.mts FS 와 같은 식): 1층(groundM — 상가 띠), 나머지는 높이에 맞춰 나눔. 층수(floors)를 알면 위층 수 = 층수 - 1
// (1층이 한 층 몫의 1.5배를 넘지 않게 — 높이가 낮게 적힌 건물에서 위층이 납작해지지 않게), 1층짜리는 1층이 벽 전체
export function storeyRows(H:number, floorM:number, groundM:number, floors:number) {
  if (floors > 0) {
    if (floors === 1) return { gEff: H, nUp: 0, fM: floorM };
    const gEff = Math.min(groundM, H / floors * 1.5, H), up = H - gEff, nUp = floors - 1; return { gEff, nUp, fM: up / nUp };
  }
  const gEff = Math.min(groundM, H), up = H - gEff, nUp = up < floorM * .6 ? 0 : Math.max(1, Math.round(up / floorM)); return { gEff, nUp, fM: nUp ? up / nUp : floorM };
}
// 둘러싼 네모의 네 모서리 — 도는 방향은 원래 테(like)와 같게(벽 바깥쪽이 뒤집히지 않게)
function boxRing(box:OrientedBox, like:Ring):Ring {
  const at = (u:number, v:number) => [box.cx + box.ux * u - box.uy * v, box.cy + box.uy * u + box.ux * v], [w, h] = [box.hw, box.hh];
  const corners = [at(-w, -h), at(w, -h), at(w, h), at(-w, h)];
  return (signedArea2(like) < 0 ? corners.reverse() : corners).flat();
}
// 창 줄 수: 층수를 perRow 층씩 묶는다. 층수를 모르거나(0) 단층이면 그대로, 묶어도 1층 + 위층 한 줄은 남긴다
export const windowRows = (floors:number, perRow:number) => perRow > 1 && floors > 1 ? Math.max(2, Math.round(floors / perRow)) : floors;
const LANDUSE_ALIASES:Record<string, string> = { library: 'civic', kindergarten: 'school', government: 'civic', townhall: 'civic' };
// 운동장 앞 벽으로 고를 수 있는 가장 짧은 벽(m) — 학교 이름 6자를 가장 작은 글자(2.4 m)로 쓴 폭(약 19 m)에 가깝게, 그보다 짧으면 셰이더가 글자를 줄인다
// (가장 긴 벽의 절반으로 재면 들쭉날쭉한 학교(당곡고 — 남쪽 벽 75 m · 북쪽 벽 최대 37 m)는 운동장 쪽 벽이 다 빠졌다 · 2026-12-14)
const SCHOOL_FRONT_MIN_M = 15, SCHOOL_FRONT_NEAR_M = 10, SCHOOL_FRONT_MIN_AREA_M2 = 200;   // 운동장 앞 동 후보의 가장 작은 넓이(m² — canSign)   // 그리고 운동장에 가장 가까운 벽에서 이만큼(m) 안이면 같은 「바로 앞」으로 본다(findFront)
const SCHOOL_LAND = new Set(['school', 'college', 'university']), FIELD_LAND = new Set(['pitch', 'track']);   // 학교 땅 · 그 안 운동장(OFM landuse class — findFront)

// ── small helpers ────────────────────────────────────────────────────────────────────────────────
const mix32 = (a:number, b:number, c = 0, d = 0) => { let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x6b43a9b5, 0xc2b2ae35) ^ Math.imul(c + 0x27d4eb2f, 0x165667b1) ^ Math.imul(d + 0x1b873593, 0xcc9e2d51); x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12; x = Math.imul(x, 0x297a2d39); x ^= x >>> 15; return x >>> 0 };
const unit = (h:number, k:number) => ((mix32(h, k * 0x9e37 + 17) >>> 8) / 16777216);   // 0..1 from a seed and a slot
const pick = (weights:readonly number[], r:number) => { let acc = 0; for (let i = 0; i < weights.length; i++) { acc += weights[i]!; if (r < acc) return i } return weights.length - 1 };
export const hexRGB = (h?:string | null) => { h = String(h || '#888888'); return [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255] };
const lin = (c:number) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
export const num = (v:unknown, d:number):number => Number.isFinite(+(v as number)) ? +(v as number) : d;
// which vertices of a ring are real corners (the outline turns 20° or more there) — a vertex that merely splits a straight
// facade is not one, so no corner accent, no corner shading and no accent budget is spent on it
const COS_CORNER = Math.cos(20 * RAD);
// where segment a–b meets segment c–d: the parameter along a–b (0..1), or -1
function segX(ax:number, ay:number, bx:number, by:number, cx:number, cy:number, dx:number, dy:number):number { const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx; if (Math.abs(den) < 1e-12) return -1; const qx = cx - ax, qy = cy - ay, t = (qx * sy - qy * sx) / den, s = (qx * ry - qy * rx) / den; return t >= 0 && t <= 1 && s >= 0 && s <= 1 ? t : -1 }
// the nearest point of a polyline (segments [x0, y0, x1, y1, …]) to a point: the distance and the unit direction of that segment
function pathNear(px:number, py:number, G:readonly number[]):{ d:number; ux:number; uy:number } { let d = Infinity, ux = 1, uy = 0; for (let s = 0; s < G.length; s += 4) { const ax = G[s]!, ay = G[s + 1]!, vx = G[s + 2]! - ax, vy = G[s + 3]! - ay, l2 = vx * vx + vy * vy, t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0, dd = Math.hypot(px - ax - vx * t, py - ay - vy * t); if (dd < d) { d = dd; const l = Math.sqrt(l2) || 1; ux = vx / l; uy = vy / l } } return { d, ux, uy } }
function realCorners(ring:readonly number[]):boolean[] { const n = ring.length / 2, out:boolean[] = new Array(n); for (let i = 0; i < n; i++) { const k = (i + n - 1) % n, j = (i + 1) % n, x = ring[i * 2]!, y = ring[i * 2 + 1]!, dx1 = x - ring[k * 2]!, dy1 = y - ring[k * 2 + 1]!, dx2 = ring[j * 2]! - x, dy2 = ring[j * 2 + 1]! - y, l1 = Math.hypot(dx1, dy1), l2 = Math.hypot(dx2, dy2); out[i] = l1 > 0 && l2 > 0 && (dx1 * dx2 + dy1 * dy2) / (l1 * l2) < COS_CORNER } return out }

// ── the style pack, flattened for the shader and the builder ─────────────────────────────────────
// Pack keys that are design targets or documentation, read by nobody here on purpose (QA measures them on the screen):
// materialFamilies.*.targetSunlitLStar, buildings.office.night.targetLitFacadeAreaRatio, materialAssignment.adjacency.*
// (neighbour contrast: the stable weighted hash stays, as its missingNeighbours asks), materialAssignment.roofTargets,
// materialAssignment.familySeed / retainAcrossThemeModeZoom / recolorVisibleBuildingsOnNeighbourArrival (true by
// construction: one seed a footprint), dayReflection.space / seed / animated, articulation.replacesLegacySetback (the
// crown replaces the set-back whenever articulation exists) / keepOriginalMaxHeight (always), implementationContract, changeLog.
export function resolvePack(pack:MeshPack) {
  const B = pack.buildings || {}, D = pack.buildingDefaults || {}, C = pack.classification || {}, L = pack.lighting || {}, M = pack.modes || {}, LOD = pack.lod || {};
  const TB = pack.throughBuildings || {}, FF = pack.facadeFaces || {}, FT = FF.byType || {}, mScale = num(FT.office?.masonry?.windowScale, 1);   // windows by face (see TileBuilder.faceDensity); masonry offices' narrower windows
  const types = TYPES.map(t => {
    const b = B[t] || {}, gf = b.groundFloor || {}, n = b.night || {}, roof = b.roof || {};
    return {
      key: t, floorM: num(b.floorM, 3.2), bayM: num(b.bayM, 3), winW: num(b.windowRatio?.[0], .5) * num(FF.windowScale?.[t], 1), winH: num(b.windowRatio?.[1], .5), pattern: PATTERNS[b.pattern as string] ?? 5,
      minPier: num(FF.minPierM?.[t], 0), facePolicy: FT[t] || null,
      groundM: num(gf.heightM, 3.5), groundGlass: num(gf.glassRatio, .5), groundColor: gf.colors || null, storefront: gf.storefrontLanduse || null,
      litRatio: num(n.litRatio, .3), groundLit: num(n.groundFloorLitRatio, n.litRatio ?? .3), tempW: n.temperatureWeights || [.5, .4, .1], litByLanduse: n.landuseLitRatio || null,
      wall: b.wall || { light: ['#bbbbbb'], dark: ['#555555'] }, roof: roof.flat || { light: '#888888', dark: '#333333' }, parapetM: num(roof.parapetM, .5), pitched: roof.pitched || null, panel: roof.panel || null,
      glass: b.glass || null, mullionM: num(b.mullionM, .12), beltEvery: num(b.beltEveryFloors, 0), beltM: num(b.beltHeightM, .35), balconyEvery: num(b.balconyEveryBays, 0), balconyBright: num(b.balconyBrightness, 1.07),
      spandrelM: num(b.spandrelM, 0), ribM: num(b.ribSpacingM, 0), baysPerGroup: b.baysPerGroup || null, awning: b.awning || null, setback: b.setback || null,
      // QA1: material families, roof variants, the night emission mask and the office's crown
      mix: b.materialMix || null, roofVariants: roof.variants || null, roofVariantW: roof.variantWeights || null,
      nightEmission: num(n.emission, NaN), nightGroundEmission: num(n.groundFloorEmission, NaN), nightFloorMul: n.floorProbabilityMultiplier || null,
      nightWin: n.windowRatio || null, tiers: n.brightnessTiers || null, maxContig: num(n.maxContiguousLitBays, 0),
      articulation: b.articulation || null, dayReflection: b.dayReflection || null,
    } as BuildingType;
  });
  const eq = D.equipment || {}, lit = D.litWindows || {}, wp = D.waterproofRoof || {};
  // material slots: a family × its variants (wall, glass and roof colours paired), or without families each type's
  // own four walls; each type then draws from a weighted list of slots (one stable pick a building)
  const fams = pack.materialFamilies || null, A = pack.materialAssignment || {}, materials:Material[] = [], famIndex:Record<string, { base:number; n:number; weights:number[]; hasRoof:boolean }> = {};
  const at = <V,>(arr:readonly V[] | null | undefined, v:number):V | null => arr && arr.length ? arr[v % arr.length]! : null;
  if (fams) for (const [key, f] of Object.entries(fams)) {
    const n = Math.max(1, f.wall?.light?.length || 1), fac = f.facade || {};
    famIndex[key] = { base: materials.length, n, weights: f.variantWeights || [.5, .3, .2], hasRoof: !!f.roof };
    for (let v = 0; v < n; v++) materials.push({
      family: key, kind: f.kind || '', wall: { light: at(f.wall.light, v), dark: at(f.wall.dark || f.wall.light, v) },
      glass: f.glass ? { light: at(f.glass.light, v), dark: at(f.glass.dark || f.glass.light, v) } : null,
      roof: f.roof ? { light: at(f.roof.light, v), dark: at(f.roof.dark || f.roof.light, v) } : null,
      pattern: fac.pattern && fac.pattern !== 'type-default' ? (PATTERNS[fac.pattern] ?? -1) : -1, winW: num(fac.windowRatio?.[0], 0) * (f.kind === 'glass' ? 1 : mScale), winH: num(fac.windowRatio?.[1], 0), refl: num(fac.reflectionScale, .1),
      bayM: num(fac.bayM, 0), glassKind: f.kind === 'glass',
    } as Material);
  }
  const wallWeights = D.wallWeights || [.4, .3, .2, .1];
  for (const T of types) {
    T.mats = [];
    if (fams && T.mix) for (const m of T.mix) { const F = famIndex[m.family]; if (!F) continue; for (let v = 0; v < F.n; v++) T.mats.push([F.base + v, num(m.weight, 0) * num(F.weights[v], 0)]) }
    if (!T.mats.length) {
      const base = materials.length, cols = T.wall.light || ['#999999'], dcols = T.wall.dark || cols;
      for (let v = 0; v < 4; v++) materials.push({ family: 'type-' + T.key, kind: '', wall: { light: cols[Math.min(v, cols.length - 1)], dark: dcols[Math.min(v, dcols.length - 1)] }, glass: null, roof: null, pattern: -1, winW: 0, winH: 0, refl: T.key === 'office' ? .85 : .1, bayM: 0, glassKind: T.key === 'office' && T.pattern === 3 } as Material);
      T.mats = wallWeights.map((w, v) => [base + v, w]);
    }
    const sum = T.mats.reduce((a, m) => a + m[1], 0) || 1; for (const m of T.mats) m[1] /= sum;
    T.famFacade = String(A.facadePolicyByType?.[T.key] || '').startsWith('use-family');
  }
  // the bay actually used: the pack's bay widened until the pier between windows is at least minPierM (curtain walls keep theirs);
  // a family facade's own bay (stone offices) likewise, against the office's pier
  const pierBay = (bay:number, pattern:number, winW:number, pier:number) => pattern === 3 || pattern < 0 ? bay : Math.max(bay, pier / Math.max(.05, 1 - winW));
  for (const T of types) T.bayEff = pierBay(T.bayM, T.pattern, T.winW, T.minPier);
  const officeT = types.find(T => T.key === 'office') || types[0]!;
  for (const m of materials) m.bayEff = pierBay(m.bayM || officeT.bayM, m.pattern, m.winW || officeT.winW, officeT.minPier);
  // roof slots: one a material (its family's roof, when it has one), then each type's four variants, the waterproof
  // membrane, and each type's plain roof; the pick order (roofPriority) decides which a building gets
  const roofs = materials.map(m => m.roof);
  for (const T of types) { T.roofVarBase = roofs.length; const rv = T.roofVariants; for (let v = 0; v < 4; v++) roofs.push(rv ? { light: at(rv.light, v), dark: at(rv.dark || rv.light, v) } : null) }
  const waterSlot = roofs.length; roofs.push(wp.colors || { light: '#7D9282', dark: '#3A5047' });
  for (const T of types) { T.legacyRoofSlot = roofs.length; roofs.push(T.roof) }
  // 땅 쓰임별 밤 불빛 비율 중 첫 값(0..255): 층수가 있는 건물은 이 값을 비트 하나로만 싣는다(셰이더 u_litLand) — 지금 팩은 병원 땅 하나
  const litLand = types.flatMap(T => Object.values(T.litByLanduse || {})).map(v => Math.round(v * 255)).find(v => v > 0) ?? 0;
  return {
    materials, famIndex, roofs, waterSlot, useLook: pack.useLook === true, doors: pack.groundDoors === true, litLand, variantSalt: num(A.variantSeedSalt, 173), roofSalt: num(A.roofSeedSalt, 431),
    roofPriority: A.roofPriority || ['waterproof-subset', 'type-roof-variants', 'family-roof', 'legacy-flat'], roofPriorityByType: A.roofPriorityByType || {},
    floorsPerRow: num(D.floorsPerWindowRow, 1), lodPx: [num(D.windowBandMinPx, .65), num(D.windowCellMinPx, 1.25)],
    pack, types, byKey: Object.fromEntries(types.map((t, i) => [t.key, i])),
    rules: C.rules || [], minH: num(C.minimumHeightM, 3), missingH: num(C.missingHeightM, 9), merged: C.mergedLowrise || { maxHeightM: 15, areaGreaterThanM2: 1200 },
    equalAreaPriority: C.equalAreaPriority || [], landuseAliases: { ...LANDUSE_ALIASES, ...(C.landuseAliases || {}) },
    wallWeights, parapetT: num(D.parapetThicknessM, .18), edgeClear: num(D.roofEquipmentEdgeClearanceM, .6), glass: D.glass || { light: '#52696C', dark: '#1B2B33' },
    lit: { colors: (lit.colors || ['#FFD59A', '#FFE7BD', '#DDEAF0']).map(hexRGB), emission: num(lit.emission, .7), groundEmission: num(lit.groundFloorEmission, .9), floorMul: lit.floorProbabilityMultiplier || [.65, 1.2] },
    equip: { minZoom: num(eq.minZoom, 16), minH: num(eq.minHeightM, 12), minA: num(eq.minAreaM2, 120), penthouseArea: eq.penthouseAreaRatio || [.04, .07], penthouseH: num(eq.penthouseHeightM, 1.8), hvacCount: eq.hvacCount || [1, 3], hvacSize: eq.hvacSizeM || [1.6, 1, .9], colors: eq.colors || { light: '#A7ADA5', dark: '#4D5C59' } },
    signs: pack.signs || null,   // 간판(signs())
    hanok: pack.hanok || null,   // 조선 모드(city_hanok.mjs)
    race: pack.race || null,   // 스타크래프트 종족 건물(부품 'race' — web/modes/starcraft/race_buildings.mts)
    nation: pack.nation || null,   // 나라 모드 건물(부품 'nation' — web/modes/nations/parts.mts: 몇 채만 그 나라 건물, 나머지는 보통)
    waterproof: { maxH: num(wp.maxHeightM, 15), p: num(wp.probability, .35), colors: wp.colors || { light: '#7D9282', dark: '#3A5047' } },
    light: L.light || { ambient: .64, directional: .36, color: '#FFF1D8', maxSideDarken: .2, maxRoofBrighten: .08 }, dark: L.dark || { ambient: .72, directional: .28, color: '#BCD0D6' },
    ao: L.ao || { opacity: .1, widthM: .5 }, refSun: L.referenceSun || { azimuthDeg: 225, elevationDeg: 42 },
    modes: M, lod: { equipment: LOD.roofEquipment || [16, 16.5], windows: LOD.windows || [15, 16] },
    faces: { gap: num(FF.neighbourGapM, 3), open: num(FF.openDistanceM, 8), minFace: num(FF.minFaceWidthM, 6), slab: num(FF.slabAspect, 1.5), primaryOnlyMaxA: num(FF.primaryOnlyMaxAreaM2, 600) },
    // 심시티 x-ray (pack.xray): buildings hiding a station platform or a running train turn to glass there (city_buildings.mjs)
    xray: (() => { const X = pack.xray || {}; return { alpha: num(X.alpha, .3), edgeAlpha: num(X.edgeAlpha, .75), edgePx: num(X.edgePx, 1.5), featherPx: num(X.featherPx, 24), fadeMs: num(X.fadeMs, 200), maxTargets: Math.max(1, num(X.maxTargets, 48)), pieceM: Math.max(5, num(X.pieceM, 30)), platformMarginM: num(X.platformMarginM, 4), platformBelowM: num(X.platformBelowM, 2.5), platformAboveM: num(X.platformAboveM, 6), trainHalfWidthM: num(X.trainHalfWidthM, 3), trainBelowM: num(X.trainBelowM, 1), trainAboveM: num(X.trainAboveM, 4.5), trains: X.trains !== false, on: pack.xray !== null } })(),
    // buildings the viaduct passes through (pack.throughBuildings): the glass band around the deck's rail height, the portal width, its look
    through: { railM: num(TB.railHeightM, num(pack.viaduct?.railHeightM, 11)), below: num(TB.bandBelowM, 2), above: num(TB.bandAboveM, 4.6), glass: TB.glass || {}, frame: TB.frame || {}, inside: TB.insideLight || {}, mullEvery: Math.max(.3, num(TB.mullionEveryM, 1.5)), mull: num(TB.mullionM, .08), portalHalf: Math.max(1, num(TB.portalHalfM, 12)), near: Math.max(0, num(TB.alongsideM, 8)), skyMix: num(TB.skyMix, .4), insideMix: num(TB.insideMix, .3), nightEmission: num(TB.nightEmission, 1.7), depthOpen: TB.depthOpen !== false },
  };
}

// ── building type: the one place the estimate lives (height, footprint area, landuse class) ─────
// info = {heightM, areaM2, landuse, id, props}; returns {type, mergedLowrise}. Rules come from the pack
// (first match; the conditions inside a rule are ANDed). Replace through opts.classify when real
// per-building use data is available: classify(info, estimate) → type key or null to keep the estimate.
export function classifyBuilding(info:BuildingInfo, P:ResolvedPack):Estimate {
  const H = info.heightM, A = info.areaM2, L = info.landuse || 'unknown';
  let type = 'shop';
  for (const r of P.rules) {
    if (r.landuse && !r.landuse.includes(L)) continue;
    if (r.excludedLanduse && r.excludedLanduse.includes(L)) continue;
    if (r.minHeightM != null && H < r.minHeightM) continue;
    if (r.maxHeightM != null && H > r.maxHeightM) continue;
    if (r.minAreaM2 != null && A < r.minAreaM2) continue;
    if (r.maxAreaM2 != null && A > r.maxAreaM2) continue;
    type = r.type; break;
  }
  const m = P.merged, mergedLowrise = H <= num(m.maxHeightM, 15) && A > num(m.areaGreaterThanM2, 1200);
  return { type, mergedLowrise };
}

// ── vertex writer: 32 bytes a vertex ─────────────────────────────────────────────────────────────
//  0 xy f32×2 (tile-relative mercator) · 8 z f32 (m) · 12 normal i8×3 + kind i8 · 16 u f32 (wall: along it, m;
//  roof: its axis angle; plant/awning: base height) · 20 wall u8×4 (bays (0 = no windows), length lo/hi in 5 cm, edge seed (4 bits) | faceClass<<4 (0 all bays, 1 every other, 2 one narrow column) | corner-at-start<<6 | corner-at-end<<7)
//  · 24 building u8×4 (seed lo/hi, type|crown<<3|famFacade<<5, flags | cornerWidthShare<<4) · 28 misc u8×4 (colour pick, lit override, H lo/hi in 10 cm)
export const STRIDE = 32;
// 열차 캔버스용 깊이 도형(가리기만): 색 · 무늬 칸을 뺀 20바이트 — xy f32×2 · z f32 · 칸 u32 · 묶음 u32(씨앗 16비트 | 높이 0.1 m 13비트 | 종류 3비트).
// 같은 점은 하나로 합치고 색인은 조각(chunk)마다 0부터 센다(대개 Uint16). 삼각형 · 차례 · 값은 원래 도형 그대로(반올림 없음) — 푸는 쪽은 buildings.mts VS_DEPTH(바꾸면 둘 다)
export const DEPTH_STRIDE = 20, DEPTH_CLASS = { PLAIN: 0, EQUIP: 1, AWNING: 2, SIGN: 3, LETTERS: 4, HALL: 5 };
const DEPTH_H_MAX = 8191;   // 13비트(819.1 m) — 높이는 롤코 maxHeight · 저층 높이와 견주기만 한다
export interface DepthMesh { verts:Uint32Array<ArrayBuffer>; idx:Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>; base:number[] }   // base: 조각마다 첫 점
export function depthMesh(bytes:Uint8Array<ArrayBuffer>, idx:Uint32Array, chunks:readonly { i0:number; i1:number }[]):DepthMesh {
  const W = STRIDE / 4, D = DEPTH_STRIDE / 4, U = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4), n = U.length / W;
  let out = new Uint32Array(n * D); const local = new Uint32Array(idx.length), base:number[] = []; let used = 0, wide = false;
  let bits = 4; while (1 << bits < n * 2) bits++;
  const table = new Int32Array(1 << bits), mask = table.length - 1, slots:number[] = [], map = new Int32Array(n).fill(-1), touched:number[] = [];
  for (const c of chunks) {
    const first = used; base.push(first);
    for (let i = c.i0; i < c.i1; i++) {
      const v = idx[i]!; let to = map[v]!;
      if (to < 0) {
        const o = v * W, b = v * STRIDE, kind = bytes[b + 15]!, top = bytes[b + 31]!, H = Math.min(DEPTH_H_MAX, bytes[b + 30]! + top % (top >= 128 ? 64 : 128) * 256);
        let cls = DEPTH_CLASS.PLAIN, cell = 0;
        if (kind === KIND.EQUIP || kind === KIND.AWNING) { cls = kind === KIND.EQUIP ? DEPTH_CLASS.EQUIP : DEPTH_CLASS.AWNING; cell = U[o + 4]! }   // 밑면(a_u)의 f32 비트 그대로
        else if (kind === KIND.SIGN) { cls = bytes[b + 20]! >= 5 ? DEPTH_CLASS.LETTERS : DEPTH_CLASS.SIGN; cell = bytes[b + 29]! }
        else if (kind === KIND.HALL) { cls = DEPTH_CLASS.HALL; cell = bytes[b + 26]! | bytes[b + 27]! << 8 }
        const x = U[o]!, y = U[o + 1]!, z = U[o + 2]!, pack = (bytes[b + 24]! | bytes[b + 25]! << 8 | H << 16 | cls << 29) >>> 0;
        let h = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ Math.imul(z, 0xc2b2ae3d) ^ Math.imul(cell, 0x27d4eb2f) ^ Math.imul(pack, 0x165667b1);
        h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = (h ^ h >>> 13) & mask;
        for (;; h = h + 1 & mask) {
          const at = table[h]! - 1;
          if (at < 0) { if ((used + 1) * D > out.length) { const more = new Uint32Array(out.length * 2 + D); more.set(out); out = more } to = used++; table[h] = to + 1; slots.push(h); const q = to * D; out[q] = x; out[q + 1] = y; out[q + 2] = z; out[q + 3] = cell; out[q + 4] = pack; break }
          const q = at * D; if (out[q] === x && out[q + 1] === y && out[q + 2] === z && out[q + 3] === cell && out[q + 4] === pack) { to = at; break }
        }
        map[v] = to; touched.push(v);
      }
      local[i] = to - first;
    }
    if (used - first > 65535) wide = true;   // 0xFFFF 는 WebGL2 에서 늘 '끊기' 표시라 쓸 수 없다
    for (const h of slots) table[h] = 0; slots.length = 0;   // 합치기는 조각 안에서만
    for (const v of touched) map[v] = -1; touched.length = 0;
  }
  return { verts: out.slice(0, used * D), idx: wide ? local : Uint16Array.from(local), base };
}
export const INST_STRIDES = { skirt: 32, roof: 64, box: 40 };
// 모형 기록(스타크래프트 종족 건물): 템플릿 번호 차례로 모아 한 판 — f32 x · y(타일 메르카토르) · 바닥 z(m) · 긴 축 ux, uy · 반 길이 · 반 폭 · 높이 단위(m),
// u8 재질 · 지붕 색 · 높이(10 cm) 둘 · 건물 바이트 넷. groups: [템플릿, 첫 기록, 수]
export const MODEL_STRIDE = 40;
// cells: 타일을 MODEL_CELLS² 로 나눈 칸의 상자(빈 칸 없이), parts: 묶음마다 [칸, 첫 기록, 수] … — 묶음 안 기록은 칸 차례
export interface ModelPack { data:Uint8Array; groups:[number, number, number][]; cells:Cell[]; parts:number[][] }
const MODEL_REACH = 1.5;   // 모형이 제 칸(±1) 밖으로 나가는 몫까지 넉넉히(tests/city_cells.test.mjs 가 템플릿마다 확인한다)
function packModels(recs:number[][] | null, side:number, mpu:number, top:(t:number) => number):ModelPack | null {
  if (!recs || !recs.length) return null;
  const slot = (v:number) => Math.max(0, Math.min(MODEL_CELLS - 1, Math.floor(v / side * MODEL_CELLS))), cellAt = new Map(recs.map(r => [r, slot(r[1]!) + MODEL_CELLS * slot(r[2]!)]));
  recs.sort((a, b) => a[0]! - b[0]! || cellAt.get(a)! - cellAt.get(b)!);
  const buf = new ArrayBuffer(recs.length * MODEL_STRIDE), f = new Float32Array(buf), u8 = new Uint8Array(buf), groups:[number, number, number][] = [], cells:Cell[] = [], ids = new Map<number, number>(), parts:number[][] = [];
  recs.forEach((r, i) => { const o = i * MODEL_STRIDE; for (let k = 0; k < 8; k++) f[o / 4 + k] = r[1 + k]!; for (let k = 0; k < 8; k++) u8[o + 32 + k] = r[9 + k]!;
    if (!groups.length || groups[groups.length - 1]![0] !== r[0]) { groups.push([r[0]!, i, 0]); parts.push([]) } groups[groups.length - 1]![2]++;
    const key = cellAt.get(r)!; let id = ids.get(key); if (id === undefined) { ids.set(key, id = cells.length); cells.push({ a: 0, b: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, zmax: 0 }) }
    const reach = (Math.hypot(r[6]!, r[7]!) * MODEL_REACH + CELL_PAD_M) * mpu; growCell(cells[id]!, r[1]! - reach, r[2]! - reach, r[1]! + reach, r[2]! + reach, r[3]! + top(r[0]!) * r[8]! + CELL_PAD_M);
    const part = parts[parts.length - 1]!; if (part.length && part[part.length - 3] === id) part[part.length - 1]!++; else part.push(id, i, 1) });
  return { data: u8, groups, cells, parts };
}   // 인스턴스 하나의 바이트(조선): city_hanok.mjs skirtInst · roofInst · boxInst 가 채운다
// 작은 칸: 칸(타일 4 × 4, 약 480 m) 안의 삼각형 · 기록을 자리 차례로 모아 화면 밖을 건너뛰게 한다(buildings.mts cellRuns — 그림은 그대로).
// [a, b) = 색인 · 기록 구간, 상자는 타일 메르카토르 · 높이 m. 칸 자체를 잘게 하지 않는 까닭: 먼 칸이 땅으로 가라앉는 단위라 화면이 달라진다
export interface Cell { a:number; b:number; x0:number; y0:number; x1:number; y1:number; zmax:number }
export const CELLS = 4, MODEL_CELLS = 16;   // 칸 한 변 · (모형은) 타일 한 변을 몇으로
const CELL_MIN = 300, CELL_PAD_M = 2;   // 이보다 적은 삼각형 · 기록은 나누지 않는다 · 상자 둘레 여유
type Range4 = [number, number, number, number];
// n 개를 가운데 자리(xy: x · y 짝)의 작은 칸 차례로 늘어놓을 자리를 정한다(칸 안에서는 원래 차례). 돌려주는 것: 하나마다 칸 번호 slots · 칸마다 첫 자리 starts · 빈 칸 없는 cells(상자는 부르는 쪽이 키운다)
// 폰에서 타일마다 도는 셈이라 하나마다 배열 · 함수를 만들지 않는다
function cellOrder(n:number, min:number, base:number, step:number, box:Range4, xy:Float64Array) {
  const side = n < min ? 1 : CELLS, kx = side / ((box[2] - box[0]) || 1), ky = side / ((box[3] - box[1]) || 1), top = side - 1;
  const slots = new Uint8Array(n), counts = new Uint32Array(side * side);
  if (side > 1) for (let i = 0; i < n; i++) {
    const x = Math.floor((xy[i * 2]! - box[0]) * kx), y = Math.floor((xy[i * 2 + 1]! - box[1]) * ky);
    counts[slots[i] = (x < 0 ? 0 : x > top ? top : x) + side * (y < 0 ? 0 : y > top ? top : y)]!++;
  } else counts[0] = n;
  const starts = new Uint32Array(side * side), cells:Cell[] = [], bySlot:Cell[] = []; let q = 0;
  for (let k = 0; k < counts.length; k++) {
    const count = counts[k]!; starts[k] = q; if (!count) continue;
    const c:Cell = { a: base + q * step, b: base + (q += count) * step, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, zmax: 0 }; cells.push(c); bySlot[k] = c;
  }
  return { slots, starts, cells, bySlot };
}
function padCells(cells:Cell[], pad:number) { for (const c of cells) { c.x0 -= pad; c.y0 -= pad; c.x1 += pad; c.y1 += pad; c.zmax += CELL_PAD_M } return cells }
function growCell(c:Cell, x0:number, y0:number, x1:number, y1:number, z:number) {
  if (x0 < c.x0) c.x0 = x0; if (x1 > c.x1) c.x1 = x1; if (y0 < c.y0) c.y0 = y0; if (y1 > c.y1) c.y1 = y1; if (z > c.zmax) c.zmax = z;
}
class Writer {
  declare cap:number; declare buf:ArrayBuffer; declare f:Float32Array; declare u8:Uint8Array; declare i8:Int8Array; declare n:number; declare kind:number;
  declare nx:number; declare ny:number; declare nz:number; declare w:Quad; declare b:Quad; declare m:Quad; declare keepLow:number;   // keepLow: 높이를 모르는 큰 건물이면 64 — 이 건물의 모든 꼭짓점 a_misc.w 에 싣는다(셰이더가 저층 숨김에서 뺀다)
  constructor() { this.cap = 1 << 15; this.buf = new ArrayBuffer(this.cap * STRIDE); this.view(); this.n = 0; this.kind = 0; this.nx = 0; this.ny = 0; this.nz = 1; this.w = [0, 0, 0, 0]; this.b = [0, 0, 0, 0]; this.m = [0, 0, 0, 0]; this.keepLow = 0 }
  view() { this.f = new Float32Array(this.buf); this.u8 = new Uint8Array(this.buf); this.i8 = new Int8Array(this.buf) }
  grow() { const nb = new ArrayBuffer(this.cap * 2 * STRIDE); new Uint8Array(nb).set(this.u8); this.buf = nb; this.cap *= 2; this.view() }
  normal(nx:number, ny:number, nz:number) { this.nx = nx; this.ny = ny; this.nz = nz }
  v(x:number, y:number, z:number, u:number):number {
    if (this.n >= this.cap) this.grow();
    const i = this.n++, f = i * 8, o = i * STRIDE;
    this.f[f] = x; this.f[f + 1] = y; this.f[f + 2] = z; this.f[f + 4] = u;
    this.i8[o + 12] = Math.round(this.nx * 127); this.i8[o + 13] = Math.round(this.ny * 127); this.i8[o + 14] = Math.round(this.nz * 127); this.i8[o + 15] = this.kind;
    const u8 = this.u8; u8[o + 20] = this.w[0]; u8[o + 21] = this.w[1]; u8[o + 22] = this.w[2]; u8[o + 23] = this.w[3];
    u8[o + 24] = this.b[0]; u8[o + 25] = this.b[1]; u8[o + 26] = this.b[2]; u8[o + 27] = this.b[3];
    u8[o + 28] = this.m[0]; u8[o + 29] = this.m[1]; u8[o + 30] = this.m[2]; u8[o + 31] = this.m[3] | this.keepLow;
    return i;
  }
  bytes() { return this.u8.subarray(0, this.n * STRIDE) }
}

// 고리 여럿(바깥 · 구멍)의 짝홀 셈: 중정처럼 구멍에 든 점은 밖이다
const insideRings = (x:number, y:number, rings:readonly (readonly number[])[]) => rings.reduce((inside, ring) => inside !== pointInRing(x, y, ring), false);
// 다각형(평평한 x y 목록) 안의 점인가(경복궁 둘레처럼 원으로 못 덮는 자리를 비울 때)
function insideArea(px:number, py:number, area:readonly number[]):boolean {
  let inside = false;
  for (let i = 0, j = area.length - 2; i < area.length; j = i, i += 2) {
    const xi = area[i]!, yi = area[i + 1]!, xj = area[j]!, yj = area[j + 1]!;
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ── one tile's meshes, built in slices ───────────────────────────────────────────────────────────
// src: {z,x,y,extent,buildings:VectorTileLayer,landuse:VectorTileLayer|null}
export class TileBuilder {
  declare src:TileSource; declare P:ResolvedPack; declare opts:BuilderOptions; declare E:number; declare through:ThroughMaps | ThroughById | null;
  declare unit:number; declare mpu:number; declare mPerUnit:number; declare ox:number; declare oy:number; declare wox:number; declare woy:number;
  declare W:Writer; declare chunks:Chunk[]; declare zmax:number; declare count:number; declare fi:number; declare polys:RingPolygon[] | null; declare pi:number;
  declare landuse:LanduseArea[] | null; declare done:boolean; declare seen:Set<string>; declare items:Item[]; declare blockers:{ ring:Ring; item:number }[] | null;
  declare ei:number; declare grid:Map<number, number[]> | null; declare cell:number; declare goff:number; declare models:number[][] | null;
  declare modelTops:readonly number[] | null;   // 모형 템플릿의 꼭대기(높이 단위)
  declare marks:{ x:number; y:number; r:number; minH:number; area?:number[]; keep?:(readonly [number, number])[] }[]; declare throughHere:{ x:number; y:number; entry:ThroughEntry }[] | undefined; declare cur:{ idLo:number; idHi:number; H:number; minH:number; use:UseGroup | null; floors:number; name:string | null; nbhd:boolean }; declare warned:boolean | undefined;
  declare names:string[];   // 공공 시설 이름 간판의 이름들(이 타일 차례 — 간판 꼭짓점은 번호만, 글자는 메인 스레드가 그린다 · buildings.mts nameText)
  declare schools:Map<string, { area:number; key:number[] }>;   // 학교 이름 → 옥상 글자 간판을 달 건물(자르기 전 윤곽이 가장 넓은 것 — 같은 학교 건물은 모두 같은 이름이라 하나만 · roofSign)
  declare schoolRings:Map<string, { r:Ring; sign:boolean }[]>;   // 학교 이름 → 그 이름 건물의 자르기 전 윤곽 모두와 옥상 글자가 설 수 있는지(canSign — 운동장 바로 앞 벽 고르기 · schoolFront)
  declare fronts:Map<string, { area:number; key:number[]; i:number; l:number } | null>;   // schoolFront 결과(학교 이름마다 한 번)
  declare hasUse:boolean;   // 이 타일에 국토부 용도 칸이 붙은 건물이 하나라도 있나(있으면 간판은 상가 용도에만 — 없으면 옛 규칙: use 칸 전 타일 · OpenFreeMap)
  constructor(src:TileSource, P:ResolvedPack, opts:BuilderOptions) {
    this.src = src; this.P = P; this.opts = opts; this.E = src.extent || 4096; this.through = opts.through || null;   // through: Map osm id → [{lng, lat, railM}] (web/city/through_buildings.mjs), the buildings the viaduct passes through
    const n = 2 ** src.z, latN = Math.atan(Math.sinh(Math.PI * (1 - 2 * src.y / n))), latS = Math.atan(Math.sinh(Math.PI * (1 - 2 * (src.y + 1) / n))), lat = (latN + latS) / 2;
    this.unit = 1 / n / this.E;                        // mercator units a tile unit
    this.mpu = 1 / (EARTH * Math.cos(lat));            // mercator units a metre at this tile (as MercatorCoordinate.meterInMercatorCoordinateUnits)
    this.mPerUnit = this.unit / this.mpu;              // metres a tile unit (latitude corrected)
    this.ox = src.x / n; this.oy = src.y / n;          // the tile's origin in mercator
    this.wox = (this.ox - G[0]) * S; this.woy = (this.oy - G[1]) * S;   // and in city metres
    this.W = new Writer(); this.chunks = []; for (let i = 0; i < CHUNKS * CHUNKS; i++) this.chunks.push({ lo: [], walls: [], hi: [], inst: { skirt: [], roof: [], box: [] }, instFar: { skirt: [], roof: [], box: [] }, reach: { skirt: [], roof: [], box: [] }, reachFar: { skirt: [], roof: [], box: [] }, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, zmax: 0, n: 0 });
    this.zmax = 0; this.count = 0; this.fi = 0; this.polys = null; this.pi = 0; this.landuse = null; this.done = false; this.seen = new Set(); this.hasUse = false; this.names = []; this.schools = new Map(); this.schoolRings = new Map(); this.fronts = new Map();
    this.items = []; this.blockers = []; this.ei = 0; this.grid = null; this.modelTops = null; this.models = null;   // models: 모형 기록(부품 'race' — 스타크래프트 종족 건물, 꼭짓점 대신 템플릿 번호 · 자리)
    // 랜드마크 자리(타일 단위): 그 안에 중심이 있는 높은 조각 건물은 빼고 전용 모델(city_landmarks.mjs)이 그린다
    // (팩 landmarkHide: 그 팩에서만 빼는 자리 — 조선: 남산타워 자리에 석탑, 2026-10-11)
    this.marks = [...LANDMARKS, ...(P.pack?.landmarkHide || []).map(h => ({ lngLat: h.lngLat, hide: h }))].map(L => { const [mx, my] = landmarkMerc(L); return { x: (mx - this.ox) / this.unit, y: (my - this.oy) / this.unit, r: L.hide.radiusM / this.mPerUnit, minH: L.hide.minH, area: L.hide.area?.flatMap(([lng, lat]) => { const [ax, ay] = landmarkMerc({ lngLat: [lng, lat] }); return [(ax - this.ox) / this.unit, (ay - this.oy) / this.unit] }), keep: 'keep' in L.hide ? L.hide.keep?.map(([lng, lat]) => { const [kx, ky] = landmarkMerc({ lngLat: [lng, lat] }); return [(kx - this.ox) / this.unit, (ky - this.oy) / this.unit] as const }) : undefined } })
      .filter(m => m.x > -m.r - this.E && m.x < 2 * this.E + m.r && m.y > -m.r - this.E && m.y < 2 * this.E + m.r);   // phase 1 reads every footprint (items; blockers = raw outlines, also those in the tile's buffer), phase 2 writes the meshes
  }
  // 랜드마크 자리의 조각 건물인가: 외곽 전체의 가운데가 그 반경 안이고 높이가 minH 이상(둘레(area) 안이어도 남길 점(keep)이 든 건물은 아니다)
  landmarkPart(flat:readonly (readonly number[])[], H:number):boolean {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const a of flat) for (let i = 0; i < a.length; i += 2) { if (a[i]! < x0) x0 = a[i]!; if (a[i]! > x1) x1 = a[i]!; if (a[i + 1]! < y0) y0 = a[i + 1]!; if (a[i + 1]! > y1) y1 = a[i + 1]! }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return this.marks.some(m => H >= m.minH && (m.area ? insideArea(cx, cy, m.area) && !m.keep?.some(([kx, ky]) => kx >= x0 && kx <= x1 && ky >= y0 && ky <= y1 && insideRings(kx, ky, flat)) : Math.hypot(cx - m.x, cy - m.y) < m.r && Math.max(x1 - x0, y1 - y0) < 2.5 * m.r));
  }
  // 건물 통로 점(src.passages)이 이 외곽 안에 PASSAGE_HITS 개 넘게 들었나(가장자리만 스친 통로는 아니다)
  overPassage(outer:Ring):boolean {
    const pts = this.src.passages; if (!pts) return false;
    const [x0, y0, x1, y1] = ringBbox(outer); let hits = 0;
    for (let i = 0; i < pts.length; i += 2) { const x = pts[i]!, y = pts[i + 1]!; if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && pointInRing(x, y, outer) && ++hits >= PASSAGE_HITS) return true }
    return false;
  }
  // run until the budget (ms) is spent; true when the tile is finished. Two phases: every footprint is read first (and all
  // outlines indexed, so each wall can look for the building across from it), then the meshes are written
  step(budget:number):boolean {
    const t0 = performance.now(), bl = this.src.buildings;
    if (!this.landuse) this.landuse = this.readLanduse();
    if (!bl) { this.done = true; return true }
    while (this.fi < bl.length) {
      if (!this.polys) {
        const f = bl.feature(this.fi), p = f.properties || {};
        if (p.hide_3d === true || p.hide_3d === 'true') { this.fi++; continue }
        let rings; try { rings = f.loadGeometry() } catch { this.fi++; continue }
        const flat = rings.map(r => { const a:number[] = new Array(r.length * 2); for (let i = 0; i < r.length; i++) { a[i * 2] = r[i]!.x; a[i * 2 + 1] = r[i]!.y } return a });
        if (this.marks.length && this.landmarkPart(flat, buildingHeightM(p) || 0)) { this.fi++; continue }
        this.polys = classifyRings(flat); this.pi = 0;
        if (this.P.useLook && p.use != null && p.use !== '') this.hasUse = true;
        const id = f.id ?? 0; this.cur = { idLo: id >>> 0, idHi: Math.floor(id / 4294967296) >>> 0, H: buildingHeightM(p), minH: buildingBaseM(p), use: this.P.useLook ? useGroup(p.use, p.floors) : null, floors: Math.min(255, Math.max(0, Math.round(Number(p.floors) || 0))), name: this.P.useLook && typeof p.name === 'string' && p.name ? p.name : null, nbhd: this.P.useLook && nbhdUse(p.use) };   // (높이를 모르면 NaN — 팩의 missingH)
      }
      while (this.pi < this.polys.length) {
        const poly = this.polys[this.pi++]!;
        if (this.marks.length && this.landmarkPart([poly.outer, ...poly.holes], num(this.cur.H, 0))) continue;   // 여러 건물을 한 feature 로 묶은 타일(OFM)도 그 자리 조각만 뺀다(2026-10-11 남산 광장)
        try { this.prepare(poly) } catch (e) { this.warn(e) }
        if (performance.now() - t0 > budget) return false;
      }
      this.polys = null; this.fi++;
      if (performance.now() - t0 > budget) return false;
    }
    if (!this.grid) { this.resolveOverlaps(); this.indexEdges(); if (performance.now() - t0 > budget) return false }
    while (this.ei < this.items.length) {
      const it = this.items[this.ei++]!; if (it.drop) continue;
      try { this.building(it) } catch (e) { this.warn(e) }
      if (performance.now() - t0 > budget) return this.ei >= this.items.length ? (this.done = true) : false;
    }
    this.done = true; return true;
  }
  warn(e:unknown) { if (!this.warned) { this.warned = true; console.warn('city-build: building failed', e) } }
  readLanduse():LanduseArea[] {
    const out:LanduseArea[] = [], lu = this.src.landuse; if (!lu) return out;
    const A = this.P.landuseAliases;
    for (let i = 0; i < lu.length; i++) {
      const f = lu.feature(i), cls = A[f.properties?.class as string] || f.properties?.class as string; if (!cls) continue;
      let rings; try { rings = f.loadGeometry() } catch { continue }
      for (const poly of classifyRings(rings.map(r => { const a:number[] = []; for (const p of r) a.push(p.x, p.y); return a })))
        out.push({ cls, outer: poly.outer, holes: poly.holes, bbox: ringBbox(poly.outer), area: poly.area2 / 2 });
    }
    return out;
  }
  landuseAt(x:number, y:number):string {
    let best:LanduseArea | null = null;
    for (const l of this.landuse!) {
      const b = l.bbox; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      if (!pointInPolygon(x, y, l.outer, l.holes)) continue;
      if (!best || l.area < best.area - 1e-6 || (Math.abs(l.area - best.area) <= 1e-6 && this.priority(l.cls) < this.priority(best.cls))) best = l;
    }
    return best ? best.cls : 'unknown';
  }
  priority(cls:string):number { const i = this.P.equalAreaPriority.indexOf(cls); return i < 0 ? 99 : i }
  // the stable seed of one footprint: feature id + a point both tiles see (its lowest vertex, or where its
  // outline crosses the tile edge when it was cut), on the absolute tile grid
  seedOf(ring:Ring, clipped:boolean):number {
    const E = this.E, bx = this.src.x * E, by = this.src.y * E;
    let kx = Infinity, ky = Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      const x = ring[i]!, y = ring[i + 1]!, onEdge = x <= 0 || x >= E || y <= 0 || y >= E;
      if (clipped && !onEdge) continue;
      if (x < kx || (x === kx && y < ky)) { kx = x; ky = y }
    }
    if (kx === Infinity) { kx = ring[0]!; ky = ring[1]! }
    return mix32(this.cur.idLo, this.cur.idHi, Math.round((bx + kx) * 4), Math.round((by + ky) * 4));
  }
  // phase 1, one footprint: clipped to the tile, simplified, measured, deduplicated; its raw outline joins the neighbour index
  // (outlines wholly outside the tile, in its buffer, only as neighbours — the next tile draws them)
  prepare(poly:RingPolygon) {
    const E = this.E, P = this.P, cur = this.cur;
    let outer = poly.outer, holes = poly.holes, clipped = false; const raw = poly.outer;
    const bb = ringBbox(outer);
    const school = schoolSignName(cur.name); if (school && raw.length >= 6) this.pickSchool(school, raw, this.canSign(raw, cur.H));   // 타일 버퍼에만 있는 건물도 겨룬다(이웃 타일과 같은 건물을 고르게)
    if (bb[2] <= 0 || bb[0] >= E || bb[3] <= 0 || bb[1] >= E) { if (raw.length >= 6) this.blockers!.push({ ring: raw, item: -1 }); return }
    if (!ringInBox(outer, 0, 0, E, E)) { outer = clipRing(outer, 0, 0, E, E); clipped = true; if (outer.length < 6) return; holes = holes.filter(h => ringInBox(h, 0, 0, E, E)) }
    else outer = simplifyRing(outer, .05);
    if (outer.length < 6) return;
    if (signedArea2(outer) < 0) return;   // folded by the clip
    holes = holes.map(h => simplifyRing(h, .05)).filter(h => h.length >= 6);
    const m2 = this.mPerUnit * this.mPerUnit, A = (Math.abs(signedArea2(outer)) / 2 - holes.reduce((s, h) => s + ringArea(h), 0)) * m2;
    if (A < 4) return;
    const squeeze = P.pack?.village?.squeeze, H = squeezeHeight(Math.max(P.minH, Number.isFinite(cur.H) ? cur.H : P.missingH), squeeze);
    let minH = Math.min(squeezeHeight(cur.minH, squeeze), H - .5);
    if (P.pack?.passageLift && H >= PASSAGE_CLEAR_M + 3 && this.overPassage(outer)) minH = Math.max(minH, PASSAGE_CLEAR_M);   // 밑으로 길이 지나는 건물: 그 길이 보이게 몸통을 띄운다
    const [ix, iy] = interiorPoint(outer, holes), landuse = this.landuseAt(ix, iy);
    const seed = this.seedOf(outer, clipped);
    const key = seed + ':' + H; if (this.seen.has(key)) return; this.seen.add(key);   // the same outline twice (duplicate features)
    const item = this.items.length;
    this.items.push({ item, outer, holes, clipped, A, H, minH, landuse, seed, ix, iy, idLo: cur.idLo, idHi: cur.idHi, use: cur.use, floors: cur.floors, name: cur.name, nbhd: cur.nbhd, unknownH: isLargeUnknownHeight(cur.H, ringArea(raw) * m2), raw, rawHoles: poly.holes, fi: this.fi, ri: poly.idx });
    this.blockers!.push({ ring: raw, item });
  }
  // 학교 건물 겨루기: 넓이가 크면, 같으면 가운데 x · y 가 작은 쪽(nameSign 의 벽 고르기처럼 — 타일마다 좌표가 같은 만큼 옮겨질 뿐이라 이웃 타일도 같은 건물을 고른다)
  schoolKey(raw:Ring):{ area:number; key:number[] } { const b = ringBbox(raw); return { area: Math.round(Math.abs(signedArea2(raw))), key: [b[0] + b[2], b[1] + b[3]] } }
  // 옥상 글자가 실제로 서는 학교 건물인지: signs() 높이 범위(minHeightM~maxHeightM) 안 · SCHOOL_FRONT_MIN_AREA_M2 이상(그보다 작은 건 박공지붕(gable)으로 지어지면 signs() 까지 안 간다).
  // 운동장 바로 앞 동이 1층 강당 · 매점이면 그 벽을 고르고도 글자가 안 그려졌다(서울문화고 · 성산중 · 신관중 — 2026-12-14 학교 점검)
  canSign(raw:Ring, h:number):boolean {
    const S = this.P.signs, H = Math.max(this.P.minH, Number.isFinite(h) ? h : this.P.missingH); if (!S || H < num(S.minHeightM, 4) || H > num(S.maxHeightM, 32)) return false;
    return Math.abs(signedArea2(raw)) / 2 * this.mPerUnit * this.mPerUnit >= SCHOOL_FRONT_MIN_AREA_M2;
  }
  pickSchool(name:string, raw:Ring, sign:boolean) {
    const rings = this.schoolRings.get(name), one = { r: raw, sign }; if (rings) rings.push(one); else this.schoolRings.set(name, [one]);
    const mine = this.schoolKey(raw), best = this.schools.get(name);
    if (!best || mine.area > best.area || (mine.area === best.area && (mine.key[0]! < best.key[0]! || (mine.key[0] === best.key[0] && mine.key[1]! < best.key[1]!)))) this.schools.set(name, mine);
  }
  // phase boundary: a footprint lying inside another one (a part traced over its outline, a courtyard ring wound the wrong
  // way, a building drawn twice — the tiles carry many) shares its wall planes and, at the same height, its roof plane with
  // it, and the two fight for the pixel whenever the camera moves. The inner one is pulled in by a few centimetres, lowered
  // as much when the heights match, and dropped when it is a mere duplicate (the same height, (almost) wholly inside). Its
  // container's outline then does not count as a neighbour for its windows (faceOpen), so the pulled-in walls keep them
  resolveOverlaps() {
    const items = this.items, n = items.length, O = OVERLAP, mpu = this.mPerUnit; if (n < 2) return;
    const bb = items.map(it => ringBbox(it.outer)), order = items.map((_, i) => i).sort((a, b) => bb[a]![0] - bb[b]![0]);
    const share = (s:Item, g:Item) => {   // the share of the smaller's sample points (its interior point, points most of the way out to its vertices) inside the larger
      const r = s.outer, m = r.length / 2, k = Math.max(1, Math.ceil(m / 16)); let inn = 0, tot = 1; if (pointInPolygon(s.ix, s.iy, g.outer, g.holes)) inn++;
      for (let i = 0; i < m; i += k) { tot++; if (pointInPolygon(s.ix + (r[i * 2]! - s.ix) * .8, s.iy + (r[i * 2 + 1]! - s.iy) * .8, g.outer, g.holes)) inn++ }
      return inn / tot;
    };
    for (let oi = 0; oi < n; oi++) {
      const i = order[oi]!, A = bb[i]!;
      for (let oj = oi + 1; oj < n; oj++) {
        const j = order[oj]!, B = bb[j]!; if (B[0] >= A[2]) break;
        if (B[1] >= A[3] || B[3] <= A[1]) continue;
        const a = items[i]!, b = items[j]!; if (a.drop || b.drop) continue;
        const sa = a.A <= b.A, s = sa ? a : b, g = sa ? b : a, S = sa ? A : B, G = sa ? B : A;
        const ix = Math.min(S[2], G[2]) - Math.max(S[0], G[0]), iy = Math.min(S[3], G[3]) - Math.max(S[1], G[1]); if (ix * iy < .1 * (S[2] - S[0]) * (S[3] - S[1])) continue;   // the boxes barely meet (neighbours along a street): not an overlap
        const sh2 = share(s, g); if (sh2 < O.touchShare) continue;   // apart, or touching along an edge
        const sameH = Math.abs(s.H - g.H) < .05 && Math.abs(s.minH - g.minH) < .05;
        if (sameH && sh2 >= O.redundantShare) { s.drop = true; continue }
        if (sh2 >= O.nestedShare) { (s.containers ||= new Set()).add(g.item); s.depth = (s.depth || 0) + 1 }   // inside: its walls would lie in the other's wall planes
        if (sameH) s.lower = (s.lower || 0) + 1;   // the same roof plane, wholly or in part
      }
    }
    for (const it of items) {
      if (it.drop || !(it.depth || it.lower)) continue;
      if (it.depth && !it.clipped) { const r = insetRing(it.outer, O.insetM * it.depth / mpu); if (r && r.length >= 6 && signedArea2(r) > 0) it.outer = r }   // (a cut outline stays: its cut edges must lie on the tile edge)
      if (it.lower) { it.H = Math.max(this.P.minH * .5, it.H - O.lowerM * it.lower); it.minH = Math.min(it.minH, it.H - .5) }
    }
  }
  // a grid (8 m cells) over the tile and its buffer holding every outline edge, for the face look-ups
  indexEdges() {
    const cell = this.cell = 8 / this.mPerUnit, g = this.grid = new Map<number, number[]>(), off = this.goff = this.E;   // the offset keeps buffer coordinates (negative) positive
    for (const { ring, item } of this.blockers!) {
      const n = ring.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, ax = ring[i * 2]!, ay = ring[i * 2 + 1]!, bx = ring[j * 2]!, by = ring[j * 2 + 1]!;
        if (ax === bx && ay === by) continue;
        const x0 = Math.floor((Math.min(ax, bx) + off) / cell), x1 = Math.floor((Math.max(ax, bx) + off) / cell), y0 = Math.floor((Math.min(ay, by) + off) / cell), y1 = Math.floor((Math.max(ay, by) + off) / cell);
        for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) { const k = cx * 65536 + cy; let a = g.get(k); if (!a) g.set(k, a = []); a.push(item, ax, ay, bx, by) }
      }
    }
    this.blockers = null;
  }
  // what stands in front of a wall: rays from a few points along it, outward, up to openDistanceM — the share of them that
  // meet another building's outline within neighbourGapM (a party wall) or within openDistanceM (a close neighbour), and the
  // typical free distance (m). Only other buildings count, never the wall's own
  faceOpen(item:number, ax:number, ay:number, bx:number, by:number, nx:number, ny:number, ignore:Set<number> | null = null):FaceView {
    const F = this.P.faces, mpu = this.mPerUnit, D = F.open / mpu, gap = F.gap / mpu, len = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.min(6, Math.ceil(len * mpu / 4)));
    const g = this.grid!, cell = this.cell, off = this.goff, eps = .02 / mpu; let abut = 0, near = 0; const ds:number[] = [];
    for (let s = 0; s < k; s++) {
      const t = (s + .5) / k, px = ax + (bx - ax) * t + nx * eps, py = ay + (by - ay) * t + ny * eps, qx = px + nx * D, qy = py + ny * D;
      let best = Infinity;
      const x0 = Math.floor((Math.min(px, qx) + off) / cell), x1 = Math.floor((Math.max(px, qx) + off) / cell), y0 = Math.floor((Math.min(py, qy) + off) / cell), y1 = Math.floor((Math.max(py, qy) + off) / cell);
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) {
        const a = g.get(cx * 65536 + cy); if (!a) continue;
        for (let i = 0; i < a.length; i += 5) {
          if (a[i] === item || (ignore && ignore.has(a[i]!))) continue;   // never the wall's own outline, nor the one it stands inside
          const ex = a[i + 3]! - a[i + 1]!, ey = a[i + 4]! - a[i + 2]!, den = nx * ey - ny * ex; if (Math.abs(den) < 1e-9) continue;   // parallel to the ray
          const wx = a[i + 1]! - px, wy = a[i + 2]! - py, tt = (wx * ey - wy * ex) / den, ss = (wx * ny - wy * nx) / den;   // p + n·tt = a + e·ss
          if (tt > 0 && tt < best && ss >= 0 && ss <= 1) best = tt;
        }
      }
      if (best <= gap) abut++; if (best <= D) near++; ds.push(best);
    }
    ds.sort((p, q) => p - q);
    return { abut: abut / k, near: near / k, dist: ds[ds.length >> 1]! * mpu };
  }
  // which windows a wall gets — 'full' | 'sparse' (every other bay) | 'single' (one narrow column) | 'blank' — from the type's
  // policy (pack facadeFaces.byType), what the wall looks onto (a party wall, a close neighbour, open ground), its role (the short
  // end of a slab; the primary face = the longest open face of a small building). Glazed office families keep glass all round
  faceDensity(ctx:BuildCtx, f:FaceView, primary:boolean):string {
    const F = this.P.faces; let pol = ctx.T.facePolicy;
    if (!pol) return 'full';
    if (pol.glass !== undefined || pol.masonry) { if (this.P.materials[ctx.mat]!.glassKind) return pol.glass || 'full'; pol = pol.masonry || pol }
    if (f.abut >= .5) return pol.abutting || 'blank';
    if (f.short && pol.shortFaces && pol.shortFaces !== 'same') return pol.shortFaces;
    if (f.near >= .5) return pol.near || 'full';
    if (pol.primaryOnly && ctx.A <= F.primaryOnlyMaxA && !primary) return 'sparse';
    return pol.open || 'full';
  }
  // phase 2, one building's meshes
  building(it:Item) {
    if (this.P.hanok) return (cityPart('hanok') as BuildingPart).building(this, it, unit);   // 조선 모드: 기와집 instead of the city's buildings
    const E = this.E, P = this.P, { outer, holes, clipped, A, H, minH, landuse, seed, ix, iy } = it;
    const info:BuildingInfo = { heightM: H, areaM2: A, landuse, id: it.idLo + it.idHi * 4294967296, props: null };
    let est = classifyBuilding(info, P);
    if (this.opts.classify) { const t = this.opts.classify(info, est); if (t && P.byKey[t] != null) est = { ...est, type: t } }
    const ti = P.byKey[est.type] ?? 2, T = P.types[ti]!;
    const mat = T.mats[pick(T.mats.map(m => m[1]), unit(seed, P.variantSalt))]![0];   // the building's material slot (family and variant together)
    // per-building bytes
    const W = this.W, storefront = T.storefront ? T.storefront.includes(landuse) : false;
    const litOverride = T.litByLanduse && T.litByLanduse[landuse] != null ? Math.round(T.litByLanduse[landuse]! * 255) : 0;
    // 국토부 층수가 있으면 창 줄 수 = 층수: 셰이더에 층수를 a_misc.y 로 넘기고 a_misc.w 맨 윗 비트(128)로 알린다. 층수가 없으면 a_misc.y 는
    // 땅 쓰임별 밤 불빛 비율(병원 땅 — 팩 night.landuseLitRatio). 둘 다면 불빛 비율은 a_misc.w 의 64 비트 + 팩 값 하나(P.litLand · 셰이더 u_litLand)
    // — 높이는 14비트(1638 m 까지). 층수가 없을 때 64 비트는 「높이를 모르는 큰 건물」(keepLow — 저층 늦게 보이기에서 뺀다). 팩에 불빛 비율 값이 여럿이면 litLand 와 다른 건물은 불빛을 지키고 창 줄은 옛 규칙
    const litBit = litOverride && litOverride === P.litLand, storeys = litOverride && !litBit ? 0 : windowRows(it.floors, P.floorsPerRow);
    const Hq = Math.min(16383, Math.round(H * 10));
    const chunk = this.chunks[Math.min(CHUNKS - 1, Math.floor(ix / E * CHUNKS)) + CHUNKS * Math.min(CHUNKS - 1, Math.floor(iy / E * CHUNKS))]!;
    const ctx = { outer, holes, A, H, minH, T, ti, seed, chunk, clipped, landuse, storefront, merged: est.mergedLowrise, mat, item: it.item, ignore: it.containers || null, floors: storeys, use: it.use, name: it.name, nbhd: it.nbhd, raw: it.raw } as BuildCtx;
    const obb = outer.length <= 400 ? orientedBox(outer) : null;   // a slab (long/short ≥ slabAspect): its ends are the short faces
    ctx.slab = obb && obb.hh > 0 && obb.hw / obb.hh >= P.faces.slab ? { ux: obb.ux, uy: obb.uy } : null;
    ctx.roofSlot = this.roofSlotOf(ctx);
    // the office's crown (QA1 articulation): flat band / inset cap / stepped cap by a stable share; the set-back kinds need a safe inset
    const art = T.articulation; let crown = 0, crownInsets:Ring[] | null = null;
    if (art && !clipped && !holes.length && H >= num(art.minHeightM, 60)) {
      const r = unit(seed, 6), w = art.crownWeights || { flatBand: .5, insetCap: .3, steppedCap: .2 }; crown = r < num(w.flatBand, .5) ? 1 : r < num(w.flatBand, .5) + num(w.insetCap, .3) ? 2 : 3;
      const d = Math.min(1.2, num(art.maxInsetM, 1.2)) / this.mPerUnit;
      if (crown === 2) { const i1 = insetRing(outer, d) || insetRing(outer, d * .6); if (i1) crownInsets = [i1]; else crown = 1 }
      else if (crown === 3) { const i1 = insetRing(outer, d * .5), i2 = i1 && insetRing(i1, d * .5); if (i2) crownInsets = [i1, i2]; else crown = 1 }
    }
    // the corner accents' width as a share (0..15/15) of the pack's range: the accent budget (maxAccentFacadeAreaRatio) over the whole
    // facade — the belts' worst case first, then the real corners' widest strips against the perimeter — so a small or many-cornered tower gets narrower corners
    let cwQ = 15;
    if (art && H >= num(art.minHeightM, 60)) {
      const corner = realCorners(outer), n = outer.length / 2; let per = 0, nc = 0;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; per += Math.hypot(outer[j * 2]! - outer[i * 2]!, outer[j * 2 + 1]! - outer[i * 2 + 1]!); if (corner[i]) nc++ }
      per *= this.mPerUnit;
      const arr = (v:unknown, d:number) => { const a = (Array.isArray(v) ? v : [v]).map(x => num(x, NaN)).filter(Number.isFinite); return a.length ? a : [d] };
      const beLo = Math.min(...arr(art.beltEveryFloors, 6)), bhHi = Math.max(...arr(art.beltHeightM, .55)), cwHi = Math.max(...arr(art.cornerWidthM, .65));
      const budget = num(art.maxAccentFacadeAreaRatio, 1) - bhHi / (Math.max(1, beLo) * T.floorM), use = nc * cwHi / Math.max(per, 1);
      cwQ = Math.round(Math.max(0, Math.min(1, budget / Math.max(use, 1e-6))) * 15);
    }
    const th = this.throughLevel(it);   // the viaduct passes through it: {railM, segs: its path here} or 0 — wallsOf opens the band only on the wall pieces the path crosses, which carry the rail height
    ctx.th = th && th.segs ? { segs: th.segs, half: P.through.portalHalf, near: P.through.near / this.mPerUnit, rq: Math.max(0, Math.min(63, Math.round((th.railM - RAIL_Q.base) / RAIL_Q.step))) } : null;
    W.b = [seed & 255, (seed >>> 8) & 255, ti | (crown << 3) | (T.famFacade ? 32 : 0), (est.mergedLowrise ? FLAG.MERGED : 0) | (storefront ? FLAG.STOREFRONT : 0) | (cwQ << 4)];
    W.m = storeys ? [mat, storeys, Hq & 255, (Hq >>> 8) | 128 | (litBit ? 64 : 0)] : [mat, litOverride, Hq & 255, Hq >>> 8];
    W.keepLow = it.unknownH ? 64 : 0;
    this.count++; chunk.n++;
    if (P.race && (cityPart('race') as BuildingPart).building(this, ctx, unit)) return;   // 스타크래프트: 종족 건물(못 지으면 아래 보통 건물)
    if (P.nation && (cityPart('nation') as BuildingPart).building(this, ctx, unit)) return;   // 나라 모드: 그 나라 건물(고른 몇 채만)
    // roofs: gabled small houses, crowned office tops, or the flat roof behind its parapet
    if (this.gable(ctx)) return;
    if (P.pack.village) { this.villageHip(ctx); return }
    if (crownInsets) { const tz = art!.topZoneHeightRatio || [.06, .1], r0 = num(tz[0], .06), r1 = num(tz[1], .1); this.crown(ctx, crownInsets, Math.min(H * (r0 + (r1 - r0) * ((seed & 0xffff) % 5) / 4), num(art!.maxTopZoneHeightM, 4.5))); return }   // the top zone's height: the pack's ratio range, the same stable pick the shader makes from the 16-bit seed it sees
    if (!art && this.setback(ctx)) return;
    this.wallsOf(ctx, outer, minH, H, true); for (const h of holes) this.wallsOf(ctx, h, minH, H, false);
    this.flatRoof(ctx, outer, holes, H, true);
    this.cutWalls(ctx);
    this.plant(ctx);
    this.awning(ctx);
    this.signs(ctx);
  }
  // the viaduct passes through this footprint (this.through: osm id → [{lng, lat, railM, path}], a point inside each crossed
  // footprint): {railM: the deck's rail height there, segs: its path in tile units}, or 0 when it is not crossed. Matched by the
  // exact ring key when the list has one, else by the feature id and the point — a merged feature carries many rings — against
  // the unclipped outline, so both tiles' halves of a cut building agree
  throughLevel(it:Item):0 | { railM:number; segs:number[] | null } {
    const TH = this.through; if (!TH) return 0;
    const hit = (list:ThroughEntry[]) => { if (!list.length) return 0; let segs:number[] | null = null; for (const e of list) { const s = this.pathSegs(e); if (s) segs = segs ? segs.concat(s) : s } return { railM: num(list[0]!.railM, this.P.through.railM), segs } };   // every stretch crossing it (a station structure spans two edges): all their paths
    const byRing = (TH as ThroughMaps).byRing || null, byId = (TH as ThroughMaps).byId || (TH as ThroughById);   // {byId, byRing} from the layer, or a bare Map by id
    // 국토부 건물(피처 id 없음 — map/buildings.mts): 목록의 osm id · 고리 열쇠는 이 타일과 맞지 않으니, 이 타일 안의 통과 점 중 이 외곽 안에 든 것으로(2026-12-11 사용자 답 「자리로 맞춤」)
    if (!it.idLo && !it.idHi) { const ring = it.raw || it.outer, holes = it.raw ? it.rawHoles : it.holes; return hit((this.throughHere ??= this.throughInTile(byId, byRing)).filter(h => pointInPolygon(h.x, h.y, ring, holes)).map(h => h.entry)) }   // 중정(안쪽 고리 — 자르기 전 그대로) 안의 점은 통과가 아니다
    if (byRing && byRing.size) { const a = byRing.get(`${this.src.z}/${this.src.x}/${this.src.y}/${it.fi}/${it.ri}`); if (a) return hit(Array.isArray(a) ? a : [a]) }   // the exact ring of this tile version
    const list = byId && byId.size ? byId.get(it.idLo + it.idHi * 4294967296) : null; if (!list) return 0;
    const n = 2 ** this.src.z, E = this.E, ring = it.raw || it.outer, inside:ThroughEntry[] = [], near:ThroughEntry[] = [];
    for (const e of list) {
      const x = ((e.lng / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + e.lat * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E;
      if (pointInPolygon(x, y, ring, [])) inside.push(e);
      else { const b = ringBbox(ring), m = 2 / this.mPerUnit; if (x >= b[0] - m && x <= b[2] + m && y >= b[1] - m && y <= b[3] + m) near.push(e) }   // a centre outside its own (concave) outline: its box, 2 m wide
    }
    return hit(inside.length ? inside : near);
  }
  // 이 타일(둘레 조금 더) 안에 있는 통과 점 전부 — 타일 단위 자리와 함께(같은 점은 한 번)
  throughInTile(byId:ThroughById | null, byRing:Map<string, ThroughEntry | ThroughEntry[]> | null):{ x:number; y:number; entry:ThroughEntry }[] {
    const n = 2 ** this.src.z, E = this.E, seen = new Set<ThroughEntry>(), out:{ x:number; y:number; entry:ThroughEntry }[] = [];
    const add = (entry:ThroughEntry) => {
      if (seen.has(entry)) return; seen.add(entry);
      const x = ((entry.lng / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + entry.lat * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E;
      if (x > -E * .1 && x < E * 1.1 && y > -E * .1 && y < E * 1.1) out.push({ x, y, entry });
    };
    for (const list of byId?.values() ?? []) for (const entry of list) add(entry);
    for (const value of byRing?.values() ?? []) for (const entry of Array.isArray(value) ? value : [value]) add(entry);
    return out;
  }
  // the viaduct's path at a listed building (the entry's lng/lat points) as segments in tile units [x0, y0, x1, y1, …], or null
  pathSegs(e:ThroughEntry):number[] | null {
    const p = e.path; if (!Array.isArray(p) || p.length < 2) return null;
    const n = 2 ** this.src.z, E = this.E, out:number[] = []; let px = 0, py = 0;
    for (let i = 0; i < p.length; i++) { const x = ((+p[i]![0] / 360 + .5) * n - this.src.x) * E, y = ((.5 - Math.log(Math.tan(Math.PI / 4 + +p[i]![1] * RAD / 2)) / (2 * Math.PI)) * n - this.src.y) * E; if (i) out.push(px, py, x, y); px = x; py = y }
    return out.length ? out : null;
  }
  // an edge lying along the tile's edge: the cut where the tile clipped the outline (the neighbour tile draws the rest)
  cutEdge(ax:number, ay:number, bx:number, by:number):boolean { const E = this.E; return (ax === bx && (ax <= 0 || ax >= E)) || (ay === by && (ay <= 0 || ay >= E)) }
  // writes one ring's walls from z0 to z1; outward normals; windows fitted edge by edge. Cut edges are kept for
  // after the roof (cutWalls): they rise only to the roof surface, so they never show as a fin across it
  wallsOf(ctx:BuildCtx, ring:Ring, z0:number, z1:number, isOuter:boolean, solid = false) {
    const W = this.W, E = this.E, u = this.unit, mpu = this.mPerUnit, T = ctx.T, ch = ctx.chunk, n = ring.length / 2, corner = realCorners(ring), F = this.P.faces;
    const mat = this.P.materials[ctx.mat]!, bayM = T.famFacade && mat.bayEff ? mat.bayEff : T.bayEff;
    // the faces first: what each wall looks onto and its role, then the primary face (the longest open one; failing that the longest)
    const faces:(FaceView | undefined)[] = new Array(n); let prim = -1, primScore = -1;
    if (!solid) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = ring[i * 2]!, ay = ring[i * 2 + 1]!, bx = ring[j * 2]!, by = ring[j * 2 + 1]!, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
      if (l < 1e-6 || this.cutEdge(ax, ay, bx, by)) continue;
      const f = this.faceOpen(ctx.item, ax, ay, bx, by, dy / l, -dx / l, ctx.ignore);
      f.short = ctx.slab ? Math.abs((dx * ctx.slab.ux + dy * ctx.slab.uy) / l) < 0.7071 : false;   // across the long axis rather than along it: a slab's end
      faces[i] = f;
      const score = (f.abut >= .5 ? 0 : f.near >= .5 ? 1 : 2) * 1e4 + l * mpu; if (score > primScore) { primScore = score; prim = i }
    }
    W.kind = KIND.WALL;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = ring[i * 2]!, ay = ring[i * 2 + 1]!, bx = ring[j * 2]!, by = ring[j * 2 + 1]!, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      const len = l * mpu, nx = dy / l, ny = -dx / l;   // away from the building (MVT winding)
      const aEdge = ax <= 0 || ax >= E || ay <= 0 || ay >= E, bEdge = bx <= 0 || bx >= E || by <= 0 || by >= E;
      if (aEdge && bEdge && this.cutEdge(ax, ay, bx, by)) { if (!solid) (ctx.cuts ||= []).push(ax, ay, bx, by, z0); continue }
      const absU0 = aEdge || bEdge;
      // the windows of this face: bays by the effective bay (piers at least the pack's minimum), then the face's density —
      // none on a party wall, every other bay on a side face, one narrow column on a slab's end or a face under minFaceWidthM
      let bays = solid ? 0 : Math.max(1, Math.round(len / bayM)); if (len < bayM * .55) bays = 0;
      const dens = faces[i] ? this.faceDensity(ctx, faces[i]!, i === prim) : 'full'; let cls = 0;
      if (dens === 'blank') bays = 0;
      else if (bays > 0 && len < F.minFace) { bays = (dens !== 'sparse' || i === prim) && len >= bayM * .8 ? 1 : 0; cls = 2 }
      else if (dens === 'sparse') cls = 1; else if (dens === 'single') cls = 2;
      // the viaduct's portal (ctx.th): the band opens (KIND.HALL) where its path crosses this wall, ±portalHalf around the crossing,
      // and along any stretch of the wall running beside the path, within alongsideM of it (the platform hall of a structure the
      // deck runs along); the rest of the wall stays a wall. A split wall takes world-metre window coordinates (ABS_U), so its pieces' windows
      // run on through the cuts
      let pieces:[number, number, boolean][] | null = null;
      if (ctx.th) {
        const G = ctx.th.segs, hw = ctx.th.half / len; let lo = 2, hi = -1;   // the open interval along the wall (0..1)
        for (let s = 0; s < G.length; s += 4) { const t = segX(ax, ay, bx, by, G[s]!, G[s + 1]!, G[s + 2]!, G[s + 3]!); if (t >= 0) { lo = Math.min(lo, t - hw); hi = Math.max(hi, t + hw) } }
        if (ctx.th.near > 0) { const k = Math.max(2, Math.min(24, Math.ceil(len / 2))), ex = dx / l, ey = dy / l; for (let q = 0; q <= k; q++) { const t = q / k, r = pathNear(ax + dx * t, ay + dy * t, G); if (r.d <= ctx.th.near && Math.abs(r.ux * ex + r.uy * ey) >= .7) { lo = Math.min(lo, t - .5 / k); hi = Math.max(hi, t + .5 / k) } } }   // beside the path and roughly along it (a wall across the path is the portal's business)
        if (hi > lo) { const t0 = Math.max(0, lo), t1 = Math.min(1, hi); if (t0 <= .02 && t1 >= .98) pieces = [[0, 1, true]]; else { pieces = []; if (t0 > .02) pieces.push([0, t0, false]); pieces.push([t0, t1, true]); if (t1 < .98) pieces.push([t1, 1, false]) } }
      }
      const split = !!pieces && pieces.length > 1, absU = absU0 || !!pieces;   // (a portal wall: absolute window coordinates, and no corner accents — their bits carry the rail height)
      const flags = W.b[3], bz = W.b[2]; W.b[3] = (flags & ~(FLAG.ABS_U | FLAG.NO_AO)) | (absU ? FLAG.ABS_U | FLAG.NO_AO : 0);
      let U0 = 0; if (absU) { const ex = dx / l, ey = dy / l, wx = this.wox + ax * u * S, wy = this.woy + ay * u * S; U0 = wx * ex + wy * ey }   // a wall cut by the tile edge, or split at a portal: its window coordinate in world metres, so the pieces continue each other
      W.normal(nx, ny, 0);
      const cornerBits = (corner[i] ? 64 : 0) | (corner[j] ? 128 : 0), eseed = mix32(ctx.seed, i, 3) & 15;
      for (const [t0, t1, hall] of pieces || [[0, 1, false]]) {
        const pl = len * (t1 - t0); if (pl < .02) continue;
        const pb = split ? (bays > 0 ? Math.max(1, Math.round(pl / bayM)) : 0) : bays, lq = Math.min(65535, Math.round(pl * 20));
        W.kind = hall ? KIND.HALL : KIND.WALL;
        if (pieces) { const rq = hall ? ctx.th!.rq : 0; W.b[2] = (bz & 63) | ((rq >> 4) << 6); W.b[3] = (W.b[3] & 15) | ((rq & 15) << 4) }   // the hall piece: the rail height code; the wall pieces of a portal wall: none (no corner accents on an absU wall anyway)
        W.w = [Math.min(255, pb), lq & 255, lq >>> 8, eseed | (cls << 4) | (t0 <= 0 ? cornerBits & 64 : 0) | (t1 >= 1 ? cornerBits & 128 : 0)];   // the edge's seed (4 bits), the face class, whether each end is a real corner
        const u0 = absU ? U0 + len * t0 : 0, u1 = absU ? U0 + len * t1 : pl;
        const X0 = (ax + dx * t0) * u, Y0 = (ay + dy * t0) * u, X1 = (ax + dx * t1) * u, Y1 = (ay + dy * t1) * u;
        const a0 = W.v(X0, Y0, z0, u0), b0 = W.v(X1, Y1, z0, u1), b1 = W.v(X1, Y1, z1, u1), a1 = W.v(X0, Y0, z1, u0);
        ch.walls.push(a0, b0, b1, a0, b1, a1);
        this.extend(ch, X0, Y0, X1, Y1, z1);
      }
      W.kind = KIND.WALL; W.b[3] = flags; W.b[2] = bz;
    }
  }
  // the walls along the tile's edge, up to the roof surface, solid (inside the whole building: seen only until the neighbour tile arrives)
  cutWalls(ctx:BuildCtx) {
    const c = ctx.cuts; if (!c) return; const W = this.W, u = this.unit, ch = ctx.chunk, top = ctx.roofZ ?? ctx.H;
    W.kind = KIND.WALL; W.w = [0, 0, 0, 0]; const flags = W.b[3]; W.b[3] = flags | FLAG.NO_AO;
    for (let i = 0; i < c.length; i += 5) {
      const ax = c[i]!, ay = c[i + 1]!, bx = c[i + 2]!, by = c[i + 3]!, z0 = c[i + 4]!, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 1e-6) continue;
      W.normal(dy / l, -dx / l, 0);
      const a0 = W.v(ax * u, ay * u, z0, 0), b0 = W.v(bx * u, by * u, z0, 0), b1 = W.v(bx * u, by * u, top, 0), a1 = W.v(ax * u, ay * u, top, 0);
      ch.walls.push(a0, b0, b1, a0, b1, a1);
    }
    W.b[3] = flags; ctx.cuts = null;
  }
  // 인스턴스 기록 하나를 넣는다: 닿는 상자(타일 메르카토르 · 높이 m)는 작은 칸을 가를 때 쓴다
  addInst(ch:Chunk, kind:string, rec:ArrayBufferView, far:boolean, x0:number, y0:number, x1:number, y1:number, z:number) {
    (far ? ch.instFar : ch.inst)[kind]!.push(rec); (far ? ch.reachFar : ch.reach)[kind]!.push(x0, y0, x1, y1, z); this.extend(ch, x0, y0, x1, y1, z);
  }
  extend(ch:Chunk, x0:number, y0:number, x1:number, y1:number, z:number) {
    if (x0 < ch.x0) ch.x0 = x0; if (x0 > ch.x1) ch.x1 = x0; if (x1 < ch.x0) ch.x0 = x1; if (x1 > ch.x1) ch.x1 = x1;
    if (y0 < ch.y0) ch.y0 = y0; if (y0 > ch.y1) ch.y1 = y0; if (y1 < ch.y0) ch.y0 = y1; if (y1 > ch.y1) ch.y1 = y1;
    if (z > ch.zmax) ch.zmax = z; if (z > this.zmax) this.zmax = z;
  }
  // a horizontal polygon (outer + holes) at z, facing up; into list
  cap(list:number[], outer:Ring, holes:Ring[], z:number, kind:number, colourPick:number, axisAngle:number) { const tris = triangulate(outer, holes); if (tris.length) this.capWith(list, outer, holes, tris, z, kind, colourPick, axisAngle) }
  // the same with a triangulation given (the set-back roof reuses the plain roof's: same vertices, moved a few cm)
  capWith(list:number[], outer:Ring, holes:Ring[], tris:number[], z:number, kind:number, colourPick:number, axisAngle:number) {
    const W = this.W, u = this.unit, data = holes.length ? outer.concat(...holes) : outer, base = W.n;
    W.kind = kind; W.normal(0, 0, 1); W.w = [0, 0, 0, 0]; const m0 = W.m[0]; W.m[0] = colourPick;
    for (let i = 0; i < data.length; i += 2) W.v(data[i]! * u, data[i + 1]! * u, z, axisAngle);
    W.m[0] = m0;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t]!, b = tris[t + 1]!, c = tris[t + 2]!;
      const cz = (data[b * 2]! - data[a * 2]!) * (data[c * 2 + 1]! - data[a * 2 + 1]!) - (data[b * 2 + 1]! - data[a * 2 + 1]!) * (data[c * 2]! - data[a * 2]!);
      if (cz > 0) list.push(base + a, base + b, base + c); else list.push(base + a, base + c, base + b);
    }
  }
  // a flat band between two rings with matching vertices (the parapet's top), facing up
  strip(list:number[], a:Ring, b:Ring, z:number, kind:number, skip?:boolean[]) {
    const W = this.W, u = this.unit, n = a.length / 2; if (b.length !== a.length) return;
    W.kind = kind; W.normal(0, 0, 1); W.w = [0, 0, 0, 0]; const base = W.n;
    for (let i = 0; i < n; i++) { W.v(a[i * 2]! * u, a[i * 2 + 1]! * u, z, 0); W.v(b[i * 2]! * u, b[i * 2 + 1]! * u, z, 0) }
    for (let i = 0; i < n; i++) {
      if (skip && skip[i]) continue;
      const j = (i + 1) % n, o0 = base + i * 2, o1 = base + j * 2, i0 = o0 + 1, i1 = o1 + 1;
      const cz = (a[j * 2]! - a[i * 2]!) * (b[j * 2 + 1]! - a[i * 2 + 1]!) - (a[j * 2 + 1]! - a[i * 2 + 1]!) * (b[j * 2]! - a[i * 2]!);
      if (cz > 0) list.push(o0, o1, i1, o0, i1, i0); else list.push(o0, i1, o1, o0, i0, i1);
    }
  }
  // which roof colour slot a building gets, in the pack's order of preference for its type
  roofSlotOf(ctx:BuildCtx):number {
    const P = this.P, T = ctx.T, m = P.materials[ctx.mat]!;
    for (const step of P.roofPriorityByType[T.key] || P.roofPriority) {
      if (step === 'waterproof-subset') { if (ctx.H <= P.waterproof.maxH && unit(ctx.seed, 5) < P.waterproof.p) return P.waterSlot }
      else if (step === 'type-roof-variants') { if (T.roofVariants) return T.roofVarBase + pick(T.roofVariantW || [.25, .25, .25, .25], unit(ctx.seed, P.roofSalt)) }
      else if (step === 'family-roof') { if (m.roof) { const F = P.famIndex[m.family]!; return F.base + pick(F.weights, unit(ctx.seed, P.roofSalt)) } }
      else if (step === 'legacy-flat') return T.legacyRoofSlot;
    }
    return T.legacyRoofSlot;
  }
  // flat roof: plain at H for the far LOD; set back behind the parapet (inner faces, top) for the near one
  flatRoof(ctx:BuildCtx, outer:Ring, holes:Ring[], H:number, withParapet:boolean) {
    const P = this.P, T = ctx.T, ch = ctx.chunk, pick = ctx.roofSlot;
    const obb = outer.length <= 400 ? orientedBox(outer) : null, ang = obb ? obb.ang : 0;
    const bbx = ringBbox(outer); this.extend(ch, bbx[0] * this.unit, bbx[1] * this.unit, bbx[2] * this.unit, bbx[3] * this.unit, H);
    const tris = triangulate(outer, holes); if (!tris.length) { ctx.roofZ = H; return }
    const lo0 = ch.lo.length; this.capWith(ch.lo, outer, holes, tris, H, KIND.ROOF, pick, ang);
    const p = T.parapetM, d = P.parapetT / this.mPerUnit, inset = withParapet && !this.opts.phone && p > 0 ? insetRing(outer, d) : null;
    if (!inset) { for (let i = lo0; i < ch.lo.length; i++) ch.hi.push(ch.lo[i]!); ctx.roofZ = H; return }   // 가까이도 같은 지붕: 꼭짓점은 한 벌(먼 쪽 것)을 같이 쓰고 삼각형 번호만 한 번 더(휴대폰은 늘 이쪽 — 국토부 건물 메모리, 2026-12-11)
    const n = outer.length / 2, E = this.E, cut:boolean[] = new Array(n);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; cut[i] = this.cutEdge(outer[i * 2]!, outer[i * 2 + 1]!, outer[j * 2]!, outer[j * 2 + 1]!) }
    for (let i = 0; i < n; i++) if (cut[i] || cut[(i + n - 1) % n]) {   // a vertex on the cut: back onto the tile edge, so both tiles' roofs meet there
      const x = outer[i * 2]!, y = outer[i * 2 + 1]!; if (x <= 0 || x >= E) inset[i * 2] = x; if (y <= 0 || y >= E) inset[i * 2 + 1] = y;
    }
    const innerHoles = holes.map(h => insetRing(h, d, -1) || h);
    this.capWith(ch.hi, inset, innerHoles, tris, H - p, KIND.ROOF, pick, ang);
    ctx.roofZ = H - p; ctx.roofRing = inset; ctx.roofHoles = innerHoles;
    // the parapet's inner faces (looking onto the roof), and its top
    const W = this.W, u = this.unit; W.kind = KIND.PARAPET; W.w = [0, 0, 0, 0];
    const flags = W.b[3]; W.b[3] = flags | FLAG.NO_AO;
    const faces = (ring:Ring, skip?:boolean[]) => { const n = ring.length / 2; for (let i = 0; i < n; i++) { if (skip && skip[i]) continue; const j = (i + 1) % n, ax = ring[i * 2]!, ay = ring[i * 2 + 1]!, bx = ring[j * 2]!, by = ring[j * 2 + 1]!, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy); if (l < 1e-6) continue;
      W.normal(-dy / l, dx / l, 0);
      const a0 = W.v(ax * u, ay * u, H - p, 0), b0 = W.v(bx * u, by * u, H - p, 0), b1 = W.v(bx * u, by * u, H, 0), a1 = W.v(ax * u, ay * u, H, 0);
      ch.hi.push(a0, b1, b0, a0, a1, b1) } };
    faces(inset, cut); for (const h of innerHoles) faces(h);
    this.strip(ch.hi, outer, inset, H, KIND.PARAPET, cut); holes.forEach((h, i) => { if (innerHoles[i] !== h) this.strip(ch.hi, h, innerHoles[i]!, H, KIND.PARAPET) });
    W.b[3] = flags;
  }
  // gabled roof on small near-rectangular houses (the pack's share of them)
  gable(ctx:BuildCtx):boolean {
    const T = ctx.T, g = T.pitched; if (!g || ctx.clipped || ctx.merged || ctx.holes.length) return false;
    const [a0, a1] = g.areaM2 || [45, 180]; if (ctx.H > num(g.maxHeightM, 9) || ctx.A < a0 || ctx.A > a1) return false;
    if (unit(ctx.seed, 2) >= num(g.probability, .2)) return false;
    let r = simplifyRing(ctx.outer, .35 / this.mPerUnit); if (r.length !== 8 && !g.boxFit) return false;
    const obb = orientedBox(r); if (!obb || obb.area * this.mPerUnit * this.mPerUnit > ctx.A * (g.boxFit || 1.15)) return false;
    if (r.length !== 8) r = boxRing(obb, r);   // 팩 pitched.boxFit(레트로): 네모에 가까운 건물은 둘러싼 네모로 편다
    const len = (i:number) => Math.hypot(r[((i + 1) % 4) * 2]! - r[i * 2]!, r[((i + 1) % 4) * 2 + 1]! - r[i * 2 + 1]!);
    const longFirst = len(0) + len(2) >= len(1) + len(3), L = longFirst ? [0, 2] : [1, 3], Sh = longFirst ? [1, 3] : [0, 2];
    const H = ctx.H, village = !!this.P.pack.village, rise = village ? villageRise(H) : Math.min(num(g.riseMaxM, 2.2), H * num(g.riseHeightRatio, .2)), eave = H - rise, u = this.unit, W = this.W, ch = ctx.chunk;
    if (village && eave < ctx.minH + .5) return false;   // 바닥이 뜬 건물(밑으로 길이 지나는 건물 · 위층 부분): 처마가 바닥 아래로 내려가 벽이 뒤집힌다 → 둘레 지붕(villageHip)이 처마를 바닥 위로 맞춘다
    const pt = (i:number):[number, number] => [r[(i % 4) * 2]!, r[(i % 4) * 2 + 1]!];
    const mid = (i:number):[number, number] => { const a = pt(i), b = pt(i + 1); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    const R0 = mid(Sh[0]!), R1 = mid(Sh[1]!);   // ridge ends over the short walls
    this.wallsOf(ctx, r, ctx.minH, eave, true);
    // gables: triangles over the short walls (solid wall colour)
    W.kind = KIND.WALL; W.w = [0, 0, 0, 0]; const flags = W.b[3]; W.b[3] = flags | FLAG.NO_AO;
    for (const si of Sh) {
      const a = pt(si), b = pt(si + 1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ridge = mid(si);
      W.normal(dy / l, -dx / l, 0);
      const i0 = W.v(a[0] * u, a[1] * u, eave, 0), i1 = W.v(b[0] * u, b[1] * u, eave, 0), i2 = W.v(ridge[0] * u, ridge[1] * u, H, 0);
      ch.walls.push(i0, i1, i2);
    }
    W.b[3] = flags;
    if (village) {   // 처마를 같은 기울기로 벽 밖까지 내린다(벽과 지붕 사이에 틈이 없게)
      const half = Math.min(len(Sh[0]!), len(Sh[1]!)) / 2, out = Math.min(VILLAGE_EAVE_M / this.mPerUnit, half * .4), wide = insetRing(r, out, -1);
      this.villageSlopes(ctx, wide || r, null, L, eave - (wide ? rise * out / half : 0), wide ? rise * out / half : 0);
      if (H > 24 && unit(ctx.seed, 9) < .6) this.villageFlag(ctx, (R0[0] + R1[0]) / 2, (R0[1] + R1[1]) / 2, H - .5);
      return true;
    }
    // the two roof planes: from each long eave up to the ridge
    W.kind = KIND.PITCHED; W.m[0] = pick(g.weights || [.55, .3, .15], unit(ctx.seed, 6));
    for (const li of L) {
      const a = pt(li), b = pt(li + 1);
      // ridge end nearest a, nearest b
      const d = (p:[number, number], q:[number, number]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      const ra = d(a, R0) < d(a, R1) ? R0 : R1, rb = ra === R0 ? R1 : R0;
      const ex = b[0] - a[0], ey = b[1] - a[1], el = Math.hypot(ex, ey) || 1, inx = -ey / el, iny = ex / el;   // toward the ridge (inward)
      // normal: outward horizontal component scaled by rise, up by the horizontal run (in metres)
      const run = Math.abs((ra[0] - a[0]) * inx + (ra[1] - a[1]) * iny) * this.mPerUnit || 1;
      let nx = -inx * rise, ny = -iny * rise, nz = run; const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      W.normal(nx, ny, nz);
      const i0 = W.v(a[0] * u, a[1] * u, eave, 0), i1 = W.v(b[0] * u, b[1] * u, eave, 0), i2 = W.v(rb[0] * u, rb[1] * u, H, 0), i3 = W.v(ra[0] * u, ra[1] * u, H, 0);
      ch.walls.push(i0, i1, i2, i0, i2, i3);
    }
    W.m[0] = ctx.mat;
    const bbx = ringBbox(r); this.extend(ch, bbx[0] * u, bbx[1] * u, bbx[2] * u, bbx[3] * u, H);
    return true;
  }
  // ── 게임 마을(팩 village) ──
  // 기와 면: 처마 고리(low · foot 높이)의 변마다 용마루 쪽(high 고리, 없으면 네모의 양 끝 가운데)으로 H 까지. v_u = 처마를 따라 잰 길이(m)
  villageSlopes(ctx:BuildCtx, low:Ring, high:Ring | null, edges:number[], foot:number, drop:number) {
    const W = this.W, u = this.unit, mpu = this.mPerUnit, ch = ctx.chunk, n = low.length / 2, H = ctx.H, near = (at:number) => [(low[at * 2]! + low[((at + 1) % n) * 2]!) / 2, (low[at * 2 + 1]! + low[((at + 1) % n) * 2 + 1]!) / 2];
    W.kind = KIND.PITCHED; W.m[0] = pick(ctx.T.pitched?.weights || [.55, .3, .15], unit(ctx.seed, 6)); W.w = [Math.min(255, Math.round(drop * 20)), 0, 0, 0];
    for (const i of edges) {
      const j = (i + 1) % n, ax = low[i * 2]!, ay = low[i * 2 + 1]!, bx = low[j * 2]!, by = low[j * 2 + 1]!, ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey); if (l < 1e-6) continue;
      const ta = high ? [high[i * 2]!, high[i * 2 + 1]!] : near((i + n - 1) % n), tb = high ? [high[j * 2]!, high[j * 2 + 1]!] : near(j);
      const inx = -ey / l, iny = ex / l, run = Math.max(.05, Math.abs((ta[0]! - ax) * inx + (ta[1]! - ay) * iny) * mpu), rise = H - foot, nl = Math.hypot(run, rise);
      W.normal(-inx * rise / nl, -iny * rise / nl, run / nl);
      const along = (p:number[]) => ((p[0]! - ax) * ex + (p[1]! - ay) * ey) / l * mpu;
      const i0 = W.v(ax * u, ay * u, foot, 0), i1 = W.v(bx * u, by * u, foot, l * mpu), i2 = W.v(tb[0]! * u, tb[1]! * u, H, along(tb)), i3 = W.v(ta[0]! * u, ta[1]! * u, H, along(ta));
      ch.walls.push(i0, i1, i2, i0, i2, i3);
    }
    W.m[0] = ctx.mat;
    const box = ringBbox(low); this.extend(ch, box[0] * u, box[1] * u, box[2] * u, box[3] * u, H);
  }
  // 네모가 아닌 건물: 둘레를 도는 기와 지붕 + 가운데 옥상 마당
  villageHip(ctx:BuildCtx) {
    const { outer, holes, H, minH } = ctx, ch = ctx.chunk, E = this.E, mpu = this.mPerUnit, rise = villageRise(H), eave = Math.max(minH + .5, H - rise), n = outer.length / 2;
    this.wallsOf(ctx, outer, minH, eave, true); for (const hole of holes) this.wallsOf(ctx, hole, minH, H, false);
    let high:Ring | null = null, runM = 0;
    for (const share of holes.length ? [.25] : [1, .6, .3, .12]) { runM = Math.max(.6, rise * share); high = insetRing(outer, runM / mpu); if (high) break }
    if (!high) {   // 안으로 밀 수 없는 가느다란 모양: 벽을 끝까지 세우고 평지붕
      this.wallsOf(ctx, outer, eave, H, true, true); this.flatRoof(ctx, outer, holes, H, false); this.cutWalls(ctx); return;
    }
    const out = Math.min(VILLAGE_EAVE_M, runM * .5), wide = insetRing(outer, out / mpu, -1), low = wide || outer.slice(), drop = wide ? (H - eave) * out / runM : 0, edges:number[] = [];
    for (let i = 0; i < n; i++) {   // 타일에 잘린 변: 그 끝은 타일 가장자리에 그대로 두고(이웃 타일이 이어 그린다) 기와 면은 세우지 않는다
      const j = (i + 1) % n; if (!this.cutEdge(outer[i * 2]!, outer[i * 2 + 1]!, outer[j * 2]!, outer[j * 2 + 1]!)) edges.push(i);
      const x = outer[i * 2]!, y = outer[i * 2 + 1]!; for (const ring of [low, high]) { if (x <= 0 || x >= E) ring[i * 2] = x; if (y <= 0 || y >= E) ring[i * 2 + 1] = y }
    }
    this.villageSlopes(ctx, low, high, edges, eave - drop, drop);
    this.flatRoof(ctx, high, holes, H, false);
    ctx.roofZ = eave; this.cutWalls(ctx);
    if (ctx.clipped || holes.length || H < 18) return;
    const { x, y, d } = deepestPoint(high, holes), roomM = d * mpu, chance = unit(ctx.seed, 9);
    if (roomM > 4 && chance < .55) this.villageTank(ctx, x, y, Math.min(3.6, roomM * .5)); else if (chance < .8) this.villageFlag(ctx, x, y, H);
  }
  // 물탱크: 돌 받침 · 나무통 · 짙은 뚜껑
  villageTank(ctx:BuildCtx, x:number, y:number, halfM:number) {
    const ch = ctx.chunk, H = ctx.H, half = halfM / this.mPerUnit;
    this.box(ch, x, y, 1, 0, half * .7, half * .7, H, H + 2, KIND.EQUIP, VILLAGE_TOP.stone, ch.hi);
    this.box(ch, x, y, 1, 0, half, half, H + 2, H + 7, KIND.EQUIP, VILLAGE_TOP.wood, ch.hi);
    this.box(ch, x, y, 1, 0, half * 1.15, half * 1.15, H + 7, H + 8.6, KIND.EQUIP, VILLAGE_TOP.band, ch.hi);
  }
  // 깃발: 장대와 천
  villageFlag(ctx:BuildCtx, x:number, y:number, z:number) {
    const ch = ctx.chunk, m = 1 / this.mPerUnit;
    this.box(ch, x, y, 1, 0, .7 * m, .7 * m, z, z + 11, KIND.EQUIP, VILLAGE_TOP.band, ch.hi);
    this.box(ch, x + 3.7 * m, y, 1, 0, 3 * m, .5 * m, z + 6, z + 11, KIND.EQUIP, unit(ctx.seed, 11) < .5 ? VILLAGE_TOP.flagRed : VILLAGE_TOP.flagBlue, ch.hi);
  }
  // set-back office top: the lower body, a ledge, and the inset upper body with its own roof
  setback(ctx:BuildCtx):boolean {
    const T = ctx.T, s = T.setback; if (!s || ctx.clipped || ctx.holes.length) return false;
    if (ctx.H < num(s.minHeightM, 80) || ctx.A < num(s.minAreaM2, 600) || unit(ctx.seed, 4) >= num(s.probability, .35)) return false;
    const inset = insetRing(ctx.outer, num(s.maxInsetM, 1.5) / this.mPerUnit) || insetRing(ctx.outer, 1 / this.mPerUnit); if (!inset) return false;
    const H = ctx.H, zs = H * (1 - num(s.topHeightRatio, .15)), ch = ctx.chunk;
    this.wallsOf(ctx, ctx.outer, ctx.minH, zs, true);
    this.cap(ch.lo, ctx.outer, [inset], zs, KIND.ROOF, ctx.roofSlot, 0); this.cap(ch.hi, ctx.outer, [inset], zs, KIND.ROOF, ctx.roofSlot, 0);   // the ledge, both LODs
    this.wallsOf(ctx, inset, zs, H, true);
    this.flatRoof(ctx, inset, [], H, true);
    this.plant({ ...ctx, outer: inset, A: ringArea(inset) * this.mPerUnit * this.mPerUnit });
    return true;
  }
  // the office's crown (QA1): the top zone (topH) set back once (inset cap) or twice (stepped cap); the shader tones it
  crown(ctx:BuildCtx, insets:Ring[], topH:number) {
    const H = ctx.H, ch = ctx.chunk, zs = H - topH, steps = insets.length, rs = ctx.roofSlot;
    let ring = ctx.outer, z = ctx.minH;
    for (let i = 0; i < steps; i++) {
      const zt = zs + topH * i / steps, inner = insets[i]!;
      this.wallsOf(ctx, ring, z, zt, true);
      this.cap(ch.lo, ring, [inner], zt, KIND.ROOF, rs, 0); this.cap(ch.hi, ring, [inner], zt, KIND.ROOF, rs, 0);   // the ledge
      ring = inner; z = zt;
    }
    this.wallsOf(ctx, ring, z, H, true);
    this.flatRoof(ctx, ring, [], H, true);
    this.plant({ ...ctx, outer: ring, A: ringArea(ring) * this.mPerUnit * this.mPerUnit });
  }
  // a box standing on the roof: 4 sides + top (kind, colour pick); base z0, top z1
  box(ch:Chunk, cx:number, cy:number, ux:number, uy:number, hx:number, hy:number, z0:number, z1:number, kind:number, colourPick:number, list:number[]) {
    const W = this.W, u = this.unit, vx = -uy, vy = ux; W.kind = kind; W.w = [0, 0, 0, 0]; const m0 = W.m[0]; W.m[0] = colourPick; const flags = W.b[3]; W.b[3] = flags | FLAG.NO_AO;
    const c = (i:number, j:number):[number, number] => [(cx + ux * hx * i + vx * hy * j) * u, (cy + uy * hx * i + vy * hy * j) * u];
    const side = (p:[number, number], q:[number, number], nx:number, ny:number) => { W.normal(nx, ny, 0); const a0 = W.v(p[0], p[1], z0, z0), b0 = W.v(q[0], q[1], z0, z0), b1 = W.v(q[0], q[1], z1, z0), a1 = W.v(p[0], p[1], z1, z0); list.push(a0, b0, b1, a0, b1, a1) };
    const p00 = c(-1, -1), p10 = c(1, -1), p11 = c(1, 1), p01 = c(-1, 1);
    side(p00, p10, -vx, -vy); side(p10, p11, ux, uy); side(p11, p01, vx, vy); side(p01, p00, -ux, -uy);
    W.normal(0, 0, 1); const t0 = W.v(p00[0], p00[1], z1, z0), t1 = W.v(p10[0], p10[1], z1, z0), t2 = W.v(p11[0], p11[1], z1, z0), t3 = W.v(p01[0], p01[1], z1, z0);
    const cz = (p10[0] - p00[0]) * (p11[1] - p00[1]) - (p10[1] - p00[1]) * (p11[0] - p00[0]);
    if (cz > 0) list.push(t0, t1, t2, t0, t2, t3); else list.push(t0, t2, t1, t0, t3, t2);
    W.m[0] = m0; W.b[3] = flags;
    for (const p of [p00, p10, p11, p01]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
  }
  // roof plant: a penthouse and a few condensers where the roof is deep enough; small boxes scattered over merged low-rise
  plant(ctx:BuildCtx) {
    const P = this.P, eq = P.equip, ch = ctx.chunk, z = ctx.roofZ ?? ctx.H, mpu = this.mPerUnit, u = this.unit;
    const outer = ctx.roofRing || ctx.outer, holes = ctx.roofHoles || ctx.holes;
    if (ctx.merged) {
      if (ctx.A < 400) return;
      const bb = ringBbox(outer), step = 16 / mpu, want = Math.min(10, Math.floor(ctx.A / 350)); let placed = 0;
      const sx = unit(ctx.seed, 7) * step, sy = unit(ctx.seed, 8) * step, cands:[number, number][] = [];
      for (let x = bb[0] + sx; x < bb[2]; x += step) for (let y = bb[1] + sy; y < bb[3]; y += step) if (pointInPolygon(x, y, outer, holes) && edgeDistance(x, y, [outer, ...holes]) * mpu > 1.6) cands.push([x, y]);
      for (let i = 0; i < cands.length && placed < want; i++) { if (unit(ctx.seed, 20 + i) > .6) continue; const [x, y] = cands[i]!, a = unit(ctx.seed, 40 + i) * Math.PI; this.box(ch, x, y, Math.cos(a), Math.sin(a), .8 / mpu, .5 / mpu, z, z + .9, KIND.EQUIP, 0, ch.hi); placed++ }
      return;
    }
    if (ctx.H < eq.minH || ctx.A < eq.minA) return;
    const deep = deepestPoint(outer, holes, 8); if (!(deep.d > 0)) return;
    const clear = deep.d * mpu - P.edgeClear; if (clear < 1.2) return;
    const obb = outer.length <= 400 ? orientedBox(outer) : null, ux = obb ? obb.ux : 1, uy = obb ? obb.uy : 0;
    // penthouse: 4–7 % of the roof, 1.3:1, shrunk to the room there is
    const pa = ctx.A * (eq.penthouseArea[0] + (eq.penthouseArea[1] - eq.penthouseArea[0]) * unit(ctx.seed, 9));
    let hx = Math.sqrt(pa * 1.3) / 2, hy = hx / 1.3; const halfDiag = Math.hypot(hx, hy);
    if (halfDiag > clear) { const k = clear / halfDiag; hx *= k; hy *= k }
    if (hx < 1) return;
    this.box(ch, deep.x, deep.y, ux, uy, hx / mpu, hy / mpu, z, z + eq.penthouseH, KIND.EQUIP, 0, ch.hi);
    if (this.opts.phone) return;
    // condensers beside it
    const n = eq.hvacCount[0] + Math.floor(unit(ctx.seed, 10) * (eq.hvacCount[1] - eq.hvacCount[0] + 1)), [sx, sy, sz] = eq.hvacSize;
    for (let i = 0, placed = 0; i < 6 && placed < n; i++) {
      const ang = unit(ctx.seed, 11 + i) * Math.PI * 2, dist = (hx + sx) * .5 + 1.2 + unit(ctx.seed, 30 + i) * 2.5;
      const px = deep.x + (Math.cos(ang) * ux - Math.sin(ang) * uy) * dist / mpu, py = deep.y + (Math.cos(ang) * uy + Math.sin(ang) * ux) * dist / mpu;
      if (!pointInPolygon(px, py, outer, holes) || edgeDistance(px, py, [outer, ...holes]) * mpu < P.edgeClear + Math.hypot(sx, sy) / 2) continue;
      // keep clear of the penthouse box
      const lx = ((px - deep.x) * ux + (py - deep.y) * uy) * mpu, ly = (-(px - deep.x) * uy + (py - deep.y) * ux) * mpu;
      if (Math.abs(lx) < hx + sx / 2 + .3 && Math.abs(ly) < hy + sy / 2 + .3) continue;
      this.box(ch, px, py, ux, uy, sx / 2 / mpu, sy / 2 / mpu, z, z + sz, KIND.EQUIP, 0, ch.hi); placed++;
    }
  }
  // shop awning: a plain strip over part of the longest street-side wall
  awning(ctx:BuildCtx) {
    const T = ctx.T, a = T.awning; if (!a || this.opts.phone || !ctx.storefront || ctx.H < num(a.baseM, 3.1) + 1) return;
    if (!(a.landuse || []).includes(ctx.landuse) || unit(ctx.seed, 12) >= num(a.probability, .35)) return;
    const r = ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit; let best = -1, bl = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = r[i * 2]!, ay = r[i * 2 + 1]!, bx = r[j * 2]!, by = r[j * 2 + 1]!; if (ax <= 0 || ax >= E || ay <= 0 || ay >= E || bx <= 0 || bx >= E || by <= 0 || by >= E) continue; const l = Math.hypot(bx - ax, by - ay); if (l > bl) { bl = l; best = i } }
    if (best < 0 || bl * mpu < 4) return;
    const j = (best + 1) % n, ax = r[best * 2]!, ay = r[best * 2 + 1]!, bx = r[j * 2]!, by = r[j * 2 + 1]!, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), ex = dx / l, ey = dy / l, nx = ey, ny = -ex;
    const [f0, f1] = a.frontageRatio || [.5, .7], frac = f0 + (f1 - f0) * unit(ctx.seed, 13), span = l * frac, s0 = (l - span) / 2, depth = num(a.depthM, .8) / mpu, z0 = num(a.baseM, 3.1), z1 = z0 + num(a.heightM, .25);
    const cx = ax + ex * (s0 + span / 2) + nx * depth / 2, cy = ay + ey * (s0 + span / 2) + ny * depth / 2;
    this.box(ctx.chunk, cx, cy, ex, ey, span / 2, depth / 2, z0, z1, KIND.AWNING, pick(a.weights || [.45, .35, .2], unit(ctx.seed, 14)), ctx.chunk.hi);
  }
  // 간판 상자 하나: (cx, cy) 가운데, (ux, uy) 방향으로 길이 2hx, 그 가로로 두께 2hy(타일 단위), z0~z1 m. 긴 두 면(±v)에 글자 무늬 —
  // axis 1 가로 글줄, 2 세로 글줄(돌출 간판), 3 가로 글줄 · 글자는 공공 시설 이름(nameSign), 5 옥상 글자(roofSign — 앞뒤 면만 · 글자 밖은 셰이더가 버린다). 면마다 u = 그 면의 길이 방향 m(0..len), wall = [axis | 0, len lo/hi (5 cm), 높이 (5 cm)], misc.y = z0 (20 cm)
  signBox(ch:Chunk, cx:number, cy:number, ux:number, uy:number, hx:number, hy:number, z0:number, z1:number, slot:number, axis:number, list:number[]) {
    const W = this.W, u = this.unit, mpu = this.mPerUnit, vx = -uy, vy = ux, m0 = W.m[0], m1 = W.m[1], flags = W.b[3];
    W.kind = KIND.SIGN; W.m[0] = slot; W.m[1] = Math.min(255, Math.round(z0 / .2)); W.b[3] = flags | FLAG.NO_AO;
    const c = (i:number, j:number):[number, number] => [(cx + ux * hx * i + vx * hy * j) * u, (cy + uy * hx * i + vy * hy * j) * u], hq = Math.min(255, Math.round((z1 - z0) / .05));
    const side = (p:[number, number], q:[number, number], nx:number, ny:number, len:number, text:boolean, ax = axis) => {
      const lq = Math.min(65535, Math.round(len / .05)); W.w = [text ? ax : edge, lq & 255, lq >> 8, hq]; W.normal(nx, ny, 0);
      const a0 = W.v(p[0], p[1], z0, 0), b0 = W.v(q[0], q[1], z0, len), b1 = W.v(q[0], q[1], z1, len), a1 = W.v(p[0], p[1], z1, 0); list.push(a0, b0, b1, a0, b1, a1);
    };
    const edge = axis === 3 ? 4 : 0;   // 이름 간판(3)의 글자 없는 면은 4 — 셰이더가 공공 시설 판 색으로(그냥 0 이면 가게 간판 색 7 과 못 가른다)
    const L = 2 * hx * mpu, D = 2 * hy * mpu, p00 = c(-1, -1), p10 = c(1, -1), p11 = c(1, 1), p01 = c(-1, 1);
    // 벽에 붙은 면은 안 보여 빼요: 가로 간판(axis 1 · 3)은 +v 면, 돌출 간판(2)은 −u 끝면(at() 의 밖 방향 = −v · +u)
    // 휴대폰은 글자 면만(얇은 끝면 · 위아래 없이 — 간판 꼭짓점이 1/4~1/3 로: 국토부 건물은 OSM 보다 약 15배 많아 도시 메시가 휴대폰 한도 56 MB 를 넘었다, 2026-12-11)
    const lite = !!this.opts.phone;
    if (axis === 5) {   // 옥상 글자(roofSign): 판 없이 글자 모양만 두께 2hy 로 세운 입체 글자 — 맨 앞 · 맨 뒤 면은 흰 글자(5), 그 사이 얇은 면 여러 장은 짙은 옆면(6)
      // 면마다 바깥(−v) · 안(+v) 두 장: 뒷면 지우기로 보는 쪽 장만 그려져 그 쪽에서 글자가 바로 읽히고(돌출 간판처럼), 모두 같은 글자 자리라 겹쳐 두께가 된다
      for (let s = 0; s <= ROOF_SLICES; s++) {
        const j = -1 + 2 * s / ROOF_SLICES, a = c(-1, j), b = c(1, j);
        side(a, b, -vx, -vy, L, true, s === 0 ? 5 : 6); side(b, a, vx, vy, L, true, s === ROOF_SLICES ? 5 : 6);
      }
      W.m[0] = m0; W.m[1] = m1; W.b[3] = flags; W.w = [0, 0, 0, 0];
      for (const p of [p00, p10, p11, p01]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
      return;
    }
    side(p00, p10, -vx, -vy, L, true); if (!lite) side(p10, p11, ux, uy, D, false); if (axis === 2) side(p11, p01, vx, vy, L, true); if (axis !== 2 && !lite) side(p01, p00, -ux, -uy, D, false);
    W.w = [edge, 0, 0, hq]; const cz = (p10[0] - p00[0]) * (p11[1] - p00[1]) - (p10[1] - p00[1]) * (p11[0] - p00[0]);
    for (const [z, nz] of lite ? [] : [[z1, 1], [z0, -1]] as const) {   // 위 · 아래(눈높이에선 간판 밑면이 보인다)
      W.normal(0, 0, nz); const t0 = W.v(p00[0], p00[1], z, 0), t1 = W.v(p10[0], p10[1], z, 0), t2 = W.v(p11[0], p11[1], z, 0), t3 = W.v(p01[0], p01[1], z, 0);
      if ((cz > 0) === (nz > 0)) list.push(t0, t1, t2, t0, t2, t3); else list.push(t0, t2, t1, t0, t3, t2);
    }
    W.m[0] = m0; W.m[1] = m1; W.b[3] = flags; W.w = [0, 0, 0, 0];
    for (const p of [p00, p10, p11, p01]) this.extend(ch, p[0], p[1], p[0], p[1], z1);
  }
  // 간판(2026-10-06 덕배): 상가 건물의 긴 바깥 벽(타일 안, 최대 maxWalls 개)에 1층 위 가로 간판(가게 칸마다 색), 가장 긴 벽의 2층부터 창 간판,
  // 벽 끝에 세로 돌출 간판. 층 높이는 셰이더와 같은 식(1층 groundM, 나머지 층은 높이에 맞춰 나눔)
  signs(ctx:BuildCtx) {
    const S = this.P.signs, T = ctx.T; if (!S || ctx.H < num(S.minHeightM, 4) || ctx.H > num(S.maxHeightM, 32)) return;
    const school = schoolSignName(ctx.name); if (school) { this.roofSign(ctx, school); return }   // 학교: 가게 간판 없이 그 학교에서 가장 넓은 건물 옥상에 이름 글자 하나
    const own = publicSignName(ctx.name); if (own) { this.nameSign(ctx, own); return }   // 공공 시설: 가게 간판 대신 제 이름 간판 하나(이름은 용도 모습이 켜진 팩에서만 온다)
    if (!ctx.storefront && !(S.types || []).includes(T.key)) return;
    if (ctx.nbhd && villaName(ctx.name)) return;   // 근생(03 · 04)인데 이름이 빌라 · 원룸 · 고시원류: 근생빌라 — 간판 없음(판매 · 업무 「…하우스」는 그대로)(사용자 「빌라는 간판 안해도댜」 2026-12-13)
    if (this.hasUse && ctx.use !== 'shop') return;   // 용도 칸이 있는 타일: 국토부 용도가 상가 · 업무(shop 묶음)인 건물에만 — 빌라 · 아파트 · 단독 · 공공 · 공장 · 용도 빈 칸엔 없음
    if (unit(ctx.seed, 20) >= num(S.probability, .8)) return;
    const r = ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit, edges:[number, number][] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = r[i * 2]!, ay = r[i * 2 + 1]!, bx = r[j * 2]!, by = r[j * 2 + 1]!;
      if (ax <= 0 || ax >= E || ay <= 0 || ay >= E || bx <= 0 || bx >= E || by <= 0 || by >= E) continue;
      const l = Math.hypot(bx - ax, by - ay); if (l * mpu >= num(S.minWallM, 4)) edges.push([i, l]);
    }
    if (!edges.length) return; edges.sort((a, b) => b[1] - a[1]);
    const F = S.fascia || {}, U = S.upper || {}, B = S.blade || {}, wts = S.weights || [1], H = ctx.H;
    const { gEff, nUp, fM } = storeyRows(H, T.floorM, T.groundM, ctx.floors);
    let k = 0; const rnd = () => unit(ctx.seed, 21 + k++), col = () => pick(wts, rnd()), list = ctx.chunk.hi, ch = ctx.chunk;
    for (const [w, [i, l]] of edges.slice(0, num(S.maxWalls, 2)).entries()) {
      const j = (i + 1) % n, ax = r[i * 2]!, ay = r[i * 2 + 1]!, ex = (r[j * 2]! - ax) / l, ey = (r[j * 2 + 1]! - ay) / l, nx = ey, ny = -ex, lm = l * mpu;
      const at = (a:number, out:number):[number, number] => [ax + ex * a + nx * out, ay + ey * a + ny * out];   // 벽을 따라 a, 밖으로 out(타일 단위)
      // 1층 위 가로 간판: 가게 칸마다 하나
      let z1 = nUp ? gEff - num(F.belowM, .1) + num(F.heightM, .9) : H - .25, z0 = z1 - num(F.heightM, .9);
      if (z0 > 2.2) {
        const shops = Math.max(1, Math.min(num(F.maxShops, 3), Math.round(lm / num(F.shopM, 7)))), gap = num(F.gapM, .35) / mpu, seg = (l - gap * (shops + 1)) / shops, d = num(F.depthM, .22) / mpu;
        if (seg * mpu > 1.5) for (let s = 0; s < shops; s++) { const [cx, cy] = at(gap + seg / 2 + s * (seg + gap), d / 2); this.signBox(ch, cx, cy, ex, ey, seg / 2, d / 2, z0, z1, col(), 1, list) }
      }
      // 2층부터 창 간판(층의 아래쪽, 벽 일부)
      for (let f = 1; f <= (this.opts.phone || w ? 0 : Math.min(nUp, num(U.maxFloors, 3))); f++) {   // 가장 긴 벽에만, 휴대폰은 빼요(정점)
        if (rnd() >= num(U.probability, .55)) continue;
        z0 = gEff + (f - 1) * fM + num(U.offsetM, .15); z1 = z0 + num(U.heightM, .8); if (z1 > H - .3) break;
        const [f0, f1] = U.frontage || [.45, .85], span = l * (f0 + (f1 - f0) * rnd()), a = (l - span) * rnd() + span / 2, d = num(U.depthM, .1) / mpu, [cx, cy] = at(a, d / 2);
        this.signBox(ch, cx, cy, ex, ey, span / 2, d / 2, z0, z1, col(), 1, list);
      }
      // 세로 돌출 간판: 벽 한쪽 끝에서 길 쪽으로
      if (H >= num(B.minHeightM, 8) && rnd() < num(B.probability, .6)) {
        const [h0, h1] = B.heightM || [3, 9]; z0 = gEff + num(B.baseAboveM, .6); z1 = Math.min(H - .4, z0 + h0 + (h1 - h0) * rnd());
        if (z1 - z0 >= 2) { const a = rnd() < .5 ? num(B.insetM, .5) / mpu : l - num(B.insetM, .5) / mpu, out = num(B.outM, 1) / mpu, [cx, cy] = at(a, out / 2 + .05 / mpu); this.signBox(ch, cx, cy, nx, ny, out / 2, num(B.widthM, .3) / 2 / mpu, z0, z1, col(), 2, list) }
      }
    }
  }
  // 이름 간판(공공 시설 · 학교 옥상)을 달 벽: 가장 긴 바깥 벽, 그 가운데가 이 타일 안일 때만(아니면 null)
  ownWall(ctx:BuildCtx):{ r:Ring; n:number; i:number; l:number } | null {
    // 타일 경계에 걸친 건물은 두 타일이 같은 자리를 고르게 자르기 전 윤곽(raw — 타일 버퍼까지)에서 벽을 고르고, 간판 가운데가 든 타일만 단다.
    // 버퍼 테두리(타일 밖 5/256 — tippecanoe 기본 버퍼)에 잘려 생긴 변은 벽이 아니라 뺀다(버퍼보다 큰 건물은 두 타일이 다르게 고를 수 있다 — 드묾)
    // 가장 긴 벽이 여럿이면(직사각형의 마주 보는 두 벽) 가운데 x · y, 그다음 작은 끝점 x · y 가 작은 쪽 — 두 타일 윤곽의 시작 꼭짓점이 달라도 같은 벽을 고른다
    // (좌표는 타일마다 같은 만큼 옮겨질 뿐이라 크기 차례가 같다)
    const S = this.P.signs!, r = ctx.clipped ? ctx.raw : ctx.outer, n = r.length / 2, E = this.E, mpu = this.mPerUnit, C = E * 5 / 256 - .5; let best = -1, bl = 0, bk:number[] = [];
    const onFrame = (p:number, q:number) => (p <= -C && q <= -C) || (p >= E + C && q >= E + C);
    const before = (key:number[], than:number[]) => { for (let m = 0; m < key.length; m++) if (key[m] !== than[m]) return key[m]! < than[m]!; return false };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = r[i * 2]!, ay = r[i * 2 + 1]!, bx = r[j * 2]!, by = r[j * 2 + 1]!;
      if (onFrame(ax, bx) || onFrame(ay, by)) continue;
      const l = Math.hypot(bx - ax, by - ay); if (l * mpu < num(S.minWallM, 4) || l < bl) continue;
      const key = [ax + bx, ay + by, Math.min(ax, bx), Math.min(ay, by)];
      if (l > bl || before(key, bk)) { best = i; bl = l; bk = key }
    }
    if (best < 0) return null;
    const mx = (r[best * 2]! + r[(best + 1) % n * 2]!) / 2, my = (r[best * 2 + 1]! + r[(best + 1) % n * 2 + 1]!) / 2;
    if (mx < 0 || mx >= E || my < 0 || my >= E) return null;   // 간판 자리가 이웃 타일 안 — 그 타일이 단다
    return { r, n, i: best, l: bl };
  }
  // 공공 시설 이름 간판(2026-12-13): 가장 긴 바깥 벽(타일 안) 1층 위에 가로 간판 하나, 글자는 그 시설 이름(셰이더 axis 3 — 타일 이름 번호는 색 칸 위 비트).
  // 바탕은 간판 색 마지막 칸(기본 · 심시티 팩 짙은 남색). 이름이 타일에 31개를 넘으면 그 뒤로는 간판 없음
  nameSign(ctx:BuildCtx, name:string) {
    const S = this.P.signs!, mpu = this.mPerUnit, wall = this.ownWall(ctx); if (!wall) return;
    const { r, n } = wall;
    let k = this.names.indexOf(name); if (k < 0) { if (this.names.length >= 31) return; k = this.names.push(name) - 1 }
    const F = S.fascia || {}, H = ctx.H, { gEff, nUp } = storeyRows(H, ctx.T.floorM, ctx.T.groundM, ctx.floors);
    const z1 = nUp ? gEff - num(F.belowM, .1) + num(F.heightM, .9) : H - .25, z0 = z1 - num(F.heightM, .9); if (z0 <= 2.2) return;
    const { i, l } = wall, j = (i + 1) % n, ax = r[i * 2]!, ay = r[i * 2 + 1]!, ex = (r[j * 2]! - ax) / l, ey = (r[j * 2 + 1]! - ay) / l, nx = ey, ny = -ex;
    const mark = PUBLIC_MARK_PX[publicKind(name)]! / 32;   // 왼쪽 표시 칸(경찰 · 우편 · 119)만큼 글자 몇 자 더 길게
    const span = Math.min(l - 2 * num(F.gapM, .35) / mpu, (1.2 + .75 * ([...name].length + mark)) / mpu), d = num(F.depthM, .22) / mpu, a = l / 2;   // 글자 수만큼(한 자 약 0.75 m), 벽 가운데
    this.signBox(ctx.chunk, ax + ex * a + nx * d / 2, ay + ey * a + ny * d / 2, ex, ey, span / 2, d / 2, z0, z1, 7 | (k << 3), 3, ctx.chunk.hi);
  }
  // 학교 운동장 바로 앞 벽(2026-12-14 사용자 「방향은 맞는데 운동장 바로 앞 건물에 둬야해」): 그 이름 학교 건물(자르기 전 윤곽) 모두의 벽 가운데
  // 바깥이 운동장 쪽을 보고(바깥 법선(ey, −ex)과 벽 가운데 → 운동장 안쪽 점 방향의 내적 0.5 이상 — 60° 안) 글자가 들어갈 만큼 긴(SCHOOL_FRONT_MIN_M) 벽 중, 가운데가 운동장에 가장 가까운 것(10 m 안이면 그중 가장 긴 것).
  // 운동장 = 가장 넓은 건물의 안쪽 점이 든 학교 땅(가장 작은 것 — OFM landuse school · college · university) 안에 안쪽 점이 있는 pitch · track 중 가장 넓은 것.
  // 그 이름 건물이 하나라도 타일 밖으로 나가면 null(이웃 타일은 다른 운동장 · 건물을 봐 다른 벽을 고를 수 있다 — 두 쪽 다 가장 넓은 건물의 가장 긴 벽) · 운동장 · 마주 보는 벽이 없어도 null.
  // 학교 땅 · 운동장은 타일 경계를 넘어도 된다(건물이 모두 이 타일 안이면 이웃 타일은 그 건물에 글자를 달지 않는다 — 2026-12-14 당곡고: 학교 땅이 위 타일로 넘어가 가장 긴 남쪽 벽에 달렸던 것)
  schoolFront(name:string):{ area:number; key:number[]; i:number; l:number } | null {
    if (this.fronts.has(name)) return this.fronts.get(name)!;
    const found = this.findFront(name); this.fronts.set(name, found); return found;
  }
  findFront(name:string):{ area:number; key:number[]; i:number; l:number } | null {
    const lands = this.landuse, rings = this.schoolRings.get(name), E = this.E, big = this.schools.get(name); if (!lands || !lands.length || !rings || !big) return null;
    const inTile = (r:readonly number[]) => { for (let i = 0; i < r.length; i++) if (r[i]! < 0 || r[i]! > E) return false; return true };
    if (!rings.every(one => inTile(one.r))) return null;
    const main = rings.map(one => one.r).find(r => { const k = this.schoolKey(r); return k.area === big.area && k.key[0] === big.key[0] && k.key[1] === big.key[1] }); if (!main) return null;
    const [bx, by] = interiorPoint(main, []); let campus:LanduseArea | null = null, field:LanduseArea | null = null;
    for (const l of lands) if (SCHOOL_LAND.has(l.cls) && (!campus || l.area < campus.area) && pointInPolygon(bx, by, l.outer, l.holes)) campus = l;
    if (!campus) return null;
    for (const l of lands) {
      if (!FIELD_LAND.has(l.cls) || (field && l.area <= field.area)) continue;
      const [fx, fy] = interiorPoint(l.outer, l.holes); if (pointInPolygon(fx, fy, campus.outer, campus.holes)) field = l;
    }
    if (!field) return null;
    const [px, py] = interiorPoint(field.outer, field.holes), minL = SCHOOL_FRONT_MIN_M / this.mPerUnit;
    // 들쭉날쭉한 앞면(신묵초 — 앞 동 북쪽 면이 16 · 26 · 15 m 토막)에서 몇 m 더 가까운 짧은 토막보다 가운데 긴 토막이 낫다: 가장 가까운 벽에서 SCHOOL_FRONT_NEAR_M 안의 벽 중 가장 긴 것
    // (길이가 소수 둘째 자리까지 같으면 벽 가운데 x · y 가 작은 쪽 — 윤곽 차례와 상관없이 하나로)
    const walls:{ r:Ring; i:number; l:number; d:number; key:number[] }[] = [];
    for (const { r, sign } of rings) if (sign) for (let i = 0, n = r.length / 2; i < n; i++) {
      const j = (i + 1) % n, ax = r[i * 2]!, ay = r[i * 2 + 1]!, ex = r[j * 2]!, ey = r[j * 2 + 1]!, l = Math.hypot(ex - ax, ey - ay); if (l < minL) continue;
      const mx = (ax + ex) / 2, my = (ay + ey) / 2, tx = px - mx, ty = py - my, td = Math.hypot(tx, ty); if (!td || ((ey - ay) * tx - (ex - ax) * ty) / (l * td) < .5) continue;
      walls.push({ r, i, l, d: pointInPolygon(mx, my, field.outer, field.holes) ? 0 : edgeDistance(mx, my, [field.outer]), key: [mx, my] });
    }
    if (!walls.length) return null;
    const near = Math.min(...walls.map(w => w.d)) + SCHOOL_FRONT_NEAR_M / this.mPerUnit; let best:{ area:number; key:number[]; i:number; l:number } | null = null, bl = 0, bk:number[] = [];
    for (const w of walls) {
      if (w.d > near) continue;
      const l = Math.round(w.l * 100) / 100;
      if (l > bl || (l === bl && (w.key[0]! < bk[0]! || (w.key[0] === bk[0] && w.key[1]! < bk[1]!)))) { bl = l; bk = w.key; best = { ...this.schoolKey(w.r), i: w.i, l: w.l } }
    }
    return best;
  }
  // 학교 옥상 글자 간판(2026-12-13 사용자 예시 사진 — 옥상 난간 위에 판 없이 흰 글자만 한 줄, 받침 기둥만): 운동장 바로 앞 벽(schoolFront), 없으면 그 학교에서 가장 넓은 건물(pickSchool)의
  // 가장 긴 벽(ownWall) 바로 안쪽 옥상에 글자 상자(셰이더 axis 5 — 글자 밖은 그리지 않는다)와 가는 받침 기둥 몇 개. 글자 높이는 벽 길이의 95 % 안에 들게 2.4~4.5 m · 두께 0.3~0.6 m(2026-12-14 사용자 「학교 글씨 좀 더 크게하고 입체감 있는 글씨로」)
  roofSign(ctx:BuildCtx, name:string) {
    const mine = this.schoolKey(ctx.raw), front = this.schoolFront(name), best = front || this.schools.get(name);   // 운동장이 있으면 운동장 바로 앞 벽(schoolFront), 없으면 가장 넓은 건물의 가장 긴 벽
    if (!best || best.area !== mine.area || best.key[0] !== mine.key[0] || best.key[1] !== mine.key[1]) return;   // 같은 학교의 다른 건물(체육관 · 별관)
    const wall = front ? { r: ctx.raw, n: ctx.raw.length / 2, i: front.i, l: front.l } : this.ownWall(ctx); if (!wall) return;
    let k = this.names.indexOf(name); if (k < 0) { if (this.names.length >= 31) return; k = this.names.push(name) - 1 }
    const { r, n, i, l } = wall, mpu = this.mPerUnit, j = (i + 1) % n, ax = r[i * 2]!, ay = r[i * 2 + 1]!, ex = (r[j * 2]! - ax) / l, ey = (r[j * 2 + 1]! - ay) / l, nx = ey, ny = -ex;
    const chars = [...name].length * (1 + SCHOOL_TRACKING), wallM = l * mpu, hM = Math.min(4.5, Math.max(2.4, wallM * .95 / chars)), spanM = Math.min(wallM * .96, chars * hM + .4);   // 글자 높이 2.4~4.5 m · 글자 사이 SCHOOL_TRACKING 만큼 띄운 폭(벽에 안 들면 셰이더가 글자 폭에 맞춰 줄인다)
    const depthM = Math.min(.6, Math.max(.3, hM * .14));   // 글자 두께(옆면이 보이게 높이의 약 14 %)
    const inset = (.6 + depthM / 2) / mpu, cx = ax + ex * l / 2 - nx * inset, cy = ay + ey * l / 2 - ny * inset, z0 = ctx.H + .6, z1 = z0 + hM, ch = ctx.chunk;   // 벽 가운데에서 옥상 쪽으로 0.6 m · 옥상 위 0.6 m 받침
    this.signBox(ch, cx, cy, ex, ey, spanM / 2 / mpu, depthM / 2 / mpu, z0, z1, 7 | (k << 3), 5, ch.hi);
    const posts = Math.max(2, Math.round(spanM / 3));   // 받침 기둥: 3 m 마다(양 끝 안쪽)
    for (let p = 0; p < posts; p++) { const a = (-.5 + (p + .5) / posts) * spanM / mpu; this.box(ch, cx + ex * a, cy + ey * a, ex, ey, .05 / mpu, .05 / mpu, ctx.H - .1, z0 + .2, KIND.EQUIP, 0, ch.hi) }
  }
  // pack the result: one vertex buffer, one index buffer in chunk order [lo][walls][hi]; the instances (조선: city_hanok.mjs
  // skirtInst · roofInst · boxInst) one buffer a kind in chunk order, each chunk's far ones first: c.k[kind] = [k0, kF, k1],
  // [k0, kF) drawn from afar too, [kF, k1) near only
  result(depth = true) {   // depth: 열차 캔버스용 깊이 도형도(유리가 없는 모드만)
    const chunks:{ i0:number; iLo:number; iW:number; i1:number; k:Record<string, [number, number, number]>; cells:Cell[]; kc:Record<string, Cell[]>; x0:number; y0:number; x1:number; y1:number; zmax:number }[] = [], idx = new Uint32Array(this.chunks.reduce((n, c) => n + (c.n ? c.lo.length + c.walls.length + c.hi.length : 0), 0)), inst:Record<string, Uint8Array> = {}, at:Record<string, number> = {}; let off = 0;
    for (const [kind, stride] of Object.entries(INST_STRIDES)) {
      let n = 0; for (const c of this.chunks) n += c.instFar[kind]!.length + c.inst[kind]!.length;
      inst[kind] = new Uint8Array(n * stride); at[kind] = 0;
    }
    for (const c of this.chunks) {
      if (!c.n) continue;
      const i0 = off; const cells:Cell[] = [], pad = CELL_PAD_M * this.mpu, box:Range4 = [c.x0, c.y0, c.x1, c.y1], F = this.W.f;
      const order = (list:number[]) => {
        const n = list.length / 3, xy = new Float64Array(n * 2); for (let i = 0; i < n; i++) { const f = list[i * 3]! * 8; xy[i * 2] = F[f]!; xy[i * 2 + 1] = F[f + 1]! }
        const { slots, starts, cells: found, bySlot } = cellOrder(n, CELL_MIN, off, 3, box, xy);
        for (let i = 0; i < n; i++) {
          const slot = slots[i]!, cell = bySlot[slot]!; let o = off + starts[slot]!++ * 3;
          for (let e = 0; e < 3; e++) { const v = list[i * 3 + e]!, f = v * 8, x = F[f]!, y = F[f + 1]!; idx[o++] = v; growCell(cell, x, y, x, y, F[f + 2]!) }
        }
        off += list.length; cells.push(...padCells(found, pad));
      };
      order(c.lo); const iLo = off; order(c.walls); const iW = off; order(c.hi);
      const k:Record<string, [number, number, number]> = {}, kc:Record<string, Cell[]> = {};
      for (const [kind, stride] of Object.entries(INST_STRIDES)) {
        const buf = inst[kind]!, k0 = at[kind]!; let q = k0;
        const pack = (list:ArrayBufferView[], reach:number[]) => {
          const n = list.length, xy = new Float64Array(n * 2); for (let i = 0; i < n; i++) { xy[i * 2] = (reach[i * 5]! + reach[i * 5 + 2]!) / 2; xy[i * 2 + 1] = (reach[i * 5 + 1]! + reach[i * 5 + 3]!) / 2 }
          const { slots, starts, cells: found, bySlot } = cellOrder(n, CELL_MIN / 10, q, 1, box, xy);
          for (let i = 0; i < n; i++) { const r = list[i]!, slot = slots[i]!, o = i * 5; growCell(bySlot[slot]!, reach[o]!, reach[o + 1]!, reach[o + 2]!, reach[o + 3]!, reach[o + 4]!); buf.set(new Uint8Array(r.buffer, r.byteOffset, stride), (q + starts[slot]!++) * stride) }
          q += n; (kc[kind] ||= []).push(...padCells(found, pad));
        };
        pack(c.instFar[kind]!, c.reachFar[kind]!); const kF = q; pack(c.inst[kind]!, c.reach[kind]!);
        at[kind] = q; k[kind] = [k0, kF, q];
      }
      chunks.push({ i0, iLo, iW, i1: off, k, cells, kc, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, zmax: c.zmax });
    }
    const verts = this.W.bytes().slice();
    return { verts, idx, vBytes: verts.byteLength, depth: depth ? depthMesh(verts, idx, chunks) : null, inst, chunks, models: packModels(this.models, this.E * this.unit, this.mpu, t => this.modelTops?.[t] ?? 1), names: this.names, count: this.count, zmax: this.zmax, ox: this.ox, oy: this.oy, mpu: this.mpu, wox: this.wox, woy: this.woy, z: this.src.z, x: this.src.x, y: this.src.y };
  }
}

