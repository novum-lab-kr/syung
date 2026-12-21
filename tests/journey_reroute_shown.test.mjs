// 걷는 길 다시 찾기(web/lib/journey-ui.mts reroute) — 지난 검색 없이 지도에 그린 경로로 타고 갈 때(앱 showRoute · 이어 가기)
// 앱은 길을 앱 시트에서 찾아 showRoute 로 넘겨 웹에는 지난 검색이 없다 — 그래도 그 경로 자체로 걷기를 다시 찾는다(2026-12-21 사용자 「안내한길로 안가면 걷는길 다시 바꿔줘야하는데 안바뀌네」)
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.dispatchEvent ??= () => true;   // 방문 통계 신호(브라우저 window) — 시험에서는 버린다
globalThis.document ??= {getElementById: () => null, querySelector: () => null, activeElement: null};
import {initJourney} from '../web/lib/journey-ui.mts';

// 공원 쪽 자리(지금 위치)와 걷기 길(찻길 가운데 선) — [경도, 위도]
const SPOT = [127.07397, 37.6040], ROAD = [[127.0740, 37.6026], [127.07432, 37.6050], [127.07297, 37.6102]];
const freshAnswer = path => ({ok: true, leg: {type: 'walk', seconds: 900, metres: 1100, path, label: '목적지까지 걸어서'}});

function setup(shown) {
  const asked = [], drawn = [];
  let answer = freshAnswer([SPOT, [127.07355, 37.6060], ROAD.at(-1)]);
  globalThis.fetch = async url => { asked.push(String(url)); return new Response(JSON.stringify(answer), {status: 200, headers: {'Content-Type': 'application/json'}}); };
  const box = {plan: shown};
  const journey = initJourney({
    openSheetView: draw => { draw({}); }, closeSheet() {}, map: {getCenter: () => ({lat: 37.6, lng: 127.07}), getZoom: () => 15, flyTo() {}, on() {}},
    colors: {}, myLocation: () => null, locate: async () => false, button: {addEventListener() {}},
    showRoute: (plan, busSelection, refit) => { drawn.push({plan, busSelection, refit}); box.plan = plan; }, clearRoute() {}, drawJourney() {}, clearJourney() {},
    stations: [], showStation() {}, setPlaceMarker() {}, pickOnMap: true, shownPlan: () => box.plan,
  });
  return {journey, asked, drawn, box, answerWith: next => { answer = next; }};
}

test('걷기만 길: 지난 검색이 없어도 지도에 그린 경로의 끝까지 다시 찾고, use() 가 그 경로를 다시 그린다', async () => {
  const plan = {arrives: '20:00', minutes: 20, walkMinutes: 20, legs: [{type: 'walk', seconds: 1200, metres: 1672, label: '목적지까지 걸어서', path: ROAD}]};
  const {journey, asked, drawn, box} = setup(plan);
  const found = await journey.reroute(SPOT, {legs: plan.legs}, 0);
  assert.ok(found, '다시 찾은 길이 온다');
  assert.equal(asked.length, 1);
  // 서버는 위도,경도 순서 · 목적지 = 그 걷기 길의 끝
  assert.match(asked[0], /walk=1&from=37\.604,127\.07397&to=37\.6102,127\.07297/);
  assert.equal(found.plan.legs.length, 1);
  assert.deepEqual(found.plan.legs[0].path[0], SPOT, '새 걷기는 지금 위치에서');
  assert.equal(found.plan.legs[0].again, true);
  found.use();
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].plan, found.plan, '바꾼 경로를 지도에');
  assert.equal(drawn[0].refit, false, '따라가기 카메라 그대로(맞추지 않는다)');
  // 바꾼 경로로 한 번 더 벗어나도 다시 찾는다(지도의 경로 = 타고 가는 경로)
  const again = await journey.reroute(SPOT, {legs: box.plan.legs}, 0);
  assert.ok(again, '두 번째도 다시 찾는다');
});

test('여정(지하철 + 걷기): 마지막 걷기는 그 걷기 길 끝까지, 첫 걷기는 탈 역까지 다시 찾는다(탈 것은 그대로)', async () => {
  const ride = {type: 'ride', line: '7', stations: [2726, 2727], minutes: 2};
  const plan = {arrives: '20:00', minutes: 20, walkMinutes: 10, legs: [
    {type: 'walk', seconds: 300, metres: 300, label: '역까지', path: [[127.06, 37.60], [127.061, 37.601]]}, ride,
    {type: 'walk', seconds: 300, metres: 400, label: '목적지까지 걸어서', path: ROAD},
  ]};
  const {journey, asked, answerWith} = setup(plan);
  const last = await journey.reroute(SPOT, {legs: plan.legs}, 2);
  assert.ok(last);
  assert.match(asked.at(-1), /to=37\.6102,127\.07297$/);
  assert.equal(last.plan.legs[1], ride, '탈 것은 같은 객체 그대로');
  answerWith({ok: true, leg: {type: 'walk', seconds: 200, metres: 250, path: [SPOT, [127.061, 37.601]], exit: '2', label: '역까지', to: '먹골'}});
  const first = await journey.reroute(SPOT, {legs: plan.legs}, 0);
  assert.ok(first);
  assert.match(asked.at(-1), /station=2726$/);
});

test('지도의 경로가 타고 가는 경로가 아니면(그 사이 다른 길 · 비움) 다시 찾지 않는다 · 찾는 사이 바뀌면 use() 가 그리지 않는다', async () => {
  const plan = {arrives: '20:00', minutes: 20, walkMinutes: 20, legs: [{type: 'walk', seconds: 1200, metres: 1672, path: ROAD}]};
  const other = {arrives: '20:10', minutes: 30, walkMinutes: 5, legs: [{type: 'walk', seconds: 300, metres: 300, path: ROAD}]};
  const {journey, asked, drawn, box} = setup(other);
  assert.equal(await journey.reroute(SPOT, {legs: plan.legs}, 0), null);
  box.plan = null;
  assert.equal(await journey.reroute(SPOT, {legs: plan.legs}, 0), null);
  assert.equal(asked.length, 0, '서버에 묻지 않는다');
  box.plan = plan;
  const found = await journey.reroute(SPOT, {legs: plan.legs}, 0);
  assert.ok(found);
  box.plan = other;   // 그 사이 앱이 다른 길을 보였다
  found.use();
  assert.equal(drawn.length, 0);
});

test('서버가 못 찾으면 null(카드 「다른 길 찾기 ›」)', async () => {
  const plan = {arrives: '20:00', minutes: 20, walkMinutes: 20, legs: [{type: 'walk', seconds: 1200, metres: 1672, path: ROAD}]};
  const {journey, answerWith} = setup(plan);
  answerWith({ok: false});
  assert.equal(await journey.reroute(SPOT, {legs: plan.legs}, 0), null);
});
