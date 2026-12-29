// 타고 가기 기록(2026-11-11 계획서 D2 · D3 — 개발자 회원만 · 2026-11-26 C안 「로그인 안 해도」는 2026-12-01 사용자 결정으로 되돌림):
// 개발자 회원이 「이 길로 출발」 ~ 도착 · ✕ 동안 GPS · 타고 가기 판정 · 가속도 센서를 기기(localStorage)에 먼저 쌓고 15초마다
// POST /api/me/rides 로 보낸다 — 지하 · 터널에서 끊겨도 잃지 않게(관리 화면 디버깅과 같은 방식).
// 개발자 회원이 아니면(로그인 안 함 포함) 쌓지도 보내지도 않고, 기기에 쌓여 있던 기록과 옛 기기 id 는 지운다. 기기 id 는 더 만들지 않는다.
// 사건 모양은 서버 services/debug.py clean_event(디버깅 기록과 같은 칸 + judge{state} · answer{answer}) — 서버가 source "map" 을 붙인다.
// 본체가 지도를 다 그린 뒤 이 파일을 받아 하나만 만들고, 개발자 회원인지는 user/account.mts 가 알려 준다(setDeveloper) — 개발자만 센서 권한을 묻고 [탔음] [안 탔음] 을 보인다.
// 앱 지도 모드(2026-12-03)는 앱이 다리 rideLogDeveloper 로 개발자라고 알릴 때 만들고, 보내기만 앱에 맡긴다(bridgeSender — 웹뷰는 운영에 POST 를 못 하고 토큰도 없다).
// 가짜 GPS 로 탄 기록(2026-12-03 사용자 「가짜 표시 붙여서 남겨줘」)도 기록하되 사건마다 fakeGps:true 를 싣는다(서버가 탑승에 그 표시를 붙인다). 실제 GPS 기록에는 싣지 않는다.
//  표시는 사건을 쌓는 그 순간 가짜 GPS 패널이 켜져 가짜 위치를 보내는 중일 때만 — ?fakegps=1 페이지여도 패널이 꺼져 있으면 진짜 위치라 싣지 않는다(2026-12-08 #294 조사 · 진짜 탑승에 붙던 것)
// 브라우저 것(저장소 · fetch · 시계 · 센서)은 넘겨받아 Node 시험이 그대로 돌린다.

export type RideLogMode = 'subway' | 'bus';
export type RideAnswer = 'rode' | 'not_rode';
// 사건마다 붙일 수 있는 탈 것 칸(서버 TEXT 칸 가운데 지도가 아는 것)
export interface RideLogInfo { mode:RideLogMode; line?:string | null; train?:string | null; routeId?:string | null; routeName?:string | null; vehicle?:string | null; station?:string | null }
// 찾은 길 전체의 출발 · 도착 이름(화면에 보인 그대로 — 2026-12-03 관리 화면 탑승 제목 「출발 → 도착」) · 시작 사건(start)에만 싣는다(서버가 60자로 자른다)
export interface RideLogEnds { origin?:string | null; dest?:string | null }
export interface RideJudgeExtra { note?:string | null; always?:boolean }
export interface RideLogEvent extends Record<string, unknown> { kind:string; mode:RideLogMode; ride:string; t:number }
export interface RideLog {
  // 「이 길로 출발」 누름 안에서 부른다(아이폰은 누르는 순간에만 센서 권한을 물을 수 있다 — 개발자 회원만 센서를 켠다)
  //  startedMs: 출발한 때 — 탑승 번호(map-<ms>)가 된다. 이어 가기가 같은 값을 넘겨 한 탑승으로 묶인다
  begin(info:RideLogInfo, ends?:RideLogEnds, startedMs?:number):void;
  // 타는 중인데 기록이 없을 때(새로고침 · 앱 웹뷰 다시 뜸 — 기록기가 타고 가기보다 늦게 생긴다) 같은 탑승 번호로 이어 적는다: 첫 줄은 start 대신 mark 「이어 가기」
  resume(info:RideLogInfo, ends:RideLogEnds, startedMs:number):void;
  setDeveloper(on:boolean):void;   // 개발자 회원인가(user/account.mts 가 /api/me 를 받을 때마다) — 켜면 쌓인 것을 보내고, 끄면 타는 중 기록을 끝내고 기기에 쌓인 것을 지운다
  readonly developer:boolean;
  gps(coords:{ latitude:number; longitude:number; accuracy:number; speed?:number | null; heading?:number | null }):void;
  // 같은 state · 같은 지켜보는 차(vehicle)를 연달아 받으면 한 번만 남긴다 — 차가 비면(잠깐 못 봄) 새 줄로 보지 않는다.
  //  note 는 그때 근거 한 줄(새 줄일 때만 실린다) · always 는 거르지 않고 남긴다(놓친 순간 — 놓친 차 번호가 지켜보던 줄과 같아도)
  judge(state:string, info:RideLogInfo, extra?:RideJudgeExtra):void;
  answer(value:RideAnswer, info:RideLogInfo):void;
  end(note:string, info:RideLogInfo):void;   // 도착 · 그만둠 — 센서를 끄고 남은 것을 바로 보낸다
  forgetHere():void;   // 위치 동의 철회: 아직 보내지 않은 기록의 좌표를 메모리 · 기기에서 비운다(좌표 없는 칸은 남는다)
  flush():Promise<void>;   // 쌓인 것을 지금 보낸다(다시 연결 · 화면을 숨길 때)
  close():void;   // 센서 · 보내기를 멈춘다(쌓인 것은 기기에 둔다 — 개발자 회원으로 다시 만들면 보낸다)
  readonly recording:boolean;
  readonly answered:RideAnswer | null;   // 이번 탑승에서 마지막으로 누른 정답(카드에 눌림 표시)
}

export const RIDE_LOG_KEY = 'syung-dev-ride-log';   // 기기에 쌓아 둔 사건 줄
export const LEGACY_DEVICE_KEY = 'syung-ride-device';   // 옛 익명 기기 id(2026-11-26 ~ 12-01) — 더 만들지 않고 개발자가 아니면 지운다
export const FLUSH_MS = 15000, MOTION_MS = 5000, GPS_GAP_MS = 4500, GPS_KEEP_MS = 15000;
export const MAX_QUEUE = 4000;   // 기기에 둘 사건 수 상한(넘으면 오래된 것부터 — 센서 묶음 약 3 KB × 4000 은 저장소 한도를 넘으니 저장 실패면 메모리에만)
const RIDE_URL = './api/me/rides';
const CHANGE = {'X-Requested-With': 'syung', 'Content-Type': 'application/json'};   // 서버가 바꾸는 요청에서 확인하는 머리말

// ---- 보내기 줄: 한 번에 500개 · 센서 묶음은 40개까지 — 본문 1 MB 상한 안에(관리 화면 debug_data.mts batchSize 와 같은 값)
export function batchSize(queue:readonly { kind:string }[]):number {
  let size = 0, moves = 0;
  for (const event of queue) { if (size >= 500 || (event.kind === 'motion' && ++moves > 40)) break; size++; }
  return size;
}
// 보낸 결과 → 보낸 묶음을 줄에서 뺄까. 200 · 400(고칠 수 없는 묶음) · 413(너무 큼)은 빼고, 429(너무 잦음 · 하루 합계 넘음) · 503 · 끊김은 다음에 다시(401 · 403 은 아래에서 멈춘다)
export const dropAfter = (status:number):boolean => (status >= 200 && status < 300) || status === 400 || status === 413;

// ---- 가속도 센서: 0.1초 칸 평균 → [칸 시각, 값 9개(없으면 null)] · 5초마다 한 사건에 140칸까지(서버 상한 1500개 = 150칸)
export interface MotionCell { slot:number; sum:number[]; n:number[] }
export const closeCell = (cell:MotionCell):(number | null)[] =>
  [cell.slot, ...cell.sum.map((total, index) => cell.n[index] ? Math.round(total / cell.n[index]! * 100) / 100 : null)];
export function motionChunks(bins:readonly (number | null)[][], base:number):(number | null)[][] {
  const chunks:(number | null)[][] = [];
  for (let index = 0; index < bins.length; index += 140) chunks.push(bins.slice(index, index + 140).flatMap(([slot, ...values]) => [(slot as number) - base, ...values]));
  return chunks;
}
// devicemotion 한 번 → 값 9개(중력 포함 가속 x y z, 중력 뺀 가속 x y z, 회전 α β γ)
interface Triple { x?:number | null; y?:number | null; z?:number | null }
interface Turn { alpha?:number | null; beta?:number | null; gamma?:number | null }
export interface MotionLike { accelerationIncludingGravity?:Triple | null; acceleration?:Triple | null; rotationRate?:Turn | null }
export function motionValues(event:MotionLike):(number | null | undefined)[] {
  const gravity = event.accelerationIncludingGravity ?? {}, linear = event.acceleration ?? {}, turn = event.rotationRate ?? {};
  return [gravity.x, gravity.y, gravity.z, linear.x, linear.y, linear.z, turn.alpha, turn.beta, turn.gamma];
}

// 탈 것 칸 → 사건 칸(빈 값은 싣지 않는다)
function infoFields(info:RideLogInfo):Record<string, string> {
  const fields:Record<string, string> = {};
  for (const key of ['line', 'train', 'routeId', 'routeName', 'vehicle', 'station'] as const) { const value = info[key]; if (value) fields[key] = value; }
  return fields;
}

// 위치 동의 철회: 위치 사건(gps)은 빼고 나머지 사건에서는 붙여 둔 좌표만 지운다 — 사건은 그 자리에서 고친다(보내는 중인 묶음과 같은 것으로 알아보게)
function withoutSpots(events:RideLogEvent[]):RideLogEvent[] {
  const rest = events.filter(event => event.kind !== 'gps');
  for (const event of rest) { delete event.lat; delete event.lng; delete event.acc; }
  return rest;
}
// 기록기가 없을 때(아직 안 만듦 · 401 로 떼어 냄) 기기에 쌓인 글만 비운다
export function forgetRideLogHere(storage:RideLogDeps['storage']):void {
  try {
    const list:unknown = JSON.parse(storage?.getItem(RIDE_LOG_KEY) ?? 'null');
    if (Array.isArray(list)) storage?.setItem(RIDE_LOG_KEY, JSON.stringify(withoutSpots(list as RideLogEvent[])));
  } catch { /* 깨진 글 · 막힌 저장소 */ }
}

export interface RideLogDeps {
  storage:{ getItem(key:string):string | null; setItem(key:string, value:string):void; removeItem?(key:string):void } | null;
  send(url:string, init:{ method:'POST'; credentials:'same-origin'; headers:Record<string, string>; body:string }):Promise<{ status:number }>;
  now():number;
  every(run:() => void, ms:number):() => void;   // 되풀이 걸기 → 끄기
  online():boolean;
  // 센서: 권한 묻기(아이폰만 함수가 있다 — 없으면 null) · 듣기 걸기 → 끄기. 센서가 없는 기기는 listen 이 null
  askMotion:(() => Promise<string>) | null;
  listenMotion:((on:(event:MotionLike) => void) => () => void) | null;
  forbidden?():void;   // 401 · 403 — 서버가 개발자 회원만 받는다. 기록을 그만둔다
  fakeGps?:() => boolean;   // 지금 가짜 위치를 보내는 중인가(가짜 GPS 패널 켬) — 참인 동안 쌓는 사건에 fakeGps:true
}

export function createRideLog(deps:RideLogDeps):RideLog {
  const load = ():RideLogEvent[] => { try { const raw = deps.storage?.getItem(RIDE_LOG_KEY); const list:unknown = raw ? JSON.parse(raw) : []; return Array.isArray(list) ? list as RideLogEvent[] : []; } catch { return []; } };
  let queue = load(), sending = false, stopped = false;   // 쌓인 것은 개발자 회원으로 알려진 뒤에만 보낸다(setDeveloper)
  const save = () => { try { deps.storage?.setItem(RIDE_LOG_KEY, JSON.stringify(queue)); } catch { /* 저장소가 차거나 막힘: 메모리에만 두고 보낸다 */ } };
  let ride:string | null = null, lastState = '', lastVehicle = '', answered:RideAnswer | null = null, gpsAt = 0, developer = false;
  let generation = 0;   // 기록을 지울 때마다 올린다 — 보내는 도중에 지우고 새로 쌓였으면, 늦게 온 옛 응답이 새 큐를 건드리지 않게
  let lastFix:{ t:number; lat:number; lng:number; acc:number } | null = null;
  const motion:{ bins:(number | null)[][]; cur:MotionCell | null; off:(() => void) | null; turn:number } = {bins: [], cur: null, off: null, turn: 0};
  let flushOff:(() => void) | null = null, motionOff:(() => void) | null = null;

  function push(kind:string, info:RideLogInfo, extra:Record<string, unknown> = {}) {
    if (!ride || stopped || !developer) return;
    const t = deps.now(), event:RideLogEvent = {kind, mode: info.mode, ride, t, ...infoFields(info), ...extra, ...(deps.fakeGps?.() ? {fakeGps: true} : {})};
    // 센서 · 판정 · 정답에도 15초 안의 마지막 위치를 붙인다(디버깅 기록과 같게 — 지하에서 위치가 끊긴 때를 알 수 있게)
    if (kind !== 'gps' && lastFix && t - lastFix.t < GPS_KEEP_MS) Object.assign(event, {lat: lastFix.lat, lng: lastFix.lng, acc: lastFix.acc});
    queue.push(event);
    if (queue.length > MAX_QUEUE) queue = queue.slice(queue.length - MAX_QUEUE);
    save();
  }
  async function flush() {
    if (sending || stopped || !developer || !queue.length || !deps.online()) return;
    sending = true;
    const batch = queue.slice(0, batchSize(queue)), startedIn = generation;
    try {
      const reply = await deps.send(RIDE_URL, {method: 'POST', credentials: 'same-origin', headers: CHANGE, body: JSON.stringify({events: batch})});
      if (startedIn !== generation) return;   // 보내는 사이 기록이 지워졌다 — 이 응답은 새 큐와 상관없다
      // 401 · 403: 서버는 개발자 회원만 받는다
      if (reply.status === 401) { quit(); deps.forbidden?.(); return; }   // 로그인이 끝났다 — 더 보내지 않는다(쌓인 것은 다음 로그인 때)
      if (reply.status === 403) { quit(); queue = []; save(); deps.forbidden?.(); return; }   // 개발자가 아니다 — 받아 줄 곳이 없으니 기기 기록도 지운다
      if (dropAfter(reply.status)) { const sent = new Set(batch); queue = queue.filter(event => !sent.has(event)); save(); }   // 차례로 세지 않는다 — 보내는 사이 철회로 위치 사건이 빠졌을 수 있다
    } catch { /* 끊김: 다음 차례에 다시 */ } finally { sending = false; }
    if (!ride && !queue.length) { flushOff?.(); flushOff = null; }   // 다 보냈고 타고 가기도 끝났다 — 다음 출발까지 쉰다
  }
  const flushing = () => { flushOff ??= deps.every(() => { void flush(); }, FLUSH_MS); };

  // ---- 센서
  let infoNow:RideLogInfo = {mode: 'subway'};
  function closeBin() { if (motion.cur) motion.bins.push(closeCell(motion.cur)); motion.cur = null; }
  function sendMotion(all = false) {
    if (all) closeBin();
    if (!ride || !motion.bins.length) return;
    for (const chunk of motionChunks(motion.bins, deps.now())) push('motion', infoNow, {m: chunk});
    motion.bins = [];
  }
  function onMotion(event:MotionLike) {
    const slot = Math.floor(deps.now() / 100) * 100, values = motionValues(event);
    if (!motion.cur || motion.cur.slot !== slot) { closeBin(); motion.cur = {slot, sum: values.map(() => 0), n: values.map(() => 0)}; }
    const cell = motion.cur;
    values.forEach((value, index) => { if (typeof value === 'number' && Number.isFinite(value)) { cell.sum[index]! += value; cell.n[index]!++; } });
  }
  function startMotion() {
    const listen = deps.listenMotion;
    if (!listen || !developer) return;   // 센서는 개발자 회원만(다른 사람에게는 권한을 묻지 않는다)
    const turn = ++motion.turn;
    const on = () => {
      if (turn !== motion.turn || !ride || !developer) return;   // 그사이 끝냈거나 개발자 회원이 아니게 됐다
      motion.off = listen(onMotion);
      motionOff = deps.every(() => sendMotion(), MOTION_MS);
    };
    if (!deps.askMotion) { on(); return; }
    // 아이폰: 누름 안에서 바로 물어야 한다 — 이 함수는 「이 길로 출발」 누름에서 기다림 없이 불린다
    deps.askMotion().then(answer => { if (answer === 'granted') on(); }, () => { /* 거절 · 누름 밖: 센서 없이 GPS · 판정만 */ });
  }
  function stopMotion() {
    motion.turn++;
    if (motion.off) { motion.off(); motion.off = null; sendMotion(true); }
    motionOff?.(); motionOff = null;
    motion.bins = []; motion.cur = null;
  }
  function quit() {
    stopMotion();
    flushOff?.(); flushOff = null;
    ride = null; stopped = true;
  }

  function open(kind:'start' | 'mark', info:RideLogInfo, ends:RideLogEnds, startedMs:number, extra:Record<string, unknown> = {}) {
    if (stopped || !developer) return;   // 개발자 회원이 아니면 기록하지 않는다
    if (ride) log.end('다시 출발', infoNow);
    ride = `map-${startedMs}`; lastState = ''; lastVehicle = ''; answered = null; gpsAt = 0; infoNow = info;
    startMotion();   // 맨 먼저(누름 안에서 권한 묻기)
    const names:Record<string, string> = {};
    for (const key of ['origin', 'dest'] as const) { const name = ends[key]?.trim(); if (name) names[key] = name; }
    push(kind, info, {...names, ...extra});
    flushing();
  }

  const log:RideLog = {
    begin(info, ends = {}, startedMs = deps.now()) { open('start', info, ends, startedMs); },
    resume(info, ends, startedMs) { open('mark', info, ends, startedMs, {note: '이어 가기'}); },
    gps(coords) {
      if (!ride) return;
      const t = deps.now();
      lastFix = {t, lat: coords.latitude, lng: coords.longitude, acc: coords.accuracy};
      if (t - gpsAt < GPS_GAP_MS) return;   // 5초에 한 점
      gpsAt = t;
      push('gps', infoNow, {lat: coords.latitude, lng: coords.longitude, acc: coords.accuracy,
        ...(typeof coords.speed === 'number' && Number.isFinite(coords.speed) ? {speed: coords.speed} : {}),
        ...(typeof coords.heading === 'number' && Number.isFinite(coords.heading) ? {heading: coords.heading} : {})});
    },
    judge(state, info, extra = {}) {
      infoNow = info;
      if (!ride) return;
      const vehicle = info.vehicle ?? '';
      if (!extra.always && state === lastState && (!vehicle || vehicle === lastVehicle)) return;
      lastState = state; lastVehicle = vehicle;
      const note = extra.note?.trim();
      push('judge', info, note ? {state, note} : {state});
    },
    answer(value, info) {
      if (!ride) return;
      answered = value;
      push('answer', info, {answer: value});
      void flush();   // 누른 것은 바로 보낸다(못 보내면 다음 차례에)
    },
    end(note, info) {
      if (!ride) return;
      stopMotion();
      push('end', info, {note});
      ride = null; lastFix = null;
      void flush();
    },
    // 개발자 회원이 아니게 되면(로그아웃 · 처음부터 아님) 센서 · 묶음 타이머 · 기다리던 권한 답을 바로 버리고(stopMotion 이 turn 을 올린다)
    // 타는 중 기록을 끝내고 기기에 쌓인 기록과 옛 기기 id 를 지운다. 개발자 회원이면 지난번에 못 보낸 것을 보낸다
    setDeveloper(on) {
      developer = on;
      if (on) { if (queue.length) flushing(); return; }
      stopMotion();
      flushOff?.(); flushOff = null;
      ride = null; lastFix = null; queue = []; generation++;
      try { deps.storage?.removeItem?.(RIDE_LOG_KEY); deps.storage?.removeItem?.(LEGACY_DEVICE_KEY); } catch { /* 막힌 저장소 */ }
    },
    forgetHere() {
      lastFix = null;
      if (!queue.length) return;
      queue = withoutSpots(queue);
      try { deps.storage?.removeItem?.(RIDE_LOG_KEY); } catch { /* 막힌 저장소 */ }   // 새로 적지 못해도 옛 좌표는 남지 않게
      save();
    },
    get developer() { return developer; },
    flush,
    close: quit,
    get recording() { return !!ride; },
    get answered() { return answered; },
  };
  return log;
}

// 앱 지도 모드의 보내기: 묶음을 id 와 함께 앱에 넘기고(다리 rideLogSend) 앱의 답(rideLogSent → answered)을 HTTP 상태로 돌려준다.
// 답이 APP_REPLY_MS 안에 안 오면(옛 앱 · 웹뷰 다시 읽음) 연결 실패(0)로 보고 다음 차례에 다시 보낸다 — 늦게 온 답은 버린다
export const APP_REPLY_MS = 30000;
export interface BridgeSender { send:RideLogDeps['send']; answered(id:string, status:number):void }
export function bridgeSender(post:(id:string, events:unknown[]) => void, wait:(run:() => void, ms:number) => () => void = (run, ms) => { const timer = setTimeout(run, ms); return () => clearTimeout(timer); }):BridgeSender {
  const pending = new Map<string, (status:number) => void>();
  let count = 0;
  return {
    send(_url, init) {
      const id = `ride-log-${Date.now().toString(36)}-${++count}`;
      const body:unknown = JSON.parse(init.body), events = typeof body === 'object' && body !== null && Array.isArray((body as { events?:unknown }).events) ? (body as { events:unknown[] }).events : [];
      return new Promise(done => {
        const stop = wait(() => finish(0), APP_REPLY_MS);
        function finish(status:number) { if (!pending.delete(id)) return; stop(); done({status}); }
        pending.set(id, finish);
        try { post(id, events); } catch { finish(0); }
      });
    },
    answered(id, status) { pending.get(id)?.(status); },
  };
}

// 브라우저에 붙인 기록기(본체가 하나만 만든다). forbidden: 401 · 403 이면 본체에서 떼어 낸다 · send: 앱 지도 모드는 bridgeSender 의 send(없으면 fetch) · fakeGps: 지금 가짜 위치를 보내는 중인가(가짜 GPS 패널 켬)
type AskingMotion = typeof DeviceMotionEvent & { requestPermission?:() => Promise<string> };
export function browserRideLog(forbidden?:() => void, send:RideLogDeps['send'] = (url, init) => fetch(url, init), fakeGps:() => boolean = () => false):RideLog {
  let storage:RideLogDeps['storage'] = null;
  try { storage = localStorage; } catch { /* 막힌 저장소: 메모리에만 */ }
  const hasMotion = typeof DeviceMotionEvent !== 'undefined', ask = hasMotion ? (DeviceMotionEvent as AskingMotion).requestPermission : undefined;
  const log = createRideLog({
    storage,
    send,
    now: () => Date.now(),
    every: (run, ms) => { const timer = setInterval(run, ms); return () => clearInterval(timer); },
    online: () => navigator.onLine !== false,
    askMotion: typeof ask === 'function' ? () => ask.call(DeviceMotionEvent) : null,
    listenMotion: hasMotion ? on => { const listener = (event:DeviceMotionEvent) => on(event); addEventListener('devicemotion', listener); return () => removeEventListener('devicemotion', listener); } : null,
    forbidden,
    fakeGps,
  });
  addEventListener('online', () => { void log.flush(); });
  // 화면을 숨길 때 바로 보내되, 새로고침 · 떠나기(pagehide 가 먼저 온다)면 보내지 않는다 — 답을 못 받고 페이지가 사라져 다시 뜬 뒤 같은 묶음을 또 보낸다(서버는 겹침을 거르지 않는다). 기기에 남은 것은 다음에 뜰 때 보낸다
  let leaving = false;
  addEventListener('pagehide', () => { leaving = true; });
  addEventListener('pageshow', () => { leaving = false; });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !leaving) void log.flush(); });
  return log;
}
