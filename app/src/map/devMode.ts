// 개발자 모드(가짜 GPS로 타고 가기 · 잠금 화면 · 내리기 전 알림 시험): 개발자 회원(me.developer)에게만 보이고, 켠 값은 기기에 적는다.
// 실제로 켜지는 것은 「개발자 회원 + 켬」 둘 다일 때뿐(useDevMode). 로그인이 끝나면(로그아웃 · 만료 · 탈퇴) 적어 둔 값도 지운다 — 다음 개발자 계정이 켜진 채로 시작하지 않게(2026-12-03 사용자 결정).
// 저장소는 theme/useTheme.ts · map/stopAlert.ts 와 같은 expo-secure-store(동기 읽기).
import { useEffect, useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { bootSession, useSession, whenSignedOut } from '../account/session';

const KEY = 'syung.dev-mode';

function readStored(): boolean {
  try {
    return SecureStore.getItem(KEY) === 'on';
  } catch { return false; }
}

let on = readStored();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function setDevMode(next: boolean) {
  if (next === on) return;
  on = next;
  SecureStore.setItemAsync(KEY, next ? 'on' : 'off').catch(() => undefined);   // 못 적으면 다음에 켤 때 꺼진 채로 시작할 뿐이다
  listeners.forEach((listener) => listener());
}

whenSignedOut(() => {
  SecureStore.deleteItemAsync(KEY).catch(() => undefined);   // 못 지우면 다음 개발자 로그인 때 켜진 채로 시작할 뿐이다
  if (!on) return;
  on = false;
  listeners.forEach((listener) => listener());
});

// allowed: 개발자 회원인가(메뉴를 보일지) · on: 지금 켜졌는가(가짜 GPS 를 쓸지)
export function useDevMode(): { allowed: boolean; on: boolean } {
  const stored = useSyncExternalStore(subscribe, () => on);
  const session = useSession();
  const allowed = session.status === 'in' && session.me.developer;
  // 세션은 메뉴를 열 때 받는다(Menu) — 켜 둔 사람은 켜자마자 받아야 가짜 GPS 로 다시 뜬다(지도는 그 전에 진짜 위치로 한 번 뜬다)
  const loading = session.status === 'loading';
  useEffect(() => { if (stored && loading) void bootSession(); }, [stored, loading]);
  return { allowed, on: allowed && stored };
}
