// 저층 늦게 보이기(모드 설정 city.lowRise)와 높이를 모르는 건물: 국토부 자료에 높이 · 층수가 빈 아파트 단지(도봉산 옆 수락리버시티)가
// 롤코 · 심시티 줌 17 에서 바닥만 보였다(2026-12-27). 셰이더의 숨김 조건을 글자 그대로 꺼내 메시 꼭짓점 값으로 셈한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TileBuilder, resolvePack, STRIDE } from '../web/city/mesh.mts';
import { SEOUL_CITY_STYLE } from '../web/modes/basic/city.mts';
import { RoofLabels } from '../web/city/roof_labels.mts';
import SIMCITY from '../web/modes/simcity/index.mts';

const Z = 14, TX = 13974, TY = 6337, E = 4096, UPM = E * 2 ** Z / (40075016.685578488 * Math.cos(37.69 * Math.PI / 180));
const square = side => { const near = 2000, far = 2000 + side * UPM; return [{ x: near, y: near }, { x: far, y: near }, { x: far, y: far }, { x: near, y: far }, { x: near, y: near }] };
const source = readFileSync(new URL('../web/city/buildings.mts', import.meta.url), 'utf8');
const lowMaxM = SIMCITY.settings.city.lowRise.maxHeightM;
const glslMod = (value, by) => value - by * Math.floor(value / by);
const heightRule = new Function('a_misc', 'mod', `return ${source.match(/float kind=[^;]*?,H=(.*?),z=a_z;/)[1]}`);
const hideRule = new Function('H', 'u_low', 'a_misc', 'a_bld', `return ${source.match(/H<u_low\.x&&[^;?]*?>=u_low\.y/)[0]}`);

// 건물 한 채의 꼭짓점 중 숨는 몫(share: 셰이더 u_low.y — 줌 17 까지 0, 17.5 부터 1)
function hiddenShare(pack, props, side, share = 0) {
  const layer = { length: 1, extent: E, feature: () => ({ properties: props, loadGeometry: () => [square(side)] }) };
  const builder = new TileBuilder({ z: Z, x: TX, y: TY, extent: E, buildings: layer, landuse: null }, pack, {});
  while (!builder.step(1e9));
  const { verts } = builder.result(), bytes = new Uint8Array(verts.buffer, verts.byteOffset, verts.byteLength), count = verts.byteLength / STRIDE;
  assert.ok(count > 0, '건물이 지어졌다');
  let hidden = 0;
  for (let index = 0; index < count; index++) {
    const at = index * STRIDE, bld = { x: bytes[at + 24], y: bytes[at + 25] }, misc = { x: bytes[at + 28], y: bytes[at + 29], z: bytes[at + 30], w: bytes[at + 31] };
    if (hideRule(heightRule(misc, glslMod), { x: lowMaxM, y: share }, misc, bld)) hidden++;
  }
  return hidden / count;
}

const pack = resolvePack(SEOUL_CITY_STYLE);
test('높이를 모르는 큰 건물은 줌 17 에서도 선다', () => { for (const side of [11, 20]) assert.equal(hiddenShare(pack, {}, side), 0) });

test('저층인 줄 아는 건물 · 높이를 모르는 작은 건물은 지금처럼 확대해야 보인다', () => {
  assert.equal(hiddenShare(pack, { height: 9 }, 20), 1);
  assert.equal(hiddenShare(pack, { floors: 3 }, 20), 1);
  assert.equal(hiddenShare(pack, {}, 7), 1);
  assert.equal(hiddenShare(pack, { height: 9 }, 20, 1), 0, '줌 17.5 부터는 다 보인다');
});

test('지붕 이름표도 같은 규칙: 높이를 모르는 큰 건물은 저층으로 치지 않는다', () => {
  const mpu = 1e-8, box = (x0, side) => { const x1 = x0 + side * mpu, y1 = side * mpu; return { ring: new Float64Array([x0, 0, x1, 0, x1, y1, x0, y1, x0, 0]), x0, y0: 0, x1, y1 } };
  const part = [{ ...box(0, 20), raw: NaN }, { ...box(1e-6, 7), raw: NaN }, { ...box(2e-6, 20), raw: 9 }], seen = new Set();
  const grid = RoofLabels.prototype.readGrid.call({ readTiles: () => [part] }, { west: -1, east: 1, north: -1, south: 1, mpu }, 3, 9, lowMaxM, null);
  for (const list of grid.cells.values()) for (const footprint of list) seen.add(footprint);
  assert.deepEqual([...seen].sort((a, b) => a.x0 - b.x0).map(footprint => footprint.low), [false, true, true]);
});
