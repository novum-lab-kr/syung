// 색 펜 모드의 지도 위 표시: 내 위치 점 · 길찾기 선과 점 · 행사 점과 안내판을 펜 그림으로. 자리 · 크기 · 뜻이 있는 색 · 보이고 숨는 때는 원래 층을 그대로 따른다.
// 원(circle) 층은 무늬를 못 넣어 바로 위에 그림(symbol) 층을 하나씩 두고 원은 안 보이게만 한다. 모드를 나가면 더한 것을 빼고 모두 되돌린다.
// 층의 주인(ui/journey.mts · map/events.mts · map/theme.mts)이 숨기기 · 흐림 · 거르기 · 차례를 바꾸면 styledata 에서 따라간다 — 프레임마다 하는 일은 없다.
import type { CustomLayerInterface, ExpressionSpecification, FilterSpecification, Map as MapLibreMap, SymbolLayerSpecification } from 'maplibre-gl';
import { noise } from '../../lib/paper_grain.mts';
import { compileProgram } from '../../city/traffic.mts';

type Theme = 'light' | 'dark';
interface Pixels { width:number; height:number; data:Uint8Array }
const INK = '#141414', WHITE = '#ffffff', RATIO = 3, PREFIX = 'pen-mark-';
const STREAK = { light: '#f3b800', dark: '#cba43a' } as const;   // 노란 점의 빗금: 점이 어두워지지 않게 노랑보다 조금만 진하다
const YELLOW = { light: '#ffd400', dark: '#e3c54f' } as const, WALK = { light: INK, dark: '#f1efe6' } as const, EDGE = { light: INK, dark: '#f4f1e8' } as const;
const rgb = (hex:string) => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16));

// 그림 값에 알파를 곱해 두지 않는다 — 올릴 때 MapLibre 가 곱한다(두 번 곱하면 둘레에 잿빛 테가 생긴다)
// ---- 선 무늬(가로로 이어진다 · 높이가 선 굵기에 맞춰진다) ----
// 같은 색으로 네 번 겹쳐 그은 굵은 펜 선: 가장자리가 흔들리고 획 사이로 종이가 드문드문 비친다. streaks 를 끄면 흔들리는 종이 띠(선의 흰 테)
export function scribbleLine(hex:string, streaks = true):Pixels {
  const width = 512, height = 32, color = rgb(hex), data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x / width, v = (y + .5) / height, side = v < .5 ? 1 : 2, edge = Math.min(v, 1 - v), ragged = noise(u, side * .37, 9, side) * .6 + noise(u, side * .61, 31, side + 4) * .4;
    const lane = v * 4 + (noise(u, 0, 5, 11) - .5) * .9, away = Math.abs(lane - Math.round(lane)), gap = streaks ? Math.max(0, 1 - away / .13) * Math.max(0, Math.min(1, (noise(u, Math.round(lane) / 7, 11, 12) - .42) * 5)) : 0;
    const alpha = Math.max(0, Math.min(1, (edge - .055 * ragged) * height)), shade = streaks ? .9 + .1 * noise(u, v, 24, 13) : 1;
    data.set([...color.map(value => Math.round(value * shade + (252 - value * shade) * gap * .6)), Math.round(alpha * 255)], (y * width + x) * 4);
  }
  return { width, height, data };
}
// 걷는 길(점선보다 폭을 WIDE 배 넓혀 점 크기 · 사이를 원래와 맞춘다): 손으로 찍은 동그라미가 줄지어 선다(하나하나 조금씩 찌그러졌다)
export function walkDots(hex:string):Pixels {
  const step = 49, dots = 8, height = 32, width = step * dots, color = rgb(hex), data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const dot = Math.floor(x / step), dx = x + .5 - (dot + .5) * step, dy = y + .5 - height / 2, turn = Math.atan2(dy, dx) / (2 * Math.PI) + .5;
    const alpha = Math.max(0, Math.min(1, 16.2 - 2 * noise(turn, dot * .37, 5, 30 + dot) - Math.hypot(dx, dy)));
    data.set([...color, Math.round(alpha * 255)], (y * width + x) * 4);
  }
  return { width, height, data };
}

// ---- 점 · 안내판(캔버스 · 화면 밀도 3배) ----
function sheet(width:number, height:number, draw:(pen:CanvasRenderingContext2D) => void):Pixels | null {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'); if (!pen) return null;
  canvas.width = width * RATIO; canvas.height = height * RATIO; pen.scale(RATIO, RATIO); pen.lineCap = pen.lineJoin = 'round'; draw(pen);
  const data = new Uint8Array(pen.getImageData(0, 0, canvas.width, canvas.height).data);
  return { width: canvas.width, height: canvas.height, data };
}
// 손으로 그린 동그라미 길(살짝 찌그러지고 떨린다)
function round(pen:CanvasRenderingContext2D, center:number, radius:number, shake:number, seed:number) {
  pen.beginPath();
  for (let i = 0; i <= 48; i++) { const u = i / 48, turn = u * Math.PI * 2, reach = radius + shake * 2 * (noise(u, 0, 5, seed) * .7 + noise(u, 0, 13, seed + 1) * .3 - .5); pen.lineTo(center + Math.cos(turn) * reach, center + Math.sin(turn) * reach) }
  pen.closePath();
}
function hatch(pen:CanvasRenderingContext2D, width:number, height:number, gap:number, wide:number, color:string, seed:number) {
  pen.strokeStyle = color; pen.lineWidth = wide;
  for (let way = -height, i = 0; way < width; way += gap, i++) { const sway = (noise(i / 97, 0, 97, seed) - .5) * gap * .7; pen.beginPath(); pen.moveTo(way + sway, height); pen.lineTo(way + height - sway, 0); pen.stroke() }
}
interface Disc { radius:number; fill:string; rim:string; wide:number; lines?:string; halo?:number }   // radius · wide: 원래 원의 반지름 · 테두리 굵기(px)
function disc({ radius, fill, rim, wide, lines, halo = 0 }:Disc):Pixels | null {
  const center = Math.ceil(Math.max(radius + wide, halo) + 1.5), size = center * 2, shake = Math.min(.8, .09 * radius);
  return sheet(size, size, pen => {
    if (halo) { round(pen, center, halo - .6, .9, 5); pen.fillStyle = WHITE; pen.globalAlpha = .92; pen.fill(); pen.globalAlpha = 1 }
    round(pen, center, radius + wide / 2, shake, 7); pen.fillStyle = fill; pen.fill();
    if (lines) { pen.save(); pen.clip(); hatch(pen, size, size, 3.4, 1, lines, 3); pen.restore() }
    pen.strokeStyle = rim;   // 두 번 돌려 그은 테두리: 겹친 곳은 굵고 벌어진 곳은 가늘다
    for (const [seed, off] of [[7, 0], [15, .25]] as const) { round(pen, center, radius + wide / 2 - off, shake, seed); pen.lineWidth = wide * .78; pen.stroke() }
  });
}
// 행사 안내판: 원래 판(40 × 28)과 높이 · 기둥 · 글자 여백이 같다. 가로만 길게 그려 글자에 맞춰 늘어날 때 펜 자국이 뭉개지지 않게 한다
const PLATE_W = 140, MID = PLATE_W / 2;
const PLATE_FIT = { pixelRatio: RATIO, stretchX: [[15, (MID - 4) * RATIO], [(MID + 4) * RATIO, PLATE_W * RATIO - 15]] as [number, number][], stretchY: [[15, 48]] as [number, number][], content: [12, 9, PLATE_W * RATIO - 12, 57] as [number, number, number, number] };
function plate(soon:boolean, theme:Theme):Pixels | null {
  const edge = soon ? EDGE[theme] : INK, corners = [[2, 2], [PLATE_W - 2, 2], [PLATE_W - 2, 20], [2, 20]] as const;
  const outline = (pen:CanvasRenderingContext2D, seed:number) => {
    pen.beginPath();
    corners.forEach(([x, y], side) => { const [toX, toY] = corners[(side + 1) % 4]!, steps = side % 2 ? 4 : 26; for (let i = 0; i < steps; i++) { const u = i / steps, off = (noise(u, side / 5, side % 2 ? 3 : 9, seed + side) - .5) * 1.5; pen.lineTo(x + (toX - x) * u + (side % 2 ? off : 0), y + (toY - y) * u + (side % 2 ? 0 : off)) } });
    pen.closePath();
  };
  return sheet(PLATE_W, 28, pen => {
    pen.strokeStyle = edge; pen.lineWidth = 2; pen.beginPath(); pen.moveTo(MID + .3, 20); pen.lineTo(MID - .3, 27); pen.stroke();
    outline(pen, 40); pen.fillStyle = WHITE; pen.fill();
    if (soon) {   // 검은 펜으로 촘촘히 칠한 판: 글자가 읽히게 바탕은 거의 검고 획 사이만 조금 옅다
      pen.save(); pen.clip(); pen.fillStyle = '#34343a'; pen.fillRect(0, 0, PLATE_W, 28); hatch(pen, PLATE_W, 28, 2.5, 1.9, INK, 21); pen.restore();
    }
    pen.strokeStyle = edge;
    for (const seed of [40, 52]) { outline(pen, seed); pen.lineWidth = .95; pen.stroke() }
  });
}

// ---- 그림 이름 → 그림: 이름에 테마 · 색이 들어 있어 처음 쓰일 때 한 번만 그린다 ----
const HEX = /#[0-9a-f]{6}$/i;
function paint(name:string):Pixels | null {
  const theme:Theme = name.includes('-dark') ? 'dark' : 'light', color = HEX.exec(name)?.[0] ?? '#6b6b70', yellow = YELLOW[theme];
  if (name.startsWith('casing')) return scribbleLine(WHITE, false);
  if (name.startsWith('ride')) return scribbleLine(color);
  if (name.startsWith('walk')) return walkDots(WALK[theme]);
  if (name.startsWith('stop')) return disc({ radius: 6, fill: WHITE, rim: color, wide: 3 });
  if (name.startsWith('start')) return disc({ radius: 8, fill: yellow, rim: INK, wide: 3, lines: STREAK[theme] });
  if (name.startsWith('end')) return disc({ radius: 8, fill: '#34343a', rim: yellow, wide: 3, lines: INK });
  if (name.startsWith('soon')) return disc({ radius: 5, fill: '#ffd400', rim: INK, wide: 2, lines: STREAK[theme] });
  if (name.startsWith('event')) return disc({ radius: 3.6, fill: INK, rim: WHITE, wide: 1.5 });
  return null;
}
const need = (map:MapLibreMap, id:string) => { if (map.hasImage(id)) return; const image = paint(id.slice(PREFIX.length)); if (image) map.addImage(id, image, { pixelRatio: id.startsWith(`${PREFIX}ride`) || id.startsWith(`${PREFIX}walk`) || id.startsWith(`${PREFIX}casing`) ? 2 : RATIO }) };

// ---- 층 ----
const CLEAR = 'rgba(0,0,0,0)', SOON:ExpressionSpecification = ['<', ['get', 'rank'], 2];
const LINES:Record<string, (theme:Theme) => string | ExpressionSpecification> = {
  'journey-casing': () => `${PREFIX}casing`, 'journey-ride': () => ['concat', `${PREFIX}ride`, ['get', 'color']],
  'journey-walk': theme => `${PREFIX}walk-${theme}`, 'journey-walked': theme => `${PREFIX}walk-${theme}`, 'journey-inside': theme => `${PREFIX}walk-${theme}`,
};
// hide: 원을 안 보이게 하는 값 — 주인이 다시 쓰지 않는 속성만 고른다(색은 테마가, 투명도는 흐림이 다시 쓴다). 행사 점은 누르는 크기를 지키려고 색만 비운다
interface Dot { icon:(theme:Theme) => string | ExpressionSpecification; hide:Record<string, unknown> }
const SMALL = { 'circle-radius': 0, 'circle-stroke-width': 0 };
const DOTS:Record<string, Dot> = {
  'me-ring': { icon: () => '', hide: { 'circle-radius': 0 } },   // 흰 둘레는 점 그림에 같이 그린다
  'me-dot': { icon: () => '', hide: SMALL },   // 그림은 아래 meLayer 가 그린다
  'journey-stop': { icon: () => ['concat', `${PREFIX}stop`, ['get', 'color']], hide: SMALL },
  'journey-ends': { icon: theme => ['match', ['get', 'kind'], 'start', `${PREFIX}start-${theme}`, `${PREFIX}end-${theme}`], hide: SMALL },
  'day-events-dot': { icon: () => ['case', SOON, `${PREFIX}soon`, `${PREFIX}event`], hide: { 'circle-color': CLEAR, 'circle-stroke-color': CLEAR } },
};
const PLATES = (['soon', 'long'] as const).flatMap(name => (['light', 'dark'] as const).map(theme => ({ id: `day-event-plate-${name}-${theme}`, soon: name === 'soon', theme })));
type PlateFit = Pick<typeof PLATE_FIT, 'pixelRatio' | 'stretchX' | 'stretchY' | 'content'>;
const same = (left:unknown, right:unknown) => left === right || JSON.stringify(left) === JSON.stringify(right);
const penOf = (id:string) => `${id}-pen`;

type Here = () => [number, number] | null;   // 지금 내 위치(본체 myLocation)
let on = false, theme:Theme = 'light', watching = false, here:Here = () => null;
const circles = new Map<string, Record<string, unknown>>(), plates = new Map<string, { image:Pixels; fit:PlateFit }>();   // 되돌릴 원래 값

// 무늬는 선 폭 안쪽에만 그려져(흔들리는 가장자리 · 점선의 둥근 끝) 그만큼 폭을 넓혀야 원래 굵기로 보인다
const WIDE:Record<string, number> = { 'journey-casing': 1.1, 'journey-ride': 1.2, 'journey-walk': 1.25, 'journey-walked': 1.25, 'journey-inside': 1.25 }, wides = new Map<string, unknown>();
function widen(map:MapLibreMap, id:string) {
  if (wides.has(id)) return;
  const wide = map.getPaintProperty(id, 'line-width') as unknown[]; wides.set(id, wide);   // ['interpolate', ['linear'], ['zoom'], 줌, 폭, 줌, 폭]
  map.setPaintProperty(id, 'line-width', wide.map((part, at) => at > 3 && at % 2 === 0 ? ['*', WIDE[id], part] : part) as unknown as ExpressionSpecification);
}
function follow(map:MapLibreMap, id:string, dot:Dot) {
  const circle = map.getLayer(id); if (!circle) return;
  if (!circles.has(id)) circles.set(id, Object.fromEntries(Object.keys(dot.hide).map(name => [name, map.getPaintProperty(id, name as 'circle-radius')])));
  for (const [name, value] of Object.entries(dot.hide)) if (!same(map.getPaintProperty(id, name as 'circle-radius'), value)) map.setPaintProperty(id, name as 'circle-radius', value as number);
  const icon = dot.icon(theme), pen = penOf(id); if (!icon) return;
  const filter = map.getFilter(id) as FilterSpecification | undefined, visibility = (map.getLayoutProperty(id, 'visibility') ?? 'visible') as 'visible' | 'none', opacity = (map.getPaintProperty(id, 'circle-opacity') ?? 1) as number;
  const order = map.getLayersOrder(), above = order[order.indexOf(id) + 1];
  if (!map.getLayer(pen)) {
    const sort = map.getLayoutProperty(id, 'circle-sort-key') as ExpressionSpecification | undefined;
    const layer:SymbolLayerSpecification = { id: pen, type: 'symbol', source: circle.source, minzoom: circle.minzoom ?? 0, maxzoom: circle.maxzoom ?? 24, ...(filter ? { filter } : {}),
      layout: { visibility, 'icon-image': icon, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport', ...(sort ? { 'symbol-sort-key': sort } : {}) },
      paint: { 'icon-opacity': opacity, 'icon-opacity-transition': { duration: 0 } } };
    map.addLayer(layer, above); return;
  }
  if (above !== pen) map.moveLayer(pen, above);
  if (!same(map.getLayoutProperty(pen, 'icon-image'), icon)) map.setLayoutProperty(pen, 'icon-image', icon);
  if (map.getLayoutProperty(pen, 'visibility') !== visibility) map.setLayoutProperty(pen, 'visibility', visibility);
  if (!same(map.getFilter(pen), filter)) map.setFilter(pen, filter);
  if (!same(map.getPaintProperty(pen, 'icon-opacity'), opacity)) map.setPaintProperty(pen, 'icon-opacity', opacity);
}
// 내 위치 점: 1초에 한 번쯤 옮겨 다녀 symbol 로 두지 않는다 — symbol 은 자료가 바뀔 때마다 배치를 다시 하고 서서히 바꾸느라 지도를 스무 장쯤 더 그린다(2026-12-27 잼).
// 직접 그리면 점을 옮길 때 원래 원과 같은 횟수만 그린다. 크기 · 눕는 것 · 보이는 줌 · 숨김은 원 층(me-dot)을 따른다
const ME = 'me-dot', ME_PEN = penOf(ME);
const ME_VS = `#version 300 es
layout(location=0) in vec2 a_at; uniform mat4 u_matrix; uniform float u_reach; out vec2 v_at;
void main(){v_at=a_at*.5+.5;gl_Position=u_matrix*vec4(a_at*u_reach,0.0,1.0);}`;
const ME_FS = `#version 300 es
precision mediump float; uniform sampler2D u_mark; in vec2 v_at; out vec4 o;
void main(){o=texture(u_mark,v_at);}`;
interface MeGl { program:WebGLProgram; quad:WebGLBuffer; vao:WebGLVertexArrayObject; texture:WebGLTexture; matrix:WebGLUniformLocation | null; reach:WebGLUniformLocation | null; size:number; theme:Theme | null }
function buildMe(gl:WebGL2RenderingContext):MeGl {
  const program = compileProgram(gl, ME_VS, ME_FS), quad = gl.createBuffer()!, vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  return { program, quad, vao, texture: gl.createTexture()!, matrix: gl.getUniformLocation(program, 'u_matrix'), reach: gl.getUniformLocation(program, 'u_reach'), size: 0, theme: null };
}
function inkMe(gl:WebGL2RenderingContext, built:MeGl) {   // 테마가 바뀔 때만 다시 그려 올린다
  const mark = disc({ radius: 9, fill: YELLOW[theme], rim: INK, wide: 2.5, lines: STREAK[theme], halo: 14 }); if (!mark) return;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mark.width, mark.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, mark.data); gl.generateMipmap(gl.TEXTURE_2D);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  built.size = mark.width / RATIO; built.theme = theme;
}
function meLayer(map:MapLibreMap):CustomLayerInterface {
  let built:MeGl | null = null;
  return {
    id: ME_PEN, type: 'custom', renderingMode: '2d',
    onRemove(_map, context) { const gl = context as WebGL2RenderingContext; if (built) { gl.deleteProgram(built.program); gl.deleteTexture(built.texture); gl.deleteBuffer(built.quad); gl.deleteVertexArray(built.vao) } built = null },
    render(context, options) {
      const place = here(), circle = map.getLayer(ME), zoom = map.getZoom();
      if (!place || !circle || zoom >= (circle.maxzoom ?? 24) || map.getLayoutProperty(ME, 'visibility') === 'none') return;
      const gl = context as WebGL2RenderingContext; built ??= buildMe(gl);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, built.texture); if (built.theme !== theme) inkMe(gl, built);
      // 점 자리를 원점으로 옮긴 행렬(배정밀도로 셈 — ground.mts 와 같다)
      const main = options.defaultProjectionData.mainMatrix, rad = place[1] * Math.PI / 180, x = place[0] / 360 + .5, y = .5 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / (2 * Math.PI);
      const matrix = Float32Array.from(main as ArrayLike<number>); for (let row = 0; row < 4; row++) matrix[12 + row] = main[row]! * x + main[4 + row]! * y + main[12 + row]!;
      gl.useProgram(built.program); gl.bindVertexArray(built.vao); gl.uniformMatrix4fv(built.matrix, false, matrix); gl.uniform1f(built.reach, built.size / 2 / (512 * 2 ** zoom));
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
    },
  };
}
function followMe(map:MapLibreMap) {
  if (!map.getLayer(ME)) return;
  const order = map.getLayersOrder(), above = order[order.indexOf(ME) + 1];
  if (!map.getLayer(ME_PEN)) map.addLayer(meLayer(map), above); else if (above !== ME_PEN) map.moveLayer(ME_PEN, above);
}
function sync(map:MapLibreMap) {
  for (const [id, pattern] of Object.entries(LINES)) if (map.getLayer(id) && !same(map.getPaintProperty(id, 'line-pattern'), pattern(theme))) map.setPaintProperty(id, 'line-pattern', pattern(theme));
  for (const id of Object.keys(LINES)) if (map.getLayer(id)) widen(map, id);
  for (const [id, dot] of Object.entries(DOTS)) follow(map, id, dot);
  followMe(map);
  for (const { id, soon, theme: tone } of PLATES) if (!plates.has(id) && map.hasImage(id)) {
    const { data: { width, height, data }, pixelRatio, stretchX, stretchY, content } = map.getImage(id)!, drawn = plate(soon, tone); if (!drawn) continue;
    plates.set(id, { image: { width, height, data: Uint8Array.from(data) }, fit: { pixelRatio, stretchX, stretchY, content } as PlateFit });
    map.removeImage(id); map.addImage(id, drawn, PLATE_FIT);
  }
}
function restore(map:MapLibreMap) {
  for (const id of Object.keys(LINES)) if (map.getLayer(id)) map.setPaintProperty(id, 'line-pattern', undefined);
  for (const [id, values] of circles) {
    if (map.getLayer(penOf(id))) map.removeLayer(penOf(id));
    if (map.getLayer(id)) for (const [name, value] of Object.entries(values)) map.setPaintProperty(id, name as 'circle-radius', value as number);
  }
  for (const [id, { image, fit }] of plates) { map.removeImage(id); map.addImage(id, image, fit) }
  for (const [id, wide] of wides) if (map.getLayer(id)) map.setPaintProperty(id, 'line-width', wide as ExpressionSpecification);
  circles.clear(); plates.clear(); wides.clear();
}
export function applyPenMarks(map:MapLibreMap, next:{ on:boolean; theme:Theme; here?:Here }):void {
  if (!next.on) { if (on) { on = false; restore(map) } return }
  on = true; theme = next.theme; here = next.here ?? here;
  if (!watching) {
    watching = true;
    map.setMissingStyleImageResolver(async id => { if (id.startsWith(PREFIX)) need(map, id) });   // styleimagemissing 에서 넣으면 그 요청에는 늦다(MapLibre 6)
    map.on('styledata', () => { if (on) sync(map) });   // 늦게 붙는 층(경로 · 행사)과 주인이 바꾼 숨김 · 흐림 · 차례
  }
  sync(map);
}
