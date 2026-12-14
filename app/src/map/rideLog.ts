// 개발자 타고 가기 기록의 앱 몫(2026-12-03 계획서 plans/task/20261203-syung-fe-앱-지도-모드에서도-개발자-타고-가기-기록-POST-api-me-ride.md "공통 스펙").
// 웹뷰는 운영 서버에 POST 를 못 하고(CORS 는 GET 만) 토큰은 다리에 싣지 않으니, 지도가 쌓은 묶음(rideLogSend)을 앱이 Bearer 로 POST /api/me/rides 하고
// HTTP 상태만 돌려준다(rideLogSent — 연결 실패는 0). 쌓기 · 다시 보내기 · 401/403 처리는 웹 기록기(web/user/dev_ride_log.mts)가 한다.
// 보낼 때 앱이 폰 상태(배터리 잔량 · 절전 · 발열 단계 — phoneState.ts)를 사건에 덧붙인다(2026-12-10 · 서버 #326 계약). 웹 기록기는 그대로 둔다.
// 같은 자리에 그 사건 때 켜 둔 지도 모드 mapMode(web/modes 의 id — 다리 ready.mode · modeChanged 그대로)도 싣는다(2026-12-14 · 서버 계약 추가만 — 모르는 값은 서버가 그 칸만 버린다).
import { call, isRecord } from '../account/api';
import type { SessionState } from '../account/session';
import { readPhoneState, type PhoneState } from './phoneState';

// 지도에 알릴 「개발자 회원인가」 — 모르면 null(보내지 않는다).
// 처음 켜 받는 중(loading) · 서버에 못 닿음(offline)에 false 를 보내면 웹 기록기가 기기에 쌓아 둔 기록을 지우니 알 때만 보낸다
export function rideLogDeveloperOf(session: SessionState): boolean | null {
  if (session.status === 'in') return session.me.developer;
  if (session.status === 'out') return false;
  return null;
}

// 폰 상태는 보내는 그때 한 번 읽으니 그 시각에 가까운 사건에만 싣는다 — 웹 기록기가 15초마다 보내므로 두 번 치(30초) 안.
// 지하 · 끊김으로 밀려 있던 옛 사건은 칸 없이 보낸다(그때 상태를 모르니까)
export const PHONE_STATE_MS = 30000;

// 사건마다 폰 상태 칸을 덧붙인 새 목록(원본은 그대로). 사건 시각 t(웹뷰 Date.now — 같은 폰 시계)가 now 에서 PHONE_STATE_MS 안인 것만 · 이미 있는 칸은 덮지 않는다
export function withPhoneState(events: unknown[], state: PhoneState, now: number): unknown[] {
  if (!Object.keys(state).length) return events;
  return events.map((event) => {
    if (!isRecord(event) || typeof event.t !== 'number' || Math.abs(now - event.t) > PHONE_STATE_MS) return event;
    return { ...state, ...event };
  });
}

// 지도 모드가 바뀐 시각 기록(앱 시계 — 웹뷰 Date.now 와 같은 폰 시계). 밀려 있던 옛 사건도 그때 모드를 찾게 보내는 그때가 아니라 바뀐 때를 적는다
const MAP_MODE_LOG_MAX = 20;   // 모드는 드물게 바뀐다 — 이보다 오래된 사건은 모름(칸 없음)
const mapModeLog: { at: number; mode: string }[] = [];

// 지도가 알려 준 지금 모드를 적는다(ready · modeChanged 때). 같은 모드가 다시 오면(바꾸기 실패 · 지도 다시 뜸) 적지 않는다
export function noteMapMode(mode: string, at: number = Date.now()): void {
  if (mapModeLog.at(-1)?.mode === mode) return;
  mapModeLog.push({ at, mode });
  if (mapModeLog.length > MAP_MODE_LOG_MAX) mapModeLog.shift();
}

// 시각 t 에 켜져 있던 모드 — 적은 것보다 앞이면 모름(undefined)
export function mapModeAt(t: number): string | undefined {
  for (let index = mapModeLog.length - 1; index >= 0; index -= 1) {
    const entry = mapModeLog[index];
    if (entry && entry.at <= t) return entry.mode;
  }
  return undefined;
}

// 사건마다 그때 지도 모드 mapMode 를 덧붙인 새 목록(원본은 그대로) · 모르면 · 이미 있으면 그대로
export function withMapMode(events: unknown[]): unknown[] {
  return events.map((event) => {
    if (!isRecord(event) || typeof event.t !== 'number' || 'mapMode' in event) return event;
    const mapMode = mapModeAt(event.t);
    return mapMode ? { ...event, mapMode } : event;
  });
}

// 묶음 하나를 보내고 그 HTTP 상태를 돌려준다(본문은 웹이 POST 에 싣는 것 그대로 { events } + 폰 상태 · 지도 모드 칸)
export async function sendRideLog(events: unknown[]): Promise<number> {
  try {
    const state = await readPhoneState();
    return (await call('POST', '/api/me/rides', { events: withMapMode(withPhoneState(events, state, Date.now())) })).status;
  } catch {
    return 0;   // 끊김 — 웹 기록기가 다음 차례에 다시 보낸다
  }
}
