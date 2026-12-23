// 출발 전(출근길) 알림 — 기기 쪽 일: 알림 허용 · 기기 등록과 해제 · 누른 알림의 승차권. 언제 · 어떤 글로 보낼지는 서버가 정한다(services/commute_alert.py).
// 차례: 허용 → 승차권 저장 → 기기 등록. 저장이나 등록이 실패하면 알림을 되돌린다(켜진 것처럼 보이지 않게).
// 켜진 알림이 하나도 안 남으면 서버가 그 회원의 토큰을 모두 지운다 — 그래서 앱을 켤 때 · 로그인할 때 켜진 알림이 있으면 다시 등록한다.
// 토큰 값은 어디에도 찍지 않는다. 네이티브(modules/stop-alarm CommuteAlert)가 없는 옛 빌드에서는 알림 칸을 보이지 않는다.
import { requireOptionalNativeModule, type EventSubscription } from 'expo';
import { Linking, Platform } from 'react-native';
import { LANG, t } from '../i18n/t';
import { alertPermitted, askAlertPermission, pushToken as androidPushToken } from '../map/stopAlarm';
import type { Ticket } from './api';
import { call } from './api';
import type { TicketAlert } from './alert/time';
import { clearLogouts, unsentLogouts } from './logoutUnsent';
import { sessionNow, whenLogoutUnsent, whenSignedIn, whenSignedOut } from './session';
import { loadTickets, saveTicketAlert, showTicket, ticketsNow } from './tickets';
import { readToken } from './token';

export type AlertPermission = 'granted' | 'denied' | 'undetermined';
interface CommuteAlertModule {
  addListener(event: 'opened', listener: () => void): EventSubscription;
  takeOpened(): Promise<number | null>;
  // iOS 만(Android 는 내리기 전 알림의 것을 같이 쓴다)
  permission?(): Promise<AlertPermission>;
  requestPermission?(): Promise<boolean>;
  pushToken?(): Promise<string | null>;
  // 로그인이 끝남: 떠 있는 출근길 알림을 지운다. Android 는 이 뒤에 오는 알림도 버린다(accept 까지)
  signedOut(): Promise<void>;
  // iOS 만: 이 기기의 푸시 등록을 끊는다(알림을 시스템이 그려 앱이 버릴 수 없다)
  unregister?(): Promise<void>;
  // Android 만: 이 기기가 등록됐다 — 오는 알림을 띄운다
  accept?(): Promise<void>;
  // Android 만: 알림 채널 이름(앱 언어)
  setChannelName?(name: string): void;
}
const native = requireOptionalNativeModule<CommuteAlertModule>('CommuteAlert');
native?.setChannelName?.(t('alert.title'));

export const commuteAlertHere = !!native;
export const openAlertSettings = () => { Linking.openSettings().catch(() => undefined); };

// Android 는 「아직 안 물음」과 「막음」을 가르지 못한다 — 물어봐서 거절이 돌아온 뒤에만 막음으로 본다
let androidRefused = false;
export async function alertPermission(): Promise<AlertPermission> {
  if (Platform.OS === 'ios') return (await native?.permission?.().catch(() => null)) ?? 'undetermined';
  if (alertPermitted()) return 'granted';
  return androidRefused ? 'denied' : 'undetermined';
}
export async function askPermission(): Promise<boolean> {
  if (Platform.OS === 'ios') return (await native?.requestPermission?.().catch(() => false)) ?? false;
  const granted = await askAlertPermission();
  androidRefused = !granted;
  return granted;
}

// 이 기기를 서버에 등록 → 됐나. 토큰을 못 받는 기기(시뮬레이터 일부 · Firebase 없는 빌드 · 연결 없음)는 false
export async function registerDevice(): Promise<boolean> {
  const session = await readToken();
  if (!session) return false;
  try {
    const unsent = await unsentLogouts();   // 지금까지의 것만 — 등록하는 사이 새로 생긴 로그아웃 표시는 남긴다
    const token = Platform.OS === 'ios' ? await native?.pushToken?.() : await androidPushToken();
    // 토큰을 기다리는 사이 로그아웃 · 다른 계정 로그인 — 옛 로그인으로 등록하지 않는다
    if (!token || (await readToken()) !== session) return false;
    const reply = await call('PUT', '/api/me/push-device', { platform: Platform.OS, token, lang: LANG }, { token: session });
    if (!reply.ok || (await readToken()) !== session || sessionNow().status === 'out') return false;
    await clearLogouts(unsent);   // 서버가 이 기기의 옛 등록을 지웠다 — 다음에 켤 때 끊으면 새 로그인의 알림이 끊긴다
    await native?.accept?.();
    return true;
  } catch { return false; }
}

// message null = 401(세션 쪽이 이미 안내)
export type AlertResult = { ok: true } | { ok: false; message: string | null };

// 저장한 승차권의 알림 켜기 · 끄기 · 시각 바꾸기(허용은 화면이 먼저 받는다)
export async function changeAlert(ticket: Ticket, next: TicketAlert | null): Promise<AlertResult> {
  const saved = await saveTicketAlert(ticket.id, next);
  if (!saved.ok) return { ok: false, message: saved.message === null ? null : t('alert.saveFailed') };
  if (!next) return { ok: true };
  return finishAlert(saved.ticket, ticket.alert);
}
// 알림을 켜서 저장한 승차권 → 기기 등록. 실패하면 앞 값으로 되돌리고, 되돌리기도 실패하면 화면만이라도 꺼짐으로
export async function finishAlert(ticket: Ticket, before: TicketAlert | null): Promise<AlertResult> {
  if (await registerDevice()) return { ok: true };
  const undone = await saveTicketAlert(ticket.id, before);
  if (!undone.ok && undone.message === null) return { ok: false, message: null };
  if (!undone.ok) showTicket({ ...ticket, alert: null });
  return { ok: false, message: t('alert.registerFailed') };
}

async function registerIfOn(): Promise<void> {
  await loadTickets();
  if (!ticketsNow().some(ticket => ticket.alert)) return;
  if ((await alertPermission()) === 'granted') await registerDevice();
}

if (native) {
  whenSignedIn(() => { void registerIfOn(); });
  whenSignedOut(() => { native.signedOut().catch(() => undefined); });
  // 서버에 등록이 남았다 — iOS 는 기기에서 끊는다. 서버까지 닿은 로그아웃에서는 끊지 않는다(타고 가기 잠금 화면 푸시에 영향이 있는지 확인 못 함)
  whenLogoutUnsent(async () => {
    await native.unregister?.();
    if (sessionNow().status === 'in') void registerIfOn();   // 그사이 다시 로그인했으면 새 로그인으로 등록
  });
}

// 누른 알림의 승차권 번호 — 앱이 닫혀 있다 눌러 켜졌으면 듣기 시작할 때 바로 온다. 돌려준 함수로 뗀다
export function whenAlertOpened(listener: (ticketId: number) => void): () => void {
  if (!native) return () => undefined;
  const take = () => { native.takeOpened().then(ticketId => { if (ticketId) listener(ticketId); }).catch(() => undefined); };
  const subscription = native.addListener('opened', take);
  take();
  return () => subscription.remove();
}
