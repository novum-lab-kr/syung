// 타고 가기(web/ui/ride_along.mts) × 기록기(devLog — 2026-11-11 계획서 D2 · D3 · 2026-11-26 C안):
// 기록기가 있으면(로그인과 상관없이) 「이 길로 출발」 ~ 도착 · ✕ 동안 시작 · 판정 · 끝을 남기고, 개발자 회원이면 카드에 [탔음] [안 탔음](view.dev)도 둔다. 기록기가 없으면 지금 그대로
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.document = {addEventListener() {}, hidden: false, createElement: () => ({className: '', querySelector: () => null}), body: {append() {}, classList: {toggle() {}, remove() {}}}};
globalThis.innerHeight = 844;
const {createRideAlong} = await import('../web/ui/ride_along.mts');

const at = minutes => { const time = new Date(Date.now() + minutes * 60000); return `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`; };

// 가짜 기록기: 부른 차례만 적는다(판정은 진짜처럼 바뀔 때만)
function fakeLog(developer = true) {
  const calls = [];
  let recording = false, answered = null, last = '';
  return {
    calls,
    begin(info) { calls.push(['begin', info.mode]); recording = true; answered = null; last = ''; },
    gps(coords) { calls.push(['gps', coords.accuracy]); },
    judge(state) { if (recording && state !== last) { last = state; calls.push(['judge', state]); } },
    answer(value) { calls.push(['answer', value]); answered = value; },
    resume(info) { calls.push(['resume', info.mode]); recording = true; },
    end(note) { calls.push(['end', note]); recording = false; },
    async flush() {}, close() {}, setDeveloper(on) { developer = on; },
    get developer() { return developer; }, get recording() { return recording; }, get answered() { return answered; },
  };
}

function ride(context, log, watch = 'ACTIVE') {
  const views = [];
  let actions = null, onFix = null;
  const rideAlong = createRideAlong({
    map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
    geolocate: {_watchState: watch, trigger() {}, on: (_type, listener) => { onFix = listener; }},
    planner: {plans: []}, trainPose: () => ({dist: 0}), trainLngLat: () => ({lng: 0, lat: 0}), arrivalRank: () => 0, byId: new Map(), animFrame: [],
    drawRideCard: (_host, view, given) => { views.push(view); actions = given; }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
    otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
    bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
    ...(log === undefined ? {} : {devLog: () => log}),
  });
  context.after(() => rideAlong.stop());
  return {rideAlong, views, actions: () => actions, fix: coords => onFix({coords})};
}

// 버스를 기다리는 구간(첫 단계가 기다리기 — 정류장 바로 앞에서 출발)
const BUS_LEG = {type: 'bus', route: '2114', from: '먹골파출소.신안아파트입구', to: '봉화산역', departs: at(5), arrives: at(15), toward: '중랑공영차고지', stops: 5, wait: 60, path: [[127.0812, 37.6143], [127.0928, 37.6165]]};

test('개발자: 출발에서 기록을 시작하고 첫 판정 · 위치(흐린 것도) · 정답 · ✕ 를 남긴다', context => {
  const log = fakeLog();
  const {rideAlong, views, actions, fix} = ride(context, log);
  rideAlong.start({arrives: at(15), legs: [BUS_LEG]}, '봉화산역');
  assert.deepEqual(log.calls.slice(0, 2), [['begin', 'bus'], ['judge', 'wait@0']]);
  assert.deepEqual(views.at(-1).dev, {answered: null}, '기다리기 카드에 [탔음] [안 탔음]');
  fix({longitude: 126.97, latitude: 37.56, accuracy: 900});   // 타고 가기는 버리는 흐린 위치도 기록에는 남긴다
  actions().answer('not_rode');
  assert.deepEqual(views.at(-1).dev, {answered: 'not_rode'});
  actions().close();
  assert.deepEqual(log.calls.slice(2), [['gps', 900], ['answer', 'not_rode'], ['end', '그만둠']]);
  assert.equal(views.at(-1), null);
});

test('개발자: 정류장까지 걷는 동안은 [탔음] [안 탔음] 이 없다(기록은 그대로)', context => {
  const log = fakeLog();
  const {rideAlong, views, actions} = ride(context, log);
  rideAlong.start({arrives: at(15), legs: [{type: 'walk', metres: 212, minutes: 3, label: '먹골파출소.신안아파트입구 정류장까지'}, BUS_LEG]}, '봉화산역');
  assert.deepEqual(log.calls.slice(0, 2), [['begin', 'bus'], ['judge', 'walk@0']]);
  assert.equal('dev' in views.at(-1), false, '걷기 카드에는 단추 없음');
  actions().close();
  assert.deepEqual(log.calls.at(-1), ['end', '그만둠']);
});

test('개발자: 도착하면 done 판정 → 끝 · 도착 카드에는 버튼이 없고 ✕ 에서 다시 끝내지 않는다', context => {
  context.mock.timers.enable({apis: ['setInterval']});
  const log = fakeLog();
  // 위치 받기 꺼짐(「위치가 없다」 — 켜진 채 첫 위치를 기다리면 시각으로 끝내지 않는다 · 2026-12-13 결정 ①)
  const {rideAlong, views, actions} = ride(context, log, 'OFF');
  rideAlong.start({arrives: at(-1), legs: [{type: 'walk', metres: 200, minutes: 3}]}, '시청역');
  context.mock.timers.tick(1000);
  assert.equal(views.at(-1).title, '슝 도착!');
  assert.equal(views.at(-1).dev, undefined);
  actions().close();
  assert.deepEqual(log.calls, [['begin', 'subway'], ['judge', 'walk@0'], ['judge', 'done'], ['end', '도착']]);
});

test('개발자 아님 · 로그인 안 함: 출발 ~ ✕ 를 그대로 남기지만 카드에 [탔음] [안 탔음] 은 없다', context => {
  const log = fakeLog(false);
  const {rideAlong, views, actions} = ride(context, log);
  rideAlong.start({arrives: at(10), legs: [{type: 'walk', metres: 600, minutes: 8}]}, '시청역');
  assert.equal('dev' in views.at(-1), false);
  actions().close();
  assert.deepEqual(log.calls, [['begin', 'subway'], ['judge', 'walk@0'], ['end', '그만둠']]);
});

test('기록기 없음(앱 지도 모드 · 받기 전): 카드는 지금 그대로', context => {
  for (const log of [undefined, null]) {
    const {rideAlong, views} = ride(context, log);
    rideAlong.start({arrives: at(10), legs: [{type: 'walk', metres: 600, minutes: 8}]}, '시청역');
    assert.equal('dev' in views.at(-1), false);
    rideAlong.stop();
  }
});

// ---- 이어 가기(새로고침 · 앱 웹뷰 다시 뜸 — 2026-12-29): 진짜 기록기로, 같은 저장소 · 가짜 서버를 두고 지도를 다시 띄운다
const {createRideLog, RIDE_LOG_KEY} = await import('../web/user/dev_ride_log.mts');
const WALK = {type: 'walk', metres: 600, minutes: 8, path: [[127.08, 37.61], [127.09, 37.61]]};

function phone() {
  const store = new Map(), server = [];
  let clock = Date.now(), saved = null;
  // 지도 한 번 뜸: 기록기는 지도가 다 뜬 뒤에야 생긴다(본체 startRideLog · appRideLogDeveloper) — ready(개발자인가)로 흉내 낸다
  function open(context, {watch = 'ACTIVE', reply = 200} = {}) {
    let log = null, onFix = null, actions = null, closed = false;
    const rideAlong = createRideAlong({
      map: {getZoom: () => 16, isMoving: () => false, project: () => ({x: 0, y: 0}), getContainer: () => ({clientWidth: 390, clientHeight: 844}), easeTo() {}, jumpTo() {}, on() {}},
      geolocate: {_watchState: watch, trigger() {}, on: (_type, listener) => { onFix = listener; }},
      planner: {plans: []}, trainPose: () => ({dist: 0}), trainLngLat: () => ({lng: 0, lat: 0}), arrivalRank: () => 0, byId: new Map(), animFrame: [],
      drawRideCard: (_host, _view, given) => { actions = given; }, look: () => 'sprout', walked() {}, ended() {}, detour() {},
      otherFollow: {active: () => false, stop() {}}, reroute: async () => null, exitsOf: () => [], busStopAt: () => null,
      bus: {board: () => null, arrivals: async () => null, approach: () => null, atStop: () => null, ride() {}, watch() {}},
      devLog: () => log, remember: progress => { if (!closed) saved = progress && structuredClone(progress); },
    });
    const close = () => { if (closed) return; closed = true; log?.close(); log = null; rideAlong.stop(); };   // 새로고침: 저장소만 남는다
    context.after(close);
    return {
      rideAlong, close, actions: () => actions, get log() { return log; },
      ready(developer = true) {
        log = createRideLog({
          storage: {getItem: key => store.get(key) ?? null, setItem: (key, value) => { store.set(key, value); }, removeItem: key => { store.delete(key); }},
          send: async (_url, init) => { if (reply === 200) server.push(...JSON.parse(init.body).events); return {status: reply}; },
          now: () => clock, every: () => () => {}, online: () => true, askMotion: null, listenMotion: null,
        });
        log.setDeveloper(developer);
        rideAlong.logReady?.();
      },
      fix: (longitude, latitude) => { clock += 6000; onFix({coords: {longitude, latitude, accuracy: 10}}); },
    };
  }
  return {open, server, store, get saved() { return saved; }};
}

test('이어 가기: 새로고침 뒤에 기록기가 늦게 생겨도 같은 탑승으로 이어서 끝까지 서버에 남는다', async context => {
  const box = phone(), first = box.open(context);
  first.ready();
  first.rideAlong.start({arrives: at(15), legs: [WALK]}, '봉화산역', '먹골역');
  first.fix(127.0801, 37.61);
  const saved = box.saved;
  first.close();
  const again = box.open(context);
  again.rideAlong.resume(saved);
  again.ready();   // 지도가 다 뜬 뒤
  again.fix(127.0802, 37.61); again.fix(127.0803, 37.61);
  again.actions().close();
  await new Promise(done => setTimeout(done, 0)); await again.log.flush();
  assert.deepEqual(box.server.map(event => event.kind), ['start', 'judge', 'gps', 'mark', 'judge', 'gps', 'gps', 'end'], '앞 기록 뒤로 이어진다 · 한 번씩만');
  assert.equal(box.server[3].note, '이어 가기');
  assert.equal(box.server[3].dest, '봉화산역');
  assert.equal(new Set(box.server.map(event => event.ride)).size, 1, '탑승 하나로 묶인다');
});

test('이어 가기: 기록기가 생기기 전에 이미 도착했어도 도착 · 끝을 한 번 남긴다', async context => {
  const box = phone(), first = box.open(context);
  first.ready();
  first.rideAlong.start({arrives: at(15), legs: [WALK]}, '봉화산역');
  const saved = {...box.saved, plan: {...box.saved.plan, arrives: at(-1)}, startedMs: Date.now() - 20 * 60000};
  first.close();
  await new Promise(done => setTimeout(done, 0));
  const again = box.open(context, {watch: 'OFF'});
  again.rideAlong.resume(saved);
  again.rideAlong.arrive();
  again.ready();
  again.rideAlong.logReady?.();   // 다시 알려도 또 남기지 않는다
  await new Promise(done => setTimeout(done, 0)); await again.log.flush();
  const tail = box.server.filter(event => event.ride === `map-${saved.startedMs}`);
  assert.deepEqual(tail.map(event => event.kind + (event.state ? `:${event.state}` : '')), ['mark', 'judge:done', 'end']);
  assert.equal(tail.at(-1).note, '도착');
});

test('이어 가기: 개발자가 아니면 쌓지도 보내지도 않는다', async context => {
  const box = phone(), first = box.open(context);
  first.rideAlong.start({arrives: at(15), legs: [WALK]}, '봉화산역');
  const saved = box.saved;
  first.close();
  const again = box.open(context);
  again.rideAlong.resume(saved);
  again.ready(false);
  again.fix(127.0802, 37.61);
  again.actions().close();
  await new Promise(done => setTimeout(done, 0));
  assert.deepEqual(box.server, []);
  assert.equal(box.store.get(RIDE_LOG_KEY), undefined);
});
