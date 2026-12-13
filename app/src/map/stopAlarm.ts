// 내리기 전 알람(계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md 공통 스펙 S3 · S4).
// 서버 content-state 의 alarm 칸(「<구간>:<내릴 역 번호>」 — 마지막으로 보낸 내리기 전 알림)이 처음 보는 열쇠면 울린다:
//  iOS: Live Activity 상태를 앱이 볼 때(앞에 있을 때 오는 갱신 · 잠금 중 위치로 깨어날 때 — liveActivity.ts) · 「알람으로 울리기」를 켰을 때만
//   (보통 알림은 서버 푸시 소리 알림이 맡는다). 26 미만은 쓸 수 없다.
//  Android: 앱이 서버에 물어서(androidRide.ts) — 「알람으로 울리기」면 알람 채널, 아니면 보통 알림(Android 에는 서버 푸시가 없다).
// 늦게 깨어나 이미 지난 알림은 울리지 않는다: 지금 상태가 그 열쇠의 구간을 타는 중(step ride · leg 같음)일 때만.
// 네이티브 모듈(modules/stop-alarm)이 없는 옛 빌드에서는 아무것도 안 한다.
import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import { t } from '../i18n/t';
import { setStopAlert, stopAlertSettings } from './stopAlert';

type Permission = 'granted' | 'denied' | 'undetermined' | 'unsupported';
interface StopAlarmModule {
  isSupported(): boolean;
  permission(): Permission;
  requestPermission(): Promise<boolean>;
  // channel: Android 알림 채널 이름(처음 만들 때만 · iOS 는 안 쓴다) → 울렸나
  ring(title: string, body: string, alarm: boolean, channel: string): Promise<boolean>;
  stop(): void;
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

// 상태를 볼 때마다 부른다(같은 열쇠는 한 번만)
export function heardAlarm(activityId: string, state: AlarmState) {
  if (!native || !state.alarm) return;
  const key = `${activityId}|${state.alarm}`;
  if (key === rung) return;
  const settings = stopAlertSettings();
  // 늦은 열쇠는 적지 않는다 — 적으면 울린 열쇠를 덮어, 서버가 잊었다 다시 맡긴 뒤(ANDROID_IDLE) 같은 열쇠를 또 보낼 때 두 번 울린다
  if (!settings.on || !alarmFresh(state)) return;
  rung = key;
  SecureStore.setItemAsync(RUNG_KEY, key).catch(() => undefined);
  const alarm = settings.alarm && native.isSupported();
  if (!alarm && Platform.OS !== 'android') return;   // iOS 보통 알림은 서버 푸시가 이미 울렸다
  const title = state.alarmTitle ?? t('menu.stopAlert');
  const channel = alarm ? t('menu.stopAlarm') : t('menu.stopAlert');
  rangAt = Date.now();
  native.ring(title, state.alarmBody ?? '', alarm, channel).catch((error: unknown) => console.warn('내리기 전 알람', error));
}

// 「알람으로 울리기」 켜기 — 권한을 묻고 허락돼야 켠다(거절이면 그대로 끔)
export async function chooseAlarm(next: boolean) {
  if (!next) { setStopAlert({ alarm: false }); return; }
  if (!native?.isSupported()) return;
  const granted = await native.requestPermission().catch(() => false);
  if (granted) setStopAlert({ alarm: true });
}

// Android 타고 가기를 맡길 때 — 알림 권한(13+)을 아직 안 받았으면 묻는다(거절이면 알림 없이 간다)
export async function askAlertPermission(): Promise<void> {
  if (native && native.permission() !== 'granted') await native.requestPermission().catch(() => false);
}

// Android: 앱이 앞에 오면 울리는 알림을 끈다(눌러서 열었거나 앱으로 돌아왔다). iOS 알람은 시스템 알람 화면의 끄기로 — 여기서 끄지 않는다
//  (알람 화면이 뜨며 앱이 잠깐 inactive → active 를 오가면 바로 꺼질 수 있다)
const STOP_GRACE_MS = 5_000;
if (Platform.OS === 'android') {
  // 잠금 중 전체 화면 알림(fullScreenIntent)은 앱을 바로 열어 active 가 된다 — 울린 직후 5초 안의 앞 전환은 끄지 않는다(실기기 T3 에서 확인)
  AppState.addEventListener('change', (state) => { if (state === 'active' && Date.now() - rangAt > STOP_GRACE_MS) native?.stop(); });
}
