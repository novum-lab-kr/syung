// 절전: 손으로 지도를 미는 동안 가게 · 큰 곳 이름을 쉬게 하고 멈추면 다시 보인다(본체 namesRest)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

const main = stripTypeScriptTypes(fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8'));
const cut = (head, tail) => { const from = main.indexOf(head), to = main.indexOf(tail, from); assert.ok(from >= 0 && to > from, head); return main.slice(from, to); };

function body(saver = true) {
  const listeners = {}, tiles = [], holds = [], headingUp = {on: false, turning: false};
  const Layer = {serialize() { return {minzoom: this.minzoom}; }}, layer = Object.assign(Object.create(Layer), {minzoom: 16});
  const map = {on: (type, run) => { listeners[type] = run; }, getLayer: id => id === 'bm-label-shop-kr' ? layer : undefined, getLayersOrder: () => [], triggerRepaint() {},
    style: {tileManagers: {shops: {pause: () => tiles.push('pause'), resume: () => tiles.push('resume')}}}};
  const deps = {map, headingUp, shopList: {hold: on => holds.push(on)}, ANDROID: false, trainFrameSoon() {}, prefs: {set() {}}, menu: {press() {}}, appBridge: null, prefsState: () => ({})};
  const made = new Function(...Object.keys(deps), `let saverOn=${saver};
    ${cut('const PLACE_LABEL_LAYERS=', '{const control=geolocate')}
    ${cut('function setSaver(', 'let eventsOn=')}
    return {setSaver,turnLabels,ride:on=>{ridingNow=on;turnLabels()}}`)(...Object.values(deps));
  return {...made, listeners, tiles, holds, headingUp, hidden: () => layer.minzoom === 24, drag: () => listeners.movestart({originalEvent: {}}), end: () => listeners.moveend({})};
}

test('절전을 켜고 밀면 이름 · 고르기 · 타일이 쉬고, 멈춘 뒤 다시 보인다', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const run = body();
  run.drag(); assert.ok(run.hidden()); assert.deepEqual([run.tiles, run.holds], [['pause'], [true]]);
  run.end(); t.mock.timers.tick(100); assert.ok(run.hidden());
  run.drag(); t.mock.timers.tick(1000); assert.ok(run.hidden(), '바로 이어 밀면 계속 쉰다');
  run.end(); t.mock.timers.tick(150); assert.ok(!run.hidden());
  assert.deepEqual([run.tiles, run.holds], [['pause', 'resume'], [true, false]]);
});

test('절전이 꺼져 있거나 사람 손이 아닌 이동(따라가기)은 지금 그대로', () => {
  const off = body(false); off.drag(); off.end(); assert.ok(!off.hidden()); assert.deepEqual([off.tiles, off.holds], [[], []]);
  const follow = body(); follow.listeners.movestart({}); assert.ok(!follow.hidden());
});

test('미는 도중 절전을 끄면 바로 보이고, 다시 켜면 다음 밀기부터 쉰다', () => {
  const run = body();
  run.drag(); run.setSaver(false); assert.ok(!run.hidden()); assert.deepEqual(run.tiles, ['pause', 'resume']);
  run.end(); run.drag(); assert.ok(!run.hidden());
  run.end(); run.setSaver(true); run.drag(); assert.ok(run.hidden());
});

test('방향 따라 돌기와 겹치면 둘 다 끝나야 보인다', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const run = body();
  run.headingUp.on = true; run.turnLabels(); run.drag(); run.end(); t.mock.timers.tick(150);
  assert.ok(run.hidden(), '손을 떼도 돌리기가 켜져 있으면 숨긴 채'); assert.deepEqual(run.tiles, ['pause', 'resume']);
  run.drag(); run.headingUp.on = false; run.turnLabels(); assert.ok(run.hidden(), '미는 도중 돌리기가 꺼져도 멈출 때까지 숨긴 채');
  run.end(); t.mock.timers.tick(150); assert.ok(!run.hidden()); assert.deepEqual(run.holds, [true, false]);
});

test('롤코 1인칭과 겹치면 둘 다 끝나야 보인다', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const run = body();
  run.ride(true); assert.ok(run.hidden()); run.drag(); run.end(); t.mock.timers.tick(150);
  assert.ok(run.hidden(), '손을 떼도 타고 있으면 숨긴 채');
  run.drag(); run.ride(false); assert.ok(run.hidden(), '미는 도중 내려도 멈출 때까지 숨긴 채');
  run.end(); t.mock.timers.tick(150); assert.ok(!run.hidden()); assert.deepEqual(run.holds, [true, false]);
  const off = body(false); off.ride(true); assert.ok(off.hidden(), '절전과 상관없이 1인칭은 숨긴다'); off.ride(false); assert.ok(!off.hidden());
});
