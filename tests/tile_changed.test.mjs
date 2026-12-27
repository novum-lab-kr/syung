// 고른 타일만 · 바뀐 타일만 읽기(web/map/tile_stamp.mts queryTiles · createChangedTiles), 기념물 메시 나누기, 이름 그림판 칸 수
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createChangedTiles, queryTiles } from '../web/map/tile_stamp.mts';
import { splitTriangles } from '../web/city/monument_cells.mts';
import { NAME_ATLAS, NAME_KIND } from '../web/city/sign_text.mts';

const fakeMap = (...sources) => {
  const tileManagers = {}, asked = [];
  for (const source of sources) { const tiles = new Map(); tileManagers[source] = { tiles, getRenderableIds: () => [...tiles.keys()], getTileByID: id => tiles.get(id) } }
  return {
    asked, style: { tileManagers },
    load(source, x, features, id = `${x}`) { tileManagers[source].tiles.set(id, { tileID: { canonical: { z: 14, x, y: 1 } }, latestFeatureIndex: { rawTileData: new ArrayBuffer(1) }, querySourceFeatures(result, { sourceLayer }) { asked.push(`${source}:${x}:${sourceLayer}`); result.push(...features) } }) },
    drop(source, x) { tileManagers[source].tiles.delete(`${x}`) },
  };
};

test('고른 타일만 묻는다: 화면 밖 열쇠는 빈 것 · 겹친 타일은 한 번 · 안쪽을 못 읽으면 null', () => {
  const map = fakeMap('ofm');
  map.load('ofm', 1, ['a']); map.load('ofm', 2, ['b']); map.load('ofm', 1, ['a'], 'again');
  assert.deepEqual(queryTiles(map, 'ofm', 'water', new Set(['14/1/1', '14/9/1'])), ['a']);
  assert.deepEqual(map.asked, ['ofm:1:water']);
  assert.equal(queryTiles({}, 'ofm', 'water', new Set()), null);
  assert.equal(queryTiles(map, 'none', 'water', new Set()), null);
});

test('바뀐 타일만 준다: 그대로면 빈 것 · 새 자료 · 도로 면만 늦게 옴 · 나갔다 옴 · 읽다 던지면 다음에 다시', () => {
  const map = fakeMap('ofm', 'roads'), read = createChangedTiles(map, [['ofm', 'transportation'], ['roads', 'road']]), changed = () => [...read().changed].map(key => Number(key.split('/')[1]));
  map.load('ofm', 1, ['a']); map.load('ofm', 2, ['b']); map.load('roads', 1, ['A']);
  const first = read();
  assert.deepEqual(first.keys, ['14/1/1', '14/2/1']); assert.deepEqual(first.features, [['a', 'b'], ['A']]);
  map.asked.length = 0;
  assert.deepEqual(changed(), []); assert.deepEqual(map.asked, []);
  map.load('roads', 2, ['B']); assert.deepEqual(read().features, [['b'], ['B']]);
  map.load('ofm', 1, ['c']); assert.deepEqual(changed(), [1]);
  map.drop('ofm', 2); assert.deepEqual(changed(), []);
  map.load('ofm', 2, ['b']); assert.deepEqual(changed(), [2]);
  map.load('ofm', 3, ['d']);
  const tile = map.style.tileManagers.ofm.tiles.get('3'), ask = tile.querySourceFeatures;
  tile.querySourceFeatures = () => { throw new Error('아직') };
  assert.throws(read); tile.querySourceFeatures = ask;
  assert.deepEqual(changed(), [3]);
  assert.equal(createChangedTiles({}, [['ofm', 'transportation']])(), null);
});

test('기념물 메시 나누기: 숫자 배열로 모으던 옛 셈과 칸 차례 · 값 · 사각이 같다', () => {
  let seed = 11; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const stride = 5, data = new Float32Array(stride * 3 * 400).map(() => random() * 900 - 450), world = index => [data[index], data[index + 1]];
  const cells = splitTriangles(data, stride, world);
  assert.ok(cells.length > 3); assert.equal(cells.reduce((sum, { items }) => sum + items.length, 0), data.length);
  // 칸마다: 원래 차례의 삼각형이 끊기지 않고, 사각은 그 정점들의 끝
  const where = new Map(); for (let at = 0; at < data.length; at += stride * 3) where.set(data.slice(at, at + stride * 3).join(), at);
  const firsts = cells.map(({ items, rect }) => {
    let last = -1, first = -1; const xs = [], ys = [];
    for (let at = 0; at < items.length; at += stride * 3) { const from = where.get(items.slice(at, at + stride * 3).join()); assert.ok(from > last); if (first < 0) first = from; last = from }
    for (let at = 0; at < items.length; at += stride) { xs.push(items[at]); ys.push(items[at + 1]) }
    assert.deepEqual(rect, [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]);
    return first;
  });
  assert.deepEqual(firsts, [...firsts].sort((one, two) => one - two), '칸은 처음 나온 차례');
});

test('이름 그림판: 칸이 그림 안에 다 들고, 종류 배수는 칸 번호보다 큰 2의 거듭제곱', () => {
  assert.ok(Math.ceil(NAME_ATLAS.slots / NAME_ATLAS.cols) * NAME_ATLAS.H <= NAME_ATLAS.height);
  assert.ok(NAME_ATLAS.cols * NAME_ATLAS.W <= NAME_ATLAS.size);
  assert.ok(NAME_KIND > NAME_ATLAS.slots); assert.equal(NAME_KIND & (NAME_KIND - 1), 0);
  const code = fs.readFileSync(new URL('../web/city/buildings.mts', import.meta.url), 'utf8');
  // u_name 을 푸는 셰이더 줄(간판 앞면 · 옆면)마다 종류를 NAME_KIND 로 나눈다 — 숫자(>>6 · &63)로 적으면 배수를 바꿀 때 옆면 색이 어긋난다
  const reads = code.split('\n').filter((line) => /=\s*u_name\[/.test(line));
  assert.equal(reads.length, 2);
  for (const line of reads) { assert.match(line, /\/\$\{NAME_KIND\}/); assert.doesNotMatch(line, />>\s*6|&\s*63/) }
});
