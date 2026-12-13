// 위치 공유 보내기(웹 타고 가기 — 2026-12-04 계획서 plans/feature/20261204-슝-위치-공유-링크-웹.md · D4 로그인 필요 · D5 웹도):
// 상태(꺼짐 · 묻는 중 · 만드는 중 · 공유 중)와 서버 요청만 — 그리기는 components/ride_share.tsx(이 상태를 구독한다), 셈 · 글은 lib/ride-share-send.mts.
// 본체가 타고 가기 엔진의 이어 가기 기록(ride) · 지금 자리(leg) · 끝냄(ended)을 넘긴다. 앱 지도 모드 · 공유 받는 화면에서는 만들지 않는다(앱은 앱이 보낸다).
//  - 공유 중이면 자리(구간 · 단계 · 붙든 열차)나 길이 바뀔 때 PUT 으로 바로잡는다(서버는 화면이 꺼져도 계획 열차를 따라간다)
//  - 공유 중이면 1분마다 같은 자리도 다시 PUT(본문 hold:true — 그동안 서버는 시각으로 앞서 가지 않는다 · 끊기면 3분 뒤 지금처럼)
//  - holding(false)(앱이 잠금 중 판정으로 — 웹은 부르지 않는다): 1분 알림을 멈추고 지금 자리를 hold:false 로 한 번만 PUT 한 뒤 더 안 보낸다
//    (hold 없는 PUT 은 서버가 장부 줄을 새로 만들어 구간 시각을 다시 센다 — 되풀이하면 시각으로 못 넘긴다) · holding(true) 면 그 자리 hold PUT + 1분 알림 다시
//  - arrived()(앱 — 도착 카드): 붙들기를 풀고 그 자리 본문에 arrived:true 를 실어 한 번 PUT(서버가 바로 「도착」) — 그 뒤로는 다시 붙들지도 보내지도 않는다(끝 ended 가 되돌린다).
//    본문은 그 자리에서 만들어 요청 줄(queue)로 보낸다 — 앞선 PUT 의 답 뒤 · 다음 공유 POST 앞에, 카드가 닫혀도(ended(true)). 만드는 중(POST)이면 만든 바로 뒤.
//    앱은 도착을 한 번만 알리니 잠깐 실패(끊김 · 5xx)하면 간격을 두고 다시(리뷰 #321)
//  - 남은 공유는 같은 타고 가기(새로고침 · 탭 다시 열기 — 시작 시각 startedMs 가 같음)일 때만 이어 간다. 다른 타고 가기 · 기록 없음이면 DELETE 로 끄고 꺼짐에서 시작(묻는 창 없음)
//  - 서버가 끝냈으면(PUT 404 · 만료) 조용히 꺼짐 · 카드에서 타고 가기를 끝내면 DELETE · 도착이면 지우지 않는다(받는 쪽이 「도착했어요」를 30분 본다)
import { tr } from '../i18n/index.mts';
import type { RideLegState } from '../lib/ride-along.mts';
import { readShareMade, readShareMine, readShareSaved, sameRideShare, SHARE_HOLD_EVERY_MS, SHARE_SAVE_KEY, shareBody, shareErrorText, shareRoute, shareSpotKey, SHARE_COPY_BY_HAND, withBusStops, SHARE_LOGIN, SHARE_LOGIN_KEY, SHARE_TEXT, type ShareBody, type ShareMade, type ShareRide, type ShareRoute, type ShareSaved } from '../lib/ride-share-send.mts';

export type ShareStage = 'off' | 'ask' | 'making' | 'on';
// open: 창(확인 · 공유 중)이 떠 있나 · note: 창 안 안내 한 줄 · url: 들고 있는 링크(공유 중이 아니면 null)
// route: 승차표 창의 「출발 → 도착」(lib shareRoute — 타고 가기가 없으면 null)
// login: 로그인 안 해서 못 켰다(POST 401) — 묻는 표 자리에 「로그인하면 공유할 수 있어요」 + [취소] [로그인]
export interface ShareState { shown:boolean; stage:ShareStage; open:boolean; note:string | null; url:string | null; expiresAt:number | null; route:ShareRoute | null; login:boolean }

interface Store { getItem(key:string):string | null; setItem(key:string, value:string):void; removeItem(key:string):void }
export interface RideShareDeps {
  fetch:typeof fetch; store:Store | null;
  askLogin:(message:string) => void;   // 로그인 팝업(user/account askLogin — 받기 전이면 받고 연다)
  share?:(data:{ title:string; text:string; url:string }) => Promise<void>;   // navigator.share(없으면 복사)
  copy?:(text:string) => Promise<void>;   // navigator.clipboard.writeText
  busStops?:(leg:unknown) => readonly string[] | null;   // 버스 구간의 정류장 이름(본체 — 버스 층 journeyStops · 자료를 아직 못 받았으면 null)
}
const CHANGE = { 'X-Requested-With': 'syung', 'Content-Type': 'application/json' };   // 서버가 바꾸는 요청에서 확인하는 머리말
const API = './api/ride/share';
const ARRIVAL_RETRY_MS = [5_000, 15_000, 30_000, 60_000, 60_000, 60_000];   // 도착 PUT 이 잠깐 실패하면 다시 보낼 간격(약 4분 — 그 뒤는 서버가 시각으로 끝낸다)

export function createRideShareSend({ fetch: request, store, askLogin, share, copy, busStops = () => null }:RideShareDeps) {
  let state:ShareState = { shown: false, stage: 'off', open: false, note: null, url: null, expiresAt: null, route: null, login: false };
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
  // 도착(arrived — 한 타고 가기에 한 번 · ended 가 되돌린다): 알렸으면 hold · 자리 PUT 을 더 보내지 않는다.
  //  pending: 만드는 중(POST)에 도착 — 그 누름(attempt)이 만든 바로 뒤 같은 차례에 보낼 본문(카드가 닫혀도 · ended(true) 가 지우지 않는다)
  //  arrivalTry: 다시 보내기 번호(새 POST · ended(false) 가 올려 남은 다시 보내기를 멈춘다)
  let arrival = false, pending:{ attempt:number; body:ShareBody } | null = null, arrivalTry = 0;
  let arrivalTimer:ReturnType<typeof setTimeout> | undefined;
  let inflight:Promise<unknown> = Promise.resolve();   // 보내는 중인 자리 PUT(sync) — 도착 PUT 은 그 답 뒤에 나간다
  // 공유를 만들고 · 끄는 요청 줄(POST · DELETE) — 하나씩 차례로. 새 POST 는 앞선 POST 의 답 · 그 뒤 정리 DELETE · 앞선 끄기가 다 끝난 뒤에만 나간다
  //  (늦게 닿은 DELETE 나 늦게 온 옛 POST 의 정리가 방금 만든 공유를 끄지 않게)
  let queue:Promise<unknown> = Promise.resolve();
  let attempt = 0;   // 공유 만들기 누름 번호(늦게 끝난 옛 누름이 새 누름의 상태를 바꾸지 않게)
  let reopen = false;   // 로그인하고 돌아옴(back) — 단추가 보이게 되면 묻는 표를 다시 연다
  // 버스 정류장 이름을 실은 길(lib withBusStops) — 같은 길(배열)이면 실은 배열도 그대로 둔다(같은 배열 = 같은 길이라 PUT 을 다시 보내지 않는다).
  //  이름이 빠진 버스 구간만 부를 때마다 다시 채운다 — 버스 자료가 늦게 와 이름이 새로 잡히면 그때 한 번 새 배열(PUT 한 번 · 일부만 채워졌어도 나머지를 다음에)
  //  ride() 뿐 아니라 보내기 직전(sync · start)에도 부른다(리뷰 p2eh — 이어 가기 기록이 다음 단계까지 안 바뀌면 그동안 빠진 채 나갔다)
  let stopsFor:readonly unknown[] | null = null, stopsLegs:readonly unknown[] = [];
  const withStops = (next:ShareRide):ShareRide => {
    const legs = next.plan.legs;
    if (legs !== stopsFor && legs !== stopsLegs) { stopsFor = legs; stopsLegs = legs; }
    stopsLegs = withBusStops(stopsLegs, busStops);
    return stopsLegs === legs ? next : { ...next, plan: { ...next.plan, legs: stopsLegs } };
  };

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
    const saved = readShareSaved(safeRead(), Date.now() / 1000);
    if (enabled && mine?.expiresAt && ride) {
      if (sameRideShare(saved, mine.expiresAt, ride)) { sharedStartedMs = ride.startedMs; turnOn(saved); }
      else { drop(); save(null); }   // 다른 타고 가기의 공유 — 새 길을 묻지 않고 PUT 하지 않게 끈다
    } else if (saved) save(null);
    set({ shown: shownNow() });
    askAgain();
  }
  // 로그인 뒤 다시 묻기: 기다리던 것이 있고 단추가 보이면 한 번
  function askAgain() { if (reopen && state.shown && state.stage === 'off') { reopen = false; set({ open: true, note: null, login: false, stage: 'ask' }); } }
  // 서버 공유 끄기(답을 기다리지 않는 곳) — 차례대로 이어 붙여 POST 가 기다릴 수 있게
  const drop = () => { queue = queue.then(() => call('DELETE')); };
  const safeRead = () => { try { return store?.getItem(SHARE_SAVE_KEY) ?? null; } catch { return null; } };

  // 도착 PUT: 요청 줄에서 앞선 PUT 의 답 뒤에 한 번 — 200 이면 끝 · 404 · 401 이면 서버가 이미 끝냈다 · 400 은 다시 해도 같다 · 그 밖(끊김 · 5xx · 429)은 간격을 두고 다시
  //  putArrival 은 줄의 한 차례 안에서 부른다(공유를 만든 차례면 그 차례에서 바로) · 다시 보내기는 줄 끝에 새 차례로
  async function putArrival(body:ShareBody, mine:number, tries:number) {
    await inflight;
    const answer = await call('PUT', body);
    if (answer.status === 200 || answer.status === 400) return;
    if (answer.status === 404 || answer.status === 401) { if (state.stage === 'on') { turnOff(); set({ open: false }); } return; }
    const wait = ARRIVAL_RETRY_MS[tries];
    if (wait !== undefined && mine === arrivalTry) {
      arrivalTimer = setTimeout(() => { if (mine === arrivalTry) queue = queue.then(() => putArrival(body, mine, tries + 1)); }, wait);
    }
  }
  function sendArrival(body:ShareBody) {
    const mine = ++arrivalTry;
    queue = queue.then(() => putArrival(body, mine, 0));
  }
  const stopArrival = () => { arrivalTry++; clearTimeout(arrivalTimer); arrivalTimer = undefined; };

  // 공유 중이면 바뀐 자리 · 길을 PUT — 보내는 중에 또 바뀌면 끝난 뒤 한 번 더.
  //  remind: 1분 알림 · 붙들기 다시(같은 자리여도 보낸다) — 보내는 중이면 그 요청이 알림을 겸한다
  //  붙들기를 풀었으면(holdOn false) 풀기 PUT 한 번(release due)만 보내고 그 뒤로는 자리가 바뀌어도 안 보낸다
  async function sync(remind = false) {
    if (state.stage !== 'on' || !ride || !spot || arrival) return;   // 도착을 알렸으면 더 안 보낸다(sendArrival 몫)
    if (!holdOn && release === 'sent') return;
    ride = withStops(ride);
    const key = shareSpotKey(spot), legs = ride.plan.legs, releasing = !holdOn;
    if (!remind && !releasing && key === sentKey && legs === sentLegs) return;
    if (sending) { if (!remind || sendingHold === releasing) again = true; return; }   // 보내는 중인 PUT 의 hold 가 지금과 다르면 겸할 수 없다 — 끝난 뒤 한 번 더
    sending = true; sendingHold = !releasing; sentKey = key; sentLegs = legs;
    const put = call('PUT', shareBody(ride, spot, !releasing));
    inflight = put;
    const answer = await put;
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
      ride = next && withStops(next);
      if (next && !checked && !checking) void check();
      set({ shown: shownNow(), route: next && shareRoute(next) });
      askAgain();
      void sync();
    },
    // 붙들기(앱 — 잠금 중 판정: 탈 역에서 멀어지면 false · 다시 붙들면 true · 웹은 부르지 않아 늘 true)
    holding(on:boolean) {
      if (on === holdOn || (on && arrival)) return;   // 도착을 알렸으면(알리는 중이어도) 다시 붙들지 않는다 — 끝(ended)까지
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
    // 도착(앱 — 도착 카드 · 숨은 채 도착한 done 카드도): 붙들기를 풀고 지금 자리를 hold:false · arrived:true 로 한 번(이미 풀었어도).
    //  공유 중 · 만드는 중이 아니면 아무것도 안 한다 · 한 타고 가기에 한 번(ended 가 되돌린다)
    arrived() {
      if ((state.stage !== 'on' && state.stage !== 'making') || arrival || !ride || !spot) return;
      arrival = true; holdOn = false; release = 'sent';
      clearInterval(holdTimer); holdTimer = undefined;
      const body = shareBody(ride, spot, false, true);
      if (state.stage === 'on') sendArrival(body);
      else pending = { attempt, body };   // 만든 바로 뒤 같은 차례에서(start)
    },
    // 지금 자리(ui/ride_along legState — 그릴 때마다 · 끝나면 null)
    leg(next:RideLegState | null) {
      spot = next;
      if (state.shown !== shownNow()) set({ shown: shownNow() });
      askAgain();
      void sync();
    },
    // 카드에서 타고 가기를 끝냄(ui/ride_along ended) · 「다른 길 찾기」로 멈춤(본체 detour) · 로그아웃: 도착이 아니면 서버 공유도 끈다
    ended(arrived:boolean) {
      if (state.stage === 'on' && !arrived) { stopArrival(); drop(); }   // 도착이면 남은 도착 PUT 은 그대로 간다
      ride = null; spot = null; reopen = false; arrival = false;
      if (!arrived) pending = null;   // 도착으로 닫힌 카드면 만드는 중인 공유에 도착을 그대로 보낸다
      turnOff();
      set({ shown: false, open: false, note: null, route: null, login: false });
    },
    // 단추: 꺼졌으면 묻기 · 공유 중이면 공유 중 창
    press() { set({ open: true, note: null, login: false, stage: state.stage === 'off' ? 'ask' : state.stage }); },
    // 닫기: 묻는 중이면 꺼짐. 만드는 중이면 그 누름을 버린다(attempt — 답이 와도 켜지 않고 만든 공유는 start 가 DELETE · 휴대폰 공유 창도 안 뜬다)
    close() {
      if (state.stage === 'making') attempt++;
      set({ open: false, note: null, login: false, stage: state.stage === 'ask' || state.stage === 'making' ? 'off' : state.stage });
    },
    // 로그인 안내 표의 [로그인]: 로그인 창으로(로그인하고 돌아오면 묻는 표를 다시 열도록 표시를 남긴다 — back)
    login() {
      try { store?.setItem(SHARE_LOGIN_KEY, String(Date.now())); } catch { /* 못 쓰면 돌아와서 단추를 다시 누르면 된다 */ }
      set({ open: false, login: false });
      askLogin(SHARE_LOGIN.text);
    },
    // 로그인하고 돌아옴(웹 본체 — user/account 의 syung:login · 앱 — 지도 화면에 돌아왔을 때 로그인돼 있으면): [로그인]을 눌러 나갔었으면(10분 안) 묻는 표를 다시 연다
    back() {
      let at = NaN;
      try { at = Number(store?.getItem(SHARE_LOGIN_KEY)); store?.removeItem(SHARE_LOGIN_KEY); } catch { /* 표시 없음 */ }
      if (!(Date.now() - at < 10 * 60_000)) return;
      reopen = true;
      askAgain();
    },
    async start() {
      if (state.stage !== 'ask' || !ride || !spot) return;
      ride = withStops(ride);
      set({ stage: 'making', note: null });
      stopArrival();   // 앞선 공유의 도착 다시 보내기는 여기서 멈춘다(이미 줄에 선 한 번은 이 POST 앞에 나간다 — 같은 회원 PUT 이 새 공유에 닿지 않게)
      const mine = ++attempt, startedMs = ride.startedMs, pressRide = ride, pressSpot = spot;   // 이 누름 · 이 공유를 켠 타고 가기 · 누른 때 길과 자리
      // 이 누름이 만드는 사이 도착했나 — 그러면 카드가 닫히거나(ended(true)) 자리를 비워도(앱 leg(null)) 누른 때 길 · 자리로 만들고 도착을 알린다
      const arriving = () => pending?.attempt === mine;
      // 기다리는 사이 끝났거나(ended) 다른 타고 가기 · 다른 누름으로 바뀌었나(함수로 — await 너머라 매번 다시 읽는다)
      const gone = () => attempt !== mine || (!arriving() && (state.stage !== 'making' || !ride || !spot || ride.startedMs !== startedMs));
      const giveUp = () => { if (attempt === mine && state.stage === 'making') set({ stage: 'off', open: false }); };   // 뒤 누름의 「만드는 중」은 건드리지 않는다
      // 줄의 한 차례: POST → (끝났거나 바뀌었으면) 만든 공유 정리 DELETE · 아니면 켜기까지 한 번에.
      //  정리는 줄 안에서 바로 — 줄 끝에 붙이면 뒤에 선 새 POST 다음에 나가 그 공유를 끈다
      const turn = queue.then(async () => {
        if (ride) ride = withStops(ride);
        const postRide = arriving() ? pressRide : ride, postSpot = arriving() ? pressSpot : spot;
        if (gone() || !postRide || !postSpot) { giveUp(); return; }   // 보내지 않는다
        const hold = holdOn, answer = await call('POST', shareBody(postRide, postSpot, hold)), made = answer.status === 201 ? readShareMade(answer.body) : null;
        if (gone()) { if (made) await call('DELETE'); giveUp(); return; }   // 새 길을 켜지 않은 채 공유하지 않게
        if (arriving() && pending) {   // 만드는 사이 도착 — 같은 차례에서 바로 도착 PUT(카드가 닫혔으면 켜지 않고 알리기만)
          const body = pending.body;
          pending = null;
          if (!made) { if (state.stage === 'making') set({ stage: 'off', shown: shownNow(), note: shareErrorText(answer.status, answer.code) }); return; }
          if (state.stage === 'making') { sharedStartedMs = startedMs; save({ ...made, startedMs: startedMs ?? null }); turnOn(made); }
          await putArrival(body, ++arrivalTry, 0);
          return;
        }
        if (!ride) { giveUp(); return; }
        // POST 에 실은 hold 와 지금 붙들기가 다르면(답을 기다리는 사이 holding 이 바뀜) 같은 자리여도 지금 붙들기로 바로 다시 보낸다(리뷰 #304)
        if (made && spot) { if (!hold && !holdOn) release = 'sent'; sharedStartedMs = startedMs; save({ ...made, startedMs: startedMs ?? null }); sentKey = shareSpotKey(spot); sentLegs = ride.plan.legs; turnOn(made); void sync(hold !== holdOn); return; }
        if (answer.code === 'login' || answer.status === 401) { set({ stage: 'off', open: true, login: true, note: null }); return; }   // 창은 두고 로그인 안내(login)
        if (answer.code === 'not_found') enabled = false;   // 기능이 꺼졌다 — 창은 안내를 보여 주고, 닫으면 단추도 없다
        set({ stage: 'off', shown: shownNow(), note: shareErrorText(answer.status, answer.code) });
      });
      queue = turn;
      await turn;
    },
    // 휴대폰 공유 창(누름 안에서 — 휴대폰 공유 창은 누름이 있어야 뜬다): 공유 창 → 안 되면 복사 → 그것도 안 되면 창 안 링크 글을 직접 복사.
    //  auto: 「표 끊고 공유」로 링크를 만든 바로 뒤 한 번 띄워 보기(2026-12-09 공유 창 C 안) — 링크 요청을 기다린 뒤라 누름이 풀려
    //  공유 창이 막힐 수 있다(NotAllowedError · 공유 창 없음). 그땐 조용히 남는 표에 머문다 — 복사하지 않고 안내도 없이 [다시 보내기]를 누르면 된다
    async send(auto = false) {
      const url = state.url;
      if (!url) return;
      if (share) {
        try { await share({ ...SHARE_TEXT, url }); return; }
        catch (error) { if (auto || (error instanceof DOMException && error.name === 'AbortError')) return; }   // 띄워 보기 실패 · 사용자가 공유 창을 닫음
      }
      if (auto) return;
      try { if (!copy) throw Error('복사 없음'); await copy(url); set({ note: tr('링크를 복사했어요') }); }
      catch { set({ note: SHARE_COPY_BY_HAND }); }
    },
    async stop() {
      if (state.stage !== 'on') return;
      const answer = await call('DELETE');
      if (answer.status === 204 || answer.status === 404 || answer.status === 401) { turnOff(); set({ open: false }); }
      else set({ note: tr('공유를 끄지 못했어요. 다시 눌러 주세요.') });
    },
  };
}
export type RideShareSend = ReturnType<typeof createRideShareSend>;
