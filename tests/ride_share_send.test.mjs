// 위치 공유 보내기(웹 타고 가기): 상태 · 서버 요청(ui/ride_share_send.mts) · 셈(lib/ride-share-send.mts)
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRideShareSend } from '../web/ui/ride_share_send.mts';
import { mergeHits, sharedFromName } from '../web/lib/place-search.mts';
import { readShareSaved, readShareMine, shareBody, shareBusStops, shareErrorText, shareRoute, SHARE_SAVE_KEY, withBusStops } from '../web/lib/ride-share-send.mts';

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
    { to: '강남', from: null, plan: { arrives: '18:40', legs: RIDE.plan.legs }, leg: 1, step: 'ride', trainNo: '2호선:2234', alightAt: null, hold: true });
  // 내릴 역 시각: 폰이 붙든 동안만 수 · 붙들기를 풀거나 도착이면 null · 칸은 늘 있다(2026-12-17 계약)
  const timed = { leg: 1, step: 'ride', trainNo: '2호선:2234', alightAt: 1_800_000_000 };
  assert.deepEqual([shareBody(RIDE, timed), shareBody(RIDE, timed, false), shareBody(RIDE, timed, false, true)].map(body => body.alightAt), [1_800_000_000, null, null]);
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

// 버스 구간 정류장 이름(2026-12-13 syung-be 계약 — 2~300개 · 하나하나 빈 글 아님 · 100자 이하, 틀리면 서버가 요청 전체를 400)
test('셈 — 버스 구간에 정류장 이름(stations)을 싣고, 서버가 받는 모양이 아니면 안 싣는다', () => {
  const STOPS = ['묵동구길', '묵동시장', '먹골역5번출구'];
  const bus = { type: 'bus', route: '1224', color: '#5bb025', from: '묵동구길', to: '먹골역5번출구', path: [[127, 37]] };
  const legs = [{ type: 'walk', seconds: 60 }, bus, { type: 'ride', line: '7호선', stations: [1, 2] }];
  const filled = withBusStops(legs, leg => leg.type === 'bus' ? STOPS : null);
  assert.deepEqual(filled[1], { ...bus, stations: STOPS });
  assert.equal(filled[0], legs[0]);
  assert.equal(filled[2], legs[2], '지하철 · 걷기는 그대로');
  assert.equal(withBusStops(legs, () => null), legs, '모르면 같은 배열(옛 모양)');
  assert.equal(withBusStops([{ ...bus, stations: ['가', '나'] }], () => STOPS)[0].stations[0], '가', '이미 실린 것은 그대로');
  // 이미 든 stations 도 검사 — 빈 배열 · 틀린 목록이면 정류장 층 이름으로 바꾸고, 그것도 없으면 칸을 뺀다(빈 배열이 실려 서버 400 — 2026-12-13 리뷰)
  const kept = [{ ...bus, stations: ['가', '나'] }];
  assert.equal(withBusStops(kept, () => STOPS), kept, '맞는 목록이 든 길은 같은 배열');
  assert.deepEqual(withBusStops([{ ...bus, stations: [] }], () => STOPS)[0].stations, STOPS, '빈 배열 → 정류장 층 이름');
  assert.deepEqual(withBusStops([{ ...bus, stations: [' 가 ', '나'] }], () => null)[0].stations, ['가', '나'], '앞뒤 빈칸만 뗀다');
  const dropped = withBusStops([{ ...bus, stations: [] }], () => null)[0];
  assert.equal('stations' in dropped, false, '둘 다 안 맞으면 칸 없이');
  assert.deepEqual(dropped, bus);
  assert.deepEqual(shareBusStops([' 묵동구길 ', '먹골']), ['묵동구길', '먹골'], '앞뒤 빈칸은 뗀다');
  assert.equal(shareBusStops(['묵동구길']), null, '하나뿐');
  assert.equal(shareBusStops(['묵동구길', ' ']), null, '빈 이름');
  assert.equal(shareBusStops(['묵동구길', 'x'.repeat(101)]), null, '100자 넘음');
  assert.equal(shareBusStops(Array.from({ length: 301 }, (_, at) => `정류장${at}`)), null, '300개 넘음');
  assert.equal(shareBusStops(Array.from({ length: 300 }, (_, at) => `정류장${at}`))?.length, 300);
});
test('버스 정류장 이름 — POST · PUT 본문의 버스 구간에 싣고, 같은 길이면 PUT 을 다시 보내지 않는다 · 버스 자료가 늦게 오면 그때 한 번', async () => {
  const expiresAt = later();
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  let known = null;
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {}, busStops: leg => leg.type === 'bus' ? known : null });
  const ride = { plan: { arrives: '11:20', legs: [{ type: 'walk', seconds: 60 }, { type: 'bus', route: '1224', from: '묵동구길', to: '먹골역5번출구' }] }, toName: '건대입구' };
  sender.ride(ride); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  sender.press(); await sender.start();
  assert.equal(calls.find(call => call.method === 'POST').body.plan.legs[1].stations, undefined, '버스 자료가 없으면 칸 없이');
  known = ['묵동구길', '먹골역5번출구'];
  sender.ride(ride);   // 같은 길 · 이제 이름을 안다
  await settle();
  const puts = () => calls.filter(call => call.method === 'PUT');
  assert.equal(puts().length, 1);
  assert.deepEqual(puts()[0].body.plan.legs[1].stations, known);
  sender.ride(ride); sender.ride(ride);   // 같은 길 · 같은 이름
  await settle();
  assert.equal(puts().length, 1, '같은 길이면 다시 안 보낸다');
  sender.leg({ leg: 1, step: 'wait', trainNo: null });
  await settle();
  assert.deepEqual(puts()[1].body.plan.legs[1].stations, known);
  sender.ended(true);
});

// 리뷰 p2eh: 이어 가기 기록(ride)이 다음 단계까지 안 바뀌면 늦게 온 버스 자료가 그동안 빠진 채 나갔다 · 일부만 채워지면 나머지를 다시 안 채웠다
test('버스 정류장 이름 — ride() 를 다시 부르지 않아도 보내기 직전(start · sync)에 빠진 버스 구간을 다시 채운다 · 일부만 알면 나머지는 나중에', async () => {
  const expiresAt = later();
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const known = new Map();
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {}, busStops: leg => known.get(leg.route) ?? null });
  const legs = [{ type: 'walk', seconds: 60 }, { type: 'bus', route: '1224', from: '묵동구길', to: '먹골역' }, { type: 'walk', seconds: 60 }, { type: 'bus', route: '201', from: '먹골역', to: '건대입구' }];
  sender.ride({ plan: { arrives: '11:20', legs }, toName: '건대입구' });   // 이어 가기 기록은 이 한 번뿐
  sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  known.set('1224', ['묵동구길', '먹골역']);   // ride() 뒤 · 공유 누르기 전에 첫 버스 자료가 왔다
  sender.press(); await sender.start();
  const posted = calls.find(call => call.method === 'POST').body.plan.legs;
  assert.deepEqual(posted[1].stations, ['묵동구길', '먹골역'], 'POST 직전에 채운다');
  assert.equal(posted[3].stations, undefined, '모르는 버스는 칸 없이');
  known.set('201', ['먹골역', '건대입구']);   // 둘째 버스 자료가 늦게 왔다 — ride() 없이 자리만 바뀜
  sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  const puts = calls.filter(call => call.method === 'PUT');
  assert.equal(puts.length, 1, '자리는 같아도 길이 채워져 한 번 보낸다');
  assert.deepEqual(puts[0].body.plan.legs[1].stations, ['묵동구길', '먹골역']);
  assert.deepEqual(puts[0].body.plan.legs[3].stations, ['먹골역', '건대입구'], '일부만 채워졌던 길의 나머지');
  sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(calls.filter(call => call.method === 'PUT').length, 1, '다 채운 뒤 같은 자리면 다시 안 보낸다');
  sender.ended(true);
});

test('폰 따르기 — 공유 중이면 1분마다 같은 자리도 hold:true 로 다시 PUT · 끄면 멈춘다', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const expiresAt = later();
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  try {
    const puts = () => calls.filter(call => call.method === 'PUT');
    sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
    await settle();
    sender.press(); await sender.start();
    assert.equal(calls.find(call => call.method === 'POST').body.hold, true, '만들 때도 붙든다');
    mock.timers.tick(59_000); await settle();
    assert.equal(puts().length, 0, '1분 전에는 안 보낸다');
    mock.timers.tick(1_000); await settle();
    assert.deepEqual(puts().map(call => [call.body.leg, call.body.step, call.body.hold]), [[0, 'walk', true]], '서 있어도(같은 자리) 1분에 한 번');
    mock.timers.tick(60_000); await settle();
    assert.equal(puts().length, 2);
    sender.leg({ leg: 1, step: 'wait', trainNo: null });   // 자리가 바뀌면 바로(역시 hold)
    await settle();
    assert.deepEqual(puts().at(-1).body.step, 'wait');
    assert.equal(puts().at(-1).body.hold, true);
    sender.ended(false);
    mock.timers.tick(180_000); await settle();
    assert.equal(puts().length, 3, '끄면 더 안 보낸다');
  } finally { sender.ended(true); mock.timers.reset(); }   // 실패해도 만료 타이머가 남아 시험이 멈추지 않게
});

// 앱이 잠금 중 판정으로 붙들기를 푼다(holding(false)) — hold 없는 PUT 이 되풀이되면 서버가 PUT 마다 구간 시각을 다시 세서 못 넘긴다
async function sharingSender() {
  const expiresAt = later();
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  sender.press(); await sender.start();
  return { sender, puts: () => calls.filter(call => call.method === 'PUT') };
}

test('붙들기 풀기 — holding(false) 면 지금 자리를 hold:false 로 한 번만 PUT', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { sender, puts } = await sharingSender();
  try {
    sender.holding(false); await settle();
    assert.deepEqual(puts().map(call => [call.body.leg, call.body.step, call.body.hold]), [[0, 'walk', false]]);
    sender.holding(false); await settle();
    assert.equal(puts().length, 1, '같은 값을 다시 불러도 안 보낸다');
  } finally { sender.ended(true); mock.timers.reset(); }
});

test('붙들기 풀기 — 그 뒤로는 1분 알림도 · 자리 바뀜도 보내지 않는다', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { sender, puts } = await sharingSender();
  try {
    sender.holding(false); await settle();
    mock.timers.tick(180_000); await settle();
    assert.equal(puts().length, 1, '1분 알림 멈춤');
    sender.leg({ leg: 1, step: 'wait', trainNo: null }); await settle();
    sender.ride({ ...RIDE, plan: { ...RIDE.plan, legs: [...RIDE.plan.legs] } }); await settle();
    assert.equal(puts().length, 1, '자리 · 길이 바뀌어도 조용');
  } finally { sender.ended(true); mock.timers.reset(); }
});

test('붙들기 다시 — holding(true) 면 그 자리를 hold:true 로 바로 PUT · 1분 알림 다시', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { sender, puts } = await sharingSender();
  try {
    sender.holding(false); await settle();
    sender.leg({ leg: 1, step: 'wait', trainNo: null }); await settle();   // 푼 동안 바뀐 자리
    sender.holding(true); await settle();
    assert.deepEqual(puts().map(call => [call.body.leg, call.body.step, call.body.hold]), [[0, 'walk', false], [1, 'wait', true]]);
    mock.timers.tick(60_000); await settle();
    assert.deepEqual(puts().at(-1).body.hold, true);
    assert.equal(puts().length, 3, '1분 알림 다시');
    sender.holding(false); await settle();
    assert.equal(puts().at(-1).body.hold, false, '다시 풀면 또 한 번');
    assert.equal(puts().length, 4);
  } finally { sender.ended(true); mock.timers.reset(); }
});

// 도착(앱 — 도착 카드): 붙들기를 풀고 그 풀기 PUT 한 번에 arrived:true(서버 PUT arrived — 받는 화면이 바로 「도착」 · 2026-12-10 노원)
test('도착 — arrived() 면 지금 자리를 hold:false · arrived:true 로 한 번만 PUT · 다시 붙들지 않는다', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  const { sender, puts } = await sharingSender();
  try {
    sender.arrived(); await settle();
    assert.deepEqual(puts().map(call => [call.body.leg, call.body.step, call.body.hold, call.body.arrived]), [[0, 'walk', false, true]]);
    sender.leg(null); sender.arrived(); await settle();
    sender.holding(true); mock.timers.tick(180_000); await settle();
    assert.equal(puts().length, 1, '도착을 보낸 뒤엔 다시 붙들지도 · 알리지도 않는다');
    assert.equal(sender.state.stage, 'on', '도착이면 끄지 않는다(받는 쪽 「도착했어요」)');
  } finally { sender.ended(true); mock.timers.reset(); }
});

test('도착 — 이미 붙들기를 풀었어도(풀기 PUT 보냄) arrived:true 를 한 번 더 · 붙들기 PUT 에는 arrived 칸이 없다', async () => {
  const { sender, puts } = await sharingSender();
  try {
    sender.leg({ leg: 1, step: 'wait', trainNo: null }); await settle();
    assert.equal('arrived' in puts().at(-1).body, false, '평소 PUT 은 옛 모양 그대로');
    sender.holding(false); await settle();
    sender.arrived(); await settle();
    assert.deepEqual(puts().map(call => [call.body.hold, call.body.arrived]), [[true, undefined], [false, undefined], [false, true]]);
  } finally { sender.ended(true); }
});

test('도착 — 공유 중이 아니면 보내지 않는다 · 끝(ended) 뒤 새 공유는 다시 붙든다', async () => {
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null }); await settle();
  sender.arrived(); await settle();
  assert.equal(calls.filter(call => call.method === 'PUT').length, 0);
  sender.ended(true);
  const { sender: next, puts } = await sharingSender();
  try {
    next.arrived(); await settle();
    next.ended(true); next.holding(true);
    next.ride(RIDE); next.leg({ leg: 0, step: 'walk', trainNo: null }); await settle();
    next.press(); await next.start(); await settle();
    next.leg({ leg: 1, step: 'wait', trainNo: null }); await settle();
    assert.deepEqual(puts().at(-1).body.hold, true, '새 타고 가기는 붙든다');
    assert.equal('arrived' in puts().at(-1).body, false);
  } finally { next.ended(true); }
});

test('도착 — 풀기 PUT 을 보내는 중에 도착하면 끝난 뒤 arrived:true 를 한 번 더(그 사이 자리를 비워도)', async () => {
  const expiresAt = later();
  let open = null;
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const slow = async (url, init) => { if (init.method === 'PUT' && !open) await new Promise(done => { open = done; }); return fetch(url, init); };
  const sender = createRideShareSend({ fetch: slow, store: fakeStore(), askLogin: () => {} });
  try {
    sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
    await settle();
    sender.press(); await sender.start();
    sender.holding(false);   // 풀기 PUT 이 걸림
    sender.arrived(); sender.leg(null);
    open(); await settle(); await settle();
    assert.deepEqual(calls.filter(call => call.method === 'PUT').map(call => [call.body.step, call.body.hold, call.body.arrived]), [['walk', false, undefined], ['walk', false, true]]);
  } finally { sender.ended(true); }
});

// 리뷰 #321 1) 도착 PUT 이 잠깐 실패(503 · 끊김)하면 간격을 두고 다시 — 앱은 도착을 한 번만 알린다(arrivalSent)
test('도착 — 도착 PUT 이 503 이면 잠시 뒤 다시 보내 200 으로 확정 · 그 뒤로는 안 보낸다', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const expiresAt = later();
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 503, body: null }, { status: 200, body: { ok: true, expiresAt } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {} });
  const arrivedPuts = () => calls.filter(call => call.method === 'PUT' && call.body.arrived);
  const flush = async () => { for (let turn = 0; turn < 50; turn++) await Promise.resolve(); };   // settle 은 setTimeout 이라 가짜 타이머 아래선 안 끝난다
  try {
    sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null }); await flush();
    sender.press(); await sender.start();
    sender.arrived(); sender.leg(null); await flush(); await flush();
    assert.equal(arrivedPuts().length, 1);
    mock.timers.tick(5_000); await flush(); await flush();
    assert.equal(arrivedPuts().length, 2, '잠시 뒤 같은 본문으로 다시');
    assert.deepEqual(arrivedPuts().at(-1).body, arrivedPuts()[0].body);
    mock.timers.tick(600_000); await flush();
    assert.equal(arrivedPuts().length, 2, '200 뒤엔 더 안 보낸다');
  } finally { sender.ended(true); mock.timers.reset(); }
});

// 리뷰 #321 2) 앞선 PUT 의 답이 늦는 사이 도착 카드가 닫혀(ended(true)) 자리 · 길이 지워져도 도착은 보낸다
test('도착 — 앞선 PUT 답을 기다리는 사이 ended(true) 여도 arrived:true 를 보낸다(앞선 PUT 뒤에)', async () => {
  const expiresAt = later();
  let open = null;
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const slow = async (url, init) => { if (init.method === 'PUT' && !open) await new Promise(done => { open = done; }); return fetch(url, init); };
  const sender = createRideShareSend({ fetch: slow, store: fakeStore(), askLogin: () => {} });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null }); await settle();
  sender.press(); await sender.start();
  sender.leg({ leg: 1, step: 'walk', trainNo: null });   // hold PUT 이 걸림
  sender.arrived(); sender.leg(null); sender.ended(true);
  open(); await settle(); await settle(); await settle();
  assert.deepEqual(calls.filter(call => call.method === 'PUT').map(call => [call.body.leg, call.body.hold, call.body.arrived]), [[1, true, undefined], [1, false, true]]);
  assert.equal(calls.some(call => call.method === 'DELETE'), false, '도착이면 끄지 않는다');
});

// 리뷰 #321 3) 공유를 만드는(POST) 중에 도착 카드가 오면 만든 뒤 바로 도착을 알린다
test('도착 — POST 답을 기다리는 사이 도착하면 만든 공유를 끄지 않고 바로 arrived:true', async () => {
  const expiresAt = later();
  let open = null;
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const slow = async (url, init) => { if (init.method === 'POST') await new Promise(done => { open = done; }); return fetch(url, init); };
  const sender = createRideShareSend({ fetch: slow, store: fakeStore(), askLogin: () => {} });
  try {
    sender.ride(RIDE); sender.leg({ leg: 2, step: 'walk', trainNo: null }); await settle();
    sender.press(); const started = sender.start(); await settle();
    sender.arrived(); sender.leg(null);
    open(); await started; await settle(); await settle();
    assert.equal(calls.some(call => call.method === 'DELETE'), false, '만든 공유를 끄지 않는다');
    assert.deepEqual(calls.filter(call => call.method === 'PUT').map(call => [call.body.leg, call.body.hold, call.body.arrived]), [[2, false, true]]);
    assert.equal(sender.state.stage, 'on');
  } finally { sender.ended(true); }
});

// 리뷰 #321 라운드 2 1) POST 답 전에 도착 → 카드가 닫힘(ended(true)) — 만든 공유를 끄지 않고 같은 차례에 도착 PUT
test('도착 — POST 답 전에 arrived() · ended(true) 가 잇따라 와도 만든 공유에 arrived:true(DELETE 없음)', async () => {
  const expiresAt = later();
  let open = null;
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const slow = async (url, init) => { if (init.method === 'POST') await new Promise(done => { open = done; }); return fetch(url, init); };
  const sender = createRideShareSend({ fetch: slow, store: fakeStore(), askLogin: () => {} });
  sender.ride(RIDE); sender.leg({ leg: 2, step: 'walk', trainNo: null }); await settle();
  sender.press(); const started = sender.start(); await settle();
  sender.arrived(); sender.leg(null); sender.ended(true);
  open(); await started; await settle(); await settle();
  assert.equal(calls.some(call => call.method === 'DELETE'), false, '만든 공유를 끄지 않는다');
  assert.deepEqual(calls.filter(call => call.method === 'PUT').map(call => [call.body.leg, call.body.hold, call.body.arrived]), [[2, false, true]]);
  assert.equal(sender.state.stage, 'off', '카드는 닫혔다');
  assert.equal(sender.state.open, false);
});

// 리뷰 #321 라운드 2 2) 앞선 DELETE 가 늦어 POST 가 줄에서 기다리는 사이 도착 · 자리 비움 — 누른 때 자리로 POST 한 뒤 도착 PUT
test('도착 — 앞선 DELETE 로 POST 가 늦는 사이 도착하고 자리를 비워도 POST → arrived:true', async () => {
  const expiresAt = later();
  let open = null;
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }], DELETE: [{ status: 204, body: null }] });
  const slow = async (url, init) => { if (init.method === 'DELETE' && !open) await new Promise(done => { open = done; }); return fetch(url, init); };
  const sender = createRideShareSend({ fetch: slow, store: fakeStore(), askLogin: () => {} });
  try {
    sender.ride(RIDE); sender.leg({ leg: 2, step: 'walk', trainNo: null }); await settle();
    sender.press(); await sender.start();
    sender.ride({ ...RIDE, startedMs: 5 }); await settle();   // 새 타고 가기 — 앞 공유 DELETE 가 걸림
    sender.leg({ leg: 2, step: 'walk', trainNo: null });
    sender.press(); const started = sender.start(); await settle();
    sender.arrived(); sender.leg(null);
    open(); await started; await settle(); await settle();
    assert.deepEqual(calls.filter(call => call.method !== 'GET').map(call => [call.method, call.body?.arrived ?? null]), [['POST', null], ['DELETE', null], ['POST', null], ['PUT', true]]);
    assert.equal(calls.filter(call => call.method === 'POST').at(-1).body.leg, 2, '누른 때 자리로');
    assert.equal(sender.state.stage, 'on');
  } finally { sender.ended(true); }
});

test('붙들기 — hold PUT 을 보내는 중에 풀면 끝난 뒤 hold:false 를 한 번 더(겸하지 않는다)', async () => {
  const expiresAt = later();
  let open = null;
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const slow = async (url, init) => { if (init.method === 'PUT' && !open) await new Promise(done => { open = done; }); return fetch(url, init); };
  const sender = createRideShareSend({ fetch: slow, store: fakeStore(), askLogin: () => {} });
  try {
    sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
    await settle();
    sender.press(); await sender.start();
    sender.leg({ leg: 1, step: 'wait', trainNo: null });   // hold PUT 이 걸림
    sender.holding(false);
    open(); await settle(); await settle();
    assert.deepEqual(calls.filter(call => call.method === 'PUT').map(call => [call.body.step, call.body.hold]), [['wait', true], ['wait', false]]);
  } finally { sender.ended(true); }
});

// 리뷰 #304: POST 에 실은 hold 와 답이 온 뒤의 붙들기가 다르면 같은 자리여도 지금 붙들기로 바로 다시 보낸다
//  (안 그러면 서버가 POST 의 hold 대로 1분 더 간다 — 다시 붙들었는데 시각으로 넘어가거나, 풀었는데 그대로 붙든다)
async function postGated(holdBefore, holdDuring) {
  const expiresAt = later();
  let open = null;
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 201, body: { id: 'x', url: URL, expiresAt } }], PUT: [{ status: 200, body: { ok: true, expiresAt } }] });
  const slow = async (url, init) => { if (init.method === 'POST') await new Promise(done => { open = done; }); return fetch(url, init); };
  const sender = createRideShareSend({ fetch: slow, store: fakeStore(), askLogin: () => {} });
  try {
    sender.holding(holdBefore);
    sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
    await settle();
    sender.press();
    const started = sender.start();
    await settle();
    sender.holding(holdDuring);   // POST 답 전에 바뀜
    open(); await started; await settle();
    return calls.filter(call => call.method === 'POST' || call.method === 'PUT').map(call => [call.method, call.body.hold]);
  } finally { sender.ended(true); }
}

test('붙들기 — 푼 채 공유를 만드는 중(POST 답 전)에 다시 붙들면 만든 뒤 같은 자리를 hold:true 로 바로 PUT', async () => {
  assert.deepEqual(await postGated(false, true), [['POST', false], ['PUT', true]]);
});

test('붙들기 — 붙든 채 공유를 만드는 중에 풀면 만든 뒤 hold:false 를 한 번만 PUT', async () => {
  assert.deepEqual(await postGated(true, false), [['POST', true], ['PUT', false]]);
});

test('로그인 안 했으면 표 안에 로그인 안내 → [로그인]은 로그인 팝업 → 로그인하고 돌아오면 묻는 표 다시', async () => {
  const { SHARE_LOGIN, SHARE_LOGIN_KEY } = await import('../web/lib/ride-share-send.mts');
  const asked = [], store = fakeStore();
  const { fetch } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }], POST: [{ status: 401, body: { error: { code: 'login', message: '' } } }] });
  const sender = createRideShareSend({ fetch, store, askLogin: message => asked.push(message) });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  sender.press(); await sender.start();
  assert.deepEqual(asked, [], '바로 팝업을 띄우지 않고');
  assert.deepEqual({ stage: sender.state.stage, open: sender.state.open, login: sender.state.login }, { stage: 'off', open: true, login: true }, '창은 두고 로그인 안내');
  sender.close();
  assert.deepEqual({ open: sender.state.open, login: sender.state.login }, { open: false, login: false }, '[취소]');

  sender.press(); assert.equal(sender.state.login, false, '다시 누르면 묻는 표');
  await sender.start();
  sender.login();
  assert.deepEqual(asked, [SHARE_LOGIN.text]);
  assert.deepEqual({ open: sender.state.open, login: sender.state.login }, { open: false, login: false });
  assert.ok(store.rows.has(SHARE_LOGIN_KEY));

  // 로그인 사이트를 다녀온 새 페이지: 표시가 있으면 단추가 보이게 된 뒤 묻는 표를 연다(한 번만)
  const fresh = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }] });
  const again = createRideShareSend({ fetch: fresh.fetch, store, askLogin: () => {} });
  again.back();
  assert.equal(again.state.open, false, '단추가 아직 없으면 기다린다');
  assert.equal(store.rows.has(SHARE_LOGIN_KEY), false, '표시는 한 번 쓰고 지운다');
  again.ride(RIDE); again.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.deepEqual({ stage: again.state.stage, open: again.state.open }, { stage: 'ask', open: true });
  again.close(); again.back();
  assert.equal(again.state.open, false, '표시 없이 로그인만 했으면 열지 않는다');
  again.ended(true);

  // 오래된 표시(10분 넘음)는 열지 않는다
  store.setItem(SHARE_LOGIN_KEY, String(Date.now() - 11 * 60_000));
  const stale = createRideShareSend({ fetch: fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null } }] }).fetch, store, askLogin: () => {} });
  stale.ride(RIDE); stale.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle(); stale.back();
  assert.equal(stale.state.open, false);
  stale.ended(true);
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

test('기기에 든 링크는 /share/ · 옛 /s/ 둘 다 읽고 남은 공유를 이어 간다(다른 경로 · 잘린 번호는 버림)', async t => {
  const expiresAt = later(), startedMs = 1_700_000_000_000;
  const read = url => readShareSaved(JSON.stringify({ url, expiresAt, startedMs }), Date.now() / 1000)?.url ?? null;
  const shareUrl = URL.replace('/s/', '/share/');
  assert.equal(read(shareUrl), shareUrl);
  assert.equal(read(URL), URL);
  assert.equal(read(URL.replace('/s/', '/x/')), null, '다른 경로');
  assert.equal(read(shareUrl.slice(0, -1)), null, '잘린 번호');

  const store = fakeStore();
  store.setItem(SHARE_SAVE_KEY, JSON.stringify({ url: shareUrl, expiresAt, startedMs }));
  const { fetch, calls } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: { createdAt: 1, expiresAt } } }], PUT: [{ status: 200, body: {} }], DELETE: [{ status: 204, body: null }] });
  const sender = createRideShareSend({ fetch, store, askLogin: () => {} });
  t.after(() => sender.ended(true));
  sender.ride({ ...RIDE, startedMs }); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(sender.state.stage, 'on');
  assert.equal(sender.state.url, shareUrl);
  assert.equal(calls.filter(call => call.method === 'DELETE').length, 0, '공유를 끄지 않는다');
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

test('미리보기 그림 크기는 web/share-og.gif 실제 크기 · share.html og 크기와 같고 카카오 미리보기 비율 범위(2:1 ~ 3:4) 안', async () => {
  const { readFileSync } = await import('node:fs');
  const { SHARE_IMAGE, SHARE_IMAGE_SIZE } = await import('../web/lib/ride-share-send.mts');
  assert.ok(SHARE_IMAGE.endsWith('/share-og.gif'));
  // GIF 머리: 'GIF89a' 다음 2바이트씩 폭 · 높이(little endian)
  const gif = readFileSync(new globalThis.URL('../web/share-og.gif', import.meta.url));
  assert.equal(gif.toString('ascii', 0, 6), 'GIF89a');
  assert.deepEqual({ width: gif.readUInt16LE(6), height: gif.readUInt16LE(8) }, { ...SHARE_IMAGE_SIZE });
  // 이미 보낸 카드 · 미리보기가 가리키는 옛 정지 그림도 남아 있어야 한다
  const png = readFileSync(new globalThis.URL('../web/share-og.png', import.meta.url));
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  const page = readFileSync(new globalThis.URL('../web/share.html', import.meta.url), 'utf8');
  assert.ok(page.includes(`<meta property="og:image" content="${SHARE_IMAGE}">`));
  assert.ok(page.includes('<meta property="og:image:type" content="image/gif">'));
  assert.ok(page.includes(`<meta property="og:image:width" content="${SHARE_IMAGE_SIZE.width}">`));
  assert.ok(page.includes(`<meta property="og:image:height" content="${SHARE_IMAGE_SIZE.height}">`));
  const ratio = SHARE_IMAGE_SIZE.width / SHARE_IMAGE_SIZE.height;
  assert.ok(ratio <= 2 && ratio >= 3 / 4, `비율 ${ratio}`);
});

// 표 끊고 공유 → 링크를 만든 바로 뒤 휴대폰 공유 창(send(true) — 2026-12-09 공유 창 C 안): 링크를 기다린 사이 누름이 풀려 막히면 조용히 공유 중 표에 머문다
async function sharing(deps) {
  const { fetch } = fakeFetch({ GET: [{ status: 200, body: { enabled: true, share: null, kakaoKey: 'jskey' } }], POST: [{ status: 201, body: { url: URL, expiresAt: later() } }] });
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {}, ...deps });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle(); sender.press(); await sender.start();
  assert.equal(sender.state.stage, 'on');
  return sender;
}

test('바로 띄워 보기: 공유 창에 안내 글 + 링크', async () => {
  const { SHARE_TEXT } = await import('../web/lib/ride-share-send.mts');
  const shared = [];
  const sender = await sharing({ share: async data => { shared.push(data); } });
  await sender.send(true);
  assert.deepEqual(shared, [{ ...SHARE_TEXT, url: URL }]);
  assert.equal(sender.state.note, null);
  assert.equal('kakao' in sender.state, false, '카카오톡 단추 칸 없음(서버가 키를 줘도)');
  sender.ended(true);
});

test('바로 띄워 보기: 공유 창이 막히거나(NotAllowedError) 없으면 복사도 안내도 없이 공유 중 그대로 — [다시 보내기]는 복사까지', async () => {
  const { SHARE_COPY_BY_HAND } = await import('../web/lib/ride-share-send.mts');
  const copied = [];
  const blocked = await sharing({ share: async () => { throw new DOMException('no', 'NotAllowedError'); }, copy: async text => { copied.push(text); } });
  await blocked.send(true);
  assert.deepEqual(copied, []);
  assert.equal(blocked.state.note, null);
  assert.equal(blocked.state.stage, 'on');
  blocked.ended(true);

  const bare = await sharing({ copy: async () => { throw Error('막힘'); } });
  await bare.send(true);
  assert.equal(bare.state.note, null, '공유 창이 없어도 띄워 보기는 조용히');
  await bare.send();
  assert.equal(bare.state.note, SHARE_COPY_BY_HAND, '[다시 보내기] — 공유 창 없음 → 복사 실패 → 링크 글 안내');
  bare.ended(true);
});

test('만드는 중에 닫으면 답이 와도 켜지 않고 만든 공유는 DELETE · 공유 창도 안 뜸', async () => {
  let answer;
  const calls = [];
  const fetch = async (input, init = {}) => {
    const method = init.method ?? 'GET';
    calls.push(method);
    if (method === 'GET') return new Response(JSON.stringify({ enabled: true, share: null }), { status: 200 });
    if (method === 'POST') return new Promise(done => { answer = () => done(new Response(JSON.stringify({ url: URL, expiresAt: later() }), { status: 201 })); });
    return new Response(null, { status: 204 });
  };
  const shared = [];
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: () => {}, share: async data => { shared.push(data); } });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  sender.press();
  const started = sender.start();
  await settle();
  assert.equal(sender.state.stage, 'making');
  sender.close();
  assert.deepEqual({ stage: sender.state.stage, open: sender.state.open }, { stage: 'off', open: false });
  answer(); await started;
  if (sender.state.stage === 'on') await sender.send(true);
  assert.equal(sender.state.stage, 'off');
  assert.deepEqual(calls, ['GET', 'POST', 'DELETE']);
  assert.deepEqual(shared, []);
  sender.ended(true);
});

test('만드는 중에 닫은 뒤 401 이 와도 로그인 안내 창을 다시 열지 않는다', async () => {
  let answer;
  const fetch = async (input, init = {}) => {
    const method = init.method ?? 'GET';
    if (method === 'GET') return new Response(JSON.stringify({ enabled: true, share: null }), { status: 200 });
    if (method === 'POST') return new Promise(done => { answer = () => done(new Response(JSON.stringify({ error: { code: 'login', message: '' } }), { status: 401 })); });
    return new Response(null, { status: 204 });
  };
  const asked = [];
  const sender = createRideShareSend({ fetch, store: fakeStore(), askLogin: message => asked.push(message) });
  sender.ride(RIDE); sender.leg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  sender.press();
  const started = sender.start();
  await settle();
  sender.close();
  answer(); await started;
  assert.deepEqual({ stage: sender.state.stage, open: sender.state.open, login: sender.state.login }, { stage: 'off', open: false, login: false });
  assert.deepEqual(asked, []);
  sender.ended(true);
});
