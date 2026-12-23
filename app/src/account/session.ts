// 로그인 상태 한 곳(모듈 저장소 — 뿌리 레이아웃을 건드리지 않고 어느 화면에서나 useSession()). 토큰 자체는 token.ts(안전한 저장소)에만 두고 여기엔 싣지 않는다.
// 401 이면 api.ts 가 알려 온다 → 토큰 지우고 로그아웃 상태 + '로그인이 끝났어요' 안내.
import { useSyncExternalStore } from 'react';
import { call, meOf, whenExpired, type Me } from './api';
import { dropReturnNotice, startLogin, type LoginResult, type LoginWay } from './login';
import { t } from '../i18n/t';
import { showToast } from './toast';
import { clearLogouts, markLogout, unsentLogouts } from './logoutUnsent';
import { clearToken, readToken, saveToken } from './token';

// offline: 토큰은 있는데 서버에 닿지 못해 내 정보를 못 받음(토큰은 지우지 않는다 — 다시 시도)
export type SessionState = { status: 'loading' } | { status: 'offline' } | { status: 'out' } | { status: 'in'; me: Me };

let state: SessionState = { status: 'loading' };
const listeners = new Set<() => void>();
// 로그인이 끝났을 때 부를 곳 — 지도 화면이 길찾기 · 타고 가기를 비운다(2026-12-03 사용자 「로그아웃하면 전부 초기화」). 돌려준 함수로 뗀다
const signedOutListeners = new Set<() => void>();
export function whenSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener);
  return () => { signedOutListeners.delete(listener); };
}
// 로그아웃을 서버에 알리지 못했을 때(연결 없음 · 서버 오류 · 답이 오기 전에 앱이 꺼짐) 부를 곳 — 서버에 세션과 기기 등록이 남아 있다(출발 전 알림이 기기 쪽에서 끊는다)
const logoutUnsentListeners = new Set<() => Promise<void>>();
export function whenLogoutUnsent(listener: () => Promise<void>): () => void {
  logoutUnsentListeners.add(listener);
  return () => { logoutUnsentListeners.delete(listener); };
}
// 다 끊은 뒤에만 표시를 지운다(실패하면 다음에 켤 때 다시)
async function settleUnsentLogouts(): Promise<void> {
  const marks = await unsentLogouts();
  if (!marks.length) return;
  try {
    await Promise.all([...logoutUnsentListeners].map(listener => listener()));
    await clearLogouts(marks);
  } catch { /* 표시가 남는다 */ }
}
function set(next: SessionState) {
  if (next.status === 'in') dropReturnNotice();
  // 로그인이 끝났다(로그아웃 · 만료 401 · 탈퇴 — 토큰이 있던 in · offline 에서 out 으로). 처음 켤 때 loading → out(비회원)은 아니다
  const ended = next.status === 'out' && (state.status === 'in' || state.status === 'offline');
  state = next;
  listeners.forEach(listener => listener());
  if (ended) signedOutListeners.forEach(listener => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const useSession = () => useSyncExternalStore(subscribe, () => state);
export const sessionNow = () => state;

whenExpired(() => {
  if (state.status !== 'in') return;
  void clearToken();
  set({ status: 'out' });
  showToast(t('login.ended'), true);
});

// 처음 한 번: 저장한 토큰으로 내 정보를 받는다. 연결이 안 되면 토큰은 그대로 두고(401 일 때만 지운다) 다음에 다시
let booting: Promise<void> | null = null;
export function bootSession(): Promise<void> {
  booting ??= (async () => {
    await settleUnsentLogouts();   // 내 정보를 받으면 기기를 다시 등록하니 끊기가 먼저다
    if (!(await readToken())) { set({ status: 'out' }); return; }
    await refreshMe();
  })().finally(() => { booting = null; });
  return booting;
}

export async function refreshMe(): Promise<void> {
  const before = state.status;
  try {
    const token = await readToken();
    const reply = await call('GET', '/api/me', undefined, token ? { token } : {});
    if ((await readToken()) !== token) return;   // 그사이 로그아웃 · 다시 로그인 — 옛 답으로 지금 세션을 바꾸지 않는다
    const me = reply.ok ? meOf(reply.body) : null;
    if (me) {
      set({ status: 'in', me });
      if (before !== 'in') signedIn();   // 웹처럼 연 날 세기(앱은 켤 때 · 로그인할 때 한 번)
      return;
    }
    if (reply.status === 401) { await clearToken(); set({ status: 'out' }); return; }
  } catch { /* 연결 끊김 — 아래 */ }
  if (state.status !== 'in') set({ status: 'offline' });
}

// 사용 횟수(내 통계 — 웹 countUse 와 같은 종류 open · route · ticket). 못 보내도 화면에는 아무 일 없다
export function countUse(kind: 'open' | 'route' | 'ticket') {
  if (state.status !== 'in') return;
  call('POST', '/api/me/usage', { kind }).catch(() => undefined);
}

// 위치 동의 · 철회 기록(서버 server/services/location_consent.py — 로그인 회원만 남긴다 · 익명은 기기에만). countUse 처럼 로그인 중일 때만 조용히 보내고, 못 보내도 동의 흐름은 그대로다
// at: 기기에서 동의 · 철회한 때(ISO · 시간대 포함). migrated: 기기에 있던 동의를 로그인 때 올린 것(서버는 그 회원 기록이 없을 때만 적는다)
export interface LocationConsentRecord { action: 'agree' | 'withdraw'; at: string; termsVersion?: string; migrated?: true }
export function recordLocationConsent(record: LocationConsentRecord) {
  if (state.status !== 'in') return;
  call('POST', '/api/me/location-consent', { ...record, source: 'app' }).catch(() => undefined);
}

// 로그인한 때(앱을 켜 저장한 토큰으로 들어온 때 · 새로 로그인한 때) 한 번씩 부를 곳 — 위치 동의가 기기 동의를 올리려 건다(locationConsent.ts)
const signedInListeners = new Set<() => void>();
export function whenSignedIn(listener: () => void) { signedInListeners.add(listener); }
function signedIn() {
  countUse('open');
  signedInListeners.forEach(listener => listener());
}

export const setMe = (me: Me) => set({ status: 'in', me });

// 로그인 결과 반영(브라우저 결과 · /login 화면 둘 다 여기로). 돌려주는 글은 로그인 화면에 띄울 안내(성공 · 닫음은 null — 웹도 성공 때 안내 없이 닫는다)
// 취소(denied)는 웹처럼 안내만 · 오류 모양 아님
// 같은 바꾸기 결과가 두 길로 와도(둘 다 같은 결과 객체를 받는다 — login.ts exchanging) 토큰 저장은 한 번만
const applied = new WeakSet<LoginResult>();
export async function applyLogin(result: LoginResult): Promise<{ text: string; error: boolean } | null> {
  if (applied.has(result)) return null;
  applied.add(result);
  if (result.kind === 'ok') {
    await saveToken(result.token);
    set({ status: 'in', me: result.me });
    signedIn();
    return null;
  }
  if (result.kind === 'denied') return { text: t('login.cancelled'), error: false };
  if (result.kind === 'error') return { text: result.message, error: true };
  return null;
}

export async function signIn(way: LoginWay) {
  return applyLogin(await startLogin(way));
}

// 로그아웃: 이 기기 토큰을 먼저 지우고 서버 세션을 지운다(실패해도 그대로)
// 응답을 기다리는 사이 다른 계정으로 로그인할 수 있으니 응답 뒤에는 토큰 · 상태 · 안내를 건드리지 않는다
// 토큰을 먼저 지웠으니 그 요청의 401 은 api.ts 가 옛 토큰으로 보고 '로그인이 끝났어요'를 띄우지 않는다
export async function signOut(): Promise<void> {
  const token = await readToken();
  set({ status: 'out' });
  const marking = token ? markLogout() : null;   // 요청보다 먼저 적는다 — 답이 오기 전에 앱이 꺼질 수 있다
  await clearToken();
  showToast(t('login.loggedOut'));
  if (token && marking) {
    const mark = await marking;
    // 출발 전 알림을 받던 기기도 여기서 해제된다 — 서버가 세션과 함께 지운다(store/members.py push_devices)
    const reply = await call('POST', '/api/auth/logout', undefined, { token }).catch(() => null);
    // 연결이 안 돼도 이 기기에선 이미 지웠다. 401 은 서버에 그 세션이 없다는 뜻
    if (reply?.ok || reply?.status === 401) await clearLogouts([mark]);
    else if ((await unsentLogouts()).includes(mark)) await settleUnsentLogouts();   // 표시가 없으면 그사이 새 로그인이 이 기기를 등록해 서버의 옛 등록이 지워졌다
  }
}

// 탈퇴 뒤처럼 서버 세션이 이미 없을 때
export async function dropSession(message: string): Promise<void> {
  await clearToken();
  set({ status: 'out' });
  showToast(message);
}
