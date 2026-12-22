// 버그 신고용 지도 진단(앱 지도 모드에서만 · 계획서 plans/task/20261222-syung-be-슝-앱-버그-신고-…md 「공통 스펙」 1절 · syung-app 과 맞춘 다리 메시지):
//   diagBeat(지도 → 앱 · at): 1초마다 심장박동 — 앱이 간격이 2초 넘게 벌어지면 stall{where:'web'} 로 적는다. 탭이 숨겨진 동안은 안 보낸다(앱이 뒤로 간 때)
//   diagEvent(지도 → 앱 · event:{k:'error', msg, stack?}): 잡히지 않은 오류 · 처리 안 된 Promise 거절 — 앱이 src:'web' 를 붙여 7일 기록에 쌓는다
//   diagEvent(지도 → 앱 · event:{k:'net', path, status, ms}): 슝 API(운영 주소 /api/…)가 실패했을 때만(연결 실패 0 · 4xx · 5xx) — path 는 쿼리 · 조각을 뗀 경로
// 검색어 · 좌표가 든 URL 쿼리는 여기서도 떼고(앱이 한 번 더 뗀다) 글은 잘라 보낸다. 같은 사건이 1초 안에 되풀이되면 보내지 않는다(그리기 오류가 장면마다 쏟아질 때).
// 서버로 보내는 것은 없다 — 사용자가 버그 신고를 보낼 때만 앱이 보낸다. 이 파일은 다른 모듈을 import 하지 않는다(본체가 같은 단계에서 요청).

export const DIAG_BEAT_MS = 1000;
export const DIAG_REPEAT_MS = 1000;   // 같은 사건을 다시 보내기까지
export const DIAG_MSG_MOST = 300;
export const DIAG_STACK_LINES = 5;

export type DiagEvent =
  | { k:'error'; msg:string; stack?:string }
  | { k:'net'; path:string; status:number; ms:number };

// 글 속 URL 의 쿼리 · 조각(앞에 글자가 붙은 ? · # 부터 빈칸 · 따옴표 · 괄호 전까지 — 서버 services/bug_reports.py QUERY 와 같은 모양)
const QUERY = /(?<=\S)[?#][^\s'"<>()]+/g;
export const dropQuery = (text:string):string => text.replace(QUERY, '');

export function errorEvent(message:unknown, stack:unknown):DiagEvent {
  const msg = dropQuery(String(message ?? '')).slice(0, DIAG_MSG_MOST);
  const lines = typeof stack === 'string' ? dropQuery(stack).split('\n').slice(0, DIAG_STACK_LINES).join('\n') : '';
  return lines ? { k:'error', msg, stack:lines } : { k:'error', msg };
}

// 요청 주소 → 슝 API 경로(쿼리 · 조각 없이) · 슝 API 가 아니면 null(지도 타일 · 앱 안 파일은 세지 않는다)
export function apiPath(url:string, origin:string):string|null {
  let parsed:URL;
  try { parsed = new URL(url) } catch { return null }
  if (parsed.origin !== origin || !parsed.pathname.startsWith('/api/')) return null;
  return parsed.pathname;
}

type Fetch = typeof fetch;
export interface DiagDeps {
  origin:string;                       // 슝 서버 주소(lib/server_url APP_SERVER_ORIGIN)
  beat(at:number):void;                // 다리 diagBeat
  event(event:DiagEvent):void;         // 다리 diagEvent
  now?:() => number;
  target?:{ fetch:Fetch; addEventListener(type:string, listener:(event:Event) => void):void; setInterval(run:() => void, ms:number):unknown };
  hidden?:() => boolean;
}

// 오류 · API 실패를 지켜본다(바로) · 심장박동은 startBeat 를 부른 뒤부터(ready 뒤)
export function installAppDiag({ origin, beat, event, now = Date.now, target = globalThis as unknown as NonNullable<DiagDeps['target']>, hidden = () => globalThis.document?.hidden === true }:DiagDeps) {
  const lastAt = new Map<string, number>();
  function emit(found:DiagEvent):void {
    const key = JSON.stringify(found.k === 'net' ? [found.path, found.status] : [found.msg]), at = now(), last = lastAt.get(key);
    if (last !== undefined && at - last < DIAG_REPEAT_MS) return;
    if (lastAt.size > 200) lastAt.clear();   // 끝없이 늘지 않게
    lastAt.set(key, at);
    try { event(found) } catch { /* 다리가 없으면 버린다 */ }
  }
  target.addEventListener('error', raw => {
    const error = raw as ErrorEvent;
    if (!('message' in error)) return;   // 그림 · 스크립트 읽기 실패(자원 오류)는 오류 글이 없다
    emit(errorEvent(error.message, (error.error as Error | undefined)?.stack));
  });
  target.addEventListener('unhandledrejection', raw => {
    const reason = (raw as PromiseRejectionEvent).reason as unknown;
    if ((reason as Error | undefined)?.name === 'AbortError') return;   // 그만둔 요청은 오류가 아니다
    emit(errorEvent(reason instanceof Error ? reason.message : reason, reason instanceof Error ? reason.stack : undefined));
  });
  const realFetch = target.fetch.bind(target);
  target.fetch = (async (input:RequestInfo | URL, init?:RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = apiPath(url, origin);
    if (!path) return realFetch(input, init);
    const started = now();
    try {
      const response = await realFetch(input, init);
      if (response.status >= 400) emit({ k:'net', path, status:response.status, ms:now() - started });
      return response;
    } catch (error) {
      if ((error as Error | undefined)?.name !== 'AbortError') emit({ k:'net', path, status:0, ms:now() - started });
      throw error;
    }
  }) as Fetch;
  let beating = false;
  return {
    startBeat():void {
      if (beating) return;
      beating = true;
      const tick = ():void => { if (!hidden()) { try { beat(now()) } catch { /* 다리가 없으면 버린다 */ } } };
      tick();
      target.setInterval(tick, DIAG_BEAT_MS);
    },
  };
}
