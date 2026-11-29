// 타고 가기 걷기 시간을 서버 값에 맞추기(2026-11-28 사용자 「웹을 맞추기」 · 잰 걸음은 「비율로」 · lib/ride-along walkAccessS · walkLeftS · walkLeftM · boardWalkS · measuredPace · walkPaceRatio)
// 서버(server/services/journey_graph.py): 걷기 seconds · metres 는 OSRM 표, path 는 따로 다시 잰 선이라 길이가 다르다.
// 땅 위 ↔ 승강장 90초(STATION_ACCESS)는 지하철 바로 앞뒤 걷기(출발 · 도착 역 걷기 · 지하철 ↔ 버스 갈아타기 · 경유지 앞뒤 역 걷기)에 들어 있다(2026-11-29 syung#192 — 전엔 갈아타기 · 경유지 역 걷기에만)
import test from 'node:test';
import assert from 'node:assert/strict';
import { STATION_ACCESS_S, boardWalkS, pathLength, spliceWalk, measuredPace, walkAccessS, walkLeftM, walkLeftS, walkLengthM, walkOverByTime, walkPaceRatio, walkSub } from '../web/lib/ride-along.mts';

const WEST = [126.9770, 37.5660], MID = [126.97813, 37.5660], EAST = [126.97926, 37.5660];   // 서→동 약 200m(가운데 약 100m)
const ride = (extra = {}) => ({type: 'ride', line: '1호선', from: '서울역', to: '시청', departs: '08:10', arrives: '08:12', direction: '상행', stops: 1, wait: 120, stations: [150, 151], ...extra});
const bus = {type: 'bus', route: '472', from: '서울역', to: '시청', departs: '08:20', arrives: '08:30', toward: '시청', stops: 3, wait: 60, path: [EAST, [126.98, 37.567]]};
// 서울역 1번 출구 예: 서버 96m · 걷기 80초 + 승강장 90초 = 170초(길찾기 카드 「3분 · 100m」) — 그린 길은 약 200m
const toExit = (extra = {}) => ({type: 'walk', seconds: 80 + 90, metres: 96, exit: '1', label: '서울역 1번 출구까지', path: [WEST, MID, EAST], ...extra});

test('출발 역 걷기: 서버 seconds 에 승강장 90초가 있다 — 처음엔 길찾기 카드와 같은 분 · 거리 · 90초는 한 번만', () => {
  const legs = [toExit(), ride()], full = walkLengthM(legs[0]);
  assert.equal(walkAccessS(legs, 0), STATION_ACCESS_S);
  assert.equal(walkLeftS(legs, 0, full), 170, '처음엔 서버 seconds 그대로');
  assert.equal(walkSub(walkLeftM(legs, 0, full), walkLeftS(legs, 0, full)), '100m · 3분', '길찾기 카드 「3분 · 100m」 와 같다');
  assert.ok(Math.abs(walkLeftS(legs, 0, full / 2) - (40 + 90)) < 1e-9, '걷는 80초의 반 + 90초');
  assert.equal(boardWalkS(legs, 0, full), 170, '타는 곳까지도 서버 seconds 그대로 — 90초를 다시 더하지 않는다');
});

test('도착 역 걷기: 서버 seconds 에 승강장 90초가 있다 — 처음엔 카드와 같고 90초는 한 번만', () => {
  const end = {type: 'walk', seconds: 60 + 90, metres: 72, exit: '2', label: '시청역 2번 출구에서 목적지까지', path: [WEST, EAST]};
  const legs = [ride(), end], full = walkLengthM(end);
  assert.equal(walkAccessS(legs, 1), STATION_ACCESS_S);
  assert.equal(walkLeftS(legs, 1, full), 150, '처음엔 서버 seconds 그대로');
  assert.equal(walkSub(walkLeftM(legs, 1, full), walkLeftS(legs, 1, full)), '70m · 3분', '길찾기 카드 「3분」 과 같다');
  assert.ok(Math.abs(walkLeftS(legs, 1, full / 2) - (30 + 90)) < 1e-9, '걷는 60초의 반 + 90초');
});

test('그린 길 길이 ≠ 서버 metres: 남은 몫은 그린 길로 재고 시간 · 거리는 서버 값에 그 몫을 곱한다', () => {
  const legs = [toExit(), ride()], full = walkLengthM(legs[0]);
  assert.ok(Math.abs(full - pathLength(legs[0].path)) < 1e-9 && full > 150, '전체 길이는 그린 길(약 200m — 서버 96m 와 다르다)');
  assert.ok(Math.abs(walkLeftS(legs, 0, full / 2) - (40 + 90)) < 1e-9, '반 남음 = 걷는 80초의 반 + 승강장 90초');
  assert.ok(Math.abs(walkLeftM(legs, 0, full / 2) - 48) < 1e-9, '반 남음 = 96m 의 반');
  assert.equal(walkLeftS(legs, 0, full * 3), 170, '남은 길이 전체보다 길게 잡혀도 서버 seconds 를 넘지 않는다');
  assert.equal(walkLeftS(legs, 0, 0), STATION_ACCESS_S, '남은 길 0 이면 승강장 90초만');
});

test('지하철 ↔ 버스 갈아타기 걷기: 서버 seconds 에 90초가 있다 — 걷는 몫만 줄고 90초는 남긴다', () => {
  const transfer = {type: 'walk', seconds: 90 + 120, metres: 144, exit: '3', label: '서울역에서 서울역 정류장으로', path: [WEST, MID, EAST]};
  const legs = [ride(), transfer, bus], full = walkLengthM(transfer);
  assert.equal(walkAccessS(legs, 1), STATION_ACCESS_S);
  assert.equal(walkLeftS(legs, 1, full), 210, '처음엔 서버 seconds 그대로');
  assert.ok(Math.abs(walkLeftS(legs, 1, full / 2) - (60 + 90)) < 1e-9, '걷는 120초의 반 + 90초');
  assert.equal(walkAccessS([bus, transfer, ride()], 1), STATION_ACCESS_S, '버스 → 지하철도 같다');
  assert.equal(boardWalkS([bus, transfer, ride()], 1, 0), STATION_ACCESS_S, '타는 곳까지는 서버가 넣은 90초만 — 두 번 더하지 않는다');
});

test('경유지: 좌표 경유지 앞뒤 역 걷기 · 경유지 역에서 목적지까지 걷기에 90초가 있다', () => {
  const toVia = {type: 'walk', seconds: 90 + 100, metres: 120, exit: '2', label: '시청역 2번 출구에서 경유지까지', path: [WEST, MID]};
  const fromVia = {type: 'walk', seconds: 90 + 40, metres: 48, exit: '1', label: '을지로입구역 1번 출구까지', path: [MID, EAST]};
  const legs = [ride(), toVia, fromVia, ride({from: '을지로입구', to: '강남'})];
  assert.equal(walkAccessS(legs, 1), STATION_ACCESS_S, '역 → 경유지');
  assert.equal(walkAccessS(legs, 2), STATION_ACCESS_S, '경유지 → 역');
  assert.equal(walkLeftS(legs, 2, walkLengthM(fromVia)), 130, '처음엔 서버 seconds 그대로');
  assert.equal(boardWalkS(legs, 2, walkLengthM(fromVia)), 130, '타는 곳까지 90초를 다시 더하지 않는다');
  const viaOn = {type: 'walk', seconds: 90 + 250, metres: 300, exit: '2', label: '시청역 2번 출구에서 목적지까지', path: [WEST, EAST]};
  assert.equal(walkAccessS([ride(), viaOn], 1), STATION_ACCESS_S, '경유지 역에서 목적지까지(표)');
  assert.equal(walkAccessS([ride(), {...viaOn, direct: true, label: '목적지까지 걸어서'}], 1), STATION_ACCESS_S, '…다시 잰 걷기(direct)');
});

test('90초가 없는 걷기: 정류장끼리 · 정류장 ↔ 좌표 · 걷기만 · 다시 찾은 걷기', () => {
  const end = {type: 'walk', seconds: 250, metres: 300, exit: '2', label: '시청역 2번 출구에서 목적지까지', path: [WEST, EAST]};
  assert.equal(walkAccessS([bus, {...end, label: '시청 정류장에서 서울역 정류장으로'}, bus], 1), 0, '정류장끼리');
  assert.equal(walkAccessS([bus, {...end, label: '시청 정류장에서 목적지까지'}], 1), 0, '정류장 → 목적지');
  assert.equal(walkAccessS([{...end, label: '서울역 정류장까지'}, bus], 0), 0, '출발 → 정류장');
  assert.equal(walkAccessS([{...end, direct: true, label: '목적지까지 걸어서'}], 0), 0, '걷기만');
  const throughVia = [{...end, direct: true, label: '경유지까지 걸어서'}, {...end, label: '시청역 2번 출구까지'}, ride()];
  assert.equal(walkAccessS(throughVia, 0), 0, '출발 → 좌표 경유지 걷기만(지하철과 붙지 않음)');
  const plan = {arrives: '08:30', minutes: 20, walkMinutes: 4, legs: [ride(), {...end, direct: true, label: '목적지까지 걸어서'}]};
  const again = spliceWalk(plan, 1, {seconds: 200, metres: 240, path: [MID, EAST], exit: '', label: '목적지까지 걸어서', to: null}, {goal: true}, new Date(2026, 10, 28, 8, 20));
  assert.equal(walkAccessS(again.legs, 1), 0, '다시 찾은 걷기(서버 walk=1)는 승강장 시간을 넣지 않는다');
});

test('기다리기 카드 · 시각으로 끝내기: 서버가 안 넣은 승강장 시간만 더한다', () => {
  const legs = [toExit(), ride()];
  assert.equal(boardWalkS(legs, 0, walkLengthM(legs[0])), 80 + STATION_ACCESS_S, '출발 걷기 + 승강장 — 서버 seconds 안의 90초 한 번');
  const rerouted = [toExit({again: true, seconds: 80}), ride()];
  assert.equal(boardWalkS(rerouted, 0, walkLengthM(rerouted[0])), 80 + STATION_ACCESS_S, '다시 찾은 걷기(서버 walk=1 — 90초 없음)는 웹이 더한다');
  const since = new Date(2026, 10, 28, 8, 20).getTime(), at = (sec) => new Date(since + sec * 1000);
  const via = [ride({arrives: '08:00'}), {type: 'walk', seconds: 90 + 60, metres: 72, direct: true, label: '목적지까지 걸어서', path: [WEST, EAST]}];
  assert.equal(walkOverByTime(via, 1, at(149), '08:05', since), false);
  assert.equal(walkOverByTime(via, 1, at(150), '08:05', since), true, '경유지 역 걷기는 서버 seconds 안에 이미 90초가 있어 더하지 않는다');
  const end = [ride({arrives: '08:00'}), {type: 'walk', seconds: 60 + 90, metres: 72, label: '시청역 2번 출구에서 목적지까지', path: [WEST, EAST]}];
  assert.equal(walkOverByTime(end, 1, at(149), '08:05', since), false, '도착 역 걷기도 서버 seconds(60 + 90초) 그대로');
  assert.equal(walkOverByTime(end, 1, at(150), '08:05', since), true, '90초를 다시 더하지 않는다');
  const again = [ride({arrives: '08:00'}), {type: 'walk', seconds: 60, metres: 72, again: true, label: '목적지까지 걸어서', path: [WEST, EAST]}];
  assert.equal(walkOverByTime(again, 1, at(149), '08:05', since), false, '다시 찾은 걷기는 60 + 웹이 더한 90초');
  assert.equal(walkOverByTime(again, 1, at(150), '08:05', since), true);
});

// 그린 길 위 자리(m)를 초마다 적은 잰 걸음 기록 — speed m/s 로 sec 초 동안
const walkTrack = (speed, sec) => Array.from({length: sec + 1}, (_, step) => ({t: step * 1000, at: speed * step}));

test('잰 걸음 비율: 계획 빠르기로 걸으면 길찾기 카드와 같은 분 · 2배 빠르면 절반 · 15초 전엔 1', () => {
  const legs = [toExit(), ride()], full = walkLengthM(legs[0]), planSpeed = full / 80;   // 그린 길 약 200m ÷ 걷는 80초(서버 170초 − 승강장 90초)
  const atPlan = walkPaceRatio(legs, 0, measuredPace(walkTrack(planSpeed, 20)));
  assert.ok(Math.abs(atPlan - 1) < 1e-9, '계획대로면 1 — 그린 길 · 서버 metres 의 차이가 지워진다');
  const left = full - planSpeed * 20;
  assert.ok(Math.abs(walkLeftS(legs, 0, left, atPlan) - (60 + 90)) < 1e-9, '20초 걸어 걷는 60초 + 승강장 90초 남음');
  assert.equal(walkSub(walkLeftM(legs, 0, full), walkLeftS(legs, 0, full, atPlan)), '100m · 3분', '처음 분은 카드와 같다');
  // 빠르기 비교는 걷는 200초짜리로(계획 약 1m/s — 서울역 예는 계획이 이미 2.5m/s 라 2배가 튐 상한에 잘린다)
  const slowLegs = [toExit({seconds: 200 + 90}), ride()], slowPlan = full / 200;
  const fast = walkPaceRatio(slowLegs, 0, measuredPace(walkTrack(slowPlan * 2, 20)));
  assert.ok(Math.abs(fast - 0.5) < 1e-9, '2배 빠르면 0.5');
  assert.ok(Math.abs(walkLeftS(slowLegs, 0, full / 2, fast) - (50 + 90)) < 1e-9, '반 남음 100초의 절반 + 승강장 90초(비율을 곱하지 않는다)');
  const slow = walkPaceRatio(slowLegs, 0, measuredPace(walkTrack(slowPlan / 1.25, 20)));
  assert.ok(Math.abs(slow - 1.25) < 1e-9, '천천히 걸으면 늘어난다');
  assert.equal(measuredPace(walkTrack(planSpeed, 14)), null, '15초 전엔 잰 걸음 없음');
  assert.equal(walkPaceRatio(legs, 0, measuredPace(walkTrack(planSpeed, 14))), 1, '그러면 비율 1');
  assert.equal(measuredPace(walkTrack(0.3, 30)), null, '15초 넘게 10m 안쪽(멈춤)은 걸음으로 치지 않는다');
  assert.equal(measuredPace(walkTrack(10, 20)), 2.5, '위치 튐은 2.5m/s 로 자른다');
});

test('잰 걸음 비율은 걷는 몫에만 — 서버가 넣은 90초에는 곱하지 않는다', () => {
  const transfer = {type: 'walk', seconds: 90 + 120, metres: 144, label: '서울역에서 서울역 정류장으로', path: [WEST, MID, EAST]};
  const legs = [ride(), transfer, bus], full = walkLengthM(transfer);
  const ratio = walkPaceRatio(legs, 1, (full / 120) * 2);   // 계획(그린 길 ÷ 걷는 120초)의 2배
  assert.ok(Math.abs(ratio - 0.5) < 1e-9);
  assert.ok(Math.abs(walkLeftS(legs, 1, full, ratio) - (60 + 90)) < 1e-9, '걷는 120초의 절반 + 90초 그대로');
  assert.equal(boardWalkS([toExit(), ride()], 0, 0, 0.5), STATION_ACCESS_S, '남은 길 0 이면 비율과 관계없이 승강장 90초만');
});
