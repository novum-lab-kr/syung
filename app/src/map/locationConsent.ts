// 위치기반서비스 이용 동의: 이 기기에서 위치를 처음 쓰려 할 때 OS 위치 권한을 묻기 전에 한 번 받는다(웹 localStorage 동의와 같은 뜻).
// 동의한 날짜(ISO)를 기기에 적고, 있으면 다시 묻지 않는다. 취소하면 동의를 적지 않아 손으로 위치를 쓸 때(내 위치 · 타고 가기)마다 다시 묻는다.
// 저절로 묻기(앱을 열 때 · 지도가 스스로 부를 때)는 한 번 취소한 기기에서는 하지 않는다 — 취소 기억은 동의와 다른 이름(DECLINED_KEY)이고 동의로 치지 않는다(웹과 같게 · 2026-12-18 사용자 피드백).
// 저장소는 map/devMode.ts · stopAlert.ts 와 같은 expo-secure-store(동기 읽기).
// 로그인 중이면 동의 · 철회를 서버에도 남긴다(어드민 회원 화면용 · 기록만 — 다시 물을지는 여전히 이 기기 기록으로 정한다).
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { recordLocationConsent, whenSignedIn } from '../account/session';
import { createWithdrawEdge } from './consentEdge';

const KEY = 'syung.location-consent';
const DECLINED_KEY = 'syung.location-declined';   // 취소한 때(ISO) — 웹과 같은 이름
// 동의받는 위치기반서비스 이용약관 판(웹 web/user/location_consent.mts 와 같은 이름 · 같은 값) — 약관을 고치면 올린다
export const LOCATION_TERMS_VERSION = '2027-01-08';

let agreed = readStored();
let refused = stored(DECLINED_KEY) !== null;
let pending: Promise<boolean> | null = null;
let settle: ((ok: boolean) => void) | null = null;
const listeners = new Set<() => void>();

function stored(key: string): string | null {
  try {
    return SecureStore.getItem(key) || null;
  } catch { return null; }
}
function readStored(): boolean {
  return stored(KEY) !== null;
}

// 로그인한 때 이 기기에 이미 있던 동의를 그 날짜 그대로 한 번 올린다(약관 판은 모르니 비운다 · 서버는 그 회원 기록이 없을 때만 적는다)
whenSignedIn(() => {
  const time = agreed ? Date.parse(stored(KEY) ?? '') : Number.NaN;   // 날짜를 못 읽으면 올리지 않는다(웹 deviceConsentRecord 와 같게)
  if (!Number.isNaN(time)) recordLocationConsent({ action: 'agree', at: new Date(time).toISOString(), migrated: true });
});

// 시트가 떠 있는지(LocationConsentHost 가 본다)
export const isConsentOpen = () => pending !== null;
export function subscribeConsent(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
// 동의를 철회한 때만(시트가 열리는 알림은 거른다)
export function whenWithdrawn(listener: () => void) {
  const withdrawn = createWithdrawEdge(agreed);
  return subscribeConsent(() => { if (withdrawn(agreed)) listener(); });
}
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

// 사람이 누르지 않았는데 묻는 자리(앱을 열 때 · 지도가 스스로 부를 때): 이미 떠 있는 시트가 있으면 그 답을 같이 기다리고, 취소한 적이 있으면 묻지 않는다
export const ensureLocationConsentQuietly = (): Promise<boolean> => (!agreed && !pending && refused ? Promise.resolve(false) : ensureLocationConsent());

export function answerConsent(ok: boolean) {
  if (!settle) return;
  const at = new Date().toISOString();
  refused = !ok;
  (ok ? SecureStore.deleteItemAsync(DECLINED_KEY) : SecureStore.setItemAsync(DECLINED_KEY, at)).catch(() => undefined);   // 못 적으면 다음 실행에 한 번 더 묻는다
  if (ok) {
    agreed = true;
    SecureStore.setItemAsync(KEY, at).catch(() => undefined);   // 못 적으면 다음에 한 번 더 묻을 뿐이다
    recordLocationConsent({ action: 'agree', at, termsVersion: LOCATION_TERMS_VERSION });
  }
  const done = settle;
  pending = null;
  settle = null;
  notify();
  done(ok);
}

// 설정의 「위치 동의」 스위치 끄기: 이 기기의 동의를 지운다. 위치 받기를 멈추는 일은 알림을 듣는 쪽(useMyLocation · webGeolocation)이 한다. 다음에 위치를 쓰면 다시 동의 시트가 뜬다.
export function withdrawConsent() {
  if (!agreed) return;
  agreed = false;
  SecureStore.deleteItemAsync(KEY).catch(() => undefined);   // 못 지우면 다음 실행에 동의한 채로 시작할 뿐이다
  recordLocationConsent({ action: 'withdraw', at: new Date().toISOString() });
  notify();
}

export const hasConsent = () => agreed;
export const useLocationConsent = () => useSyncExternalStore(subscribeConsent, hasConsent);
