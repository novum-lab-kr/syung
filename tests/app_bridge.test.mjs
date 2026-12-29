// 앱 지도 모드 · 앱 ↔ 지도 다리(web/ui/app_bridge.mts) · 서버 주소 한 곳(web/lib/server_url.mts)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {APP_SERVER_ORIGIN, serverUrl} from '../web/lib/server_url.mts';
import {createAppBridge, parseAppMessage, appNoticeLift, APP_BRIDGE_VERSION, STATUS_GAP_MS, VIEW_GAP_MS, EVENT_KIND_IDS, SIGHT_GROUP_IDS, SHOP_KIND_IDS, FOCUS_POINT_ZOOM} from '../web/ui/app_bridge.mts';
import * as rideLogModule from '../web/user/dev_ride_log.mts';
import {EVENT_KINDS} from '../web/map/events.mts';
import {SIGHT_GROUPS} from '../web/map/fun_places.mts';
import {SHOP_KINDS} from '../web/map/shop_kinds.mts';

const html = fs.readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
// index.html 의 앱 지도 모드 표시 스크립트를 주소 #… 하나로 돌려 html[data-app] 을 본다
const appScript = html.match(/<script>(\/\* 앱 지도 모드[^<]*)<\/script>/)?.[1];
function appFlag(hash) {
  const documentElement = {dataset: {}};
  vm.runInNewContext(appScript, {location: {hash}, document: {documentElement}});
  return documentElement.dataset.app;
}

test('index.html: 주소 #app(따로 떨어진 낱말)일 때만 html[data-app=map]', () => {
  assert.ok(appScript, 'index.html 에 앱 지도 모드 스크립트가 있다');
  for (const hash of ['#app', '#app&fps', '#fps&app', '#saver&app&debug']) assert.equal(appFlag(hash), 'map', hash);
  for (const hash of ['', '#', '#login=apple', '#apple', '#fps', '#happ', '#app=1', '#appx']) assert.equal(appFlag(hash), undefined, hash);
});

test('서버 주소: 웹은 그대로 · 앱 지도 모드는 map. 운영 주소에 붙인다', () => {
  assert.equal(APP_SERVER_ORIGIN, 'https://map.syung.novum-lab.com');
  assert.equal(serverUrl('./api/live?lines=1%ED%98%B8%EC%84%A0', false), './api/live?lines=1%ED%98%B8%EC%84%A0');
  assert.equal(serverUrl('/data/bus/routes.json', false), '/data/bus/routes.json');
  assert.equal(serverUrl('./api/live?lines=a', true), 'https://map.syung.novum-lab.com/api/live?lines=a');
  assert.equal(serverUrl('/api/bus/live?stop=1', true), 'https://map.syung.novum-lab.com/api/bus/live?stop=1');
  assert.equal(serverUrl('./edge_times.json', true), 'https://map.syung.novum-lab.com/edge_times.json');
  assert.equal(serverUrl('https://tiles.openfreemap.org/x', true), 'https://tiles.openfreemap.org/x');
  // Node 에는 document 가 없다: 앱 지도 모드가 아닌 것으로
  assert.equal(serverUrl('./api/route?x=1'), './api/route?x=1');
});

const facts = {hasStation: id => [1, 2, 3].includes(id), hasLine: line => line === '2호선', hasMode: id => ['basic', 'simcity', 'coaster'].includes(id)};
const walk = {type: 'walk', path: [[126.97, 37.56], [126.98, 37.57]]};
const ride = {type: 'ride', line: '2호선', stations: [1, 2, 3], trainNo: null};
const bus = {type: 'bus', path: [[127, 37.5], [127.01, 37.51]], route: '472'};
// ready 에 싣는 지도 상태(다리 v2) — 시험용 가짜 값
const theme = {choice: 'auto', theme: 'light', note: '지금은 낮이라 밝게'};
const prefs = {prebuild: false, saver: false, speed: 1, speedNote: '실시간', events: false, funPlaces: false, crowd: true, shadows: false};
const info = (mode = 'basic', modes = ['basic', 'simcity', 'coaster'], ride = null) => ({mode, modes, colors: {'2호선': '#00A84D'}, theme, prefs, ride});

test('앱 → 지도 메시지: 글자(JSON) · 객체 모두 받고 칸을 검사한다', () => {
  const route = parseAppMessage(JSON.stringify({type: 'showRoute', plan: {legs: [walk, ride, bus], minutes: 12}, padding: {bottom: 320}}), facts);
  assert.equal(route.ok, true);
  assert.deepEqual(route.command, {type: 'showRoute', plan: {legs: [walk, ride, bus], minutes: 12}, padding: {bottom: 320}});
  assert.deepEqual(parseAppMessage({type: 'clearRoute'}, facts), {ok: true, command: {type: 'clearRoute'}});
  assert.deepEqual(parseAppMessage({type: 'focusStation', id: 2}, facts).command, {type: 'focusStation', id: 2, zoom: null});
  assert.deepEqual(parseAppMessage({type: 'focusStation', id: 2, zoom: 16}, facts).command, {type: 'focusStation', id: 2, zoom: 16});
  assert.deepEqual(parseAppMessage({type: 'setMode', mode: 'simcity'}, facts).command, {type: 'setMode', mode: 'simcity'});
});

test('앱 → 지도 메시지: 틀린 칸은 bad_field · 모르는 type 은 unknown_type · 다리 메시지가 아니면 null', () => {
  const code = message => parseAppMessage(message, facts)?.code;
  assert.equal(code({type: 'showRoute', plan: {legs: []}}), 'bad_field');
  assert.equal(code({type: 'showRoute', plan: {legs: [{...ride, line: '없는선'}]}}), 'bad_field');
  assert.equal(code({type: 'showRoute', plan: {legs: [{...ride, stations: [1, 99]}]}}), 'bad_field');
  assert.equal(code({type: 'showRoute', plan: {legs: [{type: 'bus', path: [[1, 2]]}]}}), 'bad_field');
  assert.equal(code({type: 'showRoute', plan: {legs: [{type: 'boat'}]}}), 'bad_field');
  // 걷기 path 는 필수 · 지하철 path 는 있으면 둘 이상 · 좌표는 범위 안의 유한수
  assert.equal(code({type: 'showRoute', plan: {legs: [{type: 'walk'}, ride]}}), 'bad_field');
  assert.equal(code({type: 'showRoute', plan: {legs: [{...walk, path: [[126.97, 37.56]]}]}}), 'bad_field');
  assert.equal(code({type: 'showRoute', plan: {legs: [{...ride, path: []}]}}), 'bad_field');
  assert.equal(code({type: 'showRoute', plan: {legs: [{...ride, path: [[126.97, 37.56]]}]}}), 'bad_field');
  assert.equal(parseAppMessage({type: 'showRoute', plan: {legs: [{...ride, path: walk.path}]}}, facts).ok, true);
  for (const point of [[181, 37.5], [-181, 37.5], [127, 91], [127, -91], [127, Infinity], [NaN, 37.5], ['127', 37.5]]) {
    assert.equal(code({type: 'showRoute', plan: {legs: [{...walk, path: [walk.path[0], point]}]}}), 'bad_field', `walk ${point}`);
    assert.equal(code({type: 'showRoute', plan: {legs: [{...bus, path: [point, bus.path[1]]}]}}), 'bad_field', `bus ${point}`);
    assert.equal(code({type: 'showRoute', plan: {legs: [{...ride, path: [walk.path[0], point]}]}}), 'bad_field', `ride ${point}`);
  }
  assert.equal(parseAppMessage({type: 'showRoute', plan: {legs: [{type: 'walk', path: [[-180, -90], [180, 90]]}]}}, facts).ok, true);
  assert.equal(code({type: 'showRoute', plan: {legs: [walk]}, padding: {bottom: -1}}), 'bad_field');
  assert.equal(code({type: 'focusStation', id: 99}), 'bad_field');
  assert.equal(code({type: 'focusStation', id: '2'}), 'bad_field');
  assert.equal(code({type: 'focusStation', id: 2, zoom: 30}), 'bad_field');
  assert.equal(code({type: 'setMode', mode: 'nope'}), 'bad_field');
  assert.equal(code({type: 'flyAway'}), 'unknown_type');
  for (const other of ['not json', '{"a":1}', 42, null, {source: 'react-devtools'}]) assert.equal(parseAppMessage(other, facts), null);
});

test('다리: ready 전 명령은 not_ready, ready 뒤에는 지도에 넘기고 · 누름은 JSON 글자로 보낸다', () => {
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.receive({type: 'clearRoute'});
  assert.deepEqual(sent.pop(), {type: 'error', code: 'not_ready', message: '지도를 준비하는 중 — ready 를 받은 뒤 보낸다', request: 'clearRoute'});
  bridge.ready({showRoute: (plan, pad) => done.push(['route', plan.legs.length, pad]), clearRoute: () => done.push(['clear']),
    focusStation: (id, zoom) => done.push(['focus', id, zoom]), setMode: id => { if (id === 'coaster') throw new Error('준비 실패'); done.push(['mode', id]) }}, info());
  assert.equal(APP_BRIDGE_VERSION, 2);
  assert.deepEqual(sent.pop(), {type: 'ready', version: 2, ...info()});
  bridge.receive(JSON.stringify({type: 'showRoute', plan: {legs: [ride]}}));
  bridge.receive({type: 'focusStation', id: 3});
  bridge.receive({type: 'setMode', mode: 'simcity'});
  assert.deepEqual(done, [['route', 1, {}], ['focus', 3, null], ['mode', 'simcity']]);
  const quiet = console.error;console.error = () => {};
  try { bridge.receive({type: 'setMode', mode: 'coaster'}) } finally { console.error = quiet }
  assert.deepEqual(sent.pop(), {type: 'error', code: 'failed', message: '준비 실패', request: 'setMode'});
  bridge.receive({type: 'focusStation', id: 99});
  assert.equal(sent.pop().code, 'bad_field');

  bridge.stationTap({id: 2, name: '을지로입구', lat: 37.566, lon: 126.982, lines: [{name: '2호선', code: 'GTFS'}], express: []});
  assert.deepEqual(sent.pop(), {type: 'stationTap', station: {id: 2, name: '을지로입구', lines: ['2호선'], lat: 37.566, lon: 126.982}});
  bridge.trainTap({id: '2호선:2045', t: {line: '2호선', trainNo: '2045', station: '시청', destination: '성수', direction: '내선', status: '도착', express: false, last: true, receivedAt: '2026-10-30 13:00:00', etaSeconds: 30}});
  assert.deepEqual(sent.pop(), {type: 'trainTap', train: {id: '2호선:2045', line: '2호선', trainNo: '2045', station: '시청', destination: '성수', direction: '내선', status: '도착', express: false, last: true, receivedAt: '2026-10-30 13:00:00'}});
  bridge.modeChanged('simcity');
  assert.deepEqual(sent.pop(), {type: 'modeChanged', mode: 'simcity'});
  assert.equal(sent.length, 0);
});

test('다리: iOS(window) · Android(document) 의 message 이벤트를 한 번씩만 받는다', () => {
  const win = new EventTarget(), doc = new EventTarget(), done = [];
  const bridge = createAppBridge({facts, post: () => {}, targets: {window: win, document: doc}});
  bridge.ready({showRoute() {}, clearRoute: () => done.push('clear'), focusStation() {}, setMode() {}}, info('basic', ['basic']));
  win.dispatchEvent(new MessageEvent('message', {data: '{"type":"clearRoute"}'}));
  doc.dispatchEvent(new MessageEvent('message', {data: '{"type":"clearRoute"}'}));
  assert.deepEqual(done, ['clear', 'clear']);
});

test('다리 v2 앱 → 지도: 새 명령의 칸 검사', () => {
  const ok = message => parseAppMessage(message, facts);
  const code = message => parseAppMessage(message, facts)?.code;
  assert.deepEqual(ok({type: 'setTheme', choice: 'dark'}).command, {type: 'setTheme', choice: 'dark'});
  assert.deepEqual(ok({type: 'setPadding', bottom: 0}).command, {type: 'setPadding', bottom: 0});
  for (const type of ['watchTrain', 'followTrain', 'followBus']) assert.deepEqual(ok({type, id: '2호선:2045'}).command, {type, id: '2호선:2045'});
  for (const type of ['unwatchTrain', 'stopFollow', 'stopRide', 'closeBus', 'busRefresh', 'closeShops']) assert.deepEqual(ok({type}).command, {type});
  assert.deepEqual(ok({type: 'startRide', id: 'x', seat: {car: 1, row: 2, side: -1}}).command, {type: 'startRide', id: 'x', seat: {car: 1, row: 2, side: -1}});
  assert.deepEqual(ok({type: 'setPref', key: 'saver', value: true}).command, {type: 'setPref', key: 'saver', value: true});
  assert.deepEqual(ok({type: 'setPref', key: 'speed', value: 20}).command, {type: 'setPref', key: 'speed', value: 20});
  assert.deepEqual(ok({type: 'setPref', key: 'funPlaces', value: true}).command, {type: 'setPref', key: 'funPlaces', value: true});   // 즐길 곳 층(2026-12-22 더하기만)
  assert.deepEqual(ok({type: 'setPref', key: 'events', value: true}).command, {type: 'setPref', key: 'events', value: true});   // 문화행사 층(2026-11-29 더하기만)
  assert.deepEqual(ok({type: 'setPref', key: 'crowd', value: false}).command, {type: 'setPref', key: 'crowd', value: false});   // 혼잡도 층(2026-12-01 더하기만)
  assert.deepEqual(ok({type: 'setPref', key: 'shadows', value: false}).command, {type: 'setPref', key: 'shadows', value: false});   // 해 그림자(2026-12-13 더하기만)
  assert.deepEqual(ok({type: 'skyOpen', open: false}).command, {type: 'skyOpen', open: false});
  assert.deepEqual(ok({type: 'busRoute', routeId: '100100118'}).command, {type: 'busRoute', routeId: '100100118'});
  assert.deepEqual(ok({type: 'busStopView', what: 'follow'}).command, {type: 'busStopView', what: 'follow'});
  for (const bad of [
    {type: 'setTheme', choice: 'night'}, {type: 'setPadding', bottom: -5}, {type: 'setPadding'},
    {type: 'watchTrain', id: ''}, {type: 'followTrain', id: 3}, {type: 'followBus'},
    {type: 'startRide', id: 'x'}, {type: 'startRide', id: 'x', seat: {car: 0, row: 1, side: 1}}, {type: 'startRide', id: 'x', seat: {car: 1, row: 1.5, side: 1}},
    {type: 'startRide', id: 'x', seat: {car: 1, row: 1, side: 0}},
    {type: 'setPref', key: 'prebuild', value: 'on'}, {type: 'setPref', key: 'events', value: 'on'}, {type: 'setPref', key: 'funPlaces', value: 1}, {type: 'setPref', key: 'crowd', value: 1}, {type: 'setPref', key: 'speed', value: 3}, {type: 'setPref', key: 'volume', value: 1},
    {type: 'skyOpen', open: 1}, {type: 'busRoute'}, {type: 'busStopView', what: 'map'},
  ]) {
    const result = ok(bad);
    assert.equal(result.code, 'bad_field', JSON.stringify(bad));
    assert.equal(result.request, bad.type);
  }
  assert.equal(code({type: 'watchBus', id: 'x'}), 'unknown_type');
});

test('다리 v2: 지도에 없는 일은 failed · 있는 일은 그대로 넘긴다', () => {
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {},
    startRide: (id, seat) => done.push(['ride', id, seat]), setPref: (key, value) => done.push([key, value]), busStopView: what => done.push(['stop', what])}, info());
  sent.length = 0;
  bridge.receive({type: 'startRide', id: 'a', seat: {car: 2, row: 3, side: 1}});
  bridge.receive({type: 'setPref', key: 'speed', value: 5});
  bridge.receive({type: 'setPref', key: 'events', value: true});
  bridge.receive({type: 'setPref', key: 'crowd', value: false});
  bridge.receive({type: 'busStopView', what: 'route'});
  assert.deepEqual(done, [['ride', 'a', {car: 2, row: 3, side: 1}], ['speed', 5], ['events', true], ['crowd', false], ['stop', 'route']]);
  const quiet = console.error;console.error = () => {};
  try { bridge.receive({type: 'skyOpen', open: true}) } finally { console.error = quiet }
  assert.equal(sent.pop().code, 'failed');
  assert.equal(sent.length, 0);
});

test('다리 v2 지도 → 앱: 같은 값은 다시 안 보내고 · ready 전에는 마지막 값만 들고 있다', () => {
  const sent = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  const sky = {layers: {back: '<svg/>', sun: '', front: ''}, temp: null, sunset: '18:20', sunrise: '06:40', night: false, label: null, motion: {clouds: null, fall: null, trainSpeed: 1}};
  bridge.sky({...sky, sunset: '18:19'});
  bridge.sky(sky);
  bridge.followChanged('2호선:2045');
  bridge.trainUpdate({id: 'x', dest: '성수행', now: '', raw: null, ride: null});   // ready 전 열차 · 버스 자료는 버린다
  bridge.busTap({}, {kind: 'stop', id: '1'});
  bridge.eventTap({name: 'x', category: '', venue: '', date: '', free: true, fee: '', link: '', image: '', walk: null});
  assert.equal(sent.length, 0);
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  assert.deepEqual(sent.map(message => message.type), ['ready', 'sky', 'followChanged']);
  assert.deepEqual(sent[1], {type: 'sky', ...sky});
  assert.deepEqual(sent[2], {type: 'followChanged', id: '2호선:2045'});
  sent.length = 0;
  // ready 에 실은 테마 · 내 설정과 같으면 안 보낸다
  bridge.themeChanged(theme);
  bridge.prefsChanged(prefs);
  bridge.sky(sky);
  bridge.followChanged('2호선:2045');
  assert.equal(sent.length, 0);
  bridge.themeChanged({...theme, choice: 'dark', theme: 'dark'});
  bridge.prefsChanged({...prefs, saver: true});
  bridge.followChanged(null);
  bridge.rideChanged({riding: true, id: 'a', text: '시청 → 을지로입구'});
  bridge.rideChanged({riding: true, id: 'a', text: '시청 → 을지로입구'});
  assert.deepEqual(sent, [
    {type: 'themeChanged', choice: 'dark', theme: 'dark', note: theme.note},
    {type: 'prefsChanged', prefs: {...prefs, saver: true}},
    {type: 'followChanged', id: null},
    {type: 'rideChanged', riding: true, id: 'a', text: '시청 → 을지로입구'},
  ]);
  sent.length = 0;
  // 열차 시트 자료는 1초마다 늘 보낸다
  const update = {id: 'a', dest: '성수행', now: '시청 도착', raw: null, ride: {cars: 10, rows: 3, seat: {car: 1, row: 1, side: 1}}};
  bridge.trainUpdate(update);
  bridge.trainUpdate(update);
  bridge.trainGone('a');
  assert.deepEqual(sent, [{type: 'trainUpdate', ...update}, {type: 'trainUpdate', ...update}, {type: 'trainGone', id: 'a'}]);
});

test('다리 v2 버스: 누름은 늘 · 바뀜은 다를 때만 · 닫힘은 열려 있을 때만', () => {
  const sent = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  sent.length = 0;
  const selection = {kind: 'stop', id: '12345'}, view = {kind: 'stop', title: '시청앞'};
  bridge.busClosed();
  bridge.busUpdate(view, selection);
  assert.equal(sent.length, 0);
  bridge.busTap(view, selection);
  bridge.busUpdate(view, selection);
  bridge.busUpdate({...view, title: '시청앞 · 덕수궁'}, selection);
  bridge.busTap(view, selection);
  bridge.busClosed();
  bridge.busClosed();
  assert.deepEqual(sent, [
    {type: 'busTap', view, selection},
    {type: 'busUpdate', view: {...view, title: '시청앞 · 덕수궁'}, selection},
    {type: 'busTap', view, selection},
    {type: 'busClosed'},
  ]);
});

test('다리 v2 status: 줄여 보내되 마지막 값은 늦게라도 보낸다', async () => {
  const sent = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  sent.length = 0;
  const live = {state: 'ok', text: '실시간 12대'};
  bridge.status({zoom: 12, live});
  bridge.status({zoom: 12.5, live});
  bridge.status({zoom: 13, live});
  assert.deepEqual(sent, [{type: 'status', zoom: 12, live}]);
  await new Promise(resolve => setTimeout(resolve, STATUS_GAP_MS + 50));
  assert.deepEqual(sent, [{type: 'status', zoom: 12, live}, {type: 'status', zoom: 13, live}]);
});

// 지도 빈 곳 누르기: 본체의 click 처리 · live.appMode 와 시트의 sheetBusy 를 글자로 잘라 함께 돌린다(sheet.mts 는 .tsx 를 불러 Node 가 직접 못 읽는다)
const runtimeSource = stripTypeScriptTypes(fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8'));
const sheetSource = stripTypeScriptTypes(fs.readFileSync(new URL('../web/ui/sheet.mts', import.meta.url), 'utf8'));
function sliceBetween(source, start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `표지를 찾지 못했다: ${start}`);
  return source.slice(from, to + end.length);
}
const emptyTapSource = sliceBetween(runtimeSource, "map.on('click',e=>{showCrowdTip(null);if(rider.ride)return;", 'showCrowdTip({view,lngLat:e.lngLat})}});');
const appModeGetter = sliceBetween(runtimeSource, 'get appMode(){', '}');
const sheetBusySource = sliceBetween(sheetSource, 'function sheetBusy()', '\n');
function tapEmptyMap({app, hidden = true, following = null, followBus = null, selection = null, followView = false, journey = false, sign = null, tapped = [], crowd = null, tips = [], building = false, buildingTaps = [], centerPin = false, sheetOpen = !hidden, eventTaps = []}) {
  const closed = [];
  const context = vm.createContext({
    appBridge: app ? {mapTap: () => eventTaps.push('앱')} : null, eventSheet: {fold: () => eventTaps.push('웹')}, centerPin, sheet: {hidden, classList: {contains: () => sheetOpen}},   // eventTaps: 행사 시트를 머리만 남기게 했나
    following, followBus, sheetBody: {querySelector: () => (journey ? {} : null)},
    busLayer: {selection, followView: () => followView, selectAt: () => false},
    rider: {ride: null}, map: {on: (_name, handler) => { context.tap = handler; }, queryRenderedFeatures: () => []},
    openEvent: () => false,   // 문화행사 층(꺼짐 — 누른 행사 없음)
    pickTrain: () => null, closeSheet: () => closed.push('closed'), rideAlong: {active: false},   // 타고 가기 중이 아님(정류장 누르기 막기와 상관없는 시험)
    signStation: () => sign, tapStation: station => tapped.push(station.name),   // sign: 누른 자리의 역 이름표(없으면 null)
    crowdLayer: {tapAt: () => crowd}, showCrowdTip: on => tips.push(on && on.view.name),   // crowd: 누른 자리의 칠한 혼잡 영역 한 줄(없으면 null) · tips: 말풍선 기록(null = 닫기)
    buildingShops: {tap: () => { buildingTaps.push('tap'); return building }},   // building: 누른 자리 건물 · 지하상가 가게 시트를 열었나 · buildingTaps: 물어본 기록
  });
  vm.runInContext(`var live={${appModeGetter},get busLayer(){return busLayer}};${sheetBusySource}\n${emptyTapSource}`, context);
  context.tap({point: {x: 1, y: 1}, lngLat: {lng: 127, lat: 37.5}});
  return closed.length === 1;
}

test('앱 지도 모드: 웹 시트가 숨어 있어도 따라가기 · 버스 선택 중이면 빈 곳을 눌러도 풀지 않는다', () => {
  assert.equal(tapEmptyMap({app: true, following: 'train-1'}), false);
  assert.equal(tapEmptyMap({app: true, followBus: 'bus-1'}), false);
  assert.equal(tapEmptyMap({app: true, selection: {kind: 'bus', id: 'bus-1'}}), false);
  assert.equal(tapEmptyMap({app: true, selection: {kind: 'stop', id: 'stop-1'}, followView: true}), false);
});

test('앱 지도 모드: 따라가기도 버스도 아니면 빈 곳을 누르면 푼다(정류장 · 노선 선택, 고른 것 없음)', () => {
  assert.equal(tapEmptyMap({app: true}), true);
  assert.equal(tapEmptyMap({app: true, selection: {kind: 'stop', id: 'stop-1'}}), true);
  assert.equal(tapEmptyMap({app: true, selection: {kind: 'route', id: 'route-1'}}), true);
});

test('건물 누르기: 가게 시트를 열면 시트를 닫지 않고, 하는 중인 시트(길찾기 · 따라가기)가 있거나 지도에서 고르는 중이면 건물을 묻지 않는다 · 앱도 같다', () => {
  const taps = [];
  assert.equal(tapEmptyMap({app: false, building: true, buildingTaps: taps}), false);
  assert.deepEqual(taps, ['tap']);
  const busyTaps = [];
  assert.equal(tapEmptyMap({app: false, hidden: false, journey: true, building: true, buildingTaps: busyTaps}), false);
  assert.deepEqual(busyTaps, [], '길찾기 시트 위에 건물 시트를 덮지 않는다');
  assert.equal(tapEmptyMap({app: false, building: false}), true, '건물 시트가 없으면 전처럼 빈 곳 누름');
  const appTaps = [];
  assert.equal(tapEmptyMap({app: true, building: true, buildingTaps: appTaps}), false, '앱 지도 모드에서도 가게 시트를 연다(2026-12-17)');
  assert.deepEqual(appTaps, ['tap']);
  const skipped = [];
  tapEmptyMap({app: true, following: 'train-1', building: true, buildingTaps: skipped});
  tapEmptyMap({app: true, centerPin: true, building: true, buildingTaps: skipped});
  assert.deepEqual(skipped, [], '앱이 열차를 따라가거나 지도에서 고르는 중이면 묻지 않는다');
});

test('일반 웹: 빈 곳 누르기는 그대로 — 시트가 숨어 있으면 닫기로 가고, 열려 있으면 하는 중인 시트만 둔다', () => {
  assert.equal(tapEmptyMap({app: false, hidden: true, selection: {kind: 'bus', id: 'bus-1'}}), true);
  assert.equal(tapEmptyMap({app: false, hidden: true, following: 'train-1'}), true);
  assert.equal(tapEmptyMap({app: false, hidden: false, following: 'train-1'}), false);
  assert.equal(tapEmptyMap({app: false, hidden: false, followBus: 'bus-1'}), false);
  assert.equal(tapEmptyMap({app: false, hidden: false, selection: {kind: 'bus', id: 'bus-1'}}), false);
  assert.equal(tapEmptyMap({app: false, hidden: false, journey: true}), false);
  assert.equal(tapEmptyMap({app: false, hidden: false}), true);
});

test('역 이름표를 누르면 그 역을 연다 — 아래 열차 · 버스 고르기와 빈 곳 닫기로 가지 않는다(사용성 조사 #2)', () => {
  const tapped = [];
  assert.equal(tapEmptyMap({app: false, sign: {id: 104, name: '서울'}, tapped}), false);
  assert.deepEqual(tapped, ['서울']);
});

// 첫 방문 위치: 본체의 첫 방문 위치 구간을 글자로 잘라 돌린다(앱 지도 모드도 웹과 같다 — 2026-12-02 「동의하면 gps 바로 켜서 내 위치」)
const firstVisitSource = sliceBetween(runtimeSource, "map.once('load',()=>{\n  if(!navigator.geolocation", '\n});');
async function loadAndCountAsks({app, consent = true}) {
  let asks = 0, onLoad = null;
  const context = vm.createContext({
    appMapMode: () => app, navigator: {geolocation: {getCurrentPosition: () => { asks++; }}}, locationConsent: {ensureQuietly: async () => consent},
    map: {once: (_name, handler) => { onLoad = handler; }}, geolocate: {trigger() {}}, METRO_AREA: [126.3, 36.8, 127.9, 38.3], autoLocating: false,
  });
  vm.runInContext(firstVisitSource, context);
  onLoad();
  await new Promise(done => setTimeout(done, 0));
  return asks;
}

test('앱 지도 모드: 웹과 같이 동의 뒤에 위치를 묻는다(navigator.geolocation 은 앱 대역 — 웹뷰 권한 창 없음) · 취소면 묻지 않는다', async () => {
  assert.equal(await loadAndCountAsks({app: true}), 1);
  assert.equal(await loadAndCountAsks({app: true, consent: false}), 0);
});

test('일반 웹: 첫 방문은 동의 시트 뒤에 위치를 묻는다 — 동의하면 한 번 · 취소면 묻지 않는다', async () => {
  assert.equal(await loadAndCountAsks({app: false}), 1);
  assert.equal(await loadAndCountAsks({app: false, consent: false}), 0);
});

// 안내 글 자리: 앱 시트 · 막대 위로, 위쪽은 앱 첫 줄 아래로(앱 값은 app/src/components/edges.ts · SearchBar · Sheet)
const css = fs.readFileSync(new URL('../web/syung.css', import.meta.url), 'utf8');

test('appNoticeLift: 시트는 그 위로 8px, 경로 막대는 앱이 잡아 둔 자리(showRoute padding) — 큰 쪽', () => {
  assert.equal(appNoticeLift(0, 0), 0);
  assert.equal(appNoticeLift(300, 0), 308);
  assert.equal(appNoticeLift(0, 174), 174);
  assert.equal(appNoticeLift(100, 174), 174);
  assert.equal(appNoticeLift(300, 174), 308);
});

test('앱 지도 모드 CSS: 위쪽은 앱 첫 줄(edges.ts topRowOf) 아래 52(높이 44 + 8), 지도 출처는 앱 검색 막대 아래, 웹 자리는 그대로, 아래 글은 시트 · 막대 값을 따르되 길찾기 단추 위가 바닥', () => {
  const edges = fs.readFileSync(new URL('../app/src/components/edges.ts', import.meta.url), 'utf8');
  assert.match(edges, /Math\.max\(24, insets\.top - 3\) : insets\.top \+ 12/);   // 앱 식이 바뀌면 아래 --app-row 도 함께
  assert.match(edges, /Math\.max\(22, insets\.bottom\) : insets\.bottom \+ 22/);   // 앱 식이 바뀌면 아래 지도 출처 자리도 함께
  assert.ok(css.includes('html[data-app=map]{--app-row:max(24px,calc(var(--safe-top) - 3px),calc(var(--app-inset-top,0px) + 12px))}'));
  assert.ok(css.includes('html[data-app=map] .maplibregl-ctrl-top-right{top:calc(var(--app-row) + 42px)}'));   // 단추 바깥 10 을 더해 52
  assert.ok(css.includes('html[data-app=map] .live-notice{top:calc(var(--app-row) + 52px)!important}'));
  assert.ok(css.includes('html[data-app=map] .maplibregl-ctrl.maplibregl-ctrl-attrib{margin-bottom:max(3px,calc(var(--safe-bottom) - 18px),calc(var(--app-inset-bottom,0px) + 3px))!important'));
  assert.match(html, /\.maplibregl-ctrl-top-right\{top:4px;right:0\}/);
  assert.match(css, /^\.maplibregl-ctrl-top-right\{top:calc\(56px \+ var\(--safe-top\)\)\}/m);   // 메뉴 단추(14 + 44) + 8 = 66 에서 단추 바깥 10 을 뺀 값
  assert.match(css, /^\.maplibregl-ctrl-top-right \.maplibregl-ctrl\{margin:10px 10px 0 0\}/m);
  assert.equal(Number(css.match(/^\.live-notice\{top:calc\((\d+)px \+ var\(--safe-top\)\)!important/m)?.[1]), 14 + 44 + 8);
  assert.match(css, /html\[data-app=map\] \.bus-notice\{bottom:max\(124px,var\(--app-notice-lift,0px\)\)\}/);
});

test('본체: setPadding · showRoute · clearRoute 가 아래 글 자리를 고친다(일반 웹에는 이 값을 쓰는 규칙이 없다)', () => {
  assert.match(runtimeSource, /setPadding:\(bottom\s*\)=>\{appPad=bottom;appSheetLift=bottom;liftAppNotice\(\);/);
  assert.match(runtimeSource, /showRoute:\(plan,pad\)=>\{ticketRoute\.show\(plan,\{bottom:pad\.bottom\?\?110,right:pad\.right\?\?40\}\);appRouteLift=pad\.bottom\?\?110;liftAppNotice\(\)\}/);
  assert.match(runtimeSource, /clearRoute:\(\)=>\{clearRoute\(\);refreshLive\(\);appRouteLift=0;liftAppNotice\(\)\}/);
  assert.equal(css.match(/--app-notice-lift/g).length, 1);
  assert.match(css.split('\n').find(line => line.includes('--app-notice-lift')), /^html\[data-app=map\] /);
});

// 화면 가장자리 여백(2026-12-09 더하기만): Android 웹뷰는 env(safe-area-inset-*) 가 0 이라 앱이 setInsets 로 넘긴다
test('다리 setInsets: 네 쪽 모두 0 이상의 수만 받아 본체에 넘긴다', () => {
  const ok = message => parseAppMessage(message, facts);
  assert.deepEqual(ok({type: 'setInsets', top: 24, bottom: 48, left: 0, right: 0}).command, {type: 'setInsets', insets: {top: 24, bottom: 48, left: 0, right: 0}});
  for (const bad of [{type: 'setInsets'}, {type: 'setInsets', top: 0, bottom: -1, left: 0, right: 0}, {type: 'setInsets', top: 0, bottom: 48, left: 0}, {type: 'setInsets', top: '0', bottom: 48, left: 0, right: 0}]) {
    assert.equal(ok(bad).code, 'bad_field', JSON.stringify(bad));
  }
  const got = [];
  const bridge = createAppBridge({facts, post: () => {}});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, setInsets: insets => got.push(insets)}, info());
  bridge.receive({type: 'setInsets', top: 24, bottom: 48, left: 0, right: 0});
  assert.deepEqual(got, [{top: 24, bottom: 48, left: 0, right: 0}]);
});

test('안전 영역 CSS: env() 는 --safe-* 정의에서만 · --safe-* 는 env() 와 앱 값(--app-inset-*) 중 큰 쪽 · 본체 setInsets 가 앱 값을 html 에 넣는다', () => {
  for (const side of ['top', 'bottom', 'left', 'right']) {
    assert.ok(css.includes(`--safe-${side}:max(env(safe-area-inset-${side},0px),var(--app-inset-${side},0px))`), side);
  }
  assert.equal(css.replace(/\/\*[\s\S]*?\*\//g, '').match(/env\(safe-area-inset-/g).length, 4, '다른 곳은 env() 를 직접 쓰지 않는다');
  assert.match(runtimeSource, /setInsets:\(insets\s*\)=>\{const root=document\.documentElement\.style;for\(const \[side,px\] of Object\.entries\(insets\)\)root\.setProperty\(`--app-inset-\$\{side\}`,`\$\{px\}px`\)\}/);
});

// 문화행사 층(2026-11-29 더하기만): 앱 지도 모드에서 누르면 웹 정보창 대신 eventTap — 같은 행사를 또 눌러도 늘 보낸다
test('다리 eventTap: ready 뒤 누를 때마다 보낸다', () => {
  const sent = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  sent.length = 0;
  const event = {name: '겨울 사진전', category: '전시/미술', venue: '구민회관', date: '2026-11-20~2026-12-31', free: false, fee: '1만원', link: 'https://culture.seoul.go.kr/x', image: '', walk: null, lat: 37.5, lng: 127.03};
  bridge.eventTap(event);
  bridge.eventTap(event);
  assert.deepEqual(sent, [{type: 'eventTap', event}, {type: 'eventTap', event}]);
  assert.match(runtimeSource, /if\(appBridge\)\{appBridge\.eventTap\(eventTapInfo\(event\)\);return true\}/);
});

// 문화행사 앱 네이티브(2026-11-30 더하기만 · version 2 그대로): 분류 거르기 · 그 자리로 옮기기 · 지도 가운데 묻기
test('다리 행사: setEventKind · focusPoint · askView 칸 검사', () => {
  const ok = message => parseAppMessage(message, facts);
  assert.deepEqual([...EVENT_KIND_IDS], EVENT_KINDS.map(kind => kind.id));   // 행사 층의 칸과 같은 차례
  for (const kind of EVENT_KIND_IDS) assert.deepEqual(ok({type: 'setEventKind', kind}).command, {type: 'setEventKind', kind});
  assert.equal(FOCUS_POINT_ZOOM, 15);
  assert.deepEqual(ok({type: 'focusPoint', lat: 37.5, lng: 127.03}).command, {type: 'focusPoint', lat: 37.5, lng: 127.03, zoom: 15});
  assert.deepEqual(ok({type: 'focusPoint', lat: 37.5, lng: 127.03, zoom: 17}).command, {type: 'focusPoint', lat: 37.5, lng: 127.03, zoom: 17});
  assert.deepEqual(ok({type: 'askView'}).command, {type: 'askView'});
  for (const bad of [
    {type: 'setEventKind'}, {type: 'setEventKind', kind: 'etc'}, {type: 'setEventKind', kind: '전시'}, {type: 'setEventKind', kind: 'toString'},
    {type: 'focusPoint', lat: 37.5}, {type: 'focusPoint', lat: '37.5', lng: 127}, {type: 'focusPoint', lat: 91, lng: 127}, {type: 'focusPoint', lat: 37.5, lng: 181},
    {type: 'focusPoint', lat: 37.5, lng: 127, zoom: 3}, {type: 'focusPoint', lat: 37.5, lng: 127, zoom: null}, {type: 'focusPoint', lat: NaN, lng: 127},
  ]) {
    const result = ok(bad);
    assert.equal(result.code, 'bad_field', JSON.stringify(bad));
    assert.equal(result.request, bad.type);
  }
});

test('다리 행사: 받은 명령을 넘기고 askView 는 물을 때마다 view 로 답한다', () => {
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.receive({type: 'askView'});
  assert.deepEqual(sent.pop(), {type: 'error', code: 'not_ready', message: '지도를 준비하는 중 — ready 를 받은 뒤 보낸다', request: 'askView'});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {},
    setEventKind: kind => done.push(['kind', kind]), focusPoint: (lat, lng, zoom) => done.push(['focus', lat, lng, zoom]),
    view: () => ({lat: 37.56, lng: 126.97, zoom: 14.2, extra: 1})}, info());
  sent.length = 0;
  bridge.receive(JSON.stringify({type: 'setEventKind', kind: 'film'}));
  bridge.receive({type: 'focusPoint', lat: 37.5, lng: 127.03});
  bridge.receive({type: 'askView'});
  bridge.receive({type: 'askView'});
  assert.deepEqual(done, [['kind', 'film'], ['focus', 37.5, 127.03, 15]]);
  assert.deepEqual(sent, [{type: 'view', lat: 37.56, lng: 126.97, zoom: 14.2}, {type: 'view', lat: 37.56, lng: 126.97, zoom: 14.2}]);
  // 옛 지도(일을 안 넘김)는 failed
  const old = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  old.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  sent.length = 0;
  const quiet = console.error;console.error = () => {};
  try { for (const type of ['setEventKind', 'askView']) old.receive({type, kind: 'all'}) } finally { console.error = quiet }
  assert.deepEqual(sent.map(message => [message.code, message.request]), [['failed', 'setEventKind'], ['failed', 'askView']]);
});

// 명소 묶음(2026-12-23 더하기만 · version 2 그대로): 앱이 고른 묶음대로 지도 점을 거른다
test('다리 명소: setSightGroup 칸 검사 · 넘기기 · 옛 지도는 failed', () => {
  assert.deepEqual([...SIGHT_GROUP_IDS], SIGHT_GROUPS.map(group => group.id));   // 명소 층의 묶음과 같은 차례
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, setSightGroup: group => done.push(group)}, info());
  sent.length = 0;
  for (const group of SIGHT_GROUP_IDS) bridge.receive(JSON.stringify({type: 'setSightGroup', group}));
  assert.deepEqual(done, [...SIGHT_GROUP_IDS]);
  assert.deepEqual(sent, []);
  for (const bad of [{}, {group: null}, {group: 'museum'}, {group: '역사'}, {group: 'toString'}, {kind: 'park'}]) {
    const result = parseAppMessage({type: 'setSightGroup', ...bad}, facts);
    assert.deepEqual([result.code, result.request], ['bad_field', 'setSightGroup'], JSON.stringify(bad));
  }
  const old = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  old.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  sent.length = 0;
  const quiet = console.error;console.error = () => {};
  try { old.receive({type: 'setSightGroup', group: 'all'}) } finally { console.error = quiet }
  assert.deepEqual(sent.map(message => [message.code, message.request]), [['failed', 'setSightGroup']]);
  assert.match(runtimeSource, /setSightGroup:\(group\s*\)=>\{if\(!funLayer\)throw Error\([^)]*\);funLayer\.setGroup\(group\)\}/);
});

// 길찾기 고른 곳 새싹이(2026-12-04 더하기만 · version 2 그대로 — 올리면 옛 앱이 「판이 달라요」를 띄운다): 앱이 고른 곳에 찍고(lat · lng) 좌표 없이 보내면 지운다 — 웹 길찾기 setPlaceMarker 와 같은 그림
test('다리 새싹이: placeMarker 칸 검사 · 넘기기 · 옛 지도는 failed', () => {
  const ok = message => parseAppMessage(message, facts);
  assert.deepEqual(ok({type: 'placeMarker', lat: 37.5, lng: 127.03}).command, {type: 'placeMarker', at: [127.03, 37.5]});
  assert.deepEqual(ok({type: 'placeMarker'}).command, {type: 'placeMarker', at: null});
  for (const bad of [
    {type: 'placeMarker', lat: 37.5}, {type: 'placeMarker', lng: 127}, {type: 'placeMarker', lat: '37.5', lng: 127},
    {type: 'placeMarker', lat: 91, lng: 127}, {type: 'placeMarker', lat: 37.5, lng: 181}, {type: 'placeMarker', lat: NaN, lng: 127},
  ]) {
    const result = ok(bad);
    assert.equal(result.code, 'bad_field', JSON.stringify(bad));
    assert.equal(result.request, 'placeMarker');
  }
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, placeMarker: at => done.push(at)}, info());
  bridge.receive({type: 'placeMarker', lat: 37.5, lng: 127.03});
  bridge.receive({type: 'placeMarker'});
  assert.deepEqual(done, [[127.03, 37.5], null]);
  const old = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  old.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  sent.length = 0;
  const quiet = console.error;console.error = () => {};
  try { old.receive({type: 'placeMarker'}) } finally { console.error = quiet }
  assert.deepEqual(sent.map(message => [message.code, message.request]), [['failed', 'placeMarker']]);
  // 본체: 웹 길찾기와 같은 placeMarker 값을 쓴다(overlay 가 지도 방향 · 기울기를 따라 그린다)
  assert.match(runtimeSource, /placeMarker:\(at[^)]*\)=>\{placeMarker=at;trainFrameSoon\(0\)\}/);   // 본체는 타입을 걷어 내고 읽는다(타입 자리는 공백)
});

test('본체: 앱 지도 모드면 웹 행사 칸 줄 · 목록 · 창을 안 띄우고 행사 일 셋을 넘긴다', () => {
  assert.match(runtimeSource, /function drawEvents\(\)\{if\(appMapMode\(\)\)return;/);
  assert.match(runtimeSource, /function drawKindBar\(\)\{if\(appBridge\)return;/);
  assert.match(runtimeSource, /function showEventModal\(event\s*\)\{if\(appBridge\)return;/);
  assert.match(runtimeSource, /setEventKind:\(kind\s*\)=>\{if\(!eventLayer\)throw Error\([^)]*\);eventLayer\.setKind\(kind\)\}/);
  assert.match(runtimeSource, /focusPoint:\(lat\s*,lng\s*,zoom\s*\)=>\{map\.flyTo\(\{center:\[lng,lat\],zoom\}\)\}/);
  assert.match(runtimeSource, /view:\(\)=>\{const center=map\.getCenter\(\);return \{lat:center\.lat,lng:center\.lng,zoom:map\.getZoom\(\)\}\}/);
  assert.match(css, /^html\[data-app=map\] \.event-kind-float\{display:none\}/m);
});

test('본체: 「문화 · 명소」 — setPref events 하나로 행사 · 즐길 곳이 같이 켜지고, 끄거나 가게 종류를 고르면 같이 꺼진다(웹 · 앱 지도 모드 같음)', () => {
  const from = runtimeSource.indexOf('function setEvents('), to = runtimeSource.indexOf('const kindBarBox=', from);
  assert.ok(from > 0 && to > from);
  for (const app of [false, true]) {
    const sent = [], layers = {events: false, fun: false};
    let closed = 0;
    const run = vm.runInNewContext(`(() => {let eventsOn=false,eventsFailed=false;${runtimeSource.slice(from, to)};return {setEvents,setFunPlaces,setShopKind};})()`, {
      appMapMode: () => app, shopList: null, menu: {press() {}}, sheet: {classList: {contains: () => false}}, closeSheet() {}, eventSheet: null, sheetBody: null,
      eventLayer: {setKind() {}, setEnabled: on => { layers.events = on; }}, funLayer: {setGroup() {}, setEnabled: on => { layers.fun = on; }}, closeFunPlace: () => { closed++; },
      drawKindBar() {}, drawEvents() {}, prefsState: () => ({...layers}), appBridge: {prefsChanged: state => sent.push(state)},
    });
    run.setEvents(true);
    assert.deepEqual([layers, sent.at(-1)], [{events: true, fun: true}, {events: true, fun: true}], `app=${app}`);
    run.setEvents(false);
    assert.deepEqual([layers, closed], [{events: false, fun: false}, 1], '끄면 장소 창도 닫는다');
    run.setEvents(true);run.setShopKind('cafe');
    assert.deepEqual(sent.at(-1), {events: false, fun: false}, '가게 종류를 고르면 둘 다');
    run.setEvents(true);run.setFunPlaces(true);
    assert.deepEqual(layers, {events: false, fun: true}, 'setPref funPlaces 는 즐길 곳만');
  }
});

test('다리 타고 가기: rideBegin · rideAct 칸 검사(act 는 허용 목록 · value 는 answer · fix · pick 만)', () => {
  assert.deepEqual(parseAppMessage({type: 'rideBegin', to: ' 잠실 '}, facts), {ok: true, command: {type: 'rideBegin', to: '잠실', from: null}});
  assert.deepEqual(parseAppMessage({type: 'rideBegin', to: '잠실', from: ' 성수역 '}, facts).command, {type: 'rideBegin', to: '잠실', from: '성수역'}, 'from(출발 이름)은 선택 칸');
  assert.deepEqual(parseAppMessage({type: 'rideBegin', to: '잠실', from: '  '}, facts).command, {type: 'rideBegin', to: '잠실', from: null});
  for (const act of ['close', 'detour', 'follow', 'played']) assert.deepEqual(parseAppMessage({type: 'rideAct', act, value: 'x'}, facts), {ok: true, command: {type: 'rideAct', act}});
  assert.deepEqual(parseAppMessage({type: 'rideAct', act: 'answer', value: 'not_rode'}, facts).command, {type: 'rideAct', act: 'answer', value: 'not_rode'});
  for (const value of ['boarded', 'missed', 'other', 'stay', 'undo']) assert.deepEqual(parseAppMessage({type: 'rideAct', act: 'fix', value}, facts).command, {type: 'rideAct', act: 'fix', value});
  assert.deepEqual(parseAppMessage({type: 'rideAct', act: 'pick', value: '2:2034'}, facts).command, {type: 'rideAct', act: 'pick', value: '2:2034'});
  for (const bad of [
    {type: 'rideBegin'}, {type: 'rideBegin', to: '  '}, {type: 'rideBegin', to: 3}, {type: 'rideBegin', to: '잠실', from: 3},
    {type: 'rideAct'}, {type: 'rideAct', act: 'stop'}, {type: 'rideAct', act: 'toString'}, {type: 'rideAct', act: 'answer'}, {type: 'rideAct', act: 'answer', value: 'yes'},
    {type: 'rideAct', act: 'fix', value: 'jump'}, {type: 'rideAct', act: 'pick', value: ''}, {type: 'rideAct', act: 'pick', value: 3},
  ]) {
    const result = parseAppMessage(bad, facts);
    assert.equal(result.code, 'bad_field', JSON.stringify(bad));
    assert.equal(result.request, bad.type);
  }
});

test('다리 타고 가기: rideCard 는 바뀔 때만 · rideSky 는 보낼 때마다 · rideAct 는 지금 카드의 단추로 · 타는 중이 아니면 failed', () => {
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  let card = null;
  const buttons = Object.fromEntries(['close', 'detour', 'follow', 'played', 'answer', 'fix', 'pick'].map(name => [name, (...args) => done.push([name, ...args])]));
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, rideBegin: (to, from) => { done.push(['begin', to, from]); card = buttons }, rideActions: () => card}, info());
  sent.length = 0;
  const quiet = console.error;console.error = () => {};
  try { bridge.receive({type: 'rideAct', act: 'close'}) } finally { console.error = quiet }
  assert.deepEqual(sent.map(message => [message.code, message.request]), [['failed', 'rideAct']]);
  sent.length = 0;
  bridge.receive({type: 'rideBegin', to: '잠실'});
  const view = {title: '잠실까지', say: null, sub: '', detour: false, image: 'walk', flip: false, following: true};
  bridge.rideCard(view); bridge.rideCard({...view}); bridge.rideCard(null);
  const talk = {icon: 'rain', said: ['비가 와요'], tip: '우산 챙겨요!'};
  bridge.rideSky([127.1, 37.51], talk); bridge.rideSky([127.1, 37.51], talk);
  for (const message of [{act: 'follow'}, {act: 'answer', value: 'rode'}, {act: 'fix', value: 'missed'}, {act: 'pick', value: '2:2034'}, {act: 'close'}]) bridge.receive({type: 'rideAct', ...message});
  assert.deepEqual(sent, [{type: 'rideCard', view}, {type: 'rideCard', view: null}, {type: 'rideSky', at: [127.1, 37.51], talk}, {type: 'rideSky', at: [127.1, 37.51], talk}]);
  assert.deepEqual(done, [['begin', '잠실', null], ['follow'], ['answer', 'rode'], ['fix', 'missed'], ['pick', '2:2034'], ['close']]);
});

test('다리 타고 가기 지금 자리: rideLeg 는 바뀔 때만 · 처음부터 null 이면 안 보냄 · ready 전 값은 ready 뒤에 · 끝은 null', () => {
  const sent = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.rideLeg(null);
  bridge.rideLeg({leg: 0, step: 'walk', trainNo: null});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  assert.deepEqual(sent.slice(1), [{type: 'rideLeg', now: {leg: 0, step: 'walk', trainNo: null, alightAt: null}}], 'ready 전에 기다리던 값을 ready 바로 뒤에');
  sent.length = 0;
  const wait = {leg: 1, step: 'wait', trainNo: '2호선:2034', alightAt: null};
  bridge.rideLeg(wait); bridge.rideLeg({...wait});
  bridge.rideLeg({...wait, trainNo: '2호선:2036'});
  bridge.rideLeg({leg: 1, step: 'ride', trainNo: '2호선:2036', extra: 1});
  bridge.rideLeg({leg: 1, step: 'ride', trainNo: '2호선:2036', alightAt: 1800000000}); bridge.rideLeg({leg: 1, step: 'ride', trainNo: '2호선:2036', alightAt: 1800000000});
  const home = {leg: 2, step: 'walk', trainNo: null, alightAt: 1800000300, walk: {seconds: 60, metres: 70, path: [[0, 0], [0, 0.001]]}};
  bridge.rideLeg(home); bridge.rideLeg({...home});
  bridge.rideLeg(null); bridge.rideLeg(null);
  assert.deepEqual(sent, [
    {type: 'rideLeg', now: wait}, {type: 'rideLeg', now: {...wait, trainNo: '2호선:2036'}},
    {type: 'rideLeg', now: {leg: 1, step: 'ride', trainNo: '2호선:2036', alightAt: null}},
    {type: 'rideLeg', now: {leg: 1, step: 'ride', trainNo: '2호선:2036', alightAt: 1800000000}}, {type: 'rideLeg', now: home}, {type: 'rideLeg', now: null},
  ]);
  const fresh = [], other = createAppBridge({facts, post: text => fresh.push(JSON.parse(text))});
  other.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  other.rideLeg(null);
  assert.deepEqual(fresh.map(message => message.type), ['ready'], '타고 간 적 없으면 끝도 안 보낸다');
});

test('다리 버스 정류장 이름: rideBusStops 는 legs 차례 그대로 · 바뀔 때만 · ready 전 값은 ready 뒤에 · null 은 안 보내고 잊는다', () => {
  const sent = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.rideBusStops([null, null]);
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  assert.deepEqual(sent.slice(1), [{type: 'rideBusStops', stops: [null, null]}], 'ready 전에 기다리던 값을 ready 바로 뒤에');
  sent.length = 0;
  const stops = [null, ['묵동구길', '먹골역']];
  bridge.rideBusStops([null, null]);
  bridge.rideBusStops(stops); bridge.rideBusStops([null, [...stops[1]]]);
  assert.deepEqual(sent, [{type: 'rideBusStops', stops}], '같은 값이면 다시 안 보낸다');
  bridge.rideBusStops(null);
  assert.equal(sent.length, 1, 'null(끝)은 보내지 않는다');
  bridge.rideBusStops(stops);
  assert.deepEqual(sent.slice(1), [{type: 'rideBusStops', stops}], '끝난 뒤 같은 길로 다시 타면 다시 보낸다');
});

test('다리 개발자 타고 가기 기록: rideLogDeveloper · rideLogSent 칸 검사', () => {
  assert.deepEqual(parseAppMessage({type: 'rideLogDeveloper', on: true}, facts), {ok: true, command: {type: 'rideLogDeveloper', on: true}});
  assert.deepEqual(parseAppMessage({type: 'rideLogSent', id: 'ride-log-1', status: 0}, facts), {ok: true, command: {type: 'rideLogSent', id: 'ride-log-1', status: 0}});
  assert.deepEqual(parseAppMessage({type: 'rideLogSent', id: 'ride-log-1', status: 403}, facts).command, {type: 'rideLogSent', id: 'ride-log-1', status: 403});
  for (const bad of [
    {type: 'rideLogDeveloper'}, {type: 'rideLogDeveloper', on: 'yes'},
    {type: 'rideLogSent', status: 200}, {type: 'rideLogSent', id: '', status: 200}, {type: 'rideLogSent', id: 'x'},
    {type: 'rideLogSent', id: 'x', status: -1}, {type: 'rideLogSent', id: 'x', status: 600}, {type: 'rideLogSent', id: 'x', status: 200.5},
  ]) {
    const result = parseAppMessage(bad, facts);
    assert.equal(result.code, 'bad_field', JSON.stringify(bad));
    assert.equal(result.request, bad.type);
  }
});

test('다리 개발자 타고 가기 기록: ready 전 rideLogDeveloper 는 마지막 값을 ready 때 · 뒤에는 바로 · rideLogSend 는 보낼 때마다', () => {
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.receive({type: 'rideLogDeveloper', on: false});
  bridge.receive({type: 'rideLogDeveloper', on: true});
  assert.deepEqual(sent, [], '앱이 회원 정보를 먼저 알아도 not_ready 로 버리지 않는다');
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, rideLogDeveloper: on => done.push(['developer', on]), rideLogSent: (id, status) => done.push(['sent', id, status])}, info());
  bridge.receive({type: 'rideLogDeveloper', on: false});
  bridge.receive({type: 'rideLogSent', id: 'ride-log-1', status: 200});
  assert.deepEqual(done, [['developer', true], ['developer', false], ['sent', 'ride-log-1', 200]]);
  sent.length = 0;
  const events = [{kind: 'start', mode: 'bus', ride: 'map-1', t: 1}];
  bridge.rideLogSend('ride-log-2', events); bridge.rideLogSend('ride-log-2', events);
  assert.deepEqual(sent, [{type: 'rideLogSend', id: 'ride-log-2', events}, {type: 'rideLogSend', id: 'ride-log-2', events}]);
  const old = [], oldMap = createAppBridge({facts, post: text => old.push(JSON.parse(text))});
  oldMap.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  old.length = 0;
  const quiet = console.error;console.error = () => {};
  try { oldMap.receive({type: 'rideLogSent', id: 'x', status: 200}) } finally { console.error = quiet }
  assert.deepEqual(old.map(message => [message.code, message.request]), [['failed', 'rideLogSent']]);
});

// 위치 동의 철회(2026-12-17 더하기만 · version 2 그대로): 앱 메뉴에서 철회하면 앱이 forgetHere(칸 없음)를 보낸다 — 본체의 비우기를 잘라 진짜 기록기 · 가짜 저장소로 돌린다
const SPOT_EVENTS = [
  {kind: 'start', mode: 'subway', ride: 'map-1', t: 1}, {kind: 'gps', mode: 'subway', ride: 'map-1', t: 2, lat: 37.5, lng: 127, acc: 5},
  {kind: 'judge', mode: 'subway', ride: 'map-1', t: 3, state: 'wait@0', lat: 37.5, lng: 127, acc: 5},
];
const NO_SPOT_EVENTS = [SPOT_EVENTS[0], {kind: 'judge', mode: 'subway', ride: 'map-1', t: 3, state: 'wait@0'}];
function forgetInBody(rideStore, devRideLog) {
  const head = 'function forgetRideLog(', from = runtimeSource.indexOf(head);
  if (from < 0 || !/forgetHere:\(\)=>\{forgetSavedHere\(\)/.test(runtimeSource) || !/function forgetSavedHere\(\)\{[^\n]*forgetRideLog\(\)\}/.test(runtimeSource)) return {};   // 본체가 이 일을 안 넘긴다(옛 지도)
  const code = runtimeSource.slice(from, runtimeSource.indexOf('\n', from)).replace("import('./user/dev_ride_log.mts')", 'load()');
  return {forgetHere: new Function('devRideLog', 'rideStore', 'load', `${code}\nreturn () => forgetRideLog()`)(devRideLog, rideStore, async () => rideLogModule)};
}
for (const made of [true, false]) test(`앱에서 위치 동의 철회(forgetHere): 기록기가 ${made ? '있으면' : '없어도'} 보내지 않은 기록의 좌표가 남지 않고 좌표 없는 기록은 남는다`, async () => {
  const items = new Map([[rideLogModule.RIDE_LOG_KEY, JSON.stringify(SPOT_EVENTS)]]), sent = [];
  const store = {getItem: key => items.get(key) ?? null, setItem: (key, value) => { items.set(key, value); }, removeItem: key => { items.delete(key); }};
  const log = made ? rideLogModule.createRideLog({storage: store, send: async () => ({status: 503}), now: () => 4, every: () => () => {}, online: () => true, askMotion: null, listenMotion: null}) : null;
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, ...forgetInBody(store, log)}, info());
  sent.length = 0;
  bridge.receive('{"type":"forgetHere"}');
  await new Promise(done => setTimeout(done));
  assert.deepEqual(JSON.parse(items.get(rideLogModule.RIDE_LOG_KEY)), NO_SPOT_EVENTS);
  assert.deepEqual(sent, [], '오류도 대답도 없다');
});

test('다리 위치 동의 철회: forgetHere 는 칸이 없다 · 일을 안 넘긴 지도는 failed 로만 답한다(던지지 않는다)', () => {
  assert.deepEqual(parseAppMessage({type: 'forgetHere', extra: 1}, facts), {ok: true, command: {type: 'forgetHere'}});
  const old = [], oldMap = createAppBridge({facts, post: text => old.push(JSON.parse(text))});
  oldMap.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  old.length = 0;
  const quiet = console.error;console.error = () => {};
  try { oldMap.receive({type: 'forgetHere'}) } finally { console.error = quiet }
  assert.deepEqual(old.map(message => [message.code, message.request]), [['failed', 'forgetHere']]);
});

test('본체: 앱 지도 모드의 타고 가기 기록기 — 앱이 개발자라고 알리면 만들고 보내기는 다리로(가짜 GPS 페이지도 만들고 패널이 켜진 동안만 fakeGps 표시)', () => {
  assert.match(runtimeSource, /rideLogDeveloper:\(on\s*\)=>\{appRideLogDeveloper\(on\);devToolsFor\(on\)\}/);
  assert.match(runtimeSource, /rideLogSent:\(id\s*,status\s*\)=>\{appRideLogAnswered\?\.\(id,status\)\}/);
  assert.match(runtimeSource, /function appRideLogDeveloper\(on\s*\)\{rideDeveloper=on;rideDeveloperKnown=true;devRideLog\?\.setDeveloper\(on\);rideAlong\.logReady\(\);const bridge=appBridge;if\(!on\|\|appRideLogAsked\|\|!bridge\)return;/);
  assert.match(runtimeSource, /m\.bridgeSender\(\(id,events\)=>bridge\.rideLogSend\(id,events\)\);const log=m\.browserRideLog\(.*?,sender\.send,fakeGpsSending\)/);
  assert.match(runtimeSource, /const startRideLog=\(\)=>\{if\(rideLogAsked\)return;.*?m\.browserRideLog\(.*?,undefined,fakeGpsSending\)/, '웹도 가짜 GPS 페이지에서 기록기를 만들고 표시를 넘긴다');
  assert.equal(runtimeSource.match(/devRideLog=log;rideAlong\.logReady\(\)/g)?.length, 2, '기록기가 생기면(웹 · 앱) 타는 중이던 탑승을 이어 적는다');
  assert.doesNotMatch(runtimeSource, /if\(!rideDeveloperKnown\)/, '개발자인지 모르면(서버에 못 닿음) 쌓인 기록을 지우지 않는다');
});

test('본체: 앱 지도 모드면 타고 가기 웹 카드를 그리지 않고 글 · 날씨를 앱에(도착 연기만 웹이 그림) · 출발은 보여 준 경로로', () => {
  assert.match(runtimeSource, /drawRideCard:\(host,view,actions\)=>\{if\(view&&!view\.arrival\)warmArrival\(\);if\(appBridge\)\{appRideCard\(view,actions\);drawRideCard\(host,view\?\.arrival\?view:null,actions,map,arrivalHideMe\);return\}/, '도착(view.arrival)만 웹과 같은 지도 속 연기(2026-12-01 ㉯) · 도착 전에는 연기 자료를 미리 받는다(2026-12-04)');
  assert.match(runtimeSource, /cardPad:\(\)=>appBridge\?appPad:null/);
  assert.match(runtimeSource, /legState:now=>\{appBridge\?\.rideLeg\(now\);rideShare\?\.leg\(now\)\}/, '지금 자리는 엔진 → 다리 그대로(웹 위치 공유도 같은 자리를 받는다 — 앱 지도 모드면 rideShare 는 null)');
  assert.match(runtimeSource, /rideBegin:\(to\s*,from\s*\)=>\{const shown=journeyMap\.displayedRoute;if\(!shown\|\|shown\.busSelection/);
  assert.match(runtimeSource, /rideAlong\.startChecked\(shown\.plan\s*,to,from\)/, '칸 검사는 엔진 startChecked(실제 동작 시험 tests/ride_along_app_pick.test.mjs)');
  assert.match(runtimeSource, /rideActions:\(\)=>appRideActs/);
  // 내릴 곳 날씨: 바뀔 때만 새로 걸고(옛 것은 멈춤) 같은 곳이면 watchSky 가 주기마다 다시 받는다(#170 — 동작 시험 tests/ride_info_motion.test.mjs)
  assert.match(runtimeSource, /if\(key===appSkyKey\)return;appSkyKey=key;appSkyStop\(\);appSkyStop=\(\)=>\{\};const turn=\+\+appSkyTurn;if\(!spot\)return;/, '내릴 곳이 없어지면 멈춘 채로');
  assert.match(runtimeSource, /if\(appSkyTurn===turn\)appSkyStop=motion\.watchSky\(at,talk=>appBridge\?\.rideSky\(at,talk\)\)/, '모듈을 받는 사이 바뀌었으면 옛 차례는 걸지 않는다');
  assert.match(css, /^html\[data-app=map\] \.rg-host:empty\{display:none\}/m, '카드 자리는 비었을 때만 숨김 — 도착 연기가 들어오면 보인다');
});

test('아래 시트 아래 여백: 시트가 아니라 목록 끝 안쪽 칸에 — 홈바 자리와 18 중 큰 쪽(앱 Sheet 와 같은 방법 · 목록이 시트 맨 아래까지 닿는다)', () => {
  assert.match(css, /^\s*padding:10px max\(var\(--space-5\),calc\(\(100% - 760px\)\/2\)\) 0;--sheet-end:max\(18px,var\(--safe-bottom\)\)\}/m, '시트 아래 padding 없음 · 여백 값은 --sheet-end');
  assert.match(css, /^\.sheet-body::after\{content:"";display:block;height:var\(--sheet-end\)\}/m, '목록 끝 안쪽 여백');
  assert.match(css, /^\.sheet>\.sheet-follow\{margin-bottom:var\(--sheet-end\)\}/m, '따라가기 단추가 보이면 단추 밑이 맨 아래');
  assert.doesNotMatch(css, /calc\(18px \+ (env\(safe-area-inset-bottom|var\(--safe-bottom)/);
});

test('ready.ride: 다시 뜬 지도가 이어 가는 타고 가기(목적지 이름 · 그린 경로)를 그대로 싣는다 · 없으면 null', () => {
  for (const resumed of [null, {to: '시청', plan: {arrives: '17:07', legs: [walk, ride]}}]) {
    const sent = [];
    const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
    bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info('basic', ['basic'], resumed));
    assert.deepEqual(sent.pop().ride, resumed);
  }
});

test('칠한 혼잡 영역을 누르면 그 자리 말풍선 — 빈 곳 누름처럼 시트는 닫고, 역 이름표가 먼저', () => {
  const view = {level: 3, name: '강남역', levelName: '붐빔', next: ''};
  const tips = [];
  assert.equal(tapEmptyMap({app: false, crowd: view, tips}), true);
  assert.deepEqual(tips, [null, '강남역']);
  const stationTips = [], tapped = [];
  assert.equal(tapEmptyMap({app: true, crowd: view, sign: {id: 104, name: '서울'}, tapped, tips: stationTips}), false);
  assert.deepEqual(stationTips, [null]);   // 역을 열고 말풍선은 닫기만
  assert.deepEqual(tapped, ['서울']);
});

// 건물 가게 목록(2026-12-17 더하기만 · version 2 그대로): 이 시트만 앱 지도 모드에서도 웹이 그린다 — 열림 · 닫힘을 알리고 앱이 닫으라고 할 수 있다
test('다리 가게 시트: shopsOpened · shopsClosed 는 ready 뒤에만 · closeShops 는 본체로 · 옛 지도는 failed', () => {
  const sent = []; let closed = 0;
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.shopsShown(true);
  assert.deepEqual(sent, []);
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, closeShops: () => { closed++ }}, info());
  sent.length = 0;
  bridge.shopsShown(true); bridge.shopsShown(true); bridge.shopsShown(false);
  assert.deepEqual(sent, [{type: 'shopsOpened'}, {type: 'shopsOpened'}, {type: 'shopsClosed'}]);
  bridge.receive({type: 'closeShops'});
  assert.equal(closed, 1);
  const old = [], oldMap = createAppBridge({facts, post: text => old.push(JSON.parse(text))});
  oldMap.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  old.length = 0;
  const quiet = console.error;console.error = () => {};
  try { oldMap.receive({type: 'closeShops'}) } finally { console.error = quiet }
  assert.deepEqual(old.map(message => [message.code, message.request]), [['failed', 'closeShops']]);
});

// 가게 시트를 연 채 지도에서 버스 · 정류장을 누르면 앱이 버스 시트로 바꾸며 closeShops 를 보낸다 — 시트만 닫고 방금 고른 버스는 남아야 한다
// (2026-12-17 리뷰: closeSheet 가 선택까지 지워 busClosed 가 나가고 앱 버스 시트가 바로 닫혔다). sheet.mts 는 .tsx 를 import 해 closeSheet 만 잘라 돌린다
test('다리 가게 시트: busTap 뒤 closeShops 는 시트만 닫고 버스 선택은 둔다 · 웹은 그대로 지운다', () => {
  const source = stripTypeScriptTypes(fs.readFileSync(new URL('../web/ui/sheet.mts', import.meta.url), 'utf8'));   // 타입을 먼저 걷어 내 표기가 바뀌어도 찾는다
  const from = source.search(/function\s+closeSheet\s*\(/), to = source.indexOf('\n  }\n', from);
  assert.ok(from > 0 && to > from, 'sheet.mts 에 closeSheet 가 있다');
  const closeSheetSource = source.slice(from, to + 4);
  function open(appMode, appPad) {
    const sent = [], eased = [], classes = new Set(['open']);
    const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
    const busLayer = {selection: null, clearSelection() { if (!this.selection) return; this.selection = null; bridge.busClosed(); }};
    const sheet = {hidden: false, classList: {contains: name => classes.has(name), remove: name => classes.delete(name)}};
    const closeSheet = vm.runInNewContext(`(${closeSheetSource})`, {
      live: {appMode, appPad, busLayer, routeBounds: null, journey: {sheetClosed: () => false}}, sheet: {...sheet, contains: () => false}, document: {activeElement: null},
      map: {isMoving: () => false, easeTo: move => eased.push(move.padding.bottom)}, followBtn: {hidden: false}, sheetToken: 0, sheetTrain: null, following: null, followBus: null,
      hideAfterSlide: () => bridge.shopsShown(false)
    });
    bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, closeShops: () => closeSheet()}, info());
    sent.length = 0;
    return {bridge, busLayer, classes, closeSheet, eased, types: () => sent.map(message => message.type)};
  }
  // 앱 시트 높이를 아직 모르면(null) 카메라 여백만 안 건드리고 나머지는 같다
  for (const [appPad, eased] of [[null, []], [0, [0]], [320, [320]]]) {
    const early = open(true, appPad);
    early.busLayer.selection = {kind: 'stop', id: '121900129'};
    early.bridge.receive({type: 'closeShops'});
    assert.equal(early.classes.has('open'), false);
    assert.deepEqual(early.busLayer.selection, {kind: 'stop', id: '121900129'}, `appPad ${appPad}`);
    assert.deepEqual(early.types(), ['shopsClosed']);
    assert.deepEqual(early.eased, eased);
  }
  // 앱에서도 가게 시트가 닫혀 있을 때 부르면 옛날처럼 지운다 · 웹은 열려 있어도 지운다(시트가 곧 버스 시트다)
  const app = open(true, 0);
  app.classes.delete('open');
  app.busLayer.selection = {kind: 'stop', id: '121900129'};
  app.closeSheet();
  assert.equal(app.busLayer.selection, null);
  const web = open(false, null);
  web.busLayer.selection = {kind: 'bus', id: 'a'};
  web.closeSheet();
  assert.equal(web.busLayer.selection, null);
});

// 타고 가기 도착 맞추기(2026-12-04 더하기만 · version 2 그대로 · 사용자 선택 B): 잠금 화면이 서버에서 도착으로 끝났으면 앱이 rideArrived(칸 없음)를 보낸다 —
//  다리는 본체에 넘기고 대답하지 않는다(엔진이 없거나 이미 도착이면 조용히 — 실제 동작 시험 tests/ride_along_app_arrived.test.mjs). 옛 지도(일을 안 넘김)는 failed · 더 옛 지도는 unknown_type
test('다리 도착 맞추기: rideArrived 는 다른 칸이 있어도 그대로 넘기고 대답하지 않는다 · 옛 지도는 failed', () => {
  assert.deepEqual(parseAppMessage({type: 'rideArrived'}, facts), {ok: true, command: {type: 'rideArrived'}});
  assert.deepEqual(parseAppMessage('{"type":"rideArrived","extra":1}', facts), {ok: true, command: {type: 'rideArrived'}});
  const sent = [];
  let arrived = 0;
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, rideArrived: () => { arrived++ }}, info());
  sent.length = 0;
  bridge.receive({type: 'rideArrived'});
  bridge.receive({type: 'rideArrived'});
  assert.equal(arrived, 2, '두 번 와도 그대로 넘긴다(무시는 엔진이)');
  assert.deepEqual(sent, [], '오류도 대답도 없다');
  const old = [], oldMap = createAppBridge({facts, post: text => old.push(JSON.parse(text))});
  oldMap.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  old.length = 0;
  const quiet = console.error;console.error = () => {};
  try { oldMap.receive({type: 'rideArrived'}) } finally { console.error = quiet }
  assert.deepEqual(old.map(message => [message.code, message.request]), [['failed', 'rideArrived']]);
  assert.match(runtimeSource, /rideArrived:\(\)=>\{rideAlong\.arrive\(\)\}/, '본체는 엔진 arrive 로(반환값은 버린다 — 없으면 조용히)');
});

// 지도 길게 누름(2026-12-10 더하기만 · version 2 그대로): 앱 지도 모드에서는 웹 「고른 장소」 시트 대신 mapLongPress — ready 전에는 안 보낸다
test('다리 mapLongPress: ready 뒤에만 · 누른 자리 그대로', () => {
  const sent = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.mapLongPress(37.5, 127);
  assert.deepEqual(sent, []);
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  sent.length = 0;
  bridge.mapLongPress(37.49812, 127.02763);
  assert.deepEqual(sent, [{type: 'mapLongPress', lat: 37.49812, lng: 127.02763}]);
  assert.match(runtimeSource, /createMapPress\(\{[^\n]*app:appBridge,/);
});

// 앱 「지도에서 고르기」(centerPin 켜짐) 중 길게 누름은 mapLongPress 를 보내지 않는다 — 보내면 앱 시트가 고른 장소 시트로 바뀌어 고르던 단계가 사라진다(PR #322 리뷰)
test('지도 길게 누름: 가운데 핀(앱 지도에서 고르기) · 타는 중이면 막는다', () => {
  const busySource = sliceBetween(runtimeSource, 'busy:()=>', ',hitAt');
  const busy = state => vm.runInNewContext(busySource.slice('busy:()=>'.length, -',hitAt'.length), {rider: {ride: null}, rideAlong: {active: false}, centerPin: false, ...state});
  assert.equal(busy({}), false);
  assert.equal(busy({centerPin: true}), true, '앱이 centerPin 을 켠 채(고르는 중)');
  assert.equal(!!busy({rider: {ride: {}}}), true);
  assert.equal(busy({rideAlong: {active: true}}), true);
});

// 지도에서 고르기(2026-12-10 더하기만 · version 2 그대로): 앱이 centerPin on 으로 가운데 슝 마커를 켜고 끈다 — 좌표는 기존 askView
test('다리 지도에서 고르기: centerPin 칸 검사 · 넘기기 · 옛 지도는 failed', () => {
  const ok = message => parseAppMessage(message, facts);
  assert.deepEqual(ok({type: 'centerPin', on: true}).command, {type: 'centerPin', on: true});
  assert.deepEqual(ok({type: 'centerPin', on: false}).command, {type: 'centerPin', on: false});
  for (const bad of [{type: 'centerPin'}, {type: 'centerPin', on: 'true'}, {type: 'centerPin', on: 1}]) {
    const result = ok(bad);
    assert.equal(result.code, 'bad_field', JSON.stringify(bad));
    assert.equal(result.request, 'centerPin');
  }
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}, centerPin: on => done.push(on)}, info());
  bridge.receive({type: 'centerPin', on: true});
  bridge.receive({type: 'centerPin', on: false});
  assert.deepEqual(done, [true, false]);
  const old = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  old.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, info());
  sent.length = 0;
  const quiet = console.error;console.error = () => {};
  try { old.receive({type: 'centerPin', on: true}) } finally { console.error = quiet }
  assert.deepEqual(sent.map(message => [message.code, message.request]), [['failed', 'centerPin']]);
  // 본체: 웹 「지도에서 고르기」와 같은 centerPin 값(overlay 가 가운데에 그린다)
  assert.match(runtimeSource, /centerPin:\(on[^)]*\)=>\{centerPin=on;trainFrameSoon\(0\)\}/);
});

test('빈 곳을 누르면 행사 시트는 머리만 — 웹은 제 시트, 앱에는 mapTap · 다른 시트가 열려 있었으면 그 시트만 닫는다', () => {
  const taps = opts => { const eventTaps = []; tapEmptyMap({...opts, eventTaps}); return eventTaps };
  assert.deepEqual(taps({app: false}), ['웹']);
  assert.deepEqual(taps({app: true}), ['앱']);
  assert.deepEqual(taps({app: false, hidden: false}), []);
  assert.deepEqual(taps({app: false, building: true}), []);   // 가게 건물을 눌렀다
});
test('다리 가게 종류: setShopKind 값 검사(목록 하나 또는 null) · 이름 차례는 상단 줄과 같다 · mapTap 은 칸이 없다', () => {
  assert.deepEqual([...SHOP_KIND_IDS], SHOP_KINDS.map(kind => kind.id));
  for (const kind of [...SHOP_KIND_IDS, null]) assert.deepEqual(parseAppMessage({type: 'setShopKind', kind}, facts), {ok: true, command: {type: 'setShopKind', kind}});
  for (const bad of [{}, {kind: 'all'}, {kind: 'other'}, {kind: 'toString'}, {kind: ''}]) assert.equal(parseAppMessage({type: 'setShopKind', ...bad}, facts).code, 'bad_field', JSON.stringify(bad));
  assert.match(runtimeSource, /setShopKind:\(kind\s*\)=>setShopKind\(kind\)/);
});

// 지도 자리 되살리기(2026-12-17 더하기만 · version 2 그대로): viewChanged · restoreView
const camera = {lat: 37.56, lng: 126.97, zoom: 16.2, pitch: 50, bearing: -20};
test('다리 restoreView: 자리 · 모드가 다 맞을 때만 한 번 넘긴다 · 하나라도 틀리면 통째로 무시', () => {
  const sent = [], done = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.receive({type: 'restoreView', ...camera, mode: 'simcity'});
  assert.equal(sent.at(-1).code, 'not_ready');
  bridge.ready({restoreView: (view, mode) => done.push([view, mode])}, info());
  bridge.receive(JSON.stringify({type: 'restoreView', ...camera, mode: 'simcity'}));
  assert.deepEqual(done, [[camera, 'simcity']]);
  const wrong = [{mode: 'nope'}, {mode: undefined}, {mode: 3}, {lat: '37.5'}, {lat: 91}, {lng: null}, {lng: -181}, {zoom: NaN}, {zoom: undefined}, {pitch: '50'}, {bearing: Infinity}];
  for (const part of wrong) {
    sent.length = 0;
    bridge.receive({type: 'restoreView', ...camera, mode: 'simcity', ...part});
    assert.deepEqual(sent.map(message => [message.type, message.code, message.request]), [['error', 'bad_field', 'restoreView']], JSON.stringify(part));
  }
  assert.equal(done.length, 1);
});

test('다리 embedMove: 끼운 소개 사이트가 보낸 것만 · 칸 검사는 restoreView 와 같다', () => {
  const sent = [], done = [], win = new EventTarget(), doc = new EventTarget();
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text)), targets: {window: win, document: doc, embed: event => event.origin === 'https://syung.novum-lab.com'}});
  bridge.ready({embedMove: (view, mode) => done.push([view, mode])}, info()); sent.length = 0;
  const post = (origin, part = {}) => win.dispatchEvent(new MessageEvent('message', {origin, data: JSON.stringify({type: 'embedMove', ...camera, mode: 'simcity', ...part})}));
  post('https://evil.example'); post(''); bridge.receive({type: 'embedMove', ...camera, mode: 'simcity'});
  assert.deepEqual([done.length, sent.map(message => message.code)], [0, ['unknown_type', 'unknown_type', 'unknown_type']]);
  post('https://syung.novum-lab.com');
  assert.deepEqual(done, [[camera, 'simcity']]);
  sent.length = 0; post('https://syung.novum-lab.com', {lat: 91}); post('https://syung.novum-lab.com', {mode: 'nope'});
  assert.deepEqual([done.length, sent.map(message => [message.code, message.request])], [1, [['bad_field', 'embedMove'], ['bad_field', 'embedMove']]]);
});

test('다리 viewChanged: ready 뒤에만 · 계속 움직여도 간격에 한 번 · 멈춘 마지막 자리는 꼭 · 값은 보낼 때만 읽는다', t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date'], now: 1e6});
  const sent = [];
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  let zoom = 10, reads = 0;
  const read = () => { reads++; return {...camera, zoom} };
  bridge.viewMoved(read);
  bridge.ready({}, info()); sent.length = 0;
  t.mock.timers.tick(VIEW_GAP_MS * 2);
  assert.deepEqual([sent.length, reads], [0, 0]);   // ready 전 움직임은 버린다
  bridge.viewMoved(read);
  assert.deepEqual(sent, [{type: 'viewChanged', ...camera, zoom: 10}]);   // 처음은 바로
  for (let frame = 0; frame < 600; frame++) { zoom += .01; bridge.viewMoved(read); t.mock.timers.tick(16) }   // 9.6초 따라가기
  const during = sent.length;
  assert.ok(during >= 4 && during <= 1 + Math.ceil(9600 / VIEW_GAP_MS), `보낸 수 ${during}`);
  assert.equal(reads, during);
  t.mock.timers.tick(VIEW_GAP_MS);
  assert.equal(sent.at(-1).zoom, zoom);   // 멈춘 자리
  const total = sent.length;
  t.mock.timers.tick(VIEW_GAP_MS * 5); bridge.viewMoved(read); t.mock.timers.tick(VIEW_GAP_MS);
  assert.equal(sent.length, total);   // 그대로면 다시 안 보낸다
  bridge.viewMoved(() => null); t.mock.timers.tick(VIEW_GAP_MS);
  assert.equal(sent.length, total);   // 1인칭으로 타는 중
});
test('다리 폰 방향: heading · headingUp 칸 검사 · 넘기기 · 켜짐 알림 · 옛 지도는 failed', () => {
  const ok = message => parseAppMessage(message, facts);
  assert.deepEqual(ok({type: 'heading', heading: 12.5, accuracy: 10}).command, {type: 'heading', heading: 12.5, accuracy: 10, pitch: null, at: null});   // 옛 앱(기울기 없음)
  assert.deepEqual(ok({type: 'heading', heading: 12.5, accuracy: 10, pitch: 45}).command, {type: 'heading', heading: 12.5, accuracy: 10, pitch: 45, at: null});
  assert.deepEqual(ok({type: 'heading', heading: null}).command, {type: 'heading', heading: null, accuracy: null, pitch: null, at: null});
  for (const bad of [{type: 'heading'}, {type: 'heading', heading: -1}, {type: 'heading', heading: 361}, {type: 'heading', heading: '10'}, {type: 'heading', heading: 10, accuracy: -1}, {type: 'heading', heading: 10, pitch: -1}, {type: 'heading', heading: 10, pitch: 181}, {type: 'heading', heading: 10, pitch: '45'}, {type: 'headingUp'}, {type: 'headingUp', on: 1}]) assert.equal(ok(bad).code, 'bad_field', JSON.stringify(bad));
  const sent = [], done = [], bare = {showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}};
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.headingUp(false);   // ready 전에는 안 보낸다
  assert.deepEqual(sent, []);
  bridge.ready({...bare, heading: reading => done.push(reading), headingUp: on => done.push(on)}, info());
  bridge.receive({type: 'heading', heading: 12, accuracy: 5, pitch: 40}); bridge.receive({type: 'heading', heading: null}); bridge.receive({type: 'headingUp', on: true});
  assert.deepEqual(done, [{heading: 12, accuracy: 5, pitch: 40}, null, true]);
  sent.length = 0; bridge.headingUp(false); bridge.headingUp(false);   // 못 켠 답은 같은 값이어도 보낸다
  assert.deepEqual(sent, [{type: 'headingUp', on: false}, {type: 'headingUp', on: false}]);
  const old = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  old.ready(bare, info()); sent.length = 0;
  const quiet = console.error;console.error = () => {};
  try { old.receive({type: 'heading', heading: 1}) } finally { console.error = quiet }
  assert.deepEqual(sent.map(message => [message.code, message.request]), [['failed', 'heading']]);
});
test('다리 측정 상자(10단계): heading at · measure 칸 검사 · 넘기기 · 옛 지도는 failed', () => {
  const ok = message => parseAppMessage(message, facts);
  assert.equal(ok({type: 'heading', heading: 12, accuracy: 5, at: 1766200000000}).command.at, 1766200000000);
  const sensor = {avg: 16.7, p90: 20, max: 40, n: 60, from: 'sensor'};
  assert.deepEqual(ok({type: 'measure', on: true, sensor, hz: 120}).command, {type: 'measure', on: true, sensor, hz: 120});
  assert.deepEqual(ok({type: 'measure', on: false}).command, {type: 'measure', on: false, sensor: null, hz: null});
  for (const bad of [{type: 'heading', heading: 10, at: 0}, {type: 'heading', heading: 10, at: '1'}, {type: 'measure'}, {type: 'measure', on: 1}, {type: 'measure', on: true, hz: 0},
    {type: 'measure', on: true, sensor: {...sensor, from: 'gps'}}, {type: 'measure', on: true, sensor: {...sensor, from: undefined}}, {type: 'measure', on: true, sensor: {...sensor, n: -1}}, {type: 'measure', on: true, sensor: []}]) assert.equal(ok(bad).code, 'bad_field', JSON.stringify(bad));
  const sent = [], done = [], bare = {showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}};
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.ready({...bare, heading: (reading, at) => done.push([reading, at]), measure: (on, native) => done.push([on, native])}, info());
  bridge.receive({type: 'heading', heading: 12, accuracy: 5, pitch: 40, at: 5}); bridge.receive({type: 'heading', heading: 12}); bridge.receive({type: 'measure', on: true, sensor, hz: 60});
  assert.deepEqual(done, [[{heading: 12, accuracy: 5, pitch: 40}, 5], [{heading: 12, accuracy: null, pitch: null}, null], [true, {sensor, hz: 60}]]);
  const old = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  old.ready(bare, info()); sent.length = 0;
  const quiet = console.error;console.error = () => {};
  try { old.receive({type: 'measure', on: true}) } finally { console.error = quiet }
  assert.deepEqual(sent.map(message => [message.code, message.request]), [['failed', 'measure']]);
});
