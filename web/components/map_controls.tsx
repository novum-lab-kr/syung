// 지도 위 단추(오른쪽 위): 내 위치, 문화행사(켜면서 오늘 행사 목록 · 켜진 채 누르면 끄기). 확대/축소 단추는 두지 않는다(2026-11-29).
// 문화행사 단추 묶음(EventButtons)은 화면에서도 이것을 그린다(본체가 내 위치 묶음 안에 넣은 칸에 — 한 덩어리). 나머지는 스토리 · 조립 화면에서만 쓴다 — 화면의 단추는 MapLibre 가 직접 만든다(GeolocateControl · 본체 map.addControl). 여기서는 그 DOM 을 그대로 옮겨 적어 같은 스타일을 받는다.
import { tr } from '../i18n/index.mts';
import { EVENT_PIN } from './icons.tsx';

// locate: 내 위치 단추의 상태 — 라이브러리가 붙이는 class 그대로
export type LocateState = 'idle' | 'waiting' | 'active' | 'background' | 'error';
const LOCATE_CLASS:Record<LocateState, string> = {
  idle: '',
  waiting: ' maplibregl-ctrl-geolocate-waiting',
  active: ' maplibregl-ctrl-geolocate-active',
  background: ' maplibregl-ctrl-geolocate-background',
  error: ' maplibregl-ctrl-geolocate-background-error',
};

// 문화행사 단추 아이콘: 핀 + 별(설정 메뉴 「문화행사」 줄과 같은 모양 · 2026-11-29 사용자 결정) — 글자 대신 아이콘, 이름은 title(툴팁) · aria-label
const PIN = <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">{EVENT_PIN}</svg>;

// 문화행사 단추 하나(2026-11-29 사용자 결정): 꺼져 있으면 누를 때 층을 켜고 「오늘 문화행사」 목록을 연다 · 켜져 있으면(노랑) 누를 때 점을 끈다
export interface EventButtonsProps { on:boolean; onPress?:()=>void }
export const EventButtons = ({ on, onPress }:EventButtonsProps) =>
  <button class="map-toggle event-toggle" type="button" aria-pressed={on} aria-label={on ? tr('지도에서 문화행사 숨기기') : tr('오늘 문화행사 보기')} title={on ? tr('문화행사 숨기기') : tr('오늘 문화행사 보기')} onClick={onPress}>{PIN}</button>;

export const MapControls = ({ locate = 'idle', events = false }:{ locate?:LocateState; events?:boolean }) =>
  <div class="maplibregl-ctrl-top-right">
    <div class="maplibregl-ctrl maplibregl-ctrl-group">
      <button class={`maplibregl-ctrl-geolocate${LOCATE_CLASS[locate]}`} type="button" aria-label={tr('내 위치 찾기')} title={tr('내 위치 찾기')}><span class="maplibregl-ctrl-icon" aria-hidden="true"></span></button>
      <span class="event-ctrl"><EventButtons on={events} /></span>
    </div>
  </div>;
