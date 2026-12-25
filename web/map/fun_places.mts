// 즐길 곳 층: 서울의 랜드마크 · 공원 · 유적 · 박물관 들(GET /api/fun-places — 슝 서버가 나루에서 받아 둔 한국관광공사 자료)을 작은 점 + 이름으로 그린다(행사 안내판과 같이 켜져 뒤로 물러난 모양).
// 상단 줄 「즐길 곳」 · 설정 스위치로 켜고 끈다(기본 꺼짐 · 기기에 기억하지 않는다) · 줌 15 부터 보인다(역 · 열차를 가리지 않게 — 계획서 D2).
// 응답 모양은 서버 server/services/fun_places.py 그대로(계획서 plans/feature/20261222-슝-나루-즐길-곳-함께-쓰기.md 「계약 정본」).
// 셈은 위쪽 함수들(Node 시험이 부른다), 지도에 붙이기는 createFunPlaceLayer. 누른 곳의 자세히 보기는 화면 가운데 창(components/fun_place_modal.tsx).
import { lang, tr } from '../i18n/index.mts';
import type { FilterSpecification, GeoJSONSource, Map as MapLibre, PointLike } from 'maplibre-gl';
import { safeLink } from '../lib/course.mts';
import type { CoursePlaceView } from '../lib/course.mts';
import { addressLabel, placeLabel, trustedShown } from '../lib/place-name.mts';
import { linesText, linesWidth, withLines } from '../lib/label-lines.mts';
import { metresBetween } from '../lib/place-search.mts';
import { distanceText, eventLabel } from './events.mts';
import type { EventIconPart } from './events.mts';

export type FunPlaceKind = 'landmark' | 'park' | 'nature' | 'heritage_site' | 'modern_heritage' | 'temple' | 'temple_stay' | 'traditional_experience' | 'heritage_center' | 'museum' | 'art_museum' | 'market';
interface PlaceWords { name?:string; address?:string; overview?:string; homepage?:string }
type PlaceI18n = Record<string, PlaceWords>;
export interface FunPlace { id:string; kind:string; lat:number; lng:number; thumbnail:string; name:string; i18n?:PlaceI18n }
export interface FunPlacesResponse { ok:boolean; places:FunPlace[]; attribution:string[]; updatedAt:string | null }
export interface FunPlaceDetail { id:string; kind:string; lat:number; lng:number; image:string; imageLicense:string; name:string; address:string; overview:string; homepage?:string; i18n?:PlaceI18n }   // homepage: 공식 홈페이지(http · https) — 없으면 '' · 옛 서버는 칸이 없다

export const FUN_PLACES_URL = '/api/fun-places';
export const FUN_PLACE_ZOOM = 15;
const SOURCE = 'fun-places';
export const FUN_PLACE_LAYERS = ['fun-places-pin', 'fun-places-name'] as const;
const REFRESH_MS = 6 * 60 * 60 * 1000;   // 서버가 나루에서 새로 받는 간격과 같게

// 종류마다 이름(나루 앱과 같은 말) · 핀 색 · 핀 머리 안 그림. 색은 비슷한 곳끼리 다섯 묶음(명소 파랑 · 초록 · 전통 갈색 · 전시 보라 · 시장 주황)이고 종류는 그림으로 가른다.
// 그림: 24칸 기준 흰 선 · 흰 채움(fill) — 지도 핀(캔버스)과 창의 종류 딱지(SVG)가 같이 쓴다
const SIGHT = '#2563c9', GREEN = '#2f8f46', OLD = '#96561c', SHOW = '#7048e8', SHOP = '#d9560b';
const HANOK:EventIconPart = { d: 'M2.5 11c3.5-.6 7-2.6 9.5-6 2.5 3.4 6 5.4 9.5 6z', fill: true };
export const FUN_PLACE_LOOK:Record<FunPlaceKind | 'etc', { name:string; color:string; icon:EventIconPart[] }> = {
  landmark: { name: tr('랜드마크'), color: SIGHT, icon: [{ d: 'M12 2v6M10 12l-2 9.5M14 12l2 9.5M9 21.5h6' }, { d: 'M7 8h10l-1.5 4h-7z', fill: true }] },   // 전망 탑
  park: { name: tr('공원'), color: GREEN, icon: [{ d: 'M12 13v8.5' }, { d: 'M12 2.5a5 5 0 0 1 4.8 6.2A4 4 0 0 1 16 16H8a4 4 0 0 1-.8-7.3A5 5 0 0 1 12 2.5z', fill: true }] },   // 나무
  nature: { name: tr('자연'), color: GREEN, icon: [{ d: 'M2 19.5L9 6l4.5 8L16 10.5l6 9z', fill: true }] },   // 산
  heritage_site: { name: tr('역사 유적'), color: OLD, icon: [HANOK, { d: 'M5.5 11v9M18.5 11v9M3 20.5h18M10 20v-5h4v5' }] },   // 궁궐 문
  modern_heritage: { name: tr('근대건축'), color: SIGHT, icon: [{ d: 'M3 9l9-6 9 6z', fill: true }, { d: 'M6 10v8M12 10v8M18 10v8M3 20.5h18' }] },   // 기둥 건물
  temple: { name: tr('사찰'), color: OLD, icon: [{ d: 'M7 5.5L12 2l5 3.5zM5 11.5l7-4 7 4zM3 17.5l9-4 9 4z', fill: true }, { d: 'M12 17v4.5' }] },   // 탑
  temple_stay: { name: tr('템플스테이'), color: OLD, icon: [{ d: 'M12 5c3 3 3.5 8 0 13-3.5-5-3-10 0-13z', fill: true }, { d: 'M3 11c.5 5 4 8 9 8s8.5-3 9-8c-2.5 0-4.5 1-6 2.5M3 11c2.5 0 4.5 1 6 2.5' }] },   // 연꽃
  traditional_experience: { name: tr('전통문화 체험'), color: OLD, icon: [{ d: 'M12 21L3 9.5a13 13 0 0 1 18 0z' }, { d: 'M12 21L8 7M12 21l4-14' }] },   // 부채
  heritage_center: { name: tr('문화 전수 시설'), color: OLD, icon: [{ d: 'M5 5.5l14 13M19 5.5l-14 13' }, { d: 'M2.5 5h4v14h-4zM17.5 5h4v14h-4z', fill: true }] },   // 장구
  museum: { name: tr('박물관'), color: SHOW, icon: [{ d: 'M9 3h6M10 3v3.5C6 8 5 11 5 13.5c0 4 3 7.5 7 7.5s7-3.5 7-7.5c0-2.5-1-5.5-5-7V3' }, { d: 'M6 12.5h12v3H6z', fill: true }] },   // 항아리
  art_museum: { name: tr('미술관'), color: SHOW, icon: [{ d: 'M4 5h16v14H4z' }, { d: 'M4 18l5.5-6 4 4 2.5-2.5 4 4.5z', fill: true }] },   // 액자
  market: { name: tr('시장'), color: SHOP, icon: [{ d: 'M4 4h16l1.5 6h-19z', fill: true }, { d: 'M5 11v9.5h14V11' }] },   // 차양 가게
  etc: { name: tr('즐길 곳'), color: SIGHT, icon: [{ d: 'm12 2.5 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z', fill: true }] },   // 서버가 새 종류를 더했을 때
};
export const funPlaceLook = (kind:string) => FUN_PLACE_LOOK[lookId(kind)];
const lookId = (kind:string):FunPlaceKind | 'etc' => Object.hasOwn(FUN_PLACE_LOOK, kind) ? kind as FunPlaceKind : 'etc';

// 명소 탭의 종류 줄(전체 + 핀 색과 같은 다섯 묶음 — 2026-12-23 사용자 결정 시안 A). 묶음에 없는 새 종류(etc)는 전체에만. look: 칸의 그림 · 색을 빌려 올 종류
export type SightGroup = 'all' | 'landmark' | 'park' | 'history' | 'art' | 'market';
export const SIGHT_GROUPS:{ id:SightGroup; look:FunPlaceKind | 'etc'; kinds:FunPlaceKind[] }[] = [
  { id: 'all', look: 'etc', kinds: [] },
  { id: 'landmark', look: 'landmark', kinds: ['landmark', 'modern_heritage'] },
  { id: 'park', look: 'park', kinds: ['park', 'nature'] },
  { id: 'history', look: 'heritage_site', kinds: ['heritage_site', 'temple', 'temple_stay', 'traditional_experience', 'heritage_center'] },
  { id: 'art', look: 'museum', kinds: ['museum', 'art_museum'] },
  { id: 'market', look: 'market', kinds: ['market'] },
];
const kindsOf = (group:SightGroup):string[] => SIGHT_GROUPS.find(({ id }) => id === group)?.kinds ?? [];
const inGroup = (kind:string, group:SightGroup):boolean => group === 'all' || kindsOf(group).includes(kind);

// 화면 언어의 글(서버가 그 언어 → 영어 차례로 채워 둔다 · 없으면 이름 · 주소는 로마자 — 소개 글은 한국어 원문)
const unsaid = (key:keyof PlaceWords, korean:string):string => {
  if (key === 'name') return placeLabel(korean);
  return key === 'address' ? addressLabel(korean) : korean;
};
const wordOf = (place:PlaceWords & { i18n?:PlaceI18n }, key:keyof PlaceWords):string => {
  const said = place.i18n?.[lang()]?.[key], korean = (place[key] ?? '').trim();
  if (typeof said !== 'string') return unsaid(key, korean);
  return (key === 'name' ? trustedShown(korean, said) : said.trim()) || unsaid(key, korean);
};

// 핀 이름: 한글 · 한자는 행사와 같은 길이, 라틴 글자는 폭이 좁고 앞 낱말이 같은 곳이 많아(National Museum of …) 길게 두고 줄을 바꾼다
const LATIN_CHARS = 28;
const NAME_EM = 9;   // 이름표 최대 폭(글자)
export function funPlaceLabel(name:string):string {
  if (/[^\u0000-\u024f\u2010-\u2027]/.test(name)) return eventLabel(name);
  return name.length <= LATIN_CHARS ? name : `${name.slice(0, LATIN_CHARS).trimEnd()}…`;
}

// 응답 → 지도 점(자리가 숫자가 아니거나 이름이 빈 곳은 뺀다). i 는 응답 places 의 자리
export function funPlacePoints(body:FunPlacesResponse | null) {
  const features = (body?.ok ? body.places : []).flatMap((place, i) => {
    const name = wordOf(place, 'name');
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng) || !name) return [];
    return [{ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [place.lng, place.lat] as [number, number] }, properties: { i, name: funPlaceLabel(name), kind: lookId(place.kind), lat: place.lat } }];
  });
  return { type: 'FeatureCollection' as const, features: withLines(features, 'name', NAME_EM) };
}

// 「문화 · 명소」 시트의 명소 탭 줄: 기준점(내 위치 · 없으면 지도 가운데)에서 가까운 차례 · 고른 묶음만. 지도 점과 같은 곳만(자리 · 이름 없는 곳은 뺀다) · i 는 응답 places 의 자리
export interface FunPlaceRow { i:number; place:FunPlace; metres:number }
export function funPlaceRows(body:FunPlacesResponse | null, from:{ lat:number; lng:number }, group:SightGroup = 'all'):FunPlaceRow[] {
  return (body?.ok ? body.places : [])
    .flatMap((place, i) => inGroup(place.kind, group) && Number.isFinite(place.lat) && Number.isFinite(place.lng) && wordOf(place, 'name') ? [{ i, place, metres: metresBetween(from, place) }] : [])
    .sort((left, right) => left.metres - right.metres);
}
// 줄 하나 → 행사 줄과 같은 칸(이름 · 종류 · 거리 · 사진). 종류 이름은 이미 화면 언어 · 딱지 색은 지도 핀 묶음 색
export function funPlaceRowView({ place, metres }:FunPlaceRow):{ place:CoursePlaceView; color:string } {
  const { name, color } = funPlaceLook(place.kind);
  return { place: { name: wordOf(place, 'name'), kind: name, walk: distanceText(metres), event: '', link: '', image: safeLink(place.thumbnail) }, color };
}

// 창에 그릴 것: 누르자마자는 목록에 있던 것(이름 · 작은 사진)으로 열고 상세가 오면 채운다. state 는 소개 · 주소를 받는 중 · 받음 · 못 받음
export interface FunPlaceView { name:string; kind:string; address:string; overview:string; homepage:string; image:string; source:string; state:'loading' | 'ready' | 'failed' }
// 출처: 서버는 한국어 이름으로 준다 — 아는 이름만 화면 언어로, 나머지는 그대로
const sourceName = (name:string):string => name === '한국관광공사 TourAPI' ? tr('한국관광공사 TourAPI') : name;
export function funPlaceView(place:FunPlace, detail:FunPlaceDetail | null | 'failed', attribution:string[]):FunPlaceView {
  const base = { kind: place.kind, source: attribution.map(sourceName).join(' · ') };
  if (!detail || detail === 'failed') return { ...base, name: wordOf(place, 'name'), address: '', overview: '', homepage: '', image: safeLink(place.thumbnail), state: detail ? 'failed' : 'loading' };
  return { ...base, name: wordOf(detail, 'name'), address: wordOf(detail, 'address'), overview: wordOf(detail, 'overview'), homepage: safeLink(wordOf(detail, 'homepage')), image: safeLink(detail.image) || safeLink(place.thumbnail), state: 'ready' };
}

// 앱 지도 모드에서 누른 곳 → 앱에 보낼 칸(ui/app_bridge.mts FunPlaceTapInfo). 이름은 한국어 원문 — 번역 · 상세는 앱이 id 로 제 목록 · 상세 API 에서
export const funPlaceTapInfo = (place:FunPlace) => ({ id: place.id, kind: place.kind, name: place.name.trim(), thumbnail: safeLink(place.thumbnail), lat: place.lat, lng: place.lng });

// [가는 길]로 길찾기에 넘기는 이름: 번역이 있으면 그것, 없으면 한국어 원문 — 승차권 · 타고 가기에 저장되는 값이라 로마자로 바꾼 글(funPlaceView)을 넘기지 않는다
export const funPlaceRouteName = (place:FunPlace):string => trustedShown(place.name, place.i18n?.[lang()]?.name ?? '') || place.name.trim();

const LABEL = { light: { color: '#6b675c', halo: '#ffffff' }, dark: { color: '#c9c4b6', halo: '#141414' } } as const;
type Theme = keyof typeof LABEL;
export interface FunPlaceLayerOptions { map:MapLibre; fetcher:typeof fetch; theme:Theme; beforeId?:string; onLoad?:() => void }   // beforeId: 이 층 바로 아래에 넣는다(역 이름표) · onLoad: 받기가 끝날 때마다(못 받아도) — 상단 줄의 「불러오지 못했어요」 를 맞추게

export function createFunPlaceLayer({ map, fetcher, theme, beforeId, onLoad }:FunPlaceLayerOptions) {
  let body:FunPlacesResponse | null = null, fetchedAt = 0, loading:Promise<void> | null = null, enabled = false, added = false, failed = false, look = theme, alpha = 1, group:SightGroup = 'all';
  const [PIN, NAME] = FUN_PLACE_LAYERS;
  const visibility = () => enabled ? 'visible' : 'none';
  const filterOf = ():FilterSpecification | null => group === 'all' ? null : ['in', ['get', 'kind'], ['literal', kindsOf(group)]];
  function addLayers() {
    if (added) return;
    added = true;
    map.addSource(SOURCE, { type: 'geojson', data: funPlacePoints(body) });
    const before = beforeId && map.getLayer(beforeId) ? beforeId : undefined;
    map.addLayer({ id: PIN, type: 'circle', source: SOURCE, minzoom: FUN_PLACE_ZOOM, layout: { visibility: visibility() },
      paint: { 'circle-radius': 3, 'circle-color': '#8a8676', 'circle-stroke-width': 1.5, 'circle-stroke-color': '#ffffff', 'circle-opacity': alpha, 'circle-stroke-opacity': alpha } }, before);
    map.addLayer({ id: NAME, type: 'symbol', source: SOURCE, minzoom: FUN_PLACE_ZOOM,
      layout: { visibility: visibility(), 'text-field': linesText('name'), 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.4], 'text-max-width': linesWidth(NAME_EM), 'symbol-sort-key': ['get', 'lat'] },
      paint: { 'text-color': LABEL[look].color, 'text-halo-color': LABEL[look].halo, 'text-halo-width': 1.4, 'text-opacity': alpha } }, before);
    if (group !== 'all') applyFilter();
  }
  const applyFilter = () => { for (const id of FUN_PLACE_LAYERS) if (map.getLayer(id)) map.setFilter(id, filterOf()) };
  // 오래됐거나 아직 비었으면 다시 받는다(서버가 나루에서 아직 못 받았으면 빈 목록이 온다). 실패하면 있던 목록 그대로
  function refresh():Promise<void> {
    if (body?.places.length && Date.now() - fetchedAt <= REFRESH_MS) return Promise.resolve();
    failed = false;
    loading ??= fetcher(FUN_PLACES_URL).then(res => res.ok ? res.json() as Promise<FunPlacesResponse> : null).then(next => {
      if (!next?.ok || !Array.isArray(next.places)) return;
      body = next; fetchedAt = Date.now(); map.getSource<GeoJSONSource>(SOURCE)?.setData(funPlacePoints(body));
    }).catch(() => {}).finally(() => { loading = null; failed = !body?.places.length; onLoad?.() });
    return loading;
  }
  return {
    get enabled() { return enabled },
    get failed() { return failed },   // 다 받았는데 보일 곳이 없다(못 받음 · 서버가 아직 빈 목록)
    get body() { return body },   // 목록 탭용: 받아 둔 응답(아직 없으면 null)
    get attribution() { return body?.attribution ?? [] },
    load: refresh,
    get group() { return group },
    setGroup(next:SightGroup) { if (next === group) return; group = next; applyFilter() },   // 고른 묶음만 지도에도
    setEnabled(on:boolean) {
      enabled = on;
      if (on) { addLayers(); void refresh() }
      for (const id of FUN_PLACE_LAYERS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility());
    },
    // 길찾기 경로를 보는 동안 물러난다(행사 층과 같게)
    setFade(next:number) {
      alpha = next;
      if (map.getLayer(PIN)) { map.setPaintProperty(PIN, 'circle-opacity', alpha); map.setPaintProperty(PIN, 'circle-stroke-opacity', alpha); map.setPaintProperty(NAME, 'text-opacity', alpha) }
    },
    setTheme(next:Theme) {
      look = next;
      if (map.getLayer(NAME)) { map.setPaintProperty(NAME, 'text-color', LABEL[look].color); map.setPaintProperty(NAME, 'text-halo-color', LABEL[look].halo) }
    },
    // 누른 자리의 곳들(손가락 크기만큼 넓게 · 위에 보이는 것부터 · 켜져 있을 때만). 좌표가 같거나 핀이 겹친 곳은 여럿이 온다
    pickAt(point:{ x:number; y:number }):FunPlace[] {
      if (!enabled || !body || !map.getLayer(PIN)) return [];
      const { places } = body;
      const box:[PointLike, PointLike] = [[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]];
      const found = map.queryRenderedFeatures(box, { layers: [...FUN_PLACE_LAYERS] }).map(hit => Number(hit.properties?.['i']));
      return [...new Set(found)].flatMap(index => places[index] ?? []);
    },
    // 상세(주소 · 소개 · 큰 사진) — 못 받으면 'failed'
    detail(id:string):Promise<FunPlaceDetail | 'failed'> {
      return fetcher(`${FUN_PLACES_URL}/detail?id=${encodeURIComponent(id)}`).then(res => res.ok ? res.json() as Promise<{ place?:FunPlaceDetail }> : null).then(answer => answer?.place ?? 'failed' as const).catch(() => 'failed' as const);
    },
  };
}
