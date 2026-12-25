// 행사 · 명소의 번역된 이름 받기(웹 web/lib/place-book.mts 의 앱 몫 — 그 파일은 웹 주소를 써서 앱이 못 부른다). 이름 규칙 · 유명한 곳 목록은 웹 것을 그대로 쓴다.
//  부르는 때: 길찾기 · 승차권을 열 때 · 타고 가기를 이어 갈 때. 한국어 화면은 아무것도 받지 않고, 못 받으면 지금처럼 소리대로 나온다
import { useSyncExternalStore } from 'react';
import { FAMOUS_PLACES } from '../../../web/lib/famous-places.mts';
import { learnPlaces, noteSpot, onPlaceNames, placesLearnedAt, type NamedPlace } from '../../../web/lib/place-name.mts';
import { SERVER_ORIGIN } from '../config';
import { LANG, LANG_HEADERS } from '../i18n/t';

type ListSource = 'sights' | 'events';
const LISTS: readonly { source: ListSource; path: string; key: 'places' | 'events' }[] = [
  { source: 'sights', path: '/api/fun-places', key: 'places' },
  { source: 'events', path: '/api/course/events', key: 'events' },
];
const FRESH_MS = 60 * 60 * 1000;   // 하루 안에 거의 바뀌지 않는 목록이라 한 시간은 다시 묻지 않는다(웹과 같게)
const loading = new Map<ListSource, Promise<void>>();

async function load({ source, path, key }: (typeof LISTS)[number]): Promise<void> {
  try {
    const response = await fetch(`${SERVER_ORIGIN}${path}`, { cache: 'no-store', headers: LANG_HEADERS });
    const list: unknown = response.ok ? ((await response.json()) as Record<string, unknown> | null)?.[key] : null;
    if (Array.isArray(list) && list.length) learnPlaces(source, list as NamedPlace[]);
  } catch { /* 못 받으면 소리대로 — 다음에 부를 때 다시 받는다 */ } finally { loading.delete(source); }
}

export async function loadPlaceNames(): Promise<void> {
  if (LANG === 'ko') return;
  if (!(placesLearnedAt('famous') > 0)) learnPlaces('famous', FAMOUS_PLACES);
  await Promise.all(LISTS.map((entry) => {
    if (Date.now() - placesLearnedAt(entry.source) < FRESH_MS) return undefined;
    const asked = loading.get(entry.source) ?? load(entry);
    if (!loading.has(entry.source)) loading.set(entry.source, asked);
    return asked;
  }));
}

// 목록이 화면보다 늦게 오면 다시 그리게 한다. onPlaceNames 는 그만 듣는 길이 없어 여기서 한 번만 듣는다
let version = 0;
const listeners = new Set<() => void>();
onPlaceNames(() => { version += 1; listeners.forEach((listener) => listener()); });
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const usePlaceNames = (): number => useSyncExternalStore(subscribe, () => version);

// 이어 가는 타고 가기(ready.ride)는 길찾기 시트를 거치지 않아 목적지 이름만 안다 — 목록을 받고, 같은 이름의 다른 곳과 가르게 길 끝 자리를 적는다(웹 ride_along noteGoal).
//  지하철로 끝나는 길은 앱이 역 자리를 몰라 적지 않는다(끝이 역이면 역 이름 번역을 쓴다)
export function noteRideGoal(to: string, plan: { legs: readonly unknown[] }): void {
  void loadPlaceNames();
  const path = (plan.legs.at(-1) as { path?: unknown } | null | undefined)?.path;
  const end: unknown = Array.isArray(path) ? path.at(-1) : null;
  if (!Array.isArray(end)) return;
  const [lng, lat] = end as unknown[];
  if (typeof lng === 'number' && typeof lat === 'number') noteSpot(to, { lat, lng }, true);
}
