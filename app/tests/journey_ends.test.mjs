// 길찾기 양 끝의 셈(src/sheets/journeyEnds.ts): 빠진 끝 고르기 · 위치 동의 철회 때 기기에서 받은 좌표만 비우기. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';

const { forgetLive, forgetLiveMemory, missingEnd, ticketGap } = await import('../src/sheets/journeyEnds.ts');
const { heldSearch } = await import('../src/sheets/shopsCover.ts');

const LIVE = { lat: 37.5586, lng: 126.9216, name: '내 위치', live: true }, WORK = { lat: 37.4995, lng: 127.029, name: '회사' };
const memory = (picked, back = null) => ({ plans: [{ minutes: 47 }], selected: 0, opened: true, from: '내 위치', to: '회사', when: { kind: 'now' }, tab: 'all', picked, back });

test('빠진 끝: 내 위치를 모르면 출발, 맞바꿔 도착이 비면 도착, 둘 다 있으면 없음', () => {
  assert.equal(missingEnd(null, WORK), 'from');
  assert.equal(missingEnd(WORK, null), 'to');
  assert.equal(missingEnd(null, null), 'to');
  assert.equal(missingEnd(LIVE, WORK), null);
});

test('철회: 기기에서 받은 끝만 비운다 — 맞바꿔 도착에 간 것도, 저장한 출발지는 이름이 「내 위치」여도 남긴다', () => {
  assert.deepEqual(forgetLive({ from: LIVE, to: WORK }), { from: null, to: WORK });
  assert.deepEqual(forgetLive({ from: WORK, to: LIVE }), { from: WORK, to: null });
  const saved = { lat: 37.5, lng: 127, name: '내 위치' };
  assert.deepEqual(forgetLive({ from: saved, to: WORK }), { from: saved, to: WORK });
});

test('철회: 지난 검색의 기억에서는 좌표만 비우고 나온 경로 · 이름은 둔다(찾기 직전 화면의 것까지)', () => {
  const back = { routeBack: null, trail: null, origin: null, kept: { place: LIVE, text: '내 위치' } };
  const before = memory({ from: LIVE, to: WORK }, back), after = forgetLiveMemory(before);
  assert.equal(JSON.stringify(after).includes('37.5586'), false);
  assert.deepEqual([after.plans, after.from, after.to, after.back.kept.text], [before.plans, '내 위치', '회사', '내 위치']);
  assert.equal(before.picked.from, LIVE);   // 받은 것은 고치지 않는다
  assert.equal(forgetLiveMemory(null), null);
});

test('승차권 등록: 맞바꾼 내 위치가 철회로 비면 도착을, 출발이 비면 지금처럼 출발을 다시 고르라고 한다', () => {
  const after = forgetLive({ from: WORK, to: LIVE });
  assert.deepEqual(after, { from: WORK, to: null });
  assert.equal(ticketGap(after.from), 'journey.noEnd');
  assert.equal(ticketGap(null), 'journey.noStart');
});

test('가게 목록이 가린 검색에도 표시가 남아 철회 때 알아본다', () => {
  assert.equal(heldSearch({ which: 'to', query: '', fixed: { end: 'from', name: '내 위치' } }, LIVE, false, null).place.live, true);
});
