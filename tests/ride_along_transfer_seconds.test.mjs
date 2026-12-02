// 같은 역 지하철 갈아타기 걷기(web/lib/ride-along.mts transferS) — 서버가 구간에 실어 준 갈아타기 초(transfer)를 여유 없이 쓴다.
// 2026-12-02 22:00 군자 7→5호선(하행 아차산 방면): 분 단위 계획 시각 차 + 여유 1분으로 걷기를 120~183초로 잡아, 남은 초가 「걷기 − 1분」보다 작은
//  하행 5183(줄 eta 120 · 실제 22:01:08 도착 — 사용자가 탐)을 「못 탐」으로 숨기고 「다음 열차 7분 뒤」(5709)만 보였다. 남은 초와 남은 걷기가 같이 줄어
//  남은 걷기 1분 이하가 될 때까지 안 돌아와 「열차 1분 뒤」가 들어오기 직전에야 떴다. 군자 환승 자료 63초(data/journey.json transfer[386])
import test from 'node:test';
import assert from 'node:assert/strict';
import {transferS, waitText} from '../web/lib/ride-along.mts';

const seven = {type: 'ride', line: '7호선', from: '중곡', to: '군자', departs: '21:58', arrives: '21:59', direction: '하행', stops: 1, wait: 0, stations: [439, 386]};
// 계획 시각이 분으로 잘려 21:59 내림 · 22:01 탐(기다림 0) → 옛 셈 2분 + 여유 1분 = 180초
const five = {type: 'ride', line: '5호선', from: '군자', to: '아차산', departs: '22:01', arrives: '22:03', direction: '하행', stops: 1, wait: 0, stations: [386, 387]};
const MISS = '포탈 열면 가능한데… 그럴 거면 집으로 여시죠';

test('서버가 준 갈아타기 초(transfer)가 있으면 여유 없이 그 값', () => {
  assert.equal(transferS(seven, {...five, transfer: 63}), 63);
  assert.equal(transferS(seven, {...five, transfer: 180}), 180, 'defaultTransfer 도 그대로');
  assert.equal(transferS(seven, {...five, transfer: 0}), 0, '0 초도 값이다');
});

test('transfer 칸이 없거나(옛 응답) 수가 아니면 예전 셈 그대로', () => {
  assert.equal(transferS(seven, five), 180);
  assert.equal(transferS(seven, {...five, transfer: null}), 180);
  assert.equal(transferS(seven, {...five, transfer: -5}), 180);
  assert.equal(transferS(seven, {...five, transfer: Number.NaN}), 180);
});

test('군자 재현: transfer 63 이면 곧 올 5183(110초)이 처음부터 탈 열차 · 못 탐 한마디 없음', () => {
  const legs = [seven, {...five, transfer: 63}];
  const walk = transferS(legs[0], legs[1]);
  // 카드가 뜬 때 5183 남은 110초(eta 120 · 22:00:02 받음) · 5709 440초(eta 480 · 21:59:44 받음)
  const said = waitText(legs, 1, walk, [110, 440], 0);
  assert.equal(said.sub, '걸어서 1분 · 열차 2분 뒤 · 다음 7분 뒤');
  assert.notEqual(said.say, MISS);
});

test('군자 재현(고치기 전 모양): 칸이 없는 옛 응답은 예전처럼 5183 을 숨긴다 — 서버 칸이 실려야 고쳐진다', () => {
  const legs = [seven, five];
  const said = waitText(legs, 1, transferS(seven, five), [110, 440], 0);
  assert.equal(said.sub, '걸어서 3분 · 다음 열차 7분 뒤');
  assert.equal(said.say, MISS);
});
