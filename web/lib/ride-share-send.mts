// 위치 공유 보내는 쪽(웹 타고 가기 — 단추 · 공유 중 표시는 components/ride_share.tsx, 요청 · 상태는 ui/ride_share_send.mts)의 셈과 글.
// 계약 정본: server/routes/ride_share.py · server/services/ride_share.py(계획서 plans/feature/20261204-슝-위치-공유-링크-웹.md "공유 API")
//  POST /api/ride/share 본문 = PUT /api/ride/activity 와 같은 모양 {to, plan:{legs, arrives}, leg, step, trainNo, alightAt} + 출발 이름 from(서버가 좌표 칸은 버린다)
import { tr } from '../i18n/index.mts';
import type { RideLegState } from './ride-along.mts';

// 본문에 싣는 타고 가기(이어 가기 기록 RideProgress 의 칸 — ui/ride_along remember)
// fromName: 출발 이름(검색한 키워드 장소만 — journey-ui rideFrom · 없으면 null · 서버 계약 from, PUT 에 빠지면 null 로 지워진다)
// startedMs: 「이 길로 출발」 누른 때(타고 가기 하나를 가리킨다 — 같은 타고 가기일 때만 남은 공유를 이어 간다 · 없으면 늘 새 타고 가기로 본다)
export interface ShareRide { plan:{ arrives:string; legs:readonly unknown[] }; toName:string; fromName?:string | null; startedMs?:number }
// hold: 폰이 살아 있다 — 서버가 이 자리를 HOLD_FOR(3분) 동안 시각으로 옮기지 않는다(2026-12-08 사용자 「폰이 살아 있으면 폰 따르기」 · 서버 #300).
//  보내는 쪽 본문은 기본 true(살아 있으니 보낸다) · false 는 붙들기를 푸는 한 번(앱이 잠금 중 판정으로 holding(false) — ui/ride_share_send) · 옛 서버는 이 칸을 읽지 않는다
export interface ShareBody { to:string; from:string | null; plan:{ arrives:string; legs:readonly unknown[] }; leg:number; step:string; trainNo:string | null; alightAt:number | null; hold:boolean; arrived?:true }

// alightAt: 폰이 셈한 지금 구간 내릴 역 시각 · 마지막 걷기면 목적지 도착 시각(유닉스 초). 모르거나 붙들기를 풀 때 · 도착은 null — 칸은 늘 싣는다(칸이 없으면 서버가 옛 앱으로 보고 늦음을 안 따라간다 · 2026-12-17 계약)
// arrived: 폰이 실제로 도착했다(PUT 만 — 서버가 바로 「도착」으로 끝낸다 · 도착 시각 = 받은 때 · 2026-12-10 syung-be 25ccb5f). 아니면 칸을 싣지 않는다(옛 모양 그대로)
export function shareBody(ride:ShareRide, state:RideLegState, hold = true, arrived = false):ShareBody {
  return { to: ride.toName, from: ride.fromName ?? null, plan: { arrives: ride.plan.arrives, legs: ride.plan.legs }, leg: state.leg, step: state.step, trainNo: state.trainNo, alightAt: hold && !arrived ? state.alightAt ?? null : null, hold, ...(arrived ? { arrived: true as const } : {}) };
}
// 버스 구간에 정류장 이름(stations — 탄 정류장 → 내릴 정류장 · 양 끝 포함 · 한국어 그대로)을 싣는다(2026-12-13 syung-be 계약 — 받는 화면이 정류장을 그린다).
//  서버가 받는 모양(2~300개 · 하나하나 빈 글 아님 · 100자 이하 — 틀리면 요청 전체가 400)에 맞을 때만 싣고, 모르거나 안 맞으면 칸 없이(옛 모양 그대로).
//  버스 구간은 이미 든 stations 도 같은 검사를 거친다 — 맞으면 그대로, 아니면(빈 배열 등) stopsOf 결과로, 그것도 아니면 칸을 뺀다(2026-12-13 리뷰 — 빈 배열이 실려 400).
//  지하철 · 걷기는 그대로. 바꿀 것이 없으면 받은 배열을 그대로 돌려준다(같은 배열 = 같은 길 — ui/ride_share_send 가 길이 바뀌었나를 배열로 본다)
export const SHARE_BUS_STOPS_MAX = 300, SHARE_BUS_STOP_NAME_MAX = 100;
export function shareBusStops(names:readonly string[] | null):string[] | null {
  if (!names || names.length < 2 || names.length > SHARE_BUS_STOPS_MAX) return null;
  const trimmed = names.map(name => typeof name === 'string' ? name.trim() : '');
  return trimmed.every(name => name && name.length <= SHARE_BUS_STOP_NAME_MAX) ? trimmed : null;
}
export function withBusStops(legs:readonly unknown[], stopsOf:(leg:unknown) => readonly string[] | null):readonly unknown[] {
  let changed = false;
  const next = legs.map(leg => {
    if (!leg || typeof leg !== 'object') return leg;
    const row = leg as Record<string, unknown>;
    if (row['type'] !== 'bus') return leg;
    const had = row['stations'], kept = Array.isArray(had) ? shareBusStops(had as string[]) : null;
    if (kept && kept.every((name, index) => name === (had as unknown[])[index])) return leg;
    const stations = kept ?? shareBusStops(stopsOf(leg));
    if (stations) { changed = true; return { ...row, stations }; }
    if (!('stations' in row)) return leg;
    changed = true;
    const { stations: _dropped, ...rest } = row;
    return rest;
  });
  return changed ? next : legs;
}
// 공유 중이면 자리가 안 바뀌어도 이만큼마다 같은 자리를 다시 PUT(hold) — 서버 HOLD_FOR 180초 안에 두 번 놓쳐도 붙든다.
//  화면이 숨어 JS 가 멈추면 이 알림도 멈추고, 3분 뒤 서버는 지금처럼 시각 · 실시간으로 넘긴다
export const SHARE_HOLD_EVERY_MS = 60_000;
// 같은 자리면 다시 보내지 않는다(구간 차례 · 단계 · 붙든 열차 · 내릴 역 시각의 분) — 길이 바뀌었는지(다시 찾기 · 다른 열차)는 legs 배열이 바뀌었는지로 따로 본다
export const shareSpotKey = (state:RideLegState):string => `${state.leg}|${state.step}|${state.trainNo ?? ''}|${state.alightAt == null ? '' : Math.floor(state.alightAt / 60)}`;

// 만든 링크를 기기에 들고 있는다(서버는 번호를 다시 주지 않는다 — 계약 GET /api/ride/share). 끝난 것 · 모양이 다르면 없음
//  startedMs: 그 공유를 만든 타고 가기(ShareRide startedMs — 모르면 null · 이 칸이 없는 옛 기록도 null)
export const SHARE_SAVE_KEY = 'subway-ride-share';
// 로그인 안내 표에서 [로그인]을 누른 때(ms) — 로그인하고 돌아온 뒤 묻는 표를 다시 열지 정한다(ui/ride_share_send back · 웹 · 앱 · 10분 안만)
export const SHARE_LOGIN_KEY = 'subway-ride-share-login';
export interface ShareMade { url:string; expiresAt:number }
export interface ShareSaved extends ShareMade { startedMs:number | null }
export function readShareSaved(raw:string | null, nowS:number):ShareSaved | null {
  if (!raw) return null;
  let row:unknown;
  try { row = JSON.parse(raw); } catch { return null; }
  if (!row || typeof row !== 'object') return null;
  const { url, expiresAt, startedMs } = row as Record<string, unknown>;
  if (typeof url !== 'string' || !/^https:\/\/[^\s]+\/(?:share|s)\/[A-Za-z0-9_-]{22}$/.test(url)) return null;
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= nowS) return null;
  return { url, expiresAt, startedMs: typeof startedMs === 'number' && Number.isFinite(startedMs) ? startedMs : null };
}
// 기기에 든 공유가 지금 타고 가기의 것인가(새로고침 · 탭 다시 열기) — 서버 공유와 만료가 같고 시작 시각이 같을 때만.
//  아니면(다른 타고 가기 · 기록 없음 · 시작 시각 모름) 남은 공유는 이어 가지 않는다(묻지 않고 새 길이 공유되지 않게)
export function sameRideShare(saved:ShareSaved | null, serverExpiresAt:number, ride:ShareRide):saved is ShareSaved {
  return !!saved && saved.expiresAt === serverExpiresAt && saved.startedMs !== null && saved.startedMs === ride.startedMs;
}

// 서버 답 모양 확인(바깥 입력)
export function readShareMade(body:unknown):ShareMade | null {
  if (!body || typeof body !== 'object') return null;
  const { url, expiresAt } = body as Record<string, unknown>;
  return typeof url === 'string' && url && typeof expiresAt === 'number' && Number.isFinite(expiresAt) ? { url, expiresAt } : null;
}
// GET /api/ride/share — enabled false 면 단추를 숨긴다 · share 는 지금 공유(로그인 안 했으면 null)
//  (서버가 주는 kakaoKey 는 읽지 않는다 — 2026-12-09 공유 창 C 안에서 카카오톡 단추를 뺐다)
export interface ShareMine { enabled:boolean; expiresAt:number | null }
export function readShareMine(body:unknown):ShareMine | null {
  if (!body || typeof body !== 'object') return null;
  const row = body as Record<string, unknown>;
  if (typeof row['enabled'] !== 'boolean') return null;
  const share = row['share'], at = share && typeof share === 'object' ? (share as Record<string, unknown>)['expiresAt'] : null;
  return { enabled: row['enabled'], expiresAt: typeof at === 'number' && Number.isFinite(at) ? at : null };
}

// ---- 글
// 공유할 때마다 묻는 창(계획서 위험 「누구나 링크로 봄」 확인 창 · D1 좌표 없음 · D3 도착 · 끄기 · 3시간)
export const SHARE_ASK = {
  title: tr('지금 가는 길을 공유할까요?'),
  points: [
    tr('링크를 받은 사람은 누구나 로그인 없이 볼 수 있어요'),
    tr('내 닉네임 · 탄 노선과 열차 · 가는 길 전체(타고 내리는 역)와 지금 역 · 도착 예정 시각이 보여요. 정확한 내 위치(GPS)는 보내지 않아요'),
    tr('도착하거나 끄면 바로 끝나고, 늦어도 3시간 뒤엔 끝나요'),
  ],
  no: tr('취소'), yes: tr('공유 시작'),
} as const;
export const SHARE_LABEL = tr('위치 공유'), SHARE_ON_LABEL = tr('공유 중');
// 복사도 못 했을 때 안내 — 이 글일 때만 공유 중 표가 링크 글을 보여 준다(components/ride_share.tsx)
export const SHARE_COPY_BY_HAND = tr('아래 링크를 길게 눌러 복사해 주세요');
// 로그인 안 하고 「공유 시작」을 누름(서버 401 login — 2026-12-09 사용자 「추천대로」 로그인 필수 유지): 묻는 표 자리에 안내 + [취소] [로그인]
export const SHARE_LOGIN = { text: tr('로그인하면 공유할 수 있어요'), go: tr('로그인'), no: tr('취소') } as const;
// 공유 중 표(표 끊고 공유 → 휴대폰 공유 창을 닫은 뒤 남는 승차표 · 2026-12-09 사용자 C 안 — 앱 RideCard 도 이 글을 쓴다)
export const SHARE_ON_TICKET = { title: tr('지금 내 길 공유 중'), again: tr('다시 보내기'), off: tr('공유 끄기') } as const;
// 승차표 모양 창(2026-12-05 사용자 자리 확정 — 계획서 「보내는 쪽 자리」 C 창): 머리 띠 · 켜는 단추 글
export const SHARE_TICKET = { kind: tr('슝 · 같이 보기 표'), yes: tr('표 끊고 공유'), making: tr('표 만드는 중…') } as const;

// 승차표의 「출발 → 도착」: 출발 = 검색한 장소 이름(fromName) → 없으면 첫 지하철 · 버스 구간의 탄 곳(plan.legs from) → 「출발」
//  도착 = 길찾기 도착 이름(toName) · 비었으면 「도착」. legs 는 바깥 기록(이어 가기 저장)이라 모양을 확인하며 읽는다
export interface ShareRoute { from:string; to:string }
export function shareRoute(ride:ShareRide):ShareRoute {
  const first = ride.plan.legs.find((leg):leg is { from:unknown } => {
    const type = leg && typeof leg === 'object' ? (leg as { type?:unknown }).type : null;
    return type === 'ride' || type === 'bus';
  });
  const boarded = typeof first?.from === 'string' && first.from ? first.from : null;
  return { from: ride.fromName || boarded || tr('출발'), to: ride.toName || tr('도착') };
}
// 휴대폰 공유 창에 싣는 글(카톡 · 문자 — 링크 미리보기는 share.html og 가 따로 만든다 · 글을 바꾸면 share.html og 도 같이)
//  2026-12-08 사용자 선택 「3안 도착 안내판」(문구 · 그림 SHARE_IMAGE 같이)
export const SHARE_TEXT = { title: tr('[슝] 지금 이동 중 · 실시간 위치'), text: tr('도착할 때까지 내 열차 위치를 보여 드려요') } as const;

// 받는 화면 미리보기 그림(share.html og:image — 2026-12-09 공유 창 C 안에서 카카오톡 카드는 웹 · 앱 다 뺐고 미리보기 그림으로만 남는다)
//  그림은 이 레포 web/share-og.gif(1200×630 · 3안 도착 안내판 — 글자가 쓸려 나갔다 로고 쪽에서 휙 날아와 박히는 움직이는 그림 · 무한 반복). 2026-12-08 사용자 선택 「원래 B」
//  share-og.png 는 지우지 않는다 — 이미 보낸 카드 · 미리보기가 그 주소를 가리킨다. 그림을 바꿀 땐 새 이름으로(카톡 · 문자 미리보기 캐시 · ?v= 금지)
export const SHARE_IMAGE = 'https://map.syung.novum-lab.com/share-og.gif';
// 그림 크기(web/share-og.gif 실제 크기 · share.html og:image:width · height 와 같게 — 그림을 바꾸면 셋 다)
//  카카오 미리보기는 크기를 안 주면 가운데만 거의 정사각으로 잘라 보여 준다(2026-12-08 실기기) — 비율 범위 가로:세로 2:1 ~ 3:4(1200×630 ≈ 1.9:1 은 안)
export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;

// 「18:42」(24시간)
export function shareUntil(expiresAt:number):string {
  const at = new Date(expiresAt * 1000), pad = (value:number) => String(value).padStart(2, '0');
  return tr('{time}까지 · 도착하거나 끄면 바로 끝나요', { time: `${pad(at.getHours())}:${pad(at.getMinutes())}` });
}

// 서버 오류 코드 → 안내(계약 오류 표). login 은 글 대신 로그인 팝업을 연다(부르는 쪽)
export function shareErrorText(status:number, code:string | null):string {
  if (status === 0) return tr('연결을 확인하고 다시 해 주세요.');
  if (code === 'limit' || status === 429) return tr('공유를 너무 자주 만들었어요. 잠시 뒤 다시 해 주세요.');
  if (code === 'not_found' || status === 404) return tr('지금은 위치 공유를 쓸 수 없어요.');
  if (code === 'bad_request' || code === 'too_large') return tr('이 길은 공유할 수 없어요.');
  return tr('공유하지 못했어요. 잠시 뒤 다시 해 주세요.');
}
