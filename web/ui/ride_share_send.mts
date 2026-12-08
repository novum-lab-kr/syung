// 위치 공유 보내기(웹 타고 가기 — 2026-12-04 계획서 plans/feature/20261204-슝-위치-공유-링크-웹.md · D4 로그인 필요 · D5 웹도):
// 상태(꺼짐 · 묻는 중 · 만드는 중 · 공유 중)와 서버 요청만 — 그리기는 components/ride_share.tsx(이 상태를 구독한다), 셈 · 글은 lib/ride-share-send.mts.
// 본체가 타고 가기 엔진의 이어 가기 기록(ride) · 지금 자리(leg) · 끝냄(ended)을 넘긴다. 앱 지도 모드 · 공유 받는 화면에서는 만들지 않는다(앱은 앱이 보낸다).
//  - 공유 중이면 자리(구간 · 단계 · 붙든 열차)나 길이 바뀔 때 PUT 으로 바로잡는다(서버는 화면이 꺼져도 계획 열차를 따라간다)
//  - 공유 중이면 1분마다 같은 자리도 다시 PUT(본문 hold:true — 그동안 서버는 시각으로 앞서 가지 않는다 · 끊기면 3분 뒤 지금처럼)
//  - holding(false)(앱이 잠금 중 판정으로 — 웹은 부르지 않는다): 1분 알림을 멈추고 지금 자리를 hold:false 로 한 번만 PUT 한 뒤 더 안 보낸다
//    (hold 없는 PUT 은 서버가 장부 줄을 새로 만들어 구간 시각을 다시 센다 — 되풀이하면 시각으로 못 넘긴다) · holding(true) 면 그 자리 hold PUT + 1분 알림 다시
//  - 남은 공유는 같은 타고 가기(새로고침 · 탭 다시 열기 — 시작 시각 startedMs 가 같음)일 때만 이어 간다. 다른 타고 가기 · 기록 없음이면 DELETE 로 끄고 꺼짐에서 시작(묻는 창 없음)
//  - 서버가 끝냈으면(PUT 404 · 만료) 조용히 꺼짐 · 카드에서 타고 가기를 끝내면 DELETE · 도착이면 지우지 않는다(받는 쪽이 「도착했어요」를 30분 본다)
import type { RideLegState } from '../lib/ride-along.mts';
import { KAKAO_SDK, readShareMade, readShareMine, readShareSaved, sameRideShare, SHARE_HOLD_EVERY_MS, SHARE_SAVE_KEY, shareBody, shareErrorText, shareKakaoContent, shareRoute, shareSpotKey, SHARE_TEXT, type KakaoFeedContent, type ShareMade, type ShareRide, type ShareRoute, type ShareSaved } from '../lib/ride-share-send.mts';

export type ShareStage = 'off' | 'ask' | 'making' | 'on';
// open: 창(확인 · 공유 중)이 떠 있나 · note: 창 안 안내 한 줄 · url: 들고 있는 링크(공유 중이 아니면 null)
// route: 승차표 창의 「출발 → 도착」(lib shareRoute — 타고 가기가 없으면 null) · kakao: 카카오톡 단추를 보이나(서버가 키를 줬고 SDK 받기 함수가 있음)
export interface ShareState { shown:boolean; stage:ShareStage; open:boolean; note:string | null; url:string | null; expiresAt:number | null; route:ShareRoute | null; kakao:boolean }

interface Store { getItem(key:string):string | null; setItem(key:string, value:string):void; removeItem(key:string):void }
export interface RideShareDeps {
  fetch:typeof fetch; store:Store | null;
  askLogin:(message:string) => void;   // 로그인 팝업(user/account askLogin — 받기 전이면 받고 연다)
  share?:(data:{ title:string; text:string; url:string }) => Promise<void>;   // navigator.share(없으면 복사)
  copy?:(text:string) => Promise<void>;   // navigator.clipboard.writeText
  kakao?:(key:string) => Promise<KakaoShare>;   // 카카오 SDK 받고 init(loadKakaoSdk — 없으면 카카오톡 단추 없음)
}
// 카카오 SDK 에서 쓰는 칸만
export interface KakaoShare { Share:{ sendDefault(template:{ objectType:'feed'; content:KakaoFeedContent }):void } }
interface KakaoGlobal extends KakaoShare { init(key:string):void; isInitialized():boolean }

// 카카오 SDK 받기(공유 중 창을 열 때 — 첫 화면에서는 받지 않는다) · 한 번만, 실패하면 다음에 다시
let kakaoLoading:Promise<KakaoShare> | null = null;
export function loadKakaoSdk(key:string):Promise<KakaoShare> {
  kakaoLoading ??= new Promise<KakaoShare>((resolve, reject) => {
    const ready = () => {
      const kakao = (window as unknown as { Kakao?:KakaoGlobal }).Kakao;
      if (!kakao) { reject(Error('카카오 SDK 없음')); return; }
      if (!kakao.isInitialized()) kakao.init(key);
      resolve(kakao);
    };
    if ((window as unknown as { Kakao?:unknown }).Kakao) { ready(); return; }
    const script = document.createElement('script');
    script.src = KAKAO_SDK.src; script.integrity = KAKAO_SDK.integrity; script.crossOrigin = 'anonymous'; script.async = true;
    script.onload = ready;
    script.onerror = () => { script.remove(); reject(Error('카카오 SDK 받기 실패')); };
    document.head.append(script);
  }).catch((error:unknown) => { kakaoLoading = null; throw error; });
  return kakaoLoading;
}

const CHANGE = { 'X-Requested-With': 'syung', 'Content-Type': 'application/json' };   // 서버가 바꾸는 요청에서 확인하는 머리말
const API = './api/ride/share';

export function createRideShareSend({ fetch: request, store, askLogin, share, copy, kakao }:RideShareDeps) {
  let state:ShareState = { shown: false, stage: 'off', open: false, note: null, url: null, expiresAt: null, route: null, kakao: false };
  const listeners = new Set<(next:ShareState) => void>();
  const set = (patch:Partial<ShareState>) => { state = { ...state, ...patch }; for (const listener of listeners) listener(state); };

  let ride:ShareRide | null = null, spot:RideLegState | null = null;
  let sharedStartedMs:number | undefined;   // 지금 공유를 만든 · 이어 받은 타고 가기(ShareRide startedMs)
  let checked = false, checking = false, enabled = false;
  let sentKey = '', sentLegs:readonly unknown[] | null = null, sending = false, again = false, sendingHold = true;
  let expiry:ReturnType<typeof setTimeout> | undefined;
  let holdTimer:ReturnType<typeof setInterval> | undefined;   // 공유 중 1분마다 같은 자리 다시 알림
  // 붙들기(holding — 기본 true) · 풀기 PUT 차례(due: 보낼 것 · sent: 보냈으니 더 안 보냄 · none: 붙드는 중)
  let holdOn = true, release:'none' | 'due' | 'sent' = 'none';
  // 공유를 만들고 · 끄는 요청 줄(POST · DELETE) — 하나씩 차례로. 새 POST 는 앞선 POST 의 답 · 그 뒤 정리 DELETE · 앞선 끄기가 다 끝난 뒤에만 나간다
  //  (늦게 닿은 DELETE 나 늦게 온 옛 POST 의 정리가 방금 만든 공유를 끄지 않게)
  let queue:Promise<unknown> = Promise.resolve();
  let kakaoKey:string | null = null, kakaoReady:KakaoShare | null = null;   // 서버가 준 카카오 JavaScript 키 · 받아 둔 SDK
  // 공유 중 창이 뜰 때 SDK 를 미리 받는다(누름 안에서 바로 sendDefault 해야 휴대폰에서 카카오톡이 열린다)
  const warmKakao = () => {
    if (!kakao || !kakaoKey || kakaoReady) return;
    kakao(kakaoKey).then(ready => { kakaoReady = ready; }, () => { /* 누를 때 다시 받는다 */ });
  };
  let attempt = 0;   // 공유 만들기 누름 번호(늦게 끝난 옛 누름이 새 누름의 상태를 바꾸지 않게)

  const save = (saved:ShareSaved | null) => {
    try { if (saved) store?.setItem(SHARE_SAVE_KEY, JSON.stringify(saved)); else store?.removeItem(SHARE_SAVE_KEY); } catch { /* 못 쓰는 저장소면 이 탭에서만 */ }
  };
  const shownNow = () => enabled && !!ride && !!spot;
  function turnOff() {
    clearTimeout(expiry); expiry = undefined;
    clearInterval(holdTimer); holdTimer = undefined;
    save(null); sentKey = ''; sentLegs = null; release = holdOn ? 'none' : 'due';
    set({ stage: 'off', url: null, expiresAt: null });
  }
  function turnOn(saved:ShareMade) {
    clearTimeout(expiry);
    expiry = setTimeout(() => { turnOff(); set({ open: false }); }, Math.max(0, saved.expiresAt * 1000 - Date.now()));
    clearInterval(holdTimer); holdTimer = undefined;
    if (holdOn) holdTimer = setInterval(() => { void sync(true); }, SHARE_HOLD_EVERY_MS);
    set({ stage: 'on', url: saved.url, expiresAt: saved.expiresAt });
  }
  async function call(method:string, body?:unknown):Promise<{ status:number; code:string | null; body:unknown }> {
    try {
      const reply = await request(API, { method, credentials: 'same-origin', headers: method === 'GET' ? {} : CHANGE, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const data:unknown = reply.status === 204 ? null : await reply.json().catch(() => null);
      const error = data && typeof data === 'object' ? (data as { error?:{ code?:unknown } }).error : undefined;
      return { status: reply.status, code: typeof error?.code === 'string' ? error.code : null, body: data };
    } catch { return { status: 0, code: null, body: null }; }
  }

  // 처음 타고 가기가 생겼을 때 한 번: 기능이 켜졌나 · 이 회원의 공유가 남았나(다시 띄운 뒤 이어 가기)
  //  답을 못 받았으면(끊김 · 503) 다음 이어 가기 기록 때 다시 묻는다 — 한 번 실패로 단추가 끝까지 안 나오지 않게
  async function check() {
    checking = true;
    const answer = await call('GET');
    checking = false;
    if (answer.status !== 200) return;
    checked = true;
    const mine = readShareMine(answer.body);
    enabled = !!mine?.enabled;
    kakaoKey = enabled ? mine?.kakaoKey ?? null : null;
    if (kakaoKey && kakao) set({ kakao: true });
    const saved = readShareSaved(safeRead(), Date.now() / 1000);
    if (enabled && mine?.expiresAt && ride) {
      if (sameRideShare(saved, mine.expiresAt, ride)) { sharedStartedMs = ride.startedMs; turnOn(saved); }
      else { drop(); save(null); }   // 다른 타고 가기의 공유 — 새 길을 묻지 않고 PUT 하지 않게 끈다
    } else if (saved) save(null);
    set({ shown: shownNow() });
  }
  // 서버 공유 끄기(답을 기다리지 않는 곳) — 차례대로 이어 붙여 POST 가 기다릴 수 있게
  const drop = () => { queue = queue.then(() => call('DELETE')); };
  const safeRead = () => { try { return store?.getItem(SHARE_SAVE_KEY) ?? null; } catch { return null; } };

  // 공유 중이면 바뀐 자리 · 길을 PUT — 보내는 중에 또 바뀌면 끝난 뒤 한 번 더.
  //  remind: 1분 알림 · 붙들기 다시(같은 자리여도 보낸다) — 보내는 중이면 그 요청이 알림을 겸한다
  //  붙들기를 풀었으면(holdOn false) 풀기 PUT 한 번(release due)만 보내고 그 뒤로는 자리가 바뀌어도 안 보낸다
  async function sync(remind = false) {
    if (state.stage !== 'on' || !ride || !spot) return;
    if (!holdOn && release === 'sent') return;
    const key = shareSpotKey(spot), legs = ride.plan.legs, releasing = !holdOn;
    if (!remind && !releasing && key === sentKey && legs === sentLegs) return;
    if (sending) { if (!remind || sendingHold === releasing) again = true; return; }   // 보내는 중인 PUT 의 hold 가 지금과 다르면 겸할 수 없다 — 끝난 뒤 한 번 더
    sending = true; sendingHold = !releasing; sentKey = key; sentLegs = legs;
    const answer = await call('PUT', shareBody(ride, spot, !releasing));
    sending = false;
    if (answer.status === 404 || answer.status === 401) { turnOff(); set({ open: false }); return; }   // 서버가 끝냈다(만료 · 도착 · 바꿔 낌) · 로그아웃
    if (answer.status !== 200) { sentKey = ''; sentLegs = null; }   // 다음 바뀜 때 다시(풀기도 due 그대로)
    else if (releasing && !holdOn) release = 'sent';
    if (again) { again = false; void sync(sendingHold !== holdOn); }   // 붙들기가 바뀌었으면 같은 자리여도
  }

  return {
    get state() { return state; },
    subscribe(listener:(next:ShareState) => void):() => void { listeners.add(listener); return () => { listeners.delete(listener); }; },
    // 이어 가기 기록(ui/ride_along remember) — null 은 그만둠 · 도착(공유는 ended 가 정한다)
    ride(next:ShareRide | null) {
      if (next && state.stage === 'on' && next.startedMs !== sharedStartedMs) { drop(); turnOff(); set({ open: false }); }   // 같은 탭에서 새 타고 가기로 바뀜
      ride = next;
      if (next && !checked && !checking) void check();
      set({ shown: shownNow(), route: next && shareRoute(next) });
      void sync();
    },
    // 붙들기(앱 — 잠금 중 판정: 탈 역에서 멀어지면 false · 다시 붙들면 true · 웹은 부르지 않아 늘 true)
    holding(on:boolean) {
      if (on === holdOn) return;
      holdOn = on;
      clearInterval(holdTimer); holdTimer = undefined;
      if (on) {
        release = 'none';
        if (state.stage === 'on') { holdTimer = setInterval(() => { void sync(true); }, SHARE_HOLD_EVERY_MS); void sync(true); }   // 그 자리 hold PUT + 1분 알림 다시
      } else {
        release = 'due';
        void sync(true);   // 지금 자리를 hold:false 로 한 번(공유 중이 아니면 보내지 않는다)
      }
    },
    // 지금 자리(ui/ride_along legState — 그릴 때마다 · 끝나면 null)
    leg(next:RideLegState | null) {
      spot = next;
      if (state.shown !== shownNow()) set({ shown: shownNow() });
      void sync();
    },
    // 카드에서 타고 가기를 끝냄(ui/ride_along ended) · 「다른 길 찾기」로 멈춤(본체 detour) · 로그아웃: 도착이 아니면 서버 공유도 끈다
    ended(arrived:boolean) {
      if (state.stage === 'on' && !arrived) drop();
      ride = null; spot = null;
      turnOff();
      set({ shown: false, open: false, note: null, route: null });
    },
    // 단추: 꺼졌으면 묻기 · 공유 중이면 공유 중 창
    press() { set({ open: true, note: null, stage: state.stage === 'off' ? 'ask' : state.stage }); warmKakao(); },
    close() { set({ open: false, note: null, stage: state.stage === 'ask' ? 'off' : state.stage }); },
    async start() {
      if (state.stage !== 'ask' || !ride || !spot) return;
      set({ stage: 'making', note: null });
      const mine = ++attempt, startedMs = ride.startedMs;   // 이 누름 · 이 공유를 켠 타고 가기
      // 기다리는 사이 끝났거나(ended) 다른 타고 가기 · 다른 누름으로 바뀌었나(함수로 — await 너머라 매번 다시 읽는다)
      const gone = () => attempt !== mine || state.stage !== 'making' || !ride || !spot || ride.startedMs !== startedMs;
      const giveUp = () => { if (attempt === mine && state.stage === 'making') set({ stage: 'off', open: false }); };   // 뒤 누름의 「만드는 중」은 건드리지 않는다
      // 줄의 한 차례: POST → (끝났거나 바뀌었으면) 만든 공유 정리 DELETE · 아니면 켜기까지 한 번에.
      //  정리는 줄 안에서 바로 — 줄 끝에 붙이면 뒤에 선 새 POST 다음에 나가 그 공유를 끈다
      const turn = queue.then(async () => {
        if (gone() || !ride || !spot) { giveUp(); return; }   // 보내지 않는다
        const hold = holdOn, answer = await call('POST', shareBody(ride, spot, hold)), made = answer.status === 201 ? readShareMade(answer.body) : null;
        if (gone() || !ride || !spot) { if (made) await call('DELETE'); giveUp(); return; }   // 새 길을 켜지 않은 채 공유하지 않게
        // POST 에 실은 hold 와 지금 붙들기가 다르면(답을 기다리는 사이 holding 이 바뀜) 같은 자리여도 지금 붙들기로 바로 다시 보낸다(리뷰 #304)
        if (made) { if (!hold && !holdOn) release = 'sent'; warmKakao(); sharedStartedMs = startedMs; save({ ...made, startedMs: startedMs ?? null }); sentKey = shareSpotKey(spot); sentLegs = ride.plan.legs; turnOn(made); void sync(hold !== holdOn); return; }
        if (answer.code === 'login' || answer.status === 401) { set({ stage: 'off', open: false }); askLogin('로그인하면 위치를 공유할 수 있어요'); return; }
        if (answer.code === 'not_found') enabled = false;   // 기능이 꺼졌다 — 창은 안내를 보여 주고, 닫으면 단추도 없다
        set({ stage: 'off', shown: shownNow(), note: shareErrorText(answer.status, answer.code) });
      });
      queue = turn;
      await turn;
    },
    // 다른 앱 · 링크 복사(누름 안에서 — 휴대폰 공유 창은 누름이 있어야 뜬다): 공유 창 → 안 되면 복사 → 그것도 안 되면 창 안 링크 글을 직접 복사
    async send() {
      const url = state.url;
      if (!url) return;
      if (share) {
        try { await share({ ...SHARE_TEXT, url }); return; }
        catch (error) { if (error instanceof DOMException && error.name === 'AbortError') return; }   // 사용자가 공유 창을 닫음
      }
      try { if (!copy) throw Error('복사 없음'); await copy(url); set({ note: '링크를 복사했어요' }); }
      catch { set({ note: '아래 링크를 길게 눌러 복사해 주세요' }); }
    },
    // 카카오톡(누름 안에서): 받아 둔 SDK 로 바로 카드 보내기 · 아직이면 받은 뒤(휴대폰에서 안 열리면 다시 누르면 된다) · 못 받으면 안내
    async sendKakao() {
      const url = state.url;
      if (!url || !kakao || !kakaoKey) return;
      try {
        kakaoReady ??= await kakao(kakaoKey);
        kakaoReady.Share.sendDefault({ objectType: 'feed', content: shareKakaoContent(url) });
      } catch { set({ note: '카카오톡을 열지 못했어요. 다른 앱으로 보내 주세요.' }); }
    },
    async stop() {
      if (state.stage !== 'on') return;
      const answer = await call('DELETE');
      if (answer.status === 204 || answer.status === 404 || answer.status === 401) { turnOff(); set({ open: false }); }
      else set({ note: '공유를 끄지 못했어요. 다시 눌러 주세요.' });
    },
  };
}
export type RideShareSend = ReturnType<typeof createRideShareSend>;
