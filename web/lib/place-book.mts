// 행사 · 명소 이름 받기: 외국어 화면에서 길 안내 이름(lib/place-name.mts spotWords)이 쓸 번역된 이름을 서버 목록에서 받아 장부에 적는다.
//  명소 = 한국관광공사 이름(GET /api/fun-places) · 행사 = 카드에 나오는 번역(GET /api/course/events) · 그 목록에 없는 유명한 곳 = famous-places.mts(그때 받는다 — 첫 화면에 싣지 않는다). 지도 층이 이미 받아 적었으면 다시 받지 않는다.
//  부르는 때: 길찾기를 열 때 · 타고 가기 · 승차권 · 위치 공유 화면(첫 화면에서는 부르지 않는다). 한국어 화면은 아무것도 받지 않는다
import { lang, withLang } from '../i18n/index.mts';
import { learnPlaces, placesLearnedAt, type NamedPlace, type PlaceSource } from './place-name.mts';
import { serverUrl } from './server_url.mts';

const LISTS:readonly { source:Exclude<PlaceSource, 'famous'>; url:string; key:'places' | 'events' }[] = [
  { source: 'sights', url: './api/fun-places', key: 'places' },
  { source: 'events', url: './api/course/events', key: 'events' },
];
const FRESH_MS = 60 * 60 * 1000;   // 하루 안에 거의 바뀌지 않는 목록이라 한 시간은 다시 묻지 않는다(내부 구현값)
const loading = new Map<PlaceSource, Promise<void>>();

async function load({ source, url, key }:typeof LISTS[number]):Promise<void> {
  try {
    const response = await fetch(serverUrl(url), withLang());
    const list:unknown = response.ok ? (await response.json() as Record<string, unknown> | null)?.[key] : null;
    if (Array.isArray(list) && list.length) learnPlaces(source, list as NamedPlace[]);
  } catch { /* 못 받으면 지금처럼 소리대로 — 다음에 부를 때 다시 받는다 */ } finally { loading.delete(source); }
}
async function loadFamous():Promise<void> {
  if (placesLearnedAt('famous') > 0) return;
  try {
    const { FAMOUS_PLACES } = await import('./famous-places.mts');
    if (!(placesLearnedAt('famous') > 0)) learnPlaces('famous', FAMOUS_PLACES);   // 같이 불렀으면 한 번만
  } catch { /* 못 받으면 지금처럼 소리대로 */ }
}
export async function loadPlaceNames():Promise<void> {
  if (lang() === 'ko') return;
  await Promise.all([loadFamous(), ...LISTS.map(entry => {
    if (Date.now() - placesLearnedAt(entry.source) < FRESH_MS) return undefined;
    const asked = loading.get(entry.source) ?? load(entry);
    if (!loading.has(entry.source)) loading.set(entry.source, asked);
    return asked;
  })]);
}
