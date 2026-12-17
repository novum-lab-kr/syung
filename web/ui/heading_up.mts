// 지도 돌리기: 켜면 폰이 향한 쪽이 화면 위로 오게 지도를 돌린다(웹 단추 · 앱 다리 headingUp). 내 위치는 화면의 제자리에 두고 둘레만 돈다.
// 한 번 돌릴 때마다 지도를 다시 그리니 TURN_DEG 넘게 · TURN_MS 에 한 번만(발열)
import { turnDeg, wrapDeg } from '../lib/heading.mts';

export const TURN_DEG = 8, TURN_MS = 500;
const EASE_MS = 300, START_ZOOM = 16, NORTH_TRIES = 6;
type LngLat = [number, number];
interface CameraMap {
  getBearing():number; getZoom():number; isMoving():boolean;
  project(at:LngLat):{ x:number; y:number };
  getContainer():{ clientWidth:number; clientHeight:number };
  easeTo(options:{ bearing:number; center?:LngLat; around?:LngLat; zoom?:number; duration:number }, data?:object):unknown;
  on(type:'dragstart' | 'rotatestart', listener:(event:{ originalEvent?:unknown }) => void):unknown;
}
// here: 내 위치(모르면 null) · paused: 지금은 돌리지 않는다(탈것 · 덮인 화면) · changed: 켜짐이 바뀜
export function createHeadingUp({ map, here, paused, changed }:{ map:CameraMap; here:() => LngLat | null; paused:() => boolean; changed:(on:boolean) => void }) {
  let on = false, heading:number | null = null, timer:ReturnType<typeof setTimeout> | null = null;
  const ours = { geolocateSource: true };   // 이 표시가 없으면 내 위치 단추가 따라가기를 푼다(MapLibre GeolocateControl)
  const stop = () => { if (timer !== null) clearTimeout(timer); timer = null; };
  const onScreen = (at:LngLat) => { const point = map.project(at), box = map.getContainer(); return point.x >= 0 && point.y >= 0 && point.x <= box.clientWidth && point.y <= box.clientHeight; };
  function turn() {
    if (!on || timer !== null || heading === null || paused()) return;
    const at = here();
    if (!at || !onScreen(at)) return set(false);   // 다른 곳을 보러 갔다
    if (Math.abs(turnDeg(map.getBearing(), heading)) < TURN_DEG) return;
    timer = setTimeout(() => { timer = null; turn(); }, TURN_MS);
    if (!map.isMoving()) map.easeTo({ bearing: wrapDeg(heading), around: at, duration: EASE_MS }, ours);   // 다른 카메라 이동 중이면 끊지 않고 다음 번에
  }
  // 북쪽이 위로. 돌아가는 사이 위치가 새로 오면 내 위치 따라가기가 이동을 끊어 비스듬히 멈춘다 — 닿을 때까지 몇 번 다시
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
    if (next) { map.easeTo({ bearing: wrapDeg(heading!), center: at!, zoom: Math.max(map.getZoom(), START_ZOOM), duration: EASE_MS }, ours); timer = setTimeout(() => { timer = null; turn(); }, TURN_MS); }
    else if (north) toNorth();
    changed(on);
  }
  const byHand = (event:{ originalEvent?:unknown }) => { if (!event.originalEvent) return; stop(); set(false); };
  map.on('dragstart', byHand); map.on('rotatestart', byHand);
  return {
    set,
    push(next:number | null) { heading = next; turn(); },
    get on() { return on; },
  };
}
