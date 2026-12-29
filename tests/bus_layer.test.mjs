import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareBusData, visibleBusRoutes, busRequestURL, busPollDelay, createBusLayer, busRoutesNearStops, journeyBusRouteIds, journeyBusRange, arrivalParts, countdownText, placeStopPosts, busRowByName, BUS_LOOKS, busRoadScale} from '../web/bus/layer.mts';
import {busFade, buildBusPath, busMotionDistance} from '../web/bus/motion.mts';
import {busMercator} from '../web/bus/mesh.mts';
import {createJourneyMap} from '../web/ui/journey.mts';

const stops = {schemaVersion: 1, stops: [
  {id: '01', name: '출발', arsId: '00123', lng: 127, lat: 37.5},
  {id: '02', name: '회차', arsId: null, lng: 127.01, lat: 37.51},
]};
const route = {id: '100000001', name: '100', type: 'trunk', stopIds: ['01', '02', '01'],
  path: [[127, 37.5], [127.01, 37.51], [127, 37.5]], pathSource: 'stops'};

test('v1 adapter preserves repeated stops, string IDs and approximation provenance', () => {
  const data = prepareBusData({schemaVersion: 1, routes: [route]}, stops);
  assert.deepEqual(data.routeById.get(route.id).stopIds, ['01', '02', '01']);
  assert.equal(data.stopById.get('01').arsId, '00123');
  assert.equal(data.routesByStop.get('01').length, 1);
  assert.equal(data.routeById.get(route.id).approximate, true);
  assert.throws(() => prepareBusData({routes: [route]}, stops), /Unsupported/);
});

test('a viewport inside a route bbox but between its arms does not request that route', () => {
  const far = {...route, path: [[126, 37], [126, 38], [128, 38], [128, 37]]};
  const data = prepareBusData({schemaVersion: 1, routes: [far]}, stops);
  assert.equal(visibleBusRoutes(data, [126.9, 37.4, 127.1, 37.6]).length, 0);
});

test('culling, selected-route priority and per-request cap preserve the server budget', () => {
  const routes = Array.from({length: 20}, (_, i) => ({...route, id: String(100000000 + i)}));
  const data = prepareBusData({schemaVersion: 1, routes}, stops);
  const visible = visibleBusRoutes(data, [126.999, 37.499, 127.002, 37.502], routes[19].id);
  assert.equal(visible[0].route.id, routes[19].id);
  const url = new URL(busRequestURL(visible.map(r => r.route.id), routes[19].id), 'http://test');
  assert.equal(url.searchParams.get('routes').split(',').length, 8);
  assert.equal(url.searchParams.get('focus'), routes[19].id);
  assert.equal(new URL(busRequestURL([route.id], 'not-visible'), 'http://test').searchParams.has('focus'), false);
});

test('broken coordinates and unknown stop references never reach the map source', () => {
  const data = prepareBusData({schemaVersion: 1, routes: [
    {...route, stopIds: ['01', 'missing', '02']}, {...route, id: 'broken', path: [[null, 37], [127, 37.5]]},
  ]}, stops);
  assert.equal(data.routeById.size, 1);
  assert.deepEqual(data.routeById.get(route.id).stopIds, ['01', '02']);
});

let arrivalBody = {schemaVersion: 1, mode: 'live', status: 'fresh', fetchedAt: '2026-10-07T05:05:20Z', ageSeconds: 0, arrivals: [
  {routeId: route.id, name: '100', type: 'trunk', direction: '회차', buses: [{message: '곧 도착', seconds: 40, last: false}, {message: '8분후[5번째 전]', seconds: 480, last: true}]},
  {routeId: '100100513', name: '6100', type: 'airport', direction: null, buses: [{message: '3분후[1번째 전]', seconds: 197, last: false}]},
], errors: []};

async function withLayerFixture(run, enabled=true) {
  const originals = Object.fromEntries(['document', 'localStorage', 'matchMedia', 'devicePixelRatio', 'cancelAnimationFrame'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const node = () => ({style: {}, classList: {toggle() {}}, setAttribute() {}, addEventListener() {}, removeEventListener() {}, after() {}, append() {}, remove() {}, clientWidth: 400, clientHeight: 300,
    getContext: () => ({clearRect() {}, setTransform() {}})});
  const sources = new Map(), canvas = node(), container = node();
  const map = {getLayer: () => true, addLayer() {}, setLayoutProperty() {}, addSource: id => sources.set(id, {setData(data) {this.data=data;}}), getSource: id => sources.get(id),
    getCanvas: () => canvas, getContainer: () => container, getZoom: () => 16, on() {}, off() {},
    getBounds: () => ({getWest: () => 126.99, getSouth: () => 37.49, getEast: () => 127.02, getNorth: () => 37.52})};
  Object.assign(globalThis, {document: {documentElement: {dataset: {}}, createElement: node, getElementById: () => null, querySelector: () => null, addEventListener() {}, removeEventListener() {}, hidden: false},
    localStorage: {getItem: () => null, setItem() {}}, matchMedia: () => ({matches: false, addEventListener() {}, removeEventListener() {}}), devicePixelRatio: 1, cancelAnimationFrame() {}});
  let layer; const requested = [];
  try {
    layer = createBusLayer({map, fetcher: async function(url) {
      // Window.fetch rejects non-Window receivers. Node's fetch alone cannot catch this regression.
      if (this !== undefined) throw new TypeError('Illegal invocation');
      requested.push(url);
      return {ok: true, json: async () => url.includes('routes.json') ? {schemaVersion: 1, routes: [route]} : url.includes('stops.json') ? stops
        : url.includes('stop=') ? arrivalBody : {schemaVersion: 1, mode: 'unavailable', buses: [], routes: {}}};
    }});
    if (enabled !== null) layer.setEnabled(enabled);
    await new Promise(resolve => setImmediate(resolve));
    await run(layer, requested);
  } finally {
    layer?.destroy();
    for (const [key, descriptor] of Object.entries(originals)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  }
}

test('browser fetch loads routes and live data without an invalid method receiver', () => withLayerFixture((layer, requested) => {
  assert.equal(layer.data?.routeById.size, 1, 'static routes loaded');
  assert.deepEqual(requested, ['/data/bus/routes.json', '/data/bus/stops.json', '/data/bus/gyeonggi/index.json', `/api/bus/live?routes=${route.id}`],
    'two static files, the Gyeonggi route list and one Seoul live request');
}));

test('stops load with nearby buses off, without any live request or default route line', () => withLayerFixture((layer,requested) => {
  assert.equal(layer.enabled,false);
  assert.ok(layer.stopFeatures.length>0);
  assert.equal(requested.length,2);
  assert.equal(layer.map.getSource('bus-routes').data.features.length,0);
  assert.equal(layer.map.getSource('bus-stops'),undefined,'no text/dot stop source remains');
},false));

// 2026-12-13: 노선을 안 고르면 버스 도로망이 비어 차도 안 정류장이 인도로 안 옮겨졌다(버스 켜기는 늘 꺼짐) — 정류장 줌(16)부터는 노선 없이도 도로를 불러온다
test('from the stop zoom the road network loads with no route chosen, so stops pinned in the carriageway move to the pavement', () => withLayerFixture(layer => {
  let zoom = 15.5, asked = 0;
  const lane = {type: 'Feature', properties: {class: 'primary'}, geometry: {type: 'LineString', coordinates: [[126.99, 37.505], [127.02, 37.505]]}};
  Object.assign(layer.map, {getZoom: () => zoom, querySourceFeatures: () => { asked++; return [lane]; }});
  layer.refreshView();
  assert.equal(asked, 0, '정류장이 안 보이는 줌(15.5)에선 노선을 안 고르면 안 부른다');
  assert.equal(layer.roads.version, 0);
  zoom = 16; layer.refreshView();
  assert.ok(asked > 0 && layer.roads.version > 0, '정류장 줌이면 불러온다');
  assert.ok(layer.roads.onRoad(...busMercator([127.005, 37.505])), '도로망이 찼다');
}, false));

test('a stop no drawn route serves (마을버스 · 경기 버스만) is still on the map', () => withLayerFixture(layer => {
  const lone = {id: '09', name: '마을버스만', arsId: '22532', lng: 127.005, lat: 37.505};
  layer.data = prepareBusData({schemaVersion: 1, routes: [route]}, {...stops, stops: [...stops.stops, lone]});
  layer.refreshView();
  assert.ok(layer.stopFeatures.some(f => f.properties.id === '09'));
}, false));

test('a stop number selects its route with the switch off; closing returns to static stops', () => withLayerFixture((layer,requested) => {
  layer.select({kind:'stop',id:'01'},null);
  assert.ok(layer.detailView().rows.some(row=>row.routeId==='100000001'&&row.live));
  assert.deepEqual(requested.slice(2),['/api/bus/live?stop=00123'],'opening a stop asks only for its arrivals, never bus positions');
  layer.routeClick({target:{closest:()=>({dataset:{busRoute:route.id}})}});
  assert.deepEqual(layer.requested,[route.id]);
  assert.equal(layer.enabled,false,'selection does not change the always-show preference');
  assert.equal(layer.map.getSource('bus-routes').data.features.filter(f=>f.properties.kind==='ride').length,1);
  assert.ok(!layer.map.getSource('bus-routes').data.features.some(f=>f.properties.kind==='stop'),'고른 노선 위에는 정류장 동그라미가 없다');
  assert.equal(layer.active(),true);
  layer.clearSelection();
  assert.equal(layer.map.getSource('bus-routes').data.features.length,0);
  assert.ok(layer.stopFeatures.length>0);
  assert.equal(layer.active(),false);
  assert.equal(layer.liveController,null);
},false));

test('a selected stop keeps mock disclosure inside the sheet that covers the map notice', () => withLayerFixture(layer => {
  layer.select({kind:'stop',id:'01'},null);
  layer.routeClick({target:{closest:()=>({dataset:{busRoute:route.id}})}});
  {const view=layer.detailView();assert.equal(view.mock,false);assert.doesNotMatch(view.note,/예시 데이터/);}
  layer.setLiveData({schemaVersion:1,mode:'mock',buses:[],routes:{}},[route.id]);
  assert.equal(layer.detailView().mock,true,'시트에 예시 데이터 · 실제 운행 정보 아님');
},false));

test('number selection and closing notify the shared journey presentation without replacing the stop sheet',()=>withLayerFixture(layer=>{
  const calls=[];layer.onRouteSelect=leg=>calls.push(leg);
  layer.select({kind:'stop',id:'01'},null);
  layer.routeClick({target:{closest:()=>({dataset:{busRoute:route.id}})}});
  assert.equal(calls.at(-1).routeId,route.id);assert.equal(layer.selection.kind,'stop');
  layer.clearSelection();assert.equal(calls.at(-1),null);
},false));

test('background polling is limited by actual stops in the viewport, while selection wins', () => {
  const data=prepareBusData({schemaVersion:1,routes:[route]},stops);
  assert.deepEqual(busRoutesNearStops(data,[127.004,37.504,127.006,37.506]),[], 'a crossing line alone must not spend API quota');
  assert.deepEqual(busRoutesNearStops(data,[127.004,37.504,127.006,37.506],[route.id]),[route.id]);
  const screen={width:390,height:800,project:()=>({x:500,y:200})};
  assert.deepEqual(busRoutesNearStops(data,[126.99,37.49,127.02,37.52],[],screen),[], 'rotated viewport bounds must not include offscreen stops');
  assert.deepEqual(busRoutesNearStops(data,[126.99,37.49,127.02,37.52],[route.id],screen),[route.id], 'an explicit route stays prioritized beyond the viewport');
});

test('legacy journey names need matching geometry; sheet close keeps them, clearing the journey drops them', () => withLayerFixture(layer => {
  const leg={type:'bus',route:'100',path:route.path};
  assert.deepEqual(journeyBusRouteIds(null,[leg]),[], 'journey can begin before z15 has loaded static bus data');
  assert.deepEqual(journeyBusRouteIds(layer.data,[leg]),[route.id]);
  assert.deepEqual(journeyBusRouteIds(layer.data,[{...leg,path:[[126,36],[126.01,36.01]]}]),[]);
  layer.setJourney([leg]);assert.deepEqual(layer.chosenIds(),[route.id]);
  assert.equal(layer.map.getSource('bus-routes').data.features.filter(f=>f.properties.kind==='ride').length,1);
  layer.clearSelection();assert.deepEqual(layer.chosenIds(),[route.id],'시트 닫기 · 다른 시트 열기는 길찾기 버스 구간을 지우지 않는다');
  assert.equal(layer.map.getSource('bus-routes').data.features.filter(f=>f.properties.kind==='ride').length,1);
  layer.clearSelection({journey:true});assert.deepEqual(layer.chosenIds(),[]);
  assert.equal(layer.map.getSource('bus-routes').data.features.length,0);
  layer.map.getZoom=()=>11;
  layer.setJourney([leg]);
  assert.equal(layer.map.getSource('bus-routes').data.features.filter(f=>f.properties.kind==='ride').length,1,'selected journey routes stay visible when fitBounds zooms out');
  assert.equal(layer.active(),true,'journey buses are polled zoomed out too, like a route chosen by number (2026-10-11)');
  layer.clearSelection({journey:true});assert.equal(layer.active(),false,'low zoom without a journey or a chosen route must not poll');
},false));

// 2026-10-11 행님: 길찾기 버스는 탄 정류장 → 내릴 정류장 구간만(노선 전체가 보였다). 정류장 · 노선 번호로 고르면 전체.
test('a journey bus ride matches its direction on an out-and-back line', () => {
  const line = buildBusPath(route.path), half = line.total / 2;
  const back = journeyBusRange(line, {path: [[127.008, 37.508], [127.002, 37.502]]});   // 회차 뒤 돌아오는 쪽을 탔다
  assert.ok(back && back[0] > half && back[1] > back[0] && back[1] < line.total, `got ${back}`);
  const out = journeyBusRange(line, {path: [[127.002, 37.502], [127.008, 37.508]]});
  assert.ok(out && out[1] < half, `got ${out}`);
  assert.equal(journeyBusRange(line, {path: [[126, 36], [126.01, 36.01]]}), null, 'far from the line: draw the whole route');
});

test('a ride just after the turn of an out-and-back line keeps its own pass (Codex: 0→1000→0 m, back 900→600 m)', () => {
  const kx = 111320 * Math.cos(37.5 * Math.PI / 180), at = m => [127 + m / kx, 37.5];
  for (const step of [1000, 100]) {   // 꼭짓점이 적을 때 · 100 m 마다일 때
    const marks = []; for (let m = 0; m <= 1000; m += step) marks.push(m); for (let m = 1000 - step; m >= 0; m -= step) marks.push(m);
    const range = journeyBusRange(buildBusPath(marks.map(at)), {path: [at(900), at(600)]});
    assert.ok(range && Math.abs(range[0] - 1100) < 5 && Math.abs(range[1] - 1400) < 5, `step ${step}: got ${range}`);
  }
});

test('between the same two stops, the ride takes the branch its shape follows', () => {
  const A = [127, 37.5], U = [127.005, 37.503], B = [127.01, 37.5], L = [127.005, 37.497];
  const line = buildBusPath([A, U, B, L, A, L, B]);   // 위로 한 바퀴 돌고, 다시 아래로 B 까지
  const range = journeyBusRange(line, {path: [A, L, B]});
  const lower = line.distances[4], end = line.total;
  assert.ok(range && Math.abs(range[0] - lower) < 5 && Math.abs(range[1] - end) < 5, `got ${range}, lower branch ${lower}–${end}`);
});

test('a journey draws only the ridden part of its bus route; a route number draws all of it', () => withLayerFixture(layer => {
  const lines = () => layer.map.getSource('bus-routes').data.features.filter(f => f.properties.kind === 'ride').map(f => f.geometry.coordinates);
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4;
  layer.setJourney([{type: 'bus', route: '100', path: [[127.002, 37.502], [127.008, 37.508]]}]);
  const ride = lines();
  assert.equal(ride.length, 1);
  assert.ok(near(ride[0][0], [127.002, 37.502]) && near(ride[0].at(-1), [127.008, 37.508]), 'from boarding to alighting only');
  const stops = layer.map.getSource('bus-routes').data.features.filter(f => f.properties.kind === 'stop').map(f => f.geometry.coordinates);
  assert.ok(stops.length === 2 && near(stops[0], [127.002, 37.502]) && near(stops[1], [127.008, 37.508]), 'boarding and alighting markers at the cut ends');
  layer.select({kind: 'stop', id: '01'}, null);
  layer.routeClick({target: {closest: () => ({dataset: {busRoute: route.id}})}});
  assert.deepEqual(lines()[0], route.path, 'a route chosen by its number is drawn whole');
}, false));

test('journey buses past where I get off are left out; a route chosen by number keeps all its buses', () => withLayerFixture(layer => {
  assert.equal(layer.journeyEnds(), null, 'no journey');
  layer.setJourney([{type: 'bus', route: '100', path: [[127.002, 37.502], [127.008, 37.508]]}]);
  const [[from, end]] = layer.journeyEnds().get(route.id), line = buildBusPath(route.path);
  assert.ok(end > 0 && end < line.total / 2, `alighting on the way out: ${end}`);
  assert.ok(from < 0, 'buses coming from the start of the line up to 5 km before boarding');
  assert.equal(layer.journeyEnds(), layer.journeyEnds(), 'kept until the journey changes');
  layer.routeClick({target: {closest: () => ({dataset: {busRoute: route.id}})}});
  assert.equal(layer.journeyEnds(), null);
}, false));

// 2026-10-11 행님: 버스 선이 줌 15 에서 툭 바뀌었다 → 줌 14 부터 도로에 붙인 선(lod road)을 짝으로 넣고 층 투명도가 14~15 사이에 엇갈려 바꾼다
test('from zoom 14 a bus line carries its road-snapped twin, also when a pinch crosses 14 before the hand lifts', () => withLayerFixture(async layer => {
  let zoom = 13.5;
  Object.assign(layer.map, {getZoom: () => zoom, isMoving: () => true,
    querySourceFeatures: () => [{type: 'Feature', properties: {class: 'primary'}, geometry: {type: 'LineString', coordinates: [[126.999, 37.499], [127.011, 37.511]]}}]});
  const of = kind => layer.map.getSource('bus-routes').data.features.filter(f => f.properties.kind === kind).map(f => f.properties.lod ?? '-').join(',');
  layer.setJourney([{type: 'bus', route: '100', path: [[127.002, 37.502], [127.008, 37.508]]}]);
  assert.equal(of('ride'), '-', 'below 14: the matched display line alone, always opaque');
  assert.equal(of('stop'), '-,-');
  zoom = 14.3; layer.zoom();   // 핀치 중(moveend 없음)에 14 를 넘음
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.match(of('ride'), /^(road,)+plan$/, 'both lines, the display line on top (it fades out over the road one)');
  assert.equal(of('stop'), 'road,plan,road,plan');
  assert.equal(layer.roadLinesPending(), false);
  zoom = 16; layer.hits = []; layer.stopHits = [];
  const hidden = {properties: {routeId: route.id, lod: 'plan'}}, picked = [];
  layer.select = (...a) => picked.push(a);
  layer.map.queryRenderedFeatures = () => [hidden];
  assert.equal(layer.selectAt({x: 10, y: 10}), false, 'a faded-out display line is not a click target');
  layer.map.queryRenderedFeatures = () => [hidden, {properties: {routeId: route.id, lod: 'road'}}];
  assert.equal(layer.selectAt({x: 10, y: 10}), true); assert.deepEqual(picked, [[{kind: 'route', id: route.id}, route.id]]);
  delete layer.select; zoom = 14.3;
  layer.map.querySourceFeatures = () => [];
  layer.roads = new (layer.roads.constructor)(); layer.refreshView();
  assert.equal(of('ride'), '-', 'no road loaded yet: no twin, so the display line does not fade out');
  assert.equal(layer.roadLinesPending(), true);
}, false));

// 2026-10-11 행님: 길찾기 결과에서 고른 경로 카드를 누르면 시트가 닫히며(closeSheet → clearSelection) 버스 경로만 사라졌다
test('a journey bus leg stays on the map when its sheet closes, and goes with the route', () => withLayerFixture(layer => {
  class Bounds{constructor(a){this.a=a}extend(){return this}}
  const map={...layer.map,setPaintProperty(){},triggerRepaint(){},fitBounds(){},moveLayer(){}};
  const journeyMap=createJourneyMap({map,maplibregl:{LngLatBounds:Bounds},colors:{},byId:new Map(),cityCoords:()=>[],stopPos:()=>[0,0],cityViaduct:null,sheetPad:()=>0,
    journeyCasingPaint:()=>({}),journeyRidePaint:()=>({}),journeyStopPaint:()=>({}),live:{busLayer:layer,settings:{track:{kind:'ground'}},stationAlpha:1}});
  const rides=()=>layer.map.getSource('bus-routes').data.features.filter(f=>f.properties.kind==='ride').length;
  journeyMap.showRoute({legs:[{type:'walk',path:[[126.999,37.5],route.path[0]]},{type:'bus',route:'100',path:route.path},{type:'walk',path:[route.path.at(-1),[127.001,37.5]]}]});
  assert.equal(rides(),1);
  layer.clearSelection();   // what closeSheet · openSheet(other) call
  assert.equal(rides(),1,'the bus leg stays with the journey route and its bar');
  assert.deepEqual(layer.chosenIds(),[route.id]);
  layer.select({kind:'stop',id:'01'},null);layer.clearSelection();   // a stop tapped after the sheet closed, then its sheet closed
  assert.equal(rides(),1,'a stop alone does not replace the journey bus leg');
  journeyMap.clearRoute();   // the bar's ✕, or a new search from a station
  assert.equal(rides(),0);assert.deepEqual(layer.chosenIds(),[]);
},false));

test('an older cached observation cannot move a bus behind a newer observation', () => withLayerFixture(layer => {
  layer.setEnabled(false);
  const now = Date.now();
  const feed = (lng, at) => ({schemaVersion: 1, mode: 'live', fetchedAt: new Date(at).toISOString(),
    buses: [{id: 'vehicle-1', routeId: route.id, lng, lat: 37.5 + lng - 127, receivedAt: new Date(at).toISOString()}], routes: {}});
  layer.setLiveData(feed(127.005, now), [route.id]);
  const latest = layer.fleet.get('vehicle-1');
  for (const age of [10000, 660000]) {
    layer.setLiveData(feed(127.001, now - age), [route.id]);
    assert.ok(layer.fleet.has('vehicle-1'), 'an expired older snapshot must not delete a newer bus');
    assert.equal(layer.fleet.get('vehicle-1').observed, latest.observed);
    assert.equal(layer.fleet.get('vehicle-1').motion.to, latest.motion.to);
    assert.equal(layer.fleet.get('vehicle-1').stale, false);
  }
}));

// 2026-10-11 버스가 정류장도 아닌 데서 섬: 운영 470 · 143 재현(메모 20261011-버스-정확도-멈춤)
test('the next poll follows the server refresh time, not a fixed 30 s after the last answer', () => {
  const at = (status, retryAfterSeconds) => ({status, retryAfterSeconds});
  const ids = ['100000001', '100000002'];
  assert.equal(busPollDelay({pollAfterSeconds: 30, routes: {[ids[0]]: at('cached', 2)}}, ids.slice(0, 1)), 5000, 'a 28 s-old cache is asked again soon');
  assert.equal(busPollDelay({pollAfterSeconds: 30, routes: {[ids[0]]: at('fresh', 30)}}, ids.slice(0, 1)), 32000, 'just after the server can refresh it');
  assert.equal(busPollDelay({pollAfterSeconds: 15, routes: {[ids[0]]: at('fresh', 30), [ids[1]]: {status: 'deferred', retryAfterSeconds: 9}}}, ids), 15000);
  assert.equal(busPollDelay({pollAfterSeconds: 30, routes: {[ids[0]]: at('cached', 20), [ids[1]]: at('cached', 9)}}, ids), 11000);
  assert.equal(busPollDelay({pollAfterSeconds: 15, routes: {}}, []), 15000);
});

test('a bus keeps moving until the next fresh answer, even when its two GPS times were 15 s apart', () => withLayerFixture(layer => {
  layer.setEnabled(false);
  const t0 = Date.now() - 20000;
  const feed = (lng, at) => ({schemaVersion: 1, mode: 'live', fetchedAt: new Date().toISOString(), pollAfterSeconds: 30,
    buses: [{id: 'vehicle-1', routeId: route.id, lng, lat: 37.5 + lng - 127, receivedAt: new Date(at).toISOString()}],
    routes: {[route.id]: {status: 'fresh', ageSeconds: 0, retryAfterSeconds: 30}}});
  layer.setLiveData(feed(127.001, t0), [route.id]);
  layer.setLiveData(feed(127.002, t0 + 15000), [route.id]);
  const bus = layer.fleet.get('vehicle-1');
  assert.ok(bus.motion.to > bus.motion.from + 100, 'it moves to the new position');
  assert.ok(bus.motion.duration >= 32000, `it arrives when the next answer is due, not after the 15 s GPS gap (${bus.motion.duration} ms)`);
  // 28초 뒤 같은 GPS 시각이 다시 온다(서버가 이번엔 못 받았거나 그 차의 원자료가 안 바뀜): 다음 응답 때까지 남은 길만 늘인다
  const realNow = performance.now, later = bus.motion.startedAt + bus.motion.duration - 2000;
  performance.now = () => later;
  try {
    const shown = busMotionDistance(bus.motion, later);
    layer.setLiveData(feed(127.002, t0 + 15000), [route.id]);
    const again = layer.fleet.get('vehicle-1').motion;
    assert.equal(again.to, bus.motion.to, 'the same GPS time again is not a new position: no invented movement past it');
    assert.ok(Math.abs(busMotionDistance(again, later) - shown) < 1e-6, 'no jump');
    assert.ok(again.startedAt + again.duration >= later + 32000, 'it reaches the known position when the next answer is due, instead of standing');
  } finally { performance.now = realNow; }
  assert.equal(busPollDelay({pollAfterSeconds: 30, routes: {[route.id]: {status: 'stale', retryAfterSeconds: 300, reason: 'backoff'}}}, [route.id]), 60000,
    'a long server back-off still asks within the 90 s watch window');
}));

test('two recent observations: the bus is drawn ahead of the last GPS by its speed, capped at the next stop (덕배 2026-10-12)', () => withLayerFixture(layer => {
  layer.setEnabled(false);
  const t0 = Date.now() - 40000;
  const feed = (lng, at) => ({schemaVersion: 1, mode: 'live', fetchedAt: new Date().toISOString(), pollAfterSeconds: 30,
    buses: [{id: 'vehicle-1', routeId: route.id, lng, lat: 37.5 + lng - 127, receivedAt: new Date(at).toISOString()}],
    routes: {[route.id]: {status: 'fresh', ageSeconds: 0, retryAfterSeconds: 30}}});
  layer.setLiveData(feed(127.001, t0), [route.id]);
  const first = layer.fleet.get('vehicle-1');
  assert.equal(first.motion.to, first.snapped, 'one observation: no speed, no guess');
  layer.setLiveData(feed(127.0015, t0 + 20000), [route.id]);
  const bus = layer.fleet.get('vehicle-1'), next = bus.path.stops.map(s => s.distance).find(d => d > bus.snapped + 1);
  assert.ok(bus.motion.to > bus.snapped + 50, `ahead of the GPS (${bus.snapped.toFixed(0)} → ${bus.motion.to.toFixed(0)} m)`);
  assert.ok(bus.motion.to <= Math.min(next, bus.snapped + 400) + 1e-6, 'within the next stop and 400 m');
}));

test('learned pace: one observation is already drawn ahead, and the pace file is asked once (덕배 2026-10-14)', () => withLayerFixture(async layer => {
  layer.setEnabled(false);
  const asked = [], hours = Object.fromEntries(Array.from({length: 24}, (_, h) => [h, Array(80).fill(100)]));   // 10 m/s
  layer.fetcher = async url => { asked.push(url); return {ok: true, json: async () => url.endsWith('index.json') ? {schemaVersion: 1, routes: [route.id]}
    : {schemaVersion: 1, routeId: route.id, bin: 50, hours}}; };
  const t0 = Date.now() - 40000;
  const feed = at => ({schemaVersion: 1, mode: 'live', fetchedAt: new Date().toISOString(), pollAfterSeconds: 30,
    buses: [{id: 'vehicle-1', routeId: route.id, lng: 127.001, lat: 37.501, receivedAt: new Date(at).toISOString()}],
    routes: {[route.id]: {status: 'fresh', ageSeconds: 0, retryAfterSeconds: 30}}});
  layer.setLiveData(feed(t0), [route.id]);
  assert.equal(layer.fleet.get('vehicle-1').motion.to, layer.fleet.get('vehicle-1').snapped, 'pace not here yet: as before');
  for (let i = 0; i < 5; i++) await new Promise(resolve => setImmediate(resolve));
  const waiting = layer.fleet.get('vehicle-1');
  assert.ok(waiting.motion.track, 'it leaves as soon as the pace file is here, not at the next answer');
  layer.setLiveData(feed(t0 + 1000), [route.id]);
  const bus = layer.fleet.get('vehicle-1'), ahead = busFade(bus.motion, bus.motion.startedAt + 1000).distance - bus.snapped;
  assert.ok(Math.abs(ahead - 400) < 30, `39 s old at 10 m/s: drawn where it is now (${ahead.toFixed(0)} m ahead of the GPS)`);
  assert.ok(bus.motion.to <= bus.snapped + 1200 + 30, 'never past what 2 minutes of the learned pace gives');
  // 앞질러 서서 기다리는 버스: 다시 그리기는 이어지지만 가마꾼은 제자리에서 달리지 않는다
  let drawn = null; const draw = layer.renderer.render, start = bus.motion.startedAt;
  layer.renderer.render = (gl, matrix, scene) => { drawn = scene.vehicles; };
  const realNow = performance.now, followed = bus.motion;
  const spot = [127.005, 37.505], K = 512 * 2 ** 16, [ox, oy] = busMercator(spot), sx = K * 2 / 400, sy = K * 2 / 300;
  const matrix = [sx, 0, 0, 0, 0, -sy, 0, 0, 0, 0, 0, 0, -ox * sx, oy * sy, 0, 1], box = layer.map.getBounds;
  const middle = bus.path.total / 4;   // spot 이 있는 자리(오가는 노선이라 4분의 1)
  layer.map.getBounds = () => ({getWest: () => spot[0] - .002, getSouth: () => spot[1] - .002, getEast: () => spot[0] + .002, getNorth: () => spot[1] + .002});
  layer.selectedRoute = route.id;
  try {
    performance.now = () => start + 5000;
    bus.motion = {from: middle, to: middle + 300, startedAt: start, duration: 60000, track: [{t: 0, d: middle}, {t: 60000, d: middle + 300}]};
    layer.render({}, matrix); assert.equal(drawn[0]?.moving, true, 'it runs while it goes');
    bus.motion = {...bus.motion, track: [{t: 0, d: middle}, {t: 30000, d: middle}, {t: 60000, d: middle + 300}]};
    layer.render({}, matrix); assert.equal(drawn[0]?.moving, false, 'it stands while it waits');
    // 보는 도중 움직임 줄이기를 켜면 지금 자리에 선다
    bus.motion = followed; const shown = busMotionDistance(followed, start + 5000);
    layer.reduced = {...layer.reduced, matches: true, removeEventListener() {}}; layer.motionChanged();
    assert.ok(Math.abs(bus.motion.to - shown) < 1e-6 && !bus.stale, 'reduced motion does not jump to the end of the track');
    layer.reduced = {...layer.reduced, matches: false}; bus.motion = followed;
  } finally { performance.now = realNow; layer.renderer.render = draw; layer.map.getBounds = box; layer.selectedRoute = null; }
  layer.freeze(bus);
  assert.ok(bus.motion.to < bus.snapped + 500, 'an error stops it where it is, not at the end of its track');
  assert.deepEqual(asked, ['/data/bus/pace/index.json', `/data/bus/pace/${route.id}.json`]);
}));

test('a route the server could not refresh this time is not frozen while its positions are recent', () => withLayerFixture(layer => {
  layer.setEnabled(false);
  const at = Date.now() - 40000;
  const feed = lng => ({schemaVersion: 1, mode: 'live', fetchedAt: new Date().toISOString(), pollAfterSeconds: 15,
    buses: [{id: 'vehicle-1', routeId: route.id, lng, lat: 37.5 + lng - 127, receivedAt: new Date(at).toISOString()}],
    routes: {[route.id]: {status: 'stale', ageSeconds: 31, retryAfterSeconds: 2, reason: 'paced'}}});
  layer.setLiveData(feed(127.001), [route.id]);
  assert.equal(layer.fleet.get('vehicle-1').stale, false, 'a 40 s-old position is drawn normally');
  assert.equal(layer.pollMs, 5000, 'and asked again in a few seconds');
  layer.setLiveData({...feed(127.001), buses: [{...feed(127.001).buses[0], id: 'vehicle-2', receivedAt: new Date(Date.now() - 180000).toISOString()}]}, [route.id]);
  assert.equal(layer.fleet.get('vehicle-2').stale, true, 'a position older than two minutes is still shown as delayed');
}));

test('gapped original stop sequences select the return leg of an overlapping route', () => withLayerFixture(layer => {
  layer.setEnabled(false);
  const returnRoute = {...route, stopIds: ['01', '02', '01', '03'], stopSequences: [1, 3, 4, 6],
    path: [[127, 37.5], [127.01, 37.51], [127, 37.5], [127.015, 37.5]]};
  layer.data = prepareBusData({schemaVersion: 1, routes: [returnRoute]}, {...stops, stops: [...stops.stops, {id: '03', name: '종점', lng: 127.015, lat: 37.5}]});
  layer.setLiveData({schemaVersion: 1, mode: 'live', fetchedAt: new Date().toISOString(),
    buses: [{id: 'return-bus', routeId: route.id, lng: 127.005, lat: 37.505, stopSequence: 3}], routes: {}}, [route.id]);
  const bus = layer.fleet.get('return-bus');
  assert.ok(Math.abs(bus.motion.to - (bus.path.distances[1] + bus.path.distances[2]) / 2) < 1,
    'sequence 3 maps to array index 1, halfway along the return leg');
}));

test('the selected next stop refreshes at motion completion within the one-second throttle', () => withLayerFixture(layer => {
  layer.setEnabled(false);
  const now = Date.now();
  layer.setLiveData({schemaVersion: 1, mode: 'live', fetchedAt: new Date(now).toISOString(),
    buses: [{id: 'finishing-bus', routeId: route.id, lng: 127.009, lat: 37.509}], routes: {}}, [route.id]);
  const bus = layer.fleet.get('finishing-bus'), turning = bus.path.stops[1].distance;
  bus.motion = {from: turning - 30, to: turning + 30, startedAt: performance.now(), duration: 2000};
  layer.selection = {kind: 'bus', id: bus.row.id}; layer.selectedRoute = route.id;
  let shown = layer.detailView(); layer.updateDetail = view => { shown = view; };
  assert.deepEqual([shown.grid.next, shown.grid.onPath], ['회차', true]);
  // Completion follows a recent detail refresh and occurs even if the bus left the viewport.
  layer.enabled = true; layer.visible = [];
  bus.motion.startedAt = performance.now() - 2001; layer.detailAt = performance.now() - 100;
  layer.draw();
  assert.deepEqual([shown.grid.next, shown.grid.onPath], ['출발', true]);
}));

test('한 대의 오래된 위치는 지도 전체 지연 알림을 켜지 않고, 노선을 못 받으면 켠다', () => withLayerFixture(layer => {
  layer.fleet.set('old', {stale: true, mock: false, route}); layer.routeStates = {[route.id]: {status: 'cached'}};
  layer.updateStatus();
  assert.equal(layer.notice.textContent, '', '그 버스만 흐리게 그린다');
  layer.routeStates = {[route.id]: {status: 'stale'}};
  layer.updateStatus();
  assert.equal(layer.notice.textContent, '', '고르지 않은 주변 버스가 늦은 것은 알리지 않는다');
  layer.selectedRoute = route.id;
  layer.updateStatus();
  assert.match(layer.notice.textContent, /^버스 위치 갱신 지연/);
}));

// 2026-12-28 사용자 결정: 노선을 안 골라도 줌 16 부터 가운데에서 가까운 노선 최대 8개의 버스를 보인다(2026-10-07 에 껐던 것)
const liveAsks = requested => requested.filter(url => url.startsWith('/api/bus/live?') && !url.includes('stop='));
const askedRoutes = url => new URL(url, 'http://test').searchParams.get('routes').split(',');
const turn = () => new Promise(resolve => setImmediate(resolve));
// 정류장 01 에 노선 12개 · 02 에 노선 하나(가운데가 02 로 옮겨지면 묶음이 바뀐다)
const manyRoutes = () => prepareBusData({schemaVersion: 1, routes: [
  ...Array.from({length: 12}, (_, i) => ({...route, id: String(100000010 + i), stopIds: ['01', '01']})), {...route, id: '100000099', stopIds: ['02', '02']}]}, stops);
function movable(layer) {
  const view = {zoom: 16, lng: 127, lat: 37.5};
  Object.assign(layer.map, {getZoom: () => view.zoom, getCenter: () => ({lng: view.lng, lat: view.lat}),
    getBounds: () => ({getWest: () => view.lng - .012, getSouth: () => view.lat - .012, getEast: () => view.lng + .012, getNorth: () => view.lat + .012})});
  return view;
}

test('주변 버스는 줌 16부터: 16 아래에서는 요청이 없고, 나가면 받기를 멈추고 그리지 않는다', () => withLayerFixture(async (layer, requested) => {
  assert.equal(layer.enabled, true, '스위치 없이 처음부터');
  const view = movable(layer);
  view.zoom = 15.99; layer.zoom(); layer.refreshView();
  requested.length = 0; layer.nearbyAt = -Infinity;
  await layer.pollLive(); await turn();
  assert.equal(layer.active(), false); assert.deepEqual(layer.requested, []); assert.equal(layer.pollTimer, 0);
  assert.deepEqual(liveAsks(requested), []);
  view.zoom = 16; layer.refreshView(); await turn();
  assert.equal(layer.active(), true); assert.deepEqual(liveAsks(requested).map(askedRoutes), [[route.id]]);
  assert.ok(layer.pollTimer, '다음 받기가 걸려 있다');
  layer.hits = [{}]; view.zoom = 15.9; layer.zoom();   // 핀치 중(moveend 전)
  assert.equal(layer.pollTimer, 0); assert.equal(layer.liveController, null);
  layer.render({}, new Float32Array(16)); assert.deepEqual(layer.hits, []); assert.equal(layer.renderer.stats.vehicles, 0);
}, null));

test('주변 노선은 최대 8개, 고른 노선이 먼저이고 놓으면 주변 버스로 돌아온다', () => withLayerFixture(async (layer, requested) => {
  movable(layer); layer.data = manyRoutes(); layer.nearbyAt = -Infinity; requested.length = 0;
  layer.refreshView(); await turn();
  const near = askedRoutes(liveAsks(requested)[0]);
  assert.equal(near.length, 8); assert.ok(!near.includes('100000099'), '가운데에서 먼 노선은 빠진다');
  layer.select({kind: 'route', id: '100000099'}, '100000099'); await turn();
  assert.deepEqual(askedRoutes(liveAsks(requested).at(-1)), ['100000099'], '고른 노선만 · 기다리지 않고 바로');
  layer.clearSelection();
  assert.deepEqual(layer.requested, near); assert.equal(layer.active(), true);
}, null));

test('지도를 조금 밀면 노선 묶음 · 요청이 그대로, 크게 밀면 바뀌되 요청 사이를 띄운다', () => withLayerFixture(async (layer, requested) => {
  const view = movable(layer); layer.data = manyRoutes(); layer.nearbyAt = -Infinity; requested.length = 0;
  layer.refreshView(); await turn();
  const near = layer.requested;
  view.lng += .0005; view.zoom = 16.3; layer.refreshView(); await turn();
  assert.equal(layer.requested, near); assert.equal(liveAsks(requested).length, 1);
  view.lng = 127.01; view.lat = 37.51; layer.refreshView(); await turn();
  assert.notDeepEqual(layer.requested, near); assert.equal(layer.requested.length, 8);
  assert.equal(layer.requested[0], '100000099', '새 가운데에서 가까운 노선부터');
  assert.equal(liveAsks(requested).length, 1, '바로 앞 요청에서 2초가 안 지났으면 기다린다'); assert.ok(layer.pollTimer);
  layer.fleet.set('gone', {route: layer.data.routeById.get(near[0]), motion: {}, receivedWall: Date.now()});
  layer.nearbyAt = -Infinity; await layer.pollLive();
  assert.equal(liveAsks(requested).length, 2);
  assert.equal(layer.fleet.size, 0, '묶음에서 빠진 노선의 버스는 쌓이지 않는다');
}, null));

test('탭이 가려졌거나 길찾기 · 타고 가기 중이면 주변 버스를 받지 않는다', () => withLayerFixture(async (layer, requested) => {
  movable(layer); assert.equal(layer.active(), true);
  requested.length = 0; layer.nearbyAt = -Infinity;
  document.hidden = true; layer.visibility(); await layer.pollLive();
  assert.equal(layer.active(), false); assert.equal(layer.pollTimer, 0); assert.deepEqual(requested, []);
  document.hidden = false; layer.setRouteOnly(true);
  assert.equal(layer.active(), false, '타고 가기 동안(지하철만 타도)'); layer.setRouteOnly(false); assert.equal(layer.active(), true);
  layer.setJourney([{type: 'bus', route: '없는번호', path: route.path}]);
  assert.equal(layer.active(), false, '노선을 못 맞춘 버스 길찾기도 그대로');
  layer.clearSelection({journey: true}); assert.equal(layer.active(), true);
  let browsing = true; layer.vehiclesOff = () => browsing; layer.setJourney([{type: 'subway'}]);
  assert.equal(layer.active(), false, '지하철만 있는 경로를 보는 중'); assert.equal(layer.pollTimer, 0);
  browsing = false; layer.nearbyAt = -Infinity; layer.clearSelection({journey: true});
  assert.equal(layer.active(), true); assert.ok(layer.liveController, '경로를 지우면 지도를 밀지 않아도 다시 받는다');
}, null));

test('정류장 팝업: 번호 배지 · 새로고침 / 곧 도착 1대 카드(다음 버스 · 앞뒤 정류장) / 한 줄 목록과 흐르는 남은 시간', () => withLayerFixture(async (layer, requested) => {
  layer.select({kind: 'stop', id: '01'}, null);
  {const row = layer.detailView().rows.find(item => item.routeId === '100000001');
    assert.deepEqual([row.live, row.time.kind], [true, 'wait'], '오는 동안에도 번호는 누를 수 있고 시간 자리만 빈 막대');}
  await new Promise(resolve => setImmediate(resolve));
  const view = layer.detailView();
  assert.deepEqual([view.arsId, view.name], ['00123', '출발']);
  assert.deepEqual(view.refresh, {clock: '14:05:20', loading: false}, '새로고침 단추: 받은 시각');
  const {hero} = view;
  assert.deepEqual([hero.one, hero.button, hero.routeId, hero.pressed, hero.direction, hero.next], [true, true, '100000001', false, '회차 방면', '다음 8분']);
  assert.deepEqual([hero.prev, hero.stop, hero.after], ['회차', '출발', ''], '같은 정류장을 두 번 지나는 노선은 앞 정류장이 있는 쪽');
  const soonRow = view.rows.find(row => row.routeId === '100000001'), farRow = view.rows.find(row => row.badge.name === '6100');
  assert.deepEqual([soonRow.live, soonRow.time.kind], [true, 'soon'], '곧 도착은 초 없이');
  assert.deepEqual(soonRow.badge, {name: '100', ko: '', long: false, color: '#3567C8'});
  assert.deepEqual([farRow.live, farRow.tag, farRow.time.kind, farRow.time.where], [false, '지도 없음', 'eta', '1번째 전']);
  assert.ok(Number.isInteger(farRow.time.at)); assert.match(farRow.time.left, /^3분 1\d초$/);
  assert.ok(view.rows.indexOf(soonRow) < view.rows.indexOf(farRow), '곧 도착이 3분 뒤보다 먼저');
  layer.refreshArrivals();
  assert.match(requested.at(-1), /stop=00123&fresh=1$/, '새로고침은 서버에 새로 묻는다');
  layer.clearSelection();
  assert.equal(layer.arrivalTick, 0, '닫으면 1초 시계도 멈춘다');
  assert.equal(layer.arrivals, null);
}, false));

test('곧 도착이 여러 대면 카드에는 번호만: 한 줄에 들어가는 만큼, 넘치면 + 남은 수', () => withLayerFixture(async layer => {
  const saved = arrivalBody;
  const soon = n => Array.from({length: n}, (_, i) => ({routeId: String(100100100 + i), name: String(200 + i), type: 'trunk', direction: '종점',
    buses: [{message: '곧 도착', seconds: 30 + i, last: false}]}));
  try {
    for (const [n, shown, more] of [[5, 5, ''], [8, 5, '+3']]) {   // '200'~'207': 한 배지 약 48px, 300px 에 6개는 넘친다
      arrivalBody = {schemaVersion: 1, mode: 'live', status: 'fresh', fetchedAt: '2026-10-07T05:05:20Z', ageSeconds: 0, arrivals: soon(n), errors: []};
      layer.select({kind: 'stop', id: '01'}, null);
      await new Promise(resolve => setImmediate(resolve));
      const {hero} = layer.detailView();
      assert.equal(hero.badges.length, shown, `${n}대`);
      assert.equal(hero.more ? `+${hero.more}` : '', more);
      assert.equal(hero.one, false, '여러 대면 번호만(방면 · 지도 표시는 뺀다)');
      assert.equal(hero.button, false, '여러 대 카드는 누르는 버튼이 아니다');
    }
  } finally { arrivalBody = saved; }
}, false));

test('남은 시간 표기: 분 초, 1분 안은 초, 0이면 도착 중', () => {
  assert.equal(countdownText(432), '7분 12초');
  assert.equal(countdownText(65), '1분 05초');
  assert.equal(countdownText(48.4), '48초');
  assert.equal(countdownText(-3), '도착 중');
});

test('서울시 도착 문구를 시간과 덧말로: 막차는 한 번만', () => {
  assert.deepEqual(arrivalParts({message: '6분후[3번째 전]', last: false}), {when: '6분 후', detail: '3번째 전'});
  assert.deepEqual(arrivalParts({message: '[막차] 14분후[9번째 전]', last: true}), {when: '14분 후', detail: '9번째 전 · 막차'});
  assert.deepEqual(arrivalParts({message: '2분12초후[1번째 전]'}), {when: '2분 후', detail: '1번째 전'});
  assert.deepEqual(arrivalParts({message: '40초후[1번째 전]'}), {when: '곧 도착', detail: '1번째 전'});
  assert.deepEqual(arrivalParts({message: '운행종료'}), {when: '운행종료', detail: ''});
  assert.deepEqual(arrivalParts({message: '곧 도착', last: true}), {when: '곧 도착', detail: '막차'});
});

test('번호 없는 가상 정류장은 도착 정보를 부르지 않는다', () => withLayerFixture(async (layer, requested) => {
  layer.select({kind: 'stop', id: '02'}, null);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(layer.detailView().note, '이 정류장은 도착 정보가 없어요.');
  assert.equal(requested.filter(url => url.includes('stop=')).length, 0);
}, false));

test('도착 정보 한도 소진은 그대로 알린다', () => withLayerFixture(async layer => {
  const saved = arrivalBody;
  arrivalBody = {schemaVersion: 1, mode: 'live', status: 'error', fetchedAt: null, arrivals: [], errors: [{code: 'daily_limit'}]};
  try {
    layer.select({kind: 'stop', id: '01'}, null);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(layer.detailView().note, '오늘 도착 정보 조회 한도를 다 썼어요.');
  } finally { arrivalBody = saved; }
}, false));

test('정류장에서 고른 노선은 노선 전체가 보이게 멀리 빼도 그 노선 버스만 계속 받는다', () => withLayerFixture(layer => {
  layer.select({kind: 'stop', id: '01'}, null);
  layer.routeClick({target: {closest: () => ({dataset: {busRoute: route.id}})}});
  layer.map.getZoom = () => 10;
  assert.equal(layer.active(), true);
  layer.refreshView();
  assert.deepEqual(layer.requested, [route.id]);
  layer.routeClick({target: {closest: () => ({dataset: {busStopView: 'stop'}})}});   // [정류장으로]
  assert.equal(layer.active(), false, '고른 노선이 없으면 멀리서는 받지 않는다');
}, false));

test('곧 도착 카드의 버스 아이콘: 지도에 띄운 노선이면 지도 위 버스가 구간의 어디쯤인지, 아니면 가운데쯤', () => withLayerFixture(layer => {
  const r = layer.data.routeById.get(route.id), path = layer.geometry(r);
  const from = path.stops[1].distance, to = path.stops[2].distance;
  assert.equal(layer.approach(r, '01').ratio, .52, '노선을 안 띄웠으면 위치를 모른다');
  layer.selectedRoute = route.id;
  layer.fleet.set('b', {route: r, stale: false, motion: {from: from + (to - from) * .75, to: from + (to - from) * .75, startedAt: 0, duration: 0}});
  const near = layer.approach(r, '01');
  assert.ok(Math.abs(near.ratio - .75) < .01, `구간의 3/4: ${near.ratio}`);
  assert.equal(near.prev, '회차');
}, false));

test('긴 버스 번호(5글자 이상)는 배지 글자를 줄인다', () => withLayerFixture(async layer => {
  const saved = arrivalBody;
  arrivalBody = {...saved, arrivals: [{routeId: '234000001', name: '7101파주', type: 'other', direction: '파주', buses: [{message: '4분후[1번째 전]', seconds: 240, last: false}]}]};
  try {
    layer.select({kind: 'stop', id: '01'}, null);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(layer.detailView().rows.map(row => [row.badge.name, row.badge.long]), [['7101파주', true], ['100', false]]);
  } finally { arrivalBody = saved; }
}, false));

test('따라가기 카메라용 버스 위치: 그려지는 노선 선 위 지금 자리, 없거나 안 보이는 버스는 null', () => withLayerFixture(layer => {
  const r = layer.data.routeById.get(route.id), path = layer.geometry(r), half = path.total / 4;
  layer.selectedRoute = route.id;
  layer.fleet.set('b', {row: {id: 'b'}, route: r, path, stale: false, motion: {from: half, to: half, startedAt: 0, duration: 0}});
  const p = layer.vehiclePosition('b');
  assert.ok(Math.abs(p[0] - 127.005) < 1e-4 && Math.abs(p[1] - 37.505) < 1e-4, `노선 첫 구간 가운데: ${p}`);
  assert.equal(layer.vehiclePosition('없는 버스'), null);
  layer.selectedRoute = null;
  assert.equal(layer.vehiclePosition('b'), null, '버스를 안 그리는 동안은 따라갈 자리도 없다');
}, false));

test('따라가는 동안(매 프레임 jumpTo → moveend) 화면 상자가 시작 자리에 얼지 않는다: 1초마다 새로, 멈추면 200 ms 뒤', t => withLayerFixture(layer => {
  let now = 0, lng = 127; const realNow = performance.now;
  t.mock.timers.enable({apis: ['setTimeout']}); performance.now = () => now;
  layer.map.getBounds = () => ({getWest: () => lng - .002, getSouth: () => 37.499, getEast: () => lng + .002, getNorth: () => 37.501});
  try {
    let refreshed = 0; const at = [0], refresh = layer.refreshView.bind(layer); layer.refreshView = () => { refreshed++; at.push(now); refresh(); };
    for (; now < 5000; now += 33) { lng += .00003; layer.move(); t.mock.timers.tick(33); }   // 30 fps 로 5초, 초속 약 80 m 로 동쪽
    assert.ok(refreshed >= 4, `5초 내내 움직이는 동안 ${refreshed}번 새로 잡음`);
    assert.ok(Math.max(...[...at, now].slice(1).map((x, i) => x - at[i])) <= 1000 + 2 * 33, `새로 잡은 때 ${at}: 1초(+ 앞뒤 한 프레임씩)보다 벌어지지 않는다`);
    assert.ok(layer.box[0] < lng && lng < layer.box[2], `상자 ${layer.box} 가 지금 화면 가운데 ${lng} 를 담는다`);
    refreshed = 0; t.mock.timers.tick(166); assert.equal(refreshed, 0);   // 마지막 moveend 뒤 이미 33 ms 지남
    t.mock.timers.tick(1); assert.equal(refreshed, 1, '멈추면 200 ms 뒤 한 번');
    refreshed = 0; now += 5000; layer.move(); t.mock.timers.tick(150); layer.move(); assert.equal(refreshed, 0, '한 번 움직이고 멈춘 지도는 예전처럼 기다린다');
  } finally { performance.now = realNow; }
}, false));

test('따라가는 버스는 낡은 화면 상자(this.box) 밖이어도 지금 화면 안이면 그린다', () => withLayerFixture(layer => {
  const r = layer.data.routeById.get(route.id), path = layer.geometry(r), bounds = c => () => ({getWest: () => c[0] - .001, getSouth: () => c[1] - .001, getEast: () => c[0] + .001, getNorth: () => c[1] + .001});
  layer.selectedRoute = route.id;
  layer.map.getBounds = bounds([127.001, 37.501]); layer.refreshView();   // 따라가기 시작 자리에서 잡은 상자
  layer.map.getBounds = bounds([127.005, 37.505]);                         // 카메라는 버스와 함께 옮겨 왔고 moveend 기다림은 아직
  layer.fleet.set('b', {row: {id: 'b'}, route: r, path, stale: false, receivedWall: Date.now(), observed: null, motion: {from: path.total / 4, to: path.total / 4, startedAt: 0, duration: 0}});
  assert.ok(!(layer.box[2] >= 127.005), `버스가 낡은 상자 ${layer.box} 밖`);
  const K = 512 * 2 ** 16, ox = 127.005 / 360 + .5, oy = .5 - Math.log(Math.tan(Math.PI / 4 + 37.505 * Math.PI / 360)) / (2 * Math.PI), sx = K * 2 / 400, sy = K * 2 / 300;
  const matrix = [sx, 0, 0, 0, 0, -sy, 0, 0, 0, 0, 0, 0, -ox * sx, oy * sy, 0, 1];   // 위에서 내려다보는 400×300, 가운데 = 지금 화면 가운데
  let drawn = null; layer.renderer.render = (gl, m, scene) => { drawn = scene.vehicles; };
  layer.render({}, matrix);
  assert.equal(drawn?.length, 1, '화면 가운데 버스를 그린다');
  assert.equal(layer.hits.length, 1, '누를 자리도 있다');
}, false));

// 위에서 내려다보는 휴대폰 화면(390×844): 화면 가운데 = origin
function topDownView(zoom, center) {
  const K = 512 * 2 ** zoom, ox = center[0] / 360 + .5, oy = .5 - Math.log(Math.tan(Math.PI / 4 + center[1] * Math.PI / 360)) / (2 * Math.PI);
  return {width: 390, height: 844, zoom, unit: 1 / K, origin: [ox, oy], phone: true,
    project: w => ({x: 195 + (w[0] - ox) * K, y: 422 + (w[1] - oy) * K})};
}
const stopPoint = (id, lng, lat) => ({type: 'Feature', geometry: {type: 'Point', coordinates: [lng, lat]}, properties: {id, name: id}});

test('a stop standing on an exit pillar is moved beside it, not dropped (청담역 11번 출구 · 진흥아파트)', () => {
  const exit = [127.052099, 37.519287], stop = stopPoint('진흥아파트', 127.05209, 37.519291);
  for (const zoom of [16, 17, 18]) {
    const {hits} = placeStopPosts([stop], [exit], topDownView(zoom, exit));
    assert.equal(hits.length, 1, `zoom ${zoom}`);
    const [left, , right] = hits[0].visualBounds;   // 출구 기둥은 화면 가운데(x 195)
    assert.ok(left > 195 + 5 || right < 195 - 5, `zoom ${zoom}: post ${left}–${right} is clear of the pillar`);
  }
});

test('two stops on the same spot both get a post from zoom 16 (석계역1번출구.A · B)', () => {
  const a = stopPoint('A', 127.0656, 37.6149), b = stopPoint('B', 127.06561, 37.61490);
  for (const zoom of [16, 17, 18]) assert.equal(placeStopPosts([a, b], [], topDownView(zoom, [127.0656, 37.6149])).hits.length, 2, `zoom ${zoom}`);
  assert.equal(placeStopPosts([a, b], [], topDownView(15, [127.0656, 37.6149])).hits.length, 1, 'zoom 15 keeps one post per spot');
});

test('국토부 건물(심시티): 정류장 · 출구 기둥은 stand 가 준 자리(건물 벽에서 띄운 곳)에 — null 이면 제자리, 기둥 반지름은 줌이 낮을수록 크다', async () => {
  const {busStopClearM} = await import('../web/bus/layer.mts');
  const c = [127.0656, 37.6149], view = topDownView(17, c), K = 1 / view.unit, moved = [view.origin[0] + 40 / K, view.origin[1]];   // 화면에서 오른쪽 40 px
  const asked = [], stand = (kind, lngLat) => { asked.push(kind); return kind === 'stop' ? moved : null };
  const {posts} = placeStopPosts([stopPoint('a', ...c)], [[127.07, 37.62]], {...view, stand});
  assert.deepEqual(posts[0].world, moved, '옮긴 자리');
  assert.deepEqual(asked.sort(), ['exit', 'stop'], '출구 비우기 칸도 stand 로 묻는다');
  assert.deepEqual(placeStopPosts([stopPoint('a', ...c)], [], {...view, stand: () => null}).posts[0].world, view.origin, 'null 이면 제자리');
  assert.ok(busStopClearM(16) > busStopClearM(17) && busStopClearM(17) > busStopClearM(18) && busStopClearM(19) === busStopClearM(18), '줌 16 > 17 > 18 = 19');
  assert.equal(busStopClearM(16.4), busStopClearM(16), '반 단계로 내려 셈(기억 칸이 줌마다 늘지 않게)');
});

test('국토부 건물(심시티): 출구 기둥을 피해 비켜 세운 자리도 free 로 거른다 — 건물 쪽이면 반대쪽 · 멀리, 다 막히면 바닥만 피한 곳(강남역서초현대타워앞)', () => {
  const exit = [127.052099, 37.519287], stop = stopPoint('진흥아파트', 127.05209, 37.519291), view = topDownView(17, exit), K = 1 / view.unit;
  const sideOf = world => Math.sign(world[0] - view.origin[0]);
  const plain = placeStopPosts([stop], [exit], view).posts[0].world, first = sideOf(plain);
  // 처음 비킨 쪽이 건물 → 반대쪽으로
  const asked = [], blocked = (world, wallM) => { asked.push(wallM); return sideOf(world) !== first };
  const flipped = placeStopPosts([stop], [exit], {...view, free: blocked}).posts[0].world;
  assert.equal(sideOf(flipped), -first, '건물 쪽이 아닌 반대쪽');
  assert.ok(asked.length > 0 && asked[0] > 1, '먼저 기둥 반지름만큼 띄운 곳을 묻는다');
  // 가로 두 쪽이 다 막히면(건물 · 고가) 세로로
  const stopY = view.project(placeStopPosts([stop], [], view).posts[0].world).y;
  const vertical = placeStopPosts([stop], [exit], {...view, free: world => Math.abs(view.project(world).y - stopY) > 10}).posts[0].world;
  assert.ok(Math.abs(view.project(vertical).y - stopY) > 10, '화면 세로로 비켜 선다');
  // 띄울 곳은 없고 바닥만 피할 수 있으면 그곳
  const near = placeStopPosts([stop], [exit], {...view, free: (world, wallM) => wallM < 1 && Math.abs(world[0] - view.origin[0]) * K > 25}).posts[0].world;
  assert.ok(Math.abs(near[0] - view.origin[0]) * K > 25, '바닥만 피한 자리');
  // 어디도 빈 곳이 없으면 예전처럼 비켜 세운다(정류장을 빼지 않는다)
  assert.deepEqual(placeStopPosts([stop], [exit], {...view, free: () => false}).posts[0]?.world, plain, '다 막히면 예전 자리');
  // free 가 없으면(다른 모드) 그대로
  assert.deepEqual(placeStopPosts([stop], [exit], {...view, free: null}).posts[0].world, plain);
});

test('국토부 건물(심시티): 비킨 자리는 원래 정류장 좌표에서 15 m 안만 — stand 가 이미 옮겼으면 그만큼 덜(리뷰 2026-12-13)', async () => {
  const {busMercator} = await import('../web/bus/mesh.mts');
  const exit = [127.052099, 37.519287], coords = [127.05209, 37.519291], stop = stopPoint('진흥아파트', ...coords), view = topDownView(17, exit);
  const M = 40075016.686 * Math.cos(37.5665 * Math.PI / 180), home = busMercator(coords), meters = world => Math.hypot(world[0] - home[0], world[1] - home[1]) * M;
  const shift = 12 / M, east = ([x, y]) => [x + shift, y];   // 정류장 · 출구 모두 벽을 피해 동쪽 12 m 로 옮겨졌다
  const stand = (kind, c) => east(kind === 'exit' ? busMercator(exit) : busMercator(c));
  const fallback = placeStopPosts([stop], [exit], {...view, stand, free: () => false}).posts[0].world;
  // 15 m 넘는 자리만 비어 있다(예전 자리는 빼고) → 그곳을 고르지 않고 예전 자리로
  const asked = [], far = world => { asked.push(meters(world)); return meters(world) > 15 && Math.hypot(world[0] - fallback[0], world[1] - fallback[1]) > 1e-12 };
  const got = placeStopPosts([stop], [exit], {...view, stand, free: far}).posts[0].world;
  assert.deepEqual(got, fallback, `15 m 넘는 자리 대신 예전 자리 (${meters(got).toFixed(1)} m)`);
  assert.ok(asked.every(m => m <= 15), '15 m 넘는 후보는 free 에 묻지도 않는다');
});

test('정류장 기둥: 비켜 세운 자리가 차도(road) 위면 거른다 — 건물 칸이 다 막혀도 마지막 비키기 전에 차도 밖 자리부터(종로3가역9번출구 · 2026-12-13)', () => {
  const exit = [127.052099, 37.519287], stop = stopPoint('진흥아파트', 127.05209, 37.519291), view = topDownView(17, exit);
  const plain = placeStopPosts([stop], [exit], view).posts[0].world, sideOf = world => Math.sign(world[0] - view.origin[0]);
  // 처음 비킨 쪽이 차도 → 반대쪽으로(free 없이도)
  const road = world => sideOf(world) === sideOf(plain);
  const got = placeStopPosts([stop], [exit], {...view, road}).posts[0].world;
  assert.equal(sideOf(got), -sideOf(plain), '차도 아닌 쪽');
  // 건물 칸(free)이 다 막혀도 차도만 피한 자리를 예전 자리(차도 위)보다 먼저
  const blocked = placeStopPosts([stop], [exit], {...view, free: () => false, road}).posts[0].world;
  assert.equal(sideOf(blocked), -sideOf(plain), '건물이 막혀도 차도 밖');
  // 어디나 차도면 예전처럼 비켜 세운다(정류장을 빼지 않는다)
  assert.deepEqual(placeStopPosts([stop], [exit], {...view, free: () => false, road: () => true}).posts[0].world, plain, '다 막히면 예전 자리');
  // 차도가 없으면(road 가 늘 false) 다른 모드 · 심시티 모두 예전 자리 그대로
  assert.deepEqual(placeStopPosts([stop], [exit], {...view, road: () => false}).posts[0].world, plain, '다른 모드: 차도 없으면 그대로');
  assert.deepEqual(placeStopPosts([stop], [exit], {...view, free: () => false, road: () => false}).posts[0].world, plain, '심시티: 차도 없고 건물이 막히면 예전 자리');
  // 가로 후보가 모두 출구로 막혀 예전엔 빠지던 정류장: 차도가 없으면(road 가 늘 false) 세로를 더 보지 않고 똑같이 빠진다(자동 리뷰 2026-12-13)
  const asked = [];
  placeStopPosts([stop], [exit], {...view, road: world => { asked.push(world); return true; }});
  const toLL = ([x, y]) => [(x - .5) * 360, Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI];
  const across = asked.filter(world => Math.abs(view.project(world).y - view.project(plain).y) < 1);
  assert.ok(across.length >= 2, '가로 후보를 물었다');
  const exits = [exit, ...across.map(toLL)];
  const without = placeStopPosts([stop], exits, view).posts.length;
  assert.equal(without, 0, '가로가 다 막히면 예전엔 빠졌다');
  assert.equal(placeStopPosts([stop], exits, {...view, road: () => false}).posts.length, without, 'road 가 늘 false 여도 같다');
});

test('정류장 버스 종류: 지나는 노선이 가장 많은 종류, 같으면 간선 먼저 · 정류장 기둥 색은 tint 로',async()=>{
  const {stopType}=await import('../web/bus/layer.mts');
  const data={routesByStop:new Map([['a',[{type:'branch'},{type:'trunk'},{type:'branch'}]],['b',[{type:'branch'},{type:'trunk'}]]])};
  assert.equal(stopType(data,'a'),'branch');assert.equal(stopType(data,'b'),'trunk');assert.equal(stopType(data,'z'),'other');
});

test('조선 청사초롱: 줌 18 위로는 지도와 같이 커진다(growFrom), 기본 BUS 기둥은 화면 크기 고정',()=>{
  const c=[127.0656,37.6149],w=v=>{const r=v.posts.length?v.hits[0].visualBounds:null;return r[2]-r[0];};
  const at=(zoom,growFrom)=>placeStopPosts([stopPoint('a',...c)],[],{...topDownView(zoom,c),growFrom});
  assert.ok(Math.abs(w(at(20,null))-w(at(18,null)))<1e-6,'BUS 기둥: 18 위로 같은 px');
  assert.ok(Math.abs(w(at(20,18))/w(at(18,18))-4)<1e-6,'청사초롱: 줌 2 단계에 4배');
  assert.ok(Math.abs(w(at(17,18))-w(at(17,null)))<1e-6,'18 아래는 그대로');
  assert.deepEqual(at(20,18).posts[0].rgb,[.25,.29,.30],'tint 없으면 기본 색');
});

test('정류장 시트에서 번호를 누르면 곧 올 버스를 바로 따라가고, 그다음은 이름 있는 버튼으로만 (덕배 · Codex 2026-10-17)', () => withLayerFixture(layer => {
  const r = layer.data.routeById.get(route.id), path = layer.geometry(r), at = path.stops.find(s => s.stop.id === '01').distance;
  let followed = null;
  const follows = [], legs = [], tap = () => layer.routeClick({target: {closest: () => ({dataset: {busRoute: route.id}})}});
  const press = what => layer.routeClick({target: {closest: () => ({dataset: {busStopView: what}})}});
  const panel = () => { const line = layer.detailView()?.followLine; return line ? [line.state, line.arrival, ...line.buttons.map(button => button.label)].join(' | ') : ''; };
  layer.onFollow = id => { follows.push(id); followed = id }; layer.followedBus = () => followed;
  layer.onRouteSelect = (leg, {fit} = {}) => legs.push([leg?.routeId ?? null, fit]);
  const views = []; layer.onFollowView = on => views.push(on);
  layer.select({kind: 'stop', id: '01'}, null);
  const bus = (id, d, stale = false) => layer.fleet.set(id, {route: r, path, stale, row: {id}, motion: {from: d, to: d, startedAt: 0, duration: 0}});
  bus('passed', at + 200); bus('far', at - 900); bus('near', at - 120); bus('old', at - 30, true);
  tap();
  assert.equal(layer.stopFollow, 'near', '지나친 버스 · 위치가 오래된 버스는 빼고 정류장 앞 가장 가까운 버스');
  assert.deepEqual([follows.at(-1), legs.at(-1)], ['near', [route.id, false]], '한 번에 따라가기, 노선 전체로 멀어지지 않는다');
  assert.equal(layer.selection.kind, 'stop', '정류장 시트는 그대로');
  assert.match(panel(), /따라가는 중[^]*노선 전체[^]*정류장으로/);
  assert.equal(layer.detailView().compact, true, '따라가는 동안은 상태 칸만(지도를 가리지 않게, 2026-10-19)');
  // 지도 우선(2026-10-20): 시트를 내리고 지도 위 정보 칸 · 아래 버튼
  assert.deepEqual([views.at(-1), layer.followUI.hidden], [true, false], '시트를 내리고 지도 위 화면을 띄운다');
  assert.match(layer.followParts.summary.innerHTML, /까지[^]*따라가는 중/);
  assert.equal(layer.followParts.details.hidden, true, '자세히는 접어 둔다');
  layer.followExpanded = true; layer.renderFollowUI();
  assert.equal(layer.followParts.details.hidden, false);
  assert.match(layer.followParts.details.innerHTML, /실제 위치는 20~60초 늦을 수 있어요/);
  layer.followExpanded = false; layer.renderFollowUI();
  assert.match(layer.followParts.controls.innerHTML, /노선 전체[^]*정류장으로/);
  tap();
  assert.deepEqual([layer.selectedRoute, follows.at(-1)], [route.id, 'near'], '같은 번호를 다시 눌러도 꺼지지 않는다');
  press('route');
  assert.deepEqual([follows.at(-1), legs.at(-1), layer.stopView], [null, [route.id, true], 'route'], '[노선 전체]');
  assert.deepEqual([views.at(-1), layer.followUI.hidden], [true, false], '노선 전체도 시트를 내린 채 아래 칸만(2026-10-20 덕배)');
  assert.match(layer.followParts.summary.innerHTML, /노선 전체/, '기점 · 종점을 모르면 노선 전체');
  layer.data.routeById.get(route.id).start = '안골마을'; layer.data.routeById.get(route.id).end = '서울역'; layer.renderFollowUI();
  assert.match(layer.followParts.summary.innerHTML, /안골마을 ↔ 서울역/, '노선의 양 끝(덕배가 고른 시안 01)');
  assert.match(layer.followParts.summary.innerHTML, /class="bfu-more icon" data-bfu-more[^>]*aria-label="[^"]*펼치기"><svg/, '자세히는 글자 없이 화살표만(행님 2026-10-20)');
  assert.doesNotMatch(layer.followParts.summary.innerHTML, /노선만 표시|자세히/, "'노선만 표시' 는 지운다");
  assert.match(layer.followParts.controls.innerHTML, /버스 따라가기[^]*정류장으로/);
  assert.match(panel(), /노선 전체[^]*버스 따라가기[^]*정류장으로/);

  press('follow'); assert.equal(follows.at(-1), 'near', '[버스 따라가기]');
  followed = null; assert.match(panel(), /따라가기 멈춤[^]*다시 따라가기[^]*노선 전체[^]*정류장으로/, '지도를 끌어 멈추면: 노선 전체로도 바로');
  assert.equal(layer.detailView().compact, true, '멈춰도 따라가기 칸만');
  layer.renderFollowUI();
  assert.match(layer.followParts.controls.innerHTML, /다시 따라가기[^]*노선 전체[^]*정류장으로/, '멈추면 지도 위 버튼도');
  assert.match(layer.followParts.summary.innerHTML, /따라가기 멈춤/);
  press('stop');
  assert.deepEqual([layer.selectedRoute, layer.stopFollow, follows.at(-1), legs.at(-1)[0]], [null, null, null, null], '[정류장으로]: 선택을 놓는다');
  assert.equal(panel(), '');
  assert.equal(layer.followUI.hidden, true);
  layer.fleet.clear(); tap();
  assert.deepEqual([layer.stopFollow, layer.stopView, legs.at(-1)], [null, 'route', [route.id, true]], '곧 올 버스가 없으면 노선 전체로');
  assert.match(layer.followParts.summary.innerHTML, /위치 확인 불가/, '없다는 걸 위 칸에 계속 알린다');
  const legsBefore = legs.length; press('follow');
  assert.equal(legs.length, legsBefore, '곧 올 버스가 없으면 노선을 다시 맞추지 않는다');
  assert.match(layer.followParts.summary.innerHTML, /곧 올 버스 위치가 아직 없어요/, '누른 자리에서 왜 안 되는지 알린다(2026-10-20)');
  assert.doesNotMatch(layer.followParts.summary.innerHTML, /노선만 표시/, "'노선만 표시' 는 지운다(행님 2026-10-20)");
  assert.equal(layer.followUI.hidden, false);
}, false));

// 길찾기 버스 구간 끝 연결선: 원래 선 · 도로 보정선을 따로 본다(Codex 리뷰 2026-10-29)
test('원래 노선이 정류장을 지나도 도로 보정선이 떨어져 있으면 그쪽은 잇는다', async () => {
  const {busJoinLines} = await import('../web/bus/layer.mts');
  const stop = [127.0, 37.5];
  const onStop = [127.0, 37.5];
  const away = [127.0003, 37.5];   // 약 27 m
  assert.deepEqual(busJoinLines(stop, onStop, away).map(j => j.lod), ['road']);
  assert.deepEqual(busJoinLines(stop, away, onStop).map(j => j.lod), ['plan']);
  assert.deepEqual(busJoinLines(stop, away, away).map(j => j.lod), ['plan', 'road']);
  assert.deepEqual(busJoinLines(stop, onStop, null), []);
});

test('a journey bus leg missing from the route data is dashed unless the server says it follows the road (shaped)', () => withLayerFixture(layer => {
  const rides = () => layer.map.getSource('bus-routes').data.features.filter(f => f.properties.kind === 'ride');
  const path = [[127.002, 37.502], [127.004, 37.505], [127.008, 37.508]];
  layer.setJourney([{type: 'bus', route: '서초03', path}]);
  assert.deepEqual(rides().map(f => f.properties.approximate), [true], '예전 응답(shaped 칸 없음)은 점선');
  layer.setJourney([{type: 'bus', route: '서초03', path, shaped: false}]);
  assert.deepEqual(rides().map(f => f.properties.approximate), [true], '모양 자료 없음(정류장 직선)은 점선');
  layer.setJourney([{type: 'bus', route: '서초03', path, shaped: true}]);
  assert.deepEqual(rides().map(f => f.properties.approximate), [false], '도로 모양이 있으면 실선');
}, false));

// 2026-11-07 운영 472: 길찾기 자료(KTDB) 정류장이 서울 노선 선에서 136m 밖이라 선 위 가장 가까운 정류장이 60m 넘게 떨어져 탈 정류장을 못 골랐다
// → 서버가 실은 서울 노선 id · 타는 정류장 id(fromId · fromArs)가 있으면 그대로 쓰고, 없거나 그 노선이 안 서는 정류장이면 예전처럼 선으로 짐작한다
test('journeyBoard uses the server Seoul stop ids; without them it still guesses from the line (60 m)', () => withLayerFixture(layer => {
  const line = {id: '100100075', name: '472', type: 'trunk', stopIds: ['s1', 's2'], path: [[127, 37.5], [127.01, 37.5]], pathSource: 'stops'};
  const busStops = {schemaVersion: 1, stops: [
    {id: 's1', name: '소공동', arsId: '02128', lng: 127, lat: 37.5}, {id: 's2', name: '서울광장', arsId: '02641', lng: 127.008, lat: 37.5},
    {id: 'far', name: '시청역9번출구', arsId: '02133', lng: 127.001, lat: 37.5012}]};
  layer.data = prepareBusData({schemaVersion: 1, routes: [line]}, busStops);
  // 선에서 133m 밖 · 선 위로는 s1 에서 88m 뒤에 비춰지는 시작점(472 와 같은 꼴)
  const leg = {type: 'bus', route: '472', path: [[127.001, 37.5012], [127.004, 37.5], [127.008, 37.5]]};
  assert.equal(layer.journeyBoard(leg), null, '정류장 번호 없이는 60m 를 넘겨 못 고른다(예전 그대로)');
  assert.deepEqual(layer.journeyBoard({...leg, routeId: line.id, fromId: 's1', fromArs: '02128'}), {routeId: line.id, stopId: 's1', arsId: '02128'});
  assert.deepEqual(layer.journeyBoard({...leg, routeId: line.id, fromId: 's1', fromArs: ''}), {routeId: line.id, stopId: 's1', arsId: '02128'}, '번호가 비면 정류장 자료의 번호');
  assert.equal(layer.journeyBoard({...leg, routeId: line.id, fromId: 'far', fromArs: '02133'}), null, '그 노선이 안 서는 정류장은 쓰지 않고 선으로 짐작한다');
  const near = {...leg, path: [[127.0005, 37.5002], [127.004, 37.5], [127.008, 37.5]]};
  assert.deepEqual(layer.journeyBoard(near), {routeId: line.id, stopId: 's1', arsId: '02128'}, '정류장 번호가 없는 노선은 선으로(60m 안)');
}, false));

// 2026-11-10 사용자 결정(배터리): 타고 가기 동안은 내 경로의 버스 정류장만 기둥으로 그린다 — 화면 안 다른 정류장은 뺀다. 그만두면 다시 전부
test('setRouteOnly: while riding along only the journey bus stops stay; off restores every stop in view', () => withLayerFixture(layer => {
  const line = {id: '100100075', name: '472', type: 'trunk', stopIds: ['s1', 's2', 's3'], path: [[127, 37.5], [127.01, 37.5]], pathSource: 'stops'};
  const busStops = {schemaVersion: 1, stops: [
    {id: 's1', name: '소공동', arsId: '02128', lng: 127, lat: 37.5}, {id: 's2', name: '서울광장', arsId: '02641', lng: 127.004, lat: 37.5},
    {id: 's3', name: '종점', arsId: '02999', lng: 127.01, lat: 37.5}, {id: 'other', name: '경로 밖', arsId: '02133', lng: 127.005, lat: 37.505}]};
  layer.data = prepareBusData({schemaVersion: 1, routes: [line]}, busStops);
  const shown = () => layer.stopFeatures.map(f => f.properties.id).sort();
  layer.setJourney([{type: 'walk'}, {type: 'bus', route: '472', routeId: line.id, fromId: 's1', toId: 's2', path: [[127, 37.5], [127.004, 37.5]]}]);
  assert.deepEqual(shown(), ['other', 's1', 's2', 's3'], '길찾기만 보는 동안은 그대로 전부');
  layer.setRouteOnly(true);
  assert.deepEqual(shown(), ['s1', 's2'], '탄 구간(s1 → s2)의 정류장만 · 노선의 다른 정류장 · 경로 밖 정류장은 뺀다');
  layer.setJourney([{type: 'walk'}]);
  assert.deepEqual(shown(), [], '버스 구간이 없는 경로(지하철 · 걷기만)면 정류장 없음');
  layer.setRouteOnly(false);
  assert.deepEqual(shown(), ['other', 's1', 's2', 's3'], '그만두면 원래대로');
}, false));

// 2026-11-07 사용자 결정: 버스를 타는 동안 탄 차를 내 위치에 그리면 내 위치 캐릭터는 숨긴다(본체가 ridden 이 있을 때만 숨긴다).
// ridden 은 차가 지도에 있고 내 위치가 그 노선 선 150m 안일 때만 — 못 정하면 null(캐릭터 그대로)
test('rideWith: ridden only when the car is on the map and my spot snaps to its line; otherwise null', () => withLayerFixture(layer => {
  const r = layer.data.routeById.get(route.id), path = layer.geometry(r), half = path.total / 4;
  layer.fleet.set('b', {row: {id: 'b'}, route: r, path, stale: false, motion: {from: half, to: half, startedAt: 0, duration: 0}});
  layer.rideWith('b', [127.005, 37.505]);
  assert.equal(layer.ridden?.id, 'b', '선 위 내 위치: 탄 차를 거기 그린다');
  layer.rideWith('b', [127.05, 37.505]);
  assert.equal(layer.ridden, null, '선에서 150m 넘게 떨어진 위치: 모름');
  layer.rideWith('없는 버스', [127.005, 37.505]);
  assert.equal(layer.ridden, null, '지도에 없는 차: 모름');
  layer.rideWith('b', [127.005, 37.505]); layer.rideWith(null, null);
  assert.equal(layer.ridden, null, '내리거나 그만두면 없음');
}, false));

// 2026-11-07 사용자 결정: 타고 가기 중에는 정류장을 눌러도 정보창을 열지 않는다(본체가 selectAt(…, {stops:false})) — 버스(차)는 그대로 눌린다
test('selectAt with stops:false does not open a stop (nor the line under it); buses still open', () => withLayerFixture(layer => {
  layer.hits = [];
  const picked = []; layer.select = (...a) => picked.push(a);
  layer.stopHits = [{id: 's1', x: 10, y: 10, bounds: [0, 0, 20, 20], visualBounds: [0, 0, 20, 20]}];
  layer.map.queryRenderedFeatures = () => [{properties: {routeId: route.id, lod: 'road'}}];
  assert.equal(layer.selectAt({x: 10, y: 10}, {stops: false}), false, '타고 가기 중: 정류장을 눌러도 아무것도 안 연다');
  assert.deepEqual(picked, []);
  assert.equal(layer.selectAt({x: 10, y: 10}), true, '끝나면 다시 정류장');
  assert.deepEqual(picked, [[{kind: 'stop', id: 's1'}, null]]);
  const bus = {row: {id: 'b'}, route: {id: route.id}};
  layer.hits = [{x: 10, y: 10, bounds: [0, 0, 20, 20], bus}];
  assert.equal(layer.selectAt({x: 10, y: 10}, {stops: false}), true, '버스(차)는 그대로 눌린다');
  assert.deepEqual(picked.at(-1), [{kind: 'bus', id: 'b'}, route.id]);
  delete layer.select;
}, false));

// 운영 10케이스 #8(2026-11-08): 타는 중 노선을 고르면(select) 길찾기 노선이 지워져 그 노선 실시간을 안 받았다 — 타고 가기가 알린 노선(watchRoute)은 계속 받는다
test('타고 가기가 지켜보는 노선은 길찾기 · 고른 노선이 지워져도 실시간으로 받고, 놓으면 그친다', () => withLayerFixture(layer => {
  const leg={type:'bus',route:'100',path:route.path};
  layer.setJourney([leg]);layer.watchRoute(route.id);
  layer.clearSelection({journey:true});   // 노선을 고르거나 여정이 지워진 것과 같은 상태
  assert.deepEqual(layer.chosenIds(),[], '그리기는 고른 노선 · 길찾기 그대로');
  assert.deepEqual(layer.requested,[route.id], '받기에는 지켜보는 노선이 남는다');
  assert.equal(layer.active(),true);
  layer.watchRoute(null);
  assert.deepEqual(layer.requested,[]);
  assert.equal(layer.active(),false);
},false));

// 광역(2026-11-08 사용자 결정 · 계약 syung-be 787289b): 서울 자료에 없는 노선은 서버가 탈 정류장 id · 번호만 싣는다 → 도착 행을 노선 이름 앞부분으로 · 예약 버스는 뺀다
// 행 이름은 운영 /api/bus/live?stop=22162(KCC사옥 · 2026-11-08) 그대로
const STOP_22162 = ['643', 'M4403(예약)화성', 'M4403화성', '4403(예약)화성', '4403화성', '6002(예약)화성', '6002-1화성', '6002화성', '5100수원', '5100예약수원', '1101N용인', '1101광주', 'M4448화성', 'M4449화성'].map(name => ({name}));
test('busRowByName: 노선 이름 앞부분 + 지역만 · 예약 · 다른 가지(6002-1 · 1101N)는 빼고 하나로 못 좁히면 null', () => {
  assert.equal(busRowByName(STOP_22162, 'M4403')?.name, 'M4403화성');
  assert.equal(busRowByName(STOP_22162, '4403')?.name, '4403화성');
  assert.equal(busRowByName(STOP_22162, '6002')?.name, '6002화성');
  assert.equal(busRowByName(STOP_22162, '5100')?.name, '5100수원');
  assert.equal(busRowByName(STOP_22162, '1101')?.name, '1101광주');
  assert.equal(busRowByName(STOP_22162, '643')?.name, '643', '서울 노선 이름 그대로도');
  assert.equal(busRowByName(STOP_22162, 'M444'), null, '이름 일부(M4448 · M4449)로는 안 고른다');
  assert.equal(busRowByName(STOP_22162, 'M9999'), null);
  assert.equal(busRowByName(STOP_22162, ''), null);
  assert.equal(busRowByName([{name: '1005광주'}, {name: '1005용인'}], '1005'), null, '지역이 둘이면 못 좁힘');
});

test('journeyBoard: 서울 자료에 없는 노선은 서버가 실은 정류장 번호 · 노선 이름으로(노선 id 없음)', () => withLayerFixture(layer => {
  const leg = {type: 'bus', route: 'M4403', fromId: '121000123', fromArs: '22162', path: [[127.03, 37.49], [127.05, 37.48]]};
  assert.deepEqual(layer.journeyBoard(leg), {routeId: '', stopId: '121000123', arsId: '22162', routeName: 'M4403'});
  assert.equal(layer.journeyBoard({...leg, fromArs: undefined, fromId: undefined}), null, '못 찾았으면(두 칸 없음) 예전처럼 null');
}, false));

// 몸 길이(3.1 × scale 화면 px)를 땅 위 m 로
const BUS = {widthK: 1.12, halfWidth: .56, growFrom: 18, sizeK: 1.6};
const groundM = (zoom, scale) => 3.1 * scale * 40075016.686 * Math.cos(37.5 * Math.PI / 180) / (512 * 2 ** zoom);
test('busRoadScale: screen 은 줌 15~18 화면 크기 그대로 · ground 는 줌 18 땅 위 크기(1.15배)를 지키고 멀리서는 도시 차 배수로만', () => {
  for (const zoom of [18, 19]) assert.ok(Math.abs(busRoadScale(zoom, 37.5, 3.1, BUS, 'ground') - busRoadScale(zoom, 37.5, 3.1, BUS) * 1.15) < 1e-9, `줌 ${zoom}: screen 의 1.15배`);
  // 따라가기(줌 17): 예전 '쥐똥만' 하던 37 × 12 px 쯤(2026-12-14 사용자: 모두 조금 키움)
  const px17 = 3.1 * busRoadScale(17, 37.5, 3.1, BUS, 'ground');
  assert.ok(px17 > 32 && px17 < 40, `줌 17 몸 길이 ${px17.toFixed(1)} px`);
  for (const zoom of [15, 16, 17]) assert.ok(Math.abs(busRoadScale(zoom, 37.5, 3.1, BUS) - 19.2) < 1e-9, '기본(screen)은 화면 크기 그대로');
  const at18 = groundM(18, busRoadScale(18, 37.5, 3.1, BUS, 'ground'));
  assert.ok(Math.abs(groundM(17, busRoadScale(17, 37.5, 3.1, BUS, 'ground')) - at18) < 1e-6, '줌 17 은 줌 18 과 같은 땅 위 길이');
  // 줌 15: 지금까지 약 113 m — 도시 차(4.3 m 가 5 px 이상)와 같은 배수만큼만 커진다
  const at15 = groundM(15, busRoadScale(15, 37.5, 3.1, BUS, 'ground')), carGrow = 5 * 40075016.686 * Math.cos(37.5 * Math.PI / 180) / (512 * 2 ** 15) / 4.3;
  assert.ok(Math.abs(at15 - at18 * carGrow) < 1e-6 && at15 < 45, `줌 15 몸 길이 ${at15.toFixed(1)} m`);
  assert.ok(groundM(15, busRoadScale(15, 37.5, 3.1, BUS)) > 100, 'screen 은 줌 15 에서 100 m 넘게(기본 모드 그대로)');
});

test('기본 지도 버스는 차로 폭이 달라도 같은 크기 — 보통 차로(3.1 m) 크기 그대로, 심시티 · 유닛은 예전처럼 차로를 따른다', () => {
  for (const zoom of [15, 16, 17, 17.5, 18, 19, 20]) {
    const usual = 19.2 * .8 * 2 ** Math.max(0, zoom - 18);
    for (const lane of [1.25, 2.5, 3.1, 3.5, 4, 4.5, 5.2]) assert.ok(Math.abs(busRoadScale(zoom, 37.5, lane, BUS_LOOKS.bus) - usual) < 1e-9, `줌 ${zoom} 차로 ${lane} m`);
  }
  assert.ok(busRoadScale(18, 37.5, 5.2, BUS_LOOKS.bus, 'ground') > busRoadScale(18, 37.5, 3.1, BUS_LOOKS.bus, 'ground') * 1.3, '심시티 그대로');
  assert.ok(busRoadScale(18, 37.5, 5.2, BUS) > busRoadScale(18, 37.5, 3.1, BUS) * 1.3, '유닛 그대로');
});

test('기본 지도 버스만 20% 작다 — 심시티(ground)와 스타크래프트 유닛은 그대로, 누르는 범위는 줄이기 전 크기', () => withLayerFixture(layer => {
  for (const zoom of [15, 16, 17, 18, 18.5, 20]) {
    assert.ok(Math.abs(busRoadScale(zoom, 37.5, 3.1, BUS_LOOKS.bus) / busRoadScale(zoom, 37.5, 3.1, BUS) - .8) < 1e-9, `줌 ${zoom}: 기본 0.8배`);
    assert.equal(busRoadScale(zoom, 37.5, 3.1, BUS_LOOKS.bus, 'ground'), busRoadScale(zoom, 37.5, 3.1, BUS, 'ground'), `줌 ${zoom}: 심시티 그대로`);
  }
  const r = layer.data.routeById.get(route.id), path = layer.geometry(r), at = [127.005, 37.505], zoom = 20;
  layer.selectedRoute = route.id; layer.map.getZoom = () => zoom;
  layer.map.getBounds = () => ({getWest: () => at[0] - .001, getSouth: () => at[1] - .001, getEast: () => at[0] + .001, getNorth: () => at[1] + .001});
  layer.fleet.set('b', {row: {id: 'b'}, route: r, path, stale: false, receivedWall: Date.now(), observed: null, motion: {from: path.total / 4, to: path.total / 4, startedAt: 0, duration: 0}});
  layer.map.querySourceFeatures = () => [];
  const K = 512 * 2 ** zoom, ox = at[0] / 360 + .5, oy = .5 - Math.log(Math.tan(Math.PI / 4 + at[1] * Math.PI / 360)) / (2 * Math.PI), sx = K * 2 / 400, sy = K * 2 / 300;
  const matrix = [sx, 0, 0, 0, 0, -sy, 0, 0, 0, 0, 0, 0, -ox * sx, oy * sy, 0, 1];
  let drawn = null; layer.renderer.render = (gl, m, scene) => { drawn = scene.vehicles; };
  const draw = (look, size) => { layer.look = look; layer.size = size; layer.render({}, matrix); assert.equal(drawn.length, 1, `${look} ${size}`); return {scale: drawn[0].scale, bounds: layer.hits[0].bounds}; };
  const bus = draw('bus', 'screen'), unit = draw('siegeTank', 'screen');   // 유닛 = 줄이기 전 버스 크기
  assert.ok(Math.abs(bus.scale / unit.scale - .8) < 1e-9, '그림은 0.8배');
  assert.ok(unit.bounds[2] - unit.bounds[0] > 44, '최소 누르는 크기보다 큰 줌에서 본다');
  assert.deepEqual(bus.bounds, unit.bounds, '누르는 범위는 줄이기 전 그대로');
}, false));

test('정류장을 열어 둔 동안 도착정보를 30초마다 계속 받고, 안 볼 때는 쉬었다가 다시 보면 바로 받는다', t => withLayerFixture(async (layer, requested) => {
  const asks = () => requested.filter(url => url.includes('stop=')).length, settle = () => new Promise(resolve => setImmediate(resolve)), before = arrivalBody;
  try {
    await layer.loadStatic(); await settle();
    t.mock.timers.enable({apis: ['setTimeout']});
    layer.select({kind: 'stop', id: '01'}); await settle();
    assert.equal(asks(), 1);
    for (let k = 0; k < 40; k++) { t.mock.timers.tick(30000); await settle(); }
    assert.equal(asks(), 41, '20분 동안 30초마다 한 번 — 5분 뒤에도 멈추지 않는다');
    document.hidden = true; layer.visibility();
    for (let k = 0; k < 6; k++) { t.mock.timers.tick(30000); await settle(); }
    assert.equal(asks(), 41, '화면을 안 보는 동안은 부르지 않는다');
    document.hidden = false; layer.visibility(); await settle();
    assert.equal(asks(), 42, '다시 보면 바로');
    t.mock.timers.tick(29000); await settle(); assert.equal(asks(), 42);
    t.mock.timers.tick(1000); await settle(); assert.equal(asks(), 43, '그 뒤로는 다시 30초마다(타이머가 겹치지 않는다)');
    // 잇따라 못 받으면 6초 다시 받기는 10번까지만 — 하루 한도를 6초마다 끝없이 쓰지 않는다
    arrivalBody = {...before, status: 'error', arrivals: []};
    for (let k = 0; k < 100; k++) { t.mock.timers.tick(6000); await settle(); }
    assert.ok(asks() - 43 <= 1 + 10 + 18, `10분 오류 동안 ${asks() - 43}번`);
    assert.ok(asks() - 43 > 20, '오류가 길어도 30초마다 계속 묻는다');
    layer.clearSelection(); const closed = asks();
    t.mock.timers.tick(120000); await settle(); assert.equal(asks(), closed, '닫으면 멈춘다');
  } finally { arrivalBody = before; t.mock.timers.reset(); }
}, false));

test('도착정보로 정류장을 지난 것을 안 버스는 지도에서도 그 정류장 너머로 간다 — 아닐 수 있으면 그대로 둔다', () => withLayerFixture(async layer => {
  const saved = arrivalBody, settle = async () => { for (let k = 0; k < 6; k++) await new Promise(resolve => setImmediate(resolve)); };
  const r = layer.data.routeById.get(route.id), path = layer.geometry(r), stop = path.stops[1].distance;
  layer.data.stopById.get('02').arsId = '00222';
  const say = (message, status = 'fresh') => { arrivalBody = {...saved, status, arrivals: [{routeId: route.id, name: '100', type: 'trunk', buses: [{message, seconds: 400, last: false}]}]}; };
  // back: 정류장에서 얼마나 앞(m)에서, ago: 몇 초 전에 본 위치
  const feed = (back, ago) => { const t = (stop - back) / stop; return {schemaVersion: 1, mode: 'live', fetchedAt: new Date().toISOString(),
    buses: [{id: 'b', routeId: route.id, lng: 127 + .01 * t, lat: 37.5 + .01 * t, receivedAt: new Date(Date.now() - ago * 1000).toISOString()}],
    routes: {[route.id]: {status: 'fresh', ageSeconds: 0, retryAfterSeconds: 30}}}; };
  const open = async message => { say(message); layer.clearSelection(); layer.arrivals = null; layer.select({kind: 'stop', id: '02'}); await settle(); };
  const after = ms => busMotionDistance(layer.fleet.get('b').motion, performance.now() + ms);
  const start = back => { layer.clearSelection(); layer.arrivals = null; layer.fleet.clear(); layer.setLiveData(feed(back, 60), [route.id]); };
  try {
    layer.setEnabled(false); await settle(); layer.enabled = true; layer.pollLive = () => {};
    start(200); assert.ok(after(60000) < stop - 150);
    await open('8분후[5번째 전]');
    assert.ok(after(1000) < stop, '건너뛰지 않고 길을 따라간다');
    assert.ok(after(12000) > stop + 15, '200 m 를 12초 안에 지나 오고 있는 버스에서 빠진다');
    layer.fleet.get('b').motion = {...layer.fleet.get('b').motion, startedAt: performance.now() - 20000};
    assert.equal(layer.approachingBus(r, '02'), null);
    // 도착정보보다 먼저 본 위치가 늦게 와도 되돌아가지 않는다
    layer.setLiveData(feed(100, 30), [route.id]); assert.ok(after(0) > stop + 15 && after(40000) > stop + 15);
    // 도착정보 뒤에 본 위치면 그 위치를 믿는다
    await new Promise(resolve => setTimeout(resolve, 5));
    layer.setLiveData(feed(100, 0), [route.id]); assert.equal(layer.fleet.get('b').passed, null);

    for (const message of ['2분후[1번째 전]', '곧 도착', '출발대기', '운행종료']) { start(200); await open(message); assert.ok(after(60000) < stop - 150, message); }
    start(200); say('8분후[5번째 전]', 'stale'); layer.select({kind: 'stop', id: '02'}); await settle();
    assert.ok(after(60000) < stop - 150, '새로 받지 못한 도착정보로는 옮기지 않는다');
    // 노선이 두 번 서는 정류장(01)은 어느 쪽 도착인지 몰라 쓰지 않는다
    say('8분후[5번째 전]'); start(200); layer.select({kind: 'stop', id: '01'}); await settle();
    assert.equal(layer.fleet.get('b').passed ?? null, null);
    // 흐리게 선 버스(2분 넘은 자료)와 움직임 줄이기는 바로 그 자리에
    start(200); layer.freeze(layer.fleet.get('b')); await open('8분후[5번째 전]');
    assert.equal(after(0), stop + 20); assert.equal(layer.fleet.get('b').stale, true);
    layer.checkFreshness(); assert.equal(after(0), stop + 20);
    layer.reduced.matches = true; start(200); await open('8분후[5번째 전]'); assert.equal(after(0), stop + 20);
  } finally { arrivalBody = saved; }
}));

test('직접 누른 버스의 노선만 follow 로 자주 받고, 선택을 풀거나 화면이 숨으면 멈춘다', () => withLayerFixture(async (layer, requested) => {
  const settle = () => new Promise(resolve => setImmediate(resolve)), last = () => new URL(requested.filter(url => url.includes('routes=')).at(-1), 'http://test').searchParams;
  const row = {id: 'bus-1', routeId: route.id, lng: 127.001, lat: 37.501, receivedAt: new Date().toISOString()};
  const feed = () => layer.setLiveData({schemaVersion: 1, mode: 'live', buses: [row], routes: {[route.id]: {status: 'fresh', retryAfterSeconds: 10, refreshSeconds: 10}}}, [route.id]);
  await settle();
  assert.equal(last().has('follow'), false, '안 누르면 보내지 않는다');
  layer.select({kind: 'route', id: route.id}, route.id); await settle();
  assert.equal(last().get('focus'), route.id); assert.equal(last().has('follow'), false, '노선만 고르면 보내지 않는다');
  feed();
  assert.equal(layer.pollMs, 10000, '서버가 알려 준 때에 맞춘다');
  let asked = requested.length;
  layer.select({kind: 'bus', id: 'bus-1'}, route.id);
  assert.equal(requested.length, asked + 1, '같은 노선이 이미 골라져 있어도 누르자마자 새로 묻는다');
  assert.equal(last().get('follow'), route.id); assert.equal(last().get('focus'), route.id);
  await settle(); feed();
  layer.select({kind: 'stop', id: stops.stops[0].id}, null); layer.stopRoute(route.id); await settle();
  assert.equal(last().has('follow'), false, '정류장에서 따라가기는 보내지 않는다');
  feed(); layer.select({kind: 'bus', id: 'bus-1'}, route.id); await settle();
  document.hidden = true; layer.visibility(); asked = requested.length;
  assert.equal(layer.pollTimer, 0, '화면이 숨으면 멈춘다');
  await layer.pollLive(); assert.equal(requested.length, asked);
  document.hidden = false; feed(); layer.clearSelection(); await settle();
  assert.equal(layer.pressedBusRoute(), null);
  assert.equal(requested.slice(asked).some(url => url.includes('follow=')), false, '선택을 풀면 보내지 않는다');
}));

test('다음 받기: 자주 받는 노선은 여유 없이, 하루 몫을 다 써 평소 간격이면 예전처럼', () => {
  const at = (retryAfterSeconds, refreshSeconds) => busPollDelay({pollAfterSeconds: 30, routes: {a: {status: 'cached', retryAfterSeconds, refreshSeconds}}}, ['a']);
  assert.equal(at(10, 10), 10000);
  assert.equal(at(1, 10), 5000);
  assert.equal(at(28, 30), 30000);
  assert.equal(at(10, undefined), 12000);
});
