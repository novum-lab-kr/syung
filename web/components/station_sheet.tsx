// 역 시트 몸통: 노선 칩 · 역 이름 · 상태 줄 · 길찾기 두 단추, 곧 오는 열차(노선 · 방향마다 한 줄 — 다음 열차 · 그다음 열차), 출구.
// props 만 받아 그린다 — 도착 정보 받기 · 고르기 · 15초마다 다시 그리기는 ui/popups.mts, 길찾기 단추 누르기는 ui/sheet.mts 가 맡는다.
// 「오늘 뭐 하지?」(course)는 주면 출구 아래에 그린다 — 안 주면 옛 모양 그대로. 글자 만들기는 lib/course.mts `courseView`(타입만 import — 첫 화면 요청 단계가 늘지 않게).
// 표시(DOM 모양 · class · 문구 · aria)는 옛 HTML 글자와 같다: 스타일(syung.css)과 단추 찾기(.st-journey [data-end])가 그대로 맞는다. 곧 오는 열차 줄만 2026-12-01 한 방향 한 줄로 바꿨다(.arr-mid · .arr-right).

import { tr } from '../i18n/index.mts';
import type { CoursePlaceView, CourseView } from '../lib/course.mts';
import type { CrowdNowView } from '../map/crowd.mts';
import { CrowdNowLine } from './crowd_line.tsx';
import { eventKindColor, eventKindLabel } from '../map/events.mts';   // 분류 딱지 색(지도 핀과 같은 색) — 본체가 같은 단계에서 요청하는 모듈이라 요청 단계가 늘지 않는다

// 노선 칩 하나 · 곧 오는 열차 한 줄 · 노선 · 방향 하나(ui/popups.mts 가 도착 정보에서 고른다)
export interface StationChip { name:string; color:string }
// now: 지금 들어오는 열차(노선 색) — 주면 그것(보이는 글이 다른 언어일 때 · ui/popups.mts), 안 주면 한국어 글로 가른다(스토리 · 옛 자료)
export interface ArrivalRow { text:string; destination:string; express:boolean; last:boolean; now?:boolean }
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
    <div class="st-journey"><button type="button" data-end="from">{tr('여기서 출발')}</button><button type="button" data-end="to">{tr('여기로 도착')}</button></div>
  </>;
}

// "3분 후" → 큰 글 "3분" + 작은 글 "후"(숫자를 앞세운다). 그 밖의 글("곧 도착" · "신사 도착" · "3번째 전역 (강남)")은 그대로, 긴 글은 작게 — 앱 app/src/sheets/StationSheet.tsx splitTime 과 같다
function splitTime(text:string):{ big:string; small:string; long:boolean } {
  const found = /^(\d+분) 후$/.exec(text);
  return found?.[1] ? { big: found[1], small: '후', long: false } : { big: text, small: '', long: text.length > 5 };
}
// 지금 들어오는 열차(곧 도착 · "OO 도착" · 진입 — ui/popups.mts arrivalRank 가 0 으로 보는 글)는 노선 색으로
const arrivingNow = (text:string):boolean => text === tr('곧 도착') || (/도착|진입/.test(text) && !/전역/.test(text));
const rowTags = (row:ArrivalRow):string => `${row.express ? ` · ${tr('급행')}` : ''}${row.last ? ` · ${tr('막차')}` : ''}`;

// 한 방향 한 줄(2026-12-01 사용자 결정 · 시안 C — 앱과 같은 모양): 왼쪽 방면 이름 + 노선 색 노선 이름 · 상행/하행 · 행선지, 오른쪽 다음 열차 시간을 크게 + 그다음 열차 「다음 …」
function ArrivalLine({ card }:{ card:ArrivalCard }) {
  const [next, after] = card.rows;
  const time = splitTime(next?.text ?? '-');
  return <div class="arr" style={`--c:${card.color}`}>
    <div class="arr-mid">
      <b class="arr-toward">{card.toward || card.direction}</b>
      <span class="arr-sub"><b>{card.line}</b> {card.direction}{next ? ` · ${tr('{station}행', { station: next.destination })}${rowTags(next)}` : ''}</span>
    </div>
    <div class="arr-right">
      <span class={`arr-time${time.long ? ' long' : ''}${next && (next.now ?? arrivingNow(next.text)) ? ' now' : ''}`}><b>{time.big}</b>{time.small && <small> {time.small}</small>}</span>
      {after && <span class="arr-after">{tr('다음 {time}', { time: after.text })}</span>}
    </div>
  </div>;
}

function Exits({ exits }:{ exits:ExitItem[] }) {
  return <div class="exits">{exits.map(exit => <span class="exit" title={`${tr('{n}번 출구', { n: exit.ref })}${exit.wheelchair ? ` · ${tr('휠체어 가능')}` : ''}`}>{exit.ref}{exit.wheelchair && <i>♿</i>}</span>)}</div>;
}

// 행사 썸네일: 못 불러오면 그 칸을 숨긴다(글자 줄이 왼쪽으로 붙는다)
const hideBroken = (event:Event) => { (event.currentTarget as HTMLElement).hidden = true; };

// 행사 카드 하나(썸네일 · 이름 · 분류 · 걷는 분 · 행사 줄 · 「자세히」) — 지도 문화행사 목록 줄은 components/event_list.tsx(누르면 자세히 보기 모달 event_modal.tsx)
export function CoursePlaceCard({ place }:{ place:CoursePlaceView }) {
  return <div class="course-place">
    {place.image && <img class="course-thumb" src={place.image} alt={place.name} loading="lazy" decoding="async" referrerpolicy="no-referrer" onError={hideBroken} />}
    <div class="course-text">
      <b>{place.name}</b>
      <span class="muted" style={place.kind ? { background: eventKindColor(place.kind) } : undefined}>{[eventKindLabel(place.kind), place.walk].filter(Boolean).join(' · ')}</span>
      {place.event && <span class="course-event">{place.event}</span>}
    </div>
    {place.link && <a class="course-link" href={place.link} target="_blank" rel="noopener noreferrer">{tr('자세히')}</a>}
  </div>;
}

// 오늘 뭐 하지?: 문화행사 3곳까지(썸네일 · 이름 · 분류 · 걷는 분 · 행사 줄 · 링크 단추) — 상권 줄은 안 쓴다(2026-11-29 사용자 결정). 출처는 칸에 쓰지 않고 메뉴 「데이터 출처」에 모은다(settings.tsx SourceList · 2026-11-29 ←7). 이름 · 장소 · 링크 · 그림 주소는 텍스트 · 속성으로만(innerHTML 안 씀)
// where: 이름판 아래 한 줄(길찾기 도착역 근처일 때 「강남역 근처」 — 역 시트는 안 준다)
export function Course({ course, where = '' }:{ course:CourseView; where?:string }) {
  return (
    <div class="course">
      <div class="course-h"><span>{tr('오늘 뭐 하지?')}</span></div>
      {where && <p class="course-where">{where}</p>}
      {course.places.map(place => <CoursePlaceCard place={place} />)}
    </div>
  );
}

export function StationSheet({ name, chips, exits, state, course, crowd }:StationSheetProps) {
  if (state.kind === 'failed') return <div class="train-inspect station-sheet"><Head name={name} chips={chips} crowd={crowd} sub={tr('도착 정보를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.')} /></div>;
  if (state.kind === 'loading') return <div class="train-inspect station-sheet">
    <Head name={name} chips={chips} crowd={crowd} sub={tr('도착 정보 불러오는 중…')} />
    <div class="sec">{tr('곧 오는 열차')}</div>
    <div class="arrs st-sk" aria-hidden="true">{Array.from({ length: state.rows }, () => <div class="arr"><div class="arr-mid"><i></i><i></i></div><i></i></div>)}</div>
  </div>;
  return <div class="train-inspect station-sheet">
    <Head name={name} chips={chips} crowd={crowd} sub={tr('서울시 실시간 도착정보 · {time} 기준', { time: state.time })} />
    <div class="sec">{tr('곧 오는 열차')}</div>
    {state.cards.length ? <div class="arrs">{state.cards.map(card => <ArrivalLine card={card} />)}</div> : <div class="muted empty">{tr('지금 도착 예정 열차 정보가 없어요.')}</div>}
    {exits.length > 0 && <><div class="sec">{tr('출구')}</div><Exits exits={exits} /></>}
    {course && <Course course={course} />}
  </div>;
}
