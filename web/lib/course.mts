// 역에서 내려 갈 곳(GET /api/course?station=<역>) 응답 → 역 시트 「오늘 뭐 하지?」 칸에 그릴 거리.
// 응답 모양은 서버 server/services/course.py `_build` 그대로(계획서 plans/feature/20261129-슝-데이트-코스-외국인-관광-제휴.md ←2 계약).
// 셈만 둔다 — 그리기는 components/station_sheet.tsx `Course`(Node 시험이 .tsx 를 못 읽어서 나눔).

import { lang, tr } from '../i18n/index.mts';
export type CourseKind = 'event' | 'sight' | 'culture' | 'cafe' | 'food';
// image: 행사 썸네일 주소(culturalEventInfo MAIN_IMG · 없으면 "") — 서버가 추가하는 칸이라 아직 없을 수 있다
export interface CourseEvent { venue:string; date:string; free:boolean; fee:string; image?:string }
// 행사 이름 · 장소 · 요금의 번역(서버가 배경에서 만들어 싣는다 — en · ja · zh-Hans · zh-Hant). 있는 것만 온다: 언어 · 칸이 없으면 열쇠가 없다
export interface EventWords { name:string; venue:string; fee:string }
export type EventI18n = Partial<Record<string, Partial<EventWords>>>;
export interface CoursePlace {
  name:string; kind:CourseKind; category:string; lat:number; lng:number; link:string;
  source:string; walkMin?:number; event?:CourseEvent; i18n?:EventI18n;
}
export interface CourseArea { name:string; kind:string; quarter:string; top:string[]; source:string }
export interface CourseResponse {
  ok:boolean; station:{ id:number; name:string; lat:number; lng:number };
  places:CoursePlace[]; area:CourseArea | null; attribution:string[]; updatedAt:string;
}

// 칸 하나에 그릴 글자들(이름 · 링크는 글자 그대로 — 그리는 쪽이 텍스트로만 넣는다)
export interface CoursePlaceView { name:string; kind:string; walk:string; event:string; link:string; image:string }
// 출처(attribution)는 응답에 있지만 칸에는 안 쓴다 — 메뉴 「데이터 출처」에 모음(2026-11-29 ←7). 상권(area)도 응답에는 있지만 화면에 안 쓴다(2026-11-29 사용자 「상권 줄은 빼줘」)
export interface CourseView { places:CoursePlaceView[] }

const KIND_LABEL:Record<CourseKind, string> = { event: tr('행사'), sight: tr('명소'), culture: tr('문화시설'), cafe: tr('카페'), food: tr('음식점') };
const MAX_PLACES = 3;

// 바깥 링크는 http(s) 주소만 연다(서버도 거르지만 한 번 더 — javascript: 같은 것은 빈 글자)
export function safeLink(raw:string):string {
  const link = raw.trim();
  return /^https?:\/\//i.test(link) ? link : '';
}

// 종류: 행사는 원문 분류(전시/미술 · 콘서트 …)가 있으면 그것, 아니면 종류 이름
function kindText(place:CoursePlace):string {
  if (place.kind === 'event' && place.category) return place.category;
  return KIND_LABEL[place.kind] ?? '';
}

// 화면 언어의 이름 · 장소 · 요금(칸마다 따로 — 번역이 없는 칸은 한국어 원문). 바깥 입력이라 글자인 것만 쓴다
export function eventWords(original:EventWords, i18n:EventI18n | undefined, code:string = lang()):EventWords {
  const said = i18n && Object.hasOwn(i18n, code) ? i18n[code] : undefined;
  const pick = (key:keyof EventWords):string => { const text:unknown = said?.[key]; return typeof text === 'string' && text.trim() ? text.trim() : original[key].trim(); };
  return { name: pick('name'), venue: pick('venue'), fee: pick('fee') };
}

function feeText(event:CourseEvent):string {
  if (event.free) return tr('무료');
  return event.fee;
}

// 행사 한 줄: 장소 · 날짜 · 무료/요금(빈 칸은 뺀다)
export function eventText(event:CourseEvent | undefined):string {
  if (!event) return '';
  return [event.venue, event.date, feeText(event)].map(text => text.trim()).filter(Boolean).join(' · ');
}

// 응답 → 그릴 거리. 목록은 문화행사만(2026-11-29 사용자 결정 ←6) — 행사가 없으면 null
export function courseView(body:CourseResponse | null):CourseView | null {
  if (!body?.ok) return null;
  const places = body.places.filter(place => place.kind === 'event' && place.name.trim()).slice(0, MAX_PLACES).map(place => {
    const words = eventWords({ name: place.name, venue: place.event?.venue ?? '', fee: place.event?.fee ?? '' }, place.i18n);
    return {
      name: words.name,
      kind: kindText(place),
      walk: place.walkMin ? tr('걸어서 {n}분', { n: place.walkMin }) : '',
      event: eventText(place.event && { ...place.event, venue: words.venue, fee: words.fee }),
      link: safeLink(place.link),
      image: safeLink(place.event?.image ?? ''),
    };
  });
  if (!places.length) return null;
  return { places };
}
