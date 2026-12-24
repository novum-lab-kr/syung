// 오늘 문화행사 시트의 속(아래 시트 · 상단 줄 「문화 · 명소」 칸을 켜면 뜬다): 손잡이 → 제목 → 종류 줄(동그라미 그림 여섯) → 목록. 제목 · 종류 줄은 제자리고 목록만 스크롤한다(2026-12-17 사용자 결정).
// 제목 아래 탭 둘(행사 · 명소 — 2026-12-23 사용자 결정 · 켤 때마다 행사부터). 명소 탭도 같은 모양의 종류 줄(전체 + 핀 색 다섯 묶음 — 2026-12-23 사용자 결정 시안 A)과 즐길 곳 목록(글자 · 색은 map/fun_places.mts funPlaceRowView) · 누르면 그곳으로 옮기고 즐길 곳 창
// 목록은 내 위치(없으면 지도 가운데)에서 가까운 차례. 줄을 누르면 목록은 그대로 두고 그 위에 자세히 보기 모달(event_modal.tsx — 「가는 길」 · 행사 페이지는 거기서) — 목록 줄에는 단추가 없다(2026-11-29 사용자 결정).
// 줄 모양은 역 시트 「오늘 뭐 하지?」 카드 그대로(course-place · 썸네일 · 이름 · 분류 · 거리 · 행사 줄) — 썸네일만 그림이 없을 때 새싹 얼굴.
// 글자 만들기 · 정렬은 map/events.mts(eventRows · eventRowView), 높이 · 손잡이는 ui/event_sheet.mts — 이 파일은 그리기만. 글자 · 주소는 텍스트 · 속성으로만(innerHTML 안 씀)
import { lang, tr } from '../i18n/index.mts';
import { render } from 'preact';
import type { CoursePlaceView } from '../lib/course.mts';
import { EVENT_KINDS, EVENT_LOOK, eventKindColor, eventKindLabel, eventLookId } from '../map/events.mts';
import type { EventIconPart, EventKind } from '../map/events.mts';
import { FUN_PLACE_LOOK, SIGHT_GROUPS } from '../map/fun_places.mts';
import type { SightGroup } from '../map/fun_places.mts';
import type { Lang } from '../i18n/index.mts';
import { Segmented } from './segmented.tsx';

// filtered: 종류 줄에서 전체가 아닌 칸을 골랐나(목록이 비었을 때 문구만 바뀐다)
export type EventListState = { kind:'loading' } | { kind:'failed' } | { kind:'rows'; rows:{ i:number; place:CoursePlaceView; color?:string }[]; filtered:boolean };   // color: 분류 딱지 색(명소 줄 — 종류 이름도 이미 화면 언어) · 없으면 행사 분류 색
export type ListTab = 'events' | 'sights';
export interface EventListProps { tab:ListTab; onTab:(tab:ListTab)=>void; state:EventListState; kind:EventKind; onKind:(kind:EventKind)=>void; group:SightGroup; onGroup:(group:SightGroup)=>void; onPick:(i:number)=>void }

// 종류 그림(24칸 · 색은 currentColor): map/events.mts EVENT_LOOK · 전체 = 달력
const CALENDAR:EventIconPart[] = [{ d: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4' }];
export const EventPicture = ({ kind }:{ kind:EventKind }) =>
  <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {(kind === 'all' ? CALENDAR : EVENT_LOOK[eventLookId(kind)].icon).map(part => <path d={part.d} fill={part.fill ? 'currentColor' : 'none'} />)}</svg>;

// 이 줄에서만 쓰는 짧은 영어(2026-12-17 사용자 결정 — Exhibition · Experience · Performance 가 좁은 화면에서 겹쳤다). 다른 언어는 원래 이름 그대로
const SHORT_EN:Record<EventKind, string> = { all: 'All', exhibit: 'Exhibits', program: 'Activity', stage: 'Shows', film: 'Film', festival: 'Festival' };
// 종류 줄: 동그라미 그림 여섯을 폭에 고르게 — 고르면 종류 색 바탕 + 흰 그림 + 노란 고리
const KindRow = ({ kind, onKind }:{ kind:EventKind; onKind:(kind:EventKind)=>void }) =>
  <div class="event-tabs" role="group" aria-label={tr('행사 분류')}>{EVENT_KINDS.map(({ id, name }) =>
    <button type="button" data-kind={id} aria-pressed={id === kind} aria-label={name} style={id === 'all' ? undefined : `--k:${EVENT_LOOK[eventLookId(id)].color}`} onClick={() => onKind(id)}><i><EventPicture kind={id} /></i><span>{lang() === 'en' ? SHORT_EN[id] : name}</span></button>)}</div>;

// 명소 묶음 이름: 사전의 「랜드마크」 · 「공원」 …은 장소 하나의 종류 이름(Landmark · Park)이고 「전시」는 행사 분류라 이 줄에서만 따로 둔다
const GROUP_NAMES:Record<SightGroup, Record<Lang, string>> = {
  all: { ko: '전체', en: 'All', ja: 'すべて', 'zh-Hans': '全部', 'zh-Hant': '全部' },
  landmark: { ko: '랜드마크', en: 'Landmarks', ja: '定番', 'zh-Hans': '地标', 'zh-Hant': '地標' },
  park: { ko: '공원', en: 'Parks', ja: '公園', 'zh-Hans': '公园', 'zh-Hant': '公園' },
  history: { ko: '역사', en: 'History', ja: '歴史', 'zh-Hans': '历史', 'zh-Hant': '歷史' },
  art: { ko: '전시', en: 'Museums', ja: '展示', 'zh-Hans': '展馆', 'zh-Hant': '展館' },
  market: { ko: '시장', en: 'Markets', ja: '市場', 'zh-Hans': '市场', 'zh-Hant': '市場' },
};
const GroupRow = ({ group, onGroup }:Pick<EventListProps, 'group' | 'onGroup'>) =>
  <div class="event-tabs sight-tabs" role="group" aria-label={tr('명소 종류')}>{SIGHT_GROUPS.map(({ id, look }) =>
    <button type="button" data-group={id} aria-pressed={id === group} style={id === 'all' ? undefined : `--k:${FUN_PLACE_LOOK[look].color}`} onClick={() => onGroup(id)}><i>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{FUN_PLACE_LOOK[look].icon.map(part => <path d={part.d} fill={part.fill ? 'currentColor' : 'none'} />)}</svg></i><span>{GROUP_NAMES[id][lang()]}</span></button>)}</div>;

// 탭 이름: 사전의 「행사」 · 「명소」는 장소 하나의 종류 이름(Event · Sight)이라 이 줄에서만 따로 둔다(2026-12-23 사용자 결정 — en · ja)
const TAB_NAMES:Record<ListTab, Record<Lang, string>> = {
  events: { ko: '행사', en: 'Events', ja: '行事', 'zh-Hans': '活动', 'zh-Hant': '活動' },
  sights: { ko: '명소', en: 'Sights', ja: '名所', 'zh-Hans': '名胜', 'zh-Hant': '名勝' },
};
const TABS:ListTab[] = ['events', 'sights'];
const TabRow = ({ tab, onTab }:Pick<EventListProps, 'tab' | 'onTab'>) =>
  <Segmented label={tr('문화 · 명소')} class="event-switch" attr="tab" items={TABS.map(id => ({ id, name: TAB_NAMES[id][lang()], pressed: id === tab }))} onPick={onTab} />;

const hideBroken = (event:Event) => { (event.currentTarget as HTMLElement).hidden = true; };

// 행사 줄의 속: 썸네일 · 이름 · 분류 · 거리 · 행사 줄
// 썸네일 동그라미는 늘 있고 바탕이 슝 새싹 얼굴(2026-11-29 사용자 「B」) — 서울시 그림이 늦게 오는 동안 · 못 받거나 없으면 새싹이 보인다(그림은 그 위에 덮인다)
const EventRowInner = ({ place, color }:{ place:CoursePlaceView; color?:string | undefined }) => <>
  <span class="course-thumb event-face">{place.image && <img src={place.image} alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onError={hideBroken} />}</span>
  <span class="course-text">
    <b>{place.name}</b>
    <span class="muted" style={place.kind ? { background: color ?? eventKindColor(place.kind) } : undefined}>{[color ? place.kind : eventKindLabel(place.kind), place.walk].filter(Boolean).join(' · ')}</span>
    {place.event && <span class="course-event">{place.event}</span>}
  </span>
</>;

// 목록 줄 하나: 줄 전체가 단추(누르면 그 행사 모달)
const EventPick = ({ place, color, onPick }:{ place:CoursePlaceView; color?:string | undefined; onPick:()=>void }) =>
  <div class="course-place event-row"><button type="button" class="event-open" onClick={onPick}><EventRowInner place={place} color={color} /></button></div>;

function Body({ tab, state, onPick }:Pick<EventListProps, 'tab' | 'state' | 'onPick'>) {
  const sights = tab === 'sights';
  if (state.kind === 'loading') return <p class="muted empty">{sights ? tr('명소 불러오는 중…') : tr('오늘 행사 불러오는 중…')}</p>;
  if (state.kind === 'failed') return <p class="muted empty">{sights ? tr('명소를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.') : tr('행사를 불러오지 못했어요. 잠시 후 다시 눌러 주세요.')}</p>;
  if (!state.rows.length && sights) return <p class="muted empty">{tr('이 종류의 명소가 없어요.')}</p>;
  if (!state.rows.length) return <p class="muted empty">{state.filtered ? tr('이 분류의 오늘 행사가 없어요.') : tr('오늘 하는 행사가 없어요.')}</p>;
  return <div class="course">{state.rows.map(row => <EventPick key={`${tab}${row.i}`} place={row.place} color={row.color} onPick={() => onPick(row.i)} />)}</div>;
}

// 시트 칸(section.sheet.event-sheet)의 속. event-safe: 머리만 남았을 때 종류 줄 아래 둘 자리(홈바 · 최소 10px) — ui/event_sheet.mts 가 높이를 잰다
export const EventList = ({ tab, onTab, state, kind, onKind, group, onGroup, onPick }:EventListProps) => <>
  <button class="sheet-grab" type="button" aria-label={tr('시트 높이 바꾸기')}></button>
  <div class="event-head station-sheet"><div class="course-h"><span>{tr('문화 · 명소')}</span></div><TabRow tab={tab} onTab={onTab} />{tab === 'events' ? <KindRow key="events" kind={kind} onKind={onKind} /> : <GroupRow key="sights" group={group} onGroup={onGroup} />}</div>
  <div class="event-rows"><div class="event-rows-in train-inspect station-sheet event-list"><Body tab={tab} state={state} onPick={onPick} /></div></div>
  <i class="event-safe" aria-hidden="true"></i>
</>;

export const drawEventList = (panel:HTMLElement, props:EventListProps):void => render(<EventList {...props} />, panel);
