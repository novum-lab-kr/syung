// 잠금 중 위치 받기(계획서 plans/feature/20261208-슝-잠금-중에도-아직-이-자리-알리기.md · D1 A · D2 A · D3 B).
// 화면을 잠그거나 앱을 뒤로 보내면 웹뷰가 멈춰 웹 타고 가기가 위치를 못 받는다 — 그동안 앱이 OS 백그라운드 위치(expo-location + expo-task-manager)로 받는다.
// 켜는 때: 타고 가는 중(도착 카드 전)이고 서버가 뒤에서 따라가는 것이 있을 때 — 위치 공유 중이거나 잠금 화면 Live Activity 를 띄울 수 있을 때. 그 밖엔 받지 않는다(배터리).
// 끄는 때: 타고 가기 끝 · 도착 · 공유 끔(Live Activity 가 없는 기기) · 위치 동의 철회(다시 동의하면 이어서 받는다) — 바로 멈춘다. 앱을 안 연 채 끝나도 멈추게 위치가 올 때마다 다시 본다:
//  서버 수명(계획 도착 + 1시간 · 시작 + 6시간 — server/services/ride_activity.py LIFE_AFTER_ARRIVAL · LIFE_MAX) · 서버가 도착으로 끝냄 · 잠금 중 판정이 마지막 걷기 도착(rideLock).
// 권한: 이미 받은 「사용하는 동안」으로만 켠다(여기서 묻지 않는다 — 타고 가기를 시작할 때 웹 위치 요청이 이미 물었다). 없거나 거절이면 지금처럼 앞에 있을 때만.
//  iOS 는 앞에 있을 때 시작한 백그라운드 위치를 「사용하는 동안」으로도 받는다(화면 위 파란 표시) · Android 는 앞 서비스(상단 알림)로 받아 「항상」이 필요 없다 —
//  둘 다 앱이 앞에 있을 때 시작해야 해서, 뒤에서 켜야 할 일이 생기면 앞에 올 때 켠다.
// 정확도: 웹 판정이 정확도 100 m 넘는 위치는 버리고(web/lib/ride-along BAD_FIX_M) 탈 역 30 ~ 100 m 안팎으로 가르니 High(약 10 m).
//  서 있는 것이 바로 알아야 할 일이라 iOS 가 저절로 멈추지 않게(pausesUpdatesAutomatically false) · 두 플랫폼 모두 거리 0(서 있어도 위치가 온다):
//  잠금 중 판정은 마지막 위치가 2분 넘으면 붙들기를 놓으니(rideLockJudge HOLD_FIX_MAX_MS · R1) 서 있는 동안 위치가 끊기면 서버가 「탐」으로 넘긴다(#294 — 2026-12-08 재리뷰).
//  Android 는 5초마다: RN 은 뒤에서 JS 타이머를 멈추고(JavaTimerManager) 위치 사건 동안만 expo-task-manager 가 깨워 밀린 타이머가 돈다 —
//  서 있어도 사건이 와야 공유 1분 hold 알림이 나간다(2026-12-08 리뷰). iOS 는 시간 간격 설정이 없어 거리 0 이면 GPS 가 줄 때마다 온다.
// 새 네이티브 모듈(expo-task-manager)이 없는 옛 빌드에서도 Metro 로 새 JS 를 받으니 있는지 보고 나서 불러온다(useMyLocation loadLocation 과 같은 까닭).
import { t } from '../i18n/t';
import { requireOptionalNativeModule } from 'expo';
import type * as ExpoLocation from 'expo-location';
import type * as ExpoTaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import type { RoutePlan } from './bridge';
import { hasConsent, subscribeConsent } from './locationConsent';
import { rideShare } from './rideShare';
import { arrivalTime, checkServerArrival, onActivityChange, rideActivityShown } from './liveActivity';

// 되돌리기 스위치 — false 면 잠금 중 위치를 받지 않는다(지금까지의 동작)
const RIDE_BACKGROUND_ON = true;
const TASK = 'syung-ride-location';
const DISTANCE_M = 0;   // iOS · Android 모두 — 서 있어도 위치가 와야 R1 2분 안에 붙들기가 이어진다
const ANDROID_EVERY_MS = 5000;   // Android 만 읽는다(iOS 는 거리로만)
const HOUR_MS = 3600_000;
const LIFE_AFTER_ARRIVAL_MS = HOUR_MS;   // 서버 LIFE_AFTER_ARRIVAL 과 같다
const LIFE_MAX_MS = 6 * HOUR_MS;         // 서버 LIFE_MAX 와 같다

export interface RideFix { latitude: number; longitude: number; accuracy: number | null; timestamp: number }

const fixListeners = new Set<(fix: RideFix) => void>();
// 잠금 중 받은 위치를 듣는다 — 돌려준 함수로 그만 듣는다
export function onRideFix(listener: (fix: RideFix) => void): () => void {
  fixListeners.add(listener);
  return () => { fixListeners.delete(listener); };
}

const hasTaskManager = requireOptionalNativeModule('ExpoTaskManager') !== null && requireOptionalNativeModule('ExpoLocation') !== null;
// 앱이 뒤에서 깨어날 때도 이 모듈이 불리는 순간 바로 정의돼 있어야 한다(TaskManager 규칙 — 화면 컴포넌트 안이 아니라 맨 위에서)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const TaskManager = hasTaskManager ? require('expo-task-manager') as typeof ExpoTaskManager : null;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Location = hasTaskManager ? require('expo-location') as typeof ExpoLocation : null;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

TaskManager?.defineTask<{ locations?: unknown }>(TASK, ({ data, error }) => {
  if (error) { console.warn('잠금 중 위치', error.message); return Promise.resolve(); }
  // 동의를 철회한 뒤 온 위치(끄는 사이 · 끄기 실패)는 쓰지 않는다 — 아래 follow 가 다시 끈다
  const locations = hasConsent() && Array.isArray(data?.locations) ? data.locations : [];
  for (const location of locations) {
    if (!isRecord(location) || !isRecord(location.coords)) continue;
    const { latitude, longitude, accuracy } = location.coords;
    if (typeof latitude !== 'number' || typeof longitude !== 'number') continue;
    const fix: RideFix = { latitude, longitude, accuracy: typeof accuracy === 'number' ? accuracy : null, timestamp: typeof location.timestamp === 'number' ? location.timestamp : Date.now() };
    if (__DEV__) console.log('잠금 중 위치', AppState.currentState, fix.latitude.toFixed(5), fix.longitude.toFixed(5), fix.accuracy);
    for (const listener of fixListeners) listener(fix);
  }
  // 서버가 그사이 도착으로 끝냈나(잠금 화면 활동 — 끝냈으면 활동 바뀜 알림으로 아래가 끈다) · 내리기 전 알람(iOS)
  const arrival = checkServerArrival();
  follow();               // 앱을 안 연 채 끝났으면(수명 · 도착) 여기서 끈다 · 앞서 끄기 실패면 다시
  // 묻기 · 알람 울리기가 끝날 때까지 작업을 붙든다 — 먼저 끝났다고 알리면 응답을 받기 전에 JS 가 멈출 수 있다(안에서 오류를 삼킨다)
  return arrival.then(() => undefined, () => undefined);
});

// 타고 가는 중인가(지도가 보낸 타고 가기 카드가 있고 도착 카드가 아님 — 지도 화면이 알려 준다) · 그 길 · 받기를 그만둘 시각
let ridePlan: RoutePlan | null = null;
let endsAt = 0;
// 잠금 중 판정이 마지막 걷기에서 목적지에 닿았다고 정했다(rideLock) — 이 타고 가기는 더 받지 않는다(앞에 오면 웹이 다시 정한다)
let arrivedLocked = false;
// 켜고 끄기는 한 줄로(앞 요청이 끝난 뒤 지금 원하는 상태로 맞춘다)
let queue: Promise<void> = Promise.resolve();
// null = 아직 모름(앱이 꺼졌다 켜지면 OS 에 남은 받기가 있을 수 있다 — 처음 맞출 때 보고 원하지 않으면 끈다)
let running: boolean | null = null;

// 받기를 그만둘 시각 — 서버가 활동 · 공유를 끝내는 것과 같은 수명(계획 도착 시각을 모르면 시작 + 6시간)
export function rideEndsAt(plan: RoutePlan, startMs: number): number {
  const arrival = typeof plan.arrives === 'string' ? arrivalTime(plan.arrives, startMs) : null;
  return Math.min(startMs + LIFE_MAX_MS, arrival === null ? Infinity : arrival + LIFE_AFTER_ARRIVAL_MS);
}

// 켤 조건: 위치 동의가 있고, 서버가 뒤에서 따라가는 것이 실제로 있을 때만 — 위치 공유 중이거나 잠금 화면 활동을 실제로 띄웠을 때(켤 수 있는 기기인지가 아니라).
//  Android 내리기 전 알림은 서버가 FCM 으로 보내 뒤 위치가 필요 없다(androidRide) — 공유 중이면 그 위치로 자리를 바로잡을 뿐
export const wanted = () => RIDE_BACKGROUND_ON && hasConsent() && !!ridePlan && !arrivedLocked && Date.now() < endsAt
  && (rideShare.state.stage === 'on' || rideActivityShown());

async function apply() {
  if (!Location) return;
  const want = wanted();
  if (want === running) return;
  if (!want) {
    // 끈 것을 확인한 뒤에만 꺼졌다고 적는다 — 실패하면 그대로 두어 다음 위치 · 앞에 올 때 다시 끈다
    try {
      if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
      running = false;
    } catch (error: unknown) { console.warn('잠금 중 위치 끄기', error); }
    return;
  }
  // 앞에 있을 때만 켤 수 있다(Android 앞 서비스 · iOS 「사용하는 동안」) — 뒤면 앞에 올 때 다시 본다
  if (AppState.currentState !== 'active') return;
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) return;
    await Location.startLocationUpdatesAsync(TASK, {
      accuracy: Location.Accuracy.High,
      distanceInterval: DISTANCE_M,
      timeInterval: ANDROID_EVERY_MS,
      activityType: Location.ActivityType.OtherNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: { notificationTitle: t('ride.notifyTitle'), notificationBody: t('ride.notifyBody'), notificationColor: '#FFD400', killServiceOnDestroy: true },
    });
    running = true;
  } catch (error: unknown) {
    console.warn('잠금 중 위치 켜기', Platform.OS, error);
  }
}

function follow() {
  queue = queue.then(apply, apply);
}

// 지도 화면이 타고 가기 카드를 받을 때마다 — 타는 중(도착 카드 전)이면 그 길, 끝 · 도착이면 null
export function setRideBackground(plan: RoutePlan | null) {
  if (ridePlan === plan) return;
  if (!plan || !ridePlan) arrivedLocked = false;   // 새 타고 가기(같은 타고 가기의 길 바뀜은 시작 시각을 이어 간다)
  if (plan && !ridePlan) endsAt = rideEndsAt(plan, Date.now());
  ridePlan = plan;
  follow();
}

// 잠금 중 판정이 목적지 앞이라고 정했다(rideLock) — 도착은 서버가 셈하고 위치는 더 받지 않는다
export function rideBackgroundArrived() {
  if (arrivedLocked) return;
  arrivedLocked = true;
  follow();
}

rideShare.subscribe(follow);
subscribeConsent(follow);   // 철회하면 바로 끄고 · 다시 동의하면 켠다
onActivityChange(follow);
follow();
AppState.addEventListener('change', (state) => {
  if (state !== 'active') return;
  arrivedLocked = false;   // 앞에서는 웹 타고 가기가 정한다 — 웹이 아직 타는 중이라 하면 다시 켠다
  follow();
});
