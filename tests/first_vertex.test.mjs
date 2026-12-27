import assert from 'node:assert/strict';
import test from 'node:test';
import { useFirstVertex } from '../web/map/first_vertex.mts';

const context = (extension) => {
  const listeners = {};
  return { listeners, getExtension: (name) => (name === 'WEBGL_provoking_vertex' ? extension : null), canvas: { addEventListener: (type, listener) => { listeners[type] = listener } } };
};

test('flat 값을 첫 꼭짓점에서 읽게 하고, 컨텍스트를 되살리면 다시 켠다', () => {
  const calls = [], gl = context({ provokingVertexWEBGL: (mode) => calls.push(mode) });
  useFirstVertex(gl);
  assert.deepEqual(calls, [0x8E4D]);
  gl.listeners.webglcontextrestored();
  assert.deepEqual(calls, [0x8E4D, 0x8E4D]);
});

test('지원하지 않는 기기에서는 아무 일도 하지 않는다', () => {
  assert.doesNotThrow(() => useFirstVertex(context(null)));
});
