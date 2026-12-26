// 수채화 땅: 번짐 층(질감 한 장을 땅에 붙여 섞는다) + 물 가장자리에 고인 물감 + 거친 붓 길. 바탕 지도의 자리 · 모양은 그대로.
// 번짐은 켤 때 한 번 만든 질감(512²)을 읽기만 한다 — 프레임마다 셈하지 않는다. 노선 선 아래에 두어 노선색은 물들지 않는다.
// 끄면(다른 모드) 층을 빼고 무늬를 되돌린다.
import type { CustomLayerInterface, Map as MapLibreMap } from 'maplibre-gl';
import type { WatercolorSpec } from '../../city/watercolor_skin.mts';

type Theme = 'light' | 'dark';
const WASH = 'watercolor-wash', MOSS = 'watercolor-moss', SHORE = 'watercolor-shore', UNDER = ['sun-shadows', 'bm-rail', 'routes'];
const SIZE = 512;
let pixels:Uint8Array | null = null;   // 질감 화소: 한 번만 셈해 층 둘이 같이 쓴다

const hash = (x:number, y:number, seed:number) => { let mix = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519); mix = Math.imul(mix ^ (mix >>> 13), 1274126177); return ((mix ^ (mix >>> 16)) >>> 0) / 4294967296 };
// 이어 붙는 값 잡음: cells 칸마다 되풀이
function noise(u:number, v:number, cells:number, seed:number):number {
  const x = u * cells, y = v * cells, col = Math.floor(x), row = Math.floor(y), fx = x - col, fy = y - row, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (i:number, j:number) => hash(((i % cells) + cells) % cells, ((j % cells) + cells) % cells, seed);
  return (at(col, row) * (1 - sx) + at(col + 1, row) * sx) * (1 - sy) + (at(col, row + 1) * (1 - sx) + at(col + 1, row + 1) * sx) * sy;
}
// R 넓은 번짐(구름결) · G 물자국(번진 끝에 고인 진한 테) · B 종이결 · A 붓 점(이끼 얼룩)
export function washTexture(size = SIZE):Uint8Array {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, bendU = u + .05 * (noise(u, v, 6, 1) - .5), bendV = v + .05 * (noise(u, v, 6, 2) - .5);
    const cloud = .5 * noise(bendU, bendV, 4, 3) + .27 * noise(bendU, bendV, 9, 4) + .15 * noise(bendU, bendV, 21, 5) + .08 * noise(u, v, 47, 6);
    const pool = noise(bendU, bendV, 5, 7) * .7 + noise(bendU, bendV, 17, 8) * .3, rim = Math.max(0, 1 - Math.abs(pool - .52) / .035) * (pool > .52 ? .45 : 1);
    const paper = .5 * noise(u, v, 128, 9) + .5 * noise(u, v, 256, 10), dabs = noise(bendU, bendV, 13, 11) * .55 + noise(u, v, 83, 12) * .45;
    data.set([cloud, rim, paper, dabs].map(value => Math.round(Math.max(0, Math.min(1, value)) * 255)), (y * size + x) * 4);
  }
  return data;
}

const VS = `#version 300 es
in vec2 a_at;uniform mat4 u_matrix;uniform vec2 u_reach,u_phase;uniform float u_tile;out vec2 v_uv;out vec2 v_at;
void main(){v_at=a_at;vec2 d=a_at*u_reach;v_uv=u_phase+d*u_tile;gl_Position=u_matrix*vec4(d,0.0,1.0);}`;
// 2·칠·바탕 섞기: .5 = 그대로, 아래면 어둡게 · 위면 밝게
const FS = `#version 300 es
precision highp float;in vec2 v_uv;in vec2 v_at;uniform sampler2D u_wash;uniform float u_mix,u_wet,u_grain,u_moss,u_glaze;out vec4 o;
vec3 paint(vec2 uv){vec4 t=texture(u_wash,uv),w=texture(u_wash,uv*0.37+vec2(0.31,0.73));
  if(u_moss>0.5){float dab=smoothstep(0.50,0.74,t.a)*smoothstep(0.40,0.62,w.r),shade=smoothstep(0.50,0.66,w.r)*0.5;return 1.0-(dab*0.5+shade)*vec3(0.24,0.17,0.24);}   // 이끼 얼룩: 물 아래 층에만
  float cloud=(t.r*0.55+w.r*0.45-0.5)*1.5;
  vec3 c=vec3(1.0+cloud);c*=mix(vec3(1.0),vec3(0.985,1.0,0.97),clamp(cloud*2.0,0.0,1.0));
  c-=0.07*t.g*vec3(1.0,0.85,0.9);
  if(u_glaze>0.0){vec4 s=texture(u_wash,vec2(uv.x*0.23+uv.y*0.09,uv.y*0.61-uv.x*0.05)+0.17);float lap=s.r*0.7+t.a*0.3,over=smoothstep(0.47,0.53,lap),wet=over*(1.0-smoothstep(0.53,0.64,lap));
    c*=1.0-u_glaze*(0.035*over+0.05*wet)*vec3(1.0,0.9,0.95);}   // 겹친 붓질: 마른 위에 한 번 더 칠한 겹 — 경계 안쪽에 물감이 고인다(경계를 칼같이 자르면 위장 무늬처럼 보여 조금 풀었다)
  return c;}
void main(){
  vec3 c=mix(paint(v_uv),paint(v_uv*2.0),u_mix);
  float grain=mix(texture(u_wash,v_uv*3.0).b,texture(u_wash,v_uv*6.0).b,u_mix)-0.5;
  float far=1.0-smoothstep(0.75,1.0,length(v_at));
  c=1.0+((c-1.0)*u_wet+grain*u_grain*0.22*(1.0-u_moss))*far;
  o=vec4(clamp(c*0.5,0.0,1.0),1.0);
}`;
interface WashGl { program:WebGLProgram; texture:WebGLTexture; quad:WebGLBuffer; vao:WebGLVertexArrayObject; at:(name:string) => WebGLUniformLocation | null }
function build(gl:WebGL2RenderingContext):WashGl {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); gl.deleteShader(shader) }
  gl.bindAttribLocation(program, 0, 'a_at'); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('수채화 번짐 셰이더: ' + gl.getProgramInfoLog(program));
  const texture = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels ??= washTexture()); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  const vao = gl.createVertexArray()!, quad = gl.createBuffer()!; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  const places = new Map<string, WebGLUniformLocation | null>();
  return { program, texture, quad, vao, at: name => { if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name)); return places.get(name)! } };
}
function washLayer(map:MapLibreMap, spec:WatercolorSpec, theme:Theme, moss = false):CustomLayerInterface {
  let built:WashGl | null = null;
  return {
    id: moss ? MOSS : WASH, type: 'custom', renderingMode: '2d',
    onRemove(_map, context) { const gl = context as WebGL2RenderingContext; if (built) { gl.deleteProgram(built.program); gl.deleteTexture(built.texture); gl.deleteBuffer(built.quad); gl.deleteVertexArray(built.vao) } built = null },
    render(context, options) {
      const gl = context as WebGL2RenderingContext; built ??= build(gl);
      // 화면 가운데를 원점으로 옮긴 행렬(배정밀도로 셈 — 메르카토르 0~1 을 그대로 쓰면 가까운 줌에서 떨린다)
      const main = options.defaultProjectionData.mainMatrix, centre = map.getCenter(), rad = centre.lat * Math.PI / 180, x = centre.lng / 360 + .5, y = .5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI);
      const matrix = Float32Array.from(main as ArrayLike<number>); for (let row = 0; row < 4; row++) matrix[12 + row] = main[row]! * x + main[4 + row]! * y + main[12 + row]!;
      const zoom = map.getZoom(), step = Math.floor(zoom), tiles = 2 ** step * 512 / 700, canvas = map.getCanvas(), reach = 6 * Math.max(canvas.clientWidth, canvas.clientHeight) / (512 * 2 ** zoom);   // 질감 한 장 ≈ 화면 700 px, 줌 한 칸마다 두 배로 이어 섞는다
      const phase = (value:number) => { const turns = value * tiles; return turns - 100 * Math.floor(turns / 100) };   // (0.37 배로 읽는 겹도 이어지게 100 장마다 접는다)
      gl.useProgram(built.program); gl.bindVertexArray(built.vao); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, built.texture);
      gl.uniformMatrix4fv(built.at('u_matrix'), false, matrix); gl.uniform2f(built.at('u_reach'), reach, reach); gl.uniform2f(built.at('u_phase'), phase(x), phase(y)); gl.uniform1f(built.at('u_tile'), tiles);
      gl.uniform1i(built.at('u_wash'), 0); gl.uniform1f(built.at('u_mix'), zoom - step); gl.uniform1f(built.at('u_wet'), spec.wash * (theme === 'dark' ? .8 : 1)); gl.uniform1f(built.at('u_grain'), spec.grain); gl.uniform1f(built.at('u_moss'), moss ? 1 : 0); gl.uniform1f(built.at('u_glaze'), moss ? 0 : spec.glaze ?? 0);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    },
  };
}

// 길 무늬: 가로 256 × 세로 32(세로가 길 폭). brush: 가장자리가 마른 붓처럼 뜯긴다. pen: 가장자리에 흔들리는 펜 선
// fine: 가까운 줌의 넓은 길 — 무늬가 길 폭만큼 늘어나 선이 뭉개지지 않게 화소를 늘리고 펜 선을 가늘게
export function strokePattern(hex:string, look:'brush' | 'pen' | 'soft' | 'stain', ink:string, fine = false):{ width:number; height:number; data:Uint8Array } {
  const ROAD_W = fine ? 768 : 256, ROAD_H = fine ? 96 : 32;
  const rgb = (color:string) => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)), fill = rgb(hex), line = rgb(ink), data = new Uint8Array(ROAD_W * ROAD_H * 4);
  for (let y = 0; y < ROAD_H; y++) for (let x = 0; x < ROAD_W; x++) {
    const u = x / ROAD_W, side = y < ROAD_H / 2 ? 1 : 2, edge = Math.min(y + .5, ROAD_H - y - .5) / ROAD_H;   // 0 가장자리 ~ .5 가운데
    const ragged = noise(u, side * .37, 14, side) * .6 + noise(u, side * .61, 52, side + 4) * .4, bristle = noise(u, y / ROAD_H, 64, 9);
    let alpha = 1, color = fill;
    if (look === 'pen') { const at = fine ? .03 + .025 * ragged : .07 + .03 * ragged, width = fine ? .009 : .03; alpha = edge < at - width ? 0 : 1; if (Math.abs(edge - at) < width) color = line.map((value, i) => value + (fill[i]! - value) * (.05 + .3 * bristle)) }
    else if (look === 'stain') {   // 노선 줄(수채화): 붓으로 그은 물감 줄 — 가장자리가 번지고, 줄을 따라 진해졌다 옅어지고, 양옆에 물감이 조금 고인다. 색조는 노선색 그대로(종이색만 조금 섞는다)
      const deep = edge < .17 + .07 * ragged, flow = noise(u, .5, 5, 21);
      alpha = Math.max(0, Math.min(1, (edge - .01 - .07 * ragged) / .09 + (bristle - .5) * .5)) * (.8 + .2 * flow);
      color = fill.map((value, i) => (value + ([251, 248, 238][i]! - value) * .1) * (deep ? .8 : .95 + .08 * bristle));
    }
    else { const start = look === 'soft' ? .02 : .015, reach = look === 'soft' ? .3 : .12; alpha = Math.max(0, Math.min(1, (edge - start - reach * ragged) / (look === 'soft' ? .2 : .05) + (bristle - .5) * .8)) * (look === 'soft' ? .5 : .97) }
    data.set([...color.map(value => Math.min(255, Math.round(value * alpha))), Math.round(alpha * 255)], (y * ROAD_W + x) * 4);
  }
  return { width: ROAD_W, height: ROAD_H, data };
}

interface GroundPack { watercolor?:WatercolorSpec | null; roads:{ classes:Record<string, { colors:Record<Theme, string> } | undefined> }; ground:Record<Theme, Record<string, string | undefined>> }
let shown = '';
export function applyWatercolorGround(map:MapLibreMap, { on, theme, pack }:{ on:boolean; theme:Theme; pack:unknown }):void {
  const city = pack as GroundPack, spec = on ? city.watercolor : null;
  // 아직 세우지 않은 낮은 집은 바닥 도형만 보인다 — 짙은 네모 대신 옅은 붓칠로(applyTheme 이 부를 때마다 다시 쓰는 색이라 매번 맞춘다)
  if (spec && map.getLayer('bm-bld')) { map.setPaintProperty('bm-bld', 'fill-color', spec.plot[theme]); map.setPaintProperty('bm-bld', 'fill-opacity', .5) }
  const key = spec ? `${theme}-${spec.road}` : '';
  if (key === shown) return;
  shown = key;
  const roads = map.getStyle().layers.filter(layer => layer.id.startsWith('city-real-road'));
  for (const id of [WASH, MOSS, SHORE]) if (map.getLayer(id)) map.removeLayer(id);
  if (!spec) { for (const { id } of roads) map.setPaintProperty(id, 'line-pattern', undefined); return }
  const main = city.roads.classes.primary!.colors[theme], small = city.roads.classes.minor!.colors[theme], ink = theme === 'dark' ? '#9AA0A6' : '#56524E';
  const need = (hex:string, look:'brush' | 'pen' | 'soft', fine = false) => { const id = `watercolor-${look}-${theme}-${hex.slice(1)}${fine ? '-fine' : ''}`; if (!map.hasImage(id)) map.addImage(id, strokePattern(hex, look, ink, fine), { pixelRatio: fine ? 6 : 2 }); return id };
  for (const { id } of roads) {
    const edge = id.includes('-case'), color = /minor|service/.test(id) ? small : main;
    const look = spec.road === 'pen' ? (edge ? 'pen' : 'brush') : edge ? 'soft' : 'brush';
    map.setPaintProperty(id, 'line-pattern', look === 'pen' ? ['step', ['zoom'], need(color, look), 17, need(color, look, true)] : need(color, look));
  }
  const water = map.getLayer('bm-water') && 'bm-water', after = water ? map.getStyle().layers.findIndex(layer => layer.id === water) + 1 : -1, next = map.getStyle().layers[after]?.id;
  if (water) map.addLayer({ id: SHORE, type: 'line', source: 'ofm', 'source-layer': 'water', layout: { 'line-join': 'round' },   // 물감이 마르며 가장자리에 고인 진한 띠(펜 스케치는 펜 선)
    paint: spec.road === 'pen' ? { 'line-color': ink, 'line-width': .8, 'line-opacity': .75 }
      : { 'line-color': theme === 'dark' ? '#1D2C44' : '#7E9ABF', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 2, 17, 9], 'line-blur': ['interpolate', ['linear'], ['zoom'], 12, 1.5, 17, 7], 'line-opacity': .6 } }, next);
  if (water) map.addLayer(washLayer(map, spec, theme, true), water);
  map.addLayer(washLayer(map, spec, theme), UNDER.find(id => map.getLayer(id)));
}
