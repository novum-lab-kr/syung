// 문화행사 층: 오늘 하는 서울 문화행사(GET /api/course/events)를 지도에 점 + 이름으로 그린다. 설정 「문화행사」 스위치로 켜고 끈다(기본 꺼짐 · 기기 저장).
// 응답 모양은 서버 server/services/course.py `events_today` 그대로(계획서 plans/feature/20261129-슝-데이트-코스-외국인-관광-제휴.md ←7 계약).
// 셈(응답 → 점 · 카드 글자)은 위쪽 함수들(Node 시험이 부른다), 지도에 붙이기는 createEventLayer. 누른 행사의 정보창은 components/event_sheet.tsx.
// 출처(attribution)는 화면에 안 쓴다 — 메뉴 「데이터 출처」에 모음. 이름 · 장소 · 링크 · 그림 주소는 글자 · 속성으로만 넘긴다(innerHTML 안 씀).
import type { GeoJSONSource, Map as MapLibre, PointLike } from 'maplibre-gl';
import { eventText, safeLink } from '../lib/course.mts';
import type { CoursePlaceView } from '../lib/course.mts';

export interface DayEvent { name:string; category:string; venue:string; date:string; free:boolean; fee:string; lat:number; lng:number; link:string; image:string }
export interface EventsResponse { ok:boolean; date:string; events:DayEvent[]; attribution:string[]; updatedAt:string }
interface EventPoint { type:'Feature'; geometry:{ type:'Point'; coordinates:[number, number] }; properties:{ i:number; name:string } }
export interface EventPoints { type:'FeatureCollection'; features:EventPoint[] }

export const EVENTS_URL = '/api/course/events';
const SOURCE = 'day-events';
export const EVENT_LAYERS = ['day-events-dot', 'day-events-name'] as const;
const REFRESH_MS = 30 * 60 * 1000;   // 서버가 받아 둔 목록을 다시 받는 간격(날짜가 바뀌면 그때도)
// 점 색: 내 위치(노랑) · 노선 색과 겹치지 않는 분홍. 이름표 글자색 · 테두리는 테마마다
const DOT = '#e8467c';
const LABEL = { light: { color: '#141414', halo: '#ffffff' }, dark: { color: '#f4f1e8', halo: '#141414' } } as const;
type Theme = keyof typeof LABEL;

// 지도 이름표 글자: 길면 앞 8글자 + 「…」 한 줄(글자 단위로 셈 · 자른 끝 공백은 지움). 정보창은 전체 이름 그대로
const LABEL_CHARS = 8;
export function eventLabel(name:string):string {
  const chars = Array.from(name.trim());
  return chars.length <= LABEL_CHARS ? chars.join('') : `${chars.slice(0, LABEL_CHARS).join('').trimEnd()}…`;
}

// 응답 → 지도 점(좌표가 숫자가 아니거나 이름이 빈 행사는 뺀다). i 는 응답 events 의 자리 — 누르면 그 행사를 찾는다
export function eventPoints(body:EventsResponse | null):EventPoints {
  const features:EventPoint[] = [];
  (body?.ok ? body.events : []).forEach((event, i) => {
    if (!Number.isFinite(event.lat) || !Number.isFinite(event.lng) || !event.name.trim()) return;
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [event.lng, event.lat] }, properties: { i, name: eventLabel(event.name) } });
  });
  return { type: 'FeatureCollection', features };
}

// 행사 하나 → 정보창 카드 글자(역 정보창 「오늘 뭐 하지?」 카드와 같은 칸 — 걷는 분은 없다)
export function eventCardView(event:DayEvent):CoursePlaceView {
  return { name: event.name.trim(), kind: event.category.trim(), walk: '', event: eventText(event), link: safeLink(event.link), image: safeLink(event.image) };
}

// 앱 지도 모드에서 누른 행사 → 앱에 보낼 칸(ui/app_bridge.mts EventTapInfo — 앱이 제 시트로 그린다). 글자는 다듬기만 · 링크 · 그림은 http(s) 만 · walk 는 아직 없음(null)
export function eventTapInfo(event:DayEvent) {
  return { name: event.name.trim(), category: event.category.trim(), venue: event.venue.trim(), date: event.date.trim(), free: event.free === true, fee: event.fee.trim(),
    link: safeLink(event.link), image: safeLink(event.image), walk: null };
}

// 본체가 넘기는 것(이 파일이 쓰는 칸만)
export interface EventLayerOptions { map:MapLibre; fetcher:typeof fetch; beforeId?:string; theme:Theme; onLoad?:()=>void }

export function createEventLayer({ map, fetcher, beforeId, theme, onLoad }:EventLayerOptions) {
  let body:EventsResponse | null = null, fetchedAt = 0, loading:Promise<void> | null = null, enabled = false, added = false, look = theme;
  const visibility = () => enabled ? 'visible' : 'none';
  function addLayers() {
    if (added) return;
    added = true;
    map.addSource(SOURCE, { type: 'geojson', data: eventPoints(body) });
    const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
    map.addLayer({ id: EVENT_LAYERS[0], type: 'circle', source: SOURCE, layout: { visibility: visibility() },
      paint: { 'circle-color': DOT, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 14, 7, 17, 9], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } }, before);
    map.addLayer({ id: EVENT_LAYERS[1], type: 'symbol', source: SOURCE, minzoom: 14,
      layout: { visibility: visibility(), 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.9], 'text-max-width': 9, 'text-optional': true },
      paint: { 'text-color': LABEL[look].color, 'text-halo-color': LABEL[look].halo, 'text-halo-width': 1.6 } }, before);
  }
  // 날짜가 바뀌었거나 오래됐으면 다시 받는다(받는 중이면 그것을 기다린다). 실패하면 있던 목록 그대로
  function refresh():Promise<void> {
    const stale = !body || Date.now() - fetchedAt > REFRESH_MS;
    if (!stale) return Promise.resolve();
    loading ??= fetcher(EVENTS_URL).then(res => res.ok ? res.json() as Promise<EventsResponse> : null).then(next => {
      if (next?.ok && Array.isArray(next.events)) { body = next; fetchedAt = Date.now(); map.getSource<GeoJSONSource>(SOURCE)?.setData(eventPoints(body)); onLoad?.() }
    }).catch(() => {}).finally(() => { loading = null });
    return loading;
  }
  return {
    get enabled() { return enabled },
    setEnabled(on:boolean) {
      enabled = on;
      if (on) { addLayers(); refresh() }
      for (const id of EVENT_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility());
    },
    setTheme(next:Theme) {
      look = next;
      if (!map.getLayer(EVENT_LAYERS[1])) return;
      map.setPaintProperty(EVENT_LAYERS[1], 'text-color', LABEL[look].color);
      map.setPaintProperty(EVENT_LAYERS[1], 'text-halo-color', LABEL[look].halo);
    },
    // 누른 자리의 행사(켜져 있을 때만 · 손가락 크기만큼 넓게) — 없으면 null
    pickAt(point:{ x:number; y:number }):DayEvent | null {
      if (!enabled || !body || !map.getLayer(EVENT_LAYERS[0])) return null;
      const box:[PointLike, PointLike] = [[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]];
      const hit = map.queryRenderedFeatures(box, { layers: [...EVENT_LAYERS] })[0];
      const index = Number(hit?.properties?.i);
      return Number.isInteger(index) ? body.events[index] ?? null : null;
    },
  };
}
export type EventLayer = ReturnType<typeof createEventLayer>;
