// 내리기 전 알람(계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md 공통 스펙 S3 · S4).
// 서버 content-state 의 alarm 칸(「<구간>:<내릴 역 번호>」 — 마지막으로 보낸 내리기 전 알림)이 처음 보는 열쇠면 울린다:
//  iOS: Live Activity 상태를 앱이 볼 때(앞에 있을 때 오는 갱신 · 잠금 중 위치로 깨어날 때 — liveActivity.ts) · 「알람으로 울리기」를 켰을 때만
//   (보통 알림은 서버 푸시 소리 알림이 맡는다). 26 미만은 쓸 수 없다.
//  Android: 서버가 FCM data 메시지로 보내면 네이티브가 받아 바로 울린다(modules/stop-alarm StopAlarmMessagingService — 앱이 꺼져 있어도 · 같은 열쇠 거르기도 네이티브).
//   여기서는 설정(켜짐 · 알람으로 · 채널 이름)을 네이티브에 적어 두고(setPrefs) · FCM 토큰을 받아 준다(pushToken — androidRide.ts 가 맡길 때).
// 늦게 깨어나 이미 지난 알림은 울리지 않는다: 지금 상태가 그 열쇠의 구간을 타는 중(step ride · leg 같음)일 때만.
// 네이티브 모듈(modules/stop-alarm)이 없는 옛 빌드에서는 아무것도 안 한다.
import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import { t } from '../i18n/t';
import { setStopAlert, stopAlertSettings, subscribeStopAlert } from './stopAlert';

type Permission = 'granted' | 'denied' | 'undetermined' | 'unsupported';
interface StopAlarmModule {
  isSupported(): boolean;
  permission(): Permission;
  requestPermission(): Promise<boolean>;
  // channel: Android 알림 채널 이름(처음 만들 때만 · iOS 는 안 쓴다) → 울렸나
  ring(title: string, body: string, alarm: boolean, channel: string): Promise<boolean>;
  stop(): void;
  // Android 만: 앱이 꺼져 있어도 FCM 받기가 읽을 설정 · FCM 등록 토큰(Firebase 없는 빌드면 null)
  setPrefs?(on: boolean, alarm: boolean, alertName: string, alarmName: string): void;
  pushToken?(): Promise<string | null>;
  setRide?(activityId: string | null): void;
}

// 서버 content-state 중 알람을 가를 칸(services/ride_activity.py _alarm_fields — 늘 실리고 없으면 null)
export interface AlarmState { step: string; leg: number; alarm: string | null; alarmTitle: string | null; alarmBody: string | null }

const native = requireOptionalNativeModule<StopAlarmModule>('StopAlarm');
// 울린 열쇠(「<활동 id>|<alarm>」) — 앱이 꺼졌다 켜져도 같은 알림을 두 번 울리지 않게 기기에 적는다
const RUNG_KEY = 'syung.stop-alarm-rung';

// 마지막으로 울린 때 — Android 앞 전환으로 끄기를 잠깐 미룬다(아래)
let rangAt = 0;

let rung: string | null = (() => {
  try {
    return SecureStore.getItem(RUNG_KEY);
  } catch { return null; }
})();

// 메뉴에 「내리기 전 알림」 칸을 보일까 — iOS 는 늘(서버 푸시), Android 는 울릴 네이티브 모듈이 든 빌드만(옛 빌드는 울릴 길이 없다)
export const stopAlertHere = (): boolean => Platform.OS === 'ios' || (Platform.OS === 'android' && !!native);

// 「알람으로 울리기」를 이 기기에서 쓸 수 있나(iOS 26+ · Android)
export const alarmSupported = (): boolean => !!native?.isSupported();

// 지금 상태가 그 알림의 구간을 타는 중인가 — 아니면(벌써 내렸다 · 다음 구간) 늦은 알림이다
export function alarmFresh(state: AlarmState): boolean {
  const match = state.alarm ? /^(\d+):/.exec(state.alarm) : null;
  return !!match && state.step === 'ride' && state.leg === Number(match[1]);
}

// 울리는 중인 것 — 네이티브 ring 을 기다리는 사이 같은 열쇠로 다시 부르면(앞의 상태 갱신 · 잠금 중 위치 사건이 겹침) 같은 울리기를 기다린다
let ringing: { key: string; task: Promise<void> } | null = null;

const remember = (key: string) => {
  rung = key;
  SecureStore.setItemAsync(RUNG_KEY, key).catch(() => undefined);
};

async function ringNow(key: string, state: AlarmState, alarm: boolean) {
  if (!native) return;
  const title = state.alarmTitle ?? t('menu.stopAlert');
  const channel = alarm ? t('menu.stopAlarm') : t('menu.stopAlert');
  rangAt = Date.now();
  try {
    // 울렸을 때만 적는다 — 권한이 꺼져 못 울렸으면(false) 같은 구간에서 권한이 돌아온 뒤 다음 상태에 다시 울린다
    if (await native.ring(title, state.alarmBody ?? '', alarm, channel)) remember(key);
  } catch (error: unknown) {
    console.warn('내리기 전 알람', error);
  }
}

// 상태를 볼 때마다 부른다(같은 열쇠는 한 번만). 울리기를 다 마치면 끝난다(잠금 중 위치 사건이 기다린다 — rideBackground)
export function heardAlarm(activityId: string, state: AlarmState): Promise<void> {
  if (!native || !state.alarm) return Promise.resolve();
  const key = `${activityId}|${state.alarm}`;
  if (key === rung) return Promise.resolve();
  if (ringing?.key === key) return ringing.task;
  const settings = stopAlertSettings();
  // 늦은 열쇠는 적지 않는다 — 적으면 울린 열쇠를 덮어, 서버가 다시 보낸 같은 열쇠를 두 번 울린다
  if (!settings.on || !alarmFresh(state)) return Promise.resolve();
  const alarm = settings.alarm && native.isSupported();
  // iOS 보통 알림은 서버 푸시가 이미 울렸다 — 안내한 것으로 적어 둔다(같은 구간에서 「알람으로 울리기」를 켜고 돌아와도 이 역을 또 울리지 않게)
  if (!alarm && Platform.OS !== 'android') { remember(key); return Promise.resolve(); }
  const task = ringNow(key, state, alarm).finally(() => { if (ringing?.key === key) ringing = null; });
  ringing = { key, task };
  return task;
}

// 「알람으로 울리기」 켜기 — 권한을 묻고 허락돼야 켠다(거절이면 그대로 끔)
export async function chooseAlarm(next: boolean) {
  if (!next) { setStopAlert({ alarm: false }); return; }
  if (!native?.isSupported()) return;
  const granted = await native.requestPermission().catch(() => false);
  if (granted) setStopAlert({ alarm: true });
}

// Android 타고 가기를 맡길 때 — 알림 권한(13+)을 아직 안 받았으면 묻는다 → 받았나(거절이면 맡기지 않는다)
export async function askAlertPermission(): Promise<boolean> {
  if (!native) return false;
  if (native.permission() === 'granted') return true;
  return native.requestPermission().catch(() => false);
}

// FCM 등록 토큰(Android) — 없으면(Firebase 파일 없는 빌드 · Play 서비스 없음 · 옛 빌드) null: 서버에 맡기지 않는다
export async function pushToken(): Promise<string | null> {
  if (Platform.OS !== 'android' || !native?.pushToken) return null;
  return native.pushToken().catch(() => null);
}

// 지금 서버에 맡긴 길(Android) — 네이티브 FCM 받기가 이 길의 알림만 울린다(끝나면 null — 끝난 · 바뀐 길의 늦은 알림은 버린다)
export function alarmRide(activityId: string | null) {
  if (Platform.OS === 'android') native?.setRide?.(activityId);
}

// 묻지 않고 지금 알림 권한이 있나(설정에서 다시 허락하고 앱으로 돌아왔을 때 — androidRide)
export const alertPermitted = (): boolean => native?.permission() === 'granted';

// Android: 앱이 앞에 오면 울리는 알림을 끈다(눌러서 열었거나 앱으로 돌아왔다). iOS 알람은 시스템 알람 화면의 끄기로 — 여기서 끄지 않는다
//  (알람 화면이 뜨며 앱이 잠깐 inactive → active 를 오가면 바로 꺼질 수 있다)
const STOP_GRACE_MS = 5_000;
if (Platform.OS === 'android') {
  // 설정을 네이티브에 적어 둔다 — 처음 한 번과 바뀔 때마다(FCM 받기는 JS 없이 이 값으로 울릴지 · 알람으로 울릴지 정한다)
  const share = () => {
    const settings = stopAlertSettings();
    native?.setPrefs?.(settings.on, settings.alarm && native.isSupported(), t('menu.stopAlert'), t('menu.stopAlarm'));
  };
  share();
  subscribeStopAlert(share);
  // 잠금 중 전체 화면 알림(fullScreenIntent)은 앱을 바로 열어 active 가 된다 — 울린 직후 5초 안의 앞 전환은 끄지 않는다(실기기 T3 에서 확인)
  AppState.addEventListener('change', (state) => { if (state === 'active' && Date.now() - rangAt > STOP_GRACE_MS) native?.stop(); });
}
