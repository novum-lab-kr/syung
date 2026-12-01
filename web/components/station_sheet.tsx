// 역 시트 몸통: 노선 칩 · 역 이름 · 상태 줄 · 길찾기 두 단추, 곧 오는 열차(노선 · 방향마다 두 대), 출구.
// props 만 받아 그린다 — 도착 정보 받기 · 고르기 · 15초마다 다시 그리기는 ui/popups.mts, 길찾기 단추 누르기는 ui/sheet.mts 가 맡는다.
// 「오늘 뭐 하지?」(course)는 주면 출구 아래에 그린다 — 안 주면 옛 모양 그대로. 글자 만들기는 lib/course.mts `courseView`(타입만 import — 첫 화면 요청 단계가 늘지 않게).
// 표시(DOM 모양 · class · 문구 · aria)는 옛 HTML 글자와 같다: 스타일(syung.css)과 단추 찾기(.st-journey [data-end])가 그대로 맞는다.

import type { CoursePlaceView, CourseView } from '../lib/course.mts';
import type { CrowdNowView } from '../map/crowd.mts';
import { CrowdNowLine } from './crowd_line.tsx';
import { eventKindColor } from '../map/events.mts';   // 분류 딱지 색(지도 핀과 같은 색) — 본체가 같은 단계에서 요청하는 모듈이라 요청 단계가 늘지 않는다

// 노선 칩 하나 · 곧 오는 열차 한 줄 · 노선 · 방향 하나(ui/popups.mts 가 도착 정보에서 고른다)
export interface StationChip { name:string; color:string }
export interface ArrivalRow { text:string; destination:string; express:boolean; last:boolean }
export interface ArrivalCard { line:string; direction:string; toward:string; color:string; rows:ArrivalRow[] }
// 출구 한 칸: 번호 · 휠체어 가능
export interface ExitItem { ref:string; wheelchair:boolean }
// 받는 중(뼈대 줄 수) · 못 받음 · 받음(몇 시 기준 · 노선 · 방향들)
export type StationSheetState = { kind:'loading'; rows:number } | { kind:'failed' } | { kind:'ready'; time:string; cards:ArrivalCard[] };
// crowd: 역이 드는 혼잡 영역의 지금 한 줄(map/crowd.mts — 자료 없으면 null · 안 그림)
export interface StationSheetProps { name:string; chips:StationChip[]; exits:ExitItem[]; state:StationSheetState; course?:CourseView | null; crowd?:CrowdNowView | null }

function Head({ name, chips, sub, crowd }:{ name:string; chips:StationChip[]; sub:string; crowd:CrowdNowView | null | undefined }) {
  return <>
    <div class="tp-line">{chips.map(chip => <span class="chip" style={`--c:${chip.color}`}><span class="dot"></span>{chip.name}</span>)}</div>
    <div class="tp-dest">{name}</div>
    {crowd && <CrowdNowLine view={crowd} />}
    <div class="tp-now">{sub}</div>
    <div class="st-journey"><button type="button" data-end="from">여기서 출발</button><button type="button" data-end="to">여기로 도착</button></div>
  </>;
}

function Card({ card }:{ card:ArrivalCard }) {
  return <div class="arr" style={`--c:${card.color}`}>
    <div class="arr-h"><span class="dot"></span>{card.line} <span class="muted">{card.direction}{card.toward ? ' · ' + card.toward : ''}</span></div>
    {card.rows.map(row => <div class="arr-t"><b>{row.text}</b><span class="muted">{row.destination}행{row.express ? ' · 급행' : ''}{row.last ? ' · 막차' : ''}</span></div>)}
  </div>;
}

function Exits({ exits }:{ exits:ExitItem[] }) {
  return <div class="exits">{exits.map(exit => <span class="exit" title={`${exit.ref}번 출구${exit.wheelchair ? ' · 휠체어 가능' : ''}`}>{exit.ref}{exit.wheelchair && <i>♿</i>}</span>)}</div>;
}

// 행사 썸네일: 못 불러오면 그 칸을 숨긴다(글자 줄이 왼쪽으로 붙는다)
const hideBroken = (event:Event) => { (event.currentTarget as HTMLElement).hidden = true; };

// 행사 카드 하나(썸네일 · 이름 · 분류 · 걷는 분 · 행사 줄 · 「자세히」) — 지도 문화행사 목록 줄은 components/event_list.tsx(누르면 자세히 보기 모달 event_modal.tsx)
export function CoursePlaceCard({ place }:{ place:CoursePlaceView }) {
  return <div class="course-place">
    {place.image && <img class="course-thumb" src={place.image} alt={place.name} loading="lazy" decoding="async" referrerpolicy="no-referrer" onError={hideBroken} />}
    <div class="course-text">
      <b>{place.name}</b>
      <span class="muted" style={place.kind ? { background: eventKindColor(place.kind) } : undefined}>{[place.kind, place.walk].filter(Boolean).join(' · ')}</span>
      {place.event && <span class="course-event">{place.event}</span>}
    </div>
    {place.link && <a class="course-link" href={place.link} target="_blank" rel="noopener noreferrer">자세히</a>}
  </div>;
}

// 오늘 뭐 하지?: 문화행사 3곳까지(썸네일 · 이름 · 분류 · 걷는 분 · 행사 줄 · 링크 단추) — 상권 줄은 안 쓴다(2026-11-29 사용자 결정). 출처는 칸에 쓰지 않고 메뉴 「데이터 출처」에 모은다(settings.tsx SourceList · 2026-11-29 ←7). 이름 · 장소 · 링크 · 그림 주소는 텍스트 · 속성으로만(innerHTML 안 씀)
// where: 이름판 아래 한 줄(길찾기 도착역 근처일 때 「강남역 근처」 — 역 시트는 안 준다)
export function Course({ course, where = '' }:{ course:CourseView; where?:string }) {
  return (
    <div class="course">
      <div class="course-h"><span>오늘 뭐 하지?</span></div>
      {where && <p class="course-where">{where}</p>}
      {course.places.map(place => <CoursePlaceCard place={place} />)}
    </div>
  );
}

export function StationSheet({ name, chips, exits, state, course, crowd }:StationSheetProps) {
  if (state.kind === 'failed') return <div class="train-inspect station-sheet"><Head name={name} chips={chips} crowd={crowd} sub="도착 정보를 불러오지 못했어요. 잠시 후 다시 눌러 주세요." /></div>;
  if (state.kind === 'loading') return <div class="train-inspect station-sheet">
    <Head name={name} chips={chips} crowd={crowd} sub="도착 정보 불러오는 중…" />
    <div class="sec">곧 오는 열차</div>
    <div class="arrs st-sk" aria-hidden="true">{Array.from({ length: state.rows }, () => <div class="arr"><i></i><i></i><i></i></div>)}</div>
  </div>;
  return <div class="train-inspect station-sheet">
    <Head name={name} chips={chips} crowd={crowd} sub={`서울시 실시간 도착정보 · ${state.time} 기준`} />
    <div class="sec">곧 오는 열차</div>
    {state.cards.length ? <div class="arrs">{state.cards.map(card => <Card card={card} />)}</div> : <div class="muted empty">지금 도착 예정 열차 정보가 없어요.</div>}
    {exits.length > 0 && <><div class="sec">출구</div><Exits exits={exits} /></>}
    {course && <Course course={course} />}
  </div>;
}
