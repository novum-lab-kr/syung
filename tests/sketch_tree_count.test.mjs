import test from 'node:test';
import assert from 'node:assert/strict';
import { CityLife } from '../web/city/life.mts';
import { WATERCOLOR_DELTA } from '../web/modes/watercolor/style.mts';
import { SKETCH_DELTA } from '../web/modes/sketch/style.mts';
import { COLORPEN_DELTA } from '../web/modes/colorpen/style.mts';

// 8×8 칸(한 칸 100 m) · 칸마다 나무 수가 다르다
const SUB = 8, counts = Array.from({ length: SUB * SUB }, (_, i) => (i * 37) % 90), start = [0];
for (const n of counts) start.push(start.at(-1) + n);
const cell = { box: [0, 0, 800, 800], sub: { SUB, sx: 100, sy: 100 }, trees: { n: start.at(-1), start } };
const { within } = CityLife.prototype;

test('붓 · 펜 나무 수: 지도를 조금씩 밀어도 계단처럼 뛰지 않는다', () => {
  let last = within(cell, 'trees', [50, 50, 550, 450]), most = 0;
  for (let at = 1; at <= 240; at++) { const now = within(cell, 'trees', [50 + at, 50 + at, 550 + at, 450 + at]); most = Math.max(most, Math.abs(now - last)); last = now }
  assert.ok(most < 12, `1 m 밀 때 최대 ${most}그루`);   // 통째로 세면 한 줄(수백 그루)이 한 번에 바뀐다
});

test('붓 · 펜 나무 수: 다 덮으면 전부 · 밖은 0 · 평균은 걸친 칸을 통째로 센 것과 같다', () => {
  assert.equal(within(cell, 'trees', [-60, -60, 900, 900]), start.at(-1));
  assert.equal(within(cell, 'trees', [900, 0, 1000, 100]), 0);
  assert.equal(within(cell, 'ptrees', [0, 0, 800, 800]), 0);
  const even = { ...cell, trees: { n: 640, start: Array.from({ length: 65 }, (_, i) => i * 10) } };
  let whole = 0, part = 0; for (let at = 0; at < 100; at++) { const box = [200.5 + at, 200, 430.5 + at, 299]; whole += CityLife.prototype.ranges(even, 'trees', box).reduce((n, r) => n + r[1], 0); part += within(even, 'trees', [box[0], 250, box[2], 250]) }
  assert.ok(Math.abs(part / whole - 1) < .01, `${part} / ${whole}`);
});

test('막 지은 칸: 보이던 나무는 서서히 줄고 새 나무는 서서히 돋는다', () => {
  const all = [-60, -60, 900, 900], old = { ...cell, state: 'ready', readyAt: 0 }, fresh = { ...cell, state: 'ready', readyAt: 5000, ptrees: cell.trees };
  const life = Object.assign(Object.create(CityLife.prototype), { cells: new Map([['a', { ...old, trees: undefined, ptrees: { n: 64, start: Array.from({ length: 65 }, (_, i) => i) } }], ['b', { ...fresh, trees: undefined }]]), fresh: new Map() });
  const at = ms => { life.lastFrame = 5000 + ms; life._animS = false; const { keepP } = life.evenKeep(all, 300, 1, 1); return { keepP, own: life.fresh.get(life.cells.get('b'))?.[1] ?? keepP, more: life._animS } };
  let last = at(-5); assert.equal(last.keepP, 1.01); assert.ok(last.own <= -.03 + 1e-9);
  const end = 300 / (64 + start.at(-1));
  for (let ms = 16; ms <= 720; ms += 16) { const now = at(ms); assert.ok(now.keepP <= last.keepP && last.keepP - now.keepP < .05); assert.ok(now.own >= last.own - 1e-9 && now.own - last.own < .05 && now.own <= end + 1e-9); assert.equal(now.more, ms < 700); last = now }
  assert.ok(Math.abs(last.keepP - end) < 1e-9);
});

test('공원 나무 상한(capPark): 길 나무 몫은 그대로 두고 공원만 줄인다 · 안 주면 예전과 같다', () => {
  const life = Object.assign(Object.create(CityLife.prototype), { cells: new Map([['a', { ...cell, state: 'ready', readyAt: 0, ptrees: cell.trees }]]), fresh: new Map(), lastFrame: 9000 }), all = [-60, -60, 900, 900], total = start.at(-1), cap = total + 200;
  const whole = life.evenKeep(all, cap, 1, 1), less = life.evenKeep(all, cap, 1, 1, 50);
  assert.ok(Math.abs(whole.keepP - 200 / total) < 1e-9); assert.ok(Math.abs(less.keepP - 50 / total) < 1e-9); assert.equal(less.keepS, whole.keepS);
});

test('확대할수록 나무 줄이기(near) · 건물과 같이 사라지기(withBuildings)는 수채화에만 있다', () => {
  assert.ok(WATERCOLOR_DELTA.props.toy.near); assert.equal(SKETCH_DELTA.props.toy.near, undefined); assert.equal(COLORPEN_DELTA.props.toy.near, undefined);
  assert.equal(WATERCOLOR_DELTA.props.toy.withBuildings, true); assert.equal(SKETCH_DELTA.props.toy.withBuildings, undefined); assert.equal(COLORPEN_DELTA.props.toy.withBuildings, undefined);
});
