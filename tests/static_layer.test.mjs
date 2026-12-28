import test from 'node:test';
import assert from 'node:assert/strict';
import { StaticLayer } from '../web/map/static_layer.mts';

// 가짜 WebGL2: 기본 프레임버퍼 깊이 형식(screenDepth)과 다른 형식으로 깊이를 blit 하면 실제처럼 오류를 낸다
const fakeGl = screenDepth => {
  const constants = {}, calls = [], errors = [];
  let depthFormat = null, blitErrors = 0;
  const known = {
    NO_ERROR: 0, FRAMEBUFFER_COMPLETE: 1, COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256,
    checkFramebufferStatus: () => 1, getProgramParameter: () => true, getUniformLocation: (_program, name) => name,
    getError: () => errors.shift() ?? 0,
    texImage2D: (_target, _level, internal) => { depthFormat = internal },
    blitFramebuffer: () => { if (depthFormat !== screenDepth) { errors.push(1282); blitErrors++ } },
  };
  const gl = new Proxy(known, { get: (target, name) => {
    if (name in target && typeof target[name] !== 'function') return target[name];
    if (/^[A-Z0-9_]+$/.test(name)) return constants[name] ??= name;
    return (...args) => { calls.push([name, ...args]); return target[name] ? target[name](...args) : {} };
  } });
  return { gl, calls, blitErrors: () => blitErrors };
};

test('크롬의 기본 깊이(DEPTH24_STENCIL8)는 첫 번에 맞는다 — 콘솔에 glBlitFramebuffer 오류가 없다', () => {
  const { gl, blitErrors } = fakeGl('DEPTH24_STENCIL8'), layer = new StaticLayer(gl);
  assert.equal(layer.snapshot(['a'], 10, 10, 0), true);
  assert.equal(blitErrors(), 0);
  assert.equal(layer.has(['a'], 10, 10), true);
});

test('다른 깊이 형식인 기기도 다음 형식으로 찾아 담고, 찾은 뒤에는 다시 헤매지 않는다', () => {
  for (const format of ['DEPTH_COMPONENT24', 'DEPTH_COMPONENT16', 'DEPTH_COMPONENT32F']) {
    const { gl, blitErrors } = fakeGl(format), layer = new StaticLayer(gl);
    assert.equal(layer.snapshot(['a'], 10, 10, 0), true, format);
    const tried = blitErrors();
    assert.equal(layer.snapshot(['b'], 20, 10, 0), true, format);
    assert.equal(blitErrors(), tried, format);
  }
});

test("'fill' 만 빈 화소를 건너뛴다 — 다른 길은 u_hole 이 꺼진다", () => {
  const { gl, calls } = fakeGl('DEPTH24_STENCIL8'), layer = new StaticLayer(gl);
  layer.snapshot(['a'], 10, 10, 0);
  const hole = how => { calls.length = 0; assert.equal(layer.restore(how), true); return calls.filter(([name, at]) => name === 'uniform1i' && at === 'u_hole').map(call => call[2]) };
  assert.deepEqual(hole('fill'), [1]);
  for (const how of ['whole', 'over', 'erase']) assert.deepEqual(hole(how), [0], how);
});
