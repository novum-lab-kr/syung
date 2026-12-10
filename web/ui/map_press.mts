// 지도 빈 자리 길게 누르기(손가락 약 0.5초 · PC 는 오른쪽 클릭) · 길찾기 「지도에서 고르기」 → 길찾기 「고른 장소」 시트(그 자리 주소 · 여기서 출발 · 여기로 도착)
// 누름 알아보기는 MapLibre 가 한다: 한 손가락 0.5초(움직이면 · 두 손가락이면 취소)와 오른쪽 클릭을 지도 'contextmenu' 로 낸다(web/vendor/maplibre-gl.mjs).
// 주소는 서버 GET /api/place/reverse(server/routes/journey.py reverse) — 주소가 없거나(바다 · 나라 밖) 실패 · 늦으면 「지도에서 고른 곳」으로 내려앉고 길찾기는 좌표 그대로.
// 시트가 떠 있는 동안 지도를 손으로 움직이면 핀은 화면에 고정 · 멈출 때마다 핀 아래 주소를 다시 찾는다(createPinFollow).
// 이 파일은 고르기 · 받기만 한다(시트는 lib/journey-ui.mts · 확인 막대 그림은 components/map_pick_bar.tsx — 본체가 같은 단계에서 요청해 넘긴다). 계획서 plans/feature/20261210-슝-지도-길게-눌러-출발-도착.md
import { tr, withLang } from '../i18n/index.mts';
import { serverUrl } from '../lib/server_url.mts';
import type { PlaceKind } from '../lib/place-search.mts';

export interface PressPlace { name:string; lat:number; lng:number; kind?:PlaceKind }
export const PICKED_NAME = '지도에서 고른 곳';
export const REVERSE_WAIT_MS = 3000;   // 주소를 이만큼 기다리고 못 받으면 내려앉는다(길찾기는 좌표로 그대로)

// 서버 대답 → 칸에 넣을 자리. 주소는 집일 수 있어 /api/place 의 주소와 같은 kind 'address'(위치 공유에 이름을 안 싣는다 — lib/place-search.mts)
export function placeFromReverse(body:unknown, lat:number, lng:number):PressPlace {
  const address = (body as { address?:unknown } | null)?.address;
  if (typeof address === 'string' && address.trim()) return { name:address.trim(), lat, lng, kind:'address' };
  return { name:tr('지도에서 고른 곳'), lat, lng };   // PICKED_NAME 그대로(번역 열쇠는 글자로 적어야 i18n 시험이 찾는다)
}

type Fetch = (input:string, init?:RequestInit) => Promise<Response>;
// 그 자리 주소 받기(실패 · 늦음 · 주소 없음 모두 「지도에서 고른 곳」 — 던지지 않는다)
export async function reversePlace(lat:number, lng:number, { fetcher = fetch as Fetch, waitMs = REVERSE_WAIT_MS }:{ fetcher?:Fetch; waitMs?:number } = {}):Promise<PressPlace> {
  const limit = new AbortController(), timer = setTimeout(() => limit.abort(), waitMs);
  try {
    const response = await fetcher(serverUrl(`./api/place/reverse?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}`), withLang({ signal:limit.signal }));
    return placeFromReverse(response.ok ? await response.json() : null, lat, lng);
  } catch {
    return placeFromReverse(null, lat, lng);
  } finally {
    clearTimeout(timer);
  }
}

// 그 자리에 다른 것이 있으면(역 · 역 이름표 · 열차 · 행사 · 버스 · 정류장) 길게 누름은 아무것도 안 한다 — 그것들의 누르기는 그대로
type Spot = { x:number; y:number };
export interface PressBlockers<P extends Spot> { busy():boolean; hitAt(point:P):boolean }   // P: 지도가 준 화면 점 그대로(MapLibre Point)

export interface MapPressDeps<P extends Spot> {
  blockers:PressBlockers<P>;
  app:{ mapLongPress(lat:number, lng:number):void } | null;   // 앱 지도 모드: 웹 시트 없이 앱에 알린다(앱이 제 「고른 장소」 시트를 띄운다)
  choose(lngLat:{ lng:number; lat:number }):void;   // 길찾기 「고른 장소」 시트로(journey.pickPoint — 주소 찾는 중 → 주소 · 여기서 출발 · 여기로 도착)
}

// 지도 'contextmenu'(길게 누름 · 오른쪽 클릭 — MapLibre 가 0.5초 · 움직임 · 두 손가락을 가른다): 빈 자리면 「고른 장소」 시트(2026-12-10 계획서 D2 — 말풍선은 버림)
export function createMapPress<P extends Spot>({ blockers, app, choose }:MapPressDeps<P>) {
  return {
    press(point:P, lngLat:{ lng:number; lat:number }):boolean {
      if (blockers.busy() || blockers.hitAt(point)) return false;
      if (app) app.mapLongPress(lngLat.lat, lngLat.lng); else choose({ lng:lngLat.lng, lat:lngLat.lat });
      return true;
    },
  };
}

// 「고른 장소」 시트가 지도에서 고른 자리를 보이는 동안 손으로 지도를 움직이면(끌기 · 확대 · 돌리기 · 관성까지): 핀은 화면 그 자리에 멈춰 있고 지도만 밑에서 움직인다 →
// 멈출 때마다 핀 아래 새 자리로 settle(journey 가 주소를 다시 찾는다 — 2026-12-10 사용자 「찍어둔 위치는 고정하고 멈출 때마다 위치를 다시 찾아줘」).
// 손이 아닌 움직임(시트 여백 · 경로 맞추기 같은 코드 이동 — MapLibre 이벤트에 originalEvent 가 없다)은 핀이 지도와 같이 간다(지금 그대로)
type LatLng = { lat:number; lng:number };
export interface PinFollowDeps<P extends Spot> {
  shown():LatLng | null;   // 지금 시트가 보이는 지도에서 고른 자리(없으면 따라가지 않는다)
  project(at:LatLng):P; unproject(point:P):LatLng;
  mark(at:LatLng):void;   // 마커만 옮기기(지도가 이어서 그린다)
  settle(at:LatLng):void;   // 멈춘 자리
  hold(on:boolean):void;   // 손으로 움직이는 동안 켜짐(journey 가 기다리던 출발 · 도착 넣기를 멈춘 자리까지 미룬다)
}
export function createPinFollow<P extends Spot>({ shown, project, unproject, mark, settle, hold }:PinFollowDeps<P>) {
  let pinned:P | null = null;   // 손으로 움직이는 동안 핀이 머무는 화면 자리
  return {
    start(byHand:boolean) {
      const at = byHand ? shown() : null;
      if (at && !pinned) { pinned = project(at); hold(true); }
    },
    move() {
      if (!pinned) return;
      if (!shown()) { pinned = null; hold(false); return; }   // 그새 시트가 다른 것을 보인다
      mark(unproject(pinned));
    },
    end() {
      if (!pinned) return;
      const at = unproject(pinned);
      pinned = null;
      hold(false);
      if (shown()) settle(at);
    },
  };
}

// 「지도에서 고르기」(길찾기 장소 검색 목록 줄 · 2026-12-10 사용자): 시트를 내리고 지도 가운데에 슝 마커를 고정(지도를 움직이면 따라간다) →
// 「이 자리로」를 누르면 그 가운데 좌표로 confirm(주소 받기 · 칸 채우기 — journey-ui), 끝나면 시트를 다시 올린다. 앱 지도 모드는 앱이 다리 centerPin · askView 로 같은 일을 한다
export interface MapPickView { waiting:boolean; ok():void; cancel():void }
export interface MapPickDeps {
  center():{ lat:number; lng:number };   // 지금 지도 가운데(map.getCenter — 핀이 그려지는 자리와 같다)
  pin(on:boolean):void;   // 가운데 슝 마커 켜기 · 끄기(본체 centerPin — overlay 가 그린다)
  tuck(on:boolean):void;   // 길찾기 시트 내리기 · 올리기(sheet.mts tuck)
  draw(view:MapPickView | null):void;   // 아래 확인 막대
}
export function createMapPick({ center, pin, tuck, draw }:MapPickDeps) {
  let on:{ confirm:(at:{ lat:number; lng:number })=>Promise<void>; waiting:boolean } | null = null;
  const paint = () => { if (on) draw({ waiting: on.waiting, ok, cancel }) };
  function end() { on = null; draw(null); pin(false); tuck(false) }
  function start(confirm:(at:{ lat:number; lng:number })=>Promise<void>) {
    if (on) return;
    on = { confirm, waiting: false };
    tuck(true); pin(true); paint();
  }
  async function ok() {
    const now = on;
    if (!now || now.waiting) return;
    now.waiting = true; paint();
    try { await now.confirm(center()) } finally { if (on === now) end() }
  }
  function cancel() { if (on) end() }
  return { start, ok, cancel, get active() { return !!on } };
}
