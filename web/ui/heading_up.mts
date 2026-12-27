// 지도 카메라 쫓기 — 지도 돌리기와 내 위치 따라가기.
// 돌리기: 켜면 폰이 향한 쪽이 화면 위로 오게 지도를 돌린다(웹 단추 · 앱 다리 headingUp). 내 위치는 화면의 제자리에 두고 둘레만 돈다. 끄면 안 돈다.
// 따라가기(follow): 내 위치 단추가 따라가는 동안 지도 가운데를 슝(map/avatar 가 그린 자리)에 붙인다 — 위치마다 한 번에 옮기지 않고 슝과 같이 미끄러진다.
// 둘 다 프레임마다 목표 쪽으로 조금씩 다가가고 닿으면 프레임을 멈춘다(발열 — 서 있고 폰을 안 돌리면 다시 그리지 않는다).
// 다른 카메라 이동(손 · 길찾기 · 타고 가기 · 켤 때의 이동) 중에는 끊지 않고 끝나기를 기다린다.
// 기울기(2026-12-18 7단계 — 사용자 「폰 위아래로 감지해서 화면 y축도」): 돌리기가 켜진 동안 지도 기울기(pitch)가 폰 앞뒤 기울기를 따라간다 — 카메라 앱처럼 폰 기울기 그대로
//  (바닥과 평평 0 = 위에서 내려다봄 · 세울수록 지평선 쪽으로 눕는다 · 지도 상한 getMaxPitch — 기본 60 · 평면 보기 0 — 에서 멈춘다). 방향과 같은 두 번 거르기 · HOLD_DEG 떨림 쉬기. 손으로 기울이면 손으로 돌릴 때처럼 돌리기가 꺼진다. 끄면 기울기는 그 자리에 둔다
// 2026-12-18 5단계: 옛 방식(0.5초마다 8° 넘을 때만 0.3초 돌기 · 위치마다 flyTo)은 실제 폰에서 뚝뚝 끊겼다 — 재현 6초에 멈춤-출발 12번 · 한 프레임 최대 21°
import { turnDeg, wrapDeg } from '../lib/heading.mts';

// TURN_TAU · FOLLOW_TAU: 방향 · 가운데를 쫓는 빠르기(초 — 이만큼에 남은 만큼의 63%, 가운데는 슝이 미끄러지는 빠르기와 같다) · SETTLE_DEG: 이만큼 안이면 닿은 것 · STILL_M: 슝이 서 있으면 가운데에서 이만큼 안 흔들림(GPS)은 무시
// 방향은 두 번 거른다(TURN_TAU 둘 — 다듬은 목표가 갈 곳을 쫓고, 지도가 다듬은 목표를 쫓는다): 띄엄띄엄 · 떨리며 오는 값(안드로이드 초당 5번)도 각속도가 끊기지 않는다(2026-12-18 6단계)
// MAX_TURN: 한 초에 이만큼보다 빨리 돌리지 않는다(폰을 휙 돌려도 지도가 한 번에 튀지 않게)
// HOLD_DEG: 지도가 갈 곳(goal)은 센서 값이 이만큼 넘게 벗어날 때만 그만큼 끌려간다 — 손에 든 폰의 떨림(이 안)에는 지도가 쉬고(발열), 돌 때는 이만큼 뒤에서 같은 빠르기로 따라간다.
//  옛 「쉬다가 2° 넘으면 센서 값으로 출발」은 ±2° 떨림마다 출발해 6초 내내 돌았다(브라우저 재현 렌더 6 → 299번 · 2026-12-18)
// MAX_TILT: 기울기는 한 초에 이만큼까지(돌리기의 반 — 범위가 0~60 이라 휙 숙여도 한 번에 튀지 않게)
// GAP_K · GAP_MAX · GAP_FADE(2026-12-20 9단계 — 안드로이드 「회전할 때 끊김」): 첫 거르기(다듬은 목표)의 빠르기를 방향 값이 오는 간격에 맞춘다 — TURN_TAU 와 간격 × GAP_K 중 큰 것.
//  안드로이드 앱은 값이 다리에서 몰려 와(100~200ms 마다 몇 개씩) 0.08초 거르기로는 몰음마다 빨라졌다 느려졌다 했다(흉내: 프레임당 회전 흔들림 14~21% · 고르게 33ms 면 2%).
//  간격은 값 사이 빈 시간 중 큰 것을 잡고 GAP_FADE 초에 걸쳐 줄인다(몰려 온 값 사이 0ms 는 무시되게) · GAP_MAX 넘게 비면 쉬다 다시 돈 것이라 잰 간격을 버린다(멈췄다 돌 때 옛 간격으로 더 늦지 않게).
//  안드로이드에서만 켠다(pace) — 아이폰 · 다리는 1° 넘게 바뀔 때만 보내 천천히 돌면 간격이 벌어지는데, 그때 늦추면 아이폰이 이전보다 뒤처진다(리뷰 지적 · 아이폰은 9단계 전 그대로 TURN_TAU)
export const TURN_TAU = 0.08, FOLLOW_TAU = 0.25, SETTLE_DEG = 0.3, STILL_M = 3, MAX_TURN = 180, HOLD_DEG = 2, MAX_TILT = 90, GAP_K = 0.75, GAP_MAX = 0.4, GAP_FADE = 1;
// 이어 돌기(coast · 2026-12-21 11단계 — 안드로이드 실기기: 센서는 20ms 마다 고른데 웹에 닿는 간격은 26/69/235ms 로 몰렸다): 값이 늦는 동안 지도가 느려지지 않고 지금 돌던 빠르기로 이어 돈다.
//  넘치지 않게 마지막으로 온 값(goal)까지만 간다 — 지나가거나 되돌아오지 않는다. 그 값에 가까워지면 COAST_EASE 로 부드럽게 서고, 밀어 올릴 때도 지난 프레임 빠르기에서 COAST_RAMP(도/초²)씩만 올린다(몰려 온 값에 확 튀지 않게).
//  돌던 빠르기는 갈 방위가 RATE_S 동안 간 각 ÷ 시간(몰려 온 값 사이 0ms 에 흔들리지 않게 RATE_MIN_S 넘게 쌓였을 때만 새로 잰다) · COAST_S: 새 값 없이 이만큼은 같은 빠르기로 · 그 뒤로는 COAST_FADE 에 걸쳐 줄인다. 안드로이드에서만 켠다(아이폰은 그대로)
export const COAST_S = 0.15, COAST_FADE = 0.1, COAST_EASE = 0.1, COAST_RAMP = 600, RATE_S = 0.3, RATE_MIN_S = 0.1;
const EASE_MS = 300, START_ZOOM = 16, NORTH_TRIES = 6, M_PER_DEG = 111320, SETTLE_M = 0.05;
type LngLat = [number, number];
// 돌리기 · 따라가기는 프레임마다 easeTo(duration 0)라 moveend 도 프레임마다 온다(2026-12-21 18단계).
//  moveend 에 「멈췄다 — 화면 자료를 다시 훑자」를 건 곳(건물 이름 · 가게 거르기 · 버스 …)이 도는 내내 querySourceFeatures(2~3만 개) · setData · setFilter 를 되풀이해
//  안드로이드 흉내(CPU 4배)에서 그리기가 z17 24 → 50장/초 · z16 12.5 → 37장/초로 갈렸다(조회만 막은 값 · Fable 17단계 잼).
//  그 이동에는 HEADING_FRAME 표지를 싣고, afterTurn 으로 감싼 걸이는 표지가 붙은 moveend 면 TURN_QUIET_MS 동안 새 프레임이 없을 때 한 번만 돈다 —
//  계속 돌거나 걸어도(따라가기) TURN_MAX_WAIT_MS 마다는 한 번(새로 들어온 곳의 건물 이름 · 버스 정류장이 너무 늦지 않게). 손 · 다른 이동의 moveend 는 바로 넘긴다.
//  표지 없는 부름(sourcedata — 도는 중 새로 온 타일)도 기다리는 중이면 그 기다림에 합친다: 가게 거르기 setFilter → 바탕 타일 다시 짓기 → sourcedata → 다시 훑기가 도는 내내 이어졌다(18단계 잼)
export const HEADING_FRAME = 'headingFrame', TURN_QUIET_MS = 300, TURN_MAX_WAIT_MS = 2000;
// now: 시각(ms — 시험이 바꿔 낀다)
export function afterTurn(run:() => void, now:() => number = () => clock()) {
  let timer:ReturnType<typeof setTimeout> | null = null, since:number | null = null;
  const fire = () => { if (timer !== null) clearTimeout(timer); timer = null; since = null; run(); };
  const listen = (event?:object) => {
    if (!(event as Record<string, unknown> | undefined)?.[HEADING_FRAME] && timer === null) { fire(); return; }
    const at = now(); since ??= at;
    if (at - since >= TURN_MAX_WAIT_MS) { fire(); return; }
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(fire, TURN_QUIET_MS);
  };
  return Object.assign(listen, { waiting: () => timer !== null });   // waiting: 도는 것이 멈추기를 기다리는 중(다른 걸이가 이 기다림에 합칠지 본다 — bus/layer roadData)
}
interface CameraMap {
  getBearing():number; getZoom():number; isMoving():boolean; getPitch():number; getMaxPitch():number;
  getCenter?():{ lng:number; lat:number };
  project(at:LngLat):{ x:number; y:number };
  getContainer():{ clientWidth:number; clientHeight:number };
  easeTo(options:{ bearing?:number; pitch?:number; center?:LngLat; around?:LngLat; zoom?:number; duration:number }, data?:object):unknown;
  on(type:'dragstart' | 'rotatestart' | 'pitchstart', listener:(event:{ originalEvent?:unknown }) => void):unknown;
  on(type:'touchstart' | 'touchend' | 'touchcancel', listener:(event:{ originalEvent:{ targetTouches:{ length:number } } }) => void):unknown;
}
// 따라갈 자리: 슝이 그려진 곳 · 걷는 중인가(서 있으면 STILL_M 안 흔들림은 무시)
export interface FollowSpot { at:LngLat; walking:boolean }
type Frame = (run:(time:number) => void, fast:boolean) => unknown;   // fast: 지도가 도는 중(매 프레임이 좋다)
const nextFrame:Frame = run => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(() => run(Date.now()), 16);
const clock = () => typeof performance === 'object' ? performance.now() : Date.now();
const metres = (from:LngLat, to:LngLat) => Math.hypot((to[0] - from[0]) * M_PER_DEG * Math.cos(((from[1] + to[1]) / 2) * Math.PI / 180), (to[1] - from[1]) * M_PER_DEG);
// here: 내 위치(모르면 null) · paused: 지금은 돌리지 않는다(탈것 · 덮인 화면) · changed: 돌리기 켜짐이 바뀜
// follow: 따라갈 자리(따라가지 않으면 null) — 프레임마다 묻는다 · frame: 다음 프레임 부탁(본체는 열차 그리기 프레임에 싣는다 — 30 fps · 절전 15, 시험이 바꿔 낀다)
// now: 방향 값이 온 때(ms — 값 사이 간격을 잰다 · 시험이 바꿔 낀다) · pace: 첫 거르기를 값 간격에 맞춘다(안드로이드만 — GAP_K 설명)
export function createHeadingUp({ map, here, paused, changed, follow = () => null, frame = nextFrame, now = clock, pace = false, coast = false }:{
  map:CameraMap; here:() => LngLat | null; paused:() => boolean; changed:(on:boolean) => void; follow?:() => FollowSpot | null; frame?:Frame; now?:() => number; pace?:boolean; coast?:boolean;
}) {
  let on = false, heading:number | null = null, timer:ReturnType<typeof setTimeout> | null = null, running = false, last = 0, chasing = false, touched = false;   // touched: 손가락이 지도에 닿아 있다
  let gap = 0, pushedAt = 0;   // 방향 값이 오는 간격(초 — GAP_K 설명) · 마지막 값이 온 때(ms · 0 = 아직)
  let rate = 0, movedAt = 0, unwound = 0, speed = 0;   // 갈 방위가 도는 빠르기(도/초 — 이어 돌기 · RATE_S 동안 · 0 = 모름) · 갈 방위가 마지막으로 바뀐 때(ms) · 펼친 갈 방위(360 을 넘어 센다) · 지난 프레임 지도 빠르기(도/초)
  const moves:[number, number][] = [];   // 갈 방위가 바뀐 때 · 펼친 갈 방위(RATE_S 안 것만)
  let goal:number | null = null, aim:number | null = null;   // 지도가 갈 방위(HOLD_DEG 만큼 늦게 끌려감) · 다듬은 목표 방위(돌고 있을 때만 — 쉬면 null)
  let tilt:number | null = null, tiltGoal:number | null = null, tiltAim:number | null = null;   // 폰 기울기 · 지도가 갈 기울기 · 다듬은 목표 기울기 — 방향과 같은 짜임(모르면 null — 기울기는 그대로)
  const tiltTarget = () => Math.max(0, Math.min(map.getMaxPitch(), tiltGoal!));
  const ours = { geolocateSource: true };   // 이 표시가 없으면 내 위치 단추가 따라가기를 푼다(MapLibre GeolocateControl)
  const frameMove = { ...ours, [HEADING_FRAME]: true };   // 프레임마다 옮기는 이동 — moveend 를 듣는 무거운 곳이 멈춘 뒤로 미룬다(afterTurn)
  const stop = () => { if (timer !== null) clearTimeout(timer); timer = null; };
  const onScreen = (at:LngLat) => { const point = map.project(at), box = map.getContainer(); return point.x >= 0 && point.y >= 0 && point.x <= box.clientWidth && point.y <= box.clientHeight; };
  // 쫓을 것이 생겼다(새 방향 · 새 위치 · 켜짐) — 프레임이 돌고 있지 않으면 다시 돌린다
  function wake() { if (running) return; running = true; last = 0; frame(step, false); }
  function step(time:number) {
    running = false;
    const seconds = last ? Math.min(0.1, Math.max(1 / 120, (time - last) / 1000)) : 1 / 60;
    last = time;
    // 다른 이동을 끊지 않고 다음 프레임에. 손가락이 닿아 있는 동안도 기다린다 — easeTo 는 duration 0 이어도 라이브러리의 손 제스처를 지워(_stopHandlers),
    //  지도가 도는 동안에는 밀어도 끌기가 시작되지 않았다(2026-12-28 브라우저 재현 0/5 — 절전 켬 · 끔 같음)
    if (touched || map.isMoving()) { running = true; frame(step, false); return; }
    const move:{ bearing?:number; pitch?:number; center?:LngLat; around?:LngLat } = {};
    if (on && goal !== null && !paused()) {
      const at = here();
      if (!at || !onScreen(at)) { set(false); return; }   // 다른 곳을 보러 갔다
      const bearing = map.getBearing(), part = 1 - Math.exp(-seconds / TURN_TAU), aimPart = 1 - Math.exp(-seconds / Math.max(TURN_TAU, gap * GAP_K));   // aimPart: 다듬은 목표만 값이 오는 간격에 맞춰 늦춘다(지도는 그 목표를 TURN_TAU 로)
      if (tiltGoal !== null) {   // 기울기도 같은 식으로 쫓는다(지도 상한이 바뀌면 그 안에서)
        const pitch = map.getPitch(), target = tiltTarget();
        if (tiltAim === null && Math.abs(target - pitch) > SETTLE_DEG) tiltAim = pitch;
        if (tiltAim !== null) {
          tiltAim += (target - tiltAim) * aimPart;
          const most = MAX_TILT * seconds, lean = Math.max(-most, Math.min(most, (tiltAim - pitch) * part));
          if (Math.abs(pitch + lean - target) <= SETTLE_DEG && Math.abs(tiltAim - target) <= SETTLE_DEG) { move.pitch = target; tiltAim = null; }
          else move.pitch = pitch + lean;
        }
      } else tiltAim = null;
      if (aim === null && Math.abs(turnDeg(bearing, goal)) > SETTLE_DEG) aim = bearing;   // 쉬던 지도가 다시 돈다
      if (aim !== null) {
        aim = wrapDeg(aim + turnDeg(aim, goal) * aimPart);
        const left = turnDeg(bearing, aim), most = MAX_TURN * seconds;
        let turn = Math.max(-most, Math.min(most, left * part));
        if (coast && rate !== 0 && Math.sign(rate) === Math.sign(turnDeg(bearing, goal))) {   // 이어 돌기(COAST_S 설명): 값이 늦어 거르기가 느려져도 돌던 빠르기 밑으로는 안 떨어진다 — 마지막 값까지 남은 만큼(room) 안에서만
          const dir = Math.sign(rate), room = turnDeg(bearing, goal) * dir, ramp = (speed * dir + COAST_RAMP * seconds) * seconds;
          if (room > 0) {
            const lull = Math.max(0, (now() - movedAt) / 1000 - COAST_S);
            const keep = Math.min(Math.abs(rate) * Math.exp(-lull / COAST_FADE) * seconds, room * (1 - Math.exp(-seconds / COAST_EASE)), most, Math.max(0, ramp));
            if (turn * dir < keep) { turn = keep * dir; if (turnDeg(aim, bearing + turn) * dir > 0) aim = wrapDeg(bearing + turn); }   // 다듬은 목표가 지도 뒤에 남으면 다음 프레임에 되돌리려 한다 — 같이 민다
          }
        }
        speed = turn / seconds;
        if (Math.abs(turnDeg(bearing + turn, goal)) <= SETTLE_DEG && Math.abs(turnDeg(aim, goal)) <= SETTLE_DEG) { move.bearing = goal; aim = null; speed = 0; }   // 닿았다 — 쉰다
        else move.bearing = wrapDeg(bearing + turn);
        move.around = at;
      }
      if (move.pitch !== undefined) move.around = at;   // 기울기도 내 위치를 제자리에 두고(화면 가운데가 아닐 때 밀려 화면 밖으로 나가지 않게)
    } else { aim = tiltAim = null; speed = 0; }
    const spot = follow(), center = spot && map.getCenter?.();
    if (spot && center) {
      const off = metres([center.lng, center.lat], spot.at);
      chasing = off > SETTLE_M && (spot.walking || chasing || off > STILL_M);
      if (chasing) {   // 가운데도 한 번에 옮기지 않고 미끄러진다 · 가운데가 내 위치라 그 둘레로 돈다
        const part = off - SETTLE_M <= SETTLE_M ? 1 : 1 - Math.exp(-seconds / FOLLOW_TAU);
        move.center = [center.lng + (spot.at[0] - center.lng) * part, center.lat + (spot.at[1] - center.lat) * part]; delete move.around;
      }
    } else chasing = false;
    if (move.bearing === undefined && move.pitch === undefined && !move.center) return;   // 다 닿았다 — 다음 새 값까지 쉰다
    // 카메라를 옮긴 뒤에 다음 프레임을 부탁한다 — easeTo 가 지도 그리기(rAF)를 먼저 부탁해 다음 화면 프레임에 지도가 먼저 그리고 이 걸음이 뒤에 돈다.
    //  거꾸로(먼저 부탁)는 이 걸음이 지도보다 먼저 돌아, 그린 뒤 빈 지도의 부탁이 rAF 도는 중에 나가 한 프레임 밀렸다 — 지도 그림 54 → 34 fps(CPU 4배 느림 흉내 · 2026-12-20 9단계 잼)
    map.easeTo({ ...move, duration: 0 }, frameMove);
    running = true; frame(step, aim !== null || tiltAim !== null);
  }
  // 북쪽이 위로. 돌아가는 사이 다른 이동이 끊으면 비스듬히 멈춘다 — 닿을 때까지 몇 번 다시
  function toNorth(tries = NORTH_TRIES) {
    const at = here();
    if (on || !tries || Math.abs(turnDeg(map.getBearing(), 0)) < 1) return;
    if (tries === NORTH_TRIES || !map.isMoving()) map.easeTo({ bearing: 0, ...(at && onScreen(at) ? { around: at } : {}), duration: EASE_MS }, ours);
    timer = setTimeout(() => { timer = null; toNorth(tries - 1); }, EASE_MS + 50);
  }
  function set(next:boolean, { north = false } = {}) {
    const at = here();
    if (next === on || (next && (heading === null || !at))) return;
    on = next; stop(); aim = tiltAim = null; speed = 0; goal = heading; tiltGoal = tilt;
    if (next) { map.easeTo({ bearing: wrapDeg(heading!), ...(tiltGoal === null ? {} : { pitch: tiltTarget() }), center: at!, zoom: Math.max(map.getZoom(), START_ZOOM), duration: EASE_MS }, ours); wake(); }
    else if (north) toNorth();
    changed(on);
  }
  const byHand = (event:{ originalEvent?:unknown }) => { if (!event.originalEvent) return; stop(); set(false); };
  map.on('dragstart', byHand); map.on('rotatestart', byHand); map.on('pitchstart', byHand);   // 손으로 기울여도 손으로 돌릴 때처럼 끈다(폰 기울기와 다투지 않게)
  const byTouch = (event:{ originalEvent:{ targetTouches:{ length:number } } }) => { touched = event.originalEvent.targetTouches.length > 0; };
  map.on('touchstart', byTouch); map.on('touchend', byTouch); map.on('touchcancel', byTouch);
  return {
    set,
    // next: 방위(모르면 null) · pitch: 폰 앞뒤 기울기 0~180(모르면 null — 지도 기울기는 그대로)
    push(next:number | null, pitch:number | null = null) {
      heading = next; tilt = next === null ? null : pitch;
      if (next === null) { pushedAt = 0; gap = 0; }
      else if (pace) {
        const at = now(), since = pushedAt ? (at - pushedAt) / 1000 : 0; pushedAt = at;
        if (since >= GAP_MAX) gap = 0;   // 쉬다 다시 돈다 — 옛 간격은 버린다
        else if (since > 0) gap = Math.max(since, gap * Math.exp(-since / GAP_FADE));
      }
      const was = goal;
      if (next === null || goal === null) goal = next;
      else { const off = turnDeg(goal, next); if (Math.abs(off) > HOLD_DEG) goal = wrapDeg(goal + off - Math.sign(off) * HOLD_DEG); }
      if (coast) {
        if (goal === null || was === null) { moves.length = 0; rate = 0; unwound = goal ?? 0; }
        else if (goal !== was) {
          const at = now();
          if (moves.length && at - moves[moves.length - 1]![0] > GAP_MAX * 1000) { moves.length = 0; rate = 0; }   // 쉬다 다시 돈다 — 옛 빠르기는 버린다
          unwound += turnDeg(was, goal); moves.push([at, unwound]);
          while (moves.length > 2 && at - moves[1]![0] >= RATE_S * 1000) moves.shift();
          const span = (at - moves[0]![0]) / 1000;
          if (span >= RATE_MIN_S) rate = Math.max(-MAX_TURN, Math.min(MAX_TURN, (unwound - moves[0]![1]) / span));
        }
      }
      if (goal !== was) movedAt = now();
      if (tilt === null || tiltGoal === null) tiltGoal = tilt;
      else { const off = tilt - tiltGoal; if (Math.abs(off) > HOLD_DEG) tiltGoal += off - Math.sign(off) * HOLD_DEG; }
      if (on) wake();
    },
    wake,
    get on() { return on; },
    get turning() { return aim !== null; },   // 지도가 도는 중(본체가 캐릭터를 매 값마다 맞춘다)
  };
}
