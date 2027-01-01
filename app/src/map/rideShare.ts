// 타고 가기 위치 공유 보내기(앱 — 계획서 plans/feature/20261204-슝-위치-공유-링크-웹.md · D4 로그인 필요 · D5 앱도).
// 앱 지도 모드에서는 웹이 공유를 만들지 않는다(웹 maplibre_runtime rideShare 는 appBridge 면 null) — 그래서 앱이 보낸다.
// 상태(꺼짐 · 묻는 중 · 만드는 중 · 공유 중)와 서버 요청은 웹 ui/ride_share_send.mts 를 그대로 쓴다(같은 동작) — 앱은 그 창구만 바꿔 끼운다:
//  - 요청: 앱 서버 주소 + Authorization: Bearer(웹은 같은 출처 쿠키) · 바꾸는 요청의 X-Requested-With 는 웹 모듈이 싣는다. 네이티브 fetch 라 CORS 와 상관없다
//  - 보내기: 휴대폰 공유 창(RN Share — 카톡 · 문자 · 링크 복사 다 여기서) · 로그인: 회원 화면
//  - 저장: 만든 링크(번호는 서버가 다시 안 준다)와 출발 이름을 기기에(expo-secure-store 동기 읽기 — 지도가 다시 떠 이어 갈 때 PUT 이 출발 이름을 지우지 않게)
//  - 시작 시각: 「이 길로 출발」 때 앱이 적어 둔다(다리로는 웹 엔진의 시작 시각이 안 온다) — 앱을 다시 띄워도 같은 타고 가기면 같은 값이라 남은 공유를 이어 가고, 새 타고 가기면 웹 모듈이 끈다
// 재료는 다리 메시지: 경로 = 앱이 그린 길(shownPlan) · 목적지 = rideBegin 의 to · 지금 자리 = rideLeg · 끝 = rideCard null · 버스 정류장 이름 = rideBusStops(2026-12-13 더함 — planForServer 가 싣는다).
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Share } from 'react-native';
import { createRideShareSend, type ShareState } from '../../../web/ui/ride_share_send.mts';
import type { RideCardView, RideLegState } from '../../../web/lib/ride-along.mts';
import { showToast } from '../account/toast';
import { readToken } from '../account/token';
import { SERVER_ORIGIN } from '../config';
import { LANG, LANG_HEADERS, type Lang } from '../i18n/t';
import type { RideLeg, RoutePlan } from './bridge';
import { planForServer, rideBusStops, rideCardArrived } from './liveActivity';

const FROM_KEY = 'syung.ride-share-from';   // 지금 타고 가는 길의 출발 이름(없으면 키 없음)
const STARTED_KEY = 'syung.ride-share-started';   // 지금 타고 가기를 시작한 때(ms 글자 · 없으면 키 없음)

// 웹 모듈의 저장소 모양(동기) — 못 쓰면 이 실행 동안만 들고 있는다
const store = {
  getItem: (key: string) => SecureStore.getItem(key),
  setItem: (key: string, value: string) => { SecureStore.setItem(key, value); },
  removeItem: (key: string) => { void SecureStore.deleteItemAsync(key).catch(() => undefined); },
};

// 웹 모듈은 './api/ride/share' 로 같은 출처 쿠키를 싣는다 — 앱은 서버 주소 · 로그인 토큰으로 바꿔 부른다(머리말 · 방법 · 본문은 그대로)
const shareFetch: typeof fetch = async (_input, init) => {
  const token = await readToken();
  const headers = { ...LANG_HEADERS, ...(init?.headers as Record<string, string> | undefined), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  return fetch(`${SERVER_ORIGIN}/api/ride/share`, { method: init?.method ?? 'GET', headers, ...(init?.body ? { body: init.body } : {}) });
};

// 보내는 링크에 보낸 사람 화면 언어를 붙인다(계약 정본 「공유 링크 언어(D8)」 — 카톡 · 문자 미리보기 글만 그 언어 · 받는 화면은 받는 사람 언어).
// `lang` 이 아니라 `hl` — `?lang=` 은 받는 사람 화면 언어를 강제한다. 저장 · 서버 상태의 링크는 그대로 두고 공유 창에 넘길 때만 붙인다
export function shareLink(url: string, lang: Lang): string {
  const [base = '', hash] = url.split('#', 2);
  const joined = `${base}${base.includes('?') ? '&' : '?'}hl=${encodeURIComponent(lang)}`;
  return hash === undefined ? joined : `${joined}#${hash}`;
}

const sender = createRideShareSend({
  fetch: shareFetch,
  store,
  askLogin: (message) => { showToast(message); router.push('/account'); },
  // 휴대폰 공유 창(「표 끊고 공유」 뒤 바로 · 「다시 보내기」). 닫아도 · 못 띄워도 던지지 않는다(웹 모듈은 던지면 복사로 넘어가는데 앱엔 복사가 없다)
  // 문구(title · text)는 웹 모듈 SHARE_TEXT 라 이미 앱 언어다(i18n/webLang) — 링크에 같은 언어를 붙인다
  share: async ({ title, text, url }) => {
    const link = shareLink(url, LANG);
    // 링크는 글 속 한 번만 싣는다 — url 도 넘기면 iOS 가 글 · URL 두 덩이로 나눠 카톡에 카드 → 글+링크 → 카드로 두 장 간다(2026-12-10 캡처).
    // 글 속 링크로 메신저가 미리보기 카드를 한 장 만든다(Android 는 원래 message 만 쓴다)
    try { await Share.share({ title, message: `${text}\n${link}` }, { dialogTitle: title, subject: title }); }
    catch (error: unknown) { console.warn('위치 공유 창', error); }
  },
});

function readKept(key: string): string | null {
  try { return SecureStore.getItem(key); } catch { return null; }
}
function saveKept(key: string, value: string | null) {
  try { if (value) SecureStore.setItem(key, value); else void SecureStore.deleteItemAsync(key).catch(() => undefined); } catch { /* 못 적으면 이번 실행에서만 */ }
}
let fromName: string | null = readKept(FROM_KEY);
let startedMs: number | undefined = startedOf(readKept(STARTED_KEY));
function startedOf(raw: string | null): number | undefined {
  const value = Number(raw);
  return raw && Number.isFinite(value) ? value : undefined;
}

// 「이 길로 출발」 때: 출발 이름(검색한 키워드 장소로 고른 출발만 — web/lib/place-search sharedFromName · 아니면 null) · 시작 시각(새 타고 가기)
export function rideShareBegin(from: string | null) {
  fromName = from;
  saveKept(FROM_KEY, from);
  startedMs = Date.now();
  saveKept(STARTED_KEY, String(startedMs));
}

// 타고 가는 길(지도가 카드를 보내는 동안 — 처음 · 이어 가기). plan 이나 목적지를 모르면 단추를 숨긴다(웹과 같이 길 · 자리가 있어야 보인다)
// 길은 잠금 화면 맡김과 같이 서버가 남기는 칸만 보낸다(그림 자리 좌표는 안 실음 · liveActivity planForServer). 같은 길이면 같은 legs 를 넘긴다 — 웹 모듈이 legs 가 바뀌었을 때만 PUT 한다
// 버스 정류장 이름이 새로 오면(rideBusStops — 버스 자료가 늦게 옴) 추린 길을 다시 만들어 한 번 PUT 한다
const trimmed = new WeakMap<RoutePlan, { plan: { arrives: string; legs: readonly unknown[] }; stops: ReturnType<typeof rideBusStops> }>();
let rideNow: Parameters<typeof sender.ride>[0] = null;   // 지금 넘겨 둔 길(철회 뒤 단추를 되살릴 때 쓴다)
export function rideShareFollow(plan: RoutePlan | null, to: string) {
  if (!plan || !to || typeof plan.arrives !== 'string') { rideNow = null; sender.ride(null); return; }
  let kept = trimmed.get(plan);
  if (!kept || kept.stops !== rideBusStops()) { kept = { plan: { arrives: plan.arrives, legs: planForServer(plan).legs }, stops: rideBusStops() }; trimmed.set(plan, kept); }
  rideNow = { plan: kept.plan, toName: to, fromName, startedMs };
  sender.ride(rideNow);
}

// 지금 자리(다리 rideLeg — 바뀔 때만 · null = 그만둠 · 도착)
let lastSpot: RideLegState | null = null;   // 마지막으로 안 자리 — 도착 때 붙들기를 풀 자리(웹은 도착 카드보다 rideLeg null 을 먼저 보낸다)
let spotNow: RideLegState | null = null;    // 지금 넘겨 둔 자리(도착 · 그만둠이면 null)
let arrivalSent = false;   // 이번 타고 가기에서 도착으로 붙들기를 풀었다(다시 보여 연기를 붙인 도착 카드에 또 보내지 않게)
export function rideShareLeg(now: RideLeg | null) {
  const state: RideLegState | null = now;   // 다리 RideLeg 는 웹 RideLegState 와 같은 칸
  if (state) lastSpot = state;
  spotNow = state;
  sender.leg(state);
}

// 도착 카드(liveActivity rideCardArrived — 숨은 채 도착한 done 카드도)가 왔다: 마지막 자리로 붙들기를 풀며 실제 도착을 알린다(hold:false · arrived:true PUT 한 번 — 웹 모듈 arrived()).
// 서버는 계획 시각 · 붙들기(HOLD_FOR 3분)를 기다리지 않고 바로 「도착」(arrivedAt = 받은 때 · 계획서 「공통 스펙」 실제 도착 알리기). 옛 서버는 arrived 를 무시해 hold:false 로만 동작한다(2026-12-10 노원).
// 끝(rideShareEnded)이 붙들기를 다시 기본(true)으로 돌린다
export function rideShareArrived() {
  if (arrivalSent) return;
  arrivalSent = true;
  if (lastSpot) sender.leg(lastSpot);   // 이미 rideLeg null 로 비운 자리를 잠깐 되살려 그 자리로 푼다(같은 자리라 hold PUT 은 다시 안 나간다)
  sender.arrived();
  spotNow = null;
  sender.leg(null);   // 앞에 올 때 다시 붙들어도(rideLock holding(true)) 옛 자리로 hold PUT 이 나가지 않게
}

// 타고 가기 끝(rideCard null · 로그아웃 · 이어 갈 타고 가기 없이 지도가 다시 뜸): 도착이 아니면 서버 공유도 끈다(도착이면 받는 쪽이 「도착했어요」를 30분 본다)
export function rideShareEnded(arrived: boolean) {
  sender.ended(arrived);
  sender.holding(true);   // 도착으로 풀었던 붙들기를 다음 타고 가기를 위해 기본으로(공유가 꺼진 뒤라 PUT 은 안 나간다)
  lastSpot = null;
  rideNow = null;
  spotNow = null;
  arrivalSent = false;
  fromName = null;
  saveKept(FROM_KEY, null);
  startedMs = undefined;
  saveKept(STARTED_KEY, null);
}

// 위치 동의 철회: 공유를 바로 끈다(만드는 중 · 이어 갈 것도 — 서버에는 DELETE). 타고 가기는 이어지니 길 · 자리는 다시 넘겨 공유 단추를 남긴다(다시 켜는 것은 사용자가 누를 때만)
export function rideShareWithdrawn() {
  sender.ended(false);
  sender.ride(rideNow);
  sender.leg(spotNow);
}

// 지도 카드(다리 rideCard)마다: 타는 동안은 길 · 목적지를 넘기고(도착 카드면 붙들기도 풀고), 카드가 없어지면 끝 — 도착 카드 뒤의 끝이면 끄지 않는다(받는 쪽 「도착했어요」).
// 끝(rideShareEnded)은 카드가 null 일 때만이다 — 걷기 · 타기 카드가 바뀌어 다시 올 때 부르면 공유가 DELETE 로 꺼진다(2026-12-10 리뷰)
export function rideShareCard(view: RideCardView | null, last: RideCardView | null, plan: RoutePlan | null, to: string) {
  if (view) {
    rideShareFollow(plan, to);
    if (rideCardArrived(view)) rideShareArrived();   // 도착 — 공유 붙들기를 바로 풀어 받는 쪽이 3분 기다리지 않게
  } else if (last) rideShareEnded(rideCardArrived(last));
}

// 서버가 이 공유를 이미 마지막 걷기로 넘겼나(받는 화면과 같은 조회 — 걷는 중이고 더 탈 곳이 없다). 공유 중이 아니거나 답을 못 받으면 false.
// Android 에는 서버가 넘긴 자리를 읽을 잠금 화면 카드가 없어(liveActivity rideCardSpot 은 iOS 만) 앱을 다시 열 때 이것으로 안다(rideLock catchUp)
export async function sharedHomeWalk(): Promise<boolean> {
  const id = sender.state.stage === 'on' ? sender.state.url?.split('/').at(-1) : null;
  if (!id) return false;
  try {
    const response = await fetch(`${SERVER_ORIGIN}/api/ride/share/${encodeURIComponent(id)}`, { headers: LANG_HEADERS, cache: 'no-store' });
    if (!response.ok) return false;
    const answer = await response.json() as { status?: unknown; board?: unknown } | null;
    return answer?.status === 'walk' && answer.board === null;
  } catch { return false; }
}

export const rideShare = sender;
const subscribe = (listener: () => void) => sender.subscribe(listener);
const snapshot = () => sender.state;
export function useRideShare(): ShareState {
  return useSyncExternalStore(subscribe, snapshot);
}
// 위치 공유 단추가 있는지만(줌 칸 자리) — 공유 중 상태가 바뀌어도 지도 화면을 다시 그리지 않는다
const shownNow = () => sender.state.shown;
export function useRideShareShown(): boolean {
  return useSyncExternalStore(subscribe, shownNow);
}
