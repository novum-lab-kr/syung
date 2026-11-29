// 오늘 문화행사 목록(아래 시트 몸통 · 지도 오른쪽 위 별 단추로 연다): 가까운 차례로 줄을 놓는다.
// 줄을 누르면 목록은 그대로 두고 그 위에 자세히 보기 모달(event_modal.tsx — 「가는 길」 · 행사 페이지는 거기서) — 목록 줄에는 단추가 없다(2026-11-29 사용자 결정).
// 줄 모양은 역 시트 「오늘 뭐 하지?」 카드 그대로(course-place · 썸네일 · 이름 · 분류 · 거리 · 행사 줄) — 썸네일만 그림이 없을 때 새싹 얼굴.
// 글자 만들기 · 정렬은 map/events.mts(eventRows · eventRowView) — 이 파일은 그리기만. 글자 · 주소는 텍스트 · 속성으로만(innerHTML 안 씀)
import { render } from 'preact';
import type { CoursePlaceView } from '../lib/course.mts';

export type EventListState = { kind:'loading' } | { kind:'failed' } | { kind:'rows'; note:string; rows:{ i:number; place:CoursePlaceView }[] };
export interface EventListProps { state:EventListState; onPick:(i:number)=>void }

const hideBroken = (event:Event) => { (event.currentTarget as HTMLElement).hidden = true; };

// 행사 줄의 속: 썸네일 · 이름 · 분류 · 거리 · 행사 줄
// 썸네일 동그라미는 늘 있고 바탕이 슝 새싹 얼굴(2026-11-29 사용자 「B」) — 서울시 그림이 늦게 오는 동안 · 못 받거나 없으면 새싹이 보인다(그림은 그 위에 덮인다)
const EventRowInner = ({ place }:{ place:CoursePlaceView }) => <>
  <span class="course-thumb event-face">{place.image && <img src={place.image} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onError={hideBroken} />}</span>
  <span class="course-text">
    <b>{place.name}</b>
    <span class="muted">{[place.kind, place.walk].filter(Boolean).join(' · ')}</span>
    {place.event && <span class="course-event">{place.event}</span>}
  </span>
</>;

// 목록 줄 하나: 줄 전체가 단추(누르면 그 행사 모달)
const EventPick = ({ place, onPick }:{ place:CoursePlaceView; onPick:()=>void }) =>
  <div class="course-place event-row"><button type="button" class="event-open" onClick={onPick}><EventRowInner place={place} /></button></div>;

function Body({ state, onPick }:EventListProps) {
  if (state.kind === 'loading') return <p class="muted empty">오늘 행사 불러오는 중…</p>;
  if (state.kind === 'failed') return <p class="muted empty">행사를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.</p>;
  if (!state.rows.length) return <p class="muted empty">오늘 하는 행사가 없어요.</p>;
  return <>
    <p class="course-where">{state.note}</p>
    {state.rows.map(row => <EventPick place={row.place} onPick={() => onPick(row.i)} />)}
  </>;
}

export const EventList = (props:EventListProps) =>
  <div class="train-inspect station-sheet event-list"><div class="course"><div class="course-h"><span>오늘 문화행사</span></div><Body {...props} /></div></div>;

export const drawEventList = (body:HTMLElement, props:EventListProps):void => render(<EventList {...props} />, body);
export const clearEventList = (body:HTMLElement):void => render(null, body);
