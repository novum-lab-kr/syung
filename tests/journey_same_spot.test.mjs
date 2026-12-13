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
  let center = {lat: 37.5, lng: 127};
  globalThis.fetch = async url => {
    asked.push(String(url));
    if (String(url).includes('/api/place/reverse')) return new Response(JSON.stringify({address: '서울 강남구 강남대로 396', kind: 'road'}), {status: 200, headers: {'Content-Type': 'application/json'}});
    return new Promise(() => {});   // 경로 찾기는 대답하지 않는다(불렀는지만 본다)
  };
  const journey = initJourney({
    openSheetView: draw => { draw({}); }, closeSheet() {}, map: {getCenter: () => center, getZoom: () => 15, flyTo() {}, on() {}},
    colors: {}, myLocation: () => null, locate: async () => false, button: {addEventListener() {}},
    showRoute() {}, clearRoute() {}, drawJourney: (_body, view, actions) => { views.push({view, actions}); }, clearJourney() {},
    stations: [], showStation() {}, setPlaceMarker() {}, pickOnMap: true,
  });
  const now = () => views.at(-1);
  const routeAsked = () => asked.filter(url => !url.includes('/api/place/reverse')).length;
  return {journey, now, routeAsked, centerAt: at => { center = at; }};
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

// 「지도에서 고르기」(2026-12-10 사용자 「우클릭한 것처럼」): 지도 가운데로 길게 누름과 같은 「고른 장소」 시트 · 연 칸의 단추 하나만 · ‹ 는 그 검색으로
test('지도에서 고르기: 가운데로 고른 장소 시트 · 출발이 정해졌으면 「여기로 도착」 하나 · 같은 자리면 안내만', async () => {
  const {journey, now, routeAsked, centerAt} = setup();
  journey.openWith('from', START);
  centerAt({lat: START.lat, lng: START.lng});
  now().actions.mapPick();
  assert.equal(now().view.stage, 'picked');
  assert.equal(now().view.pickedOnly, 'to');
  assert.equal(now().view.canBack, true, '앞 검색이 있어 ‹');
  assert.deepEqual(journey.pointShown(), {lat: START.lat, lng: START.lng}, '끌면 핀 고정 · 멈추면 주소 다시(본체 createPinFollow)');
  now().actions.end('to');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(now().view.notice, '출발과 도착이 같아요');
  assert.equal(now().view.stage, 'search');
  assert.equal(now().view.search.fixed?.which, 'from');
  assert.equal(routeAsked(), 0);
});

test('지도에서 고르기: 다른 자리면 연 칸(도착)에 넣어 바로 길찾기 · ‹ 는 출발이 정해진 그 검색으로', async () => {
  const {journey, now, routeAsked, centerAt} = setup();
  journey.openWith('from', START);
  centerAt({lat: 37.51, lng: 127.01});
  now().actions.mapPick();
  now().actions.leave();   // ‹
  assert.equal(now().view.stage, 'search');
  assert.equal(now().view.search.fixed?.which, 'from');
  now().actions.mapPick();
  now().actions.end('to');
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(now().view.stage, 'route');
  assert.equal(now().view.summary.to, '서울 강남구 강남대로 396');
  assert.equal(routeAsked() > 0, true);
});

test('지도에서 고르기: 첫 검색(아무 칸도 안 정함)이면 출발 · 도착 둘 다(계획서 D3) · ‹', () => {
  const {journey, now} = setup();
  journey.open();
  now().actions.mapPick();
  assert.equal(now().view.stage, 'picked');
  assert.equal(now().view.pickedOnly, null);
  assert.equal(now().view.canBack, true);
});

// 길게 누름 · 오른쪽 클릭으로 연 고른 장소(2026-12-10 사용자 「바로 닫는 게 없고 뒤로가기가 있네」): 앞 단계가 없어 ‹ 대신 닫기 · 뒤로(Esc · 브라우저)도 닫는다
test('길게 누름으로 연 고른 장소는 ‹ 대신 닫기 · 주소를 다시 찾아도 · 출발로 넘어갔다 돌아와도', async () => {
  const {journey, now} = setup();
  journey.pickPoint(37.5, 127);
  assert.equal(now().view.canBack, false);
  assert.equal(now().view.pickedOnly, null);
  journey.movePoint(37.51, 127.01);
  assert.equal(now().view.canBack, false, '멈춘 자리로 다시 찾아도 닫기');
  assert.equal(journey.back(), false, '뒤로는 닫기로(시트가 닫는다)');
  await new Promise(resolve => setTimeout(resolve, 0));
  now().actions.end('from');   // 내 위치 없음 → 도착 검색
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(now().view.stage, 'search');
  assert.equal(now().view.canBack, true);
  now().actions.leave();
  assert.equal(now().view.stage, 'picked', '‹ 로 고른 장소로 돌아온다');
  assert.equal(now().view.canBack, false, '돌아와도 닫기');
});

// 길게 누름 → 「여기서 출발」 → 도착 검색의 「지도에서 고르기」 → ‹ → ‹(PR 리뷰 재현): 처음 고른 자리로 돌아오면 그 자리(닫기 · 핀 따라가기)도 되살린다
test('길게 누름 → 출발 → 지도에서 고르기 → ‹ ‹ 로 돌아온 고른 장소도 닫기 · 핀 따라가기 그대로', async () => {
  const {journey, now, centerAt} = setup();
  journey.pickPoint(37.5, 127);
  await new Promise(resolve => setTimeout(resolve, 0));
  now().actions.end('from');   // 내 위치 없음 → 도착 검색
  await new Promise(resolve => setTimeout(resolve, 0));
  centerAt({lat: 37.51, lng: 127.01});
  now().actions.mapPick();
  assert.equal(now().view.pickedOnly, 'to');
  now().actions.leave();
  assert.equal(now().view.stage, 'search', '‹ 는 도착 검색으로');
  now().actions.leave();
  assert.equal(now().view.stage, 'picked', '‹ 로 처음 고른 장소로');
  assert.equal(now().view.canBack, false, '돌아와도 닫기');
  assert.deepEqual(journey.pointShown(), {lat: 37.5, lng: 127}, '끌면 핀이 따라가는 자리도 처음 그 자리');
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

test('우클릭으로 연 고른 장소를 Esc(시트 닫기)로 닫은 뒤 지도를 끌어도 새싹이 다시 뜨지 않는다', () => {
  const marks = [], asked = [];
  globalThis.fetch = async url => { asked.push(String(url)); return new Promise(() => {}); };
  // 시트 몸통은 닫아도 다음 시트까지 치우지 않는다(ui/sheet.mts closeSheet 와 같게 — 정리 함수를 부르지 않는다)
  const journey = initJourney({
    openSheetView: draw => { draw({}); }, closeSheet() {}, map: {getCenter: () => ({lat: 37.5, lng: 127}), getZoom: () => 15, flyTo() {}, on() {}},
    colors: {}, myLocation: () => null, locate: async () => false, button: {addEventListener() {}},
    showRoute() {}, clearRoute() {}, drawJourney() {}, clearJourney() {},
    stations: [], showStation() {}, setPlaceMarker: spot => { marks.push(spot); }, pickOnMap: true,
  });
  journey.pickPoint(37.5, 127);
  assert.deepEqual(journey.pointShown(), {lat: 37.5, lng: 127});
  assert.equal(journey.back(), false, '우클릭으로 연 고른 장소의 Esc 는 시트를 닫는다');
  journey.sheetClosed();   // closeSheet 가 부른다
  assert.equal(journey.pointShown(), null, '닫힌 시트의 자리는 핀 따라가기가 쓰지 않는다');
  const before = asked.length;
  journey.movePoint(37.51, 127.01);   // 끌기가 멈춘 자리(본체 createPinFollow settle)
  assert.equal(asked.length, before, '주소를 다시 찾지 않는다');
  assert.equal(marks.at(-1), null, '새싹은 치운 그대로');
});

// 우클릭 → 「여기서 출발」 → 다른 곳 우클릭 → 「여기로 도착」(2026-12-13 사용자 「출발지가 내 위치로 바뀌네?」): 두 번째 우클릭이 정해진 출발을 지우지 않는다 — 반대쪽 단추 하나로 그 칸만
for (const here of [true, false]) {
  for (const first of ['from', 'to']) {
    const other = first === 'from' ? 'to' : 'from';
    test(`우클릭으로 ${first === 'from' ? '출발' : '도착'}을 정한 뒤 다른 곳 우클릭은 반대쪽만 채운다(내 위치 ${here ? '있음' : '없음'})`, async () => {
      const asked = [], views = [];
      globalThis.fetch = async url => {
        asked.push(String(url));
        const lat = /lat=([\d.]+)/.exec(String(url))?.[1];
        if (String(url).includes('/api/place/reverse')) return new Response(JSON.stringify({address: `주소 ${lat}`, kind: 'road'}), {status: 200});
        return new Promise(() => {});
      };
      const journey = initJourney({
        openSheetView: draw => { draw({}); }, closeSheet() {}, map: {getCenter: () => ({lat: 37.5, lng: 127}), getZoom: () => 15, flyTo() {}, on() {}},
        colors: {}, myLocation: () => here ? [126.9, 37.4] : null, locate: async () => false, button: {addEventListener() {}},
        showRoute() {}, clearRoute() {}, drawJourney: (_body, view, actions) => { views.push({view, actions}); }, clearJourney() {},
        stations: [], showStation() {}, setPlaceMarker() {}, pickOnMap: true,
      });
      const now = () => views.at(-1);
      journey.pickPoint(37.5, 127);
      await new Promise(resolve => setTimeout(resolve, 0));
      now().actions.end(first);
      await new Promise(resolve => setTimeout(resolve, 0));
      if (first === 'to' && here) {   // 도착 + 내 위치 → 바로 길찾기(지금 규칙) — 그 뒤 우클릭은 지난 길찾기를 접는다(바꾸지 않음)
        assert.equal(now().view.stage, 'route');
        return;
      }
      assert.equal(now().view.search.fixed?.which, first);
      journey.pickPoint(37.55, 127.05);
      assert.equal(now().view.pickedOnly, other, '정해진 쪽이 있으면 반대쪽 단추 하나');
      assert.equal(now().view.canBack, true, '‹ 는 정해진 쪽 검색으로');
      await new Promise(resolve => setTimeout(resolve, 0));
      now().actions.end(other);
      await new Promise(resolve => setTimeout(resolve, 0));
      assert.equal(now().view.stage, 'route');
      assert.equal(now().view.summary[first], '주소 37.50000');
      assert.equal(now().view.summary[other], '주소 37.55000');
    });
  }
}
