// 타고 가기(「이 길로 출발」 뒤 뚜벅이 네비): 셈과 카드 글만 — 위치 · 열차 · 카메라는 ui/ride_along.mts 가 맡고, 카드는 components/ride_card.tsx 가 그린다.
// 값의 근거는 계획서 plans/feature/20261102-슝-타고-가기.md 4절 「단순 흐름」 · 「더한 것」(2026-11-02 · 2026-11-04 사용자 확정)
// 걷기 시간 근거(server/services/journey_graph.py): 걷기 seconds · metres 는 OSRM 표 값이고 path 는 따로 다시 잰 선이라 길이가 다르다(사당 602 vs 354m).
//  땅 위↔승강장 90초(STATION_ACCESS)는 지하철 바로 앞뒤 걷기(출발 · 도착 역 걷기 · 역 ↔ 정류장 갈아타기 · 경유지 앞뒤 역 걷기)에 들어 있고 정류장끼리 · 걷기만 · 다시 찾은 걷기(walk=1)에는 없다(walkAccessS).
//  같은 역 갈아타기는 구간 사이 시각 차(GTFS 최소 환승)
import { lineName, stationName, tr, trPieces } from '../i18n/index.mts';
import { busLabel, placeLabel, spotLabel, walkLabel } from './place-name.mts';
import type { TurnView } from './walk_turns.mts';
export type LngLat = readonly [number, number];

export const NEAR_M = 100;             // 역 · 정류장 이만큼 안이면 기다리기(2026-11-04 확정)
export const NEAR_HOLD_MS = 5000;      // …에 이만큼 머물면(위치가 튀어 왔다 갔다 하지 않게)
export const DEST_NEAR_M = 30;         // 마지막 걷기(다음 탈 것 없음)는 목적지 이만큼 안에 NEAR_HOLD_MS 머물면 「슝 도착!」(100m 앞에서 떴다 — 2026-11-28 사용자 결정 · 역 · 정류장 기준은 그대로)
export const OFF_M = 60;               // 버스를 기다릴 때 내 위치가 버스 길에서 이만큼 안이면 버스 길 위로 친다
export const WALK_OFF_M = 20;          // 걷는 길에서 이만큼 넘게 벗어난 위치를(2026-11-06 사용자 확정)
export const OFF_FIXES = 3;            // …연달아 이만큼 받으면 지금 위치에서 길을 다시 찾는다(위치 한 번 튐 무시 — 아테나 추천 · 2026-11-06 계획서)
export const REROUTE_GAP_MS = 10000;   // 다시 찾은 뒤(성공 · 실패) 이만큼은 다시 부르지 않는다(30초 → 10초 2026-11-07 사용자 — 30초면 새 길에서 240m 벗어나서야 다시 찾았다)
export const HURRY_SHARE = 0.8;        // 평소 걷는 시간의 80% 안에 닿으면 「서두르면 탈 수 있음」, 그보다 빠듯하면 못 탐
export const TRANSFER_SPARE_S = 60;    // 갈아타기 최소 시간은 방향 구분이 없어 1분 여유를 더한다
export const BAD_FIX_M = 100;          // 정확도가 이보다 나쁜 위치는 버린다
export const STATION_ACCESS_S = 90;    // 땅 위 ↔ 승강장(서버 STATION_ACCESS 와 같은 값)
const SPEED_RANGE:readonly [number, number] = [0.5, 2.5];   // 잰 걸음 빠르기를 이 안으로(멈춤 · 위치 튐을 걸음으로 읽지 않게)

// ---- 서버 구간(server/services/journey_graph.py — 이 파일이 읽는 칸만)
// direct: 좌표까지 걷기(서버 walk_path) · again: 타고 가는 중 다시 찾은 걷기(spliceWalk — 서버 walk=1 은 승강장 시간을 넣지 않는다)
export interface RideWalkLeg { type:'walk'; seconds:number; metres:number; exit?:string; label?:string; path?:LngLat[]; direct?:boolean; again?:true; turns?:unknown }
export interface RideTrainLeg { type:'ride'; line:string; from:string; to:string; departs:string; arrives:string; direction:string | null; stops:number; wait:number; stations:number[]; trainNo?:string | null; transfer?:number }
export interface RideBusLeg { type:'bus'; route:string; color?:string; from:string; to:string; departs:string; arrives:string; toward:string; stops:number; wait:number; path:LngLat[] }
export type RideLeg = RideWalkLeg | RideTrainLeg | RideBusLeg;

// 바깥(앱 다리 rideBegin)에서 온 경로가 타고 가기에 쓸 칸을 다 갖췄나 — 문제 글(없으면 null). 위 세 interface 의 꼭 있는 칸만 본다
//  (서버 응답은 늘 갖춘다 — 빠지면 카드에 「NaNm · NaN분」이 떴다 · PR #211 리뷰). direction 은 서버가 null 을 줄 수 있어 글자 · null 둘 다 받는다
export function ridePlanProblem(plan:unknown):string | null {
  const isRecord = (value:unknown):value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const count = (value:unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
  const text = (value:unknown) => typeof value === 'string';
  if (!isRecord(plan) || !text(plan.arrives)) return 'plan.arrives 는 도착 시각 글자(HH:MM)';
  const legs = plan.legs;
  if (!Array.isArray(legs) || !legs.length) return 'plan.legs 는 구간 하나 이상';
  for (const [index, leg] of legs.entries()) {
    const at = `plan.legs[${index}]`, missing = (names:readonly string[], check:(value:unknown) => boolean) => names.find(name => !check((leg as Record<string, unknown>)[name]));
    if (!isRecord(leg)) return `${at} 가 객체가 아니다`;
    if (leg.type === 'walk') { const name = missing(['seconds', 'metres'], count); if (name) return `${at}.${name} 는 0 이상의 수`; continue; }
    if (leg.type !== 'ride' && leg.type !== 'bus') return `${at}.type 은 walk · ride · bus`;
    const words = leg.type === 'ride' ? ['line', 'from', 'to', 'departs', 'arrives'] : ['route', 'from', 'to', 'departs', 'arrives', 'toward'];
    const word = missing(words, text); if (word) return `${at}.${word} 는 글자`;
    const number = missing(['stops', 'wait'], count); if (number) return `${at}.${number} 는 0 이상의 수`;
    if (leg.type === 'ride') {
      if (leg.direction !== null && !text(leg.direction)) return `${at}.direction 은 글자 · null`;
      if (!Array.isArray(leg.stations) || leg.stations.length < 2 || !leg.stations.every(id => typeof id === 'number')) return `${at}.stations 는 역 id 둘 이상`;
    } else if (!Array.isArray(leg.path) || leg.path.length < 2) return `${at}.path 는 [경도, 위도] 둘 이상`;
  }
  return null;
}

// ---- 거리(수도권 안의 짧은 거리라 평면으로 셈)
const M_PER_DEG = 111320;
export function metres(from:LngLat, to:LngLat):number {
  const across = (to[0] - from[0]) * Math.cos((from[1] + to[1]) / 2 * Math.PI / 180), up = to[1] - from[1];
  return Math.hypot(across, up) * M_PER_DEG;
}
export function pathLength(path:readonly LngLat[]):number {
  let total = 0;
  for (let index = 1; index < path.length; index++) total += metres(path[index - 1]!, path[index]!);
  return total;
}
// 길 위에서 가장 가까운 자리: off 길에서 떨어진 거리 · at 길 처음부터 그 자리까지 · total 길 전체.
// within: 길 처음부터 [min, max] m 안에서만 찾는다(그 밖 조각은 건너뛰고 걸친 조각은 그 끝까지만)
export function onPath(point:LngLat, path:readonly LngLat[], within?:{ min:number; max:number }):{ off:number; at:number; total:number } {
  if (path.length < 2) return {off: path[0] ? metres(point, path[0]) : 0, at: 0, total: 0};
  const cos = Math.cos(point[1] * Math.PI / 180), flat = (spot:LngLat) => [spot[0] * cos * M_PER_DEG, spot[1] * M_PER_DEG] as const, here = flat(point);
  const min = within?.min ?? -Infinity, max = within?.max ?? Infinity;
  let best = Infinity, bestAt = 0, walked = 0;
  for (let index = 1; index < path.length; index++) {
    const start = flat(path[index - 1]!), end = flat(path[index]!), dx = end[0] - start[0], dy = end[1] - start[1], span = Math.hypot(dx, dy);
    if (walked + span >= min && walked <= max) {
      const low = span ? Math.max(0, (min - walked) / span) : 0, high = span ? Math.min(1, (max - walked) / span) : 0;
      const share = span ? Math.max(low, Math.min(high, ((here[0] - start[0]) * dx + (here[1] - start[1]) * dy) / (span * span))) : 0;
      const gap = Math.hypot(here[0] - start[0] - dx * share, here[1] - start[1] - dy * share);
      if (gap < best) { best = gap; bestAt = walked + span * share; }
    }
    walked += span;
  }
  return {off: best, at: bestAt, total: walked};
}
// 버스 길처럼 같은 곳을 두 번 지나는 길(고리 · 오가는 노선)에서 지난 자리(from m)부터 앞으로만 찾는다: 30m 뒤 ~ 300m 앞(AHEAD_M) 안에서 먼저 보고,
// 그 안에서 길 위(OFF_M)로 못 맞추면(위치가 끊겼다 멀리서 돌아옴) 길 전체. 전체로 찾으면 고리의 되돌아오는 쪽에 붙어 타기 전에 「내려요」로 넘어가고
// 지금 · 다음 · 남은 정거장이 두 쪽 사이를 오갔다(2026-11-08 운영 10케이스 #7 6616 — 수궁119안전센터를 두 번 지남)
export const AHEAD_M = 300;
export function onPathFrom(point:LngLat, path:readonly LngLat[], from:number):{ off:number; at:number; total:number } {
  const near = onPath(point, path, {min: from - 30, max: from + AHEAD_M});
  return near.off <= OFF_M ? near : onPath(point, path);
}
// 길을 at(처음부터 m)에서 나눈다: 지나온 길 · 남은 길(둘 다 그 자리 점을 같이 가진다)
export function splitPath(path:readonly LngLat[], at:number):{ done:LngLat[]; rest:LngLat[] } {
  let walked = 0;
  for (let index = 1; index < path.length; index++) {
    const start = path[index - 1]!, end = path[index]!, span = metres(start, end);
    if (walked + span >= at) {
      const share = span ? (at - walked) / span : 0, cut:LngLat = [start[0] + (end[0] - start[0]) * share, start[1] + (end[1] - start[1]) * share];
      return {done: [...path.slice(0, index), cut], rest: [cut, ...path.slice(index)]};
    }
    walked += span;
  }
  return {done: [...path], rest: path.length ? [path[path.length - 1]!] : []};
}

// ---- 걷는 길에서 벗어남(ui/ride_along 이 위치를 받을 때마다 부른다)
// 연달아 벗어난 위치 수: 벗어났으면 하나 늘고, 길 위(20m 안)로 돌아오면 0
export const offFixes = (count:number, offM:number):number => offM > WALK_OFF_M ? count + 1 : 0;
// 다시 찾을까: 연달아 3번 벗어났고 · 찾는 중이 아니고 · 지난번 찾은 뒤 간격이 지났다(lastMs 0 = 아직 안 찾음)
export interface RerouteInput { offFixes:number; busy:boolean; nowMs:number; lastMs:number }
export const shouldReroute = ({offFixes: count, busy, nowMs, lastMs}:RerouteInput):boolean =>
  count >= OFF_FIXES && !busy && (!lastMs || nowMs - lastMs >= REROUTE_GAP_MS);

// ---- 다시 찾기는 걷는 구간만(2026-11-06 사용자 — 고른 지하철 · 버스는 그대로 · plans/feature/20261106-슝-길-벗어나면-걷는-길만-다시-찾기.md)
// 서버 /api/route?walk=1 이 이보다 오래 걷는 길을 주면 못 찾은 것으로(위도 · 경도가 뒤집히면 13,000 km 직선이 온다 — 2026-11-07 아테나 운영 확인)
export const WALK_AGAIN_MAX_S = 7200;
// 지금 걷는 구간의 끝: 다음이 지하철이면 그 역(출구는 서버가 고른다) · 버스면 그 버스 길 첫 점(정류장) · 마지막 걷기면 목적지 · 걷기 다음 걷기면 지금 길 끝
export type WalkEnd = { station:number } | { to:LngLat } | { goal:true };
export function walkEnd(legs:readonly RideLeg[], index:number):WalkEnd | null {
  const leg = legs[index], next = legs[index + 1];
  if (leg?.type !== 'walk') return null;
  if (!next) return {goal: true};
  if (next.type === 'ride') return next.stations[0] === undefined ? null : {station: next.stations[0]};
  const end = next.type === 'bus' ? next.path[0] : leg.path?.[leg.path.length - 1];
  return end ? {to: end} : null;
}
// /api/route 뒤에 붙일 물음: 서버는 위도,경도 순서(spot · 길 점은 [경도, 위도]) · goal 은 목적지(위도 · 경도 칸)
export function walkQuery(spot:LngLat, end:WalkEnd, goal:{ lat:number; lng:number }):string {
  const from = `walk=1&from=${spot[1]},${spot[0]}`;
  if ('station' in end) return `${from}&station=${end.station}`;
  const [lng, lat] = 'to' in end ? end.to : [goal.lng, goal.lat];
  return `${from}&to=${lat},${lng}`;
}
// 서버 답 → 새 걷기(못 찾음 · 모양이 다름 · 터무니없이 긺이면 null)
export interface FreshWalk { seconds:number; metres:number; path:LngLat[]; exit:string; label:string; to:string | null; turns?:unknown }
const isSpot = (value:unknown):value is LngLat => Array.isArray(value) && value.length >= 2 && Number.isFinite(value[0]) && Number.isFinite(value[1]);
export function freshWalk(answer:unknown):FreshWalk | null {
  if (!answer || typeof answer !== 'object' || (answer as { ok?:unknown }).ok !== true) return null;
  const leg = (answer as { leg?:unknown }).leg;
  if (!leg || typeof leg !== 'object') return null;
  const {type, seconds, metres, path, exit, label, to, turns} = leg as Record<string, unknown>;
  if (type !== 'walk' || typeof seconds !== 'number' || !(seconds >= 0 && seconds <= WALK_AGAIN_MAX_S) || typeof metres !== 'number' || !Number.isFinite(metres)) return null;
  if (!Array.isArray(path) || path.length < 2 || !path.every(isSpot)) return null;
  return {seconds, metres, path: path.map(([lng, lat]) => [lng, lat] as const), exit: typeof exit === 'string' ? exit : '', label: typeof label === 'string' ? label : '', to: typeof to === 'string' ? to : null, ...(turns === undefined ? {} : {turns})};
}
// 경로에서 index 의 걷기만 새 걷기로 바꾼 경로(나머지 구간 · 탈 것은 그대로 — 같은 객체).
// 역까지 걷기는 출구 · 역 이름도 서버 값으로, 글(label)은 첫 걷기일 때만 서버 값(갈아타기 · 버스 · 목적지 걷기는 원래 글 — 좌표 끝의 서버 글은 늘 「목적지까지 걸어서」).
// 시간: 걷는 시간 · 거리 · 걷는 분은 새 값. 마지막 걷기면 도착 시각 = 지금 + 새 걷는 시간(분은 그만큼 더하고 뺀다), 아니면 탈 것의 시각이 그대로라 도착도 그대로
export interface WalkPlanLike { arrives:string; minutes:number; walkMinutes:number; legs:readonly unknown[] }
export function spliceWalk<P extends WalkPlanLike>(plan:P, index:number, fresh:FreshWalk, end:WalkEnd, now:Date):P {
  const legs = [...plan.legs] as RideLeg[], {turns: _oldTurns, ...old} = legs[index] as RideWalkLeg, previous = legs[index - 1];   // 옛 길의 회전은 버린다(새 길과 번호가 안 맞아 틀린 안내가 된다)
  const station = 'station' in end, transfer = !!previous && previous.type !== 'walk';
  legs[index] = {...old, again: true, seconds: fresh.seconds, metres: fresh.metres, path: fresh.path, ...(fresh.turns === undefined ? {} : {turns: fresh.turns}),
    ...(station ? {exit: fresh.exit, ...(fresh.to ? {to: fresh.to} : {})} : {}), ...(station && !transfer && fresh.label ? {label: fresh.label} : {})};
  const walkMinutes = Math.round(legs.reduce((sum, leg) => sum + (leg.type === 'walk' ? leg.seconds : 0), 0) / 60);
  if (index < legs.length - 1) return {...plan, legs, walkMinutes};
  const pad = (value:number) => String(value).padStart(2, '0'), at = new Date(+now + fresh.seconds * 1000);
  const arrives = `${pad(at.getHours())}:${pad(at.getMinutes())}`, shift = ((hm(arrives) - hm(plan.arrives) + 720 + 1440) % 1440) - 720;
  return {...plan, legs, walkMinutes, arrives, minutes: Math.max(0, plan.minutes + shift)};
}

// ---- 한마디: 여유 = 열차가 오는 시간 − 걷는 시간(「뛰어요」는 쓰지 않는다 — 계단 안전 · 자료가 늦을 수 있음)
export type TalkKind = 'miss' | 'hurry' | 'tight' | 'fit' | 'easy' | 'free';
const TALK:Record<TalkKind, readonly string[]> = {
  miss: [tr('포탈 열면 가능한데… 그럴 거면 집으로 여시죠')],
  hurry: [tr('지금 출발하면 전설, 망설이면 다음 열차')],
  tight: [tr('경보 선수 모드 ON'), tr('엘리베이터 말고 에스컬레이터 각')],
  fit: [tr('열차랑 약속 잡은 사람처럼 걷는 중')],
  easy: [tr('열차가 아직 출근 준비 중이에요')],
  free: [tr('편의점 들렀다 가도 돼요'), tr('이 정도면 열차가 우릴 기다려야죠')],
};
export function talkKind(arrivalS:number, walkS:number):TalkKind {
  if (arrivalS < walkS * HURRY_SHARE) return 'miss';
  if (arrivalS < walkS) return 'hurry';
  const spare = arrivalS - walkS;
  if (spare < 120) return 'tight';
  if (spare < 300) return 'fit';
  if (spare < 600) return 'easy';
  return 'free';
}
// 탈 수 있다고 고른 열차(뛰어서 타는 것 포함 — catchFromS)에는 못 탐 한마디를 쓰지 않는다 → 서두르기
const runKind = (kind:TalkKind):TalkKind => kind === 'miss' ? 'hurry' : kind;
// 칸 안에서 돌려 쓴다(turn: 카드가 바뀔 때마다 하나씩 느는 수)
export const talkLine = (kind:TalkKind, turn:number):string => { const lines = TALK[kind]; return lines[Math.abs(turn) % lines.length]!; };

// 탈 수 있는 열차의 남은 초 아래 끝: 평소 걷는 시간의 80%(HURRY_SHARE) · 지하철은 들어올 때 남은 걷기가 runS(RUN_S 1분) 이하여도 탄다(뛰어서 — arriveOutcome 과 같은 기준).
//  둘이 어긋나면 승강장 90초 가운데 30 ~ 90초 사이에 들어오는 열차는 고르지도 놓치지도 않아, 역에 와 있어도 안 태우고 「다음 열차」만 보였다(2026-12-02 사용자 「쟈철 와있는데 자동으로 안태우네」)
export const catchFromS = (walkS:number, runS = 0):number => Math.min(walkS * HURRY_SHARE, walkS - runS);
// 기다리는 열차 고르기: 걸어서 못 타는 열차(평소 걷는 시간의 80% 전에 오는 것 — 지하철은 runS 로 뛰어서 타는 것까지 넣는다)는 빼고 그다음부터
export function catchable(arrivalsS:readonly number[], walkS:number, runS = 0):{ missed:boolean; next:number[] } {
  const from = catchFromS(walkS, runS), sorted = [...arrivalsS].sort((first, second) => first - second), next = sorted.filter(arrival => arrival >= from);
  return {missed: next.length < sorted.length, next};
}

// ---- 걷기 시간
const hm = (time:string) => { const [hours = 0, minutes = 0] = String(time).split(':').map(Number); return hours * 60 + minutes; };
// 서버가 그 걷기 seconds 에 넣은 땅 위↔승강장 시간(초): 지하철 바로 앞뒤 걷기는 90초 — 출발 역까지 · 도착 역에서 목적지까지(서버 _with_access · 2026-11-29 syung#192),
// 지하철 ↔ 버스 갈아타기, 좌표 경유지 앞뒤 역 걷기(경유지 표도 _with_access), 경유지 역에서 목적지까지(표 · 다시 잰 direct 모두).
// 정류장끼리 · 정류장 ↔ 좌표 걷기 · 걷기만 · 다시 찾은 걷기(서버 walk=1 은 _with_access 를 거치지 않는다)는 0
export function walkAccessS(legs:readonly RideLeg[], index:number):number {
  const leg = legs[index];
  if (leg?.type !== 'walk' || leg.again) return 0;
  return legs[index - 1]?.type === 'ride' || legs[index + 1]?.type === 'ride' ? STATION_ACCESS_S : 0;
}
// 걷기 구간 전체 길이(m): 남은 길(leftM)과 같은 잣대 — 그린 길(path)이 있으면 그 길이, 없으면 서버 metres
export function walkLengthM(leg:RideLeg | undefined):number {
  if (leg?.type !== 'walk') return 0;
  return leg.path && leg.path.length >= 2 ? pathLength(leg.path) : leg.metres;
}
// 남은 몫(0 ~ 1): 남은 길 ÷ 전체 길(길이를 모르면 남은 길이 있을 때 1)
export function walkShare(leg:RideLeg | undefined, leftM:number):number {
  const total = walkLengthM(leg);
  if (total > 0) return Math.max(0, Math.min(1, leftM / total));
  return leftM > 0 ? 1 : 0;
}
// 잰 걸음(m/s): 지난 위치들(시각 ms · 그린 길 위 자리 m) 중 15초 넘게 떨어진 첫 것과 비교 · 10m 안쪽 움직임은 걸음으로 치지 않는다(아직 모르면 null)
export function measuredPace(track:readonly { t:number; at:number }[]):number | null {
  const latest = track[track.length - 1];
  if (!latest) return null;
  const earlier = [...track].reverse().find(item => latest.t - item.t >= 15000);
  if (!earlier || latest.at - earlier.at < 10) return null;
  return Math.max(SPEED_RANGE[0], Math.min(SPEED_RANGE[1], (latest.at - earlier.at) / ((latest.t - earlier.t) / 1000)));
}
// 걸음 비율: 계획 빠르기(그린 길 전체 ÷ (서버 seconds − 승강장 시간)) ÷ 잰 걸음. 둘 다 그린 길 잣대라 서버 metres 와 길이가 달라도 지워진다
//  — 계획대로 걸으면 1(길찾기 카드와 같은 분) · 2배 빠르면 0.5. 잰 걸음을 아직 모르면(15초 전 · 10m 안쪽) 1 (2026-11-28 사용자 「비율로 다시 넣기」)
export function walkPaceRatio(legs:readonly RideLeg[], index:number, pace:number | null):number {
  const leg = legs[index];
  if (leg?.type !== 'walk' || !pace) return 1;
  const total = walkLengthM(leg), planS = leg.seconds - walkAccessS(legs, index);
  if (!(total > 0) || !(planS > 0)) return 1;
  return total / planS / pace;
}
// 남은 걷기(초) — 걷기 카드: 서버 seconds 에서 승강장 시간을 뺀 몫 × 남은 몫 × 걸음 비율 + 승강장 시간(길찾기 카드의 분과 같은 값에서 줄어든다 — 2026-11-28 사용자 「웹을 맞추기」).
// 승강장 시간은 서버가 넣은 걷기에만(walkAccessS) · 걸음 비율을 곱하지 않는다. 그린 길 ÷ 잰 걸음으로 바로 나누지 않는다 — 그린 길 길이가 서버 metres 와 달라 분이 어긋났다(서울역 1번 출구 96m · 그린 길 139m)
export function walkLeftS(legs:readonly RideLeg[], index:number, leftM:number, ratio = 1):number {
  const leg = legs[index];
  if (leg?.type !== 'walk') return 0;
  const access = walkAccessS(legs, index);
  return Math.max(0, leg.seconds - access) * walkShare(leg, leftM) * ratio + access;
}
// 마지막 걷기인가 — 이 구간부터 끝까지 탈 것이 없다(서버 ride_activity.walks_home 과 같다)
export const walksHome = (legs:readonly { type:string }[], index:number):boolean => index < legs.length && legs.slice(index).every(leg => leg.type === 'walk');
// 마지막 걷기의 목적지 도착 시각(ms) = 지금 + 걷기 카드의 남은 걷기(walkLeftS) + 이어지는 걷기. 마지막 걷기가 아니면 null.
//  앱 카드 · 잠금 화면 · 공유 화면이 모두 이 셈을 쓴다(2026-12-17 사용자 「내리고 다시 걷는 길에 시간을 다시 계산하는 그 기준에 맞춰야」) — 폰이 잠긴 동안은 앱 rideLockJudge 가 부른다
export function walkGoalMs(legs:readonly RideLeg[], index:number, leftM:number, pace:number | null, nowMs:number):number | null {
  if (!walksHome(legs, index)) return null;
  const afterS = legs.slice(index + 1).reduce((sum, leg) => sum + (leg.type === 'walk' ? leg.seconds : 0), 0);
  return nowMs + (walkLeftS(legs, index, leftM, walkPaceRatio(legs, index, pace)) + afterS) * 1000;
}
// 남은 걷기 거리(m) — 걷기 카드: 서버 metres × 남은 몫(처음엔 길찾기 카드의 거리 그대로)
export const walkLeftM = (legs:readonly RideLeg[], index:number, leftM:number):number => {
  const leg = legs[index];
  return leg?.type === 'walk' ? leg.metres * walkShare(leg, leftM) : 0;
};
// 타는 곳까지 남은 시간(초) — 기다리기 카드 · 탈 열차 고르기: 남은 걷기 + 서버가 넣지 않은 승강장 시간(지하철을 타러 가면).
// 역에 닿아 넘기면 남은 길 0 · 승강장 90초만 그때부터(2026-11-07 사용자 결정 — tests/ride_along_wait)
export const boardWalkS = (legs:readonly RideLeg[], index:number, leftM:number, ratio = 1):number =>
  walkLeftS(legs, index, leftM, ratio) + (legs[index + 1]?.type === 'ride' && !walkAccessS(legs, index) ? STATION_ACCESS_S : 0);
// 같은 역 갈아타기 걷기(초): 서버가 다음 구간에 실어 준 갈아타기 초(transfer — 탐색이 쓴 그 역 환승 시간 · 군자 63)가 있으면 여유 없이 그 값.
//  없으면(옛 응답) 다음 열차가 타는 곳에 닿는 시각(departs − wait) − 앞 열차가 내리는 시각 + 1분 여유 — 시각이 분으로 잘려 0~60초 더 크게 잡히고
//  그 값 − 1분 안에 오는 열차를 「못 탐」으로 숨겼다(2026-12-02 군자 7→5호선 · 하행 5183 을 숨기고 「다음 열차 7분 뒤」 — tests/ride_along_transfer_seconds)
export function transferS(previous:RideTrainLeg, next:RideTrainLeg):number {
  if (typeof next.transfer === 'number' && Number.isFinite(next.transfer) && next.transfer >= 0) return next.transfer;
  const ready = hm(next.departs) * 60 - next.wait, arrived = hm(previous.arrives) * 60;
  return Math.max(60, (ready - arrived + 86400) % 86400) + TRANSFER_SPARE_S;
}

// ---- 단계: 걷기 → 기다리기 → 타기 → … → 도착
export type RideStep = { kind:'walk'; leg:number } | { kind:'wait'; leg:number } | { kind:'ride'; leg:number } | { kind:'done' };
export function rideSteps(legs:readonly RideLeg[]):RideStep[] {
  const steps:RideStep[] = [];
  legs.forEach((leg, index) => { if (leg.type === 'walk') steps.push({kind: 'walk', leg: index}); else steps.push({kind: 'wait', leg: index}, {kind: 'ride', leg: index}); });
  steps.push({kind: 'done'});
  return steps;
}

// 앱에 넘기는 지금 자리(앱 Live Activity 를 서버 푸시로 갱신할 때 서버에 같이 보낸다 — 2026-12-01 syung-be 계약 PUT /api/ride/activity 의 leg · step · trainNo · alightAt):
//  leg 구간 차례(plan.legs 의 0부터) · step 단계 · trainNo 붙든 열차 id(「노선:번호」 — 지하철 구간의 기다리기 · 타기만, 걷기 · 버스 · 아직 못 붙들었으면 null)
//  alightAt 탄 열차로 셈한 지금 구간의 내릴 역 시각(유닉스 초 — 카드에 보이는 그 시각 · 2026-12-17 계약) · 마지막 걷기면 목적지 도착 시각(walkGoalMs). null = 모름(기다리기 · 갈아타는 걷기 · 셈 못 함 · 화면이 숨음) — 서버가 셈한다
//  walk 마지막 걷기의 길을 다시 찾았을 때만(again) 그 새 길 — 앱이 폰이 잠긴 동안 새 길로 셈한다(앱 다리까지만 · 서버 · 공유로는 안 보낸다)
export interface RideLegState { leg:number; step:'walk' | 'wait' | 'ride'; trainNo:string | null; alightAt?:number | null; walk?:RideWalkAgain }
export interface RideWalkAgain { seconds:number; metres:number; path:LngLat[] }
// 도착(done) · 타고 가는 중이 아니면 null
export function rideLegState(step:RideStep | null, legs:readonly { type:string }[], train:string | null, alightAt:number | null = null):RideLegState | null {
  if (!step || step.kind === 'done') return null;
  const subway = step.kind !== 'walk' && legs[step.leg]?.type === 'ride';
  const home = step.kind === 'walk' && walksHome(legs, step.leg), timed = home || (subway && step.kind === 'ride');
  const walk = home ? legs[step.leg] as RideWalkLeg : null;
  return {leg: step.leg, step: step.kind, trainNo: subway ? train : null, alightAt: timed ? alightAt : null,
    ...(walk?.again && walk.path ? {walk: {seconds: walk.seconds, metres: walk.metres, path: walk.path}} : {})};
}

// ---- 카드 글(components/ride_card.tsx 가 그린다)
// look: 카드 캐릭터 그림 이름 · detour: 작은 글 자리에 「다른 길 찾기 ›」 · flip: 오른쪽을 보는 그림이라 말풍선 쪽(왼쪽)으로 뒤집는다
// arrival: 도착 카드에만 — 도착 연기(components/ride_arrival.tsx)가 글을 나눠 쓴다(목적지 · 도착 시각 · 걸린 분)
// watch: 보기 전용 — 위치 공유 받는 화면(ui/ride_watch · lib/ride-share shareCard). 끝내기 단추 없음 · 열차 바꾸기 없음(actions.pick 을 넘기지 않는다)
export interface RideCardView { title:string; say:string | null; sub:string; detour:boolean; image:string; flip:boolean; following:boolean; arrival?:RideArrivalParts; dev?:RideDevView; info?:RideInfoView; fix?:RideFixView; watch?:boolean; done?:true; turn?:TurnView }
// turn: 걷는 동안의 다음 회전(회전을 모르거나 · 다 꺾었거나 · 길을 벗어났으면 칸 없음 · 2026-12-18)
// done: 도착 카드(「슝 도착!」 — 화면이 숨어 연기 arrival 을 미룬 것도). 앱은 arrival 이나 done 으로 도착을 안다(다리 rideCard 더하기만 · 2026-12-10 syung-app app/src/map/liveActivity.ts rideCardArrived)
// info: 지하철 · 버스를 탄 동안 지도 대신 보여 주는 정보 화면(여정 전체 역 목록 · 말풍선 글 — 2026-11-25 사용자 결정)
// sky: 내릴 곳 날씨를 물을 자리와 그 이름(자리를 모르면 칸 없음 — 다른 곳 날씨를 보여 주지 않는다)
export interface RideInfoView { list:RideListView; talk:RideTalk | null; sky?:RideSkySpot }
// talk 이 null = 지하철끼리 갈아타는 동안(기다리기 단계) — 말풍선은 기다리기 카드 글(title · say · sub) 그대로
// talk: 정보 화면의 말풍선 글(rideTalk · 2026-11-25 사용자 — 옆 목록과 겹치는 「지금 ○○ · 다음 ○○」 은 빼고 말하듯이). 글 조각마다 표시:
// line = 손으로 그은 밑줄(color = 그 노선 · 버스 색) · bold = 밑줄 없이 살짝 크게 · 진하게 · star = 별표
// 밑줄은 내릴 곳 · 갈아탈 것 두 곳만(2026-11-26 사용자 안 「나」 — 「밑줄이 너무 많다 · 다 똑같은 색」)
// 밑줄(line)은 내릴 곳 · 탈 것 두 곳만 — 색은 노란 색연필 하나(syung.css .rg-line · 2026-11-26 사용자 「노란색으로만 하자」)
export type RideSaid = string | { text:string; mark:'line' | 'bold' | 'star' };
export interface RideTalk { title:RideSaid[]; sub:RideSaid[]; todo:RideSaid[] | null }
// list: 여정 전체 역(정류장) 세로 목록(rideList · 2026-11-25 사용자 시안 15 — 이번 역이 목록 칸 가운데 · 넘친 위아래는 잘린다). at = 이번 역 줄 번호
// 줄: stop = 역 하나(edge: 구간의 첫 · 끝 역 — 옆 선을 거기서 끊는다 · off: 내릴 역) · gap = 갈아타기 구분 줄 · leg = 정류장 목록을 모르는 구간 한 줄
// marks: 그 역 줄에 그릴 열차(버스) 그림(2026-11-26 사용자 시안5 — 역 점 왼쪽 · 탄 것은 크게, 다른 열차는 작게 · 반투명)
// tag: 역 이름 옆 작은 표 글을 덮어쓴다(웹 위치 공유 받는 화면 lib/ride-share — 「출발」 · 「도착」 · 「강남역까지 걷는 중」 · 「여기서 내려요」) — 없으면 rideOffText
export type RideListRow = { kind:'stop'; name:string; color:string; edge:'first' | 'last' | null; off:boolean; marks?:RideMark[]; tag?:string } | { kind:'gap' } | { kind:'leg'; text:string; color:string };
// id: 누르면 그 열차로 바꾼다(planner plan id — 버스 · 탄 것은 null 이 아니어도 바꿀 것이 없다) · mine: 지금 탄 것 · bus: 버스 그림
// name: 다른 열차의 이름(「7호선 장암행」 — 누르면 뜨는 확인 팝업 글 · rideSwapAsk)
// slide: 탄 열차 그림을 그 줄 역 점에서 옆 역 줄 쪽으로 옮길 몫(-1 ~ 1 · 음수 = 위 줄 쪽 — 역 사이를 지도와 같은 예측 자리로 · 2026-11-26 사용자). 없으면 역 점 그대로
export interface RideMark { id:string | null; mine:boolean; bus:boolean; slide?:number; name?:string }
// 지금 구간의 열차 그림 자리(rideList 에 넘긴다): mine = 탄 것(이번 역 줄 — 역 사이면 다음 역 줄) · others = 같은 노선 · 가는 방향의 다른 열차(at = 구간 역 차례 · rideTrainSpots)
// others 의 slide: 그 열차 그림을 at 줄에서 옆 역 줄 쪽으로 옮길 몫(RideMark.slide 와 같은 뜻 · rideTrainSpots)
export interface RideListTrains { mine:string | null; bus:boolean; others:readonly { id:string; at:number; slide?:number; name?:string }[] }
// ahead: 이번 역(at 줄)을 떠나 다음 줄(같은 구간의 다음 역)로 가는 중 — 그리는 쪽이 다음 역에 「다음은 여기예요」(2026-11-26 사용자 안 B · 점은 움직이지 않는다 — 배터리). 역에 서 있거나 모르면 false(버스는 아직 늘 false)
// walking: 같은 역 지하철 갈아타기에서 탈 승강장까지 걷는 중(transferList) — 이번 줄(내린 노선의 갈아타는 역)의 「지금 여기예요」는 빼고 바로 아래 갈아타기 점선 줄 옆에 「환승구간 걷는 중」
//  웹 위치 공유 받는 화면의 걷는 중(출발 → 탈 곳)도 walking — 배지 글은 note, 새싹이(me)는 이번 줄이 아니라 그 점선 줄에
// note: 이번 줄 위 작은 글(「지금 여기예요」)을 덮어쓴다(walking 이면 점선 줄 배지 글) · me: 이번 줄에 새싹이 얼굴(캐릭터 그림 — 둘 다 웹 위치 공유 받는 화면만 · at -1 이면 이번 줄 없음)
export interface RideListView { rows:RideListRow[]; at:number; ahead:boolean; walking?:boolean; note?:string; me?:{ image:string; flip:boolean } }
export interface RideSkySpot { name:string; at:[number, number] }
// 카드(view)의 정보 화면 목록에 누를 수 있게 그린 다른 열차인가(components/ride_card TrainMark 의 단추 — 탄 것 · 버스 · id 없는 것은 단추가 아니다)
//  바깥(앱 다리 rideAct pick)에서 온 id 는 이것만 받는다 — 아무 id 나 받으면 기다리기에서 없는 열차로 「타는 중」이 됐다(PR #211 리뷰)
export function ridePickable(view:RideCardView | null, id:string):boolean {
  return !!view?.info?.list.rows.some(row => row.kind === 'stop' && !!row.marks?.some(mark => !mark.mine && !mark.bus && mark.id === id));
}
// dev: 개발자 회원만 — 카드에 [탔음] [안 탔음](answered: 이번 탑승에서 마지막으로 누른 것 · 2026-11-11 계획서 D2)
export interface RideDevView { answered:'rode' | 'not_rode' | null }
// fix: 슝의 탑승 판정을 사용자가 바로잡는 창구(지하철 구간의 기다리기 · 타는 중만 — 2026-11-26 사용자 결정 A+B · rideFixView)
//  buttons = 슝이 헷갈려 묻는 단추(main = 주 단추 모양) · links = 늘 보이는 글 링크
export type RideFixAct = 'boarded' | 'missed' | 'other' | 'stay' | 'undo';
// hint: 링크 앞에 적는 작은 글(타는 중 정보 화면 — 「다른 열차면 목록의 열차를 눌러요」)
export interface RideFixView { buttons:{ act:RideFixAct; text:string; main:boolean }[]; links:{ act:RideFixAct; text:string }[]; hint?:string }
// 바로잡기 창구를 그릴 상태: step 지금 단계 · undo 슝이 스스로 놓침으로 되돌렸다 · choosing 지도에서 탄 열차를 고르는 중
// listed: 타는 중 정보 화면의 역 목록에 열차 그림이 보인다(그 열차를 눌러 바꾼다)
export interface RideFixState { step:'wait' | 'ride'; undo:boolean; choosing:boolean; listed?:boolean }
// 카드 글을 바꾸는 것(title · say — null 이면 그대로)과 창구. 고르는 중 > 놓침으로 되돌림(B 묻기) > 늘 보이는 링크(A) 차례
// (붙든 열차가 떠났을 때 묻던 「열차에 탔어요?」는 뺐다 — 떠나는 순간 탄 것으로 본다 · 2026-11-26 사용자 결정)
// 타는 중은 「다른 열차예요 ›」 없이(2026-11-26 사용자 — 목록 · 지도의 열차를 바로 눌러 바꾼다) 목록이 보이면 「다른 열차면 목록의 열차를 눌러요」
export function rideFixView({step, undo, choosing, listed = false}:RideFixState):{ title:string | null; say:string | null; fix:RideFixView } {
  if (choosing) return {title: tr('탄 열차를 지도에서 눌러 주세요'), say: null, fix: {buttons: [], links: [{act: 'stay', text: tr('안 고를게요 ›')}]}};
  if (step === 'ride') return {title: null, say: null, fix: {buttons: [], links: [{act: 'missed', text: tr('못 탔어요 ›')}], ...(listed ? {hint: tr('다른 열차면 목록의 열차를 눌러요')} : {})}};
  const other = {act: 'other', text: tr('다른 열차를 탔어요 ›')} as const;
  if (undo) return {title: null, say: tr('못 탄 것 같아요'), fix: {buttons: [{act: 'undo', text: tr('아니에요, 탔어요'), main: false}], links: [other]}};
  return {title: null, say: null, fix: {buttons: [], links: [{act: 'boarded', text: tr('벌써 탔어요 ›')}, other]}};
}
// at: 도착 자리(도착 연기가 그 자리에 붙는다 — 모르면 「슝 도착!」 말풍선)
export interface RideArrivalParts { to:string; time:string; took:number; at?:LngLat | null }
// 캐릭터 그림(brand/characters — 슝 소개 사이트 그림). 그림이 없는 스타 세 모드(SCV · 드론 · 프로브)는 새싹으로(2026-11-04 확정)
const CHARACTER:Record<string, { file:string; flip:boolean }> = {
  sprout: {file: 'sprout-left.webp', flip: false}, builder: {file: 'builder-right.webp', flip: true}, seonbi: {file: 'seonbi-right.webp', flip: true}, visitor: {file: 'visitor-left.webp', flip: false},
};
export const characterOf = (look:string | null | undefined):{ file:string; flip:boolean } => CHARACTER[look ?? ''] ?? CHARACTER.sprout!;

const minutes = (seconds:number) => Math.max(1, Math.round(seconds / 60));
const roundM = (value:number) => Math.max(10, Math.round(value / 10) * 10);
// 화면에 보일 역 이름(지하철만 화면 언어로 — 버스 정류장은 이름표가 없어 로마자). 역 찾기 · 견주기는 한국어 이름으로 하고 글을 만들 때만 부른다
const shownStop = (leg:RideTrainLeg | RideBusLeg, name:string):string => leg.type === 'bus' ? placeLabel(name) : stationName(name);
const placeOf = (leg:RideTrainLeg | RideBusLeg, name:string) => leg.type === 'bus' ? tr('{station} 정류장', { station: placeLabel(name) }) : tr('{station}역', { station: stationName(name) });

// 목적지 이름 — 서버(services/i18n.py place) · 앱 잠금 화면(liveActivity.ts goalPlace)과 같은 글. 우리 역은 공식 이름(placeLabel 만 쓰면 「역」 없는 「서울숲」이 소리대로 바뀐다),
//  「…역」은 그 언어의 역 꼴(번역이 이미 Station · 駅 · 站 으로 끝나면 다시 붙이지 않는다). 그 밖은 장소 이름
function goalLabel(to:string):string {
  const station = stationName(to);
  if (station === to) return spotLabel(to);
  const suffix = tr('{station}역', { station: '' }).trim().toLowerCase();
  return to.endsWith('역') && !station.toLowerCase().endsWith(suffix) ? tr('{station}역', { station }) : station;
}

// 카드 아래 글에 「2/5 · 」 같은 단계 번호는 붙이지 않는다(2026-11-26 사용자 「이걸 길찾기 단계 번호라고 사용자가 어캐 아냐」 → 숫자 빼기)
// 걷기 카드: 「서울역 15번 출구까지 걸어요」 · 「70m · 1분」. 첫 걷기는 서버 글(출구까지 — 버스를 타러 가면 정류장 이름, 서버 글은 정류장 이름을 번역하지 않는다), 갈아타기 걷기는 다음 타는 곳, 마지막은 목적지
export function walkTitle(legs:readonly RideLeg[], index:number, toName:string):string {
  const leg = legs[index], next = legs[index + 1];
  if (!next) return tr('{place}까지 걸어요', { place: goalLabel(toName) });
  if (next.type === 'walk') return leg?.type === 'walk' && leg.label ? tr('{label} 걸어요', { label: walkLabel(leg.label, legs[index - 1]) }) : tr('다음 곳까지 걸어요');
  if (index === 0 && next.type === 'ride' && leg?.type === 'walk' && leg.label) return tr('{label} 걸어요', { label: leg.label });
  return tr('{place}까지 걸어요', { place: placeOf(next, next.from) });
}
export const walkSub = (leftM:number, leftS:number):string => `${roundM(leftM)}m · ${tr('{n}분', { n: minutes(leftS) })}`;

// 기다리기 · 갈아타기 카드: 「4호선 사당 방면 타는 곳으로」 · 한마디 · 「걸어서 2분 · 열차 5분 뒤 · 다음 9분 뒤」(갈아타기도 같다)
export function waitTitle(leg:RideTrainLeg | RideBusLeg):string {
  return leg.type === 'bus' ? tr('{line} {place} 방면 타는 곳으로', { line: busLabel(leg.route), place: placeLabel(leg.toward) }) : tr('{line} {place} 방면 타는 곳으로', { line: lineName(leg.line), place: stationName(leg.to) });
}
// 걷는 시간이 다 됐으면(0초) 「걸어서 1분」 대신 「승강장 도착」 · 버스는 「정류장 도착」(갈아타기도 같다) · arrived: 첫 열차(고른 열차)가 이 역에 들어왔다(pickedArrived)
// gone: 승강장 시간 전에 들어와 놓친 열차가 줄에 아직 있다(arrivalsS 에서는 뺐다) — 걸어서 못 타는 열차를 뺐을 때와 같은 글(「다음 열차」 · 놓침 한마디)
export function waitText(legs:readonly RideLeg[], index:number, walkS:number, arrivalsS:readonly number[] | null, turn:number, arrived = false, gone = false):{ say:string | null; sub:string } {
  const parts:string[] = [];
  parts.push(walkS > 0 ? tr('걸어서 {n}분', { n: minutes(walkS) }) : legs[index]?.type === 'bus' ? tr('정류장 도착') : tr('승강장 도착'));   // 버스는 정류장(2026-11-07 사용자 시험)
  if (!arrivalsS?.length) return {say: gone ? talkLine('miss', turn) : null, sub: parts.join(' · ')};   // 놓친 열차 말고는 아직 모름
  const leg = legs[index];
  const caught = catchable(arrivalsS, walkS, leg?.type === 'ride' ? RUN_S : 0), missed = caught.missed || gone, [first, second] = caught.next;
  const noun = leg?.type === 'bus' ? tr('{line}번', { line: busLabel(leg.route) }) : tr('열차');   // 버스는 「472번 3분 뒤」(2026-11-07 사용자 결정)
  if (first !== undefined) parts.push(firstTrainText(first, missed, arrived, noun));
  if (second !== undefined) parts.push(missed && !arrived ? tr('그다음 {n}분 뒤', { n: minutes(second) }) : tr('다음 {n}분 뒤', { n: minutes(second) }));
  return {say: talkLine(missed || first === undefined ? 'miss' : runKind(talkKind(first, walkS)), turn), sub: parts.join(' · ')};
}

function firstTrainText(firstS:number, missed:boolean, arrived:boolean, noun:string):string {
  if (arrived) return tr('{train} 도착 · 지금 타세요', { train: noun });
  return missed ? tr('다음 {train} {n}분 뒤', { train: noun, n: minutes(firstS) }) : tr('{train} {n}분 뒤', { train: noun, n: minutes(firstS) });
}

// 타기 카드: 「사당에서 내려요」 · 「5정거장 · 08:21」 → 한 정거장 남으면 「다음 역에서 내려요」
export const rideTitle = (leg:RideTrainLeg | RideBusLeg):string => tr('{place}에서 내려요', { place: shownStop(leg, leg.to) });


// 정보 화면의 「내려서 할 일」 한 줄(2026-11-25 사용자 — 말하듯이 · 중요한 말에 밑줄): 다음이 탈 것이면 「내리면 (5번 출구)로 나가 (2분) 걷고, (472번) 타요. (08:21)쯤 와요」
// (시각은 계획 출발 시각 · 버스는 「쯤 와요」 지하철은 「에 출발해요」 — 남은 분은 쓰지 않는다) · 걷기 구간 없이 갈아타면 「내리면 (2호선)으로 갈아타요. (08:21)에 출발해요」 · 마지막 탈 것이면 「내리면 (3번 출구)로 나가서 (4분)만 걸으면 도착이에요」.
// 출구 번호가 없으면(버스에서 내림 · 출구 자료 없음) 그 부분만 뺀다. 내린 뒤 걷기도 출구도 없으면 null(줄 없음)
export function rideNextText(legs:readonly RideLeg[], index:number):RideSaid[] | null {
  const leg = legs[index], next = legs[index + 1];
  if (!leg || leg.type === 'walk') return null;
  const walk = next?.type === 'walk' ? next : null, board = walk ? legs[index + 2] : next;
  const walkMin = walk && walk.seconds > 0 ? minutes(walk.seconds) : 0;
  // 중요한 말: 탈 노선 · 버스는 「탈 것」 밑줄 · 출구 번호 · 걷는 분 · 출발 시각은 살짝 크게만(2026-11-26 사용자 안 「나」) — 별표는 느낌표 한마디 몫(rideTalk · 날씨 tip)
  // 문장은 언어마다 어순이 달라 통째로 번역하고(tr) 표시 붙은 말만 trPieces 로 끼운다
  const exit = walk?.exit ? {text: tr('{n}번 출구', { n: walk.exit }), mark: 'bold'} as const : null;
  const walked = walkMin ? {text: tr('{n}분', { n: walkMin }), mark: 'bold'} as const : null;
  if (board && board.type !== 'walk') {
    // 버스 시각은 시간표 추정값(실시간 아님)이라 「…쯤 와요」 · 지하철은 「…에 출발해요」(2026-11-26 사용자 안 「가」)
    const isBus = board.type === 'bus', name = isBus ? tr('{line}번', { line: busLabel(board.route) }) : board.line;
    const time = {text: board.departs, mark: 'bold'} as const;
    const leaves:RideSaid[] = [' ', ...(isBus ? trPieces('{time}쯤 와요', {}, { time }) : trPieces('{time}에 출발해요', {}, { time }))];
    const line = {text: isBus ? name : lineName(name), mark: 'line'} as const;
    if (!exit && !walked) return [...trPieces('내리면 {line}{_ro} 갈아타요.', { _ro: toward(name) }, { line }), ...leaves];
    if (exit && walked) return [...trPieces('내리면 {exit}로 나가 {walk} 걷고, {line} 타요.', {}, { exit, walk: walked, line }), ...leaves];
    if (walked) return [...trPieces('내리면 {walk} 걷고, {line} 타요.', {}, { walk: walked, line }), ...leaves];
    return [...trPieces('내리면 {exit}로 나가서 {line} 타요.', {}, { exit: exit!, line }), ...leaves];
  }
  if (exit && walked) return trPieces('내리면 {exit}로 나가서 {walk}만 걸으면 도착이에요', {}, { exit, walk: walked });
  if (walked) return trPieces('내려서 {walk}만 걸으면 도착이에요', {}, { walk: walked });
  return exit ? trPieces('내리면 {exit}로 나가요', {}, { exit }) : null;
}
// 「…로 / …으로」: 받침이 없거나 ㄹ 받침이면 로(공항철도로 · 2호선으로 · 472번으로). 한글로 끝나지 않으면 로
function toward(word:string):string {
  const code = (word.codePointAt(word.length - 1) ?? 0) - 0xAC00;
  if (code < 0 || code > 11171) return '로';
  const final = code % 28;
  return final === 0 || final === 8 ? '로' : '으로';
}
// 정보 화면의 말풍선 글: 큰 글 「(오산)에서 내려요」(지금 탄 노선 색 밑줄) · 작은 글 「아직 (21정거장) 남았어요. (09:25)쯤 도착해요」(숫자는 살짝 크게만 · 2026-11-26 사용자 안 「나」) → 한 정거장 남으면 「다음 역에서 내려요!★」 · 내려서 할 일(rideNextText)
// arrives: 내릴 역 시각 글 — 탄 열차로 셈한 시각(엔진이 넘긴다) · 없으면 계획 시각
export function rideTalk(legs:readonly RideLeg[], index:number, stopsLeft:number, arrives:string | null = null):RideTalk {
  const leg = legs[index] as RideTrainLeg | RideBusLeg;
  const sub:RideSaid[] = stopsLeft <= 1 ? [{text: leg.type === 'bus' ? tr('다음 정류장에서 내려요!') : tr('다음 역에서 내려요!'), mark: 'star'}]
    : trPieces<RideSaid>('아직 {left} 남았어요. {time}쯤 도착해요', {}, { left: {text: tr('{n}정거장', { n: stopsLeft }), mark: 'bold'}, time: {text: arrives ?? leg.arrives, mark: 'bold'} });
  return {title: trPieces<RideSaid>('{place}에서 내려요', {}, { place: {text: shownStop(leg, leg.to), mark: 'line'} }), sub, todo: rideNextText(legs, index)};
}

// ---- 정보 화면의 여정 전체 역 목록(components/ride_card.tsx RideList 가 그린다 · 2026-11-25 사용자 시안 15)
// 탈 것 구간마다 역(정류장)을 차례대로 다 적고, 구간 사이에는 갈아타기 줄(글 없이 점선만 — 2026-11-26 사용자 「갈아타는 구간에 적어둔건 다 빼줘」)을 둔다. 처음 · 끝 걷기는 적지 않는다.
// namesOf: 그 구간의 역 이름(탄 곳 → 내릴 곳 · 사이 역 모두) — 모르면 null(버스 층이 그 노선을 모름): 그 구간은 「472번 논현역 → 압구정역」 한 줄(정류장을 지어 넣지 않는다).
// 지금 탄 구간에서 이번 역을 목록에서 못 찾으면(이름을 모름 · 목록과 다름) 그 구간은 이번 · 다음 · 내릴 곳만 적는다. 이번 역 줄을 못 정하면 null
// trains: 지금 구간의 열차 그림(없으면 그림 없이) — 다른 열차는 구간 역 이름을 다 알 때만(못 맞추면 이번 · 다음 · 내릴 곳만이라 줄이 구간 역과 안 맞는다)
export function rideList(legs:readonly RideLeg[], index:number, where:RideWhere, namesOf:(leg:RideTrainLeg | RideBusLeg) => readonly string[] | null, colorOf:(leg:RideTrainLeg | RideBusLeg) => string, trains:RideListTrains | null = null):RideListView | null {
  const rows:RideListRow[] = [];
  let at = -1, before:RideTrainLeg | RideBusLeg | null = null, othersFrom = -1;
  legs.forEach((leg, order) => {
    if (leg.type === 'walk') return;
    if (before) rows.push({kind: 'gap'});
    before = leg;
    const color = colorOf(leg), known = namesOf(leg);
    let names = known && known.length >= 2 ? known : null, here = -1;
    if (order === index) {
      here = names ? names.findIndex((name, spot) => name === where.now && (where.next == null || names![spot + 1] === where.next)) : -1;
      if (here < 0 && names) here = names.indexOf(where.now);
      if (here < 0) { names = [where.now, where.next, leg.to].filter((name, spot, all):name is string => !!name && all.indexOf(name) === spot); here = 0; }
      else if (names) othersFrom = rows.length;
    }
    if (!names) { rows.push({kind: 'leg', text: `${leg.type === 'bus' ? tr('{line}번', { line: busLabel(leg.route) }) : lineName(leg.line)} ${shownStop(leg, leg.from)} → ${shownStop(leg, leg.to)}`, color}); return; }
    if (here >= 0) at = rows.length + here;
    const last = names.length - 1;
    names.forEach((name, spot) => rows.push({kind: 'stop', name: shownStop(leg, name), color, edge: edgeOf(spot, last), off: spot === last}));
  });
  if (at < 0) return null;
  // 지나온 구간의 내린 역 줄(이번 줄 앞)은 「여기서 내려요」 표를 뺀다 — 이미 내렸다(2026-12-03 사용자 「석계역 1호선으로 갈아탔는데 6호선 석계역에서도…」)
  rows.forEach((row, order) => { if (order < at && row.kind === 'stop') row.off = false; });
  const ahead = !!where.ahead && nextIsStop(rows, at);
  if (trains) {
    const mark = (row:number, item:RideMark) => { const target = rows[row]; if (target?.kind === 'stop') target.marks = [...target.marks ?? [], item]; };
    const mineRow = ahead ? at + 1 : at;
    // 역 사이면 간 몫만큼 선 중간에: 떠나기 전(이번 역 줄)은 아래로 · 달리는 중(다음 역 줄)은 위로 남은 만큼(2026-11-26 사용자 「저 화면에서 지하철 움직이게」)
    const share = nextIsStop(rows, at) ? where.share ?? null : null;
    let slide = share ?? 0;
    if (share !== null && ahead) slide = share - 1;
    mark(mineRow, {id: trains.mine, mine: true, bus: trains.bus, ...(slide ? {slide} : {})});
    // 탄 것과 같은 줄이면 다른 열차는 그리지 않는다(그림이 겹친다)
    if (othersFrom >= 0) for (const other of trains.others) if (othersFrom + other.at !== mineRow) mark(othersFrom + other.at, {id: other.id, mine: false, bus: trains.bus, ...(other.slide ? {slide: other.slide} : {}), ...(other.name ? {name: other.name} : {})});
  }
  return {rows, at, ahead};
}
// 내릴 역 줄(off)의 표 글(2026-12-04 사용자): 목록에서 그 줄 뒤에 줄(갈아타기 줄 · 다음 구간)이 남았으면 갈아타는 역 「여기서 갈아타요」,
//  목록 마지막 줄이면 마지막으로 내리는 역 「여기서 내려요」. 내릴 역 줄이 아니면 null. 웹 ride_card.tsx · 앱 RideList.tsx 가 같이 쓴다
export function rideOffText(rows:readonly RideListRow[], order:number):string | null {
  const row = rows[order];
  if (row?.kind !== 'stop' || !row.off) return null;
  return order < rows.length - 1 ? tr('여기서 갈아타요') : tr('여기서 내려요');
}
// 목록 줄 높이(웹 syung.css .rg-list li · 앱 RideList.tsx): 보통 줄 40px · 큰 줄(이번 역 — 역 사이를 달리면 다음 역) 72px
export const RIDE_ROW_PX = 40, RIDE_FOCUS_PX = 72;
// 역 이름 글자 크기(가장 큰 값 · 가장 작은 값): 보통 줄 20 → 16px · 큰 줄 34 → 20px. 긴 이름(「서울과학기술대입구교차로」)이 줄 너비를 넘으면 줄여 다 보인다(2026-12-21 사용자 「텍스트 짤려」)
export const RIDE_NAME_PX = [20, 16] as const, RIDE_FOCUS_NAME_PX = [34, 20] as const;
// 글자 폭(em) 어림 — 둥근 글꼴 Jua 를 Chrome 에서 잰 값보다 조금 넉넉히(한글 0.80~0.83 · 숫자 · 영문 0.41~0.70 · 점 0.2 · 빈칸 0.3). 그 밖(한자 · 가나 등)은 1
const nameCharEm = (char:string):number => {
  if (/[\uac00-\ud7a3\u3131-\u318e]/.test(char)) return 0.86;
  if (/[0-9A-Za-z]/.test(char)) return 0.64;
  if (/[\s.,·:;'"()[\]\-/]/.test(char)) return 0.34;
  return 1;
};
// 이름 한 줄의 폭(em — 글자 크기를 곱하면 px)
export function rideNameEm(name:string):number {
  return [...name].reduce((sum, char) => sum + nameCharEm(char), 0);
}
// 이름 옆 작은 표(「여기서 내려요」 — 12px 굵게 · 좌우 8px 안쪽 여백 · 이름과 8px 사이)가 차지하는 폭(px). 표가 없으면 0
export function rideTagPx(tag:string | null | undefined):number {
  return tag ? Math.ceil(rideNameEm(tag) * 12 * 1.1) + 16 + 8 : 0;
}
// 이름이 room(px — 이름과 표가 놓이는 줄 너비)에 들어가는 글자 크기: base 에서 least 까지 줄인다. least 로도 넘치면 text 를 「…」로 자른다
//  웹은 글자 크기를 CSS 로 같은 셈(syung.css .rg-list li.now b — --rg-em · --rg-tag) · 앱 RideList 는 이 함수로(SVG 글씨라 넘치면 잘리기만 한다)
export function rideNameFit(name:string, room:number, base:number, least:number, tag?:string | null):{ size:number; text:string } {
  const width = Math.max(0, room - rideTagPx(tag));
  const size = Math.max(least, Math.min(base, Math.floor(width / Math.max(rideNameEm(name), 0.01))));
  if (rideNameEm(name) * size <= width || !width) return { size, text: name };
  const chars = [...name];
  let used = rideNameEm(name) + 1;   // 「…」 몫 1em
  while (chars.length > 1 && used * size > width) used -= nameCharEm(chars.pop() ?? '');
  return { size, text: `${chars.join('').trimEnd()}…` };
}
// 지나온 노선 선의 끝(2026-12-05 사용자 「내가 탄 지하철 이동만큼 옆 라인도 색 변경」): 목록 첫 줄 맨 위에서 탄 열차 그림 자리까지 px.
//  그림 자리 = 큰 줄 역 점 + slide × 옆 줄 역 점까지 거리(ride_card TrainMark · 앱 RideTrain 과 같은 셈). 탄 것 그림이 없으면 이번 역(at) 점.
//  첫 역 점 위(아직 안 떠남)면 0 — 그리는 쪽은 이 자리 위쪽 선만 흐리게(.72) 하고, 0 보다 크면 첫 줄 위 선(위 끝 빗금 포함)도 흐리게 한다. 웹 · 앱이 같이 쓴다
export function ridePassedPx(list:RideListView):number {
  const focus = list.ahead ? list.at + 1 : list.at;
  const height = (order:number) => order === focus ? RIDE_FOCUS_PX : RIDE_ROW_PX;
  const focusRow = list.rows[focus], mine = focusRow?.kind === 'stop' ? focusRow.marks?.find(mark => mark.mine) : undefined;
  const row = mine ? focus : list.at, slide = mine?.slide ?? 0;
  const step = (height(row) + height(row + Math.sign(slide))) / 2;
  let top = 0;
  for (let order = 0; order < row; order++) top += height(order);
  const spot = top + height(row) / 2 + slide * step;
  return spot > height(0) / 2 ? spot : 0;
}
// 지하철에서 내려 같은 역에서 지하철로 갈아타는 기다리기의 목록(2026-12-03 사용자 — 6호선 석계 → 1호선 석계): index = 탈 구간(바로 앞 구간도 지하철일 때만 · 아니면 null)
//  탈 승강장까지 걷는 중(walkS > 0)이면 이번 줄 = 내린 노선의 갈아타는 역 · 「여기서 내려요」 표는 빼고(이미 내렸다) walking(「환승구간 걷는 중」)
//  승강장에 닿았으면(walkS 0 — waitText 「승강장 도착」과 같은 때) 이번 줄 = 탈 노선의 그 역(「지금 여기예요」)
export function transferList(legs:readonly RideLeg[], index:number, walkS:number, namesOf:(leg:RideTrainLeg | RideBusLeg) => readonly string[] | null, colorOf:(leg:RideTrainLeg | RideBusLeg) => string):RideListView | null {
  const previous = legs[index - 1], leg = legs[index];
  if (previous?.type !== 'ride' || leg?.type !== 'ride') return null;
  if (walkS <= 0) return rideList(legs, index, {now: leg.from, next: null}, namesOf, colorOf);
  const list = rideList(legs, index - 1, {now: previous.to, next: null}, namesOf, colorOf);
  if (!list) return null;
  const rows = list.rows.map((row, order) => order === list.at && row.kind === 'stop' ? {...row, off: false} : row);
  return {...list, rows, walking: true};
}
// 목록의 다른 열차를 누르면 바로 바꾸지 않고 묻는 팝업 글(2026-11-26 사용자 「탑승한 지하철 바꿀 거냐고 물어볼까?」): [바꾸기]일 때만 바꾼다 · 이름을 모르면 이름 줄 없이
export function rideSwapAsk(name:string | null | undefined):{ title:string; name:string | null; yes:string; no:string } {
  return {title: tr('이 열차로 바꿀까요?'), name: name || null, yes: tr('바꾸기'), no: tr('취소')};
}
// 끝내기 단추(오른쪽 위 구석 아이콘 단추 · 이름 RIDE_END_LABEL)를 누르면 바로 끝내지 않고 새싹이 말풍선으로 묻는 글(2026-12-03 사용자 확정 — 작은 글 없음):
// yes = [끝내기](타고 가기를 끝낸다) · no = [계속 가기](주 단추 — 물음만 닫는다). 웹 · 앱(app/src/sheets/RideCard.tsx)이 같은 글을 쓴다
export function rideEndAsk():{ title:string; yes:string; no:string } {
  return {title: tr('타고 가기를 끝낼까요?'), yes: tr('끝내기'), no: tr('계속 가기')};
}
// 타고 가기 끝내기 단추 이름(글자 없는 아이콘 단추의 title · aria — 2026-12-03 사용자 「안내 종료」 · 앱 accessibilityLabel 도 이 값)
export const RIDE_END_LABEL = tr('안내 종료');
// 그 단추 아이콘(2026-12-03 사용자 「B가 안내 종료처럼 보인다」 — 경로 선(점-선-점) + 빗금): 24 칸 · 선 굵기 stroke · 둥근 끝 · 점은 속 찬 동그라미.
//  빗금이 경로를 지나는 곳은 굵기 gap 만큼 틈을 낸 뒤 같은 빗금을 잉크로 긋는다(웹은 판이 반투명이라 틈을 도려낸다). 웹 ride_card.tsx RideEnd · 앱 RideCard 가 같은 값을 그린다
export const RIDE_END_ICON = {
  route: 'M7.5 19H16a3.5 3.5 0 0 0 0-7H8a3.5 3.5 0 0 1 0-7h8.5',
  dots: [[5, 19], [19, 5]] as const,
  dotR: 2.5,
  slash: 'M3 3l18 18',
  stroke: 2.2,
  gap: 3.6,
} as const;
// 위치 없이 따라가는 동안 새싹이 말풍선 한 줄(2026-12-03 범위 추가 ④ — 동의를 취소했거나 위치 권한이 막혔을 때 · 위치가 오면 사라진다)
export const RIDE_NO_LOCATION_SAY = tr('위치 없이 시간표로 따라가요');
// 열차가 그 구간(stations: 탄 역 → 내릴 역)을 가는 방향으로 달리는 중인가 — rideStops 로 선 역(막 지난 역) · 다음 역을 찾고, 다음 역이 그 열차의 앞으로 갈 차례(seqIds)에 있어야 한다
//  (반대 방향 열차가 탄 역에 서 있으면 rideStops 는 그 역을 주지만 다음 역은 그 열차 차례에 없다). 내릴 역에 닿았으면 next null
// 방향은 구간 역이 예측 차례(seqIds)에 같은 차례로 놓였는지로 본다(2026-11-26 실제 응답 — 예측 차례 맨 앞에는 막 지난 역(previous)이 남아,
//  다음 역 하나만 seqIds 에 있는지 보면 반대 방향 열차도 통과해 하행 구간 목록에 상행 열차가 섞였다 · 중곡 「카카오엔 없는 열차」 · 있다 사라졌다).
//  구간 역이 둘 넘게 seqIds 에 있고 그 자리가 구간 차례대로 커질 때만 가는 방향
// 내릴 역에 닿은 열차는 아직 그 역에 서 있을 때만(떠났으면 구간 밖): 차례(seqIds)에는 막 지난 역도 남아 있어 내릴 역을 지나 달리는 열차도,
//  반대 방향으로 내릴 역 → 그 앞 역을 지난 열차도 rideStops 가 「내릴 역에 닿음」으로 준다(2026-11-26 7호선 먹골 → 중화 — 중화 줄에 두 대)
function goingAlong(track:PlanTrack, stations:readonly number[]):{ now:number; next:number | null } | null {
  const order = stations.map(id => track.seqIds.indexOf(id)).filter(spot => spot >= 0);
  if (order.length < 2 || order.some((spot, index) => index > 0 && spot <= order[index - 1]!)) return null;
  const stops = rideStops(track, stations);
  if (!stops) return null;
  if (stops.next == null) return leftStation(track, stops.now) ? null : stops;
  return track.seqIds.includes(stops.next) ? stops : null;
}
// 정보 화면 목록에 그릴 같은 노선 · 가는 방향 다른 열차(2026-11-26 사용자 — 누르면 그 열차로 바꾼다): at = 구간 역 차례(서 있으면 그 역 · 역 사이면 다음 역 — rideAhead). 탄 열차(mine)는 빼고
// slide: 탄 열차와 같은 셈(rideShare)으로 역 사이 선을 따라 옮길 몫 — 서 있으면 다음 역 쪽으로 간 몫 · 달리는 중이면 다음 역 줄에서 위로 남은 몫(2026-11-26 사용자 「다 움직여」). 0 이면 없음
export function rideTrainSpots(tracks:readonly { id:string; track:PlanTrack }[], stations:readonly number[], mine:string | null):{ id:string; at:number; slide?:number }[] {
  const spots:{ id:string; at:number; slide?:number }[] = [];
  for (const {id, track} of tracks) {
    if (id === mine) continue;
    const stops = goingAlong(track, stations);
    if (!stops) continue;
    const ahead = rideAhead(track, stops.now, stops.next), share = rideShare(track, stops.now, stops.next);
    const at = stations.indexOf(ahead ? stops.next! : stops.now), slide = ahead ? share - 1 : share;
    if (at >= 0) spots.push({id, at, ...(slide ? {slide} : {})});
  }
  return spots;
}
// 「탔어요 · 벌써 탔어요」를 누르면 탄 열차로 볼 것(2026-11-26 사용자 — 「가는 방향쪽 가장 가까운」): 같은 노선 · 가는 방향 열차 가운데 탄 역에 닿았고(서 있음 · 떠남)
// 아직 내릴 역 전인 것 중 탄 역에서 가장 가까운 것(서 있으면 0). 먼저 막 지난 역의 구간 차례로, 같은 역 사이면 다음 역까지 남은 거리가 먼 쪽으로 견준다
// (지난 역은 예측 차례 seqIds 에서 빠지기도 해 지난 역 기준 몫은 못 센다 — 다음 역은 goingAlong 이 차례에 있음을 보장한다 · PR #178 리뷰). 없으면 null(부르는 쪽이 붙든 · 고른 · 길찾기 열차로)
// 지도 예측은 20초~1분 늦은 줄로 그려 사용자가 이미 탄 열차가 아직 앞 역(탄 역 바로 전)에 보일 수 있다 — 그 열차(coming)는 탄 역을 지난 열차가
//  탄 역에 서 있거나 탄 역 ~ 다음 역 사이(spot 0)일 때만 진다. 이미 다음 역에 닿은 열차보다는 앞 역 열차가 탄 것이다(2026-11-30 사용자 · 합정 6호선 —
//  앞 역 망원의 열차를 탔는데 14분 전에 떠난 광흥창 열차를 골라 「지금 광흥창」 · 위치 3번 뒤 기다리기로 되돌아감)
export function boardedPick(tracks:readonly { id:string; track:PlanTrack }[], stations:readonly number[]):string | null {
  let best:{ id:string; spot:number; left:number } | null = null, coming:{ id:string; away:number } | null = null;
  for (const {id, track} of tracks) {
    const stops = goingAlong(track, stations);
    if (!stops) { const away = comingTo(track, stations); if (away !== null && (!coming || away < coming.away)) coming = {id, away}; continue; }
    if (stops.next == null) continue;
    const spot = stations.indexOf(stops.now), left = track.cum[track.seqIds.indexOf(stops.next)]! - track.dist;
    if (!best || spot < best.spot || (spot === best.spot && left > best.left)) best = {id, spot, left};
  }
  if (coming && (!best || best.spot >= 1)) return coming.id;
  return best?.id ?? null;
}
// 기다리는 동안 지도에서 탈 역에 들어와 서 있는 같은 노선 · 가는 방향 열차(구간 역 둘 넘게 차례대로 지나는 것 — goingAlong · 아직 탈 역을 떠나지 않음).
//  곧 올 열차 줄은 한 방향에 두 칸뿐이라 멈춘 열차(2026-12-02 7호선 7141 — 12:52 공릉에서 멈춘 채 「4분 후」)가 칸을 차지하면 실제로 들어오는 열차가 줄에 아예 없다
//  (그날 먹골 하행 7203 · 7205) — 줄에서만 고르면 지도에 와 있는 열차를 못 탔다. 부르는 쪽이 줄에 있는 열차는 빼고 쓴다
export function mapArrived(tracks:readonly { id:string; track:PlanTrack }[], stations:readonly number[]):string[] {
  const board = stations[0];
  return tracks.flatMap(({id, track}) => {
    const stops = goingAlong(track, stations);
    return stops && board !== undefined && stops.now === board && !leftStation(track, board) ? [id] : [];
  });
}
// 탄 역 바로 전 역을 지나 탄 역으로 오는 중인 열차의 탄 역까지 남은 거리(m — 같은 방향이 아니거나 아직 그 전이면 null)
function comingTo(track:PlanTrack, stations:readonly number[]):number | null {
  const board = stations[0], next = stations[1];
  if (board === undefined || next === undefined) return null;
  const at = track.seqIds.indexOf(board), previous = track.seqIds[at - 1];
  if (at < 1 || previous === undefined || track.seqIds.indexOf(next) <= at || reached(track, board) || !reached(track, previous)) return null;
  return track.cum[at]! - track.dist;
}
// 2호선은 성수에서 열차 번호가 바뀐다(같은 열차가 새 번호로 계속 돈다 — 2026-11-25 녹화: 성수에서 끝난 번호 246 가운데 173 이 5분 안에 새 번호로 성수를 떠남, 3078 → 3132).
//  지도 예측은 행선지 「성수」 열차를 성수에 세워 두고 새 번호는 따로 그려, 성수 너머로 타고 가면 탄 열차를 놓쳐 시각으로만 내렸다(2026-11-27 재생 시험 시청 → 잠실)
// ringEnded: 탄 열차 예측이 성수에서 끝났다(마지막 역이 성수 · 닿음) — 구간이 성수 너머로 갈 때만(성수에서 내리면 이어 탈 것이 없다)
export const RING_SWAP_STATION = '성수';
export function ringEnded(track:PlanTrack | null, stations:readonly number[], ringId:number):boolean {
  const at = stations.indexOf(ringId);
  return !!track && at >= 0 && at < stations.length - 1 && track.seqIds[track.seqIds.length - 1] === ringId && reached(track, ringId);
}
// 이어 탈 열차: 끝난 때 이미 지도에 있던 열차(seen — 앞차와, 앞차가 성수에서 바꾼 번호)가 아니고 성수 너머 구간을 가는 열차 가운데 성수에 가장 가까운 것(없으면 null)
//  (끝난 때 성수 너머를 가던 열차만 빼면 성수에 서 있던 앞차의 새 번호를 골랐다 — 재생 시험 3078 끝 → 6130(3076 의 새 번호)을 붙듦)
export function ringSuccessor(tracks:readonly { id:string; track:PlanTrack }[], stations:readonly number[], ringId:number, seen:ReadonlySet<string>):string | null {
  const rest = stations.slice(Math.max(0, stations.indexOf(ringId)));
  return boardedPick(tracks.filter(({id}) => !seen.has(id)), rest);
}
// 기다리는 중: 고른 열차가 탈 역에 오기 전에 성수에서 번호가 바뀔 열차인가 — 지도 예측 차례가 성수에서 끝나고 탈 역이 차례에 없다(행선지 「성수」 열차 · 성수 다음 역들에서 기다릴 때).
//  이런 열차는 성수에서 곧 올 열차 줄에서 빠졌다가 1 ~ 2분 뒤 새 번호로 다시 나온다(2026-12-02 건대입구 내선: 3170 이 11:39:48 빠짐 → 3206 이 11:41:28 「전역 출발」).
//  빠진 것을 「올 때가 지나 사라짐 · 줄에서 빠짐」(trainGone · boardNow pickedMissing)으로 보면 탈 시각이 지난 갈아타기에서 그 순간 새로 고른 뒤 열차(아직 한양대 쪽)를
//  탄 것으로 넘겼다(2026-12-02 사용자 「건대에서 갈아타려고 기다리는데 갑자기 왜 한양대 지하철 위에서 타고있지」)
export function ringSwapAhead(track:PlanTrack, fromId:number, nameOf:(id:number) => string | undefined):boolean {
  const last = track.seqIds[track.seqIds.length - 1];
  return last !== undefined && !track.seqIds.includes(fromId) && nameOf(last) === RING_SWAP_STATION;
}
// 이번 역 줄 바로 뒤가 같은 구간의 역 줄인가(갈아타기 줄 · 다른 구간이면 달리는 표시를 하지 않는다)
function nextIsStop(rows:readonly RideListRow[], at:number):boolean {
  const now = rows[at], next = rows[at + 1];
  return now?.kind === 'stop' && next?.kind === 'stop' && now.edge !== 'last';
}
function edgeOf(spot:number, last:number):'first' | 'last' | null {
  if (spot === 0) return 'first';
  return spot === last ? 'last' : null;
}

// where: 지금 역(정류장) · 다음 역 이름(rideStops · 버스 층 journeyStopAt) — 모르면 null(그때는 예전 글 그대로)
export function rideSub(legs:readonly RideLeg[], index:number, stopsLeft:number, where:RideWhere | null = null, arrives:string | null = null):string {
  const leg = legs[index] as RideTrainLeg | RideBusLeg, parts = where ? [tr('지금 {place}', { place: shownStop(leg, where.now) })] : [];
  if (stopsLeft <= 1) return [...parts, leg.type === 'bus' ? tr('다음 정류장에서 내려요') : tr('다음 역에서 내려요')].join(' · ');
  if (where?.next) parts.push(tr('다음 {place}', { place: shownStop(leg, where.next) }));
  return [...parts, tr('{n}정거장', { n: stopsLeft }), arrives ?? leg.arrives].join(' · ');
}
// ahead: 이번 역을 떠나 다음 역으로 가는 중(rideAhead — 지하철만 · 역에 서 있거나 모르면 false)
// share: 이번 역 → 다음 역 사이 간 몫(0 ~ 1 · 지도와 같은 예측 자리 — rideShare). 모르면 없음(목록의 탄 열차 그림이 역 줄에 붙어 선다)
export interface RideWhere { now:string; next:string | null; ahead?:boolean; share?:number }
// 도착 카드: 「슝 도착!」 · 「강남역 · 08:40 · 32분 걸렸어요」
export function doneParts(toName:string, now:Date, startedMs:number):RideArrivalParts {
  const pad = (value:number) => String(value).padStart(2, '0');
  return {to: goalLabel(toName), time: `${pad(now.getHours())}:${pad(now.getMinutes())}`, took: minutes((+now - startedMs) / 1000)};
}
// 길의 끝(도착 표시 · 도착 때 카메라): 끝에서부터 — 걷기 · 버스는 길 끝점, 지하철은 내린 역(stationSpot). 모르면 null
export function rideEndSpot(legs:readonly RideLeg[], stationSpot:(id:number) => LngLat | null):LngLat | null {
  for (let index = legs.length - 1; index >= 0; index--) {
    const leg = legs[index]!;
    if (leg.type === 'ride') {
      const id = leg.stations.at(-1), spot = id === undefined ? null : stationSpot(id);
      if (spot) return spot;
      continue;
    }
    const end = leg.path?.at(-1);
    if (end) return end;
  }
  return null;
}
export function doneSub(toName:string, now:Date, startedMs:number):string {
  const {to, time, took} = doneParts(toName, now, startedMs);
  return `${to} · ${time} · ${tr('{n}분 걸렸어요', { n: took })}`;
}

// 열차 위 진행: 열차 예측(trains/plan)의 지나갈 역 차례(seq · cum)와 지금 자리(dist)로
// 그 역에 닿았나(cum 의 앞뒤 역 사이 3% 안쪽까지) · 그 역을 떠났나(다음 역까지 10% 넘게) · 내릴 역까지 남은 정거장
export interface PlanTrack { seqIds:readonly number[]; cum:readonly number[]; dist:number }
const gapAt = (cum:readonly number[], index:number) => Math.abs((cum[index + 1] ?? cum[index]!) - (cum[index - 1] ?? cum[index]!)) / 2 || 1;
export function reached({seqIds, cum, dist}:PlanTrack, stationId:number):boolean {
  const index = seqIds.indexOf(stationId);
  return index >= 0 && dist >= cum[index]! - gapAt(cum, index) * 0.03;
}
export function leftStation({seqIds, cum, dist}:PlanTrack, stationId:number):boolean {
  const index = seqIds.indexOf(stationId);
  if (index < 0) return seqIds.length > 0 && dist >= (cum[0] ?? 0);   // 그 역이 이미 지나간 차례에서 빠졌다
  return dist > cum[index]! + gapAt(cum, index) * 0.1;
}
// 탄 열차가 선 역(또는 막 지난 역)과 다음 역 — 탄 구간(stations: 탄 역 → 내릴 역, 사이 역 모두) 안에서, 닿음은 reached 와 같은 셈.
// 예측(seqIds)은 앞으로 갈 역 몇 개뿐이다(2026-11-07 화면에서 10개 — 먼 내릴 역은 없다): 예측에 처음 보이는 구간 역 앞은 이미 지난 역(leftStation 과 같음),
// 그 뒤 예측에 없는 역은 아직 먼 역. 구간 역이 하나도 예측에 없거나 아직 탄 역 전이면 null
export function rideStops(track:PlanTrack, stations:readonly number[]):{ now:number; next:number | null } | null {
  const first = stations.findIndex(id => track.seqIds.includes(id));
  if (first < 0) return null;
  let now:number | null = first > 0 ? stations[first - 1]! : null;
  for (const id of stations.slice(first)) {
    if (!track.seqIds.includes(id) || !reached(track, id)) return now == null ? null : {now, next: id};
    now = id;
  }
  return now == null ? null : {now, next: null};
}
// 이번 역을 떠나(leftStation) 다음 역으로 가는 중인지 — 아직 이번 역에 서 있거나(떠나지 않음) 두 역 중 하나가 예측에 없으면 false
// 이번 역 → 다음 역 사이에서 열차가 간 몫(0 ~ 1 · 2026-11-26 사용자 「목록에서도 지하철 움직이게」) — 두 역 중 하나가 예측에 없거나 다음 역이 없으면 0
export function rideShare({seqIds, cum, dist}:PlanTrack, nowId:number, nextId:number | null):number {
  const from = nextId == null ? -1 : seqIds.indexOf(nowId), to = nextId == null ? -1 : seqIds.indexOf(nextId);
  if (from < 0 || to <= from) return 0;
  const start = cum[from]!, span = cum[to]! - start;
  return span > 0 ? Math.min(1, Math.max(0, (dist - start) / span)) : 0;
}
export function rideAhead(track:PlanTrack, nowId:number, nextId:number | null):boolean {
  if (nextId == null || !leftStation(track, nowId)) return false;
  const from = track.seqIds.indexOf(nowId), to = track.seqIds.indexOf(nextId);
  return from >= 0 && to > from;
}
export function stopsLeft({seqIds, cum, dist}:PlanTrack, stations:readonly number[]):number | null {
  const goal = seqIds.indexOf(stations[stations.length - 1]!);
  if (goal < 0) return null;
  let count = 0;
  for (let index = 0; index <= goal; index++) if (cum[index]! > dist + gapAt(cum, index) * 0.03) count++;
  return count;
}
// 열차를 못 따라갈 때(지도에 없음): 탄 시각 · 내릴 시각 사이 지난 몫으로. 길찾기가 정한 열차보다 앞 열차를 타 아직 탄 시각 전이면 지난 몫 0
//  (전에는 하루를 한 바퀴 돈 몫으로 셈해 막 탔는데 「다음 역에서 내려요」 — 2026-11-07 화면)
export function stopsLeftByTime(leg:RideTrainLeg | RideBusLeg, now:Date):number {
  const start = hm(leg.departs), end = hm(leg.arrives), span = ((end - start + 1440) % 1440) || 1, since = (now.getHours() * 60 + now.getMinutes() - start + 1440) % 1440;
  const gone = since < 720 ? since : 0;
  return Math.max(1, Math.ceil(leg.stops * (1 - Math.min(1, gone / span))));
}
// 시각 기준(위치를 못 쓸 때): 그 구간이 끝났나 — 걷기는 다음 탈 것이 타는 곳에 닿을 시각, 타기는 내릴 시각
export function legOverByTime(legs:readonly RideLeg[], index:number, now:Date, planArrives:string):boolean {
  const leg = legs[index], next = legs[index + 1], nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const passed = (time:string, less = 0) => { const at = hm(time) - less; return ((nowMin - at + 1440) % 1440) < 720; };
  if (!leg) return true;
  if (leg.type !== 'walk') return passed(leg.arrives);
  if (!next) return passed(planArrives);
  if (next.type === 'walk') return false;
  return passed(next.departs, next.wait / 60);
}

// 걷기를 시각으로 끝낼 때(위치를 못 쓸 때 — ui/ride_along 걷기): 지하철에서 내린 뒤의 마지막 걷기는 계획 도착 시각이 지났고 걷기를 시작한 뒤(walkSinceMs) 걷는 시간 + (내린 역 밖으로 나오는 시간)도 지났을 때
//  (계획보다 늦은 열차를 타 늦게 내리면 계획 도착 시각이 이미 지나 지하에서 내리자마자 「슝 도착!」이 떴다 — 2026-11-27 재생 시험 시청 → 잠실 6분 늦게 내림)
//  그 밖의 걷기(마지막이 아니거나 · 걷기만 · 버스에서 내린 뒤)는 legOverByTime 그대로
export function walkOverByTime(legs:readonly RideLeg[], index:number, now:Date, planArrives:string, walkSinceMs:number):boolean {
  if (!legOverByTime(legs, index, now, planArrives)) return false;
  const leg = legs[index];
  if (leg?.type !== 'walk' || legs[index + 1] || legs[index - 1]?.type !== 'ride' || !Number.isFinite(leg.seconds)) return true;
  return now.getTime() - walkSinceMs >= (leg.seconds + (walkAccessS(legs, index) ? 0 : STATION_ACCESS_S)) * 1000;   // 서버 seconds 에 이미 있으면 더하지 않는다(다시 찾은 걷기만 더한다)
}

// ---- 지하철 진행 판단(ui/ride_along 의 tick 이 부른다 — 시험으로 멈춤 · 잘못 고름을 막는다)
export const BOARD_FALLBACK_MS = 45000;   // 탈 열차를 지도에서 못 찾을 때 도착 0초부터 이만큼 지나면 탄 것으로
export const BOARD_GIVE_UP_MS = 180000;   // 찾았어도 이만큼이면(열차 예측이 멈춘 경우)
export const BOARD_EARLY_S = 60;   // 곧 올 열차 줄에서 고른 열차가 이보다 많이 남았으면 지도 예측이 떠났다고 해도 타지 않았다

// 기다리기 → 탔다. 곧 도착 0초는 피드가 건너뛸 수 있고 목록 갱신이 끊길 수도 있어 여러 근거 중 하나면 탄 것으로 짐작한다
//  zeroSinceMs: 곧 도착 0초를 본 때(못 봤으면 0) · trainLeft: 짐작한 열차가 이 역을 떠났나(지도에 없으면 null)
//  pickedDueS: 고른 열차가 최근 받은 곧 올 열차 줄에서 몇 초 남았나(줄이 끊김 · 비었음 · 줄에서 빠짐이면 null)
//  trainGone: 짐작한 열차가 올 때가 지나 새 목록에서 사라졌나 · pickedMissing: 짐작한 열차가 (올 때와 상관없이) 지금 목록에 없나
//  listFresh: 곧 올 열차 목록을 최근에 받았나 · departsPassed: 탈 시각 1분 지남
// 고른 열차가 탈 역을 떠났나: 차례(앞 9역)에서 그 역을 본 적이 있어야 한다(아직 먼 열차는 역이 차례에 없어 leftStation 이 떠남으로 본다)
export const pickedLeft = (track:PlanTrack, stationId:number, seen:boolean):boolean => (seen || track.seqIds.includes(stationId)) && leftStation(track, stationId);

// 고른 열차가 탈 역에 들어왔나(기다리기 카드의 「열차 도착 · 지금 타세요」) — 곧 올 열차 줄은 20초~1분 늦어 서 있는 열차를 「2분 뒤」로 보일 수 있어 지도 예측도 본다
//  zeroSinceMs: 곧 도착 0초를 본 때(0 = 못 봄) · pickedDueS: 고른 열차가 최근 줄에서 몇 초 남았나(모르면 null) · track: 고른 열차의 지도 예측(지도에 없으면 null)
//  셋 중 하나면 도착: 곧 도착 0초를 봤다 · 줄에서 0초 · 지도 예측이 그 역에 닿았고(reached) 아직 떠나지 않았다(leftStation 아님)
export interface ArrivedInput { zeroSinceMs:number; pickedDueS:number | null; track:PlanTrack | null; stationId:number }
export const pickedArrived = ({zeroSinceMs, pickedDueS, track, stationId}:ArrivedInput):boolean =>
  !!zeroSinceMs || (pickedDueS !== null && pickedDueS <= 0) || (!!track && reached(track, stationId) && !leftStation(track, stationId));

// 걷기 → 기다리기(지하로 들어가 위치가 끊김): 마지막 위치가 타는 역에서 150m 안이고 새 위치가 30초 넘게 안 오면(2026-11-06 계획서 — 거리는 사용자 확정 · 30초는 아테나 추천값)
//  30초는 ui/ride_along 이 위치를 「지금 위치」로 쓰는 시간(FIX_FRESH_MS)과 같다 — 그 뒤로는 위치가 없는 것처럼 시각으로만 넘겼다
export const LOST_NEAR_M = 150;
export const LOST_FIX_MS = 30000;
//  exitM: 마지막 위치에서 그 역의 가장 가까운 출구까지(m · 출구 자료가 없으면 null) — 50m(EXIT_NEAR_M) 안이어도 넘긴다(어느 출구든 · 2026-11-06 사용자 확정)
export interface LostInput { nowMs:number; lastFixMs:number; stationM:number | null; exitM?:number | null }
export const lostUnderground = ({nowMs, lastFixMs, stationM, exitM = null}:LostInput):boolean =>
  !!lastFixMs && nowMs - lastFixMs > LOST_FIX_MS && ((stationM !== null && stationM <= LOST_NEAR_M) || atExit(exitM));

// 걷기 → 기다리기(그 역의 어느 출구든 — 2026-11-06 사용자 확정): 길찾기가 정한 출구가 아닌 출구로 들어가도 넘기게 탈 역의 모든 출구를 본다
//  goalM: 걷는 길 끝(정한 출구)까지 · stationM: 역 한가운데까지(다음이 지하철이 아니면 null) · exitM: 가장 가까운 출구까지(출구 자료가 없으면 null)
export const EXIT_NEAR_M = 50;
const atExit = (exitM:number | null):boolean => exitM !== null && exitM <= EXIT_NEAR_M;
export const nearestM = (spot:LngLat, points:readonly LngLat[]):number | null =>
  points.reduce<number | null>((best, point) => { const away = metres(spot, point); return best === null || away < best ? away : best; }, null);
export interface NearInput { goalM:number; stationM:number | null; exitM:number | null }
// 기다리기로 넘길 만큼 가까운가: 길 끝 · 역 한가운데 100m(NEAR_M) 안이거나 아무 출구 50m 안(5초 머묾은 부르는 쪽이 센다)
export const nearBoarding = ({goalM, stationM, exitM}:NearInput):boolean =>
  goalM <= NEAR_M || (stationM !== null && stationM <= NEAR_M) || atExit(exitM);
// 걷기 → 기다리기만 더 가까이(2026-12-02 사용자 「50m도 큰 것 같기도」 · 아테나 추천값): 길 끝 · 역 한가운데 30m · 아무 출구 20m 안.
//  놓침(leftWithoutMe) · 내렸다(offTrainFixes) · 위치 끊김(lostUnderground) · 버스 쪽은 위 nearBoarding · NEAR_M · EXIT_NEAR_M 그대로
export const WAIT_NEAR_M = 30;
export const WAIT_EXIT_NEAR_M = 20;
export const walkedToBoarding = ({goalM, stationM, exitM}:NearInput):boolean =>
  goalM <= WAIT_NEAR_M || (stationM !== null && stationM <= WAIT_NEAR_M) || (exitM !== null && exitM <= WAIT_EXIT_NEAR_M);
// 기다리기 → 걷기로 되돌릴 만큼 탈 역에서 먼가(시각으로 기다리기에 들어간 뒤 화면이 보이는 채 받은 위치 — 2026-12-08 사용자 결정 「걷기로 되돌리기」):
//  위치 오차(accuracy m)만큼 역 쪽으로 당겨도 「역에 있다」고 보는 가장 넓은 범위 밖이어야 한다 — 역 한가운데 150m(LOST_NEAR_M · 지하로 끊김) · 출구 50m(EXIT_NEAR_M — 걷는 길 끝도 출구)
//  그 사이(역 근처지만 닿음 30m · 20m 는 아님)는 되돌리지 않는다 — 승강장으로 내려가는 중일 수 있다. 역 자리를 모르면 되돌리지 않는다
export const farFromBoarding = ({goalM, stationM, exitM}:NearInput, accuracy:number):boolean =>
  stationM !== null && stationM - accuracy > LOST_NEAR_M && goalM - accuracy > EXIT_NEAR_M && (exitM === null || exitM - accuracy > EXIT_NEAR_M);

// 탈 역 자리(다음 구간이 지하철일 때만 — 버스 · 없음이면 부르는 쪽이 null): station 역 한가운데(모르면 null) · exits 그 역 모든 출구(자료가 없으면 빈 목록)
//  웹은 byId · exitsOf 로, 앱은 제 역 자료로 채운다 — 판정 규칙은 아래 두 함수 하나뿐(웹 ui/ride_along tick · 앱 잠금 중 판정이 같이 쓴다 · 2026-12-08 계획서 D1 A)
export interface BoardingSpot { station:LngLat | null; exits:readonly LngLat[] }
// 지금 자리에서 탈 역 한가운데 · 가장 가까운 출구까지(m — 모르면 null)
export const boardingAway = (spot:LngLat, boarding:BoardingSpot | null):{ stationM:number | null; exitM:number | null } =>
  boarding ? {stationM: boarding.station ? metres(spot, boarding.station) : null, exitM: nearestM(spot, boarding.exits)} : {stationM: null, exitM: null};

// 걷기 단계 한 번 보기(1초마다 · 위치를 받을 때마다): 다음(기다리기)으로 넘길까
//  spot: 지금 위치(받은 지 30초 안 — 아니면 null) · last: 마지막으로 받은 위치와 받은 시각 ms(없으면 null) · path: 이 걷기 길(2점 미만이면 판정 없음)
//  hasNext: 다음 탈 것이 있나(없으면 마지막 걷기 — 목적지 30m DEST_NEAR_M) · boarding: 다음이 지하철이면 탈 역 자리 · nearSince: 가까이 들어온 때(0 = 아님)
//  advance 는 넘길 때만: why 'near'(가까이 5초 NEAR_HOLD_MS 머묾) — leftM 는 지금 자리에서 길 끝 · 가까운 출구 중 짧은 곳(부르는 쪽이 길 따라 남은 것과 작은 쪽을 쓴다)
//   · why 'lost'(지하로 들어가 위치가 30초 끊김 · lostUnderground) — leftM 0, atMs 마지막 위치를 받은 때(승강장 시간을 그때부터)
//  안 넘기면 nearSince 만 돌려준다(위치 · 길이 없으면 받은 값 그대로 — 그때 시각으로 끝내기 · 서 있음은 부르는 쪽 몫)
export interface WalkJudgeInput { spot:LngLat | null; last:{ spot:LngLat; t:number } | null; path:readonly LngLat[]; hasNext:boolean; boarding:BoardingSpot | null; nearSince:number; nowMs:number }
export type WalkJudge = { advance:false; nearSince:number } | { advance:true; why:'near' | 'lost'; leftM:number; atMs:number };
export function walkStepJudge({spot, last, path, hasNext, boarding, nearSince, nowMs}:WalkJudgeInput):WalkJudge {
  if (path.length < 2) return {advance: false, nearSince};
  if (!spot) {
    if (!last) return {advance: false, nearSince};
    const {stationM, exitM} = boardingAway(last.spot, boarding);
    return lostUnderground({nowMs, lastFixMs: last.t, stationM, exitM}) ? {advance: true, why: 'lost', leftM: 0, atMs: last.t} : {advance: false, nearSince};
  }
  const goalM = metres(spot, path[path.length - 1]!), {stationM, exitM} = boardingAway(spot, boarding);
  if (!(hasNext ? walkedToBoarding({goalM, stationM, exitM}) : goalM <= DEST_NEAR_M)) return {advance: false, nearSince: 0};
  const since = nearSince || nowMs;
  return nowMs - since >= NEAR_HOLD_MS ? {advance: true, why: 'near', leftM: Math.min(goalM, exitM ?? Infinity), atMs: nowMs} : {advance: false, nearSince: since};
}

// 기다리기 중 아직 탈 역에 있나(farFromBoarding 의 반대): goal 은 바로 앞 걷기 길 끝(정한 출구) · accuracy 위치 오차 m
//  역 자리를 모르면 있다고 본다(되돌리지 않는다). 웹은 시각으로 들어온 기다리기를 걷기로 되돌릴 때, 앱은 잠금 중 「아직 이 자리」를 맡길 때 쓴다
export const waitStillHere = (spot:LngLat, goal:LngLat, boarding:BoardingSpot | null, accuracy:number):boolean => {
  const {stationM, exitM} = boardingAway(spot, boarding);
  return !farFromBoarding({goalM: metres(spot, goal), stationM, exitM}, accuracy);
};
// (가까워서 · 지하로 들어가 끊겨서 기다리기로 넘기면 남은 길은 0 으로 보고 승강장 90초만 그때부터 센다 — 2026-11-07 사용자 결정. 넘긴 자리의 남은 길은
//  길 밖 위치를 길 위로 비춘 값이라 역 앞에서도 100m 넘게 남아 「걸어서 2분」 · 열차 놓침으로 보였다)

// 고른 열차가 탈 역에 들어왔을 때(pickedArrived · 올 때가 지나 줄에서 사라짐 — 2026-11-07 사용자 결정): 승강장 시간이 끝났으면 그 순간 탄 것(board),
//  아직 남았으면 놓친 것(missed — 다음 열차로). 안 들어왔으면 null(지하라 위치 없이 시간으로만 가린다)
//  runS: 남은 걷기가 이만큼 이하면 뛰어서 탈 수 있다고 보고 탄 쪽(board)으로 — 지하철은 RUN_S(1분 · 2026-11-26 사용자 「걸어서 1분이면 뛰어갈 수 있다」), 버스는 0(예전대로)
export type ArriveOutcome = 'board' | 'missed' | null;
export const RUN_S = 60;
export function arriveOutcome(walkS:number, arrived:boolean, runS = 0):ArriveOutcome {
  if (!arrived) return null;
  return walkS <= runS ? 'board' : 'missed';
}

// 개발자 기록: 기다리는 단계 판정의 근거 한 줄(2026-12-03 사용자 「기다리는 차 로그는 안찍어도 되려나?」) — 아는 것만 싣는다
//  dueS 곧 올 차(열차)까지 초(모르면 null) · walkS 탈 곳까지 남은 걷기 초 · arrived 지켜보는 차가 탈 곳에 있나(지켜보는 차가 없으면 null) · outcome arriveOutcome
export interface WaitNoteInput { dueS:number | null; walkS:number; arrived:boolean | null; outcome:ArriveOutcome; place:'정류장' | '역' }
export function waitNote({dueS, walkS, arrived, outcome, place}:WaitNoteInput):string {
  const parts:string[] = [];
  if (dueS !== null && Number.isFinite(dueS)) parts.push(`도착 예정 ${(Math.max(0, dueS) / 60).toFixed(1)}분`);
  if (Number.isFinite(walkS)) parts.push(`걸어갈 시간 ${Math.round(walkS)}초`);
  if (arrived !== null) parts.push(`${place}에 ${arrived ? '있음' : '없음'}`);
  if (outcome) parts.push(`판정 ${outcome}`);
  return parts.join(' · ');
}

// 승강장 시간이 아직 남았는데 이미 이 역에 들어와 있는 열차는 고른 열차가 아니어도 놓친 열차(③ — 승강장에 닿기 전에 들어왔다).
// 이것을 빼지 않으면 승강장 시간이 끝나는 순간 서 있던 그 열차를 새로 골라 바로 탄 것으로 봤다(2026-11-07 화면 추적 — 0102 「시청 도착」 90초 넘게).
// 들어와 있음은 남은 초 0 이 아니라 줄의 글(「시청 도착」 · 「시청 진입」 — /api/live?arrivals= message)로 본다: 「전역 도착 150초」를 시계로 깎으면
// 실제보다 100초쯤 먼저 0 이 된다(같은 날 추적 0106)
// (남은 걷기가 RUN_S(1분) 이하면 뛰어서 탈 수 있으니 빼지 않는다 — arriveOutcome 과 같은 기준 · 2026-11-26 사용자)
export function arrivedEarly(rows:readonly { message:string; trainNo?:string | null }[], walkS:number, station:string):string[] {
  if (walkS <= RUN_S) return [];
  const name = station.replace(/\([^)]*\)/g, '').trim();
  return rows.flatMap(row => row.trainNo && (row.message === `${name} 도착` || row.message === `${name} 진입`) ? [row.trainNo] : []);
}
// 슝이 스스로 놓친 것으로 본 열차(guessed — 남은 초가 0 이 됐거나 지도 예측이 역에 닿았는데 남은 걷기가 1분 넘게 남았을 때) 가운데
//  새 줄이 아직 이 역에 안 왔다고 하는 것(「합정 도착 · 진입 · 출발」이 아님): 남은 걷기가 RUN_S(1분) 이하가 됐으면 놓침에서 뺀다(되살린다).
//  남은 초 · 지도 예측은 20초~1분 늦은 줄로 셈해 실제보다 먼저 0 이 된다 — 한 번 놓침으로 보면 다시 보지 않아, 앞 역(망원)에 있는 열차를 빼고
//  「승강장 도착 · 다음 열차 14분 뒤」로 보였다(2026-11-30 사용자 · 합정 6호선). 사용자가 「못 탔어요」 한 열차 · 슝이 탄 역에 남은 것을 본 열차는 guessed 가 아니라 그대로 둔다
export function stillComing(rows:readonly { message:string; trainNo?:string | null }[], guessed:ReadonlySet<string>, walkS:number, station:string):string[] {
  if (walkS > RUN_S || !guessed.size) return [];
  const name = station.replace(/\([^)]*\)/g, '').trim(), here = [`${name} 도착`, `${name} 진입`, `${name} 출발`];
  return rows.flatMap(row => row.trainNo && guessed.has(row.trainNo) && !here.includes(row.message) ? [row.trainNo] : []);
}

// 탄 것으로 넘긴 뒤 → 사실은 놓침(2026-11-10 사용자 — 열차를 못 타고 승강장에 남았는데 「타는 중」 그대로): 탄 열차가 이 구간의 다음 역에 닿았거나 지났는데
//  내 위치는 아직 탄 역(역 한가운데 100m · 아무 출구 50m — 걷기 → 기다리기와 같은 nearBoarding)이면 그 위치를 센다. 연달아 OFF_FIXES(3)번이면 놓친 것
//  (지하라 위치가 안 오면 세지 않는다 — 지금처럼 탄 것으로 둔다)
export function stayedFixes(count:number, track:PlanTrack | null, nextId:number | undefined, atBoarding:boolean):number {
  if (!track || nextId === undefined || !atBoarding) return 0;
  return reached(track, nextId) || leftStation(track, nextId) ? count + 1 : 0;
}
export const leftBehind = (count:number):boolean => count >= OFF_FIXES;

// 기다리기 → 탔다(2026-11-26 사용자 결정 — 11-11 선택 B 의 「떠난 뒤 내 위치로 가리기」를 바꿈): 고른 열차가 탈 역에 들어온 순간 승강장에 와 있거나
//  남은 걷기 1분(RUN_S) 이하면 탄 것(arriveOutcome — 출발을 기다리지 않는다). 못 탔으면 타는 중에 되돌린다 — 열차가 다음 역에 닿은 뒤에도
//  내 위치가 탄 역 근처로 연달아 OFF_FIXES(3)번 찍힐 때만(stayedFixes · leftBehind — 2026-11-10 규칙 그대로)
//  받아들인 단점: 안 탄 사람도 열차가 다음 역에 닿을 때쯤까지는 잠깐 탄 것으로 보인다

//  pickedComing: 고른 열차가 지도에서 아직 탈 역 전이다(예측 차례에 탈 역이 있고 닿지 않음) — 그러면 줄이 비거나 · 끊기거나 · 고른 열차가 줄에서 빠져도 탈 시각으로 넘기지 않는다
//   (2026-12-02 7호선 군자: /api/live?arrivals= 가 20초마다 7호선 행이 있다 없다 해, 줄이 빈 순간 아직 용마산(두 역 전)인 7259 를 탄 것으로 넘겨 「4정거장」 · 새싹이가 중곡 열차 위).
//   그 열차가 탈 역에 들어오면 pickedArrived(지도 예측이 닿음)가 탄 것으로 넘긴다
export interface BoardInput { nowMs:number; zeroSinceMs:number; trainLeft:boolean | null; pickedDueS:number | null; trainGone:boolean; pickedMissing?:boolean; pickedComing?:boolean; listLength:number; listFresh:boolean; departsPassed:boolean }
export function boardNow({nowMs, zeroSinceMs, trainLeft, pickedDueS, trainGone, pickedMissing = false, pickedComing = false, listLength, listFresh, departsPassed}:BoardInput):boolean {
  // 지도 예측은 앞서 나갈 수 있다 — 곧 올 열차 줄이 아직 1분 넘게 남았다고 하면 떠난 것으로 보지 않는다
  const early = pickedDueS !== null && pickedDueS > BOARD_EARLY_S;
  if ((trainLeft && !early) || trainGone) return true;
  if (zeroSinceMs && (trainLeft !== null ? nowMs - zeroSinceMs >= BOARD_GIVE_UP_MS : nowMs - zeroSinceMs >= BOARD_FALLBACK_MS)) return true;
  // 줄이 비었거나 끊겼을 때 · 고른 열차가 줄에서 사라졌을 때(예측이 뒤로 가 「5분 뒤」인 채 빠짐 — 다음 열차로 바꾸기만 하면 끝없이 기다렸다)는 탈 시각으로
  //  (2026-11-29 사용자 결정 — 새 N분 규칙 없이 기존 시각 대체를 넓힘 · 재생 시험 r08#0 1호선 시청 1시간)
  return !pickedComing && (!listLength || !listFresh || pickedMissing) && departsPassed;
}

// 타는 중 → 내렸다: 탄 열차 예측(track — 지도에 없으면 null)에 내릴 역이 있으면 그것으로(늦는 열차도 기다린다)
//  내릴 역이 빠졌으면: 아직 이 구간의 역을 앞에 두었으면(예측이 9역까지라 먼 내릴 역이 안 보임) 넉넉한 시각(longOver),
//  구간 역이 하나도 없는데 전에는 보였으면(sawLeg) 내릴 역을 지나간 것 — 바로 내렸다(2026-11-26 중화: 계획보다 앞 열차를 타 계획 도착 시각까지
//  지난 열차를 7역 더 따라갔다 · 예측이 한 번에 몇 역씩 건너뛰면 reached 를 못 본 채 내릴 역이 빠진다), 처음부터 안 보였으면(다른 길) 시각(timeOver)
export function rideOver(track:PlanTrack | null, stations:readonly number[], timeOver:boolean, longOver:boolean, sawLeg:boolean):boolean {
  const toId = stations[stations.length - 1];
  if (!track || toId === undefined) return timeOver;
  if (track.seqIds.includes(toId)) return reached(track, toId);
  if (track.seqIds.some(id => stations.includes(id))) return longOver;
  return (sawLeg && track.seqIds.length > 0) || timeOver;
}
// 타는 중 → 내렸다(위치로 · 2026-11-26 중화): 내릴 역(역 한가운데 100m · 아무 출구 50m — nearBoarding)에 있고 탄 열차와 NEAR_M(100m) 넘게 떨어진
//  (열차가 지도에 없으면 떨어진 것) 새 위치를 센다. 연달아 OFF_FIXES(3)번이면 내린 것(gotOff) — 열차 예측이 늦거나 다른 열차를 탔어도 내 위치로 넘어간다
export interface OffTrainInput { stationM:number | null; exitM:number | null; trainM:number | null }
export const offTrainFixes = (count:number, {stationM, exitM, trainM}:OffTrainInput):number =>
  nearBoarding({goalM: Infinity, stationM, exitM}) && (trainM === null || trainM > NEAR_M) ? count + 1 : 0;
export const gotOff = (count:number):boolean => count >= OFF_FIXES;

// 역 이름 맞추기: "용산(급행)" · "용산역" → "용산"
const bareName = (name:string):string => name.replace(/\(.*?\)/g, '').trim().replace(/역$/, '');

// 곧 올 열차 줄이 이 구간에 맞나: 같은 노선 · 같은 방향이고 내릴 역까지 간다
//  trainSeq: 그 열차의 지도 예측 차례(앞 9역까지만 — routing MAX). 구간 역으로 돌아오지 않은 채 길 밖 역이 BRANCH_SKIP 보다 많이 이어지면 다른 지선
//   (구간 stations 는 정차역뿐이라 급행이 건너뛰는 역 — 9호선 노량진→여의도 사이 샛강 — 은 길 밖 역으로 끼지만 지선이 아니다 · 2026-11-04 운영 시험)
//   길 밖 역이 길게 이어져도 다시 구간 역(내릴 역 포함)으로 돌아오면 지선이 아니다 — 급행 구간을 도는 완행(2026-11-28)
//  행선지 이름이 내릴 역 앞 역(탈 역 포함)이면 그 전에 끝난다(지도에 없는 열차의 지선은 이름으로 못 거른다)
export const BRANCH_SKIP = 4;   // 구간 밖 역이 이만큼까지 이어지면 급행 건너뛰기, 넘으면 다른 지선
export interface ArrivalRowLike { line:string; direction:string; destination?:string | null; trainNo?:string | null }
export function arrivalFits(row:ArrivalRowLike, leg:RideTrainLeg, trainSeq:readonly number[] | null, nameOf:(id:number) => string | undefined):boolean {
  if (row.line !== leg.line || row.direction !== leg.direction) return false;
  const toId = leg.stations[leg.stations.length - 1], onLeg = new Set(leg.stations);
  if (trainSeq && toId !== undefined) {
    const start = trainSeq.findIndex(id => onLeg.has(id) && id !== toId);
    let offRun = 0;   // 아직 구간 역으로 돌아오지 않은 길 밖 역 수 — 구간 역을 만나면 0
    if (start >= 0) for (const id of trainSeq.slice(start)) { if (id === toId) { offRun = 0; break; } offRun = onLeg.has(id) ? 0 : offRun + 1; }
    if (offRun > BRANCH_SKIP) return false;
  }
  if (!row.destination) return true;
  const destination = bareName(row.destination);
  // 2호선 순환열차: 곧 올 열차 줄은 행선지를 「성수」로 적지만 성수를 지나 계속 돈다(routing ring2 · live_stale 「계속 달리는 성수」) — 이름으로 빼지 않는다
  //  (안 그러면 성수 너머로 가는 2호선 구간은 순환열차가 다 빠져 곧 올 열차 없이 탈 시각으로만 넘겼다 — 2026-11-27 재생 시험 시청→잠실)
  if (row.line === '2호선' && destination === '성수') return true;
  return !leg.stations.slice(0, -1).some(id => { const name = nameOf(id); return !!name && bareName(name) === destination; });
}

// ---- 알림 때(계획서 plans/feature/20261111-syung-타고-가기-앱-알림.md — D2 · 5절 글): 지금 구간(기다리기 · 타기)마다
//  탈 준비 = 기다리는 동안 걸어서 탈 수 있는 첫 열차 · 버스가 오기 2분 전(실시간 도착을 알 때만 — 시간표만으로 「곧 와요」를 하지 않는다)
//  내림 준비 = 내릴 역(정류장) 바로 앞 역을 떠날 때: 탄 열차의 예측(leaveAtMs)을 알면 그것, 카드가 「다음 역에서 내려요」(남은 1정거장)면 지금,
//   모르면 탄 때 + 타는 시간 × (정거장 − 1) ÷ 정거장(서버 구간에 역마다 시각이 없어 고르게 나눈다). 탄 때는 타는 중이면 탄 시각,
//   기다리는 중이면 실시간으로 올 때 — 기다리는 중에 그것을 모르면 내림 준비도 만들지 않는다(계획 시각이 이미 지났으면 승강장에서 「내리세요」가 울리고 id 가 소진된다)
// id 는 구간 번호로(놓쳐서 다음 열차 · 버스를 기다리면 탈 준비는 새 id — tries 는 놓친 수). at 은 1970 기준 ms
export const BOARD_ALERT_S = 120;   // 곧 와요: 도착 2분 전(2026-11-11 사용자 D2)
export interface RideAlert { id:string; at:number; title:string; body:string }
export interface AlertInput {
  legs:readonly RideLeg[]; index:number; step:'wait' | 'ride'; nowMs:number; tries:number;
  // boardAtMs: 기다리는 열차 · 버스가 올 때(실시간 — 모르면 null) · boardedMs: 탄 때(타는 중만)
  boardAtMs:number | null; boardedMs:number | null;
  // leaveAtMs: 탄 열차가 내릴 역 앞 역을 떠날 때(지도 예측 — 모르면 null) · stopsLeft: 카드의 남은 정거장(모르면 null)
  leaveAtMs:number | null; stopsLeft:number | null;
}
// 시각 글(「08:21」) → 지금에서 12시간 안쪽의 그 시각(ms)
export function clockMs(time:string, nowMs:number):number {
  const now = new Date(nowMs), day = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), at = day + hm(time) * 60000;
  const gap = at - nowMs, half = 720 * 60000;
  if (gap > half) return at - 1440 * 60000;
  return gap < -half ? at + 1440 * 60000 : at;
}
// 탄 지하철의 마지막 소식(trains/plan alightNews): station 소식의 역 번호 · status 공백 없는 상태 글 · atMs 소식 때 · standS 그 노선이 역에 서 있는 초 · departsAtMs 종착역에서 출발을 기다리면 떠날 때(아니면 null)
export interface AlightNews { station:number; status:string; atMs:number; express:boolean; standS:number; departsAtMs:number | null }
// 탄 열차가 내릴 역에 닿을 때(ms) — 서버 journey_graph.alight_time 과 같은 규칙(앱이 뒤로 가면 서버가 이어 셈하니 같이 고친다).
//  역 사이(hopS)는 「떠나서 다음 역을 떠날 때까지」라 내릴 역에 서 있는 시간까지 든다(계획 시각과 같은 정의).
//  낼 수 없으면 null: 급행 · 소식 때를 모름 · 구간 밖 역 · 「운행 중」 같은 모르는 상태 · 역 사이 시간을 모름
export function alightMs(news:AlightNews, stations:readonly number[], hopS:(from:number, to:number) => number | null, nowMs:number):number | null {
  const waits:Readonly<Record<string, number>> = {'진입': 25 + news.standS, '도착': news.standS, '출발': 0, '전역출발': 0}, wait = waits[news.status], at = stations.indexOf(news.station);
  if (news.express || !Number.isFinite(news.atMs) || wait === undefined || at < 0) return null;
  const event = Math.min(news.atMs, nowMs), first = at - (news.status === '전역출발' ? 1 : 0);   // 전역 출발 = 앞 역을 떠난 것
  if (first < 0) return null;
  if (first === stations.length - 1) return news.status === '진입' ? Math.max(nowMs, event + 25_000) : event;
  let leaveMs = event + wait * 1000, restS = 0;
  if (news.status === '도착' && news.departsAtMs !== null) leaveMs = Math.max(leaveMs, news.departsAtMs);   // 종착역에서 출발을 기다리는 열차
  for (let index = first; index < stations.length - 1; index++) {
    const hop = hopS(stations[index]!, stations[index + 1]!);
    if (hop === null) return null;
    if (index === first) leaveMs += hop * 1000; else restS += hop;
  }
  return Math.max(nowMs, leaveMs) + restS * 1000;
}
// 앞 값(처음이면 계획 시각)과 1분도 안 다르면 그대로 — 분 글이 왔다 갔다 하지 않게(서버와 같다)
export const ALIGHT_SAME_MS = 60_000;
export const nextAlightMs = (keptMs:number, freshMs:number):number => Math.abs(freshMs - keptMs) < ALIGHT_SAME_MS ? keptMs : freshMs;
// 실시간 자료를 받은 지 이보다 오래됐으면 셈하지 않는다(서버 LiveRail 과 같은 180초)
export const ALIGHT_STALE_MS = 180_000;
// 시각(ms) → 「08:14」(clockMs 의 반대)
export function clockText(atMs:number):string {
  const at = new Date(atMs), pad = (value:number) => String(value).padStart(2, '0');
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
// 앞 역을 떠나는 계획 시각: 탄 때부터 타는 시간의 (정거장 − 1) ÷ 정거장 뒤
export function alightPlanMs(leg:RideTrainLeg | RideBusLeg, boardMs:number):number {
  const spanMs = ((hm(leg.arrives) - hm(leg.departs) + 1440) % 1440) * 60000, stops = Math.max(1, leg.stops);
  return boardMs + spanMs * (stops - 1) / stops;
}
// 알림 글(5절 공통 스펙): 지하철 「🚇 4호선 사당 방면 열차가 곧 와요」 · 「탈 준비하세요」(방면은 기다리기 카드 waitTitle 과 같은 글)
export function boardAlertText(leg:RideTrainLeg | RideBusLeg):{ title:string; body:string } {
  return leg.type === 'bus' ? {title: `🚌 ${tr('{line} 버스가 곧 와요', { line: busLabel(leg.route) })}`, body: ''} : {title: `🚇 ${tr('{line} {place} 방면 열차가 곧 와요', { line: lineName(leg.line), place: stationName(leg.to) })}`, body: tr('탈 준비하세요')};
}
export function alightAlertText(leg:RideTrainLeg | RideBusLeg):{ title:string; body:string } {
  return {title: leg.type === 'bus' ? `🚌 ${tr('다음 정류장 {place}에서 내리세요', { place: shownStop(leg, leg.to) })}` : `🚇 ${tr('다음 역 {place}에서 내리세요', { place: shownStop(leg, leg.to) })}`, body: ''};
}
export function rideAlerts({legs, index, step, nowMs, tries, boardAtMs, boardedMs, leaveAtMs, stopsLeft}:AlertInput):RideAlert[] {
  const leg = legs[index];
  if (!leg || leg.type === 'walk') return [];
  const alerts:RideAlert[] = [];
  if (step === 'wait' && boardAtMs !== null) alerts.push({id: `board:${index}:${tries}`, at: boardAtMs - BOARD_ALERT_S * 1000, ...boardAlertText(leg)});
  if (step === 'wait' && boardAtMs === null) return alerts;
  // 타는 중에 탄 시각을 모를 때만 계획 출발 시각으로
  const boardMs = (step === 'ride' ? boardedMs : boardAtMs) ?? clockMs(leg.departs, nowMs);
  const last = step === 'ride' && stopsLeft !== null && stopsLeft <= 1;
  alerts.push({id: `alight:${index}`, at: last ? nowMs : leaveAtMs ?? alightPlanMs(leg, boardMs), ...alightAlertText(leg)});
  return alerts;
}

// 이미 울린 것 빼고 보낼 목록(ui/ride_alerts 가 부른다): 울릴 때가 지난 것은 — 아직 안 보냈거나 보낸 때가 아직 오지 않았으면(예측이 당겨짐) 지금 울리고,
//  이미 그때로 보냈으면 그쪽(앱 예약 · 브라우저 타이머)이 울렸으니 뺀다. 한 번 울린 id 는 다시 넣지 않는다(fired 에 더한다)
//  sent: 지난번 보낸 것(id → 울릴 때 · 글)
export interface SentAlert { at:number; text:string }
export function dueAlerts(list:readonly RideAlert[], sent:ReadonlyMap<string, SentAlert>, fired:Set<string>, nowMs:number):RideAlert[] {
  const out:RideAlert[] = [];
  for (const alert of list) {
    if (fired.has(alert.id)) continue;
    if (alert.at > nowMs) { out.push(alert); continue; }
    fired.add(alert.id);
    const was = sent.get(alert.id)?.at;
    if (was === undefined || was > nowMs) out.push({...alert, at: nowMs});
  }
  return out;
}
// 다시 보낼까: id · 글이 바뀌었거나 울릴 때가 10초 넘게 움직였다(실시간 도착 · 예측은 받을 때마다 조금씩 흔들린다)
export const ALERT_MOVE_MS = 10000;
export function alertsChanged(next:readonly RideAlert[], sent:ReadonlyMap<string, SentAlert>):boolean {
  if (next.length !== sent.size) return true;
  return next.some(alert => { const was = sent.get(alert.id); return !was || was.text !== `${alert.title}\n${alert.body}` || Math.abs(was.at - alert.at) >= ALERT_MOVE_MS; });
}
