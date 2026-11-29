// 역에서 내려 갈 곳(GET /api/course?station=<역>) 응답 → 역 시트 「내려서 갈 곳」 칸에 그릴 거리.
// 응답 모양은 서버 server/services/course.py `_build` 그대로(계획서 plans/feature/20261129-슝-데이트-코스-외국인-관광-제휴.md ←2 계약).
// 셈만 둔다 — 그리기는 components/station_sheet.tsx `Course`(Node 시험이 .tsx 를 못 읽어서 나눔).

export type CourseKind = 'event' | 'sight' | 'culture' | 'cafe' | 'food';
// image: 행사 썸네일 주소(culturalEventInfo MAIN_IMG · 없으면 "") — 서버가 추가하는 칸이라 아직 없을 수 있다
export interface CourseEvent { venue:string; date:string; free:boolean; fee:string; image?:string }
export interface CoursePlace {
  name:string; kind:CourseKind; category:string; lat:number; lng:number; link:string;
  source:string; walkMin?:number; event?:CourseEvent;
}
export interface CourseArea { name:string; kind:string; quarter:string; top:string[]; source:string }
export interface CourseResponse {
  ok:boolean; station:{ id:number; name:string; lat:number; lng:number };
  places:CoursePlace[]; area:CourseArea | null; attribution:string[]; updatedAt:string;
}

// 칸 하나에 그릴 글자들(이름 · 링크는 글자 그대로 — 그리는 쪽이 텍스트로만 넣는다)
export interface CoursePlaceView { name:string; kind:string; walk:string; event:string; link:string; image:string }
export interface CourseView { places:CoursePlaceView[]; area:string; attribution:string }

const KIND_LABEL:Record<CourseKind, string> = { event: '행사', sight: '명소', culture: '문화시설', cafe: '카페', food: '음식점' };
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

function feeText(event:CourseEvent):string {
  if (event.free) return '무료';
  return event.fee;
}

// 행사 한 줄: 장소 · 날짜 · 무료/요금(빈 칸은 뺀다)
function eventText(event:CourseEvent | undefined):string {
  if (!event) return '';
  return [event.venue, event.date, feeText(event)].map(text => text.trim()).filter(Boolean).join(' · ');
}

// 상권 한 줄: 상권 이름 · 매출 큰 업종들
function areaText(area:CourseArea | null):string {
  if (!area || !area.name) return '';
  return [area.name, ...area.top].filter(Boolean).join(' · ');
}

// 응답 → 그릴 거리. 목록은 문화행사만(2026-11-29 사용자 결정 ←6) — 행사가 없으면 null(상권이 있어도 칸을 안 그린다)
export function courseView(body:CourseResponse | null):CourseView | null {
  if (!body?.ok) return null;
  const places = body.places.filter(place => place.kind === 'event' && place.name.trim()).slice(0, MAX_PLACES).map(place => ({
    name: place.name.trim(),
    kind: kindText(place),
    walk: place.walkMin ? `걸어서 ${place.walkMin}분` : '',
    event: eventText(place.event),
    link: safeLink(place.link),
    image: safeLink(place.event?.image ?? ''),
  }));
  if (!places.length) return null;
  return { places, area: areaText(body.area), attribution: body.attribution.join(' · ') };
}
