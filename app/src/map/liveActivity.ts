// 타고 가기 Live Activity(iOS 잠금 화면 · 다이내믹 아일랜드 — 계획서 D1 B · D2 A · D3 · D4 A).
// 웹 지도가 보내는 타고 가기 카드(rideCard)를 따라간다: 처음 오면 시작 · 글이 바뀌면 갱신(앱이 앞에 있을 때만 온다) · 도착이면 「슝 도착!」으로 끝 · null 이면 치움.
// 앱이 뒤에 있는 동안은 서버가 APNs 로 단계 · 이번 역 · 다음 역을 바꾼다 — 시작 때 푸시 토큰을 서버에 맡긴다(PUT /api/ride/activity),
// 앱이 스스로 끝내면 서버 장부에서 지운다(DELETE). 계약: syung-be server/routes/ride_activity.py · services/ride_activity.py.
// 폰 따르기(2026-12-08 사용자 결정 「폰이 살아 있으면 폰 따르기」 · 서버 계약 hold — syung-be PR #300): 앱이 앞에 있고 웹이 지금 자리를 알려 준 동안
// 맡기기에 hold:true 를 싣고 1분마다 같은 자리를 다시 맡긴다 — 서버는 hold 를 받은 때부터 3분 시각으로 넘기지 않는다. 뒤로 가 알림이 끊기면 3분 뒤 전처럼.
// 잠금 중(2026-12-08 계획서 「잠금 중에도 아직 이 자리 알리기」): 앱이 뒤에서 받은 위치로 판정해 followLockedPlace 로 자리 · 붙들기를 알리면 그대로 맡긴다(붙들면 1분마다 · 풀면 한 번).
// 서버가 뒤에서 「슝 도착!」으로 끝냈으면(end + step done) 앱이 앞에 올 때 알아 지도에 rideArrived 로 알린다(2026-12-04 사용자 결정 B ·
// 계획서 plans/task/20261204-syung-app-타고-가기-도착-맞추기-잠금-화면이-도착으로-끝났으면-앱으로-돌아올-때-.md "공통 스펙").
// 네이티브 모듈은 iOS 에만 있다(modules/live-activity) — 없으면 아무것도 안 한다.
import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { lang, stationName, tr } from '../../../web/i18n/index.mts';
import { walksHome, type RideCardView } from '../../../web/lib/ride-along.mts';
import { busLabel, placeLabel, spotLabel } from '../../../web/lib/place-name.mts';
import { shareBusStops } from '../../../web/lib/ride-share-send.mts';
import { SERVER_ORIGIN } from '../config';
import { LANG, LANG_HEADERS } from '../i18n/t';
import type { RideLeg, RoutePlan } from './bridge';
import { planLegs } from './rideLockJudge';
import { heardAlarm, type AlarmState } from './stopAlarm';
import { alertBody, subscribeStopAlert } from './stopAlert';

interface PushToken { activityId: string; token: string }
interface LiveActivityModule {
  isEnabled(): boolean;
  // state: ContentState JSON 글 → 새 활동 id(못 띄우면 null) · 끝낸 옛 활동 id
  start(destination: string, state: string, lang: string): Promise<{ id: string | null; ended: string[] }>;
  // title: 지금 단계 글(null 이면 그대로) · arrivalAt: 도착 시각(유닉스 초 · null 이면 시각 · 이름 둘 다 그대로) · arrivalName: 그 옆 이름(null 이면 목적지 이름)
  update(title: string | null, arrivalAt: number | null, arrivalName: string | null): Promise<void>;
  // state: 마지막 모양(null 이면 그대로) · dismissAfter: 잠금 화면에 남길 초(0 = 바로) → 끝낸 활동 id
  end(state: string | null, dismissAfter: number): Promise<string[]>;
  // 활동 하나의 지금 상태(id 가 null 이면 남은 아무 활동) — 없으면 null
  status(id: string | null): ActivityStatus | null;
  addListener(event: 'onPushToken', listener: (event: PushToken) => void): { remove(): void };
  // 서버 푸시로 상태가 바뀔 때(앱이 깨어 있을 때만) — 내리기 전 알람(stopAlarm.ts)
  addListener(event: 'onContent', listener: (event: AlarmState & { activityId: string }) => void): { remove(): void };
}

// state: ActivityKit activityState(active · ended · dismissed · stale · pending) · destination: 목적지 이름 ·
// step · leg · alarm …: 마지막 content-state(옛 빌드엔 leg · alarm 칸이 없다)
// arrivalAt · arrivalName: 지금 카드에 보이는 도착 시각 · 이름
interface ActivityStatus extends Partial<AlarmState> { state: string; step: string; destination: string; arrivalAt?: number; arrivalName?: string | null }

// 위젯 ContentState · 서버 content-state 와 같은 키(모든 키를 늘 넣고 없으면 null)
interface RideState {
  title: string;
  step: 'walk' | 'wait' | 'ride' | 'done';
  leg: number;
  line: string | null;
  now: string | null;
  next: string | null;
  arrivalAt: number;
  // arrivalAt 옆에 그대로 보일 이름(타는 중이면 내릴 역 「교대역」 · null 이면 목적지 이름)
  arrivalName: string | null;
  live: boolean;
  // 마지막으로 보낸 내리기 전 알림(서버가 채운다 — 앱이 만드는 상태는 늘 null)
  alarm: string | null;
  alarmTitle: string | null;
  alarmBody: string | null;
}

const native = requireOptionalNativeModule<LiveActivityModule>('LiveActivity');

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const SEOUL_OFFSET_MS = 9 * 60 * MINUTE_MS;   // 서울은 UTC+9 · 일광 절약 없음
// 도착 뒤 잠금 화면에 「슝 도착!」을 남기는 시간 — 서버 DISMISS_AFTER(5분)와 같다
const DISMISS_AFTER_S = 5 * 60;
// 같은 자리를 다시 맡기는 간격 — 서버가 붙드는 3분(HOLD_FOR) 안에 두 번 놓쳐도 이어지게
const HOLD_EVERY_MS = MINUTE_MS;
// 서버가 plan.legs 에서 읽는 칸(services/ride_activity.py parse_legs) — 그림 자리(path 등)는 보내지 않는다(본문 256 KB 상한)
// color: 버스 구간 색(#rrggbb — 받는 공유 화면이 버스 줄을 칠한다 · 2026-12-13 syung-be 계약 변경)
const LEG_KEYS = ['type', 'seconds', 'label', 'departs', 'arrives', 'wait', 'from', 'to', 'stations', 'line', 'trainNo', 'route', 'toward', 'color'] as const;

// "HH:MM"(서울 시각)을 지금에서 가장 가까운 그 시각으로(자정을 넘는 길 · 늦어진 도착도 ±12시간 안에서 맞춘다)
export function arrivalTime(clock: string, now: number): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  const seoulDay = Math.floor((now + SEOUL_OFFSET_MS) / DAY_MS) * DAY_MS;
  let at = seoulDay + minutes * MINUTE_MS - SEOUL_OFFSET_MS;
  if (at < now - DAY_MS / 2) at += DAY_MS;
  else if (at > now + DAY_MS / 2) at -= DAY_MS;
  return at;
}

function planArrival(plan: RoutePlan, now: number): number | null {
  const clock = plan.arrives;
  return typeof clock === 'string' ? arrivalTime(clock, now) : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

// 지금 타고 가는 길의 버스 정류장 이름(다리 rideBusStops — legs 와 같은 차례 · 모르면 null). 타고 가기를 시작 · 이어 가기 · 끝낼 때 비운다(앱 index.tsx)
let busStops: readonly (readonly string[] | null)[] | null = null;
export function setRideBusStops(stops: readonly (readonly string[] | null)[] | null) { busStops = stops; }
// 바뀌었나 보기용(같은 배열이면 같은 값) — 공유가 추린 길을 다시 만들지 정할 때(rideShare)
export const rideBusStops = () => busStops;

// 서버에 맡길 경로 — 서버가 읽는 칸만 추린다. 버스 구간에는 정류장 이름(stations — 탄 정류장 → 내릴 정류장)을 서버 모양(2~300개 · 100자 · 앞뒤 빈칸 뗌)에 맞을 때만 싣는다
//  (틀리면 요청 전체가 400 이라 안 맞으면 칸 없이 — 옛 모양 그대로). 정류장 목록이 이 길과 길이가 다르면(다른 길의 늦은 알림) 쓰지 않는다
//  버스 구간은 stations 를 그대로 옮기지 않는다 — 길에 이미 있는 목록 → 다리 목록 차례로 맞는 첫 것만(빈 목록 [] 이 남아 400 나던 것 · PR #343 리뷰)
export function planForServer(plan: RoutePlan): { legs: Record<string, unknown>[]; arrives?: string } {
  const stops = busStops && busStops.length === plan.legs.length ? busStops : null;
  const legs = plan.legs.flatMap((leg, index) => {
    if (!isRecord(leg)) return [];
    const bus = leg.type === 'bus';
    const kept: Record<string, unknown> = Object.fromEntries(LEG_KEYS.filter((key) => key in leg && !(bus && key === 'stations')).map((key) => [key, leg[key]]));
    if (!bus) return [kept];
    // 글 아닌 것은 shareBusStops 가 걸러 낸다
    const own = Array.isArray(leg.stations) ? shareBusStops(leg.stations as readonly string[]) : null;
    const stations = own ?? shareBusStops(stops?.[index] ?? null);
    return [stations ? { ...kept, stations } : kept];
  });
  return typeof plan.arrives === 'string' ? { legs, arrives: plan.arrives } : { legs };
}

// ---- 외국어 표시 이름(2026-12-24 — 잠금 화면에 버스 정류장 · 목적지가 한국어로 남던 것) ----
// 앱이 화면과 같은 이름을 만들어 시작 값 · 도착 시각 옆 이름에 쓰고, 맡기기 본문의 …Label 칸으로도 보낸다 — 서버는 받은 글을 그대로 낸다(arrivalName 을 같은 글인지 견줄 수 있게).
// 서버 모양(services/ride_activity.py _label): 1~200자 · 줄바꿈 · 제어 글자 없음. 틀리면 요청 전체가 400 이라 안 맞으면 칸을 빼고 원문을 쓴다. 한국어면 칸이 없다
const MAX_LABEL = 200;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;   // 서버가 막는 글자 그대로
function labelOf(name: unknown, read: (name: string) => string): string | undefined {
  if (lang() === 'ko' || typeof name !== 'string') return undefined;
  const label = read(name).trim();
  return label && label.length <= MAX_LABEL && !CONTROL.test(label) ? label : undefined;
}

// 역 이름에 「역」을 붙인 글 — 다른 말은 이름이 이미 역 · 駅 · 站 으로 끝나면 안 붙인다(서버 services/i18n.py station_place 와 같다)
function stationPlace(ko: string): string {
  const name = stationName(ko), suffix = tr('{station}역', { station: '' }).trim();
  return lang() !== 'ko' && name.toLowerCase().endsWith(suffix.toLowerCase()) ? name : tr('{station}역', { station: name });
}
// 목적지: 우리 역이면 역 이름 번역(서버 services/i18n.py place 와 같은 글 — placeLabel 만 쓰면 「역」 없는 「서울숲」이 소리대로 바뀐다), 그 밖은 화면과 같은 장소 이름(행사 · 명소는 번역된 이름)
const goalPlace = (to: string): string => {
  const station = stationName(to);
  if (station === to) return spotLabel(to);
  return to.endsWith('역') ? stationPlace(to) : station;
};
const goalName = (to: string): string => labelOf(to, goalPlace) ?? to;
// 띄울 때 적은 목적지 이름: 띄운 활동의 이름은 못 바꾸는데 번역된 이름 목록은 늦게 올 수 있어, 앱이 새로 떠도 그 활동을 알아보게 원문과 함께 기기에 둔다
const GOAL_KEY = 'syung.ride-goal';
function keepGoal(to: string, name: string) { try { SecureStore.setItem(GOAL_KEY, JSON.stringify([to, name])); } catch { /* 못 적으면 지금 이름 · 원문으로만 견준다 */ } }
// 타고 가기가 끝나면(로그아웃 포함) 비운다. 덮어쓰기로 — 비동기 지우기(deleteItemAsync)는 바로 이어 적은 새 이름까지 지울 수 있다(account/placeHistory.ts 와 같다)
function dropGoal() { try { if (SecureStore.getItem(GOAL_KEY)) SecureStore.setItem(GOAL_KEY, 'null'); } catch { /* 못 비우면 다음에 끝날 때 다시 */ } }
function keptGoal(to: string): string | null {
  try {
    const kept: unknown = JSON.parse(SecureStore.getItem(GOAL_KEY) || 'null');
    return Array.isArray(kept) && kept[0] === to && typeof kept[1] === 'string' ? kept[1] : null;
  } catch { return null; }
}

// 맡기기 본문의 목적지 · 길(iOS · Android 공통) — 원문 칸 옆에 표시 이름을 매번 다시 싣는다(안 실으면 서버가 원문으로 돌아간다).
//  위치 공유는 Label 을 안 받으니 planForServer 를 그대로 쓴다
export function rideForServer(plan: RoutePlan, to: string) {
  const { legs, ...rest } = planForServer(plan);
  const labelled = legs.map((leg) => (leg.type !== 'bus' ? leg : withLabels(leg, {
    fromLabel: labelOf(leg.from, placeLabel), toLabel: labelOf(leg.to, placeLabel), towardLabel: labelOf(leg.toward, placeLabel), routeLabel: labelOf(leg.route, busLabel),
  })));
  return { ...withLabels({ to }, { toLabel: labelOf(to, goalPlace) }), plan: { legs: labelled, ...rest } };
}
// 만들지 못한 이름은 칸째 뺀다
const withLabels = (part: Record<string, unknown>, labels: Record<string, string | undefined>): Record<string, unknown> =>
  ({ ...part, ...Object.fromEntries(Object.entries(labels).filter(([, label]) => label !== undefined)) });

// 맡기기 본문의 alightAt(칸은 늘 싣는다 — 이 칸이 있어야 서버가 탄 뒤 내릴 역 시각을 따라간다): 앱이 앞이면 웹이 셈한 값,
// 뒤면 웹이 멈춰 옛 값이라 null(서버가 열차 소식으로 셈한다). 서버는 타는 중이 아니면 버린다
//  마지막 걷기는 뒤에서도 앱이 셈한 목적지 시각(rideLockJudge createWalkGoal)을 싣는다
export function alightForServer(now: RideLeg | null, plan: RoutePlan): number | null {
  if (!now || now.leg >= plan.legs.length) return null;
  return AppState.currentState === 'active' || walkingHome(now, plan) ? now.alightAt ?? null : null;
}

// 마지막 걷기인가(뒤에 탈 것이 없다 — 웹 lib walksHome 과 같은 규칙)
function walkingHome(now: { leg: number; step: string }, plan: RoutePlan): boolean {
  const legs = planLegs(plan.legs);
  return now.step === 'walk' && legs !== null && walksHome(legs, now.leg);
}

// 내릴 역 이름 — 서버 services/ride_activity.py _alight_name 과 같은 글(버스는 정류장 이름 — 외국어면 맡기기 본문 toLabel 과 같은 표시 이름)
function alightName(leg: Record<string, unknown>): string | null {
  if (typeof leg.to !== 'string' || !leg.to) return null;
  return leg.type === 'bus' ? labelOf(leg.to, placeLabel) ?? leg.to : stationPlace(leg.to);
}

// 지금 떠 있는 Live Activity(이 앱이 켜진 동안 · 없으면 null). id 는 시작이 끝나야 생긴다
// state.arrivalAt 은 늘 목적지 시각(걷기 · 기다리기 · 도착에 쓴다) · rode: 마지막으로 내릴 역 시각을 보인 구간 · 열차
interface Shown { id: string | null; token: string | null; title: string; state: RideState; to: string; plan: RoutePlan; rode: RideLeg | null }
let shown: Shown | null = null;

// 잠금 화면 활동을 실제로 띄웠나(id 가 생김) — 잠금 중 위치 받기(rideBackground)가 켤지 볼 때. 바뀌면 onActivityChange 로 알린다
export const rideActivityShown = (): boolean => !!shown?.id;
const changeListeners = new Set<() => void>();
export function onActivityChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => { changeListeners.delete(listener); };
}
function changed() {
  for (const listener of changeListeners) listener();
}
// 웹이 알려 준 지금 자리(rideLeg — 바뀔 때만 · 그만둠 · 도착이면 null). 경로가 바뀌면(다른 길 찾기) 웹이 끝(null) 뒤 새 경로 차례로 다시 보낸다
let place: RideLeg | null = null;

// 잠금 중 판정(rideBackground 위치 · 웹 lib 판정 — 계획서 20261208 D1 A)이 「아직 이 자리」로 붙들고 있나. 앱이 뒤에 있을 때 hold 의 주인은 이것 하나다
//  (앞에 있으면 웹이 알려 준 자리로 늘 붙든다 · 앞에 오면 푼다 — 웹이 다시 자리를 알린다)
let lockedHold = false;
// 서버에 마지막으로 보낸 맡기기의 hold — 잠금 중 판정이 풀 때 이것이 true 면 hold 없이 한 번 보낸다(앞에서 보낸 hold 도 풀리게 · 2026-12-08 리뷰)
let sentHold = false;

// 도착으로 끝냈다 — 뒤이어 오는 rideCard null 에 「슝 도착!」을 바로 치우지 않는다
let arrived = false;
// 서버가 도착으로 끝낸 것을 알렸는데 웹이 아직 도착 카드를 안 보냈다 — 그동안 오는 걷기 카드로 다시 띄우거나 다시 맡기지 않는다
let serverDone = false;
const arrivalListeners = new Set<() => void>();

const quiet = (task: Promise<unknown>) => { task.catch((error: unknown) => console.warn('Live Activity', error)); };

// 서버 장부에서 지운다(앱이 스스로 끝냈다 — 없어도 204)
function forget(ids: readonly string[]) {
  for (const id of ids) {
    quiet(fetch(`${SERVER_ORIGIN}/api/ride/activity/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { ...LANG_HEADERS, 'X-Requested-With': 'syung' } }));
  }
}

// 푸시 토큰을 서버에 맡긴다(같은 activityId 로 다시 보내면 서버가 고쳐 쓴다 — 토큰이 바뀔 때마다).
// 404 는 서버 푸시가 꺼진 것이라 조용히 넘긴다(카운트다운 · 앱이 앞에 있을 때 갱신만 된다)
// leg · step · trainNo 는 웹이 알려 준 지금 자리(모르면 빼서 서버가 첫 구간부터 셈한다)
// alerts · alertBefore · alertStops 는 「내리기 전 알림」 설정(메뉴 · 알림) — 서버가 갈아탈 역 · 내릴 역 N역 전 갱신에 소리 알림을 싣는다(없으면 서버도 켜짐 · 1역 전 · 갈아타는 역도)
// hold 는 앱이 앞에 있고 지금 자리를 알 때만 — 뒤에서 온 토큰 갱신 등은 웹이 멈춘 채의 옛 자리라 붙들지 않는다
async function register(activity: Shown) {
  if (!activity.id || !activity.token) return;
  // 앱이 앞에 오자마자 웹이 rideLeg 를 먼저 보냈을 수 있다 — 서버가 이미 끝냈으면 다시 맡기지 않고(끝난 활동을 장부에 되살리지 않게) 도착으로 맞춘다
  if (endedByServer(activity.id)) { if (activity === shown) serverArrived(); return; }
  const where = place && place.leg < activity.plan.legs.length ? { leg: place.leg, step: place.step, trainNo: place.trainNo } : {};
  const hold = (AppState.currentState === 'active' || lockedHold) && 'leg' in where;
  sentHold = hold;
  const body = { activityId: activity.id, pushToken: activity.token, ...rideForServer(activity.plan, activity.to), ...where, alightAt: alightForServer(place, activity.plan), ...alertBody(), lang: LANG, ...(hold ? { hold: true } : {}) };
  const response = await fetch(`${SERVER_ORIGIN}/api/ride/activity`, {
    method: 'PUT',
    headers: { ...LANG_HEADERS, 'Content-Type': 'application/json', 'X-Requested-With': 'syung' },
    body: JSON.stringify(body),
  });
  if (!response.ok && response.status !== 404) console.warn('Live Activity 맡기기', response.status);
}

// 서버가 「슝 도착!」으로 끝냈나 — 끝났고(active 아님) 마지막 단계가 done. 시간이 다 돼 끝낸 것(step 그대로)은 아니다. to 가 있으면 목적지도 같아야 한다
//  (띄울 때 적어 둔 이름 · 지금 표시 이름 · 업데이트 전 앱이 띄운 활동은 원문)
function endedByServer(id: string | null, to?: string): boolean {
  const status = native?.status(id);
  return !!status && status.state !== 'active' && status.step === 'done' && (to === undefined || [to, goalName(to), keptGoal(to)].includes(status.destination));
}

// 띄운 활동이 있는 동안 1분마다 다시 맡긴다(register 가 hold 여부를 고른다 · 자리 바뀜은 followRideLeg 가 바로 보낸다)
let holdTimer: ReturnType<typeof setInterval> | undefined;
function keepHolding() {
  if (holdTimer !== undefined) return;
  holdTimer = setInterval(() => {
    if (!shown) { stopHolding(); return; }
    // 자리를 모르면 다시 맡기지 않는다(leg 없이 맡기면 서버가 첫 구간부터 다시 센다)
    if ((AppState.currentState === 'active' || lockedHold) && place && place.leg < shown.plan.legs.length) quiet(register(shown));
  }, HOLD_EVERY_MS);
}
function stopHolding() {
  clearInterval(holdTimer);
  holdTimer = undefined;
}

// 서버가 끝낸 도착을 이쪽도 맞춘다 — 잠금 화면의 「슝 도착!」은 서버가 정한 5분 그대로 두고, 지도에 알린다(onServerArrival)
function serverArrived() {
  shown = null;
  lockedHold = false;
  sentHold = false;
  stopHolding();
  changed();
  arrived = true;
  serverDone = true;
  for (const listener of arrivalListeners) listener();
}

// 서버가 도착으로 끝낸 것을 알았을 때(지도에 rideArrived 를 보낸다 — 같은 도착에 두 번 올 수 있다). 돌려준 함수로 그만 듣는다
export function onServerArrival(listener: () => void): () => void {
  arrivalListeners.add(listener);
  return () => { arrivalListeners.delete(listener); };
}

// 앱이 앞에 올 때: 띄운 활동을 서버가 그사이 도착으로 끝냈으면 맞춘다(뒤에 있는 동안은 웹뷰가 멈춰 웹 타고 가기가 따라오지 못한다)
AppState.addEventListener('change', (state) => {
  if (state === 'active') lockedHold = false;
  if (state === 'active') quiet(checkServerArrival());
});

// 띄운 활동을 서버가 도착으로 끝냈으면 맞춘다 — 앞에 올 때 · 잠금 중 위치가 올 때(rideBackground — 앱을 안 연 채 도착해도 위치 받기를 끄게)
// 내리기 전 알람을 울리기까지 기다리는 Promise(잠금 중 위치 사건이 그동안 작업을 붙든다 — rideBackground)
export function checkServerArrival(): Promise<void> {
  if (!shown?.id) return Promise.resolve();
  const ringing = checkAlarm(shown.id);
  if (endedByServer(shown.id)) serverArrived();
  return ringing;
}

// 마지막 content-state 의 내리기 전 알람을 본다(잠금 중 위치로 깨어날 때 · 앞에 올 때 — 서버 푸시는 앱을 깨우지 않는다)
function checkAlarm(id: string): Promise<void> {
  const status = native?.status(id);
  if (status && typeof status.leg === 'number' && status.alarm !== undefined) {
    return heardAlarm(id, { step: status.step, leg: status.leg, alarm: status.alarm, alarmTitle: status.alarmTitle ?? null, alarmBody: status.alarmBody ?? null });
  }
  return Promise.resolve();
}

// 지도가 다시 떠 타고 가기를 이어 갈 때(ready.ride): 앞서 알린 도착을 웹이 못 받았을 수 있으니 다시 알리고,
// 앱도 새로 떴으면(기억이 없다) 남은 활동이 그 목적지로 서버가 도착으로 끝낸 것인지 본다
export function resumeRideActivity(to: string) {
  if (!native) return;
  if (serverDone || (!shown && endedByServer(null, to))) serverArrived();
}

// 새로 출발한다 — 기다림을 푼다
export function forgetServerArrival() {
  serverDone = false;
}

// 지도가 rideArrived 에 오류로 답했다: 옛 지도(unknown_type) 등이면 푼다. not_ready(지도가 아직 안 떴다)는 ready.ride 때 resumeRideActivity 가 다시 알리니 둔다
export function serverArrivalRefused(code: string) {
  if (code !== 'not_ready') serverDone = false;
}

// 설정을 켜고 끄면 같은 activityId 로 다시 맡긴다(바로잡기 · 이미 알린 역은 서버가 다시 안 알린다)
subscribeStopAlert(() => { if (shown) quiet(register(shown)); });

native?.addListener('onContent', (content) => {
  if (shown?.id === content.activityId) quiet(heardAlarm(content.activityId, content));
});

native?.addListener('onPushToken', (push) => {
  if (!shown || shown.id !== push.activityId) return;
  shown.token = push.token;
  quiet(register(shown));
});

// 웹이 지금 자리를 알려 줄 때마다 — 맡긴 뒤면 서버에 바로잡기로 다시 보낸다(같은 activityId · 앱이 앞에 있을 때만 온다)
export function followRideLeg(now: RideLeg | null) {
  place = now;
  if (!now || !shown) return;
  showArrival(shown);
  quiet(register(shown));
}

// 서버가 잠금 화면을 마지막 걷기로 넘기며 보인 목적지 시각(아니면 null)
function servedHome(activity: Shown): number | null {
  const status = activity.id ? native?.status(activity.id) : null;
  if (!status || typeof status.leg !== 'number' || typeof status.arrivalAt !== 'number') return null;
  return walkingHome({ leg: status.leg, step: status.step }, activity.plan) ? status.arrivalAt : null;
}

// 잠금 화면이 지금 보이는 구간 · 단계(서버 푸시로 바뀐 것 — 잠금 중 판정이 내림을 알려고 본다). 떠 있지 않으면 null
export function rideCardSpot(): { leg: number; step: string } | null {
  const status = shown?.id ? native?.status(shown.id) : null;
  return status && status.state === 'active' && typeof status.leg === 'number' ? { leg: status.leg, step: status.step } : null;
}

// 잠금 화면에 보일 도착 시각 · 이름(앱 카드와 같은 값 — 2026-12-17 사용자 「내릴 역 시각으로 맞추자」): 타는 중이면 내릴 역, 그 밖은 목적지(이름 null).
//  웹이 시각을 못 주면(버스 · 셈 못 함) 카드에 이미 있는 같은 열차의 그 역 시각을 두고(keep), 없으면 계획 시각 — 서버와 같은 차례
function arrivalNow(activity: Shown): { at: number; name: string | null; keep: boolean } {
  const goal = { at: activity.state.arrivalAt, name: null, keep: false };
  if (place && walkingHome(place, activity.plan)) {
    // 마지막 걷기: 웹 · 앱이 셈한 목적지 시각 — 아직 없으면 서버가 이미 보인 걷기 시각을 둔다
    if (typeof place.alightAt === 'number') return { at: place.alightAt, name: null, keep: false };
    const served = servedHome(activity);
    return served === null ? goal : { at: served, name: null, keep: true };
  }
  const leg = place?.step === 'ride' ? activity.plan.legs[place.leg] : undefined;
  if (!place || !isRecord(leg)) return goal;
  const name = alightName(leg);
  if (!name) return goal;
  if (typeof place.alightAt === 'number') return { at: place.alightAt, name, keep: false };
  const { rode } = activity;
  const sameTrain = !rode || (rode.leg === place.leg && rode.trainNo === place.trainNo);
  const status = activity.id && sameTrain ? native?.status(activity.id) : null;
  if (status?.arrivalName === name && typeof status.arrivalAt === 'number') return { at: status.arrivalAt, name, keep: true };
  const planned = typeof leg.arrives === 'string' ? arrivalTime(leg.arrives, Date.now()) : null;
  return planned === null ? goal : { at: Math.round(planned / 1000), name, keep: false };
}

// 잠금 화면 갱신은 한 줄로 차례대로 — 네이티브가 지금 상태를 읽어 고치므로 글과 시각이 겹치면 서로 덮는다
let updating: Promise<void> = Promise.resolve();
function update(title: string | null, arrivalAt: number | null, arrivalName: string | null) {
  updating = updating.then(() => native?.update(title, arrivalAt, arrivalName)).catch((error: unknown) => console.warn('Live Activity', error));
}

function showArrival(activity: Shown) {
  if (!activity.id) return;   // 시작하는 중 — 끝나면 begin 이 부른다
  const { at, name, keep } = arrivalNow(activity);
  activity.rode = name === null ? null : place;
  if (place && walkingHome(place, activity.plan)) activity.state.arrivalAt = at;   // 도착 카드가 계획 시각으로 돌아가지 않게
  if (!keep) update(null, at, name);
}

// 잠금 중 판정이 정한 자리 · 붙들기(앱이 뒤에 있을 때만 — 앞이면 웹이 정한다).
//  hold true: 이 자리를 맡기고 1분마다 다시(서버가 시각으로 안 넘김) · false: 풀기 — 자리나 붙들기가 바뀌었을 때만 hold 없이 한 번 맡기고 그 뒤로는 안 보낸다
//  (같은 자리로 계속 보내면 서버가 맡길 때마다 구간 시각을 다시 세어 못 넘긴다 — services/ride_activity.py keep_display)
export function followLockedPlace(now: RideLeg, hold: boolean) {
  if (AppState.currentState === 'active') return;
  const moved = !place || place.leg !== now.leg || place.step !== now.step || place.trainNo !== now.trainNo;
  const released = sentHold && !hold;
  const retimed = (moved || place?.alightAt !== now.alightAt) && shown !== null && walkingHome(now, shown.plan);   // 마지막 걷기의 시각이 바뀌었다(1분 넘게 다를 때만 바뀐다)
  place = now;
  lockedHold = hold;
  if (shown && retimed) showArrival(shown);
  if (shown && (moved || released || retimed)) quiet(register(shown));
}

// 웹이 아직 지금 자리를 안 알려 줬을 때 첫 구간의 단계 — 서버가 leg · step 없이 맡았을 때 고르는 것과 같다(걷기면 walk, 탈 것이면 wait)
function firstStep(plan: RoutePlan): RideState['step'] {
  const first = plan.legs[0];
  return isRecord(first) && first.type === 'walk' ? 'walk' : 'wait';
}

async function begin(title: string, plan: RoutePlan, to: string, arrival: number) {
  if (!native) return;
  const known = place && place.leg < plan.legs.length ? place : null;
  const state: RideState = { title, step: known?.step ?? firstStep(plan), leg: known?.leg ?? 0, line: null, now: null, next: null, arrivalAt: Math.round(arrival / 1000), arrivalName: null, live: true, alarm: null, alarmTitle: null, alarmBody: null };
  const pending: Shown = { id: null, token: null, title, state, to, plan, rode: null };
  shown = pending;
  const first = arrivalNow(pending);
  const goal = goalName(to);
  if (goal !== to) keepGoal(to, goal);   // 한국어 화면은 원문 그대로라 적지 않는다
  const started = await native.start(goal, JSON.stringify({ ...state, arrivalAt: first.at, arrivalName: first.name }), LANG);   // 위젯 고정 낱말도 앱과 같은 언어(설정에서 고른 값 포함)
  forget(started.ended);
  // 시작하는 동안 끝났거나 다른 것으로 바뀌었으면 방금 띄운 것을 치운다
  if (shown !== pending) { if (started.id) forget(await native.end(null, 0)); return; }
  if (!started.id) { shown = null; return; }
  pending.id = started.id;
  pending.rode = first.name === null ? null : known;
  if (place !== known) showArrival(pending);   // 시작하는 동안 자리가 바뀌었다
  keepHolding();
  changed();
}

// 도착 카드인가 — 연기를 붙인 것(arrival)이나 done:true. 화면이 숨은 채 도착하면 웹은 연기를 다시 보일 때로 미뤄 arrival 을 빼고 보낸다
//  (web/ui/ride_along.mts arrivalHeld) — 그 카드도 done:true 라 도착이다(2026-12-10 노원: arrival 만 보다 잠금 화면 「슝 도착!」이 끝나지 않고 남았다).
//  옛 지도(done 칸 없음)는 지금처럼 arrival 만 본다
export function rideCardArrived(view: RideCardView | null): boolean {
  if (!view) return false;
  return view.arrival !== undefined || ('done' in view && view.done === true);
}

// 타고 가기 카드가 올 때마다 부른다. plan · to: 지금 타고 가는 경로와 목적지(모르면 시작하지 않는다)
export function followRideCard(view: RideCardView | null, plan: RoutePlan | null, to: string) {
  if (!native) return;
  if (!view) { serverDone = false; if (arrived) { arrived = false; dropGoal(); } else endRideActivity(); return; }
  if (rideCardArrived(view)) { serverDone = false; arriveRideActivity(view.title); return; }
  if (serverDone) return;   // 웹이 rideArrived 를 받아 곧 도착 카드를 보낸다
  arrived = false;
  if (shown) {
    if (shown.title === view.title) return;
    shown.title = view.title;
    update(view.title, null, null);
    return;
  }
  const arrival = plan ? planArrival(plan, Date.now()) : null;
  if (!plan || arrival === null || !to || !native.isEnabled()) return;
  quiet(begin(view.title, plan, to, arrival));
}

// 도착 — 「슝 도착!」(step done)으로 바꿔 끝내고 잠금 화면에 잠시 남긴다(서버의 end + done 과 같은 모양)
function arriveRideActivity(title: string) {
  if (!native || !shown) return;
  const final: RideState = { ...shown.state, arrivalAt: servedHome(shown) ?? shown.state.arrivalAt, title, step: 'done', line: null, now: null, next: null };
  shown = null;
  lockedHold = false;
  sentHold = false;
  stopHolding();
  changed();
  arrived = true;
  quiet(native.end(JSON.stringify(final), DISMISS_AFTER_S).then(forget));
}

// 타고 가기가 끝났다(그만두기 · 지도가 다시 떴는데 이어 갈 타고 가기가 없을 때도 — 앱이 꺼졌다 켜져 남은 것까지 치운다)
export function endRideActivity() {
  if (!native) return;
  dropGoal();
  const wasShown = !!shown?.id;
  shown = null;
  lockedHold = false;
  sentHold = false;
  stopHolding();
  if (wasShown) changed();
  arrived = false;
  serverDone = false;
  quiet(native.end(null, 0).then(forget));
}
