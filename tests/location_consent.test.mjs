// 위치기반서비스 이용 동의(web/user/location_consent.mts) — 처음이면 묻고 · 동의는 날짜와 함께 기기에 · 취소는 동의로 치지 않고(때만 따로 적어) 손으로 쓸 때만 다시 · 동시에 불러도 시트 하나 · 앱 지도 모드는 앱이 먼저 받았다
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createLocationConsent, deviceConsentRecord, LOCATION_CONSENT_KEY, LOCATION_CONSENT_TEXT, LOCATION_DECLINED_KEY, LOCATION_TERMS_VERSION} from '../web/user/location_consent.mts';

function rig({stored = null, answers = [], appMode = false, store = new Map(stored ? [[LOCATION_CONSENT_KEY, stored]] : [])} = {}) {
  const records = [];
  let asked = 0;
  const consent = createLocationConsent({appMode, now: () => Date.UTC(2026, 11, 1, 12), storage: {getItem: key => store.get(key) ?? null, setItem: (key, value) => { store.set(key, value); }, removeItem: key => { store.delete(key); }}, ask: async () => { asked++; const answer = answers.shift() ?? false; if (answer instanceof Error) throw answer; return answer; }, record: appMode ? undefined : entry => { records.push(entry); }});
  return {consent, store, records, asked: () => asked};
}

test('처음이면 시트를 묻고, 동의하면 날짜를 기기에 적어 다시 묻지 않는다', async () => {
  const box = rig({answers: [true]});
  assert.equal(box.consent.agreed(), false);
  assert.equal(await box.consent.ensure(), true);
  assert.equal(box.store.get(LOCATION_CONSENT_KEY), '2026-12-01T12:00:00.000Z');
  assert.equal(await box.consent.ensure(), true);
  assert.equal(box.asked(), 1);
  assert.equal(rig({stored: '2026-12-01T12:00:00.000Z'}).consent.agreed(), true, '다음에 열어도 동의한 기기');
});

test('취소하면 적지 않고 다음에 위치를 쓰려 할 때 다시 묻는다 · 동시에 불러도 시트는 하나', async () => {
  const box = rig({answers: [false, true]});
  const both = await Promise.all([box.consent.ensure(), box.consent.ensure()]);
  assert.deepEqual(both, [false, false]);
  assert.equal(box.asked(), 1);
  assert.equal(box.store.has(LOCATION_CONSENT_KEY), false);
  assert.equal(await box.consent.ensure(), true);
  assert.equal(box.asked(), 2);
});

test('취소한 기기에는 저절로 다시 묻지 않고(다시 열어도) 손으로 위치를 쓸 때만 묻는다 · 동의하면 취소 기억을 지운다', async () => {
  const first = rig({answers: [false]});
  assert.equal(await first.consent.ensureQuietly(), false);
  assert.equal(first.asked(), 1, '첫 방문에는 한 번 묻는다');
  assert.equal(await first.consent.ensureQuietly(), false);
  assert.equal(first.asked(), 1);
  assert.equal(first.store.get(LOCATION_DECLINED_KEY), '2026-12-01T12:00:00.000Z');
  assert.equal(first.store.has(LOCATION_CONSENT_KEY), false, '취소는 동의로 치지 않는다');
  assert.deepEqual(first.records, [], '취소는 서버에 알리지 않는다');
  const again = rig({store: first.store, answers: [true]});   // 새로고침 · 언어 바꾸기
  assert.equal(again.consent.agreed(), false);
  assert.equal(await again.consent.ensureQuietly(), false);
  assert.equal(again.asked(), 0);
  assert.equal(await again.consent.ensure(), true, '내 위치 · 타고 가기');
  assert.equal(again.asked(), 1);
  assert.equal(again.store.has(LOCATION_DECLINED_KEY), false);
  assert.equal(await again.consent.ensureQuietly(), true);
});

test('저절로 묻기: 떠 있는 시트가 있으면 그 답을 같이 받고 · 시트를 못 받은 것 · 철회는 취소로 치지 않는다', async () => {
  const shared = rig({store: new Map([[LOCATION_DECLINED_KEY, '2026-11-30T00:00:00.000Z']]), answers: [true]});
  assert.deepEqual(await Promise.all([shared.consent.ensure(), shared.consent.ensureQuietly()]), [true, true]);
  assert.equal(shared.asked(), 1);
  const broken = rig({answers: [new Error('chunk'), true]});
  assert.equal(await broken.consent.ensureQuietly(), false);
  assert.equal(broken.store.has(LOCATION_DECLINED_KEY), false);
  assert.equal(await broken.consent.ensureQuietly(), true, '다음에 다시 묻는다');
  const withdrawn = rig({stored: '2026-12-01T12:00:00.000Z'});
  withdrawn.consent.withdraw();
  assert.equal(withdrawn.store.has(LOCATION_DECLINED_KEY), false);
});

test('앱 지도 모드는 앱이 먼저 받았으니 묻지 않고 · 막힌 저장소는 이번 화면 동안만 동의로 둔다', async () => {
  const app = rig({appMode: true});
  assert.equal(await app.consent.ensure(), true);
  assert.equal(app.asked(), 0);
  const blocked = createLocationConsent({appMode: false, now: Date.now, storage: {getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }}, ask: async () => true});
  assert.equal(await blocked.ensure(), true);
  assert.equal(blocked.agreed(), true);
});

test('시트 글은 앱과 같은 글(앱 한국어 글 app/src/i18n/ko.ts 와 한 글자씩 — 2026-12-09 다국어로 시트 글이 옮겨 감)', () => {
  const app = fs.readFileSync(new URL('../app/src/i18n/ko.ts', import.meta.url), 'utf8').replace(/\s+/g, ' ');
  for (const line of [LOCATION_CONSENT_TEXT.title, LOCATION_CONSENT_TEXT.body, LOCATION_CONSENT_TEXT.link, LOCATION_CONSENT_TEXT.agree, LOCATION_CONSENT_TEXT.cancel]) assert.ok(app.includes(line), line);
  assert.equal(LOCATION_CONSENT_TEXT.title, '내 위치를 써도 될까요?');
  assert.deepEqual([LOCATION_CONSENT_TEXT.agree, LOCATION_CONSENT_TEXT.cancel], ['동의하고 계속', '취소']);
});

test('동의 철회: 기기의 동의 기록을 지우고 알린다 — 다음에 위치를 쓰면 다시 묻는다 · 앱 지도 모드는 건드리지 않는다', async () => {
  const box = rig({stored: '2026-12-01T12:00:00.000Z', answers: [true]});
  const seen = [];
  box.consent.subscribe(on => seen.push(on));
  box.consent.withdraw();
  assert.equal(box.consent.agreed(), false);
  assert.equal(box.store.has(LOCATION_CONSENT_KEY), false);
  assert.equal(await box.consent.ensure(), true);
  assert.equal(box.asked(), 1, '철회 뒤 첫 위치 쓰기는 다시 동의 시트');
  assert.deepEqual(seen, [false, true]);
  const app = rig({appMode: true});
  app.consent.withdraw();
  assert.equal(app.consent.agreed(), true);
});

// 앱: 동의 시트가 열릴 때 오는 알림(안 함 → 안 함)을 철회로 오인하면 처음 위치 요청이 오류 2 로 끊긴다(PR #231 리뷰)
import {createWithdrawEdge} from '../app/src/map/consentEdge.ts';

test('앱: 처음 위치 요청 → 시트 열림 → 동의는 철회가 아니고, 동의 뒤 철회만 철회다', () => {
  const withdrawn = createWithdrawEdge(false);
  assert.equal(withdrawn(false), false, '시트가 열릴 때(안 함 → 안 함)');
  assert.equal(withdrawn(true), false, '동의');
  assert.equal(withdrawn(true), false);
  assert.equal(withdrawn(false), true, '철회(동의함 → 안 함)');
  assert.equal(withdrawn(false), false, '철회 뒤 시트가 다시 열려도 한 번뿐');
  assert.equal(createWithdrawEdge(true)(false), true, '이미 동의한 기기에서 시작해도 첫 철회를 알아본다');
});

// 서버 기록(2026-12-01 계획서 「위치 동의 서버 기록」): 동의 · 철회를 알리면 로그인 중일 때 user/account.mts 가 POST /api/me/location-consent 로 보낸다
test('서버 기록: 동의는 agree(시각 · 약관 판) · 철회는 withdraw 를 한 번씩 알리고 · 취소는 알리지 않는다', async () => {
  const box = rig({answers: [false, true]});
  await box.consent.ensure();
  assert.deepEqual(box.records, [], '취소');
  await Promise.all([box.consent.ensure(), box.consent.ensure()]);
  await box.consent.ensure();
  assert.deepEqual(box.records, [{action: 'agree', at: '2026-12-01T12:00:00.000Z', termsVersion: '2026-12-01', source: 'web'}], '동시에 불러도 · 이미 동의해도 한 번');
  box.consent.withdraw();
  assert.deepEqual(box.records.at(-1), {action: 'withdraw', at: '2026-12-01T12:00:00.000Z', source: 'web'});
  assert.equal(box.records.length, 2);
  assert.equal(LOCATION_TERMS_VERSION, '2026-12-01');
  assert.match(LOCATION_TERMS_VERSION, /^[0-9A-Za-z._-]{1,32}$/, '서버가 받는 글자');
});

test('서버 기록: 로그인 직후 올릴 기기 동의는 적힌 날짜 그대로 · 약관 판 없이 migrated · 없거나 못 읽으면 보내지 않는다', () => {
  const storage = value => ({getItem: () => value, setItem() {}});
  assert.deepEqual(deviceConsentRecord(storage('2026-11-30T03:04:05.000Z')), {action: 'agree', at: '2026-11-30T03:04:05.000Z', source: 'web', migrated: true});
  assert.equal(deviceConsentRecord(storage(null)), null);
  assert.equal(deviceConsentRecord(storage('엉뚱한 값')), null);
  assert.equal(deviceConsentRecord(null), null);
  assert.equal(deviceConsentRecord({getItem() { throw new Error('blocked'); }, setItem() {}}), null);
});

test('서버 기록: 앱과 같은 약관 판 · 웹은 로그인 중일 때만 보내고 앱 지도 모드는 보내지 않는다', () => {
  const app = fs.readFileSync(new URL('../app/src/map/locationConsent.ts', import.meta.url), 'utf8');
  assert.match(app, /LOCATION_TERMS_VERSION\s*=\s*'2026-12-01'/, '앱과 같은 값');
  const web = fs.readFileSync(new URL('../web/user/location_consent.mts', import.meta.url), 'utf8');
  assert.match(web, /const record = appMode \? undefined :/, '앱 지도 모드는 앱이 보낸다');
  const account = fs.readFileSync(new URL('../web/user/account.mts', import.meta.url), 'utf8');
  assert.match(account, /function sendConsent\(entry:LocationConsentRecord \| null\) \{\n\s*if \(!me \|\| !entry\) return;\n\s*send\('POST', '\.\/api\/me\/location-consent', entry\)\.catch/, '로그인 중일 때만 · 실패는 조용히');
  assert.match(account, /if \(me\) \{ countUse\('open'\); sendConsent\(browserDeviceConsentRecord\(\)\);/, '로그인 상태를 안 뒤 기기 동의를 한 번');
});

test('본체의 위치 켜기: 손으로 누르면 취소한 기기에도 묻고, 다시 열려 타고 가기를 이어 갈 때는 묻지 않고 위치 없이 이어 간다', async () => {
  const source = fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8');
  const wrapper = source.split('\n').find(line => line.startsWith('{const trigger=geolocate.trigger.bind(geolocate);'));
  assert.match(source, /try\{ridingOn=true;rideAlong\.resume\(resumed\)\}catch.*finally\{ridingOn=false\}/);
  const press = async (ridingOn, answer) => {
    const box = rig({store: new Map([[LOCATION_DECLINED_KEY, '2026-12-01T12:00:00.000Z']]), answers: [answer]});
    const seen = {asked: 0, on: 0, refused: 0}, geolocate = {trigger: () => { seen.on++; return true; }};
    new Function('geolocate', 'locationConsent', 'ridingOn', 'locationRefused', 'autoLocating', 'locateZoom', 'LOCATE_ZOOM', 'compass', wrapper)(geolocate, box.consent, ridingOn, () => { seen.refused++; }, false, () => {}, 16, null);
    geolocate.trigger();
    await new Promise(setImmediate);
    return {...seen, asked: box.asked()};
  };
  assert.deepEqual(await press(false, true), {asked: 1, on: 1, refused: 0});
  assert.deepEqual(await press(true, true), {asked: 0, on: 0, refused: 1});
});
