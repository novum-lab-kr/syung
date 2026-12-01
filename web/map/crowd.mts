// 서울 실시간 혼잡도 층: 서울시 주요 121곳(GET /api/crowd)의 영역을 지도에 색으로 칠하고, 역 시트 · 장소 카드 · 길찾기 경로마다 글 한 줄을 만든다.
// 응답 모양은 서버 server/services/crowd.py `snapshot` 그대로(계획서 plans/feature/20261201-슝-서울-실시간-혼잡도.md 1단계 계약).
// 사용자 결정(2026-12-01): 지도는 약간 붐빔 · 붐빔만 칠한다 · 길찾기는 경로마다 한 줄(도착 시각을 가까운 정시로 맞춘 그 시각 예보) · 영역이 겹치면 점이 드는 가장 작은 영역.
// 색 · 투명도 · 층 차례는 시안(plans/artifacts/20261201-syung-crowd-mockup) 값. 자료가 없거나 못 받으면 층도 줄도 그리지 않는다(가짜 값 없음).
// 셈(응답 → 영역 찾기 · 글 한 줄)은 위쪽 함수들(Node 시험이 부른다), 지도에 붙이기는 createCrowdLayer.
import type { ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MapLibre } from 'maplibre-gl';

export const CROWD_URL = '/api/crowd';
export const CROWD_LEVELS = ['여유', '보통', '약간 붐빔', '붐빔'] as const;
type Ring = [number, number][];
type Geometry = { type:'Polygon'; coordinates:Ring[] } | { type:'MultiPolygon'; coordinates:Ring[][] };
export interface CrowdForecast { time:string; level:number }
export interface CrowdPlace { code:string; name:string; category:string; areaM2:number; level:number; message:string; updatedAt:string; forecast:CrowdForecast[] }
interface CrowdFeature { type:'Feature'; properties:CrowdPlace; geometry:Geometry }
export interface CrowdResponse { ok:boolean; fetchedAt:string | null; levels:string[]; type:'FeatureCollection'; features:CrowdFeature[] }

// 색(서울시 4단계 차례 — 초록 · 노랑 · 주황 · 빨강): 노랑은 슝 노랑 · 내 위치 노랑과 겹치지 않게 겨자색 쪽, 다크는 어두운 바탕에서 읽히게 밝게
export const CROWD_COLORS = {
  light: ['#1f9d5a', '#d9a400', '#ef7a1a', '#e0393e'],
  dark: ['#3fd68a', '#ffd23f', '#ff9a45', '#ff5a5f'],
} as const;
type Theme = keyof typeof CROWD_COLORS;
const LABEL = { light: { color: '#2b2b2b', halo: 'rgba(255,255,255,.92)' }, dark: { color: '#f1f1ee', halo: 'rgba(20,21,24,.92)' } } as const;
export const PAINTED_FROM = 2;   // 지도에 칠하는 단계: 약간 붐빔 · 붐빔만

const isLevel = (value:unknown):value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < CROWD_LEVELS.length;
// 영역 좌표 모양 검사(깨진 응답이 셈 · 그리기에서 예외를 내지 않게): 고리는 [경도, 위도] 숫자 쌍 4개 이상
const isRing = (value:unknown) => Array.isArray(value) && value.length >= 4 && value.every(point => Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]));
const isRings = (value:unknown) => Array.isArray(value) && value.length > 0 && value.every(isRing);
function isGeometry(value:unknown):value is Geometry {
  if (!value || typeof value !== 'object') return false;
  const { type, coordinates } = value as { type?:unknown; coordinates?:unknown };
  if (type === 'Polygon') return isRings(coordinates);
  return type === 'MultiPolygon' && Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every(isRings);
}

// 응답에서 쓸 수 있는 곳만(단계가 0~3 · 영역이 있는 것). ok 가 아니면 하나도 없다
export function crowdPlaces(body:CrowdResponse | null):CrowdFeature[] {
  if (!body?.ok || !Array.isArray(body.features)) return [];
  return body.features.filter(feature => feature?.properties && isLevel(feature.properties.level) && isGeometry(feature.geometry));
}

// 점이 고리들 안에 드는가(짝홀 — 구멍 고리 안이면 밖)
function inRings(lng:number, lat:number, rings:Ring[]):boolean {
  let inside = false;
  for (const ring of rings) {
    for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
      const [x1, y1] = ring[index]!, [x2, y2] = ring[prev]!;
      if ((y1 > lat) !== (y2 > lat) && lng < (x2 - x1) * (lat - y1) / (y2 - y1) + x1) inside = !inside;
    }
  }
  return inside;
}
function contains(geometry:Geometry, lng:number, lat:number):boolean {
  return geometry.type === 'Polygon' ? inRings(lng, lat, geometry.coordinates) : geometry.coordinates.some(polygon => inRings(lng, lat, polygon));
}

// 이름표 자리: 영역 안의 한 점. 칠하기 원천에 이름표를 달면 큰 영역은 타일 조각마다 이름표가 하나씩 생겨 겹쳐 보인다(2026-12-01 캡처)
// 가장 넓은 조각의 테두리 상자 가운데 위도를 가로로 그어, 고리들과 만나는 점 사이(짝홀 — 안쪽 구간) 중 가장 긴 구간의 가운데
export function labelPoint(geometry:Geometry):[number, number] | null {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let best:{ rings:Ring[]; south:number; north:number; area:number } | null = null;
  for (const rings of polygons) {
    const outer = rings[0];
    if (!outer?.length) continue;
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    for (const [lng, lat] of outer) { west = Math.min(west, lng); east = Math.max(east, lng); south = Math.min(south, lat); north = Math.max(north, lat); }
    const area = (east - west) * (north - south);
    if (!best || area > best.area) best = { rings, south, north, area };
  }
  if (!best) return null;
  const lat = (best.south + best.north) / 2, cuts:number[] = [];
  for (const ring of best.rings) {
    for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
      const [x1, y1] = ring[index]!, [x2, y2] = ring[prev]!;
      if ((y1 > lat) !== (y2 > lat)) cuts.push((x2 - x1) * (lat - y1) / (y2 - y1) + x1);
    }
  }
  cuts.sort((left, right) => left - right);
  let point:[number, number] | null = null, widest = -1;
  for (let index = 0; index + 1 < cuts.length; index += 2) {
    const width = cuts[index + 1]! - cuts[index]!;
    if (width > widest) { widest = width; point = [(cuts[index]! + cuts[index + 1]!) / 2, lat]; }
  }
  return point;
}

// 점이 드는 영역 중 가장 작은 곳(사용자 결정 — 시청 한 점이 세 영역 안이면 그중 작은 곳). 어디에도 안 들면 null
export function crowdAt(body:CrowdResponse | null, lat:number, lng:number):CrowdPlace | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let best:CrowdPlace | null = null;
  for (const feature of crowdPlaces(body)) {
    const place = feature.properties;
    if (best && place.areaM2 >= best.areaM2) continue;
    if (contains(feature.geometry, lng, lat)) best = place;
  }
  return best;
}

// 한국 시각의 시(0~23) — 서버 시각은 +09:00 ISO 라 기기 시간대와 상관없이 맞춘다
const KST_MS = 9 * 3600 * 1000;
const kstHour = (ms:number) => new Date(ms + KST_MS).getUTCHours();

// 글 한 줄 그릴 거리: 점 색 단계 · 장소 이름 · 단계 이름 · 붙는 글자
export interface CrowdNowView { level:number; name:string; levelName:string; next:string }
// 지금 + 다음 바뀌는 때(역 시트 · 장소 카드): 「광화문·덕수궁 지금 보통 · 18시부터 약간 붐빔」. 예보에서 바뀌는 때가 없으면 지금만
export function crowdNowView(place:CrowdPlace | null):CrowdNowView | null {
  if (!place) return null;
  const now = Date.parse(place.updatedAt);
  const change = place.forecast.find(item => isLevel(item.level) && item.level !== place.level && Date.parse(item.time) > now);
  const next = change ? `${kstHour(Date.parse(change.time))}시부터 ${CROWD_LEVELS[change.level]}` : '';
  return { level: place.level, name: place.name, levelName: CROWD_LEVELS[place.level]!, next };
}

// 길찾기 경로 한 줄 그릴 거리: 「18시쯤 도착 · 광화문·덕수궁 약간 붐빔」
export interface CrowdArriveView { level:number; hour:number; name:string; levelName:string }
// 도착 시각(ms)을 가까운 정시로 맞춰 그 시각 예보. 그 정시가 마지막 집계 시각의 시보다 앞서거나 같으면(아직 예보 칸이 없는 지금 시) 지금 단계, 예보 밖이면 null
export function crowdArriveView(place:CrowdPlace | null, arriveMs:number):CrowdArriveView | null {
  if (!place || !Number.isFinite(arriveMs)) return null;
  const hourMs = Math.round(arriveMs / 3600000) * 3600000;
  const updated = Date.parse(place.updatedAt);
  let level:number | null = null;
  if (Number.isFinite(updated) && hourMs <= Math.floor(updated / 3600000) * 3600000) level = place.level;
  else level = place.forecast.find(item => Date.parse(item.time) === hourMs && isLevel(item.level))?.level ?? null;
  if (level === null) return null;
  return { level, hour: kstHour(hourMs), name: place.name, levelName: CROWD_LEVELS[level]! };
}

// 길찾기 도착 시각: 출발 기준 날짜(한국 날짜) + 경로의 「HH:MM」(한국 시각) → ms. 도착이 출발보다 이르면 다음 날, 출발이 기준 시각보다 12시간 넘게 이르면 둘 다 다음 날
export function arrivalMs(base:Date, leaveBy:string, arrives:string):number {
  const minutes = (text:string) => { const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim()); return match ? Number(match[1]) * 60 + Number(match[2]) : NaN; };
  const leave = minutes(leaveBy), arrive = minutes(arrives);
  if (!Number.isFinite(arrive)) return NaN;
  const local = new Date(base.getTime() + KST_MS);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - KST_MS;
  const baseMinutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  let days = 0;
  if (Number.isFinite(leave) && leave < baseMinutes - 12 * 60) days += 1;
  if (Number.isFinite(leave) && arrive < leave) days += 1;
  return dayStart + days * 86400000 + arrive * 60000;
}

// 지도 색 · 투명도(시안 값): 칠하기 멀리 .30 → 가까이 .10(다크는 같은 값이 탁해 보여 .04 낮춤) · 테두리 .75 · 줌 따라 0.6 → 2.2 px
function look(theme:Theme) {
  const colors = CROWD_COLORS[theme];
  const color = ['match', ['get', 'level'], 0, colors[0], 1, colors[1], 2, colors[2], colors[3]] as ExpressionSpecification;
  const base = theme === 'dark' ? -0.04 : 0;
  return {
    color,
    fillOpacity: ['interpolate', ['linear'], ['zoom'], 10, 0.30 + base, 13, 0.18 + base, 16, 0.10 + base] as ExpressionSpecification,
    text: ['format', '● ', { 'text-color': color }, ['concat', ['get', 'name'], ' ', ['get', 'levelName']], {}] as ExpressionSpecification,
  };
}

// 지도에 올리는 점 속성: 이름표 글자에 단계 이름을 붙이고, 작은 영역 이름표가 먼저 자리를 잡게 면적을 둔다 · 누른 영역을 응답에서 다시 찾게 장소 코드
function mapData(body:CrowdResponse | null) {
  return { type: 'FeatureCollection' as const, features: crowdPlaces(body).map(feature => ({ type: 'Feature' as const, geometry: feature.geometry,
    properties: { code: feature.properties.code, name: feature.properties.name, level: feature.properties.level, levelName: CROWD_LEVELS[feature.properties.level], size: feature.properties.areaM2 } })) };
}

// 범례를 보일지: 칠한 영역(약간 붐빔 · 붐빔)의 테두리 상자 [서, 남, 동, 북] 중 하나라도 화면 상자와 겹치는가
export type Box = [number, number, number, number];
export function paintedBoxes(body:CrowdResponse | null):Box[] {
  const boxes:Box[] = [];
  for (const feature of crowdPlaces(body)) {
    if (feature.properties.level < PAINTED_FROM) continue;
    const box:Box = [Infinity, Infinity, -Infinity, -Infinity];
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const rings of polygons) for (const [lng, lat] of rings[0] ?? []) { box[0] = Math.min(box[0], lng); box[1] = Math.min(box[1], lat); box[2] = Math.max(box[2], lng); box[3] = Math.max(box[3], lat); }
    if (box[0] <= box[2]) boxes.push(box);
  }
  return boxes;
}
export const anyInView = (boxes:Box[], view:Box) => boxes.some(box => box[0] <= view[2] && box[2] >= view[0] && box[1] <= view[3] && box[3] >= view[1]);

// 누른 자리의 칠한 영역들(지도가 돌려준 속성) 중 가장 작은 곳의 장소 — 응답에서 코드로 다시 찾는다(예보는 지도 속성에 없다)
export function pickedPlace(body:CrowdResponse | null, hits:{ code?:unknown; size?:unknown }[]):CrowdPlace | null {
  let code:unknown = null, smallest = Infinity;
  for (const hit of hits) if (typeof hit.size === 'number' && hit.size < smallest) { smallest = hit.size; code = hit.code; }
  if (typeof code !== 'string') return null;
  return crowdPlaces(body).find(feature => feature.properties.code === code && feature.properties.level >= PAINTED_FROM)?.properties ?? null;
}
// 이름표 원천: 영역마다 점 하나(labelPoint) — 칠하기와 같은 이름 · 단계 · 크기
function labelData(body:CrowdResponse | null) {
  const features = [];
  for (const feature of mapData(body).features) {
    const point = labelPoint(feature.geometry);
    if (point) features.push({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: point }, properties: feature.properties });
  }
  return { type: 'FeatureCollection' as const, features };
}

// 본체가 넘기는 것(이 파일이 쓰는 칸만)
export interface CrowdLayerOptions { map:MapLibre; fetcher:typeof fetch; theme:Theme; onLoad?:()=>void; onLegend?:(shown:boolean)=>void }
const SOURCE = 'crowd', LABEL_SOURCE = 'crowd-label';
export const CROWD_LAYERS = ['crowd-fill', 'crowd-line', 'crowd-label'] as const;
const REFRESH_MS = 5 * 60 * 1000;   // 서버가 5분마다 한 바퀴 모으니 그보다 자주 받지 않는다
const STALE_MS = 30 * 60 * 1000;   // 이만큼 못 받으면 받아 둔 것을 버린다(서버 STALE_SECONDS 와 같은 30분 — 묵은 「지금」을 보이지 않게)
const FILTER:FilterSpecification = ['>=', ['get', 'level'], PAINTED_FROM];

export function createCrowdLayer({ map, fetcher, theme, onLoad, onLegend }:CrowdLayerOptions) {
  let body:CrowdResponse | null = null, fetchedAt = 0, loading:Promise<void> | null = null, added = false, alpha = 1, now:Theme = theme;
  let boxes:Box[] = [], legend = false;
  // 범례: 칠한 영역이 화면 안에 하나라도 있을 때만(바뀔 때만 알린다) — 지도가 멈출 때 · 자료가 바뀔 때 다시 본다
  function legendCheck() {
    const bounds = map.getBounds();
    const shown = anyInView(boxes, [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]);
    if (shown !== legend) { legend = shown; onLegend?.(shown); }
  }
  map.on('moveend', legendCheck);
  function addLayers() {
    if (added) return;
    added = true;
    const paint = look(now);
    map.addSource(SOURCE, { type: 'geojson', data: mapData(body) });
    map.addSource(LABEL_SOURCE, { type: 'geojson', data: labelData(body) });
    // 칠하기 · 테두리는 바탕 이름표 아래(지하철 선 · 역 · 행사 · 열차 · 경로 보기 가림막은 위) · 이름표는 바탕 이름표 위 · 지하철 선 아래
    const ground = map.getLayer('bm-label-water') ? 'bm-label-water' : map.getLayer('routes') ? 'routes' : undefined;
    const top = map.getLayer('routes') ? 'routes' : undefined;
    map.addLayer({ id: CROWD_LAYERS[0], type: 'fill', source: SOURCE, filter: FILTER, paint: { 'fill-color': paint.color, 'fill-opacity': paint.fillOpacity } }, ground);
    map.addLayer({ id: CROWD_LAYERS[1], type: 'line', source: SOURCE, filter: FILTER,
      paint: { 'line-color': paint.color, 'line-opacity': 0.75, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 14, 1.4, 17, 2.2] } }, ground);
    map.addLayer({ id: CROWD_LAYERS[2], type: 'symbol', source: LABEL_SOURCE, filter: FILTER, minzoom: 14,
      layout: { 'text-field': paint.text, 'text-font': ['Noto Sans Bold'], 'text-size': 11.5, 'symbol-placement': 'point', 'text-padding': 6, 'symbol-sort-key': ['get', 'size'] },
      paint: { 'text-color': LABEL[now].color, 'text-halo-color': LABEL[now].halo, 'text-halo-width': 1.6, 'text-opacity': alpha } }, top);
  }
  function show(next:CrowdResponse | null) {
    body = next;
    map.getSource<GeoJSONSource>(SOURCE)?.setData(mapData(body));
    map.getSource<GeoJSONSource>(LABEL_SOURCE)?.setData(labelData(body));
    boxes = paintedBoxes(body);
    legendCheck();
  }
  // 받아 둔 것이 30분 넘게 묵었으면 비운다(연결 실패가 이어질 때)
  function current():CrowdResponse | null {
    if (body && Date.now() - fetchedAt > STALE_MS) show(null);
    return body;
  }
  // 오래됐으면 다시 받는다(받는 중이면 그것을 기다린다). ok 가 아니면 비운다(지도 · 글 줄 모두 안 그림) · 연결 실패면 30분까지 있던 것 그대로
  function refresh():Promise<void> {
    if (body && Date.now() - fetchedAt < REFRESH_MS) return Promise.resolve();
    loading ??= fetcher(CROWD_URL).then(res => res.ok ? res.json() as Promise<CrowdResponse> : null).then(next => {
      if (!next || typeof next !== 'object') return;
      const fresh = next.ok && Array.isArray(next.features) ? next : null;
      fetchedAt = Date.now();
      if (fresh) { body = fresh; addLayers(); }
      show(fresh);
      onLoad?.();
    }).catch(() => { current(); }).finally(() => { loading = null });
    return loading;
  }
  setInterval(() => { if (document.visibilityState === 'visible') refresh() }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh() });
  refresh();
  return {
    // 받아 둔 응답(없거나 ok 아님이면 null)
    get body() { return current() },
    load:refresh,
    // 점이 드는 가장 작은 영역의 지금 한 줄 · 도착 시각 한 줄(자료 없으면 null)
    nowAt(lat:number, lng:number) { return crowdNowView(crowdAt(current(), lat, lng)) },
    arriveAt(lat:number, lng:number, arriveMs:number) { return crowdArriveView(crowdAt(current(), lat, lng), arriveMs) },
    // 지도에서 누른 자리(화면 좌표)의 칠한 영역 한 줄(지금 + 다음 바뀌는 때) — 칠한 곳이 아니면 null
    tapAt(point:{ x:number; y:number }) {
      if (!map.getLayer(CROWD_LAYERS[0])) return null;
      const hits = map.queryRenderedFeatures([point.x, point.y], { layers: [CROWD_LAYERS[0]] }).map(feature => feature.properties as { code?:unknown; size?:unknown });
      return crowdNowView(pickedPlace(current(), hits));
    },
    // 흐림 정도(1 = 그대로 — 길찾기 경로 보기 때 이름표만. 칠하기는 경로 보기 가림막 아래라 같이 물러난다)
    setFade(next:number) { alpha = next; if (map.getLayer(CROWD_LAYERS[2])) map.setPaintProperty(CROWD_LAYERS[2], 'text-opacity', alpha) },
    setTheme(next:Theme) {
      now = next;
      if (!map.getLayer(CROWD_LAYERS[0])) return;
      const paint = look(now);
      map.setPaintProperty(CROWD_LAYERS[0], 'fill-color', paint.color); map.setPaintProperty(CROWD_LAYERS[0], 'fill-opacity', paint.fillOpacity);
      map.setPaintProperty(CROWD_LAYERS[1], 'line-color', paint.color);
      map.setLayoutProperty(CROWD_LAYERS[2], 'text-field', paint.text);
      map.setPaintProperty(CROWD_LAYERS[2], 'text-color', LABEL[now].color); map.setPaintProperty(CROWD_LAYERS[2], 'text-halo-color', LABEL[now].halo);
    },
  };
}
export type CrowdLayer = ReturnType<typeof createCrowdLayer>;
