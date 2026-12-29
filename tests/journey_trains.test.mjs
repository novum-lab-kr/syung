// 길찾기 중에는 내가 가는 방향의 열차만 · 줌 13 이상에서만 보인다(2026-10-11 · 2026-12-01): web/ui/journey.mts trainShown(탈 열차 둘레 파장 journeyTrain 은 2026-11-26 뺐다)
import test from 'node:test';
import assert from 'node:assert/strict';
import {createJourneyMap} from '../web/ui/journey.mts';

function journey(view = {zoom: 14}) {   // view.zoom: 지도 줌(시험 중에 바꿔 본다)
  globalThis.document ??= {documentElement: {dataset: {}}, querySelector: () => null};
  class Bounds {extend() {return this}}
  const map = {getSource: () => undefined, addSource() {}, addLayer() {}, getLayer: () => undefined, triggerRepaint() {}, fitBounds() {}, setLayoutProperty() {}, getZoom: () => view.zoom};
  return createJourneyMap({map, maplibregl: {LngLatBounds: Bounds}, colors: {}, byId: new Map(), cityCoords: () => [[127, 37.5], [127.01, 37.5]], stopPos: () => [127, 37.5],
    cityViaduct: null, sheetPad: () => 0, journeyCasingPaint: () => ({}), journeyRidePaint: () => ({}), journeyStopPaint: () => ({}),
    live: {busLayer: null, settings: {track: {kind: 'ground'}}, stationAlpha: 1}});
}
const walk = {type: 'walk', path: [[127, 37.5], [127.001, 37.5]]};
const train = (no, line, ids) => ({id: `${line}:${no}`, t: {line, trainNo: no}, seq: ids.map(id => ({id})), cum: ids.map((_, i) => i * 1000)});   // seq: 떠난 역 · 앞길, 역 사이 1000
const shown = (j, p, dist = 500) => j.trainShown(p, dist);   // 기본: 첫 칸 한가운데

test('a journey keeps only the trains coming my way on my line, and its own realtime train', () => {
  const j = journey();
  assert.equal(shown(j, train('1', '1호선', [9, 8])), true, 'no journey: every train');
  j.showRoute({legs: [walk, {type: 'ride', line: '1호선', stations: [1, 2, 3], trainNo: '0176'}, walk]});
  assert.equal(shown(j, train('a', '1호선', [-1, 0, 1, 2, 3, 4])), true, 'coming to my station');
  assert.equal(shown(j, train('b', '1호선', [2, 3, 4])), true, 'inside my ride');
  assert.equal(shown(j, train('c', '1호선', [4, 3, 2, 1, 0])), false, 'the other direction');
  assert.equal(shown(j, train('d', '1호선', [3, 4, 5])), false, 'past where I get off');
  assert.equal(shown(j, train('f', '1호선', [2, 3, 4]), 1500), false, "left my last station ('출발': seq still starts at the one before it)");
  assert.equal(shown(j, train('g', '1호선', [2, 3, 4]), 1000), true, 'standing at my last station');
  assert.equal(shown(j, train('e', '2호선', [1, 2, 3])), false, 'another line');
  assert.equal(shown(j, train('0176', '1호선', [-9, -8])), true, 'the train the journey picked');
  j.clearRoute();
  assert.equal(shown(j, train('c', '1호선', [4, 3, 2])), true, 'route cleared: every train again');
});

test('a journey shows its trains only from zoom 13, like the plain map (appear at 13, gone below 12.5)', () => {
  const view = {zoom: 11.5}, j = journey(view), mine = train('a', '1호선', [-1, 0, 1, 2, 3, 4]), picked = train('0176', '1호선', [-9, -8]);
  j.showRoute({legs: [walk, {type: 'ride', line: '1호선', stations: [1, 2, 3], trainNo: '0176'}, walk]});
  assert.equal(shown(j, mine), false, 'whole route at zoom 11~12: no trains piled up');
  assert.equal(shown(j, picked), false, 'not even the train the journey picked');
  view.zoom = 12.9; assert.equal(shown(j, mine), false, 'still below 13');
  view.zoom = 13; assert.equal(shown(j, mine), true, 'zoom 13: my way again');
  assert.equal(shown(j, train('c', '1호선', [4, 3, 2, 1, 0])), false, 'zoom 13: still only my direction');
  view.zoom = 12.6; assert.equal(shown(j, mine), true, 'pinching just under 13 does not blink');
  view.zoom = 12.4; assert.equal(shown(j, mine), false, 'below 12.5: gone');
  j.clearRoute();
  assert.equal(shown(j, mine), true, 'route cleared: back to the plain map (the feed decides by zoom)');
});

test('a bus-only journey shows no trains; a bus route number leaves the trains to subwayOff', () => {
  const j = journey();
  j.showRoute({legs: [walk, {type: 'bus', route: '100', path: [[127, 37.5], [127.01, 37.5]]}, walk]});
  assert.equal(shown(j, train('a', '1호선', [1, 2])), false);
  j.showRoute({legs: [{type: 'bus', route: '100', path: [[127, 37.5], [127.01, 37.5]]}]}, true);
  assert.equal(shown(j, train('a', '1호선', [1, 2])), true);
});

test('a ride through the same station twice (6호선 응암 loop) matches each stretch on its own', () => {
  const j = journey();
  j.showRoute({legs: [walk, {type: 'ride', line: '6호선', stations: [10, 11, 12, 13, 14, 15, 10, 16]}, walk]});   // 응암(10) → 고리 → 응암 → 새절(16)
  assert.equal(shown(j, train('a', '6호선', [15, 10, 16, 17])), true, 'on the last stretch 구산 → 응암 → 새절');
  assert.equal(shown(j, train('b', '6호선', [16, 10, 15])), false, 'the other way');
});

test('in a viaduct mode the ground journey line fades out where the decks come in; on the ground it stays', () => {
  globalThis.document ??= {documentElement: {dataset: {}}, querySelector: () => null};
  const paint = {}, settings = {track: {kind: 'viaduct'}};
  class Bounds {extend() {return this}}
  const map = {sources: {}, getSource(id) {return this.sources[id]}, addSource(id) {this.sources[id] = {setData() {}}}, addLayer() {}, getLayer: () => true, triggerRepaint() {}, fitBounds() {},
    setLayoutProperty() {}, setPaintProperty: (id, k, v) => {paint[id + ' ' + k] = v}, moveLayer() {}};
  const fade = ['interpolate', ['linear'], ['zoom'], 13.6, 1, 14.2, 0];
  const j = createJourneyMap({map, maplibregl: {LngLatBounds: Bounds}, colors: {}, byId: new Map(), cityCoords: () => [[127, 37.5], [127.01, 37.5]], stopPos: () => [127, 37.5],
    cityViaduct: {routeOpacity: () => 0, railOpacity: () => 1, deckFade: () => fade}, sheetPad: () => 0, journeyCasingPaint: () => ({}), journeyRidePaint: () => ({}), journeyStopPaint: () => ({}),
    live: {busLayer: null, get settings() {return settings}, stationAlpha: 1}});
  const plan = {legs: [walk, {type: 'ride', line: '1호선', stations: [1, 2]}, walk]};
  j.showRoute(plan);
  for (const k of ['journey-ride line-opacity', 'journey-casing line-opacity', 'journey-stop circle-opacity', 'journey-stop circle-stroke-opacity']) assert.deepEqual(paint[k], fade, k);
  assert.equal(j.journeyRides(), j.journeyRides(), 'the viaduct is handed the same rides until the journey changes');
  assert.deepEqual(j.journeyRides().map(l => l.stations), [[1, 2]]);
  settings.track.kind = 'ground'; j.setRouteOpacity();
  assert.equal(paint['journey-ride line-opacity'], 1);
  j.clearRoute(); assert.equal(j.journeyRides(), null, 'route cleared: the viaducts as they were');
});

test('the coaster track shader declares its journey uniforms once and tints before it steps back', async () => {
  const {coasterTrackVertexShader} = await import('../web/modes/coaster/track_mesh.mts');
  const vs = coasterTrackVertexShader('1.'), names = vs.match(/uniform [^;]+;/g).flatMap(d => d.replace(/^uniform \w+ /, '').replace(';', '').split(',').map(n => n.trim()));
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], 'no uniform declared twice');
  for (const n of ['u_route', 'u_dim', 'u_veil']) assert.ok(names.includes(n), n);
  assert.ok(vs.indexOf('if(u_route>.5&&u_route<1.5)') > vs.indexOf('v_c=(kind<.5') && vs.indexOf('if(u_route>1.5)') > vs.indexOf('if(u_route>.5&&u_route<1.5)'));
  const src = (await import('node:fs')).readFileSync(new URL('../web/modes/coaster/track.mts', import.meta.url), 'utf8');
  for (const n of ['u_route', 'u_dim', 'u_veil']) assert.ok(src.includes(`'${n}'`), `track.mjs looks ${n} up`);
});

test('경로 맞추기: 지도에 남은 여백이 얼마든(역 고르기 62% · 따라가기 시트) 더한 값은 바라는 여백과 같다', () => {
  globalThis.document ??= {documentElement: {dataset: {}}, querySelector: () => null};
  class Bounds {extend() {return this}}
  const summed = left => {
    let sum = null;
    const map = {getSource: () => undefined, addSource() {}, addLayer() {}, getLayer: () => undefined, triggerRepaint() {}, setLayoutProperty() {}, getZoom: () => 14, getPadding: () => left,
      fitBounds(_bounds, {padding}) {sum = Object.fromEntries(Object.entries(padding).map(([side, value]) => [side, value + left[side]]))}};   // MapLibre 는 둘을 더해 쓴다
    const j = createJourneyMap({map, maplibregl: {LngLatBounds: Bounds}, colors: {}, byId: new Map(), cityCoords: () => [[127, 37.5], [127.01, 37.5]], stopPos: () => [127, 37.5],
      cityViaduct: null, sheetPad: () => 0, journeyCasingPaint: () => ({}), journeyRidePaint: () => ({}), journeyStopPaint: () => ({}),
      live: {busLayer: null, settings: {track: {kind: 'ground'}}, stationAlpha: 1}});
    j.showRoute({legs: [walk]}, false, false);
    j.fitRoute(452);
    return sum;
  };
  const wanted = {top: 90, bottom: 452, left: 40, right: 40};
  for (const bottom of [0, 200, 422, 523]) assert.deepEqual(summed({top: 0, bottom, left: 0, right: 0}), wanted, `남은 아래 여백 ${bottom}`);
});

test('경로 맞추기 위 여백: 첫 줄 아래 끝 + 32 · 상태 줄이 낮으면 90 그대로 · 높은 시트로 자리가 모자라면 줄인다', () => {
  const fits = (rowEnd, bottom, height = 874) => {
    globalThis.document ??= {documentElement: {dataset: {}}, querySelector: () => null};
    class Bounds {extend() {return this}}
    let top = null;
    const map = {getSource: () => undefined, addSource() {}, addLayer() {}, getLayer: () => undefined, triggerRepaint() {}, setLayoutProperty() {}, getZoom: () => 14, getContainer: () => ({clientHeight: height}),
      fitBounds(_bounds, options) {top = options.padding.top}};
    const j = createJourneyMap({map, maplibregl: {LngLatBounds: Bounds}, colors: {}, byId: new Map(), cityCoords: () => [[127, 37.5], [127.01, 37.5]], stopPos: () => [127, 37.5],
      cityViaduct: null, sheetPad: () => 0, journeyCasingPaint: () => ({}), journeyRidePaint: () => ({}), journeyStopPaint: () => ({}), rowEnd,
      live: {busLayer: null, settings: {track: {kind: 'ground'}}, stationAlpha: 1}});
    j.showRoute({legs: [walk]}, false, false);
    j.fitRoute(bottom);
    return top;
  };
  assert.equal(fits(() => 103, 300), 135, 'iPhone 17 Pro 앱');
  assert.equal(fits(() => 58, 300), 90, '상태 줄 없는 웹');
  assert.equal(fits(() => 6, 300), 90, 'PC');
  assert.equal(fits(() => 103, 700), 90, '높은 시트');
  assert.equal(fits(undefined, 300), 90);
});
