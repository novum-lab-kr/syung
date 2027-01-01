// 타고 가기 위치 공유 보내기(앱 — app/src/map/rideShare.ts · 계획서 plans/feature/20261204-슝-위치-공유-링크-웹.md).
// 실제 rideShare.ts · 웹 ui/ride_share_send.mts · token.ts · liveActivity planForServer 를 돌리고 바깥(키체인 · fetch · 공유 창 · 화면 이동)만 가짜로 둔다. 실행: app/ 에서 npm test
// 보는 것: 앱 서버 주소 + Bearer + X-Requested-With 로 부르나 · 출발 이름 · 길에서 좌표 칸을 빼나 · 자리 바뀜 PUT · 끝냄 DELETE(도착은 안 지움) · 공유 창 · 로그인 안내
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.__keychain = new Map();
globalThis.__shared = [];
globalThis.__pushed = [];
const STUBS = {
  'expo-localization': "export const getLocales = () => [{ languageTag: 'ko-KR' }];",   // 화면 글은 한국어(i18n/t.ts)
  react: 'export const useSyncExternalStore = () => undefined;',
  expo: 'export const requireOptionalNativeModule = () => null;',
  'react-native': `
    export const Platform = { OS: 'ios' };
    export const AppState = { addEventListener: () => ({ remove() {} }) };
    export const Share = { share: async (content, options) => { globalThis.__shared.push({ content, options }); return { action: 'sharedAction' }; } };`,
  'expo-router': 'export const router = { push: (path) => { globalThis.__pushed.push(path); } };',
  'expo-secure-store': `
    const box = globalThis.__keychain;
    export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
    export const getItem = key => box.get(key) ?? null;
    export const setItem = (key, value) => { box.set(key, value); };
    export const getItemAsync = async key => box.get(key) ?? null;
    export const setItemAsync = async (key, value) => { box.set(key, value); };
    export const deleteItemAsync = async key => { box.delete(key); };`,
  '../account/toast': 'export const showToast = (text) => { globalThis.__pushed.push(`toast:${text}`); };',
  'expo-crypto': 'export const randomUUID = () => "00000000-0000-4000-8000-000000000000";',   // androidRide.ts(iOS 에선 안 쓴다)
  '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const typed = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    return nextLoad(url, context);
  },
});

// 가짜 서버: 부른 차례를 적고, 방법마다 정한 답을 준다. GET 은 앞에 쌓인 답(firstGets)부터 — 'offline' 은 네트워크 끊김(fetch 가 던짐)
const calls = [];
const answers = { GET: [200, { enabled: true, share: null }], POST: [201, { id: 'abc', url: 'https://syung.test/s/abc', expiresAt: Math.floor(Date.now() / 1000) + 3 * 3600 }], PUT: [200, {}], DELETE: [204, null] };
const firstGets = ['offline', [404, { error: { code: 'not_found', message: '없음' } }]];   // 잠깐 끊김 → 서버 몫이 아직 안 올라감(지금 운영 404)
globalThis.fetch = async (url, init = {}) => {
  const method = init.method ?? 'GET';
  calls.push({ url: String(url), method, headers: { ...init.headers }, body: init.body ? JSON.parse(init.body) : undefined });
  const queued = method === 'GET' ? firstGets.shift() : undefined;
  if (queued === 'offline') throw new TypeError('Network request failed');
  if (answers[method] === 'offline') throw new TypeError('Network request failed');
  const [status, body] = queued ?? answers[method];
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
};
const settle = async () => { for (let turn = 0; turn < 5; turn += 1) await new Promise((done) => setTimeout(done, 0)); };

globalThis.__keychain.set('syung.session', 'tok-test');   // 가짜 토큰(이 시험 안에서만)
const { rideShare, rideShareBegin, rideShareEnded, rideShareFollow, rideShareLeg, rideShareWithdrawn, shareLink } = await import('../src/map/rideShare.ts');

const PLAN = { arrives: '18:40', legs: [
  { type: 'walk', seconds: 300, path: [[127.0, 37.5], [127.01, 37.51]], from: '집', to: '강남' },
  { type: 'subway', seconds: 900, line: '2', trainNo: '2231', from: '강남', to: '잠실', stations: ['강남', '역삼'], point: [127.02, 37.5] },
] };

// 앱은 한 실행에 보내기 하나(rideShare.ts 모듈) — 첫 GET 을 못 받아도 앱을 다시 켤 때까지 단추가 숨으면 안 된다(서버가 막 배포된 뒤 · 잠깐 끊긴 뒤)
test('첫 GET 을 못 받으면(끊김 · 404) 단추를 숨겼다가 다음 카드(rideShareFollow) 때 다시 묻는다 · 받은 뒤엔 안 묻는다', async () => {
  rideShareBegin(null);
  rideShareFollow(PLAN, '잠실');
  rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(rideShare.state.shown, false, '끊겨 답이 없으니 아직 단추 없음');
  rideShareFollow(PLAN, '잠실');   // 카드 글이 바뀌어 다시 옴
  await settle();
  assert.equal(rideShare.state.shown, false, '서버 몫이 아직 없으면(404) 단추 없음');
  rideShareFollow(PLAN, '잠실');   // 서버가 올라간 뒤 다음 카드
  await settle();
  assert.equal(rideShare.state.shown, true, '켜졌다는 답을 받으면 앱을 다시 켜지 않아도 단추가 나온다');
  rideShareFollow(PLAN, '잠실');
  await settle();
  assert.deepEqual(calls.map((call) => call.method), ['GET', 'GET', 'GET'], '받은 뒤에는 다시 묻지 않는다');
  for (const check of calls) {
    assert.equal(check.url, 'https://test.invalid/api/ride/share');
    assert.equal(check.headers.Authorization, 'Bearer tok-test');
  }
  calls.length = 0;
  rideShareEnded(false);   // 공유 전이니 DELETE 없음
  await settle();
  assert.equal(calls.length, 0);
});

test('공유 시작: 앱 서버 주소 · 로그인 토큰 · 바꾸는 요청 머리말 · 출발 이름 · 좌표 칸 없는 길', async () => {
  rideShareBegin('스타벅스 강남점');
  rideShareFollow(PLAN, '잠실');
  rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(rideShare.state.shown, true, '기능이 켜졌고 길 · 자리가 있으면 단추가 보인다');
  assert.equal(calls.length, 0, '이 실행에서 이미 물었으니 다시 안 묻는다');

  rideShare.press();
  assert.equal(rideShare.state.stage, 'ask', '누르면 먼저 묻는다(누구나 링크로 봄)');
  await rideShare.start();
  await settle();
  const made = calls.shift();
  assert.equal(made.method, 'POST');
  assert.equal(made.headers.Authorization, 'Bearer tok-test');
  assert.equal(made.headers['X-Requested-With'], 'syung');
  assert.equal(made.body.from, '스타벅스 강남점');
  assert.equal(made.body.to, '잠실');
  assert.deepEqual(made.body.plan.legs.map((leg) => Object.keys(leg).sort()), [['from', 'seconds', 'to', 'type'], ['from', 'line', 'seconds', 'stations', 'to', 'trainNo', 'type']], '그림 자리 좌표(path · point)는 싣지 않는다');
  assert.equal(rideShare.state.stage, 'on');
  assert.equal(rideShare.state.url, 'https://syung.test/s/abc');
  assert.equal(calls.length, 0);
});

test('공유 중 자리가 바뀌면 PUT(출발 이름 그대로) · 같은 자리 · 같은 길이면 안 보낸다', async () => {
  rideShareFollow(PLAN, '잠실');   // 카드가 다시 와도 같은 길이면 다시 안 보낸다
  rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(calls.length, 0);
  rideShareLeg({ leg: 1, step: 'ride', trainNo: '2231' });
  await settle();
  const fixed = calls.shift();
  assert.equal(fixed.method, 'PUT');
  assert.equal(fixed.body.leg, 1);
  assert.equal(fixed.body.trainNo, '2231');
  assert.equal(fixed.body.from, '스타벅스 강남점');
});

// 잠금 중 판정(rideLock → rideLockJudge sendLocked)이 공유를 붙들고 푼다 — 웹 #304 holding(on) 창구를 실제로 돌려 본다
test('잠금 중: 풀면 hold:false 한 번 뒤 안 보내고 · 다시 붙들면 새 자리로 hold:true 한 번(자리 먼저 · 붙들기 다음)', async () => {
  const { sendLocked } = await import('../src/map/rideLockJudge.ts');
  const sink = { activity: () => undefined, shareLeg: rideShareLeg, shareHolding: (on) => rideShare.holding(on) };
  const riding = { leg: 1, step: 'ride', trainNo: '2231' };
  calls.length = 0;
  sendLocked(null, riding, sink);   // 타는 중 — 서버에 맡긴다
  await settle();
  assert.deepEqual(calls.map((call) => [call.method, call.body.leg, call.body.step, call.body.hold]), [['PUT', 1, 'ride', false]]);
  calls.length = 0;
  sendLocked(null, riding, sink);   // 10초 뒤 다시 봐도 같은 결과면 안 보낸다(풀린 PUT 을 되풀이하면 서버가 구간 시각을 다시 센다)
  await settle();
  assert.equal(calls.length, 0);
  const walk = { leg: 0, step: 'walk', trainNo: null };
  sendLocked({ place: walk, hold: true, nearSince: 0 }, riding, sink);   // (시험용) 판정이 다른 자리에서 다시 붙듦
  await settle();
  assert.deepEqual(calls.map((call) => [call.method, call.body.leg, call.body.step, call.body.hold]), [['PUT', 0, 'walk', true]], '옛 자리가 아니라 새 자리로 한 번');
  calls.length = 0;
  rideShare.holding(true);   // 앞에 옴 — 이미 붙드는 중이면 아무것도 안 한다
  await settle();
  assert.equal(calls.length, 0);
});

test('링크 보내기: 휴대폰 공유 창에 글 · 링크(보낸 사람 언어 hl — 계약 「공유 링크 언어(D8)」)', async () => {
  await rideShare.send();
  const [sent] = globalThis.__shared;
  assert.equal(sent.content.message, '도착할 때까지 내 열차 위치를 보여 드려요\nhttps://syung.test/s/abc?hl=ko');
  // 링크는 글 속 한 번만 — url 도 넘기면 iOS 가 글 · URL 두 덩이로 나눠 카톡에 카드가 두 장 생긴다(2026-12-10 캡처 shot-20261210-share-double-card)
  assert.equal(sent.content.url, undefined);
  assert.equal(rideShare.state.url, 'https://syung.test/s/abc');   // 저장 · 서버 상태의 링크는 그대로
});

test('공유 링크 언어: 다섯 언어 코드 그대로 hl 에 · 다른 쿼리 · # 은 지킨다', () => {
  const url = 'https://map.syung.novum-lab.com/share/AbCdEfGhIjKlMnOpQrStUv';
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'zh-Hant']) assert.equal(shareLink(url, lang), `${url}?hl=${lang}`);
  assert.equal(shareLink(`${url}?x=1`, 'ja'), `${url}?x=1&hl=ja`);
  assert.equal(shareLink(`${url}#top`, 'en'), `${url}?hl=en#top`);
});

test('도착으로 끝나면 서버 공유를 지우지 않는다 · 앱 쪽 표시와 출발 이름은 치운다', async () => {
  rideShareEnded(true);
  await settle();
  assert.equal(calls.length, 0, '도착이면 받는 쪽이 「도착했어요」를 본다');
  assert.equal(rideShare.state.stage, 'off');
  assert.equal(rideShare.state.shown, false);
  assert.equal(globalThis.__keychain.has('syung.ride-share-from'), false);
  assert.equal(globalThis.__keychain.has('subway-ride-share'), false);
});

test('도착 전에 끝내면 DELETE · 다음 길은 출발 이름 없이(null)', async () => {
  rideShareBegin(null);
  rideShareFollow(PLAN, '잠실');
  rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  rideShare.press();
  await rideShare.start();
  await settle();
  assert.equal(calls.shift().body.from, null);
  rideShareEnded(false);
  await settle();
  const stopped = calls.shift();
  assert.equal(stopped.method, 'DELETE');
  assert.equal(stopped.headers['X-Requested-With'], 'syung');
});

test('위치 동의를 철회하면 공유를 바로 끄고(DELETE) 더 보내지 않는다 · 같은 타고 가기에서 다시 공유할 수 있다', async () => {
  rideShareBegin(null);
  rideShareFollow(PLAN, '잠실');
  rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  rideShare.press();
  await rideShare.start();
  assert.equal(rideShare.state.stage, 'on');
  calls.length = 0;
  answers.DELETE = 'offline';   // 끊겨 있어도 앱은 바로 멈춘다
  try {
    rideShareWithdrawn();
    assert.equal(rideShare.state.stage, 'off', '답을 기다리지 않고 꺼진다');
    await settle();
  } finally { answers.DELETE = [204, null]; }
  rideShareLeg({ leg: 1, step: 'ride', trainNo: '2231' });
  await settle();
  assert.deepEqual(calls.map((call) => call.method), ['DELETE'], '철회 뒤 자리가 바뀌어도 보내지 않는다');
  assert.equal(rideShare.state.shown, true, '공유 단추는 남는다');
  rideShare.press();
  await rideShare.start();
  assert.equal(rideShare.state.stage, 'on', '다시 공유');
  assert.equal(calls.at(-1).method, 'POST');
  rideShareEnded(false);
  await settle();
});

test('공유를 만드는 중에 철회하면 만들어진 공유를 지우고 켜지 않는다', async () => {
  rideShareBegin(null);
  rideShareFollow(PLAN, '잠실');
  rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  calls.length = 0;
  rideShare.press();
  const making = rideShare.start();
  while (!calls.some((call) => call.method === 'POST')) await Promise.resolve();
  rideShareWithdrawn();
  await making;
  await settle();
  assert.equal(rideShare.state.stage, 'off');
  assert.deepEqual(calls.map((call) => call.method), ['POST', 'DELETE'], '만들어진 공유를 지운다');
  rideShareEnded(false);
  await settle();
});

test('로그인이 안 됐으면 창에 로그인 안내 → [로그인] 은 회원 화면 · 로그인하고 돌아오면(back) 묻는 표를 다시 연다', async () => {
  answers.POST = [401, { error: { code: 'login', message: '로그인이 필요해요' } }];
  rideShareBegin(null);
  rideShareFollow(PLAN, '잠실');
  rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  rideShare.press();
  await rideShare.start();
  // 401: 창은 열린 채 로그인 안내(RideCard 가 「로그인하면 공유할 수 있어요」 + [취소] [로그인]) · 아직 회원 화면으로 안 간다
  assert.deepEqual(globalThis.__pushed, []);
  assert.equal(rideShare.state.stage, 'off');
  assert.equal(rideShare.state.open, true);
  assert.equal(rideShare.state.login, true);
  rideShare.login();
  assert.deepEqual(globalThis.__pushed, ['toast:로그인하면 공유할 수 있어요', '/account']);
  assert.equal(rideShare.state.open, false);
  assert.equal(rideShare.state.login, false);
  rideShare.back();   // 지도로 돌아옴(RideCard useFocusEffect — 로그인했을 때만 부른다)
  assert.equal(rideShare.state.open, true);
  assert.equal(rideShare.state.stage, 'ask');
});

test('승차표 창 「출발 → 도착」(state.route — 웹 shareRoute): 검색한 출발 이름 → 첫 지하철 · 버스 탄 곳 → 「출발」 · 끝나면 비운다', () => {
  rideShareBegin(null);
  rideShareFollow({ arrives: '18:40', legs: [{ type: 'walk', seconds: 60 }, { type: 'bus', from: '강남역 정류장', to: '삼성' }, { type: 'ride', from: '삼성', to: '잠실' }] }, '잠실 롯데월드몰');
  assert.deepEqual(rideShare.state.route, { from: '강남역 정류장', to: '잠실 롯데월드몰' });
  rideShareBegin('스타벅스 강남점');
  rideShareFollow({ arrives: '18:40', legs: [{ type: 'walk', seconds: 60 }] }, '잠실');
  assert.deepEqual(rideShare.state.route, { from: '스타벅스 강남점', to: '잠실' });
  rideShareEnded(false);
  assert.equal(rideShare.state.route, null);
});

// 앱을 다시 띄움 = rideShare.ts 를 새로 읽음(키체인은 그대로). 시작 시각은 「이 길로 출발」 때 앱이 키체인에 적는다 — 같은 타고 가기만 이어 가고, 새 타고 가기면 남은 공유를 끈다
test('앱을 다시 띄우면 같은 타고 가기는 남은 공유를 이어 가고 · 새 타고 가기면 DELETE 로 끈다', async () => {
  const expiresAt = Math.floor(Date.now() / 1000) + 3 * 3600, url = `https://syung.test/s/${'a'.repeat(22)}`;
  answers.POST = [201, { id: 'a'.repeat(22), url, expiresAt }];
  answers.GET = [200, { enabled: true, share: { createdAt: 1, expiresAt } }];
  // 공유 중인 sender 는 만료 타이머(3시간)를 든다 — 실패해도 시험이 바로 끝나게 끝에서 끈다(도착 끝 = DELETE 없음)
  const ends = [() => rideShare.ended(true)];
  try {
  rideShareBegin(null);
  rideShareFollow(PLAN, '잠실');
  rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  rideShare.press();
  await rideShare.start();
  await settle();
  assert.equal(rideShare.state.stage, 'on');
  assert.ok(globalThis.__keychain.has('syung.ride-share-started'), '시작 시각을 기기에 적는다');
  calls.length = 0;
  await new Promise((done) => setTimeout(done, 2));   // 다음 「이 길로 출발」 시각이 확실히 다르게

  // 같은 타고 가기: 지도가 ready.ride 로 이어 가서 카드 · 자리만 온다(rideShareBegin 없음)
  const same = await import('../src/map/rideShare.ts?restart=same');
  ends.push(() => same.rideShare.ended(true));
  same.rideShareFollow(PLAN, '잠실');
  same.rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.equal(same.rideShare.state.stage, 'on', '같은 타고 가기 — 이어 간다');
  assert.equal(same.rideShare.state.url, url);
  assert.equal(calls.filter((call) => call.method === 'DELETE').length, 0);
  calls.length = 0;

  // 새 타고 가기: 이어 갈 타고 가기 없이 지도가 뜸(ready → rideShareEnded) → 「이 길로 출발」
  const fresh = await import('../src/map/rideShare.ts?restart=new');
  ends.push(() => fresh.rideShare.ended(true));
  fresh.rideShareEnded(false);
  fresh.rideShareBegin(null);
  fresh.rideShareFollow(PLAN, '잠실');
  fresh.rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
  await settle();
  assert.deepEqual(calls.map((call) => call.method), ['GET', 'DELETE'], '남은 옛 공유를 묻지 않고 끈다(새 길 PUT 없음)');
  assert.equal(fresh.rideShare.state.stage, 'off', '단추는 꺼짐에서 시작');
  calls.length = 0;

  // 앱을 끄지 않고 새 타고 가기: 공유 중에 「이 길로 출발」이 다시 오면 끈다
  answers.GET = [200, { enabled: true, share: null }];
  fresh.rideShare.press();
  await fresh.rideShare.start();
  await settle();
  assert.equal(fresh.rideShare.state.stage, 'on');
  calls.length = 0;
  await new Promise((done) => setTimeout(done, 2));
  fresh.rideShareBegin(null);
  fresh.rideShareFollow(PLAN, '잠실');
  await settle();
  assert.equal(calls[0]?.method, 'DELETE');
  assert.equal(fresh.rideShare.state.stage, 'off');
  fresh.rideShareEnded(false);
  assert.equal(globalThis.__keychain.has('syung.ride-share-started'), false, '끝나면 시작 시각도 지운다');
  } finally { for (const end of ends) end(); }
});

// 2026-12-10 노원(계획서 plans/task/20261210-syung-fe-…-도착-.md ②): 웹은 도착하면 rideLeg null 을 먼저 · 도착 카드를 다음에 보낸다.
// 예전엔 자리가 비어 더 안 보내고 도착 끝(ended(true))도 아무것도 안 보내 — 서버는 마지막 hold PUT 뒤 3분(HOLD_FOR)을 붙든 채 「걷는 중」으로 두었다(운영: 마지막 PUT 08:54:48 뒤 없음)
test('도착 카드가 오면 마지막 자리로 붙들기를 한 번 푼다(hold:false) · 앞에 와도 옛 자리로 다시 안 붙든다 · 다음 타고 가기는 다시 붙든다', async () => {
  answers.GET = [200, { enabled: true, share: null }];
  answers.POST = [201, { id: 'b'.repeat(22), url: `https://syung.test/s/${'b'.repeat(22)}`, expiresAt: Math.floor(Date.now() / 1000) + 3 * 3600 }];
  const share = await import('../src/map/rideShare.ts?arrive');
  const WALK_LAST = { arrives: '08:52', legs: [...PLAN.legs, { type: 'walk', seconds: 240, from: '잠실', to: '롯데월드몰' }] };
  try {
    share.rideShareEnded(false);
    share.rideShareBegin(null);
    share.rideShareFollow(WALK_LAST, '롯데월드몰');
    share.rideShareLeg({ leg: 2, step: 'walk', trainNo: null });
    share.rideShare.press();
    await share.rideShare.start();
    await settle();
    assert.equal(share.rideShare.state.stage, 'on');
    calls.length = 0;

    share.rideShareLeg(null);   // 웹: 도착 — 자리 먼저 비움
    await settle();
    assert.equal(calls.length, 0, '자리가 비면 아무것도 안 보낸다(고치기 전엔 여기서 끝 — 서버는 3분 붙든다)');
    share.rideShareArrived();   // 다음: 도착 카드(숨은 채면 done:true 만)
    await settle();
    assert.deepEqual(calls.map((call) => [call.method, call.body.leg, call.body.step, call.body.hold, call.body.arrived]), [['PUT', 2, 'walk', false, true]], '마지막 걷기 자리로 풀기 · 실제 도착 한 번');
    calls.length = 0;
    share.rideShareArrived();   // 다시 보여 연기를 붙인 도착 카드 — 또 안 보낸다
    share.rideShare.holding(true);   // 앞에 옴(rideLock) — 자리가 없으니 옛 자리로 hold PUT 을 안 보낸다
    await settle();
    assert.equal(calls.length, 0);
    share.rideShareEnded(true);   // 카드 null — 도착이라 지우지 않는다
    await settle();
    assert.equal(calls.length, 0);

    share.rideShareBegin(null);   // 다음 타고 가기: 붙들기가 기본으로 돌아왔다
    share.rideShareFollow(PLAN, '잠실');
    share.rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
    share.rideShare.press();
    await share.rideShare.start();
    await settle();
    const made = calls.find((call) => call.method === 'POST');
    assert.equal(made?.body.hold, true);
  } finally { share.rideShare.ended(true); }
});

// 2026-12-10 리뷰: index.tsx rideCard 분기 — 도착 판정 if 가 「카드가 없어짐」 else if 를 가로채 걷기 카드가 다시 올 때마다 rideShareEnded(false) → DELETE 로 공유가 꺼졌다.
// 카드 처리는 rideShareCard 하나로: 끝은 카드가 null 일 때만 · 도착 카드 뒤의 끝은 지우지 않는다
test('카드 처리(rideShareCard): 걷기 카드가 거듭 와도 DELETE 없음 · 도착 카드(done)면 풀기 한 번 · 그 뒤 null 은 안 지움 · 도착 전 null 은 DELETE', async () => {
  answers.GET = [200, { enabled: true, share: null }];
  answers.POST = [201, { id: 'c'.repeat(22), url: `https://syung.test/s/${'c'.repeat(22)}`, expiresAt: Math.floor(Date.now() / 1000) + 3 * 3600 }];
  const share = await import('../src/map/rideShare.ts?card');
  const WALK_LAST = { arrives: '08:52', legs: [...PLAN.legs, { type: 'walk', seconds: 240, from: '잠실', to: '롯데월드몰' }] };
  const walking = { title: '걷는 중', say: null, sub: '', detour: false, image: 'a.png', flip: false, following: true };
  const arrived = { ...walking, title: '슝 도착!', done: true };   // 숨은 채 도착(arrival 없이 done 만)
  const begin = async () => {
    share.rideShareBegin(null);
    share.rideShareCard(walking, null, WALK_LAST, '롯데월드몰');
    share.rideShareLeg({ leg: 2, step: 'walk', trainNo: null });
    share.rideShare.press();
    await share.rideShare.start();
    await settle();
    assert.equal(share.rideShare.state.stage, 'on');
    calls.length = 0;
  };
  try {
    share.rideShareEnded(false);
    await begin();
    share.rideShareCard({ ...walking, say: '거의 다 왔어요' }, walking, WALK_LAST, '롯데월드몰');   // 걷기 카드 다시
    share.rideShareCard({ ...walking, sub: '1분' }, walking, WALK_LAST, '롯데월드몰');   // 또
    await settle();
    assert.deepEqual(calls.filter((call) => call.method === 'DELETE'), [], '걷기 카드가 다시 와도 공유를 끄지 않는다');
    assert.equal(share.rideShare.state.stage, 'on');

    share.rideShareLeg(null);   // 웹: 도착 — 자리 먼저 비움
    share.rideShareCard(arrived, walking, WALK_LAST, '롯데월드몰');
    await settle();
    assert.deepEqual(calls.map((call) => [call.method, call.body?.hold, call.body?.arrived]), [['PUT', false, true]], '도착 카드 — 풀기 · 실제 도착 한 번');
    calls.length = 0;
    share.rideShareCard(null, arrived, WALK_LAST, '롯데월드몰');   // 연기가 끝나 카드 null — 도착이라 지우지 않는다
    await settle();
    assert.equal(calls.length, 0);

    await begin();   // 다음 타고 가기를 도중에 끝냄
    share.rideShareCard(null, walking, WALK_LAST, '롯데월드몰');
    await settle();
    assert.deepEqual(calls.map((call) => call.method), ['DELETE']);
  } finally { share.rideShare.ended(true); }
});

// 버스 구간 정류장 이름 · 색(2026-12-13 syung-be 계약 변경 · 다리 rideBusStops — syung-fe 와 맞춤): 앱이 보낸 공유에도 실려야 받는 화면이 버스 줄을 그린다(문제가 난 공유가 앱)
test('버스 구간: color 를 싣고 · 정류장 이름은 rideBusStops 가 오면 서버 모양에 맞을 때만 stations 로 PUT 한 번', async () => {
  answers.GET = [200, { enabled: true, share: null }];
  answers.POST = [201, { id: 'd'.repeat(22), url: `https://syung.test/s/${'d'.repeat(22)}`, expiresAt: Math.floor(Date.now() / 1000) + 3 * 3600 }];
  const share = await import('../src/map/rideShare.ts?bus');
  const { planForServer, setRideBusStops } = await import('../src/map/liveActivity.ts');
  const BUS = { arrives: '11:20', legs: [
    { type: 'walk', seconds: 120, from: '집', to: 'OO정류장', path: [[127.0, 37.6], [127.01, 37.6]] },
    { type: 'bus', route: '1224', color: '#5bb025', from: 'OO정류장', to: '먹골역', toward: '종점', departs: '10:57', arrives: '11:06', path: [[127.01, 37.6], [127.07, 37.61]] },
    { type: 'subway', seconds: 600, line: '7', from: '먹골', to: '태릉입구', stations: ['2715', '2716'] },
  ] };
  const walking = { title: '걷는 중', say: null, sub: '', detour: false, image: 'a.png', flip: false, following: true };
  try {
    share.rideShareEnded(false);
    setRideBusStops(null);
    share.rideShareBegin(null);
    share.rideShareCard(walking, null, BUS, '태릉입구');
    share.rideShareLeg({ leg: 0, step: 'walk', trainNo: null });
    share.rideShare.press();
    await share.rideShare.start();
    await settle();
    const made = calls.find((call) => call.method === 'POST');
    assert.equal(made.body.plan.legs[1].color, '#5bb025', '버스 색을 싣는다');
    assert.equal('stations' in made.body.plan.legs[1], false, '정류장 이름을 아직 모르면 칸 없이(옛 모양)');
    assert.equal('path' in made.body.plan.legs[1], false);
    calls.length = 0;

    // 웹이 버스 자료를 늦게 받아 이름을 보냄 — 앞뒤 빈칸은 떼고 PUT 한 번
    setRideBusStops([null, [' OO정류장 ', '중간', '먹골역'], null]);
    share.rideShareFollow(BUS, '태릉입구');
    await settle();
    assert.deepEqual(calls.map((call) => call.method), ['PUT']);
    assert.deepEqual(calls[0].body.plan.legs[1].stations, ['OO정류장', '중간', '먹골역']);
    assert.deepEqual(calls[0].body.plan.legs[2].stations, ['2715', '2716'], '지하철 역 번호는 그대로');
    calls.length = 0;
    share.rideShareFollow(BUS, '태릉입구');   // 같은 값 · 같은 길이면 다시 안 보낸다
    await settle();
    assert.equal(calls.length, 0);
  } finally { share.rideShare.ended(true); setRideBusStops(null); }

  // 서버 모양에 안 맞으면(400 이 나니) 싣지 않는다 · 다른 길의 목록(길이 다름)은 쓰지 않는다
  for (const stops of [[null, ['하나'], null], [null, ['가', ''], null], [null, ['가', 'x'.repeat(101)], null], [null, Array(301).fill('가'), null], [null, ['가', '나']]]) {
    setRideBusStops(stops);
    assert.equal('stations' in planForServer(BUS).legs[1], false, JSON.stringify(stops).slice(0, 40));
  }
  setRideBusStops([null, Array(300).fill('가'), null]);
  assert.equal(planForServer(BUS).legs[1].stations.length, 300, '300개까지는 싣는다');
  setRideBusStops(null);
});

test('버스 구간 stations: 길에 이미 있는 목록 → 다리 목록 차례로 서버 모양에 처음 맞는 것만 · 둘 다 아니면 칸 없이(틀린 목록을 그대로 실어 400 나지 않게)', async () => {
  const { planForServer, setRideBusStops } = await import('../src/map/liveActivity.ts');
  const busWith = (stations) => ({ arrives: '11:20', legs: [
    { type: 'walk', seconds: 120, from: '집', to: 'OO정류장' },
    { type: 'bus', route: '1224', color: '#5bb025', from: 'OO정류장', to: '먹골역', stations },
  ] });
  const bridged = [null, ['OO정류장', '먹골역']];
  try {
    setRideBusStops(bridged);
    assert.deepEqual(planForServer(busWith([])).legs[1].stations, ['OO정류장', '먹골역'], '빈 목록이면 다리 목록');
    assert.deepEqual(planForServer(busWith(['하나'])).legs[1].stations, ['OO정류장', '먹골역'], '모양이 틀린 목록이면 다리 목록');
    assert.deepEqual(planForServer(busWith([' 가 ', '나'])).legs[1].stations, ['가', '나'], '맞는 목록이 먼저(앞뒤 빈칸 뗌)');
    setRideBusStops(null);
    assert.equal('stations' in planForServer(busWith([])).legs[1], false, '둘 다 아니면 칸 없이');
    assert.equal('stations' in planForServer(busWith('가')).legs[1], false, '목록이 아니어도 칸 없이');
  } finally { setRideBusStops(null); }
});

test('다리 rideBusStops 검사: 목록 속은 null 이나 글 목록만 · 웹은 원본을 보내고 서버 모양 검사는 planForServer 가 한다', async () => {
  const { parseMapMessage } = await import('../src/map/bridge.ts');
  const parse = (data) => parseMapMessage(JSON.stringify({ v: 2, ...data }));
  assert.deepEqual(parse({ type: 'rideBusStops', stops: [null, ['가', '나'], null] }), { type: 'rideBusStops', stops: [null, ['가', '나'], null] });
  assert.deepEqual(parse({ type: 'rideBusStops', stops: [] }), { type: 'rideBusStops', stops: [] });
  for (const stops of [null, 'ab', [['가', 3]], [{}], [[null]]]) assert.equal(parse({ type: 'rideBusStops', stops }), null, JSON.stringify(stops));
});
