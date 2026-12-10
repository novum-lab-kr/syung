// 지도 길게 누름 · 「지도에서 고르기」(web/ui/map_press.mts): 막는 자리 · 앱 지도 모드 · 확인 막대 · 주소 받기 · 내려앉기
import test from 'node:test';
import assert from 'node:assert/strict';
import {createMapPick, createMapPress, createPinFollow, placeFromReverse, reversePlace, PICKED_NAME} from '../web/ui/map_press.mts';

const here = {lng: 127.02763, lat: 37.49812};
function setup({busy = false, hit = false, app = null} = {}) {
  const chosen = [];
  const press = createMapPress({blockers: {busy: () => busy, hitAt: () => hit}, app, choose: at => chosen.push(at)});
  return {press, chosen};
}

test('빈 자리: 그 자리로 「고른 장소」 시트', () => {
  const {press, chosen} = setup();
  assert.equal(press.press({x: 100, y: 200}, here), true);
  assert.deepEqual(chosen, [here]);
});

test('역 · 열차 · 행사 · 버스 위나 타는 중 · 고르는 중이면 아무것도 안 한다', () => {
  for (const options of [{hit: true}, {busy: true}]) {
    const {press, chosen} = setup(options);
    assert.equal(press.press({x: 1, y: 1}, here), false);
    assert.deepEqual(chosen, []);
  }
});

test('앱 지도 모드: 웹 시트 없이 mapLongPress 만', () => {
  const sent = [];
  const {press, chosen} = setup({app: {mapLongPress: (lat, lng) => sent.push([lat, lng])}});
  assert.equal(press.press({x: 1, y: 1}, here), true);
  assert.deepEqual(sent, [[here.lat, here.lng]]);
  assert.deepEqual(chosen, []);
});

function pickSetup() {
  const log = [];
  let bar = null;
  const pick = createMapPick({
    center: () => here,
    pin: on => log.push(['pin', on]),
    tuck: on => log.push(['tuck', on]),
    draw: view => { bar = view; log.push(['bar', view ? view.waiting : null]); },
  });
  return {pick, log, bar: () => bar};
}

test('지도에서 고르기: 시트 내리고 가운데 핀 → 「이 자리로」는 끝날 때까지 잠그고 한 번만 → 다 치운다', async () => {
  const {pick, log, bar} = pickSetup();
  let release, calls = 0;
  pick.start(at => { calls++; assert.deepEqual(at, here); return new Promise(resolve => { release = resolve; }); });
  assert.equal(pick.active, true);
  assert.deepEqual(log, [['tuck', true], ['pin', true], ['bar', false]]);
  const done = bar().ok();
  bar().ok();   // 기다리는 사이 다시 눌러도
  assert.equal(calls, 1);
  assert.deepEqual(log.at(-1), ['bar', true]);
  release(); await done;
  assert.equal(pick.active, false);
  assert.deepEqual(log.slice(-3), [['bar', null], ['pin', false], ['tuck', false]]);
});

test('지도에서 고르기: 취소는 고르지 않고 치운다 · 두 번 시작해도 하나', () => {
  const {pick, log} = pickSetup();
  let calls = 0;
  pick.start(async () => { calls++; });
  pick.start(async () => { calls++; });
  assert.equal(log.filter(([name]) => name === 'tuck').length, 1);
  pick.cancel();
  assert.equal(pick.active, false);
  assert.equal(calls, 0);
  assert.deepEqual(log.slice(-3), [['bar', null], ['pin', false], ['tuck', false]]);
});

test('주소: 있으면 kind address · 없거나(null) 이상하면 「지도에서 고른 곳」', () => {
  assert.deepEqual(placeFromReverse({address: ' 서울 중구 세종대로 110 ', kind: 'road'}, 1, 2), {name: '서울 중구 세종대로 110', lat: 1, lng: 2, kind: 'address'});
  for (const body of [{address: null, kind: null}, null, {address: ''}, {address: 3}]) assert.deepEqual(placeFromReverse(body, 1, 2), {name: PICKED_NAME, lat: 1, lng: 2});
});

test('주소 받기: 주소 · 소수 5자리 · 실패와 늦음은 내려앉는다', async () => {
  const asked = [];
  const ok = await reversePlace(37.498123, 127.027634, {fetcher: async url => { asked.push(url); return new Response(JSON.stringify({address: '서울 강남구 강남대로 396', kind: 'road'})) }});
  assert.equal(asked[0], './api/place/reverse?lat=37.49812&lng=127.02763');
  assert.equal(ok.name, '서울 강남구 강남대로 396');
  const failed = await reversePlace(1, 2, {fetcher: async () => new Response('{"error":{"code":"unavailable","message":"x"}}', {status: 503})});
  assert.equal(failed.name, PICKED_NAME);
  const thrown = await reversePlace(1, 2, {fetcher: async () => { throw new TypeError('network') }});
  assert.equal(thrown.name, PICKED_NAME);
  const slow = await reversePlace(1, 2, {waitMs: 10, fetcher: (url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('abort'))))});
  assert.equal(slow.name, PICKED_NAME);
});

// 지도를 끄는 흉내: 화면 점 = (경도 - 왼쪽) · (위도 - 위쪽)을 그대로 쓰는 납작한 지도. offset 을 바꾸면 지도가 밑에서 움직인다
function flatMap() {
  const view = {left: 0, top: 0};
  return {view, project: at => ({x: at.lng - view.left, y: at.lat - view.top}), unproject: point => ({lng: point.x + view.left, lat: point.y + view.top})};
}

test('핀 따라가기: 손으로 움직이면 핀은 화면 그 자리 · 멈추면 핀 아래 새 자리로 한 번', () => {
  const flat = flatMap(), marks = [], settled = [], holds = [];
  let shown = {lat: 37.5, lng: 127};
  const follow = createPinFollow({shown: () => shown, project: flat.project, unproject: flat.unproject, mark: at => marks.push(at), settle: at => settled.push(at), hold: on => holds.push(on)});
  follow.start(true);
  flat.view.left = 0.01; follow.move();
  flat.view.top = 0.02; follow.move();
  assert.deepEqual(marks.at(-1), {lng: 127.01, lat: 37.52}, '화면 같은 자리의 새 좌표로 마커만');
  assert.equal(settled.length, 0, '움직이는 동안은 주소를 묻지 않는다');
  follow.end();
  assert.deepEqual(settled, [{lng: 127.01, lat: 37.52}]);
  follow.move(); follow.end();
  assert.equal(settled.length, 1, '끝난 뒤의 움직임은 따라가지 않는다');
  assert.deepEqual(holds, [true, false], '움직이는 동안만 넣기를 미룬다');
});

test('핀 따라가기: 코드 이동 · 고른 자리 없음이면 안 한다 · 움직이는 중 시트가 바뀌면 그만', () => {
  const flat = flatMap(), marks = [], settled = [], holds = [];
  let shown = {lat: 37.5, lng: 127};
  const follow = createPinFollow({shown: () => shown, project: flat.project, unproject: flat.unproject, mark: at => marks.push(at), settle: at => settled.push(at), hold: on => holds.push(on)});
  follow.start(false); flat.view.left = 0.01; follow.move(); follow.end();
  assert.equal(marks.length + settled.length, 0, '손이 아닌 움직임(시트 여백 · 경로 맞추기)은 핀이 지도와 같이 간다');
  shown = null;
  follow.start(true); follow.move(); follow.end();
  assert.equal(marks.length + settled.length, 0, '고른 자리가 없으면 아무것도 안 한다');
  shown = {lat: 37.5, lng: 127};
  follow.start(true); flat.view.left = 0.02; follow.move();
  shown = null; follow.move(); follow.end();
  assert.equal(settled.length, 0, '움직이는 중에 시트가 다른 것을 보이면 주소를 묻지 않는다');
  assert.deepEqual(holds, [true, false], '미루기는 풀린다');
});
