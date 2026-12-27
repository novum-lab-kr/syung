// 지도 돌리기(web/ui/heading_up.mts) — 끄면 북쪽이 위로, 위치가 새로 와 카메라 이동이 끊겨도 끝까지 돌아간다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { afterTurn, createHeadingUp, HEADING_FRAME, TURN_MAX_WAIT_MS, TURN_QUIET_MS } from '../web/ui/heading_up.mts';
import { createHeadingClock } from '../web/lib/measure.mts';

// 시계로만 움직이는 지도: easeTo 는 duration 뒤에 닿고, cut() 은 그 사이 다른 이동(내 위치 따라가기)이 끊은 것
function fakeMap(timers) {
  let bearing = 0, ease = null, pitch = 45, maxPitch = 60;
  const listeners = {};
  const at = () => ease ? ease.from + (ease.to - ease.from) * Math.min(1, (timers.now() - ease.start) / ease.ms) : bearing;
  const settle = () => { if (ease && timers.now() - ease.start >= ease.ms) { bearing = ease.to; ease = null; } };
  return {
    getBearing: () => { settle(); return at(); }, getZoom: () => 17, isMoving: () => { settle(); return !!ease; },
    getPitch: () => pitch, getMaxPitch: () => maxPitch, setMaxPitch(value) { maxPitch = value; },
    project: () => ({x: 100, y: 100}), getContainer: () => ({clientWidth: 390, clientHeight: 844}),
    easeTo(options) { this.last = options; if (options.pitch !== undefined) pitch = Math.max(0, Math.min(maxPitch, options.pitch)); if (options.bearing === undefined) return; const from = at(); if (!options.duration) { bearing = options.bearing; ease = null; return; } ease = {from, to: options.bearing, start: timers.now(), ms: options.duration}; },
    on(type, listener) { listeners[type] = listener; },
    cut() { bearing = at(); ease = null; }, drag() { listeners.dragstart({originalEvent: {}}); }, touch(type, fingers) { listeners[type]({originalEvent: {targetTouches: {length: fingers}}}); }, tiltByHand() { listeners.pitchstart({originalEvent: {}}); },
  };
}
function setup(t) {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const map = fakeMap({now: () => Date.now()}), seen = [], pass = ms => { for (let spent = 0; spent < ms; spent += 10) t.mock.timers.tick(10); };
  const up = createHeadingUp({map, here: () => [127, 37.5], paused: () => false, changed: on => seen.push(on)});
  up.push(90); up.set(true); pass(1000);
  assert.equal(map.getBearing(), 90);
  return {map, up, seen, pass};
}

test('끄면 북쪽이 위로 — 돌아가는 사이 위치가 새로 와 끊겨도 다시 돌아간다', t => {
  const {map, up, seen, pass} = setup(t);
  up.set(false, {north: true}); pass(100); map.cut(); pass(2000);
  assert.equal(map.getBearing(), 0);
  assert.deepEqual(seen, [true, false]);
});

test('돌아가는 사이 손으로 끌면 그 자리에 둔다 · 다시 켜면 켜진 쪽이 이긴다', t => {
  const {map, up, pass} = setup(t);
  up.set(false, {north: true}); pass(100); map.cut(); map.drag(); const left = map.getBearing(); pass(2000);
  assert.ok(left > 1);
  assert.equal(map.getBearing(), left);
  up.set(true); pass(50); up.set(false, {north: true}); pass(50); up.set(true); pass(2000);
  assert.equal(map.getBearing(), 90);
});

test('손가락이 닿아 있는 동안 지도를 돌리지 않는다(easeTo 가 손 제스처를 지운다) · 밀지 않고 떼면 이어 돌고, 밀면 꺼진다', t => {
  const {map, up, seen, pass} = setup(t), ease = map.easeTo; let eases = 0;
  map.easeTo = function (options) { eases++; ease.call(this, options); };
  up.push(150); pass(50); assert.ok(eases > 0);
  map.touch('touchstart', 1); eases = 0; up.push(200); pass(500); assert.equal(eases, 0);
  map.touch('touchend', 0); pass(3000); assert.ok(Math.abs(map.getBearing() - 200) <= 3); assert.deepEqual(seen, [true]);
  map.touch('touchstart', 1); up.push(260); map.drag(); map.touch('touchend', 0); const left = map.getBearing(); pass(2000);
  assert.equal(map.getBearing(), left); assert.deepEqual(seen, [true, false]);
  up.set(true); pass(1000); map.touch('touchstart', 2); map.touch('touchend', 1); eases = 0; up.push(300); pass(300); assert.equal(eases, 0);   // 한 손가락이 남았다
  map.touch('touchcancel', 0); pass(300); assert.ok(eases > 0);
});

test('기울기: 켜진 동안 지도 기울기가 폰 기울기를 따라간다 · 상한에서 멈춘다 · 떨림엔 쉰다 · 손으로 기울이면 꺼진다', t => {
  const {map, up, seen, pass} = setup(t);
  assert.equal(map.getPitch(), 45);   // 기울기를 모르면(옛 앱) 그대로
  up.push(90, 10); pass(30);
  assert.ok(map.last.pitch !== undefined && map.last.bearing === undefined); assert.deepEqual(map.last.around, [127, 37.5]);   // 기울기만 바뀌어도 내 위치를 기준으로
  pass(2000);
  assert.equal(map.getPitch(), 10);   // 평평에 가깝게 — 위에서 내려다봄
  up.push(90, 85); pass(2000);
  assert.equal(map.getPitch(), 60);   // 세우면 지도 상한까지
  up.push(90, 30); pass(2000); const rest = map.getPitch();
  let eases = 0; const ease = map.easeTo; map.easeTo = options => { eases++; ease(options); };
  for (const shake of [31, 30.5, 33.5, 30]) { up.push(90, shake); pass(100); }
  assert.equal(map.getPitch(), rest); assert.equal(eases, 0);   // ±2° 안 떨림엔 다시 그리지 않는다
  map.easeTo = ease;
  map.setMaxPitch(0); up.push(90, 60); pass(2000); assert.equal(map.getPitch(), 0);   // 평면 보기
  map.setMaxPitch(60); map.tiltByHand();
  assert.deepEqual(seen, [true, false]);
  up.push(90, 10); pass(2000); assert.equal(map.getPitch(), 0);   // 꺼지면 따라가지 않는다
});

test('기울기: 꺼진 동안엔 따라가지 않고 · 켤 때 폰 기울기로 맞춘다', t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const map = fakeMap({now: () => Date.now()}), pass = ms => { for (let spent = 0; spent < ms; spent += 10) t.mock.timers.tick(10); };
  const up = createHeadingUp({map, here: () => [127, 37.5], paused: () => false, changed() {}});
  up.push(90, 0); pass(1000); assert.equal(map.getPitch(), 45);
  up.set(true); pass(1000); assert.equal(map.getPitch(), 0);
});

// 본체의 폰 방향 구간만 잘라 앱 지도 모드로 돌린다(위치 · 정보 화면 · 다리 명령이 이어지는 자리)
function body(t) {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const main = stripTypeScriptTypes(fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8'));
  const cut = (head, tail) => { const from = main.indexOf(head), to = main.indexOf(tail, from); assert.ok(from >= 0 && to > from, head); return main.slice(from, to); };
  const faces = [], seen = [], holds = [], listeners = {}, map = Object.assign(Object.create({triggerRepaint() {}}), fakeMap({now: () => Date.now()}));   // 본체는 막은 triggerRepaint 를 지워 원형의 것으로 되돌린다
  const geolocate = {_watchState: 'ACTIVE_LOCK', _updateCamera() { seen.push('fit'); }, on: (type, listener) => { listeners[type] = listener; }};
  map.isZooming = () => false; map.on = (type, listener) => { listeners[type] = listener; };
  // 가게 이름표 층(17단계 — 돌리기가 켜진 동안 숨긴다): 라이브러리 층처럼 minzoom 은 값 · serialize 는 원형에 둔다
  const layers = {}, Layer = {serialize() { return {minzoom: this.minzoom}; }};
  for (const [id, minzoom] of [['bm-label-shop-kr', 16], ['bm-label-shop', 16], ['bm-label-poi', 15], ['bm-label-bld', 17]]) layers[id] = Object.assign(Object.create(Layer), {minzoom});
  map.getLayer = id => layers[id];
  const page = {hidden: false, addEventListener: (type, listener) => { listeners[type] = listener; }};
  const deps = {createHeadingUp, createHeadingClock,   // 측정 상자(10단계)의 방향 도착 시계 — 이 구간에서 만든다
    createCompass: () => assert.fail('앱은 센서를 안 듣는다'), headingYaw: heading => heading, isFaint: () => false, map, geolocate, document: page,
    me: {face: yaw => faces.push(yaw), fix() {}, has: () => true, shown: () => null, walking: false}, appMapMode: () => true, appBridge: {headingUp: on => seen.push(on)}, drawHeadingButton() {}, trainFrameSoon() {}, trainFrameNow() {}, followQuiet: () => false,
    rider: {ride: null}, rideAlong: {riding: false}, ANDROID: false, COAST: false, TURN_PX: 0, BUILDING_NAME_LAYER: 'bm-label-bld', unlocked: () => seen.push('unlock'), cameraFrame: [], frameMs: () => 33,
    shopList: {hold: on => holds.push(on)}};   // 가게 거르기 붙잡기(18단계 — 숨긴 동안 다시 세지 않는다)
  const made = new Function(...Object.keys(deps), `let lastFix=null,autoLocating=false,meHidden=false,rideInfoOn=false,headingQuiet=false;const unlockLocation=unlocked;
    ${cut('const locating=', '// 지도 돌리기 단추:')}
    ${cut('function rideInfoScreen(', 'function gpsLowPower(')}
    ${cut("geolocate.on('geolocate',e=>{", "let selected=")}
    return {headingUp,rideInfoScreen,actions:{${cut('heading:(reading', 'centerPin:')}},journey:{${main.match(/createJourneyMap\(\{map,[^\n]*?(unlockLocation[^\n]*)/)[1]}
    }}`)(...Object.values(deps));
  return {...made, map, layers, page, geolocate, listeners, faces, seen, holds, locate: () => listeners.geolocate({coords: {longitude: 127, latitude: 37.5}})};
}

test('앱이 방향을 첫 위치보다 먼저 보내도 위치가 오면 쓴다 · 정보 화면 · 숨긴 화면에서 돌아와도 다시 쓴다', t => {
  const run = body(t), last = () => run.faces.at(-1);
  run.actions.heading({heading: 90, accuracy: 5});
  assert.equal(last(), null);   // 아직 위치를 모른다
  run.locate(); assert.equal(last(), 90);
  run.rideInfoScreen(true); run.actions.heading({heading: 120, accuracy: 5}); assert.equal(last(), null);
  run.rideInfoScreen(false); assert.equal(last(), 120);
  run.page.hidden = true; run.listeners.visibilitychange(); run.actions.heading({heading: 200, accuracy: 5}); assert.equal(last(), null);
  run.page.hidden = false; run.listeners.visibilitychange(); assert.equal(last(), 200);
  run.actions.heading(null); run.locate(); assert.equal(last(), null);   // 앱이 모른다고 하면 옛 값을 되살리지 않는다
});

test('경로 전체를 보일 때는 지도 돌리기를 끄고 내 위치 따라가기를 푼다 · 따라가기가 이미 풀렸어도 끈다', t => {
  const run = body(t);
  run.locate(); run.actions.heading({heading: 90, accuracy: 5}); run.actions.headingUp(true);
  assert.equal(run.headingUp.on, true);
  run.geolocate._watchState = 'BACKGROUND'; run.journey.unlockLocation();
  assert.equal(run.headingUp.on, false);
  assert.deepEqual(run.seen, [true, false, 'unlock']);
});

test('위치가 꺼져 돌리기가 꺼지면 지도를 북쪽이 위로 되돌린다(단추도 사라져 사람이 못 되돌린다)', t => {
  const run = body(t), pass = ms => { for (let spent = 0; spent < ms; spent += 10) t.mock.timers.tick(10); };
  run.locate(); run.actions.heading({heading: 90, accuracy: 5}); run.actions.headingUp(true); pass(1000);
  assert.equal(run.map.getBearing(), 90);
  run.geolocate._watchState = 'OFF'; run.actions.heading(null); pass(1000);
  assert.equal(run.headingUp.on, false);
  assert.equal(run.map.getBearing(), 0);
});

test('내 위치 따라가기: 라이브러리가 지도를 맞추는 것은 따라가기를 시작할 때만 — 그 뒤 위치는 슝과 같이 미끄러진다', t => {
  const run = body(t), fits = () => run.seen.filter(item => item === 'fit').length;
  run.geolocate._updateCamera({}); run.geolocate._updateCamera({}); assert.equal(fits(), 1);
  run.listeners.movestart({}); run.geolocate._updateCamera({}); assert.equal(fits(), 2);   // 손으로 옮겨 풀렸다 다시 잡힘
  run.listeners.movestart({geolocateSource: true}); run.geolocate._updateCamera({}); assert.equal(fits(), 2);   // 우리가 옮긴 것은 풀지 않는다
  run.listeners.trackuserlocationstart(); run.geolocate._updateCamera({}); assert.equal(fits(), 3);   // 단추로 다시 켬
});

// 2026-12-20 9단계(안드로이드 「회전할 때 끊김」): 프레임 부탁은 카메라를 옮긴 뒤에 · 첫 거르기는 값이 오는 간격에 맞춘다
function frameRig(pushes, pace = true) {
  let bearing = 0, clock = 0; const order = [], queue = [];
  const map = {getBearing: () => bearing, getPitch: () => 0, getMaxPitch: () => 60, getZoom: () => 17, isMoving: () => false,
    project: () => ({x: 100, y: 100}), getContainer: () => ({clientWidth: 390, clientHeight: 844}),
    easeTo(options) { order.push('ease'); if (options.bearing !== undefined) bearing = options.bearing; }, on() {}};
  const up = createHeadingUp({map, here: () => [127, 37.5], paused: () => false, changed() {}, now: () => clock, pace,
    frame: run => { order.push('frame'); queue.push(run); }});
  up.push(0); up.set(true);
  for (const [at, value] of pushes) { clock = at; up.push(value); }
  order.length = 0; bearing = 0;
  queue.splice(0).forEach(run => run(clock)); queue.splice(0).forEach(run => run(clock + 1000 / 60));
  return {order, bearing};
}

test('돌 때 다음 프레임은 easeTo 뒤에 부탁한다(지도 그리기 부탁이 먼저 — 거꾸로면 지도가 한 프레임씩 건너뛰었다)', () => {
  const {order} = frameRig([[33, 30]]);
  assert.deepEqual(order.slice(0, 2), ['ease', 'frame']);
});

test('안드로이드(pace): 방향 값이 띄엄띄엄(150ms) 오면 첫 프레임을 덜 돈다 · 고르게(33ms) 오면 그대로', () => {
  const even = frameRig([[33, 1], [66, 2], [99, 3], [132, 30]]).bearing;
  const sparse = frameRig([[150, 1], [300, 2], [450, 3], [600, 30]]).bearing;
  const first = frameRig([[33, 30]]).bearing;   // 간격을 모를 때(값 하나)
  assert.ok(Math.abs(even - first) < 1e-9, `고르게 ${even} · 처음 ${first}`);
  assert.ok(sparse > 0 && sparse < even, `띄엄띄엄 ${sparse} < 고르게 ${even}`);
});

test('아이폰(pace 없음): 값 간격과 무관하게 9단계 전 거르기 그대로(1° 넘을 때만 와 띄엄띄엄이어도 늦추지 않는다)', () => {
  const first = frameRig([[33, 30]], false).bearing;
  const sparse = frameRig([[150, 1], [300, 2], [450, 3], [600, 30]], false).bearing;
  assert.ok(Math.abs(sparse - first) < 1e-9, `띄엄띄엄 ${sparse} · 처음 ${first}`);
});

test('안드로이드(pace): 잠깐 멈췄다(GAP_MAX 넘게 빔) 다시 돌면 옛 간격을 버린다 — 멈추기 전 띄엄띄엄이었어도 더 늦지 않게', () => {
  const first = frameRig([[33, 30]]).bearing;
  const resumed = frameRig([[150, 1], [300, 2], [450, 3], [1450, 30]]).bearing;   // 1초 쉼 뒤 돌기 시작
  assert.ok(Math.abs(resumed - first) < 1e-9, `다시 돎 ${resumed} · 처음 ${first}`);
});

// 걸으며 도는 흉내: 0.5초 동안 90°/s 로 값이 고르게(33ms) 오다가 lullMs 동안 끊긴다 — 지도를 60 fps 로 돌리며 프레임마다 방위를 적는다
function turnRun({coast, pace = true, lullMs = 300}) {
  let bearing = 0, clock = 0; const queue = [], seen = [];
  const map = {getBearing: () => bearing, getPitch: () => 0, getMaxPitch: () => 60, getZoom: () => 17, isMoving: () => false,
    project: () => ({x: 100, y: 100}), getContainer: () => ({clientWidth: 390, clientHeight: 844}),
    easeTo(options) { if (options.bearing !== undefined) bearing = options.bearing; }, on() {}};
  const up = createHeadingUp({map, here: () => [127, 37.5], paused: () => false, changed() {}, now: () => clock, pace, coast,
    frame: run => queue.push(run)});
  up.push(0); up.set(true);
  const last = 500, end = last + lullMs;
  let sent = 0;
  for (let time = 0; time <= end; time += 1000 / 60) {
    clock = time;
    while (sent + 33 <= Math.min(time, last)) { sent += 33; up.push(sent * 0.09); }
    queue.splice(0).forEach(run => run(time));
    seen.push([time, bearing]);
  }
  return {seen, top: sent * 0.09, at: when => seen.findLast(([time]) => time <= when)[1]};
}

test('안드로이드(coast): 값이 끊겨도 돌던 빠르기로 조금 더 돈다 — 끊긴 직후 지도가 coast 없을 때보다 덜 늦는다', () => {
  const on = turnRun({coast: true}), off = turnRun({coast: false});
  const lagOn = on.top - on.at(600), lagOff = off.top - off.at(600);   // 마지막 값 뒤 100ms
  assert.ok(lagOn < lagOff - 1, `coast ${lagOn.toFixed(2)}° · 없음 ${lagOff.toFixed(2)}°`);
});

test('안드로이드(coast): 마지막 값(갈 방위)을 넘지 않고 · 되돌아오지 않는다', () => {
  for (const lullMs of [100, 300, 800]) {
    const {seen, top} = turnRun({coast: true, lullMs});
    seen.forEach(([time, bearing], index) => {
      assert.ok(bearing <= top + 1e-9, `${lullMs}ms 쉼 · ${time.toFixed(0)}ms 에 ${bearing} > 마지막 값 ${top}`);
      if (index) assert.ok(bearing >= seen[index - 1][1] - 1e-9, `${lullMs}ms 쉼 · ${time.toFixed(0)}ms 에 되돌아옴`);
    });
  }
});

test('아이폰(coast · pace 없음): 9단계 전 그대로 — 같은 값에 같은 방위', () => {
  const plain = turnRun({coast: false, pace: false}).seen, again = turnRun({coast: false, pace: false}).seen;
  assert.deepEqual(plain, again);
  const coasted = turnRun({coast: true, pace: false}).seen;
  assert.notDeepEqual(plain, coasted);   // coast 는 켤 때만 다르다(시험이 실제로 차이를 보는지)
});

test('돌리기가 켜진 동안 가게 · 큰 곳 이름표를 숨기고(아이폰 · 안드로이드) 끄면 되돌린다 · 건물 이름은 그대로', t => {
  const run = body(t), minzooms = () => Object.fromEntries(Object.entries(run.layers).map(([id, layer]) => [id, layer.minzoom]));
  run.locate(); run.actions.heading({heading: 90, accuracy: 5});
  run.headingUp.set(true);
  assert.deepEqual(minzooms(), {'bm-label-shop-kr': 24, 'bm-label-shop': 24, 'bm-label-poi': 24, 'bm-label-bld': 17});
  assert.equal(run.layers['bm-label-shop'].serialize().minzoom, 16);   // 스타일 저장 · 비교엔 진짜 값
  run.headingUp.set(false);
  assert.deepEqual(minzooms(), {'bm-label-shop-kr': 16, 'bm-label-shop': 16, 'bm-label-poi': 15, 'bm-label-bld': 17});
  assert.deepEqual(run.holds, [true, false]);   // 숨긴 동안 가게 거르기를 붙잡고 되돌릴 때 놓는다(한 번씩)
  assert.ok(!Object.hasOwn(run.layers['bm-label-shop'], 'serialize'));
});

// 18단계: 돌리기 · 따라가기의 프레임 이동은 moveend 를 프레임마다 낸다 — 그 걸이(건물 이름 · 가게 거르기 · 버스)는 멈춘 뒤 한 번만
test('돌리기 프레임 이동에는 HEADING_FRAME 표지를 싣고 · 켤 때 · 북쪽으로 돌릴 때는 안 싣는다', () => {
  const runs = [], data = [];
  let bearing = 0;
  const map = {getBearing: () => bearing, getZoom: () => 17, isMoving: () => false, getPitch: () => 0, getMaxPitch: () => 60,
    project: () => ({x: 100, y: 100}), getContainer: () => ({clientWidth: 390, clientHeight: 844}),
    easeTo(options, extra) { data.push(extra); if (options.bearing !== undefined && !options.duration) bearing = options.bearing; }, on() {}};
  const turn = createHeadingUp({map, here: () => [127, 37.5], paused: () => false, changed() {}, frame: run => runs.push(run)});
  turn.push(90); turn.set(true);
  assert.equal(data.at(-1)[HEADING_FRAME], undefined); assert.equal(data.at(-1).geolocateSource, true);   // 켤 때의 0.3초 이동은 보통 이동
  runs.shift()(16);
  assert.equal(data.at(-1)[HEADING_FRAME], true); assert.equal(data.at(-1).geolocateSource, true);   // 내 위치 따라가기는 그대로 안 풀린다
});

test('afterTurn: 표지 없는 moveend 는 바로 · 표지 붙은 moveend 는 조용해진 뒤 한 번 · 계속 와도 TURN_MAX_WAIT_MS 마다 한 번 · 기다리는 중 부름은 합친다', t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  let clock = 0, runs = 0;
  const listen = afterTurn(() => runs++, () => clock);
  const frame = {[HEADING_FRAME]: true};
  listen({}); assert.equal(runs, 1);   // 손 · 다른 이동
  for (let ms = 0; ms < 1000; ms += 16) { clock += 16; t.mock.timers.tick(16); listen(frame); }
  assert.equal(runs, 1);   // 도는 1초 동안 한 번도 안 돈다
  clock += TURN_QUIET_MS; t.mock.timers.tick(TURN_QUIET_MS); assert.equal(runs, 2);   // 멈추면 한 번
  t.mock.timers.tick(5000); assert.equal(runs, 2);
  const start = clock;
  while (clock - start < TURN_MAX_WAIT_MS * 2 + 50) { clock += 16; t.mock.timers.tick(16); listen(frame); }
  assert.equal(runs, 4);   // 4초 넘게 쉬지 않고 돌아도 2초마다 한 번
  assert.equal(listen.waiting(), true);
  listen({}); assert.equal(runs, 4);   // 기다리는 중 온 표지 없는 부름(도는 중 새로 온 타일)은 그 기다림에 합친다
  clock += TURN_QUIET_MS; t.mock.timers.tick(TURN_QUIET_MS); assert.equal(runs, 5); assert.equal(listen.waiting(), false);
  listen({}); assert.equal(runs, 6); t.mock.timers.tick(TURN_QUIET_MS); assert.equal(runs, 6);   // 쉬는 동안의 부름은 바로 한 번
});
