// 롤코 1인칭용 매끈한 그림판(web/map/smooth_target.mts): 켜고 끄기를 되풀이해도 그림판이 남지 않고, 원래 함수로 돌아오는지
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSmoothTarget } from '../web/map/smooth_target.mts';

class FakeGL {
  READ_FRAMEBUFFER = 1; DRAW_FRAMEBUFFER = 2; FRAMEBUFFER = 3; READ_FRAMEBUFFER_BINDING = 11; DRAW_FRAMEBUFFER_BINDING = 12; FRAMEBUFFER_BINDING = 12;
  RENDERBUFFER = 4; RENDERBUFFER_BINDING = 14; SCISSOR_TEST = 5; FRAMEBUFFER_COMPLETE = 6; complete = 6;
  drawingBufferWidth = 100; drawingBufferHeight = 200; canvas = new EventTarget(); alive = new Set(); read = null; draw = null; buffer = null; scissor = false; lost = false; log = [];
  make(kind) { const it = { kind }; this.alive.add(it); return it }
  createFramebuffer() { return this.make('frame') } createRenderbuffer() { return this.make('buffer') }
  deleteFramebuffer(it) { this.alive.delete(it) } deleteRenderbuffer(it) { this.alive.delete(it) }
  bindFramebuffer(target, it) { if (target !== 2) this.read = it; if (target !== 1) this.draw = it }
  bindRenderbuffer(_target, it) { this.buffer = it } renderbufferStorageMultisample(...args) { this.log.push(['size', args[3], args[4]]) } framebufferRenderbuffer() {}
  checkFramebufferStatus() { return this.complete } isContextLost() { return this.lost }
  getParameter(name) { return { 11: this.read, 12: this.draw, 14: this.buffer }[name] }
  isEnabled() { return this.scissor } enable() { this.scissor = true } disable() { this.scissor = false }
  blitFramebuffer() { this.log.push(['blit', this.read, this.draw, this.scissor]) } copyTexSubImage2D() { this.log.push(['copy', this.read]) }
}

test('타고 내리기를 되풀이해도 그림판이 남지 않고 원래 함수로 돌아온다', () => {
  const gl = new FakeGL(), smooth = createSmoothTarget(gl);
  for (let turn = 0; turn < 20; turn += 1) {
    smooth.use(true); smooth.use(true);
    assert.equal(gl.alive.size, 3); assert.ok(gl.draw); assert.ok(smooth.on);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); assert.equal(gl.draw?.kind, 'frame');   // 「화면」이 그림판
    smooth.use(false);
    assert.equal(gl.alive.size, 0); assert.equal(gl.draw, null); assert.equal(gl.read, null);
    assert.ok(!Object.hasOwn(gl, 'bindFramebuffer') && !Object.hasOwn(gl, 'copyTexSubImage2D'));
  }
});

test('한 장 끝에 화면으로 옮기고 자르기 상태를 되돌린다', () => {
  const gl = new FakeGL(), smooth = createSmoothTarget(gl); smooth.show(); assert.equal(gl.log.length, 0);
  smooth.use(true); gl.scissor = true; smooth.show();
  const [, read, draw, scissor] = gl.log.at(-1); assert.ok(read); assert.equal(draw, null); assert.equal(scissor, false); assert.equal(gl.scissor, true); assert.equal(gl.draw, read);
});

test('화면 베끼기(밤 빛 번짐)는 화면으로 푼 뒤 읽고, 딴 그림판 베끼기는 그대로', () => {
  const gl = new FakeGL(), smooth = createSmoothTarget(gl); smooth.use(true); const own = gl.draw;
  gl.copyTexSubImage2D(); assert.deepEqual(gl.log.slice(-2).map(([name]) => name), ['blit', 'copy']); assert.equal(gl.log.at(-1)[1], null); assert.equal(gl.read, own); assert.equal(gl.draw, own);
  const other = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, other); gl.copyTexSubImage2D(); assert.equal(gl.log.at(-1)[1], other);
});

test('캔버스 크기가 바뀌면 새 크기로 다시 만들고, 꺼진 동안은 만들지 않는다', () => {
  const gl = new FakeGL(), smooth = createSmoothTarget(gl); smooth.fit(); assert.equal(gl.alive.size, 0);
  smooth.use(true); gl.drawingBufferWidth = 150; smooth.fit(); assert.equal(gl.alive.size, 3); assert.deepEqual(gl.log.at(-1), ['size', 150, 200]);
});

test('그림판을 못 만들면 화면에 바로 그리고, context 를 잃으면 다시 만든다', () => {
  const bad = new FakeGL(); bad.complete = 0; const off = createSmoothTarget(bad), warn = console.warn; console.warn = () => {};
  off.use(true); off.use(true); console.warn = warn; assert.equal(off.on, false); assert.equal(bad.alive.size, 0); assert.equal(bad.draw, null);
  const gl = new FakeGL(), smooth = createSmoothTarget(gl); smooth.use(true);
  gl.canvas.dispatchEvent(new Event('webglcontextlost')); assert.equal(smooth.on, false); assert.ok(!Object.hasOwn(gl, 'bindFramebuffer'));
  gl.lost = true; smooth.use(true); assert.equal(smooth.on, false); gl.lost = false; smooth.use(true); assert.equal(smooth.on, true);
});
