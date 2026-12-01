// 「내리기 전 알림」 켜짐: 갈아탈 역 · 내릴 역 한 역 전에 서버가 Live Activity 갱신에 소리 알림을 싣게 할지(기본 켜짐).
// 앱만의 설정이라 지도(웹 prefs)가 아니라 기기에 적어 둔다 — 저장소는 theme/useTheme.ts 와 같은 expo-secure-store(동기 읽기).
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';

const KEY = 'syung.stop-alert';

function readStored(): boolean {
  try {
    return SecureStore.getItem(KEY) !== 'off';
  } catch { return true; }
}

let on = readStored();
const listeners = new Set<() => void>();
// 바뀔 때 부를 것(화면 · Live Activity 서버 바로잡기)
export const subscribeStopAlert = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function stopAlertOn(): boolean {
  return on;
}

export function setStopAlert(next: boolean) {
  if (next === on) return;
  on = next;
  SecureStore.setItemAsync(KEY, next ? 'on' : 'off').catch(() => undefined);   // 못 적으면 다음에 켤 때 기본(켜짐)으로 돌아갈 뿐이다
  listeners.forEach((listener) => listener());
}

export function useStopAlert(): boolean {
  return useSyncExternalStore(subscribeStopAlert, stopAlertOn);
}
