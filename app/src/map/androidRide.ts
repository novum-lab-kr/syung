// Android 내리기 전 알림(계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md S4 — 사용자 결정 2026-12-13 FCM).
// Android 에는 Live Activity 푸시가 없어, 타고 가는 동안 서버에 길을 맡기고(PUT /api/ride/activity · platform android · fcmToken)
// 서버가 내릴 때를 정하면 FCM data 메시지로 보낸다 — 앱이 꺼져 있어도 네이티브(modules/stop-alarm StopAlarmMessagingService)가 받아 바로 울린다(JS 를 거치지 않는다).
// 계약: syung-be server/routes/ride_activity.py 머리 주석 · 계획서 「계약 변경(syung-be 2026-12-13)」.
// 맡기는 때: 타고 가는 중(도착 카드 전)이고 「내리기 전 알림」이 켜졌고 알림 권한 · FCM 토큰이 있을 때만(Firebase 파일 없는 빌드는 토큰이 없다 — 맡기지 않는다).
// 끄거나 끝나면 지운다(DELETE · 맡길 때 받은 readKey 를 머리말 X-Ride-Key 로).
// 자리: 앞에서는 웹이 알려 준 자리(followAndroidLeg — 바뀌면 바로 다시 맡김) · 뒤에서는 잠금 중 판정(followAndroidLockedPlace — 위치 공유로 뒤 위치를 받을 때만 · iOS 와 같은 hold 규칙).
import { randomUUID } from 'expo-crypto';
import { AppState, Platform } from 'react-native';
import type { RideCardView } from '../../../web/lib/ride-along.mts';
import { SERVER_ORIGIN } from '../config';
import { LANG, LANG_HEADERS } from '../i18n/t';
import type { RideLeg, RoutePlan } from './bridge';
import { alightForServer, planForServer, rideCardArrived } from './liveActivity';
import { alarmRide, alertPermitted, askAlertPermission, pushToken, stopAlertHere } from './stopAlarm';
import { alertBody, stopAlertOn, subscribeStopAlert } from './stopAlert';

// 앞에 있는 동안 1분마다 같은 자리를 다시 맡긴다(liveActivity HOLD_EVERY_MS 와 같다 — 서버 HOLD_FOR 3분 안에 두 번 놓쳐도 이어지게) · 못 맡긴 길도 이때 다시
const HOLD_EVERY_MS = 60_000;
const HEADERS = { ...LANG_HEADERS, 'X-Requested-With': 'syung' };

interface Ride {
  id: string;                 // 서버 activityId — 409(주인 아님)면 새로 만든다
  key: string | null;         // 서버가 준 readKey — 맡기기 전엔 null
  to: string;
  plan: RoutePlan;
  allowed: boolean;           // 알림 권한을 받았다 — 받기 전엔 맡기지 않는다
  token: string | null;       // FCM 토큰 — 못 받았으면 null(맡기지 않고 앞에 있는 동안 1분마다 다시 받아 본다)
  putting: Promise<void> | null;   // 지금 보내는 PUT(길마다 한 번에 하나)
  again: boolean;             // 보내는 사이 자리 · 설정이 바뀌었다 — 끝나면 최신 값으로 한 번 더
}
// 지금 타는 길(Android · 타는 중 · 알림 켬)
let current: Ride | null = null;
// 지도가 알려 준 지금 타고 가기(알림을 꺼 맡기지 않았어도 — 타는 중에 다시 켜면 이 길로 맡긴다)
let riding: { plan: RoutePlan; to: string } | null = null;
// 알림 권한을 거절한 길 — 카드가 올 때마다 다시 묻지 않는다(설정에서 허락하고 돌아오거나 메뉴에서 다시 켜면 그때)
let refused: RoutePlan | null = null;
let place: RideLeg | null = null;
let lockedHold = false;
let sentHold = false;
let heldAt = 0;
let holdTimer: ReturnType<typeof setInterval> | undefined;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const warn = (error: unknown) => { console.warn('Android 내리기 전 알림', error); };
const quiet = (task: Promise<unknown>) => { task.catch(warn); };

async function put(ride: Ride) {
  heldAt = Date.now();
  // FCM 토큰은 바뀔 수 있다 — 맡길 때마다 다시 읽어 보낸다(바뀌면 서버가 같은 id 로 새 토큰으로 바꾼다 · 계약 2026-12-13). 못 읽으면 쥔 것 그대로
  const token = (await pushToken()) ?? ride.token;
  // 토큰을 기다리는 사이 끝난 길(도착 · 알림 끔 · 다른 길) — 지금 자리 · 설정을 읽지도 보내지도 않는다
  if (ride !== current) return;
  ride.token = token;
  // 토큰이 없다(Firebase 파일 없는 빌드 · Play 서비스 없음 · 잠깐 끊김) — 서버가 알릴 길이 없으니 맡기지 않는다(holdAndroidRide 가 다시 받아 본다)
  if (!token) return;
  alarmRide(ride.id);   // 이 길의 FCM 만 울리게(409 로 id 가 바뀌어도 보내기 전에 적는다)
  const where = place && place.leg < ride.plan.legs.length ? { leg: place.leg, step: place.step, trainNo: place.trainNo } : {};
  const hold = (AppState.currentState === 'active' || lockedHold) && 'leg' in where;
  sentHold = hold;
  const body = { activityId: ride.id, platform: 'android', fcmToken: token, to: ride.to, plan: planForServer(ride.plan), ...where, alightAt: alightForServer(place, ride.plan), ...alertBody(), lang: LANG, ...(hold ? { hold: true } : {}) };
  // 다시 맡길 때(바로잡기)는 받은 열쇠를 머리말로 — 주인임을 보인다(없거나 틀리면 409)
  const keyHeader: Record<string, string> = ride.key ? { 'X-Ride-Key': ride.key } : {};
  const response = await fetch(`${SERVER_ORIGIN}/api/ride/activity`, { method: 'PUT', headers: { ...HEADERS, ...keyHeader, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  // 409: 이 id 의 길을 서버가 다른 주인 것으로 안다(맡기기 응답을 못 받아 열쇠를 잃었다) — 새 id 로 바로 다시 맡긴다(syung-be 71d9cc4).
  //  옛 id 의 길은 서버가 수명이 다하면 버린다
  if (response.status === 409) {
    ride.id = randomUUID();
    ride.key = null;
    ride.again = true;
    return;
  }
  // 404 는 서버가 받지 않는 것(옛 서버 · FCM 꺼짐 · 열차 자료 없음) · 429 는 서버의 Android 자리가 꽉 찬 것 — 앞에 있으면 1분 뒤 다시 맡긴다(holdTick)
  if (!response.ok) { if (response.status !== 404) console.warn('Android 맡기기', response.status); return; }
  const answer: unknown = await response.json();
  if (!isRecord(answer) || typeof answer.readKey !== 'string') return;
  ride.key = answer.readKey;
  // 기다리는 사이 끝난 길(도착 · 알림 끔 · 다른 길) — 서버에 남지 않게 받은 열쇠로 바로 지운다
  if (ride !== current) forget(ride);
}

// 길마다 PUT 은 한 번에 하나 — 두 PUT 의 응답 차례가 뒤집혀 서버가 이미 바꾼 열쇠를 쥐지 않게.
// 보내는 사이 다시 부르면 끝난 뒤 그때의 최신 자리 · 설정으로 한 번 더 보낸다
function register(ride: Ride): Promise<void> {
  if (!ride.allowed) return Promise.resolve();
  if (ride.putting) { ride.again = true; return ride.putting; }
  const run = async () => {
    try {
      do { ride.again = false; await put(ride); } while (ride.again && ride === current);
    } finally { ride.putting = null; }
  };
  ride.putting = run();
  return ride.putting;
}

function forget(ride: Ride) {
  if (!ride.key) return;   // 아직 열쇠가 없으면 PUT 응답이 받은 열쇠로 지운다(put)
  // 열쇠를 아는 이 기기만 지울 수 있게 열쇠도 붙인다(서버가 Android 는 열쇠가 맞아야 지운다)
  quiet(fetch(`${SERVER_ORIGIN}/api/ride/activity/${encodeURIComponent(ride.id)}`, { method: 'DELETE', headers: { ...HEADERS, 'X-Ride-Key': ride.key } }));
}

// 1분마다(앞에 있을 때만 돈다 — 뒤에서는 JS 타이머가 멈춘다): 못 맡긴 길(토큰 못 받음 · 404 · 429 · 네트워크)은 다시 맡기고, 붙드는 중이면 같은 자리를 다시 맡긴다
export function holdAndroidRide() {
  const ride = current;
  if (!ride?.allowed || Date.now() - heldAt < HOLD_EVERY_MS) return;
  if (!ride.key || ((AppState.currentState === 'active' || lockedHold) && place)) quiet(register(ride));
}

function start(plan: RoutePlan, to: string) {
  const ride: Ride = { id: randomUUID(), key: null, to, plan, allowed: false, token: null, putting: null, again: false };
  current = ride;
  quiet((async () => {
    const granted = await askAlertPermission();
    if (ride !== current) return;
    // 알림을 띄울 수 없으면 길 · 열차를 서버에 보내지 않는다
    if (!granted) { refused = plan; current = null; return; }
    // 토큰은 맡길 때 받는다(put) — 못 받아도 이 길은 두고 1분마다 다시 받아 본다
    ride.allowed = true;
    holdTimer ??= setInterval(holdAndroidRide, HOLD_EVERY_MS / 4);
    await register(ride);
  })());
}

// 서버에 맡긴 것만 끝낸다(알림 끔 — 타는 중 자리는 남겨 다시 켤 때 그 자리로 맡긴다)
function stopServing() {
  const ride = current;
  current = null;
  sentHold = false;
  clearInterval(holdTimer);
  holdTimer = undefined;
  if (!ride) return;
  alarmRide(null);   // 끝난 길에 늦게 온 FCM 은 울리지 않는다
  forget(ride);
}

// 타고 가기가 끝났다 · 다른 길 — 자리도 버린다
function end() {
  stopServing();
  place = null;
  lockedHold = false;
}

// 타고 가기 카드가 올 때마다(index.tsx — liveActivity followRideCard 옆). 도착 · 끝이면 지운다
export function followAndroidRide(view: RideCardView | null, plan: RoutePlan | null, to: string) {
  if (Platform.OS !== 'android' || !stopAlertHere()) return;   // Android 이고 울릴 모듈이 든 빌드만
  riding = view && !rideCardArrived(view) && plan && to ? { plan, to } : null;
  if (!riding) { end(); return; }
  if (!stopAlertOn()) { stopServing(); return; }
  if (current && current.plan === plan) return;
  if (current) end();   // 다른 길로 바뀌었다
  if (riding.plan !== refused) start(riding.plan, riding.to);
}

// 웹이 알려 준 지금 자리(앞에 있을 때) — 바뀌면 바로 다시 맡긴다(PUT 을 보내는 중이면 끝난 뒤 이 자리로 한 번 더)
export function followAndroidLeg(now: RideLeg | null) {
  place = now;
  if (now && current) quiet(register(current));
}

// 잠금 중 판정이 정한 자리 · 붙들기(앱이 뒤에 있을 때만 — liveActivity followLockedPlace 와 같은 규칙)
export function followAndroidLockedPlace(now: RideLeg, hold: boolean) {
  if (Platform.OS !== 'android' || AppState.currentState === 'active') return;
  const moved = !place || place.leg !== now.leg || place.step !== now.step || place.trainNo !== now.trainNo;
  const released = sentHold && !hold;
  place = now;
  lockedHold = hold;
  if (current && (moved || released)) quiet(register(current));
}

AppState.addEventListener('change', (state) => {
  if (state !== 'active') return;
  lockedHold = false;
  // 거절했던 알림 권한을 설정에서 허락하고 돌아왔다 — 지금 타는 길로 다시 맡긴다(묻지 않고 본다)
  if (Platform.OS === 'android' && !current && riding && riding.plan === refused && stopAlertOn() && alertPermitted()) {
    refused = null;
    start(riding.plan, riding.to);
  }
});

// 설정이 바뀌면 같은 activityId 로 바로잡는다(몇 역 전 · 어느 역). 알림을 끄면 서버에서만 지우고(자리는 둔다), 타는 중에 다시 켜면 그 길로 맡긴다
subscribeStopAlert(() => {
  if (Platform.OS !== 'android' || !stopAlertHere()) return;
  if (!stopAlertOn()) { stopServing(); return; }
  if (current) quiet(register(current));
  else if (riding) { refused = null; start(riding.plan, riding.to); }
});
