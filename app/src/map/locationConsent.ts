// 위치기반서비스 이용 동의: 이 기기에서 위치를 처음 쓰려 할 때 OS 위치 권한을 묻기 전에 한 번 받는다(웹 localStorage 동의와 같은 뜻).
// 동의한 날짜(ISO)를 기기에 적고, 있으면 다시 묻지 않는다. 취소하면 적지 않아 다음에 위치를 쓰려 할 때 다시 묻는다.
// 저장소는 map/devMode.ts · stopAlert.ts 와 같은 expo-secure-store(동기 읽기).
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';

const KEY = 'syung.location-consent';

let agreed = readStored();
let pending: Promise<boolean> | null = null;
let settle: ((ok: boolean) => void) | null = null;
const listeners = new Set<() => void>();

function readStored(): boolean {
  try {
    return Boolean(SecureStore.getItem(KEY));
  } catch { return false; }
}

// 시트가 떠 있는지(LocationConsentHost 가 본다)
export const isConsentOpen = () => pending !== null;
export function subscribeConsent(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
const notify = () => listeners.forEach((listener) => listener());

// 위치를 처음 묻는 자리마다 OS 권한 요청 앞에서 부른다. 동의했으면 true, 취소면 false(그 동작만 멈춘다). 동시에 여러 곳이 불러도 시트는 하나.
export function ensureLocationConsent(): Promise<boolean> {
  if (agreed) return Promise.resolve(true);
  if (!pending) {
    pending = new Promise<boolean>((resolve) => { settle = resolve; });
    notify();
  }
  return pending;
}

export function answerConsent(ok: boolean) {
  if (!settle) return;
  if (ok) {
    agreed = true;
    SecureStore.setItemAsync(KEY, new Date().toISOString()).catch(() => undefined);   // 못 적으면 다음에 한 번 더 묻을 뿐이다
  }
  const done = settle;
  pending = null;
  settle = null;
  notify();
  done(ok);
}

// 설정의 「위치 동의 철회」: 이 기기의 동의를 지운다. 위치 받기를 멈추는 일은 알림을 듣는 쪽(useMyLocation · webGeolocation)이 한다. 다음에 위치를 쓰면 다시 동의 시트가 뜬다.
export function withdrawConsent() {
  if (!agreed) return;
  agreed = false;
  SecureStore.deleteItemAsync(KEY).catch(() => undefined);   // 못 지우면 다음 실행에 동의한 채로 시작할 뿐이다
  notify();
}

export const hasConsent = () => agreed;
export const useLocationConsent = () => useSyncExternalStore(subscribeConsent, hasConsent);
