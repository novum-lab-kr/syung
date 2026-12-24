import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {approach, createEmbedMove, fromIntroSite, inIntroSite, REST_MS, PULSE_MS, FOLLOW_MS} from '../web/ui/embed_move.mts';

const home = {lat: 37.55, lng: 126.93, zoom: 14, pitch: 58, bearing: -60};

// MapLibre 처럼 움직이는 가짜 지도: 끝없는 easeTo · 같은 easeId 는 moveend 없이 이어진다 · 다른 이동은 하던 이동을 먼저 끝낸다
function setup({still = false} = {}) {
  let clock = 0, update = null, easing = null, ends = [], view = {lat: 37, lng: 127, zoom: 11, pitch: 0, bearing: 0}, held = false, current = 'basic', begins = 0;
  const log = [], modes = [];
  const stop = id => { if (easing && !(id && easing === id)) { easing = null; log.push('end'); for (const run of ends) run() } };
  const map = {
    getCenter: () => ({lat: view.lat, lng: view.lng}), getZoom: () => view.zoom, getPitch: () => view.pitch, getBearing: () => view.bearing,
    jumpTo: to => { stop(); log.push('jump'); view = {lat: to.center[1], lng: to.center[0], zoom: to.zoom, pitch: to.pitch, bearing: to.bearing} },
    easeTo: to => { stop(to.easeId); log.push(['ease', ...['zoom', 'pitch', 'bearing'].filter(key => key in to)].join(' ')); easing = to.easeId ?? 'other' },
    stop: () => stop(), setTransformCameraUpdate: run => { update = run }, on: (type, run) => ends.push(run),
  };
  const move = createEmbedMove({map, lngLat: (lng, lat) => ({lng, lat}), held: () => held, begin: () => { begins++ }, padding: () => ({}), wanted: () => current,
    mode: id => { modes.push(id); current = id; return true }, modeId: id => id, still: () => still, now: () => clock});
  return {move, map, log, modes, view: () => view, setView: next => { view = {...view, ...next} }, hold: on => { held = on }, begins: () => begins, updating: () => !!update,
    wait: ms => { clock += ms },
    frame(t, ms = 16) { clock += ms; t.mock.timers.tick(ms); if (update && easing === 'embed') { const next = update({}); view = {lat: next.center.lat, lng: next.center.lng, zoom: next.zoom, pitch: next.pitch, bearing: next.bearing} } }};
}

test('쫓기 셈: 장 수와 상관없이 같은 자리 · 방향은 가까운 쪽으로 · 가까우면 목표 그대로', () => {
  const goal = {...home, lng: 126.95, bearing: 170}, from = {...home, bearing: -170};
  const once = approach(from, goal, 32).view, twice = approach(approach(from, goal, 16).view, goal, 16).view;
  for (const key of Object.keys(once)) assert.ok(Math.abs(once[key] - twice[key]) < 1e-9, key);
  assert.ok(once.bearing < -170 && once.bearing > -190);
  assert.ok(Math.abs((once.lng - from.lng) / (goal.lng - from.lng) - (1 - Math.exp(-32 / FOLLOW_MS))) < 1e-9);
  assert.deepEqual(approach(from, goal, 2000), {view: goal, arrived: true});
});

test('첫 자리는 바로 놓고, 이어지는 목표는 이동 하나로 — 닿고 조용하면 한 번만 끝난다', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const run = setup();
  run.move(home, 'basic');
  assert.deepEqual([run.log, run.view()], [['jump'], home]);
  run.log.length = 0;
  for (let index = 1; index <= 60; index++) { for (let part = 0; part < 4; part++) run.move({...home, lng: home.lng + index * 1e-4}, 'basic'); run.frame(t) }
  assert.deepEqual(run.log, ['ease']);
  for (let index = 0; index < 40; index++) run.frame(t);
  assert.deepEqual([run.log, run.updating()], [['ease', 'end'], false]);
  assert.deepEqual(run.view(), {...home, lng: home.lng + 60 * 1e-4});
  run.move({...home, lng: home.lng + 60 * 1e-4}, 'basic');   // 같은 자리를 다시 보내도 움직임이 없다
  assert.equal(run.log.length, 2);
  assert.deepEqual([run.modes, run.begins()], [[], 2]);
});

test('도는 중 확대가 섞이면 같은 이동에 더한다 · 닿자마자 온 새 목표는 놓치지 않는다', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const run = setup();
  run.move(home, 'basic'); run.log.length = 0;
  run.move({...home, bearing: -50}, 'basic'); run.frame(t);
  run.move({...home, bearing: -50, zoom: 15}, 'basic'); run.frame(t);
  assert.deepEqual(run.log, ['ease bearing', 'ease zoom bearing']);
  run.frame(t, 1000); t.mock.timers.tick(REST_MS - 1);
  run.move({...home, bearing: -40, zoom: 15}, 'basic'); t.mock.timers.tick(1);
  for (let index = 0; index < 40; index++) run.frame(t);
  assert.deepEqual([run.view().bearing, run.log.filter(line => line === 'end').length], [-40, 1]);
});

test('목표가 온 때부터만 쫓는다: 그리기 직전에 온 목표로 한 장을 다 옮기지 않는다', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const run = setup(), far = {...home, lng: home.lng + .01};
  run.move(home, 'basic'); run.move({...home, lng: home.lng + 1e-3}, 'basic'); run.frame(t);
  const before = run.view();
  run.wait(12); run.move(far, 'basic'); run.wait(4); run.frame(t, 0);
  const middle = approach(before, {...home, lng: home.lng + 1e-3}, 12).view;
  assert.ok(Math.abs(run.view().lng - approach(middle, far, 4).view.lng) < 1e-12);
});

test('끝없이 돌면 PULSE_MS 마다 한 번 끊어 moveend 를 낸다', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const run = setup();
  run.move(home, 'basic'); run.log.length = 0;
  for (let time = 0; time < PULSE_MS * 2.5; time += 16) { run.move({...home, bearing: -60 + time * .0016 + 1}, 'basic'); run.frame(t) }
  assert.equal(run.log.filter(line => line === 'end').length, 2);
  assert.equal(run.updating(), true);
});

test('모드는 다를 때만 켠다 · 켜지며 기울인 지도는 보낸 자리로 · 다른 것이 화면을 잡으면 자리는 그대로', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const run = setup();
  run.move(home, 'simcity'); run.move(home, 'simcity');
  assert.deepEqual(run.modes, ['simcity']);
  run.map.easeTo({pitch: 60}); run.setView({pitch: 60});   // 모드가 기울였다
  await Promise.resolve(); await Promise.resolve();
  for (let index = 0; index < 40; index++) run.frame(t);
  assert.deepEqual(run.view(), home);
  run.hold(true); run.move({...home, lng: 127}, 'coaster'); run.frame(t);
  assert.deepEqual([run.view(), run.modes], [home, ['simcity', 'coaster']]);
});

test('동작 줄이기: 쫓지 않고 바로 놓는다', () => {
  const run = setup({still: true});
  run.move(home, 'basic'); run.move({...home, zoom: 15}, 'basic'); run.move({...home, zoom: 15}, 'basic');
  assert.deepEqual([run.log, run.view().zoom], [['jump', 'jump'], 15]);
});

test('보낸 곳: 이 창을 끼운 소개 사이트 · 로컬만', () => {
  const parent = {}, self = {parent}, from = (origin, source = parent) => fromIntroSite({origin, source}, self);
  assert.deepEqual(['https://syung.novum-lab.com', 'http://localhost:8792', 'http://127.0.0.1:3000'].map(origin => from(origin)), [true, true, true]);
  assert.deepEqual(['https://evil.example', 'http://syung.novum-lab.com', 'https://syung.novum-lab.com.evil.example', 'http://localhost.evil.example', 'null', ''].map(origin => from(origin)), Array(6).fill(false));
  assert.equal(from('https://syung.novum-lab.com', {}), false);
  const top = {}; top.parent = top;
  assert.equal(fromIntroSite({origin: 'https://syung.novum-lab.com', source: top}, top), false);
});

// index.html 첫 스크립트(그리기 전 테마) — 모듈을 못 부르니 같은 셈을 따로 한다. 둘이 갈라지지 않게 같이 본다
const firstPaint = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8').match(/<script>\/\* theme before the first paint[\s\S]*?<\/script>/)[0].slice('<script>'.length, -'</script>'.length);
function paint({embedded, ancestor, referrer = '', saved, time}) {
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [time])) } }
  const root = {dataset: {}}, location = ancestor === undefined ? {} : {ancestorOrigins: [ancestor]};
  const window = {location, document: {referrer, documentElement: root}};
  window.parent = embedded ? {} : window;
  vm.runInNewContext(firstPaint, {window, location, document: window.document, URL, Date: Clock, Math, localStorage: {getItem: () => saved, setItem: () => assert.fail('저장값을 쓰면 안 된다')}});
  return {theme: root.dataset.theme, intro: inIntroSite(window)};
}

test('끼운 지도 판단: 부모 주소가 소개 사이트 · 로컬일 때만 저장된 테마 대신 서울 시각', () => {
  const night = '2026-12-24T14:00:00Z', day = '2026-12-24T03:00:00Z', intro = 'https://syung.novum-lab.com';
  assert.deepEqual(paint({embedded: true, ancestor: intro, saved: 'light', time: night}), {theme: 'dark', intro: true});
  assert.deepEqual(paint({embedded: true, referrer: `${intro}/en/`, saved: 'dark', time: day}), {theme: 'light', intro: true}, 'ancestorOrigins 가 없으면 referrer');
  assert.deepEqual(paint({embedded: true, ancestor: 'http://localhost:8097', saved: 'light', time: night}), {theme: 'dark', intro: true});
  for (const other of [{embedded: false, referrer: `${intro}/`}, {embedded: true, ancestor: 'https://evil.example'}, {embedded: true}, {embedded: true, referrer: 'https://syung.novum-lab.com.evil.example/'}])
    assert.deepEqual(paint({...other, saved: 'light', time: night}), {theme: 'light', intro: false}, JSON.stringify(other));
});
