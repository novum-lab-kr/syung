// 길찾기 시트(아래 시트 몸통): 장소 검색 → 고른 곳의 작은 시트 → 경로 결과(출발 · 도착 요약, 출발 시각 고르기, 상태 글자, 종류 탭 · 경로 카드 · 단계 · 찾는 중 · 못 찾음).
// 화면 조각(Preact)이라 그리기만 한다 — 상태 · 셈 · 찾기 요청 · 지도 표시는 lib/journey-ui.mts(JourneyView · JourneyActions), 시트 껍데기는 ui/sheet.mts.
// 표시(DOM 모양 · class · id · 문구 · aria)는 옛 HTML 글자와 같다: 스타일(syung.css)과 시트의 '.journey 가 있나' 검사가 그대로 맞는다.
// 부품은 모두 components/(스토리북에 같은 모양) — 이 파일은 그릴 거리를 부품에 나눠 주고 차례대로 놓기만 한다
import { tr } from '../i18n/index.mts';
import { render } from 'preact';
import type { ArrivalNearView, JourneyActions, JourneyResultView, JourneyView } from '../lib/journey-ui.mts';
import { JourneyStep, PlaceEndsCard, PlaceHereRow, PlaceMapRow, PlacePickedSheet, PlaceSearch, PlaceSearchField } from '../components/place_search.tsx';
import { JourneySummary } from '../components/journey_summary.tsx';
import { JourneyWhen } from '../components/journey_when.tsx';
import { RouteCard, RouteFailed, RouteLoading, RouteNote } from '../components/route_card.tsx';
import { SavedRouteGone, SearchCombo } from '../components/ticket_picks.tsx';
import { Segmented } from '../components/segmented.tsx';
import { Course } from '../components/station_sheet.tsx';

// 고른 경로의 도착역 근처 오늘 행사(역 시트 「오늘 뭐 하지?」 칸 그대로 · 이름판 아래 「○○역 근처」)
const nearWhere = (station:string) => station ? tr('{station} 근처', {station: station.endsWith('역') ? station : `${station}역`}) : '';
const Near = ({ near }:{ near:ArrivalNearView }) => <div class="station-sheet jnear"><Course course={near.course} where={nearWhere(near.station)} /></div>;

function Result({ result, near, actions }:{ result:JourneyResultView; near:ArrivalNearView | null; actions:JourneyActions }) {
  if (result.kind === 'none') return null;
  if (result.kind === 'loading') return <RouteLoading />;
  if (result.kind === 'failed') return <RouteFailed message={result.message} onRetry={actions.retry} />;
  return <>
    {result.tabs && <Segmented label={tr('경로 종류')} class="jkinds" attr="k" items={result.tabs.map(tab => ({ id: tab.kind, name: tab.name, count: tab.count, pressed: tab.pressed }))} onPick={kind => actions.tab(kind)} />}
    <div class="jplans">{result.cards.map((card, index) => <RouteCard plan={card.plan} index={index} on={card.on} hidden={card.hidden} note={card.note} onPick={pick => actions.card(pick)} onTicket={pick => actions.ticket(pick)} onGo={pick => actions.go(pick)} />)}</div>
    {near && <Near near={near} />}
    <RouteNote />
  </>;
}

// 목록 맨 위 줄: 「내 위치」 · 그 아래 「지도에서 고르기」(검색어가 비었을 때만 — 앱과 같다)
const rows = (here:boolean, onMap:boolean, actions:JourneyActions) => here || onMap ? <>{here && <PlaceHereRow onPick={actions.here} />}{onMap && <PlaceMapRow onPick={actions.mapPick} />}</> : null;

function Search({ view, actions }:{ view:JourneyView; actions:JourneyActions }) {
  const { title, query, hits, pending, failed, fixed, find = false, here, tickets = [], history = [] } = view.search;
  return <PlaceSearch title={title} query={query} hits={hits} pending={pending} failed={failed} notice={view.notice ?? ''} onPick={actions.place} onRetry={actions.retrySeek}
    here={rows(here, !!view.mapPick && !query.trim(), actions)}>
    {fixed ? <PlaceEndsCard fixedName={fixed.name} fixed={fixed.which} value={query} onInput={actions.typed} onClear={actions.clear} onEnter={actions.enter} />
      : find ? <PlaceSearchField value={query} onInput={actions.typed} onClear={actions.clear} onEnter={actions.enter} />
      : <SearchCombo tickets={tickets} history={history} value={query} onInput={actions.typed} onClear={actions.clear} onEnter={actions.enter} onTicket={actions.savedTicket} onPlace={actions.place} />}
  </PlaceSearch>;
}

export function JourneySheet({ view, actions }:{ view:JourneyView; actions:JourneyActions }) {
  const step = <JourneyStep canBack={!!view.canBack} onPress={actions.leave} />;
  if (view.stage === 'search') return <div class="journey">{step}<Search view={view} actions={actions} /></div>;
  if (view.stage === 'picked' && view.picked) return <div class="journey">{step}<PlacePickedSheet hit={view.picked} notice={view.notice ?? ''} crowd={view.pickedCrowd ?? null} only={view.pickedOnly ?? null} onEnd={actions.end} onArrivals={actions.arrivals} /></div>;
  return <div class="journey done">{step}
    <div class="jtop">
      <JourneySummary summary={view.summary} onEnd={actions.changeEnd} onSwap={actions.swap} />
      <JourneyWhen text={view.whenText} isSet={view.whenAt} open={view.whenOpen} onRow={actions.whenRow} onNow={actions.whenNow} onGo={actions.whenGo} />
    </div>
    <div class={view.status.sr ? 'jf-status sr' : 'jf-status'} id="jStatus" role="status" aria-live="polite">{view.status.text}</div>
    {view.savedGone && <SavedRouteGone />}
    <div id="jResult"><Result result={view.result} near={view.near ?? null} actions={actions} /></div>
  </div>;
}

// 시트 몸통에 그리기 · 다시 그리기(같은 몸통이면 Preact 가 바뀐 곳만 고친다) · 치우기
export const drawJourney = (body:HTMLElement, view:JourneyView, actions:JourneyActions):void => render(<JourneySheet view={view} actions={actions} />, body);
export const clearJourney = (body:HTMLElement):void => render(null, body);
