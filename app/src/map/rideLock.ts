// 잠금 중 판정 잇기(계획서 plans/feature/20261208-슝-잠금-중에도-아직-이-자리-알리기.md): 잠금 중 받은 위치(rideBackground) → 판정(rideLockJudge)
//  → 잠금 화면 맡기기(liveActivity followLockedPlace). 앱이 앞에 있으면 아무것도 하지 않는다(웹 타고 가기가 정한다).
// 위치 공유도 같은 결과로 붙들고 푼다(웹 #304 holding(on) — 계약 정본 「공유 붙들기 창구」). 앞에 오면 다시 붙든다(웹이 자리를 정함).
import { AppState } from 'react-native';
import type { RideLeg, RoutePlan } from './bridge';
import { followAndroidLeg, followAndroidLockedPlace } from './androidRide';
import { followLockedPlace, followRideLeg } from './liveActivity';
import { onRideFix, rideBackgroundArrived } from './rideBackground';
import { boardingStationOf, createLegGate, judgeLocked, sendLocked, type BoardingSpot, type Judges, type LockFix, type LockSink } from './rideLockJudge';
import { rideShare, rideShareLeg } from './rideShare';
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

let legs: readonly unknown[] = [];
let place: RideLeg | null = null;
let nearSince = 0;
let last: LockFix | null = null;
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
  if (!plan) { legs = []; place = null; nearSince = 0; last = null; return; }
  if (plan.legs === legs) return;
  legs = plan.legs;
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
}

// 웹이 보낸 지금 자리(다리 rideLeg) — 잠금 화면 · 공유 · 잠금 중 판정 시작점. 뒤에서 온 것은 앞에 올 때 넘긴다(잠금 중 판정을 덮지 않게)
const webLegs = createLegGate((now) => { followRideLeg(now); followAndroidLeg(now); rideShareLeg(now); setLockPlace(now); });
export function followWebLeg(now: RideLeg | null) {
  webLegs.take(now, AppState.currentState === 'active');
}

const sink: LockSink = { activity: (now, hold) => { followLockedPlace(now, hold); followAndroidLockedPlace(now, hold); }, shareLeg: rideShareLeg, shareHolding: (on) => rideShare.holding(on) };

function judgeNow() {
  if (AppState.currentState === 'active') return;
  const outcome = place
    ? judgeLocked(legs, place, nearSince, last, Date.now(), (stationId) => (stationId === null ? null : boardings.get(stationId) ?? null), judges)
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
  if (place && place === kept && awayMs > ALIGHT_STALE_MS) place.alightAt = null;
}

let ticking: ReturnType<typeof setInterval> | null = null;
let leftAt: number | null = null;   // 앱이 뒤로 간 때
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    if (ticking) { clearInterval(ticking); ticking = null; }
    backToFront(leftAt === null ? 0 : Date.now() - leftAt);   // 공유 붙들기보다 먼저 — 붙들기가 쥔 자리를 바로 보낸다
    leftAt = null;
    rideShare.holding(true);   // 앞에서는 웹이 자리를 정하니 공유는 다시 늘 붙든다(#304 기본 · 잠금 화면은 liveActivity 가 앞에 오면 놓는다)
    return;
  }
  leftAt ??= Date.now();
  ticking ??= setInterval(judgeNow, LOCKED_TICK_MS);
});
