// 오늘 문화행사: 서버 GET /api/course/events 받기 + 분류 · 정렬 · 글자 셈. 셈은 웹 web/map/events.mts · web/lib/course.mts 와 같은 값(웹 파일은 지도(DOM)를 끌고 와서 앱이 못 가져온다 — 순수한 course.mts · place-search.mts 만 그대로 쓴다).
import { LANG_HEADERS, t } from '../i18n/t';
import { SERVER_ORIGIN } from '../config';
import { eventKind, type EventKind } from '../sheets/eventKinds';
import { courseView, eventText, safeLink, type CoursePlaceView, type CourseResponse, type CourseView } from '../../../web/lib/course.mts';

export { courseView, eventText, safeLink };
export type { CoursePlaceView, CourseView };

export interface DayEvent { name: string; category: string; venue: string; date: string; free: boolean; fee: string; lat: number; lng: number; link: string; image: string }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

function eventOf(value: unknown): DayEvent | null {
  if (!isRecord(value)) return null;
  const { lat, lng } = value;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const name = text(value.name).trim();
  if (!name) return null;
  return {
    name, category: text(value.category).trim(), venue: text(value.venue).trim(), date: text(value.date).trim(), free: value.free === true, fee: text(value.fee).trim(),
    lat, lng, link: safeLink(text(value.link)), image: safeLink(text(value.image)),
  };
}

// 응답 모양이 다르면 던진다(바깥 입력). 좌표 · 이름 없는 행사는 뺀다(웹 eventPoints 와 같음)
export async function fetchEvents(): Promise<DayEvent[]> {
  const response = await fetch(`${SERVER_ORIGIN}/api/course/events`, { cache: 'no-store', headers: LANG_HEADERS });
  const answer: unknown = await response.json();
  if (!response.ok || !isRecord(answer) || answer.ok !== true || !Array.isArray(answer.events)) throw new Error('행사 응답이 다르다');
  return answer.events.flatMap((item: unknown) => eventOf(item) ?? []);
}

// 역 근처 행사(역 시트 「오늘 뭐 하지?」 · 도착역 근처): 행사 0곳 · 못 받음은 null
export async function fetchCourse(stationId: number): Promise<CourseView | null> {
  try {
    const response = await fetch(`${SERVER_ORIGIN}/api/course?station=${stationId}`, { cache: 'no-store', headers: LANG_HEADERS });
    if (!response.ok) return null;
    return courseView((await response.json()) as CourseResponse);
  } catch { return null; }
}

// 경로의 도착역: 마지막 탈것이 지하철일 때 그 내린 역(stations 끝 id · 이름은 to) — 웹 lib/journey-ui.mts arrivalStation
export function arrivalStation(plan: { legs: readonly { type: string; to?: string; stations?: readonly number[] }[] }): { id: number; name: string } | null {
  const ride = plan.legs.filter((leg) => leg.type === 'ride' || leg.type === 'bus').at(-1);
  const id = ride?.type === 'ride' ? ride.stations?.at(-1) : undefined;
  return ride && typeof id === 'number' && Number.isInteger(id) ? { id, name: ride.to ?? '' } : null;
}

export function eventKindCounts(events: readonly DayEvent[]): Record<EventKind, number> {
  const counts: Record<EventKind, number> = { all: 0, exhibit: 0, program: 0, stage: 0, film: 0, festival: 0 };
  for (const event of events) {
    counts.all += 1;
    const kind = eventKind(event.category);
    if (kind) counts[kind] += 1;
  }
  return counts;
}

// ---- 목록(웹 eventRows · distanceText)
function metresBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const half = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(half)));
}
export function distanceText(metres: number): string {
  const tens = Math.round(metres / 10) * 10;
  return tens < 1000 ? `${Math.max(10, tens)}m` : `${(metres / 1000).toFixed(1)}km`;
}
export interface EventRow { event: DayEvent; metres: number }
export function eventRows(events: readonly DayEvent[], from: { lat: number; lng: number }, kind: EventKind): EventRow[] {
  return events
    .filter((event) => kind === 'all' || eventKind(event.category) === kind)
    .map((event) => ({ event, metres: metresBetween(from.lat, from.lng, event.lat, event.lng) }))
    .sort((left, right) => left.metres - right.metres);
}

// 행사 → 목록 줄 · 역 시트 카드 글자(웹 eventCardView · eventRowView)
export function eventCardView(event: DayEvent, walk = ''): CoursePlaceView {
  return { name: event.name, kind: event.category, walk, event: eventText({ venue: event.venue, date: event.date, free: event.free, fee: event.fee }), link: event.link, image: event.image };
}
// 자세히 보기 칸(웹 eventModalView): 요금은 무료면 「무료」 · 아니면 요금 글자
export interface EventModalView { name: string; kind: string; venue: string; date: string; fee: string; link: string; image: string }
export const eventModalView = (event: DayEvent): EventModalView => ({
  name: event.name, kind: event.category, venue: event.venue, date: event.date, fee: event.free ? t('events.free') : event.fee, link: event.link, image: event.image,
});
