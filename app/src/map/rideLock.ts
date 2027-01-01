// 잠금 중 판정 잇기(계획서 plans/feature/20261208-슝-잠금-중에도-아직-이-자리-알리기.md): 잠금 중 받은 위치(rideBackground) → 판정(rideLockJudge)
//  → 잠금 화면 맡기기(liveActivity followLockedPlace). 앱이 앞에 있으면 아무것도 하지 않는다(웹 타고 가기가 정한다).
// 위치 공유도 같은 결과로 붙들고 푼다(웹 #304 holding(on) — 계약 정본 「공유 붙들기 창구」). 앞에 오면 다시 붙든다(웹이 자리를 정함).
import { AppState, Platform } from 'react-native';
import type { RideLeg, RideWalkAgain, RoutePlan } from './bridge';
import { followAndroidLeg, followAndroidLockedPlace } from './androidRide';
import { followLockedPlace, followRideLeg, rideCardSpot } from './liveActivity';
import { onRideFix, rideBackgroundArrived } from './rideBackground';
import { boardingStationOf, createLegGate, createWalkGoal, judgeLocked, sendLocked, servedHomeWalk, servedWalk, walkPath, type BoardingSpot, type Judges, type LockFix, type LockSink } from './rideLockJudge';
import { rideShare, rideShareLeg, sharedHomeWalk } from './rideShare';
import { waitStillHere, walkStepJudge } from '../../../web/lib/ride-along.mts';
import { loadExitSpots } from '../data/exits';
import { loadStations } from '../data/stations';

// 웹 타고 가기와 같은 판정(web/lib/ride-along.mts #305 — boardingAway 는 두 함수가 안에서 부른다)
const judges: Judges = { walkStepJudge, waitStillHere };
// 웹 BAD_FIX_M 과 같다 — 정확도가 이보다 나쁜 위치는 버린다
const BAD_FIX_M = 100;
// 위치가 안 와도(지하 · 서 있음) 이만큼마다 다시 본다 — 지하로 들어가 끊긴 걷기를 기다리기로 넘기려고(웹 tick 은 1초 · 잠금 중엔 배터리로 느리게)
const LOCKED_TICK_MS = 10000;
// 뒤에 이보다 오래 있다 오면 웹이 전에 준 내릴 역 시각은 옛 값이다(웹 ALIGHT_STALE_MS · 서버 붙들기와 같은 3분)
const ALIGHT_STALE_MS = 180_000;
// 탄 채 뒤에 있다 앞에 오면 웹이 지금 자리를 따라잡을 때까지 이만큼 기다린다 — 그사이 지난 타기를 다시 보내면 서버가 넘긴 걷기가 되돌아간다
const CATCH_UP_MS = 5000;
// 그사이 서버가 마지막 걷기로 넘겼으면 더 기다린다 — 웹도 내림을 알려면 위치 3번 · 열차 소식(20초마다)을 다시 받아야 한다
const CATCH_UP_SERVED_MS = 30_000;

let given: readonly unknown[] | null = null;   // 지도 화면이 알려 준 길
let legs: readonly unknown[] = [];             // 그 길 — 웹이 마지막 걷기를 다시 찾았으면 그 구간만 새 길로
let place: RideLeg | null = null;
let nearSince = 0;
let last: LockFix | null = null;
let walkGoal = createWalkGoal();
const boardings = new Map<number, BoardingSpot>();

// 탈 역 자리는 미리 받아 둔다(잠금 중에 받다 실패해도 판정은 역 한가운데 · 출구 없이 — 모르면 lib 가 넘기지 않는 쪽)
async function keepBoarding(stationId: number) {
  if (boardings.has(stationId)) return;
  try {
    const [stations, exits] = await Promise.all([loadStations(), loadExitSpots(stationId).catch(() => [])]);
    const station = stations.find((item) => item.id === stationId);
    boardings.set(stationId, { station: station ? [station.lon, station.lat] : null, exits });
  } catch (error: unknown) {
    console.warn('잠금 중 판정 탈 역', stationId, error);
  }
}

// 지도 화면이 타고 가는 길을 알릴 때(타고 가기 카드마다) — null 이면 끝
export function setLockRide(plan: RoutePlan | null) {
  if (!plan) { given = null; legs = []; place = null; nearSince = 0; last = null; return; }
  if (plan.legs === given) return;
  given = plan.legs;
  legs = plan.legs;
  walkGoal = createWalkGoal();   // 길이 바뀌었다 — 걸은 자취도 새로
  for (const leg of legs) {
    const stationId = boardingStationOf(leg);
    if (stationId !== null) void keepBoarding(stationId);
  }
}

// 웹이 알려 준 지금 자리(앞에 있을 때) — 잠금 중 판정은 여기서 시작한다
function setLockPlace(now: RideLeg | null) {
  if (AppState.currentState !== 'active') return;
  if (!now || !place || now.leg !== place.leg || now.step !== place.step) nearSince = 0;
  place = now;
  if (now?.walk) walkAgain(now.leg, now.walk);
}
// 걷는 길을 다시 찾았다(again — 서버가 승강장 시간을 넣지 않은 길 · 웹 lib walkAccessS). 같은 길이면 걸은 자취를 이어 간다
function walkAgain(index: number, walk: RideWalkAgain) {
  const before = legs[index];
  if (!before || JSON.stringify(walkPath(before)) === JSON.stringify(walk.path)) return;
  legs = legs.map((leg, at) => (at === index ? { ...before, ...walk, again: true } : leg));
  walkGoal = createWalkGoal();
}

// 웹이 보낸 지금 자리(다리 rideLeg) — 잠금 화면 · 공유 · 잠금 중 판정 시작점. 뒤에서 온 것은 앞에 올 때 넘긴다(잠금 중 판정을 덮지 않게)
function applyWebLeg(now: RideLeg | null) {
  followRideLeg(now); followAndroidLeg(now); rideShareLeg(now); setLockPlace(now);
}
// 앞에 온 뒤 웹이 따라잡기를 기다리는 중(left: 뒤로 갈 때 타고 있던 자리 · late: 그사이 웹이 보낸 그 지난 자리)
let catching: { left: RideLeg; late: RideLeg | null; timer: ReturnType<typeof setTimeout> } | null = null;
const webLegs = createLegGate((now) => {
  if (catching && now && now.leg === catching.left.leg && now.step === catching.left.step) { catching.late = now; return; }
  const waited = catching !== null;
  stopCatching();
  applyWebLeg(now);
  if (waited) rideShare.holding(true);   // 새 자리를 넘긴 다음에 붙든다
});
function stopCatching() {
  if (catching) clearTimeout(catching.timer);
  catching = null;
}
// 기다려도 웹이 그대로 타는 중이면 그것이 맞다(앱 카드도 타는 중). 웹은 바뀔 때만 보내니 소식이 없으면 뒤로 갈 때 자리(left) 그대로다
function catchUp(left: RideLeg) {
  stopCatching();
  const served = place && servedHomeWalk(legs, place, rideCardSpot());
  if (served) applyWebLeg(served);   // 기다리는 동안 1분 알림 · 공유 붙들기가 지난 타기를 보내지 않게
  const mine = { left, late: null, timer: waitForWeb(left) };
  catching = mine;
  if (Platform.OS !== 'android' || place?.step !== 'ride') return;
  // Android 는 잠금 화면 카드가 없으니 공유를 조회해 본다 — 기다리는 동안(5초) 걷기라는 답이 오면 iOS 와 같이 걷기로 잇고 더 기다린다
  void sharedHomeWalk().then((walking) => {
    if (!walking || catching !== mine || !place) return;
    const riding = place;
    const walk = legs.map((_, leg) => servedHomeWalk(legs, riding, { leg, step: 'walk' })).find((spot) => spot !== null);
    if (!walk) return;
    applyWebLeg(walk);
    clearTimeout(mine.timer);
    mine.timer = waitForWeb(left);
  });
}
function waitForWeb(left: RideLeg) {
  return setTimeout(() => {
    const late = catching?.late ?? (place?.step === 'walk' ? left : null);
    catching = null;
    if (late) applyWebLeg(late);
    rideShare.holding(true);
  }, place?.step === 'walk' ? CATCH_UP_SERVED_MS : CATCH_UP_MS);
}
export function followWebLeg(now: RideLeg | null) {
  webLegs.take(now, AppState.currentState === 'active');
}

const sink: LockSink = { activity: (now, hold) => { followLockedPlace(now, hold); followAndroidLockedPlace(now, hold); }, shareLeg: rideShareLeg, shareHolding: (on) => rideShare.holding(on) };

function judgeNow() {
  if (AppState.currentState === 'active') return;
  const nowMs = Date.now();
  if (place) place = servedWalk(legs, place, rideCardSpot(), last, nowMs) ?? place;
  if (place) place = walkGoal(legs, place, last, nowMs);
  const outcome = place
    ? judgeLocked(legs, place, nearSince, last, nowMs, (stationId) => (stationId === null ? null : boardings.get(stationId) ?? null), judges)
    : null;
  if (outcome) { place = outcome.place; nearSince = outcome.nearSince; }
  sendLocked(outcome, place, sink);
  if (outcome?.arrived) rideBackgroundArrived();
}

onRideFix((fix) => {
  if (fix.accuracy !== null && fix.accuracy > BAD_FIX_M) return;
  last = { spot: [fix.longitude, fix.latitude], t: fix.timestamp, accuracy: fix.accuracy ?? 0 };
  judgeNow();
});

// 위치 동의 철회: 잠금 중 받은 좌표와 걸은 자취를 비운다(받기는 rideBackground 가 멈춘다)
export function forgetLockFix() {
  last = null;
  nearSince = 0;
  walkGoal = createWalkGoal();
}

// 앞에 올 때: 뒤에 있는 동안 웹이 보낸 마지막 자리를 넘긴다. 자리(구간 · 단계 · 열차)가 그대로면 내릴 역 시각만 조용히 바꾼다 —
//  그사이 서버가 다음 단계로 넘겼을 수 있어, 지난 자리를 다시 맡기거나 그리면 잠금 화면 · 공유가 되돌아간다(2026-12-17 리뷰).
//  잠금 화면 · 안드로이드 · 공유가 쥔 자리는 모두 이 place 와 같은 객체라 칸을 고치면 요청 없이 같이 바뀐다
function backToFront(awayMs: number) {
  const kept = place;
  webLegs.front((now) => {
    if (!kept || !now || now.leg !== kept.leg || now.step !== kept.step || now.trainNo !== kept.trainNo) return false;
    kept.alightAt = now.alightAt ?? null;
    return true;
  });
  // 오래 있었으면 쥐고 있던 시각은 옛 값이다 — 웹이 새 값을 줄 때까지 서버가 셈한다
  //  (마지막 걷기의 목적지 시각은 잠긴 동안에도 앱이 셈했으니 그대로 둔다)
  if (place && place === kept && place.step === 'ride' && awayMs > ALIGHT_STALE_MS) place.alightAt = null;
}

let ticking: ReturnType<typeof setInterval> | null = null;
let leftAt: number | null = null;   // 앱이 뒤로 간 때
let leftPlace: RideLeg | null = null;   // 그때 자리
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    if (ticking) { clearInterval(ticking); ticking = null; }
    if (leftAt !== null && leftPlace?.step === 'ride') catchUp(leftPlace);   // 아래 backToFront 가 넘기는 자리부터 본다
    backToFront(leftAt === null ? 0 : Date.now() - leftAt);   // 공유 붙들기보다 먼저 — 붙들기가 쥔 자리를 바로 보낸다
    leftAt = null;
    if (!catching || place?.step !== 'ride') rideShare.holding(true);   // 앞에서는 웹이 자리를 정하니 공유는 다시 늘 붙든다(#304 기본 · 잠금 화면은 liveActivity 가 앞에 오면 놓는다)
    return;
  }
  if (leftAt === null) {
    leftAt = Date.now();
    // 기다리던 중에 다시 뒤로 갔다 — 웹은 아직 타는 중이니 다음에 열 때 또 기다린다(지금 자리 place 는 그대로 — 타기로 돌리면 서버가 되돌아간다)
    leftPlace = catching ? catching.late ?? catching.left : place;
  }
  stopCatching();
  ticking ??= setInterval(judgeNow, LOCKED_TICK_MS);
});
