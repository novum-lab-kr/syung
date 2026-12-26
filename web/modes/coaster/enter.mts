// 롤코를 켤 때 덜 끊기게 돕는 것 셋: 건물 높이 자료 미리 받기(모드 메뉴를 연 사람만) · 눌림과 「바꾸는 중」이 화면에 나온 뒤 바꾸기 · 첫 선로가 나온 뒤 지도 기울이기.
// 켜는 순간에는 길 · 선로를 짓느라 화면이 멈춘다. 그때 지도를 움직이면 이동이 통째로 끊겨 보여서, 첫 선로가 그려진 다음에 움직인다.
import type { Map as MapLibreMap } from 'maplibre-gl';

// TILT_WAIT_MS: 선로가 안 나와도 이만큼이면 기울인다 · MOVE_WAIT_MS: 다른 이동(앱 시트 여백 등)이 끝나길 이만큼까지만 기다린다 · TRACK_ZOOM: 이보다 멀면 선로를 준비하지 않는다(track.mts render — 띠를 그리는 줌은 더 가깝다: 그 사이에서는 본체의 trackReady 가 준비가 끝났나로 답한다)
const TILT_WAIT_MS = 1500, MOVE_WAIT_MS = 5000, POLL_MS = 50, TRACK_ZOOM = 12.5;
const SHOWN_WAIT_MS = 300;   // 화면이 안 그려지면(가려진 탭) 이만큼만 기다리고 바꾼다
// 문턱 50: 처음 기울기(45)에서 켜도 60 으로 기울인다
const TILT_FROM = 50, TILT_TO = 60, TILT_ZOOM = 14.5, TILT_MS = 900;

interface CoasterEnterDeps {
  map:Pick<MapLibreMap, 'getPitch' | 'getZoom' | 'isMoving' | 'easeTo' | 'stop' | 'once' | 'getCanvasContainer'>;
  urls:readonly string[];       // 건물 높이 자료 주소(geometry.mts loadCoasterBuildings 가 읽는 것과 같게)
  loaded:() => boolean;         // 그 자료를 이미 읽었나
  trackReady:() => boolean;     // 첫 선로가 나왔나
  blocked:() => boolean;        // 1인칭처럼 카메라를 다른 것이 잡고 있나
  fetcher?:typeof fetch; now?:() => number;
  frame?:(done:() => void) => void;
  later?:(done:() => void, ms:number) => number; forget?:(timer:number) => void;
}

export function createCoasterEnter({ map, urls, loaded, trackReady, blocked, fetcher = (...args) => fetch(...args), now = () => performance.now(),
  frame = done => { requestAnimationFrame(done) },
  later = (done, ms) => window.setTimeout(done, ms), forget = timer => window.clearTimeout(timer) }:CoasterEnterDeps) {
  let warming:Promise<void> | null = null, warmed = false;
  // 브라우저 캐시에만 받아 둔다(읽는 셈은 롤코를 켤 때 · 그때는 서버에 바뀌었는지만 묻는다). 못 받으면 다음에 메뉴를 열 때 다시
  function warm():void {
    if (warmed || warming || loaded()) return;
    const files = urls.map(url => fetcher(url, { cache: 'no-cache' }).then(async reply => { await reply.arrayBuffer(); return reply.ok }));
    warming = Promise.all(files).then(oks => { warmed = oks.every(Boolean) }, () => {}).finally(() => { warming = null });
  }
  // 받는 중이면 끝나길 기다려 같은 파일을 두 번 받지 않는다
  const ready = (load:() => Promise<void>):Promise<void> => warming ? warming.then(load) : load();

  // 준비(load)가 끝나고 화면이 한 번 그려진 뒤에 풀린다: 바로 바꾸면 길을 짓는 동안 멈춰, 누른 표시가 그다음에야 보인다
  async function shown(load:true | PromiseLike<unknown>):Promise<void> {
    await load;
    await new Promise<void>(done => { later(done, SHOWN_WAIT_MS); frame(() => { later(done, 0) }) });   // 프레임 콜백은 그리기 앞이라 한 번 더 미룬다
  }

  let timer = 0, easing = false;
  function cancel():void {
    if (timer) { forget(timer); timer = 0 }
    if (easing) { easing = false; map.stop() }
  }
  function tilt():void {
    cancel(); if (map.getPitch() >= TILT_FROM) return;
    const start = now();
    const step = ():void => {
      timer = 0; const waited = now() - start;
      if (blocked() || map.getPitch() >= TILT_FROM) return;
      if (map.isMoving()) { if (waited < MOVE_WAIT_MS) timer = later(step, POLL_MS); return }
      if (map.getZoom() >= TRACK_ZOOM && !trackReady() && waited < TILT_WAIT_MS) { timer = later(step, POLL_MS); return }
      map.easeTo({ pitch: TILT_TO, zoom: Math.max(map.getZoom(), TILT_ZOOM), duration: TILT_MS });
      easing = map.isMoving();   // 동작 줄이기면 그 자리에서 끝난다
      if (easing) map.once('moveend', () => { easing = false });
    };
    step();
  }
  // 지도를 만지면 바로 손에 넘긴다
  const box = map.getCanvasContainer();
  for (const name of ['pointerdown', 'touchstart', 'wheel']) box.addEventListener(name, cancel, { capture: true, passive: true });
  return { warm, ready, shown, tilt, cancel };
}
