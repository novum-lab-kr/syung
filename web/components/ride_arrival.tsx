// 타고 가기 도착 표시(2026-11-08 사용자 — 팝업 말고 지도 위에서): 로그인 로고 움직임을 거꾸로 — 열차가 슈우웅 들어와 덜컹 멈추고
// 새싹이가 뛰어내려 도착 자리에 착지 → 빈 열차는 다시 달려 화면 밖으로 · 머리 위 「도착!」. 지도 속 도착 자리에 붙어 지도와 같이 움직인다(상자 · 막 없음).
// 닫기: ✕ 없음 — 도착 뒤 지도 아무 데나 누르면(연기 도중이어도) 닫는다(길찾기를 다 끝낸다 · 12차 사용자). 키보드는 Esc
// 다 읽는 글(도착 역 · 시간)은 화면 읽기 프로그램용 이름표로만. 움직임 장면은 lib/arrival_motion.mts(도착할 때만 받는다)
import { tr } from '../i18n/index.mts';
import { useEffect, useRef } from 'preact/hooks';
import type { RideArrivalParts } from '../lib/ride-along.mts';
import type { ArrivalScene } from '../lib/arrival_motion.mts';

// 지도 자리(lng/lat)를 화면 자리로 바꿔 붙이고 지도가 움직이면 따라 옮긴다(maplibre Marker 와 같은 방식 · 상태 없이 transform 만)
export interface ArrivalMap {
  project(lngLat:[number, number]):{ x:number; y:number };
  getContainer():HTMLElement;
  on(type:'move' | 'resize', listener:() => void):unknown;
  off(type:'move' | 'resize', listener:() => void):unknown;
}

function useAnchor(map:ArrivalMap, at:readonly [number, number]) {
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const place = () => {
      const node = anchor.current;
      if (!node) return;
      const point = map.project([at[0], at[1]]), box = map.getContainer().getBoundingClientRect();
      node.style.transform = `translate(${Math.round(box.left + point.x)}px,${Math.round(box.top + point.y)}px)`;
    };
    place();
    map.on('move', place); map.on('resize', place);
    return () => { map.off('move', place); map.off('resize', place); };
  }, [map, at[0], at[1]]);
  return anchor;
}

// 타고 가는 동안 도착 연기 자료(이 움직임 모듈 · 장면 · 플레이어)를 미리 받아 둔다 — 도착할 때 처음 받으면, 폰을 잠갔다 켠 뒤
// 앱 속 지도 서버가 안 받아 연기 대신 「슝 도착!」 말풍선으로 떨어졌다(2026-12-04 사용자 「아직도 하단 새싹이가 말풍선으로 도착이라고」).
// 다 받았으면 다시 받지 않고, 못 받았으면 다음 카드 때 다시
let warmed:Promise<boolean> | null = null;
export function warmArrival():void {
  if (warmed) return;
  warmed = import('../lib/arrival_motion.mts').then(motion => motion.preloadArrival('char-ride'), () => false)
    .then(done => { if (!done) warmed = null; return done; });
}

// 장면 · 플레이어는 도착할 때 받는다(받아 뒀으면 그것으로). onEnd: 한 번 재생하는 장면이 끝나면(다시 그려도 장면을 새로 틀지 않게 ref 로 받는다)
function useMotion(name:ArrivalScene, onError?:() => void, onEnd?:() => void) {
  const box = useRef<HTMLSpanElement>(null), ended = useRef(onEnd);
  ended.current = onEnd;
  useEffect(() => {
    let stop:(() => void) | null = null, gone = false;
    void import('../lib/arrival_motion.mts').then(motion => { if (!gone && box.current) stop = motion.playArrival(box.current, name, onError, () => ended.current?.()); }).catch(() => { if (!gone) onError?.(); });
    return () => { gone = true; stop?.(); };
  }, [name, onError]);
  return box;
}

// 지도 아무 데나 누르면 닫는다 — 누르는 순간(pointerdown · 끌기 · 두 손가락도) 바로. 지도 쪽 누르기는 그대로 지나간다(막지 않는다)
function useTapClose(map:ArrivalMap, onClose:() => void) {
  useEffect(() => {
    const box = map.getContainer();
    const tap = () => onClose();
    const key = (event:KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    box.addEventListener('pointerdown', tap, true);
    document.addEventListener('keydown', key);
    return () => { box.removeEventListener('pointerdown', tap, true); document.removeEventListener('keydown', key); };
  }, [map, onClose]);
}

interface Props { map:ArrivalMap; at:readonly [number, number]; arrival:RideArrivalParts; onClose():void; onError():void; onPlayed?:() => void; hideMe?:(on:boolean) => void }

// 도착 연기: 지도 위 내 위치 캐릭터(3D)를 잠깐 숨기고 그 자리에서 연기한다(한 번 연기 후 끝 자세 정지 — 끝나면 onPlayed · 5초 뒤 저절로 닫기는 ui/ride_along)
export function MapArrival({ map, at, arrival, onClose, onError, onPlayed, hideMe }:Props) {
  const anchor = useAnchor(map, at), box = useMotion('char-ride', onError, onPlayed);
  useEffect(() => { hideMe?.(true); return () => hideMe?.(false); }, [hideMe]);
  useTapClose(map, onClose);
  return <div ref={anchor} class="ra ram rac" role="status" aria-live="polite" aria-label={tr('{place} 슝 도착 · {time} 도착 · {took}분 걸렸어요 · 지도를 누르면 길찾기를 끝내요', { place: arrival.to, time: arrival.time, took: arrival.took })}>
    <span ref={box} class="ral-scene rac-scene rac-ride" aria-hidden="true" />
    <span class="rac-say" aria-hidden="true">{tr('도착!')}</span>
  </div>;
}
