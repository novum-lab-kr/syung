// 내 위치 캐릭터: 줌 15 부터 노란 점 대신 열차 캔버스에 서 있는 작은 3D 사람. 걸으면 다리 · 팔을 흔들고, 서 있으면 가만히 선다.
// 모양은 이름으로 등록해 바꿔 쓴다(registerAvatar — 모양 파일은 web/map/avatars/, 본체가 첫 화면에서 등록한다). 어느 모양인지는 모드 설정 me.look.
// 다른 화면 파일을 import 하지 않는다: 본체가 위치를 넣고(createMyMotion) overlay 가 그린다(AvatarRenderer).
import { shaderLook, styledShaders } from '../lib/shader_look.mts';
import { wirePaper } from '../lib/paper_grain.mts';
const RAD = Math.PI / 180;

// 모양 파일(web/map/avatars/*.mts)이 받는 짓기 도구와 넘기는 모양
export type AvatarPart = 'body' | 'legL' | 'legR' | 'armL' | 'armR';
type V3 = readonly number[];
export type AvatarBox = (x0:number, y0:number, z0:number, x1:number, y1:number, z1:number, color:string, part?:AvatarPart)=>void;
export type AvatarQuad = (a:V3, b:V3, c:V3, d:V3, n:V3, color:string, part?:AvatarPart | readonly AvatarPart[], pivot?:readonly (number | null)[] | null)=>void;
export interface AvatarTools { box:AvatarBox; quad:AvatarQuad }
export interface AvatarLook { build(tools:AvatarTools):void; rig:{ hip:number; shoulder:number }; name?:string; darkColors?:Record<string, string> }   // darkColors: 다크 테마에서 바꿔 칠할 색(모양에 적은 것만)
// 위치(GeolocationPosition 모양)와 이 프레임의 모습
interface PositionLike { coords:{ longitude:number; latitude:number; accuracy?:number | null }; timestamp?:number }
export interface MyPose { lngLat:number[]; yaw:number | null; walk:number; phase:number; animating:boolean; beam:{ faint:boolean } | null }   // beam: 폰이 향한 쪽(yaw)을 알 때만 — 부채꼴
type Uniforms<K extends string> = Record<K, WebGLUniformLocation | null>;
type AvatarUniform = 'matrix' | 'pose' | 'unit' | 'walk' | 'phase' | 'fade' | 'dark' | 'nod' | 'shade' | 'stand';
interface MeshPart { vao:WebGLVertexArrayObject; buf:WebGLBuffer; count:number }
interface AvatarMesh { body:MeshPart; shadow:MeshPart; points:Float32Array }   // points: 몸 꼭짓점 자리(x y z) — 화면 윤곽(outline)용
export interface AvatarRenderOptions { look?:string | null; world:readonly number[]; origin:readonly number[]; yaw:number; scale:number; unit:number; walk?:number; phase?:number; dark?:boolean; nod?:number; lightYaw?:number; behind?:number }
export type AvatarOutlineOptions = Pick<AvatarRenderOptions, 'look' | 'world' | 'yaw' | 'scale' | 'unit' | 'dark'>
export interface MarkerRenderOptions { world:readonly number[]; origin:readonly number[]; zoom:number; bearing:number; pitch:number; dark?:boolean }
export const AVATAR_MINZOOM = 15;   // 이 줌부터 캐릭터, 아래는 지금처럼 노란 점(map/layers.mjs 의 me 층 maxzoom)
// 키(px): 줌 15 에서 28 px → 16 33 px · 18 48 px, 18 부터는 줌 하나에 1.5배(19 72 px · 20 108 px).
// 화면 크기를 붙잡아 두면 확대할수록 지도에 비해 작아 보였고(행님 2026-10-22: 18 부터는 줄이지 말자), 지도와 같이 2배씩은 너무 컸다(행님: 쫌만 줄이자)
// 0.7배: 옛 키(줌 15 40 px · 16 47 px)는 가게 아이콘 · 출구 번호 옆에서 너무 컸다(2026-12-13 사용자 「내위치 새싹이도 사이즈좀 줄여줘」).
// 줌 15 의 28 px 는 바로 아래 줌의 노란 점(흰 테 지름 28 px — map/layers me-ring)과 같아 점 → 캐릭터로 바뀔 때 크기가 튀지 않는다
const AVATAR_SIZE = .7;
export function avatarScale(zoom:number) { const d = Math.max(0, Math.min(3, zoom - 15)); return AVATAR_SIZE * (40 + d * 6 + d * d * 1.2) * 1.5 ** Math.max(0, zoom - 18) }

// 모양 등록: {build({box, quad}), rig: {hip, shoulder}, name}. 좌표는 x = 앞(얼굴), y = 왼쪽, z = 위, 발바닥 0 · 키 1.
// part: 'body'(머리 포함, 안 움직임) · 'legL' · 'legR'(z = rig.hip 을 축으로 흔듦) · 'armL' · 'armR'(z = rig.shoulder 축, 다리와 반대).
// quad 는 꼭짓점마다 부위를 줄 수 있다(part 에 넷의 목록, pivot [x, z]): 손에 쥔 풍선 줄처럼 아래 끝만 팔을 따라가고 위 끝은 가만히
const LOOKS = new Map<string, AvatarLook>();
export function registerAvatar(id:string, look:AvatarLook) { LOOKS.set(id, look) }
export function avatarLooks() { return [...LOOKS.keys()] }

const PARTS:Record<string, number> = { body: 0, legL: 1, legR: 2, armL: 3, armR: 4 };
const HEAD_PART = 6;   // 몸통 윗면 위쪽의 몸(사람형 모양의 머리): 목을 축으로 고개를 든다(u_nod — 내 위치 캐릭터는 0)
const NECK = .43;
// 고른 곳 · 검색한 곳의 슝 마커: 내 위치 캐릭터와 같은 키(위 avatarScale — 줌 15 이하 28 px · 16 33 px · 18 48 px · 같이 줄이고 늘린다 2026-12-13 사용자 「위치 검색 새싹이도 사이즈 동일하게」), 올려다보는 각의 이만큼 고개를 든다(정면으로 다 들면 얼굴이 하늘을 향한다)
// 1.5배(줌 16 71 px)는 출발 · 도착 점(지름 22 px — ui/journey.mts)과 내 위치 캐릭터 옆에서 너무 컸다(2026-12-13 사용자 「사이즈가 너무 커」)
export const MARKER_SIZE = 1;
const MARKER_LOOK = 'sprout', NOD_RATE = .6;
const MARKER_LIGHT_YAW = Math.atan2(.65, -.5);   // 얼굴이 늘 빛 쪽(아래 FS 의 빛)이게: 지도를 돌려도 어두워지지 않는다
// 기울기 → 고개 든 각. 카메라가 위에 있을수록(pitch 가 작을수록) 더 든다
export const nodAngle = (pitch:number) => (90 - pitch) * NOD_RATE * RAD;
// 화면 쪽을 보는 방향(내 위치 캐릭터가 방향을 모를 때와 같다)
export const facingYaw = (bearing:number) => Math.atan2(Math.cos(bearing * RAD), -Math.sin(bearing * RAD));
const hex = (c:string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
// 꼭짓점: 자리 3 · 법선 3 · 색 3 · 부위 1 · 축(x, z) 2 = 12 float. 부위 5 = 바닥 그림자(축 칸에 원 안 좌표 −1~1)
export function buildAvatarMesh({ build, rig, darkColors }:AvatarLook, { dark = false } = {}) {
  const data:number[] = [];
  const put = (p:V3, n:V3, rgb:number[], part:number, pivot:number[]) => data.push(...p, ...n, ...rgb, part, ...pivot);
  const quad:AvatarQuad = (a, b, c, d, n, color, part = 'body', pivot = null) => {
    const P = [a, b, c, d], K = (Array.isArray(part) ? part : [part, part, part, part]).map(p => PARTS[p] ?? 0), rgb = hex((dark && darkColors?.[color]) || color);
    // 축: 다리 · 팔은 이 면들의 x 가운데(상자는 아래 box 가 상자 가운데를 넘긴다), 높이는 그 꼭짓점 부위의 rig
    const px = pivot ? pivot[0]! : (Math.min(a[0]!, b[0]!, c[0]!, d[0]!) + Math.max(a[0]!, b[0]!, c[0]!, d[0]!)) / 2;
    const pv = (k:number) => [px, pivot && pivot[1] != null && k ? pivot[1]! : k === 1 || k === 2 ? rig.hip : k ? rig.shoulder : 0];
    const head = K.every(k => k === 0) && Math.min(a[2]!, b[2]!, c[2]!, d[2]!) >= NECK;
    for (const i of [0, 1, 2, 0, 2, 3]) put(P[i]!, n, rgb, head ? HEAD_PART : K[i]!, head ? [0, NECK] : pv(K[i]!));
  };
  const box:AvatarBox = (x0, y0, z0, x1, y1, z1, color, part = 'body') => {
    const k = PARTS[part] ?? 0, pv = [(x0 + x1) / 2, k === 1 || k === 2 ? rig.hip : k ? rig.shoulder : 0];
    quad([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[0,-1,0],color,part,pv);
    quad([x1,y1,z0],[x0,y1,z0],[x0,y1,z1],[x1,y1,z1],[0,1,0],color,part,pv);
    quad([x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[x1,y0,z1],[1,0,0],color,part,pv);
    quad([x0,y1,z0],[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[-1,0,0],color,part,pv);
    quad([x0,y1,z1],[x1,y1,z1],[x1,y0,z1],[x0,y0,z1],[0,0,1],color,part,pv);
    quad([x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[0,0,-1],color,part,pv);
  };
  build({ box, quad });
  // 바닥 그림자: 발밑의 원 · 둘레 고리(먼저, 깊이 없이 그린다 — 모양은 FS 부위 5)
  const S = .42, sh = [[-S,-S,-1,-1],[S,-S,1,-1],[S,S,1,1],[-S,-S,-1,-1],[S,S,1,1],[-S,S,-1,1]] as [number, number, number, number][];
  const shadow:number[] = [];
  for (const [x, y, u, v] of sh) shadow.push(x, y, .004, 0, 0, 1, 0, 0, 0, 5, u, v);
  return { body: new Float32Array(data), shadow: new Float32Array(shadow) };
}

// 움직임: 위치를 받을 때마다 fix(), 그릴 때마다 at(지금) → {lngLat, yaw, walk, phase}.
// GPS 는 서 있어도 몇 m 씩 튄다 — 최근 6초 안에서 3초 넘게 쌓인 이동이 정확도의 반 · 5 m 보다 크고(천천히 걸어도 0.85 m/s 면 잡힌다),
// 그 속도가 사람 걸음(0.5~3 m/s)일 때만 걷는다. 더 빠르면 탄 것(열차 · 버스)으로 보고 서 있는다.
// 화면의 자리는 새 위치로 순간이동하지 않고 0.6초 남짓에 미끄러져 간다(그 사이 걷는 모습).
const M_PER_DEG = 111320;
const metres = (a:readonly number[], b:readonly number[]) => { const k = Math.cos(((a[1]! + b[1]!) / 2) * RAD); return Math.hypot((b[0]! - a[0]!) * M_PER_DEG * k, (b[1]! - a[1]!) * M_PER_DEG) };
export function createMyMotion({ now = () => performance.now() }:{ now?:()=>number } = {}) {
  let fixes:{ p:number[]; t:number; acc:number }[] = [], shown:number[] | null = null, target:number[] | null = null, yaw:number | null = null, walking = false, lastMove = -Infinity, walk = 0, phase = 0, at:number | null = null, gap = 1000, riding = false, face:{ yaw:number; faint:boolean } | null = null;
  const WINDOW = 10000, RECENT = 6000, MIN_SPAN = 3000;
  // 멈춘 뒤 서기까지: 2초, 위치가 띄엄띄엄 오면(2~3초 간격) 그 간격의 1.5배 — 다음 위치를 기다리는 동안 섰다 걸었다 깜빡이지 않게(많아야 6초)
  const hold = () => Math.min(6000, Math.max(2000, gap * 1.5));
  const facing = () => riding ? null : face;
  return {
    // pos: GeolocationPosition 모양({coords:{longitude, latitude, accuracy}, timestamp}). t 는 받은 때(now 시계)
    fix(pos:PositionLike, t = now()) {
      const c = pos.coords, p = [c.longitude, c.latitude], acc = Number.isFinite(c.accuracy) ? c.accuracy as number : 30;
      if (!shown || metres(shown, p) > 200) { shown = p.slice(); fixes = [] }   // 처음 · 멀리 뛰면 그 자리로
      if (fixes.length) gap = t - fixes[fixes.length - 1]!.t;
      target = p; fixes.push({ p, t, acc }); while (fixes.length > 1 && t - fixes[0]!.t > WINDOW) fixes.shift();
      const recent = fixes.filter(f => t - f.t <= RECENT), a = recent[0]!, d = metres(a.p, p), span = t - a.t, speed = span > 0 ? d / (span / 1000) : 0;
      const meanAcc = recent.reduce((s, f) => s + f.acc, 0) / recent.length;
      const moved = span >= MIN_SPAN && d > Math.max(5, meanAcc * .5) && speed >= .5;
      if (span >= MIN_SPAN || fixes.length === 1) riding = moved && speed > 3;
      if (moved && speed <= 3) { walking = true; lastMove = t }
      else if (moved) walking = false;   // 탄 것: 서 있는다(방향은 바꾼다)
      else if (t - lastMove > hold()) walking = false;
      // 방향: 움직이는 동안, 지금 자리에서 3 m 넘게 떨어진 가장 가까운 지난 위치 → 지금(메르카토르 x 동 · y 남 — 버스 yaw 와 같다)
      if ((moved || walking) && !facing()) for (let i = fixes.length - 2; i >= 0; i--) {
        const q = fixes[i]!.p; if (metres(q, p) <= 3) continue;
        yaw = Math.atan2(-(p[1]! - q[1]!), (p[0]! - q[0]!) * Math.cos(p[1]! * RAD)); break;
      }
    },
    // 폰이 향한 쪽(캐릭터 각 — lib/heading headingYaw · null = 모름). 걷거나 서 있는 동안 이쪽을 본다 · 탈것으로 빨리 옮기는 동안은 이동 방향 그대로.
    // 모르게 되면 보던 쪽에 남고, 걸으면 다시 걸어간 쪽
    face(next:number | null, faint = false) { face = next === null ? null : { yaw: next, faint }; },
    // 위치 동의를 철회했다: 처음 상태로(다음 위치가 올 때까지 그리지 않는다)
    clear() { fixes = []; shown = target = yaw = at = null; walking = riding = false; lastMove = -Infinity; walk = phase = 0; gap = 1000 },
    has: () => !!shown,
    shown: () => shown && shown.slice(),   // 지금 그린 자리(파장 · 열차 캔버스가 같이 쓴다), 아직 없으면 null
    // 이 프레임의 모습. 움직이는 중이면 animating true(부르는 쪽이 다음 프레임을 부탁한다)
    at(t = now()):MyPose | null {
      if (!shown) return null;
      const dt = at == null ? 0 : Math.min(.25, Math.max(0, (t - at) / 1000)); at = t;
      if (t - lastMove > hold()) walking = false;
      const k = 1 - Math.exp(-dt / .25);
      shown[0]! += (target![0]! - shown[0]!) * k; shown[1]! += (target![1]! - shown[1]!) * k;
      walk += ((walking ? 1 : 0) - walk) * (1 - Math.exp(-dt / .15));
      phase = (phase + dt * 1.7 * Math.max(walk, .001)) % 1;   // 걸음 1.7 번/초, 멈추면 그 자리에서 다리를 모은다(진폭 walk)
      const gliding = metres(shown, target!) > .05, seen = facing();
      let turning = false;
      if (seen) {   // 가까운 쪽으로 0.2초 남짓에 돈다
        const left = yaw === null ? 0 : Math.atan2(Math.sin(seen.yaw - yaw), Math.cos(seen.yaw - yaw));
        turning = Math.abs(left) > .01;
        yaw = turning ? yaw! + left * (1 - Math.exp(-dt / .1)) : seen.yaw;
      }
      return { lngLat: shown.slice(), yaw, walk, phase, animating: gliding || turning || walk > .01, beam: seen && { faint: seen.faint } };
    },
    get walking() { return walking },
  };
}

const VS = `#version 300 es
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_normal; layout(location=2) in vec3 a_color;
layout(location=3) in float a_part; layout(location=4) in vec2 a_pivot;
uniform mat4 u_matrix; uniform vec4 u_pose; uniform float u_unit,u_walk,u_phase,u_nod,u_shade; uniform vec3 u_stand;
out vec3 v_normal; out vec3 v_color; out vec2 v_disc; flat out float v_part;
void main(){vec3 p=a_pos,n=a_normal;float ph=6.2832*u_phase,a=0.;
  // 다리: 엉덩이 축, 왼발 · 오른발 반대 박자. 팔: 어깨 축, 같은 쪽 다리와 반대
  if(a_part>.5&&a_part<2.5)a=u_walk*.5*sin(ph)*(a_part<1.5?1.:-1.);
  else if(a_part>2.5&&a_part<4.5)a=-u_walk*.4*sin(ph)*(a_part<3.5?1.:-1.);
  else if(a_part>5.5)a=u_nod;
  if(a!=0.){float ca=cos(a),sa=sin(a);vec2 d=vec2(p.x-a_pivot.x,p.z-a_pivot.y);p.x=a_pivot.x+ca*d.x-sa*d.y;p.z=a_pivot.y+sa*d.x+ca*d.y;
    n=vec3(ca*n.x-sa*n.z,n.y,sa*n.x+ca*n.z);}
  if(a_part<4.5||a_part>5.5)p.z+=u_walk*.03*abs(sin(ph));   // 걸음마다 살짝 들썩(그림자는 바닥에)
  float c=cos(u_pose.z),s=sin(u_pose.z);vec3 w=p*u_pose.w*u_unit;w.xy=vec2(c*w.x-s*w.y,s*w.x+c*w.y)+u_pose.xy;
  float cs=cos(u_shade),ss=sin(u_shade);gl_Position=u_matrix*vec4(w,1.);if(u_stand.z>.5)gl_Position.z=u_stand.x*gl_Position.y+u_stand.y*gl_Position.w;v_normal=vec3(cs*n.x-ss*n.y,ss*n.x+cs*n.y,n.z);v_color=a_color;v_part=a_part;v_disc=a_pivot;}`;
const FS = `#version 300 es
precision highp float;in vec3 v_normal;in vec3 v_color;in vec2 v_disc;flat in float v_part;uniform float u_fade,u_dark;out vec4 o;
void main(){vec3 col=v_color;float alpha=1.;
  if(v_part>4.5&&v_part<5.5){float d=length(v_disc),core=mix(.4,.52,u_dark)*(1.-smoothstep(.25,.7,d)),ring=mix(.5,.6,u_dark)*smoothstep(.72,.8,d)*(1.-smoothstep(.88,.96,d));
    alpha=max(core,ring);col=ring>core?mix(vec3(.05,.06,.06),vec3(.82,.88,.86),u_dark):vec3(.05,.06,.06);}   // 발밑 자국: 진한 그림자 + 작은 고리(다크는 밝은 고리) — 땅이 돌 때 땅에 붙어 보이게(2026-12-21 19단계 사용자 A)
  else col*=.74+.26*max(dot(normalize(v_normal),normalize(vec3(-.5,.65,1.))),0.);   // 버스와 같은 빛
  alpha*=u_fade;if(alpha<.005)discard;o=vec4(col*alpha,alpha);}`;

// 폰이 향한 쪽 부채꼴: 바닥에 눕힌 네모 하나 · 앞(+x)으로 벌어지고 멀수록 옅다. 흐림(u_tint.a) = 나침반 정확도가 낮을 때
const BEAM_VS = `#version 300 es
uniform mat4 u_matrix; uniform vec4 u_pose; out vec2 v_at;
void main(){v_at=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;float c=cos(u_pose.z),s=sin(u_pose.z);vec2 w=v_at*u_pose.w;gl_Position=u_matrix*vec4(c*w.x-s*w.y+u_pose.x,s*w.x+c*w.y+u_pose.y,0.,1.);}`;
const BEAM_FS = `#version 300 es
precision highp float;in vec2 v_at;uniform vec4 u_tint;out vec4 o;
void main(){float far=length(v_at),side=abs(atan(v_at.y,v_at.x));float alpha=u_tint.a*(1.-smoothstep(.25,1.,far))*smoothstep(.12,.2,far)*(1.-smoothstep(.5,.62,side));if(alpha<.005)discard;o=vec4(u_tint.rgb*alpha,alpha);}`;
const BEAM_PX = 62;   // 줌 15 이하에서 부채꼴 길이(px) — 캐릭터가 커지면 같은 비율로

export class AvatarRenderer {
  // 필드는 선언만(declare — 실행 코드 없음)
  declare matrix:Float32Array; declare gl:WebGL2RenderingContext | null; declare p:WebGLProgram | null; declare look:string; declare meshes:Map<string, AvatarMesh>; declare u:Uniforms<AvatarUniform>; declare beam:{ p:WebGLProgram; vao:WebGLVertexArrayObject; u:Uniforms<'matrix' | 'pose' | 'tint'> } | null;
  constructor() { this.matrix = new Float32Array(16) }
  init(gl:WebGL2RenderingContext) {
    if (this.gl === gl && this.p && this.look === shaderLook()) return;
    if (this.gl === gl && this.p) { gl.deleteProgram(this.p); if (this.beam) { gl.deleteProgram(this.beam.p); gl.deleteVertexArray(this.beam.vao) } }   // 그림체만 바뀌었다(모드 전환): 모양은 그대로 쓴다
    else this.meshes = new Map();
    const { vs, fs } = styledShaders('avatar', VS, FS); this.look = shaderLook();
    this.gl = gl; this.p = buildProgram(gl, vs, fs); this.beam = null; wirePaper(gl, this.p);
    this.u = Object.fromEntries((['matrix', 'pose', 'unit', 'walk', 'phase', 'fade', 'dark', 'nod', 'shade', 'stand'] as const).map(k => [k, gl.getUniformLocation(this.p!, 'u_' + k)])) as Uniforms<AvatarUniform>;
  }
  // 모양마다 한 번 짓는다(몸 · 그림자 두 묶음). 다크 색이 따로 있는 모양은 다크 한 벌을 더(테마가 바뀌어도 두 벌을 재사용)
  mesh(id:string | null | undefined, dark = false) {
    const look = LOOKS.get(id!); if (!look) return null;
    const key = dark && look.darkColors ? `${id}:dark` : id!;
    let m = this.meshes.get(key); if (m) return m;
    const gl = this.gl!, built = buildAvatarMesh(look, { dark });
    const entries = Object.entries(built).map(([k, data]) => {
      const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (const [loc, n, off] of [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 1, 9], [4, 2, 10]] as [number, number, number][]) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 48, off * 4) }
      return [k, { vao, buf, count: data.length / 12 }];
    });
    const points = new Float32Array(built.body.length / 4);   // 꼭짓점 12 float 중 앞 3(자리)만
    for (let at = 0, to = 0; at < built.body.length; at += 12, to += 3) points.set(built.body.subarray(at, at + 3), to);
    m = { ...Object.fromEntries(entries), points } as unknown as AvatarMesh;
    gl.bindVertexArray(null); this.meshes.set(key, m); return m;
  }
  // world: 메르카토르 [x, y], yaw: 앞 방향(라디안, 버스와 같음), scale: 키 px, unit: 1/(512·2^줌),
  // nod: 고개 든 각, lightYaw: 빛을 셈할 때의 방향(없으면 yaw)
  // behind: 부르기 전에 써 둔 깊이(건물)에 가린 부분을 이만큼만 비치게(0 이면 가린 부분은 안 그린다). 0 보다 크면 그 깊이는 지워지고 몸 깊이만 남는다
  render(gl:WebGL2RenderingContext, matrix:ArrayLike<number>, { look = null, world, origin, yaw, scale, unit, walk = 0, phase = 0, dark = false, nod = 0, lightYaw = yaw, behind = 0 }:AvatarRenderOptions) {
    this.init(gl); const m = this.mesh(look, dark) || this.mesh(LOOKS.keys().next().value, dark); if (!m) return;
    this.matrix.set(matrix); for (let i = 0; i < 4; i++) this.matrix[12 + i] = matrix[i]! * origin[0]! + matrix[4 + i]! * origin[1]! + matrix[12 + i]!;
    gl.useProgram(this.p); gl.uniformMatrix4fv(this.u.matrix, false, this.matrix);
    gl.uniform4f(this.u.pose, world[0]! - origin[0]!, world[1]! - origin[1]!, yaw, scale); gl.uniform1f(this.u.unit, unit);
    gl.uniform1f(this.u.walk, walk); gl.uniform1f(this.u.phase, phase); gl.uniform1f(this.u.dark, dark ? 1 : 0); gl.uniform1f(this.u.nod, nod); gl.uniform1f(this.u.shade, lightYaw);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const draw = (b:MeshPart, fade:number, func:number, write:boolean) => { gl.uniform1f(this.u.fade, fade); gl.depthFunc(func); gl.depthMask(write); gl.bindVertexArray(b.vao); gl.drawArrays(gl.TRIANGLES, 0, b.count) };
    draw(m.shadow, 1, gl.LEQUAL, false);
    if (behind > 0) {
      draw(m.shadow, behind, gl.GREATER, false);
      // 몸 자리에 진하기(알파)만 먼저 찍고 — 가린 곳 behind · 안 가린 곳 1 — 맨 앞 면의 색에 그 알파를 곱한다: 겹친 팔 · 다리나 발밑 고리가 비친 몸에 겹쳐 보이지 않는다
      gl.uniform3fv(this.u.stand, this.standPlane(world[0]! - origin[0]!, world[1]! - origin[1]!, scale * unit));
      gl.colorMask(false, false, false, true); gl.blendFunc(gl.ONE, gl.ZERO);
      draw(m.body, behind, gl.GREATER, false); draw(m.body, 1, gl.LEQUAL, false);
      gl.uniform3f(this.u.stand, 0, 0, 0); gl.colorMask(true, true, true, true);
      gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.blendFuncSeparate(gl.DST_ALPHA, gl.ZERO, gl.ZERO, gl.ONE); draw(m.body, 1, gl.LEQUAL, true);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } else draw(m.body, 1, gl.LEQUAL, true);
    gl.bindVertexArray(null); gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
  }
  // 가림을 따질 판: 서 있는 자리에 화면을 보고 똑바로 세운 판의 깊이(z = [0]·y + [1]·w, [2] = 켬). 몸은 화면 크기가 늘 같아 실제로는 몇 m 폭이라,
  // 몸의 깊이로 따지면 바로 옆 · 뒤 건물을 파고들어 얼굴이 사선으로 잘린다. 곧장 내려다보면 판이 서지 않아 발밑 깊이 하나로 본다
  standPlane(x:number, y:number, height:number):[number, number, number] {
    const M = this.matrix, at = (z:number) => { const w = M[3]! * x + M[7]! * y + M[11]! * z + M[15]!; return [(M[1]! * x + M[5]! * y + M[9]! * z + M[13]!) / w, (M[2]! * x + M[6]! * y + M[10]! * z + M[14]!) / w] as const };
    const [footY, footZ] = at(0), [headY, headZ] = at(height), rise = headY - footY;
    if (!(rise > .002)) return [0, footZ, 1];
    const slope = (headZ - footZ) / rise; return [slope, footZ - slope * footY, 1];
  }
  // 폰이 향한 쪽 부채꼴(캐릭터 · 노란 점보다 먼저 부른다 — 발밑에 깔린다)
  renderBeam(gl:WebGL2RenderingContext, matrix:ArrayLike<number>, { world, origin, yaw, zoom, faint, dark = false }:{ world:readonly number[]; origin:readonly number[]; yaw:number; zoom:number; faint:boolean; dark?:boolean }) {
    this.init(gl);
    if (!this.beam) { const { vs, fs } = styledShaders('beam', BEAM_VS, BEAM_FS), p = buildProgram(gl, vs, fs); this.beam = { p, vao: gl.createVertexArray(), u: Object.fromEntries((['matrix', 'pose', 'tint'] as const).map(name => [name, gl.getUniformLocation(p, 'u_' + name)])) as Uniforms<'matrix' | 'pose' | 'tint'> }; }
    this.matrix.set(matrix); for (let i = 0; i < 4; i++) this.matrix[12 + i] = matrix[i]! * origin[0]! + matrix[4 + i]! * origin[1]! + matrix[12 + i]!;
    gl.useProgram(this.beam.p); gl.uniformMatrix4fv(this.beam.u.matrix, false, this.matrix);
    gl.uniform4f(this.beam.u.pose, world[0]! - origin[0]!, world[1]! - origin[1]!, yaw, BEAM_PX * avatarScale(zoom) / avatarScale(AVATAR_MINZOOM) / (512 * 2 ** zoom));
    const [red, green, blue] = dark ? [1, .83, 0] : [.93, .55, 0];   // 밝은 지도에서는 노랑이 묻혀 짙은 호박색
    gl.uniform4f(this.beam.u.tint, red!, green!, blue!, faint ? .3 : .75);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.beam.vao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null); gl.enable(gl.DEPTH_TEST);
  }
  // 고른 곳의 슝 마커: 늘 카메라를 보고 고개만 기울기를 따른다. 앞서 그린 깊이를 비워 건물 · 열차에 가리지 않는다(캔버스 맨 마지막에 부른다)
  renderMarker(gl:WebGL2RenderingContext, matrix:ArrayLike<number>, { world, origin, zoom, bearing, pitch, dark = false }:MarkerRenderOptions) {
    gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
    this.render(gl, matrix, { look: MARKER_LOOK, world, origin, yaw: facingYaw(bearing), scale: avatarScale(zoom) * MARKER_SIZE, unit: 1 / (512 * 2 ** zoom), dark, nod: nodAngle(pitch), lightYaw: MARKER_LIGHT_YAW });
  }
  // 마커가 화면(CSS px)에서 차지하는 윤곽(renderMarker 와 같은 크기 · 방향 — 고개 기울기는 뺀다) — 심시티 지붕 이름표가 비켜 간다
  markerOutline(matrix:ArrayLike<number>, { world, zoom, bearing }:{ world:readonly number[]; zoom:number; bearing:number }, width:number, height:number) {
    return this.outline(matrix, { look: MARKER_LOOK, world, yaw: facingYaw(bearing), scale: avatarScale(zoom) * MARKER_SIZE, unit: 1 / (512 * 2 ** zoom) }, width, height);
  }
  // 화면(CSS px)에서 몸이 차지하는 윤곽: 몸 꼭짓점을 render 와 같은 셈으로 옮긴 볼록 껍질(선 자세 · 걸음 들썩임은 뺀다). 못 셈하면 null
  outline(matrix:ArrayLike<number>, { look = null, world, yaw, scale, unit, dark = false }:AvatarOutlineOptions, width:number, height:number) {
    if (!this.gl) return null; const m = this.mesh(look, dark) || this.mesh(LOOKS.keys().next().value, dark); if (!m) return null;
    const cos = Math.cos(yaw), sin = Math.sin(yaw), size = scale * unit, pts:[number, number][] = [];
    for (let at = 0; at < m.points.length; at += 3) {
      const px = m.points[at]! * size, py = m.points[at + 1]! * size, pz = m.points[at + 2]! * size;
      const wx = cos * px - sin * py + world[0]!, wy = sin * px + cos * py + world[1]!;   // render 는 origin 을 뺀 자리 × origin 을 접은 행렬 — 같은 값
      const cx = matrix[0]! * wx + matrix[4]! * wy + matrix[8]! * pz + matrix[12]!, cy = matrix[1]! * wx + matrix[5]! * wy + matrix[9]! * pz + matrix[13]!, cw = matrix[3]! * wx + matrix[7]! * wy + matrix[11]! * pz + matrix[15]!;
      if (!(cw > 0)) return null;
      pts.push([(cx / cw * .5 + .5) * width, (.5 - cy / cw * .5) * height]);
    }
    return convexHull(pts);
  }
  dispose() {
    if (!this.gl) return; const gl = this.gl;
    for (const m of this.meshes.values()) for (const b of Object.values(m)) { gl.deleteBuffer(b.buf); gl.deleteVertexArray(b.vao) }
    if (this.beam) { gl.deleteProgram(this.beam.p); gl.deleteVertexArray(this.beam.vao); this.beam = null; }
    gl.deleteProgram(this.p); this.p = null; this.gl = null;
  }
}
function buildProgram(gl:WebGL2RenderingContext, vertex:string, fragment:string):WebGLProgram {
  const program = gl.createProgram();
  for (const [kind, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as [number, string][]) {
    const shader = gl.createShader(kind)!; gl.shaderSource(shader, src); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader)!);
    gl.attachShader(program, shader); gl.deleteShader(shader);
  }
  gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!);
  return program;
}
// 볼록 껍질(monotone chain): 점들을 감싸는 다각형 꼭짓점(차례대로)
function convexHull(points:[number, number][]) {
  const sorted = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o:[number, number], a:[number, number], b:[number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list:[number, number][]) => { const out:[number, number][] = []; for (const pt of list) { while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, pt) <= 0) out.pop(); out.push(pt) } out.pop(); return out };
  return [...half(sorted), ...half(sorted.slice().reverse())];
}
