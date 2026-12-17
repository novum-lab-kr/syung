// 잠금 중 판정(계획서 plans/feature/20261208-슝-잠금-중에도-아직-이-자리-알리기.md · D1 A · 2026-12-08 사용자 결정 r-20261208-210737-1c58).
// 앱이 뒤에 있는 동안 받은 위치로 웹 타고 가기와 같은 규칙(web/lib/ride-along.mts walkStepJudge · waitStillHere)을 써서 두 가지만 정한다:
//  걷기 → 기다리기로 넘길지 · 기다리는 동안 아직 탈 역 근처인지. 결과는 「이 자리를 붙들지(hold)」 하나 — 탐 · 내림은 서버 실시간에 맡긴다(여기서 만들지 않는다).
// 이 파일은 RN 을 부르지 않는다(node 시험이 그대로 부른다) — 판정 함수는 부르는 쪽이 넘긴다.
import type { RideLeg } from './bridge';
import type { BoardingSpot, LngLat, RideLeg as PlanLeg, WalkJudge, WalkJudgeInput } from '../../../web/lib/ride-along.mts';
import { WALK_OFF_M, measuredPace, nextAlightMs, onPath, walkGoalMs, walksHome } from '../../../web/lib/ride-along.mts';

export type { BoardingSpot, LngLat };
export interface LockFix { spot: LngLat; t: number; accuracy: number }

// 웹 lib 판정 함수(web/lib/ride-along.mts — rideLock 이 실제 함수를 넘기고 시험은 실제 · 가짜를 넘긴다)
export interface Judges {
  walkStepJudge: (input: WalkJudgeInput) => WalkJudge;
  waitStillHere: (spot: LngLat, goal: LngLat, boarding: BoardingSpot | null, accuracy: number) => boolean;
}

// 웹 ui/ride_along FIX_FRESH_MS 와 같다 — 이보다 오래된 위치는 「지금 위치」가 아니다(지하로 들어가 끊김 판정은 walkStepJudge 가 마지막 위치로)
export const FIX_FRESH_MS = 30000;
// 마지막 위치를 받은 지 이보다 오래면 붙들지 않는다(걷기 · 기다리기 모두 · 위치가 한 번도 없어도) — 보내지 않으면 서버 3분 hold 가 스스로 풀려
// 시각 · 실시간으로 따라간다(위치가 끊긴 채 계속 붙잡히지 않게 — 2026-12-08 사용자 결정 R1)
export const HOLD_FIX_MAX_MS = 120000;
// 새 위치가 이만큼 안 오면 서 있는 것으로 본다(FIX_FRESH_MS 와 같이)
const STILL_MS = FIX_FRESH_MS;

// arrived: 마지막 걷기에서 목적지에 닿았다 — 도착은 서버가 셈하고 잠금 중 위치 받기는 그만둔다
export interface LockOutcome { place: RideLeg; hold: boolean; nearSince: number; arrived?: true }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isSpot = (value: unknown): value is LngLat => Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number';

// 걷기 구간의 길(서버 /api/route 의 path — 좌표 둘 이상일 때만)
export function walkPath(leg: unknown): LngLat[] {
  if (!isRecord(leg) || leg.type !== 'walk' || !Array.isArray(leg.path)) return [];
  const path = leg.path.filter(isSpot);
  return path.length >= 2 ? path : [];
}

// 다음 구간이 지하철이면 그 탈 역 번호(웹 boardingOf 와 같이 stations[0] — 버스는 모른다)
export function boardingStationOf(leg: unknown): number | null {
  if (!isRecord(leg) || leg.type !== 'ride' || !Array.isArray(leg.stations)) return null;
  const first: unknown = leg.stations[0];
  return typeof first === 'number' ? first : null;
}

// 위치 하나(fix · 없으면 시간만 지남)로 지금 자리를 판정한다. null = 앱이 정할 것이 없다(타기 · 모르는 구간 — 서버에 맡긴다)
//  legs: plan.legs · place: 지금 자리 · last: 마지막으로 받은 좋은 위치 · boardingOf: 탈 역 번호 → 역 자리(모르면 null)
export function judgeLocked(
  legs: readonly unknown[], place: RideLeg, nearSince: number, last: LockFix | null, nowMs: number,
  boardingOf: (stationId: number | null) => BoardingSpot | null, judges: Judges,
): LockOutcome | null {
  const leg = legs[place.leg];
  const alive = last !== null && nowMs - last.t <= HOLD_FIX_MAX_MS;
  if (place.step === 'walk') {
    const path = walkPath(leg);
    if (path.length < 2) return null;
    const next: unknown = legs[place.leg + 1];
    const fresh = last && nowMs - last.t < FIX_FRESH_MS ? last.spot : null;
    const judged = judges.walkStepJudge({ spot: fresh, last: last && { spot: last.spot, t: last.t }, path, hasNext: next !== undefined, boarding: boardingOf(boardingStationOf(next)), nearSince, nowMs });
    if (!judged.advance) return { place, hold: alive, nearSince: judged.nearSince };   // 아직 걷는 중(서 있어도) — 시각으로 넘기지 않게 붙든다(위치가 살아 있을 때만)
    if (next === undefined) return { place, hold: false, nearSince: 0, arrived: true };   // 목적지 앞 — 도착은 서버에 맡긴다
    const step = isRecord(next) && next.type === 'walk' ? 'walk' : 'wait';
    return { place: { leg: place.leg + 1, step, trainNo: null }, hold: alive, nearSince: 0 };
  }
  if (place.step === 'wait') {
    const goal = walkPath(legs[place.leg - 1]).at(-1);
    if (!goal || !last) return null;   // 앞 걷기 길 · 위치를 모르면 정하지 않는다(웹 backToWalk 와 같이)
    return { place, hold: alive && judges.waitStillHere(last.spot, goal, boardingOf(boardingStationOf(leg)), last.accuracy), nearSince: 0 };
  }
  return null;
}

// plan.legs 를 웹 lib 가 읽는 모양으로(bridge 는 안을 들여다보지 않는다) — 구간이 아닌 것이 섞였으면 null
export function planLegs(legs: readonly unknown[]): PlanLeg[] | null {
  return legs.every((leg) => isRecord(leg) && typeof leg.type === 'string' && (leg.type !== 'walk' || typeof leg.seconds === 'number')) ? legs as PlanLeg[] : null;
}

// 마지막 걷기의 목적지 도착 시각 — 앱 카드와 같은 셈(웹 lib walkGoalMs)을 잠긴 동안 앱이 받은 위치로 한다(2026-12-17 사용자 결정).
//  위치를 받은 지 HOLD_FIX_MAX_MS 안이면 그 자리에 서 있는 것으로 보고(안 움직이면 새 위치가 안 온다), 그보다 끊기면 앞 값 그대로
export function createWalkGoal() {
  let key = '';
  let walked: { t: number; at: number }[] = [];
  return (legs: readonly unknown[], place: RideLeg, last: LockFix | null, nowMs: number): RideLeg => {
    const plan = planLegs(legs), path = walkPath(legs[place.leg]);
    if (place.step !== 'walk' || !plan || path.length < 2 || !walksHome(plan, place.leg)) return place;
    if (key !== `${place.leg}`) { key = `${place.leg}`; walked = []; }
    if (!last || nowMs - last.t > HOLD_FIX_MAX_MS) return place;
    const where = onPath(last.spot, path);
    // 새 위치가 올 때만 자취에 넣는다 — 그 사이 판정(10초마다)이 지난 위치를 넣으면 걷는 중을 멈춤으로 읽어 시각이 몇 분씩 오갔다.
    //  STILL_MS 넘게 새 위치가 없으면 그 자리에 서 있는 것이라 지금으로 넣는다(잰 걸음이 풀린다 — 웹과 같다)
    const seen = walked.at(-1)?.t ?? 0;
    if (last.t > seen) walked = [...walked.slice(-89), { t: last.t, at: where.at }];
    else if (nowMs - seen >= STILL_MS) walked = [...walked.slice(-89), { t: nowMs, at: where.at }];
    const fresh = walkGoalMs(plan, place.leg, Math.max(0, where.total - where.at), measuredPace(walked), nowMs);
    if (fresh === null) return place;
    const kept = typeof place.alightAt === 'number' ? place.alightAt * 1000 : null;
    const alightAt = Math.round((kept === null ? fresh : nextAlightMs(kept, fresh)) / 1000);
    return alightAt === place.alightAt ? place : { ...place, alightAt };
  };
}

// 서버가 잠금 화면을 타던 구간 뒤의 마지막 걷기로 넘겼으면(served) 그 자리 — 아니면 null
export function servedHomeWalk(legs: readonly unknown[], place: RideLeg, served: { leg: number; step: string } | null): RideLeg | null {
  const plan = planLegs(legs);
  if (place.step !== 'ride' || served?.step !== 'walk' || served.leg <= place.leg || !plan || !walksHome(plan, served.leg)) return null;
  return { leg: served.leg, step: 'walk', trainNo: null, alightAt: null };
}

// 탄 채 잠갔다 내린 경우: 내림은 서버가 정한다 — 서버가 잠금 화면을 마지막 걷기로 넘겼고(served) 지금 위치가 그 걷는 길 위면 그 자리를 이어받는다.
//  길 위가 아니면 아직 열차 안일 수 있어 이어받지 않는다. 이어받을 것이 없으면 null
export function servedWalk(legs: readonly unknown[], place: RideLeg, served: { leg: number; step: string } | null, last: LockFix | null, nowMs: number): RideLeg | null {
  const walk = servedHomeWalk(legs, place, served);
  if (!walk) return null;
  const path = walkPath(legs[walk.leg]);
  if (path.length < 2 || !last || nowMs - last.t >= FIX_FRESH_MS || onPath(last.spot, path).off > WALK_OFF_M) return null;
  return walk;
}

// 판정 결과를 내보내는 곳(잠금 화면 맡기기 · 위치 공유) — rideLock 이 실제 모듈을 넘기고 시험은 가짜를 넘긴다
export interface LockSink {
  activity: (now: RideLeg, hold: boolean) => void;   // liveActivity followLockedPlace
  shareLeg: (now: RideLeg) => void;                  // rideShareLeg
  shareHolding: (on: boolean) => void;               // rideShare.holding(웹 #304 창구)
}

// 앱이 뒤에 있는 동안 판정 한 번의 결과를 내보낸다. hold 의 주인은 이 판정 하나(앞에 있을 때 늘 붙드는 웹 1분 알림은 여기서 끈다):
//  결과가 있으면 그 자리 · 붙들기 그대로. 없으면(타는 중 · 길이나 위치를 모름 · 판정 함수 없음) 풀어서 서버가 시각 · 실시간으로 따라가게 한다 —
//  붙든 채 두면 잠근 채 탄 열차를 서버가 못 따라간다(계획서 위험 「잠근 채 실제로 탔는데 계속 붙잡힘」).
//  공유는 자리를 먼저 넘기고 붙들기를 그다음에 — 풀린 뒤(holding false)엔 자리를 넘겨도 안 보내니, 다시 붙들 때 새 자리로 보내려면 이 차례여야 한다
export function sendLocked(outcome: LockOutcome | null, place: RideLeg | null, sink: LockSink) {
  if (outcome) {
    sink.activity(outcome.place, outcome.hold);
    sink.shareLeg(outcome.place);
    sink.shareHolding(outcome.hold);
    return;
  }
  if (place) sink.activity(place, false);
  sink.shareHolding(false);
}

// 웹이 보낸 지금 자리(다리 rideLeg)를 받는 문. 앱이 뒤에 있는 동안 웹뷰가 잠깐 살아 보낸 자리는 잠금 중 판정을 덮을 수 있어(2026-12-08 리뷰)
// 바로 넘기지 않고 마지막 것만 모아 두었다가 앞에 올 때(front) 넘긴다. 앞에서 온 것은 바로 넘긴다(모아 둔 옛것은 버린다)
export function createLegGate(apply: (now: RideLeg | null) => void) {
  let held: { now: RideLeg | null } | null = null;
  return {
    take(now: RideLeg | null, active: boolean) {
      if (!active) { held = { now }; return; }
      held = null;
      apply(now);
    },
    // absorb 가 true 면 이미 처리한 것이라 넘기지 않는다(자리는 그대로고 시각만 바뀐 것)
    front(absorb: (now: RideLeg | null) => boolean = () => false) {
      if (!held) return;
      const { now } = held;
      held = null;
      if (!absorb(now)) apply(now);
    },
  };
}
