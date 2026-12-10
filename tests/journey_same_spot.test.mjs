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

// 「고른 장소」 시트 중 지도를 움직여 멈춤(web/lib/journey-ui.mts movePoint — 2026-12-10 사용자): 핀 아래 새 자리로 다시 「주소 찾는 중…」 → 주소 · 단추는 마지막 자리로
test('고른 장소 시트 중 지도가 멈추면 새 자리 주소를 다시 · 같은 자리면 다시 안 묻는다', async () => {
  const {journey, now} = setup();
  journey.pickPoint(37.5, 127);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(now().view.picked.name, '서울 강남구 강남대로 396');
  assert.deepEqual(journey.pointShown(), {lat: 37.5, lng: 127});
  journey.movePoint(37.500001, 127.000001);   // 소수 5자리에서 그대로
  assert.equal(now().view.picked.name, '서울 강남구 강남대로 396');
  journey.movePoint(37.51, 127.01);
  assert.equal(now().view.picked.name, '주소 찾는 중…');
  assert.deepEqual([now().view.picked.lat, now().view.picked.lng], [37.51, 127.01]);
  assert.deepEqual(journey.pointShown(), {lat: 37.51, lng: 127.01});
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(now().view.picked.name, '서울 강남구 강남대로 396');
});

test('주소를 기다리며 「여기로 도착」을 누른 뒤 지도를 움직이면 마지막 자리로 넣는다 · 시트가 다른 것을 보이면 안 따른다', async () => {
  const {journey, now} = setup();
  const reverseAt = [];
  const reply = [];
  globalThis.fetch = async url => {
    if (!String(url).includes('/api/place/reverse')) return new Promise(() => {});
    reverseAt.push(String(url));
    return new Promise(resolve => reply.push(() => resolve(new Response(JSON.stringify({address: `주소 ${reply.length}`, kind: 'road'}), {status: 200}))));
  };
  journey.pickPoint(37.5, 127);
  now().actions.end('to');   // 주소 기다림
  journey.movePoint(37.52, 127.02);
  assert.equal(reverseAt.length, 2);
  reply[0]();   // 앞 자리의 늦은 대답은 버린다
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(now().view.stage, 'picked');
  assert.equal(now().view.picked.name, '주소 찾는 중…');
  reply[1]();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.notEqual(now().view.stage, 'picked', '새 자리 주소가 오면 도착으로 넣고 넘어간다');
  assert.equal(journey.pointShown(), null);
  journey.movePoint(37.6, 127.1);
  assert.equal(reverseAt.length, 2, '고른 장소 시트가 아니면 다시 묻지 않는다');
});

test('「여기서 출발」을 누르고 지도를 끄는 중에 앞 자리 주소가 와도 넣지 않고 멈춘 자리로 · 같은 자리에 멈추면 그 주소로 바로', async () => {
  const {journey, now} = setup();
  const reply = [];
  globalThis.fetch = async url => {
    if (!String(url).includes('/api/place/reverse')) return new Promise(() => {});
    return new Promise(resolve => reply.push(() => resolve(new Response(JSON.stringify({address: `주소 ${reply.length}`, kind: 'road'}), {status: 200}))));
  };
  journey.pickPoint(37.5, 127);
  now().actions.end('from');
  journey.holdPoint(true);   // 손으로 끄는 중
  reply[0]();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(now().view.stage, 'picked', '끄는 동안은 앞 자리로 넣지 않는다');
  journey.holdPoint(false); journey.movePoint(37.53, 127.03);
  assert.equal(now().view.picked.name, '주소 찾는 중…');
  reply[1]();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.notEqual(now().view.stage, 'picked', '멈춘 자리 주소로 넣는다');

  const again = setup();
  globalThis.fetch = async url => String(url).includes('/api/place/reverse') ? new Response(JSON.stringify({address: '그 자리', kind: 'road'}), {status: 200}) : new Promise(() => {});
  again.journey.pickPoint(37.5, 127);
  again.now().actions.end('from');
  again.journey.holdPoint(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(again.now().view.stage, 'picked');
  again.journey.holdPoint(false); again.journey.movePoint(37.5, 127);   // 거의 안 움직이고 멈춤
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.notEqual(again.now().view.stage, 'picked', '같은 자리면 다시 묻지 않고 그 주소로 넣는다');
});
