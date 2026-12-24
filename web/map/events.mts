// 문화행사 층: 오늘 하는 서울 문화행사(GET /api/course/events)를 역 안내판 모양으로 그린다. 상단 줄 · 설정의 「문화 · 명소」 로 켜고 끈다(기본 꺼짐).
// 응답 모양은 서버 server/services/course.py `events_today` 그대로(계획서 plans/feature/20261129-슝-데이트-코스-외국인-관광-제휴.md ←7 계약).
// 셈(응답 → 점 · 카드 글자)은 위쪽 함수들(Node 시험이 부른다), 지도에 붙이기는 createEventLayer. 누른 행사의 자세히 보기는 화면 가운데 모달(components/event_modal.tsx).
// 출처(attribution)는 화면에 안 쓴다 — 메뉴 「데이터 출처」에 모음. 이름 · 장소 · 링크 · 그림 주소는 글자 · 속성으로만 넘긴다(innerHTML 안 씀).
import { lang, liveText, tr } from '../i18n/index.mts';
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MapLibre, PointLike, SymbolLayerSpecification } from 'maplibre-gl';
import { eventText, eventWords, safeLink } from '../lib/course.mts';
import type { CoursePlaceView, EventI18n, EventWords } from '../lib/course.mts';

export interface DayEvent { name:string; category:string; venue:string; date:string; free:boolean; fee:string; lat:number; lng:number; link:string; image:string; i18n?:EventI18n }
export interface EventsResponse { ok:boolean; date:string; events:DayEvent[]; attribution:string[]; updatedAt:string }
// 화면 언어의 이름 · 장소 · 요금(번역이 없는 칸은 원문)
export const wordsOf = (event:DayEvent):EventWords => eventWords(event, event.i18n);
interface EventPoint { type:'Feature'; geometry:{ type:'Point'; coordinates:[number, number] }; properties:{ i:number; name:string; kind:string; order:number; rank:EndRank; when:string } }
export interface EventPoints { type:'FeatureCollection'; features:EventPoint[] }

export const EVENTS_URL = '/api/course/events';
const SOURCE = 'day-events';
export const EVENT_LAYERS = ['day-events-dot', 'day-events-long', 'day-events-soon', 'day-events-picked'] as const;   // 점 · 흰 안내판 · 검은 안내판 · 고른 행사
const REFRESH_MS = 30 * 60 * 1000;   // 서버가 받아 둔 목록을 다시 받는 간격(날짜가 바뀌면 그때도)
// 목록의 공연 칸 색(노선 색과 겹치지 않는 분홍)
const DOT = '#e8467c';
// 안내판 색(2026-12-23 사용자 결정): 이번 주 안에 끝나면 검은 판에 노란 날짜, 더 길게 하면 흰 판. 어두운 지도에서는 검은 판이 묻히지 않게 테두리 · 기둥만 밝게
const INK = '#141414', PAPER = '#ffffff', YELLOW = '#ffd400';
const EDGE = { light: INK, dark: '#f4f1e8' } as const;
type Theme = keyof typeof EDGE;
const PLATE_IMAGE = 'day-event-plate-', PLATE_RATIO = 3, LONG_ZOOM = 15, SOON_ZOOM = 12.5;
// 안내판 그림(캔버스 · 화면 밀도 3배): 판 + 아래 기둥. 글자 길이에 맞춰 기둥 양옆만 늘어난다(stretchX)
function plateImage(fill:string, edge:string):ImageData | null {
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
  if (!pen) return null;
  canvas.width = 40 * PLATE_RATIO; canvas.height = 28 * PLATE_RATIO; pen.scale(PLATE_RATIO, PLATE_RATIO);
  pen.fillStyle = edge; pen.fillRect(19, 20, 2, 8);
  pen.beginPath(); pen.roundRect(1, 1, 38, 20, 2.5); pen.fillStyle = fill; pen.fill(); pen.strokeStyle = edge; pen.lineWidth = 1.4; pen.stroke();
  return pen.getImageData(0, 0, canvas.width, canvas.height);
}
const PLATE_FIT = { pixelRatio: PLATE_RATIO, stretchX: [[15, 51], [69, 105]] as [number, number][], stretchY: [[15, 48]] as [number, number][], content: [12, 9, 108, 57] as [number, number, number, number] };

// 언제 끝나나: date(「시작~끝」)의 끝 날과 오늘(응답 date · 한국 날짜). 0 오늘까지 · 1 이번 주 일요일까지 · 2 더 길게(날짜를 못 읽어도)
export type EndRank = 0 | 1 | 2;
const UNTIL = [tr('일요일까지'), '', tr('화요일까지'), tr('수요일까지'), tr('목요일까지'), tr('금요일까지'), tr('토요일까지')];   // 월요일은 「이번 주 안」에 올 수 없다
const dayOf = (text:string) => new Date(`${text}T00:00:00+09:00`).getTime() / 864e5;
export function eventEnd(event:DayEvent, today:string):{ rank:EndRank; when:string; end:string } {
  const end = event.date.split('~').at(-1)?.trim() ?? '';
  const weekday = new Date(`${today}T12:00:00+09:00`).getUTCDay();   // 한국 낮 12시 = UTC 3시라 같은 날
  const left = Math.round(dayOf(end) - dayOf(today));
  if (left === 0) return { rank: 0, when: tr('오늘까지'), end };
  if (left > 0 && left <= (7 - weekday) % 7) return { rank: 1, when: UNTIL[(weekday + left) % 7] ?? '', end };
  return { rank: 2, when: '', end };
}

// 지도 이름표 글자: 길면 앞 8글자 + 「…」 한 줄(글자 단위로 셈 · 자른 끝 공백은 지움). 정보창은 전체 이름 그대로
const LABEL_CHARS = 8;
export function eventLabel(name:string):string {
  const chars = Array.from(name.trim());
  return chars.length <= LABEL_CHARS ? chars.join('') : `${chars.slice(0, LABEL_CHARS).join('').trimEnd()}…`;
}

// 분류 칸(걸러보기 · 2026-11-30 사용자 결정): 서울시 CODENAME 을 칸 다섯으로 묶는다. 「기타」 와 아래 표에 없는 분류는 「전체」 에만 나온다
export type EventKind = 'all' | 'exhibit' | 'program' | 'stage' | 'film' | 'festival';
export const EVENT_KINDS:{ id:EventKind; name:string }[] = [
  { id: 'all', name: tr('전체') }, { id: 'exhibit', name: tr('전시') }, { id: 'program', name: tr('체험') }, { id: 'stage', name: tr('공연') }, { id: 'film', name: tr('영화') }, { id: 'festival', name: tr('축제') },
];
const KIND_OF:Record<string, EventKind> = { '전시/미술': 'exhibit', '교육/체험': 'program', '콘서트': 'stage', '클래식': 'stage', '국악': 'stage', '뮤지컬/오페라': 'stage', '연극': 'stage', '무용': 'stage', '독주/독창회': 'stage', '영화': 'film' };
// 행사 분류 글자 → 칸(축제는 「축제-문화/예술」 처럼 뒤가 여럿) · 묶음에 없으면 '' (전체에만)
export function eventKind(category:string):EventKind | '' {
  const name = category.trim();
  if (name.startsWith('축제')) return 'festival';
  return Object.hasOwn(KIND_OF, name) ? KIND_OF[name] ?? '' : '';   // constructor · toString 같은 글자는 표에 없는 것으로
}
// 분류마다 핀 색 · 핀 머리 안 그림(2026-11-30 사용자 「마커도 카테고리별로 색상이랑 아이콘」 · 색 6개 확정). 핀 모양 · 흰 테두리는 그대로라 행사인 건 모양으로 알아본다.
// 토큰에 분류 색이 없어 새로 고른 값 — 노선 색(본체 LINE_COLORS)과 같은 값은 피했다. 공연 = 지금 행사 분홍 · 기타(표에 없는 분류) = 회색 + 별(지금 핀 그림)
// 그림: 24칸 기준 흰 선(stroke) · 흰 채움(fill) 조각 — 지도 핀(캔버스)과 칸 줄 칩(SVG)이 같이 쓴다
export type EventLookId = Exclude<EventKind, 'all'> | 'etc';
export interface EventIconPart { d:string; fill?:boolean }
export const EVENT_LOOK:Record<EventLookId, { name:string; color:string; icon:EventIconPart[] }> = {
  exhibit: { name: tr('전시'), color: '#7048e8', icon: [{ d: 'M4 5h16v14H4z' }, { d: 'M4 18l5.5-6 4 4 2.5-2.5 4 4.5z', fill: true }] },   // 액자
  program: { name: tr('체험'), color: '#0c9a7a', icon: [{ d: 'M15 4l5 5L9 20H4v-5z' }, { d: 'M12.5 6.5l5 5' }] },   // 연필
  stage: { name: tr('공연'), color: DOT, icon: [{ d: 'M9 17V6l11-2.5v11' }, { d: 'M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 14.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', fill: true }] },   // 음표
  film: { name: tr('영화'), color: '#2f5bd3', icon: [{ d: 'M3.5 5.5h17v13h-17z' }, { d: 'M10 8.8v6.4l5.2-3.2z', fill: true }] },   // 화면 + 재생
  festival: { name: tr('축제'), color: '#e8590c', icon: [{ d: 'M6 21V3.5' }, { d: 'M6 4h13l-3.5 4.5L19 13H6z', fill: true }] },   // 깃발
  etc: { name: tr('기타'), color: '#6b7280', icon: [{ d: 'm12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z', fill: true }] },   // 별(지금 핀과 같은 뜻)
};
export const eventLookId = (kind:EventKind | ''):EventLookId => kind === '' || kind === 'all' ? 'etc' : kind;
// 분류 글자 → 그 분류 색(목록 줄 · 모달의 분류 딱지 바탕 — 지도 핀과 같은 색)
export const eventKindColor = (category:string):string => EVENT_LOOK[eventLookId(eventKind(category))].color;
// 화면에 보이는 분류 글자: 자료 글 표(i18n/live)에 없는 분류(「축제-기타」 등 뒤가 늘어난다)는 외국어 화면이면 축제 · 기타로
export function eventKindLabel(category:string):string {
  const shown = liveText(category);
  return category && lang() !== 'ko' && shown === category && /[가-힣]/.test(category) ? (eventKind(category) === 'festival' ? tr('축제') : tr('기타')) : shown;
}
// 칸마다 개수(지도에 놓이는 행사만 — 좌표 · 이름 없는 것은 뺀다). 전체 = 모두
export function eventKindCounts(body:EventsResponse | null):Record<EventKind, number> {
  const counts:Record<EventKind, number> = { all: 0, exhibit: 0, program: 0, stage: 0, film: 0, festival: 0 };
  for (const feature of eventPoints(body).features) {
    counts.all += 1;
    const kind = feature.properties.kind as EventKind | '';
    if (kind) counts[kind] += 1;
  }
  return counts;
}

// 안내판 이름: 앞의 [주최] 머리말은 뺀다(그것뿐이면 그대로)
const signName = (name:string) => eventLabel(name.replace(/^\s*\[[^\]]*\]\s*/, '') || name);
// 응답 → 지도 점(좌표가 숫자가 아니거나 이름이 빈 행사는 뺀다). i 는 응답 events 의 자리 — 누르면 그 행사를 찾는다 · order 는 자리 잡는 차례(먼저 끝나는 것부터)
export function eventPoints(body:EventsResponse | null):EventPoints {
  const rows = (body?.ok ? body.events : []).flatMap((event, i) =>
    !Number.isFinite(event.lat) || !Number.isFinite(event.lng) || !event.name.trim() ? [] : [{ i, event, ...eventEnd(event, body?.date ?? '') }])
    .sort((left, right) => left.rank - right.rank || left.end.localeCompare(right.end));
  return { type: 'FeatureCollection', features: rows.map(({ i, event, rank, when }, order) => ({
    type: 'Feature', geometry: { type: 'Point', coordinates: [event.lng, event.lat] }, properties: { i, name: signName(wordsOf(event).name), kind: eventKind(event.category), order, rank, when } })) };
}

// 행사 하나 → 목록 줄 글자(역 정보창 「오늘 뭐 하지?」 카드와 같은 칸 — 걷는 분은 목록이 거리로 채운다)
export function eventCardView(event:DayEvent):CoursePlaceView {
  const words = wordsOf(event);
  return { name: words.name, kind: event.category.trim(), walk: '', event: eventText({ ...event, venue: words.venue, fee: words.fee }), link: safeLink(event.link), image: safeLink(event.image) };
}

// 행사 하나 → 자세히 보기 모달 칸(그림 · 이름 · 분류 · 장소 · 날짜 · 요금 따로). 요금은 역 시트 카드와 같은 규칙(무료면 「무료」 · 아니면 요금 글자) · 링크 · 그림은 http(s) 만
export interface EventModalView { name:string; kind:string; venue:string; date:string; fee:string; link:string; image:string }
export function eventModalView(event:DayEvent):EventModalView {
  const words = wordsOf(event);
  return { name: words.name, kind: event.category.trim(), venue: words.venue, date: event.date.trim(), fee: event.free ? tr('무료') : words.fee,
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
export function eventRows(body:EventsResponse | null, from:{ lat:number; lng:number }, kind:EventKind = 'all'):EventRow[] {
  const rows:EventRow[] = [];
  (body?.ok ? body.events : []).forEach((event, i) => {
    if (!Number.isFinite(event.lat) || !Number.isFinite(event.lng) || !event.name.trim()) return;
    if (kind !== 'all' && eventKind(event.category) !== kind) return;
    rows.push({ i, event, metres: metresBetween(from.lat, from.lng, event.lat, event.lng) });
  });
  return rows.sort((left, right) => left.metres - right.metres);
}

// 목록 한 줄 → 카드 글자(정보창 카드와 같은 칸 · 걷는 분 자리에 거리 · 링크는 줄을 누르면 연다)
export function eventRowView(row:EventRow):CoursePlaceView {
  return { ...eventCardView(row.event), walk: distanceText(row.metres) };
}

// 앱 지도 모드에서 누른 행사 → 앱에 보낼 칸(ui/app_bridge.mts EventTapInfo — 앱이 제 시트로 그린다). 글자는 다듬기만 · 링크 · 그림은 http(s) 만 · walk 는 아직 없음(null) ·
// 이름 · 장소 · 요금은 한국어 원문 그대로(번역은 앱이 제 목록의 i18n 으로 고른다) · lat · lng 는 행사 자리 그대로(지도에 놓인 행사만 누를 수 있어 늘 유한수)
export function eventTapInfo(event:DayEvent) {
  return { name: event.name.trim(), category: event.category.trim(), venue: event.venue.trim(), date: event.date.trim(), free: event.free === true, fee: event.fee.trim(),
    link: safeLink(event.link), image: safeLink(event.image), walk: null, lat: event.lat, lng: event.lng };
}

// 본체가 넘기는 것(이 파일이 쓰는 칸만)
export interface EventLayerOptions { map:MapLibre; fetcher:typeof fetch; beforeId?:string; theme:Theme; onLoad?:()=>void }

const SOON:ExpressionSpecification = ['<', ['get', 'rank'], 2];
const SIGN_TEXT:ExpressionSpecification = ['case', SOON, ['format', ['get', 'when'], { 'text-color': YELLOW }, '  ', {}, ['get', 'name'], { 'text-color': PAPER }], ['get', 'name']];

export function createEventLayer({ map, fetcher, beforeId, theme, onLoad }:EventLayerOptions) {
  let body:EventsResponse | null = null, fetchedAt = 0, loading:Promise<void> | null = null, enabled = false, added = false, look = theme, kind:EventKind = 'all', alpha = 1, picked = -1;
  const [DOTS, LONG, SOON_SIGN, PICKED] = EVENT_LAYERS;
  const visibility = () => enabled ? 'visible' : 'none';
  // 층마다 그릴 행사: 고른 칸만 · 고른 행사(PICKED)는 하나
  const filterOf = (id:typeof EVENT_LAYERS[number]):FilterSpecification => {
    const parts:ExpressionSpecification[] = kind === 'all' ? [] : [['==', ['get', 'kind'], kind]];
    if (id === LONG) parts.push(['!', SOON]);
    if (id === SOON_SIGN) parts.push(SOON);
    if (id === PICKED) parts.push(['==', ['get', 'i'], picked]);
    return ['all', ...parts];
  };
  const applyFilter = () => { for (const id of EVENT_LAYERS) if (map.getLayer(id)) map.setFilter(id, filterOf(id)) };
  // 넣을 자리: beforeId(역 이름표) 아래 — MapLibre 는 위 층부터 자리를 잡으니 역 이름이 먼저다
  const under = () => beforeId && map.getLayer(beforeId) ? beforeId : undefined;
  // 고른 행사는 그 자리의 맨 위에서 겹쳐도 그린다 — 지도가 움직여도 다른 글자에 밀려 점이 되지 않고, 장소 이름이 비켜선다
  const pick = (index:number) => { picked = index; if (!map.getLayer(PICKED)) return; map.setFilter(PICKED, filterOf(PICKED)); if (index >= 0) map.moveLayer(PICKED, under()) };
  // 흐림(길찾기 경로 보기 때 역 · 노선처럼 물러난다 — ui/journey.mts focusRoute)
  const FADE_PAINT = [[DOTS, 'circle-opacity'], [DOTS, 'circle-stroke-opacity'], ...[LONG, SOON_SIGN, PICKED].flatMap(id => [[id, 'icon-opacity'], [id, 'text-opacity']] as const)] as const;
  const applyFade = () => { for (const [id, key] of FADE_PAINT) if (map.getLayer(id)) map.setPaintProperty(id, key, alpha) };
  const plate = (name:'soon' | 'long') => `${PLATE_IMAGE}${name}-${look}`;
  const plateOf:Record<typeof LONG | typeof SOON_SIGN | typeof PICKED, () => string | ExpressionSpecification> = { [LONG]: () => plate('long'), [SOON_SIGN]: () => plate('soon'), [PICKED]: () => ['case', SOON, plate('soon'), plate('long')] };
  function addPlates() {
    for (const [name, fill] of [['soon', INK], ['long', PAPER]] as const) {
      if (map.hasImage(plate(name))) continue;
      const image = plateImage(fill, name === 'soon' ? EDGE[look] : INK);
      if (image) map.addImage(plate(name), image, PLATE_FIT);
    }
  }
  function addLayers() {
    if (added) return;
    added = true;
    map.addSource(SOURCE, { type: 'geojson', data: eventPoints(body) });
    const before = under();
    addPlates();
    // 안내판이 자리를 못 잡은 행사는 점으로 남는다
    map.addLayer({ id: DOTS, type: 'circle', source: SOURCE, filter: filterOf(DOTS), layout: { visibility: visibility(), 'circle-sort-key': ['-', 0, ['get', 'order']] },   // 같은 자리에 겹치면 먼저 끝나는 점이 위
      paint: { 'circle-radius': ['case', SOON, 5, 3.6], 'circle-color': ['case', SOON, YELLOW, INK], 'circle-stroke-width': ['case', SOON, 2, 1.5], 'circle-stroke-color': ['case', SOON, INK, PAPER] } }, before);
    const sign = (id:typeof LONG | typeof SOON_SIGN | typeof PICKED) => ({ visibility: visibility(), 'icon-image': plateOf[id](), 'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 4, 2, 4],
      'text-field': SIGN_TEXT, 'text-font': ['Noto Sans Bold'], 'text-size': ['case', SOON, 13, 11], 'text-anchor': 'bottom', 'text-offset': [0, -1.2], 'text-max-width': 40, 'symbol-sort-key': ['get', 'order'] } satisfies SymbolLayerSpecification['layout']);
    const paint:SymbolLayerSpecification['paint'] = { 'text-color': ['case', SOON, PAPER, INK] };
    map.addLayer({ id: LONG, type: 'symbol', source: SOURCE, minzoom: LONG_ZOOM, filter: filterOf(LONG), layout: sign(LONG), paint }, before);
    map.addLayer({ id: SOON_SIGN, type: 'symbol', source: SOURCE, minzoom: SOON_ZOOM, filter: filterOf(SOON_SIGN), layout: sign(SOON_SIGN), paint }, before);
    map.addLayer({ id: PICKED, type: 'symbol', source: SOURCE, filter: filterOf(PICKED), layout: { ...sign(PICKED), 'icon-allow-overlap': true, 'text-allow-overlap': true }, paint }, before);
    if (alpha !== 1) applyFade();   // 켜기 전에 경로를 보여 줬으면
  }
  // 날짜가 바뀌었거나 오래됐으면 다시 받는다(받는 중이면 그것을 기다린다). 실패하면 있던 목록 그대로
  function refresh():Promise<void> {
    const stale = !body || Date.now() - fetchedAt > REFRESH_MS;
    if (!stale) return Promise.resolve();
    loading ??= fetcher(EVENTS_URL).then(res => res.ok ? res.json() as Promise<EventsResponse> : null).then(next => {
      if (next?.ok && Array.isArray(next.events)) { body = next; fetchedAt = Date.now(); pick(-1); map.getSource<GeoJSONSource>(SOURCE)?.setData(eventPoints(body)); onLoad?.() }
    }).catch(() => {}).finally(() => { loading = null });
    return loading;
  }
  return {
    get enabled() { return enabled },
    // 행사 목록용: 받아 둔 응답(아직 없으면 null)과 받기 — 층이 꺼져 있어도 받는다(지도에는 켤 때만 그린다)
    get body() { return body },
    load:refresh,
    // 분류 걸러보기: 고른 칸(전체 · 전시 …) — 지도 점과 목록이 같이 따른다
    get kind() { return kind },
    setKind(next:EventKind) { kind = next; picked = -1; applyFilter() },
    setEnabled(on:boolean) {
      enabled = on;
      if (on) { addLayers(); refresh() } else pick(-1);
      for (const id of EVENT_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility());
    },
    // 흐림 정도(1 = 그대로) — 층을 켜기 전에 불러도 켤 때 따른다
    setFade(next:number) { alpha = next; applyFade() },
    setTheme(next:Theme) {
      look = next;
      if (!added) return;
      addPlates();
      for (const id of [LONG, SOON_SIGN, PICKED] as const) map.setLayoutProperty(id, 'icon-image', plateOf[id]());
    },
    // 고른 행사(지도에서 누른 것 · 목록에서 고른 것)의 안내판을 남긴다 · null 이면 푼다
    choose(event:DayEvent | null):void { pick(event && body ? body.events.indexOf(event) : -1) },
    // 누른 자리의 행사(켜져 있을 때만 · 손가락 크기만큼 넓게) — 없으면 null. 찾기만 한다(길게 누름 확인도 부른다)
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
