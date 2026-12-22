// 폰 진단 기록의 앱 전체 감시(계획서 20261222 「공통 스펙」 1절): 앱 켬 · 앞 · 뒤(app) · 메모리 경고(mem) · JS 멈춤(stall where:js) · 잡히지 않은 오류(error src:app),
// 그리고 지도 웹뷰가 다리로 보내는 심장박동(diagBeat → stall where:web) · 사건(diagEvent → error src:web · net). 쌓기는 store.ts.
// 시작은 앱 맨 처음(_layout.tsx) 한 번 — 기록은 기기에만 남고 사용자가 버그 신고로 보낼 때만 나간다.
import { AppState, type AppStateStatus } from 'react-native';
import { sessionNow, whenSignedOut } from '../account/session';
import { SERVER_ORIGIN } from '../config';
import type { MapDiagEvent } from '../map/bridge';
import { whenWithdrawn } from '../map/locationConsent';
import { forgetPlace, resetRide } from './ride';
import { clearDiag, diag, diagFlush, forgetDiagPlaces, openDiagStore, setDiagOwner } from './store';

const FLUSH_MS = 5000;   // 파일에 모아 쓰는 간격
const TICK_MS = 500;     // 멈춤을 재는 짧은 타이머
const STALL_MS = 1000;   // 이보다 오래 밀리면 멈춤
const BEAT_GAP_MS = 2000;   // 지도 심장박동(1초마다) 간격이 이보다 길면 지도 멈춤 — 멈춘 길이 = 간격 - 1초

let started = false;
let active = AppState.currentState === 'active';
let jsFresh = true;    // 막 앞으로 왔다 — 뒤에 있던 동안 타이머가 쉬었으니 다음 한 번의 밀림은 멈춤이 아니다
let lastBeat = 0;      // 지도가 보낸 마지막 심장박동 시각(웹뷰 Date.now — 같은 폰 시계). 0 = 이어 셀 앞 박동 없음

const errorText = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error));

function onAppState(state: AppStateStatus) {
  if (state === 'active' && !active) {
    active = true;
    jsFresh = true;
    lastBeat = 0;   // 뒤에 있던 동안 지도는 박동을 안 보낸다(document.hidden) — 앞으로 온 뒤 첫 간격은 세지 않는다
    diag({ k: 'app', state: 'fg' });
  } else if (state === 'background' && active) {
    active = false;
    diag({ k: 'app', state: 'bg' });
    diagFlush(Date.now(), true);   // 뒤로 가면 꺼질 수 있다 — 지금까지 것을 바로 쓴다
  }
}

function watchStall() {
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    const late = now - last - TICK_MS;
    last = now;
    if (active && !jsFresh && late > STALL_MS) diag({ k: 'stall', where: 'js', ms: late }, now);
    jsFresh = false;
  }, TICK_MS);
}

// 슝 서버(/api/…)로 가는 요청의 실패(연결 0 · 4xx · 5xx)를 net 으로 적는다. 앱 곳곳의 직접 fetch(길찾기 · 장소 · 도착 · 위치 공유 · 잠금 화면)와
// call() 을 한 곳에서 잡으려고 전역 fetch 를 감싼다. 경로의 쿼리 · 식별자는 cleanEvent 가 뗀다. 일부러 끊은 요청(AbortError)은 세지 않는다
function watchFetch() {
  const original = globalThis.fetch;
  const prefix = `${SERVER_ORIGIN}/api/`;
  const urlOf = (input: RequestInfo | URL) => {
    if (typeof input === 'string') return input;
    return input instanceof URL ? input.href : input.url;
  };
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = urlOf(input);
    if (!url.startsWith(prefix)) return original(input, init);
    const path = url.slice(SERVER_ORIGIN.length);
    const began = Date.now();
    try {
      const response = await original(input, init);
      if (!response.ok) diag({ k: 'net', path, status: response.status, ms: Date.now() - began });
      return response;
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) diag({ k: 'net', path, status: 0, ms: Date.now() - began });
      throw error;
    }
  };
}

function watchErrors() {
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    try {
      diag({ k: 'error', src: 'app', msg: errorText(error), stack: error instanceof Error ? error.stack : undefined });
      diagFlush(Date.now(), true);   // 곧 꺼질 수 있다 — 동기 쓰기로 바로
    } catch { /* 기록이 오류 처리를 막지 않게 */ }
    previous(error, isFatal);
  });
}

// 앱 켤 때 한 번
export function startDiag(): void {
  if (started) return;
  started = true;
  diag({ k: 'app', state: 'start' });
  void openDiagStore().then(() => { syncDiagOwner(); diagFlush(); });
  AppState.addEventListener('change', onAppState);
  AppState.addEventListener('memoryWarning', () => diag({ k: 'mem' }));
  watchFetch();
  whenWithdrawn(() => { forgetPlace(); forgetDiagPlaces(); });   // 위치 동의를 거둠 — 쌓인 좌표 · gps 를 지운다
  whenSignedOut(() => { resetRide(); clearDiag(); setDiagOwner(null); });   // 로그아웃 · 탈퇴 · 만료 — 다음 사람 신고에 앞 사람 기록이 실리지 않게 비운다(타던 상태도 — 뒤이은 end 줄이 좌표를 다시 적지 않게)
  setInterval(() => { syncDiagOwner(); diagFlush(); }, FLUSH_MS);
  watchStall();
  watchErrors();
}

// 기록 주인을 지금 세션에 맞춘다(만료된 토큰으로 켜 바로 out 이 된 경우 — 로그아웃 알림이 없다). 세션을 아직 모르면(loading · offline) 그대로. 보내기 화면도 읽기 전에 부른다
export function syncDiagOwner(): void {
  const session = sessionNow();
  if (session.status !== 'in' && session.status !== 'out') return;
  if (setDiagOwner(session.status === 'in' ? session.me.id : null)) resetRide();
}

// 지도 심장박동(다리 diagBeat). 앱이 앞에 있는 동안 앞 박동과 간격이 2초 넘으면 지도 멈춤으로 적는다
export function noteMapBeat(at: number): void {
  if (active && lastBeat && at - lastBeat > BEAT_GAP_MS) diag({ k: 'stall', where: 'web', ms: at - lastBeat - 1000 });
  lastBeat = active ? at : 0;
}

// 지도가 다시 뜸(웹뷰 다시 띄우기 · ready) — 그 사이 간격은 멈춤이 아니다
export function resetMapBeat(): void {
  lastBeat = 0;
}

// 지도가 보낸 사건(다리 diagEvent — 오류 · 슝 API 실패만, bridge.ts 가 모양을 거른다)
export function noteMapEvent(event: MapDiagEvent): void {
  if (event.k === 'error') diag({ k: 'error', src: 'web', msg: event.msg, stack: event.stack });
  else diag({ k: 'net', path: event.path, status: event.status, ms: event.ms });
}

// 웹뷰가 죽음(iOS onContentProcessDidTerminate · Android onRenderProcessGone) — MapWebView 가 다시 띄우기 전에 적는다
export function noteMapGone(reason: string): void {
  diag({ k: 'error', src: 'web', msg: `webview gone: ${reason}` });
  resetMapBeat();
}
