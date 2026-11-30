// 타고 가기 이어 가기(web/lib/ride_resume.mts): 적은 글 되읽기 · 모양 검사 · 만료
import test from 'node:test';
import assert from 'node:assert/strict';
import {saveRide, loadRide, plannedArrivalMs, RIDE_SAVE_KEY, RIDE_SAVE_MAX_MS, RIDE_SAVE_LATE_MS} from '../web/lib/ride_resume.mts';

// localStorage 와 같은 꼴의 가짜 저장소
function memoryStore() {
  const items = new Map();
  return {items, getItem: key => items.get(key) ?? null, setItem: (key, value) => { items.set(key, String(value)) }, removeItem: key => { items.delete(key) }};
}
const walk = {type: 'walk', seconds: 200, metres: 100, to: '서울', path: [[126.97, 37.55], [126.971, 37.555]]};
const ride = {type: 'ride', line: '1호선', from: '서울', to: '시청', departs: '17:01', arrives: '17:03', stops: 1, wait: 60, direction: '상행', stations: [104, 1]};
const walkOut = {type: 'walk', seconds: 210, metres: 200, from: '시청', path: [[126.977, 37.566], [126.978, 37.5665]]};
// 2026-11-30 16:55(서울 시각과 상관없이 이 기기 시각 기준으로 만든다)
const started = new Date(2026, 10, 30, 16, 55).getTime();
const saved = (over = {}) => ({plan: {arrives: '17:07', legs: [walk, ride, walkOut]}, toName: '시청', at: 2, startedMs: started, train: '1호선:0126', boardedMs: started + 360_000,
  missed: ['0124'], waitFrom: {s: 40, at: started + 200_000}, journey: {sel: 0}, ...over});

test('적은 것을 그대로 되읽는다 · null 로 적으면 지운다', () => {
  const store = memoryStore();
  saveRide(store, saved());
  assert.ok(store.items.has(RIDE_SAVE_KEY));
  assert.deepEqual(loadRide(store, started + 400_000), saved());
  saveRide(store, null);
  assert.equal(store.items.has(RIDE_SAVE_KEY), false);
  assert.equal(loadRide(store, started), null);
});

test('저장소가 없거나 던지면 이어 가기만 못 한다', () => {
  assert.equal(loadRide(null, started), null);
  saveRide(null, saved());
  const broken = {getItem() { throw new Error('막힘') }, setItem() { throw new Error('가득') }, removeItem() { throw new Error('막힘') }};
  assert.doesNotThrow(() => saveRide(broken, saved()));
  assert.equal(loadRide(broken, started), null);
});

test('모양이 틀리면 버리고 지운다', () => {
  const bad = [
    'not json', 'null', JSON.stringify({...saved(), v: 2}),
    JSON.stringify({v: 1, ...saved({plan: {arrives: '17:07', legs: []}})}),
    JSON.stringify({v: 1, ...saved({toName: 3})}),
    JSON.stringify({v: 1, ...saved({at: 1.5})}), JSON.stringify({v: 1, ...saved({at: -1})}),
    JSON.stringify({v: 1, ...saved({train: 126})}), JSON.stringify({v: 1, ...saved({missed: [1]})}),
    JSON.stringify({v: 1, ...saved({waitFrom: null})}), JSON.stringify({v: 1, ...saved({boardedMs: 'x'})}),
  ];
  for (const raw of bad) {
    const store = memoryStore();
    store.setItem(RIDE_SAVE_KEY, raw);
    assert.equal(loadRide(store, started + 60_000), null, raw.slice(0, 60));
    assert.equal(store.items.has(RIDE_SAVE_KEY), false, raw.slice(0, 60));
  }
});

test('단계 차례는 경로 안(걷기 1 · 타기 2 단계 — 도착 단계는 적지 않는다)', () => {
  const store = memoryStore();
  for (const at of [0, 1, 2, 3]) { saveRide(store, saved({at})); assert.equal(loadRide(store, started + 60_000)?.at, at) }
  saveRide(store, saved({at: 4}));
  assert.equal(loadRide(store, started + 60_000), null);
});

test('만료: 출발한 지 6시간 · 계획 도착 1시간 넘음 · 앞날의 시작', () => {
  const store = memoryStore();
  const arrival = plannedArrivalMs('17:07', started);
  saveRide(store, saved());
  assert.ok(loadRide(store, arrival + RIDE_SAVE_LATE_MS));
  assert.equal(loadRide(store, arrival + RIDE_SAVE_LATE_MS + 1), null);
  saveRide(store, saved({plan: {arrives: '', legs: [walk, ride, walkOut]}}));   // 도착 시각을 모르면 6시간만 본다
  assert.ok(loadRide(store, started + RIDE_SAVE_MAX_MS));
  assert.equal(loadRide(store, started + RIDE_SAVE_MAX_MS + 1), null);
  saveRide(store, saved());
  assert.equal(loadRide(store, started - 1), null);
});

test('계획 도착 시각: 출발한 날 그 시각 · 자정을 넘으면 다음 날', () => {
  assert.equal(plannedArrivalMs('17:07', started), new Date(2026, 10, 30, 17, 7).getTime());
  const lateNight = new Date(2026, 10, 30, 23, 50).getTime();
  assert.equal(plannedArrivalMs('0:20', lateNight), new Date(2026, 11, 1, 0, 20).getTime());
  assert.equal(plannedArrivalMs('도착', started), null);
});
