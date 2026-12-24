// 소개 사이트에 끼운 지도(iframe)의 카메라 쫓기 — 다리 embedMove.
// 부모 페이지는 목표 자리만 보낸다. 지도가 제 그리기 프레임마다 목표 쪽으로 한 번만 다가간다(남은 거리의 1-exp(-dt/24ms) — 소개 사이트가 하던 셈 그대로).
// 옛 방식(부모가 4ms 마다 restoreView)은 명령마다 jumpTo 라 movestart · moveend 가 초당 수십~수백 번 나고, 메인 스레드가 밀리면 같은 자리를 두 번 그리거나 건너뛰었다(2026-12-24 잼).
// 이어지는 움직임은 MapLibre 이동 하나(끝없는 easeTo)다: movestart 한 번 → 프레임마다 move → 목표에 닿고 조용하면 moveend 한 번. 그동안 isMoving 이 참이라 끌 때와 같은 줄이기가 먹는다.
import type { CameraUpdateTransformFunction, EaseToOptions, JumpToOptions, LngLat } from 'maplibre-gl';
import type { MapCamera } from './app_bridge.mts';

// FOLLOW_MS: 쫓는 빠르기 · REST_MS: 닿은 뒤 새 목표를 기다리는 시간 · PULSE_MS: 멈추지 않고 돌 때도 이만큼마다는 한 번 끊어 moveend 를 낸다(새로 들어온 곳의 버스 · 이름) · MODE_RETRY_MS: 모드 받기에 실패했을 때 다시 해 보는 간격
export const FOLLOW_MS = 24, REST_MS = 120, PULSE_MS = 5000, MODE_RETRY_MS = 3000;
const EASE_ID = 'embed';
const PARENTS = new Set(['https://syung.novum-lab.com']);
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const introOrigin = (origin:string):boolean => PARENTS.has(origin) || LOCAL.test(origin);

// 이 창이 소개 사이트(또는 개발용 로컬)에 끼워졌나 — 부모가 메시지를 보내기 전(첫 그리기)에 알아야 할 때. 앱 웹뷰는 끼운 창이 아니다.
// 부모 주소는 ancestorOrigins, 없는 브라우저(파이어폭스)는 referrer. web/index.html 첫 스크립트가 같은 셈을 한다(tests/embed_move.test.mjs 가 맞춰 본다).
export function inIntroSite(self:{ parent:unknown; location:{ ancestorOrigins?:ArrayLike<string> }; document:{ referrer:string } }):boolean {
  if (self.parent === self) return false;
  const referrer = self.document.referrer;
  return introOrigin(self.location.ancestorOrigins?.[0] ?? (URL.canParse(referrer) ? new URL(referrer).origin : ''));
}

// 이 창을 끼운 부모가 소개 사이트(또는 개발용 로컬)일 때만
export function fromIntroSite(event:{ source:unknown; origin:string }, self:{ parent:unknown }):boolean {
  return self.parent !== self && event.source === self.parent && introOrigin(event.origin);
}

const turn = (from:number, to:number):number => ((to - from) % 360 + 540) % 360 - 180;
// 목표 쪽으로 dt 만큼 다가간 자리. 눈에 안 보일 만큼 가까우면 목표 그대로
export function approach(from:MapCamera, goal:MapCamera, dt:number):{ view:MapCamera; arrived:boolean } {
  const part = 1 - Math.exp(-Math.max(0, dt) / FOLLOW_MS), mix = (start:number, end:number) => start + (end - start) * part;
  const view = { lat: mix(from.lat, goal.lat), lng: mix(from.lng, goal.lng), zoom: mix(from.zoom, goal.zoom), pitch: mix(from.pitch, goal.pitch), bearing: from.bearing + turn(from.bearing, goal.bearing) * part };
  const rest = Math.hypot(goal.lng - view.lng, goal.lat - view.lat) * 2 ** goal.zoom + Math.abs(goal.zoom - view.zoom) * 300 + Math.abs(goal.pitch - view.pitch) * 10 + Math.abs(turn(view.bearing, goal.bearing)) * 10;
  return rest < .05 ? { view: { ...goal }, arrived: true } : { view, arrived: false };
}

export interface EmbedMap {
  getCenter():{ lng:number; lat:number }; getZoom():number; getPitch():number; getBearing():number;
  jumpTo(options:JumpToOptions):unknown; easeTo(options:EaseToOptions):unknown; stop():unknown;
  setTransformCameraUpdate(update:CameraUpdateTransformFunction | null):void;
  on(type:'moveend', listener:() => void):unknown;
}
export interface EmbedMoveDeps {
  map:EmbedMap;
  lngLat(lng:number, lat:number):LngLat;
  held():boolean;                       // 경로 · 따라가기 · 타고 가기가 화면을 잡고 있다 — 자리는 그대로 두고 모드만
  begin():void;                         // 지도를 옮기기 시작할 때(내 위치가 덮지 않게)
  padding():JumpToOptions['padding'];
  wanted():string;                      // 지금 켜졌거나 켜지는 중인 모드
  mode(id:string):unknown;              // 모드 켜기(끝나면 풀리는 약속 또는 바로)
  modeId(id:string):string;             // 다리의 모드 이름 → 실제로 켜지는 모드
  still():boolean;                      // 동작 줄이기
  now?():number;
}

export function createEmbedMove({ map, lngLat, held, begin, padding, wanted, mode, modeId, still, now = () => performance.now() }:EmbedMoveDeps) {
  let goal:MapCamera | null = null, shown:MapCamera | null = null, left:MapCamera | null = null;   // left: 목표에 닿아 놓아 둔 자리(그 뒤 누가 옮겼는지 본다)
  let active = false, arrived = false, at = 0, since = 0, rest:ReturnType<typeof setTimeout> | null = null, zooming = false, tilting = false, turning = false;
  let asked = '', askedAt = -Infinity;
  const camera = ():MapCamera => { const center = map.getCenter(); return { lat: center.lat, lng: center.lng, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() } };
  const same = (one:MapCamera | null, two:MapCamera | null) => !!one && !!two && one.lat === two.lat && one.lng === two.lng && one.zoom === two.zoom && one.pitch === two.pitch && one.bearing === two.bearing;
  const clearRest = () => { if (rest !== null) clearTimeout(rest); rest = null };
  // 이동이 끝났다(우리가 멈췄거나 다른 이동이 끊었다)
  map.on('moveend', () => { if (!active) return; active = false; clearRest(); map.setTransformCameraUpdate(null); left = arrived ? camera() : null });

  // 지금까지의 목표로 지금 시각까지 다가간다. 새 목표가 오면 먼저 이만큼 옮겨 둔다 — 안 하면 그리기 직전에 온 목표를 한 장 내내 쫓은 것처럼 셈해,
  // 메시지가 장보다 조금 먼저 · 늦게 오는 것만으로 걸음이 들쭉날쭉했다(2026-12-24 잼: 끌 때 떨림 0.3 → 0.67)
  function advance():void { const time = now(), next = approach(shown!, goal!, time - at); at = time; shown = next.view; arrived = next.arrived }
  // 렌더 프레임마다 MapLibre 가 부른다: 이 장에 그릴 자리
  const step:CameraUpdateTransformFunction = () => {
    if (!goal || !shown) return {};
    advance();
    if (!arrived) clearRest();
    else rest ??= setTimeout(() => { rest = null; if (same(goal, shown)) map.stop() }, REST_MS);   // 그새 새 목표가 왔으면 이어 간다
    if (at - since >= PULSE_MS) { since = at; setTimeout(() => { if (active && !arrived) { map.stop(); start() } }, 0) }   // 그리는 중에는 멈추지 않는다
    return { center: lngLat(shown.lng, shown.lat), zoom: shown.zoom, pitch: shown.pitch, bearing: shown.bearing };
  };
  // 이동 하나를 열거나, 도는 중 확대 · 기울기가 새로 섞이면 같은 이동에 그 알림(zoom · pitch · rotate)만 더한다(easeId 가 같아 moveend 는 안 난다)
  function ease():void {
    const to = goal!, from = shown!;
    zooming ||= to.zoom !== from.zoom; tilting ||= to.pitch !== from.pitch; turning ||= to.bearing !== from.bearing;
    map.easeTo({ ...(zooming ? { zoom: to.zoom } : {}), ...(tilting ? { pitch: to.pitch } : {}), ...(turning ? { bearing: to.bearing } : {}),
      duration: Infinity, easing: () => 0, easeId: EASE_ID, essential: true });
  }
  function start():void {
    if (active || !goal) return;
    map.stop();   // 모드가 켜지며 기울이던 이동 등
    begin(); shown = camera(); at = since = now(); arrived = false; left = null; zooming = tilting = turning = false;
    map.setTransformCameraUpdate(step); active = true; ease();
  }
  function put():void {
    const view = goal!; if (active) map.stop();
    begin(); map.jumpTo({ center: [view.lng, view.lat], zoom: view.zoom, pitch: view.pitch, bearing: view.bearing, padding: padding() });
    left = camera();
  }
  // 놓아 둔 자리에서 벗어났으면 목표로 되돌린다
  const settle = () => { if (!goal || active || held() || same(left, camera())) return; if (still()) put(); else start() };
  function askMode(id:string):void {
    const target = modeId(id); if (target === wanted()) return;
    if (id === asked && now() - askedAt < MODE_RETRY_MS) return;
    asked = id; askedAt = now();
    void Promise.resolve(mode(id)).then(done => { if (done) settle() });   // 롤코 · 레트로는 켜지며 지도를 기울이고 돌린다
  }
  return function embedMove(view:MapCamera, id:string):void {
    const first = !goal, moved = !same(goal, view);
    if (held()) { if (active) map.stop(); askMode(id); return }
    if (active && moved) advance();
    goal = { ...view };
    if (first || still()) { if (moved || !same(left, camera())) put() }
    else if (!active) { if (moved) start(); else settle() }
    else if ((!zooming && view.zoom !== shown!.zoom) || (!tilting && view.pitch !== shown!.pitch) || (!turning && view.bearing !== shown!.bearing)) ease();
    askMode(id);
  };
}
