// 지도 카메라 쫓기 — 지도 돌리기와 내 위치 따라가기.
// 돌리기: 켜면 폰이 향한 쪽이 화면 위로 오게 지도를 돌린다(웹 단추 · 앱 다리 headingUp). 내 위치는 화면의 제자리에 두고 둘레만 돈다. 끄면 안 돈다.
// 따라가기(follow): 내 위치 단추가 따라가는 동안 지도 가운데를 슝(map/avatar 가 그린 자리)에 붙인다 — 위치마다 한 번에 옮기지 않고 슝과 같이 미끄러진다.
// 둘 다 프레임마다 목표 쪽으로 조금씩 다가가고 닿으면 프레임을 멈춘다(발열 — 서 있고 폰을 안 돌리면 다시 그리지 않는다).
// 다른 카메라 이동(손 · 길찾기 · 타고 가기 · 켤 때의 이동) 중에는 끊지 않고 끝나기를 기다린다.
// 2026-12-18 5단계: 옛 방식(0.5초마다 8° 넘을 때만 0.3초 돌기 · 위치마다 flyTo)은 실제 폰에서 뚝뚝 끊겼다 — 재현 6초에 멈춤-출발 12번 · 한 프레임 최대 21°
import { turnDeg, wrapDeg } from '../lib/heading.mts';

// TURN_TAU · FOLLOW_TAU: 방향 · 가운데를 쫓는 빠르기(초 — 이만큼에 남은 만큼의 63%, 가운데는 슝이 미끄러지는 빠르기와 같다) · SETTLE_DEG: 이만큼 안이면 닿은 것 · STILL_M: 슝이 서 있으면 가운데에서 이만큼 안 흔들림(GPS)은 무시
// MAX_TURN: 한 초에 이만큼보다 빨리 돌리지 않는다(폰을 휙 돌려도 지도가 한 번에 튀지 않게)
export const TURN_TAU = 0.15, FOLLOW_TAU = 0.25, SETTLE_DEG = 0.3, STILL_M = 3, MAX_TURN = 180;
const EASE_MS = 300, START_ZOOM = 16, NORTH_TRIES = 6, M_PER_DEG = 111320, SETTLE_M = 0.05;
type LngLat = [number, number];
interface CameraMap {
  getBearing():number; getZoom():number; isMoving():boolean;
  getCenter?():{ lng:number; lat:number };
  project(at:LngLat):{ x:number; y:number };
  getContainer():{ clientWidth:number; clientHeight:number };
  easeTo(options:{ bearing?:number; center?:LngLat; around?:LngLat; zoom?:number; duration:number }, data?:object):unknown;
  on(type:'dragstart' | 'rotatestart', listener:(event:{ originalEvent?:unknown }) => void):unknown;
}
// 따라갈 자리: 슝이 그려진 곳 · 걷는 중인가(서 있으면 STILL_M 안 흔들림은 무시)
export interface FollowSpot { at:LngLat; walking:boolean }
type Frame = (run:(time:number) => void) => unknown;
const nextFrame:Frame = run => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : setTimeout(() => run(Date.now()), 16);
const metres = (from:LngLat, to:LngLat) => Math.hypot((to[0] - from[0]) * M_PER_DEG * Math.cos(((from[1] + to[1]) / 2) * Math.PI / 180), (to[1] - from[1]) * M_PER_DEG);
// here: 내 위치(모르면 null) · paused: 지금은 돌리지 않는다(탈것 · 덮인 화면) · changed: 돌리기 켜짐이 바뀜
// follow: 따라갈 자리(따라가지 않으면 null) — 프레임마다 묻는다 · frame: 다음 프레임 부탁(본체는 열차 그리기 프레임에 싣는다 — 30 fps · 절전 15, 시험이 바꿔 낀다)
export function createHeadingUp({ map, here, paused, changed, follow = () => null, frame = nextFrame }:{
  map:CameraMap; here:() => LngLat | null; paused:() => boolean; changed:(on:boolean) => void; follow?:() => FollowSpot | null; frame?:Frame;
}) {
  let on = false, heading:number | null = null, timer:ReturnType<typeof setTimeout> | null = null, running = false, last = 0, chasing = false;
  const ours = { geolocateSource: true };   // 이 표시가 없으면 내 위치 단추가 따라가기를 푼다(MapLibre GeolocateControl)
  const stop = () => { if (timer !== null) clearTimeout(timer); timer = null; };
  const onScreen = (at:LngLat) => { const point = map.project(at), box = map.getContainer(); return point.x >= 0 && point.y >= 0 && point.x <= box.clientWidth && point.y <= box.clientHeight; };
  // 쫓을 것이 생겼다(새 방향 · 새 위치 · 켜짐) — 프레임이 돌고 있지 않으면 다시 돌린다
  function wake() { if (running) return; running = true; last = 0; frame(step); }
  function step(time:number) {
    running = false;
    const seconds = last ? Math.min(0.1, Math.max(1 / 120, (time - last) / 1000)) : 1 / 60;
    last = time;
    if (map.isMoving()) { running = true; frame(step); return; }   // 다른 이동을 끊지 않고 다음 프레임에
    const move:{ bearing?:number; center?:LngLat; around?:LngLat } = {};
    if (on && heading !== null && !paused()) {
      const at = here();
      if (!at || !onScreen(at)) { set(false); return; }   // 다른 곳을 보러 갔다
      const bearing = map.getBearing(), left = turnDeg(bearing, heading);
      if (Math.abs(left) > SETTLE_DEG) {
        const most = MAX_TURN * seconds, turn = Math.max(-most, Math.min(most, left * (1 - Math.exp(-seconds / TURN_TAU))));
        move.bearing = wrapDeg(Math.abs(left - turn) <= SETTLE_DEG ? heading : bearing + turn);
        move.around = at;
      }
    }
    const spot = follow(), center = spot && map.getCenter?.();
    if (spot && center) {
      const off = metres([center.lng, center.lat], spot.at);
      chasing = off > SETTLE_M && (spot.walking || chasing || off > STILL_M);
      if (chasing) {   // 가운데도 한 번에 옮기지 않고 미끄러진다 · 가운데가 내 위치라 그 둘레로 돈다
        const part = off - SETTLE_M <= SETTLE_M ? 1 : 1 - Math.exp(-seconds / FOLLOW_TAU);
        move.center = [center.lng + (spot.at[0] - center.lng) * part, center.lat + (spot.at[1] - center.lat) * part]; delete move.around;
      }
    } else chasing = false;
    if (move.bearing === undefined && !move.center) return;   // 다 닿았다 — 다음 새 값까지 쉰다
    map.easeTo({ ...move, duration: 0 }, ours);
    running = true; frame(step);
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
    on = next; stop();
    if (next) { map.easeTo({ bearing: wrapDeg(heading!), center: at!, zoom: Math.max(map.getZoom(), START_ZOOM), duration: EASE_MS }, ours); wake(); }
    else if (north) toNorth();
    changed(on);
  }
  const byHand = (event:{ originalEvent?:unknown }) => { if (!event.originalEvent) return; stop(); set(false); };
  map.on('dragstart', byHand); map.on('rotatestart', byHand);
  return {
    set,
    push(next:number | null) { heading = next; if (on) wake(); },
    wake,
    get on() { return on; },
  };
}
