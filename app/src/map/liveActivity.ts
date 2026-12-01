// 타고 가기 Live Activity(iOS 잠금 화면 · 다이내믹 아일랜드 — 계획서 D1 B · D2 A · D3 · D4 A).
// 웹 지도가 보내는 타고 가기 카드(rideCard)를 따라간다: 처음 오면 시작 · 글이 바뀌면 갱신(앱이 앞에 있을 때만 온다) · 도착이면 「슝 도착!」으로 끝 · null 이면 치움.
// 앱이 뒤에 있는 동안은 서버가 APNs 로 단계 · 이번 역 · 다음 역을 바꾼다 — 시작 때 푸시 토큰을 서버에 맡긴다(PUT /api/ride/activity),
// 앱이 스스로 끝내면 서버 장부에서 지운다(DELETE). 계약: syung-be server/routes/ride_activity.py · services/ride_activity.py.
// 네이티브 모듈은 iOS 에만 있다(modules/live-activity) — 없으면 아무것도 안 한다.
import { requireOptionalNativeModule } from 'expo';
import type { RideCardView } from '../../../web/lib/ride-along.mts';
import { SERVER_ORIGIN } from '../config';
import type { RideLeg, RoutePlan } from './bridge';
import { stopAlertOn, subscribeStopAlert } from './stopAlert';

interface PushToken { activityId: string; token: string }
interface LiveActivityModule {
  isEnabled(): boolean;
  // state: ContentState JSON 글 → 새 활동 id(못 띄우면 null) · 끝낸 옛 활동 id
  start(destination: string, state: string): Promise<{ id: string | null; ended: string[] }>;
  update(title: string): Promise<void>;
  // state: 마지막 모양(null 이면 그대로) · dismissAfter: 잠금 화면에 남길 초(0 = 바로) → 끝낸 활동 id
  end(state: string | null, dismissAfter: number): Promise<string[]>;
  addListener(event: 'onPushToken', listener: (event: PushToken) => void): { remove(): void };
}

// 위젯 ContentState · 서버 content-state 와 같은 키(모든 키를 늘 넣고 없으면 null)
interface RideState {
  title: string;
  step: 'walk' | 'wait' | 'ride' | 'done';
  leg: number;
  line: string | null;
  now: string | null;
  next: string | null;
  arrivalAt: number;
  live: boolean;
}

const native = requireOptionalNativeModule<LiveActivityModule>('LiveActivity');

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const SEOUL_OFFSET_MS = 9 * 60 * MINUTE_MS;   // 서울은 UTC+9 · 일광 절약 없음
// 도착 뒤 잠금 화면에 「슝 도착!」을 남기는 시간 — 서버 DISMISS_AFTER(5분)와 같다
const DISMISS_AFTER_S = 5 * 60;
// 서버가 plan.legs 에서 읽는 칸(services/ride_activity.py parse_legs) — 그림 자리(path 등)는 보내지 않는다(본문 256 KB 상한)
const LEG_KEYS = ['type', 'seconds', 'label', 'departs', 'arrives', 'wait', 'from', 'to', 'stations', 'line', 'trainNo', 'route', 'toward'] as const;

// "HH:MM"(서울 시각)을 지금에서 가장 가까운 그 시각으로(자정을 넘는 길 · 늦어진 도착도 ±12시간 안에서 맞춘다)
export function arrivalTime(clock: string, now: number): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  const seoulDay = Math.floor((now + SEOUL_OFFSET_MS) / DAY_MS) * DAY_MS;
  let at = seoulDay + minutes * MINUTE_MS - SEOUL_OFFSET_MS;
  if (at < now - DAY_MS / 2) at += DAY_MS;
  else if (at > now + DAY_MS / 2) at -= DAY_MS;
  return at;
}

function planArrival(plan: RoutePlan, now: number): number | null {
  const clock = plan.arrives;
  return typeof clock === 'string' ? arrivalTime(clock, now) : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

// 서버에 맡길 경로 — 서버가 읽는 칸만 추린다
function planForServer(plan: RoutePlan): { legs: Record<string, unknown>[]; arrives?: string } {
  const legs = plan.legs.filter(isRecord).map((leg) => Object.fromEntries(LEG_KEYS.filter((key) => key in leg).map((key) => [key, leg[key]])));
  return typeof plan.arrives === 'string' ? { legs, arrives: plan.arrives } : { legs };
}

// 지금 떠 있는 Live Activity(이 앱이 켜진 동안 · 없으면 null). id 는 시작이 끝나야 생긴다
interface Shown { id: string | null; token: string | null; title: string; state: RideState; to: string; plan: RoutePlan }
let shown: Shown | null = null;
// 웹이 알려 준 지금 자리(rideLeg — 바뀔 때만 · 그만둠 · 도착이면 null). 경로가 바뀌면(다른 길 찾기) 웹이 끝(null) 뒤 새 경로 차례로 다시 보낸다
let place: RideLeg | null = null;

// 도착으로 끝냈다 — 뒤이어 오는 rideCard null 에 「슝 도착!」을 바로 치우지 않는다
let arrived = false;

const quiet = (task: Promise<unknown>) => { task.catch((error: unknown) => console.warn('Live Activity', error)); };

// 서버 장부에서 지운다(앱이 스스로 끝냈다 — 없어도 204)
function forget(ids: readonly string[]) {
  for (const id of ids) {
    quiet(fetch(`${SERVER_ORIGIN}/api/ride/activity/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'X-Requested-With': 'syung' } }));
  }
}

// 푸시 토큰을 서버에 맡긴다(같은 activityId 로 다시 보내면 서버가 고쳐 쓴다 — 토큰이 바뀔 때마다).
// 404 는 서버 푸시가 꺼진 것이라 조용히 넘긴다(카운트다운 · 앱이 앞에 있을 때 갱신만 된다)
// leg · step · trainNo 는 웹이 알려 준 지금 자리(모르면 빼서 서버가 첫 구간부터 셈한다)
// alerts 는 「내리기 전 알림」 설정(메뉴 · 알림) — 서버가 갈아탈 역 · 내릴 역 한 역 전 갱신에 소리 알림을 싣는다(없으면 서버도 켜짐)
async function register(activity: Shown) {
  if (!activity.id || !activity.token) return;
  const where = place && place.leg < activity.plan.legs.length ? { leg: place.leg, step: place.step, trainNo: place.trainNo } : {};
  const body = { activityId: activity.id, pushToken: activity.token, to: activity.to, plan: planForServer(activity.plan), ...where, alerts: stopAlertOn() };
  const response = await fetch(`${SERVER_ORIGIN}/api/ride/activity`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'syung' },
    body: JSON.stringify(body),
  });
  if (!response.ok && response.status !== 404) console.warn('Live Activity 맡기기', response.status);
}

// 설정을 켜고 끄면 같은 activityId 로 다시 맡긴다(바로잡기 · 이미 알린 역은 서버가 다시 안 알린다)
subscribeStopAlert(() => { if (shown) quiet(register(shown)); });

native?.addListener('onPushToken', (push) => {
  if (!shown || shown.id !== push.activityId) return;
  shown.token = push.token;
  quiet(register(shown));
});

// 웹이 지금 자리를 알려 줄 때마다 — 맡긴 뒤면 서버에 바로잡기로 다시 보낸다(같은 activityId · 앱이 앞에 있을 때만 온다)
export function followRideLeg(now: RideLeg | null) {
  place = now;
  if (now && shown) quiet(register(shown));
}

// 웹이 아직 지금 자리를 안 알려 줬을 때 첫 구간의 단계 — 서버가 leg · step 없이 맡았을 때 고르는 것과 같다(걷기면 walk, 탈 것이면 wait)
function firstStep(plan: RoutePlan): RideState['step'] {
  const first = plan.legs[0];
  return isRecord(first) && first.type === 'walk' ? 'walk' : 'wait';
}

async function begin(title: string, plan: RoutePlan, to: string, arrival: number) {
  if (!native) return;
  const known = place && place.leg < plan.legs.length ? place : null;
  const state: RideState = { title, step: known?.step ?? firstStep(plan), leg: known?.leg ?? 0, line: null, now: null, next: null, arrivalAt: Math.round(arrival / 1000), live: true };
  const pending: Shown = { id: null, token: null, title, state, to, plan };
  shown = pending;
  const started = await native.start(to, JSON.stringify(state));
  forget(started.ended);
  // 시작하는 동안 끝났거나 다른 것으로 바뀌었으면 방금 띄운 것을 치운다
  if (shown !== pending) { if (started.id) forget(await native.end(null, 0)); return; }
  if (started.id) pending.id = started.id; else shown = null;
}

// 타고 가기 카드가 올 때마다 부른다. plan · to: 지금 타고 가는 경로와 목적지(모르면 시작하지 않는다)
export function followRideCard(view: RideCardView | null, plan: RoutePlan | null, to: string) {
  if (!native) return;
  if (!view) { if (arrived) arrived = false; else endRideActivity(); return; }
  if (view.arrival) { arriveRideActivity(view.title); return; }
  arrived = false;
  if (shown) {
    if (shown.title === view.title) return;
    shown.title = view.title;
    quiet(native.update(view.title));
    return;
  }
  const arrival = plan ? planArrival(plan, Date.now()) : null;
  if (!plan || arrival === null || !to || !native.isEnabled()) return;
  quiet(begin(view.title, plan, to, arrival));
}

// 도착 — 「슝 도착!」(step done)으로 바꿔 끝내고 잠금 화면에 잠시 남긴다(서버의 end + done 과 같은 모양)
function arriveRideActivity(title: string) {
  if (!native || !shown) return;
  const final: RideState = { ...shown.state, title, step: 'done', line: null, now: null, next: null };
  shown = null;
  arrived = true;
  quiet(native.end(JSON.stringify(final), DISMISS_AFTER_S).then(forget));
}

// 타고 가기가 끝났다(그만두기 · 지도가 다시 떴는데 이어 갈 타고 가기가 없을 때도 — 앱이 꺼졌다 켜져 남은 것까지 치운다)
export function endRideActivity() {
  if (!native) return;
  shown = null;
  arrived = false;
  quiet(native.end(null, 0).then(forget));
}
