// 색 펜 모드의 도화지 결: 질감 한 장(512²)을 켤 때 한 번 만들어 땅 · 길(web/modes/sketch/ground.mts)과 그 위에 그린 것(건물 · 나무 · 노선 · 열차 · 차)이 같이 읽는다.
// 그린 쪽은 프로그램을 지을 때 한 번 이어 두면 끝이다(wirePaper) — 프레임마다 넘기는 값이 없다. 결의 크기는 셰이더가 화소 기울기로 정한다(pen_lines.mts 와 같은 방식).
const SIZE = 512, UNIT = 12;   // UNIT: 질감을 늘 걸어 두는 텍스처 칸(13~15 는 건물이 쓴다)
export type PaperGrain = { tooth:number; fibre:number; up:number }   // 요철 · 섬유(낮은 어둡게 · 밤은 밝게) · 밝아지는 쪽 몫(낮 종이는 거의 흰색이라 밝은 쪽이 잘린다)
export const PAPER:Record<'light' | 'dark', PaperGrain> = { light: { tooth: .3, fibre: .07, up: .4 }, dark: { tooth: .65, fibre: .2, up: 1 } };
const INK_SKIP = { light: .34, dark: .30 };   // 요철의 파인 자리에서 잉크가 덜 묻는 몫

const hash = (x:number, y:number, seed:number) => { let mix = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519); mix = Math.imul(mix ^ (mix >>> 13), 1274126177); return ((mix ^ (mix >>> 16)) >>> 0) / 4294967296 };
// 이어 붙는 값 잡음: cells 칸마다 되풀이
export function noise(u:number, v:number, cells:number, seed:number):number {
  const x = u * cells, y = v * cells, col = Math.floor(x), row = Math.floor(y), fx = x - col, fy = y - row, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (i:number, j:number) => hash(((i % cells) + cells) % cells, ((j % cells) + cells) % cells, seed);
  return (at(col, row) * (1 - sx) + at(col + 1, row) * sx) * (1 - sy) + (at(col, row + 1) * (1 - sx) + at(col + 1, row + 1) * sx) * sy;
}
// 같은 값 잡음을 한 장 통째로 셈할 때: 칸 모서리 값을 표로 만들어 읽는다(화소마다 다시 셈하면 켤 때 한꺼번에 걸린다)
export function noiseGrid(cells:number, seed:number):(u:number, v:number) => number {
  const table = new Float64Array(cells * cells), wrap = (at:number) => at >= 0 && at < cells ? at : ((at % cells) + cells) % cells;
  for (let row = 0; row < cells; row++) for (let col = 0; col < cells; col++) table[row * cells + col] = hash(col, row, seed);
  return (u, v) => {
    const x = u * cells, y = v * cells, col = Math.floor(x) | 0, row = Math.floor(y) | 0, fx = x - col, fy = y - row, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const left = wrap(col), right = wrap(col + 1), top = wrap(row) * cells, below = wrap(row + 1) * cells;
    return (table[top + left]! * (1 - sx) + table[top + right]! * sx) * (1 - sy) + (table[below + left]! * (1 - sx) + table[below + right]! * sx) * sy;
  };
}
// 도화지 한 장(색 펜): R 요철(오돌토돌한 결 · 왼쪽 위에서 빛을 조금 받는다 · 가운데 .5) · G 섬유(짧고 휜 실 · 0 없음). 켤 때 한 번만 셈하고 사방으로 이어진다
export function paperTexture(size = SIZE):Uint8Array {
  const data = new Uint8Array(size * size * 4), height = new Float32Array(size * size), fibre = new Float32Array(size * size), wrap = (value:number) => ((value % size) + size) % size;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, bendU = u + .012 * (noise(u, v, 32, 31) - .5), bendV = v + .012 * (noise(u, v, 32, 32) - .5);
    height[y * size + x] = .5 * noise(bendU, bendV, 128, 33) + .5 * noise(bendU, bendV, 210, 34);
  }
  for (let hair = 0; hair < 110; hair++) {
    let x = hash(hair, 1, 41) * size, y = hash(hair, 2, 41) * size, angle = hash(hair, 3, 41) * Math.PI * 2;
    const length = 22 + 46 * hash(hair, 4, 41), curl = (hash(hair, 5, 41) - .5) * .07, strength = .45 + .55 * hash(hair, 6, 41);
    for (let along = 0; along < length; along += .5) {
      x += Math.cos(angle) * .5; y += Math.sin(angle) * .5; angle += curl * .5;
      const tip = Math.min(1, along / 5, (length - along) / 5) * strength, col = Math.floor(x), row = Math.floor(y);
      for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) { const at = wrap(row + j) * size + wrap(col + i); fibre[at] = Math.max(fibre[at]!, tip * Math.max(0, 1 - Math.hypot(col + i - x, row + j - y) / 1.35)) }
    }
  }
  bumpMean = hairMean = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = y * size + x, slope = height[wrap(y + 1) * size + wrap(x + 1)]! - height[at]!, bump = height[at]! - .5;   // 비스듬한 빛만 쓰면 물결처럼 한쪽으로 쏠리고, 높낮이만 쓰면 얼룩처럼 보인다
    data[at * 4] = Math.round(Math.max(0, Math.min(1, .5 + slope * .7 + bump * .3)) * 255); data[at * 4 + 1] = Math.round(fibre[at]! * 255); data[at * 4 + 3] = 255;
    bumpMean += Math.abs(data[at * 4]! / 255 - .5) / 2 / (size * size); hairMean += fibre[at]! / (size * size);
  }
  return data;
}

let pixels:Uint8Array | null = null, bumpMean = 0, hairMean = 0;   // 평균: 요철 한쪽(밝은 쪽 · 어두운 쪽 같다) · 섬유 — 결을 얹어도 평균 밝기가 그대로이게 되돌리는 몫
export const paperLift = (grain:PaperGrain, theme:'light' | 'dark') => grain.tooth * (1 - grain.up) * bumpMean - (theme === 'dark' ? 1 : -1) * grain.fibre * hairMean;

// 셰이더 조각. p 는 물체에 붙은 자리(단위는 아무거나 — 한 화소에 얼마나 바뀌는지로 크기를 맞춘다). c · white 는 화면 색
const four = (theme:'light' | 'dark') => { const { tooth, fibre, up } = PAPER[theme]; return `vec4(${[tooth, theme === 'dark' ? fibre : -fibre, up, INK_SKIP[theme]].map(value => value.toFixed(3)).join(',')})` };
export const PAPER_GLSL = `
uniform highp sampler2D u_paper;uniform vec3 u_paperFit;   // 한 장의 폭(화소) · 요철 평균 · 섬유 평균
vec3 paperOver(vec3 c,vec3 white,vec2 p,bool night){
  float span=max(max(length(dFdx(p)),length(dFdy(p))),1e-7)*u_paperFit.x,level=log2(span),base=floor(level),t=level-base,lod=log2(512.0/u_paperFit.x)+t;
  vec2 at=p/exp2(base),near=textureLod(u_paper,at,lod).rg-vec2(0.5,0.0),wide=textureLod(u_paper,at*0.5,lod-1.0).rg-vec2(0.5,0.0);
  float bump=mix(near.r,wide.r,t)/sqrt(t*t+(1.0-t)*(1.0-t)),hair=mix(near.g,wide.g,t);
  vec4 k=night?${four('dark')}:${four('light')};
  c=mix(c,white,k.w*smoothstep(0.0,0.12,-bump));   // 파인 자리는 잉크가 덜 묻는다(빈 종이는 그대로)
  return c*(1.0+bump*(bump>0.0?k.z:1.0)*k.x+hair*k.y+k.x*(1.0-k.z)*u_paperFit.y-k.y*u_paperFit.z);
}
`;
const sheets = new WeakMap<WebGL2RenderingContext, WebGLTexture>();
// 이 캔버스의 도화지 한 장(없거나 캔버스를 잃었다 되찾았으면 다시 올린다)
export function paperSheet(gl:WebGL2RenderingContext):WebGLTexture {
  let sheet = sheets.get(gl); if (sheet && gl.isTexture(sheet)) return sheet;
  sheet = gl.createTexture(); sheets.set(gl, sheet);
  const active = gl.getParameter(gl.ACTIVE_TEXTURE) as number; gl.activeTexture(gl.TEXTURE0 + UNIT); gl.bindTexture(gl.TEXTURE_2D, sheet);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels ??= paperTexture()); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.activeTexture(active); return sheet;
}
// 프로그램을 지은 뒤 한 번: 종이결을 읽는 셰이더면 질감 칸과 크기를 잇는다. 다른 모드의 셰이더에는 u_paper 가 없어 아무 일도 하지 않는다
export function wirePaper(gl:WebGL2RenderingContext, program:WebGLProgram):void {
  const at = gl.getUniformLocation(program, 'u_paper'); if (!at) return;
  paperSheet(gl);
  const canvas = gl.canvas as HTMLCanvasElement, ratio = canvas.clientWidth ? canvas.width / canvas.clientWidth : globalThis.devicePixelRatio || 1, before = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
  gl.useProgram(program); gl.uniform1i(at, UNIT); gl.uniform3f(gl.getUniformLocation(program, 'u_paperFit'), 350 * ratio, bumpMean, hairMean); gl.useProgram(before);   // 350: 땅의 결과 같은 크기(ground.mts 의 한 장 700 px 을 두 배로 읽는다)
}
