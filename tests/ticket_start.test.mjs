// 저장한 승차권으로 바로 출발(web/user/ticket_start.mts · web/lib/journey-ui.mts savedTicket): 차례 · 300m · 저장한 경로 맞추기 · 잇기 · 미리 찾기 · 안내 시작 여부
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
globalThis.dispatchEvent ??= () => true;
globalThis.document ??= {getElementById: () => null, querySelector: () => null, activeElement: null};
import { createTicketStart, joinPlans, nearStart, savedFirst, ticketOrder } from '../web/user/ticket_start.mts';
import * as journeyUi from '../web/lib/journey-ui.mts';
import * as rideResume from '../web/lib/ride_resume.mts';
const { initJourney, tagText } = journeyUi;

const HOME = {name: '집', lat: 37.5585, lng: 126.9215}, WORK = {name: '회사', lat: 37.4995, lng: 127.029};
const STATIONS = [{name: '홍대입구', lat: 37.5571, lon: 126.9253, lines: [{name: '2호선'}]}, {name: '홍대입구', lat: 1, lon: 1, lines: [{name: '가짜선'}]}];
const FAR = {lat: 37.5347, lng: 126.9946};
const NOW = new Date(2026, 11, 17, 8, 0);   // 목요일
const ride = (line, from, to, departs, arrives) => ({type: 'ride', line, from, to, departs, arrives, direction: '', destination: null, stops: 3, wait: 60, realtime: false, trainNow: null, stations: []});
const bus = (route, from, to, departs, arrives, path = [[126.92, 37.56]]) => ({type: 'bus', route, color: '#00f', from, to, departs, arrives, toward: '', stops: 2, wait: 60, realtime: false, path});
const walk = (seconds, more = {}) => ({type: 'walk', seconds, metres: seconds, exit: '', ...more});
const plan = (minutes, arrives, legs, more = {}) => ({tag: '', tags: [], kind: 'subway', leaveBy: '08:00', arrives, minutes, transfers: 0, walkMinutes: 5, legs, ...more});
const MAIN = ride('2호선', '홍대입구', '강남', '08:07', '08:44');
const OTHER = plan(40, '08:40', [ride('9호선', '당산', '신논현', '08:10', '08:35')]);
const SAVED = {tag: '', minutes: 47, leaveBy: '08:00', arrives: '08:47', transfers: 0, walkMinutes: 7, legs: [walk(200), MAIN, walk(180)]};
const ticket = (more = {}) => ({name: '출근', from: HOME, to: WORK, depart: '08:00', days: [], route: SAVED, ...more});
const good = (...plans) => ({ok: true, plans});
const key = spot => `${spot.lat},${spot.lng}`;

// routes: 「출발→도착」마다의 답
function desk({spot = HOME, routes = {}, now = () => NOW} = {}) {
  const asked = [];
  const start = createTicketStart({stations: STATIONS, now, here: async () => spot,
    ask: async (from, to, at) => { asked.push({from: key(from), to: key(to), at}); return routes[`${key(from)}>${key(to)}`] ?? {ok: false, plans: []}; }});
  return {asked, start};
}
const way = (from, to) => `${key(from)}>${key(to)}`;
const BOARD = {lat: 37.5571, lng: 126.9253};

test('차례: 오늘 타는 것 · 시각이 가까운 것 먼저, 방금 지난 것도 가깝다', () => {
  const list = [ticket({name: '금요일', days: [5]}), ticket({name: '저녁', depart: '18:30'}), ticket({name: '아침', depart: '07:50', days: [4]}), ticket({name: '수요일', days: [3]})];
  assert.deepEqual(ticketOrder(list, NOW).map(each => each.name), ['아침', '저녁', '금요일', '수요일']);
  assert.equal(list[0].name, '금요일');   // 넘긴 목록은 그대로
});

test('근처는 저장한 출발지에서 300m 까지', () => {
  const north = metres => ({lat: HOME.lat + metres / 111320, lng: HOME.lng});
  assert.equal(nearStart(ticket(), north(290)), true);
  assert.equal(nearStart(ticket(), north(310)), false);
});

test('근처: 지금 찾은 길에 저장한 경로가 있으면 그 길로 바로 안내', async () => {
  const same = plan(47, '08:47', [walk(200), MAIN, walk(180)]);
  const {start} = desk({routes: {[way(HOME, WORK)]: good(OTHER, same)}});
  const trip = await start.picks([ticket()]).find(0);
  assert.equal(trip.start, true);
  assert.deepEqual(trip.answer.plans[0].legs, same.legs);
  assert.equal(trip.missing, false);
  assert.deepEqual(trip.spot, HOME);   // 찾은 자리를 싣는다(그 결과에서 다시 찾을 때 쓴다)
});

test('ok 여도 같은 길이 없으면(심야 등) 시작하지 않고 다른 경로만', async () => {
  const {start} = desk({routes: {[way(HOME, WORK)]: good(OTHER)}});
  const trip = await start.picks([ticket()]).find(0);
  assert.deepEqual([trip.start, trip.missing, trip.answer.plans.length], [false, true, 1]);
});

test('근처인데 선 자리에서는 못 찾고 저장한 출발지에서 찾으면 그 길로 안내', async () => {
  const spot = {lat: HOME.lat + 200 / 111320, lng: HOME.lng};
  const {start} = desk({spot, routes: {[way(spot, WORK)]: good(OTHER), [way(HOME, WORK)]: good(plan(47, '08:47', [MAIN]))}});
  const trip = await start.picks([ticket()]).find(0);
  assert.deepEqual([trip.start, trip.fromSaved], [true, true]);
});

test('멀면 타는 곳까지 가는 길에 저장한 경로를 이어 맨 위로 · 가장 빠른 길보다 얼마나 더인지 · 시작하지 않는다', async () => {
  const lead = plan(20, '08:20', [walk(60), ride('6호선', '이태원', '합정', '08:03', '08:18'), walk(120, {path: [[1, 1]]})]);
  const tail = plan(40, '09:00', [walk(60, {exit: '1', path: [[2, 2]]}), {...MAIN, departs: '08:22', arrives: '08:57'}, walk(180)]);
  const {start, asked} = desk({spot: FAR, routes: {[way(FAR, WORK)]: good(OTHER), [way(FAR, BOARD)]: good(lead), [way(BOARD, WORK)]: good(tail)}});
  const trip = await start.picks([ticket()]).find(0), first = trip.answer.plans[0];
  assert.deepEqual([trip.start, trip.missing, trip.fromSaved], [false, false, false]);
  assert.equal(first.minutes, 60);
  assert.deepEqual(first.tags, ['저장한 경로', '가장 빠른 길보다 20분 더']);
  assert.equal(tagText(first.tags[1]), '가장 빠른 길보다 20분 더');
  assert.deepEqual(first.legs.map(leg => leg.type), ['walk', 'ride', 'walk', 'ride', 'walk']);
  assert.deepEqual([first.legs[2].seconds, first.legs[2].exit, first.legs[2].path], [180, '1', [[1, 1], [2, 2]]]);
  assert.equal(first.transfers, 1);
  assert.equal(asked.find(each => each.from === key(BOARD)).at, '2026-12-17T08:20');
});

test('멀어도 서버가 준 길이 저장한 경로로 끝나면 이어 붙이지 않고 그 길', async () => {
  const through = plan(50, '08:50', [ride('6호선', '이태원', '합정', '08:03', '08:18'), MAIN]);
  const {start} = desk({spot: FAR, routes: {[way(FAR, WORK)]: good(OTHER, through)}});
  const trip = await start.picks([ticket()]).find(0);
  assert.deepEqual(trip.answer.plans[0].legs, through.legs);
  assert.equal(trip.answer.plans.length, 2);
});

test('버스로 시작하는 승차권은 저장한 출발지에서 찾은 같은 길의 정류장까지 · 없으면 못 찾음', async () => {
  const first = bus('273', '홍대입구역', '신촌역', '08:05', '08:15', [[126.923, 37.557], [126.93, 37.556]]), stop = {lat: 37.557, lng: 126.923};
  const own = ticket({route: {...SAVED, legs: [first]}});
  const routes = {[way(FAR, WORK)]: good(OTHER), [way(HOME, WORK)]: good(plan(20, '08:20', [first])), [way(FAR, stop)]: good(plan(10, '08:10', [walk(600)])), [way(stop, WORK)]: good(plan(15, '08:25', [first]))};
  assert.equal((await desk({spot: FAR, routes}).start.picks([own]).find(0)).missing, false);
  assert.equal((await desk({spot: FAR, routes: {...routes, [way(HOME, WORK)]: good(OTHER)}}).start.picks([own]).find(0)).missing, true);
});

test('위치를 모르면 저장한 출발지 기준 목록만(시작하지 않는다) · 저장한 경로 없는 승차권은 알림 없이 목록', async () => {
  const routes = {[way(HOME, WORK)]: good(OTHER, plan(47, '08:47', [MAIN]))};
  const unknown = await desk({spot: null, routes}).start.picks([ticket()]).find(0);
  assert.deepEqual([unknown.start, unknown.fromSaved, unknown.missing, unknown.answer.plans[0].tags[0]], [false, true, false, '저장한 경로']);
  const bare = await desk({routes}).start.picks([ticket({route: null})]).find(0);
  assert.deepEqual([bare.start, bare.missing], [false, false]);
});

test('미리 찾은 첫 구간은 다시 묻지 않고, 1분이 지나면 다시 묻는다', async () => {
  let clock = +NOW;
  const {start, asked} = desk({routes: {[way(HOME, WORK)]: good(plan(47, '08:47', [MAIN]))}, now: () => new Date(clock)});
  const picks = start.picks([ticket()]);
  await picks.prepare(); await picks.find(0);
  assert.equal(asked.length, 1);
  clock += 61_000;
  await picks.again().find(0);
  assert.equal(asked.length, 2);
});

test('못 찾은 답은 남겨 두지 않는다: 다시 찾으면 새로 묻는다', async () => {
  const routes = {}, {start} = desk({routes}), picks = start.picks([ticket({route: null})]);
  assert.equal((await picks.find(0)).answer.ok, false);
  routes[way(HOME, WORK)] = good(OTHER);
  assert.equal((await picks.find(0)).answer.ok, true);
});

test('잇기: 자정을 넘는 도착도 지금부터 잰 분 · 다른 길이 더 느리면 차이 이름표가 없다', () => {
  const joined = joinPlans(plan(10, '23:55', [walk(600)]), plan(30, '00:25', [MAIN]), new Date(2026, 11, 17, 23, 45));
  assert.equal(joined.minutes, 40);
  assert.deepEqual(savedFirst([plan(50, '08:50', OTHER.legs)], plan(47, '08:47', [MAIN]))[0].tags, ['저장한 경로']);
});

// ---- 길찾기 시트와 잇기: 찾는 동안 · 안내 시작 · 목록 · 닫은 뒤
function sheet(trip, myLocation = () => [HOME.lng, HOME.lat], more = {}, ticketDesk = undefined) {
  const views = [], rides = [], closed = [];
  let answer; const wait = new Promise(done => { answer = () => done(trip); });
  const journey = initJourney({
    openSheetView: draw => { draw({closest: () => null, querySelector: () => null}); }, closeSheet() { closed.push(1); journey.sheetClosed(); }, map: {getCenter: () => HOME, getZoom: () => 15, flyTo() {}, on() {}},
    colors: {}, myLocation, button: {addEventListener() {}}, showRoute() {}, clearRoute() {}, drawJourney: (_body, view, actions) => { views.push({view: {...view}, actions}); }, clearJourney() {},
    stations: [], showStation() {}, setPlaceMarker() {}, rideStart: (...args) => { rides.push(args); }, ticketDesk,
  });
  const picks = {list: [ticket(more)], again: () => picks, prepare: async () => {}, find: () => wait};
  journey.savedTickets(picks); journey.open();
  const press = async () => { views.at(-1).actions.savedTicket(0); await 0; };
  const reply = async () => { answer(); await wait; await new Promise(done => setImmediate(done)); };
  return {journey, views, rides, closed, press, reply, now: () => views.at(-1).view};
}
const TRIP = {answer: good(plan(47, '08:47', [MAIN])), start: true, missing: false, fromSaved: false, spot: HOME};

test('승차권을 고르면 찾는 중 화면 → 목록을 그리지 않고 안내 시작', async () => {
  const run = sheet(TRIP);
  assert.equal(run.now().search.tickets[0].name, '출근');
  await run.press();
  assert.equal(run.now().result.kind, 'loading');
  await run.reply();
  assert.equal(run.rides.length, 1);
  assert.equal(run.rides[0][1], '회사');
  assert.equal(run.views.some(each => each.view.result.kind === 'plans'), false);
});

test('찾는 동안 닫거나 ‹ 로 돌아가면 안내를 시작하지 않는다', async () => {
  const closedRun = sheet(TRIP);
  await closedRun.press(); closedRun.journey.sheetClosed(); await closedRun.reply();
  assert.equal(closedRun.rides.length, 0);
  const backRun = sheet(TRIP);
  await backRun.press();
  assert.equal(backRun.now().canBack, true);
  backRun.journey.back(); await backRun.reply();
  assert.deepEqual([backRun.rides.length, backRun.now().stage], [0, 'search']);
});

test('찾는 동안 도착을 바꾸러 가면 안내를 시작하지 않는다', async () => {
  const run = sheet(TRIP);
  await run.press();
  run.views.at(-1).actions.changeEnd('to'); await run.reply();
  assert.deepEqual([run.rides.length, run.now().stage], [0, 'search']);
});

test('지도의 내 위치가 꺼져 있어도 승차권으로 찾은 자리에서 다시 찾는다', async () => {
  const run = sheet({...TRIP, start: false}, () => null), asked = [];
  globalThis.fetch = async url => { asked.push(String(url)); return {ok: true, json: async () => good(OTHER)}; };
  await run.press(); await run.reply();
  run.views.at(-1).actions.swap();
  await new Promise(done => setImmediate(done));
  const url = decodeURIComponent(asked.at(-1) ?? '');
  assert.ok(url.includes(String(HOME.lat)) && url.includes(String(HOME.lng)), url);
});

test('저장한 경로를 못 찾으면 목록 + 알림 한 줄, 시작하지 않는다 · 로그아웃이면 목록을 비운다', async () => {
  const run = sheet({...TRIP, start: false, missing: true});
  await run.press(); await run.reply();
  assert.deepEqual([run.rides.length, run.now().savedGone, run.now().result.kind], [0, true, 'plans']);
  run.journey.reset(); run.journey.open();
  assert.deepEqual(run.now().search.tickets, []);
});

// ---- 위치 동의 철회 · 로그아웃 뒤 늦은 답(2026-12-17 이슈 「승차권 빠른 시작 남은 수정 3건」)
const settle = () => new Promise(done => setImmediate(done));
function routeAsks() {
  const asked = [];
  globalThis.fetch = async url => { asked.push(decodeURIComponent(String(url))); return {ok: true, json: async () => good(OTHER)}; };
  return asked;
}
const carriesHome = asked => asked.some(url => url.includes(`${HOME.lat},${HOME.lng}`));

test('위치 동의를 철회하면 승차권으로 찾은 결과에서 다시 찾아도 앞서 받은 좌표를 보내지 않고 출발을 묻는다', async () => {
  const run = sheet({...TRIP, start: false}, () => null), asked = routeAsks();
  await run.press(); await run.reply();
  run.journey.forgetHere?.();
  run.views.at(-1).actions.whenNow(); await settle();
  assert.equal(carriesHome(asked), false, asked.join(' '));
  assert.equal(run.now().stage, 'search');
});

test('맞바꿔 도착이 된 내 위치도 동의를 철회하면 비운다 · 닫았다 다시 연 결과도 같다', async () => {
  for (const reopen of [false, true]) {
    const run = sheet({...TRIP, start: false}, () => null), asked = routeAsks();
    await run.press(); await run.reply();
    run.views.at(-1).actions.swap(); await settle();
    assert.equal(carriesHome(asked), true);   // 철회 전에는 그 좌표로 찾는다
    run.journey.forgetHere?.(); asked.length = 0;
    if (reopen) run.journey.open();
    run.views.at(-1).actions.whenNow(); await settle();
    assert.equal(carriesHome(asked), false, `reopen ${reopen}: ${asked.join(' ')}`);
  }
});

test('승차권 길을 찾는 중에 철회하면 늦게 온 답의 좌표도 남기지 않는다', async () => {
  const run = sheet({...TRIP, start: false}, () => null), asked = routeAsks();
  await run.press(); run.journey.forgetHere?.(); await run.reply();
  run.views.at(-1).actions.whenNow(); await settle();
  assert.equal(carriesHome(asked), false, asked.join(' '));
});

test('철회해도 손으로 고른 출발 · 도착은 그대로 다시 찾는다', async () => {
  const run = sheet({...TRIP, start: false, fromSaved: true}, () => null), asked = routeAsks();
  await run.press(); await run.reply();
  run.journey.forgetHere?.();
  run.views.at(-1).actions.whenNow(); await settle();
  assert.equal(carriesHome(asked), true);   // 저장한 출발지(집)는 내 위치가 아니라 승차권에 적힌 곳
});

test('본체: 동의를 철회하면 길찾기가 쥔 내 위치도 비우고, 받는 중이던 조용한 위치는 버린다', () => {
  const main = fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8');
  const withdraw = main.slice(main.indexOf('function withdrawLocation(){'), main.indexOf('// 개발자 모드(앱 map/devMode.ts'));
  assert.match(withdraw, /journey\.forgetHere\(\)/);
  assert.match(withdraw, /me\.clear\(\);trainFrameSoon\(0\)/, '지도에 그린 내 위치 캐릭터도 바로 지운다');
  assert.match(withdraw, /geolocateButton\?\.classList\.remove\('maplibregl-ctrl-geolocate-active'/, '철회하면 내 위치 단추의 켜진 모양도 뗀다(남으면 다시 눌러도 동의 시트가 안 뜬다)');
  assert.match(withdraw, /locationConsent\.withdraw\(\);stopHere\(\);forgetSavedHere\(\)/);
  const quiet = main.slice(main.indexOf('async function quietLocation'), main.indexOf('// 전에 고른 장소를 적는 이 기기 저장소'));
  assert.match(quiet, /pos=>done\(!locationConsent\.agreed\(\)\|\|/);
});

test('본체: 앱에서 철회하면 좌표는 늘 비우고, 지도 위치는 그새 다시 켠 것이 아닐 때만 끈다', () => {
  const main = fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8');
  const body = stripTypeScriptTypes(main).match(/^  forgetHere:(\(\)=>\{.*\}),$/m)[1];
  const run = state => { const calls = [];new Function('geolocate', 'forgetSavedHere', 'stopHere', `(${body})()`)({_watchState: state}, () => calls.push('saved'), () => calls.push('stop'));return calls };
  for (const state of ['ACTIVE_ERROR', 'BACKGROUND_ERROR', 'OFF']) assert.deepEqual(run(state), ['saved', 'stop'], state);
  for (const state of ['WAITING_ACTIVE', 'ACTIVE_LOCK', 'BACKGROUND']) assert.deepEqual(run(state), ['saved'], state);
});

// user/account.mts 의 loadTickets 만 잘라 돌린다(파일 전체는 불러오면 화면을 찾는다)
function ticketLoader(me) {
  const source = stripTypeScriptTypes(fs.readFileSync(new URL('../web/user/account.mts', import.meta.url), 'utf8'));
  const from = source.indexOf('async function loadTickets()'), code = source.slice(from, source.indexOf('let ticketFrom', from));
  assert.ok(from > 0 && code.length < 1000);
  let answer; const wait = new Promise(done => { answer = list => done({status: 200, body: {tickets: list}}); });
  return {answer, ...new Function('me', 'getJson', `let tickets = [], drawn = 0; const renderTickets = () => { drawn++; };
    ${code}
    return {load: loadTickets, member(next) { me = next; tickets = []; }, state: () => ({tickets, drawn})};`)(me, () => wait)};
}
test('승차권 목록 답: 로그인한 그대로면 그리고, 그새 로그아웃했거나 다른 회원이면 버린다', async () => {
  const same = ticketLoader({id: 1}), first = same.load();
  same.answer([ticket()]); await first;
  assert.deepEqual([same.state().tickets.length, same.state().drawn], [1, 1]);
  for (const next of [null, {id: 2}]) {
    const run = ticketLoader({id: 1}), loading = run.load();
    run.member(next); run.answer([ticket()]); await loading;
    assert.deepEqual(run.state(), {tickets: [], drawn: 0}, JSON.stringify(next));
  }
});

test('승차권에 「내 위치」라는 이름으로 저장한 도착지는 철회해도 비우지 않는다', async () => {
  const run = sheet({...TRIP, start: false}, () => null, {to: {...WORK, name: '내 위치'}}), asked = routeAsks();
  await run.press(); await run.reply();
  run.journey.forgetHere();
  run.views.at(-1).actions.whenNow(); await settle();
  assert.deepEqual(asked, []);   // 출발을 모르니 먼저 묻는다
  run.views.at(-1).actions.place({name: '집', lat: HOME.lat, lng: HOME.lng}); await settle();
  assert.equal(asked.length, 1);   // 도착은 남아 있어 출발만 고르면 바로 찾는다
  assert.ok(asked[0].includes(`from=${HOME.lat},${HOME.lng}&to=${WORK.lat},${WORK.lng}`), asked[0]);
});

// ---- 철회 뒤 기기에 적어 둔 것 · 승차권 등록 안내(2026-12-17 이슈 「위치 동의 철회 뒤 남은 2건」)
function memoryStore() {
  const items = new Map();
  return {getItem: key => items.get(key) ?? null, setItem: (key, value) => { items.set(key, String(value)); }, removeItem: key => { items.delete(key); }};
}
// 본체의 철회 처리만 잘라 진짜 길찾기 · 가짜 저장소로 돌린다
function withdrawInBody(journey, rideStore, devRideLog = null) {
  const main = stripTypeScriptTypes(fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8'));
  const head = 'function withdrawLocation(){', from = main.indexOf(head) + head.length, code = main.slice(from, main.indexOf('\n}', from));
  const helpers = main.slice(main.indexOf('function stopHere('), main.indexOf('// 개발자 모드(앱 map/devMode.ts'));   // 웹 · 앱 철회가 같이 부르는 두 함수
  const forget = main.slice(main.indexOf('function forgetRideLog('), main.indexOf('\n', main.indexOf('function forgetRideLog('))) + '\n' + helpers;
  assert.ok(from > head.length && code.length < 1500 && forget);
  const deps = {compass: null, phoneHeading() {}, me: {clear() {}}, trainFrameSoon() {}, devRideLog, locationConsent: {withdraw() {}}, geolocate: {_watchState: 'OFF'}, journey, rideStore, map: {getSource: () => undefined},
    forgetRideHere: rideResume.forgetRideHere, forgetDraftHere: journeyUi.forgetDraftHere};
  new Function(...Object.keys(deps), `let myLocation, lastFix; ${forget}\n${code}`)(...Object.values(deps));
}
const savedRide = journey => ({plan: {arrives: '08:44', legs: [{...MAIN, stations: [1, 2]}]}, toName: '회사', at: 1, startedMs: +NOW, train: '2호선:2101', boardedMs: +NOW + 60_000, missed: [], waitFrom: {s: 40, at: +NOW}, journey});
const search = (from, to) => ({d: good(OTHER), sel: 0, from: from?.name ?? '내 위치', to: to.name, at: '', when: {k: 'now'}, picked: {from, to}});
const LIVE = {...HOME, name: '내 위치', live: true}, NAMED = {...HOME, name: '내 위치'};

test('철회하면 타고 가기 저장본의 내 위치(도착)도 비운다 · 타고 가기는 그 단계 그대로 이어진다', () => {
  const store = memoryStore(), {journey} = sheet(TRIP), before = savedRide(search(WORK, LIVE));
  globalThis.sessionStorage = memoryStore();
  rideResume.saveRide(store, before);
  withdrawInBody(journey, store);
  const after = rideResume.loadRide(store, +NOW + 120_000);
  assert.deepEqual(after, {...before, journey: {...before.journey, picked: {from: WORK, to: null}}});
});

test('철회해도 「내 위치」라는 이름으로 저장한 곳은 타고 가기 저장본에 그대로 · 저장본이 없거나 깨져도 던지지 않는다', () => {
  const store = memoryStore(), {journey} = sheet(TRIP), before = savedRide(search(WORK, NAMED));
  globalThis.sessionStorage = memoryStore();
  rideResume.saveRide(store, before);
  withdrawInBody(journey, store);
  assert.deepEqual(rideResume.loadRide(store, +NOW + 120_000), before);
  for (const raw of [null, 'not json', 'null', '{"journey":{"picked":null}}']) {
    const odd = memoryStore();
    if (raw !== null) { odd.setItem('subway-ride', raw); globalThis.sessionStorage.setItem('syung-ticket-draft', raw); }
    assert.doesNotThrow(() => withdrawInBody(journey, odd), String(raw));
  }
  assert.doesNotThrow(() => withdrawInBody(journey, null));
});

test('철회하면 승차권 초안의 내 위치(출발 · 맞바꾼 도착)도 비우고, 고른 곳은 남긴다', () => {
  const {journey} = sheet(TRIP), spot = ({name, lat, lng}) => ({name, lat, lng}), more = {leaveBy: '08:00', tomorrow: false, plan: OTHER};
  const after = (draft, found) => {
    globalThis.sessionStorage = memoryStore();
    sessionStorage.setItem('syung-ticket-draft', JSON.stringify({draft: {...draft, ...more}, search: found}));
    withdrawInBody(journey, memoryStore());
    return JSON.parse(sessionStorage.getItem('syung-ticket-draft'));
  };
  const start = after({from: spot(LIVE), to: WORK, fromHere: true}, search(null, WORK));
  assert.deepEqual([start.draft.from, start.draft.to, start.draft.fromHere], [null, WORK, false]);
  const end = after({from: WORK, to: spot(LIVE), fromHere: false}, search(WORK, LIVE));
  assert.deepEqual([end.draft.from, end.draft.to, end.search.picked.to], [WORK, null, null]);
  const named = after({from: WORK, to: spot(NAMED), fromHere: false}, search(WORK, NAMED));
  assert.deepEqual([named.draft.to, named.search.picked.to], [spot(NAMED), NAMED]);
});

test('승차권 등록: 철회로 도착만 비었으면 도착을, 출발이 비었으면 출발을 다시 고르라고 한다', async () => {
  for (const [swap, word] of [[true, '도착을'], [false, '출발을']]) {
    const started = [], run = sheet({...TRIP, start: false}, () => null, {}, async () => ({start: (...args) => started.push(args)}));
    routeAsks();
    await run.press(); await run.reply();
    if (swap) { run.views.at(-1).actions.swap(); await settle(); }
    run.journey.forgetHere();
    run.views.at(-1).actions.ticket(0); await settle();
    assert.equal(run.now().result.cards[0].note, `내 위치를 찾지 못했어요. 위에서 ${word} 다시 골라 주세요.`);
    assert.equal(started.length, 0);
  }
});

// user/account.mts 의 로그인에서 돌아온 뒤 초안 되돌리기만 잘라 돌린다 — 지도는 시험이 띄운다
function draftReturn() {
  const source = stripTypeScriptTypes(fs.readFileSync(new URL('../web/user/account.mts', import.meta.url), 'utf8'));
  const from = source.indexOf('// 승차권 등록하러 로그인을 다녀왔다'), tail = '} else dropDraft();', code = source.slice(from, source.indexOf(tail, from) + tail.length);
  assert.ok(from > 0 && code.length > tail.length && code.length < 2000);
  const opened = [], back = [], warned = [];
  let ranLater; const later = new Promise(done => { ranLater = done; });   // 지도가 뜬 뒤로 미룬 일이 끝난 때 — 정해진 시간만 기다리면 느린 CI 에서 먼저 읽는다
  let showMap; const mapLoaded = new Promise(done => { showMap = done; });
  const deps = {succeeded: true, me: {id: 1}, TICKET_DRAFT_KEY: journeyUi.TICKET_DRAFT_KEY, MAP_WAIT_MS: 1, mapLoaded, console: {warn: (...words) => warned.push(words)},
    // 15초 상한은 시험에서 오지 않는다(지도가 뜨는 것만 본다)
    setTimeout: (run, ms) => { if (!ms) setTimeout(() => { run(); ranLater(); }, 0); },
    journeyReturn: search => ({back: () => back.push(search)}), openFromJourney: async (draft, search) => { opened.push({draft, search}); }};
  new Function(...Object.keys(deps), code)(...Object.values(deps));
  return {opened, back, warned, async mapUp() { showMap(); await later; }};
}
const draftText = (from, to, fromHere = false) => JSON.stringify({draft: {from, to, fromHere}, search: search(from, to)});

test('로그인하고 돌아와 지도를 기다리는 동안 철회하면 비운 초안으로 발권 화면을 연다', async () => {
  globalThis.sessionStorage = memoryStore();
  sessionStorage.setItem(journeyUi.TICKET_DRAFT_KEY, draftText(WORK, LIVE));
  const run = draftReturn();
  withdrawInBody(sheet(TRIP).journey, memoryStore());
  await run.mapUp();
  assert.equal(run.opened.length, 1);
  assert.deepEqual([run.opened[0].draft.from.name, run.opened[0].draft.to, run.opened[0].search.picked.to, run.back[0].picked.to], ['회사', null, null, null]);
  assert.equal(sessionStorage.getItem(journeyUi.TICKET_DRAFT_KEY), null);   // 연 뒤에는 지운다
});

test('지도를 기다리는 동안 초안이 사라졌으면 오류 없이 지도 첫 화면 · 그대로면 전처럼 연다', async () => {
  globalThis.sessionStorage = memoryStore();
  sessionStorage.setItem(journeyUi.TICKET_DRAFT_KEY, draftText(WORK, LIVE));
  const gone = draftReturn();
  sessionStorage.removeItem(journeyUi.TICKET_DRAFT_KEY);
  await gone.mapUp();
  assert.deepEqual([gone.opened, gone.back, gone.warned], [[], [], []]);
  sessionStorage.setItem(journeyUi.TICKET_DRAFT_KEY, draftText(WORK, NAMED));
  const kept = draftReturn();
  await kept.mapUp();
  assert.deepEqual([kept.opened[0].draft.to, kept.back.length], [NAMED, 1]);
});

test('본체: 철회하면 개발자 타고 가기 기록의 좌표도 비운다', () => {
  let forgot = 0;
  globalThis.sessionStorage = memoryStore();
  withdrawInBody(sheet(TRIP).journey, memoryStore(), {forgetHere: () => { forgot++; }});
  assert.equal(forgot, 1);
});
