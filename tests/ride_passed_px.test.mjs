// 타고 가기 역 목록의 지나온 노선 선 끝(lib/ride-along ridePassedPx — 웹 ride_card · 앱 RideList 가 같이 쓴다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ridePassedPx } from '../web/lib/ride-along.mts';

const stop = (name, marks) => ({kind: 'stop', name, color: '#00a84d', edge: null, off: false, ...(marks ? {marks} : {})});
const mine = slide => [{id: 'm', mine: true, bus: false, ...(slide ? {slide} : {})}];

test('역에 서 있으면 그 역 점까지(줄 40px · 이번 줄 72px)', () => {
  const rows = [stop('가'), stop('나'), stop('다', mine()), stop('라')];
  assert.equal(ridePassedPx({rows, at: 2, ahead: false}), 40 * 2 + 36);
});
test('역 사이를 달리면 열차 그림 자리까지 — 다음 역 점에서 남은 몫만큼 위(56px = 40/2 + 72/2)', () => {
  const rows = [stop('가'), stop('나'), stop('다'), stop('라', mine(0.3 - 1))];
  assert.equal(ridePassedPx({rows, at: 2, ahead: true}), 40 * 3 + 36 - 0.7 * 56);
});
test('탄 열차 그림이 없으면 이번 역(at) 점까지', () => {
  const rows = [stop('가'), stop('나'), stop('다'), stop('라')];
  assert.equal(ridePassedPx({rows, at: 1, ahead: true}), 40 + 20);
});
test('첫 역에 서 있으면 0 — 아직 지나온 선이 없다', () => {
  const rows = [stop('가', mine()), stop('나')];
  assert.equal(ridePassedPx({rows, at: 0, ahead: false}), 0);
});
