// 「내리기 전 알림」 설정(계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md 공통 스펙 S1):
//  on: 켜짐(기본 켜짐) — 갈아탈 역 · 내릴 역 전에 서버가 알린다(iOS 는 Live Activity 소리 알림 · Android 는 앱이 물어 띄운다)
//  alarm: 알람으로 울리기(기본 끔 — iOS 26+ AlarmKit · Android 알람 채널, map/stopAlarm.ts)
//  before: 몇 역 전(1 · 2 · 3 — 기본 1) · where: all 갈아타는 역도(기본) / final 도착역만 — 서버 맡기기 alertBefore · alertStops
// 앱만의 설정이라 지도(웹 prefs)가 아니라 기기에 적어 둔다 — 저장소는 theme/useTheme.ts 와 같은 expo-secure-store(동기 읽기).
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';

export type StopsBefore = 1 | 2 | 3;
export type AlertStops = 'all' | 'final';
export interface StopAlertSettings { on: boolean; alarm: boolean; before: StopsBefore; where: AlertStops }

const KEYS = { on: 'syung.stop-alert', alarm: 'syung.stop-alert-alarm', before: 'syung.stop-alert-before', where: 'syung.stop-alert-where' } as const;

function read(key: string): string | null {
  try {
    return SecureStore.getItem(key);
  } catch { return null; }
}

function readBefore(): StopsBefore {
  const stored = read(KEYS.before);
  if (stored === '2') return 2;
  if (stored === '3') return 3;
  return 1;
}

let settings: StopAlertSettings = {
  on: read(KEYS.on) !== 'off',
  alarm: read(KEYS.alarm) === 'on',
  before: readBefore(),
  where: read(KEYS.where) === 'final' ? 'final' : 'all',
};

const listeners = new Set<() => void>();
// 바뀔 때 부를 것(화면 · Live Activity · Android 맡기기 서버 바로잡기)
export const subscribeStopAlert = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function stopAlertSettings(): StopAlertSettings {
  return settings;
}

export function stopAlertOn(): boolean {
  return settings.on;
}

// 못 적으면 다음에 켤 때 기본으로 돌아갈 뿐이다
const store = (key: string, value: string) => { SecureStore.setItemAsync(key, value).catch(() => undefined); };

export function setStopAlert(change: Partial<StopAlertSettings>) {
  const next = { ...settings, ...change };
  if (next.on === settings.on && next.alarm === settings.alarm && next.before === settings.before && next.where === settings.where) return;
  if (next.on !== settings.on) store(KEYS.on, next.on ? 'on' : 'off');
  if (next.alarm !== settings.alarm) store(KEYS.alarm, next.alarm ? 'on' : 'off');
  if (next.before !== settings.before) store(KEYS.before, String(next.before));
  if (next.where !== settings.where) store(KEYS.where, next.where);
  settings = next;
  listeners.forEach((listener) => listener());
}

export function useStopAlert(): StopAlertSettings {
  return useSyncExternalStore(subscribeStopAlert, stopAlertSettings);
}

// 서버 맡기기 본문에 싣는 칸(PUT /api/ride/activity — syung-be 계약 변경 2026-12-13 · 옛 서버는 모르는 칸을 버린다)
export function alertBody(): { alerts: boolean; alertBefore: StopsBefore; alertStops: AlertStops } {
  return { alerts: settings.on, alertBefore: settings.before, alertStops: settings.where };
}
