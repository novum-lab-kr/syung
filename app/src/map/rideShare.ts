// 타고 가기 위치 공유 보내기(앱 — 계획서 plans/feature/20261204-슝-위치-공유-링크-웹.md · D4 로그인 필요 · D5 앱도).
// 앱 지도 모드에서는 웹이 공유를 만들지 않는다(웹 maplibre_runtime rideShare 는 appBridge 면 null) — 그래서 앱이 보낸다.
// 상태(꺼짐 · 묻는 중 · 만드는 중 · 공유 중)와 서버 요청은 웹 ui/ride_share_send.mts 를 그대로 쓴다(같은 동작) — 앱은 그 창구만 바꿔 끼운다:
//  - 요청: 앱 서버 주소 + Authorization: Bearer(웹은 같은 출처 쿠키) · 바꾸는 요청의 X-Requested-With 는 웹 모듈이 싣는다. 네이티브 fetch 라 CORS 와 상관없다
//  - 보내기: 휴대폰 공유 창(RN Share — 카톡 · 문자 · 링크 복사) · 문자 앱 바로 열기(sms: — 안내 글 + 링크를 채운 채) · 카카오톡 카드(map/kakaoShare — 네이티브 SDK) · 로그인: 회원 화면
//  - 저장: 만든 링크(번호는 서버가 다시 안 준다)와 출발 이름을 기기에(expo-secure-store 동기 읽기 — 지도가 다시 떠 이어 갈 때 PUT 이 출발 이름을 지우지 않게)
//  - 시작 시각: 「이 길로 출발」 때 앱이 적어 둔다(다리로는 웹 엔진의 시작 시각이 안 온다) — 앱을 다시 띄워도 같은 타고 가기면 같은 값이라 남은 공유를 이어 가고, 새 타고 가기면 웹 모듈이 끈다
// 재료는 지금 다리 메시지 그대로(새 메시지 없음): 경로 = 앱이 그린 길(shownPlan) · 목적지 = rideBegin 의 to · 지금 자리 = rideLeg · 끝 = rideCard null.
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { Linking, Share } from 'react-native';
import { createRideShareSend, type ShareState } from '../../../web/ui/ride_share_send.mts';
import { shareSmsHref } from '../../../web/lib/ride-share-send.mts';
import type { RideLegState } from '../../../web/lib/ride-along.mts';
import { showToast } from '../account/toast';
import { readToken } from '../account/token';
import { SERVER_ORIGIN } from '../config';
import type { RideLeg, RoutePlan } from './bridge';
import { kakaoShareLoader } from './kakaoShare';
import { planForServer } from './liveActivity';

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
  const headers = { ...(init?.headers as Record<string, string> | undefined), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  return fetch(`${SERVER_ORIGIN}/api/ride/share`, { method: init?.method ?? 'GET', headers, ...(init?.body ? { body: init.body } : {}) });
};

const sender = createRideShareSend({
  fetch: shareFetch,
  store,
  askLogin: (message) => { showToast(message); router.push('/account'); },
  // 휴대폰 공유 창. 닫아도 · 못 띄워도 던지지 않는다(웹 모듈은 던지면 복사로 넘어가는데 앱엔 복사가 없다 — 창 안 링크 글을 길게 눌러 복사)
  share: async ({ title, text, url }) => {
    try { await Share.share({ title, message: `${text}\n${url}`, url }, { dialogTitle: title, subject: title }); }
    catch (error: unknown) { console.warn('위치 공유 창', error); }
  },
  // 카카오톡 단추: 서버가 카카오 공유를 켰고(kakaoKey) 이 빌드에 네이티브 앱 키가 있을 때만(map/kakaoShare)
  ...(kakaoShareLoader ? { kakao: kakaoShareLoader } : {}),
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
const trimmed = new WeakMap<RoutePlan, { arrives: string; legs: readonly unknown[] }>();
export function rideShareFollow(plan: RoutePlan | null, to: string) {
  if (!plan || !to || typeof plan.arrives !== 'string') { sender.ride(null); return; }
  let kept = trimmed.get(plan);
  if (!kept) { kept = { arrives: plan.arrives, legs: planForServer(plan).legs }; trimmed.set(plan, kept); }
  sender.ride({ plan: kept, toName: to, fromName, startedMs });
}

// 지금 자리(다리 rideLeg — 바뀔 때만 · null = 그만둠 · 도착)
export function rideShareLeg(now: RideLeg | null) {
  const state: RideLegState | null = now;   // 다리 RideLeg 는 웹 RideLegState 와 같은 칸
  sender.leg(state);
}

// 타고 가기 끝(rideCard null · 로그아웃 · 이어 갈 타고 가기 없이 지도가 다시 뜸): 도착이 아니면 서버 공유도 끈다(도착이면 받는 쪽이 「도착했어요」를 30분 본다)
export function rideShareEnded(arrived: boolean) {
  sender.ended(arrived);
  fromName = null;
  saveKept(FROM_KEY, null);
  startedMs = undefined;
  saveKept(STARTED_KEY, null);
}

// 「문자」 단추: 문자 앱을 안내 글 + 링크가 채워진 채 연다(받는 사람은 문자 앱에서 고른다).
// 주소 · 글은 웹과 같은 도우미(web/lib/ride-share-send shareSmsHref — sms:?&body= 꼴 · iOS · Android 둘 다). 못 열면(문자 앱 없음) 던지지 않는다(공유 창과 같게)
export async function rideShareSms() {
  const url = sender.state.url;
  if (!url) return;
  try { await Linking.openURL(shareSmsHref(url)); }
  catch (error: unknown) { console.warn('문자 앱 열기', error); }
}

// rideShare.sendKakao(「카카오톡」 단추)는 웹 모듈 그대로 — 받아 둔 SDK 로 카드 · 못 열면 창 안내
export const rideShare = sender;
const subscribe = (listener: () => void) => sender.subscribe(listener);
const snapshot = () => sender.state;
export function useRideShare(): ShareState {
  return useSyncExternalStore(subscribe, snapshot);
}
