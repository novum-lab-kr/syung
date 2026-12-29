// 장소 이력(web/lib/place-history.mts): 고른 장소만 이 기기에 다섯 곳까지 · 최근 먼저 · 같은 곳은 한 번 · 로그아웃(reset)이면 지움
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.dispatchEvent ??= () => true;
globalThis.document ??= {getElementById: () => null, querySelector: () => null, activeElement: null};
import { createPlaceHistory, PLACE_HISTORY_KEY, withPlace } from '../web/lib/place-history.mts';
import { initJourney } from '../web/lib/journey-ui.mts';

const place = (name, step = 0, more = {}) => ({name, lat: 37.5 + step / 100, lng: 127, ...more});
const memory = (start = {}) => {
  const box = new Map(Object.entries(start));
  return {box, getItem: key => box.get(key) ?? null, setItem: (key, value) => box.set(key, value), removeItem: key => box.delete(key)};
};

test('최근 고른 것이 맨 앞 · 다섯 곳까지 · 같은 곳은 한 번만', () => {
  let list = [];
  for (let step = 0; step < 6; step++) list = withPlace(list, place(`곳${step}`, step));
  assert.deepEqual(list.map(hit => hit.name), ['곳5', '곳4', '곳3', '곳2', '곳1']);
  assert.deepEqual(withPlace(list, place('곳3', 3)).map(hit => hit.name), ['곳3', '곳5', '곳4', '곳2', '곳1']);
  assert.equal(withPlace(list, place('곳3', 9)).filter(hit => hit.name === '곳3').length, 2);   // 이름만 같은 다른 지점은 다른 곳
});

test('행사는 남기지 않고, 거리(지금 위치 기준)는 적지 않는다', () => {
  assert.deepEqual(withPlace([], place('전시', 0, {event: {name: '전시'}})), []);
  assert.deepEqual(withPlace([], place('강남역', 0, {metres: 120, stationId: 7, lines: [{name: '2호선', color: '#00a84d'}]})),
    [{name: '강남역', lat: 37.5, lng: 127, lines: [{name: '2호선', color: '#00a84d'}], stationId: 7}]);
});

test('다시 열면 그대로 · 깨진 값과 막힌 저장소는 빈 목록 · clear 는 저장한 값까지 지운다', () => {
  const store = memory(), first = createPlaceHistory(store);
  first.add(place('성수역'));
  assert.deepEqual(createPlaceHistory(store).list().map(hit => hit.name), ['성수역']);
  first.clear();
  assert.equal(store.box.has(PLACE_HISTORY_KEY), false);
  assert.deepEqual(createPlaceHistory(memory({[PLACE_HISTORY_KEY]: '{깨짐'})).list(), []);
  assert.deepEqual(createPlaceHistory(memory({[PLACE_HISTORY_KEY]: '{"owner":null,"places":[{"name":"좌표 없음"},null]}'})).list(), []);
  const blocked = createPlaceHistory({getItem() { throw new Error('막힘'); }, setItem() { throw new Error('막힘'); }, removeItem() { throw new Error('막힘'); }});
  blocked.add(place('집'));
  assert.equal(blocked.list().length, 1);
});

test('길찾기: 치기만 하면 안 남고 고르면 남는다 · 이력 줄을 고르면 검색에서 고른 것과 같은 작은 시트 · reset 이면 지운다', () => {
  const views = [], history = createPlaceHistory(memory());
  globalThis.fetch = () => new Promise(() => {});
  const journey = initJourney({
    openSheetView: draw => { draw({}); }, closeSheet() {}, map: {getCenter: () => ({lat: 37.5, lng: 127}), getZoom: () => 15, flyTo() {}, on() {}},
    colors: {}, myLocation: () => null, button: {addEventListener() {}}, drawJourney: (_body, view, actions) => { views.push({view, actions}); }, clearJourney() {},
    stations: [], showStation() {}, setPlaceMarker() {}, history,
  });
  journey.open();
  views.at(-1).actions.typed('성수');
  assert.equal(history.list().length, 0);
  views.at(-1).actions.place(place('성수 카페'));
  assert.equal(history.list()[0].name, '성수 카페');
  journey.back(); views.at(-1).actions.typed('');
  assert.equal(views.at(-1).view.search.history[0].name, '성수 카페');
  views.at(-1).actions.place(views.at(-1).view.search.history[0]);
  assert.equal(views.at(-1).view.stage, 'picked');
  assert.equal(views.at(-1).view.picked.name, '성수 카페');
  journey.reset();
  assert.equal(history.list().length, 0);
});

const names = history => history.list().map(hit => hit.name);
test('주인: 닫아 둔 사이 로그인이 끝났거나 다른 회원이면 지우고, 확인 전에는 보이지 않는다', () => {
  for (const next of [null, 8]) {
    const store = memory(), before = createPlaceHistory(store);
    before.setMember(7); before.add(place('집'));
    const later = createPlaceHistory(store);
    assert.deepEqual(names(later), []);
    later.setMember(next);
    assert.deepEqual([names(later), store.box.has(PLACE_HISTORY_KEY)], [[], false]);
  }
});

test('주인: 같은 회원이면 그대로 · 로그인 전에 고른 것은 이어받는다', () => {
  const store = memory(), guest = createPlaceHistory(store);
  guest.setMember(null); guest.add(place('집'));
  assert.deepEqual(names(guest), ['집']);
  guest.setMember(7);
  assert.equal(JSON.parse(store.box.get(PLACE_HISTORY_KEY)).owner, 7);
  const later = createPlaceHistory(store); later.setMember(7);
  assert.deepEqual(names(later), ['집']);
});

test('다른 탭에서 로그아웃해 지운 장소는 다시 읽으면 사라지고, 새로 골라도 되살아나지 않는다', () => {
  const store = memory(), here = createPlaceHistory(store), other = createPlaceHistory(store);
  for (const tab of [here, other]) tab.setMember(7);
  here.add(place('집'));
  other.clear();
  here.add(place('회사', 2));
  assert.deepEqual(names(here), ['회사']);
  other.clear(); here.reload();
  assert.deepEqual(names(here), []);
});

test('검색 막대에서 고르면 지도가 그곳으로 간다: 역은 역 시트를 열고 그 위로 · 장소는 작은 시트 위로', () => {
  const views = [], flights = [], opened = [], find = {addEventListener(_type, press) { this.press = press; }};
  globalThis.fetch = () => new Promise(() => {});
  initJourney({
    openSheetView: draw => { draw({}); }, closeSheet() {}, map: {getCenter: () => ({lat: 37.55, lng: 126.97}), getZoom: () => 15, getContainer: () => ({clientHeight: 1000}), flyTo(to) { flights.push(to); }, on() {}},
    colors: {}, myLocation: () => null, button: {addEventListener() {}}, findButton: find, drawJourney: (_body, view, actions) => { views.push({view, actions}); }, clearJourney() {},
    stations: [{id: 7, name: '강남', lat: 37.4979, lon: 127.0276, lines: []}], showStation: station => { opened.push(station.name); }, setPlaceMarker() {}, history: createPlaceHistory(memory()),
  });
  find.press();
  views.at(-1).actions.place(place('강남', 0, {lat: 37.4979, lng: 127.0276, stationId: 7}));
  assert.deepEqual(opened, ['강남']);
  assert.equal(flights.length, 1, '역을 골라도 옮긴다');
  assert.deepEqual([flights[0].center, flights[0].zoom, flights[0].padding.bottom], [[127.0276, 37.4979], 16, 620]);
  find.press();
  views.at(-1).actions.place(place('코엑스', 0, {lat: 37.5118, lng: 127.0592}));
  assert.deepEqual(opened, ['강남']);
  assert.deepEqual([flights[1].center, flights[1].padding.bottom], [[127.0592, 37.5118], 200]);
});
