// 위치 공유 보내기(웹 타고 가기): 상태 · 서버 요청(ui/ride_share_send.mts) · 셈(lib/ride-share-send.mts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRideShareSend } from '../web/ui/ride_share_send.mts';
import { mergeHits, sharedFromName } from '../web/lib/place-search.mts';
import { readShareSaved, readShareMine, shareBody, shareErrorText, shareRoute, SHARE_SAVE_KEY } from '../web/lib/ride-share-send.mts';

const URL = 'https://map.syung.novum-lab.com/s/abcdefghijklmnopqrstuv';
const later = () => Math.floor(Date.now() / 1000) + 3600;
const RIDE = { plan: { arrives: '18:40', legs: [{ type: 'walk', seconds: 60 }, { type: 'ride', line: '2호선', stations: [1, 2] }] }, toName: '강남' };

function fakeStore() {
  const rows = new Map();
  return { rows, getItem: key => rows.get(key) ?? null, setItem: (key, value) => { rows.set(key, value); }, removeItem: key => { rows.delete(key); } };
}
// replies: 메서드마다 답(차례대로 · 마지막은 되풀이)
function fakeFetch(replies) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined, headers: init.headers });
    const list = replies[init.method] ?? [{ status: 500, body: null }];
    const reply = list.length > 1 ? list.shift() : list[0];
    return { status: reply.status, json: async () => reply.body };
  };
  return { fetch, calls };
}
const settle = () => new Promise(done => setTimeout(done, 0));

test('셈 — 본문은 PUT /api/ride/activity 와 같은 모양', () => {
  assert.deepEqual(shareBody(RIDE, { leg: 1, step: 'ride', trainNo: '2호선:2234' }),
    { to: '강남', from: null, plan: { arrives: '18:40', legs: RIDE.plan.legs }, leg: 1, step: 'ride', trainNo: '2호선:2234' });
  assert.equal(shareBody({ ...RIDE, fromName: '스타벅스 역삼점' }, { leg: 0, step: 'walk', trainNo: null }).from, '스타벅스 역삼점');
  assert.equal(readShareSaved(JSON.stringify({ url: URL, expiresAt: later() }), Date.now() / 1000)?.url, URL);
  assert.equal(readShareSaved(JSON.stringify({ url: URL, expiresAt: 10 }), Date.now() / 1000), null, '끝난 것');
  assert.equal(readShareSaved(JSON.stringify({ url: 'javascript:alert(1)', expiresAt: later() }), 0), null, '모양이 다른 주소');
  assert.deepEqual(readShareMine({ enabled: true, share: null }), { enabled: true, expiresAt: null });
  assert.equal(readShareMine({}), null);
  assert.match(shareErrorText(429, 'limit'), /잠시 뒤/);
  assert.match(shareErrorText(0, null), /연결/);
});

test('승차표 출발 → 도착 — 검색한 장소 이름 → 첫 탄 곳 → 「출발」 · 타고 가기를 끝내면 지운다', async () => {
  assert.deepEqual(shareRoute({ ...RIDE, fromName: '스타벅스 역삼점' }), { from: '스타벅스 역삼점', to: '강남' });
  const legs = [{ type: 'walk', seconds: 60 }, { type: 'bus', from: '역삼역.포스코타워역삼', route: '146' }, { type: 'ride', from: '선릉' }];
  assert.deepEqual(shareRoute({ plan: { arrives: '18:40', legs }, toName: '잠실' }), { from: '역삼역.포스코타워역삼', to: '잠실' });
  assert.deepEqual(shareRoute({ plan: { arrives: '18:40', legs: [null, { type: 'ride', from: 3 }] }, toName: '' }), { from: '출발', to: '도착' }, '모양이 다른 기록');
  const { fetch } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  sender.ride({ ...RIDE, plan: { ...RIDE.plan, legs: [{ type: 'ride', from: '선릉' }] } });
  assert.deepEqual(sender.state.route, { from: '선릉', to: '강남' });
  sender.ended(false);
  assert.equal(sender.state.route, null);
});

test('출발 이름 — 카카오 키워드 장소(kind place)로 고른 출발만 싣는다', () => {
  const hits = mergeHits([], [{ name: '스타벅스 역삼점', lat: 37.5, lng: 127.03, kind: 'place' }, { name: '서울 강남구 테헤란로 1', lat: 37.4, lng: 127.02, kind: 'address' }, { name: '옛 답', lat: 37.3, lng: 127.01, kind: 'bogus' }]);
  assert.deepEqual(hits.map(hit => hit.kind), ['place', 'address', undefined], '모르는 kind 는 버린다');
  assert.equal(sharedFromName('스타벅스 역삼점', hits[0]), '스타벅스 역삼점');
  assert.equal(sharedFromName('서울 강남구 테헤란로 1', hits[1]), null, '주소');
  assert.equal(sharedFromName('내 위치', null), null, '내 위치(출발 칸 비어 있음)');
  assert.equal(sharedFromName('강남역', { lat: 1, lng: 2 }), null, '역 · 지도 찍기 · 저장 장소(kind 없음)');
  assert.equal(sharedFromName(' 가 '.repeat(40), { kind: 'place' }), null, '100자 넘으면 싣지 않는다(서버 400)');
});

test('기능이 꺼졌으면 단추가 없다', async () => {
  const { fetch } = fakeFetch({ GET: [{ status: 200, body: { enabled: false, share: null } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(sender.state.shown, false);
});

test('첫 GET 을 못 받으면 다음 이어 가기 기록 때 다시 묻는다', async () => {
  const { fetch, calls } = fakeFetch({ GET: [{ status: 503, body: null }, { status: 200, body: { enabled: true, share: null } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(sender.state.shown, false, '답을 못 받았으니 아직 없다');
  sender.ride(RIDE);
  await settle();
  assert.equal(sender.state.shown, true);
  sender.ride(RIDE);
  await settle();
  assert.equal(calls.filter(call => call.method === 'GET').length, 2, '받은 뒤에는 다시 묻지 않는다');
});

test('묻고 → 만들고 → 자리가 바뀌면 PUT · 같은 자리는 다시 안 보낸다', async () => {
  const expiresAt = later();
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const store = fakeStore();
  const sender = createRideShareSend({ fetch, store, askLogin: () => {} });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(sender.state.shown, true);
  sender.press();
  assert.equal(sender.state.stage, 'ask');
  assert.equal(sender.state.open, true);
  await sender.start();
  assert.equal(sender.state.stage, 'on');
  assert.equal(sender.state.url, URL);
  assert.equal(JSON.parse(store.rows.get(SHARE_SAVE_KEY)).url, URL, '링크를 기기에 들고 있는다');
  const post = calls.find(call => call.method === 'POST');
  assert.equal(post.headers['X-Requested-With'], 'syung');
  assert.equal(post.body.to, '강남');
  assert.equal(post.body.from, null);
  sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(calls.filter(call => call.method === 'PUT').length, 0, '같은 자리');
  sender.leg({ leg: 1, step: 'wait', trainNo: null });
  await settle();
  assert.deepEqual(calls.filter(call => call.method === 'PUT').map(call => call.body.step), ['wait']);
  sender.ride({ ...RIDE, plan: { ...RIDE.plan, legs: [...RIDE.plan.legs] } });   // 다시 찾은 길
  await settle();
  assert.equal(calls.filter(call => call.method === 'PUT').length, 2);
  sender.close();
  assert.equal(sender.state.stage, 'on', '창을 닫아도 공유는 이어진다');
  sender.ended(true);   // 만료 타이머 정리
});

test('로그인 안 했으면 로그인 팝업', async () => {
  const asked = [];
  const { fetch } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 401, body: { error: { code: 'login', message: '' } } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: message => asked.push(message) });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  sender.press(); await sender.start();
  assert.equal(asked.length, 1);
  assert.equal(sender.state.stage, 'off');
  assert.equal(sender.state.open, false);
});

test('서버가 끝냈으면(PUT 404) 조용히 꺼짐 · 끝내기는 DELETE · 도착은 지우지 않는다', async () => {
  const expiresAt = later();
  const make = (put) => {
    const fake = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { url: URL, expiresAt } }], PUT: [put], DELETE: [{ status: 204, body: null }] });
    return { ...fake, sender: createRideShareSend({ fetch: fake.fetch, store: fakeStore(), askLogin: () => {} }) };
  };
  const ended = make({ status: 404, body: { error: { code: 'not_found' } } });
  ended.sender.ride(RIDE); ended.sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle(); ended.sender.press(); await ended.sender.start();
  ended.sender.leg({ leg: 1, step: 'wait', trainNo: null });
  await settle();
  assert.equal(ended.sender.state.stage, 'off');

  const stop = make({ status: 200, body: {} });
  stop.sender.ride(RIDE); stop.sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle(); stop.sender.press(); await stop.sender.start();
  stop.sender.ended(false);
  await settle();   // DELETE 는 앞선 끄기 뒤에 차례로 나간다
  assert.equal(stop.calls.filter(call => call.method === 'DELETE').length, 1);
  assert.equal(stop.sender.state.shown, false);

  const arrived = make({ status: 200, body: {} });
  arrived.sender.ride(RIDE); arrived.sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle(); arrived.sender.press(); await arrived.sender.start();
  arrived.sender.ended(true);
  assert.equal(arrived.calls.filter(call => call.method === 'DELETE').length, 0, '받는 쪽이 「도착했어요」를 본다');
});

test('다시 띄우면 남은 공유를 이어 간다(같은 타고 가기 — 기기에 든 링크와 만료 · 시작 시각이 같을 때만)', async () => {
  const expiresAt = later(), store = fakeStore(), startedMs = 1_700_000_000_000;
  store.setItem(SHARE_SAVE_KEY, JSON.stringify({ url: URL, expiresAt, startedMs }));
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: { createdAt: 1, expiresAt } } }], PUT: [{ status: 200, body: {} }] });
  const sender = createRideShareSend({ fetch, store, askLogin: () => {} });
  sender.ride({ ...RIDE, startedMs }); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(sender.state.stage, 'on');
  assert.equal(sender.state.url, URL);
  assert.equal(calls.filter(call => call.method === 'DELETE').length, 0);
  sender.ride({ ...RIDE, startedMs });   // 같은 타고 가기의 다음 기록 — 끄지 않는다
  await settle();
  assert.equal(sender.state.stage, 'on');
  sender.ended(true);
});

test('링크 보내기: 공유 창 → 안 되면 복사 · 사용자가 닫으면 그대로', async () => {
  const expiresAt = later(), copied = [];
  const { fetch } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { url: URL, expiresAt } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {},
    share: async () => { throw new DOMException('no', 'NotAllowedError'); }, copy: async text => { copied.push(text); } });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle(); sender.press(); await sender.start();
  await sender.send();
  assert.deepEqual(copied, [URL]);
  assert.equal(sender.state.note, '링크를 복사했어요');
  sender.ended(true);
});

test('새 타고 가기(시작 시각이 다름) · 기기 기록 없음이면 남은 공유를 이어 가지 않고 끈다(DELETE · 꺼짐에서 시작)', async t => {
  const expiresAt = later(), STARTED = 1_700_000_000_000;
  for (const [what, saved, ride] of [
    ['다른 타고 가기', { url: URL, expiresAt, startedMs: STARTED }, { ...RIDE, startedMs: STARTED + 60_000 }],
    ['기기 기록 없음', null, { ...RIDE, startedMs: STARTED }],
    ['시작 시각 없는 옛 기록', { url: URL, expiresAt }, { ...RIDE, startedMs: STARTED }],
  ]) {
    const store = fakeStore();
    if (saved) store.setItem(SHARE_SAVE_KEY, JSON.stringify(saved));
    const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: { createdAt: 1, expiresAt } } }], DELETE: [{ status: 204, body: null }], POST: [{ status: 201, body: { url: URL, expiresAt } }] });
    const sender = createRideShareSend({ fetch, store, askLogin: () => {} });
    t.after(() => sender.ended(true));   // 실패해도 만료 타이머를 지운다(안 그러면 시험이 1시간 안 끝난다)
    sender.ride(ride); sender.leg({ leg: 1, step: 'wait', trainNo: null });
    await settle();
    assert.equal(sender.state.stage, 'off', what);
    assert.equal(sender.state.shown, true, `${what} — 단추는 있다`);
    assert.deepEqual(calls.map(call => call.method), ['GET', 'DELETE'], `${what} — 새 길을 PUT 하지 않는다`);
    assert.equal(store.rows.has(SHARE_SAVE_KEY), false, what);
    sender.press(); await sender.start();   // 다시 누르면 새로 POST
    assert.equal(sender.state.stage, 'on', what);
    assert.equal(JSON.parse(store.rows.get(SHARE_SAVE_KEY)).startedMs, ride.startedMs, `${what} — 링크 기록에 시작 시각`);
  }
});

test('같은 탭에서 새 타고 가기로 바뀌면 옛 공유를 끈다', async t => {
  const expiresAt = later(), STARTED = 1_700_000_000_000;
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { url: URL, expiresAt } }], PUT: [{ status: 200, body: {} }], DELETE: [{ status: 204, body: null }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  t.after(() => sender.ended(true));
  sender.ride({ ...RIDE, startedMs: STARTED }); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle(); sender.press(); await sender.start();
  assert.equal(sender.state.stage, 'on');
  sender.ride({ ...RIDE, startedMs: STARTED + 60_000, plan: { ...RIDE.plan, legs: [...RIDE.plan.legs] } });
  await settle();
  assert.equal(sender.state.stage, 'off');
  assert.deepEqual(calls.map(call => call.method), ['GET', 'POST', 'DELETE']);
});

// 답을 손으로 늦게 돌려주는 fetch — gate(메서드) 로 그 메서드의 다음 답을 붙들고, 돌려준 함수로 푼다
function gatedFetch(replies) {
  const calls = [], held = {};
  const fetch = async (url, init) => {
    calls.push({ method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
    const reply = replies[init.method] ?? { status: 500, body: null };
    if (held[init.method]) { const wait = held[init.method]; delete held[init.method]; await wait; }
    return { status: reply.status, json: async () => reply.body };
  };
  const gate = method => { let open; held[method] = new Promise(done => { open = done; }); return () => open(); };
  return { fetch, calls, gate };
}

test('옛 공유 끄기(DELETE)가 늦으면 새 공유 POST 는 그 답을 기다린 뒤 보낸다', async t => {
  const expiresAt = later(), STARTED = 1_700_000_000_000, store = fakeStore();
  store.setItem(SHARE_SAVE_KEY, JSON.stringify({ url: URL, expiresAt, startedMs: STARTED }));
  const { fetch, calls, gate } = gatedFetch({ GET: { status: 200, body: { enabled: true, share: { createdAt: 1, expiresAt } } }, DELETE: { status: 204, body: null }, POST: { status: 201, body: { url: URL, expiresAt } } });
  const sender = createRideShareSend({ fetch, store, askLogin: () => {} });
  t.after(() => sender.ended(true));
  const release = gate('DELETE');
  sender.ride({ ...RIDE, startedMs: STARTED + 60_000 }); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.deepEqual(calls.map(call => call.method), ['GET', 'DELETE']);
  sender.press();
  const started = sender.start();
  await settle();
  assert.deepEqual(calls.map(call => call.method), ['GET', 'DELETE'], 'DELETE 답 전에는 POST 를 보내지 않는다');
  assert.equal(sender.state.stage, 'making');
  release(); await started;
  assert.deepEqual(calls.map(call => call.method), ['GET', 'DELETE', 'POST']);
  assert.equal(sender.state.stage, 'on');
});

test('같은 탭 전환의 DELETE 도 다음 POST 보다 먼저 끝난다', async t => {
  const expiresAt = later(), STARTED = 1_700_000_000_000;
  const { fetch, calls, gate } = gatedFetch({ GET: { status: 200, body: { enabled: true, share: null } }, DELETE: { status: 204, body: null }, POST: { status: 201, body: { url: URL, expiresAt } }, PUT: { status: 200, body: {} } });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  t.after(() => sender.ended(true));
  sender.ride({ ...RIDE, startedMs: STARTED }); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle(); sender.press(); await sender.start();
  const release = gate('DELETE');
  sender.ride({ ...RIDE, startedMs: STARTED + 60_000 });
  sender.press();
  const started = sender.start();
  await settle();
  assert.equal(calls.filter(call => call.method === 'POST').length, 1, '옛 공유 DELETE 답 전에는 새 POST 가 없다');
  release(); await started;
  assert.deepEqual(calls.map(call => call.method), ['GET', 'POST', 'DELETE', 'POST']);
  assert.equal(sender.state.stage, 'on');
});

test('공유를 만드는 중에 새 타고 가기로 바뀌면 만든 공유를 끄고 꺼짐 그대로 · 새 길을 PUT 하지 않는다', async t => {
  const expiresAt = later(), STARTED = 1_700_000_000_000, store = fakeStore();
  const { fetch, calls, gate } = gatedFetch({ GET: { status: 200, body: { enabled: true, share: null } }, DELETE: { status: 204, body: null }, POST: { status: 201, body: { url: URL, expiresAt } }, PUT: { status: 200, body: {} } });
  const sender = createRideShareSend({ fetch, store, askLogin: () => {} });
  t.after(() => sender.ended(true));
  sender.ride({ ...RIDE, startedMs: STARTED }); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  const release = gate('POST');
  sender.press();
  const started = sender.start();
  await settle();
  sender.ride({ ...RIDE, startedMs: STARTED + 60_000 });
  release(); await started; await settle();
  assert.equal(sender.state.stage, 'off');
  assert.equal(store.rows.has(SHARE_SAVE_KEY), false, '새 타고 가기의 기록으로 저장하지 않는다');
  sender.leg({ leg: 1, step: 'wait', trainNo: null });
  await settle();
  assert.deepEqual(calls.map(call => call.method), ['GET', 'POST', 'DELETE']);
});

test('공유 POST A 답이 늦는 동안 끝내고 새 타고 가기에서 공유 B 를 켜면, A 의 정리 DELETE 가 B 보다 먼저 끝나 B 는 켜진 채로', async t => {
  const expiresAt = later(), STARTED = 1_700_000_000_000, store = fakeStore();
  const { fetch, calls, gate } = gatedFetch({ GET: { status: 200, body: { enabled: true, share: null } }, DELETE: { status: 204, body: null }, POST: { status: 201, body: { url: URL, expiresAt } }, PUT: { status: 200, body: {} } });
  const sender = createRideShareSend({ fetch, store, askLogin: () => {} });
  t.after(() => sender.ended(true));
  sender.ride({ ...RIDE, startedMs: STARTED }); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  const releaseA = gate('POST');
  sender.press();
  const startedA = sender.start();
  await settle();
  sender.ended(false);   // A 를 기다리는 동안 타고 가기를 끝냄
  sender.ride({ ...RIDE, startedMs: STARTED + 60_000 }); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  sender.press();
  assert.equal(sender.state.stage, 'ask');
  const startedB = sender.start();
  await settle();
  assert.deepEqual(calls.map(call => call.method), ['GET', 'POST'], 'B 의 POST 는 A 의 답 · 정리 전에 나가지 않는다');
  assert.equal(sender.state.stage, 'making', 'B 는 만드는 중');
  releaseA(); await startedA;
  assert.equal(sender.state.stage === 'off', false, 'A 가 늦게 끝나도 B 의 만드는 중을 꺼짐으로 되돌리지 않는다');
  await startedB; await settle();
  assert.deepEqual(calls.map(call => call.method), ['GET', 'POST', 'DELETE', 'POST'], 'A 의 정리 DELETE → B 의 POST 차례');
  assert.equal(sender.state.stage, 'on');
  assert.equal(JSON.parse(store.rows.get(SHARE_SAVE_KEY)).startedMs, STARTED + 60_000);
});
