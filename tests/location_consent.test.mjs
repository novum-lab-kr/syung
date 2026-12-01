// 위치기반서비스 이용 동의(web/user/location_consent.mts) — 처음이면 묻고 · 동의는 날짜와 함께 기기에 · 취소는 적지 않고 다음에 다시 · 동시에 불러도 시트 하나 · 앱 지도 모드는 앱이 먼저 받았다
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createLocationConsent, LOCATION_CONSENT_KEY, LOCATION_CONSENT_TEXT} from '../web/user/location_consent.mts';

function rig({stored = null, answers = [], appMode = false} = {}) {
  const store = new Map(stored ? [[LOCATION_CONSENT_KEY, stored]] : []);
  let asked = 0;
  const consent = createLocationConsent({appMode, now: () => Date.UTC(2026, 11, 1, 12), storage: {getItem: key => store.get(key) ?? null, setItem: (key, value) => { store.set(key, value); }, removeItem: key => { store.delete(key); }}, ask: async () => { asked++; return answers.shift() ?? false; }});
  return {consent, store, asked: () => asked};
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

test('앱 지도 모드는 앱이 먼저 받았으니 묻지 않고 · 막힌 저장소는 이번 화면 동안만 동의로 둔다', async () => {
  const app = rig({appMode: true});
  assert.equal(await app.consent.ensure(), true);
  assert.equal(app.asked(), 0);
  const blocked = createLocationConsent({appMode: false, now: Date.now, storage: {getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }}, ask: async () => true});
  assert.equal(await blocked.ensure(), true);
  assert.equal(blocked.agreed(), true);
});

test('시트 글은 앱과 같은 글(앱 LocationConsentSheet.tsx 의 글과 한 글자씩)', () => {
  const app = fs.readFileSync(new URL('../app/src/sheets/LocationConsentSheet.tsx', import.meta.url), 'utf8').replace(/\s+/g, ' ');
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
