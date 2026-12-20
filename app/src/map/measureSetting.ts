// 지도 측정 상자(10단계) 켬 · 끔 — 메뉴 개발자 칸의 스위치 값. 기기에 적는다(devMode.ts 와 같은 저장소 · 동기 읽기).
// 실제로 재는 것은 「개발자 회원 + 켬」일 때 지도 화면이 정한다(useHeadingMeasure).
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';

const KEY = 'syung.measure';

function readStored(): boolean {
  try {
    return SecureStore.getItem(KEY) === 'on';
  } catch { return false; }
}

let wanted = readStored();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

// 메뉴 스위치 — 켠 값만 적는다(지금 재는지는 지도 화면이 정한다: setMeasuring)
export function setMeasureWanted(next: boolean) {
  if (next === wanted) return;
  wanted = next;
  SecureStore.setItemAsync(KEY, next ? 'on' : 'off').catch(() => undefined);   // 못 적으면 다음에 켤 때 꺼진 채로 시작할 뿐이다
  listeners.forEach((listener) => listener());
}

export function useMeasureWanted(): boolean {
  return useSyncExternalStore(subscribe, () => wanted);
}
