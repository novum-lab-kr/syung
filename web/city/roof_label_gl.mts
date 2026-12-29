// 지붕 이름표를 열차 캔버스(WebGL)에 그린다. 화면 크기 2D 캔버스를 매 장 새로 그리면 WebKit(iPhone · 맥 사파리)이 화면 버퍼를 여러 장 쥐어
// 미는 동안 그래픽 메모리가 약 90 MB 더 들었다(2026-12-28 맥 WKWebView 로 잼). 글자 · 테두리 · 아이콘을 작은 그림으로 한 번만 만들어 텍스처 한 장에 모으고 사각형으로 놓는다.
//  · 이름째가 아니라 글자째 모은다: 밀 때 나오는 이름은 거의 다 처음 보는 것이라 한 장에 30개쯤 새로 칠해 30 ms 멈칫했다. 글자는 겹쳐서 곧 다 모이고,
//    나올 글자를 미리 알 수 있어 한가한 장에 조금씩 만들어 둔다(waiting · 2026-12-29)
//  · 층: 열차 · 노선이 이름표 위 — 다 그린 뒤 "밑에 깔기"로 섞는다(ONE_MINUS_DST_ALPHA, ONE). 그래서 가까운 것(위에 보일 것)부터 그린다
//  · 자리는 화소에 맞춰 놓아 글자가 흐려지지 않는다
// GL 상태: 바꾼 것(프로그램 · VAO · 텍스처 · 섞기 켬 · 깊이 · 스텐실 · 가위 시험)을 끝에 되돌린다. 섞기 식은 층마다 제 것을 정한다.
export interface LabelImage {
  key:string;   // 같으면 같은 그림
  left:number; top:number; width:number; height:number;   // 그림 원점에서 본 상자(화소 · 가장자리 1 화소는 비어 있다)
  paint:(pen:CanvasRenderingContext2D) => void;   // 원점 = 그림 원점, 단위 = 화소
}
export interface LabelPiece { image:LabelImage; x:number; y:number }   // 기준점에서 그림 원점까지(화소 · 정수)
export interface LabelSprite {
  pieces:readonly LabelPiece[];   // 밑에 깔릴 것부터
  x:number; y:number;   // 기준점(화소)
  scale:number; alpha:number;
}
interface Slot { key:string; x:number; y:number; width:number; height:number; used:number }   // used = 마지막으로 보인 그리기 번호
interface Row { y:number; height:number; slots:Slot[] }   // 왼쪽부터
const SHEET_W = 1024, SHEET_H = 4096, SHEET_MAX = 8192, FLOATS = 8;   // 폰은 4096(16 MB)로 돈다 — 2048 로는 강남을 밀 때 글자가 밀려나 바퀴마다 1200개를 다시 칠했다. 큰 화면에서 보이는 그림만으로 절반이 넘으면 두 배씩 키운다
const BOARD_H = 256, AHEAD = 12;   // 새 그림을 모아 칠하는 그림판 높이 · 미리 만들기는 한 장에 AHEAD 개까지

// 그림을 줄(선반)마다 왼쪽부터 채운다. 다 차면 안 보이는 그림만 칸 단위로 비워 그 자리에 놓는다 — 보이는 그림은 거의 모든 줄에 흩어져 있어
// 줄째로는 비울 곳이 없었고, 통째로 비우면 보이는 이름 약 120개를 한 장에 다시 만들어 40 ms 멈칫했다(2026-12-29 맥 WKWebView)
export class Shelves {
  declare width:number; declare height:number; declare rows:Row[];
  constructor(width:number, height:number) { this.width = width; this.height = height; this.rows = [] }
  // 빈자리에 놓는다. 없으면 null
  place(key:string, width:number, height:number, used = 0):Slot | null {
    if (width > this.width) return null;
    const endOf = ({ slots }:Row) => { const last = slots.at(-1); return last ? last.x + last.width : 0 };
    let row = this.rows.find(one => fits(one, height) && endOf(one) + width <= this.width);
    if (!row) {
      const end = this.rows.at(-1), y = end ? end.y + end.height : 0;
      if (y + height > this.height) return null;
      this.rows.push(row = { y, height, slots: [] });
    }
    const slot = { key, x: endOf(row), y: row.y, width, height, used };
    row.slots.push(slot);
    return slot;
  }
  // 안 보이는(used < now) 이웃 칸을 비워 그 자리에 놓는다 — 가장 오래 안 보인 곳부터, 키가 비슷한 줄 먼저. 비운 그림은 gone 으로. 없으면 null
  replace(key:string, width:number, height:number, now:number, gone:(key:string) => void):Slot | null {
    if (width > this.width) return null;
    for (const near of [true, false]) {
      let best:{ row:Row; from:number; to:number; x:number; used:number } | null = null;
      for (const row of this.rows) {
        if (near ? !fits(row, height) : row.height < height) continue;
        const { slots } = row;
        // 비울 칸 = from … to-1. 그 양옆 칸 사이가 새 자리다
        for (let from = 0; from <= slots.length; from++) {
          const before = slots[from - 1], x = before ? before.x + before.width : 0;
          for (let to = from, used = -1; to <= slots.length; to++) {
            if ((slots[to]?.x ?? this.width) - x >= width) { if (!best || used < best.used) best = { row, from, to, x, used }; break }
            const next = slots[to];
            if (!next || next.used >= now) break;
            used = Math.max(used, next.used);
          }
        }
      }
      if (!best) continue;
      const slot = { key, x: best.x, y: best.row.y, width, height, used: now };
      for (const old of best.row.slots.splice(best.from, best.to - best.from, slot)) gone(old.key);
      return slot;
    }
    return null;
  }
}
const fits = (row:Row, height:number):boolean => row.height >= height && row.height <= height * 1.25;

const VS = `#version 300 es
layout(location=0) in vec4 a_at; layout(location=1) in vec4 a_cell;   // 화면 자리 · 배율 · 진하기 / 텍스처 칸
uniform vec2 u_screen, u_sheet; out vec2 v_uv; out float v_alpha;
void main(){ vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * a_cell.zw; v_uv = (a_cell.xy + at) / u_sheet; v_alpha = a_at.w; vec2 p = (a_at.xy + at * a_at.z) / u_screen * 2. - 1.; gl_Position = vec4(p.x, -p.y, 0., 1.); }`;
const FS = `#version 300 es
precision mediump float; precision highp sampler2D;
uniform sampler2D u_tex; in highp vec2 v_uv; in float v_alpha; out vec4 o;
void main(){ o = texture(u_tex, v_uv) * v_alpha; }`;   // 미리 곱한 알파

export class RoofLabelGL {
  declare gl:WebGL2RenderingContext; declare broken:boolean; declare program:WebGLProgram | null; declare vao:WebGLVertexArrayObject | null; declare buffer:WebGLBuffer | null; declare texture:WebGLTexture | null;
  declare screenAt:WebGLUniformLocation | null; declare sheetAt:WebGLUniformLocation | null;
  declare slots:Map<string, Slot>; declare shelves:Shelves; declare style:string; declare pen:CanvasRenderingContext2D | null; declare waiting:LabelImage[]; declare data:Float32Array; declare last:readonly LabelSprite[]; declare now:number;
  constructor(gl:WebGL2RenderingContext) {
    this.gl = gl; this.broken = false; this.pen = null; this.waiting = []; this.data = new Float32Array(0); this.style = ''; this.last = []; this.now = 0; this.slots = new Map(); this.shelves = new Shelves(SHEET_W, SHEET_H);
    this.program = null; this.vao = null; this.buffer = null; this.texture = null; this.screenAt = null; this.sheetAt = null;
    gl.canvas.addEventListener('webglcontextlost', () => { this.program = null; this.vao = null; this.buffer = null; this.texture = null; this.slots.clear() });
  }
  // 이름표를 놓는다. style 이 바뀌면(글자색 · 화소 배율) 그림을 다 다시 만든다
  draw(sprites:readonly LabelSprite[], style:string):void {
    if (style !== this.style) { this.style = style; this.reset() }
    this.last = sprites; this.redraw();
  }
  // 지난 자리 그대로 다시(열차 캔버스는 장마다 비운다)
  redraw():void {
    const { gl, last } = this;
    if (!last.length || this.broken || gl.isContextLost() || !this.ready()) return;
    const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null, vao = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null, unit = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
    const tests = [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST, gl.CULL_FACE].map(test => [test, gl.isEnabled(test)] as const);
    gl.activeTexture(gl.TEXTURE0); const texture = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
    this.fill();
    const most = last.reduce((sum, { pieces }) => sum + pieces.length, 0) * FLOATS;
    if (this.data.length < most) this.data = new Float32Array(most * 1.5);
    const { data } = this; let at = 0;
    for (let index = last.length - 1; index >= 0; index--) {   // 받은 차례는 먼 것부터 — 밑에 깔기라 거꾸로
      const { pieces, x, y, scale, alpha } = last[index]!, baseX = Math.round(x), baseY = Math.round(y);
      for (let turn = pieces.length - 1; turn >= 0; turn--) {
        const piece = pieces[turn]!, slot = this.slots.get(piece.image.key);
        if (!slot) continue;
        // 빈 가장자리 1 화소는 뺀다 — 늘려 놓을 때 옆 그림이 새지 않게
        data[at++] = baseX + (piece.x + piece.image.left + 1) * scale; data[at++] = baseY + (piece.y + piece.image.top + 1) * scale; data[at++] = scale; data[at++] = alpha;
        data[at++] = slot.x + 1; data[at++] = slot.y + 1; data[at++] = slot.width - 2; data[at++] = slot.height - 2;
      }
    }
    gl.useProgram(this.program); gl.bindVertexArray(this.vao); gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW, 0, at);
    gl.uniform2f(this.screenAt, gl.canvas.width, gl.canvas.height); gl.uniform2f(this.sheetAt, SHEET_W, this.shelves.height);
    for (const [test] of tests) if (test === gl.BLEND) gl.enable(test); else gl.disable(test);
    gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, at / FLOATS); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const [test, on] of tests) if (on) gl.enable(test); else gl.disable(test);
    gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindTexture(gl.TEXTURE_2D, texture); gl.activeTexture(unit); gl.bindVertexArray(vao); gl.useProgram(program);
  }
  // 보이는데 없는 그림을 이 장에 다 만든다(늦추지 않는다)
  fill():void {
    this.now++;
    const fresh:LabelImage[] = []; let packed = false;
    for (const { pieces } of this.last) for (const { image } of pieces) { const slot = this.slots.get(image.key); if (slot) slot.used = this.now }
    // 칸부터 다 잡고 한꺼번에 칠한다
    next: for (const { pieces } of this.last) for (const { image } of pieces) {
      if (image.width > SHEET_W || this.slots.has(image.key)) continue;
      while (!this.take(image)) { if (!this.repack(packed)) break next; packed = true }
      fresh.push(image);
    }
    // 곧 나올 그림은 빈자리에만 — 차면 그만둔다
    while (fresh.length < AHEAD && this.waiting.length) {
      const image = this.waiting.pop()!;
      if (this.slots.has(image.key)) continue;
      const slot = this.shelves.place(image.key, image.width, image.height, this.now - 1);
      if (!slot) { this.waiting = []; break }
      this.slots.set(image.key, slot); fresh.push(image);
    }
    this.paint(fresh);
  }
  // 보이는 그림만 새 텍스처에 모아 담는다 — 다시 만들지 않고 옮긴다. 보이는 것이 절반을 넘거나 방금 모았는데도(packed) 모자라면 두 배로. 더 못 키우면 false
  repack(packed:boolean):boolean {
    const gl = this.gl, old = this.texture, { height } = this.shelves, max = Math.min(SHEET_MAX, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    if (packed && height >= max) return false;
    const seen = [...this.slots.values()].filter(({ used }) => used >= this.now).sort((one, two) => two.height - one.height), area = seen.reduce((sum, slot) => sum + slot.width * slot.height, 0);
    const tall = height < max && (packed || area > SHEET_W * height / 2) ? height * 2 : height;
    const before = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, old, 0);
    this.shelves = new Shelves(SHEET_W, tall); this.slots.clear(); this.sheet(tall);
    for (const { key, x, y, width, height: high, used } of seen) {
      const slot = this.shelves.place(key, width, high, used)!;   // 키 큰 것부터 담고, 전에 다 들어 있던 것이라 모자라지 않는다
      gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, slot.x, slot.y, x, y, width, high); this.slots.set(key, slot);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, before); gl.deleteFramebuffer(frame); gl.deleteTexture(old);
    return true;
  }
  // 칸만 잡는다
  take({ key, width, height }:LabelImage):boolean {
    const slot = this.shelves.place(key, width, height, this.now) ?? this.shelves.replace(key, width, height, this.now, old => this.slots.delete(old));
    if (slot) this.slots.set(key, slot);
    return !!slot;
  }
  // 칸을 잡은 그림을 CPU 그림판에 모아 칠하고 한 번 읽어 제 칸에 올린다. GPU 그림판은 칠하기는 싸도 올릴 때 GPU 가 밀린 일을 끝내기를 기다려
  // 그림 수와 상관없이 4~14 ms 걸렸다(2026-12-29 맥 WKWebView)
  paint(fresh:LabelImage[]):void {
    const gl = this.gl;
    if (!fresh.length) return;
    fresh.sort((one, two) => two.height - one.height);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, SHEET_W);
    for (let from = 0; from < fresh.length;) from = this.paintBoard(fresh, from);
    for (const name of [gl.UNPACK_ROW_LENGTH, gl.UNPACK_SKIP_PIXELS, gl.UNPACK_SKIP_ROWS]) gl.pixelStorei(name, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  // fresh[from] 부터 그림판 한 장에 들어가는 만큼(키 큰 것부터 온다). 다음 차례를 돌려준다
  paintBoard(fresh:readonly LabelImage[], from:number):number {
    const gl = this.gl, pen = this.pen ??= this.board(), { canvas } = pen, spots:[LabelImage, number, number][] = [];
    const tallest = Math.max(BOARD_H, fresh[from]!.height); let x = 0, y = 0, tall = 0, next = from;
    if (canvas.height < tallest) canvas.height = tallest;
    pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = 1; pen.clearRect(0, 0, SHEET_W, canvas.height);
    for (; next < fresh.length; next++) {
      const image = fresh[next]!;
      if (x + image.width > SHEET_W) { x = 0; y += tall; tall = 0 }
      if (y + image.height > canvas.height) break;
      pen.save(); pen.setTransform(1, 0, 0, 1, x - image.left, y - image.top); image.paint(pen); pen.restore();
      spots.push([image, x, y]); x += image.width; tall = Math.max(tall, image.height);
    }
    const { data } = pen.getImageData(0, 0, SHEET_W, y + tall);
    for (const [{ key, width, height }, left, top] of spots) {
      const slot = this.slots.get(key)!;
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, left); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, top);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, slot.x, slot.y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    }
    return next;
  }
  // 글자를 그릴 숨은 그림판. 문서에 붙여 둔다 — 떨어진 캔버스는 페이지의 글자 매끄럽게 하기(-webkit-font-smoothing)를 물려받지 못해 글자가 굵어진다
  board():CanvasRenderingContext2D {
    const canvas = document.createElement('canvas'); canvas.width = SHEET_W; canvas.height = BOARD_H; canvas.style.display = 'none';
    (this.gl.canvas as HTMLCanvasElement).parentNode?.append(canvas);
    return canvas.getContext('2d', { willReadFrequently: true })!;
  }
  reset():void { this.slots.clear(); this.waiting = []; this.shelves = new Shelves(SHEET_W, this.shelves.height) }
  sheet(height:number):void {
    const gl = this.gl; this.texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.texture); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SHEET_W, height);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  // 프로그램 · 버퍼 · 텍스처(처음 그릴 때 · 컨텍스트를 잃었다 되살아난 뒤)
  ready():boolean {
    if (this.program) { if (!this.texture) this.keepTexture(() => this.sheet(this.shelves.height)); return true }
    const gl = this.gl, program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const shader = gl.createShader(type)!; gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); gl.deleteShader(shader) }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error('roof-labels: shader —', gl.getProgramInfoLog(program)); this.broken = true; return false }
    this.program = program; this.screenAt = gl.getUniformLocation(program, 'u_screen'); this.sheetAt = gl.getUniformLocation(program, 'u_sheet');   // (u_tex 는 처음 값 0 = TEXTURE0)
    const before = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null;
    this.vao = gl.createVertexArray(); this.buffer = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const [index, size, offset] of [[0, 4, 0], [1, 4, 4]] as const) { gl.enableVertexAttribArray(index); gl.vertexAttribPointer(index, size, gl.FLOAT, false, FLOATS * 4, offset * 4); gl.vertexAttribDivisor(index, 1) }
    gl.bindVertexArray(before);
    this.reset(); this.keepTexture(() => this.sheet(this.shelves.height));
    return true;
  }
  keepTexture(run:() => void):void { const gl = this.gl, before = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null; run(); gl.bindTexture(gl.TEXTURE_2D, before) }
  // 이름표를 끄면 텍스처를 놓는다
  clear():void { this.last = []; this.reset(); this.shelves.height = SHEET_H; if (this.texture) { this.gl.deleteTexture(this.texture); this.texture = null } }
  stats():{ count:number; bytes:number } { return { count: this.slots.size, bytes: this.texture ? SHEET_W * this.shelves.height * 4 : 0 } }
}
