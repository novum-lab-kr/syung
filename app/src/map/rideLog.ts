// 개발자 타고 가기 기록의 앱 몫(2026-12-03 계획서 plans/task/20261203-syung-fe-앱-지도-모드에서도-개발자-타고-가기-기록-POST-api-me-ride.md "공통 스펙").
// 웹뷰는 운영 서버에 POST 를 못 하고(CORS 는 GET 만) 토큰은 다리에 싣지 않으니, 지도가 쌓은 묶음(rideLogSend)을 앱이 Bearer 로 POST /api/me/rides 하고
// HTTP 상태만 돌려준다(rideLogSent — 연결 실패는 0). 쌓기 · 다시 보내기 · 401/403 처리는 웹 기록기(web/user/dev_ride_log.mts)가 한다.
import { call } from '../account/api';
import type { SessionState } from '../account/session';

// 지도에 알릴 「개발자 회원인가」 — 모르면 null(보내지 않는다).
// 처음 켜 받는 중(loading) · 서버에 못 닿음(offline)에 false 를 보내면 웹 기록기가 기기에 쌓아 둔 기록을 지우니 알 때만 보낸다
export function rideLogDeveloperOf(session: SessionState): boolean | null {
  if (session.status === 'in') return session.me.developer;
  if (session.status === 'out') return false;
  return null;
}

// 묶음 하나를 보내고 그 HTTP 상태를 돌려준다(본문은 웹이 POST 에 싣는 것 그대로 { events })
export async function sendRideLog(events: unknown[]): Promise<number> {
  try {
    return (await call('POST', '/api/me/rides', { events })).status;
  } catch {
    return 0;   // 끊김 — 웹 기록기가 다음 차례에 다시 보낸다
  }
}
