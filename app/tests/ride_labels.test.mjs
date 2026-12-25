// 잠금 화면 외국어 이름(2026-12-24 사용자 「언어변경했을때 한글로 나오는게 아직있는것같아」): 시작 값 · 버스 내릴 곳 · 맡기기 본문(PUT /api/ride/activity)이 같은 표시 이름을 쓴다.
// 원문 칸(to · from · toward · route)은 그대로 · 한국어면 Label 칸이 없다 · 위치 공유가 보내는 길에는 Label 을 싣지 않는다.
// 앱 언어는 모듈을 처음 읽을 때 정해지니 언어마다 자식 프로세스 하나로 실제 webLang · liveActivity · androidRide 를 돌린다(바깥만 가짜). 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const childLang = process.env.SYUNG_TEST_LANG;
const HANGUL = /[가-힣]/;
const GOAL = '광화문 교보문고';
const BUS = { type: 'bus', route: '65남양주', from: '역삼초교', to: '세종문화회관', toward: '상계동', departs: '08:10', arrives: '08:30' };
const PLAN = { arrives: '23:59', legs: [{ type: 'walk', seconds: 300 }, { type: 'ride', line: '2호선', from: '선릉', to: '교대', stations: [220, 221, 222, 223], departs: '08:00', arrives: '08:05' }, BUS, { type: 'walk', seconds: 60 }] };
const GOAL_KEY = 'syung.ride-goal';
const ON_BUS = { leg: 2, step: 'ride', trainNo: null, alightAt: null };

async function rideNames(tag) {
  const card = { now: null, ended: [] };
  const fake = globalThis.fakeRide = {
    os: 'ios',
    box: new Map(),
    modules: {
      LiveActivity: {
        isEnabled: () => true,
        async start(destination, state) { card.now = { state: 'active', destination, ...JSON.parse(state) }; return { id: 'act-1', ended: [] }; },
        async update(title, arrivalAt, arrivalName) { if (title !== null) card.now.title = title; if (arrivalAt !== null) Object.assign(card.now, { arrivalAt, arrivalName }); },
        async end() { card.now = null; return []; },
        status: () => card.now,
        addListener(event, listener) { fake[event] = listener; return { remove() {} }; },
      },
      StopAlarm: { isSupported: () => true, permission: () => 'granted', requestPermission: async () => true, ring: async () => true, stop() {}, setPrefs() {}, pushToken: async () => 'fcm-token', setRide() {} },
    },
  };
  const stubs = {
    'expo-localization': `export const getLocales = () => [{ languageTag: '${tag}' }];`,
    'expo-secure-store': 'export const getItem = (key) => globalThis.fakeRide.box.get(key) ?? null; export const setItem = (key, value) => { globalThis.fakeRide.box.set(key, value); }; export const setItemAsync = async () => undefined;',
    'expo-crypto': "export const randomUUID = () => '11111111-2222-4333-8444-000000000001';",
    expo: 'export const requireOptionalNativeModule = (name) => globalThis.fakeRide.modules[name] ?? globalThis.fakeRide.modules.StopAlarm;',
    'react-native': 'export const Platform = { get OS() { return globalThis.fakeRide.os; } }; export const AppState = { currentState: "active", addEventListener: () => ({ remove() {} }) };',
    react: 'export const useSyncExternalStore = () => true;',
    '../config': "export const SERVER_ORIGIN = 'https://test.invalid';",
  };
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier in stubs) return { url: `stub:${specifier}`, shortCircuit: true };
      if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
        const typed = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.startsWith('stub:')) return { format: 'module', source: stubs[url.slice(5)], shortCircuit: true };
      return nextLoad(url, context);
    },
  });
  const puts = [];
  globalThis.fetch = async (url, init) => {
    if (init.method === 'PUT') puts.push(JSON.parse(init.body));
    return new Response(init.method === 'PUT' ? '{"ok":true,"readKey":"key"}' : null, { status: init.method === 'PUT' ? 200 : 204 });
  };
  globalThis.require = createRequire(new URL('../src/i18n/names.ts', import.meta.url));   // names.ts · webLang.ts 는 Metro 처럼 require 로 표를 읽는다
  await import('../src/i18n/webLang.ts');
  const { LANG } = await import('../src/i18n/t.ts');
  const live = await import('../src/map/liveActivity.ts');
  const android = await import('../src/map/androidRide.ts');
  const { busLabel, learnPlaces, noteSpot, placeLabel } = await import('../../web/lib/place-name.mts');
  const settle = async () => { for (let round = 0; round < 12; round++) await new Promise((resolve) => setImmediate(resolve)); };
  const view = { title: 'card', sub: '', image: '', detour: false, flip: false, following: true };
  // 목적지 to 로 하나 띄워 맡긴 뒤 치운다 → 시작 값의 목적지 · 버스에 탔을 때 이름 · 맡긴 본문
  async function ride(plan, to, after = async () => undefined) {
    live.followRideCard(view, plan, to);
    await settle();
    const destination = card.now.destination;
    fake.onPushToken({ activityId: 'act-1', token: 'aa' });
    live.followRideLeg(ON_BUS);
    await settle();
    const got = { destination, arrivalName: card.now.arrivalName, body: puts.at(-1), extra: await after(), kept: fake.box.get(GOAL_KEY) };
    live.endRideActivity();
    live.followRideLeg(null);
    await settle();
    return got;
  }

  const main = await ride(PLAN, GOAL, async () => {
    // 서버가 받은 이름 그대로 시각을 고쳐 보냈다 — 웹이 시각을 못 줘도 그 시각을 둔다
    const { toLabel = BUS.to } = puts.at(-1).plan.legs[2];
    Object.assign(card.now, { arrivalAt: 1234, arrivalName: toLabel });
    live.followRideLeg(ON_BUS);
    await settle();
    return card.now.arrivalAt;
  });
  const bad = (name) => ride({ ...PLAN, legs: PLAN.legs.map((leg) => (leg.type === 'bus' ? { ...leg, from: name, to: name, toward: name, route: name } : leg)) }, name);
  const odd = { long: await bad('가'.repeat(150)), blank: await bad('  '), control: await bad('가\n나') };
  const goals = {};
  for (const to of ['서울숲', '서울숲역', '고속터미널역', '강남역 스타벅스']) goals[to] = (await ride(PLAN, to)).destination;

  // 앱이 새로 떴을 때 남아 있던, 서버가 도착으로 끝낸 활동을 그 목적지로 알아보나
  let arrivals = 0;
  live.onServerArrival(() => { arrivals += 1; });
  const resumed = (destination) => {
    arrivals = 0;
    live.forgetServerArrival();
    card.now = { state: 'ended', step: 'done', destination };
    live.resumeRideActivity(GOAL);
    return arrivals;
  };
  const ended = { raw: resumed(GOAL), label: resumed(main.destination), other: resumed('서울숲') };

  // 명소: 목록이 온 뒤 띄우면 번역된 이름 · 앱이 새로 떠 목록이 아직 없어도(장부를 비움) 띄울 때 적은 이름으로 그 활동을 알아본다
  const PALACE = '창덕궁', at = { lat: 37.5794, lng: 126.991 };
  learnPlaces('sights', [{ name: PALACE, ...at, i18n: { [LANG]: { name: 'Official Palace' } } }]);
  noteSpot(PALACE, at);
  const palace = await ride({ ...PLAN, legs: PLAN.legs.map((leg) => (leg.type === 'bus' ? { ...leg, to: PALACE } : leg)) }, PALACE);
  const dropped = [fake.box.get(GOAL_KEY)];   // 그만두면(로그아웃도 같은 함수) 비운다
  live.followRideCard(view, PLAN, PALACE);
  await settle();
  live.followRideCard({ ...view, done: true }, PLAN, PALACE);   // 도착 카드를 닫을 때도 비운다
  await settle();
  const arrivedKept = fake.box.get(GOAL_KEY);
  live.followRideCard(null, null, '');
  await settle();
  dropped.push(fake.box.get(GOAL_KEY));
  learnPlaces('sights', []);
  if (palace.kept) fake.box.set(GOAL_KEY, palace.kept);   // 끝내지 못한 채 앱이 꺼졌다 새로 뜬 것
  arrivals = 0;
  live.forgetServerArrival();
  card.now = { state: 'ended', step: 'done', destination: palace.destination };
  live.resumeRideActivity(PALACE);
  const sight = { destination: palace.destination, stop: palace.arrivalName, body: palace.body, kept: palace.kept, arrivedKept, dropped, arrivals, sound: placeLabel(PALACE) };

  fake.os = 'android';
  const count = puts.length;
  android.followAndroidRide(view, PLAN, GOAL);
  await settle();
  android.followAndroidLeg(ON_BUS);
  await settle();
  const androidPuts = puts.slice(count);
  android.followAndroidRide(null, null, '');
  await settle();
  return { lang: LANG, main, sight, odd, goals, ended, androidPuts, shared: live.planForServer(PLAN),
    web: { goal: placeLabel(GOAL), from: placeLabel(BUS.from), to: placeLabel(BUS.to), toward: placeLabel(BUS.toward), route: busLabel(BUS.route) } };
}

if (childLang) {
  process.stdout.write(JSON.stringify(await rideNames(childLang)), () => process.exit(0));
} else {
  const run = (lang) => {
    const env = { ...process.env, SYUNG_TEST_LANG: lang };
    delete env.NODE_TEST_CONTEXT;   // 시험 실행기 밖의 보통 실행으로
    return JSON.parse(execFileSync(process.execPath, ['--no-warnings', fileURLToPath(import.meta.url)], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
  };
  const labelKeys = (body) => [body, ...body.plan.legs].flatMap((part) => Object.keys(part).filter((key) => key.endsWith('Label')));
  const raw = ({ from, to, toward, route }) => ({ from, to, toward, route });

  for (const lang of ['en', 'ja', 'zh-Hans', 'zh-Hant']) {
    const got = run(lang), { main, web } = got;
    test(`${lang}: 명소가 목적지면 잠금 화면 · 맡기기에 번역된 이름, 같은 이름의 정류장은 소리대로, 새로 뜬 앱도 도착을 알아본다`, () => {
      const { sight } = got;
      assert.equal(sight.destination, 'Official Palace');
      assert.equal(sight.body.toLabel, 'Official Palace');
      assert.equal(sight.body.to, '창덕궁');
      assert.equal(sight.stop, sight.sound);
      assert.equal(sight.arrivals, 1);
      assert.equal(sight.kept, JSON.stringify(['창덕궁', 'Official Palace']));
      assert.equal(sight.arrivedKept, sight.kept);
      assert.deepEqual(sight.dropped, ['null', 'null']);   // 끝나면 목적지가 기기에 남지 않는다
    });
    test(`${lang}: 시작 값 · 버스 내릴 곳 · 맡기기 본문이 같은 표시 이름이고 원문 칸은 그대로다`, () => {
      assert.equal(got.lang, lang);
      assert.equal(main.destination, web.goal);
      assert.equal(main.arrivalName, web.to);
      assert.doesNotMatch(main.destination + main.arrivalName, HANGUL);
      for (const body of [main.body, ...got.androidPuts]) {
        const [, train, bus] = body.plan.legs;
        assert.deepEqual([body.to, body.toLabel, body.lang], [GOAL, web.goal, lang]);
        assert.deepEqual(raw(bus), raw(BUS));
        assert.deepEqual([bus.fromLabel, bus.toLabel, bus.towardLabel, bus.routeLabel], [web.from, web.to, web.toward, web.route]);
        assert.ok(!Object.keys(train).some((key) => key.endsWith('Label')));   // 열차 구간은 서버가 번역표로 바꾼다
      }
      assert.ok(got.androidPuts.length >= 2);   // 바로잡기에도 다시 싣는다
    });
    test(`${lang}: 서버가 표시 이름으로 고쳐 보낸 시각을 같은 역의 시각으로 알아본다`, () => { assert.equal(main.extra, 1234); });
    test(`${lang}: 업데이트 전에 띄운 활동(원문 목적지)의 도착도, 새 활동의 도착도 알아본다`, () => { assert.deepEqual(got.ended, { raw: 1, label: 1, other: 0 }); });
    test(`${lang}: 200자를 넘거나 비거나 줄바꿈이 든 이름은 칸을 뺀다`, () => {
      assert.deepEqual([labelKeys(got.odd.blank.body), labelKeys(got.odd.control.body)], [[], []]);
      for (const { body, destination, arrivalName } of Object.values(got.odd)) {
        for (const part of [body, ...body.plan.legs]) for (const key of labelKeys({ ...part, plan: { legs: [] } })) assert.ok(part[key].length <= 200);
        assert.deepEqual([destination, arrivalName], [body.toLabel ?? body.to, body.plan.legs[2].toLabel ?? body.plan.legs[2].to]);   // 뺀 이름은 서버처럼 원문으로
      }
      if (!lang.startsWith('ja')) assert.deepEqual(labelKeys(got.odd.long.body), []);   // 로마자로 200자를 넘는다
    });
    test(`${lang}: 위치 공유가 보내는 길에는 Label 이 없다`, () => { assert.deepEqual(labelKeys({ plan: got.shared }), []); });
  }

  test('목적지가 우리 역이면 역 이름 번역(서버 services/i18n.py place 와 같다) · 「역」이 겹치지 않는다', () => {
    assert.deepEqual(run('en').goals, { 서울숲: 'Seoul-forest', 서울숲역: 'Seoul-forest Station', 고속터미널역: 'Express Bus Terminal Station', '강남역 스타벅스': run('en').goals['강남역 스타벅스'] });
    assert.deepEqual([run('zh-Hans').goals.서울숲역, run('zh-Hans').goals.고속터미널역], ['首尔林站', '高速巴士客运站']);
    assert.doesNotMatch(run('en').goals['강남역 스타벅스'], HANGUL);
  });

  test('ko: 글자도 맡기기 본문도 전과 같다(Label 칸 없음)', () => {
    const got = run('ko');
    assert.deepEqual([got.main.destination, got.main.arrivalName, got.main.extra, got.ended], [GOAL, BUS.to, 1234, { raw: 1, label: 1, other: 0 }]);
    for (const body of [got.main.body, ...got.androidPuts]) assert.deepEqual([body.to, labelKeys(body), raw(body.plan.legs[2])], [GOAL, [], raw(BUS)]);
    assert.deepEqual(got.goals, { 서울숲: '서울숲', 서울숲역: '서울숲역', 고속터미널역: '고속터미널역', '강남역 스타벅스': '강남역 스타벅스' });
  });
}
