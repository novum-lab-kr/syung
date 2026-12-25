// 즐길 곳 응답 읽기 · 창에 그릴 글자 셈(화면 · 네트워크 없음 — node 시험이 그대로 읽는다). 셈은 웹 web/map/fun_places.mts funPlaceView 와 같은 값.
// 응답 모양은 서버 server/services/fun_places.py(계획서 20261222 「계약 정본」): 목록 GET /api/fun-places · 상세 GET /api/fun-places/detail?id=
import { safeLink } from '../../../web/lib/course.mts';
import { addressLabel, placeLabel, trustedShown } from '../../../web/lib/place-name.mts';
import { metresBetween } from '../../../web/lib/place-search.mts';
import { inSightGroup, type SightGroup } from '../sheets/funPlaceKinds.ts';

export interface FunPlaceWords { name?: string; address?: string; overview?: string; homepage?: string }
type FunPlaceI18n = Record<string, FunPlaceWords>;
// name 은 한국어 원문 · 화면 글은 wordOf 로(서버가 그 언어 → 영어 차례로 채워 둔다)
export interface FunPlace { id: string; kind: string; name: string; thumbnail: string; lat: number; lng: number; i18n?: FunPlaceI18n }
export interface FunPlaceList { places: FunPlace[]; attribution: string[] }
// homepage: 공식 홈페이지(http · https) — 없으면 ''(옛 서버는 칸이 없다)
export interface FunPlaceDetail { name: string; address: string; overview: string; homepage: string; image: string; i18n?: FunPlaceI18n; attribution: string[] }
// state 는 소개 · 주소를 받는 중 · 받음 · 못 받음
export interface FunPlaceView { name: string; kind: string; address: string; overview: string; homepage: string; image: string; source: string; state: 'loading' | 'ready' | 'failed' }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const textList = (value: unknown): string[] => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function i18nOf(value: unknown): { i18n?: FunPlaceI18n } {
  if (!isRecord(value)) return {};
  const words = Object.entries(value).flatMap(([lang, said]) => (isRecord(said) ? [[lang, { name: text(said.name), address: text(said.address), overview: text(said.overview), homepage: safeLink(text(said.homepage)) }] as const] : []));
  return { i18n: Object.fromEntries(words) };
}

// 자리 · 이름 · id 가 없는 곳은 뺀다
function placeOf(value: unknown): FunPlace[] {
  if (!isRecord(value) || !isNumber(value.lat) || !isNumber(value.lng)) return [];
  const id = text(value.id), name = text(value.name);
  return id && name ? [{ id, kind: text(value.kind), name, thumbnail: safeLink(text(value.thumbnail)), lat: value.lat, lng: value.lng, ...i18nOf(value.i18n) }] : [];
}

// 모양이 다르면 null(바깥 입력)
export function readFunPlaces(answer: unknown): FunPlaceList | null {
  if (!isRecord(answer) || answer.ok !== true || !Array.isArray(answer.places)) return null;
  return { places: answer.places.flatMap(placeOf), attribution: textList(answer.attribution) };
}

export function readFunPlaceDetail(answer: unknown): FunPlaceDetail | null {
  if (!isRecord(answer) || answer.ok !== true || !isRecord(answer.place)) return null;
  const { place } = answer;
  return { name: text(place.name), address: text(place.address), overview: text(place.overview), homepage: safeLink(text(place.homepage)), image: safeLink(text(place.image)), ...i18nOf(place.i18n), attribution: textList(answer.attribution) };
}

// 번역이 없으면 이름 · 주소는 읽을 글로(웹 unsaid) — 소개 글은 한국어 원문
function unsaid(key: keyof FunPlaceWords, korean: string): string {
  if (key === 'name') return placeLabel(korean);
  return key === 'address' ? addressLabel(korean) : korean;
}
export const wordOf = (place: FunPlaceWords & { i18n?: FunPlaceI18n }, key: keyof FunPlaceWords, lang: string): string => {
  const shown = place.i18n?.[lang]?.[key] ?? '';
  return (key === 'name' ? trustedShown(place.name ?? '', shown, lang) : shown) || unsaid(key, place[key] ?? '');   // 목록의 틀린 외국어 이름은 거른다(웹과 같은 함수)
};
// [가는 길]로 길찾기에 넘기는 이름: 번역이 없으면 한국어 원문 — 승차권 · 타고 가기에 저장되는 값이다(웹 funPlaceRouteName)
export const funPlaceRouteName = (place: FunPlace, lang: string): string => trustedShown(place.name, place.i18n?.[lang]?.name ?? '', lang) || place.name;

// 「문화 · 명소」 시트의 명소 탭 줄: 기준점에서 가까운 차례 · 고른 묶음만(웹 funPlaceRows 와 같은 차례)
export interface FunPlaceRow { place: FunPlace; metres: number }
export const funPlaceRows = (places: readonly FunPlace[], from: { lat: number; lng: number }, group: SightGroup = 'all'): FunPlaceRow[] =>
  places.filter((place) => inSightGroup(place.kind, group)).map((place) => ({ place, metres: metresBetween(from, place) })).sort((left, right) => left.metres - right.metres);

// 누르자마자는 목록에 있던 것(이름 · 작은 사진)으로 열고 상세가 오면 채운다
export function funPlaceView(place: FunPlace, detail: FunPlaceDetail | null | 'failed', attribution: string[], lang: string): FunPlaceView {
  const name = wordOf(place, 'name', lang);
  if (detail === null || detail === 'failed') {
    return { kind: place.kind, name, address: '', overview: '', homepage: '', image: place.thumbnail, source: attribution.join(' · '), state: detail === null ? 'loading' : 'failed' };
  }
  return {
    kind: place.kind, name: wordOf(detail, 'name', lang) || name, address: wordOf(detail, 'address', lang), overview: wordOf(detail, 'overview', lang), homepage: wordOf(detail, 'homepage', lang),
    image: detail.image || place.thumbnail, source: (detail.attribution.length ? detail.attribution : attribution).join(' · '), state: 'ready',
  };
}
