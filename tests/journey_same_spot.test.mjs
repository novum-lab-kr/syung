// 길찾기 같은 자리 막기(web/lib/journey-ui.mts fillOther): 한쪽이 정해진 검색에서 반대쪽을 같은 자리로 고르면
// 칸을 채우지 않고 안내 한 줄만 — 앱 JourneySheet pickOther 와 같은 동작 · 같은 문구(2026-12-10 사용자)
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.dispatchEvent ??= () => true;   // 방문 통계 신호(브라우저 window) — 시험에서는 버린다
globalThis.document ??= {getElementById: () => null, querySelector: () => null, activeElement: null};   // 그리기는 drawJourney 가짜가 받는다
import {initJourney} from '../web/lib/journey-ui.mts';

const START = {name: '강남역', lat: 37.4979, lng: 127.0276};

function setup() {
  const views = [], asked = [];
  let confirm = null;
  globalThis.fetch = async url => {
    asked.push(String(url));
    if (String(url).includes('/api/place/reverse')) return new Response(JSON.stringify({address: '서울 강남구 강남대로 396', kind: 'road'}), {status: 200, headers: {'Content-Type': 'application/json'}});
    return new Promise(() => {});   // 경로 찾기는 대답하지 않는다(불렀는지만 본다)
  };
  const journey = initJourney({
    openSheetView: draw => { draw({}); }, closeSheet() {}, map: {getCenter: () => ({lat: 37.5, lng: 127}), getZoom: () => 15, flyTo() {}, on() {}},
    colors: {}, myLocation: () => null, locate: async () => false, button: {addEventListener() {}},
    showRoute() {}, clearRoute() {}, drawJourney: (_body, view, actions) => { views.push({view, actions}); }, clearJourney() {},
    stations: [], showStation() {}, setPlaceMarker() {}, pickOnMap: given => { confirm = given; },
  });
  const now = () => views.at(-1);
  const routeAsked = () => asked.filter(url => !url.includes('/api/place/reverse')).length;
  return {journey, now, routeAsked, confirm: at => confirm(at)};
}

test('반대쪽 목록에서 정해진 쪽과 같은 자리 → 칸을 채우지 않고 안내만 · 다른 자리면 바로 길찾기', () => {
  const {journey, now, routeAsked} = setup();
  journey.openWith('from', START);   // 내 위치 없음 → 출발 정해지고 도착을 묻는다
  assert.equal(now().view.search.fixed?.which, 'from');
  now().actions.place({name: '강남역 2번 출구', lat: START.lat + 0.0001, lng: START.lng + 0.0001});
  assert.equal(now().view.notice, '출발과 도착이 같아요');
  assert.equal(now().view.stage, 'search');
  assert.equal(routeAsked(), 0, '경로를 찾지 않는다');
  now().actions.place({name: '역삼역', lat: 37.5006, lng: 127.0364});
  assert.equal(now().view.notice, '');
  assert.equal(routeAsked() > 0, true, '다른 자리면 경로를 찾는다');
});

test('지도에서 고르기도 같은 자리면 안내만', async () => {
  const {journey, now, routeAsked, confirm} = setup();
  journey.openWith('from', START);
  now().actions.mapPick();
  await confirm({lat: START.lat, lng: START.lng});
  assert.equal(now().view.notice, '출발과 도착이 같아요');
  assert.equal(now().view.stage, 'search');
  assert.equal(routeAsked(), 0);
});
