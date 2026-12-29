// 길찾기 시트: web/ui/journey_sheet.tsx(구조 · 문구) + web/lib/journey-ui.mts(상태 · 셈 · 요청) + syung.css(.j*).
// 마지막 검색(JourneyMemory)은 다른 시트(역 · 발권)가 잠깐 자리를 차지하거나 타고 가는 동안에도 경로와 함께 남아야 하니 부모가 들고, 시트는 열릴 때 받아 되돌리고 바뀌면 onMemory 로 알린다. 시트를 닫으면(onClose) 부모가 길찾기를 끝낸다.
import { endLabel, endWords } from '../i18n/placeName';
import { noteSpot } from '../../../web/lib/place-name.mts';
import { loadPlaceNames, usePlaceNames } from '../data/placeBook';
import { LANG_HEADERS, t } from '../i18n/t';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Animated, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { KoName } from '../components/KoName';
import { Sheet } from '../components/Sheet';
import { endName, findStations, mergeHits, sharedFromName, ticketTime, type PlaceHit, type PlaceKind } from '../../../web/lib/place-search.mts';
import { keepPlace, pastPlaces } from '../account/placeHistory';
import { useSession } from '../account/session';
import { createTicketStart, type TicketPicks } from '../account/ticketStart';
import { loadTickets, useTickets, type TicketDraft } from '../account/tickets';
import { loadStations } from '../data/stations';
import type { StationInfo } from '../map/bridge';
import { hasConsent, whenWithdrawn } from '../map/locationConsent';
import { askMyLocation, quietFix } from '../map/useMyLocation';
import { JourneyStep, PlaceMapPickBar, PlacePickedSheet, PlaceSearch } from './PlaceSearchParts';
import { fetchAddressSoon } from '../data/reverse';
import { SERVER_ORIGIN } from '../config';
import { arrivalStation, fetchCourse, searchEvents, type CourseView, type DayEvent } from '../data/events';
import { tokens } from '../theme/tokens';
import { useReducedMotion, useTheme, type Theme } from '../theme/useTheme';
import { ChevronIcon, ClockIcon, DownIcon, SwapIcon, UpIcon } from './icons';
import { CourseSection, nearWhere } from './CourseCard';
import { forgetLive, forgetLiveMemory, missingEnd, ticketGap } from './journeyEnds';
import { pressedOther } from './journeyPress';
import { heldSearch, searchOf, startsRoute } from './shopsCover';
import { DottedRail, FadeIn, RouteCard, RouteLoading, Segmented, type SegmentItem } from './RouteParts';
import { placeAnswerOf, planView, routeAnswerOf, type Place, type Plan } from './routeView';
import type { LineColors } from './types';
import { sheetColors } from './webColors';

export type EndKind = 'from' | 'to';
// kind: 검색 결과의 종류(카카오 키워드 장소 place · 주소 address — 역 · 행사 · 내 위치 · 지도에서 고른 곳은 없음). 위치 공유 출발 이름은 place 로 고른 출발만
// 한쪽만 정해진 검색의 시작값 — 역 시트 · 길게 누름에서 열 때, 건물 가게 목록이 잠깐 가렸다 되돌릴 때
// station: 뒤로 가면 그 역 시트로(웹 originStation) · query: 되돌릴 때만 — 반대쪽에 입력하던 검색어(빈 글자도)
export interface JourneyStart { end: EndKind; place: JourneyEnd & { name: string }; station?: StationInfo; query?: string }
// live: 이 기기에서 받은 내 위치 — 위치 동의를 철회하면 비운다(journeyEnds)
export interface JourneyEnd { lat: number; lng: number; name?: string; kind?: PlaceKind; live?: true }
export type When = { kind: 'now' } | { kind: 'at'; date: Date };
export interface SearchState { which: EndKind; query: string; fixed: { end: EndKind; name: string } | null }
// 경로를 찾기 직전 화면(웹 journey-ui 의 routeBack · trail · originStation 과 같은 차례): 반대쪽 검색 → 고른 곳 시트 → 시작한 역 시트. 접은 목록의 ‹ 가 여기로 간다
// kept: 반대쪽 검색의 고정 끝(좌표 · 글자) — 결과에서 출발 · 도착을 바꿔도 돌아갈 때는 찾기 직전 그대로 되살린다
interface ResultBack { routeBack: SearchState | null; trail: { hit: PlaceHit; search: SearchState } | null; origin: StationInfo | null; kept: { place: JourneyEnd | null; text: string } | null }
// selected: 지도에 그린 경로 · opened: 그 카드를 펼쳤는가(웹 LastSearch.sel · opened — 처음 나온 결과는 지도에만 그리고 카드는 접어 둔다) · back: 찾기 직전 화면(다른 시트에 갔다 와도 남게 기억에 둔다)
export interface JourneyMemory {
  plans: Plan[]; selected: number; opened: boolean; from: string; to: string; when: When; tab: string; picked: Record<EndKind, JourneyEnd | null>; back: ResultBack | null;
  savedGone?: boolean;   // 승차권으로 찾았는데 저장한 경로가 없다
}
type Result = { kind: 'none' } | { kind: 'loading' } | { kind: 'failed'; message: string } | { kind: 'plans' };

const NO_TICKETS: readonly never[] = [];
type Point = { lat: number; lng: number };
async function askRoute(from: Point, to: Point, at?: string) {
  const response = await fetch(`${SERVER_ORIGIN}/api/route?from=${from.lat},${from.lng}&to=${to.lat},${to.lng}${at ? `&at=${encodeURIComponent(at)}` : ''}`, { headers: LANG_HEADERS });
  return routeAnswerOf(await response.json());
}
const quietSpot = async () => { const fix = await quietFix(); return fix ? { lat: fix[1], lng: fix[0] } : null; };

interface Props {
  colors: LineColors;
  center(): { lat: number; lng: number };
  myLocation: readonly [number, number] | null;   // [경도, 위도]
  initial?: JourneyStart;   // 역 시트에서 왔을 때 그 역이 한쪽 끝 · 가게 목록이 가렸던 검색
  find?: string;   // 지도 아래 검색 막대로 열었을 때의 처음 검색어 — 승차권 · 지난 장소 없이 찾고, 역은 바로 역 시트로 간다
  ticketId?: number;   // 출발 전 알림을 눌러 왔을 때 — 목록이 오면 이 승차권을 고른 것처럼 바로 시작한다
  memory: JourneyMemory | null;
  onMemory(memory: JourneyMemory | null): void;
  // 오늘 문화행사(검색 결과에 섞는다): 받아 둔 목록(아직 없으면 null) · 받아 오라고 하기 · 고른 역의 「곧 오는 열차」(역 시트)
  events: readonly DayEvent[] | null;
  needEvents(): void;
  onStation(station: StationInfo, found?: string): void;   // found: 검색 막대에서 고른 역이면 그때 검색어
  onPlace(hit: PlaceHit): void;   // 검색에서 장소 하나를 골라 「고른 장소」 시트로 갈 때 — 지도를 그 자리로(웹 journey-ui placePicked 의 flyTo)
  onMarker(at: PlaceHit | null): void;   // 고른 곳 새싹이를 지도에 찍기 · 지우기(웹 journey-ui setPlaceMarker 와 같은 때)
  // 「지도에서 고르기」: 지도 가운데 핀 켜기 · 끄기(다리 centerPin) · 지금 지도 가운데(askView → view — 못 받으면 null)
  onCenterPin(on: boolean): void;
  askCenter(): Promise<{ lat: number; lng: number } | null>;
  showRoute(plan: Plan): void;
  clearRoute(): void;
  onClose(): void;
  // 펼친 카드의 「이 길로 출발」(지금 지도에 보인 경로로 타고 가기 · to = 도착지 이름) · 「승차권 등록」(발권 화면을 채워 연다)
  onRide(to: string, from: string, sharedFrom: string | null): void;   // from: 시트에 보인 출발 이름 · sharedFrom: 위치 공유에 싣는 출발 이름(web/lib/place-search sharedFromName — 키워드 장소로 고른 출발만 · 아니면 null)
  onTicket(draft: TicketDraft): void;
  // 안드로이드 뒤로 키가 모서리 ‹ · ✕ 와 같은 한 단계를 밟게 시트가 그 함수를 걸어 둔다(닫히면 null)
  backKeyRef: { current: (() => void) | null };
  // 지도 길게 누름을 시트가 먼저 받는다(한쪽이 정해진 검색이면 true — 부모는 시트를 바꾸지 않는다 · journeyPress). 닫히면 null
  pressRef: { current: ((at: { lat: number; lng: number }) => boolean) | null };
  halfRef: { current: JourneyStart | null };   // 경로를 찾기 전 한쪽만 정해진 검색(아니면 null) — 부모가 시트를 잠깐 치웠다 그대로 다시 열 때 쓴다
}

const HERE = t('location.mine');   // 출발 칸의 「내 위치」 — 이 시트 안 표지(웹 rideBegin from 은 개발자 기록에만 쓴다)
const KINDS = [['all', t('journey.kindAll')], ['subway', t('journey.kindSubway')], ['bus', t('journey.kindBus')], ['mixed', t('journey.kindMixed')]] as const;
const pad = (value: number) => String(value).padStart(2, '0');
const localText = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
const clockText = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const isTomorrow = (date: Date) => date.toDateString() !== new Date().toDateString();
function soonest(): Date { const date = new Date(); date.setSeconds(0, 0); date.setMinutes(date.getMinutes() + 1); return date; }
function nextTen(): Date { const date = soonest(); date.setMinutes(Math.ceil(date.getMinutes() / 10) * 10); return date; }
function latest(): Date { const date = new Date(); date.setDate(date.getDate() + 1); date.setHours(23, 50, 0, 0); return date; }
const clamp = (date: Date) => new Date(Math.min(+latest(), Math.max(+soonest(), +date)));
// 시트 낮은 높이(웹 syung.css .sheet:has(.ps) · .journey.done 과 같게): 경로 결과 50% · 장소 검색 45% · 고른 곳 작은 시트는 내용 높이(최대 72%).
// 늘린 높이는 어디서나 내용 다 보이는 높이(최대 80%) — 내용이 낮은 높이에 다 들어가면 늘리지 않는다
type Stage = 'search' | 'picked' | 'map';
function stepsOf(showSummary: boolean, stage: Stage): { low: number } | null {
  if (showSummary) return { low: 0.5 };
  if (stage === 'search') return { low: 0.45 };
  return null;
}
const whenLabel = (when: When) => (when.kind === 'at' ? t('journey.departAt', { day: isTomorrow(when.date) ? t('journey.tomorrow') : t('journey.today'), clock: clockText(when.date) }) : t('journey.departNow'));
// 시는 한 시간씩, 분은 그 시간 안에서 한 분씩(59 → 00 은 시를 안 넘긴다)
function stepped(date: Date, unit: 'h' | 'm', amount: number): Date {
  const moved = new Date(date);
  if (unit === 'h') moved.setTime(+moved + amount * 3600e3);
  else moved.setMinutes((moved.getMinutes() + amount + 60) % 60);
  return clamp(moved);
}
function holdDelay(held: number): number {
  if (held > 2200) return 35;
  return held > 1200 ? 60 : 110;
}

// 시각 단추 하나: 누르면 한 칸, 누르고 있으면 0.4초 뒤부터 되풀이(오래 누를수록 빨라짐). onStep 은 움직였으면 true
function StepButton({ label, off, up, onStep }: { label: string; off: boolean; up: boolean; onStep(): boolean }) {
  const theme = useTheme();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = null; }, []);
  useEffect(() => stop, [stop]);
  const start = () => {
    onStep();
    const started = Date.now();
    const tick = () => {
      if (!onStep()) { stop(); return; }
      timer.current = setTimeout(tick, holdDelay(Date.now() - started));
    };
    timer.current = setTimeout(tick, 400);
  };
  const Icon = up ? UpIcon : DownIcon;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPressIn={start} onPressOut={stop}
      accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => { onStep(); }}
      style={({ pressed }) => [styles.step, { backgroundColor: theme.color.paper }, off ? styles.stepOff : null, pressed ? styles.stepPressed : null]}>
      <Icon color={theme.color.ink} size={20} />
    </Pressable>
  );
}

function RowChevron({ open, color }: { open: boolean; color: string }) {
  const reduced = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(open ? 1 : 0));
  useEffect(() => {
    Animated.timing(turn, { toValue: open ? 1 : 0, duration: reduced ? 0 : tokens.duration[200], useNativeDriver: true }).start();
  }, [open, reduced, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  return <Animated.View style={{ transform: [{ rotate }] }}><ChevronIcon color={color} size={16} /></Animated.View>;
}

function EndDot({ theme, which, focused, small }: { theme: Theme; which: EndKind; focused?: boolean; small?: boolean }) {
  const dark = theme.name === 'dark';
  const from = which === 'from';
  const ring = from && dark ? sheetColors.dotFromDark : theme.color.syungInk;
  return <View style={[styles.dot, small ? styles.dotSmall : null, focused ? styles.dotFocused : null, { backgroundColor: from ? theme.color.syung : theme.color.syungInk, boxShadow: `0 0 0 2px ${from ? ring : theme.color.syung}` }]} />;
}

export function JourneySheet({ colors, center, myLocation, initial, find, ticketId, memory, onMemory, events, needEvents, onStation, onPlace, onMarker, onCenterPin, askCenter, showRoute, clearRoute, onClose, onRide, onTicket, backKeyRef, pressRef, halfRef }: Props) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const here = myLocation !== null;
  const placeNames = usePlaceNames();   // 행사 · 명소의 번역된 이름(외국어 화면)
  useEffect(() => { void loadPlaceNames(); }, []);
  const [last, setLast] = useState<JourneyMemory | null>(initial ? null : memory);
  const [texts, setTexts] = useState<Record<EndKind, string>>(() => {
    if (!initial && memory) return { from: memory.from, to: memory.to };
    const start = here ? HERE : '';
    if (initial) noteSpot(initial.place.name, initial.place);
    if (initial?.end === 'from') return { from: initial.place.name, to: '' };
    if (initial?.end === 'to') return { from: start, to: initial.place.name };
    return { from: start, to: '' };
  });
  const picked = useRef<Record<EndKind, JourneyEnd | null>>(!initial && memory ? { ...memory.picked } : { from: initial?.end === 'from' ? initial.place : null, to: initial?.end === 'to' ? initial.place : null });
  const [when, setWhen] = useState<When>(!initial && memory ? memory.when : { kind: 'now' });
  const [whenOpen, setWhenOpen] = useState(false);
  const [draft, setDraft] = useState<Date | null>(null);
  const draftRef = useRef<Date | null>(null);
  const [status, setStatus] = useState({ text: '', sr: false });
  const [result, setResult] = useState<Result>(!initial && memory ? { kind: 'plans' } : { kind: 'none' });
  const [done, setDone] = useState(Boolean(!initial && memory));
  // 웹 journey-ui 의 단계: search(장소 검색 · 한쪽이 정해졌으면 fixed) → picked(고른 곳 작은 시트) → 경로 결과(done)
  // map: 검색에서 「지도에서 고르기」 — 검색 시트를 내리고 지도 가운데 핀으로 고른다(고르면 검색 결과 하나를 고른 것과 같다)
  const [stage, setStage] = useState<Stage>('search');
  const [mapBusy, setMapBusy] = useState(false);
  const mapSeq = useRef(0);
  // 지도에서 고른 곳의 주소(D4): 고른 장소 시트는 「주소 찾는 중…」으로 바로 뜨고, 출발 · 도착 단추는 이 답(최대 3초)을 기다렸다 넣는다
  const addressWait = useRef<Promise<string | null> | null>(null);
  const endPending = useRef(false);
  const [search, setSearch] = useState<SearchState>(() => {
    if (initial) return searchOf(initial);
    return { which: 'to', query: find ?? '', fixed: null };
  });
  const [placeHit, setPlaceHit] = useState<PlaceHit | null>(null);
  // 뒤로 갈 곳(웹 journey-ui 와 같은 이름): trail = 고른 곳 시트에서 「여기서 출발 · 여기로 도착」을 눌렀을 때의 그 곳과 그때 검색,
  // routeBack = 반대쪽을 골라 경로를 찾기 시작했을 때의 그 검색, origin = 역 시트에서 시작했으면 그 역. 경로를 찾으면 셋 다 지우고 결과의 back 으로 넘긴다
  const [trail, setTrail] = useState<{ hit: PlaceHit; search: SearchState } | null>(null);
  const [routeBack, setRouteBack] = useState<SearchState | null>(null);
  const [origin, setOrigin] = useState<StationInfo | null>(initial?.station ?? null);
  // 고른 곳 새싹이: 웹과 같은 때 찍고 지운다(고른 곳 시트에서 찍고 · 그 시트에서 뒤로 · 경로 찾기 · 시트 닫힘에 지운다)
  const [marker, setMarker] = useState<PlaceHit | null>(null);
  useEffect(() => { onMarker(marker); }, [marker, onMarker]);
  useEffect(() => () => { onMarker(null); }, [onMarker]);
  const [notice, setNotice] = useState('');
  const [cardNote, setCardNote] = useState<{ index: number; text: string } | null>(null);
  const [stations, setStations] = useState<StationInfo[]>([]);
  const [found, setFound] = useState<{ query: string; places: Place[]; state: 'pending' | 'failed' | 'ok' }>(() => {
    const query = (initial?.query ?? find ?? '').trim();   // 되돌린 검색어면 처음 한 번 효과가 장소를 묻는다
    return query.length >= 2 ? { query, places: [], state: 'pending' } : { query: '', places: [], state: 'ok' };
  });
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const goSeq = useRef(0);
  // 빈 첫 검색의 펼침 목록: 저장한 승차권(로그인 중일 때만) · 지난 장소
  const session = useSession();
  const signedIn = session.status === 'in';
  const ticketList = useTickets();
  const saved = signedIn && ticketList.status === 'ready' ? ticketList.tickets : NO_TICKETS;
  useEffect(() => { if (signedIn) void loadTickets(); }, [signedIn]);
  const chosen = useRef<{ source: TicketPicks; index: number } | null>(null);   // 지금 찾는 승차권(다시 찾기가 같은 승차권을 다시 찾는다)
  const [byTicket, setByTicket] = useState(false);   // 승차권으로 찾기 시작했다 — 찾는 중 · 실패에서 ‹ 는 빈 첫 검색으로
  const hereSeq = useRef(0);
  const seek = useRef<{ timer: ReturnType<typeof setTimeout> | null; seq: number }>({ timer: null, seq: 0 });

  useEffect(() => { onMemory(last); }, [last, onMemory]);
  useEffect(() => {
    let alive = true;
    loadStations().then((list) => { if (alive) setStations(list); }, () => undefined);
    return () => { alive = false; };
  }, []);
  // 검색 칸이 새로 보이면(처음 · 한 단계 뒤로 · 한쪽 고른 뒤) 바로 입력할 수 있게
  const searching = !done && stage === 'search';
  const fixedKey = search.fixed ? `${search.fixed.end}|${search.fixed.name}` : '';
  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    return () => clearTimeout(timer);
  }, [searching, fixedKey]);
  // 가운데 핀은 「지도에서 고르기」 동안만(뒤로 · 고름 · 닫힘이면 지운다)
  const mapPicking = !done && stage === 'map';
  useEffect(() => {
    if (!mapPicking) return;
    onCenterPin(true);
    return () => onCenterPin(false);
  }, [mapPicking, onCenterPin]);
  // 「내 위치」 줄이 위치를 묻는 동안 출발 · 도착 · 찾는 끝 · 단계 · 때가 바뀌거나 닫히면, 늦게 온 위치는 버린다(새 선택을 덮지 않게)
  useEffect(() => () => { hereSeq.current += 1; }, [texts, when, search.which, fixedKey, stage, done]);
  useEffect(() => {
    if (status.sr && status.text) AccessibilityInfo.announceForAccessibility(status.text);
  }, [status]);
  // 닫히면 늦은 답이 닿지 않게
  useEffect(() => {
    const running = seek.current;
    const searches = goSeq;
    const picks = mapSeq;
    return () => {
      if (running.timer) clearTimeout(running.timer);
      running.seq += 1;
      searches.current += 1;
      picks.current += 1;   // 지도에서 고른 곳의 가운데 · 주소를 기다리던 중이면 닫힌 뒤 길찾기로 넘어가지 않게
    };
  }, []);

  // 장소는 두 글자부터 · 말이 멈춘 0.3초 뒤에 서버에 묻는다(역 · 행사는 앱 안에서 바로 찾는다)
  function typed(text: string) {
    setSearch((now) => ({ ...now, query: text }));
    setNotice('');
    if (seek.current.timer) clearTimeout(seek.current.timer);
    seek.current.seq += 1;
    const query = text.trim();
    if (query.length < 2) { setFound({ query: '', places: [], state: 'ok' }); return; }
    if (!events) needEvents();
    setFound({ query, places: [], state: 'pending' });
    const mine = seek.current.seq;
    seek.current.timer = setTimeout(() => { void ask(query, mine); }, 300);
  }
  async function ask(query: string, mine: number) {
    const middle = center();
    try {
      const response = await fetch(`${SERVER_ORIGIN}/api/place?q=${encodeURIComponent(query)}&near=${middle.lat.toFixed(5)},${middle.lng.toFixed(5)}`, { headers: LANG_HEADERS });
      const answer = placeAnswerOf(await response.json());
      if (mine !== seek.current.seq) return;
      if (!answer.ok) setFound({ query, places: [], state: 'failed' });
      else setFound({ query, places: answer.places, state: 'ok' });
    } catch {
      if (mine === seek.current.seq) setFound({ query, places: [], state: 'failed' });
    }
  }
  const retrySearch = () => { const query = search.query.trim(); if (query.length >= 2) { seek.current.seq += 1; setFound({ query, places: [], state: 'pending' }); void ask(query, seek.current.seq); } };

  const hits = useMemo(() => {
    const query = search.query.trim();
    if (!query) return [];
    const spot = myLocation ? { lat: myLocation[1], lng: myLocation[0] } : null;
    const stationHits = findStations(stations.map((station) => ({ id: station.id, name: station.name, lat: station.lat, lon: station.lon, lines: station.lines.map((name) => ({ name })) })), query, colors);
    const places = found.query === query ? found.places : [];
    return mergeHits(stationHits, places, { query, here: spot, eventHits: searchEvents(events ?? [], query) });
  }, [search.query, stations, colors, found, events, myLocation]);
  const pending = found.state === 'pending' && found.query === search.query.trim();
  const failed = found.state === 'failed' && found.query === search.query.trim();

  // 출발지: 고른 곳, 또는 칸이 HERE 이고 위치를 알 때
  const fromOf = (fromText: string): JourneyEnd | null => {
    if (picked.current.from) return picked.current.from;
    return fromText.trim() === HERE && myLocation ? { lat: myLocation[1], lng: myLocation[0], live: true } : null;
  };

  // 고른 끝의 자리를 이름과 함께 적어 둔다 — 요약 · 경로 · 타고 가기 · 잠금 화면이 같은 이름의 다른 곳과 가른다(웹 journey-ui noteEnds)
  function noteEnds(now: Record<EndKind, string>) {
    for (const end of ['from', 'to'] as const) { const place = picked.current[end]; if (place) noteSpot(now[end], place); }
  }
  // 경로의 끝으로 쓸 이름: 행사는 보이는 번역이 아니라 한국어 원문으로(서버 · 지도 · 저장에 그대로 간다)
  const endNameOf = (hit: PlaceHit) => {
    const event = hit.event && events?.[hit.event.i];
    return event && event.lat === hit.lat && event.lng === hit.lng ? event.original.name : endName(hit);
  };

  function next(now: Record<EndKind, string>, whenNow: When) {
    const missing = missingEnd(fromOf(now.from), picked.current.to);
    if (!missing) { void go(now, whenNow); return; }
    // 빠진 끝이 있으면(내 위치를 모른다) 그 끝을 찾는 검색으로 — 기다리던 답도 거기서 버린다(앞서 찾던 승차권으로 안내가 시작되지 않게)
    const other = missing === 'from' ? 'to' : 'from';
    const held = picked.current[other];
    picked.current[missing] = null;
    setTexts({ ...now, [missing]: '' });
    openSearch(missing, held ? { end: other, name: now[other] } : null);
  }
  // 위치 동의를 철회하면 기기에서 받은 좌표를 비운다(다시 찾기 · 맞바꾸기 · 승차권 등록에 실리지 않게). 고른 곳과 나온 경로는 그대로
  useEffect(() => whenWithdrawn(() => {
    picked.current = forgetLive(picked.current);
    if (halfRef.current?.place.live) halfRef.current = null;
    setLast(forgetLiveMemory);
  }), [halfRef]);
  const allowed = (memo: JourneyMemory) => (hasConsent() ? memo : forgetLiveMemory(memo));   // 찾는 동안 철회했으면 늦게 온 답에서도 비운다

  async function go(now: Record<EndKind, string>, whenNow: When) {
    const from = fromOf(now.from);
    const to = picked.current.to;
    noteEnds(now);
    goSeq.current += 1;
    chosen.current = null;
    const mine = goSeq.current;
    if (!from) { setStatus({ text: t('journey.pickFrom'), sr: false }); return; }
    if (!to) { setStatus({ text: t('journey.pickTo'), sr: false }); return; }
    // stage 'picked' 에 fixed 가 있으면 한쪽이 정해진 검색에서 길게 누른 곳이다(pressPoint) — 그 검색도 찾기 직전 화면
    const searchBack = (stage === 'search' || stage === 'picked') && search.fixed ? search : routeBack;
    if (searchBack !== routeBack) setRouteBack(searchBack);
    // 찾기 직전 화면: 없으면(결과에서 바꾸기 · 시각만 바꿔 다시 찾음) 앞 결과의 것을 잇는다
    const keptEnd = searchBack?.fixed?.end;
    const kept = keptEnd ? { place: picked.current[keptEnd], text: now[keptEnd] } : null;
    const back = searchBack || trail || origin ? { routeBack: searchBack, trail, origin, kept } : last?.back ?? null;
    setMarker(null);
    const tripPicked = { ...picked.current };
    setStatus({ text: t('ticketEdit.searching'), sr: false });
    setResult({ kind: 'loading' });
    setDone(false);
    Keyboard.dismiss();
    const at = whenNow.kind === 'at' ? localText(whenNow.date) : undefined;
    const failed = (message: string) => { setStatus({ text: t('journey.failedWhy', { why: message }), sr: true }); setResult({ kind: 'failed', message }); };
    try {
      const answer = await askRoute(from, to, at);
      if (mine !== goSeq.current) return;
      if (!answer.ok) { failed(answer.error ?? t('journey.tryOtherEnds')); return; }
      const [first] = answer.plans;
      setStatus({ text: '', sr: false });
      setTrail(null);
      setRouteBack(null);
      setOrigin(null);
      setLast(allowed({ plans: answer.plans, selected: 0, opened: false, from: now.from, to: now.to, when: whenNow, tab: 'all', picked: tripPicked, back }));
      setResult({ kind: 'plans' });
      setDone(true);
      if (first) showRoute(first);
    } catch {
      if (mine === goSeq.current) failed(t('journey.unstable'));
    }
  }

  const resetFound = () => { if (seek.current.timer) clearTimeout(seek.current.timer); seek.current.seq += 1; setFound({ query: '', places: [], state: 'ok' }); };

  // 펼침 목록에서 승차권을 고름(웹 journey-ui savedTicket): 지금 위치 · 지금 시각으로 저장한 경로를 다시 찾아, 저장한 출발지 근처면 바로 안내하고 아니면 목록을 보인다
  async function startTicket(source: TicketPicks, index: number) {
    const item = source.list[index];
    if (!item) return;
    resetFound();
    goSeq.current += 1;
    hereSeq.current += 1;
    const mine = goSeq.current;
    chosen.current = { source, index };
    setByTicket(true);
    setWhen({ kind: 'now' });
    setWhenOpen(false);
    setNotice('');
    setMarker(null);
    setTrail(null);
    setRouteBack(null);
    setOrigin(null);
    setLast(null);
    // 출발은 내 위치(모르면 저장한 출발지) — 조용히 받은 위치면 그 좌표를 실어 시각 바꾸기 · 맞바꾸기 · 승차권 등록이 이어 쓴다
    const fill = (fromSaved: boolean, spot: Point | null) => {
      const now = { from: fromSaved ? item.from.name : HERE, to: item.to.name };
      const start = fromSaved ? { ...item.from } : spot && !here && hasConsent() ? { ...spot, name: HERE, live: true as const } : null;
      picked.current = { from: start, to: { ...item.to } };
      setTexts(now);
      noteEnds(now);
      return now;
    };
    fill(false, null);
    setStatus({ text: t('ticketEdit.searching'), sr: false });
    setResult({ kind: 'loading' });
    setDone(false);
    Keyboard.dismiss();
    const failed = (message: string) => { setStatus({ text: t('journey.failedWhy', { why: message }), sr: true }); setResult({ kind: 'failed', message }); };
    try {
      const trip = await source.find(index);
      if (mine !== goSeq.current) return;
      const now = fill(trip.fromSaved, trip.spot);
      if (!trip.answer.ok) { failed(trip.answer.error ?? t('journey.tryOtherEnds')); return; }
      const plans = trip.answer.plans;
      const [first] = plans;
      const found: JourneyMemory = { plans, selected: 0, opened: false, ...now, when: { kind: 'now' }, tab: 'all', picked: { ...picked.current }, back: null, savedGone: trip.missing };
      setStatus(trip.missing ? { text: t('picks.savedGone'), sr: true } : { text: '', sr: false });
      setLast(found);
      setResult({ kind: 'plans' });
      setDone(true);
      if (!first) return;
      showRoute(first);
      if (!trip.start) return;
      onMemory(found);   // 안내가 시작되면 시트가 바로 닫혀 last 를 알리는 효과가 돌지 않는다
      onRide(now.to, now.from, sharedFromName(now.from, found.picked.from));
    } catch {
      if (mine === goSeq.current) failed(t('journey.unstable'));
    }
  }
  function retryRoute() {
    const again = chosen.current;
    if (again) void startTicket(again.source, again.index);
    else next(texts, when);
  }

  // 처음 한 번: 지난 경로를 지도에 다시 보이거나, 역 시트에서 왔고 출발이 내 위치면 바로 찾는다
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (initial) {
      clearRoute();
      if (startsRoute(initial, texts.from === HERE)) void go(texts, when);
      else if (found.state === 'pending') {
        if (!events) needEvents();
        void ask(found.query, seek.current.seq);
      }
      return;
    }
    const again = memory?.plans[memory.selected];
    if (again) showRoute(again);
    // 열릴 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 차례는 시트를 연 때 · 승차권을 받은 때 · 첫 검색으로 돌아온 때의 시각으로 세운다
  const picks = useMemo(() => createTicketStart({ ask: askRoute, here: quietSpot, stations: () => stations }).picks(byTicket ? [] : saved), [byTicket, saved, stations]);
  const ready = stations.length > 0 && !initial && !memory;
  useEffect(() => { if (ready) void picks.prepare(); }, [picks, ready]);   // 맨 앞 승차권의 길은 고르기 전에 미리 찾아 둔다(위치는 이미 허락된 것만)

  // 알림을 눌러 온 승차권: 역 목록 · 승차권 목록이 다 온 뒤 한 번만(로그아웃했거나 지운 승차권이면 빈 첫 검색 그대로)
  const alertStarted = useRef(false);
  const startAlertTicket = useEffectEvent((id: number) => {
    const index = picks.list.findIndex(ticket => ticket.id === id);
    if (alertStarted.current || index < 0) return;
    alertStarted.current = true;
    void startTicket(picks, index);
  });
  useEffect(() => { if (ready && ticketId !== undefined) startAlertTicket(ticketId); }, [picks, ready, ticketId]);

  // 검색 단계로(한쪽이 정해졌으면 fixed): which 는 지금 찾는 끝
  function openSearch(which: EndKind, fixed: SearchState['fixed']) {
    goSeq.current += 1;   // 찾는 중에 출발 · 도착을 바꾸러 왔으면 기다리던 답은 버린다(늦게 안내가 시작되지 않게)
    chosen.current = null;
    resetFound();
    setSearch({ which, query: '', fixed });
    setNotice('');
    setPlaceHit(null);
    setStage('search');
    setDone(false);
    setResult({ kind: 'none' });
    setStatus({ text: '', sr: false });
  }
  // 「여기서 출발」 · 「여기로 도착」: 도착이고 내 위치를 알면 바로 경로, 아니면 다른 쪽을 찾는다
  function chooseEnd(which: EndKind, hit: PlaceHit) {
    const name = endNameOf(hit);
    const other = which === 'from' ? 'to' : 'from';
    if (stage === 'picked' && placeHit) setTrail({ hit, search });   // 받은 hit(주소를 기다렸다 넣은 이름까지) — 보통은 placeHit 그대로
    picked.current = { ...picked.current, [which]: { lat: hit.lat, lng: hit.lng, name, ...(hit.kind ? { kind: hit.kind } : {}) } };
    if (which === 'to' && here) {
      picked.current.from = null;
      const now = { from: HERE, to: name };
      setTexts(now);
      void go(now, when);
      return;
    }
    noteSpot(name, hit);
    picked.current[other] = null;
    setTexts((before) => ({ ...before, [which]: name, [other]: '' }));
    openSearch(other, { end: which, name });
  }
  // 한쪽이 정해진 뒤 반대쪽 목록에서 고름 → 바로 경로
  function pickOther(hit: PlaceHit) {
    const fixed = search.fixed;
    if (!fixed) { setPlaceHit(hit); setStage('picked'); setMarker(hit); onPlace(hit); return; }
    const fixedEnd = picked.current[fixed.end];
    if (fixedEnd && Math.abs(fixedEnd.lat - hit.lat) < 0.0003 && Math.abs(fixedEnd.lng - hit.lng) < 0.0003) { setNotice(t('journey.sameEnds')); return; }
    const name = endNameOf(hit);
    picked.current[search.which] = { lat: hit.lat, lng: hit.lng, name, ...(hit.kind ? { kind: hit.kind } : {}) };
    const now = { ...texts, [search.which]: name };
    setTexts(now);
    next(now, when);
  }
  // 검색 막대에서 역을 고르면 바로 역 시트로(출발 · 도착은 거기서 고른다). 그 밖은 길찾기와 같다
  function pickHit(hit: PlaceHit) {
    keepPlace(hit);
    const station = find !== undefined && !search.fixed && hit.stationId !== undefined ? stations.find((item) => item.id === hit.stationId) : undefined;
    if (station) { onStation(station, search.query); return; }
    pickOther(hit);
  }
  // 「지도에서 고르기」: 검색 시트 → 가운데 핀 시트. 「이 자리로」면 지도 가운데 → 주소(못 받으면 「지도에서 고른 곳」) → 검색 결과 하나를 고른 것처럼(pickOther)
  function openMapPick() {
    Keyboard.dismiss();
    setNotice('');
    setStage('map');
  }
  async function confirmMapPick() {
    mapSeq.current += 1;
    const mine = mapSeq.current;
    setMapBusy(true);
    setNotice('');
    const at = await askCenter();
    if (mine !== mapSeq.current) return;
    if (!at) { setMapBusy(false); setNotice(t('mapPick.noCenter')); return; }
    // kind 'address': 주소는 집일 수 있어 위치 공유 「…에서 출발」 이름에 싣지 않는다(sharedFromName 은 'place' 만 · 길게 눌러 고른 곳과 같게)
    const named = (address: string | null): PlaceHit => ({ name: address ?? t('mapPick.place'), lat: at.lat, lng: at.lng, kind: 'address' });
    const ask = fetchAddressSoon(at.lat, at.lng);
    if (search.fixed) {
      // 한쪽이 정해졌으면 반대쪽을 채워 바로 길찾기(D3) — 칸 이름이 있어야 하니 주소를 기다린다(단추는 잠근 채)
      const address = await ask;
      if (mine !== mapSeq.current) return;
      setMapBusy(false);
      setStage('search');
      pickOther(named(address));
      return;
    }
    // 처음 검색: 고른 장소 시트로 출발 · 도착을 묻는다(D3) — 시트는 바로, 이름은 주소가 오면 바꾼다(D4)
    setMapBusy(false);
    addressWait.current = ask;
    pickOther({ ...named(null), name: t('mapPick.finding') });
    const address = await ask;
    if (mine !== mapSeq.current) return;
    addressWait.current = null;
    setPlaceHit((now) => (now && now.lat === at.lat && now.lng === at.lng ? named(address) : now));
  }
  // 고른 장소 시트의 출발 · 도착: 지도에서 고른 곳이 아직 주소를 기다리면 받은 뒤(못 받으면 「지도에서 고른 곳」) 넣는다 · 기다리는 동안 다시 눌러도 한 번만
  async function endPicked(which: EndKind, hit: PlaceHit) {
    const waiting = addressWait.current;
    if (!waiting) { endChosen(which, hit); return; }
    if (endPending.current) return;
    endPending.current = true;
    const mine = mapSeq.current;
    const address = await waiting;
    // 그사이 다른 곳을 길게 눌렀으면(새 요청) 잠금은 그 요청 몫이다 — 지난 응답은 풀지 않고 버린다
    if (mine !== mapSeq.current) return;
    endPending.current = false;
    endChosen(which, { ...hit, name: address ?? t('mapPick.place') });
  }
  // 고른 장소 시트의 단추: 보통은 출발 · 도착 고르기, 한쪽이 정해진 검색에서 길게 누른 곳이면 검색 단계로 돌아가 반대쪽을 채워 바로 길찾기
  // (목록에서 고른 것과 같다 — 같은 자리면 안내만 · 웹 journey-ui pointEnd)
  function endChosen(which: EndKind, hit: PlaceHit) {
    if (!search.fixed) { chooseEnd(which, hit); return; }
    setStage('search');
    setPlaceHit(null);
    setMarker(null);
    pickOther(hit);
  }
  // 지도 길게 누름(부모 mapLongPress 가 먼저 묻는다): 경로를 찾기 전 · 한쪽이 정해진 검색이면 그 끝은 두고 고른 장소 시트에 반대쪽 단추 하나 — ‹ 는 그 검색으로.
  // 아니면 false(부모가 지난 길찾기를 접고 출발 · 도착 둘 다 묻는 시트를 연다)
  function pressPoint(at: { lat: number; lng: number }): boolean {
    if (!pressedOther(search.fixed?.end ?? null, last !== null || result.kind !== 'none')) return false;
    Keyboard.dismiss();
    mapSeq.current += 1;   // 「지도에서 고르기」 · 앞서 길게 누른 곳의 기다리던 주소는 버린다
    const mine = mapSeq.current;
    setMapBusy(false);
    setNotice('');   // 검색어 · 장소 결과는 남긴다 — ‹ 로 그 검색에 돌아온다(웹 showPoint 와 같다)
    // kind 'address': 주소는 집일 수 있어 위치 공유 출발 이름에 싣지 않는다(MapPointSheet · confirmMapPick 과 같다)
    const named = (address: string | null): PlaceHit => ({ name: address ?? t('mapPick.place'), lat: at.lat, lng: at.lng, kind: 'address' });
    const ask = fetchAddressSoon(at.lat, at.lng);
    addressWait.current = ask;
    endPending.current = false;
    const hit = { ...named(null), name: t('mapPick.finding') };
    setPlaceHit(hit);
    setStage('picked');
    setMarker(hit);
    void ask.then((address) => {
      if (mine !== mapSeq.current) return;
      addressWait.current = null;
      setPlaceHit((now) => (now && now.lat === at.lat && now.lng === at.lng ? named(address) : now));
    });
    return true;
  }
  // 「내 위치」 줄: 위치를 알면 바로, 모르면(동의 안 함 · 거절 · 아직 못 받음) 누를 때마다 다시 묻는다 — 동의 시트 → OS 권한(거절 뒤면 설정 안내) → 받은 자리로 출발.
  // 못 받으면(취소 · 거절 · 시간 초과) 그대로 검색에 남는다
  async function pickHere() {
    if (!here) {
      const mine = hereSeq.current;
      const fix = await askMyLocation();
      if (!fix || mine !== hereSeq.current || !hasConsent()) return;
      picked.current.from = { lat: fix[1], lng: fix[0], name: HERE, live: true };
    } else {
      picked.current.from = null;
    }
    const now = { ...texts, from: HERE };
    setTexts(now);
    next(now, when);
  }
  // 결과에서 출발 · 도착을 다시 고르다 뒤로: 그 결과 그대로(이름 · 고른 곳 · 시각 — 지도의 경로는 그동안 그대로 남아 있다. 웹 journey-ui showResults)
  function backToResults(memo: JourneyMemory) {
    resetFound();
    setSearch({ which: 'to', query: '', fixed: null });
    setNotice('');
    setTexts({ from: memo.from, to: memo.to });
    picked.current = { ...memo.picked };
    setWhen(memo.when);
    setStatus({ text: '', sr: false });
    setResult({ kind: 'plans' });
    setDone(true);
  }
  // 한 단계 뒤로(웹 journey-ui canGoBack · back 과 같은 차례 — 모서리 ‹ · 안드로이드 뒤로 키):
  // 펼친 경로 카드 → 접은 목록 → 찾기 직전 화면(leaveResults) · 찾는 중 · 실패 → 결과 / 찾기 전 검색 / 고른 곳 시트 / 역 시트 · 고른 곳 시트 → 검색(검색어 · 결과 그대로)
  // · 반대쪽 찾기 → 결과 / 고른 곳 시트 / 역 시트 · 첫 검색에 검색어 → 빈 「어디로 갈까요?」. 갈 곳이 없으면(빈 첫 검색 …) 닫기
  const listed = result.kind === 'plans' && last !== null;
  const canBack = backable();
  function backable(): boolean {
    if (listed) return true;   // 펼친 카드 → 접은 목록 → 찾기 직전 화면(없으면 빈 첫 검색)
    if (result.kind !== 'none') return Boolean(last || routeBack || trail || origin || byTicket);
    if (stage === 'picked' || stage === 'map') return true;
    if (search.fixed) return Boolean(last || trail || origin || byTicket);
    return search.query.trim() !== '';
  }
  function leave() {
    if (!canBack) { onClose(); return; }
    setNotice('');
    if (listed) {
      setCardNote(null);
      if (last.opened) setLast({ ...last, opened: false });
      else leaveResults(last);
      return;
    }
    if (result.kind !== 'none') {
      goSeq.current += 1;   // 기다리던 답은 버린다
      setWhenOpen(false);
      if (last) backToResults(last);
      else if (routeBack) { setRouteBack(null); backToSearch(routeBack); }
      else toOrigin();
      return;
    }
    if (stage === 'picked') { mapSeq.current += 1; addressWait.current = null; setStage('search'); setPlaceHit(null); setMarker(null); if (!search.fixed) setTrail(null); return; }   // 한쪽이 정해진 검색에서 길게 누른 곳은 그 검색의 앞 단계(trail)를 남긴다(웹 back 과 같다)
    if (stage === 'map') { mapSeq.current += 1; setMapBusy(false); setStage('search'); return; }   // 기다리던 가운데 · 주소는 버린다
    if (!search.fixed) { typed(''); return; }
    if (last) { backToResults(last); return; }
    toOrigin();
  }
  // 그 앞 곳: 고른 곳 시트(그때 검색 그대로 · 새싹이도 다시) → 없으면 시작한 역 시트
  function toOrigin(back = trail, station = origin) {
    if (back) {
      picked.current = { from: null, to: null };
      setTexts({ from: here ? HERE : '', to: '' });
      setRouteBack(null);
      backToSearch(back.search);
      setPlaceHit(back.hit);
      setStage('picked');
      setMarker(back.hit);
      return;
    }
    if (station) { setOrigin(null); onStation(station); return; }
    if (byTicket) firstSearch();
  }
  // 빈 첫 검색 「어디로 갈까요?」로
  function firstSearch() {
    chosen.current = null;
    setByTicket(false);
    picked.current = { from: null, to: null };
    setTexts({ from: here ? HERE : '', to: '' });
    setRouteBack(null);
    backToSearch({ which: 'to', query: '', fixed: null });
  }
  // 접은 목록에서 뒤로: 결과는 버리고(지도 경로도 지운다) 경로를 찾기 직전 화면으로 — 반대쪽 검색(검색어 · 고른 끝 그대로) → 고른 곳 시트 → 역 시트,
  // 아무것도 없으면 빈 첫 검색. 그 화면에서 다시 뒤로는 검색 단계 규칙 그대로(결과가 없으니 검색어 비우기 → 닫기)
  function leaveResults(memo: JourneyMemory) {
    const back = memo.back;
    goSeq.current += 1;
    setWhenOpen(false);
    setLast(null);
    clearRoute();
    setTrail(back?.trail ?? null);
    setOrigin(back?.origin ?? null);
    const routeSearch = back?.routeBack;
    if (routeSearch?.fixed) {
      // 고정 끝은 결과의 것(바꾸기로 뒤집혔을 수 있다)이 아니라 찾기 직전 스냅샷으로
      const keptEnd = routeSearch.fixed.end;
      picked.current = { from: null, to: null, [keptEnd]: back?.kept?.place ?? null };
      setTexts({ from: '', to: '', [keptEnd]: back?.kept?.text ?? routeSearch.fixed.name });
      setRouteBack(null);
      backToSearch(routeSearch);
      return;
    }
    if (back && (back.trail || back.origin)) { toOrigin(back.trail, back.origin); return; }
    firstSearch();
  }
  // 검색 단계로 되돌리기: 그 검색어로 장소를 다시 묻는다(웹 resumeSeek)
  function backToSearch(state: SearchState) {
    resetFound();
    setSearch(state);
    setStage('search');
    setDone(false);
    setResult({ kind: 'none' });
    setStatus({ text: '', sr: false });
    const query = state.query.trim();
    if (query.length < 2) return;
    seek.current.seq += 1;
    setFound({ query, places: [], state: 'pending' });
    void ask(query, seek.current.seq);
  }
  // 그릴 때마다 지금 단계의 leave 로 바꿔 건다(닫히면 걷는다)
  useEffect(() => { backKeyRef.current = leave; });
  useEffect(() => () => { backKeyRef.current = null; }, [backKeyRef]);
  useEffect(() => { pressRef.current = pressPoint; });
  useEffect(() => () => { pressRef.current = null; }, [pressRef]);
  useEffect(() => {
    halfRef.current = heldSearch(search, search.fixed ? picked.current[search.fixed.end] : null, last !== null || result.kind !== 'none', origin);
  });
  useEffect(() => () => { halfRef.current = null; }, [halfRef]);
  // 경로 결과 요약에서 출발 · 도착을 누름: 그 끝을 다시 찾는다(다른 끝은 그대로)
  function changeEnd(which: EndKind) {
    const other = which === 'from' ? 'to' : 'from';
    const name = texts[other];
    picked.current[which] = null;
    setTexts((before) => ({ ...before, [which]: '' }));
    openSearch(which, { end: other, name });
  }
  function swap() {
    const start = fromOf(texts.from);
    const before = picked.current;
    picked.current = { from: before.to, to: start && !before.from ? { ...start, name: HERE } : before.from };
    const now = { from: texts.to, to: texts.from };
    setTexts(now);
    next(now, when);
  }
  function openWhen(on: boolean) {
    setWhenOpen(on);
    if (!on) return;
    const start = clamp(when.kind === 'at' ? new Date(when.date) : nextTen());
    draftRef.current = start;
    setDraft(start);
  }
  function chooseWhen(chosen: When) {
    setWhen(chosen);
    setWhenOpen(false);
    next(texts, chosen);
  }
  const moveDraft = useCallback((unit: 'h' | 'm', amount: number): boolean => {
    const before = draftRef.current;
    if (!before) return false;
    const after = stepped(before, unit, amount);
    if (+after === +before) return false;
    draftRef.current = after;
    setDraft(after);
    return true;
  }, []);
  function chooseDay(offset: number) {
    const before = draftRef.current;
    if (!before) return;
    const at = new Date(before);
    const today = new Date();
    at.setFullYear(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const after = clamp(at);
    draftRef.current = after;
    setDraft(after);
  }
  const canStep = (unit: 'h' | 'm', amount: number) => (draft ? +stepped(draft, unit, amount) !== +draft : false);

  function pick(index: number) {
    const plan = last?.plans[index];
    if (!last || !plan) return;
    setLast({ ...last, selected: index, opened: true });
    showRoute(plan);
  }
  // 「이 길로 출발」: 그 경로를 지도에 두고 시트를 닫은 뒤 타고 가기(웹 rideGo)
  function rideGo(index: number) {
    const plan = last?.plans[index];
    const to = last?.to.trim();
    if (!last || !plan || !to) return;
    if (last.selected !== index) pick(index);
    onRide(to, last.from, sharedFromName(last.from, last.picked.from));
  }
  // 「승차권 등록」: 출발(고른 곳 · 아니면 지금 내 위치) · 도착 · 가까운 5분 시각으로 발권 화면을 연다(웹 journey-ui ticket)
  function ticket(index: number) {
    const plan = last?.plans[index];
    if (!last || !plan) return;
    if (last.selected !== index) pick(index);
    const hereFix = last.picked.from ? null : fromOf(last.from);
    const start = last.picked.from ?? hereFix;
    const end = last.picked.to;
    if (!start || !end) { setCardNote({ index, text: t(ticketGap(start)) }); return; }   // 웹 journey-ui 와 같은 글(펼친 카드는 길어 단추 바로 위에)
    setCardNote(null);
    const tomorrow = last.when.kind === 'at' && isTomorrow(last.when.date);
    onTicket({
      from: { name: last.from, lat: start.lat, lng: start.lng }, to: { name: last.to, lat: end.lat, lng: end.lng },
      time: ticketTime(plan.leaveBy, new Date(), tomorrow), fromHere: hereFix !== null, plan,
    });
  }
  // 펼친 경로를 또 누르면 접는다(경로는 지도에 그대로 · 2026-12-04 사용자 결정). 접힌 경로를 누르면 지도에 보이고 펼친다
  function cardPressed(index: number) {
    if (!last) return;
    if (last.selected === index && last.opened) { setLast({ ...last, opened: false }); setCardNote(null); return; }
    pick(index);
  }
  function filter(kind: string) {
    if (!last) return;
    const shows = (plan: Plan) => kind === 'all' || plan.kind === kind;
    const chosen = last.plans[last.selected];
    const first = last.plans.findIndex(shows);
    const moved = chosen && !shows(chosen) && first >= 0;
    const moveTo = last.plans[first];
    setLast({ ...last, tab: kind, selected: moved ? first : last.selected, opened: moved ? false : last.opened });   // 숨은 경로 대신 첫 경로를 지도에(카드는 접은 채 · 웹 pick(first, false))
    if (moved && moveTo) showRoute(moveTo);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- placeNames: 번역된 이름 목록이 늦게 오면 끝 이름을 다시 만든다
  const views = useMemo(() => (last ? last.plans.map((plan) => planView(plan, { from: last.from, to: last.to }, colors)) : []), [colors, last, placeNames]);
  const tabs: SegmentItem[] | null = useMemo(() => {
    if (!last) return null;
    const count = (kind: string) => last.plans.filter((plan) => kind === 'all' || plan.kind === kind).length;
    if (KINDS.filter(([kind]) => kind !== 'all' && count(kind)).length < 2) return null;
    return KINDS.filter(([kind]) => kind === 'all' || count(kind)).map(([kind, name]) => ({ id: kind, name, count: count(kind), pressed: last.tab === kind }));
  }, [last]);

  // 고른 경로의 도착역 근처 오늘 행사(웹 lib/journey-ui.mts showNear): 역마다 한 번만 받고 · 늦게 온 답은 지금 고른 역이 아니면 버린다 · 못 받음 · 0곳이면 숨기고 다음에 다시 묻는다
  const arrival = useMemo(() => {
    const plan = last?.plans[last.selected];
    return plan ? arrivalStation(plan) : null;
  }, [last]);
  const arrivalId = arrival?.id ?? 0;
  const arrivalName = arrival?.name ?? '';
  const nearAsked = useRef(new Map<number, Promise<CourseView | null>>());
  const [near, setNear] = useState<{ id: number; station: string; course: CourseView | null } | null>(null);   // 받은 역 id 와 함께(지금 고른 역이 아니면 안 그린다)
  useEffect(() => {
    if (!arrivalId) return undefined;
    let alive = true;
    const asked = nearAsked.current;
    let ask = asked.get(arrivalId);
    if (!ask) {
      ask = fetchCourse(arrivalId);
      asked.set(arrivalId, ask);
      void ask.then((course) => { if (!course) asked.delete(arrivalId); });
    }
    void ask.then((course) => { if (alive) setNear({ id: arrivalId, station: arrivalName, course }); });
    return () => { alive = false; };
  }, [arrivalId, arrivalName]);

  const whenText = whenLabel(when);
  const showSummary = result.kind !== 'none';
  const firstPicks = find === undefined && !showSummary && stage === 'search' && !search.fixed
    ? { tickets: picks.list, places: pastPlaces(), onTicket: (index: number) => void startTicket(picks, index) } : null;
  const sheetSteps = stepsOf(showSummary, stage);
  const setClockColor = theme.name === 'dark' ? theme.color.syung : theme.color.syungDeep;
  const clockColor = when.kind === 'at' ? setClockColor : theme.color.secondary;

  return (
    <Sheet onClose={onClose} tall bleed {...sheetSteps} corner={<JourneyStep canBack={canBack} onPress={leave} />}>
      <View style={styles.journey}>
        {!showSummary && stage === 'search' ? (
          <PlaceSearch title={t('journey.where')} query={search.query} hits={hits} failed={failed} pending={pending} notice={notice}
            here={search.which === 'from' && !search.query.trim()} fixed={search.fixed} inputRef={inputRef}
            picks={firstPicks} onQuery={typed} onPick={pickHit} onHere={() => void pickHere()} onMap={openMapPick} onRetry={retrySearch} />
        ) : null}
        {!showSummary && stage === 'map' ? <PlaceMapPickBar busy={mapBusy} notice={notice} onConfirm={() => void confirmMapPick()} /> : null}
        {!showSummary && stage === 'picked' && placeHit ? (
          <PlacePickedSheet hit={placeHit} notice={notice} only={search.fixed ? pressedOther(search.fixed.end, false) : null} onEnd={(which) => void endPicked(which, placeHit)}
            onArrivals={() => { const station = stations.find((item) => item.id === placeHit.stationId); if (station) onStation(station); }} />
        ) : null}
        {showSummary ? (
          <View style={[styles.summary, { backgroundColor: theme.color.control }]}>
            <View style={styles.summaryTrip}>
            {/* 보이는 이름만 바꾼다(칸 값 texts 는 서버에 보내는 한국어 그대로 — i18n/placeName) */}
              <DottedRail color={theme.color.muted} width={2} opacity={0.7} style={styles.summaryRail} />
              <Pressable accessibilityRole="button" accessibilityLabel={t('journey.changeFrom', { place: endLabel(texts.from) })} onPress={() => changeEnd('from')} style={styles.summaryEnd}>
                <EndDot theme={theme} which="from" small /><Text numberOfLines={1} style={[styles.summaryName, body, { color: theme.color.ink }]}>{endLabel(texts.from)}<KoName ko={endWords(texts.from).ko} size={styles.summaryName.fontSize} /></Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={t('journey.changeTo', { place: endLabel(texts.to) })} onPress={() => changeEnd('to')} style={styles.summaryEnd}>
                <EndDot theme={theme} which="to" small /><Text numberOfLines={1} style={[styles.summaryName, body, { color: theme.color.ink }]}>{endLabel(texts.to)}<KoName ko={endWords(texts.to).ko} size={styles.summaryName.fontSize} /></Text>
              </Pressable>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('journey.swap')} onPress={swap} style={[styles.swapButton, { backgroundColor: theme.color.paper }]}>
              <SwapIcon color={theme.color.ink} size={18} />
            </Pressable>
          </View>
        ) : null}
        {showSummary ? (
          <View>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: whenOpen }} onPress={() => openWhen(!whenOpen)} style={[styles.whenRow, whenOpen ? styles.whenRowOpen : null, { backgroundColor: theme.color.control }]}>
              <ClockIcon color={clockColor} size={17} />
              <Text style={[styles.whenText, body, { color: theme.color.ink }]}>{whenText}</Text>
              <RowChevron open={whenOpen} color={theme.color.secondary} />
            </Pressable>
            {whenOpen ? (
              <FadeIn duration={tokens.duration[200]} style={[styles.panel, { backgroundColor: theme.color.control }]}>
                <View style={[styles.panelHead, { borderTopColor: theme.color.rule }]}>
                  <Text style={[styles.panelTitle, body, { color: theme.color.secondary }]}>{t('tickets.departTime')}</Text>
                  <Pressable accessibilityRole="button" onPress={() => chooseWhen({ kind: 'now' })} style={[styles.nowButton, { backgroundColor: theme.color.paper }]}>
                    <Text style={[styles.nowText, body, { color: theme.color.ink }]}>{t('journey.resetNow')}</Text>
                  </Pressable>
                </View>
                <Segmented label={t('events.date')} place="day" onPick={(day) => chooseDay(Number(day))}
                  items={[{ id: '0', name: t('journey.today'), pressed: !(draft && isTomorrow(draft)) }, { id: '1', name: t('journey.tomorrow'), pressed: Boolean(draft && isTomorrow(draft)) }]} />
                <View style={styles.clock} accessibilityLiveRegion="polite">
                  <View style={styles.clockColumn}>
                    <StepButton up label={t('journey.hourLater')} off={!canStep('h', 1)} onStep={() => moveDraft('h', 1)} />
                    <Text style={[styles.clockNumber, { color: theme.color.ink, fontFamily: theme.font.round }]}>{draft ? pad(draft.getHours()) : '00'}</Text>
                    <StepButton up={false} label={t('journey.hourEarlier')} off={!canStep('h', -1)} onStep={() => moveDraft('h', -1)} />
                  </View>
                  <Text style={[styles.colon, { color: theme.color.muted, fontFamily: theme.font.round }]} accessibilityElementsHidden>:</Text>
                  <View style={styles.clockColumn}>
                    <StepButton up label={t('journey.minLater')} off={!canStep('m', 1)} onStep={() => moveDraft('m', 1)} />
                    <Text style={[styles.clockNumber, { color: theme.color.ink, fontFamily: theme.font.round }]}>{draft ? pad(draft.getMinutes()) : '00'}</Text>
                    <StepButton up={false} label={t('journey.minEarlier')} off={!canStep('m', -1)} onStep={() => moveDraft('m', -1)} />
                  </View>
                </View>
                <Pressable accessibilityRole="button" onPress={() => { if (draftRef.current) chooseWhen({ kind: 'at', date: new Date(draftRef.current) }); }} style={[styles.goButton, { backgroundColor: theme.color.syung, boxShadow: theme.shadow.edge }]}>
                  <Text style={[styles.goText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{t('journey.departThen')}</Text>
                </Pressable>
              </FadeIn>
            ) : null}
          </View>
        ) : null}
        {status.text && !status.sr ? (
          <Text accessibilityLiveRegion="polite" style={result.kind === 'loading' ? [styles.statusLoading, { color: theme.color.ink, fontFamily: theme.font.round }] : [styles.status, body, { color: theme.color.secondary }]}>{status.text}</Text>
        ) : null}
        {result.kind === 'loading' ? <RouteLoading /> : null}
        {result.kind === 'failed' ? (
          <View style={[styles.failed, { backgroundColor: theme.color.control }]}>
            <Text style={[styles.failedTitle, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('journey.failed')}</Text>
            <Text style={[styles.failedText, body, { color: theme.color.secondary }]}>{result.message}</Text>
            <Pressable accessibilityRole="button" onPress={retryRoute} style={[styles.retry, { backgroundColor: theme.color.syung }]}>
              <Text style={[styles.retryText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{t('search.retry')}</Text>
            </Pressable>
          </View>
        ) : null}
        {result.kind === 'plans' && last ? (
          // 웹처럼 한 칸으로 묶는다: 필터와 카드 사이에 .journey 의 10px 간격이 끼지 않는다
          <View>
            {last.savedGone ? <Text style={[styles.savedGone, body, { color: theme.color.ink, backgroundColor: theme.color.syungSoft }]}>{t('picks.savedGone')}</Text> : null}
            {tabs ? <Segmented label={t('ticketEdit.routeKind')} place="kinds" items={tabs} onPick={filter} /> : null}
            <View style={styles.plans}>
              {last.plans.map((plan, index) => {
                const view = views[index];
                if (!view || (last.tab !== 'all' && plan.kind !== last.tab)) return null;
                const on = last.opened && last.selected === index;
                const previousOn = last.opened && last.selected === index - 1;
                return (
                  <View key={index}>
                    {index > 0 && !on && !previousOn ? <View style={[styles.cardRule, { backgroundColor: theme.color.rule }]} /> : null}
                    <RouteCard plan={view} on={on} onPick={() => cardPressed(index)} note={cardNote?.index === index ? cardNote.text : undefined}
                      {...(last.to.trim() ? { onGo: () => rideGo(index) } : {})} onTicket={() => ticket(index)} />
                  </View>
                );
              })}
            </View>
            {near?.id === arrivalId && near.course ? <View style={styles.near}><CourseSection course={near.course} where={nearWhere(near.station)} /></View> : null}
            <Text style={[styles.note, body, { color: theme.color.muted }]}>{t('journey.note')}</Text>
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  savedGone: { marginVertical: tokens.space[2], paddingVertical: tokens.space[3], paddingHorizontal: 14, borderRadius: tokens.radius[14], fontSize: tokens.text[14], fontWeight: tokens.weight.bold, overflow: 'hidden' },
  journey: { gap: 10 },
    title: { paddingHorizontal: 2, fontSize: tokens.text[17], lineHeight: 21 },
  form: { borderRadius: tokens.radius[16], paddingVertical: 2, paddingRight: tokens.space[12] },
  formRail: { position: 'absolute', left: 18, top: 30, bottom: 30 },
  formRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotSmall: { width: 8, height: 8, borderRadius: 4 },
  dotFocused: { transform: [{ scale: 1.25 }] },
  input: { flex: 1, minWidth: 0, height: 48, padding: 0, fontSize: tokens.text[16] },
  hereButton: { width: 36, height: 36, marginRight: 2, alignItems: 'center', justifyContent: 'center' },
  swap: { position: 'absolute', right: 6, top: '50%', marginTop: -19, width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  list: { marginTop: -tokens.space[1], padding: tokens.space[1], borderRadius: tokens.radius[14] },
  listEmpty: { paddingVertical: tokens.space[2], paddingHorizontal: 10, fontSize: tokens.text[12] },
  listItem: { minHeight: 48, gap: 1, paddingVertical: tokens.space[2], paddingHorizontal: 10, borderRadius: tokens.radius[9] },
  listName: { fontSize: tokens.text[14], fontWeight: tokens.weight.bold },
  eventHit: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  eventHitText: { flex: 1, minWidth: 0 },
  listAddress: { fontSize: tokens.text[12] },
  whenRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[2], height: 44, paddingLeft: 14, paddingRight: tokens.space[3], borderRadius: tokens.radius[14] },
  whenRowOpen: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  whenText: { flex: 1, minWidth: 0, fontSize: tokens.text['14.5'], fontWeight: tokens.weight.bold },
  panel: { gap: tokens.space[3], paddingTop: tokens.space[1], paddingHorizontal: 14, paddingBottom: 14, borderBottomLeftRadius: tokens.radius[14], borderBottomRightRadius: tokens.radius[14] },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, paddingTop: tokens.space[3] },
  panelTitle: { fontSize: tokens.text[13], fontWeight: tokens.weight.bold },
  nowButton: { height: 30, paddingHorizontal: tokens.space[3], justifyContent: 'center', borderRadius: tokens.radius.pill },
  nowText: { fontSize: tokens.text['12.5'], fontWeight: tokens.weight.bold },
  clock: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  clockColumn: { alignItems: 'center', gap: tokens.space[1] },
  clockNumber: { fontSize: 42, lineHeight: 44, textAlign: 'center', fontVariant: ['tabular-nums'] },
  colon: { paddingHorizontal: 6, fontSize: tokens.text[36], lineHeight: 36 },
  step: { width: 64, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius[12] },
  stepOff: { opacity: 0.3 },
  stepPressed: { transform: [{ scale: 0.95 }] },
  goButton: { height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  goText: { fontSize: tokens.text[16] },
  status: { minHeight: 18, fontSize: tokens.text[13] },
  statusLoading: { minHeight: 18, fontSize: tokens.text[15] },
  failed: { alignItems: 'flex-start', gap: 6, padding: tokens.space[4], borderRadius: tokens.radius[16] },
  failedTitle: { fontSize: tokens.text[18] },
  failedText: { fontSize: tokens.text[13] },
  retry: { marginTop: 6, height: 40, paddingHorizontal: 18, justifyContent: 'center', borderRadius: tokens.radius.pill },
  retryText: { fontSize: tokens.text[15] },
  plans: { marginTop: tokens.space[1] },
  cardRule: { height: 1 },
  near: { marginTop: tokens.space[1], marginBottom: tokens.space[2] },   // 웹 .journey .jnear
  note: { marginTop: 10, fontSize: tokens.text['11.5'], lineHeight: 17 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3], minHeight: 64, paddingVertical: 10, paddingLeft: 14, paddingRight: tokens.space[3], borderRadius: tokens.radius[16] },
  summaryTrip: { flex: 1, minWidth: 0, gap: 6 },
  summaryRail: { position: 'absolute', left: 3, top: 13, bottom: 13 },
  summaryEnd: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0, minHeight: 28 },
  swapButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  summaryName: { flexShrink: 1, fontSize: tokens.text[15], lineHeight: 20, fontWeight: tokens.weight.bold },
  summarySide: { flexShrink: 0, alignItems: 'flex-end', gap: 6 },
  summaryWhen: { fontSize: tokens.text[12], lineHeight: 15, fontWeight: tokens.weight.bold, fontVariant: ['tabular-nums'] },
  summaryEdit: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[1], height: 26, paddingLeft: tokens.space[2], paddingRight: 10, borderRadius: tokens.radius.pill, boxShadow: '0 1px 0 rgba(20,20,20,.08)' },
  summaryEditText: { fontSize: tokens.text['12.5'], fontWeight: tokens.weight.bold },
});
