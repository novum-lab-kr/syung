// 개발자 타고 가기 기록의 앱 몫(2026-12-03 계획서 plans/task/20261203-syung-fe-앱-지도-모드에서도-개발자-타고-가기-기록-POST-api-me-ride.md "공통 스펙").
// 웹뷰는 운영 서버에 POST 를 못 하고(CORS 는 GET 만) 토큰은 다리에 싣지 않으니, 지도가 쌓은 묶음(rideLogSend)을 앱이 Bearer 로 POST /api/me/rides 하고
// HTTP 상태만 돌려준다(rideLogSent — 연결 실패는 0). 쌓기 · 다시 보내기 · 401/403 처리는 웹 기록기(web/user/dev_ride_log.mts)가 한다.
// 보낼 때 앱이 폰 상태(배터리 잔량 · 절전 · 발열 단계 — phoneState.ts)를 사건에 덧붙인다(2026-12-10 · 서버 #326 계약). 웹 기록기는 그대로 둔다.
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

// 묶음 하나를 보내고 그 HTTP 상태를 돌려준다(본문은 웹이 POST 에 싣는 것 그대로 { events } + 폰 상태 칸)
export async function sendRideLog(events: unknown[]): Promise<number> {
  try {
    const state = await readPhoneState();
    return (await call('POST', '/api/me/rides', { events: withPhoneState(events, state, Date.now()) })).status;
  } catch {
    return 0;   // 끊김 — 웹 기록기가 다음 차례에 다시 보낸다
  }
}
