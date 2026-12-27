// 수채화 모드의 나무: 공 · 원뿔 모형 대신 카메라를 보는 납작한 붓 그림 한 장(나무 하나 = 네모 하나 — 꼭짓점 자료 없음). 자리 · 키 · 나타나는 차례는 life.mts 의 나무 기록 그대로.
// 색 칸 0 = 풀빛 나무 · 1 = 먹빛 나무 · 2 = 벚꽃. 공원 나무는 두세 그루가 겹친 무리로 그린다.
export interface SketchTreeView { matrix:Float32List; mu:number; fade:readonly [number, number]; keep:number; bearing:number; pitch:number; colors:number[]; trunk:number[]; dark:boolean; pen:boolean; ink?:boolean; mpp:number }   // ink: 색 펜(종이색 몸 + 색 펜 선) — pen 보다 먼저 본다
import { PAPER_GLSL, wirePaper } from '../lib/paper_grain.mts';
import { PEN_LINES_GLSL } from '../lib/pen_lines.mts';
const VS = `#version 300 es
layout(location=3) in vec4 i_a;   // x, y (local m), 키 m, 수관 지름 m
layout(location=4) in vec4 i_b;   // 모양, 색 칸, 차례, 방향
layout(location=5) in float i_k;  // 0 길, 1 공원
uniform mat4 u_matrix; uniform float u_mu, u_keep, u_mpp; uniform vec2 u_fade, u_tilt; uniform vec4 u_axes; uniform vec3 u_pal[3];
out vec2 v_q; flat out vec3 v_leaf; flat out vec4 v_tree;   // v_tree: 씨앗, 색 칸, 그루 수, 키(화면 px)
void main(){
  float s = (i_k < .5 ? u_fade.x : u_fade.y) * (1. - smoothstep(u_keep - .03, u_keep + .03, i_b.z));
  if (s <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float seed = fract(i_b.w * 7.31 + i_b.z * 13.7), H = i_a.z * s * (.85 + .4 * seed), many = i_k < .5 ? 1. : i_b.y > 1.5 ? 1. : 2. + step(.45, fract(seed * 5.7));
  vec2 c = vec2(gl_VertexID == 1 || gl_VertexID == 2 || gl_VertexID == 4 ? 1. : -1., gl_VertexID == 2 || gl_VertexID == 4 || gl_VertexID == 5 ? 1. : 0.);
  v_q = vec2(c.x * .74, mix(-.1, 1.06, c.y));                      // 키 = 1 인 그림 자리
  vec2 ground = i_a.xy + (u_axes.xy * v_q.x + u_axes.zw * v_q.y * u_tilt.x) * H;
  gl_Position = u_matrix * vec4(ground * u_mu, v_q.y * u_tilt.y * H * u_mu, 1.);
  gl_Position.z -= 2e-5 * gl_Position.w;
  v_leaf = u_pal[int(i_b.y + .5)]; v_tree = vec4(seed * 57., i_b.y, many, H / u_mpp);
}`;
const FS = `#version 300 es
precision highp float; in vec2 v_q; flat in vec3 v_leaf; flat in vec4 v_tree; uniform vec3 u_trunk; uniform float u_pen, u_dark; out vec4 o;
float hash(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float twig(vec2 q, vec2 a, vec2 b, float wide){ vec2 d = b - a, e = q - a; float t = clamp(dot(e, d) / dot(d, d), 0., 1.); return length(e - d * t) - wide * (1. - .6 * t); }
vec4 paint = vec4(0.);
void lay(vec3 c, float a){ a = clamp(a, 0., 1.); paint = vec4(c * a + paint.rgb * (1. - a), a + paint.a * (1. - a)); }
${PEN_LINES_GLSL}${PAPER_GLSL}
// 꽃송이 고리: 값 잡음의 등고선 — 굵기는 한 화소 남짓
float curl(vec2 q, float fine, float unit){ float way = noise(q * fine), slope = length(vec2(dFdx(way), dFdy(way))); return (1. - smoothstep(.35, 1.25, abs(way - .5) / max(slope, 1e-5))) * smoothstep(.12, .45, slope / (fine * unit)); }   // 실제 기울기로 재고, 평평한 자리는 비운다(면으로 뭉치지 않게)
// 색 펜 나무(u_pen 2): 종이색 몸에 색 펜 선만 — 굽이치는 둘레 선, 그늘 쪽에 짧은 빗금, 줄기 두 획. 벚꽃은 분홍 펜으로 꽃송이 고리
void penTree(){
  float soft = max(fwidth(v_q.y), 1e-4), near = 1. - smoothstep(.04, .13, soft), seed = v_tree.x; vec3 white = u_dark > .5 ? vec3(.15, .165, .195) : vec3(.995, .992, .982), pen = v_leaf;
  bool bloom = v_tree.y > 1.5;
  for (float k = bloom ? 0. : v_tree.z - 1.; k > -.5; k -= 1.) {
    float own = seed + k * 17.3, tall = k < .5 ? 1. : .72 + .2 * hash(vec2(own, 1.)), at = bloom ? 0. : k < .5 ? (v_tree.z > 1.5 ? -.04 : 0.) : (k < 1.5 ? .27 : -.3) + .06 * hash(vec2(own, 2.));
    vec2 q = vec2(v_q.x - at, v_q.y - k * .015) / tall; float unit = soft / tall; if (!bloom && abs(q.x) > .44) continue;
    float mass = noise(q * 6. + own * 1.7), dab = noise(vec2(q.x * 15., q.y * 11.) + own), field;
    if (bloom) field = (1. - length((q - vec2(0., .64)) / vec2(.47, .36)) + (mass - .5) * .55 + (dab - .5) * .3) * .3;
    else { float t = clamp((q.y - .2) / .8, 0., 1.); field = .3 * pow(1. - t, .55) * smoothstep(-.02, .24, t + .03) - abs(q.x) + ((dab - .5) * .15 + (mass - .5) * .1) * step(.13, q.y) * smoothstep(1.06, .9, q.y); }
    float level = log2(1. / (unit * 11.)), base = floor(level), fine = exp2(base);   // 화면에서 11~22px 짜리 굽이(간격은 두 배씩, 사이는 섞는다)
    field += (mix(noise(q * fine + own), noise(q * fine * 2. + own), level - base) - .5) * unit * 9. * step(.13, q.y);
    float rise = length(vec2(dFdx(field), dFdy(field)));   // 둘레 선도 실제 기울기로 — 완만한 자리에서 굵게 뭉치지 않는다
    float inside = smoothstep(-unit * .5, unit * .5, field) * step(.12, q.y);
    float wood = min(abs(q.x + .014 + (noise(vec2(q.y * 7., own)) - .5) * .03), abs(q.x - .016)), low = bloom ? .5 : .26;
    lay(u_trunk, (1. - smoothstep(unit * .3, unit * 1.2, wood)) * step(-.02, q.y) * step(q.y, low) * .9);
    if (bloom) { float limb = min(twig(q, vec2(0., .3), vec2(-.22, .6), .004), twig(q, vec2(0., .34), vec2(.24, .62), .004)); lay(u_trunk, (1. - smoothstep(0., unit * 1.1, limb)) * .8); }
    lay(white, inside * (bloom ? .9 : .94));
    float turn = q.x * .75 + q.y * .66 + .03 * mass, shade = smoothstep(-.10, .12, q.x + (mass - .5) * .3 - (q.y - .5) * .12);
    if (bloom) lay(pen, inside * near * mix(curl(q + own, fine, unit), curl(q + own, fine * 2., unit), level - base) * .85);   // 꽃송이 고리
    lay(pen, inside * penLines(turn, unit, bloom ? 6. : 4.2, 1.) * mix(.28, 1., shade) * smoothstep(.30, .46, noise(q * vec2(17., 23.) + own * 2.)) * (bloom ? .5 : .95));
    lay(pen * mix(.82, 1., u_dark), (1. - smoothstep(.5, 1.5, abs(field / max(rise, 1e-5) - .6))) * smoothstep(.1, .4, rise / unit) * step(.12, q.y) * (.7 + .3 * mass));
  }
  vec3 grained = paperOver(paint.rgb / max(paint.a, .01), white, v_q + v_tree.x * .37, u_dark > .5);
  if (paint.a < .04) discard;
  o = vec4(grained * paint.a, paint.a);
}
void main(){
  if (u_pen > 1.5) { penTree(); return; }
  float soft = max(fwidth(v_q.y), 1e-4), near = 1. - smoothstep(.03, .11, soft), seed = v_tree.x; vec3 ink = u_dark > .5 ? vec3(.62, .66, .66) : vec3(.25, .24, .24);
  // 발치에 번진 먹: 또렷한 그림자 대신
  float smudge = 1. - length(vec2(v_q.x / (v_tree.z > 1.5 ? .52 : .34), (v_q.y - .02) / .085));
  lay(u_dark > .5 ? vec3(.07, .10, .10) : mix(vec3(.23, .31, .25), v_leaf * .5, .35), smoothstep(0., .75, smudge + (noise(v_q * vec2(9., 26.) + seed) - .5) * .9) * mix(.4, .22, u_pen));
  if (v_tree.y > 1.5) {   // 벚꽃: 갈라진 가지 위에 성긴 꽃 구름
    vec2 q = v_q + vec2((noise(vec2(v_q.y * 5., seed)) - .5) * .06 * v_q.y, 0.);
    float lean = hash(vec2(seed, 3.)) * .12 - .06, wood = twig(q, vec2(0., -.02), vec2(lean, .42), .032);
    wood = min(wood, min(twig(q, vec2(lean * .7, .3), vec2(-.27, .66), .02), twig(q, vec2(lean, .36), vec2(.29, .7), .02)));
    wood = min(wood, min(twig(q, vec2(lean, .4), vec2(lean - .06, .86), .018), min(twig(q, vec2(-.13, .48), vec2(-.36, .55), .012), twig(q, vec2(.14, .5), vec2(.37, .53), .012))));
    vec2 crown = (v_q - vec2(0., .64)) / vec2(.47, .36); float wide = noise(v_q * 7. + seed), fine = noise(v_q * 21. + seed * 3.);
    float field = 1. - length(crown) + (wide - .5) * .55 + (fine - .5) * .5 * near, cloud = smoothstep(0., mix(.2, .16, u_pen) + soft, field);
    float lit = wide + (v_q.y - .64) * .8; vec3 c = v_leaf * mix(.84, 1.07, (smoothstep(.36, .44, lit) + smoothstep(.56, .64, lit)) * .5); c = mix(c, v_leaf * vec3(.86, .74, .78), smoothstep(.62, .8, fine) * near * .7);   // 꽃 뭉치 농담 3단 + 짙은 꽃잎 점
    lay(u_trunk, 1. - smoothstep(-soft, soft, wood));
    lay(c, cloud * mix(.95, .68, smoothstep(.5, .72, fine) * near));
    lay(u_trunk, (1. - smoothstep(-soft, soft, wood)) * .5 * near);
    lay(ink, u_pen * near * (1. - smoothstep(0., .022 + soft * 1.1, abs(field - .06))) * (.3 + .65 * wide));
    lay(v_leaf * vec3(.74, .56, .62), (1. - u_pen) * near * cloud * (1. - smoothstep(0., .05 + soft * 1.2, abs(field - .05))) * (.25 + .4 * wide));   // 물감: 펜 선 대신 꽃 구름 가장자리에 고인 짙은 테
  } else {   // 길쭉한 나무: 가는 줄기 위에 세로로 찍은 붓자국. 뒤 그루부터 옅게
    for (float k = v_tree.z - 1.; k > -.5; k -= 1.) {
      float own = seed + k * 17.3, tall = k < .5 ? 1. : .72 + .2 * hash(vec2(own, 1.)), at = k < .5 ? (v_tree.z > 1.5 ? -.04 : 0.) : (k < 1.5 ? .27 : -.3) + .06 * hash(vec2(own, 2.));
      vec2 q = vec2(v_q.x - at, v_q.y - k * .015) / tall; if (abs(q.x) > .44) continue;
      float t = clamp((q.y - .2) / .8, 0., 1.), half_w = .3 * pow(1. - t, .55) * smoothstep(-.02, .24, t + .03);
      float dab = noise(vec2(q.x * 24., q.y * 9.) + own), mass = noise(q * 6. + own * 1.7), field = half_w - abs(q.x) + ((dab - .5) * .13 * near + (mass - .5) * .1) * step(.13, q.y) * smoothstep(1.06, .9, q.y);
      float leaf = smoothstep(0., mix(.028, .025, u_pen) + soft, field) * step(.12, q.y);
      lay(u_trunk, 1. - smoothstep(.0, soft, abs(q.x + (noise(vec2(q.y * 6., own)) - .5) * .02) - .013) - step(.75, q.y) - step(q.y, -.02));
      float lit = dab * .55 * near + mass * .6 + (q.x < 0. ? .12 : -.04) + (q.y - .5) * .25; vec3 c = v_leaf * mix(.56, 1.16, (smoothstep(.34, .41, lit) + smoothstep(.56, .63, lit)) * .5) * (1. - .06 * k);   // 잎 뭉치 농담 3단
      if (u_pen > .5) c = mix(c, v_leaf * 1.08, .5);
      lay(c, leaf * mix(.98, .8, smoothstep(.58, .8, dab) * near) * (1. - .08 * k));
      lay(v_leaf * .5, leaf * near * (1. - smoothstep(0., .035, abs(noise(vec2(q.x * 26. + q.y * 15. * sign(q.x), q.y * 5.) + own) - .5))) * mix(.16, .46, u_pen));   // 가는 가지: 줄기에서 비껴 나간 짙은 결
      lay(ink, u_pen * near * (1. - smoothstep(0., .007 + soft * .9, abs(field - .008))) * step(.12, q.y) * (.4 + .6 * mass));
      lay(v_leaf * .52, (1. - u_pen) * near * leaf * (1. - smoothstep(0., .02 + soft * 1.2, abs(field - .016))) * (.35 + .4 * mass));   // 물감: 펜 선 대신 잎 덩이 가장자리에 고인 짙은 테 — 겹친 나무가 한 덩어리로 뭉개지지 않게
    }
  }
  if (paint.a < .04) discard;
  o = paint;
}`;
const NAMES = ['u_matrix', 'u_mu', 'u_keep', 'u_mpp', 'u_fade', 'u_tilt', 'u_axes', 'u_pal', 'u_trunk', 'u_pen', 'u_dark'] as const;
export class SketchTrees {
  p:WebGLProgram; va:WebGLVertexArrayObject; u:Record<typeof NAMES[number], WebGLUniformLocation | null>;
  constructor(gl:WebGL2RenderingContext, compile:(gl:WebGL2RenderingContext, vs:string, fs:string) => WebGLProgram) {
    this.p = compile(gl, VS, FS); this.va = gl.createVertexArray();
    this.u = Object.fromEntries(NAMES.map(name => [name, gl.getUniformLocation(this.p, name)])) as SketchTrees['u'];
  }
  // 겹치는 가장자리는 섞고 깊이는 쓰지 않는다(건물 뒤에는 숨는다)
  private papered = false;
  begin(gl:WebGL2RenderingContext, view:SketchTreeView) {
    if (view.ink && !this.papered) { wirePaper(gl, this.p); this.papered = true }   // 도화지 결은 색 펜만 읽는다 — 다른 그림 모드는 질감을 만들지 않는다
    const u = this.u, turn = view.bearing * Math.PI / 180, lean = Math.max(view.pitch, 28) * Math.PI / 180;   // 위에서 내려다봐도 그림이 눕지 않게 화면 위쪽으로 기댄다
    gl.useProgram(this.p); gl.bindVertexArray(this.va); gl.uniformMatrix4fv(u.u_matrix, false, view.matrix); gl.uniform1f(u.u_mu, view.mu); gl.uniform1f(u.u_mpp, view.mpp); gl.uniform2f(u.u_fade, ...view.fade as [number, number]);
    gl.uniform2f(u.u_tilt, Math.cos(lean), Math.sin(lean)); gl.uniform4f(u.u_axes, Math.cos(turn), Math.sin(turn), Math.sin(turn), -Math.cos(turn));
    gl.uniform3fv(u.u_pal, view.colors); gl.uniform3fv(u.u_trunk, view.trunk); gl.uniform1f(u.u_pen, view.ink ? 2 : view.pen ? 1 : 0); gl.uniform1f(u.u_dark, view.dark ? 1 : 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  }
  keep(gl:WebGL2RenderingContext, value:number) { gl.uniform1f(this.u.u_keep, value) }
  // 같은 그림을 깊이만 한 번 더(색은 안 쓴다) — 열차 캔버스의 정적 캐시가 나무 층을 따로 담을 때, 건물 뒤인지 가릴 깊이
  depthOnly(gl:WebGL2RenderingContext) { gl.disable(gl.BLEND); gl.depthMask(true); gl.colorMask(false, false, false, false) }
  end(gl:WebGL2RenderingContext) { gl.depthMask(true); gl.disable(gl.BLEND); gl.colorMask(true, true, true, true) }
  dispose(gl:WebGL2RenderingContext) { gl.deleteProgram(this.p); gl.deleteVertexArray(this.va) }
}

// 사람 · 차 · 가로등의 손 선: 모형은 그대로 두고, 같은 도형을 먹색으로 네 번 살짝 밀어 먼저 그린 뒤(조금 뒤쪽 깊이) 그 위에 원래 색을 옅게 다시 그린다 — 둘레에 펜 선이 남는다. 수 · 자리 · 움직임은 원래 셰이더 그대로.
// u_skInk: 밀기 x · y(화면 비율), 먹 몫(0 이면 색 칠), 종이로 바래는 몫. 먹 몫이 음수면 밤(밝은 선). 색 칠 때는 x 가 밝히는 몫 · y 가 색을 푸는 몫(0 이면 원래대로 조금 진하게 · 펜의 낮 .25).
// 색 펜: 먹을 그릴 때 넷째 칸 1 = 자기 색을 진하게 한 잉크로 두르고, 색을 칠할 때 둘째 칸 1 = 색연필처럼 종이빛을 더.
export function inkedVS(vs:string):string {
  if (!vs.includes('void main(){')) throw new Error('수채화 손 선: main 을 못 찾음');
  return vs.replace('void main(){', 'void sk_main(){') + `
uniform vec4 u_skInk;
void main(){ sk_main();
  float lift = max(max(v_col.r, v_col.g), v_col.b), low = min(min(v_col.r, v_col.g), v_col.b);
  if (u_skInk.z != 0.) { gl_Position.xy += u_skInk.xy * gl_Position.w; gl_Position.z += 8e-5 * gl_Position.w; v_col = u_skInk.w > .5 && u_skInk.z > 0. ? mix(vec3(.09, .09, .11), (v_col - low * .92) * .85, smoothstep(.10, .30, lift - low)) : mix(v_col * .5, u_skInk.z < 0. ? vec3(.74, .77, .78) : vec3(.27, .25, .25), abs(u_skInk.z)); }
  else v_col = mix(mix(v_col, vec3(lift), u_skInk.y > .5 ? .12 : (u_skInk.y - .25) * step(.08, lift - low)) * (1. + u_skInk.x), u_skInk.z < 0. ? v_col : u_skInk.y > .5 ? vec3(1., .995, .985) : vec3(.975, .965, .93), u_skInk.w);   // 색은 조금 진하게 살리고 종이빛을 섞는다
}`;
}
// 색 펜의 차: 몸에 땅과 같은 도화지 결(lib/paper_grain.mts). 자리는 차 몸에 붙은 미터 — 달려도 결이 미끄러지지 않는다. 사람 · 가로등은 몸이 몇 화소뿐이라 넣지 않는다. 밤은 밝은 몸이 얼룩져 보여 잉크 빠짐을 4분의 1만
export const paperCarVS = (vs:string):string => inkedVS(vs).replace('uniform vec4 u_skInk;', 'uniform vec4 u_skInk;out vec2 v_skAt;').replace('sk_main();', 'sk_main();v_skAt=vec2(a_pos.x*4.4+a_pos.z*.8,a_pos.y*1.9+a_pos.z*1.3);');
export const PAPER_CAR = { wire: wirePaper, fs: `#version 300 es
precision highp float; in vec3 v_col; in vec2 v_skAt; uniform float u_night; out vec4 o;
${PAPER_GLSL}
void main(){ bool night = u_night > .5; vec3 c = clamp(v_col, 0., 1.); o = vec4(clamp(paperOver(c, night ? mix(c, vec3(.15, .165, .195), .25) : vec3(.995, .992, .982), v_skAt, night), 0., 1.), 1.); }` };
// 색 위에 섞는 종이 몫
function paperShare(pen:boolean, dark:boolean, small:boolean):number {
  if (dark) return 0;
  if (small) return pen ? .12 : 0;
  return pen ? .3 : .12;
}
const AROUND = [[1, .35], [-.35, 1], [-1, -.35], [.35, -1]] as const;
// small(사람): 몸이 몇 화소뿐이라 테두리를 얇고 옅게 두르고 옷 색을 밝힌다 — 아니면 어두운 덩어리로 뭉친다
// pen 'ink' = 색 펜: 굵기 · 세기는 펜과 같고, 테두리는 자기 색 잉크 · 몸은 종이빛
export function inked(gl:WebGL2RenderingContext, at:WebGLUniformLocation | null, pen:boolean | 'ink', dark:boolean, pixelRatio:number, draw:() => void, small = false):void {
  const ink = pen === 'ink';
  if (ink) {
    const wide = 1.15 * pixelRatio * (small ? .9 : 1.5), strength = .95 * (small ? .6 : 1) * (dark ? -1 : 1);
    for (const [x, y] of AROUND) { gl.uniform4f(at, x * wide / gl.drawingBufferWidth, y * wide / gl.drawingBufferHeight, strength, 1); draw() }
    gl.uniform4f(at, small && !dark ? .35 : 0, 1, 0, dark ? 0 : small ? .62 : .88); draw(); return;
  }
  const wide = (pen ? 1.15 : .95) * pixelRatio * (small ? .9 : 1.5), strength = (pen ? .95 : .14) * (small ? .6 : 1) * (dark ? -1 : 1);   // 물감: 먹은 거의 섞지 않는다 — 테두리는 같은 색의 진한 물감(v_col * .5)
  for (const [x, y] of AROUND) { gl.uniform4f(at, x * wide / gl.drawingBufferWidth, y * wide / gl.drawingBufferHeight, strength, 0); draw() }
  const day = pen && !dark;   // 펜의 낮: 차 · 사람 · 가로등이 건물 · 나무보다 진하게 튀어서 색을 더 진하게 하지 않고 종이를 더 비친다(2026-12-27)
  gl.uniform4f(at, small && !dark ? .35 : 0, day ? .25 : 0, 0, paperShare(pen, dark, small)); draw();
}
