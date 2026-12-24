import test from 'node:test';
import assert from 'node:assert/strict';
import { createCrosswalks, readCrosswalks, CROSS_STRIDE, RETRY_MS } from '../web/city/crosswalks.mts';

// 작은 벡터 타일 만들기(varint · 길이 붙은 칸) — 층 crosswalk 하나, 점마다 dir · len · dep
const varint = value => { const out = []; while (value > 127) { out.push(value & 127 | 128); value = Math.floor(value / 128) } out.push(value); return out };
const field = (number, bytes) => [...varint(number << 3 | 2), ...varint(bytes.length), ...bytes];
const zigzag = value => value < 0 ? -value * 2 - 1 : value * 2;
const tile = points => {
  const values = [], features = points.map(([x, y, props]) => {
    const tags = Object.entries(props).flatMap(([key, value]) => [...varint(['dir', 'len', 'dep'].indexOf(key)), ...varint(values.push(value) - 1)]);
    return field(2, [...field(2, tags), 3 << 3, 1, ...field(4, [9, ...varint(zigzag(x)), ...varint(zigzag(y))])]);
  });
  const text = word => [...new TextEncoder().encode(word)];
  return new Uint8Array(field(3, [...field(1, text('crosswalk')), ...features.flat(), ...['dir', 'len', 'dep'].flatMap(key => field(3, text(key))), ...values.flatMap(value => field(4, [5 << 3, ...varint(value)])), 5 << 3, ...varint(4096)]));
};
const JSON_OK = { minzoom: 14, maxzoom: 14, tiles: ['/api/crosswalks/v1/{z}/{x}/{y}.pbf'] };
globalThis.location ??= new URL('https://example.test/');

test('자리 · 방향 · 길이 · 폭을 읽고 칸 테두리 밖 점은 빼요', () => {
  const list = readCrosswalks(tile([[1024, 2048, { dir: 90, len: 20, dep: 4 }], [0, 0, { dir: 0, len: 9 }], [-3, 10, { dir: 0, len: 9 }], [4096, 10, { dir: 0, len: 9 }], [10, 10, { dir: 5 }]]));
  assert.equal(list.length, 2 * CROSS_STRIDE);
  assert.deepEqual(list.slice(0, 5), [.25, .5, Math.PI / 2, 20, 4]);
  assert.deepEqual(list.slice(5), [0, 0, 0, 9, 0], '폭을 모르면 0');
});

test('칸은 한 번만 받고, 자료 없는 칸(204)은 빈 목록이에요', async () => {
  const asked = [];
  const at = createCrosswalks(async url => { asked.push(String(url)); if (String(url).endsWith('tiles.json')) return Response.json(JSON_OK); return String(url).includes('/14/2/3') ? new Response(null, { status: 204 }) : new Response(tile([[1, 1, { dir: 0, len: 9 }]])) }, () => 0);
  const [first, again, empty] = await Promise.all([at(1, 1), at(1, 1), at(2, 3)]);
  assert.equal(first, again); assert.equal(first.length, CROSS_STRIDE); assert.deepEqual(empty, []);
  await at(1, 1); await at(2, 3);
  assert.equal(asked.length, 3, '주소 1 + 칸 2');
  assert.ok(asked.some(url => url.endsWith('/api/crosswalks/v1/14/1/1.pbf')));
});

test('자료 파일 없음(503) · 끊김이면 null, 1분 안에는 다시 안 받고 지나면 다시 받아요', async () => {
  for (const fail of [async () => new Response('{}', { status: 503 }), async () => { throw new TypeError('끊김') }]) {
    let now = 0, asked = 0, down = true;
    const at = createCrosswalks(async url => { asked++; if (down) return fail(); return String(url).endsWith('tiles.json') ? Response.json(JSON_OK) : new Response(tile([[1, 1, { dir: 0, len: 9 }]])) }, () => now);
    assert.equal(await at(1, 1), null); assert.equal(await at(1, 1), null); assert.equal(asked, 1);
    down = false; now = RETRY_MS + 1;
    assert.equal((await at(1, 1)).length, CROSS_STRIDE); assert.equal(asked, 3);
  }
});
