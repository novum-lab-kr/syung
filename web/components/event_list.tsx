// 오늘 문화행사 목록(아래 시트 몸통 · 지도 오른쪽 위 별 단추로 연다): 가까운 차례로 줄을 놓는다.
// 줄을 누르면 목록은 그대로 두고 그 위에 자세히 보기 모달(event_modal.tsx — 「가는 길」 · 행사 페이지는 거기서) — 목록 줄에는 단추가 없다(2026-11-29 사용자 결정).
// 줄 모양은 역 시트 「오늘 뭐 하지?」 카드 그대로(course-place · 썸네일 · 이름 · 분류 · 거리 · 행사 줄) — 썸네일만 그림이 없을 때 새싹 얼굴.
// 글자 만들기 · 정렬은 map/events.mts(eventRows · eventRowView) — 이 파일은 그리기만. 글자 · 주소는 텍스트 · 속성으로만(innerHTML 안 씀)
import { render } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { CoursePlaceView } from '../lib/course.mts';
import { EVENT_LOOK, eventKindColor, eventLookId } from '../map/events.mts';
import type { EventKind } from '../map/events.mts';
import { Segmented } from './segmented.tsx';

// 분류 칸(걸러보기): 이름 · 개수 · 고름 — 길찾기 경로 종류 탭(.jkinds)과 같은 부품 · 모양
export interface EventKindTab { id:EventKind; name:string; count:number; pressed:boolean }
// filtered: 지도 위 칸 줄에서 전체가 아닌 칸을 골랐나(목록이 비었을 때 문구만 바뀐다)
export type EventListState = { kind:'loading' } | { kind:'failed' } | { kind:'rows'; note:string; rows:{ i:number; place:CoursePlaceView }[]; filtered:boolean };
export interface EventListProps { state:EventListState; onPick:(i:number)=>void; onHide:()=>void }

// 분류 칸 줄: 지도 위 떠 있는 줄(행사 층이 켜진 동안 · 2026-11-30 사용자 결정 — 넘치면 가로로 밀기). 고른 칸은 지도 점 · 목록이 같이 따른다
// 분류 표(지도 핀 머리와 같은 색 동그라미 + 흰 그림 · map/events.mts EVENT_LOOK) — 전체 칸은 표 없음
export const EventKindMark = ({ kind }:{ kind:EventKind | '' }) => {
  const look = EVENT_LOOK[eventLookId(kind)];
  return <i class="event-kind-mark" style={{ background: look.color }} aria-hidden="true"><svg viewBox="0 0 24 24" fill="#fff" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
    {look.icon.map(part => <path d={part.d} fill={part.fill ? '#fff' : 'none'} />)}</svg></i>;
};
// 칸 줄이 폭보다 길면 가로로 민다: 칸은 줄지 않고(글자 줄바꿈 없음) 넘친 쪽 끝을 흐리게(data-more — 밀 수 있다는 표시) · 고른 칸이 보이게 스크롤
export function EventKinds({ tabs, onKind }:{ tabs:EventKindTab[]; onKind:(kind:EventKind)=>void }) {
  const box = useRef<HTMLDivElement>(null);
  const pressed = tabs.find(tab => tab.pressed)?.id;
  useLayoutEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('.event-kinds');
    if (!row || !box.current) return;
    const wrap = box.current;
    const edges = () => {
      const sides = [row.scrollLeft > 2 && 'left', row.scrollLeft + row.clientWidth < row.scrollWidth - 2 && 'right'].filter(Boolean);
      wrap.dataset['more'] = sides.length === 2 ? 'both' : String(sides[0] || '');
    };
    // 고른 칸을 보이게(문서 · 지도는 안 움직이게 줄 안에서만)
    const chip = row.querySelector<HTMLElement>('button[aria-pressed=true]');
    if (chip) {
      const start = chip.offsetLeft - 32, end = chip.offsetLeft + chip.offsetWidth + 32;   // 끝 흐림(28px) 밖으로
      if (start < row.scrollLeft) row.scrollLeft = start;
      else if (end > row.scrollLeft + row.clientWidth) row.scrollLeft = end - row.clientWidth;
    }
    edges();
    row.addEventListener('scroll', edges, { passive: true });
    return () => row.removeEventListener('scroll', edges);
  }, [pressed, tabs.length]);
  return <div class="event-kinds-wrap" ref={box}>
    <Segmented label="행사 분류" class="jkinds event-kinds" attr="kind" items={tabs.map(tab => ({ id: tab.id, name: tab.id === 'all' ? tab.name : <><EventKindMark kind={tab.id} />{tab.name}</>, count: tab.count, pressed: tab.pressed }))} onPick={onKind} />
  </div>;
}


const hideBroken = (event:Event) => { (event.currentTarget as HTMLElement).hidden = true; };

// 행사 줄의 속: 썸네일 · 이름 · 분류 · 거리 · 행사 줄
// 썸네일 동그라미는 늘 있고 바탕이 슝 새싹 얼굴(2026-11-29 사용자 「B」) — 서울시 그림이 늦게 오는 동안 · 못 받거나 없으면 새싹이 보인다(그림은 그 위에 덮인다)
const EventRowInner = ({ place }:{ place:CoursePlaceView }) => <>
  <span class="course-thumb event-face">{place.image && <img src={place.image} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onError={hideBroken} />}</span>
  <span class="course-text">
    <b>{place.name}</b>
    <span class="muted" style={place.kind ? { background: eventKindColor(place.kind) } : undefined}>{[place.kind, place.walk].filter(Boolean).join(' · ')}</span>
    {place.event && <span class="course-event">{place.event}</span>}
  </span>
</>;

// 목록 줄 하나: 줄 전체가 단추(누르면 그 행사 모달)
const EventPick = ({ place, onPick }:{ place:CoursePlaceView; onPick:()=>void }) =>
  <div class="course-place event-row"><button type="button" class="event-open" onClick={onPick}><EventRowInner place={place} /></button></div>;

// 「지도에서 숨기기」(안내 줄 끝 · 노선 자리 그대로): 지도 행사 점을 끄고 목록을 닫는다 — 끄는 곳은 여기와 메뉴 스위치(지도 단추는 늘 목록 열기)
const Hide = ({ onHide }:{ onHide:()=>void }) => <> · <button type="button" class="event-hide" onClick={onHide}>지도에서 숨기기</button></>;

function Body({ state, onPick, onHide }:EventListProps) {
  if (state.kind === 'loading') return <p class="muted empty">오늘 행사 불러오는 중…</p>;
  if (state.kind === 'failed') return <p class="muted empty">행사를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.</p>;
  if (!state.rows.length) return <p class="muted empty">{state.filtered ? '이 분류의 오늘 행사가 없어요.' : '오늘 하는 행사가 없어요.'}</p>;
  return <>
    <p class="course-where">{state.note}<Hide onHide={onHide} /></p>
    {state.rows.map(row => <EventPick place={row.place} onPick={() => onPick(row.i)} />)}
  </>;
}

export const EventList = (props:EventListProps) =>
  <div class="train-inspect station-sheet event-list"><div class="course"><div class="course-h"><span>오늘 문화행사</span></div><Body {...props} /></div></div>;

export const drawEventList = (body:HTMLElement, props:EventListProps):void => render(<EventList {...props} />, body);
export const clearEventList = (body:HTMLElement):void => render(null, body);
