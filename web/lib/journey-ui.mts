// 길찾기: from a place (or my location) to a place, leaving now or at a set time.
// The sheet asks /api/place for places and /api/route for plans (server/journey.py).
// 시트 몸통은 화면 조각(Preact — ui/journey_sheet.tsx)이 그린다: 이 파일은 상태 · 셈(그릴 거리 JourneyView)과 누르기 처리를 맡고,
// 바뀔 때마다 본체가 넘긴 drawJourney 로 다시 그린다. 시트를 닫으면 길찾기가 끝난다(아래 막대 없음 — 2026-12-04 사용자 · 앱과 같다).
// 서버 응답(server/services/journey_graph.py · sources/kakao.py) 중 이 파일이 읽는 칸(path · stations · trainNo 는 여정 지도 표시 ui/journey 가 읽는다)
import { lang, lineName, liveText, stationName, tr, withLang } from '../i18n/index.mts';
import { appMapMode, serverUrl } from './server_url.mts';   // 앱 지도 모드면 운영 서비스 주소로 · 브라우저 뒤로는 웹에서만
import { busLabel, noteSpot, onPlaceNames, placeLabel, spotLabel, walkLabel, type PlaceAt } from './place-name.mts';
import { loadPlaceNames } from './place-book.mts';   // 행사 · 명소의 번역된 이름(외국어 화면만 · 본체가 같은 단계에서 요청)
import { endName, findEvents, sharedFromName, findStations, inkOn, mergeHits, sameSpot, swappedEnds, type FoundPlace, type PlaceHit, type PlaceKind, type SearchableEvent, type SearchableStation } from './place-search.mts';
import type { PlaceHistory } from './place-history.mts';   // 전에 고른 장소(이 기기에만 · 본체가 만들어 넘긴다)
import { createTimeWheel, type TimeWheel } from './time-wheel.mts';
import { turnList, type TurnView } from './walk_turns.mts';   // 걷는 구간의 회전 안내(본체가 같은 단계에서 요청)
import { freshWalk, spliceWalk, walkEnd, walkQuery } from './ride-along.mts';   // 타고 가기에서 걷는 구간만 다시 찾기(본체가 같은 단계에서 요청)
import { courseView, type CourseResponse, type CourseView } from './course.mts';   // 도착역 근처 오늘 행사(역 시트 「오늘 뭐 하지?」와 같은 셈 · 본체가 같은 단계에서 요청)
import { arrivalMs, type CrowdArriveView, type CrowdNowView } from '../map/crowd.mts';   // 혼잡도 글 한 줄(본체가 같은 단계에서 요청)
import { reversePlace } from '../ui/map_press.mts';   // 「지도에서 고르기」 좌표 → 주소(본체가 같은 단계에서 요청)
interface WalkLeg { type:'walk'; seconds:number; metres:number; exit:string; realtime?:undefined; path?:[number, number][] }
interface TrainLeg { type:'ride'; line:string; from:string; to:string; departs:string; arrives:string; direction:string; destination:string | null; stops:number; wait:number; realtime:boolean; trainNow:string | null; stations:number[]; trainNo?:string | null }
// 같은 정류장(또는 옆 정류장)에서 타서 같은 곳에 내리는 다른 노선(서버가 먼저 오는 순으로 많아야 3개)
// 옆 정류장에서 타거나 내리는 후보면 어느 정류장인지(이름 · 걷는 거리 · 갈아타는 역의 가까운 출구 — 자료 있을 때만)
export interface SideStop { name:string; metres:number; walkMinutes?:number; exit?:string; id?:string; ars?:string }
export interface BusAlternative { route:string; color:string; departs:string; arrives:string; boardAt?:SideStop; alightAt?:SideStop }
interface BusLeg { type:'bus'; route:string; color:string; from:string; to:string; departs:string; arrives:string; toward:string; stops:number; wait:number; realtime:boolean; alts?:string[]; alternatives?:BusAlternative[]; path:[number, number][] }
type TransitLeg = TrainLeg | BusLeg;
type Leg = WalkLeg | TransitLeg;
// 띠 그리기에 쓰는 칸만(승차권에 저장한 경로도 이 칸은 있다 — user/account)
type TrackTransit = Pick<TrainLeg, 'type' | 'line' | 'departs' | 'arrives' | 'wait'> | Pick<BusLeg, 'type' | 'route' | 'color' | 'departs' | 'arrives' | 'wait' | 'alternatives'>;
export type TrackLeg = (Pick<WalkLeg, 'type' | 'seconds'> & { exit?:string }) | TrackTransit;
export interface Plan { tag?:string; tags?:string[]; kind:string; leaveBy:string; arrives:string; minutes:number; transfers:number; walkMinutes:number; legs:Leg[] }
// 경로의 이름표 전부(가장 빠른 길 · 환승 적은 길 · 덜 걷는 길 · 걸어가기 — 서버가 준 차례). tags 가 없는 옛 응답 · 저장된 경로는 tag 하나로
// 서버 길 이름표(server journey_graph tags — 한국어 값)를 보일 때만 바꾼다. 비교 · 저장은 한국어 값 그대로 · 모르는 값은 그대로(앱 serverWords.ts 와 같은 넷)
const TAG_TEXT:Readonly<Record<string, () => string>> = {'가장 빠른 길': () => tr('가장 빠른 길'), '환승 적은 길': () => tr('환승 적은 길'), '덜 걷는 길': () => tr('덜 걷는 길'), '걸어가기': () => tr('걸어가기'), '저장한 경로': () => tr('저장한 경로')};
const SLOWER_TAG = /^가장 빠른 길보다 (\d+)분 더$/;   // 승차권으로 찾은 길(user/ticket_start.mts)의 이름표
export const tagText = (tag:string):string => {
  const slower = SLOWER_TAG.exec(tag);
  return slower ? tr('가장 빠른 길보다 {n}분 더', { n: Number(slower[1]) }) : TAG_TEXT[tag]?.() ?? tag;
};
export const planTags = (plan:Pick<Plan, 'tag' | 'tags'>):string[] => Array.isArray(plan.tags) ? plan.tags.filter(name => typeof name === 'string' && name !== '') : plan.tag ? [plan.tag] : [];
interface PlaceAnswer { ok:boolean; error?:string; places:FoundPlace[] }
export interface RouteAnswer { ok:boolean; error?:string; plans:Plan[] }
type Colors = Record<string, string>;
type Seg = { k:'wait'; s:number } | { k:'walk'; s:number; l:TrackLeg } | { k:'ride'; s:number; l:TrackTransit };
type End = { lat:number; lng:number; name?:string; kind?:PlaceKind; live?:true };   // live: 기기에서 받은 내 위치(동의를 철회하면 비운다 — 저장한 곳의 이름도 「내 위치」일 수 있어 이름으로 가리지 않는다 · 앱과 같다)
type When = { k:'now'; d?:undefined } | { k:'at'; d:Date };
export type EndKind = 'from' | 'to';
interface LastSearch { d:RouteAnswer; sel:number; opened?:boolean; from:string; to:string; at:string; when:When; picked:{ from:End | null; to:End | null }; tab?:string }   // sel: 지도에 그린 경로 · opened: 그 카드를 펼쳤는가

// ---- 화면 조각이 그리는 거리(ui/journey_sheet.tsx 는 이것만 보고 그린다)
// 경로 띠 한 칸: 걷기 · 기다림은 시간 비율만, 타기는 최소 너비(짧은 이름) · 노선 색 · 글자 색 · 버스 아이콘
export type TrackSegView = { k:'walk' | 'wait'; flex:number } | { k:'ride'; flex:number; need:number; color:string; ink:string; bus:boolean; icon:boolean; label:string };
// 걸리는 시간: 한 시간이 넘으면 '1시간 5분'
export interface DurationView { hours:number | null; minutes:number }
// 단계 목록의 한 줄(길찾기 시트와 승차권이 같이 그린다): 출발 · 도착 / 걷기 / 승차(노선 · 버스 칩) / 하차
// 탈 수 있는 버스 칩: 고른 버스 + 같은 구간 다른 버스. side 는 옆 정류장에서 타야 하면 '옆 3분'(누르면 side.detail 에 정류장 이름 · 번호)
export interface BusChipView { route:string; color:string; ink:string; side:string | null; detail:string | null }
// 마지막 구간에서 다른 버스가 다른 정류장에 내리면 그 칩에 정류장 이름을 작게
export interface AlightChipView { route:string; color:string; ink:string; where:string }
export type StepView =
  | { kind:'place'; at:'start' | 'end'; name:string; time:string | null }
  | { kind:'walk'; text:string; detail:string; turns?:TurnView[] }   // turns: 꺾는 곳 차례(길찾기만 · 회전을 모르거나 꺾는 곳이 없으면 칸 없음)
  | { kind:'board'; name:string; color:string; time:string | null }
  | { kind:'ride'; color:string; ink:string; bus:boolean; chip:string; toward:string | null; chips:BusChipView[]; info:string; live:string | null }
  | { kind:'alight'; name:string; color:string; time:string | null; chips:AlightChipView[] };
export interface PlanView { aria:string; duration:DurationView; arrive:string; tags:string[]; track:TrackSegView[]; meta:string; live:boolean; steps:StepView[]; crowd?:CrowdArriveView | null }   // crowd: 도착지가 드는 혼잡 영역의 도착 정시 예보 한 줄(없으면 안 그림)
export interface PlanCardView { plan:PlanView; kind:string; on:boolean; hidden:boolean; note?:string }
export interface KindTabView { kind:string; name:string; count:number; pressed:boolean }
export type JourneyResultView = { kind:'none' } | { kind:'loading' } | { kind:'failed'; message:string } | { kind:'plans'; tabs:KindTabView[] | null; cards:PlanCardView[] };
// 장소 검색: fixed 는 이미 정해진 끝(그 반대쪽을 찾는다), here 는 맨 위 「내 위치」 줄을 보일지
export interface FixedEnd { which:EndKind; name:string }
export interface PlaceSearchView { title:string; query:string; hits:PlaceHit[]; pending:boolean; failed:boolean; fixed:FixedEnd | null; find?:boolean; here:boolean; places?:FoundPlace[]; asked?:string; cut?:boolean; tickets?:readonly SavedTicket[]; history?:readonly PlaceHit[] }   // tickets · history: 입력칸 펼침 목록의 저장한 승차권 · 전에 고른 장소 · places · asked: 직전 장소 답과 그때 물은 말 · cut: 찾던 중 골라서 끊겼다
export interface JourneySummaryView { from:string; to:string; when:string; aria:string }
// 도착역 근처 오늘 행사: 역 이름 · 역 시트 「오늘 뭐 하지?」와 같은 그릴 거리
export interface ArrivalNearView { station:string; course:CourseView }
// 경로의 도착역: 마지막 탈것이 지하철일 때 그 내린 역(stations 끝 id · 이름은 to). 마지막이 버스거나 탈것이 없으면 null
export function arrivalStation(plan:{ legs:readonly { type:string; to?:string; stations?:readonly number[] }[] }):{ id:number; name:string } | null {
  const ride = plan.legs.filter(leg => leg.type === 'ride' || leg.type === 'bus').at(-1);
  const id = ride?.type === 'ride' ? ride.stations?.at(-1) : undefined;
  return ride && Number.isInteger(id) ? { id: id as number, name: ride.to ?? '' } : null;
}
// 시트 한 장의 단계: 장소 검색 → 고른 곳의 작은 시트 → 경로 결과
export interface JourneyView {
  stage:'search' | 'picked' | 'route'; search:PlaceSearchView; picked:PlaceHit | null; done:boolean; summary:JourneySummaryView | null;
  whenText:string; whenAt:boolean; whenOpen:boolean;
  status:{ text:string; sr:boolean }; result:JourneyResultView;
  near?:ArrivalNearView | null;   // 고른 경로의 도착역 근처 오늘 행사(없으면 숨김)
  pickedCrowd?:CrowdNowView | null;   // 고른 곳이 드는 혼잡 영역의 지금 한 줄(없으면 숨김)
  notice?:string; canBack?:boolean; mapPick?:boolean;   // mapPick: 「지도에서 고르기」 줄을 보일지(본체가 pickOnMap 을 넘겼다)
    // notice: 찾지 않고 알리는 말(출발과 도착이 같을 때) · canBack: 한 단계 돌아갈 곳이 있다(없으면 닫기)
  savedGone?:boolean;   // 승차권으로 찾았는데 저장한 경로를 못 찾았다(목록 위에 한 줄)
  pickedOnly?:EndKind | null;   // 고른 장소 시트에 이 단추 하나만(한쪽이 정해진 검색에서 「지도에서 고르기」 — 연 칸에만 넣는다)
}
// 화면 조각의 단추 · 입력칸이 부르는 것
export interface JourneyActions {
  typed(text:string):void; clear():void; enter():void; retrySeek():void; leave():void; place(hit:PlaceHit):void; here():void; mapPick():void; end(which:EndKind):void; arrivals():void; changeEnd(which:EndKind):void; swap():void;
  whenRow():void; whenNow():void; whenGo():void;
  tab(kind:string):void; card(index:number):void; ticket(index:number):void; retry():void; go(index:number):void;
  savedTicket(index:number):void;   // 입력칸 펼침 목록의 저장한 승차권
}
// 승차권 등록(user/account.mts 가 맡는다): 값을 채워 경로 목록 위에 발권 화면(서랍)을 연다(로그인 전이면 로그인 팝업). search 는 발권 화면을 닫을 때 그대로 돌려줄 지난 검색
export interface TicketStart { from:End & { name:string }; to:End & { name:string }; leaveBy:string; tomorrow:boolean; fromHere:boolean; plan:Plan }
// 로그인하러 다녀오는 동안 이 탭(sessionStorage)에 적는 승차권 초안(user/account.mts) — 그사이 위치 동의를 철회했으면 빈 끝은 null
export const TICKET_DRAFT_KEY = 'syung-ticket-draft';
export interface TicketDraft { draft:Omit<TicketStart, 'from' | 'to'> & { from:TicketStart['from'] | null; to:TicketStart['to'] | null }; search:unknown }
// 위치 동의 철회: 초안에서 기기 좌표가 든 끝만 비운다(내 위치 출발 fromHere · 맞바꿔 도착이 된 live)
export function forgetDraftHere():void {
  try {
    const saved = JSON.parse(sessionStorage.getItem(TICKET_DRAFT_KEY) ?? 'null') as TicketDraft | null;
    if (!saved?.draft) return;
    const picked = (saved.search as Partial<LastSearch> | null)?.picked;
    if (saved.draft.fromHere) { saved.draft.from = null; saved.draft.fromHere = false; }
    if (picked?.to?.live) { picked.to = null; saved.draft.to = null; }
    sessionStorage.setItem(TICKET_DRAFT_KEY, JSON.stringify(saved));
  } catch { /* 깨진 글 · 막힌 저장소: 초안을 읽을 때 버린다 */ }
}
export interface TicketDesk { start(draft:TicketStart, search:unknown):void }
export interface TicketReturn { back():void }
// 저장한 승차권(user/account.mts 가 로그인한 사람의 목록으로 밀어 넣는다 — 차례 · 다시 찾기 셈은 user/ticket_start.mts)
export interface SavedTicket { name:string; from:End & { name:string }; to:End & { name:string } }
// again: 차례를 지금 시각으로 다시 세운 목록(열 때마다) · prepare: 맨 위 승차권의 첫 구간을 미리 찾는다
// find 의 답: start 바로 안내해도 되는 길(plans[0]) · missing 저장한 경로를 못 찾았다 · fromSaved 지금 위치가 아니라 저장한 출발지에서 찾았다
export interface TicketTrip { answer:RouteAnswer; start:boolean; missing:boolean; fromSaved:boolean; spot:{ lat:number; lng:number } | null }   // spot: 찾을 때 쓴 지금 위치(모르면 null)
export interface TicketPicks { list:readonly SavedTicket[]; again():TicketPicks; prepare():Promise<void>; find(index:number):Promise<TicketTrip> }

// 본체가 넘기는 것(이 파일이 쓰는 칸만)
export interface JourneyDeps {
  openSheetView:(mount:(body:HTMLElement)=>()=>void)=>number; closeSheet?:()=>void; map:{ getCenter():{ lat:number; lng:number }; getZoom():number; getContainer():{ clientHeight:number }; flyTo(options:{ center:[number, number]; zoom:number; duration:number; padding?:{ top:number; bottom:number; left:number; right:number } }):unknown }; colors:Colors; myLocation:()=>readonly number[] | null | undefined;
  button:HTMLElement; findButton?:HTMLElement;   // 길찾기 단추 · 검색 막대(역 · 장소만 찾기)
  showRoute?:(plan:Plan, busSelection?:boolean, refit?:boolean)=>void; clearRoute?:()=>void;   // refit false: 지도를 경로에 맞추지 않는다(타고 가기 중 다시 찾음 — 따라가기 카메라 그대로)
  drawJourney:(body:HTMLElement, view:JourneyView, actions:JourneyActions)=>void; clearJourney:(body:HTMLElement)=>void;
  stations:readonly SearchableStation[]; showStation:(station:SearchableStation)=>void; setPlaceMarker:(spot:readonly [number, number] | null)=>void; ticketDesk?:()=>Promise<TicketDesk | undefined>;
  // 「지도에서 고르기」 줄을 보일지: 누르면 지도 가운데에 길게 누름과 같은 「고른 장소」 시트(지도를 끌면 핀 고정 · 멈추면 주소 다시 — 본체 ui/map_press createPinFollow)
  pickOnMap?:boolean;
  locate?:()=>Promise<boolean>;   // 위치가 없을 때 「내 위치」 줄: 동의 시트 → 위치 받기(받으면 true — 본체 locateOnce · 2026-12-03)
  history?:PlaceHistory;
  rideStart?:(plan:Plan, toName:string, fromName:string)=>void;   // 「이 길로 출발」: 타고 가기 카드를 연다(본체가 ui/ride_along 을 잇는다)
  // 지금 지도에 그린 경로(본체 journeyMap displayedRoute — 버스 노선 고르기면 null). 지난 검색 없이 타고 가는 길(앱 showRoute · 이어 가기)의 걷기 다시 찾기가 쓴다
  shownPlan?:()=>Plan | null;
  // 오늘 문화행사(본체가 행사 층 map/events.mts 를 잇는다): list 받아 둔 행사(아직 없으면 null) · load 받기(층이 꺼져 있어도) · open 누른 행사의 모달
  events?:{ list():readonly SearchableEvent[] | null; load():Promise<void>; open(hit:PlaceHit):void };
  // 서울 실시간 혼잡도(본체가 혼잡 층 map/crowd.mts 를 잇는다): 점이 드는 가장 작은 영역의 지금 한 줄 · 도착 시각 한 줄(자료 없으면 null)
  crowd?:{ nowAt(lat:number, lng:number):CrowdNowView | null; arriveAt(lat:number, lng:number, arriveMs:number):CrowdArriveView | null };
}
const HERE_NAME = tr('내 위치');
const HERE_WAIT = tr('내 위치를 찾고 있어요');
const HERE_FAIL = tr('내 위치를 받지 못했어요. 출발할 곳을 검색해 주세요.');
const PICK_ZOOM = 16;   // 고른 곳으로 옮길 때 이보다 멀면 이만큼 당긴다
const SEEK_LIMIT_MS = 10000;   // 장소 답을 기다리는 한도: 서버의 카카오 시간 제한(8초)보다 조금 길게(내부 구현값)
const PICK_PAD = 200;   // 작은 시트에 가리지 않게 고른 곳을 위로
const STATION_SHEET = .62;   // 역 시트가 가장 높을 때(syung.css .sheet max-height 62%) — 도착 정보가 오며 늘어나니 처음부터 이만큼 비운다
const esc = (s:unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'} as Record<string, string>)[c]!);
const min = (s:number) => Math.max(1, Math.round(s / 60));

// 경로 한 개의 색 띠(구간마다 실제 걸리는 시간 비율 · 노선 색) — 길찾기 결과와 승차권 경로 선택(user/account.mjs)이 같이 쓴다
const hm = (t:string) => { const [h, m] = String(t).split(':').map(Number) as [number, number]; return h * 60 + m; };
const legSecs = (l:TrackLeg) => l.type === 'walk' ? l.seconds : Math.max(60, ((hm(l.arrives) - hm(l.departs) + 1440) % 1440) * 60);
const legColorOf = (l:TrackTransit, colors:Colors) => l.type === 'bus' ? l.color : (colors[l.line] || '#888');
// 지금 열차 자리: 서버는 「상갈 운행 중」 · 「사당 전역 출발」 처럼 역과 상태를 한 글로 준다(journey_graph.py trainNow). 외국어 화면은 「역 (상태)」
const trainSpot = (text:string):string => {
  const [, station, status] = /^(.+?) ((?:전전역 |전역 )?(?:진입|도착|출발)|운행 중)$/.exec(text) ?? [];
  return lang() === 'ko' || !station || !status ? stationName(text) : `${stationName(station)} (${liveText(status)})`;
};
const legName = (l:TrackTransit) => l.type === 'bus' ? busLabel(l.route) : lineName(l.line);
// 좁을 때 이름: 숫자 노선은 숫자만(2호선 → 2), 그 밖은 한국어면 「선」 뗀 이름 · 다른 언어면 그 언어 노선 이름(표에 없으면 한국어 줄인 이름)
const legShort = (l:TrackTransit) => {
  if (l.type === 'bus') return busLabel(l.route);
  const short = l.line.replace(/호선$/, '').replace(/선$/, '');
  return /^\d+$/.test(short) || lineName(l.line) === l.line ? short : lineName(l.line);
};
const BUS = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-1 1.7V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2.3A2 2 0 0 1 3 16V5a2 2 0 0 1 2-2zm0 3v5h14V6zm2 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>';
const textW = (t:string) => [...String(t)].reduce((w, ch) => w + (/[가-힣]/.test(ch) ? 11.5 : 7), 0);   // at the bar's 11.5px
// 단계 목록을 만들 때 읽는 구간 칸. 길찾기 구간과 승차권에 저장한 구간이 같이 쓰는 모양이라 모두 있을 수도 없을 수도 있다
// (저장한 구간에는 걷는 거리 · 정거장 수 · 방면이 없다 — 있는 칸만 그리고 없으면 그 줄 없이)
export interface StepLeg { type:string; label?:string; seconds?:number; metres?:number; exit?:string; line?:string; route?:string; color?:string; from?:string; to?:string; departs?:string; arrives?:string;
  direction?:string | null; destination?:string | null; toward?:string; stops?:number; wait?:number; realtime?:boolean; trainNow?:string | null; alternatives?:readonly BusAlternative[]; turns?:unknown }
// 한 구간 안의 분(탄 시각 차이 · 한 분 이상). 시각이 없으면 null
const rideMinutes = (leg:StepLeg) => leg.departs && leg.arrives ? Math.max(1, (hm(leg.arrives) - hm(leg.departs) + 1440) % 1440) : null;
// 걷기 한 줄의 글자: 어디까지 걸어서 가는지(지하철에서 나올 때는 출구부터)
function walkText(prev:StepLeg | undefined, next:StepLeg | undefined, exit:string, label:string | undefined):string {
  const door = exit ? tr('{n}번 출구', { n: exit }) : '';
  const out = prev?.type === 'ride' && door ? tr('{exit}로 나와 ', { exit: door }) : '';
  if (!next) return `${out}${tr('목적지까지 걸어서')}`;
  if (next.type === 'walk') return `${out}${label ? tr('{label} 걸어서', { label: walkLabel(label, prev) }) : tr('걸어서 이동')}`;   // 경유지 앞뒤로 걷기가 이어질 때: 다음이 역인지 모르니 서버 글(label)을 따른다(저장한 구간에는 없다)
  if (next.type === 'bus') return `${out}${tr('{stop} 정류장까지 걸어서', { stop: placeLabel(next.from ?? '') })}`;
  return prev?.type !== 'ride' && door ? tr('{station}역 {exit}까지 걸어서', { station: stationName(next.from ?? ''), exit: door }) : tr('{station}역까지 걸어서', { station: stationName(next.from ?? '') });
}
// 탈 수 있는 버스 칩은 고른 버스 + 다른 버스 이만큼까지 보이고 나머지는 '외 N대' 를 눌러 펼친다
export const ALT_SHOWN = 3;
const sideStop = (stop:SideStop) => stop.walkMinutes ? tr('{n}분', { n: stop.walkMinutes }) : `${stop.metres}m`;
// 경로의 단계 목록: 출발 → (걷기 / 승차 → 타기 → 하차)… → 도착. times 가 있으면(길찾기) 시각 · 기다림 · 실시간 줄을 더한다
// fromAt · toAt: 출발 · 도착의 자리(없으면 고를 때 적어 둔 자리 — place-name spotWords)
export interface StepEnds { from:string; to:string; fromAt?:PlaceAt | null; toAt?:PlaceAt | null }
export function routeSteps(legs:readonly StepLeg[], ends:StepEnds, colors:Colors, times:{ start:string; end:string } | null = null):StepView[] {
  const rows:StepView[] = [{kind: 'place', at: 'start', name: spotLabel(ends.from, ends.fromAt), time: times?.start ?? null}];
  legs.forEach((leg, at) => {
    if (leg.type === 'walk') {
      const minutes = min(leg.seconds ?? 0), turns = times ? turnList(leg) : [];
      rows.push({kind: 'walk', text: walkText(legs[at - 1], legs[at + 1], leg.exit ?? '', leg.label), detail: `${tr('{n}분', { n: minutes })}${leg.metres ? ` · ${Math.round(leg.metres / 10) * 10}m` : ''}`, ...(turns.length ? {turns} : {})});
      return;
    }
    const bus = leg.type === 'bus', place = (name:string | undefined) => bus ? placeLabel(name ?? '') : tr('{station}역', { station: stationName(name ?? '') });
    const color = bus ? leg.color ?? '#888' : colors[leg.line ?? ''] || '#888', ink = inkOn(color);
    const others = bus ? leg.alternatives ?? [] : [];
    const chips:BusChipView[] = bus ? [{route: leg.route ?? '', color, ink, side: null, detail: null}, ...others.map(other => ({route: other.route, color: other.color, ink: inkOn(other.color), side: other.boardAt ? tr('옆 {far}', { far: sideStop(other.boardAt) }) : null,
      detail: other.boardAt ? `${placeLabel(other.boardAt.name)}${other.boardAt.ars ? ` ${other.boardAt.ars}` : ''} · ${tr('걸어서 {far}', { far: sideStop(other.boardAt) })}${other.boardAt.exit ? ` · ${tr('{n}번 출구 쪽', { n: other.boardAt.exit })}` : ''}` : null}))] : [];
    const minutes = rideMinutes(leg), waits = times && (leg.wait ?? 0) > 60 ? tr('{n}분 기다림', { n: min(leg.wait ?? 0) }) : null;
    const info = [leg.stops ? (bus ? tr('{n}개 정류장', { n: leg.stops }) : tr('{n}개 역', { n: leg.stops })) : null, minutes ? tr('{n}분', { n: minutes }) : null, waits].filter(Boolean).join(' · ');
    const toward = bus ? (leg.toward ? tr('{place} 방면', { place: placeLabel(leg.toward) }) : null) : leg.destination ? tr('{place} 방면', { place: stationName(leg.destination) }) : leg.direction ? liveText(leg.direction) : null;
    rows.push({kind: 'board', name: tr('{place} 승차', { place: place(leg.from) }), color, time: times ? leg.departs ?? null : null},
      {kind: 'ride', color, ink, bus, chip: bus ? busLabel(leg.route ?? '') : lineName(leg.line ?? ''), toward, chips, info, live: times && !bus && leg.realtime ? tr('실시간 · 지금 {place}', { place: trainSpot(leg.trainNow ?? '') }) : null},
      {kind: 'alight', name: tr('{place} 하차', { place: place(leg.to) }), color, time: times ? leg.arrives ?? null : null,
        chips: others.flatMap(other => other.alightAt ? [{route: other.route, color: other.color, ink: inkOn(other.color), where: placeLabel(other.alightAt.name)}] : [])});
  });
  rows.push({kind: 'place', at: 'end', name: spotLabel(ends.to, ends.toAt), time: times?.end ?? null});
  return rows;
}
// 띠의 칸들(셈) — HTML 글자(routeTrack · 승차권 · 아래 막대)와 화면 조각(결과 카드)이 같이 그린다
export function trackParts(p:{ legs:readonly TrackLeg[] }, colors:Colors, width = 330):TrackSegView[] {
  const segs:Seg[] = [];
  for (const l of p.legs) {
    if (l.type !== 'walk' && l.wait > 30) segs.push({k: 'wait', s: l.wait});
    segs.push({k: l.type === 'walk' ? 'walk' : 'ride', s: legSecs(l), l} as Seg);
  }
  const total = segs.reduce((a, g) => a + g.s, 0) || 1;
  return segs.map(seg => {
    if (seg.k !== 'ride') return {k: seg.k, flex: seg.s};
    // every ride keeps room for at least its short name (a one-stop hop is still a line to board); walks give way
    const px = seg.s / total * width, color = legColorOf(seg.l, colors), full = legName(seg.l), bus = seg.l.type === 'bus';
    return {k: 'ride', flex: seg.s, need: textW(legShort(seg.l)) + 12, color, ink: inkOn(color), bus, icon: bus && px >= textW(full) + 34, label: px >= textW(full) + 14 ? full : legShort(seg.l)};
  });
}
export function routeTrack(p:{ legs:readonly TrackLeg[] }, colors:Colors, width = 330) {
  return `<div class="jtrack" aria-hidden="true">${trackParts(p, colors, width).map(seg => seg.k !== 'ride'
    ? `<i class="jseg ${seg.k}" style="flex:${seg.flex} 1 0"></i>`
    : `<i class="jseg ride${seg.bus ? ' bus' : ''}" style="flex:${seg.flex} 1 0;min-width:${seg.need}px;--c:${seg.color};--t:${seg.ink}">${seg.icon ? BUS : ''}${esc(seg.label)}</i>`).join('')}</div>`;
}

// 길찾기 시각 바퀴로 고를 수 있는 때(now: 시험이 시계를 넘긴다)
// 가장 이른 때: 다음 5분
export function soonestWhen(now = new Date()):Date { const at = new Date(now); at.setSeconds(0, 0); at.setMinutes(Math.floor(at.getMinutes() / 5) * 5 + 5); return at; }
// 고를 수 있는 범위로 되돌린다: 23:55 이 지나면 오늘 고를 시각이 없어 다음 5분(자정)
export function keepPickable(at:Date, now = new Date()):Date { const latest = new Date(now); latest.setHours(23, 55, 0, 0); return new Date(Math.max(+soonestWhen(now), Math.min(+latest, +at))); }
// 바퀴의 'HH:MM' 은 늘 오늘 기준이다: 앞서 맞춘 날짜를 이어 쓰면 바퀴를 연 채 자정을 넘겼을 때 어제 시각이 된다
export function wheelDate(time:string, now = new Date()):Date { const [hours = 0, minutes = 0] = time.split(':').map(Number), at = new Date(now); at.setHours(hours, minutes, 0, 0); return at; }

const TICKET_NO_START = tr('내 위치를 찾지 못했어요. 위에서 출발을 다시 골라 주세요.');   // 펼친 카드는 길어 위 안내 줄이 안 보인다: 단추 바로 위에
const TICKET_NO_END = tr('내 위치를 찾지 못했어요. 위에서 도착을 다시 골라 주세요.');   // 도착이 된 내 위치를 동의 철회로 비웠다

export function initJourney({openSheetView, closeSheet, map, colors, myLocation, locate, button, findButton, showRoute, clearRoute, drawJourney, clearJourney, stations, showStation, setPlaceMarker, pickOnMap, ticketDesk, rideStart, shownPlan, events, crowd, history}:JourneyDeps) {
  const picked:{ from:End | null; to:End | null } = {from: null, to: null};
  const names:Record<EndKind, string> = {from: HERE_NAME, to: ''};
  let last:LastSearch | null = null;   // the last search: {d, sel, from, to, at} — kept while its route is on the map
  let inSheet = false;
  let riding = false;   // 타고 가는 중: 시트를 닫아도 길찾기를 끝내지 않는다(타고 가기 카드가 그 경로를 쓴다)
  let goSeq = 0;   // the latest route search; older answers are dropped   // the journey sheet (not a station or train one) is what's open
  // 한 단계 뒤로 갈 곳: trail 고른 곳의 작은 시트(그때의 검색 그대로) · routeBack 경로를 찾기 전 반대쪽 검색(그때 고정 끝의 좌표 · 이름 — 결과에서 바꾸기를 해도 그 끝으로 되살린다) · originStation 이 패널을 연 역 시트
  let trail:{ hit:PlaceHit; search:PlaceSearchView; point:MapPoint | null } | null = null, routeBack:{ search:PlaceSearchView; which:EndKind; end:End | null; name:string } | null = null, originStation:SearchableStation | null = null;

  // 길찾기 끝: 지도 경로 · 지난 검색을 지운다 — 다음 패널은 빈칸에서
  const endJourney = () => { last = null; clearRoute?.(); trail = null; view = freshView(); };

  // 지금 그린 몸통: 열 때마다 번호가 하나씩 늘고, 다른 시트가 자리를 차지하면(치우는 함수) 0 — 늦게 온 답은 번호로 버린다(옛 out.isConnected)
  let body:HTMLElement | null = null, mounted = 0, mountSeq = 0;
  const hereKnown = () => !!myLocation();
  const emptySearch = (fixed:FixedEnd | null = null):PlaceSearchView => ({title: fixed?.which === 'from' ? tr('어디로 갈까요?') : fixed ? tr('어디서 출발할까요?') : tr('어디로 갈까요?'), query: '', hits: [], pending: false, failed: false, fixed, here: fixed?.which === 'to' && (hereKnown() || !!locate)});   // 위치가 없어도 줄은 보인다 — 누르면 그때 묻는다(2026-12-03 범위 추가 ③)
  // 지도 아래 검색 막대로 연 검색(2026-12-28): 승차권 · 지난 장소 없이 역 · 장소만 찾는다. 역을 고르면 바로 역 시트
  const findSearch = ():PlaceSearchView => ({...emptySearch(), find: true});
  const freshView = ():JourneyView => ({stage: 'search', search: emptySearch(), picked: null, done: false, summary: null, whenText: tr('지금 출발'), whenAt: false, whenOpen: false, status: {text: '', sr: false}, result: {kind: 'none'}});
  let view = freshView();
  let picks:TicketPicks | null = null, chosenTicket:{ picks:TicketPicks; index:number } | null = null;   // 저장한 승차권 · 지금 찾거나 보고 있는 것이 어느 승차권에서 왔나(다시 찾기)
  const paint = () => { if (body) { noteEnds(); if (!view.search.fixed && !view.search.find) { view.search.tickets = picks?.list ?? []; view.search.history = history?.list() ?? []; } view.canBack = canGoBack(); view.mapPick = !!pickOnMap; view.pickedOnly = pointShown() ? point!.only : null; view.pickedCrowd = view.picked && crowd ? crowd.nowAt(view.picked.lat, view.picked.lng) : null; drawJourney(body, view, actions); } };
  const focusSearch = () => document.getElementById('placeInput')?.focus({preventScroll: true});

  // 출발 시각: 지금, 또는 오늘의 5분 단위 시각(발권 화면과 같은 바퀴 — 지금보다 앞은 고를 수 없다)
  const pad = (n:number) => String(n).padStart(2, '0');
  let when:When = {k: 'now'}, draft:Date | null = null, wheel:TimeWheel | null = null, wheelBox:HTMLElement | null = null, wheelTimer:ReturnType<typeof setTimeout> | 0 = 0;
  const local = (d:Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const hhmm = (d:Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const isTomorrow = (d:Date) => d.toDateString() !== new Date().toDateString();
  function whenValue() { return when.k === 'at' ? local(when.d) : ''; }
  function whenLabel() { return when.k === 'at' ? (isTomorrow(when.d) ? tr('내일 {time} 출발', { time: hhmm(when.d) }) : tr('오늘 {time} 출발', { time: hhmm(when.d) })) : tr('지금 출발'); }
  function whenSet(chosen:When) {
    when = chosen;
    view.whenText = whenLabel(); view.whenAt = chosen.k === 'at';
    paint();
  }
  // 돌리는 동안 값만 따라가고, 멈춘 뒤에 지난 시각이면 고를 수 있는 가장 이른 때로 되돌린다(돌리는 손과 싸우지 않게)
  function wheelMoved(time:string) {
    draft = wheelDate(time);
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => { const kept = keepPickable(draft!); if (+kept !== +draft!) { draft = kept; wheel?.roll(hhmm(kept)); } }, 180);
  }
  function whenOpen(on:boolean) {
    view.whenOpen = on; clearTimeout(wheelTimer);
    if (!on) { paint(); return; }
    draft = keepPickable(when.k === 'at' ? new Date(when.d) : soonestWhen()); paint();
    const box = document.getElementById('jWhenWheel');   // 칸이 새로 그려졌을 때만 새로 잇는다(같은 칸에 듣는 곳이 쌓이지 않게)
    if (box && box !== wheelBox) { wheelBox = box; wheel = createTimeWheel(box, wheelMoved); }
    wheel?.show(hhmm(draft));
    requestAnimationFrame(() => document.getElementById('jWhenPanel')?.scrollIntoView({block: 'nearest', behavior: 'smooth'}));
  }

  // 장소 찾기: 역은 글자를 칠 때마다 바로(받은 자료), 장소는 300 ms 늦춰 두 글자부터 묻고 늦게 온 답(seq)은 버린다. 답이 오면 한 목록으로 합친다
  let seekTimer:ReturnType<typeof setTimeout> | 0 = 0, seekSeq = 0;
  let eventsAskedIn:PlaceSearchView | null = null;   // 행사를 받아 본 검색: 못 받았어도 그 검색에서는 다시 묻지 않는다(글자마다 요청 안 함 · 검색을 새로 열면 다시)
  function typed(text:string) {
    const search = view.search, query = text.trim(), mine = ++seekSeq, stationHits = findStations(stations, query, colors);
    // 행사는 받아 둔 목록에서 바로 찾는다 — 아직 안 받았으면 처음 두 글자를 칠 때 한 번 받고(검색 하나에 한 번), 오면 그때 친 말 그대로면 다시 합친다
    const merged = () => { const spot = myLocation(); return mergeHits(stationHits, search.places ?? [], {query, here: spot ? {lat: spot[1]!, lng: spot[0]!} : null, eventHits: findEvents(events?.list() ?? [], query)}); };
    if (events && !events.list() && query.length >= 2 && eventsAskedIn !== search) { eventsAskedIn = search; events.load().then(() => { if (view.search === search && search.query === text) { search.hits = merged(); paint(); } }, () => {}); }
    clearTimeout(seekTimer);
    // 이어 적는 중이면 새 답이 올 때까지 앞 장소 줄을 둔다(줄이 사라졌다 나타나 목록이 출렁이지 않게). 다른 말로 바꿨으면 앞 답은 틀린 줄이라 비운다
    const asked = search.asked ?? '';
    if (query.length < 2 || !(query.startsWith(asked) || asked.startsWith(query))) search.places = [];
    search.query = text; search.hits = merged(); search.failed = false; search.pending = query.length >= 2; search.cut = false; view.notice = '';
    paint();
    if (query.length < 2) return;
    seekTimer = setTimeout(async () => {
      const centre = map.getCenter(), limit = new AbortController(), timer = setTimeout(() => limit.abort(), SEEK_LIMIT_MS);
      const show = (places:FoundPlace[], isFailed:boolean) => { search.places = places; search.asked = query; search.hits = merged(); search.failed = isFailed; search.pending = false; paint(); };
      try {
        const response = await fetch(serverUrl(`./api/place?q=${encodeURIComponent(query)}&near=${centre.lat.toFixed(5)},${centre.lng.toFixed(5)}`), withLang({signal: limit.signal}));
        const answer:PlaceAnswer = await response.json();
        if (mine === seekSeq) show(answer.ok ? answer.places : [], !answer.ok);
      } catch { if (mine === seekSeq) show([], true); } finally { clearTimeout(timer); }
    }, 300);
  }
  const stopSeeking = () => { clearTimeout(seekTimer); seekSeq++; };

  // 찾던 중에 골랐다: 돌아오면 다시 찾는다(resumeSeek)
  const cutSeek = () => { if (view.search.pending) view.search.cut = true; stopSeeking(); view.search.pending = false; };

  const endOf = (hit:PlaceHit):End & { name:string } => ({name: endName(hit), lat: hit.lat, lng: hit.lng, ...(hit.kind ? {kind: hit.kind} : {})});
  const stationOf = (hit:PlaceHit) => stations.find(one => one.name === hit.name && one.lat === hit.lat);
  // 목록에서 고름: 한쪽이 정해져 있으면 다른 쪽을 채워 바로 길찾기, 아니면 그곳으로 옮겨 마커와 작은 시트
  function placePicked(hit:PlaceHit) {
    // 오늘 문화행사: 검색 목록 · 찾던 장소는 그대로 두고 그 위에 행사 모달(닫으면 목록으로 · 「가는 길」은 모달에서). 한쪽이 정해진 검색이면 아래처럼 그 행사 자리를 끝으로
    if (hit.event && events && !view.search.fixed) { (document.activeElement as HTMLElement | null)?.blur?.(); events.open(hit); return; }
    cutSeek(); view.notice = '';
    history?.add(hit);
    const fixed = view.search.fixed;
    if (fixed) { fillOther(fixed.which, endOf(hit)); return; }
    (document.activeElement as HTMLElement | null)?.blur?.();
    const station = view.search.find ? stationOf(hit) : undefined;
    if (station) { showStation(station); flyToPick(hit, map.getContainer().clientHeight * STATION_SHEET); return; }   // 역 시트는 카메라를 옮기지 않는다(지도에서 누른 역은 이미 보인다) — 여기서 옮긴다 · ‹ 는 back() 의 「다른 시트가 가렸다」 길로 이 목록에 돌아온다
    view.picked = hit; view.stage = 'picked'; paint();
    setPlaceMarker([hit.lng, hit.lat]);
    flyToPick(hit, PICK_PAD);
  }
  // 고른 역 · 장소를 시트 위 가운데로
  function flyToPick(hit:PlaceHit, bottom:number) {
    map.flyTo({center: [hit.lng, hit.lat], zoom: Math.max(map.getZoom(), PICK_ZOOM), padding: {top: 0, bottom, left: 0, right: 0}, duration: 900});
  }
  function fillEnd(which:EndKind, end:End & { name:string }) { picked[which] = end; names[which] = end.name; }
  // 한쪽이 정해진 검색에서 반대쪽을 채워 바로 길찾기 — 정해진 쪽과 같은 자리면 칸을 채우지 않고 안내만(앱 JourneySheet pickOther 와 같게 · 안내는 typed · 뒤로 · 새 검색에서 지운다)
  function fillOther(fixed:EndKind, end:End & { name:string }) {
    const kept = fixed === 'from' ? fromOf() : picked.to;
    if (kept && sameSpot(kept, end)) { view.notice = tr('출발과 도착이 같아요'); paint(); return; }
    fillEnd(fixed === 'from' ? 'to' : 'from', end); go();
  }
  const useHere = () => { picked.from = null; names.from = HERE_NAME; };
  // 「여기서 출발」 · 「여기로 도착」(작은 시트 · 역 시트): 도착이고 내 위치를 알면 바로 경로, 아니면 다른 쪽을 찾는다
  function chooseEnd(which:EndKind, end:End & { name:string }) {
    dispatchEvent(new CustomEvent('syung:place_end', {detail: which}));   // 방문 통계(lib/analytics.mts — 출발 · 도착 구분만, 장소는 안 보낸다)
    if (view.picked) trail = {hit: view.picked, search: view.search, point: pointShown() ? point : null};   // 지도에서 고른 자리면 그 자리(닫기 · 핀 따라가기)도 같이 — ‹ 로 돌아와도 그대로
    fillEnd(which, end);
    if (which === 'to' && hereKnown()) { useHere(); go(); return; }
    if (which === 'from') { picked.to = null; names.to = ''; } else { picked.from = null; names.from = ''; }
    searchFor(which, end.name);
  }
  function searchFor(which:EndKind, name:string) {
    stopSeeking();
    whenOpen(false);   // 시각 칸이 문서에서 빠진다: 돌아오면 닫힌 채로(열면 새 칸에 바퀴를 잇는다)
    view.search = emptySearch({which, name}); view.picked = null; view.stage = 'search'; view.done = false;
    paint(); focusSearch();
  }
  // 경로 결과 위 출발 · 도착을 누름: 그 끝을 장소 검색으로 바꾼다(다른 끝은 그대로)
  function changeEnd(which:EndKind) {
    const other = which === 'from' ? 'to' : 'from';
    searchFor(other, names[other]);
  }
  // 요약 줄의 맞바꾸기: 내 위치는 그 순간의 좌표로 도착이 되고, 내 위치가 출발로 돌아오면 다시 지금 위치를 쓴다
  function swap() {
    const live = !picked.from, swapped = swappedEnds(names, picked, fromOf(), HERE_NAME);
    Object.assign(names, swapped.names); Object.assign(picked, swapped.picked);
    if (live && picked.to) picked.to.live = true;
    whenOpen(false); stopSeeking(); go();
  }
  function hereRow() {
    if (hereKnown() || !locate) { useHere(); cutSeek(); go(); return; }
    const mine = mounted, asked = view.search;
    view.notice = HERE_WAIT; paint();
    void locate().then(got => {
      if (mounted !== mine || view.search !== asked || view.stage !== 'search') return;   // 그새 다른 것을 골랐다
      if (got && hereKnown()) { view.notice = ''; useHere(); cutSeek(); go(); return; }
      view.notice = HERE_FAIL; paint();
    });
  }

  // 지도에서 고른 자리(길게 누름 · 「지도에서 고르기」 — 계획서 D2~D4): 「고른 장소」 시트를 바로 띄우고 이름 자리는 「주소 찾는 중…」 → 주소(못 받으면 「지도에서 고른 곳」)로 바꾼다.
  // 출발 · 도착을 먼저 누르면 주소(최대 3초)를 기다렸다 넣는다(그사이 다시 눌러도 한 번만)
  // pressed: 길게 누름으로 열었다(앞 단계가 없어 손잡이 단추는 ‹ 대신 닫기) · fixed: 한쪽이 정해진 검색의 「지도에서 고르기」 — 반대쪽(only) 단추 하나로 그 칸에 넣는다
  type PointFrom = { pressed:boolean; fixed:EndKind | null };
  type MapPoint = { hit:PlaceHit; place:Promise<End & { name:string }>; going:EndKind | null; only:EndKind | null } & PointFrom;
  let point:MapPoint | null = null;   // going: 주소를 기다리며 넣을 쪽
  function showPoint(at:{ lat:number; lng:number }, from:PointFrom) {
    cutSeek(); view.notice = '';
    const hit:PlaceHit = {name: tr('주소 찾는 중…'), lat: at.lat, lng: at.lng};
    const only:EndKind | null = from.fixed ? (from.fixed === 'from' ? 'to' : 'from') : null;
    const mine = {hit, place: reversePlace(at.lat, at.lng), going: null as EndKind | null, only, ...from};
    point = mine;
    view.picked = hit; view.stage = 'picked'; paint();
    setPlaceMarker([at.lng, at.lat]);
    void mine.place.then(place => {
      hit.name = place.name; if (place.kind) hit.kind = place.kind;   // 같은 hit 를 고친다 — 뒤로 · 되돌아오기(trail)도 주소로
      if (view.picked === hit) paint();
    });
  }
  // 이름 자리가 아직 「주소 찾는 중…」이면 기다렸다 넣는다
  function pointEnd(which:EndKind, hit:PlaceHit):boolean {
    const mine = point;
    if (!mine || mine.hit !== hit) return false;
    if (mine.going) return true;
    mine.going = which;
    void mine.place.then(place => {
      if (held) return;   // 손으로 지도를 움직이는 중: 핀이 다른 자리로 갈 수 있다 — 멈춘 자리(movePoint)에서 넣는다
      mine.going = null;
      if (view.picked !== hit || view.stage !== 'picked') return;
      if (!mine.fixed) { chooseEnd(which, place); return; }
      view.stage = 'search'; view.picked = null; setPlaceMarker(null);   // 목록에서 고른 것과 같게 검색 단계에서 반대쪽을 채운다(같은 자리면 안내만 · 경로 뒤 ‹ 는 이 검색으로)
      fillOther(mine.fixed, place);
    });
    return true;
  }
  // 손으로 지도를 움직이는 동안(본체 ui/map_press createPinFollow start ~ end): 기다리던 출발 · 도착 넣기를 멈춘 자리까지 미룬다
  let held = false;
  function holdPoint(on:boolean) { held = on; }
  // 지금 시트가 지도에서 고른 자리를 보이고 있으면 그 좌표(본체 ui/map_press createPinFollow 가 지도를 손으로 움직일 때 핀을 화면에 고정한다)
  // inSheet: 닫은 시트(Esc · 닫기 · 내려 끌기)는 몸통을 다음 시트까지 치우지 않아 mounted 가 남는다 — 닫힌 뒤 지도를 끌면 새싹이 다시 떴다(2026-12-13 사용자)
  function pointShown():{ lat:number; lng:number } | null {
    return point && inSheet && mounted && view.stage === 'picked' && view.picked === point.hit ? {lat: point.hit.lat, lng: point.hit.lng} : null;
  }
  // 지도가 멈췄다: 핀 아래 새 자리로 다시 「주소 찾는 중…」 → 주소(앞 자리의 늦은 대답은 view.picked 가 달라 버린다).
  // 앞 자리에서 이미 출발 · 도착을 눌러 주소를 기다리던 중이면 그 쪽을 새 자리로 넣는다(단추는 마지막 자리로)
  function movePoint(lat:number, lng:number) {
    const was = point;
    if (!was || !pointShown()) return;
    const going = was.going;
    was.going = null;
    if (was.hit.lat.toFixed(5) === lat.toFixed(5) && was.hit.lng.toFixed(5) === lng.toFixed(5)) {   // 서버 담기와 같은 소수 5자리 — 그대로면 다시 안 묻고, 미뤄 둔 쪽은 그 자리로 넣는다
      if (going) pointEnd(going, was.hit);
      return;
    }
    showPoint({lat, lng}, {pressed: was.pressed, fixed: was.fixed});
    if (going && point) pointEnd(going, point.hit);
  }
  // 길게 누름(본체 ui/map_press): 지난 길찾기를 접고 그 자리의 「고른 장소」 시트(지도는 그대로)
  // 단 한쪽이 정해진 검색(경로 찾기 전 · 그 검색의 고른 장소 포함)이 떠 있으면 「지도에서 고르기」와 같게 그 끝은 두고 반대쪽 단추 하나 · ‹ 는 그 검색으로
  // (2026-12-13 사용자 「우클릭으로 출발로 하고 다시 도착지를 우클릭으로 했는데 출발지가 내위치로 바뀌네?」 — 정해진 출발을 지워 「여기로 도착」이 내 위치를 출발로 썼다)
  function pickPoint(lat:number, lng:number) {
    const fixed = inSheet && mounted && !last && view.stage !== 'route' ? view.search.fixed?.which ?? null : null;
    if (fixed) {
      (document.activeElement as HTMLElement | null)?.blur?.();
      showPoint({lat, lng}, {pressed: false, fixed});
      return;
    }
    last = null; picked.from = picked.to = null; clearRoute?.();
    open();
    view.search = emptySearch();   // 앞 검색어를 잇지 않는다(역 시트에서 연 길찾기와 같게)
    showPoint({lat, lng}, {pressed: true, fixed: null});
  }
  // 「지도에서 고르기」(2026-12-10 사용자 「우클릭한 것처럼」): 지금 지도 가운데에 길게 누름과 같은 「고른 장소」 시트 — 지도를 끌면 핀은 화면에 고정 · 멈추면 주소 다시.
  // 한쪽이 정해진 검색이면 반대쪽 단추 하나만(누르면 그 칸을 채워 바로 길찾기 · 같은 자리면 안내만), 아니면 출발 · 도착 둘 다(계획서 D3). ‹ 는 이 검색으로
  function mapPick() {
    if (!pickOnMap || view.stage !== 'search') return;
    (document.activeElement as HTMLElement | null)?.blur?.();
    const at = map.getCenter();
    showPoint({lat: at.lat, lng: at.lng}, {pressed: false, fixed: view.search.fixed?.which ?? null});
    map.flyTo({center: [at.lng, at.lat], zoom: map.getZoom(), padding: {top: 0, bottom: PICK_PAD, left: 0, right: 0}, duration: 600});   // 작은 시트 위로(줌은 그대로)
  }

  let quietHere:{ lat:number; lng:number } | null = null;   // 지도의 내 위치를 켜지 않고 승차권으로 찾을 때 조용히 받은 위치 — 그 결과에서 다시 찾기 · 맞바꾸기 · 승차권 등록이 이어 쓴다
  const hereSpot = () => { const here = myLocation(); return here ? {lat: here[1]!, lng: here[0]!} : quietHere; };
  const fromOf = () => picked.from || (names.from === HERE_NAME ? hereSpot() : null);
  // 위치 동의 철회(본체): 받아 둔 내 위치를 비운다 — 조용히 받은 것 · 맞바꾸기로 도착 칸에 들어간 것. 다시 찾으면 빈 쪽을 묻는다(보고 있는 목록은 그대로)
  let hereTurn = 0;   // 찾는 중에 철회했으면 늦게 온 답의 좌표도 남기지 않는다
  const dropHere = (ends:Record<EndKind, End | null>) => { if (ends.to?.live) ends.to = null; };
  function forgetHere() {
    hereTurn++; quietHere = null; dropHere(picked);
    if (last) dropHere(last.picked);
    if (routeBack?.end?.live) routeBack.end = null;
  }
  // 고른 끝의 자리를 이름과 함께 적어 둔다(place-name spotWords — 타고 가기 · 공유 표까지 같은 이름으로)
  function noteEnds() { if (picked.from) noteSpot(names.from, picked.from); if (picked.to) noteSpot(names.to, picked.to); }
  // 번역된 이름이 화면보다 늦게 왔다: 이미 만든 글(요약 줄 · 경로 단계)을 다시 만든다
  onPlaceNames(() => {
    if (!body) return;
    if (view.stage === 'route' && view.summary) fold();
    if (last) cardsOf().forEach((card, index) => { const plan = last?.d.plans[index]; if (plan) card.plan = planView(plan); });
    paint();
  });
  function fold() {
    noteEnds();
    const label = whenLabel();
    view.done = true; view.stage = 'route';
    view.summary = {from: names.from, to: names.to, when: label, aria: tr('{from}에서 {to}까지, {when}', { from: spotLabel(names.from), to: spotLabel(names.to), when: label })};
  }

  // ---- results: one row per route; a bar shows each part of the trip at its real share of the time
  const durParts = (total:number):DurationView => total >= 60 ? {hours: Math.floor(total / 60), minutes: total % 60} : {hours: null, minutes: total};

  function planView(plan:Plan):PlanView {
    const tags = planTags(plan).map(tagText);
    return {aria: tr('{tag} {min}분, {time} 도착, 지도에서 보기', { tag: tags.join(', ') || tr('경로'), min: plan.minutes, time: plan.arrives }), duration: durParts(plan.minutes), arrive: `${plan.leaveBy} → ${plan.arrives}`, tags,
      track: trackParts(plan, colors), meta: tr('환승 {n}번 · 걷기 {walk}분', { n: plan.transfers, walk: plan.walkMinutes }), live: plan.legs.some(leg => leg.realtime), steps: routeSteps(plan.legs, {from: last?.from || tr('출발'), to: last?.to || tr('도착')}, colors, {start: plan.leaveBy, end: plan.arrives}),
      crowd: planCrowd(plan)};
  }
  // 도착지(고른 도착 장소)가 드는 혼잡 영역의 도착 정시 예보 — 출발 기준은 고른 시각(없으면 지금)
  function planCrowd(plan:Plan):CrowdArriveView | null {
    const to = last?.picked.to;
    if (!crowd || !to) return null;
    return crowd.arriveAt(to.lat, to.lng, arrivalMs(last?.when.k === 'at' ? last.when.d : new Date(), plan.leaveBy, plan.arrives));
  }

  const KINDS = [['all', tr('전체')], ['subway', tr('지하철')], ['bus', tr('버스')], ['mixed', tr('지하철+버스')]] as const;
  const cardsOf = () => view.result.kind === 'plans' ? view.result.cards : [];
  // 경로 하나 고르기: 지도에 보이고, opened 면 카드도 펼친다(옛것처럼 그린 다음 showRoute). 결과가 처음 나올 때는 지도에만 그리고 카드는 접어 둔다
  function pick(index:number, opened = true) {
    last!.sel = index; last!.opened = opened;
    cardsOf().forEach((card, other) => { card.on = opened && other === index; card.note = ''; });
    paint();
    // 지도가 아직 안 떴거나 그리다 실패해도 목록은 쓴다(로그인 복귀가 이 길로 온다)
    try { showRoute?.(last!.d.plans[index]!); } catch (error) { console.warn('지도에 경로를 그리지 못했어요', error); }
    showNear(last!.d.plans[index]);
  }
  // 고른 경로의 도착역 근처 오늘 행사(GET /api/course?station=<역 id> — 역 시트와 같은 답). 역마다 한 번만 받고, 늦게 온 답은 지금 고른 역이 아니면 버린다 · 못 받음 · 0곳이면 숨김
  const nearAsked = new Map<number, Promise<CourseView | null>>();
  let nearWant = 0;
  function showNear(plan:Plan | undefined) {
    const station = plan ? arrivalStation(plan) : null;
    nearWant = station?.id ?? 0;
    view.near = null;
    if (!station) { paint(); return; }
    let ask = nearAsked.get(station.id);
    if (!ask) {
      ask = fetch(serverUrl(`./api/course?station=${station.id}`), withLang({cache: 'no-store'}))
        .then(async res => res.ok ? courseView(await res.json() as CourseResponse) : null).catch(() => null);
      nearAsked.set(station.id, ask);
      ask.then(course => { if (!course) nearAsked.delete(station.id); });   // 못 받음 · 0곳은 다음에 다시 묻는다
    }
    ask.then(course => { if (nearWant !== station.id) return; view.near = course ? {station: station.name, course} : null; paint(); });
  }
  // 종류 탭: 지도에 그린 경로가 숨으면 첫 보이는 경로로(카드는 접은 채)
  function filter(kind:string) {
    last!.tab = kind;
    if (view.result.kind === 'plans') view.result.tabs?.forEach(tab => { tab.pressed = tab.kind === kind; });
    const cards = cardsOf();
    cards.forEach(card => { card.hidden = !(kind === 'all' || card.kind === kind); });
    paint();
    if (cards[last!.sel]?.hidden) { const first = cards.findIndex(card => !card.hidden); if (first >= 0) pick(first, false); }
  }
  function render(answer:RouteAnswer, sel:number) {
    const count = (kind:string) => answer.plans.filter(plan => kind === 'all' || plan.kind === kind).length;
    const kinds = KINDS.filter(([kind]) => kind !== 'all' && count(kind));
    if (kinds.length < 2) last!.tab = 'all';   // one kind only: nothing to filter
    const tabs = kinds.length < 2 ? null : KINDS.filter(([kind]) => kind === 'all' || count(kind)).map(([kind, name]) => ({kind, name, count: count(kind), pressed: (last!.tab || 'all') === kind}));
    // bus: 버스 구간도 여정과 함께 남는다(지우기는 막대의 ✕)
    view.result = {kind: 'plans', tabs, cards: answer.plans.map(plan => ({plan: planView(plan), kind: plan.kind, on: false, hidden: false}))};
    paint();
    pick(sel, !!last!.opened);   // 처음 나온 결과는 접은 채, 시트를 다시 열 때 · 발권에서 돌아올 때는 펼쳐 둔 카드 그대로
    filter(last!.tab || 'all');
  }
  // 펼친 경로를 또 누르면 접어 목록으로(2026-12-04 사용자 — 11-08 「그대로 둔다」를 바꿈 · 앱과 같다). 지도의 길은 그대로, 시트는 닫지 않는다
  function cardPressed(index:number) { if (last!.sel === index && cardsOf()[index]?.on) { foldCards(); return; } pick(index); revealOpened(); }
  // 펼친 카드를 접는다(지도의 길 · 고른 경로는 그대로)
  function foldCards() {
    last!.opened = false;
    cardsOf().forEach(card => { card.on = false; });
    paint();
  }
  // 시트 높이가 고정이라 펼친 상세가 시트 밖으로 나가면 카드 머리부터 보이게 스크롤한다
  function revealOpened() {
    requestAnimationFrame(() => {
      const opened = document.querySelector('.jp.on'), port = opened?.closest('.sheet-body');
      if (!opened || !port) return;
      const card = opened.getBoundingClientRect(), box = port.getBoundingClientRect();
      if (card.top < box.top || card.bottom > box.bottom) opened.scrollIntoView({block: 'start', behavior: 'smooth'});
    });
  }

  function failed(message:string) {
    view.status = {text: tr('경로를 찾지 못했어요. {why}', { why: message }), sr: true};   // announced; the card below shows it
    view.result = {kind: 'failed', message};
    paint();
  }

  // 입력칸 펼침 목록의 승차권을 고름: 지금 시각으로 다시 찾아 저장한 출발지 근처면 바로 안내, 아니면 저장한 경로를 맨 위에 둔 목록(셈은 user/ticket_start.mts)
  async function savedTicket(from:TicketPicks | null, index:number) {
    const ticket = from?.list[index];
    if (!from || !ticket) return;
    const my = ++goSeq, mine = mounted, turn = hereTurn;
    cutSeek(); whenOpen(false); whenSet({k: 'now'});
    const chosen = chosenTicket = {picks: from, index};
    const ends = (fromSaved:boolean) => {
      if (fromSaved) { picked.from = ticket.from; names.from = ticket.from.name; } else useHere();
      picked.to = ticket.to; names.to = ticket.to.name;
    };
    ends(!hereKnown());
    last = null; view.notice = ''; view.savedGone = false; view.picked = null; setPlaceMarker(null);
    view.status = {text: tr('경로를 찾고 있어요'), sr: false}; view.result = {kind: 'loading'}; fold(); paint();
    const current = () => my === goSeq && inSheet && mine !== 0 && mounted === mine && view.stage === 'route';   // 닫았거나 다른 것을 골랐거나 출발 · 도착을 바꾸러 갔으면 안내를 시작하지 않는다
    try {
      const trip = await from.find(index);
      if (!current()) return;
      quietHere = turn === hereTurn ? trip.spot : null; ends(trip.fromSaved); fold();
      if (!trip.answer.ok) { failed(trip.answer.error || tr('출발지나 도착지를 바꿔 보세요.')); return; }
      view.status.text = '';
      last = {d: trip.answer, sel: 0, from: names.from, to: names.to, at: '', when: {k: 'now'}, picked: {...picked}};
      dispatchEvent(new CustomEvent('syung:route'));
      if (trip.start && rideStart) {   // 목록을 그리지 않고 바로
        try { showRoute?.(trip.answer.plans[0]!); } catch (error) { console.warn('지도에 경로를 그리지 못했어요', error); }
        rideGo(0);
        return;
      }
      render(trip.answer, 0);
      view.savedGone = trip.missing;
      paint();
      chosenTicket = chosen;
      const sheetBody = body?.closest('.sheet-body'); if (sheetBody) sheetBody.scrollTop = 0;
    } catch { if (current()) failed(tr('연결이 불안정해요. 잠시 뒤 다시 찾아 주세요.')); }
  }
  // 저장한 승차권 목록이 바뀌었다(로그인 · 등록 · 지움 · 로그아웃은 null). 빈 첫 검색을 보고 있으면 맨 위 승차권의 첫 구간을 미리 찾는다
  function savedTickets(next:TicketPicks | null) {
    picks = next;
    if (inSheet && view.stage === 'search') { paint(); prepareTicket(); }
  }
  // 전에 고른 장소: 로그인한 회원을 확인했거나(주인이 다르면 지운다) 다른 탭에서 바뀌었다
  function placeMember(id:number | null) { history?.setMember(id); if (inSheet && view.stage === 'search') paint(); }
  function placesChanged() { history?.reload(); if (inSheet && view.stage === 'search') paint(); }
  const prepareTicket = () => { if (picks?.list.length && !view.search.fixed) void picks.prepare(); };

  async function go() {
    chosenTicket = null; view.savedGone = false;
    const from = fromOf(), to = picked.to, my = ++goSeq, mine = mounted, turn = hereTurn;
    const trip = {from: names.from, to: names.to, picked: {...picked}};
    if (!from || !to) { searchFor(from ? 'from' : 'to', from ? names.from : names.to); return; }
    if (sameSpot(from, to)) {   // 찾지 않고 알린다: 고르던 단계면 그 자리에, 결과 단계면 결과 칸에
      if (view.stage === 'route') failed(tr('출발과 도착이 같아요')); else { view.notice = tr('출발과 도착이 같아요'); paint(); }
      return;
    }
    view.notice = '';
    const fixed = view.stage === 'search' ? view.search.fixed : null;
    if (fixed) routeBack = {search: view.search, which: fixed.which, end: picked[fixed.which], name: names[fixed.which]};
    const at = whenValue();
    setPlaceMarker(null);
    // while the routes are worked out (a few seconds): the rows they will fill, 슝 running along the first
    view.status = {text: tr('경로를 찾고 있어요'), sr: false}; view.result = {kind: 'loading'}; view.picked = null; fold(); paint();
    (document.activeElement as HTMLElement | null)?.blur?.();   // phone keyboard down, so the results have the room
    const current = () => my === goSeq && mine !== 0 && mounted === mine;   // a newer search took over, or the sheet shows something else now
    try {
      const response = await fetch(serverUrl(`./api/route?from=${from.lat},${from.lng}&to=${to.lat},${to.lng}${at ? `&at=${encodeURIComponent(at)}` : ''}`), withLang());
      const answer:RouteAnswer = await response.json();
      if (!current()) return;
      if (!answer.ok) { failed(answer.error || tr('출발지나 도착지를 바꿔 보세요.')); return; }
      view.status.text = '';
      if (turn !== hereTurn) dropHere(trip.picked);
      last = {d: answer, sel: 0, from: trip.from, to: trip.to, at, when: {...when}, picked: trip.picked};
      // trail · routeBack · originStation 은 버리지 않는다 — 접은 목록의 ‹ 가 경로를 찾기 직전 화면으로 돌아간다(2026-12-04 사용자 · 앱과 같다).
      // 바꾸기 · 시각만 바꿔 다시 찾았으면 그대로 남아 앞서 찾은 결과의 「직전 화면」을 이어 쓴다
      render(answer, 0);
      dispatchEvent(new CustomEvent('syung:route'));   // 내 통계의 길찾기 횟수(user/account.mjs 가 로그인했을 때만 센다) · 방문 통계(lib/analytics.mts) — 둘 다 장소 · 시각은 안 보낸다
      paint();
      const sheetBody = body?.closest('.sheet-body'); if (sheetBody) sheetBody.scrollTop = 0;   // the trip line and the tabs first
    } catch { if (current()) failed(tr('연결이 불안정해요. 잠시 뒤 다시 찾아 주세요.')); }
  }

  // 펼친 카드의 「승차권 등록」: 경로 목록은 그대로 두고 그 위에 값이 채워진 발권 화면을 연다. 로그인 전이면 로그인 팝업
  async function ticket(index:number) {
    const search = last, plan = search?.d.plans[index];
    if (!search || !plan) return;
    search.sel = index;
    view.status = {text: '', sr: false};
    const desk = await ticketDesk?.();
    if (last !== search) return;
    if (!desk) { view.status = {text: tr('지금은 승차권을 등록할 수 없어요.'), sr: false}; paint(); return; }
    const here = search.picked.from ? null : fromOf(), start = search.picked.from ?? here, end = search.picked.to;
    if (!start || !end) { const card = cardsOf()[index]; if (card) { card.note = start ? TICKET_NO_END : TICKET_NO_START; paint(); } return; }
    desk.start({from: {name: search.from, lat: start.lat, lng: start.lng}, to: {name: search.to, lat: end.lat, lng: end.lng}, leaveBy: plan.leaveBy, tomorrow: search.when.k === 'at' && isTomorrow(search.when.d), fromHere: !!here, plan}, search);
  }
  // 발권 화면을 닫을 때(뒤로 · 닫기 · 저장): 경로 목록이 펼친 카드까지 그대로. 목록이 아직 열려 있으면 할 일이 없고,
  // 경로 고르기 지도가 지도를 차지해(drop) 목록이 닫혔으면 간직한 search 로 다시 연다. search 는 로그인 페이지를 다녀오면 sessionStorage 에서 온 복사본이다 — 시각(when.d)이 글자라 open 이 다시 Date 로 만든다
  function ticketReturn(search:unknown):TicketReturn | null {
    const saved = search as LastSearch | null | undefined;
    if (!saved?.d?.plans?.length) return null;
    return {
      back() {
        if (!inSheet || !last) { last = saved; open(); }
        requestAnimationFrame(() => {
          const again = body?.querySelector<HTMLElement>('.jp.on .jp-ticket');
          again?.scrollIntoView({block: 'nearest'}); again?.focus({preventScroll: true});
        });
      },
    };
  }

  const actions:JourneyActions = {
    typed, place: placePicked, here: hereRow, mapPick, swap,
    clear() { typed(''); focusSearch(); },
    enter() {   // 맨 위 줄 고르기(장소가 아직 오는 중이면 역만 확정할 수 있다) — 고를 게 없으면 키보드만 내린다
      const first = view.search.hits[0];
      if (first && (first.lines || !view.search.pending)) placePicked(first); else (document.activeElement as HTMLElement | null)?.blur?.();
    },
    retrySeek() { typed(view.search.query); },
    leave() { if (!back()) closeSheet?.(); },
    end(which) { const hit = view.picked; if (hit && !pointEnd(which, hit)) chooseEnd(which, endOf(hit)); },
    arrivals() {
      const hit = view.picked, station = hit && stationOf(hit);
      if (station) showStation(station);
    },
    changeEnd,
    whenRow() { whenOpen(!view.whenOpen); },
    whenNow() { whenSet({k: 'now'}); whenOpen(false); go(); },
    whenGo() { draft = keepPickable(draft!); whenSet({k: 'at', d: new Date(draft)}); whenOpen(false); go(); },
    tab: filter, card: cardPressed, ticket: index => { ticket(index); }, retry: () => { if (chosenTicket) void savedTicket(chosenTicket.picks, chosenTicket.index); else void go(); }, savedTicket: index => { void savedTicket(picks, index); }, go: index => { rideGo(index); },
  };

  function showResults() {
    const search = last!;
    names.from = search.from; names.to = search.to;
    whenSet(search.when ? {...search.when, d: search.when.d && new Date(search.when.d)} as When : {k: 'now'});
    Object.assign(picked, search.picked);
    fold();
    render(search.d, search.sel);
  }
  // 몸통을 그린다(열 때 · 다른 시트에 가렸다 돌아올 때)
  function mountView() {
    openSheetView(target => {
      const id = ++mountSeq; body = target; mounted = id; paint();
      return () => { if (mounted === id) { mounted = 0; body = null; } clearTimeout(wheelTimer); setPlaceMarker(null); clearJourney(target); };
    });
  }
  function open(find = false) {
    void loadPlaceNames();
    stopSeeking();   // 앞서 연 몸통의 늦은 장소 답은 새 몸통에 닿지 않게
    // 경로 없이 닫았다 다시 열면 적던 검색어 · 결과를 그대로(새로고침 전까지 · 저장 안 함)
    const kept = trail?.search ?? (view.search.fixed ? null : view.search), keep = !last && !!kept?.query.trim() && !!kept.find === find, unfinished = keep && (kept!.pending || !!kept!.cut);
    view = freshView();
    if (keep) view.search = kept!; else if (find) view.search = findSearch();
    trail = routeBack = originStation = null; chosenTicket = null; picks = picks?.again() ?? null;
    mountView();
    inSheet = true;
    armHistory();
    if (!last) { when = {k: 'now'}; quietHere = null; useHere(); picked.to = null; names.to = ''; if (!hereKnown()) names.from = ''; }
    whenSet(when);
    if (last) showResults();   // back to the last search, as it was
    else if (unfinished) typed(kept!.query);   // 답을 받기 전에 닫았다: 다시 묻는다
  }
  // 「어디로 갈까요?」: 지난 결과가 있으면 그대로, 아니면 장소 검색(지도는 보던 자리 그대로)
  function start() {
    open();
    if (!last) { focusSearch(); prepareTicket(); }
  }

  // 검색 막대: 역 · 장소만 찾는다. 지난 길찾기가 남아 있으면 접고 연다(openWith 와 같게)
  function startFind() {
    if (last) { last = null; clearRoute?.(); }
    open(true);
    focusSearch();
  }

  // from a station sheet: this station is one end; ask for the other
  function openWith(end:EndKind, place:End & { name:string }) {
    last = null; picked.from = picked.to = null; clearRoute?.();
    open();
    originStation = stations.find(one => one.lat === place.lat && one.lon === place.lng) ?? null;
    view.search = emptySearch();   // 역에서 시작한 길찾기라 앞 검색어를 잇지 않는다
    chooseEnd(end, place);
  }

  // 찾던 중에 끊긴 검색이면 다시 묻는다
  const resumeSeek = () => { if (view.search.cut) typed(view.search.query); };
  // 경로를 찾기 전 반대쪽 검색으로: 고정 끝은 그때 좌표 · 이름으로, 다른 끝은 비운다(결과에서 바꾸기 · 끝 바꾸기를 했어도 화면의 고정 끝과 같게)
  function toRouteBack() {
    if (!routeBack) return false;
    const {search, which, end, name} = routeBack, other = which === 'from' ? 'to' : 'from';
    picked[which] = end; names[which] = name; picked[other] = null; names[other] = '';
    view.search = search; routeBack = null; view.stage = 'search'; view.done = false; view.status = {text: '', sr: false}; view.result = {kind: 'none'};
    paint(); resumeSeek();
    return true;
  }
  // 고른 곳 · 반대쪽 찾기에서 시작점으로: 고른 곳의 작은 시트, 없으면 패널을 연 역 시트. 갈 곳이 없으면 false
  function toOrigin() {
    stopSeeking();
    if (trail) {
      const {hit, search} = trail;
      if (trail.point) { point = trail.point; point.going = null; }
      picked.from = picked.to = null; useHere(); names.to = ''; if (!hereKnown()) names.from = '';
      view.search = search; view.picked = hit; view.stage = 'picked'; view.done = false; view.status = {text: '', sr: false}; view.result = {kind: 'none'}; routeBack = null;
      paint(); setPlaceMarker([hit.lng, hit.lat]);
      return true;
    }
    if (originStation) {
      const station = originStation;
      originStation = null; inSheet = false; disarmHistory();
      showStation(station);
      return true;
    }
    return false;
  }
  const hasPlans = () => view.result.kind === 'plans';
  // 접은 목록의 ‹: 경로를 찾기 직전 화면으로 — 지도 경로 · 지난 검색은 지운다. 반대쪽 검색(검색어 · 목록 그대로) → 고른 곳의 작은 시트 → 패널을 연 역 시트,
  // 셋 다 없으면 빈 첫 검색 「어디로 갈까요?」(그다음 ‹ 는 검색 단계 규칙 그대로 — 2026-12-04 사용자 · 앱과 같다)
  function beforeRoute() {
    goSeq++; whenOpen(false);
    last = null; clearRoute?.(); view.near = null; nearWant = 0; chosenTicket = null; quietHere = null; view.savedGone = false;
    view.stage = 'search'; view.done = false; view.status = {text: '', sr: false}; view.result = {kind: 'none'};
    const port = body?.closest('.sheet-body'); if (port) port.scrollTop = 0;   // 목록을 내려 둔 자리 말고 검색 맨 위부터
    if (toRouteBack()) return true;
    if (toOrigin()) return true;
    picked.from = picked.to = null; useHere(); names.to = ''; if (!hereKnown()) names.from = '';
    view.search = emptySearch(); paint();
    return true;
  }
  const pressedShown = () => !!pointShown() && point!.pressed;   // 길게 누름으로 연 고른 장소(앞 단계 없음 — 빈 「어디로 갈까요?」로 가는 ‹ 는 뜻이 없어 닫기)
  function canGoBack() {
    if (view.stage === 'picked') return !pressedShown();
    if (hasPlans()) return true;   // 펼친 카드 → 접은 목록 → 경로를 찾기 직전 화면
    if (view.stage === 'search') return view.search.fixed ? !!(last || trail || originStation) : !!view.search.query.trim();   // 첫 검색: 검색어가 있으면 비우기로 한 단계
    return !!(last || chosenTicket || routeBack || trail || originStation);
  }
  // 한 단계 뒤로(손잡이 · Esc · 뒤로 단추 · 브라우저 뒤로): 고른 곳 → 장소 검색(검색어 · 결과 · 지도 그대로), 반대쪽 찾기 → 결과 · 고른 곳 · 역 시트, 첫 검색의 검색어 → 빈 첫 화면, 펼친 카드 → 접은 목록 → 찾기 직전 화면(beforeRoute), 경로 기다림 · 실패 → 그 앞. true 면 닫지 않는다
  function back() {
    if (!inSheet) return false;
    if (!mounted) {   // 다른 시트(곧 오는 열차 · 정류장 · 역)가 패널을 가렸다: 그 시트만 닫고 하던 곳(결과 목록 포함)으로
      mountView();
      if (view.picked) setPlaceMarker([view.picked.lng, view.picked.lat]);
      else if (view.stage === 'search') resumeSeek();   // 찾던 중에 역을 골랐다 돌아왔다
      return true;
    }
    view.notice = '';
    if (pressedShown()) return false;
    if (view.stage === 'picked') {
      if (!(pointShown() && point!.fixed)) trail = null;   // 한쪽이 정해진 검색에서 연 「지도에서 고르기」는 그 검색의 앞 단계(trail)를 남긴다
      setPlaceMarker(null); view.stage = 'search'; view.picked = null; paint(); resumeSeek(); return true;
    }
    if (view.stage === 'search') {
      if (!view.search.fixed) {   // 첫 검색(반대쪽 고르기 전): 검색어가 있으면 비워 빈 「어디로 갈까요?」로, 비어 있으면 닫기(2026-12-04 사용자 · 앱과 같다)
        if (!view.search.query.trim()) return false;
        typed(''); return true;
      }
      if (last) { stopSeeking(); showResults(); return true; }
      return toOrigin();
    }
    if (hasPlans()) {
      if (last?.opened) { foldCards(); return true; }
      return beforeRoute();
    }
    if (chosenTicket) return beforeRoute();   // 승차권으로 찾는 중 · 실패: 고르던 빈 검색으로
    goSeq++;   // 기다리던 답은 버린다
    whenOpen(false);
    if (last) { showResults(); return true; }
    if (toRouteBack()) return true;
    return toOrigin();
  }

  // 브라우저 뒤로(웹만 — 앱 지도는 웹 시트를 쓰지 않는다): 패널이 열린 동안 기록 한 칸을 얹어 두고, 뒤로를 누르면 페이지를 떠나지 않고 한 단계 뒤로 · 더 없으면 닫는다.
  // 주소는 그대로다. 손으로 닫으면 얹은 칸을 스스로 걷는다(그 popstate 는 건너뛴다)
  const pageHistory = appMapMode() ? null : globalThis.history ?? null;
  let armed = false, walking = false;   // walking: 칸을 걷는 뒤로가 아직 끝나지 않았다
  function armHistory() { if (!pageHistory || armed) return; armed = true; if (!walking) pageHistory.pushState(pageHistory.state, ''); }
  function disarmHistory() { if (!pageHistory || !armed) return; armed = false; if (walking) return; walking = true; pageHistory.back(); }
  if (pageHistory) globalThis.addEventListener('popstate', () => {
    if (walking) { walking = false; if (armed) pageHistory.pushState(pageHistory.state, ''); return; }   // 걷는 사이 다시 열었으면 다 걷은 뒤 칸을 한 번만 얹는다
    if (!armed) return;
    armed = false;
    if (back() && inSheet) armHistory(); else if (inSheet) closeSheet?.();
  });

  // 시트가 닫혔다: 타고 가는 중이 아니면 길찾기 끝(손잡이 · Esc · 브라우저 뒤로 — 2026-12-04 사용자 · 아래 막대 없음). true 면 경로가 지도에 남는다
  function sheetClosed() {
    const was = inSheet; inSheet = false;
    disarmHistory();
    setPlaceMarker(null);
    if (!last || !was) return false;
    if (riding) return true;
    endJourney();
    return false;
  }

  // 「이 길로 출발」(펼친 카드): 그 경로를 지도에 둔 채 시트를 닫고 타고 가기 카드로
  function rideGo(index:number) {
    const search = last, plan = search?.d.plans[index];
    if (!search || !plan || !rideStart) return;
    if (search.sel !== index) pick(index);
    riding = true;
    if (inSheet) closeSheet?.();
    rideStart(plan, search.to, search.from);
  }
  // 타고 가기를 끝냈다: 도착 뒤든 타는 도중이든 길찾기도 끝낸다(지도 경로 · 지난 검색 — 2026-12-04 사용자 「타고가기 끝내도 저 화면이 뜨는데 왜 필요할까」 · 앱과 같다)
  function rideEnded() {
    riding = false;
    endJourney();
  }
  // 「다른 길 찾기」: 지금 내 위치에서 같은 목적지로, 지금 출발로 다시 찾는다
  function fromHere() {
    riding = false;
    const search = last, to = search?.picked.to;
    last = null; clearRoute?.(); when = {k: 'now'};
    open();
    if (!search || !to) return;
    fillEnd('to', {...to, name: search.to}); useHere(); go();
  }

  // 타고 가기 중 걷는 길에서 벗어남(ui/ride_along): 시트를 열지 않고 지금 위치에서 그 걷는 구간(legs[index])의 끝까지 걷기만 다시 찾아 그 구간만 바꿔 끼운다
  // (고른 지하철 · 버스 · 정류장은 그대로 — 2026-11-06 사용자). riding: 타고 가는 경로(지난 검색의 경로 하나와 같은 legs). 못 찾으면 null(지금 길 그대로)
  // use(): 바꾼 경로를 지난 검색에 — 지도 경로 · 다시 연 시트가 새 걷기(그 사이 다른 길이 지도를 차지했으면 하지 않는다)
  async function reroute(spot:readonly [number, number], riding:{ legs:readonly unknown[] }, index:number):Promise<{ plan:Plan; use():void } | null> {
    const search = last, to = search?.picked.to, at = search ? search.d.plans.findIndex(plan => plan.legs === riding.legs) : -1, plan = search?.d.plans[at];
    if (at < 0) return rerouteShown(spot, riding, index);
    const end = plan ? walkEnd(plan.legs, index) : null;
    if (!search || !to || !plan || !end) return null;
    try {
      const response = await fetch(serverUrl(`./api/route?${walkQuery(spot, end, to)}`), withLang());
      const fresh = freshWalk(await response.json());
      if (!fresh || last !== search) return null;
      const next = spliceWalk(plan, index, fresh, end, new Date());
      return {plan: next, use() {
        if (last !== search) return;
        last = {...search, d: {...search.d, plans: search.d.plans.map((each, which) => which === at ? next : each)}};
        if (at === search.sel) try { showRoute?.(next, false, false); } catch (error) { console.warn('지도에 경로를 그리지 못했어요', error); }
        if (inSheet && mounted && hasPlans()) showResults();   // 결과 시트를 열어 둔 채 걷던 중이면 그 목록도 새 걷기로
      }};
    } catch { return null; }
  }
  // 지난 검색 없이 지도에 그린 경로로 타고 감(앱은 앱 시트에서 찾은 길을 showRoute 로 넘겨 웹에 지난 검색이 없다 · 이어 가기도 검색이 안 맞으면 그 경로만 — 2026-12-21 사용자
  // 「안내한길로 안가면 걷는길 다시 바꿔줘야하는데 안바뀌네」): 그 경로 자체로 다시 찾는다. 목적지까지 걷기의 끝 = 그 걷기 길의 끝(목적지 좌표를 모른다).
  // use(): 지도가 아직 그 경로일 때만 바꾼 경로를 그린다(그 사이 다른 길 · 비움이면 하지 않는다)
  async function rerouteShown(spot:readonly [number, number], riding:{ legs:readonly unknown[] }, index:number):Promise<{ plan:Plan; use():void } | null> {
    const plan = shownPlan?.();
    if (!plan || plan.legs !== riding.legs) return null;
    const leg = plan.legs[index], end = walkEnd(plan.legs, index), tail = leg?.type === 'walk' ? leg.path?.at(-1) : undefined;
    if (!end || !tail) return null;
    try {
      const response = await fetch(serverUrl(`./api/route?${walkQuery(spot, end, {lng: tail[0], lat: tail[1]})}`), withLang());
      const fresh = freshWalk(await response.json());
      if (!fresh || shownPlan?.() !== plan) return null;
      const next = spliceWalk(plan, index, fresh, end, new Date());
      return {plan: next, use() {
        if (shownPlan?.() !== plan) return;
        try { showRoute?.(next, false, false); } catch (error) { console.warn('지도에 경로를 그리지 못했어요', error); }
      }};
    } catch { return null; }
  }

  // another sheet (station, train) took the place of ours
  function sheetReplaced() { if (inSheet) { inSheet = false; if (last) sheetClosed(); } }

  // 다른 길(승차권 경로 지도에서 보기 — user/account)이 지도를 차지했다: 고른 경로를 놓는다(지도는 그쪽이 다시 그린다)
  function drop() { last = null; }

  // 로그아웃 · 탈퇴(user/account): 길찾기를 처음 상태로 — 지난 검색 · 지도 경로 · 고른 곳 · 적던 검색어를 비우고 열린 길찾기 시트는 닫는다
  // (2026-12-03 사용자 「전부 초기화」). 타고 가기는 본체가 따로 끝낸다
  function reset() {
    riding = false; goSeq++; stopSeeking();
    endJourney();
    picked.from = picked.to = null; names.from = HERE_NAME; names.to = ''; when = {k: 'now'};
    routeBack = originStation = null; chosenTicket = null; quietHere = null; picks = null; history?.clear();   // 전에 고른 장소도 개인 자료라 같이 지운다
    if (inSheet) closeSheet?.();
  }

  // 타고 가기 이어 가기(lib/ride_resume): 타는 동안 지난 검색을 적어 두고(when 의 Date 는 글자로), 지도가 다시 뜨면 되살린다 —
  // 길 다시 찾기(reroute) · 「다른 길 찾기」가 그 검색으로 이어진다. 되살린 경로는 지도에 맞추지 않고 그린다(따라가기 카메라 그대로)
  function rideSnapshot():unknown { return riding && last ? last : null; }
  // 타고 가는 길의 출발 이름 — 위치 공유에 싣는다. 카카오 키워드 장소(kind place)로 고른 출발만(내 위치 · 주소 · 역 · 지도 찍기 · 저장 장소는 null — 2026-12-04 사용자)
  const rideFrom = ():string | null => riding && last ? sharedFromName(last.from, last.picked.from) : null;
  function rideResume(saved:unknown):Plan | null {
    if (typeof saved !== 'object' || saved === null) return null;
    const search = saved as Partial<LastSearch> & { when?:{ k?:unknown; d?:unknown } };
    const plans = search.d?.plans, sel = search.sel;
    if (!Array.isArray(plans) || typeof sel !== 'number' || !Number.isInteger(sel) || !plans[sel] || typeof search.to !== 'string' || typeof search.from !== 'string' || typeof search.picked !== 'object' || search.picked === null) return null;
    const at = search.when?.k === 'at' ? new Date(String(search.when.d)) : null;
    last = {...(search as LastSearch), when: at && !Number.isNaN(+at) ? {k: 'at', d: at} : {k: 'now'}};
    riding = true;
    if (last.picked.from) noteSpot(last.from, last.picked.from);
    if (last.picked.to) noteSpot(last.to, last.picked.to);
    const plan = plans[sel]!;
    try { showRoute?.(plan, false, false); } catch (error) { console.warn('지도에 경로를 그리지 못했어요', error); }
    return plan;
  }

  button.addEventListener('click', start);
  findButton?.addEventListener('click', startFind);
  return {open, openWith, pickPoint, pointShown, holdPoint, movePoint, back, sheetClosed, sheetReplaced, drop, reset, ticketReturn, rideEnded, fromHere, reroute, rideSnapshot, rideFrom, rideResume, savedTickets, forgetHere, placeMember, placesChanged};
}
