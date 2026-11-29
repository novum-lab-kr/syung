// 문화행사 층: 오늘 하는 서울 문화행사(GET /api/course/events)를 지도에 점 + 이름으로 그린다. 설정 「문화행사」 스위치로 켜고 끈다(기본 꺼짐 · 기기 저장).
// 응답 모양은 서버 server/services/course.py `events_today` 그대로(계획서 plans/feature/20261129-슝-데이트-코스-외국인-관광-제휴.md ←7 계약).
// 셈(응답 → 점 · 카드 글자)은 위쪽 함수들(Node 시험이 부른다), 지도에 붙이기는 createEventLayer. 누른 행사의 자세히 보기는 화면 가운데 모달(components/event_modal.tsx).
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
export const EVENT_LAYERS = ['day-events-dot', 'day-events-name', 'day-events-pin'] as const;
const REFRESH_MS = 30 * 60 * 1000;   // 서버가 받아 둔 목록을 다시 받는 간격(날짜가 바뀌면 그때도)
// 점 색: 내 위치(노랑) · 노선 색과 겹치지 않는 분홍. 이름표 글자색 · 테두리는 테마마다
const DOT = '#e8467c';
// 지도 핀(2026-11-29 사용자 결정 — 줌 12 이하는 지금 점 · 줌 13 부터 핀): 행사 단추 · 설정 메뉴와 같은 핀 + 별(components/icons.tsx EVENT_PIN 모양)을 분홍으로 채워 그림 하나로 만들어 쓴다 — 핀 끝이 행사 자리
const PIN_IMAGE = 'day-event-pin';
const PIN_SHAPE = 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z';
const PIN_STAR = 'm12 6.6 1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z';
const PIN_SCALE = 1.6, PIN_RATIO = 3, PIN_ZOOM = 13;
// 핀 그림(캔버스 · 화면 밀도 3배): 바탕 분홍 + 흰 테두리 + 흰 별(아이콘보다 조금 크게) · 옅은 그림자. 캔버스 아래 끝 = 핀 끝
function pinImage():ImageData | null {
  const width = 15 * PIN_SCALE, height = 19 * PIN_SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * PIN_RATIO); canvas.height = Math.round(height * PIN_RATIO);
  const pen = canvas.getContext('2d');
  if (!pen) return null;
  pen.scale(PIN_RATIO * PIN_SCALE, PIN_RATIO * PIN_SCALE);
  pen.translate(-4.5, -2.6);
  pen.shadowColor = 'rgba(0,0,0,.28)'; pen.shadowBlur = 1.2 * PIN_RATIO; pen.shadowOffsetY = 0.4;
  pen.fillStyle = DOT; pen.fill(new Path2D(PIN_SHAPE));
  pen.shadowColor = 'transparent';
  pen.lineWidth = 1.3; pen.lineJoin = 'round'; pen.strokeStyle = '#ffffff'; pen.stroke(new Path2D(PIN_SHAPE));
  pen.translate(12, 9.7); pen.scale(1.35, 1.35); pen.translate(-12, -9.7);
  pen.fillStyle = '#ffffff'; pen.fill(new Path2D(PIN_STAR));
  return pen.getImageData(0, 0, canvas.width, canvas.height);
}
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

// 행사 하나 → 목록 줄 글자(역 정보창 「오늘 뭐 하지?」 카드와 같은 칸 — 걷는 분은 목록이 거리로 채운다)
export function eventCardView(event:DayEvent):CoursePlaceView {
  return { name: event.name.trim(), kind: event.category.trim(), walk: '', event: eventText(event), link: safeLink(event.link), image: safeLink(event.image) };
}

// 행사 하나 → 자세히 보기 모달 칸(그림 · 이름 · 분류 · 장소 · 날짜 · 요금 따로). 요금은 역 시트 카드와 같은 규칙(무료면 「무료」 · 아니면 요금 글자) · 링크 · 그림은 http(s) 만
export interface EventModalView { name:string; kind:string; venue:string; date:string; fee:string; link:string; image:string }
export function eventModalView(event:DayEvent):EventModalView {
  return { name: event.name.trim(), kind: event.category.trim(), venue: event.venue.trim(), date: event.date.trim(), fee: event.free ? '무료' : event.fee.trim(),
    link: safeLink(event.link), image: safeLink(event.image) };
}

// 두 점 사이 거리(m · 땅 위 큰 원) — 행사 목록의 가까운 차례에만 쓴다
function metresBetween(lat1:number, lng1:number, lat2:number, lng2:number):number {
  const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const half = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(half)));
}

// 거리 글자: 1km 안은 10m 단위(「350m」), 넘으면 0.1km 단위(「1.2km」)
export function distanceText(metres:number):string {
  const tens = Math.round(metres / 10) * 10;
  return tens < 1000 ? `${Math.max(10, tens)}m` : `${(metres / 1000).toFixed(1)}km`;
}

// 행사 목록 한 줄: 응답 events 의 자리(i — 누르면 그 행사) · 기준점에서 거리
export interface EventRow { i:number; event:DayEvent; metres:number }
// 응답 → 목록: 기준점(내 위치 · 없으면 지도 가운데)에서 가까운 차례(역 「오늘 뭐 하지?」의 서버 정렬과 같은 기준). 좌표 · 이름 없는 행사는 뺀다
export function eventRows(body:EventsResponse | null, from:{ lat:number; lng:number }):EventRow[] {
  const rows:EventRow[] = [];
  (body?.ok ? body.events : []).forEach((event, i) => {
    if (!Number.isFinite(event.lat) || !Number.isFinite(event.lng) || !event.name.trim()) return;
    rows.push({ i, event, metres: metresBetween(from.lat, from.lng, event.lat, event.lng) });
  });
  return rows.sort((left, right) => left.metres - right.metres);
}

// 목록 한 줄 → 카드 글자(정보창 카드와 같은 칸 · 걷는 분 자리에 거리 · 링크는 줄을 누르면 연다)
export function eventRowView(row:EventRow):CoursePlaceView {
  return { ...eventCardView(row.event), walk: distanceText(row.metres) };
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
    if (!map.hasImage(PIN_IMAGE)) { const image = pinImage(); if (image) map.addImage(PIN_IMAGE, image, { pixelRatio: PIN_RATIO }) }
    // 멀리 볼 땐(줌 13 아래) 작은 점 — 도심에 몰려도 덜 가린다
    map.addLayer({ id: EVENT_LAYERS[0], type: 'circle', source: SOURCE, maxzoom: PIN_ZOOM, layout: { visibility: visibility() },
      paint: { 'circle-color': DOT, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 14, 7, 17, 9], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } }, before);
    // 가까이(줌 13 부터) 핀: 겹쳐도 다 보인다(남쪽이 앞) · 역 이름 같은 다른 글자 자리를 막지 않는다(점일 때와 같게)
    map.addLayer({ id: EVENT_LAYERS[2], type: 'symbol', source: SOURCE, minzoom: PIN_ZOOM,
      layout: { visibility: visibility(), 'icon-image': PIN_IMAGE, 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], PIN_ZOOM, 0.8, 17, 1.1],
        'icon-allow-overlap': true, 'icon-ignore-placement': true } }, before);
    map.addLayer({ id: EVENT_LAYERS[1], type: 'symbol', source: SOURCE, minzoom: 14,
      layout: { visibility: visibility(), 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.25], 'text-max-width': 9, 'text-optional': true },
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
    // 행사 목록용: 받아 둔 응답(아직 없으면 null)과 받기 — 층이 꺼져 있어도 받는다(지도에는 켤 때만 그린다)
    get body() { return body },
    load:refresh,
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
