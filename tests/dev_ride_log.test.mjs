// 타고 가기 기록기(web/user/dev_ride_log.mts) — 개발자 회원만 기기에 쌓고 15초마다 POST /api/me/rides(기기 id 없음 · 2026-12-01) · 센서 0.1초 칸 ·
// 보낸 결과에 따라 빼기 / 다시 / 멈추기(2026-11-11 계획서 — 서버 계약 server/routes/members.py · services/debug.py clean_event · DEVICE)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as rideLog from '../web/user/dev_ride_log.mts';
import {createRideLog, batchSize, dropAfter, motionChunks, closeCell, bridgeSender, LEGACY_DEVICE_KEY, RIDE_LOG_KEY, FLUSH_MS, MOTION_MS, APP_REPLY_MS} from '../web/user/dev_ride_log.mts';

const KINDS = new Set(['start', 'gps', 'arrive', 'depart', 'end', 'mark', 'motion', 'judge', 'answer']);   // 서버 MAP_KINDS
const SUBWAY = {mode: 'subway', line: '2호선', train: '2234', station: '시청'};

// 가짜 브라우저: 저장소 · 보내기(답 차례를 고를 수 있다) · 시계 · 되풀이 · 센서
function rig({stored = null, replies = [], ask = null, legacyId = null} = {}) {
  const store = new Map([...(stored ? [[RIDE_LOG_KEY, stored]] : []), ...(legacyId ? [[LEGACY_DEVICE_KEY, legacyId]] : [])]), sent = [], timers = new Set(), asked = [];
  let clock = Date.UTC(2026, 10, 11, 1, 0, 0), motionOn = null;
  const deps = {
    storage: {getItem: key => store.get(key) ?? null, setItem: (key, value) => { store.set(key, value); }, removeItem: key => { store.delete(key); }},
    send: async (url, init) => { const body = JSON.parse(init.body); sent.push({url, init, body, events: body.events}); const status = replies.length ? replies.shift() : 200; if (status === 'throw') throw new Error('offline'); return {status}; },
    now: () => clock,
    every: (run, ms) => { const timer = {run, ms}; timers.add(timer); return () => timers.delete(timer); },
    online: () => true,
    askMotion: ask && (() => { asked.push(clock); return ask(); }),
    listenMotion: on => { motionOn = on; return () => { motionOn = null; }; },
    forbidden: () => { deps.gone = (deps.gone ?? 0) + 1; },
  };
  const fire = ms => { for (const timer of [...timers]) if (timer.ms === ms) timer.run(); };
  const settle = () => new Promise(done => setTimeout(done, 0));
  return {deps, store, sent, timers, asked, fire, settle, advance: ms => { clock += ms; }, motion: event => motionOn?.(event), get motionOn() { return !!motionOn; }, saved: () => JSON.parse(store.get(RIDE_LOG_KEY) ?? '[]')};
}

// 서버 clean_event 가 받는 모양인지(필수 칸 · 길이 · 범위)
function serverShape(event) {
  assert.ok(KINDS.has(event.kind), event.kind);
  assert.ok(['subway', 'bus'].includes(event.mode));
  assert.ok(typeof event.ride === 'string' && event.ride.length <= 40);
  assert.ok(event.t >= 1.6e12 && event.t <= 4.1e12);
  if (event.kind === 'motion') { assert.ok(event.m.length >= 1 && event.m.length <= 1500); assert.equal(event.m.length % 10, 0); }
  if (event.kind === 'judge') assert.ok(typeof event.state === 'string' && event.state.length >= 1 && event.state.length <= 40);
  if (event.kind === 'answer') assert.ok(['rode', 'not_rode'].includes(event.answer));
}

test('개발자 회원: 출발 누름 안에서 센서 권한을 바로 묻고, 시작 · 판정 · 정답 · 끝을 기기에 쌓아 서버 모양으로 보낸다', async () => {
  const box = rig({ask: async () => 'granted'});
  const log = createRideLog(box.deps);
  log.setDeveloper(true);
  assert.equal(box.timers.size, 0, '쌓인 것이 없으면 보내기 타이머도 없다');
  log.begin(SUBWAY);
  assert.equal(box.asked.length, 1, 'begin 안에서 기다림 없이 권한을 묻는다(아이폰 누름 안)');
  assert.equal(log.recording, true);
  log.judge('wait@0', SUBWAY); log.judge('wait@0', SUBWAY);   // 같은 판정은 한 번
  log.judge('wait:hold@0', SUBWAY);
  log.answer('rode', SUBWAY);
  assert.equal(log.answered, 'rode');
  await box.settle();
  const first = box.sent[0];
  assert.equal(first.url, './api/me/rides');
  assert.equal(first.init.method, 'POST');
  assert.equal(first.init.credentials, 'same-origin');
  assert.equal(first.init.headers['X-Requested-With'], 'syung');
  assert.deepEqual(Object.keys(first.body), ['events'], '기기 id 를 싣지 않는다');
  assert.deepEqual(first.events.map(event => event.kind), ['start', 'judge', 'judge', 'answer']);
  assert.deepEqual(first.events.filter(event => event.kind === 'judge').map(event => event.state), ['wait@0', 'wait:hold@0']);
  assert.equal(first.events[0].line, '2호선');
  assert.equal(first.events[0].train, '2234');
  first.events.forEach(serverShape);
  assert.equal(new Set(first.events.map(event => event.ride)).size, 1);
  assert.deepEqual(box.saved(), [], '보낸 것은 기기에서 뺀다');
  log.end('도착', SUBWAY);
  assert.equal(log.recording, false);
  await box.settle();
  assert.deepEqual(box.sent.at(-1).events.map(event => event.kind), ['end']);
  assert.equal(box.timers.size, 0, '다 보냈고 끝났으면 타이머를 멈춘다');
});

test('GPS 는 5초에 한 점 · 15초 안의 마지막 위치를 다른 사건에 붙인다', () => {
  const box = rig();
  const log = createRideLog(box.deps);
  log.setDeveloper(true);
  log.begin(SUBWAY);
  const coords = {latitude: 37.5658, longitude: 126.9772, accuracy: 12, speed: null, heading: NaN};
  log.gps(coords);
  box.advance(1000); log.gps(coords);   // 4.5초 안: 남기지 않는다
  box.advance(4000); log.gps({...coords, speed: 3.2});
  log.judge('ride@0', SUBWAY);
  box.advance(16000); log.judge('done', SUBWAY);   // 15초 넘음: 위치를 붙이지 않는다
  const events = box.saved();
  const gps = events.filter(event => event.kind === 'gps');
  assert.equal(gps.length, 2);
  assert.equal('speed' in gps[0], false); assert.equal('heading' in gps[0], false);
  assert.equal(gps[1].speed, 3.2);
  const [near, far] = events.filter(event => event.kind === 'judge');
  assert.equal(near.lat, 37.5658);
  assert.equal('lat' in far, false);
  events.forEach(serverShape);
});

test('가속도(개발자 회원): 0.1초 칸 평균을 5초마다 motion 으로 · 권한을 거절하면 센서 없이', async () => {
  const box = rig({ask: async () => 'granted'});
  const log = createRideLog(box.deps);
  log.setDeveloper(true);
  log.begin(SUBWAY);
  await box.settle();
  assert.equal(box.motionOn, true);
  for (let index = 0; index < 30; index++) {
    box.motion({accelerationIncludingGravity: {x: 0.1, y: 9.8, z: 0.2}, acceleration: {x: index % 3 ? 0.2 : 0, y: null, z: 0}, rotationRate: {alpha: 1, beta: 2, gamma: 3}});
    box.advance(50);
  }
  box.fire(MOTION_MS);
  const motion = box.saved().filter(event => event.kind === 'motion');
  assert.equal(motion.length, 1);
  serverShape(motion[0]);
  assert.equal(motion[0].m[4], 0.1, '중력 뺀 x 평균(0 · 0.2 반반 → 소수 둘째 자리)');
  assert.equal(motion[0].m[5], null, '없는 값은 null');
  log.end('그만둠', SUBWAY);
  assert.equal(box.motionOn, false, '끝나면 센서를 끈다');

  const denied = rig({ask: async () => 'denied'});
  const deniedLog = createRideLog(denied.deps);
  deniedLog.setDeveloper(true);
  deniedLog.begin(SUBWAY);
  await denied.settle();
  assert.equal(denied.motionOn, false);
});

test('타는 도중 개발자 회원이 아니게 되면(로그아웃) 센서를 바로 끄고, 권한 답을 기다리던 중이면 답이 와도 켜지 않는다', async () => {
  const box = rig({ask: async () => 'granted'});
  const log = createRideLog(box.deps);
  log.setDeveloper(true);
  log.begin(SUBWAY);
  await box.settle();
  assert.equal(box.motionOn, true);
  box.motion({accelerationIncludingGravity: {x: 0, y: 9.8, z: 0}});
  log.setDeveloper(false);
  assert.equal(box.motionOn, false, '로그아웃하면 센서를 끈다');
  assert.equal([...box.timers].some(timer => timer.ms === MOTION_MS), false, '센서 묶음 타이머도 끈다');
  assert.equal(log.recording, false, '개발자가 아니게 되면 기록도 끝낸다');
  assert.deepEqual(box.saved(), [], '기기에 쌓인 것도 지운다')

  let grant = () => {};
  const waiting = rig({ask: () => new Promise(done => { grant = () => done('granted'); })});
  const waitingLog = createRideLog(waiting.deps);
  waitingLog.setDeveloper(true);
  waitingLog.begin(SUBWAY);
  waitingLog.setDeveloper(false);
  grant(); await waiting.settle();
  assert.equal(waiting.motionOn, false, '기다리던 권한 답은 버린다');
  assert.equal([...waiting.timers].some(timer => timer.ms === MOTION_MS), false);
});

test('개발자 아님 · 로그인 안 함: 쌓지도 보내지도 않고 센서 권한도 묻지 않는다 · 기기에 쌓인 기록과 옛 기기 id 는 지운다', async () => {
  const box = rig({ask: async () => 'granted', stored: JSON.stringify([{kind: 'gps', mode: 'subway', ride: 'map-1', t: Date.UTC(2026, 10, 11), lat: 37.5, lng: 127, acc: 10}]), legacyId: 'a'.repeat(36)});
  const log = createRideLog(box.deps);
  assert.equal(log.developer, false);
  log.begin(SUBWAY);
  log.gps({latitude: 37.5658, longitude: 126.9772, accuracy: 12});
  log.judge('wait@0', SUBWAY);
  await box.settle();
  assert.equal(log.recording, false);
  assert.equal(box.asked.length, 0, '권한을 묻지 않는다');
  assert.equal(box.timers.size, 0, '보내기 타이머도 없다(알려지기 전에 지난 기록을 보내지 않는다)');
  box.fire(FLUSH_MS); await log.flush(); await box.settle();
  assert.equal(box.sent.length, 0);
  log.setDeveloper(false);
  assert.deepEqual(box.saved(), [], '쌓인 기록을 지운다');
  assert.equal(box.store.has(LEGACY_DEVICE_KEY), false, '옛 기기 id 를 지운다');
  log.begin(SUBWAY);
  assert.equal(log.recording, false);
});

test('보낸 결과: 끊김 · 503 · 429 는 다음에 다시, 400 은 그 묶음을 버리고, 401 은 멈추고(기기에 둔다), 403 은 멈추고 지운다', async () => {
  const box = rig({replies: ['throw', 503, 429, 400]});
  const log = createRideLog(box.deps);
  log.setDeveloper(true);
  log.begin(SUBWAY);
  box.fire(FLUSH_MS); await box.settle();
  assert.equal(box.saved().length, 1, '끊김: 그대로');
  box.fire(FLUSH_MS); await box.settle();
  assert.equal(box.saved().length, 1, '503: 그대로');
  box.fire(FLUSH_MS); await box.settle();
  assert.equal(box.saved().length, 1, '429(너무 잦음 · 하루 합계): 그대로 — 다음 차례에');
  box.fire(FLUSH_MS); await box.settle();
  assert.equal(box.saved().length, 0, '400: 버린다');

  const expired = rig({replies: [401]});
  const left = createRideLog(expired.deps);
  left.setDeveloper(true);
  left.begin(SUBWAY);
  expired.fire(FLUSH_MS); await expired.settle();
  assert.equal(expired.deps.gone, 1);
  assert.equal(left.recording, false);
  assert.equal(expired.saved().length, 1, '401: 다음 로그인 때 보내게 둔다');
  assert.equal(expired.timers.size, 0, '더 보내지 않는다');

  const demoted = rig({replies: [403]});
  const demotedLog = createRideLog(demoted.deps);
  demotedLog.setDeveloper(true);
  demotedLog.begin(SUBWAY);
  demoted.fire(FLUSH_MS); await demoted.settle();
  assert.equal(demoted.deps.gone, 1);
  assert.deepEqual(demoted.saved(), [], '403: 받아 줄 곳이 없으니 지운다');
});

test('지난번에 못 보낸 기록은 개발자 회원으로 알려진 뒤에 보낸다 · close 뒤로는 보내지 않는다', async () => {
  const leftover = JSON.stringify([{kind: 'gps', mode: 'subway', ride: 'map-1', t: Date.UTC(2026, 10, 11), lat: 37.5, lng: 127, acc: 10}]);
  const box = rig({stored: leftover});
  const log = createRideLog(box.deps);
  assert.equal(box.timers.size, 0, '개발자 회원인지 알기 전에는 보내지 않는다');
  log.setDeveloper(true);
  assert.equal(box.timers.size, 1);
  box.fire(FLUSH_MS); await box.settle();
  assert.equal(box.sent.length, 1);
  log.begin(SUBWAY);
  log.close();
  assert.equal(log.recording, false);
  box.fire(FLUSH_MS); await log.flush(); await box.settle();
  assert.equal(box.sent.length, 1);
  assert.equal(box.saved().length, 1, '쌓인 것은 기기에 둔다');
});

test('보내기 묶음: 500개 · 센서 40개까지 · 200 · 400 · 413 만 줄에서 뺀다(429 는 남긴다)', () => {
  assert.equal(batchSize(Array.from({length: 900}, () => ({kind: 'gps'}))), 500);
  assert.equal(batchSize([{kind: 'start'}, ...Array.from({length: 60}, () => ({kind: 'motion'}))]), 41);
  assert.deepEqual([200, 400, 413, 401, 403, 429, 500, 503].map(dropAfter), [true, true, true, false, false, false, false, false]);
  const bins = Array.from({length: 150}, (_, index) => closeCell({slot: 1000 + index * 100, sum: Array(9).fill(1), n: Array(9).fill(1)}));
  const chunks = motionChunks(bins, 1000);
  assert.deepEqual(chunks.map(chunk => chunk.length), [1400, 100]);
  assert.equal(chunks[0][0], 0);
});

test('보내는 도중 로그아웃 → 다시 개발자 로그인 → 새 기록이 쌓인 뒤 옛 응답이 와도 새 기록은 남는다', async () => {
  const box = rig();
  let answer = null;
  box.deps.send = () => new Promise(done => { answer = status => done({status}); });
  const log = createRideLog(box.deps);
  log.setDeveloper(true);
  log.begin(SUBWAY);
  box.fire(FLUSH_MS); await box.settle();   // 옛 기록을 보내는 중(응답 대기)
  log.setDeveloper(false);
  log.setDeveloper(true);
  log.begin(SUBWAY);
  const fresh = box.saved().length;
  assert.ok(fresh >= 1);
  answer(200); await box.settle();
  assert.equal(box.saved().length, fresh, '옛 응답이 새 큐를 잘라 내지 않는다');

  answer = null;
  box.fire(FLUSH_MS); await box.settle();
  log.setDeveloper(false);
  log.setDeveloper(true);
  log.begin(SUBWAY);
  answer(403); await box.settle();
  assert.equal(box.deps.gone ?? 0, 0, '옛 403 이 새 로그인을 멈추지 않는다');
  assert.equal(log.recording, true);
});

// 앱 지도 모드(2026-12-03): 보내기만 앱에 맡긴다 — 다리 rideLogSend(id · events) → 앱의 rideLogSent(id · status)
test('bridgeSender: 본문의 events 를 id 와 함께 앱에 넘기고 그 id 의 답을 HTTP 상태로 · 모르는 id · 늦은 답은 버린다', async () => {
  const posted = [], waits = [];
  const sender = bridgeSender((id, events) => posted.push({id, events}), (run, ms) => { const wait = {run, ms, on: true}; waits.push(wait); return () => { wait.on = false; }; });
  const events = [{kind: 'start', mode: 'bus', ride: 'map-1', t: 1}];
  const first = sender.send('./api/me/rides', {method: 'POST', credentials: 'same-origin', headers: {}, body: JSON.stringify({events})});
  const second = sender.send('./api/me/rides', {method: 'POST', credentials: 'same-origin', headers: {}, body: JSON.stringify({events: []})});
  assert.equal(posted.length, 2);
  assert.deepEqual(posted[0].events, events);
  assert.notEqual(posted[0].id, posted[1].id);
  sender.answered('모르는 id', 200);
  sender.answered(posted[1].id, 403);
  assert.deepEqual(await second, {status: 403});
  assert.equal(waits[1].on, false, '답이 오면 기다림을 끈다');
  assert.equal(waits[0].ms, APP_REPLY_MS);
  waits[0].run();   // 앱이 답하지 않음(옛 앱 · 웹뷰 다시 읽음) → 끊김으로
  assert.deepEqual(await first, {status: 0});
  sender.answered(posted[0].id, 200);   // 늦은 답: 아무 일 없음
});

test('bridgeSender + 기록기: 앱이 200 이면 빼고 · 0(끊김)이면 다음에 다시 · 403 이면 멈추고 지운다', async () => {
  const posted = [];
  const sender = bridgeSender((id, events) => posted.push({id, events}), () => () => {});
  const r = rig();
  const log = createRideLog({...r.deps, send: sender.send});
  log.setDeveloper(true);
  log.begin({mode: 'bus', routeId: '100100240', routeName: '240'});
  const reply = async status => { await r.settle(); sender.answered(posted.at(-1).id, status); await r.settle(); };
  r.fire(FLUSH_MS); await reply(0);
  assert.equal(r.saved().length, 1, '끊김은 기기에 남긴다');
  r.fire(FLUSH_MS); await reply(200);
  assert.equal(r.saved().length, 0);
  assert.equal(posted[1].events[0].kind, 'start');
  assert.equal(posted[1].events[0].routeName, '240');
  log.judge('wait', {mode: 'bus', routeId: '100100240', routeName: '240'});
  r.fire(FLUSH_MS); await reply(403);
  assert.equal(r.deps.gone, 1);
  assert.equal(r.saved().length, 0);
  assert.equal(log.recording, false);
});

// 탑승 제목 「출발 → 도착」(2026-12-03): 찾은 길의 출발 · 도착 이름은 시작 사건에만
test('begin: origin · dest 는 start 사건에만 싣고(앞뒤 빈칸 걷기 · 빈 값은 빼기) 다른 사건에는 안 싣는다', async () => {
  const r = rig();
  const log = createRideLog(r.deps);
  log.setDeveloper(true);
  log.begin({mode: 'bus', routeName: '240'}, {origin: ' 성수역 ', dest: '서울숲'});
  log.judge('wait@1', {mode: 'bus', routeName: '240'});
  log.end('도착', {mode: 'bus', routeName: '240'});
  await r.settle();
  const [start, judge, end] = r.sent[0].events;
  assert.equal(start.kind, 'start');
  assert.equal(start.origin, '성수역');
  assert.equal(start.dest, '서울숲');
  for (const event of [judge, end]) { assert.equal('origin' in event, false); assert.equal('dest' in event, false); }
  const other = rig(), quiet = createRideLog(other.deps);
  quiet.setDeveloper(true);
  quiet.begin(SUBWAY, {origin: null, dest: '  '});
  quiet.begin(SUBWAY);
  assert.equal(other.saved().filter(event => event.kind === 'start').some(event => 'origin' in event || 'dest' in event), false, '모르는 이름은 칸째 뺀다');
});

// 기다리는 차(2026-12-03 사용자 「기다리는 차 로그는 안찍어도 되려나?」): 같은 판정이어도 지켜보는 차가 바뀌면 새 줄 · 근거 한 줄(note) · 놓친 순간은 거르지 않는다
test('judge: state + vehicle 로 거르고(차가 비면 새 줄 아님) note 는 새 줄에만 · always 는 거르지 않는다', async () => {
  const r = rig();
  const log = createRideLog(r.deps);
  log.setDeveloper(true);
  const bus = vehicle => ({mode: 'bus', routeName: '240', vehicle});
  log.begin(bus(null));
  log.judge('wait@1', bus('A'), {note: ' 도착 예정 3.0분 '});
  log.judge('wait@1', bus('A'), {note: '도착 예정 2.9분'});   // 같은 차 — 거름
  log.judge('wait@1', bus(null));   // 잠깐 못 봄 — 거름
  log.judge('wait@1', bus('A'));   // 돌아옴 — 거름
  log.judge('wait@1', bus('B'), {note: ''});   // 다른 차 — 새 줄(빈 note 는 칸째 뺀다)
  log.judge('wait:missed@1', bus('B'), {note: '판정 missed', always: true});
  log.judge('wait:missed@1', bus('B'), {always: true});   // 같은 차를 또 놓쳐도 남긴다
  log.judge('wait:missed@1', bus('B'));
  await log.flush();
  const judges = r.sent.flatMap(batch => batch.events).filter(event => event.kind === 'judge');
  assert.deepEqual(judges.map(event => [event.state, event.vehicle ?? null, event.note ?? null]), [
    ['wait@1', 'A', '도착 예정 3.0분'], ['wait@1', 'B', null], ['wait:missed@1', 'B', '판정 missed'], ['wait:missed@1', 'B', null]]);
  assert.equal('note' in judges[1], false);
});

test('가짜 GPS 패널이 켜져 가짜 위치를 보내는 동안은 사건마다 fakeGps:true, 실제 GPS 기록에는 그 칸이 없다(2026-12-03 · 서버 clean_event 가 true 만 남김)', async () => {
  const coords = {latitude: 37.5658, longitude: 126.9772, accuracy: 12};
  const ride = async fake => {
    const box = rig();
    const log = createRideLog({...box.deps, fakeGps: () => fake});
    log.setDeveloper(true);
    log.begin(SUBWAY, {origin: '시청', dest: '강남'});
    log.gps(coords); log.judge('wait@0', SUBWAY); log.answer('rode', SUBWAY); log.end('도착', SUBWAY);
    await box.settle(); await log.flush();   // 정답 보내기가 끝난 뒤 남은 끝을
    return box.sent.flatMap(batch => batch.events);
  };
  const fake = await ride(true), real = await ride(false);
  assert.deepEqual(fake.map(event => event.kind), ['start', 'gps', 'judge', 'answer', 'end']);
  fake.forEach(serverShape);
  assert.ok(fake.every(event => event.fakeGps === true), '모든 사건에 표시(묶음이 나뉘어 보내져도 탑승마다 남게)');
  assert.ok(real.length === fake.length && real.every(event => !('fakeGps' in event)), '실제 GPS 는 칸 없음');
});

// 2026-12-08 사용자 「개발자 모드 꺼짐 · 진짜 GPS」인데 기록이 전부 fakeGps:true(#294 조사 — 위치 정확도 35 · 3.3 = 진짜).
//  ?fakegps=1 페이지여도 패널을 켜지 않으면 진짜 위치를 그대로 넘기니 표시하지 않는다 — 표시는 사건을 쌓는 그 순간 패널이 켜졌을 때만
test('가짜 GPS 페이지여도 패널이 꺼져 진짜 위치를 넘기는 동안은 fakeGps 를 싣지 않고, 켠 뒤 쌓은 사건에만 싣는다', async () => {
  const coords = {latitude: 37.5658, longitude: 126.9772, accuracy: 35};
  const box = rig();
  let panelOn = false;
  const log = createRideLog({...box.deps, fakeGps: () => panelOn});
  log.setDeveloper(true);
  log.begin(SUBWAY, {origin: '시청', dest: '강남'});
  log.gps(coords); log.judge('wait@0', SUBWAY);
  panelOn = true;
  log.judge('ride@1', SUBWAY);
  panelOn = false;
  log.end('도착', SUBWAY);
  await box.settle(); await log.flush();
  const events = box.sent.flatMap(batch => batch.events);
  assert.deepEqual(events.map(event => [event.kind, event.fakeGps ?? null]),
    [['start', null], ['gps', null], ['judge', null], ['judge', true], ['end', null]]);
});

// ---- 위치 동의 철회(2026-12-17): 아직 보내지 않은 기록의 좌표를 메모리 · 기기에서 비운다
const SPOT = {latitude: 37.5585, longitude: 126.9215, accuracy: 8};
const hasSpot = events => events.some(event => event.kind === 'gps' || 'lat' in event || 'lng' in event || 'acc' in event);

test('철회하면 못 보낸 기록의 좌표를 메모리 · 기기에서 비우고, 좌표 없는 나머지는 남겨 보낸다', async () => {
  const box = rig(), log = createRideLog(box.deps);
  log.setDeveloper(true); log.begin(SUBWAY);
  log.gps(SPOT); log.judge('wait@0', SUBWAY);
  assert.equal(hasSpot(box.saved()), true);
  log.forgetHere?.();
  assert.equal(hasSpot(box.saved()), false);
  assert.deepEqual(box.saved().map(event => [event.kind, event.state]), [['start', undefined], ['judge', 'wait@0']]);
  log.judge('ride@1', SUBWAY);   // 마지막 위치도 잊어 새 판정에 다시 붙지 않는다
  assert.equal(log.recording, true);
  await log.flush();
  assert.deepEqual(box.sent[0].events.map(event => event.kind), ['start', 'judge', 'judge']);
  assert.equal(hasSpot(box.sent[0].events), false);
  box.sent[0].events.forEach(serverShape);
});

for (const status of [200, 503]) test(`보내는 중에 철회: ${status} 답이 와도 아직 안 보낸 기록을 잃지 않고 좌표는 남지 않는다`, async () => {
  const box = rig(), log = createRideLog(box.deps);
  let reply; box.deps.send = () => new Promise(done => { reply = done; });
  log.setDeveloper(true); log.begin(SUBWAY);
  log.gps(SPOT); log.judge('wait@0', SUBWAY);
  const sending = log.flush();
  log.judge('ride@1', SUBWAY);   // 보내는 사이 쌓인 것
  log.forgetHere?.();
  reply({status}); await sending;
  assert.deepEqual(box.saved().map(event => event.state ?? event.kind), status === 200 ? ['ride@1'] : ['start', 'wait@0', 'ride@1']);
  assert.equal(hasSpot(box.saved()), false);
});

test('기록기를 아직 · 더는 쓰지 않을 때도 기기에 쌓인 글의 좌표를 비운다 · 없거나 깨졌거나 막힌 저장소여도 던지지 않는다', () => {
  const event = {kind: 'judge', mode: 'subway', ride: 'map-1', t: 1.7e12, state: 'wait@0'};
  const box = rig({stored: JSON.stringify([{...event, kind: 'gps', lat: 1, lng: 2, acc: 3}, {...event, lat: 1, lng: 2, acc: 3}])});
  rideLog.forgetRideLogHere?.(box.deps.storage);
  assert.deepEqual(box.saved(), [event]);
  for (const stored of [null, 'not json', '{}']) {
    const odd = rig({stored});
    rideLog.forgetRideLogHere?.(odd.deps.storage);
    assert.deepEqual(odd.store.get(RIDE_LOG_KEY) ?? null, stored);
  }
  rideLog.forgetRideLogHere?.(null);
});

test('브라우저: 화면을 숨기면 바로 보내고, 새로고침(pagehide 다음 hidden)이면 보내지 않고 기기에 둔다 — 답을 못 받아 다시 뜬 뒤 두 번 가지 않게', async context => {
  const page = new Map(), store = new Map(), sent = [], names = ['addEventListener', 'document', 'localStorage'];
  const before = names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  const put = (name, value) => Object.defineProperty(globalThis, name, {value, configurable: true, writable: true});
  context.after(() => { for (const [name, old] of before) { if (old) Object.defineProperty(globalThis, name, old); else delete globalThis[name]; } });
  put('addEventListener', (type, run) => page.set(type, run));
  put('document', {visibilityState: 'visible', addEventListener: (type, run) => page.set(type, run)});
  put('localStorage', {getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key)});
  const log = rideLog.browserRideLog(undefined, async (_url, init) => { sent.push(JSON.parse(init.body).events.length); return {status: 200}; });
  context.after(() => log.close());
  log.setDeveloper(true); log.begin(SUBWAY);
  document.visibilityState = 'hidden';
  page.get('pagehide')(); page.get('visibilitychange')();
  assert.deepEqual(sent, []);
  assert.equal(JSON.parse(store.get(RIDE_LOG_KEY)).length, 1, '기기에 남아 다시 뜬 뒤 간다');
  page.get('pageshow')(); page.get('visibilitychange')();   // 뒤로 가기로 되살아난 페이지는 다시 보낸다
  assert.deepEqual(sent, [1]);
});
