// 서울 밖 버스 지역(경기): 노선 고르기 · 지역별 요청 · 지난 정류소 자리 움직임 (web/bus/regions.mts · layer.mts)
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BUS_REGIONS, busRegionOf, pickRegionRoutes, readRegionIndex, readRegionRoute, regionCandidates, regionLead, regionRouteRank} from '../web/bus/regions.mts';
import {createBusLayer, journeyBusRouteIds, prepareBusData, regionBusRoute} from '../web/bus/layer.mts';
import {busMotionDistance, nextBusMotion} from '../web/bus/motion.mts';
import {busMercator} from '../web/bus/mesh.mts';
import {busLinePointAt} from '../web/bus/roads.mts';

const LIST = '/data/bus/gyeonggi/index.json', SEOUL = '100000001';
const turn = async (times = 12) => { for (let at = 0; at < times; at++) await new Promise(resolve => setImmediate(resolve)); };
const liveAsks = requested => requested.filter(url => url.startsWith('/api/bus/live?'));
const askedRoutes = url => new URL(url, 'http://test').searchParams.get('routes').split(',');
const regionAsks = requested => liveAsks(requested).filter(url => askedRoutes(url)[0].startsWith('g'));

// 경도로 곧게 가는 노선: 정류소 다섯, 넷째는 서지 않고 지난다. 정류소 사이 0.01도 ≒ 880 m
const file = (id, {lng = 126.99, lat = 37.5, type = 'branch', name = id.slice(-3)} = {}) => ({schemaVersion: 1, id, name, type, start: '가', end: '마',
  path: [Math.round(lng * 1e5), Math.round(lat * 1e5), 1000, 0, 1000, 0, 1000, 0, 1000, 0],
  stops: [[0, 's0', '가'], [1, 's1', '나'], [2, 's2', '다'], [3, 's3', '라', 1], [4, 's4', '마']]});
const cellOf = (lng, lat) => `${Math.floor(lat / .02)}_${Math.floor(lng / .025)}`;
const indexOf = (files, at = [127, 37.5]) => ({schemaVersion: 1, cell: [.02, .025], routes: files.map(({id, name, type}) => ({id, name, type})),
  cells: {[cellOf(...at)]: files.map((_, number) => number)}});
const bus = (routeId, stopSequence, extra = {}) => ({id: `${routeId}-1`, routeId, lng: 127, lat: 37.5, stopSequence, receivedAt: null, precision: 'stop', ...extra});
const reply = (routeId, buses, {status = 'fresh', ago = 0} = {}) => ({schemaVersion: 1, mode: 'live', pollAfterSeconds: 30, buses,
  routes: {[routeId]: {status, fetchedAt: new Date(Date.now() - ago).toISOString()}}});

test('노선 id 앞글자로 지역을 가린다 — 서울(숫자)은 지역이 없다', () => {
  assert.equal(busRegionOf('g200000006')?.id, 'gyeonggi');
  assert.equal(busRegionOf(SEOUL), null);
});

test('노선 파일: 차로 적힌 선을 더해 풀고 · 순번은 지나는 지점도 차지하고 · maeul 은 마을버스로 그린다', () => {
  const raw = readRegionRoute(file('g1', {type: 'maeul'}));
  assert.deepEqual(raw.path.at(-1), [127.03, 37.5]);
  assert.equal(raw.type, 'village');
  const route = regionBusRoute(raw);
  assert.equal(route.marks.length, 5);
  assert.deepEqual(route.geometry.stops.map(item => item.stop.name), ['가', '나', '다', '마'], '서지 않는 지점은 정류장으로 치지 않는다');
  assert.equal(route.marks[4], route.geometry.total);
  assert.throws(() => readRegionRoute({schemaVersion: 2}), /Unsupported/);
  assert.throws(() => readRegionIndex({schemaVersion: 2}), /Unsupported/);
});

test('실제 경기 노선 파일도 순번마다 선 위 자리가 있고 뒤로 가지 않는다', () => {
  const folder = new URL('../data/bus/gyeonggi/', import.meta.url), index = readRegionIndex(JSON.parse(readFileSync(new URL('index.json', folder), 'utf8')));
  for (let at = 0; at < index.routes.length; at += 60) {
    const raw = readRegionRoute(JSON.parse(readFileSync(new URL(`${index.routes[at].id}.json`, folder), 'utf8'))), route = regionBusRoute(raw);
    assert.ok(route, raw.id);
    assert.equal(route.marks.length, raw.stops.length);
    assert.ok(route.marks.every((mark, order) => Number.isFinite(mark) && (!order || mark >= route.marks[order - 1])), raw.id);
  }
});

test('고르기: 가운데 칸의 노선부터 보고, 화면 안에 서는 노선 8개가 모이면 더 받지 않으며 40개까지만 본다', async () => {
  const index = {cell: [.02, .025], routes: Array.from({length: 4}, (_, at) => ({id: `g${at}`})), cells: {[cellOf(127, 37.5)]: [2, 1], [cellOf(127.026, 37.5)]: [0, 1]}};
  assert.deepEqual(regionCandidates(index, [126.999, 37.499, 127.03, 37.501], [127.001, 37.5]), ['g2', 'g1', 'g0'], '화면에 안 걸친 칸은 빠진다');
  const measure = ([lng]) => lng <= 127.0001 ? Math.abs(lng - 127) : null;
  const near = readRegionRoute(file('g1')), far = readRegionRoute(file('g2', {lng: 127.2}));
  assert.ok(regionRouteRank(near, measure) < 1e-9); assert.equal(regionRouteRank(far, measure), null);
  const asked = [], ids = Array.from({length: 100}, (_, at) => `g${at}`), load = make => async id => { asked.push(id); return make(id); };
  const picked = await pickRegionRoutes(ids, measure, load(id => ({...near, id})));
  assert.equal(picked.length, 8); assert.equal(asked.length, 8);
  asked.length = 0;
  assert.deepEqual(await pickRegionRoutes(ids, measure, load(() => far)), []); assert.equal(asked.length, 40);
  assert.equal((await pickRegionRoutes(['a', 'b'], measure, async id => id === 'a' ? null : near)).length, 1, '하나를 못 받아도 나머지는 고른다');
});

test('움직임: along 이면 350 m 를 넘어도 선을 따라가고, 뒤로는 옮겨 놓으며, 서울(기본값)은 전과 같다', () => {
  const still = {from: 100, to: 100, startedAt: 0, duration: 0};
  const ahead = nextBusMotion(still, 2900, 1000, {interval: 60000, along: true});
  assert.equal(busMotionDistance(ahead, 1000), 100);
  assert.ok(busMotionDistance(ahead, 31000) > 100 && busMotionDistance(ahead, 31000) < 2900);
  assert.equal(busMotionDistance(ahead, 1e6), 2900, '받은 정류소를 넘지 않는다');
  assert.equal(nextBusMotion({...still, from: 2900, to: 2900}, 100, 1000, {interval: 60000, along: true}).duration, 0);
  assert.equal(nextBusMotion(still, 2900, 1000, {interval: 60000}).duration, 0);
});

test('길찾기에서 버스 이름을 맞출 때 지도에서 본 경기 노선은 빼고 찾는다', () => {
  const path = [[127, 37.5], [127.01, 37.51]];
  const data = prepareBusData({schemaVersion: 1, routes: [{id: SEOUL, name: '100', type: 'trunk', stopIds: [], path}]}, {schemaVersion: 1, stops: []});
  const legs = [{type: 'bus', route: '100', path}];
  assert.deepEqual(journeyBusRouteIds(data, legs), [SEOUL]);
  data.routeById.set('g1', regionBusRoute(readRegionRoute(file('g1', {name: '100'}))));
  assert.deepEqual(journeyBusRouteIds(data, legs), [SEOUL]);
});

// ---- 층: 서울 노선 하나 + 경기 노선 ----
const node = () => ({hidden: false, disabled: false, value: 'auto', dataset: {}, style: {}, classList: {add() {}, remove() {}, toggle() {}}, append() {}, remove() {}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, querySelector: () => null, replaceChildren() {}});
async function withRegion({files = [file('g1')], live = () => null, zoom = 16, broken = () => false}, run) {
  const names = ['document', 'localStorage', 'matchMedia', 'devicePixelRatio', 'cancelAnimationFrame', 'requestAnimationFrame'];
  const originals = names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  const sources = new Map(), canvas = {clientWidth: 400, clientHeight: 400, style: {}}, view = {zoom, lng: 127, lat: 37.5}, requested = [];
  const map = {addSource(id, value) { sources.set(id, {...value, setData(data) { this.data = data; }}); }, addLayer() {}, getLayer: () => null, getSource: id => sources.get(id),
    removeLayer() {}, removeSource() {}, setFilter() {}, setPaintProperty() {}, triggerRepaint() {}, getCanvas: () => canvas, getContainer: () => node(), on() {}, off() {},
    getZoom: () => view.zoom, getCenter: () => ({lng: view.lng, lat: view.lat}),
    getBounds: () => ({getWest: () => view.lng - .012, getSouth: () => view.lat - .012, getEast: () => view.lng + .012, getNorth: () => view.lat + .012})};
  Object.assign(globalThis, {document: {documentElement: {dataset: {}}, createElement: node, getElementById: () => null, querySelector: () => null, addEventListener() {}, removeEventListener() {}, hidden: false},
    localStorage: {getItem: () => null, setItem() {}}, matchMedia: () => ({matches: false, addEventListener() {}, removeEventListener() {}}), devicePixelRatio: 1, cancelAnimationFrame() {}, requestAnimationFrame: () => 1});
  const seoul = {id: SEOUL, name: '100', type: 'trunk', stopIds: ['01', '02'], path: [[127, 37.5], [127.01, 37.505]]};
  const stops = [{id: '01', name: '출발', arsId: '00123', lng: 127, lat: 37.5}, {id: '02', name: '회차', lng: 127.01, lat: 37.505}];
  const body = url => {
    if (url === '/data/bus/routes.json') return {schemaVersion: 1, routes: [seoul]};
    if (url === '/data/bus/stops.json') return {schemaVersion: 1, stops};
    if (url === LIST) return indexOf(files);
    const one = files.find(item => url === `/data/bus/gyeonggi/${item.id}.json`);
    if (one && broken()) return new Error('노선 파일 끊김');
    return one ?? live(askedRoutes(url), url) ?? {schemaVersion: 1, mode: 'live', buses: [], routes: {}};
  };
  let layer;
  try {
    layer = createBusLayer({map, fetcher: async url => {
      requested.push(url);
      const json = await body(url);
      if (json instanceof Error) throw json;
      return {ok: true, json: async () => json};
    }});
    await turn();
    await run({layer, requested, view, feed: layer.feeds[0]});
  } finally {
    layer?.destroy();
    for (const [name, descriptor] of originals) { if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name]; }
  }
}

test('줌 16 아래에서는 경기 자료를 하나도 받지 않는다', () => withRegion({zoom: 15.9}, async ({requested}) => {
  assert.ok(!requested.some(url => url.includes('gyeonggi'))); assert.deepEqual(liveAsks(requested), []);
}));

test('경계: 서울과 경기를 따로 묻고 각각 최대 8개, 서울 주소는 그대로다', () => {
  const files = Array.from({length: 12}, (_, at) => file(`g${100 + at}`));
  return withRegion({files}, async ({layer, requested}) => {
    const asks = liveAsks(requested);
    assert.deepEqual(asks.filter(url => !regionAsks(requested).includes(url)), [`/api/bus/live?routes=${SEOUL}`]);
    assert.equal(regionAsks(requested).length, 1);
    const ids = askedRoutes(regionAsks(requested)[0]);
    assert.equal(ids.length, 8); assert.ok(ids.every(id => id.startsWith('g')));
    assert.equal(requested.filter(url => /gyeonggi\/g/.test(url)).length, 8, '고른 노선 파일만 받는다');
    const count = requested.length; layer.refreshView(); await turn();
    assert.equal(requested.length, count, '지도가 그대로면 다시 받지 않는다');
  });
});

test('경기 노선을 고르면 그 노선만 경기로 묻고 서울 요청은 멈춘다. 놓으면 둘 다 돌아온다', () => withRegion({}, async ({layer, requested, feed}) => {
  requested.length = 0;
  layer.select({kind: 'route', id: 'g1'}, 'g1'); await turn();
  assert.deepEqual(liveAsks(requested), ['/api/bus/live?routes=g1&focus=g1']);
  assert.equal(layer.pollTimer, 0); assert.equal(layer.detailView().kind, 'route');
  layer.select({kind: 'route', id: SEOUL}, SEOUL); await turn();
  assert.deepEqual(liveAsks(requested).slice(1), [`/api/bus/live?routes=${SEOUL}&focus=${SEOUL}`]); assert.equal(feed.timer, 0);
  layer.clearSelection(); await turn();
  assert.deepEqual(layer.requested, [SEOUL]); assert.deepEqual(feed.requested, ['g1']);
}));

test('경기 요청이 답이 없거나 끊겨도 서울 버스는 흐려지지 않고, 반대도 그렇다', () => {
  const seoulBus = () => ({schemaVersion: 1, mode: 'live', buses: [{id: 's1', routeId: SEOUL, lng: 127, lat: 37.5, receivedAt: new Date().toISOString()}], routes: {[SEOUL]: {status: 'fresh', fetchedAt: new Date().toISOString()}}});
  let broken = null;
  return withRegion({live: ids => ids[0] === broken ? new Error('끊김') : ids[0] === 'g1' ? reply('g1', [bus('g1', 2)]) : seoulBus()}, async ({layer, feed}) => {
    assert.deepEqual([...layer.fleet.keys()].sort(), ['g1-1', 's1']);
    broken = 'g1'; await layer.pollRegion(feed); await turn();
    assert.equal(feed.mode, 'error'); assert.equal(layer.mode, 'live');
    assert.equal(layer.fleet.get('s1').stale, false); assert.equal(layer.fleet.get('g1-1').stale, false, '한 번 끊긴 것으로는 흐려지지 않는다');
    broken = SEOUL; await layer.pollLive(); await turn();
    assert.equal(layer.fleet.get('s1').stale, true); assert.equal(layer.fleet.get('g1-1').stale, false);
  });
});

test('갱신이 빠진 응답(error · deferred · stale)에는 경기 버스를 남기고, 새로 받은 응답에 없으면 치운다', () => withRegion({}, async ({layer, feed}) => {
  layer.setLiveData(reply('g1', [bus('g1', 2)]), ['g1'], feed);
  for (const status of ['error', 'deferred', 'stale']) {
    layer.setLiveData(reply('g1', [], {status}), ['g1'], feed);
    assert.equal(layer.fleet.get('g1-1')?.stale, false, status);
  }
  layer.setLiveData({schemaVersion: 1, mode: 'live', buses: [], routes: {[SEOUL]: {status: 'fresh'}}});
  assert.ok(layer.fleet.has('g1-1'), '서울 응답은 경기 버스를 치우지 않는다');
  layer.setLiveData(reply('g1', []), ['g1'], feed);
  assert.ok(!layer.fleet.has('g1-1'));
}));

test('두 번 빠진 만큼(219초) 오래된 자리는 그대로, 240초를 넘으면 흐리게', () => withRegion({}, async ({layer, feed}) => {
  assert.equal(BUS_REGIONS[0].staleMs, 240000);
  layer.setLiveData(reply('g1', [bus('g1', 2)], {status: 'cached', ago: 219000}), ['g1'], feed); layer.checkFreshness();
  assert.equal(layer.fleet.get('g1-1').stale, false);
  layer.fleet.clear();
  layer.setLiveData(reply('g1', [bus('g1', 2)], {status: 'cached', ago: 245000}), ['g1'], feed);
  assert.equal(layer.fleet.get('g1-1').stale, true);
}));

test('처음 본 경기 버스도 바로 가고, 다음 정류소는 소식이 올 때까지 넘지 않는다', () => withRegion({}, async ({layer, feed}) => {
  const {marks} = layer.data.routeById.get('g1'), at = later => layer.shownDistance(layer.fleet.get('g1-1'), performance.now() + later);
  layer.setLiveData(reply('g1', [bus('g1', 2, {nextStopMeters: 880})]), ['g1'], feed);
  assert.ok(Math.abs(at(0) - marks[1]) < 5, '받은 정류소에서 떠난다');
  assert.ok(at(1000) > marks[1] + 3, '1초 뒤에는 움직였다');
  assert.ok(at(600000) < marks[2], '다음 정류소(지나는 지점)를 넘지 않는다');
  const shown = at(0);
  layer.setLiveData(reply('g1', [bus('g1', 4)]), ['g1'], feed);   // 두 정류소(약 1,760 m) 앞 · 지나는 지점의 순번
  assert.ok(Math.abs(at(0) - shown) < 5, '옮겨 놓지 않는다');
  assert.ok(at(15000) > marks[1] && at(15000) < marks[3] + 200);
  assert.ok(at(600000) >= marks[3]); assert.ok(at(600000) < (marks[4] ?? Infinity));
}));

test('경기 버스: 같은 정류소 소식이 또 와도 뒤로 가거나 처음부터 다시 가지 않고, 늦게 받은 자리는 흐른 만큼 가 있다', () => withRegion({}, async ({layer, feed}) => {
  const {marks} = layer.data.routeById.get('g1'), region = feed.region, [mark, next] = [marks[1], marks[2]];
  const shown = (motion, now) => busMotionDistance(motion, now), T = 1e12;
  const first = layer.regionMotion(region, undefined, mark, next, T, false, 0, T, 30000), seen = {snapped: mark, observed: T, stale: false, ...first};
  const again = layer.regionMotion(region, seen, mark, next, T + 20000, false, 20000, T + 20000, 30000);
  assert.equal(again.since, T); assert.ok(Math.abs(shown(again.motion, 20000) - shown(first.motion, 20000)) < .01);
  assert.ok(shown(again.motion, 50000) > shown(first.motion, 30000));
  const sooner = layer.regionMotion(region, seen, mark, next, T, false, 5000, T + 5000, 1000);   // 다음 때가 당겨져도 빨라지지 않는다
  assert.ok(Math.abs(shown(sooner.motion, 6000) - shown(first.motion, 6000)) < 1);
  assert.equal(shown(layer.regionMotion(region, undefined, mark, next, T - 60000, false, 0, T, 30000).motion, 0), regionLead(region, mark, next, T - 60000, T));
  const moved = layer.regionMotion(region, seen, next, marks[3], T + 60000, false, 60000, T + 60000, 30000);
  assert.equal(moved.since, T + 30000, '보던 중에 넘어간 정류소는 두 소식의 가운데에 지난 것으로 본다');
  const back = layer.regionMotion(region, {...seen, snapped: marks[3], motion: {from: marks[3], to: marks[3], startedAt: 0, duration: 0}}, mark, next, T, false, 0, T, 30000);
  assert.ok(Math.abs(shown(back.motion, 0) - mark) < 1, '새 운행은 옮겨 놓는다');
}));

test('경기 버스: 자료 시각이 없거나 오래됐거나 움직임 줄이기면 가지 않는다. 흐려질 때는 그리던 자리에 선다', () => withRegion({}, async ({layer, feed}) => {
  const {marks} = layer.data.routeById.get('g1'), [mark, next] = [marks[1], marks[2]], T = 1e12, still = ({motion}, at) => { assert.equal(motion.from, at); assert.equal(motion.to, at); };
  still(layer.regionMotion(feed.region, undefined, mark, next, null, false, 0, T, 30000), mark);
  still(layer.regionMotion(feed.region, undefined, mark, next, T - 300000, true, 0, T, 30000), mark);
  still(layer.regionMotion(feed.region, undefined, marks.at(-1), undefined, T, false, 0, T, 30000), marks.at(-1));   // 종점
  layer.setLiveData(reply('g1', [bus('g1', 2)]), ['g1'], feed);
  const live = layer.fleet.get('g1-1'); live.motion = {...live.motion, startedAt: live.motion.startedAt - 10000};
  const shown = layer.shownDistance(live, performance.now()); layer.freeze(live);
  assert.ok(Math.abs(layer.shownDistance(live, performance.now()) - shown) < 2 && shown > mark, '갈 자리로 건너뛰지 않는다');
  layer.reduced.matches = true; still(layer.regionMotion(feed.region, undefined, mark, next, T, false, 0, T, 30000), mark);
}));

test('순번이 노선 자료와 안 맞는 경기 버스는 짐작한 자리에 그리지 않는다', () => withRegion({}, async ({layer, feed}) => {
  layer.setLiveData(reply('g1', [bus('g1', 99)]), ['g1'], feed);
  assert.equal(layer.fleet.size, 0);
}));

test('노선 목록을 못 받으면 서울은 그대로 받고, 목록은 나중에 다시 받도록 걸어 둔다', () => withRegion({files: null}, async ({requested, feed}) => {
  assert.deepEqual(liveAsks(requested), [`/api/bus/live?routes=${SEOUL}`]);
  assert.equal(feed.index, null); assert.ok(feed.retry);
}));

test('그리기: 화면 밖 경기 버스는 노선을 도로에 맞추지 않고, 서울은 전처럼 화면 밖이어도 맞춘다', () => withRegion({}, async ({layer, feed, view}) => {
  layer.setLiveData(reply('g1', [bus('g1', 2)]), ['g1'], feed);   // 둘째 정류소 = 경도 127
  layer.setLiveData({schemaVersion: 1, mode: 'live', buses: [{id: 's1', routeId: SEOUL, lng: 127, lat: 37.5, receivedAt: new Date().toISOString()}], routes: {[SEOUL]: {status: 'fresh'}}});
  layer.map.querySourceFeatures = () => [];
  let snapped = [], drawn = []; const snapLine = layer.roads.snapLine.bind(layer.roads);
  layer.roads.snapLine = (path, ...rest) => { snapped.push(path === layer.fleet.get('s1').path ? SEOUL : 'g1'); return snapLine(path, ...rest); };
  layer.renderer.render = (gl, matrix, scene) => { drawn = scene.vehicles; };
  const show = lng => {
    view.lng = lng; layer.roads.version++; snapped = []; drawn = [];
    const [x, y] = busMercator([lng, 37.5]), scale = 512 * 2 ** 16 * 2 / 400;
    layer.render({}, [scale, 0, 0, 0, 0, -scale, 0, 0, 0, 0, 0, 0, -x * scale, y * scale, 0, 1]);
  };
  show(127); assert.deepEqual(snapped.sort(), [SEOUL, 'g1']); assert.equal(drawn.length, 2);
  show(127.1); assert.deepEqual(snapped, [SEOUL]); assert.equal(drawn.length, 0);
}));

test('경기 버스 앞뒤만 도로에 맞춘 자리는 노선 전체를 맞춘 자리와 같고, 도로가 그대로면 다시 맞추지 않는다', () => withRegion({}, async ({layer, feed}) => {
  layer.setLiveData(reply('g1', [bus('g1', 2)]), ['g1'], feed);
  const one = layer.fleet.get('g1-1'), lane = {type: 'Feature', properties: {class: 'primary'}, geometry: {type: 'LineString', coordinates: [[126.98, 37.50005], [127.05, 37.50005]]}};
  layer.roads.update([lane]);
  const whole = layer.roads.snapLine(one.path); let count = 0; const snapLine = layer.roads.snapLine.bind(layer.roads);
  layer.roads.snapLine = (...rest) => { count++; return snapLine(...rest); };
  assert.ok(whole.samples[100].width != null, '도로에 맞춰졌다');
  for (let distance = 0; distance <= one.path.total; distance += 37) {
    const part = layer.regionPose(one, distance), full = busLinePointAt(whole, distance);
    assert.ok(Math.hypot((part.coordinate[0] - full.coordinate[0]) * 88000, (part.coordinate[1] - full.coordinate[1]) * 111000) < .1, `${distance} m`);
    assert.ok(Math.abs(part.laneWidth - full.laneWidth) < .01);
  }
  assert.ok(count > 5 && count < 25, `${count}`);
  const before = count; layer.regionPose(one, one.path.total); assert.equal(count, before);
  layer.roads.version++; layer.regionPose(one, one.path.total); assert.equal(count, before + 1);
}));

test('노선 파일을 모두 못 받아도 다시 받기 예약이 남고, 숨겼다 다시 보면 다시 건다', () => {
  let down = true;
  return withRegion({broken: () => down}, async ({layer, feed}) => {
    assert.deepEqual(feed.picked.ids, []); assert.ok(feed.retry, '처음 못 받았을 때');
    feed.picked = null; feed.key = 'g9|'; feed.picking = null; layer.refreshView(); await turn();
    assert.ok(feed.retry, '묻던 노선이 있다가 하나도 못 받았을 때');
    layer.stopLive(); assert.equal(feed.retry, 0);
    layer.refreshView(); assert.ok(feed.retry, '다시 볼 때');
    down = false; feed.picked.until = 0; layer.refreshView(); await turn();
    assert.deepEqual(feed.requested, ['g1']); assert.equal(feed.picked.until, Infinity);
  });
});

test('고르는 중에 화면을 숨기거나 줌을 줄이면 남은 노선 파일을 받지 않는다', () => {
  const files = Array.from({length: 40}, (_, at) => file(`g${at + 1}`, {lng: 127.2}));   // 모두 화면 밖이라 끝까지 찾는다
  return withRegion({files}, async ({layer, requested, view, feed}) => {
    const got = () => requested.filter(url => /gyeonggi\/g/.test(url)).length;
    assert.equal(got(), 40);
    feed.files.clear(); feed.picked = null; requested.length = 0;
    layer.refreshView(); view.zoom = 12; layer.refreshView(); await turn(40);
    assert.equal(feed.picking, null); assert.ok(got() <= 8, `${got()}`);
  });
});

test('지나온 동네의 경기 노선은 노선 표에서 빼고, 고른 노선과 버스가 남은 노선은 둔다', () => withRegion({files: [file('g1'), file('g2'), file('g3')]}, async ({layer, feed}) => {
  const ids = () => [...layer.data.routeById.keys()].sort();
  assert.deepEqual(ids(), [SEOUL, 'g1', 'g2', 'g3']);
  layer.setLiveData(reply('g1', [bus('g1', 2)]), ['g1'], feed); layer.selectedRoute = 'g2';
  layer.forgetRegionRoutes(feed, []); assert.deepEqual(ids(), [SEOUL, 'g1', 'g2']);
  layer.selectedRoute = null; layer.fleet.clear();
  layer.forgetRegionRoutes(feed, []); assert.deepEqual(ids(), [SEOUL], '서울 노선은 건드리지 않는다');
}));

test('남은 좌석: 0(만석)과 모름을 가르고, 시트를 연 채 새 위치가 오면 같이 바뀐다', () => withRegion({}, async ({layer, feed}) => {
  const receive = seats => layer.setLiveData(reply('g1', [{...bus('g1', 2), ...seats}]), ['g1'], feed);
  receive({remainingSeats: 24});
  layer.selection = {kind: 'bus', id: 'g1-1'}; layer.selectedRoute = 'g1';
  let shown = layer.detailView(); layer.updateDetail = view => { shown = view; };
  assert.equal(shown.grid.seats, 24);
  for (const [seats, expected] of [[{remainingSeats: 0}, 0], [{remainingSeats: 7}, 7], [{remainingSeats: null}, null], [{}, null], [{remainingSeats: -1}, null], [{remainingSeats: '3'}, null]]) {
    receive(seats);
    assert.equal(shown.grid.seats, expected, JSON.stringify(seats));
  }
}));
