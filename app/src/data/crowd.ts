// 서울 실시간 혼잡도: 서버 GET /api/crowd 받기 + 역이 드는 영역의 지금 한 줄 셈.
// 셈 · 문구 · 색은 웹 web/map/crowd.mts(crowdPlaces · crowdAt · crowdNowView · CROWD_COLORS)와 같은 값 — 그 파일은 maplibre-gl 타입을 끌고 와서 앱이 못 가져온다(data/events.ts 와 같은 사정).
// 웹을 바꾸면 여기도 같이 바꾼다. 자료가 없거나 못 받으면 null(줄을 안 그린다 — 가짜 값 없음).
import { LANG_HEADERS, t } from '../i18n/t';
import { SERVER_ORIGIN } from '../config';
import { crowdPlaceLabel } from '../../../web/lib/place-name.mts';

const CROWD_LEVELS = [t('crowd.relaxed'), t('crowd.normal'), t('crowd.busyish'), t('crowd.busy')] as const;
// 점 색(웹 CROWD_COLORS · syung.css --crowd-0~3 — 지도 혼잡 층과 같은 색)
export const CROWD_COLORS = {
  light: ['#1f9d5a', '#d9a400', '#ef7a1a', '#e0393e'],
  dark: ['#3fd68a', '#ffd23f', '#ff9a45', '#ff5a5f'],
} as const;

type Ring = [number, number][];
type Geometry = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
interface CrowdForecast { time: string; level: number }
interface CrowdPlace { code: string; name: string; areaM2: number; level: number; updatedAt: string; forecast: CrowdForecast[] }
interface Area { place: CrowdPlace; geometry: Geometry }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isLevel = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < CROWD_LEVELS.length;
// 영역 좌표 모양 검사(웹 isGeometry 와 같다): 고리는 [경도, 위도] 숫자 쌍 4개 이상
const isRing = (value: unknown): value is Ring => Array.isArray(value) && value.length >= 4 && value.every((point) => Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]));
const isRings = (value: unknown): value is Ring[] => Array.isArray(value) && value.length > 0 && value.every(isRing);
function geometryOf(value: unknown): Geometry | null {
  if (!isRecord(value)) return null;
  const { type, coordinates } = value;
  if (type === 'Polygon' && isRings(coordinates)) return { type, coordinates };
  if (type === 'MultiPolygon' && Array.isArray(coordinates) && coordinates.length > 0 && coordinates.every(isRings)) return { type, coordinates: coordinates as Ring[][] };
  return null;
}
function forecastOf(value: unknown): CrowdForecast[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => (isRecord(item) && typeof item.time === 'string' && isLevel(item.level) ? [{ time: item.time, level: item.level }] : []));
}
// 응답의 한 곳 → 쓸 수 있는 영역(단계 0~3 · 영역 · 이름 · 면적이 있는 것만 — 웹 crowdPlaces)
function areaOf(value: unknown): Area | null {
  if (!isRecord(value) || !isRecord(value.properties)) return null;
  const geometry = geometryOf(value.geometry);
  const { code, name, areaM2, level, updatedAt, forecast } = value.properties;
  if (!geometry || typeof code !== 'string' || typeof name !== 'string' || typeof areaM2 !== 'number' || !Number.isFinite(areaM2) || !isLevel(level) || typeof updatedAt !== 'string') return null;
  return { geometry, place: { code, name, areaM2, level, updatedAt, forecast: forecastOf(forecast) } };
}

// 점이 고리들 안에 드는가(짝홀 — 구멍 고리 안이면 밖)
function inRings(lng: number, lat: number, rings: Ring[]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let index = 0, prev = ring.length - 1; index < ring.length; prev = index++) {
      const [x1, y1] = ring[index]!, [x2, y2] = ring[prev]!;
      if ((y1 > lat) !== (y2 > lat) && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside;
    }
  }
  return inside;
}
const contains = (geometry: Geometry, lng: number, lat: number) =>
  geometry.type === 'Polygon' ? inRings(lng, lat, geometry.coordinates) : geometry.coordinates.some((polygon) => inRings(lng, lat, polygon));

// 점이 드는 영역 중 가장 작은 곳(사용자 결정 2026-12-01 — 웹 crowdAt). 어디에도 안 들면 null
function crowdAt(areas: readonly Area[], lat: number, lng: number): CrowdPlace | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  let best: CrowdPlace | null = null;
  for (const area of areas) {
    if (best && area.place.areaM2 >= best.areaM2) continue;
    if (contains(area.geometry, lng, lat)) best = area.place;
  }
  return best;
}

// 한국 시각의 시(0~23) — 서버 시각은 +09:00 ISO 라 기기 시간대와 상관없이 맞춘다
const KST_MS = 9 * 3600 * 1000;
const kstHour = (ms: number) => new Date(ms + KST_MS).getUTCHours();

// 글 한 줄 그릴 거리(웹 CrowdNowView): 「광화문·덕수궁 지금 보통 · 18시부터 약간 붐빔」. 예보에서 바뀌는 때가 없으면 next 는 빈 글
export interface CrowdNowView { level: number; name: string; levelName: string; next: string }
function crowdNowView(place: CrowdPlace | null): CrowdNowView | null {
  if (!place) return null;
  const now = Date.parse(place.updatedAt);
  const change = place.forecast.find((item) => item.level !== place.level && Date.parse(item.time) > now);
  const next = change ? t('crowd.from', { hour: kstHour(Date.parse(change.time)), level: CROWD_LEVELS[change.level] ?? '' }) : '';
  return { level: place.level, name: crowdPlaceLabel(place.name), levelName: CROWD_LEVELS[place.level]!, next };
}

// 받아 둔 응답(앱 전체에 하나): 서버가 5분마다 한 바퀴 모으니 그보다 자주 받지 않고, 30분 넘게 못 받으면 버린다(웹 REFRESH_MS · STALE_MS)
const REFRESH_MS = 5 * 60 * 1000;
const STALE_MS = 30 * 60 * 1000;
let kept: { areas: Area[]; at: number } | null = null;
let loading: Promise<void> | null = null;

function refresh(): Promise<void> {
  if (kept && Date.now() - kept.at < REFRESH_MS) return Promise.resolve();
  loading ??= fetch(`${SERVER_ORIGIN}/api/crowd`, { cache: 'no-store', headers: LANG_HEADERS })
    .then((response) => (response.ok ? response.json() : null))
    .then((answer: unknown) => {
      if (!isRecord(answer)) return;   // 받긴 했는데 모양이 아니면 있던 것 그대로(연결 실패와 같게)
      // ok 가 아니면(서울시 받기 실패 · 자료 없음) 비운다 — 웹과 같이 줄을 안 그린다
      const areas = answer.ok === true && Array.isArray(answer.features) ? answer.features.flatMap((item: unknown) => areaOf(item) ?? []) : [];
      kept = { areas, at: Date.now() };
    })
    .catch(() => undefined)
    .finally(() => { loading = null; });
  return loading;
}

// 역 자리의 지금 한 줄(역 시트). 자료가 없거나 · 못 받았거나 · 30분 넘게 묵었거나 · 어느 영역에도 안 들면 null
export async function crowdNowAt(lat: number, lng: number): Promise<CrowdNowView | null> {
  await refresh();
  if (!kept || Date.now() - kept.at > STALE_MS) return null;
  return crowdNowView(crowdAt(kept.areas, lat, lng));
}
