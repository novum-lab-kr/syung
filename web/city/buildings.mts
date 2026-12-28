// 심시티 / 롤코 모드의 건물 — the city's buildings drawn as real meshes from the OpenFreeMap `building` tiles
// (walls, flat roofs set back behind a parapet, roof plant, gabled small houses, set-back office tops),
// with the floors, windows, shopfronts and night lights drawn procedurally in the fragment shader in
// world metres (they never stretch with zoom).
//
// Where it draws: a MapLibre custom layer ('3d') inside the map's own GL context, placed under the
// labels — so street and station names stay readable over the city — and the same meshes again,
// depth only, into the train canvas (drawDepth), so trains, rides and the coaster track are hidden
// behind the buildings exactly as the map shows them.
//
// Meshes are built per canonical z14 tile (the source's maximum; higher zooms overzoom it), in
// 4×4 sub-chunks for frustum culling, cached across pans and zooms, built in time slices, and each
// tile grows in over 0.4 s when it arrives. Every look value (materials, roofs, windows, night) comes
// from the style pack (web/modes/basic/city.mts, opts.stylePack): nothing Seoul-specific is coded
// here. The building type is estimated by one replaceable function, classifyBuilding (height, area,
// landuse); pass opts.classify to override it when real use data arrives.
//
//   const city=new CityBuildings({phone});  map.addLayer(city,'station-names');
//   city.set({on:true,tone:'simcity'|'coaster',theme:'light'|'dark',maxHeight:150});   // tone: 팩의 modes 항목(모드 설정 city.tone)
//   city.drawDepth(trainGl,matrix) → true when walls were drawn (trains then depth-test against them)

import { cityPart } from './parts.mts';
import { MODEL_STRIDE } from './mesh.mts';   // 조선 한옥 템플릿은 부품 'hanok'(web/modes/joseon/hanok.mts 가 등록 — 모드 코드 받기에 들어 있다)
import { withMonumentHides } from './monuments_data.mts';
import { MONUMENT_KEEP } from './monuments_keep_data.mts';
import { passagePoints } from '../map/real_roads.mts';   // 길이 밑으로 지나는 건물(낙원상가) 띄우기 — 바탕 · 건물 타일에서 통로 점
import { smoothstep, cityMinZoom, cityGrow, cityFarLimit } from './zoom_gate.mts';   // 보이는 줌 · 자라기 · 폰의 먼 곳: 문화유산 모델과 같은 셈
import { TileBuilder, resolvePack, classifyBuilding, STRIDE, DEPTH_STRIDE, INST_STRIDES, LOD_HI, GROW_MS, RAIL_Q, EARTH, RAD, S, num, hexRGB, POSTS } from './mesh.mts';
import { SEOUL_CITY_STYLE } from '../modes/basic/city.mts';
import { sunPosition } from '../lib/sun.mts';
import { wirePaper } from '../lib/paper_grain.mts';
import { WATERCOLOR_GLSL, watercolorShader } from './watercolor_skin.mts';   // 수채화 모드의 번짐 · 펜 선(팩 watercolor)
import { VILLAGE_GLSL, villageShader } from './village_skin.mts';   // 레트로 게임 마을 무늬(팩 village)
import { publicKind, PUBLIC_MARK_PX, SCHOOL_SIGN_ZOOM, SCHOOL_TRACKING, schoolSignName } from '../map/building_use.mts';   // 공공 시설 이름 간판 종류(경찰 · 우체국 · 소방) — 색 · 왼쪽 표시 칸
import { buildSignAtlas, drawNameCell, NAME_ATLAS, NAME_KIND, NameSlots, PUBLIC_LOOK, SIGN_ATLAS } from './sign_text.mts';   // 간판 글자: 업종 이름을 쓴 글자 묶음 그림(한국 상가 간판처럼)
import type { Map as MapLibreMap, Tile, CustomRenderMethodInput } from 'maplibre-gl';
import type { Cell, MeshPack, ResolvedPack, BuilderOptions, TileSource } from './mesh.mts';
import THROUGH_LIST from './through_buildings.mjs';   // the buildings the simcity viaduct passes through (a glass hall at the deck's level)
export { TileBuilder, classifyBuilding };

// ── 타입(이 파일이 만들고 읽는 칸 그대로 — 실행 코드 없음) ─────────────────────────────────────────
type Theme = 'light' | 'dark';
type Range2 = [number, number];
type ColorPick = { light?:string | null; dark?:string | null; [k:string]:unknown } | null | undefined;
type Uniform = 'u_ao' | 'u_art' | 'u_artBelt' | 'u_artDim' | 'u_artDL' | 'u_artTop' | 'u_awning' | 'u_base' | 'u_bay' | 'u_debug' | 'u_detail' | 'u_door' | 'u_litLand' | 'u_equip' | 'u_giwa' | 'u_ground'
  | 'u_grow' | 'u_hk' | 'u_hk2' | 'u_hkE' | 'u_hkG' | 'u_hkP' | 'u_lightCol' | 'u_lit' | 'u_litMean' | 'u_lodPx' | 'u_matrix' | 'u_maxH' | 'u_low' | 'u_mbay' | 'u_mfac' | 'u_mglass' | 'u_mpu'
  | 'u_mwall' | 'u_name' | 'u_nameText' | 'u_pub' | 'u_nightF' | 'u_nightK' | 'u_nightUp' | 'u_pitched' | 'u_post' | 'u_rd' | 'u_refl' | 'u_reflB' | 'u_reflD' | 'u_reflH' | 'u_rf' | 'u_roofPal' | 'u_S' | 'u_shade'
  | 'u_sign' | 'u_signHW' | 'u_signInk' | 'u_signNight' | 'u_signOn' | 'u_signText' | 'u_signVL' | 'u_sk' | 'u_sky' | 'u_sun' | 'u_tA' | 'u_tB' | 'u_tC' | 'u_tD' | 'u_tE' | 'u_tF'
  | 'u_tG' | 'u_thBand' | 'u_thFrame' | 'u_thGlass' | 'u_thInside' | 'u_thMix' | 'u_through' | 'u_wo' | 'u_xa' | 'u_xd' | 'u_xm' | 'u_xn' | 'u_xr' | 'u_xv' | 'u_ztop';
type Uniforms = Record<Uniform, WebGLUniformLocation | null>;   // (compile 의 Proxy 가 처음 읽을 때 위치를 찾아 둔다)
interface Prog { p:WebGLProgram; u:Uniforms }
type InstKind = 'skirt' | 'roof' | 'box';
// 조선 인스턴스 템플릿(hanok.mjs skirtTemplate · roofTemplate · boxTemplate): 점 · 색인 · [첫 색인, 개수] 범위들
interface InstShape { verts:Float32Array; idx:Uint16Array; far:Range2; near:Range2; nearPhone?:Range2; detail?:Range2 }
interface SkirtShape { verts:Float32Array; idx:Uint16Array; lo:Range2; grid:Range2; edge:Range2 }
interface HanokPart { skirtTemplate(rows:number[]):SkirtShape; roofTemplate():InstShape; boxTemplate():InstShape }
// 스타크래프트 모형 템플릿(race_buildings.mts raceTemplates): 꼭짓점 8 float · 색인, 템플릿마다 [첫 색인, 개수] · 꼭대기 높이
interface RaceShape { key:string; verts:Float32Array | number[]; idx:Uint32Array | number[]; ranges:(Range2 | undefined)[]; tops:number[] }
interface RacePart { templates(R:unknown):RaceShape }
interface GlTemplate { key:string; vbo:WebGLBuffer; ibo:WebGLBuffer; far:Range2; near:Range2; nearPhone:Range2; detail:Range2 }
interface ModelTemplate { key:string; vbo:WebGLBuffer; ibo:WebGLBuffer; ranges:(Range2 | undefined)[]; tops:number[]; box:Range2; bytes:number }
interface InstProgs { color?:Prog; depth?:Prog }
interface GlCtx { color:Prog; village?:Prog; hanok?:Prog; watercolor?:Map<object, Prog>; depth:Prog; depthSlim?:Prog; inst:Partial<Record<InstKind, InstProgs>>; tpl:Partial<Record<InstKind, GlTemplate>>; model?:ModelTemplate; modelColor?:Partial<Record<string, Prog>>; modelDepth?:Prog }   // modelColor: 면 무늬(팩 race.skin)마다 하나
// 지은 타일(TileBuilder.result · Worker 가 돌려준 것) — 휴대폰은 두 캔버스에 다 올린 뒤 바이트를 놓는다(null · models 는 크기만)
type Built = ReturnType<TileBuilder['result']>;
type BuiltChunk = Built['chunks'][number];
type BoxLike = Pick<Cell, 'x0' | 'y0' | 'x1' | 'y1' | 'zmax'>;
const GLASS_PULL = 1 << 20;   // 롤코 → 심시티: 지도 캔버스에서 색 도형을 되읽는 한 토막(바이트)
const CELL_JOIN = 2000;   // 안 보이는 삼각형이 이만큼까지면 끊지 않고 이어 그린다(그리기 호출 하나가 이만큼보다 비싸다)
const INST_JOIN = 12000;   // 조선 조각(인스턴스)은 호출마다 속성 여섯 안팎을 다시 걸어 더 비싸다 — 2000 이면 가만히 둘 때 CPU 가 기준보다 늘었다(2026-12-24 짝 재기)
// 모형 묶음의 [칸, 첫 기록, 수] … 에서 보이는 칸의 기록 구간들
function seenRuns(part:readonly number[], seen:readonly boolean[], join:number):Range2[] {
  const out:Range2[] = [];
  for (let k = 0; k < part.length; k += 3) {
    if (!seen[part[k]!]) continue; const a = part[k + 1]!, b = a + part[k + 2]!, last = out[out.length - 1];
    if (last && a - last[1] <= join) last[1] = b; else out.push([a, b]);
  }
  return out;
}
interface TileMesh extends Omit<Built, 'verts' | 'idx' | 'depth' | 'inst' | 'models'> {
  verts:Built['verts'] | null; idx:Built['idx'] | null; depth:Built['depth'] | null; inst:Built['inst'] | null;   // depth: 열차 캔버스에 다 올리면 놓는다
  models:NonNullable<Built['models']> | { groups:[number, number, number][]; data:{ byteLength:number } } | null;
}
interface GpuInst { vao:WebGLVertexArrayObject; vbo:WebGLBuffer; tpl:GlTemplate }
interface GpuModels { vao:WebGLVertexArrayObject; vbo:WebGLBuffer; tpl:ModelTemplate; groups:[number, number, number][]; cells:Cell[]; parts:number[][] }
interface GpuMesh { vbo:WebGLBuffer; ibo:WebGLBuffer; vOff:number; iOff:number; done:boolean }
interface MeshBytes { verts:ArrayBufferView; idx:Uint16Array | Uint32Array }
// 지도 캔버스 · 유리(x-ray)가 있는 모드의 열차 캔버스: 색 도형(vaos 하나). 유리가 없는 모드(롤코)의 열차 캔버스: 깊이 도형(depth — 조각마다 vao 하나 · wide: 색인이 Uint32).
// full: 롤코에서 심시티로 넘어와 깊이 도형을 색 도형으로 바꿔 끼우는 중
interface GpuFull extends GpuMesh { vao:WebGLVertexArrayObject; vSize:number; iSize:number; pull?:GlassPull | null }
interface GlassPull { buf:WebGLBuffer; sync:WebGLSync; index:boolean; at:number; n:number }   // 지도 캔버스에서 되읽는 중인 한 토막
interface GpuTile extends GpuMesh { vaos:WebGLVertexArrayObject[]; wide:boolean; depth:boolean; full?:GpuFull | null; inst:Partial<Record<InstKind, GpuInst>>; models?:GpuModels }

interface TileEntry {
  key:string; z:number; x:number; y:number; state:'queued' | 'building' | 'ready'; tile:Tile | null; btile:Tile | null; builder:TileBuilder | null; mesh:TileMesh | null;
  gpu:Map<WebGL2RenderingContext, GpuTile>; readyAt:number; used:number; prio:number; bytes?:number; t0?:number;
}
type BuildWorker = Worker & { busy:TileEntry | null };

// 휴대폰 메모리 안전망(2026-12-15): 화면 안 타일만으로 maxBytes 를 넘으면 화면 중심에서 먼 타일(prio 큰 것)부터 버린다.
// 가장 가까운 한 장은 남긴다(화면이 통째로 비지 않게). 다 지은 타일만 — 짓는 중인 것은 크기를 모른다. 버릴 것을 돌려준다
interface BudgetTile { bytes?:number; prio:number; state:string }
export function farFirstDrops<T extends BudgetTile>(inView:readonly T[], maxBytes:number):T[] {
  let bytes = 0; for (const e of inView) bytes += e.bytes || 0;
  if (bytes <= maxBytes) return [];
  const ready = inView.filter(e => e.state === 'ready').sort((a, b) => b.prio - a.prio), drops:T[] = [];
  for (const e of ready.slice(0, -1)) { if (bytes <= maxBytes) break; drops.push(e); bytes -= e.bytes || 0 }
  return drops;
}
// 버린 타일(over: 열쇠 → 버릴 때 크기)을 다시 짓는 때: 화면 안 타일이 다 지어져 크기를 알고(inViewBytes — 모르면 null),
// 가까운 것부터 그 크기를 더해도 maxBytes 안일 때만. 같은 자료는 같은 크기로 지어지니 다시 지어도 곧바로 다시 버려지지 않는다. 다시 지을 열쇠를 돌려준다
export function readmitHeld(held:readonly { key:string; prio:number }[], over:ReadonlyMap<string, number>, inViewBytes:number | null, maxBytes:number):string[] {
  if (inViewBytes == null) return [];
  let used = inViewBytes; const keys:string[] = [];
  for (const h of [...held].sort((a, b) => a.prio - b.prio)) {
    const size = over.get(h.key) ?? 0;
    if (used + size > maxBytes) break;
    used += size; keys.push(h.key);
  }
  return keys;
}
type WorkerReply = { type:'done'; key:string; mesh:Built } | { type:'fail'; key:string; error:string };   // (worker.mts 가 보낸다)
// 심시티 x-ray 대상(본체가 매 프레임): 메르카토르 선분 · 밑 · 위 높이 · 반폭, m = 1 m
interface XrayTarget { id:string | number; ax:number; ay:number; bx:number; by:number; z0:number; z1:number; w:number; m:number }
interface Xray { R:Float32Array; D:Float32Array; n:number; U:number[]; fading:boolean; layers:number }
interface SkirtDraw { g:GpuTile; m:TileMesh; M:Float32Array; chunks:(BuiltChunk | number)[] }
interface ModelDraw { g:GpuModels; m:TileMesh; M:Float32Array; grow:number }
// 팩의 모드 칸(modes.simcity · coaster …) 중 색 · 밤 창 빛 — 읽는 자리에서만 이 모양으로(D-W11)
interface BuildingsModeTone { saturation?:Partial<Record<Theme, number>>; brightness?:Partial<Record<Theme, number>>; windowEmission?:number }
// 밤 불빛 다시 맞추기(팩 night.lights) 중 이 파일이 읽는 칸
interface NightLights {
  emissionMul?:number; groundEmissionMul?:number; signMul?:number; litRatioMul?:number; litRatioMax?:number; groundLitMul?:number; groundLitMax?:number; farGlow?:number;
  moon?:{ color?:string; k?:number; roofK?:number }; street?:{ color?:string; strength?:number; heightM?:number };
}
// 조선 팩(pack.hanok) 중 이 파일이 읽는 칸
interface HanokColors { wood:string; plaster:string; paper:string; stone:string; dam:string; soffit:string; ridge:string; giwa:string[]; spire?:string; thatch?:string[]; mud?:string; field?:string[]; glass?:string }
interface HanokSpec {
  colors?:Partial<Record<Theme, HanokColors>>; night?:{ paper?:string; emission?:number; litShare?:number }; baseM?:number; postM?:number; paperShare?:number; bayM?:number; gableEndM?:number;
  tall?:{ skirtGroup?:{ rows?:number[]; widthM?:number; gapM?:number; cornerK?:number; cornerM?:number[]; minM?:number; upK?:number }; skirtRiseM?:number; skirtEdgeM?:number };
  thatch?:{ edgeM?:number; baseM?:number }; ridge?:{ halfWidthM?:number; upM?:number; downM?:number };
  detail?:{ fasciaM?:number; hipRidgeM?:number; platformOutM?:number; stepWidthM?:number; postM?:number; postOutM?:number; bracketM?:number; bracketOutM?:number };
}
// 오피스 유형의 낮 유리 반사 · 꾸밈(QA1) 중 이 파일이 읽는 칸 — 수 칸은 num · pair 가 거른다
interface DayReflection { enabled?:boolean; diffuseRangeLinear?:unknown; mixByHeight?:unknown; bandWidthRatio?:unknown; heightRangeRatio?:unknown; faceStrengthRange?:unknown; bandDeltaLStar?:unknown; maxMix?:unknown; skyHorizon?:string; skyZenith?:string }
interface Tiers { multipliers?:unknown[]; weights?:unknown[] }
interface SignsLook { colors?:string[]; ink?:{ light?:string; dark?:string }; nightEmission?:number }
export interface CityBuildingsOptions { phone?:boolean; stylePack?:MeshPack; worker?:boolean; classify?:BuilderOptions['classify']; through?:unknown[] }
// 저층 건물을 확대해야 보이게(모드 설정 city.lowRise): 높이 maxHeightM 미만 건물은 줌 zoom[0] → zoom[1] 동안 건물마다 차례로 나타난다
interface LowRise { maxHeightM:number; zoom:readonly [number, number] }
// 팩마다 한 번 만든 「통로 건물 띄우기」 팩(같은 팩이면 같은 객체 — set 이 부를 때마다 다시 짓지 않게)
const liftPacks = new WeakMap<MeshPack, MeshPack>();
function withPassageLift(pack:MeshPack):MeshPack {
  let out = liftPacks.get(pack); if (!out) { out = { ...pack, passageLift: true }; liftPacks.set(pack, out) } return out;
}
interface SetOptions { pack?:MeshPack; heritage?:boolean; on?:boolean | null; tone?:string; theme?:Theme; maxHeight?:number | null; night?:{ lights?:boolean }; lowRise?:LowRise | null; passageLift?:boolean; xray?:boolean }
interface Stats { built:number; buildMs:number; verts:number; mainBuildMs?:number; uploadMs?:number; uploads?:number; feedMaxMs?:number; glassDraws?:number; modelDraws?:number; draws?:number; [k:string]:number | undefined }
type SignAtlas = ReturnType<typeof buildSignAtlas>;
// 이름 간판 글자 그림(CPU 쪽 — GL 마다 텍스처로 올린다): 이름 ↔ 칸(NameSlots), 칸마다 쓴 폭 · 판 번호(바뀌면 다시 올린다)
interface NameAtlas { slots:NameSlots; width:Float32Array; ver:Int32Array; data:Uint8Array }
type Palette = ReturnType<CityBuildings['paletteFor']>;
type BuildingsPack = MeshPack & { night?:{ lights?:NightLights } };
interface ArticulationLook { minHeightM?:unknown; minDetailZoom?:unknown; beltEveryFloors?:unknown; beltHeightM?:unknown; cornerWidthM?:unknown; cornerDeltaLStar?:unknown; crownDeltaLStar?:unknown; topZoneHeightRatio?:unknown; maxTopZoneHeightM?:unknown }
type ColorsLook = { colors?:unknown } | null | undefined;

// 고가가 지나는 건물 목록(through_buildings.mjs 또는 opts.through) 한 줄 · 빌더가 받는 점
interface ThroughItem { id:number | string; lng:number | string; lat:number | string; railM:number | string; line?:string; path?:unknown; ring?:string | number }   // (수 칸은 +로 읽어 거른다)
interface ThroughPoint { lng:number; lat:number; railM:number; line:string; path:[number, number][] | null }


// ── shaders ──────────────────────────────────────────────────────────────────────────────────────
const VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_xy;layout(location=1) in float a_z;layout(location=2) in vec4 a_nk;layout(location=3) in float a_u;
layout(location=4) in vec4 a_wall;layout(location=5) in vec4 a_bld;layout(location=6) in vec4 a_misc;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform vec2 u_detail;uniform float u_maxH;uniform vec2 u_low;
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
#ifdef WC_LINES
uniform vec4 u_xv;flat out float v_back;
#endif
void main(){
  float kind=floor(a_nk.w*127.0+0.5),H=(a_misc.z+mod(a_misc.w,64.0)*256.0)*0.1,z=a_z;
  if(kind==3.0)z=a_u+(a_z-a_u)*u_detail.x;   // roof plant grows out of the roof as the view comes closer
  if(kind==5.0)z=a_u+(a_z-a_u)*u_detail.y;   // awnings likewise
  if(kind==7.0){float z0=a_misc.y*0.2;z=z0+(a_z-z0)*u_detail.y;}   // 간판도(밑면 z0 에서 자라난다)
  z*=u_grow;
  vec4 pos=u_matrix*vec4(a_xy,z*u_mpu,1.0);
  if(H>=u_maxH)pos=vec4(0.0,0.0,2.0,1.0);   // the towers that are rides on the coaster: not drawn
  bool lateLow=H<u_low.x&&!(a_misc.w>=64.0&&a_misc.w<128.0)&&(a_bld.x+a_bld.y*256.0)/65536.0>=u_low.y;   // a_misc.w 64 비트(층수 없을 때) = 높이를 모르는 큰 건물: 저층으로 치지 않는다(mesh.mts keepLow)
  if(lateLow)pos=vec4(0.0,0.0,2.0,1.0);   // 저층(높이 u_low.x 미만): 확대해야 보인다 — 건물 씨앗 차례로 u_low.y 비율만(set lowRise)
#ifdef WC_LINES
  // 펜 그림: 카메라를 등진 벽은 윗변만 남긴 가는 띠로 접어 지붕 위로 조금 올린다 — 지붕 뒤쪽 끝의 펜 선(벽 자체는 지붕 뒤라 안 보인다)
  v_back=0.0;
  if(kind==0.0){
    vec2 along=vec2(-a_nk.y,a_nk.x);vec4 top=u_matrix*vec4(a_xy,H*u_grow*u_mpu,1.0),run=u_matrix*vec4(along,0.0,0.0),up=u_matrix*vec4(0.0,0.0,1.0,0.0);
    if(dot(top.xyw,cross(run.xyw,up.xyw))*WC_FACING<0.0){
      v_back=1.0;vec2 px=2.0/u_xv.xy,way=(run.xy*top.w-top.xy*run.w)/px;float len=(a_wall.y+a_wall.z*256.0)*0.05,reach=max(length(way),1e-9),room=len*u_mpu*reach/(top.w*top.w);way/=reach;   // room: 화면에서 이 변의 길이(px) — 작은 집은 선이 가늘고 삐침이 짧다
      float corner=a_u>len*0.5?step(128.0,a_wall.w):-mod(floor(a_wall.w/64.0),2.0);if((int(a_bld.w+0.5)&1)!=0)corner=0.0;
      bool high=a_z>H-0.05;vec2 side=vec2(-way.y,way.x);if(side.y<0.0)side=-side;
      pos=top;pos.xy+=(side*(high?mix(0.8,1.7,smoothstep(12.0,60.0,room)):-0.3)+way*corner*min(4.0,room*0.05))*px*top.w;pos.z-=6e-5*top.w;if(top.w<1e-5||room>1e5)pos=top;   // 카메라 뒤로 넘어간 꼭짓점: 띠를 접어 없앤다(그대로 두면 화면을 덮는다)
      if(H>=u_maxH||lateLow||u_grow<0.02)pos=vec4(0.0,0.0,2.0,1.0);
    }
  }
#endif
  gl_Position=pos;
  v_n=a_nk.xyz;v_z=z;v_u=a_u;v_wm=u_wo+a_xy*u_S;v_wall=a_wall;v_bld=a_bld;v_misc=a_misc;v_kind=kind;
}`;
// 깊이 도형(mesh.mts depthMesh)의 꼭짓점: VS 와 같은 자리 · 같은 값을 FS_DEPTH 가 읽는 칸만 풀어낸다 — 자리 셈은 VS 와 한 글자도 다르지 않게(유리 패스가 LEQUAL 로 견준다)
const VS_DEPTH = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec2 a_xy;layout(location=1) in float a_z;layout(location=2) in uvec2 a_d;
uniform mat4 u_matrix;uniform float u_mpu;uniform float u_grow;uniform vec2 u_detail;uniform float u_maxH;uniform vec2 u_low;
out float v_z;flat out vec4 v_wall;flat out vec4 v_bld;flat out float v_kind;
void main(){
  uint cls=a_d.y>>29;float H=float((a_d.y>>16)&8191u)*0.1,z=a_z,a_u=uintBitsToFloat(a_d.x);
  float kind=cls==1u?3.0:cls==2u?5.0:cls==3u||cls==4u?7.0:cls==5u?6.0:0.0;
  if(kind==3.0)z=a_u+(a_z-a_u)*u_detail.x;
  if(kind==5.0)z=a_u+(a_z-a_u)*u_detail.y;
  if(kind==7.0){float z0=float(a_d.x)*0.2;z=z0+(a_z-z0)*u_detail.y;}
  z*=u_grow;
  vec4 pos=u_matrix*vec4(a_xy,z*u_mpu,1.0);
  if(H>=u_maxH)pos=vec4(0.0,0.0,2.0,1.0);
  if(H<u_low.x&&float(a_d.y&65535u)/65536.0>=u_low.y)pos=vec4(0.0,0.0,2.0,1.0);
  gl_Position=pos;
  v_z=z;v_kind=kind;v_wall=vec4(cls==4u?5.0:0.0,0.0,0.0,0.0);v_bld=cls==5u?vec4(0.0,0.0,float(a_d.x&255u),float((a_d.x>>8)&255u)):vec4(0.0);
}`;
// 조선 고층의 처마 조각, 인스턴스로 (city_hanok.mjs skirtTemplate · skirtInst — 바꾸면 셋 다): 조각 하나의 점(열 sc 0 · .5 · 1,
// 행 t 벽 → 처마 끝, part 0 경사 · 1 끝 두께 위 · 2 아래)을 기록(a_p: 벽 시작 xy · 윗면 z · 각도, a_l: 길이 · u 시작, a_e: 처마
// 양 끝이 벽에서 나간 거리(×0.01 m) 밖 · 뒤 · 밖 · 앞, a_f: 양 끝 들림 · 내밀기(×0.01 m) · 기와 색)대로 펼친다.
// 같은 FS 를 쓴다: kind 8(기와), 법선은 격자 이웃의 차이로
const VS_SKIRT = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_t;layout(location=1) in vec4 a_p;layout(location=2) in vec2 a_l;layout(location=3) in vec4 a_e;layout(location=4) in vec4 a_f;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform vec4 u_sk;   // 처마: 높이(벽 → 끝), 끝 들림(내밀기 ×), 끝 두께
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
vec2 D,N;
vec3 at(float sc,float t){
  float L=a_l.x,o=a_f.z*0.01;
  vec2 w=D*(sc*L),e=mix(N*(a_e.x*0.01)-D*(a_e.y*0.01),D*L+N*(a_e.z*0.01)+D*(a_e.w*0.01),sc);
  float lift=sc<0.5?mix(a_f.x,0.0,sc*2.0):mix(0.0,a_f.y,sc*2.0-1.0);
  return vec3(mix(w,e,t),-u_sk.x*(1.6*t-0.6*t*t)+(u_sk.y*o+lift*0.01)*t*t);
}
void main(){
  D=vec2(cos(a_p.w),sin(a_p.w));N=vec2(D.y,-D.x);
  float sc=a_t.x,t=a_t.y;int part=int(a_t.z+0.5);
  vec3 q=at(sc,t),n;
  if(part==0){float hs=sc<0.75?0.05:-0.05,ht=t<0.75?0.05:-0.05;vec3 a=(at(sc+hs,t)-q)*sign(hs),b=(at(sc,t+ht)-q)*sign(ht);n=normalize(cross(a,b));if(n.z<0.0)n=-n;}
  else{n=vec3(N,0.0);if(part==2)q.z-=u_sk.z;}
  float z=(a_p.z+q.z)*u_grow;vec2 xy=a_p.xy+q.xy*u_mpu;
  gl_Position=u_matrix*vec4(xy,z*u_mpu,1.0);
  float L=a_l.x;
  v_n=n;v_z=z;v_u=mix(a_l.y+sc*L,mix(a_l.y-a_e.y*0.01,a_l.y+L+a_e.w*0.01,sc),t);v_wm=u_wo+xy*u_S;
  v_wall=vec4(0.0);v_bld=vec4(0.0);v_misc=vec4(a_f.w,0.0,255.0,255.0);v_kind=8.0;
}`;
// 조선 한옥 지붕, 인스턴스로 (city_hanok.mjs roofInst · roofTemplate — 바꾸면 셋 다): 템플릿 점 (part, i, j)를 기록(a_p 중심
// xy · 각도 · a, a_q b · o · ze · rise, a_r ar · lift · kick · t1, a_h 벽 위 zt · 용마루 꼭대기 H, a_s 모양 · 초가 · 색, a_d 씨앗)대로
// 펼친다: 면 0–1 긴 면(±y), 2–3 짧은 면(±x), 4–5 합각 · 박공벽, 6 용마루, 7 초가 끝 두께. 그 지붕에 없는 부분은 화면 밖으로
const VS_ROOF = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_t;layout(location=1) in vec4 a_p;layout(location=2) in vec4 a_q;layout(location=3) in vec4 a_r;layout(location=4) in vec2 a_h;layout(location=5) in vec4 a_s;layout(location=6) in vec4 a_d;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform vec4 u_rf;uniform vec4 u_rd;   // u_rf: 팔작 tg, 맞배 끝 내밀기, 초가 끝 두께, 기와 처마 끝 두께; u_rd: 용마루 반폭 · 위 · 아래, 추녀마루 폭
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
float A,B,O,ZE,RI,AR,LI,KI,T1,AE,BE,XG,TG;int STY;bool TH;
float prof(float t){return TH?1.0-(1.0-t)*(1.0-t)*0.9-0.1*(1.0-t):0.45*t+0.55*t*t;}
float zOf(float t){return ZE+RI*prof(t);}
float X(float t){return STY==0?mix(AE,AR,t):STY==1?(t<TG?mix(AE,XG,t/TG):XG):AE;}
vec3 face(int f,float s,float t){   // 면 f 위 s(처마 따라 0..1), t(처마 0 … 용마루 1)
  float u=1.0-t;
  if(f<2){float sy=f==0?1.0:-1.0,c=abs(2.0*s-1.0),cl=STY==2?0.4:1.0;return vec3(mix(-sy,sy,s)*(X(t)+KI*u),sy*(BE+KI*c)*u,zOf(t)+cl*LI*c*u*u);}
  float sx=f==2?1.0:-1.0;return vec3(sx*(X(t)+KI*u),mix(sx,-sx,s)*(BE+KI)*u,zOf(t)+LI*u*u);
}
float rowT(int f,float j){if(STY==1)return j<0.5?0.0:j<1.5?TG*0.5:j<2.5?TG:1.0;return j<0.5?0.0:j<1.5?T1*0.5:T1;}
void main(){
  A=a_p.w;B=a_q.x;O=a_q.y;ZE=a_q.z;RI=a_q.w;AR=a_r.x;LI=a_r.y;KI=a_r.z;T1=a_r.w;TG=u_rf.x;
  STY=int(a_s.x+0.5);TH=a_s.y>0.5;AE=STY==2?A+u_rf.y:A+O;BE=B+O;XG=max(0.35*AE,AE-BE*TG);
  int part=int(a_t.x+0.5);float i=a_t.y,j=a_t.z;
  vec3 p=vec3(0.0),n=vec3(0.0,0.0,1.0);float U=0.0,kind=TH?11.0:8.0,H=a_h.y,mx=a_s.z,my=clamp(floor(a_h.x*20.0+0.5),0.0,255.0);bool off=false;
  if(part<4){
    off=part>=2&&STY==2;
    float s=part<2?i*0.5:i,t=rowT(part,j);p=face(part,s,t);U=part<2?p.x:p.y;
    float h=0.02,s0=max(s-h,0.0),s1=min(s+h,1.0),tt=min(t,0.96),t0=max(tt-h,0.0),t1=tt+h;
    n=normalize(cross(face(part,s1,tt)-face(part,s0,tt),face(part,s,t1)-face(part,s,t0)));if(n.z<0.0)n=-n;
  }else if(part<6){   // 합각(팔작) · 박공벽(맞배): 회벽 삼각, 지붕 곡선을 따라
    off=STY==0;float sx=part==4?1.0:-1.0,x,t0,wk;
    if(STY==1){x=sx*(XG-0.3);t0=TG;wk=0.87;}else{x=sx*A;t0=max(0.0,1.0-B/BE);wk=1.0;}
    float ts=i<1.5?t0:i<3.5?(t0+1.0)*0.5:1.0,y=BE*(1.0-ts)*wk*(mod(i,2.0)<0.5?-1.0:1.0);
    p=vec3(x,i>3.5&&i<4.5?0.0:y,zOf(ts)-0.12);
    if(i>4.5){if(STY==2)p=vec3(x,i<5.5?-B:B,a_h.x);else p=vec3(x,BE*(1.0-t0)*wk*(i<5.5?-1.0:1.0),zOf(t0)-0.12);}
    n=vec3(sx,0.0,0.0);U=p.y;kind=10.0;
    float zA=zOf(1.0)-0.12,zB=STY==1?zOf(TG)-0.12:a_h.x;H=zA;mx=clamp(floor((zA-zB)*20.0+0.5),1.0,255.0);my=1.0;
  }else if(part==6){   // 용마루
    float R=STY==1?max(0.35*AE,AE-BE*0.5):STY==2?A+u_rf.y:AR,L=R+(STY==0?0.3:0.15),w=u_rd.x,zr=ZE+RI,z0=zr-u_rd.z,z1=zr+u_rd.y;
    off=T1<0.999||TH||R<=0.2;
    float q=floor(i/4.0),c=mod(i,4.0),x=(c==0.0||c==3.0)?-L:L;
    if(q<1.5){float sy=q<0.5?-1.0:1.0;p=vec3(x,sy*w,c<1.5?z0:z1);n=vec3(0.0,sy,0.0);}
    else{p=vec3(x,c<1.5?-w:w,z1);n=vec3(0.0,0.0,1.0);}
    U=x;
  }else if(part==7){   // 초가 끝 두께
    off=!TH;int f=int(i/4.0);float e=mod(floor(i/2.0),2.0);p=face(f,e,0.0);if(mod(i,2.0)>0.5)p.z-=u_rf.z;
    n=f<2?vec3(0.0,f==0?1.0:-1.0,0.0):vec3(f==2?1.0:-1.0,0.0,0.0);U=f<2?p.x:p.y;
  }else if(part<10){   // 가까이: 8 처마 밑면(벽 위 → 처마 끝 아래, 서까래는 FS), 9 기와 처마 끝 두께(와구토)
    float k=i;int f=0;float nn=3.0;
    if(k>=6.0){k-=6.0;f=1;if(k>=6.0){k-=6.0;f=2;nn=2.0;if(k>=4.0){k-=4.0;f=3;}}}
    bool second=k>=nn;float s=(second?k-nn:k)/(nn-1.0);
    off=(f>=2&&STY==2)||(part==9&&TH)||T1<0.999&&part==9;
    vec3 e0=face(f,s,0.0);float drop=TH?u_rf.z:u_rf.w;
    vec2 ow=f<2?vec2(0.0,f==0?1.0:-1.0):vec2(f==2?1.0:-1.0,0.0);
    if(part==8){
      vec2 w=f<2?vec2(mix(-1.0,1.0,f==0?s:1.0-s)*A,ow.y*B):vec2(ow.x*A,mix(1.0,-1.0,f==2?s:1.0-s)*B);
      p=second?vec3(e0.xy,e0.z-drop):vec3(w,a_h.x);n=normalize(vec3(ow*0.35,-1.0));
    }else{p=second?vec3(e0.xy,e0.z-drop):e0;n=vec3(ow,0.0);}
    U=f<2?p.x:p.y;
  }else if(part==11){   // 추녀마루: 네 귀의 사선 마루 — 귀에서 우진각은 용마루까지, 팔작은 합각 아래까지. 등이 솟은 띠
    int h=int(i/9.0);float q=floor(mod(i,9.0)/3.0),cc=mod(i,3.0);
    off=STY==2||TH;float tTop=STY==1?TG:T1,t=tTop*q*0.5,ss=(h==0||h==2)?0.0:1.0;int f=h<2?0:1;
    vec3 L0=face(f,ss,t),L1=face(f,ss,min(t+0.02,tTop)),L2=face(f,ss,max(t-0.02,0.0));vec2 dir=normalize((L1-L2).xy+vec2(1e-6));vec2 pp=vec2(-dir.y,dir.x);
    float w=u_rd.w*0.5;p=cc<0.5?L0+vec3(pp*w,0.02):cc<1.5?L0+vec3(0.0,0.0,u_rd.w*0.75):L0+vec3(-pp*w,0.02);
    n=normalize(cc<0.5?vec3(pp*0.7,1.0):cc<1.5?vec3(0.0,0.0,1.0):vec3(-pp*0.7,1.0));U=t*10.0;mx=4.0;
  }else{   // 10 망와: 용마루 양 끝에 선 막새
    float R=STY==1?max(0.35*AE,AE-BE*0.5):STY==2?A+u_rf.y:AR,L=R+(STY==0?0.3:0.15),w=u_rd.x+0.06,z1=ZE+RI+u_rd.y;
    off=T1<0.999||TH||R<=0.2;float e=i<3.5?-1.0:1.0,c=mod(i,4.0);
    p=vec3(e*L,(c==0.0||c==3.0)?-w:w,c<1.5?z1-0.08:z1+0.32);n=vec3(e,0.0,0.0);U=p.y;
  }
  float c=cos(a_p.z),sn=sin(a_p.z);mat2 R=mat2(c,sn,-sn,c);
  vec2 xy=a_p.xy+R*p.xy*u_mpu;float z=p.z*u_grow;
  gl_Position=off?vec4(0.0,0.0,2.0,1.0):u_matrix*vec4(xy,z*u_mpu,1.0);
  float Hq=min(65535.0,floor(H*10.0+0.5));
  v_n=vec3(R*n.xy,n.z);v_z=z;v_u=U;v_wm=u_wo+xy*u_S;v_wall=vec4(0.0);v_bld=vec4(a_d.x,a_d.y,0.0,0.0);v_misc=vec4(mx,my,mod(Hq,256.0),floor(Hq/256.0));v_kind=kind;
}`;
// 조선 한옥 벽 상자, 인스턴스로 (city_hanok.mjs boxInst · boxTemplate): 네 면(side, end, top), 면마다 칸 수 · 길이 · 층 높이나 씨앗을
// 원래 정점이 들던 대로 v_wall 에 — FS kind 9 그대로
const VS_BOX = `#version 300 es
// (POSTS: city_hanok.mjs boxTemplate)
precision highp float;
layout(location=0) in vec3 a_t;layout(location=1) in vec4 a_p;layout(location=2) in vec4 a_q;layout(location=3) in vec4 a_w;layout(location=4) in vec4 a_d;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform float u_bay;uniform vec4 u_base;uniform vec4 u_post;   // u_base: 기단 높이(기와 · 초가), 기단이 벽 밖으로 나온 폭, 계단 폭; u_post: 기둥 폭 · 돌출, 받침목 폭 · 돌출
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
void main(){
  int s=int(a_t.x+0.5);float e=a_t.y,A=a_p.w,B=a_q.x;bool off=false,solid=false;
  vec3 p,n;float l,U;float bh=a_w.x>0.5?u_base.y:u_base.x;
  if(s<4){
    vec2 C0=s==0?vec2(-A,-B):s==1?vec2(A,-B):s==2?vec2(A,B):vec2(-A,B),C1=s==0?vec2(A,-B):s==1?vec2(A,B):s==2?vec2(-A,B):vec2(-A,-B);
    l=length(C1-C0);vec2 d=(C1-C0)/l;p=vec3(mix(C0,C1,e),a_t.z>0.5?a_q.z:a_q.y);n=vec3(d.y,-d.x,0.0);U=e*l;
  }else{   // 가까이: 기단(집 둘레 돌 단)과 긴 면 하나의 돌계단 두 단 — 집(종류 0 · 1)의 바닥에만
    off=a_w.x>1.5||a_q.y>0.01;float pa=A+u_base.z,pb=B+u_base.z,k=e,c=mod(k,4.0);
    if(s==4){
      if(k<15.5){int q=int(k/4.0);vec2 C0=q==0?vec2(-pa,-pb):q==1?vec2(pa,-pb):q==2?vec2(pa,pb):vec2(-pa,pb),C1=q==0?vec2(pa,-pb):q==1?vec2(pa,pb):q==2?vec2(-pa,pb):vec2(-pa,-pb);
        l=length(C1-C0);vec2 d=(C1-C0)/l;float ee=(c==1.0||c==2.0)?1.0:0.0;p=vec3(mix(C0,C1,ee),c<1.5?0.0:bh);n=vec3(d.y,-d.x,0.0);U=ee*l;}
      else{p=vec3((c==0.0||c==3.0)?-pa:pa,c<1.5?-pb:pb,bh);n=vec3(0.0,0.0,1.0);U=p.x;l=2.0*pa;}
    }else if(s==5){
      float st=floor(k/16.0),fc=floor(mod(k,16.0)/4.0),sy=mod(a_w.w,2.0)<0.5?-1.0:1.0,hw=min(u_base.w,A)*0.5,z1=bh*(st+1.0)/3.0,y0=sy*pb,y1=sy*(pb+u_base.z*(2.0-st));
      off=off||A<1.2;
      if(fc<0.5){p=vec3((c==0.0||c==3.0)?-hw:hw,y1,c<1.5?0.0:z1);n=vec3(0.0,sy,0.0);}
      else if(fc<2.5){float x=fc<1.5?-hw:hw;p=vec3(x,(c==0.0||c==3.0)?y0:y1,c<1.5?0.0:z1);n=vec3(fc<1.5?-1.0:1.0,0.0,0.0);}
      else{p=vec3((c==0.0||c==3.0)?-hw:hw,(c<1.5)?y0:y1,z1);n=vec3(0.0,0.0,1.0);}
      U=p.x+hw;l=2.0*hw;
    }else{   // 기둥 · 받침목: 벽 한 면(s-6)의 칸 줄마다, 집(종류 0 · 1)과 위층(3)만
      int sd=s-6;float kk=e,c2=a_t.z;
      vec2 C0=sd==0?vec2(-A,-B):sd==1?vec2(A,-B):sd==2?vec2(A,B):vec2(-A,B),C1=sd==0?vec2(A,-B):sd==1?vec2(A,B):sd==2?vec2(-A,B):vec2(-A,-B);
      l=length(C1-C0);vec2 d=(C1-C0)/l,nn=vec2(d.y,-d.x);float bays=max(1.0,floor(l/u_bay+0.5));
      off=a_w.x>1.5&&a_w.x<2.5||kk>bays||bays>float(${POSTS - 1});
      vec2 at=C0+d*(l*kk/bays);float zb=a_q.y+(a_w.x<1.5?bh:0.0),zt=a_q.z;
      float fc=floor(c2/4.0),cc=mod(c2,4.0),sx=(cc==0.0||cc==3.0)?-1.0:1.0,up=cc<1.5?0.0:1.0;
      float w=fc<3.0?u_post.x*0.5:u_post.z*0.5,po=fc<3.0?u_post.y:u_post.w,z0=fc<3.0?zb:zt-0.26,z1=fc<3.0?zt-0.05:zt-0.12;
      float fq=fc<3.0?fc:fc-3.0;
      if(fq<0.5){p=vec3(at+d*(sx*w)+nn*po,mix(z0,z1,up));n=vec3(nn,0.0);}
      else if(fq<2.5){float sg=fq<1.5?-1.0:1.0;p=vec3(at+d*(sg*w)+nn*(sx<0.0?0.0:po),mix(z0,z1,up));n=vec3(d*sg,0.0);}
      else{p=vec3(at+d*(sx*w)+nn*(up<0.5?0.0:po),z0);n=vec3(0.0,0.0,-1.0);}
      U=0.0;solid=true;
    }
  }
  float c=cos(a_p.z),sn=sin(a_p.z);mat2 R=mat2(c,sn,-sn,c);
  vec2 xy=a_p.xy+R*p.xy*u_mpu;float z=p.z*u_grow;
  gl_Position=off?vec4(0.0,0.0,2.0,1.0):u_matrix*vec4(xy,z*u_mpu,1.0);
  float lq=min(65535.0,floor(l*20.0+0.5)),w3=a_w.x>=2.0?clamp(floor(a_q.w*20.0+0.5),1.0,255.0):mod(float(s)*5.0+a_w.w,16.0),Hq=min(65535.0,floor(a_q.z*10.0+0.5));
  v_n=vec3(R*n.xy,n.z);v_z=z;v_u=U;v_wm=u_wo+xy*u_S;
  v_wall=vec4(max(1.0,floor(l/u_bay+0.5)),mod(lq,256.0),floor(lq/256.0),w3);float door=(s==(mod(a_w.w,2.0)<0.5?0:2)&&a_w.x<1.5&&a_q.y<0.01&&A>=1.2)?1.0:0.0;   // 계단 앞 칸은 문
  v_bld=vec4(a_d.x,a_d.y,a_w.x,solid?2.0:door);v_misc=vec4(a_w.y,a_w.z,mod(Hq,256.0),floor(Hq/256.0));v_kind=9.0;
}`;
// x-ray (심시티): the screen boxes of the station platforms and running trains this frame (NDC x0,y0,x1,y1; their farthest window
// depth and fade weight): a building fragment inside one (feathered by u_xv.z px) and nearer than the target turns to glass
const XR_N = 48;
// 조각마다 상자를 다 훑으면 심시티를 가만히 둘 때 GPU 시간의 약 70% 였다(2026-12-24 잼) → 화면을 XR_GW × XR_GH 칸으로 나눠 그 칸에 닿는 상자 번호만 u_xm 에 적고(xrayCells)
//  그것만 훑는다. 빠진 상자는 그 칸에서 어차피 0 이라 그림이 같다. 겹 k(세로로 이어 붙임)의 값 = k 번째 상자 번호 + 1, 0 은 끝
export const XR_GW = 32, XR_GH = 40;
const XR_UNIT = 13;   // 텍스처 칸(14 · 15 는 간판 글자)
const XR_GLSL = `uniform vec4 u_xr[${XR_N}];uniform vec2 u_xd[${XR_N}];uniform int u_xn;uniform vec4 u_xv;uniform highp usampler2D u_xm;
float xray(){
  if(u_xn<=0)return 0.0;
  vec2 p=gl_FragCoord.xy/u_xv.xy*2.0-1.0,fe=u_xv.z*2.0/u_xv.xy;float f=0.0;
  ivec2 cell=ivec2(gl_FragCoord.xy/u_xv.xy*vec2(${XR_GW}.0,${XR_GH}.0));
  for(int k=0;k<${XR_N};k++){int i=int(texelFetch(u_xm,ivec2(cell.x,cell.y+k*${XR_GH}),0).r)-1;if(i<0)break;if(gl_FragCoord.z>=u_xd[i].x)continue;vec4 r=u_xr[i];
    vec2 a=smoothstep(r.xy-fe,r.xy,p)*(1.0-smoothstep(r.zw,r.zw+fe,p));f=max(f,a.x*a.y*u_xd[i].y);}
  return f;
}`;
// 스타크래프트 종족 건물(부품 'race'), 인스턴스로: 종족 템플릿(모형 × 비율 — race_buildings.mts raceTemplates)의 점을 기록대로 놓는다
// (기록: mesh.mjs packModels — 자리 · 긴 축 · 반 길이 · 반 폭 · 높이 단위, 재질 · 지붕 색 · 높이, 건물 바이트). 같은 FS 를 쓴다(종류 · 색 칸은 템플릿 점마다)
const VS_MODEL = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_t;layout(location=1) in vec3 a_tn;layout(location=2) in float a_tb;layout(location=3) in float a_ks;
layout(location=4) in vec4 i_a;layout(location=5) in vec4 i_b;layout(location=6) in vec4 i_c;layout(location=7) in vec4 i_d;
uniform mat4 u_matrix;uniform float u_mpu;uniform vec2 u_wo;uniform float u_S;uniform float u_grow;uniform vec2 u_detail;uniform float u_ztop;   // u_ztop > 0: 가림 상자(깊이 패스) — 상자 높이를 그 템플릿 꼭대기로
out vec3 v_n;out float v_z;out float v_u;out vec2 v_wm;flat out vec4 v_wall;flat out vec4 v_bld;flat out vec4 v_misc;flat out float v_kind;
#ifdef SKIN
out vec3 v_mp;flat out vec3 v_mn;   // 면 무늬 자리: 모형 좌표(m) · 그 면의 방향
#endif
void main(){
  vec2 U=vec2(i_a.w,i_b.x),V=vec2(-U.y,U.x);float HX=i_b.y,HY=i_b.z,s=i_b.w;
  vec3 at=a_t;if(u_ztop>0.0)at.z*=u_ztop;
  float kind=floor(a_ks/16.0+0.001),slot=a_ks-kind*16.0,zb=i_a.z+a_tb*s,z=i_a.z+at.z*s;
  if(kind==3.0)z=zb+(z-zb)*u_detail.x;   // 작은 기계 · 테두리 · 빛은 보통 건물처럼 가까이서 자란다
  if(kind==5.0||kind==7.0)z=zb+(z-zb)*u_detail.y;
  z*=u_grow;
  vec2 xy=i_a.xy+(U*(at.x*HX)+V*(at.y*HY))*u_mpu;
  gl_Position=u_matrix*vec4(xy,z*u_mpu,1.0);
  vec3 n=normalize(vec3(a_tn.x/HX,a_tn.y/HY,a_tn.z/s));
  v_n=vec3(U*n.x+V*n.y,n.z);v_z=z;v_u=kind==1.0?0.0:zb;v_wm=u_wo+xy*u_S;v_wall=vec4(0.0);v_bld=i_d;
  v_misc=vec4(kind==0.0?i_c.x:kind==1.0?i_c.y:slot,kind==7.0?zb/0.2:0.0,i_c.z,i_c.w);v_kind=kind;
#ifdef SKIN
  v_mp=vec3(at.x*HX,at.y*HY,at.z*s);v_mn=n;
#endif
}`;
// 모형 면 무늬(팩 race.skin): 이름 → 셰이더 갈래 번호. 없으면 0 — 지금 그대로(나라 모형)
export const MODEL_SKINS:Record<string, number> = { steel: 1, flesh: 2, gold: 3 };
// 조선(팩 hanok): 기와 · 한옥 벽 · 담장 · 초가 · 돌담(kind 8~12) 무늬를 켠다 — 다른 모드는 그 셈을 싣지 않는다
const hanokShader = (src:string) => src.replace('\n', '\n#define HANOK 1\n');
const skinned = (src:string, skin:number) => skin ? src.replace('\n', `\n#define SKIN ${skin}\n`) : src;
const FS_DEPTH = `#version 300 es
precision highp float;in float v_z;flat in vec4 v_bld;flat in vec4 v_wall;flat in float v_kind;uniform vec4 u_through;uniform vec4 u_thBand;out vec4 o;
${XR_GLSL}
void main(){
  if(int(v_kind+0.5)==7&&int(v_wall.x+0.5)>=5)discard;   // 학교 옥상 글자(판 없음 · 앞면 5 · 옆면 6): 깊이를 안 쓴다 — 보이지 않는 판이 뒤 열차를 가리지 않게
  if(xray()>0.5)discard;   // a building hiding a station or a train: no depth there, so the train canvas draws them (the glass pass tints them after)
  if(u_through.w>0.5&&int(v_kind+0.5)==6){   // a wall piece the viaduct passes through (kind 6): its glass band writes no depth, so the deck and the trains show through it
    int rq=((int(v_bld.z+0.5)>>6)&3)*16+(int(v_bld.w+0.5)>>4);float rail=u_through.x+float(rq)*u_through.y;   // the deck's rail height there (6 bits)
    if(v_z>rail-u_thBand.x&&v_z<rail+u_thBand.y)discard;}
  o=vec4(0.0);
}`;
// 재질 · 지붕 칸 수(셰이더 배열 크기): 팩이 쓰는 만큼만 — 칸마다 fragment uniform 이 재질 4줄(벽 · 유리 · 무늬 · 칸 폭) · 지붕 1줄 늘어 휴대폰 한도를 먹는다.
// 기본 · 심시티 팩 재질 42(종류 27 + 용도 묶음 15) · 지붕 73(2026-12-12). 넘치면 칸이 잘려 검게 나온다 — tests/city_slots.test.mjs 가 모든 모드 팩을 잰다
export const MAT_SLOTS = 44, ROOF_SLOTS = 76;
const FS = `#version 300 es
precision highp float;
in vec3 v_n;in float v_z;in float v_u;in vec2 v_wm;flat in vec4 v_wall;flat in vec4 v_bld;flat in vec4 v_misc;flat in float v_kind;
uniform vec4 u_tA[6];uniform vec4 u_tB[6];uniform vec4 u_tC[6];uniform vec4 u_tD[6];uniform vec4 u_tE[6];uniform vec4 u_tF[6];uniform vec4 u_tG[6];
uniform vec3 u_mwall[${MAT_SLOTS}];uniform vec3 u_mglass[${MAT_SLOTS}];uniform vec4 u_mfac[${MAT_SLOTS}];uniform float u_mbay[${MAT_SLOTS}];uniform vec3 u_roofPal[${ROOF_SLOTS}];
uniform vec3 u_hk[8];uniform vec3 u_hk2[7];uniform vec3 u_giwa[4];uniform vec4 u_hkP;uniform vec2 u_hkE;uniform vec4 u_hkG[2];   // 조선 모드: wood, plaster, paper, stone, 담장, the eave's underside, lit paper, ridge; 초가 ×3, 흙벽, 돌담 ×2, 고층 유리창; 기와 ×3; platform height, post width, 창호 share, lit share; lit paper's emission; 고층 처마 무리(city_hanok.mjs skirtGroups: 폭, 사이, 모서리 몫 · 최소 · 최대, 가운데 최소)
uniform vec4 u_ground[6];uniform vec3 u_pitched[3];uniform vec3 u_awning[3];uniform vec3 u_sign[8];uniform vec3 u_signInk[2];uniform float u_signNight;uniform sampler2D u_signText;uniform float u_signHW[64];uniform float u_signVL[24];uniform float u_signOn;uniform sampler2D u_nameText;uniform vec4 u_name[16];uniform vec3 u_pub[12];uniform vec3 u_equip;uniform vec3 u_lit[3];uniform vec3 u_litMean[6];
uniform vec3 u_sun;uniform vec3 u_lightCol;uniform vec4 u_shade;uniform vec4 u_nightUp;uniform vec4 u_nightK;uniform vec2 u_nightF;uniform vec2 u_ao;uniform vec4 u_refl;uniform vec4 u_reflB;uniform vec3 u_sky[2];uniform vec4 u_art;uniform vec3 u_artTop;uniform vec4 u_artBelt;uniform vec4 u_artDim;uniform vec4 u_artDL;uniform vec4 u_reflH;uniform vec4 u_reflD;uniform vec2 u_lodPx;uniform float u_debug;uniform float u_door;uniform float u_litLand;   // u_door: 1층 문(팩 groundDoors) — 0 끔(옛 1층 창) · 1 켬
${XR_GLSL}
uniform vec4 u_xa;   // the glass pass: opacity, outline opacity, outline width (px)
uniform vec4 u_through;uniform vec4 u_thBand;uniform vec3 u_thGlass;uniform vec3 u_thFrame;uniform vec3 u_thInside;uniform vec3 u_thMix;   // buildings the viaduct passes through: rail height code base/step (m) + depth-open flag; band below/above, post width/spacing; glass, posts, the lit hall by day; sky mix, hall mix by day, night brightness relative to the type's lit windows
out vec4 o;
#ifdef HANOK
#define LIT_ON true   // 조선은 밤 불빛 셈을 낮에도 둔다: 셰이더 구성이 바뀌면 처마 가장자리 화소가 달라진다(2026-12-27)
#else
#define LIT_ON night
#endif
float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
// coverage of {fract(x) in [a,b]} box-filtered over a pixel w wide (cell units): windows never alias or moiré
float pint(float x,float a,float b){float f=floor(x),r=x-f;return f*(b-a)+clamp(r-a,0.0,b-a);}
float pulse(float x,float a,float b,float w){w=max(w,1e-4);return (pint(x+w*.5,a,b)-pint(x-w*.5,a,b))/w;}
// 되풀이 없는 한 구간 [a,b] 의 덮임(픽셀 폭 w 로 거른 값)
float seg(float x,float a,float b,float w){w=max(w,1e-4);return (clamp(x+w*.5,a,b)-clamp(x-w*.5,a,b))/w;}
vec3 toSrgb(vec3 c){return pow(max(c,0.0),vec3(1.0/2.2));}
float lum(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
// CIE L* of a linear luminance, and the factor that moves a colour's L* by dL: the pack's ΔL* values land on the screen as written
float lstar(float Y){return Y>0.008856?116.0*pow(Y,1.0/3.0)-16.0:903.3*Y;}
float yOfL(float L){return L>8.0?pow((L+16.0)/116.0,3.0):L/903.3;}
float dlMul(float Y,float dL){Y=max(Y,1e-3);return clamp(yOfL(max(0.0,lstar(Y)+dL))/Y,0.25,4.0);}
#ifdef SKIN
// 스타크래프트 모형의 면 무늬(팩 race.skin — 1 강철 판 · 2 살 · 3 금판): 꼭짓점을 늘리지 않고 가까이서만 보인다. 선은 픽셀 폭으로 걸러 멀면 저절로 옅어진다
in vec3 v_mp;flat in vec3 v_mn;
float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(vec3(i,3.0)),hash(vec3(i+vec2(1.0,0.0),3.0)),f.x),mix(hash(vec3(i+vec2(0.0,1.0),3.0)),hash(vec3(i+1.0,3.0)),f.x),f.y);}
vec3 skin(vec3 col,vec3 glow,float seed){
  bool up=abs(v_mn.z)>0.6;vec2 p=v_mp.xy,w=max(fwidth(v_mp.xy).xx+fwidth(v_mp.xy).yy,vec2(1e-4));float side=0.0,wz=max(fwidth(v_mp.z),1e-4);
  if(!up){p=vec2(dot(v_mp.xy,normalize(vec2(-v_mn.y,v_mn.x))),v_mp.z);w.y=wz;side=floor(atan(v_mn.y,v_mn.x)*2.0+0.5);}   // (위를 보는 면은 atan(0,0) — 셈하지 않는다)
#if SKIN == 1
  vec2 c=vec2(2.3,1.5);p.x+=0.5*c.x*mod(floor(p.y/c.y),2.0);vec2 q=p/c,g=w/c,id=floor(q),f=fract(q);
  float h=hash(vec3(id,seed+side)),h2=hash(vec3(id,seed+side+9.0)),near=1.0-smoothstep(0.35,0.9,max(g.x,g.y));
  float seam=max(pulse(q.x,0.0,0.06,g.x),pulse(q.y,0.0,0.09,g.y)),lip=max(pulse(q.x,0.06,0.11,g.x),pulse(q.y,0.09,0.17,g.y))*(1.0-seam);
  col*=1.0+near*(0.26*(h-0.5));
  float slat=h2>0.76?pulse(q.x,0.2,0.84,g.x)*pulse(q.y,0.26,0.84,g.y):0.0;
  if(up)col*=1.0-near*slat*(0.18+0.4*pulse(p.y/0.3,0.0,0.5,w.y/0.3));   // 윗면: 환기 살
  else{float win=slat*step(0.7,v_mp.z);col=mix(col,h<0.55?glow:col*0.3,near*win*0.9);}   // 옆면: 불 켜진 창 · 어두운 창
  col*=1.0-0.5*seam*near+0.16*lip*near;
  if(!up)col*=mix(0.76,1.0,smoothstep(0.0,1.3,v_mp.z));   // 발치 때
#elif SKIN == 2
  float near=1.0-smoothstep(0.25,0.8,max(w.x,w.y));vec2 q=p+0.55*vec2(soft(p*0.7+seed),soft(p*0.7+seed+7.0));
  float fold=abs(sin(q.x*2.1+1.3*sin(q.y*0.9+seed))),vein=1.0-smoothstep(0.0,0.3+1.5*w.x,fold),m=soft(q*1.5+side);
  col*=1.0+near*(0.5*(m-0.5)-0.4*vein+0.14*smoothstep(0.75,1.0,fold));
  vec2 s=q/1.9,id=floor(s),o=fract(s)-0.5-0.3*(vec2(hash(vec3(id,1.0)),hash(vec3(id,2.0)))-0.5);float d=length(o)*1.9,r=0.2+0.22*hash(vec3(id,4.0));
  if(hash(vec3(id,seed+side))>0.72){float e=w.x+0.05;col*=1.0-0.45*near*(1.0-smoothstep(r,r+0.14+e,d));col=mix(col,glow,0.8*near*(1.0-smoothstep(r-0.1-e,r-0.05+e,d)));}   // 빛나는 물집
  if(!up)col*=mix(0.66,1.06,smoothstep(0.0,2.2,v_mp.z));
#else
  vec2 c=vec2(2.8,2.0),q=p/c,g=w/c,id=floor(q),f=fract(q)-0.5;float near=1.0-smoothstep(0.35,0.9,max(g.x,g.y)),h=hash(vec3(id,seed+side));
  float line=max(pulse(q.x,0.0,0.05,g.x),pulse(q.y,0.0,0.07,g.y)),trim=max(pulse(q.x,0.05,0.13,g.x),pulse(q.y,0.07,0.18,g.y))*(1.0-line);
  col*=1.0+near*(0.16*(h-0.5)-0.46*line+0.3*trim);
  if(h>0.52){float d=abs(f.x-0.06)*1.25+abs(f.y-0.08),e=max(g.x,g.y);   // 마름모 새김 · 가운데 푸른 빛
    col*=1.0-0.36*near*(smoothstep(0.30-e,0.30,d)-smoothstep(0.36,0.36+e,d));col=mix(col,glow,0.9*near*(1.0-smoothstep(0.13-e*0.5,0.13+e*0.5,d)));}
  if(!up)col*=mix(0.8,1.05,smoothstep(0.0,1.8,v_mp.z));
#endif
  return col;
}
#endif
#ifdef VILLAGE${VILLAGE_GLSL}#endif
#ifdef WATERCOLOR${WATERCOLOR_GLSL}#endif
void shade(){
  int kind=int(v_kind+0.5),tv=int(v_bld.z+0.5),type=tv&7,crown=(tv>>3)&3,flags=int(v_bld.w+0.5),slot=int(v_misc.x+0.5);bool famFac=(tv&32)!=0;
  float seed=v_bld.x+v_bld.y*256.0,H=(v_misc.z+mod(v_misc.w,64.0)*256.0)*0.1,storeys=v_misc.w>=128.0?v_misc.y:0.0;   // storeys: 국토부 층수(a_misc.w 맨 윗 비트가 켜졌을 때 a_misc.y — mesh.mts storeyRows)
  bool night=u_shade.z>0.5;
  vec3 n=normalize(v_n);
  // light: a world direction; faces away from it at most u_shade.x darker (linear), roofs up to u_shade.y brighter
  float el=u_sun.z,horiz=max(0.3,sqrt(max(0.0,1.0-el*el))),k=clamp(max(0.0,dot(n,u_sun))/horiz,0.0,1.0);
  float shade=n.z>0.6?1.0+u_shade.y*max(0.0,el)*(0.3+0.7*n.z):1.0-u_shade.x*(1.0-k);
  vec3 light=u_lightCol*shade,col;
  if(kind==6){   // a wall piece the viaduct passes through (the portal the mesh cut around its path; its rail height in 6 bits): the floor it crosses is a glass hall — thin posts, the sky in the glass and the lit hall by day; by night lit like the type's windows, a little brighter
    float rail=u_through.x+float(((tv>>6)&3)*16+(flags>>4))*u_through.y;
    if(v_z>rail-u_thBand.x&&v_z<rail+u_thBand.y){
      float mu=v_u/u_thBand.w,mw=0.5*u_thBand.z/u_thBand.w,post=pulse(mu+0.5,0.5-mw,0.5+mw,fwidth(mu));
      vec3 g;
      if(night)g=u_litMean[type]*u_tE[type].x*u_thMix.z;
      else{g=mix(u_thGlass*mix(u_refl.x,u_refl.y,k),mix(u_sky[0],u_sky[1],0.5),u_thMix.x);g=mix(g,u_thInside,u_thMix.y);}
      col=mix(g,u_thFrame*light,post);
      o=vec4(toSrgb(col),1.0);return;
    }
  }
#ifdef VILLAGE
  if(kind==0||kind==1||kind==2||kind==3||kind==4||kind==6){   // 게임 마을(레트로): 벽 · 지붕 · 옥상 물건
    float span=(v_wall.y+v_wall.z*256.0)*0.05;
    if(kind==1)col=villageRoof(u_roofPal[slot],vec3(0.0,0.0,1.0),0.0,v_z,H,0.0,v_wm,seed,light)*u_nightF.y;
    else if(kind==4)col=villageRoof(u_pitched[slot],n,v_u,v_z,H,H-villageRise(H)-v_wall.x*0.05,v_wm,seed,light)*u_nightF.y;
    else if(kind==3)col=villageTop(slot,light)*u_nightF.y;
    else col=villageWall(u_mwall[slot],v_u,v_z,H,span,(flags&1)==0,kind==2||v_wall.x<0.5,seed,mod(v_wall.w,16.0),night,light);
    o=vec4(toSrgb(col),1.0);return;
  }
#endif
  if(kind==1){   // flat roof: its colour slot (family roof, the type's variants, the membrane or the plain roof); its axis angle in v_u
    vec3 mat=u_roofPal[slot];
    if((flags&2)!=0){vec2 c=floor(v_wm/10.0);mat*=0.965+0.07*hash(vec3(c,seed));}   // merged low-rise: roof panels
    if(type==4){float a=v_u;float p=dot(v_wm,vec2(cos(a),sin(a)))/4.0;mat*=1.0-0.08*pulse(p,0.0,0.5,fwidth(p));}   // industrial: panel lines
    col=mat*light*u_nightF.y;   // (u_nightF.y: 밤 불빛의 지붕 빛 — 끄면 1)
  }else if(kind==3){col=u_equip*light*u_nightF.y;}
  else if(kind==4){col=u_pitched[slot]*light*u_nightF.y;}
  else if(kind==5){col=u_awning[slot]*light;}
#ifdef HANOK
  else if(kind==8){   // 조선: 기와 — the joints between the tile rows down the slope (v_u: along the eave, m), the ridge dark; underneath, the eave's rafters. slot 3: the 목탑's golden 상륜
    if(slot==3)col=u_giwa[3]*u_lightCol*(0.7+0.45*clamp(dot(n,u_sun),0.0,1.0));
    else if(n.z<-0.2){float p=v_u/0.32;col=u_hk[5]*u_lightCol*(0.55+0.2*k)*mix(1.0,1.9,pulse(p,0.0,0.45,fwidth(p)));}   // 처마 밑: 어두운 바탕에 서까래 줄
    else if(abs(n.z)<0.3){   // 처마 끝 두께(고층 처마): 기와 끝의 와구토 — 어두운 바탕에 흰 점줄
      float p=v_u/0.3;col=mix(u_giwa[slot<3?slot:0]*0.7,u_hk[1]*0.85,0.38*pulse(p,0.12,0.5,fwidth(p)))*light;   // (Codex 3차: 흰 점이 빗살처럼 튀지 않게)
    }
    else{
      vec3 g=slot==4?u_hk[7]:u_giwa[slot<3?slot:0];float p=v_u/0.3;if(slot!=4)g*=1.0-0.08*pulse(p,0.0,0.38,fwidth(p));   // (Codex 2차: 골 명암 5~8 %; slot 4: 추녀마루)
      if(v_z>H-0.30)g=u_hk[7];   // 용마루 (H: its top; a skirt carries none)
      else if(v_z<v_misc.y*0.05-0.03)g=mix(g,u_hk[1],0.8);   // 와구토: the white line along the eave (below the wall's top: the eave's edge, thinning up the lifted corners)
      col=g*u_lightCol*(0.62+0.5*clamp(dot(n,u_sun),0.0,1.0));
    }
  }
  else if(kind==11){   // 조선: 초가 — straw streaks down the slope (fading out where they would shimmer), the thick cut edge darker, the 용마름 at the top
    vec3 g=u_hk2[slot<3?slot:0];float sw=0.14/max(fwidth(v_u),1e-4);
    g*=mix(1.0,0.94+0.1*hash(vec3(floor(v_u/0.14),seed,3.0)),smoothstep(1.0,3.0,sw));   // (Codex 3차: 줄무늬 대비 절반 — 나무판처럼 보이지 않게)
    if(n.z<0.3)g*=0.72;
    if(v_z>H-0.35)g*=0.8;
    col=g*u_lightCol*(0.62+0.5*clamp(dot(n,u_sun),0.0,1.0));
  }
  else if(kind==12){   // 조선: 돌담 — fieldstones of uneven size in staggered courses, dark joints (the top: stones seen from above)
    vec2 q=n.z>0.5?v_wm/vec2(0.5,0.4):vec2(v_u/0.5,v_z/0.32);float row=floor(q.y);q.x+=hash(vec3(row,seed,7.0));
    vec2 c=floor(q);float j=max(pulse(q.x,0.0,0.1,fwidth(q.x)),pulse(q.y,0.0,0.12,fwidth(q.y)));
    col=mix(u_hk2[4],u_hk2[5],hash(vec3(c,seed)))*(0.88+0.2*hash(vec3(c,seed+1.0)))*(1.0-0.35*j)*light;
  }
  else if(kind==9){   // 조선: 한옥 — the stone band at the foot (기단); above it 기둥 on the bay lines, 하인방 · 상인방, and 회벽 or 창호 between them; 창호 lit by night.
    // a_bld.z type: 0 a house, 1 a mud-walled 초가, 2 a tall body of storeys (a_wall.w: the storey, ×0.05 m), 3 one upper storey; H: the wall's top
    int wt=type;float st=v_wall.w*0.05;
    if((flags&2)!=0){col=u_hk[0]*light*(n.z<-0.5?0.62:1.0);}   // 입체 기둥 · 받침목(가까이)
    else if(n.z>0.5||(wt!=3&&v_z<u_hkP.x+0.01)){
      vec2 q=n.z>0.5?v_wm/vec2(0.9,0.45):vec2(v_u/0.9,v_z/0.28);q.x+=0.5*floor(q.y);
      float j=max(pulse(q.x,0.0,0.06,fwidth(q.x)),pulse(q.y,0.0,0.08,fwidth(q.y)));
      col=u_hk[3]*(0.92+0.1*hash(vec3(floor(q),seed)))*(1.0-0.2*j)*light;
    }else if(wt==2){
      // 한옥 고층 몸통 (Codex 검토 2026-10-10, 레퍼런스: 처마 지붕 무리 밑에 굵은 나무 틀의 큰 유리창, 무리 사이엔 회벽 판).
      // 지붕 무리는 city_hanok.mjs skirtGroups 와 같은 셈. 층마다 아래 보와 창방, 처마가 있는 층은 그 밑이 그늘
      float len=(v_wall.y+v_wall.z*256.0)*0.05,u=v_u,z0=v_misc.y*0.05,stepF=max(v_misc.x,1.0);
      float f=max(v_z-z0,0.0)/st,fl=floor(f),zr=fract(f),wz=fwidth(f),du=fwidth(u);
      float gw=u_hkG[0].x,gap=u_hkG[0].y,leg=clamp(u_hkG[0].z*len,u_hkG[0].w,u_hkG[1].x),g0=0.0,g1=len;bool inG=true;
      if(len>2.0*leg+gap){
        if(u<leg)g1=leg;else if(u>len-leg)g0=len-leg;
        else{inG=false;float sp=len-2.0*leg-2.0*gap;
          if(sp>=u_hkG[1].y){float nn=max(1.0,floor((sp+gap)/(gw+gap)+0.5)),w=(sp-(nn-1.0)*gap)/nn,x=u-leg-gap,i=floor(x/(w+gap));
            if(x>=0.0&&i<nn&&x-i*(w+gap)<w){inG=true;g0=leg+gap+i*(w+gap);g1=g0+w;}}
          if(!inG){g0=u;g1=u;}}
      }
      float zm=zr*st,dz=wz*st,beam=max(seg(zm,0.0,0.32,dz),seg(zm,st-0.42,st,dz));   // 아래 보 · 창방
      vec3 wood=u_hk[0],c;
      if(inG){
        float x=u-g0,W=g1-g0,post=max(seg(x,0.0,0.34,du),seg(x,W-0.34,W,du));
        float wx0=0.5,wx1=W-0.5,nu=max(1.0,floor((wx1-wx0)/1.7+0.5)),uw=(wx1-wx0)/nu,fx=x-wx0,fu=fract(fx/uw)*uw,wi=floor(fx/uw);
        bool win=x>wx0&&x<wx1&&zm>0.86&&zm<st-0.7;   // (Codex 2차: 창 45 · 회벽 35 · 나무 20 %, 잔 틀은 가늘게)
        float mull=win?max(seg(fu,0.0,0.05,du),seg(fu,uw-0.05,uw,du)):0.0,frame=win?max(mull,max(seg(zm,0.86,0.92,dz),seg(zm,st-0.76,st-0.7,dz))):0.0;
        float sash=win?seg(fu,uw*0.5-0.02,uw*0.5+0.02,du)*0.8:0.0;   // 미닫이 두 짝
        bool lit=night&&hash(vec3(seed,fl*13.0+wi,g0))<u_hkP.w;
        float gv=hash(vec3(seed,fl,g0+0.5));gv=gv<0.15?0.72:0.95+0.1*gv;   // 창 무리마다 밝기 조금씩, 몇은 어둡게(커튼)
        vec3 gc=lit?u_hk[6]*u_hkE.x:u_hk2[6]*gv*(0.85+0.3*zr)*light;
        c=win?mix(gc,wood*1.25*light,max(frame,sash)):mix(u_hk[1],wood,0.12)*light*0.94;   // 창 밑 · 옆 판벽은 회벽보다 조금 어둡게
        c=mix(c,wood*light,max(post,beam));
        float above=fl+1.0;   // 이 층 위에 처마가 있으면 그 밑 그늘(창 위쪽이 어둡다)
        if(mod(above,stepF)<0.5&&above>=stepF)c*=1.0-0.3*smoothstep(0.4,1.0,zr);
      }else{
        float mid=seg(zm,st*0.5-0.08,st*0.5+0.08,dz);   // 무리 사이: 회벽 판, 가운데 띠
        c=mix(u_hk[1]*light,wood*light,max(beam,mid));
      }
      col=c;
    }else{
      float len=(v_wall.y+v_wall.z*256.0)*0.05,bay=len/max(v_wall.x,1.0),tx=v_u/bay,bI=floor(tx),wx=fwidth(tx);
      float pw=0.5*u_hkP.y/bay*(wt==2?0.7:1.0),post=pulse(tx+0.5,0.5-pw,0.5+pw,wx);   // (a tall body: slimmer posts, so its walls read white)
      float hgt,zr,fl=0.0;
      if(wt==2){hgt=st;float f=max(v_z-u_hkP.x,0.0)/st;fl=floor(f);zr=fract(f);}
      else if(wt==3){hgt=st;zr=(v_z-(H-st))/st;}
      else{hgt=max(H-u_hkP.x,0.5);zr=(v_z-u_hkP.x)/hgt;}
      float wz=fwidth(zr),beam=wt==2?smoothstep(0.9-wz,0.9,zr):max(1.0-smoothstep(0.08,0.08+wz,zr),smoothstep(0.84-wz,0.84,zr));   // a tall body: one beam a floor, under its eave
      float face=wt>=2?fl*7.0+v_wall.x+len:v_wall.w;   // (types 2–3: a_wall.w is the storey; the face seed from the floor and the face's length)
      bool paper=hash(vec3(seed,bI,face))<u_hkP.z*(wt==1?0.6:1.0);
      // 창살: 칸을 문짝(약 0.75 m)으로 나누고 울거미(테두리) 안에 띠살(촘촘한 세로살 + 위 · 가운데 · 아래 가로살 띠) 또는
      // 용자살(가운데 세로살 하나 + 가로살 셋). 면마다 한 가지. 셰이더 무늬라 정점 · 메모리는 그대로 (2026-10-09 덕배: 네모로만 보임)
      float lat=0.0,shd=0.0;
      if(paper){
        float pwm=u_hkP.y*(wt==2?0.7:1.0),x0=0.5*pwm,x1=bay-0.5*pwm,z0=wt==2?0.0:0.08*hgt,lh=(wt==2?0.9:0.84)*hgt-z0;
        float xm=fract(tx)*bay,dx=fwidth(xm),dz=fwidth(zr)*hgt,nl=max(1.0,floor((x1-x0)/0.75+0.5)),lw=(x1-x0)/nl;
        float fx=fract((xm-x0)/lw)*lw,fz=zr*hgt-z0;
        float frame=max(max(seg(fx,0.0,0.05,dx),seg(fx,lw-0.05,lw,dx)),max(seg(fz,0.0,0.06,dz),seg(fz,lh-0.06,lh,dz)));
        float sal;
        if(hash(vec3(seed,face,5.0))<0.6){   // 띠살
          float v=pulse(fx/0.09,0.0,0.22,dx/0.09),hb=0.0;
          for(int i=0;i<3;i++){float c=lh*(0.17+0.33*float(i));hb=max(hb,seg(fz,c-0.07,c+0.07,dz)*pulse(fz/0.035,0.0,0.45,dz/0.035));}
          sal=max(v,hb);
        }else{   // 용자살
          float v=seg(fx,0.5*lw-0.015,0.5*lw+0.015,dx),hb=0.0;
          for(int i=1;i<4;i++){float c=lh*0.25*float(i);hb=max(hb,seg(fz,c-0.015,c+0.015,dz));}
          sal=max(v,hb);
        }
        lat=max(frame,0.75*sal);
        shd=max(seg(fz,lh-0.13,lh-0.06,dz),seg(fx,0.05,0.11,dx));   // 창호가 벽보다 들어간 깊이: 위 · 왼쪽 안 그림자 (Codex 3차)
      }
      // by night a few faces light one or two neighbouring bays, in the middle of the bay only (an oil lamp behind the paper, not a lit wall)
      float fh=hash(vec3(seed,face,11.0)),run=floor(fh*max(v_wall.x-1.0,1.0));
      bool lit=night&&paper&&fh<u_hkP.w&&bI>=run&&bI<=run+1.0&&fract(tx)>0.18&&fract(tx)<0.82&&zr>0.28&&zr<0.76;
      vec3 wallC=wt==1?u_hk2[3]:u_hk[1];
      vec3 pc=lit?u_hk[6]*u_hkE.x*(1.0-0.45*lat):mix(mix(paper?u_hk[2]:wallC,u_hk[0],0.55*lat),u_hk[0]*0.62,0.5*shd)*light;
      if((flags&1)!=0&&abs(v_u-len*0.5)<0.75&&zr>0.08&&zr<0.84){float dl=seg(v_u,len*0.5-0.03,len*0.5+0.03,fwidth(v_u))+seg(abs(v_u-len*0.5),0.69,0.75,fwidth(v_u));pc=mix(u_hk[0]*1.18,u_hk[0]*0.55,min(dl,1.0))*light;}   // 계단 앞 칸: 나무 두 짝 문
      col=mix(pc,u_hk[0]*light,max(post,beam));
      if(wt!=2)col*=1.0-0.38*smoothstep(0.62,1.0,zr);   // 처마 밑 그늘 (Codex 2026-10-10: 얇은 판이 아닌 목조로 읽히게)
    }
  }
  else if(kind==10&&int(v_misc.y+0.5)==1){   // 조선: 합각 · 박공벽 — 회벽보다 어둡고 따뜻하게, 발치에 보, 지붕 밑 위쪽은 그늘 (Codex 2차: 밝은 삼각이 지붕에 뚫린 구멍처럼 보였다)
    float h=max(v_misc.x*0.05,0.1),zb=H-h,dz=fwidth(v_z);
    vec3 c=mix(u_hk[4],u_hk[0],0.18)*0.85;
    c=mix(c,u_hk[0],seg(v_z,zb-0.1,zb+0.16,dz));
    col=c*light*(1.0-0.35*smoothstep(zb+0.4*h,H,v_z));
  }
  else if(kind==10){   // 조선: 담장 — stone below, plaster above
    vec3 c=u_hk[4];
    if(v_z<0.8){vec2 q=vec2(v_u/0.7,v_z/0.27);q.x+=0.5*floor(q.y);float j=max(pulse(q.x,0.0,0.07,fwidth(q.x)),pulse(q.y,0.0,0.09,fwidth(q.y)));c=u_hk[3]*(0.9+0.12*hash(vec3(floor(q),seed)))*(1.0-0.22*j);}
    col=c*light;
  }
#endif
  else if(kind==7){   // 간판: 바탕색, 긴 면엔 글자 무늬(axis 1 가로 글줄 · 2 세로 글줄)와 어두운 테두리. 밤에는 스스로 빛난다
    vec3 bg=u_sign[slot&7],inkC=lum(bg)>0.3?u_signInk[1]:u_signInk[0];int ax=int(v_wall.x+0.5);bool rs=ax==6,rf=ax==5||rs,nm=ax==3||rf,ne=ax==4;if(nm)ax=1;if(ne)ax=0;   // axis 3: 공공 시설 이름 간판(가로) — 글자는 이름 글자 그림에서 · 4: 그 간판의 글자 없는 면 · 5: 학교 옥상 입체 글자의 앞면(판 없이 글자만) · 6: 그 글자의 옆면(두께)
    if(ne){vec4 q=u_name[(slot>>3)>>1];int nk=int((((slot>>3)&1)==1?q.z:q.x)+0.5)/${NAME_KIND};if(nk>0)bg=u_pub[(nk-1)*4];}   // 옆 · 위아래 면도 판 바탕색(공공 시설 종류가 있을 때)
    float len=(v_wall.y+v_wall.z*256.0)*0.05,h=max(v_wall.w*0.05,0.05),z0=v_misc.y*0.2,t=v_z-z0,ink=0.0,rim=0.0;
    if(ax>0&&u_signOn>0.5){   // 진짜 한글: 간판마다 업종 이름 하나(1층 가로 · 2층 창 · 세로 돌출 낱말 묶음에서), 간판 크기에 맞춰 가운데에(web/city/sign_text.mjs)
      float A=ax==1?v_u:t,Bv=ax==1?t:v_u,LA=ax==1?len:h,LB=ax==1?h:len;
      float hs=hash(vec3(seed+len*3.1+float(slot),z0,float(ax)));
      int wi=ax==1?(z0>4.5?40+min(23,int(hs*24.0)):min(39,int(hs*40.0))):min(23,int(hs*24.0));   // 2층부터는 학원 · 병원 · 사무실 이름
      float ww=ax==1?u_signHW[wi]:u_signVL[wi],aspect=ww*${SIGN_ATLAS.hW.toFixed(1)}/${SIGN_ATLAS.hH.toFixed(1)};   // 낱말 길이 ÷ 글자 높이
      int ns=-1,nk=0;if(nm){int k=slot>>3;vec4 q=u_name[k>>1];bool od=(k&1)==1;int rv=int((od?q.z:q.x)+0.5);ns=(rv&${NAME_KIND - 1})-1;nk=rv/${NAME_KIND};ww=od?q.w:q.y;aspect=ww*${NAME_ATLAS.W.toFixed(1)}/${NAME_ATLAS.H.toFixed(1)};}   // 이름 칸(없으면 -1 — 글자 없이 바탕만) · 간판 종류(×NAME_KIND — 0 그 밖 · 1 경찰 · 2 우체국 · 3 소방) · 쓴 폭
      float gh=LB*(rf?0.98:0.68),gw=gh*aspect;if(gw>LA*0.98){gw=LA*0.98;gh=gw/aspect;}
      float uA=(A-(LA-gw)*0.5)/gw,vB=(Bv-(LB-gh)*0.5)/gh;bool band=uA>0.0&&uA<1.0&&vB>0.0&&vB<1.0;
      bool mk=false;if(nm&&!rf&&nk>0){float mp=nk==1?${PUBLIC_MARK_PX[1]!.toFixed(1)}:nk==2?${PUBLIC_MARK_PX[2]!.toFixed(1)}:${PUBLIC_MARK_PX[3]!.toFixed(1)};mk=(1.0-uA)*ww*${NAME_ATLAS.W.toFixed(1)}<mp;int pb=(nk-1)*4;bg=u_pub[mk?pb+2:pb];inkC=u_pub[mk?pb+3:pb+1];}   // 공공 시설 색(sign_text.mts PUBLIC_LOOK): 글 앞쪽 끝 ~ 표시 칸은 칸 바탕 · 표시 색, 그 뒤는 판 바탕 · 글자 색
      if(nm){band=band&&ns>=0;if(band){vec2 tc=vec2((float(ns%${NAME_ATLAS.cols})*${NAME_ATLAS.W.toFixed(1)}+(1.0-uA)*ww*${NAME_ATLAS.W.toFixed(1)})/${NAME_ATLAS.size.toFixed(1)},(float(ns/${NAME_ATLAS.cols})*${NAME_ATLAS.H.toFixed(1)}+(1.0-vB)*${NAME_ATLAS.H.toFixed(1)})/${NAME_ATLAS.height.toFixed(1)});ink=smoothstep(0.25,0.6,texture(u_nameText,tc).r);if(rs){vec2 o=vec2(1.6/${NAME_ATLAS.size.toFixed(1)},0.0),oy=vec2(0.0,1.6/${NAME_ATLAS.height.toFixed(1)});ink=max(ink,smoothstep(0.25,0.6,max(max(texture(u_nameText,tc+o).r,texture(u_nameText,tc-o).r),max(texture(u_nameText,tc+oy).r,texture(u_nameText,tc-oy).r))));}}}   // 옆면은 글자를 조금 굵게 — 앞면 둘레에 짙은 테두리가 남아 밝은 지붕에서도 글자가 떨어져 보인다
      else if(band){vec2 tc=ax==1?vec2((float(wi%${SIGN_ATLAS.hCols})*${SIGN_ATLAS.hW.toFixed(1)}+(1.0-uA)*ww*${SIGN_ATLAS.hW.toFixed(1)})/${SIGN_ATLAS.size.toFixed(1)},(float(wi/${SIGN_ATLAS.hCols})*${SIGN_ATLAS.hH.toFixed(1)}+(1.0-vB)*${SIGN_ATLAS.hH.toFixed(1)})/${SIGN_ATLAS.size.toFixed(1)})
        :vec2((float(wi)*${SIGN_ATLAS.vW.toFixed(1)}+(1.0-vB)*${SIGN_ATLAS.vW.toFixed(1)})/${SIGN_ATLAS.size.toFixed(1)},(${SIGN_ATLAS.vY.toFixed(1)}+(1.0-uA)*ww*${SIGN_ATLAS.vH.toFixed(1)})/${SIGN_ATLAS.size.toFixed(1)});
        ink=smoothstep(0.25,0.6,texture(u_signText,tc).r);}
      float px=gh/max(fwidth(A),1e-5);if(!rf)ink=mix(band?0.3:0.0,ink,smoothstep(3.0,7.0,px));   // 멀면 평균(물결무늬 없이) — 옥상 글자는 판이 없어 글자 모양 그대로
      float e=min(min(v_u,len-v_u),min(t,h-t));rim=rf?0.0:1.0-smoothstep(0.05,0.09,e);
    }
    else if(ax>0){
      float A=ax==1?v_u:t,Bv=ax==1?t:v_u,LA=ax==1?len:h,LB=ax==1?h:len;   // A: 글줄 방향, B: 그 가로(m)
      float gh=LB*0.56,gw=gh*0.92,pit=gw*1.2,nC=max(1.0,floor((LA-LB*0.6)/pit)),a0=(LA-nC*pit)*0.5+(pit-gw)*0.5;
      float ga=(A-a0)/pit,ci=floor(ga),gx=fract(ga)*pit/gw,gy=(Bv-(LB-gh)*0.5)/gh;
      bool band=ci>=0.0&&ci<nC&&gy>0.0&&gy<1.0;
      if(band&&gx<1.0){   // 글자 하나 = 한글처럼 획 몇 개: 왼쪽 자음(가로획 셋 · 세로획 둘 중 몇) + 오른쪽 모음(세로획, 곁가지)
        float g=seed+z0*13.0+float(slot)*7.0+len;bool b0=hash(vec3(g,ci,1.0))<0.6,b1=hash(vec3(g,ci,2.0))<0.5,b2=hash(vec3(g,ci,3.0))<0.6,b3=hash(vec3(g,ci,4.0))<0.55,b4=hash(vec3(g,ci,5.0))<0.4,b5=hash(vec3(g,ci,6.0))<0.5;
        float X=gx,Y=gy,w=0.14;bool L=X<0.6;
        bool on=L&&(b0&&Y>0.84-w&&Y<0.84+w*0.5||b1&&Y>0.5-w*0.5&&Y<0.5+w*0.5||b2&&Y>0.12-w*0.5&&Y<0.12+w||b3&&X>0.04&&X<0.04+w*1.1&&Y>0.1&&Y<0.9||b4&&X>0.46&&X<0.46+w*1.1&&Y>0.1&&Y<0.9);
        on=on&&(b0||b1||b2)||L&&b3&&X>0.04&&X<0.04+w*1.1&&Y>0.1&&Y<0.9;   // 가로획 없이 세로획만 남지 않게
        on=on||X>0.72&&X<0.72+w*1.1&&Y>0.04&&Y<0.96||b5&&X>0.72&&X<0.97&&Y>0.46&&Y<0.46+w;   // 모음: 세로획(ㅏ · ㅣ), 곁가지
        ink=on?1.0:0.0;}
      float px=gw/3.0/max(fwidth(A),1e-5);ink=mix(band?0.35:0.0,ink,smoothstep(1.2,3.0,px));   // 멀면 평균(물결무늬 없이)
      float e=min(min(v_u,len-v_u),min(t,h-t));rim=1.0-smoothstep(0.05,0.09,e);
    }
    vec3 c=mix(mix(bg,inkC,ink),bg*0.45,rim);if(ax==0)c=bg*0.8;
    if(rf){if(ink<0.5||u_art.z<${SCHOOL_SIGN_ZOOM.toFixed(1)})discard;c=rs?vec3(0.3,0.33,0.4):vec3(0.97,0.97,0.95);}   // 줌 SCHOOL_SIGN_ZOOM 아래는 지붕 이름표가 이름을 맡아 글자를 숨긴다(u_art.z = 지금 줌) · 글자 밖은 비우고 흰 글자만(사용자 예시 사진)
    col=night?c*u_signNight*(ax>0?1.0:0.5):c*light;
  }
  else{   // walls (0) and the parapet's inner faces (2): the material slot's wall and glass
    vec4 tA=u_tA[type],tB=u_tB[type],tC=u_tC[type],tD=u_tD[type],tE=u_tE[type],tF=u_tF[type],tG=u_tG[type],F=u_mfac[slot];
    vec3 wall=u_mwall[slot],glass=u_mglass[slot];
    if(kind==2)wall*=0.96;
    int pattern=famFac&&F.x>=0.0?int(F.x+0.5):int(tC.x+0.5);   // offices take their material family's facade; the rest keep the type's
    float floorM=tA.x,bayM=famFac&&u_mbay[slot]>0.0?u_mbay[slot]:tA.y,winW=famFac&&F.y>0.0?F.y:tA.z,winH=famFac&&F.z>0.0?F.z:tA.w,gM=tB.x,litR=tB.z,gLit=tB.w;
    bool storefront=(flags&4)!=0,absU=(flags&1)!=0,noAO=(flags&8)!=0,merged=(flags&2)!=0,cA=mod(floor(v_wall.w/64.0),2.0)>0.5,cB=v_wall.w>=128.0;   // the wall's ends: a real corner of the outline (mesh flags) or just a vertex splitting a straight facade
    int fcls=int(mod(floor(v_wall.w/16.0),4.0)+0.5);   // the face's windows, decided by the mesh from what the wall looks onto: 0 every bay, 1 every other bay, 2 one narrow column in the middle (no windows at all = bays 0)
    // floors: the ground floor, then the rest fitted into the height so no window is cut by the roof
    float gEff=min(gM,H),up=H-gEff,nUp=up<floorM*0.6?0.0:max(1.0,floor(up/floorM+0.5)),fM=nUp>0.0?up/nUp:floorM;
    if(storeys>1.5){gEff=min(min(gM,H/storeys*1.5),H);up=H-gEff;nUp=storeys-1.0;fM=up/nUp;}else if(storeys>0.5){gEff=H;nUp=0.0;}   // 층수를 알면 창 줄 = 층수(mesh.mts storeyRows 와 같은 식)
    bool ground=v_z<gEff||nUp==0.0;
    float ty=ground?v_z/max(gEff,0.1):(v_z-gEff)/fM,fIdx=ground?0.0:1.0+floor(ty),fy=fract(ty),cellH=ground?gEff:fM;
    float bays=v_wall.x,len=(v_wall.y+v_wall.z*256.0)*0.05,bay=absU?bayM:(bays>0.0?len/bays:bayM);
    float tx=v_u/bay,bIdx=floor(tx),fx=fract(tx),wx=fwidth(tx),wy=fwidth(ty);
    bool solid=bays<0.5||kind==2;
    // the office's crown, belts and corners (QA1 articulation) from z16.5 on: every value a stable function of the seed
    bool art=u_art.x>0.0&&type==3&&H>=u_art.x;float artK=art?smoothstep(u_art.y-0.2,u_art.y+0.2,u_art.z):0.0;
    float beltEvery=tC.z,beltM=tC.w;if(art){float bi=floor(hash(vec3(seed,41.0,1.0))*u_artBelt.w);beltEvery=bi<0.5?u_artBelt.x:bi<1.5?u_artBelt.y:u_artBelt.z;beltM=mix(u_artDim.x,u_artDim.y,hash(vec3(seed,43.0,1.0)));}   // the pack's belt rhythms and thicknesses, one stable pick a building
    float wallMul=1.0,x0=0.5-winW*0.5,x1=0.5+winW*0.5,y0=0.5-winH*0.5,y1=0.5+winH*0.5;
    if(pattern==0){float grp=floor(tC.y+hash(vec3(seed,v_wall.w,1.0))*(tC.z-tC.y+1.0));if(bays>=4.0&&mod(bIdx,grp+1.0)==grp)solid=true;}
    else if(pattern==1){if(tC.y>0.0&&mod(bIdx,tC.y)==tC.y-1.0){wallMul=tC.z;x0=0.11;x1=0.89;y0=0.1;y1=0.78;}}
    else if(pattern==2){y0=max(y0,tC.y/cellH+0.06);if(fy*cellH<tC.y)wallMul=0.93;}
    else if(pattern==3){float mx=tC.y/bay*0.5,my=tC.y/cellH*0.5,mull=max(pulse(tx+0.5,0.5-mx,0.5+mx,wx),pulse(ty+0.5,0.5-my,0.5+my,wy));wallMul=mix(1.0,lum(wall)>0.45?0.74:0.86,mull);if(beltEvery>0.0&&mod(fIdx,beltEvery)==0.0&&fy*cellH<beltM){solid=true;wallMul=1.0;}}   // curtain wall: the glass keeps the family's window ratio (x0..y1 above); the mullion is one thin dark line on each cell boundary, the frame around the glass the wall (spandrel) colour
    else if(pattern==4){y1=0.86;y0=y1-winH;float rh=0.5*tC.y/bay;wallMul*=1.0-0.15*pulse(tx+0.5,0.5-rh,0.5+rh,wx);}   // clerestory: the type's window height under the eave; ribs centred on the bay boundaries
    if(fcls==1){if(mod(bIdx+floor(mod(v_wall.w,16.0)),2.0)>0.5)solid=true;}   // a side face: every other bay, the phase from the edge seed
    else if(fcls==2){if(bIdx!=floor(bays*0.5))solid=true;else{float hw=winW*0.3;x0=0.5-hw;x1=0.5+hw;}}   // a slab's end or a narrow face: one narrow column
    if(ground){
      if(storefront){x0=0.05;x1=0.95;y0=0.08;y1=0.88;}
      else if(tD.z>0.5){wall=u_ground[type].rgb;if(type==4)solid=true;}
      else if(pattern==3){float gy=clamp(tB.y/max(winW,0.05),0.0,0.94);y0=0.5-gy*0.5;y1=0.5+gy*0.5;}   // the lobby: the bays' glass width, as tall as the ground floor's glass share asks
    }
#ifdef WATERCOLOR
    // 수채화: 창을 다 그리지 않는다 — 몇 층 · 몇 칸만 남기고, 남긴 창은 작게, 자리와 크기를 조금씩 흔든다. 창 하나가 몇 화소뿐이면(멀면) 아예 안 그린다. 유리벽의 창살 격자도 뺀다
    float wcWin=1.0;
    if(pattern==3)wallMul=1.0;
    if(!(ground&&storefront)){
      float rowPick=hash(vec3(seed,fIdx,93.0)),pick=hash(vec3(seed,fIdx*17.0+bIdx,91.0));
      if(rowPick>0.25+WC_WIN||pick>WC_WIN+0.3*step(rowPick,0.3))solid=true;
      vec2 jit=vec2(hash(vec3(seed,bIdx*3.0+fIdx,95.0)),hash(vec3(seed,bIdx+fIdx*5.0,97.0)))-0.5;
      float sway=wcCell(vec2(v_u,v_z)*1.1+seed)-0.5,wide=min(x1-x0,0.52)*(0.85+0.3*jit.y),tall=min(y1-y0,0.5)*(0.85+0.3*jit.x),cx=0.5+jit.x*0.2+sway*0.07,cy=0.5+jit.y*0.16+sway*0.07;
      x0=cx-wide*0.5;x1=cx+wide*0.5;y0=cy-tall*0.5;y1=cy+tall*0.5;
      wcWin=1.0-smoothstep(0.2,0.42,max(wx,wy));
    }
#endif
    if(merged){float pIdx=floor(v_u/11.0+hash(vec3(seed,2.0,5.0)));wallMul*=0.96+0.08*hash(vec3(seed,pIdx,9.0));}
    if(artK>0.0){   // the top zone and the corners toned by the pack's ΔL* (lighter on dark walls, darker on light ones)
      float Yw=lum(wall*light)*wallMul,dir=lum(wall)>0.3?-1.0:1.0;
      bool inCrown=false;if(crown>0){float topH=min(H*mix(u_artTop.x,u_artTop.y,mod(seed,5.0)/4.0),u_artTop.z);inCrown=v_z>H-topH;}   // the same topH the mesh used
      if(inCrown){wallMul*=mix(1.0,dlMul(Yw,dir*mix(u_artDL.z,u_artDL.w,hash(vec3(seed,59.0,1.0)))),artK);if(artK>0.5)solid=true;}
      else if(!absU&&bays>0.0){   // corners, at the wall's real corners only: the pack's width × the building's budget share (a_bld.w high nibble, from the mesh)
        float cw=mix(u_artDim.z,u_artDim.w,hash(vec3(seed,47.0,1.0)))*float(flags>>4)/15.0;
        if((cA&&v_u<cw)||(cB&&len-v_u<cw))wallMul*=mix(1.0,dlMul(Yw,dir*mix(u_artDL.x,u_artDL.y,hash(vec3(seed,53.0,1.0)))),artK);
      }
    }
    // 1층 문(u_door): 층이 둘 이상이면 1층 창을 다 빼고, 트인 면(길 쪽 · fcls 0)마다 문 하나 — 긴 면은 약 20 m 마다 하나.
    // 단층은 창을 두고 문만 더한다. 문 크기(넓이 × 높이): 집 1.6 × 2.5 m · 아파트 공동현관 3.2 × 2.9 · 가게 · 사무실 · 공공 2.8 × 2.9 · 공장 셔터 4.5 × 3.8,
    // 멀리서는 더 크게(아래 far). 문 위에 차양 띠(집은 좁은 처마)
    float doorK=0.0,doorIn=0.0,doorDu=0.0,doorH=0.0,doorW=0.0,doorCell=0.0,canK=0.0;
    if(u_door>0.5&&kind==0&&ground){
      if(nUp>0.0)solid=true;
      float uw=max(fwidth(v_u),1e-4),zw=max(fwidth(v_z),1e-4);
      float far=smoothstep(0.12,0.4,uw);   // 멀리서(평소 확대 — 1 px 가 0.4 m 쯤): 문을 화면 18 px 폭 · 1층 높이의 8할까지 키운다(세 배까지)
      float dw0=type==4?4.5:type==0?1.6:type==1?3.2:2.8,dwFar=dw0*clamp(18.0*uw/dw0,1.0,3.0);
      doorH=min(mix(type==4?3.8:type==0?2.5:2.9,gEff*0.8,far),gEff-0.3);
      if(fcls==0&&bays>0.5&&doorH>1.5&&(absU||len>=dw0+1.2)){   // 문을 놓을 수 있는지는 원래 문 너비로(멀리서 키운 너비로 재면 줌을 낮출 때 문이 사라지고 벽만 남는다)
        float span=absU?20.0:len/max(1.0,floor(len/20.0+0.5)),cell=floor(v_u/span),cu=v_u-cell*span;
        float dw=max(dw0,min(dwFar,span-1.2));   // 키운 너비는 그 칸의 폭 안까지(모서리와 60 cm 씩)
        float cx=span*(0.5+(hash(vec3(seed,cell+mod(v_wall.w,16.0)*7.0,61.0))-0.5)*max(0.0,1.0-2.0*(dw+1.0)/span));   // 칸 안 어디쯤(모서리와 1 m 띄움)
        float du=abs(cu-cx),fr=max(0.18,1.5*uw);   // 틀 18 cm(멀면 1.5 px)
        doorK=(1.0-smoothstep(dw*0.5-uw,dw*0.5+uw,du))*(1.0-smoothstep(doorH-zw,doorH+zw,v_z));
        doorIn=(1.0-smoothstep(dw*0.5-fr-uw,dw*0.5-fr+uw,du))*(1.0-smoothstep(doorH-fr-zw,doorH-fr+zw,v_z));
        float cw=dw*0.5+(type==0?0.2:0.45),c0=doorH+0.06,c1=c0+(type==0?0.28:0.5);
        if(c1<gEff)canK=(1.0-smoothstep(cw-uw,cw+uw,du))*smoothstep(c0-zw,c0+zw,v_z)*(1.0-smoothstep(c1-zw,c1+zw,v_z));
        doorDu=du;doorW=dw;doorCell=cell;
      }
    }
    float cov=solid?0.0:pulse(tx,x0,x1,wx)*pulse(ty,y0,y1,wy);
#ifdef WATERCOLOR
    cov*=wcWin;
    // 가까울 때만: 남긴 창에 가는 창살 하나와 창턱 그늘 — 손으로 그린 창
    float wcNear=solid?0.0:1.0-smoothstep(0.12,0.35,max(fwidth(v_u),fwidth(v_z))),wcFx=fract(tx),wcFy=fract(ty);
    float wcFrame=wcNear*wcWin*max(0.3*(1.0-smoothstep(0.4,1.2,abs(wcFx-(x0+x1)*0.5)/max(wx,1e-4)))*pulse(wcFy,y0,y1,wy),0.26*pulse(wcFy,y0-0.08,y0-0.01,wy)*pulse(wcFx,x0-0.05,x1+0.05,wx));
#endif
    // ambient occlusion: the base, and the corners of fitted walls
    float ao=1.0;
    if(!noAO){ao-=u_ao.x*(1.0-smoothstep(0.0,u_ao.y,v_z));if(!absU&&bays>0.0){float d=min(cA?v_u:1e3,cB?len-v_u:1e3);ao-=0.6*u_ao.x*(1.0-smoothstep(0.0,u_ao.y*1.2,d));}}
    float stK=storefront?1.0:fcls==0&&bays>0.5?0.45:0.0;   // 밤: 길 불빛(가로등 · 가게)이 벽 아래를 데운다 — 가게 벽은 다, 트인 면(길 쪽)은 반쯤, 옆 · 뒤 · 맞붙은 면은 안, 높이 오를수록 옅게
    vec3 stUp=night?u_nightUp.rgb*(stK*exp(-v_z/max(u_nightUp.w,0.1))):vec3(0.0);
    vec3 wallC=wall*wallMul*(light+stUp)*ao;
    // glass by day: its own diffuse range (linear), the sky mixed in by height and face, one broad fixed band a face; by night dark
    vec3 glassC;
    if(night)glassC=glass*(0.85+0.15*k)*u_lightCol;
    else{
      glassC=glass*mix(u_refl.x,u_refl.y,k);
      float zr=clamp((v_z/max(H,1.0)-u_reflH.x)/max(u_reflH.y-u_reflH.x,0.01),0.0,1.0),fs=mix(u_reflH.z,u_reflH.w,hash(vec3(seed,v_wall.w,23.0)));   // the pack's height range and face strengths
      float mixAmt=min(u_reflB.x,mix(u_refl.z,u_refl.w,zr)*fs*F.w);
      glassC=mix(glassC,mix(u_sky[0],u_sky[1],zr),mixAmt);
      // one broad band a face, bandDeltaLStar brighter than the glass beside it on the screen (scaled by the family's reflection), fixed to the face
      if(!absU&&bays>0.0&&u_reflD.y>0.0){float bw=mix(u_reflB.y,u_reflB.z,hash(vec3(seed,v_wall.w,29.0))),bc=hash(vec3(seed,v_wall.w,31.0))*(1.0-bw)+bw*0.5;if(abs(v_u/max(len,0.1)-bc)<bw*0.5)glassC*=dlMul(lum(glassC),mix(u_reflD.x,u_reflD.y,hash(vec3(seed,v_wall.w,37.0)))*F.w);}
    }
    // night: the lit mask (the type's own ratios when it has them, never outside the day window), the floor's share,
    // runs of lit bays cut, brightness tiers; far away the lit share blends to its mean (no shimmer)
    vec3 litC=vec3(0.0);float covLit=0.0,litV=0.0,litMix=0.0,E=0.0;
    if(LIT_ON){   // 낮에는 건너뛴다 — 곱하는 몫(litV)이 0 이라 색이 같다(벽 셈의 약 1/5)
    float lx0=x0,lx1=x1,ly0=y0,ly1=y1;
    if(tF.x>0.0&&!(ground&&storefront)){lx0=max(x0,0.5-tF.x*0.5);lx1=min(x1,0.5+tF.x*0.5);ly0=max(y0,0.5-tF.y*0.5);ly1=min(y1,0.5+tF.y*0.5);}
    covLit=(solid||lx1<=lx0||ly1<=ly0)?0.0:pulse(tx,lx0,lx1,wx)*pulse(ty,ly0,ly1,wy);
    float litRatio=ground?gLit:litR;if(v_misc.y>0.5&&storeys<0.5)litRatio=v_misc.y/255.0;else if(storeys>0.5&&mod(v_misc.w,128.0)>=64.0)litRatio=u_litLand;   // 층수가 있으면 땅 쓰임 불빛 비율은 a_misc.w 의 64 비트 + 팩 값 하나(mesh.mts litLand)
    litRatio*=ground?u_nightK.z:u_nightK.x;   // 밤 불빛(팩 night.lights): 켜진 몫 ×
    float pr=min(litRatio*mix(tE.z,tE.w,hash(vec3(seed,fIdx,3.0))),ground?u_nightK.w:u_nightK.y);   // (층마다 곱한 뒤의 상한: 끄면 1)
    float isLit=hash(vec3(seed,fIdx*131.0+bIdx,7.0))<pr?1.0:0.0;
    if(isLit>0.5&&tF.z>0.0){float run=0.0;for(float j=1.0;j<=3.0;j+=1.0)run+=hash(vec3(seed,fIdx*131.0+bIdx-j,7.0))<pr?1.0:0.0;if(run>=tF.z)isLit=0.0;}
    float litPx=(ly1-ly0)*cellH/max(fwidth(v_z),1e-5);litMix=smoothstep(u_lodPx.x,u_lodPx.y,litPx);
    litV=night?mix(min(1.0,pr),isLit,litMix):0.0;
    float h2=hash(vec3(seed,bIdx*7.0+fIdx,11.0));litC=h2<tD.x?u_lit[0]:h2<tD.y?u_lit[1]:u_lit[2];litC=mix(u_litMean[type],litC,litMix);
    E=ground?tE.y:tE.x;float h3=hash(vec3(seed,bIdx*13.0+fIdx,17.0));
    E*=tG.w>0.0?(h3<tG.w?tG.x:h3<tF.w?tG.y:tG.z):mix(0.72,1.08,h3);   // three tiers when the type has them, else each window its own
    }
    col=mix(wallC,glassC,cov);
#ifdef WATERCOLOR
    col*=1.0-wcFrame;
#endif
    if(LIT_ON)col=mix(col,litC*E,min(1.0,covLit*litV*(1.0+u_nightF.x*(1.0-litMix))));   // (밤 불빛: 멀리서 창 평균으로 섞일 때 그 몫을 키운다 — 넓게 본 동네도 켜진 것처럼)
    if(doorK>0.0||canK>0.0){   // 문: 틀은 벽과 반대 밝기(밝은 벽엔 짙은 틀 · 어두운 벽엔 흰 틀), 안은 종류마다 — 집 칠한 철문(빨강 · 초록 · 남색 · 밤색, 손잡이 밝은 점) ·
      // 공장 밝은 은색 셔터(가로 줄) · 아파트 · 가게 · 사무실 · 공공 밝은 유리문(가운데 세로 틀, 밤엔 환히 켜짐). 차양: 집 짙은 처마(밤엔 문등) · 아파트 흰 콘크리트 · 가게 · 공공 천 색 · 공장 노랑 · 검정 빗금
      float hd=hash(vec3(seed,doorCell+mod(v_wall.w,16.0)*7.0,67.0)),uw=max(fwidth(v_u),1e-4);
      vec3 frameC=(lum(wall)<0.42?vec3(0.92,0.90,0.85):vec3(0.14,0.15,0.16))*light,inC,canC;
      if(type==0){inC=(hd<0.3?vec3(0.60,0.11,0.09):hd<0.55?vec3(0.09,0.35,0.22):hd<0.8?vec3(0.11,0.19,0.42):vec3(0.36,0.19,0.09))*light;
        inC=mix(inC,vec3(0.95,0.85,0.55)*light,(1.0-smoothstep(0.07,0.07+uw,abs(doorDu-doorW*0.3)))*(1.0-smoothstep(0.07,0.07+uw,abs(v_z-1.05))));}
      else if(type==4){inC=vec3(0.72,0.74,0.75)*light*(1.0-0.3*pulse(fract(v_z/0.25),0.0,0.22,fwidth(v_z/0.25)));}
      else{inC=night?litC*tE.y*1.4:mix(glassC,vec3(0.55,0.74,0.86)*light,0.6);inC=mix(inC,frameC,pulse(doorDu,0.0,0.06,uw));}
      if(type==0)canC=night?u_lit[0]*1.3:vec3(0.20,0.19,0.18)*light;
      else if(type==1)canC=vec3(0.95,0.95,0.93)*light;
      else if(type==4)canC=pulse(fract((v_u+v_z)/0.6),0.0,0.5,fwidth((v_u+v_z)/0.6))>0.5?vec3(0.95,0.76,0.10)*light:vec3(0.10,0.10,0.10)*light;
      else canC=(hd<0.3?vec3(0.78,0.16,0.13):hd<0.55?vec3(0.06,0.46,0.46):hd<0.8?vec3(0.12,0.24,0.52):vec3(0.90,0.50,0.12))*light;
      if(night&&type!=0)canC=mix(canC,u_lit[0],0.35);
      col=mix(col,mix(frameC,inC,doorIn),doorK);
      col=mix(col,canC,canK);
    }
  }
  if(u_debug>0.5){vec3 d=kind==0?vec3(0.6):kind==1?vec3(0.2,0.7,0.2):kind==2?vec3(0.9,0.1,0.1):kind==3?vec3(0.1,0.3,0.9):kind==4?vec3(1.0,0.6,0.1):vec3(0.9,0.1,0.9);col=d*(0.6+0.4*k);
    if(u_debug>1.5)col=vec3(max(0.0,-n.z),abs(n.x)*0.5+abs(n.y)*0.5,max(0.0,n.z));   // 2: the normal (blue up, green sideways, red down)
    if(u_debug>2.5)col=vec3(fract(v_z/10.0),v_z/max(H,1.0),H>0.0?1.0:0.0);   // 3: height
    if(u_debug>3.5)col=vec3(hash(vec3(float(slot),1.0,2.0)),hash(vec3(float(slot),3.0,4.0)),hash(vec3(float(slot),5.0,6.0)))*(0.6+0.4*k);}   // 4: the material / roof slot
#ifdef SKIN
  if(kind==4||kind==0||kind==1)col=mix(col,skin(col,u_sign[0]*(night?0.95:0.62),mod(seed,97.0)),kind==4&&slot==1?0.55:1.0);   // 밝은 조각(색 칸 1 — 흰 장갑 · 상아 · 뼈)은 옅게
#endif
#ifdef WATERCOLOR
  col=watercolor(col,kind,H,seed,night);
#endif
  o=vec4(toSrgb(col),1.0);
}
void main(){
  float wz=fwidth(v_z),wu=fwidth(v_u);
  if(u_xv.w<0.5){shade();return;}
  // the glass pass (train canvas): only where the building hides a station or a train — the building at u_xa.x over what the
  // train canvas drew there, its outline (corners, the roof line, the parapet) nearly solid so it keeps its shape
  float f=xray();if(f<0.01)discard;
  shade();
  int kind=int(v_kind+0.5);float a=u_xa.x;
  if(kind==0||kind==6){float H=(v_misc.z+mod(v_misc.w,64.0)*256.0)*0.1,len=(v_wall.y+v_wall.z*256.0)*0.05;bool absU=(int(v_bld.w+0.5)&1)!=0;
    float dz=(H-v_z)/max(wz,1e-4),du=absU?1e4:min(v_u,len-v_u)/max(wu,1e-4);a=mix(u_xa.y,a,smoothstep(u_xa.z,u_xa.z+1.0,min(dz,du)));}
  else if(kind==2)a=u_xa.y;
  a=mix(1.0,a,f);o=vec4(o.rgb*a,a);
}`;


function compile(gl:WebGL2RenderingContext, vs:string, fs:string):Prog {
  const sh = (t:number, src:string) => { const x = gl.createShader(t)!; gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error('city-build shader: ' + gl.getShaderInfoLog(x)); return x };
  const p = gl.createProgram()!; const a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); gl.deleteShader(a); gl.deleteShader(b);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error('city-build link: ' + gl.getProgramInfoLog(p));
  wirePaper(gl, p);
  const u = new Proxy({} as Record<string, WebGLUniformLocation | null>, { get: (o, k:string) => k in o ? o[k] : (o[k] = gl.getUniformLocation(p, k)) }) as Uniforms;
  return { p, u };
}

// a built tile's size in memory (one copy): its vertex and index bytes — 깊이 도형(depth)은 넣지 않는다: 이 값으로 버릴 타일을 고르니 보이는 타일이 전과 같게
const meshBytes = (m:Built) => m.verts.byteLength + m.idx.byteLength + (m.inst ? Object.values(m.inst).reduce((n, b) => n + b.byteLength, 0) : 0) + (m.models ? m.models.data.byteLength : 0);

// the through list (web/city/through_buildings.mjs, or opts.through: [{id, lng, lat, line, railM}]) as the builders want it: osm id → its crossing points
function throughIndex(list:unknown[] | null | undefined) {
  const byId = new Map<number, ThroughPoint[]>(), byRing = new Map<string, ThroughPoint[]>();
  for (const e of (list || []) as (ThroughItem | null)[]) {
    if (!e || !Number.isFinite(+e.lng) || !Number.isFinite(+e.lat)) continue;
    const r:ThroughPoint = { lng: +e.lng, lat: +e.lat, railM: Number.isFinite(+e.railM) ? +e.railM : 11, line: e.line || '', path: Array.isArray(e.path) && e.path.length >= 2 ? e.path : null };   // path: the deck's way through it (lng/lat points) — only the walls it crosses open
    if (Number.isFinite(+e.id)) { let a = byId.get(+e.id); if (!a) byId.set(+e.id, a = []); a.push(r) }
    if (e.ring) { let a = byRing.get(String(e.ring)); if (!a) byRing.set(String(e.ring), a = []); a.push(r) }   // "z/x/y/feature/ring": the exact outline in the tile version the list was made from (several stretches can cross one outline)
  }
  return { byId, byRing, size: byId.size + byRing.size };
}

const DETAIL_Z = 18;   // 조선 인스턴스의 가까이 디테일(처마 밑면 · 끝 두께 · 망와 · 기단 · 계단): 이 줌부터. 템플릿에 들어 있어 타일 메모리는 그대로
// 조선의 인스턴스 종류 (city_hanok.mjs): 정점 셰이더, 템플릿(far · near 색인 범위), 기록의 속성 [위치, 개수, 형식(0 f32 · 1 u8), 바이트 위치]
const INST:Record<InstKind, { vs:string; tpl:(P:ResolvedPack) => InstShape; attrs:[number, number, number, number][] }> = {
  skirt: { vs: VS_SKIRT, tpl: P => { const T = (cityPart('hanok') as unknown as HanokPart).skirtTemplate((P.hanok as HanokSpec | null)?.tall?.skirtGroup?.rows || [0, .55, 1]); return { ...T, far: T.lo, near: [T.grid[0], T.grid[1] + T.edge[1]], nearPhone: T.grid } }, attrs: [[1, 4, 0, 0], [2, 2, 0, 16], [3, 4, 1, 24], [4, 4, 1, 28]] },
  roof: { vs: VS_ROOF, tpl: () => (cityPart('hanok') as unknown as HanokPart).roofTemplate(), attrs: [[1, 4, 0, 0], [2, 4, 0, 16], [3, 4, 0, 32], [4, 2, 0, 48], [5, 4, 1, 56], [6, 4, 1, 60]] },
  box: { vs: VS_BOX, tpl: () => (cityPart('hanok') as unknown as HanokPart).boxTemplate(),
 attrs: [[1, 4, 0, 0], [2, 4, 0, 16], [3, 4, 1, 32], [4, 4, 1, 36]] },
};

// ── the layer ────────────────────────────────────────────────────────────────────────────────────
// x-ray 유리의 흐림 폭: [가로, 세로](화면 -1~1 자리 — 셰이더의 fe 와 같은 셈), 캔버스 픽셀. 거르는 상자가 이보다 좁으면 흐려지는 자리의 유리가 빠진다
export function xrayFeather(px:number, w:number, h:number, cssW:number):[number, number, number] {
  const f = px * (w / Math.max(1, cssW || w));
  return [f * 2 / Math.max(1, w), f * 2 / Math.max(1, h), f];
}
// 길이가 같은 두 바이트 배열이 같은가(길이는 4의 배수 — 네 바이트씩 본다)
export function sameBytes(one:Uint8Array<ArrayBuffer>, two:Uint8Array<ArrayBuffer>):boolean {
  const left = new Uint32Array(one.buffer, one.byteOffset, one.length >> 2), right = new Uint32Array(two.buffer, two.byteOffset, two.length >> 2);
  for (let at = 0; at < left.length; at++) if (left[at] !== right[at]) return false;
  return true;
}
// x-ray 상자마다 흐림 폭까지 닿는 칸에 번호를 적는다(한 픽셀 여유). cells 는 XR_GW × XR_GH × XR_N 칸, 돌려주는 값은 쓴 겹 수(가장 많이 겹친 칸)
export function xrayCells(boxes:ArrayLike<number>, count:number, feather:readonly [number, number], w:number, h:number, cells:Uint8Array):number {
  const used = new Uint8Array(XR_GW * XR_GH), padX = feather[0] + 2 / w, padY = feather[1] + 2 / h;
  const at = (v:number, n:number) => Math.min(n - 1, Math.max(0, Math.floor((v * .5 + .5) * n)));
  cells.fill(0); let layers = 0;
  for (let i = 0; i < count; i++) {
    const left = boxes[i * 4]! - padX, low = boxes[i * 4 + 1]! - padY, right = boxes[i * 4 + 2]! + padX, high = boxes[i * 4 + 3]! + padY;
    if (right < -1 || left > 1 || high < -1 || low > 1) continue;
    const x1 = at(right, XR_GW), y1 = at(high, XR_GH);
    for (let y = at(low, XR_GH); y <= y1; y++) for (let x = at(left, XR_GW); x <= x1; x++) {
      const c = y * XR_GW + x, k = used[c]!++; cells[k * XR_GW * XR_GH + c] = i + 1; if (k >= layers) layers = k + 1;
    }
  }
  return layers;
}
export class CityBuildings {
  // 필드는 선언만(declare — 실행 코드 없음, 값은 constructor · 쓰는 곳이 넣는다)
  declare id:string; declare type:'custom'; declare renderingMode:'3d';
  declare opts:CityBuildingsOptions; declare phone:boolean; declare P:ResolvedPack;
  declare on:boolean; declare tone:string; declare theme:Theme; declare maxHeight:number; declare night:{ lights?:boolean } | undefined; declare lowRise:LowRise | null;
  declare tiles:Map<string, TileEntry>; declare visible:TileEntry[]; declare ctx:Map<WebGL2RenderingContext, GlCtx>; declare frame:number; declare now:number;
  declare timer:ReturnType<typeof setTimeout> | 0; declare growing:boolean;
  declare maxTiles:number; declare maxBytes:number; declare over:Map<string, number>;   // over: 화면 안인데 한도 때문에 버린 타일 → 그때 크기(farFirstDrops)
  declare palette:Palette | null; declare stats:Stats;
  declare useWorker:boolean; declare workers:BuildWorker[] | null;
  declare basePack:MeshPack; declare heritage:boolean; declare passageLift:boolean;   // basePack: 모드가 준 팩(기념물 자리 비우기를 덧붙이기 전)
  declare debug:number; declare lodHi:number; declare cull:'cw' | 'ccw' | 'none'; declare noCull:boolean; declare skipDraw:boolean; declare runs:number[];
  declare M64:Float64Array; declare M32:Float32Array; declare through:ReturnType<typeof throughIndex>; declare bldTiles:unknown;   // bldTiles: 지금 읽는 건물 source 'bld' 의 타일 관리자(바뀌면 다시 짓는다)
  declare map:MapLibreMap | null; declare gl:WebGL2RenderingContext | undefined;
  declare signAtlas:SignAtlas | undefined; declare signTex:WeakMap<WebGL2RenderingContext, WebGLTexture> | undefined;
  declare nameAtlas:NameAtlas | null | undefined; declare nameTex:WeakMap<WebGL2RenderingContext, { t:WebGLTexture; ver:Int32Array }> | undefined; declare nameBuf:Float32Array | undefined;
  declare xrayIn:XrayTarget[] | null | undefined; xrayOn = true; glassWait = false; declare xr:Xray | null | undefined; declare xrSeen:Map<string, number> | undefined; declare xrCells:Uint8Array<ArrayBuffer> | undefined; declare xrSpare:Uint8Array<ArrayBuffer> | undefined; xrTurn = 0; declare xrTex:WeakMap<WebGL2RenderingContext, { t:WebGLTexture; turn:number; layers:number }> | undefined;
  constructor(opts:CityBuildingsOptions = {}) {
    this.id = 'city-buildings'; this.type = 'custom'; this.renderingMode = '3d';
    this.opts = opts; this.phone = !!opts.phone; this.basePack = (opts.stylePack || SEOUL_CITY_STYLE) as MeshPack; this.heritage = false; this.passageLift = false; this.P = resolvePack(this.basePack);
    this.on = false; this.tone = 'simcity'; this.theme = 'light'; this.maxHeight = Infinity; this.lowRise = null;
    this.tiles = new Map(); this.visible = []; this.ctx = new Map(); this.frame = 0; this.now = 0; this.timer = 0; this.growing = false;
    this.maxTiles = this.phone ? 18 : 40; this.maxBytes = this.phone ? 56e6 : Infinity; this.over = new Map(); this.palette = null; this.stats = { built: 0, buildMs: 0, verts: 0 };
    this.useWorker = opts.worker !== false && typeof Worker !== 'undefined' && !opts.classify; this.workers = null;   // builds run in web/city/worker.mts (a classify function cannot cross into one: main thread then)
    this.debug = 0; this.lodHi = LOD_HI; this.cull = 'cw'; this.noCull = false; this.skipDraw = false; this.runs = [];   // dev knobs: kind colours, culling, LOD, draw calls off (JS cost alone)
    this.M64 = new Float64Array(16); this.M32 = new Float32Array(16);
    this.through = throughIndex(opts.through || THROUGH_LIST);   // osm id → the points where the viaduct crosses it (opts.through overrides the shipped list)
  }
  onAdd(map:MapLibreMap, gl:WebGL2RenderingContext) { this.map = map; this.gl = gl }   // (programs compiled on first draw: the city may never be switched on — 2026-10-10 첫 화면이 늦게 떴다)
  onRemove(map:MapLibreMap, gl:WebGL2RenderingContext) { for (const [g, c] of this.ctx) { for (const t of this.tiles.values()) this.free(g, t); g.deleteProgram(c.color.p); if (c.village) g.deleteProgram(c.village.p); for (const prog of c.watercolor?.values() ?? []) g.deleteProgram(prog.p); g.deleteProgram(c.depth.p); if (c.depthSlim) g.deleteProgram(c.depthSlim.p) } this.ctx.clear(); this.map = null }
  // on/off, tone 'simcity' | 'coaster'(팩의 modes 항목), 'light' | 'dark', maxHeight (m; the coaster's towers are rides, not buildings)
  set(o:SetOptions) {
    // 문화유산 모델을 넣는 모드(heritage — 모드 설정 city.heritage)에서는 모드가 준 팩(basePack)에 기념물 자리 비우기를 덧붙여 쓴다(monuments.mts 머리)
    // 길이 밑으로 지나는 건물 띄우기(passageLift — 실폭도로가 그 길을 그린다 · 2026-12-15 부터 모든 도시 모드)도 팩에 덧붙여 바뀌면 다시 짓는다
    if (o.pack || o.heritage != null || o.passageLift != null) { if (o.pack) this.basePack = o.pack; if (o.heritage != null) this.heritage = o.heritage; if (o.passageLift != null) this.passageLift = o.passageLift;
      const kept = this.heritage ? withMonumentHides(this.basePack, MONUMENT_KEEP) : this.basePack, want = this.passageLift ? withPassageLift(kept) : kept; if (want !== this.P.pack) this.setPack(want) }
    if (o.on != null) this.on = o.on; if (o.xray != null) this.xrayOn = o.xray; if (o.tone) this.tone = o.tone; if (o.theme) this.theme = o.theme; if (o.maxHeight != null) this.maxHeight = o.maxHeight; if (o.night) this.night = o.night; if (o.lowRise !== undefined) this.lowRise = o.lowRise && o.lowRise.maxHeightM > 0 ? o.lowRise : null;   // night: {lights} 밤 불빛 켬(팩 night.lights)
    this.palette = null; this.map?.triggerRepaint();
  }
  // another style pack (조선 모드 ↔ 심시티): every tile built again with it; a build already in a worker comes back to no tile and is dropped
  setPack(pack:MeshPack) {
    this.P = resolvePack(pack); this.palette = null;
    for (const e of this.tiles.values()) for (const gl of this.ctx.keys()) this.free(gl, e);
    this.tiles.clear(); this.visible = []; this.over.clear();
    for (const w of this.workers || []) w.postMessage({ type: 'pack', pack, through: this.through });
  }
  // 이 모드가 건물을 유리로 바꾸나: 그러면 열차 캔버스에도 색 도형이 있어야 한다(유리와 가림이 한 벌을 같이 쓴다)
  get glassy() { return this.xrayOn && !!this.P.xray }
  // 깊이 도형도 지을까: 컴퓨터가 기본 모드에서 미리 짓는 타일에는 안 붙인다(안 쓰는 채로 JS 메모리만 는다)
  get wantDepth() { return !this.glassy && (this.on || this.phone) }
  shown() { return this.on && this.canShow() }
  // 켜면 보일 줌 · 지도인가(켜짐은 묻지 않는다)
  canShow() {
    if (!this.map) return false;
    if (this.map.getZoom() < cityMinZoom(this.phone)) return false;   // phones: a little later than the desktop (the far fade keeps it light)
    return !this.map.getLayer('bm-bld') || this.map.getLayoutProperty('bm-bld', 'visibility') !== 'none';
  }
  // 미리 짓기(꺼져 있을 때 · 본체가 지도가 쉴 때 부른다): 켜면 보일 타일을 그리지 않고 짓기만 해 둔다 — 모드를 누르면 다 지은 것을
  // 올리기만 한다(덕배 2026-10-12: 전환 때 '건물 짓는 중' 2~3초). 한도(maxTiles · 휴대폰 maxBytes · 먼 타일 빼기)는 켜졌을 때와 같다
  prebuild(map:MapLibreMap) {
    if (this.on) return false;
    this.map = map;   // (지도에 아직 안 올린 층: onAdd 전에도 타일 관리자를 읽는다)
    if (!this.canShow()) return false;
    this.frame++; this.collect(); return true;
  }
  animating() { return this.growing }
  // 모드 바꾸는 중 게이지(본체): 지난 그리기에서 보인 z14 타일 중 다 지은 수 / 전체
  progress() {
    let ready = 0, total = 0;
    for (const e of this.tiles.values()) if (e.used === this.frame) { total++; if (e.state === 'ready') ready++ }
    return { ready, total };
  }
  context(gl:WebGL2RenderingContext):GlCtx {
    let c = this.ctx.get(gl);
    if (!c) { c = { color: compile(gl, VS, FS), depth: compile(gl, VS, FS_DEPTH), inst: {}, tpl: {} }; this.ctx.set(gl, c) }
    return c;
  }
  // 건물 색 프로그램: 팩이 게임 마을(village)이면 그 무늬를 켠 것을 처음 그릴 때 짓는다
  colorProg(gl:WebGL2RenderingContext, C:GlCtx):Prog { const paint = this.P.pack.watercolor; if (paint) { const made = C.watercolor ??= new Map(); let prog = made.get(paint); if (!prog) made.set(paint, prog = compile(gl, paint.lines ? watercolorShader(VS, paint) : VS, watercolorShader(FS, paint))); return prog }   // 그림체(팩의 watercolor 묶음)마다 하나 — 한 칸이면 스케치 ↔ 수채화를 바로 오갈 때 앞 모드 셰이더가 남는다(2026-12-27)
    return this.P.pack.village ? (C.village ||= compile(gl, VS, villageShader(FS))) : this.P.pack.hanok ? (C.hanok ||= compile(gl, VS, hanokShader(FS))) : C.color }
  // an instance kind's template in this context (again when the pack's shape of it changes)
  template(gl:WebGL2RenderingContext, C:GlCtx, kind:InstKind):GlTemplate {
    const T = INST[kind].tpl(this.P), key = Array.from(T.verts).join(',');
    if (C.tpl[kind]?.key === key) return C.tpl[kind];
    if (C.tpl[kind]) { gl.deleteBuffer(C.tpl[kind].vbo); gl.deleteBuffer(C.tpl[kind].ibo) }
    const vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, T.verts, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, T.idx, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return (C.tpl[kind] = { key, vbo, ibo, far: T.far, near: T.near, nearPhone: T.nearPhone || T.near, detail: T.detail || T.near });
  }
  // ── tiles ──
  // the canonical z14 tiles the map is showing: meshes for those we have, builds queued for the rest
  collect() {
    // 건물은 지도 건물 source 'bld'(map/buildings.mts — 수도권 국토부 · 그 밖 OpenFreeMap) 타일, 땅 쓰임새(landuse)는 바탕 'ofm' 타일에서.
    // 모드가 바뀌어 'bld' 를 갈아 끼우면(타일 관리자가 다른 것) 지은 타일을 다 버리고 다시 짓는다 — Worker 에서 돌아오는 옛 일은 버려진다(setPack 과 같다)
    const map = this.map!, tm = map.style?.tileManagers?.ofm, bm = map.style?.tileManagers?.bld; this.visible = [];
    if (!tm || !bm) return;
    if (bm !== this.bldTiles) { if (this.bldTiles) { for (const e of this.tiles.values()) for (const gl of this.ctx.keys()) this.free(gl, e); this.tiles.clear() } this.bldTiles = bm }
    const bldByKey = new Map<string, Tile>();
    try { for (const id of bm.getRenderableIds()) { const tile = bm.getTileByID(id), cz = tile?.tileID.canonical; if (tile && cz) bldByKey.set(cz.z + '/' + cz.x + '/' + cz.y, tile) } } catch { return }
    const maxz = map.getSource('ofm')?.maxzoom ?? 14, seen = new Set(), c = map.getCenter(), cm = [c.lng / 360 + .5, .5 - Math.log(Math.tan(Math.PI / 4 + c.lat * RAD / 2)) / (2 * Math.PI)];
    const far = this.phone ? this.farLimit(map.getZoom())[1] / (EARTH * Math.cos(c.lat * RAD)) : Infinity;   // phones: tiles wholly beyond the far fade are not built
    let ids; try { ids = tm.getRenderableIds() } catch { return }
    let queued = false; const held:{ key:string; prio:number }[] = [];
    for (const id of ids) {
      const tile = tm.getTileByID(id); if (!tile) continue; const cz = tile.tileID.canonical;
      if (cz.z !== maxz) continue;
      const key = cz.z + '/' + cz.x + '/' + cz.y; if (seen.has(key)) continue; seen.add(key);
      let e = this.tiles.get(key);
      const n = 2 ** cz.z, prio = Math.hypot((cz.x + .5) / n - cm[0]!, (cz.y + .5) / n - cm[1]!);
      if (!e && this.over.has(key)) { held.push({ key, prio }); continue }   // 한도로 버린 타일: 자리가 나야 다시 짓는다(아래 readmitHeld)
      if (!e) {
        const btile = bldByKey.get(key);
        if (!tile.latestFeatureIndex?.rawTileData || !btile?.latestFeatureIndex?.rawTileData) continue;   // no data yet (or an empty tile) — 건물 타일도 와야 짓는다
        if (far < Infinity) { const n = 2 ** cz.z, dx = Math.max(cz.x / n - cm[0]!, 0, cm[0]! - (cz.x + 1) / n), dy = Math.max(cz.y / n - cm[1]!, 0, cm[1]! - (cz.y + 1) / n); if (Math.hypot(dx, dy) > far) continue }
        e = { key, z: cz.z, x: cz.x, y: cz.y, state: 'queued', tile, btile, builder: null, mesh: null, gpu: new Map(), readyAt: 0, used: 0, prio: 0 };
        this.tiles.set(key, e); queued = true;
      }
      e.used = this.frame;
      e.prio = prio;
      if (e.state === 'ready') this.visible.push(e); else queued = true;
    }
    if (queued) this.schedule();
    // least recently seen first, down to maxTiles and (phones) maxBytes of mesh: a 조선 tile is ~4× a 심시티 one, and the
    // phone tab was killed (reloaded) holding 18 of them on two canvases (2026-10-09)
    let bytes = 0; for (const e of this.tiles.values()) bytes += e.bytes || 0;
    if (this.tiles.size > this.maxTiles || bytes > this.maxBytes) {
      const old = [...this.tiles.values()].filter(e => e.used !== this.frame).sort((a, b) => a.used - b.used);
      for (const e of old) {
        if (this.tiles.size <= this.maxTiles && bytes <= this.maxBytes) break;
        for (const gl of this.ctx.keys()) this.free(gl, e); this.tiles.delete(e.key); bytes -= e.bytes || 0;
      }
    }
    // 화면 안 타일만으로도 넘으면(레트로 먹골 휴대폰 화면 안 47.6 MB — 2026-12-15) 위의 흐름은 지울 것이 없다: 중심에서 먼 타일부터 버리고 기억한다
    for (const k of this.over.keys()) if (!seen.has(k)) this.over.delete(k);   // 화면을 벗어난 것은 잊는다(돌아오면 처음처럼 짓는다)
    const inView = [...this.tiles.values()].filter(e => e.used === this.frame), drops = farFirstDrops(inView, this.maxBytes);
    if (drops.length) {
      for (const e of drops) { for (const gl of this.ctx.keys()) this.free(gl, e); this.tiles.delete(e.key); this.over.set(e.key, e.bytes || 0) }
      const gone = new Set(drops); this.visible = this.visible.filter(e => !gone.has(e));
    } else if (held.length) {
      const known = inView.every(e => e.state === 'ready') ? inView.reduce((sum, e) => sum + (e.bytes || 0), 0) : null;
      const back = readmitHeld(held, this.over, known, this.maxBytes);
      for (const k of back) this.over.delete(k);
      if (back.length) this.map?.triggerRepaint();   // 다음 프레임 collect 가 짓기에 넣는다
    }
  }
  schedule() { if (!this.timer) this.timer = setTimeout(() => this.work(), 1) }
  // the build workers (one; two on a roomy desktop), started on first use; any failure falls back to main-thread slices
  startWorkers() {
    if (this.workers) return this.workers.length > 0;
    this.workers = []; if (!this.useWorker) return false;
    const n = !this.phone && typeof navigator !== 'undefined' && navigator.hardwareConcurrency >= 6 ? 2 : 1;
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./worker.mts', import.meta.url), { type: 'module' }) as BuildWorker;
        w.busy = null; w.onmessage = ev => this.onWorker(w, ev.data); w.onerror = ev => { console.warn('city-build: worker failed, building on the main thread', ev.message || ev); this.dropWorkers() };
        w.postMessage({ type: 'pack', pack: this.P.pack, through: this.through }); this.workers.push(w);
      }
    } catch (e) { console.warn('city-build: no worker', e); this.dropWorkers() }
    return this.workers.length > 0;
  }
  dropWorkers() { for (const w of this.workers || []) { try { w.terminate() } catch { } if (w.busy && this.tiles.get(w.busy.key) === w.busy) this.tiles.delete(w.busy.key) } this.workers = []; this.useWorker = false; this.schedule() }
  onWorker(w:BuildWorker, m:WorkerReply) {
    const e = w.busy; w.busy = null;
    if (e && m.key === e.key && this.tiles.get(m.key) === e) {
      if (m.type === 'done') { e.mesh = m.mesh; e.bytes = meshBytes(m.mesh); e.state = 'ready'; e.readyAt = performance.now(); this.stats.built++; this.stats.buildMs += e.readyAt - e.t0!; this.stats.verts += m.mesh.verts.byteLength / STRIDE; if (this.on) this.map?.triggerRepaint() }   // (미리 짓기: 그릴 것 없음)
      else { console.warn('city-build: a tile failed in the worker', m.error); this.tiles.delete(e.key) }
    }
    this.schedule();
  }
  // build: in the workers (the nearest queued tile to each idle one), else in main-thread slices: a few ms at a
  // time, less while the map moves, the nearest tile first
  work() {
    this.timer = 0; const map = this.map; if (!map) return;
    const pending = [...this.tiles.values()].filter(e => e.state !== 'ready').sort((a, b) => a.prio - b.prio);
    if (this.startWorkers()) {
      for (const w of this.workers!) {
        while (!w.busy) {
          const e = pending.find(e => e.state === 'queued'); if (!e) break;
          const raw = e.tile?.latestFeatureIndex?.rawTileData, braw = e.btile?.latestFeatureIndex?.rawTileData;
          if (!raw || !braw) { this.tiles.delete(e.key); pending.splice(pending.indexOf(e), 1); continue }   // gone before we got to it: again when it is back
          const pbf = raw.slice(0), bpbf = braw.slice(0); e.state = 'building'; e.t0 = performance.now(); e.tile = null; e.btile = null; w.busy = e;
          w.postMessage({ type: 'build', key: e.key, z: e.z, x: e.x, y: e.y, pbf, bpbf, phone: this.phone, depth: this.wantDepth }, [pbf, bpbf]);   // pbf: 땅 쓰임새 · bpbf: 건물
        }
      }
      return;
    }
    const budget = map.isMoving() ? 2.5 : 7, t0 = performance.now();
    for (const e of pending) {
      if (performance.now() - t0 > budget) break;
      if (!e.builder) {
        const fi = e.tile?.latestFeatureIndex, bfi = e.btile?.latestFeatureIndex; let layers = null, blayers = null; try { layers = fi?.rawTileData ? fi.loadVTLayers() : null; blayers = bfi?.rawTileData ? bfi.loadVTLayers() : null } catch { }
        if (!layers || !blayers) { this.tiles.delete(e.key); continue }   // gone before we got to it: again when it is back
        e.builder = new TileBuilder({ z: e.z, x: e.x, y: e.y, extent: blayers.building?.extent || 4096, buildings: (blayers.building || null) as TileSource['buildings'], landuse: (layers.landuse || null) as TileSource['landuse'], passages: this.P.pack?.passageLift && fi?.rawTileData && bfi?.rawTileData ? passagePoints(new Uint8Array(fi.rawTileData), new Uint8Array(bfi.rawTileData), e) : null }, this.P, { phone: this.phone, classify: this.opts.classify, through: this.through });
        e.t0 = performance.now(); e.tile = null; e.btile = null; e.state = 'building';
      }
      const left = budget - (performance.now() - t0), ts = performance.now(), done = e.builder.step(Math.max(1, left)); this.stats.mainBuildMs = (this.stats.mainBuildMs || 0) + performance.now() - ts;   // main-thread time spent in slices (0 with workers)
      if (done) {
        e.mesh = e.builder.result(this.wantDepth); e.bytes = meshBytes(e.mesh as Built); e.builder = null; e.state = 'ready'; e.readyAt = performance.now();
        this.stats.built++; this.stats.buildMs += e.readyAt - e.t0!; this.stats.verts += e.mesh.verts!.byteLength / STRIDE;
        map.triggerRepaint();
      }
    }
    if ([...this.tiles.values()].some(e => e.state !== 'ready')) this.timer = setTimeout(() => this.work(), 6);
  }
  // phones: the far field fades into the ground beyond this distance (m) from the view centre — [start, end] by zoom
  farLimit(zoom:number):Range2 { return cityFarLimit(zoom) }
  // a tile's buffers: made at their full size, then filled a few MB a frame (feed) — a 조선 tile is 10–20 MB, and putting it
  // up whole in one frame (twice: the map's canvas and the trains') stalled zooming out (2026-10-10)
  // depth: 깊이 도형이 있으면 그것만 — 유리가 없는 모드의 열차 캔버스
  upload(gl:WebGL2RenderingContext, e:TileEntry, depth:boolean):GpuTile {
    const t0 = performance.now(), m = e.mesh as Built, D = depth ? m.depth : null, mesh = this.meshBuffers(gl, (D || m).verts.byteLength, (D || m).idx.byteLength);
    const vaos = D ? D.base.map(first => this.depthVao(gl, mesh, first)) : [this.colorVao(gl, mesh)];
    const g = { ...mesh, vaos, wide: !D || D.idx.BYTES_PER_ELEMENT === 4, depth: !!D } as GpuTile; e.gpu.set(gl, g);
    g.inst = {};   // 조선 인스턴스: the template's points + the tile's records (their pointers moved to each run's first record when drawn)
    for (const kind of Object.keys(INST) as InstKind[]) {
      const buf = m.inst?.[kind]; if (!buf || !buf.byteLength) continue;
      const C = this.context(gl), tpl = this.template(gl, C, kind), vao = gl.createVertexArray(), vbo = gl.createBuffer();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tpl.vbo); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
      for (const [loc] of INST[kind].attrs) { gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1) }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tpl.ibo);
      gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      g.inst[kind] = { vao, vbo, tpl };
    }
    if (m.models?.data.byteLength) g.models = this.uploadModels(gl, this.context(gl), m.models); this.stats.uploadMs = (this.stats.uploadMs || 0) + performance.now() - t0; this.stats.uploads = (this.stats.uploads || 0) + 1; return g;
  }
  meshBuffers(gl:WebGL2RenderingContext, vSize:number, iSize:number):GpuMesh {
    const vbo = gl.createBuffer(), ibo = gl.createBuffer(); gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, vSize, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iSize, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return { vbo, ibo, vOff: 0, iOff: 0, done: false };
  }
  colorVao(gl:WebGL2RenderingContext, g:GpuMesh) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
    const A = (i:number, n:number, type:number, norm:boolean, off:number) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, STRIDE, off) };
    A(0, 2, gl.FLOAT, false, 0); A(1, 1, gl.FLOAT, false, 8); A(2, 4, gl.BYTE, true, 12); A(3, 1, gl.FLOAT, false, 16); A(4, 4, gl.UNSIGNED_BYTE, false, 20); A(5, 4, gl.UNSIGNED_BYTE, false, 24); A(6, 4, gl.UNSIGNED_BYTE, false, 28);
    return this.closeVao(gl, vao, g);
  }
  depthVao(gl:WebGL2RenderingContext, g:GpuMesh, first:number) {
    const vao = gl.createVertexArray(), o = first * DEPTH_STRIDE; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
    for (const i of [0, 1, 2]) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, DEPTH_STRIDE, o); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, DEPTH_STRIDE, o + 8); gl.vertexAttribIPointer(2, 2, gl.UNSIGNED_INT, DEPTH_STRIDE, o + 12);
    return this.closeVao(gl, vao, g);
  }
  closeVao(gl:WebGL2RenderingContext, vao:WebGLVertexArrayObject, g:GpuMesh) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null); return vao;
  }
  // fill the buffers on: at most `budget` bytes; the bytes put up
  feed(gl:WebGL2RenderingContext, g:GpuMesh, m:MeshBytes, budget:number) {
    const t0 = performance.now(), wide = m.idx.BYTES_PER_ELEMENT, V = new Uint8Array(m.verts.buffer, m.verts.byteOffset, m.verts.byteLength); let used = 0;
    if (g.vOff < V.length) {
      const n = Math.min(budget, V.length - g.vOff);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, g.vOff, V, g.vOff, n); gl.bindBuffer(gl.ARRAY_BUFFER, null);
      g.vOff += n; used += n;
    }
    if (used < budget && g.vOff >= V.length && g.iOff < m.idx.length) {
      const n = Math.min(Math.max(1, Math.floor((budget - used) / wide)), m.idx.length - g.iOff);
      gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, g.iOff * wide, m.idx, g.iOff, n); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      g.iOff += n; used += n * wide;
    }
    g.done = g.vOff >= V.length && g.iOff >= m.idx.length;
    const st = this.stats, dt = performance.now() - t0; st.uploadMs = (st.uploadMs || 0) + dt; st.feedMaxMs = Math.max(st.feedMaxMs || 0, dt);
    return used;
  }
  // 롤코에서 심시티로 넘어온 타일: 깊이 도형만 있는 열차 캔버스에 색 도형을 올리고, 다 오르면 바꿔 끼운다. JS 원본이 있으면 거기서, 놓은 뒤(휴대폰)면 지도 캔버스의 버퍼를 되읽어서
  // 이번 장에 올린 바이트를 돌려준다(한도에서 뺀다). 다 바꿔 끼우면 g.depth 가 꺼진다
  fullReady(gl:WebGL2RenderingContext, e:TileEntry, g:GpuTile, budget:number):number {
    const m = e.mesh!, src = this.gl && this.gl !== gl ? e.gpu.get(this.gl) : null; let G = g.full;
    if (!G) {
      if (!m.verts && !src?.done) { this.glassWait = true; return 0 }
      const iSize = m.chunks.reduce((n, c) => Math.max(n, c.i1), 0) * 4, vSize = m.vBytes; if (!vSize || !iSize) return 0;
      const mesh = this.meshBuffers(gl, vSize, iSize); G = g.full = { ...mesh, vao: this.colorVao(gl, mesh), vSize, iSize };
    }
    let used = 0;
    if (m.verts && m.idx) { this.dropPull(G); used = this.feed(gl, G, { verts: m.verts, idx: m.idx }, budget) }
    else if (src?.done) used = this.glassPull(this.gl!, src, gl, G);
    if (!G.done) { this.glassWait = true; return used }
    for (const vao of g.vaos) gl.deleteVertexArray(vao); gl.deleteBuffer(g.vbo); gl.deleteBuffer(g.ibo);
    g.vbo = G.vbo; g.ibo = G.ibo; g.vaos = [G.vao]; g.wide = true; g.depth = false; g.full = null;
    return used;
  }
  // 되읽기 한 토막: GPU 안에서 임시 버퍼로 베끼고(fence), 끝난 뒤의 장에서 읽는다 — 바로 읽으면 화면이 멈춘다
  glassPull(from:WebGL2RenderingContext, src:GpuMesh, gl:WebGL2RenderingContext, G:GpuFull):number {
    let used = 0;   // 이번 장에 이 캔버스로 올린 바이트
    const P = G.pull;
    if (P) {
      const state = from.clientWaitSync(P.sync, 0, 0); if (state === from.TIMEOUT_EXPIRED) return 0;
      if (state !== from.WAIT_FAILED) {
        const bytes = new Uint8Array(P.n); from.bindBuffer(from.COPY_READ_BUFFER, P.buf); from.getBufferSubData(from.COPY_READ_BUFFER, 0, bytes); from.bindBuffer(from.COPY_READ_BUFFER, null);
        const target = P.index ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER; gl.bindVertexArray(null); gl.bindBuffer(target, P.index ? G.ibo : G.vbo); gl.bufferSubData(target, P.at, bytes); gl.bindBuffer(target, null);
        if (P.index) G.iOff = (P.at + P.n) / 4; else G.vOff = P.at + P.n; used = P.n;
      }
      this.dropPull(G); G.done = G.vOff >= G.vSize && G.iOff * 4 >= G.iSize; if (G.done) return used;
    }
    const index = G.vOff >= G.vSize, at = index ? G.iOff * 4 : G.vOff, n = Math.min(GLASS_PULL, (index ? G.iSize : G.vSize) - at), buf = from.createBuffer();   // 임시 버퍼는 토막마다 새로: 색인을 받은 버퍼는 꼭짓점을 못 받는다
    if (index) {   // 색인 버퍼는 색인으로 묶인 적 있는 버퍼로만 베낄 수 있다(WebGL) — 지도가 묶어 둔 것은 그대로 되돌린다
      const vao = from.getParameter(from.VERTEX_ARRAY_BINDING); from.bindVertexArray(null);
      const was = from.getParameter(from.ELEMENT_ARRAY_BUFFER_BINDING); from.bindBuffer(from.ELEMENT_ARRAY_BUFFER, buf); from.bindBuffer(from.ELEMENT_ARRAY_BUFFER, was); from.bindVertexArray(vao);
    }
    from.bindBuffer(from.COPY_WRITE_BUFFER, buf); from.bufferData(from.COPY_WRITE_BUFFER, n, from.STREAM_READ); from.bindBuffer(from.COPY_READ_BUFFER, index ? src.ibo : src.vbo);
    from.copyBufferSubData(from.COPY_READ_BUFFER, from.COPY_WRITE_BUFFER, at, 0, n); from.bindBuffer(from.COPY_READ_BUFFER, null); from.bindBuffer(from.COPY_WRITE_BUFFER, null);
    const sync = from.fenceSync(from.SYNC_GPU_COMMANDS_COMPLETE, 0); from.flush();
    if (sync) G.pull = { buf, sync, index, at, n }; else from.deleteBuffer(buf);
    return used;
  }
  dropPull(G:GpuFull) { const P = G.pull; if (!P) return; this.gl?.deleteBuffer(P.buf); this.gl?.deleteSync(P.sync); G.pull = null }
  freeFull(gl:WebGL2RenderingContext, g:GpuTile) { const G = g.full; if (!G) return; this.dropPull(G); gl.deleteVertexArray(G.vao); gl.deleteBuffer(G.vbo); gl.deleteBuffer(G.ibo); g.full = null }
  // 다 올린 뒤 JS 원본을 놓는다: 깊이 도형은 바로, 휴대폰은 두 캔버스가 다 들면 색 도형도(a third copy of the city)
  release(e:TileEntry) {
    const m = e.mesh!; m.depth = null;
    if (!this.phone || !m.verts || e.gpu.size < 2 || ![...e.gpu.values()].every(x => x.done)) return;
    m.verts = null; m.idx = null; m.inst = null; m.models = m.models && { ...m.models, data: { byteLength: m.models.data.byteLength } };
  }
  free(gl:WebGL2RenderingContext, e:TileEntry) { const g = e.gpu.get(gl); if (!g) return; this.freeFull(gl, g); for (const vao of g.vaos) gl.deleteVertexArray(vao); gl.deleteBuffer(g.vbo); gl.deleteBuffer(g.ibo); if (g.models) { gl.deleteVertexArray(g.models.vao); gl.deleteBuffer(g.models.vbo) } for (const I of Object.values(g.inst || {})) { gl.deleteVertexArray(I.vao); gl.deleteBuffer(I.vbo) } e.gpu.delete(gl) }
  // ── the look: the pack's colours for this theme and mode, linear, as uniform tables ──
  // 간판 글자 그림: 처음 쓸 때 한 번 만들고(메인 스레드 캔버스), GL 마다 R8 텍스처 한 장(밉맵 — 멀어도 반짝이지 않게)을 칸 14 에 묶는다.
  // 지금 칸(ACTIVE_TEXTURE) · 풀기 설정은 되돌린다(MapLibre 가 기억한 상태와 어긋나지 않게). 캔버스가 없으면 예전 획 무늬
  signText(gl:WebGL2RenderingContext, u:Uniforms) {
    if (this.signAtlas === undefined) this.signAtlas = buildSignAtlas();
    const A = this.signAtlas, unit = 14; let T = (this.signTex ||= new WeakMap()).get(gl);
    if (A && !T) {
      const t = gl.createTexture(), act = gl.getParameter(gl.ACTIVE_TEXTURE), fy = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), al = gl.getParameter(gl.UNPACK_ALIGNMENT), pm = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, SIGN_ATLAS.size, SIGN_ATLAS.size, 0, gl.RED, gl.UNSIGNED_BYTE, A.data); gl.generateMipmap(gl.TEXTURE_2D);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as [number, number][]) gl.texParameteri
(gl.TEXTURE_2D, k, v);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, fy); gl.pixelStorei(gl.UNPACK_ALIGNMENT, al); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pm); gl.activeTexture(act);
      this.signTex.set(gl, T = t);
    }
    // 칸 14 · 15 는 간판 글자 텍스처만 쓴다(MapLibre · 다른 층은 낮은 칸) — 만들 때 묶은 채로 두고 프레임마다 다시 묶지 않는다.
    //  매 프레임 getParameter(ACTIVE_TEXTURE) 는 안드 크롬에서 GPU 프로세스까지 기다리는 동기 호출이다(2026-12-21 15단계)
    if (T) { gl.uniform1fv(u.u_signHW, A!.hWidth); gl.uniform1fv(u.u_signVL, A!.vLen) }
    gl.uniform1i(u.u_signText, unit); gl.uniform1f(u.u_signOn, T ? 1 : 0);
  }
  // 공공 시설 이름 간판 글자(mesh.mts nameSign): 이름마다 글자 그림 칸 하나(NAME_ATLAS 102칸 · 나눠 주기는 sign_text.mts NameSlots). 캔버스가 없으면 null
  nameAtlasOf():NameAtlas | null {
    if (this.nameAtlas === undefined) {
      const A = NAME_ATLAS; this.nameAtlas = typeof globalThis.document?.createElement === 'function' ? { slots: new NameSlots(A.slots), width: new Float32Array(A.slots), ver: new Int32Array(A.slots), data: new Uint8Array(A.size * A.height) } : null;
    }
    return this.nameAtlas;
  }
  nameSlot(N:NameAtlas, name:string):number {
    const { slot, fresh } = N.slots.take(name); if (!fresh) return slot;
    const cell = drawNameCell(name, publicKind(name), schoolSignName(name) ? SCHOOL_TRACKING : 0), A = NAME_ATLAS, x0 = (slot % A.cols) * A.W, y0 = Math.floor(slot / A.cols) * A.H;
    for (let row = 0; row < A.H; row++) N.data.fill(0, (y0 + row) * A.size + x0, (y0 + row) * A.size + x0 + A.W);
    if (cell) for (let row = 0; row < A.H; row++) N.data.set(cell.data.subarray(row * A.W, (row + 1) * A.W), (y0 + row) * A.size + x0);
    N.width[slot] = cell ? cell.width : .5; N.ver[slot]!++; return slot;
  }
  // 한 타일의 이름 간판: 이름 번호 → (칸 + 1, 쓴 폭) 짝 둘씩 vec4[16] 에, 새로 그린 칸은 이 GL 텍스처에 올리고 칸 15 에 묶는다
  nameUniforms(gl:WebGL2RenderingContext, u:Uniforms, names:readonly string[]) {
    const buf = (this.nameBuf ||= new Float32Array(64)); buf.fill(0);
    const N = this.nameAtlasOf(); if (!N) { names.forEach((name, k) => { if (k < 32) buf[k * 2] = publicKind(name) * NAME_KIND }); gl.uniform4fv(u.u_name, buf); return }   // 글자 없이도 색은
    N.slots.next();   // 타일마다 차례 하나: 이 타일 이름 칸은 이 타일을 그릴 때까지 비우지 않는다
    names.forEach((name, k) => { if (k >= 32) return; const s = this.nameSlot(N, name); buf[k * 2] = s + 1 + publicKind(name) * NAME_KIND; buf[k * 2 + 1] = s >= 0 ? N.width[s]! : .5 });
    const A = NAME_ATLAS, unit = 15; let T = (this.nameTex ||= new WeakMap()).get(gl);
    let stale = !T; for (let i = 0; !stale && i < A.slots; i++) stale = T!.ver[i] !== N.ver[i];
    if (!stale) { gl.uniform1i(u.u_nameText, unit); gl.uniform4fv(u.u_name, buf); return }   // 새로 올릴 칸이 없으면 칸 15 에 묶인 그대로(signText 와 같은 까닭)
    const act = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (!T) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, Math.log2(A.height) + 1, gl.R8, A.size, A.height);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as [number, number][]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.nameTex.set(gl, T = { t, ver: new Int32Array(A.slots).fill(-1) });
    } else gl.bindTexture(gl.TEXTURE_2D, T.t);
    let changed = false;
    for (let i = 0; i < A.slots; i++) if (T.ver[i] !== N.ver[i]) {
      if (!changed) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1) }
      const x0 = (i % A.cols) * A.W, y0 = Math.floor(i / A.cols) * A.H;
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, A.size); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, A.W, A.H, gl.RED, gl.UNSIGNED_BYTE, N.data, y0 * A.size + x0); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      T.ver[i] = N.ver[i]!; changed = true;
    }
    if (changed) { gl.generateMipmap(gl.TEXTURE_2D); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4) }   // (MapLibre 가 기대하는 풀기 설정으로 되돌린다)
    gl.activeTexture(act); gl.uniform1i(u.u_nameText, unit); gl.uniform4fv(u.u_name, buf);
  }
  paletteFor() {
    const P = this.P, th = this.theme, mode = (P.modes[this.tone] || P.modes.simcity || {}) as BuildingsModeTone, sat = num(mode.saturation?.[th], 1), bri = num(mode.brightness?.[th], 1), lw = (P.modes.colorMath?.lumaWeights) || [.2126, .7152, .0722];
    const L = (h:string | null | undefined) => { const c = hexRGB(h).map(v => v ** 2.2), Y = c[0]! * lw[0]! + c[1]! * lw[1]! + c[2]! * lw[2]!; return c.map(v => (Y + (v - Y) * sat) * bri) };
    const pick = <V = string,>(o:unknown) => (o && ((o as Partial<Record<string, V>>)[th] || (o as Partial<Record<string, V>>).light)) as V | undefined;
    // material slots: wall, glass (the family's; a legacy type slot takes the type's glass, else the default), facade
    const mwall = [], mglass = [], mfac = [], mbay = [], defGlass = pick(P.glass) || '#52696C';
    for (let i = 0; i < MAT_SLOTS; i++) {
      const m = P.materials[i]; if (!m) { mwall.push(0, 0, 0); mglass.push(0, 0, 0); mfac.push(-1, 0, 0, 0); mbay.push(0); continue }
      mbay.push(m.bayEff || 0);
      mwall.push(...L(pick(m.wall) || '#999999'));
      let g = pick(m.glass); if (!g && m.family.startsWith('type-')) { const T = P.types[P.byKey[m.family.slice(5)]!]; g = T && pick(T.glass) }
      mglass.push(...L(g || defGlass)); mfac.push(m.pattern, m.winW, m.winH, m.refl);
    }
    const roofPal = []; for (let i = 0; i < ROOF_SLOTS; i++) { const r = P.roofs[i]; roofPal.push(...(r ? L(pick(r) || '#888888') : [.3, .3, .3])) }
    const ground = [], tA = [], tB = [], tC = [], tD = [], tE = [], tF = [], tG = [], litMean = [];
    const NL = th === 'dark' && this.night?.lights ? (P.pack as BuildingsPack | undefined)?.night?.lights : null;   // 밤 불빛 다시 맞추기(팩 night.lights): 다크 · 켰을 때만
    const litCols = P.lit.colors.map(c => c.map(v => v ** 2.2)), em = num(mode.windowEmission, 1), emK = NL ? num(NL.emissionMul, 1) : 1, gemK = NL ? num(NL.groundEmissionMul, 1) : 1;
    for (const T of P.types) {
      const gc = pick(T.groundColor); ground.push(...(gc ? L(gc) : [0, 0, 0]), gc ? 1 : 0);
      tA.push(T.floorM, T.bayEff, T.winW, T.winH); tB.push(T.groundM, T.groundGlass, T.litRatio, T.groundLit);   // the bay as the mesh counted it (piers at least the pack's minimum)
      const pat = T.pattern; let p1 = 0, p2 = 0, p3 = 0;
      if (pat === 0) { p1 = (T.baysPerGroup as number[] | null)?.[0] ?? 2; p2 = (T.baysPerGroup as number[] | null)?.[1] ?? 4 } else if (pat === 1) { p1 = T.balconyEvery; p2 = T.balconyBright } else if (pat === 2) p1 = T.spandrelM; else if (pat === 3) { p1 = T.mullionM; p2 = T.beltEvery; p3 = T.beltM } else if (pat === 4) p1 = T.ribM ? .15 : 0;
      tC.push(pat, p1, p2, p3);
      const w = T.tempW; tD.push(w[0]!, w[0]! + w[1]!, gc ? 1 : 0, 0);
      litMean.push(...[0, 1, 2].map(i => w[0]! * litCols[0]![i]! + w[1]! * litCols[1]![i]! + w[2]! * litCols[2]![i]!));
      const fm = T.nightFloorMul || P.lit.floorMul; tE.push((Number.isFinite(T.nightEmission) ? T.nightEmission : P.lit.emission) * em * emK, (Number.isFinite(T.nightGroundEmission) ? T.nightGroundEmission : P.lit.groundEmission) * em * gemK, num(fm[0], .65), num(fm[1], 1.2));
      const tiers = T.tiers as Tiers | null, tm = tiers?.multipliers || [1, 1, 1], tw = tiers?.weights || [0, 0, 0];
      tF.push(num((T.nightWin as unknown[] | null)?.[0], 0), num((T.nightWin as unknown[] | null)?.[1], 0), T.maxContig, tiers ? num(tw[0], 0) + num(tw[1], 0) : 0);
      tG.push(num(tm[0], 1), num(tm[1], 1), num(tm[2], 1), tiers ? num(tw[0], 0) : 0);
    }
    const house = P.types[0]!, shop = P.types[2]!, office = P.types[P.byKey.office!] || P.types[3]!;
    const pitched = (pick<string[]>((house.pitched as ColorsLook)?.colors) || ['#855B49', '#656F68', '#9D7658']).flatMap(L);
    const awning = (pick<string[]>((shop.awning as ColorsLook)?.colors) || ['#9C614D', '#667C6B', '#C2AC76']).flatMap(L);
    const SG = (P.signs || {}) as SignsLook, sign = Array.from({ length: 8 }, (_, i) => L((SG.colors || ['#C8372D'])[i % (SG.colors || ['#C8372D']).length])).flat(), signInk = [L(SG.ink?.light || '#F7F5EE'), L(SG.ink?.dark || '#1E2326')].flat(), pub = PUBLIC_LOOK.flatMap(look => [look.body, look.ink, look.panel, look.mark].flatMap(L)), signNight = num(SG.nightEmission, .95) * (NL ? num(NL.signMul, 1) : 1);   // 간판
    const light = th === 'dark' ? P.dark : P.light, lc = hexRGB(light.color || '#ffffff').map(v => v ** 2.2), mx = Math.max(...lc), MN = NL?.moon, mc = MN ? hexRGB(MN.color || '#ffffff').map(v => v ** 2.2) : [1, 1, 1], mm = Math.max(...mc), lightCol = lc.map((v, i) => v / mx * (MN ? mc[i]! / mm * num(MN.k, 1) : 1));   // (밤 불빛: 벽 · 지붕을 달빛처럼 어둡고 푸르게 — 켜진 창 · 간판이 그 위에서 빛나 보이게)
    const sideDark = th === 'dark' ? num(light.maxSideDarken, .15) : num(light.maxSideDarken, .2), roofBright = num(light.maxRoofBrighten, th === 'dark' ? .05 : .08);
    // glass by day (QA1 dayReflection): diffuse range, the sky mixed in over a height range by face strength up to a cap, the broad band's ΔL*
    const R = (office.dayReflection || {}) as DayReflection, on = R.enabled !== false, pair = (v:unknown, a:number, b:number):Range2 => Array.isArray(v) ? [num(v[0], a), num(v[1] ?? v[0], b)] : v != null && Number.isFinite(+v) ? [+v, +v] : [a, b];
    const dr = pair(R.diffuseRangeLinear, .66, 1.04), mh = pair(R.mixByHeight, .06, .2), bw = pair(R.bandWidthRatio, .2, .35), hr = pair(R.heightRangeRatio, .15, .95), fsr = pair(R.faceStrengthRange, .65, 1), bd = pair(R.bandDeltaLStar, 4, 7);
    const refl = [dr[0], dr[1], mh[0], mh[1]], reflB = [on ? num(R.maxMix, .24) : 0, bw[0], bw[1], 0], reflH = [hr[0], hr[1], fsr[0], fsr[1]], reflD = on ? [bd[0], bd[1], 0, 0] : [0, 0, 0, 0];
    const sky = [...L(R.skyHorizon || '#EEF3F1'), ...L(R.skyZenith || '#C5E4F7')];
    // the office's articulation (QA1): where it starts, the top zone, belt rhythms and thicknesses, corner widths, the ΔL* of corners and crown
    const AR = office.articulation as ArticulationLook | null, be = AR?.beltEveryFloors, beArr = (Array.isArray(be) ? be : be != null ? [be] : [6, 8, 10]).map(v => num(v, 6)), tz = pair(AR?.topZoneHeightRatio, .06, .1);
    const art = AR ? [num(AR.minHeightM, 60), num(AR.minDetailZoom, 16.5), 0, 0] : [0, 99, 0, 0];   // (maxAccentFacadeAreaRatio is applied by the mesh: the corner width share a building)
    const artTop = [tz[0], tz[1], num(AR?.maxTopZoneHeightM, 4.5)], artBelt = [beArr[0]!, beArr[1] ?? beArr[0]!, beArr[2] ?? beArr[beArr.length - 1]!, Math.min(3, beArr.length)];
    const bh = pair(AR?.beltHeightM, .35, .55), cw = pair(AR?.cornerWidthM, .35, .65), cd = pair(AR?.cornerDeltaLStar, 5, 9), kd = pair(AR?.crownDeltaLStar, 8, 14);
    const artDim = [bh[0], bh[1], cw[0], cw[1]], artDL = [cd[0], cd[1], kd[0], kd[1]];
    // buildings the viaduct passes through: the rail-height code, the band, its glass / posts / lit hall (linear), the mixes and the night brightness
    const TH = P.through, thGlass = L(pick(TH.glass) || '#A9CBD8'), thFrame = L(pick(TH.frame) || '#55626A'), thInside = L(typeof TH.inside === 'string' ? TH.inside : pick(TH.inside) || '#F3ECDA');
    const through = [RAIL_Q.base, RAIL_Q.step, 0, TH.depthOpen ? 1 : 0], thBand = [TH.below, TH.above, TH.mull, TH.mullEvery], thMix = [TH.skyMix, TH.insideMix, TH.nightEmission];   // (night: × the type's lit-window emission, which already carries the mode's windowEmission)
    // 조선 모드 (pack.hanok): the house's materials, the 기와, the platform and posts, the lit paper
    const HK = P.hanok as HanokSpec | null, hc
 = HK ? (HK.colors?.[th] || HK.colors?.light) : null;
    const hk = (hc ? [hc.wood, hc.plaster, hc.paper, hc.stone, hc.dam, hc.soffit, HK!.night?.paper || '#FFC774'
, hc.ridge] : new Array(8).fill('#888888')).flatMap(L);
    const giwa = [0, 1, 2].flatMap(i => L(hc ? hc.giwa[i % hc.giwa.length] : '#555555')).concat(L(hc?.spire || '#C99B3A'));
    const hk2 = (hc ? [...[0, 1, 2].map(i => (hc.thatch || ['#C3A05E'])[i % (hc.thatch || [1]).length]), hc.mud || '#C4AA83', ...[0, 1].map(i => (hc.field || ['#9C978B'])[i % (hc.field || [1]).length]), hc.glass || '#718887'] : new Array(7).fill('#888888')).flatMap(L);
    const KG = HK?.tall?.skirtGroup || {}, hkG = [num(KG.widthM, 8), num(KG.gapM, 2.2), num(KG.cornerK, .2), num(KG.cornerM?.[0], 3.5), num(KG.cornerM?.[1], 6.5), num(KG.minM, 4.5), 0, 0];
    const hkP = HK ? [num(HK.baseM, .55), num(HK.postM, .24), num(HK.paperShare, .55), num(HK.night?.litShare, .6)] : [0, 0, 0, 0], hkE = [HK ? num(HK.night?.emission, .85) : 0, 0];
    const ST = NL?.street, upC = ST ? hexRGB(ST.color || '#FF9F52').map(v => v ** 2.2 * num(ST.strength, 0)) : [0, 0, 0];
    const nightUp = [...upC, ST ? num(ST.heightM, 6) : 1], nightK = NL ? [num(NL.litRatioMul, 1), num(NL.litRatioMax, 1), num(NL.groundLitMul, 1), num(NL.groundLitMax, 1)] : [1, 1e3, 1, 1e3];
    const nightF = NL ? [num(NL.farGlow, 0), num(MN?.roofK, 1)] : [0, 1];
    return { nightUp, nightK, nightF, hk, hk2, hkG, giwa, hkP, hkE, through, thBand, thGlass, thFrame, thInside, thMix, mwall, mglass, mfac, mbay, roofPal, ground, tA, tB, tC, tD, tE, tF, tG, litMean, pitched, awning, sign, signInk, pub, signNight, equip: L(pick(P.equip.colors)), lit: litCols.flat(), lightCol, shade: [sideDark, roofBright, th === 'dark' ? 1 : 0, 0], ao: [num(P.ao.opacity, .1), num(P.ao.widthM, .5)], refl, reflB, reflH, reflD, sky, art, artTop, artBelt, artDim, artDL, lodPx: P.lodPx };
  }
  sunDir() {
    let az, el; try { const s = sunPosition((window as Window & { __sunTime?:Date }).__sunTime || new Date()); az = s.azimuth; el = s.elevation } catch { el = -1 }
    if (!(el > 3) || this.theme === 'dark') { az = num(this.P.refSun.azimuthDeg, 225); el = num(this.P.refSun.elevationDeg, 42) }
    const a = az! * RAD, e = el * RAD; return [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)];   // toward the sun; mercator y points south
  }
  // ── drawing ──
  render(gl:WebGL2RenderingContext, options:CustomRenderMethodInput) {
    this.frame++; this.now = performance.now();
    if (!this.shown()) { this.visible = []; return }
    this.collect();
    this.draw(gl, options.defaultProjectionData.mainMatrix, false);
  }
  // the walls' depth into the train canvas (its own GL context); true when anything was drawn
  // erase: 깊이와 함께 색을 0(투명)으로도 쓴다 — 열차 캔버스의 정적 캐시(map/static_layer.mts)가 나무 · 고가를 먼저 되살린 뒤, 건물이 앞인 곳을 지운다
  // (원래 차례 — 건물 깊이를 먼저 쓰고 그 뒤 나무 · 고가가 깊이 시험에서 떨어지던 것 — 와 같은 그림. x-ray 구멍은 discard 라 그대로 보인다)
  // box: 화면 상자(NDC [x0, y0, x1, y1]) — 같은 장에서 그 자리만 한 번 더 쓸 때(내 위치 캐릭터의 가림 · map/overlay.mts). 상자에 안 걸치는 조각은 건너뛰고 x-ray 상자는 앞에서 셈한 것을 쓴다
  drawDepth(gl:WebGL2RenderingContext, M:ArrayLike<number>, erase = false, box:number[] | null = null) {
    if (!this.shown() || !this.visible.length) { this.xr = null; return false }
    if (!box) this.xrayFrame(gl, M);   // this frame's x-ray boxes (심시티): the depth pass leaves them open, drawGlass tints them after
    return this.draw(gl, M, true, false, erase, box);
  }
  // ── x-ray (심시티): buildings between the camera and a station platform or a running train turn to glass there ──
  // targets: [{id, ax, ay, bx, by, z0, z1, w, m}] in mercator units (a segment, its bottom/top height, half width; m = one metre),
  // from the runtime each frame (null: off). Cut into pieces, projected to screen boxes with their farthest depth, nearest the
  // view centre first, each fading in over the pack's fadeMs when it first shows
  setXray(targets:XrayTarget[] | null | undefined) { this.xrayIn = targets && targets.length ? targets : null }
  xrayFrame(gl:WebGL2RenderingContext, M:ArrayLike<number>) {
    const X = this.P.xray; this.xr = null; if (!this.xrayIn || !X) { this.xrSeen?.clear(); return }
    const now = performance.now(), seen = this.xrSeen || (this.xrSeen = new Map()), cand = [], live = new Set(), c = [0, 0, 0, 0];
    const proj = (x:number, y:number, z:number) => { c[3] = M[3]! * x + M[7]! * y + M[11]! * z + M[15]!; c[0] = M[0]! * x + M[4]! * y + M[8]! * z + M[12]!; c[1] = M[1]! * x + M[5]! * y + M[9]! * z + M[13]!; c[2] = M[2]! * x + M[6]! * y + M[10]! * z + M[14]! };
    for (const t of this.xrayIn) {
      const dx = t.bx - t.ax, dy = t.by - t.ay, L = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(L / (X.pieceM * t.m))), ux = L > 0 ? dx / L : 1, uy = L > 0 ? dy / L : 0, px = -uy * t.w, py = ux * t.w;
      for (let k = 0; k < n; k++) {
        const s0 = L * k / n, s1 = L * (k + 1) / n; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, zf = -Infinity, behind = false;
        for (let q = 0; q < 8; q++) {
          const s = q & 1 ? s1 : s0, sd = q & 2 ? 1 : -1; proj(t.ax + ux * s + px * sd, t.ay + uy * s + py * sd, q & 4 ? t.z1 : t.z0);
          if (c[3]! <= 1e-9) { behind = true; break }
          const nx = c[0]! / c[3]!, ny = c[1]! / c[3]!, nz = c[2]! / c[3]!; if (nx < x0) x0 = nx; if (nx > x1) x1 = nx; if (ny < y0) y0 = ny; if (ny > y1) y1 = ny; if (nz > zf) zf = nz;
        }
        if (behind || x1 < -1.05 || x0 > 1.05 || y1 < -1.05 || y0 > 1.05 || zf > 1) continue;
        const id = t.id + '#' + k; live.add(id); if (!seen.has(id)) seen.set(id, now);
        cand.push({ id, r: [x0, y0, x1, y1], d: Math.min(1, zf * .5 + .5), c: Math.hypot((x0 + x1) / 2, (y0 + y1) / 2) });
      }
    }
    for (const id of seen.keys()) if (!live.has(id)) seen.delete(id);   // gone (off screen, or out of the list): in again with a fresh fade
    if (!cand.length) return;
    cand.sort((a, b) => a.c - b.c); const n = Math.min(cand.length, X.maxTargets, XR_N), R = new Float32Array(XR_N * 4), D = new Float32Array(XR_N * 2); let fading = false;
    const U:[number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) { const t = cand[i]!, w = Math.min(1, (now - seen.get(t.id)) / Math.max(1, X.fadeMs)); if (w < 1) fading = true; R.set(t.r, i * 4); D[i * 2] = t.d; D[i * 2 + 1] = w * w * (3 - 2 * w); U[0] = Math.min(U[0]!, t.r[0]!); U[1] = Math.min(U[1]!, t.r[1]!); U[2] = Math.max(U[2]!, t.r[2]!); U[3] = Math.max(U[3]!, t.r[3]!) }
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, [fx, fy] = xrayFeather(X.featherPx, w, h, (gl.canvas as HTMLCanvasElement).clientWidth); U[0] -= fx; U[1] -= fy; U[2] += fx; U[3] += fy;
    // 상자가 조금 움직여도 닿는 칸은 대개 그대로다 → 칸이 달라진 때만 번호(xrTurn)를 올려 텍스처를 다시 올리게 한다
    const cells = this.xrSpare ||= new Uint8Array(XR_GW * XR_GH * XR_N), layers = xrayCells(R, n, [fx, fy], w, h, cells);
    if (!this.xrCells || !sameBytes(cells, this.xrCells)) { this.xrSpare = this.xrCells; this.xrCells = cells; this.xrTurn++ }
    this.xr = { R, D, n, U, fading: fading || this.glassWait, layers };   // glassWait: 색 도형을 바꿔 끼우는 중이어도 다음 장을 부른다
    // fading: 흐려지는 중 — 열차 캔버스(map/overlay.mts)가 다음 장을 바로 부른다. 지도 쪽 건물 패스는 x-ray 를 읽지 않아(u_xv.w 0) 지도를 다시 그릴 일이 아니다(전에는 지도 전체를 다시 그리게 했다 — 2026-12-01 배터리 조사)
  }
  // 칸 번호 텍스처: GL 마다 한 장. 칸 13 에 늘 묶어 둔다(정수 텍스처라 다른 sampler 와 칸을 같이 쓰면 그리기가 막힌다). 그 GL 이 x-ray 를 읽을 때, 칸이 달라졌을 때만 새로 올린다(가만히 둘 때 매 장 올리면 GPU 프로세스 CPU 가 는다)
  xrayTexture(gl:WebGL2RenderingContext, xr:Xray | null) {
    let T = (this.xrTex ||= new WeakMap()).get(gl); if (T && (!xr || T.turn === this.xrTurn)) return;
    const act = gl.getParameter(gl.ACTIVE_TEXTURE); gl.activeTexture(gl.TEXTURE0 + XR_UNIT);
    if (!T) {
      T = { t: gl.createTexture()!, turn: -1, layers: 0 }; this.xrTex.set(gl, T); gl.bindTexture(gl.TEXTURE_2D, T.t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, XR_GW, XR_GH * XR_N);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as [number, number][]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    if (xr) {
      const fy = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pm = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      const rows = Math.min(XR_N, Math.max(xr.layers + 1, T.layers)) * XR_GH;   // 끝 표시(0) 한 겹까지 · 지난번에 쓴 겹은 비운다
      gl.bindTexture(gl.TEXTURE_2D, T.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, XR_GW, rows, gl.RED_INTEGER, gl.UNSIGNED_BYTE, this.xrCells!);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, fy); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pm); T.turn = this.xrTurn; T.layers = xr.layers;
    }
    gl.activeTexture(act);
  }
  xrayUniforms(gl:WebGL2RenderingContext, u:Uniforms, glass:boolean, reads:boolean) {
    const xr = this.xr, X = this.P.xray;
    this.xrayTexture(gl, reads && xr ? xr : null); gl.uniform1i(u.u_xm, XR_UNIT);
    if (!xr) { gl.uniform1i(u.u_xn, 0); if (this.P.pack.watercolor?.lines) gl.uniform4f(u.u_xv, gl.drawingBufferWidth, gl.drawingBufferHeight, 1, 0); else gl.uniform4f(u.u_xv, 1, 1, 1, 0); return }   // 색 펜: 지붕 뒤 끝선(VS)이 화소 크기로 쓰니 비침이 없어도 화면 크기를 넣는다
    gl.uniform4fv(u.u_xr, xr.R); gl.uniform2fv(u.u_xd, xr.D); gl.uniform1i(u.u_xn, xr.n);
    gl.uniform4f(u.u_xv, gl.drawingBufferWidth, gl.drawingBufferHeight, xrayFeather(X.featherPx, gl.drawingBufferWidth, gl.drawingBufferHeight, (gl.canvas as HTMLCanvasElement).clientWidth)[2], glass ? 1 : 0);
    if (glass) gl.uniform4f(u.u_xa, X.alpha, X.edgeAlpha, X.edgePx * (gl.drawingBufferWidth / Math.max(1, (gl.canvas as HTMLCanvasElement).clientWidth || gl.drawingBufferWidth)), 0);
  }
  // after the train canvas has drawn the decks and trains: the hiding buildings again, at the pack's opacity, over them
  drawGlass(gl:WebGL2RenderingContext, M:ArrayLike<number>) {
    this.glassWait = false;
    if (!this.xr || !this.shown() || !this.visible.length) return false;
    return this.draw(gl, M, false, true);
  }
  // the uniforms both programs read (the buildings' and the 처마 instances'): the palette, light, x-ray, detail by zoom
  uniforms(gl:WebGL2RenderingContext, u:Uniforms, depthOnly:boolean, glass:boolean, zoom:number) {
    const K = this.palette || (this.palette = this.paletteFor()), sm = smoothstep;
    gl.uniform4fv(u.u_through, K.through); gl.uniform4fv(u.u_thBand, K.thBand);   // both passes: the depth pass leaves the band open
    if (!depthOnly) {
      gl.uniform3fv(u.u_thGlass, K.thGlass); gl.uniform3fv(u.u_thFrame, K.thFrame); gl.uniform3fv(u.u_thInside, K.thInside); gl.uniform3fv(u.u_thMix, K.thMix);
      gl.uniform4fv(u.u_tA, K.tA); gl.uniform4fv(u.u_tB, K.tB); gl.uniform4fv(u.u_tC, K.tC); gl.uniform4fv(u.u_tD, K.tD); gl.uniform4fv(u.u_tE, K.tE); gl.uniform4fv(u.u_tF, K.tF); gl.uniform4fv(u.u_tG, K.tG);
      gl.uniform3fv(u.u_mwall, K.mwall); gl.uniform3fv(u.u_mglass, K.mglass); gl.uniform4fv(u.u_mfac, K.mfac); gl.uniform1fv(u.u_mbay, K.mbay); gl.uniform3fv(u.u_roofPal, K.roofPal);
      gl.uniform3fv(u.u_hk, K.hk); gl.uniform3fv(u.u_hk2, K.hk2); gl.uniform3fv(u.u_giwa, K.giwa); gl.uniform4fv(u.u_hkP, K.hkP); gl.uniform2fv(u.u_hkE, K.hkE); gl.uniform4fv(u.u_hkG, K.hkG);
      this.signText(gl, u);
      gl.uniform4fv(u.u_ground, K.ground); gl.uniform3fv(u.u_pitched, K.pitched); gl.uniform3fv(u.u_awning, K.awning); gl.uniform3fv(u.u_sign, K.sign); gl.uniform3fv(u.u_signInk, K.signInk); gl.uniform3fv(u.u_pub, K.pub); gl.uniform1f(u.u_signNight, K.signNight); gl.uniform3fv(u.u_equip, K.equip); gl.uniform3fv(u.u_lit, K.lit); gl.uniform3fv(u.u_litMean, K.litMean);
      gl.uniform3fv(u.u_sun, this.sunDir()); gl.uniform3fv(u.u_lightCol, K.lightCol); gl.uniform4fv(u.u_shade, K.shade); gl.uniform4fv(u.u_nightUp, K.nightUp); gl.uniform4fv(u.u_nightK, K.nightK); gl.uniform2fv(u.u_nightF, K.nightF); gl.uniform2fv(u.u_ao, K.ao);
      gl.uniform4fv(u.u_refl, K.refl); gl.uniform4fv(u.u_reflB, K.reflB); gl.uniform4fv(u.u_reflH, K.reflH); gl.uniform4fv(u.u_reflD, K.reflD); gl.uniform3fv(u.u_sky, K.sky); gl.uniform4f(u.u_art, K.art[0]!, K.art[1]!, zoom, K.art[3]!); gl.uniform3fv(u.u_artTop, K.artTop); gl.uniform4fv(u.u_artBelt, K.artBelt); gl.uniform4fv(u.u_artDim, K.artDim); gl.uniform4fv(u.u_artDL, K.artDL); gl.uniform2fv(u.u_lodPx, K.lodPx);
    }
    const lodE = this.P.lod.equipment;
    gl.uniform2f(u.u_detail, sm(lodE[0]!, lodE[1]!, zoom), sm(lodE[1]!, lodE[1]! + .5, zoom)); gl.uniform1f(u.u_maxH, this.maxHeight); gl.uniform1f(u.u_S, S);
    const LR = this.lowRise; gl.uniform2f(u.u_low, LR ? LR.maxHeightM : 0, LR ? sm(LR.zoom[0], LR.zoom[1], zoom) : 1);
    if (!depthOnly) { gl.uniform1f(u.u_debug, this.debug); gl.uniform1f(u.u_door, this.P.doors ? 1 : 0); gl.uniform1f(u.u_litLand, this.P.litLand / 255) }
    this.xrayUniforms(gl, u, glass, depthOnly || glass);   // x-ray boxes: the depth pass and the glass pass on the train canvas; none in the map's own pass (it has no boxes then)
  }
  draw(gl:WebGL2RenderingContext, M:ArrayLike<number>, depthOnly:boolean, glass = false, erase = false, box:number[] | null = null) {
    const t0 = performance.now(), map = this.map!, C = this.context(gl), zoom = map.getZoom(), now = this.now || performance.now();
    let prog = depthOnly ? C.depth : this.colorProg(gl, C), u = prog.u;
    gl.useProgram(prog.p);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); if (this.cull === 'none' || (!depthOnly && this.P.pack.watercolor?.lines)) gl.disable(gl.CULL_FACE); else { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(this.cull === 'ccw' ? gl.CCW : gl.CW) } gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); if (!box) gl.disable(gl.SCISSOR_TEST);   // box: 부르는 쪽이 잘라 둔 그대로
    if (depthOnly) gl.colorMask(erase, erase, erase, erase); else gl.colorMask(true, true, true, true);   // (깊이 셰이더는 색 0 을 낸다 — erase 면 그 0 이 써진다)
    this.uniforms(gl, u, depthOnly, glass, zoom);
    if (glass) { gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA) }   // premultiplied, and only where the train canvas drew something behind (a deck, a platform, a train): elsewhere the map's own opaque building and the labels over it stay as they are
    const hi = zoom >= this.lodHi, zoomGrow = cityGrow(this.phone, zoom);   // the city rises over the first 0.6 zoom, as the map's boxes did
    const M64 = this.M64, M32 = this.M32, skirts = [], models = []; let growing = false, drawn = false, draws = 0;
    const far = this.phone ? this.farLimit(zoom) : null, cc = map.getCenter(), cmx = cc.lng / 360 + .5, cmy = .5 - Math.log(Math.tan(Math.PI / 4 + cc.lat * RAD / 2)) / (2 * Math.PI);
    let budget = this.phone ? 1.5e6 : 3e6;   // bytes put up to the GPU this pass; the rest next frame (growing: a repaint follows)
    for (const e of this.visible) {
      let g = e.gpu.get(gl);
      if (glass && g?.depth && !g.done) continue;   // 깊이 도형은 깊이 패스가 올린다 — 여기서 이으면 색 도형이 깊이 버퍼에 써진다
      if (!g || !g.done) {
        if (budget <= 0) { growing = true; continue }
        if (!(g?.depth ? e.mesh!.depth : e.mesh!.verts)) { this.tiles.delete(e.key); for (const g2 of this.ctx.keys()) this.free(g2, e); this.schedule(); continue }   // its bytes already let go (phones): built again
        if (!g) g = this.upload(gl, e, depthOnly && !this.glassy);
        budget -= this.feed(gl, g, g.depth ? e.mesh!.depth! : e.mesh as Built, budget);
        if (!g.done) { growing = true; continue }
      }
      if (depthOnly && (e.mesh!.depth || (this.phone && e.mesh!.verts))) this.release(e);
      if (depthOnly && g.full && !this.glassy) this.freeFull(gl, g);   // 바꿔 끼우다 롤코로 돌아갔다
      const m = e.mesh!;
      const t = Math.min(1, (now - e.readyAt) / GROW_MS), grow = zoomGrow * (t < 1 ? (growing = true, t * t * (3 - 2 * t)) : 1);
      if (grow <= 0) continue;
      const tox = cmx - m.ox, toy = cmy - m.oy;   // the view centre in the tile's frame
      for (let i = 0; i < 16; i++) M64[i] = M[i]!;
      for (let r = 0; r < 4; r++) M64[12 + r] = M[r]! * m.ox + M[4 + r]! * m.oy + M[12 + r]!;   // M · translate(tile origin), in double
      M32.set(M64);
      if (depthOnly) {   // 깊이 도형과 색 도형은 꼭짓점 셰이더가 다르다(롤코 ↔ 심시티를 오간 뒤에는 섞여 있을 수 있다)
        const next = g.depth ? C.depthSlim ||= compile(gl, VS_DEPTH, FS_DEPTH) : C.depth;
        if (next !== prog) { prog = next; u = prog.u; gl.useProgram(prog.p); this.uniforms(gl, u, true, false, zoom) }
      }
      gl.uniformMatrix4fv(u.u_matrix, false, M32); gl.uniform1f(u.u_mpu, m.mpu); gl.uniform2f(u.u_wo, m.wox, m.woy); gl.uniform1f(u.u_grow, grow);
      if (!depthOnly && m.names?.length) this.nameUniforms(gl, u, m.names);   // 공공 시설 이름 간판이 있는 타일만
      let ready = !glass;   // ready: 유리는 상자가 닿는 첫 조각에서 색 도형을 챙긴다
      if (!g.depth) gl.bindVertexArray(g.vaos[0]!);
      const sk:SkirtDraw | null = Object.keys(g.inst || {}).length ? { g, m, M: Float32Array.from(M32), chunks: [] } : null;   // 조선 instances: drawn after, by their own programs
      for (const [ci, c] of m.chunks.entries()) {
        if (!this.noCull && !this.inView(M64, c, m.mpu * grow)) continue;
        if (box && !this.hitsBox(M64, c, m.mpu * grow, box)) continue;
        if (glass && !this.hitsBox(M64, c, m.mpu * grow, this.xr!.U)) continue;   // the glass pass: only chunks under an x-ray box
        const a = hi ? c.iLo : c.i0, b = hi ? c.i1 : c.iW, nk = sk ? Object.values(c.k).some(([k0, kF, k1]) => (hi ? k1 : kF) > k0) : false; if (b <= a && !nk) continue;
        let f = 1;
        if (far) {   // phones: beyond the far limit the chunk sinks into the ground, then is skipped
          const d = (Math.hypot((c.x0 + c.x1) / 2 - tox, (c.y0 + c.y1) / 2 - toy) - Math.hypot(c.x1 - c.x0, c.y1 - c.y0) / 2) / m.mpu; f = 1 - smoothstep(far[0], far[1], d);
          if (f <= 0) continue; gl.uniform1f(u.u_grow, grow * f);
        }
        if (nk) sk!.chunks.push(c, grow * f);
        if (b > a) {
          if (!ready) {
            if (g.depth) { if (budget <= 0) { this.glassWait = true; break } budget -= this.fullReady(gl, e, g, budget); if (g.depth) break }
            ready = true; gl.bindVertexArray(g.vaos[0]!);
          }
          if (g.depth) gl.bindVertexArray(g.vaos[ci]!);
          const bytes = g.wide ? 4 : 2, type = g.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;   // 바로 위에서 색 도형으로 바꿔 끼우면 색인 크기도 바뀐다
          drawn = true;
          const runs = this.cellRuns(M64, c.cells, a, b, m.mpu * grow, CELL_JOIN * 3, box, glass);
          for (let k = 0; k < runs.length; k += 2) { const from = runs[k]!, to = runs[k + 1]!; if (!this.skipDraw) gl.drawElements(gl.TRIANGLES, to - from, type, from * bytes); draws++ }
        }
      }
      if (sk && sk.chunks.length) skirts.push(sk);
      if (g.models && !glass) models.push({ g: g.models, m, M: Float32Array.from(M32), grow });   // 스타크래프트 · 나라 모형: 작은 칸마다 거른다(drawModels)
    }
    if (skirts.length) draws += this.drawInst(gl, C, depthOnly, glass, zoom, hi, skirts, box), drawn = true;
    if (models.length) draws += this.drawModels(gl, C, depthOnly, glass, zoom, models, box), drawn = true;
    gl.bindVertexArray(null); gl.colorMask(true, true, true, true); gl.disable(gl.CULL_FACE); gl.frontFace(gl.CCW); if (depthOnly) gl.depthFunc(gl.LESS);   // the train canvas's renderers expect culling off (as BuildingDepth left it)
    if (glass) { gl.disable(gl.BLEND); gl.depthMask(true); this.stats.glassDraws = draws; return drawn }
    if (box) return drawn;   // 한 장의 덧그리기: 자라는 중 표시 · 통계는 본 패스 것 그대로
    this.growing = growing; if (growing && !depthOnly) map.triggerRepaint();
    const st = this.stats; st[depthOnly ? 'depthMs' : 'renderMs'] = (st[depthOnly ? 'depthMs' : 'renderMs'] || 0) + performance.now() - t0; st[depthOnly ? 'depthFrames' : 'frames'] = (st[depthOnly ? 'depthFrames' : 'frames'] || 0) + 1; st.draws = draws;
    return drawn;
  }
  // 스타크래프트 모형 템플릿(이 문맥에 한 번 — 종족이 바뀌면 다시): 꼭짓점 8 float · Uint32 색인
  modelTemplate(gl:WebGL2RenderingContext, C:GlCtx):ModelTemplate {
    const T = (cityPart('race') as unknown as RacePart).templates(this.phone ? { ...this.P.race, lod: 'low' } : this.P.race);   // 휴대폰: 낮은 디테일 템플릿(같은 번호)
    if (C.model?.key === T.key) return C.model;
    if (C.model) { gl.deleteBuffer(C.model.vbo); gl.deleteBuffer(C.model.ibo) }
    // 끝에 가림 상자 하나(깊이 패스 — 열차 층의 가림에만 쓰여 보이지 않는다): 칸 ±1, 높이 0..1(그리기 때 u_ztop 으로 그 템플릿 꼭대기까지). 옆 넷 + 윗면 10 삼각형
    const nb = T.verts.length / 8, bv = [], bi = [], P4:Range2[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const z of [0, 1]) for (const [x, y] of P4) bv.push(x, y, z, 0, 0, 1, 0, 16);
    for (let k = 0; k < 4; k++) { const a = k, b = (k + 1) % 4; bi.push(a, b, b + 4, a, b + 4, a + 4) }
    bi.push(4, 5, 6, 4, 6, 7);
    const verts = new Float32Array(T.verts.length + bv.length), idx = new Uint32Array(T.idx.length + bi.length);
    verts.set(T.verts); verts.set(bv, T.verts.length); idx.set(T.idx); idx.set(bi.map(i => i + nb), T.idx.length);
    const vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return (C.model = { key: T.key, vbo, ibo, ranges: T.ranges, tops: T.tops, box: [T.idx.length, bi.length], bytes: verts.byteLength + idx.byteLength });
  }
  // 한 타일의 모형 기록: 템플릿 점(0~3) + 기록(4~7, 한 기록에 한 번)
  uploadModels(gl:WebGL2RenderingContext, C:GlCtx, mm:NonNullable<Built['models']>):GpuModels {
    const tpl = this.modelTemplate(gl, C), vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, tpl.vbo);
    for (const [loc, n, off] of [[0, 3, 0], [1, 3, 12], [2, 1, 24], [3, 1, 28]] as [number, number, number][]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 32, off) }
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, mm.data, gl.STATIC_DRAW);
    for (const loc of [4, 5, 6, 7]) { gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1) }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tpl.ibo);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    return { vao, vbo, tpl, groups: mm.groups, cells: mm.cells, parts: mm.parts };
  }
  // 스타크래프트 모형: 타일마다 템플릿 하나에 그 기록들을 한 번에(같은 FS · 깊이 FS). 유리(x-ray) 칸에는 안 그린다
  drawModels(gl:WebGL2RenderingContext, C:GlCtx, depthOnly:boolean, glass:boolean, zoom:number, list:ModelDraw[], box:number[] | null) {
    const skin = MODEL_SKINS[(this.P.race as { skin?:string } | null)?.skin ?? ''] ?? 0;
    const prog = depthOnly ? (C.modelDepth ||= compile(gl, VS_MODEL, FS_DEPTH)) : ((C.modelColor ||= {})[skin] ||= compile(gl, skinned(VS_MODEL, skin), skinned(FS, skin))), u = prog.u;
    const cull = gl.isEnabled(gl.CULL_FACE); gl.disable(gl.CULL_FACE);
    gl.useProgram(prog.p); this.uniforms(gl, u, depthOnly, glass, zoom); gl.uniform1f(u.u_S, S); gl.uniform1f(u.u_ztop, 0);
    // 깊이 패스(열차 층의 가림)는 자세한 모양 대신 칸을 감싸는 상자로(2026-10-23 덕배: 발열 · 배터리 — 휴대폰 스타는 1초 30번 약 70만 삼각형이던 것). 색 그리기는 그대로
    const boxDepth = depthOnly && !!list[0]?.g.tpl.box;
    let draws = 0;
    for (const { g, m, M, grow } of list) {
      gl.uniformMatrix4fv(u.u_matrix, false, M); gl.uniform1f(u.u_mpu, m.mpu); gl.uniform2f(u.u_wo, m.wox, m.woy); gl.uniform1f(u.u_grow, grow);
      gl.bindVertexArray(g.vao); gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
      const seen = g.cells.map(c => (this.noCull || this.inView(M, c, m.mpu * grow)) && (!box || this.hitsBox(M, c, m.mpu * grow, box)));
      for (let i = 0; i < g.groups.length; i++) {
        const t = g.groups[i]![0], r = g.tpl.ranges[t]; if (!r || !r[1]) continue;
        const [from, size] = boxDepth ? g.tpl.box : r, join = Math.floor(CELL_JOIN / (size / 3));
        if (boxDepth) gl.uniform1f(u.u_ztop, Math.max(.01, g.tpl.tops[t] || 1));
        for (const [a, b] of seenRuns(g.parts[i]!, seen, join)) {
          const o = a * MODEL_STRIDE;
          gl.vertexAttribPointer(4, 4, gl.FLOAT, false, MODEL_STRIDE, o); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, MODEL_STRIDE, o + 16);
          gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, false, MODEL_STRIDE, o + 32); gl.vertexAttribPointer(7, 4, gl.UNSIGNED_BYTE, false, MODEL_STRIDE, o + 36);
          if (!this.skipDraw) gl.drawElementsInstanced(gl.TRIANGLES, size, gl.UNSIGNED_INT, from * 4, b - a); draws++;
        }
      }
    }
    gl.uniform1f(u.u_ztop, 0); gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindVertexArray(null); if (cull) gl.enable(gl.CULL_FACE);
    const P = depthOnly ? C.depth : this.colorProg(gl, C); gl.useProgram(P.p);
    this.stats.modelDraws = draws;
    return draws;
  }
  // 조선 instances (처마 조각 · 지붕 · 벽 상자): each kind's template drawn once per record of the visible chunks — far its far
  // records and far range, near all of them (phones: the 처마 without its edge); neighbouring chunks' runs drawn as one.
  // Both sides drawn: a roof is an open surface
  drawInst(gl:WebGL2RenderingContext, C:GlCtx, depthOnly:boolean, glass:boolean, zoom:number, hi:boolean, list:SkirtDraw[], box:number[] | null) {
    const H = (this.P.hanok || {}) as HanokSpec, T = H.tall || {}, G = T.skirtGroup || {}, R = H.ridge || {};
    const cull = gl.isEnabled(gl.CULL_FACE); gl.disable(gl.CULL_FACE);
    let draws = 0;
    for (const [kind, I] of Object.entries(INST) as [InstKind, typeof INST[InstKind]][]) {
      if (!list.some(t => t.g.inst[kind])) continue;
      const C2 = C.inst[kind] || (C.inst[kind] = {}), prog = depthOnly ? (C2.depth ||= compile(gl, I.vs, FS_DEPTH)) : (C2.color ||= compile(gl, I.vs, hanokShader(FS))), u = prog.u, stride = INST_STRIDES[kind];   // (each compiled when first drawn: the big FS takes long to compile on some GPUs)
      let used = false;
      for (const { g, m, M, chunks } of list) {
        const gi = g.inst[kind]; if (!gi) continue;
        if (!used) {
          used = true; gl.useProgram(prog.p); this.uniforms(gl, u, depthOnly, glass, zoom); gl.uniform1f(u.u_S, S);
          gl.uniform4f(u.u_sk, num(T.skirtRiseM, 1), num(G.upK, .15), num(T.skirtEdgeM, .12), 0);
          gl.uniform4f(u.u_rf, .5, num(H.gableEndM, .6), num(H.thatch?.edgeM, .32), num(H.detail?.fasciaM, .16)); gl.uniform4f(u.u_rd, num(R.halfWidthM, .11), num(R.upM, .18), num(R.downM, .08), num(H.detail?.hipRidgeM, .14)); gl.uniform1f(u.u_bay, num(H.bayM, 2.4));
          gl.uniform4f(u.u_base, num(H.baseM, .55), num(H.thatch?.baseM, .3), num(H.detail?.platformOutM, .45), num(H.detail?.stepWidthM, 1.8));
          const D = H.detail || {}; gl.uniform4f(u.u_post, num(D.postM, .22), num(D.postOutM, .1), num(D.bracketM, .14), num(D.bracketOutM, .32));
        }
        const tpl = gi.tpl, [i0, n] = !hi ? tpl.far : zoom >= DETAIL_Z ? tpl.detail : this.phone ? tpl.nearPhone : tpl.near;
        gl.uniformMatrix4fv(u.u_matrix, false, M); gl.uniform1f(u.u_mpu, m.mpu); gl.uniform2f(u.u_wo, m.wox, m.woy);
        gl.bindVertexArray(gi.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gi.vbo);
        let run:{ a:number; b:number; grow:number } | null = null;
        const flush = () => {
          if (!run || run.b <= run.a) return;
          gl.uniform1f(u.u_grow, run.grow); const o = run.a * stride;
          for (const [loc, size, type, off] of I.attrs) gl.vertexAttribPointer(loc, size, type ? gl.UNSIGNED_BYTE : gl.FLOAT, false, stride, o + off);
          if (!this.skipDraw) gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, i0 * 2, run.b - run.a); draws++;
        };
        const join = Math.floor(INST_JOIN / (n / 3));
        for (let k = 0; k < chunks.length; k += 2) {
          const c = chunks[k] as BuiltChunk, [k0, kF, k1] = c.k[kind]!, grow = chunks[k + 1] as number;
          const runs = this.cellRuns(M, c.kc[kind], k0, hi ? k1 : kF, m.mpu * grow, join, box, glass);
          for (let q = 0; q < runs.length; q += 2) {
            const a = runs[q]!, b = runs[q + 1]!;
            if (run && run.b === a && run.grow === grow) { run.b = b; continue }   // (from afar a run joins only where no near-only records lie between: b === a)
            flush(); run = { a, b, grow };
          }
        }
        flush();
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindVertexArray(null); if (cull) gl.enable(gl.CULL_FACE);
    const P = depthOnly ? C.depth : this.colorProg(gl, C); gl.useProgram(P.p);
    return draws;
  }
  // 작은 칸(mesh.mts Cell) 가운데 [a, b) 안에서 보이는 것을 이어 붙인 구간들. 안 보이는 사이가 join 이하면 그냥 이어 그린다(그리기 호출이 더 비싸다)
  cellRuns(M:ArrayLike<number>, cells:readonly Cell[] | undefined, a:number, b:number, zs:number, join:number, box:number[] | null, glass:boolean):readonly number[] {
    const out = this.runs; out.length = 0;   // [첫, 끝, 첫, 끝 …] — 매 장 칸마다 부르니 배열 하나를 되쓴다(다음 부르기 전에 다 읽는다)
    if (b <= a) return out;
    if (this.noCull || !cells || cells.length < 2) { out.push(a, b); return out }
    for (const c of cells) {
      if (c.a < a || c.b > b || !this.inView(M, c, zs) || (box && !this.hitsBox(M, c, zs, box)) || (glass && !this.hitsBox(M, c, zs, this.xr!.U))) continue;
      const last = out.length - 1; if (last > 0 && c.a - out[last]! <= join) out[last] = c.b; else out.push(c.a, c.b);
    }
    return out;
  }
  // the chunk's screen box against a box in NDC (x0,y0,x1,y1): false only when every corner is in front of the camera and the boxes miss
  // (상자는 모서리를 볼수록 커지기만 한다 — 닿은 순간 true. 곱셈은 모서리마다 되풀이하지 않게 먼저, 더하는 차례는 그대로)
  hitsBox(M:ArrayLike<number>, c:BoxLike, zs:number, U:number[]) {
    const top = c.zmax * zs, u0 = U[0]!, v0 = U[1]!, u1 = U[2]!, v1 = U[3]!;
    const m0 = M[0]!, m1 = M[1]!, m3 = M[3]!, m4 = M[4]!, m5 = M[5]!, m7 = M[7]!, m8 = M[8]!, m9 = M[9]!, m11 = M[11]!, m12 = M[12]!, m13 = M[13]!, m15 = M[15]!;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? c.x1 : c.x0, y = i & 2 ? c.y1 : c.y0, z = i & 4 ? top : 0, w = m3 * x + m7 * y + m11 * z + m15;
      if (w <= 1e-9) return true;
      const nx = (m0 * x + m4 * y + m8 * z + m12) / w, ny = (m1 * x + m5 * y + m9 * z + m13) / w;
      if (nx < x0) x0 = nx; if (nx > x1) x1 = nx; if (ny < y0) y0 = ny; if (ny > y1) y1 = ny;
      if (!(x1 < u0 || x0 > u1 || y1 < v0 || y0 > v1)) return true;
    }
    return false;
  }
  // the chunk's box against the clip volume: out when all eight corners lie beyond one plane; a box with a
  // corner behind the camera is kept (its plane tests mean nothing there)
  // (앞에 있는 모서리들이 함께 넘은 면이 하나도 없어진 순간 나머지와 상관없이 true — 화면 안 조각은 대개 첫 모서리에서 끝난다)
  inView(M:ArrayLike<number>, c:BoxLike, zs:number) {
    const top = c.zmax * zs, m0 = M[0]!, m1 = M[1]!, m2 = M[2]!, m3 = M[3]!, m4 = M[4]!, m5 = M[5]!, m6 = M[6]!, m7 = M[7]!, m8 = M[8]!, m9 = M[9]!, m10 = M[10]!, m11 = M[11]!, m12 = M[12]!, m13 = M[13]!, m14 = M[14]!, m15 = M[15]!;
    let out = 31, behind = 0;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? c.x1 : c.x0, y = i & 2 ? c.y1 : c.y0, z = i & 4 ? top : 0, w = m3 * x + m7 * y + m11 * z + m15;
      if (w <= 0) { behind++; continue }
      const cx = m0 * x + m4 * y + m8 * z + m12, cy = m1 * x + m5 * y + m9 * z + m13, cz = m2 * x + m6 * y + m10 * z + m14;
      let o = 0; if (cx < -w) o |= 1; if (cx > w) o |= 2; if (cy < -w) o |= 4; if (cy > w) o |= 8; if (cz > w) o |= 16;
      out &= o; if (out === 0) return true;
    }
    return behind > 0 && behind < 8;
  }
  // for the report / tests
  info() { const t = [...this.tiles.values()]; return { workers: this.workers ? this.workers.length : null, through: this.through.size, tiles: t.length, ready: t.filter(e => e.state === 'ready').length, visible: this.visible.length, buildings: t.reduce((s, e) => s + (e.mesh?.count || 0), 0), bytes: t.reduce((s, e) => s + (e.bytes || 0), 0), ...this.stats } }
}
