// 궁 횃불 바닥 빛: 열차 캔버스는 투명한 캔버스라, 알파 0 에 색만 더하면 P3 화면에서 브라우저가 그 색을 버려 빛이 뚝 잘리거나 사라진다
import test from 'node:test';
import assert from 'node:assert/strict';
import { PalaceTorches } from '../web/city/monument_torches.mts';

test('바닥 빛은 알파를 함께 쓴다(색이 알파를 넘지 않고, 섞을 때 알파를 버리지 않는다)', () => {
  const sources = [], blends = [];
  const known = { shaderSource: (_shader, text) => sources.push(text), getShaderParameter: () => true, getProgramParameter: () => true,
    blendFunc: (...args) => blends.push(args), blendFuncSeparate: (...args) => blends.push(args) };
  const gl = new Proxy(known, { get: (own, name) => own[name] ?? (/^[A-Z0-9_]+$/.test(name) ? name : () => ({})) });
  const torches = new PalaceTorches(); torches.init(gl); torches.addGrove('test', [126.977, 37.5785], [0, 0]);
  torches.render(gl, new Float32Array(16), { dark: true, grow: () => 1 });
  assert.deepEqual(blends, [['ONE', 'ONE_MINUS_SRC_ALPHA']]);

  const pool = sources[1].match(/if \(k == 3\)[\s\S]*?o = vec4\(vec3\(([^)]+)\), ([\d.]+)\) \* a; return;/);
  assert.ok(pool, '바닥 빛 색 · 알파 줄');
  const alpha = Number(pool[2]); assert.ok(alpha > 0); for (const channel of pool[1].split(',')) assert.ok(Number(channel) <= alpha);
});
