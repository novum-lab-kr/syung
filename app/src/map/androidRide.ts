// Android 내리기 전 알림(계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md S4 — 사용자 결정 경로 P · Firebase 없음).
// Android 에는 Live Activity 푸시가 없어, 타고 가는 동안 서버에 길을 맡기고(PUT /api/ride/activity · platform android · pushToken 없음)
// 20초마다 물어(GET /api/ride/activity/<id> · 머리말 X-Ride-Key: 맡길 때 받은 readKey) content-state 의 alarm 이 새 열쇠면 울린다(stopAlarm.ts).
// 계약: syung-be server/routes/ride_activity.py 머리 주석 · 계획서 「계약 변경(syung-be 2026-12-13)」.
// 맡기는 때: 타고 가는 중(도착 카드 전)이고 「내리기 전 알림」이 켜졌을 때만. 끄거나 끝나면 지운다(DELETE).
// 앱이 뒤에 있으면 JS 타이머가 멈춘다 — 잠금 중 위치(rideBackground — Android 앞 서비스 · 5초마다 깨어남)가 올 때 pollAndroidRide 로 묻는다.
// 자리: 앞에서는 웹이 알려 준 자리(followAndroidLeg — 바뀌면 바로 다시 맡김) · 뒤에서는 잠금 중 판정(followAndroidLockedPlace — iOS 와 같은 hold 규칙).
import { randomUUID } from 'expo-crypto';
import { AppState, Platform } from 'react-native';
import type { RideCardView } from '../../../web/lib/ride-along.mts';
import { SERVER_ORIGIN } from '../config';
import { LANG, LANG_HEADERS } from '../i18n/t';
import type { RideLeg, RoutePlan } from './bridge';
import { planForServer, rideCardArrived } from './liveActivity';
import { askAlertPermission, heardAlarm, stopAlertHere, type AlarmState } from './stopAlarm';
import { alertBody, stopAlertOn, subscribeStopAlert } from './stopAlert';

const POLL_EVERY_MS = 20_000;
const HOLD_EVERY_MS = 60_000;   // liveActivity HOLD_EVERY_MS 와 같다(서버 HOLD_FOR 3분 안에 두 번 놓쳐도 이어지게)
const HEADERS = { ...LANG_HEADERS, 'X-Requested-With': 'syung' };

interface Ride { id: string; key: string | null; to: string; plan: RoutePlan }
// 지금 타는 길(Android · 타는 중) — 맡기지 않았으면 key 가 null
let current: Ride | null = null;
// 지도가 알려 준 지금 타고 가기(알림을 꺼 맡기지 않았어도 — 타는 중에 다시 켜면 이 길로 맡긴다)
let riding: { plan: RoutePlan; to: string } | null = null;
// 서버가 도착(done)으로 끝낸 길 — 지도 카드가 아직 타는 중이어도 이 길은 다시 맡기지 않는다
let finished: RoutePlan | null = null;
let place: RideLeg | null = null;
let lockedHold = false;
let sentHold = false;
let polledAt = 0;
let heldAt = 0;
let pollTimer: ReturnType<typeof setInterval> | undefined;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const quiet = (task: Promise<unknown>) => { task.catch((error: unknown) => console.warn('Android 내리기 전 알림', error)); };

const changeListeners = new Set<() => void>();
// 서버에 맡긴 길이 있나(잠금 중 위치 받기가 켤지 볼 때 — rideBackground) · 바뀌면 onAndroidRideChange 로 알린다
export const androidRideShown = (): boolean => !!current?.key;
export function onAndroidRideChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => { changeListeners.delete(listener); };
}
const changed = () => { for (const listener of changeListeners) listener(); };

async function register(ride: Ride) {
  const where = place && place.leg < ride.plan.legs.length ? { leg: place.leg, step: place.step, trainNo: place.trainNo } : {};
  const hold = (AppState.currentState === 'active' || lockedHold) && 'leg' in where;
  sentHold = hold;
  if (hold) heldAt = Date.now();
  const body = { activityId: ride.id, platform: 'android', to: ride.to, plan: planForServer(ride.plan), ...where, ...alertBody(), lang: LANG, ...(hold ? { hold: true } : {}) };
  // 다시 맡길 때(바로잡기)는 받은 열쇠를 머리말로 — 맞으면 같은 열쇠 · 없거나 틀리면 서버가 새 열쇠를 준다(syung-be 계약 2026-12-13 리뷰 반영)
  const keyHeader: Record<string, string> = ride.key ? { 'X-Ride-Key': ride.key } : {};
  const response = await fetch(`${SERVER_ORIGIN}/api/ride/activity`, { method: 'PUT', headers: { ...HEADERS, ...keyHeader, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  // 404 는 서버가 받지 않는 것(옛 서버 · 열차 자료 없음) — 조용히 넘긴다(알림 없이 간다)
  if (!response.ok) { if (response.status !== 404) console.warn('Android 맡기기', response.status); return; }
  const answer: unknown = await response.json();
  if (ride !== current || !isRecord(answer) || typeof answer.readKey !== 'string') return;
  const first = !ride.key;
  ride.key = answer.readKey;
  if (first) changed();
}

function forget(ride: Ride) {
  if (!ride.key) return;
  // 열쇠를 아는 이 기기만 지울 수 있게 열쇠도 붙인다(서버가 요구하면 — 보안 검토 11:46 낮음 · 옛 서버는 버린다)
  quiet(fetch(`${SERVER_ORIGIN}/api/ride/activity/${encodeURIComponent(ride.id)}`, { method: 'DELETE', headers: { ...HEADERS, 'X-Ride-Key': ride.key } }));
}

function readState(value: unknown): AlarmState | null {
  if (!isRecord(value) || !isRecord(value.state)) return null;
  const { step, leg, alarm, alarmTitle, alarmBody } = value.state;
  if (typeof step !== 'string' || typeof leg !== 'number') return null;
  const text = (field: unknown) => (typeof field === 'string' ? field : null);
  return { step, leg, alarm: text(alarm), alarmTitle: text(alarmTitle), alarmBody: text(alarmBody) };
}

async function poll(ride: Ride) {
  if (!ride.key) { await register(ride); return; }
  const response = await fetch(`${SERVER_ORIGIN}/api/ride/activity/${encodeURIComponent(ride.id)}`, { headers: { ...HEADERS, 'X-Ride-Key': ride.key } });
  if (ride !== current) return;
  // 404: 서버가 잊었다(다시 띄움 · 수명 끝) — 다음 차례에 다시 맡긴다. 도착 뒤 5분 지남도 404 지만 그때는 웹 도착 카드가 먼저 끝낸다
  if (response.status === 404) { ride.key = null; changed(); return; }
  if (!response.ok) return;
  const state = readState(await response.json());
  if (!state) return;
  heardAlarm(ride.id, state);
  // 서버가 도착으로 끝냈다(도착 뒤 5분 동안 done · 그 뒤 404) — 맡긴 길을 끝낸다(잠금 중 위치 받기도 꺼진다). 같은 길은 다시 맡기지 않는다
  if (state.step === 'done') { finished = ride.plan; end(); }
}

// 물을 때가 됐으면 묻는다(앞 타이머 · 잠금 중 위치 사건 — 뒤에서는 위치 사건 동안만 JS 가 돈다). 붙드는 동안은 1분마다 같은 자리를 다시 맡긴다
export function pollAndroidRide() {
  const ride = current;
  if (!ride) return;
  const now = Date.now();
  if (ride.key && (AppState.currentState === 'active' || lockedHold) && place && now - heldAt >= HOLD_EVERY_MS) quiet(register(ride));
  if (now - polledAt < POLL_EVERY_MS) return;
  polledAt = now;
  quiet(poll(ride));
}

function start(plan: RoutePlan, to: string) {
  const ride: Ride = { id: randomUUID(), key: null, to, plan };
  current = ride;
  polledAt = Date.now();
  quiet(askAlertPermission().then(() => (ride === current ? register(ride) : undefined)));
  pollTimer ??= setInterval(pollAndroidRide, POLL_EVERY_MS);
}

function end() {
  const ride = current;
  current = null;
  place = null;
  lockedHold = false;
  sentHold = false;
  clearInterval(pollTimer);
  pollTimer = undefined;
  if (ride) { forget(ride); if (ride.key) changed(); }
}

// 타고 가기 카드가 올 때마다(index.tsx — liveActivity followRideCard 옆). 도착 · 끝이면 지운다
export function followAndroidRide(view: RideCardView | null, plan: RoutePlan | null, to: string) {
  if (Platform.OS !== 'android' || !stopAlertHere()) return;   // Android 이고 울릴 모듈이 든 빌드만
  riding = view && !rideCardArrived(view) && plan && to ? { plan, to } : null;
  if (!riding || !stopAlertOn()) { end(); return; }
  if (current && current.plan === plan) return;
  if (current) end();   // 다른 길로 바뀌었다
  if (riding.plan !== finished) start(riding.plan, riding.to);
}

// 웹이 알려 준 지금 자리(앞에 있을 때) — 바뀌면 바로 다시 맡긴다
export function followAndroidLeg(now: RideLeg | null) {
  place = now;
  if (now && current?.key) quiet(register(current));
}

// 잠금 중 판정이 정한 자리 · 붙들기(앱이 뒤에 있을 때만 — liveActivity followLockedPlace 와 같은 규칙)
export function followAndroidLockedPlace(now: RideLeg, hold: boolean) {
  if (Platform.OS !== 'android' || AppState.currentState === 'active') return;
  const moved = !place || place.leg !== now.leg || place.step !== now.step || place.trainNo !== now.trainNo;
  const released = sentHold && !hold;
  place = now;
  lockedHold = hold;
  if (current?.key && (moved || released)) quiet(register(current));
}

AppState.addEventListener('change', (state) => { if (state === 'active') lockedHold = false; });

// 설정이 바뀌면 같은 activityId 로 바로잡는다(몇 역 전 · 어느 역). 알림을 끄면 지우고, 타는 중에 다시 켜면 그 길로 맡긴다
subscribeStopAlert(() => {
  if (Platform.OS !== 'android' || !stopAlertHere()) return;
  if (!stopAlertOn()) { end(); return; }
  if (current?.key) quiet(register(current));
  else if (!current && riding && riding.plan !== finished) start(riding.plan, riding.to);
});
