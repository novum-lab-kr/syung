// 지도 화면: 머리줄 + 지도(웹뷰) 위 상단 줄(행사 · 가게 종류) · 길찾기 단추 · 시트 + 메뉴 서랍을 붙인다. 각 조각의 모양은 그 파일에, 여기는 상태와 다리만.
import { router, useFocusEffect } from 'expo-router';
import { whenAlertOpened } from '../account/commuteAlert';
import { closeAll } from '../account/ui';
import { linkMenu, linkRouteMap } from '../account/menuLink';
import { Toast } from '../account/toast';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, Appearance, BackHandler, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BUTTON_STEP, rideColumnOf, rideTwoRowsOf, topRowOf } from '../components/edges';
import { MenuButton, TopFade } from '../components/MenuButton';
import { HeadingButton } from '../components/HeadingButton';
import { ZoomChip } from '../components/ZoomChip';
import { zoomChipTop } from '../components/zoomTop';
import { Intro } from '../components/Intro';
import { Menu } from '../components/menu/Menu';
import { SearchBar } from '../components/SearchBar';
import { SheetButton, SheetHeightContext } from '../components/Sheet';
import { TopBar } from '../components/TopBar';
import type { RideCardView } from '../../../web/lib/ride-along.mts';
import { followAndroidRide } from '../map/androidRide';
import { BRIDGE_VERSION, rideBeginCommand, type AppCommand, type MapMessage, type PrefsState, type RoutePlan, type SkyState, type StationInfo, type ThemeState, type TrainInfo } from '../map/bridge';
import { endRideActivity, followRideCard, forgetServerArrival, onServerArrival, resumeRideActivity, rideCardArrived, serverArrivalRefused, setRideBusStops } from '../map/liveActivity';
import { MapWebView, type MapWebViewHandle } from '../map/MapWebView';
import { setRideBackground } from '../map/rideBackground';
import { followWebLeg, forgetLockFix, setLockRide } from '../map/rideLock';
import { rideShareBegin, rideShareCard, rideShareEnded, rideShareFollow, rideShareWithdrawn, useRideShareShown } from '../map/rideShare';
import { BusSheet } from '../sheets/BusSheet';
import { EventListSheet, type EventListState, type ListTab, type SightListState } from '../sheets/EventListSheet';
import { funPlaceRows } from '../data/funPlaceRead';
import { EventModal } from '../sheets/EventModal';
import { JourneySheet, type EndKind, type JourneyEnd, type JourneyMemory, type JourneyStart } from '../sheets/JourneySheet';
import { MapPointSheet, type MapPoint } from '../sheets/MapPointSheet';
import { RIDE_BAR_HEIGHT, rideBarTopOf, RideBar } from '../sheets/RideBar';
import { RideCard, type SkyReport } from '../sheets/RideCard';
import type { Plan } from '../sheets/routeView';
import { forgetLiveMemory } from '../sheets/journeyEnds';
import { afterClose, coverByShops, type Selected } from '../sheets/shopsCover';
import { StationSheet } from '../sheets/StationSheet';
import { TrainSheet } from '../sheets/TrainSheet';
import type { LineColors, SendCommand, TrainUpdate } from '../sheets/types';
import { t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { eventModalView, eventRows, fetchEvents, type DayEvent } from '../data/events';
import type { EventKind } from '../sheets/eventKinds';
import type { SightGroup } from '../sheets/funPlaceKinds';
import { EVENT_PLACE_KEY, storedPlace, type EventPlace as EventSheetPlace } from '../sheets/eventSheetPlace';
import { nextShopKind, type ShopKind } from '../sheets/shopKinds';
import { setLineColors } from '../account/journey';
import { setTicketDraft, type TicketDraft } from '../account/tickets';
import { openWhenKnown } from '../account/alert/openTicket';
import { bootSession, useSession, whenSignedOut } from '../account/session';
import { useDevMode } from '../map/devMode';
import { noteMapMode, rideLogDeveloperOf, sendRideLog } from '../map/rideLog';
import { forgetHere, sendWaitingForget } from '../map/forgetHere';
import { whenWithdrawn } from '../map/locationConsent';
import { useHeadingMeasure } from '../map/useHeadingMeasure';
import { usePhoneHeading } from '../map/usePhoneHeading';
import { useMyLocation } from '../map/useMyLocation';
import { noteZoom } from '../map/zoomNow';
import { noteRide } from '../diag/ride';
import { noteRideGoal } from '../data/placeBook';
import { useFunPlaces } from '../data/useFunPlaces';
import { FunPlaceModal } from '../sheets/FunPlaceModal';
import { useDiagScreen } from '../diag/screen';
import { diag } from '../diag/store';
import { setMapTheme, useTheme } from '../theme/useTheme';

// 진단 기록 tap 으로 남길 지도 누르기(다리 메시지 이름 → id map.<이름>)
const MAP_TAPS: ReadonlySet<MapMessage['type']> = new Set(['stationTap', 'trainTap', 'busTap', 'eventTap', 'funPlaceTap', 'mapTap', 'mapLongPress']);
// 지도(web setPadding)가 패딩을 옮기는 시간 300ms + 여유
const PADDING_EASE_MS = 350;
// 경로 막대 높이만큼 지도가 경로를 위로 맞추게(다리 showRoute padding.bottom — 화면 px)
const ROUTE_BAR_SPACE = 140;
// 장소 검색 기준: 고른 역이 없을 때는 시청역(첫 화면 근처)으로 둔다
const PICK_ZOOM = 16;   // 검색에서 장소를 골랐을 때 지도 확대(웹 journey-ui PICK_ZOOM — 웹은 이보다 가까우면 그대로, 앱 다리 focusPoint 는 이 값으로 옮긴다)
const STATION_ZOOM = 15;   // 검색에서 역을 골랐을 때 지도 확대(다리 focusPoint 의 기본값과 같다)
const FOCUS_WAIT_MS = 1500;   // 장소 · 역을 고른 뒤(또는 마지막으로 다시 보낸 뒤) 이 안에 시트 높이가 바뀌면 패딩 움직임 뒤에 focusPoint 를 다시 보낸다
const CENTER_WAIT_MS = 2000;   // 「지도에서 고르기」 확인 때 지도 가운데(view) 답을 이만큼 기다린다 — 넘으면 다시 누르라고 한다
const SEARCH_CENTER = { lat: 37.5645695, lng: 126.976262 };

const FUN_PLACE_ZOOM = 15;   // 즐길 곳 핀이 보이기 시작하는 줌(웹 map/fun_places.mts FUN_PLACE_ZOOM)
// 상단 줄(행사 + 가게 종류) · 메뉴 단추(right 10 · 44)는 같은 높이(components/edges.ts topRowOf) · 안내 줄은 그 아래 52
const TOP_BAR_RIGHT = 10 + 44 + 8;
// 폰 방향 단추: 메뉴 · 내 위치 단추 아래 셋째 칸 · 타고 가는 동안은 메뉴 · 끝내기 · 위치 공유 단추 아래 넷째 칸(작은 화면은 공유가 끝내기 옆이라 셋째)
const headingBelow = (riding: boolean, twoRows: boolean) => (riding && !twoRows ? 3 : 2) * BUTTON_STEP;
// 행사 시트 높이: 다른 시트를 닫은 뒤 · 앱을 다시 켰을 때 그 높이로(저장이 막혀도 이번 실행 동안은 상태에 있다)
function readEventPlace(): EventSheetPlace { try { return storedPlace(SecureStore.getItem(EVENT_PLACE_KEY)); } catch { return 'head'; } }
function writeEventPlace(place: EventSheetPlace): void { try { SecureStore.setItem(EVENT_PLACE_KEY, String(place)); } catch { /* 못 적으면 다음 실행은 머리 높이 */ } }
// 행사 창에 넘기는 행사 한 건: 지도 핀(eventTap)이든 목록 줄이든 같은 모양
// routeName: 「가는 길」에 넘길 한국어 원문(창의 name 은 화면 언어 글 — 웹 routeToEvent 도 원문을 넘긴다)
type EventPlace = ReturnType<typeof eventModalView> & { routeName: string; lat: number; lng: number };
const placeOfEvent = (event: DayEvent): EventPlace => ({ ...eventModalView(event), routeName: event.original.name, lat: event.lat, lng: event.lng });
type EventsLoad = { kind: 'idle' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; events: DayEvent[] };

export default function MapScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const myLocation = useMyLocation();
  const map = useRef<MapWebViewHandle>(null);
  const searchCenter = useRef(SEARCH_CENTER);
  const [ready, setReady] = useState(false);
  const [introDone, setIntroDone] = useState(false);   // 앱을 켠 뒤 인트로가 한 번 걷혔는지(지도가 다시 뜰 때는 인트로 대신 아래 작은 덮개)
  const [mode, setMode] = useState('basic');
  const [wantedMode, setWantedMode] = useState('basic');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Selected>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [themeState, setThemeState] = useState<ThemeState | null>(null);
  const [prefs, setPrefs] = useState<PrefsState | null>(null);
  const [sky, setSky] = useState<SkyState | null>(null);
  const [colors, setColors] = useState<LineColors>({});
  const [trainUpdate, setTrainUpdate] = useState<TrainUpdate | null>(null);
  const [journey, setJourney] = useState<JourneyMemory | null>(null);
  const [routeTurn, setRouteTurn] = useState(0);   // 행사 · 즐길 곳 창에서 「가는 길」 을 누른 횟수(길찾기 시트의 key)
  const journeyBack = useRef<(() => void) | null>(null);   // 길찾기 시트의 한 단계 뒤로(모서리 ‹ · ✕ 와 같다) — 시트가 걸어 둔다
  const journeyPress = useRef<((at: MapPoint) => boolean) | null>(null);   // 길찾기 시트가 지도 길게 누름을 먼저 받기(한쪽이 정해진 검색 — sheets/journeyPress) — 시트가 걸어 둔다
  const journeyHalf = useRef<JourneyStart | null>(null);   // 길찾기 시트의 한쪽만 정한 검색 — 시트가 걸어 둔다
  const [sheetHeight, setSheetHeight] = useState(0);
  // 오늘 문화행사: 지도 핀은 웹 지도가 그리고, 상단 줄 · 목록 시트 · 행사 창은 앱이 그린다(자료는 서버에서 따로 받는다)
  const [eventsLoad, setEventsLoad] = useState<EventsLoad>({ kind: 'idle' });
  const [eventKind, setEventKind] = useState<EventKind>('all');
  const [sightGroup, setSightGroup] = useState<SightGroup>('all');
  const [listTab, setListTab] = useState<ListTab>('events');   // 시트의 탭 — 켤 때마다 행사부터
  const [eventModal, setEventModal] = useState<EventPlace | null>(null);
  const [mapView, setMapView] = useState<{ lat: number; lng: number } | null>(null);
  const eventsOn = prefs?.events === true;
  const funPlacesOn = prefs?.funPlaces === true;
  const [funPlacesFar, setFunPlacesFar] = useState(false);   // 핀이 아직 안 보이는 줌
  const { places: funPlaces, open: openFunPlace, failed: funPlacesFailed, shown: funPlace, load: loadFunPlaces, follow: followFunPlaces, tap: tapFunPlace, openOther: openOtherFunPlace, close: closeFunPlace } = useFunPlaces();
  const [eventPlace, setEventPlace] = useState<EventSheetPlace>(readEventPlace);
  const placeEvents = useCallback((place: EventSheetPlace) => { setEventPlace(place); writeEventPlace(place); }, []);
  // 지도에 보일 가게 종류(null = 전체) — 지도는 기억하지 않아 ready 때 다시 알려 준다
  const [shopKind, setShopKindState] = useState<ShopKind | null>(null);
  const shopKindNow = useRef<ShopKind | null>(null);
  const keepShopKind = useCallback((kind: ShopKind | null) => { shopKindNow.current = kind; setShopKindState(kind); }, []);
  // 지금 따라가는 것 · 방금 놓은 것(끌어서 풀렸을 때만 '다시 따라가기' 단추를 보인다 — 시작하는 동안 깜빡이지 않게)
  const [follow, setFollow] = useState<{ id: string | null; letGo: string | null }>({ id: null, letGo: null });
  // 롤코 탑승 중: 지도 글자와, 내릴 때 다시 열 열차
  const [ride, setRide] = useState<{ text: string; train: TrainInfo | null } | null>(null);
  // 타고 가기 카드(웹 엔진이 보내는 글 · null = 안 타는 중) · 내릴 곳 날씨 · 말풍선 쪽 높이
  const [rideCard, setRideCard] = useState<RideCardView | null>(null);
  const [resuming, setResuming] = useState(false);   // 다시 뜬 지도가 타고 가기를 이어 가는데 첫 카드가 아직 안 옴
  const [rideSky, setRideSky] = useState<SkyReport | null>(null);
  const [rideHeight, setRideHeight] = useState(0);
  // 타고 가기를 끝낼지 묻는 중(오른쪽 위 「안내 종료」 단추 · 안드로이드 뒤로가기) — 카드가 사라지면 함께 푼다
  const [rideEnding, setRideEnding] = useState(false);
  const [rideBarHeight, setRideBarHeight] = useState(RIDE_BAR_HEIGHT);   // 롤코 막대 높이(글자 크기를 키우면 늘어난다)
  const shareShown = useRideShareShown();
  // 폰 방향: 지도가 위치를 따라가는 동안만 센서를 켠다 · 지도 돌리기가 켜졌는지는 지도가 알려 준다(손으로 끌면 지도가 끈다)
  const [following, setFollowing] = useState(false);
  const [headingUp, setHeadingUp] = useState(false);
  const [aboard, setAboard] = useState(false);   // 타고 가기에서 지금 탈것을 탄 단계(rideLeg step) — 카드에 탈것 정보(info)가 없을 때도 안다
  const selectedNow = useRef<Selected>(null);
  const eventSheetNow = useRef(false);
  const mapClosedBus = useRef(false);
  const mapClosedShops = useRef(false);
  const journeyOn = useRef(false);   // 길찾기 중(지난 검색이 있다) — 다리 메시지를 받을 때 본다

  // 지금 지도에 그린 경로(/api/route plans[] 한 개) — 지도가 다시 뜨면 ready 때 다시 그린다
  const shownPlan = useRef<RoutePlan | null>(null);
  // 마지막으로 받은 타고 가기 카드 — null 이 왔을 때 도착으로 끝났는지 본다
  const lastRideCard = useRef<RideCardView | null>(null);
  // 타고 가는 목적지(rideBegin · 이어 가기 ready.ride 의 to) — 잠금 화면 Live Activity 에 적는다
  const rideTo = useRef('');
  // 승차권 경로 선택이 미리 그린 경로 — 길찾기 경로와 따로 둔다(나가면 지우기만 하고 되살리지 않는다)
  const previewed = useRef<{ plan: RoutePlan; bottom: number } | null>(null);
  // 로그아웃했는데 지도가 아직 안 떠 있었다 — 다시 뜰 때 웹이 이어 가려는 타고 가기를 버린다
  const dropRideOnReady = useRef(false);
  const routeBottom = ROUTE_BAR_SPACE + insets.bottom;
  const sentHeight = useRef(0);
  // 지도가 열차 · 내 위치를 위로 잡을 높이: 시트, 타고 가기 말풍선(정보 화면이 지도를 덮을 땐 필요 없다)
  const padBottom = rideCard && !rideCard.info ? rideHeight : sheetHeight;

  const send = useCallback((command: AppCommand) => { if (ready) map.current?.send(command); }, [ready]);
  // 기다린 뒤(서버 답)에 보낼 때 지금도 지도가 떠 있는지 본다
  const readyNow = useRef(false);
  useEffect(() => { readyNow.current = ready; }, [ready]);
  const sendSheet: SendCommand = send;
  // 길찾기 「지도에서 고르기」: 가운데 핀 켜기 · 끄기, 지금 지도 가운데 묻기(askView → view 를 한 번 기다린다 · 못 받으면 null)
  const centerPin = useCallback((on: boolean) => send({ type: 'centerPin', on }), [send]);
  const centerWait = useRef<((at: MapPoint | null) => void) | null>(null);
  const askCenter = useCallback(() => new Promise<MapPoint | null>((resolve) => {
    if (!readyNow.current) { resolve(null); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const take = (at: MapPoint | null) => {
      clearTimeout(timer);
      if (centerWait.current === take) centerWait.current = null;
      resolve(at);
    };
    centerWait.current?.(null);   // 앞서 기다리던 것은 놓는다
    centerWait.current = take;
    timer = setTimeout(() => take(null), CENTER_WAIT_MS);
    send({ type: 'askView' });
  }), [send]);

  // 행사 자료: 단추를 켜면 받는다(껐다 켜면 다시 · 실패하면 다음에 열 때 다시)
  const loadEvents = useCallback(() => {
    setEventsLoad({ kind: 'loading' });
    fetchEvents().then((list) => setEventsLoad({ kind: 'ready', events: list }), () => setEventsLoad({ kind: 'failed' }));
  }, []);
  // 행사 층이 켜졌다 꺼졌다 하는 순간(prefs.events 가 바뀔 때): 켜지면 자료를 받고(가게 종류는 지도가 풀었다), 꺼지면 창을 닫고 분류를 전체로 되돌린다.
  // 사용자가 켠 것이면 시트를 머리만 보이게 접어 둔다(2026-12-23 · 웹과 같이) — 지도가 뜰 때 이미 켜져 있던 것(opened)이면 적어 둔 높이 그대로
  const eventsWasOn = useRef(false);
  const followEvents = useCallback((next: PrefsState | null, opened = false) => {
    const on = next?.events === true;
    if (on === eventsWasOn.current) return;
    eventsWasOn.current = on;
    if (on) { keepShopKind(null); if (!opened) placeEvents('head'); loadEvents(); return; }
    setEventKind('all');
    setSightGroup('all');
    setListTab('events');
    setEventModal(null);
  }, [keepShopKind, loadEvents, placeEvents]);
  // 지도 위 층 설정이 온 때: 행사 · 즐길 곳은 「문화 · 명소」 하나로 같이 켜지고 꺼진다(지도가 지킨다)
  const followLayers = useCallback((next: PrefsState | null, opened = false) => {
    followEvents(next, opened);
    if (followFunPlaces(next?.funPlaces === true)) keepShopKind(null);
  }, [followEvents, followFunPlaces, keepShopKind]);
  const eventsNow = useRef<readonly DayEvent[]>([]);   // 핀을 눌렀을 때 번역된 글을 찾을 목록

  // 검색에서 고른 장소 · 역으로 옮기기(focusPoint): 고르면 시트가 작아져 바로 뒤에 setPadding(easeTo)이 가서 먼저 보낸 flyTo 를 끊는다(시뮬레이터 재현) —
  // 그래서 패딩 움직임이 끝난 뒤에 한 번 더 보낸다. 시트 높이가 그대로면 패딩을 안 보내니 처음 보낸 것으로 끝난다. 오래된 것은 버린다.
  // 역은 시트가 바뀌어 패딩이 여러 번 간다(0 → 역 시트 높이 → 도착 줄이 온 높이) — 그때마다 다시 보내려고 남겨 두고 시각만 고친다
  const pendingFocus = useRef<{ lat: number; lng: number; zoom: number; at: number } | null>(null);

  const onMessage = useCallback((message: MapMessage) => {
    if (MAP_TAPS.has(message.type)) {
      diag({ k: 'tap', id: `map.${message.type}` });   // 지도에서 누르기를 받음
      pendingFocus.current = null;   // 지도에서 다른 것을 누르면 앞서 검색에서 고른 곳으로 되돌아가지 않는다
    }
    switch (message.type) {
      case 'ready':
        if (message.version !== BRIDGE_VERSION) setNotice(t('map.bridgeMismatch', { map: message.version, app: BRIDGE_VERSION }));
        setReady(true); setColors(message.colors); setLineColors(message.colors); setMode(message.mode); setWantedMode(message.mode); noteMapMode(message.mode); diag({ k: 'mode', name: message.mode }); setLoadError(null);
        if (message.theme) { setThemeState(message.theme); setMapTheme(message.theme.theme); }
        if (message.prefs) setPrefs(message.prefs);
        followLayers(message.prefs, true);
        if (shopKindNow.current) map.current?.send({ type: 'setShopKind', kind: shopKindNow.current });
        // 웹이 타고 가기를 이어 가면 경로는 웹이 이미 그렸다 — showRoute · clearRoute(타고 가기를 끈다) · rideBegin(처음 단계부터 다시)을 보내지 않고
        // 그 경로를 그린 경로로 삼는다. 카드는 뒤이어 rideCard 로 온다
        // 잠금 화면을 서버가 이미 도착으로 끝냈으면 rideArrived 로 알린다(onServerArrival)
        if (message.ride && !dropRideOnReady.current) { previewed.current = null; shownPlan.current = message.ride.plan; rideTo.current = message.ride.to; setRideBusStops(null); noteRideGoal(message.ride.to, message.ride.plan); resumeRideActivity(message.ride.to); setResuming(true); break; }
        endRideActivity();   // 이어 갈 타고 가기가 없다 — 잠금 화면에 남은 것을 치운다
        rideShareEnded(false);   // 위치 공유도(공유 중이었으면 서버에서 끈다)
        // 로그아웃 뒤 다시 뜬 지도: 웹이 이어 간 타고 가기를 끝내(웹 이어 가기 저장도 지운다) 그 경로까지 지운다
        if (message.ride) { map.current?.send({ type: 'rideAct', act: 'close' }); map.current?.send({ type: 'clearRoute' }); }
        dropRideOnReady.current = false;
        if (previewed.current) map.current?.send({ type: 'showRoute', plan: previewed.current.plan, padding: { bottom: previewed.current.bottom } });
        else if (shownPlan.current) map.current?.send({ type: 'showRoute', plan: shownPlan.current, padding: { bottom: routeBottom } });
        break;
      case 'themeChanged': setThemeState(message.theme); setMapTheme(message.theme.theme); break;
      case 'prefsChanged': setPrefs(message.prefs); followLayers(message.prefs); break;
      case 'status': noteZoom(message.zoom); setFunPlacesFar(message.zoom < FUN_PLACE_ZOOM); break;
      case 'funPlaceTap': tapFunPlace(message.place, message.others); break;
      case 'sky': setSky(message.sky); break;
      case 'stationTap': setSelected({ kind: 'station', station: message.station }); break;
      case 'trainTap': setTrainUpdate(null); setSelected({ kind: 'train', train: message.train }); break;
      case 'trainUpdate': setTrainUpdate(message.update); break;
      // 지도에서 사라진 열차: 그 열차 시트만 닫는다(그 사이 다른 시트를 열었으면 둔다)
      case 'trainGone': setSelected((current) => (current?.kind === 'train' && current.train.id === message.id ? null : current)); break;
      // 지도 빈 곳을 누름: 행사 시트가 떠 있을 때만 머리 높이로 내린다(다른 시트는 그대로)
      case 'mapTap': if (eventSheetNow.current) placeEvents('head'); break;
      case 'busTap': setSelected({ kind: 'bus', view: message.view, selection: message.selection }); break;
      case 'eventTap': {
        const { event } = message;
        const known = eventsNow.current.find((item) => item.lat === event.lat && item.lng === event.lng && item.original.name === event.name.trim());
        if (known) { setEventModal(placeOfEvent(known)); break; }
        setEventModal({ ...eventModalView({ ...event, free: event.free === true, fee: event.fee ?? '', link: event.link ?? '', image: event.image ?? '' }), routeName: event.name.trim(), lat: event.lat, lng: event.lng });
        break;
      }
      case 'rideCard':
        // 타고 가기가 끝남(도착 · 도중에 끝내기 모두) → 고른 길도 지운다(2026-12-04 사용자 「타고 가기 끝내도 저 화면이 뜨는데 왜 필요할까」 — 아래 막대를 없앴다).
        // 웹도 끝나면 경로를 지우지만(journey-ui rideEnded → endJourney) 앱 길찾기 기억도 여기서 지운다. 「다른 길 찾기」로 길찾기 시트를 이미 열었으면 그 시트가 그 경로를 쓰니 둔다
        if (!message.view && lastRideCard.current && selectedNow.current?.kind !== 'journey') { setJourney(null); shownPlan.current = null; map.current?.send({ type: 'clearRoute' }); }
        // 위치 공유(app/src/map/rideShare — 웹과 같은 동작): 타는 동안 길 · 목적지를 넘기고, 끝나면 끈다(도착 카드 뒤의 끝이면 끄지 않는다 — 받는 쪽 「도착했어요」)
        rideShareCard(message.view, lastRideCard.current, shownPlan.current, rideTo.current);
        // 버그 신고 기록(src/diag/ride.ts): 타고 가기 시작 · 끝
        if (message.view && !lastRideCard.current) noteRide('start', shownPlan.current?.legs[0]);
        else if (!message.view && lastRideCard.current) noteRide('end');
        if (!message.view) setRideBusStops(null);   // 끝 — 다음 길에 옛 정류장 이름을 싣지 않게
        lastRideCard.current = message.view;
        followRideCard(message.view, shownPlan.current, rideTo.current);
        followAndroidRide(message.view, shownPlan.current, rideTo.current);   // Android 내리기 전 알림(서버에 맡기고 FCM 으로 받기)
        // 도착은 숨은 채 도착한 카드(arrival 없이 done:true)까지 — 그래야 잠금 중 판정이 공유 · 잠금 화면 붙들기를 풀어 서버가 도착으로 넘긴다(2026-12-10 노원)
        setRideBackground(message.view && !rideCardArrived(message.view) ? shownPlan.current : null);   // 잠금 중 위치 받기 — 타는 동안만(도착 · 끝이면 멈춤)
        setLockRide(message.view && !rideCardArrived(message.view) ? shownPlan.current : null);   // 잠금 중 판정할 길
        setRideCard(message.view);
        setResuming(false);
        if (message.view) setSelected(null); else { setRideSky(null); setRideHeight(0); setRideEnding(false); }
        break;
      case 'headingUp': setHeadingUp(message.on); break;
      case 'rideSky': setRideSky({ at: message.at, talk: message.talk }); break;
      case 'rideLeg':
        followWebLeg(message.now); setAboard(message.now?.step === 'ride');
        if (message.now) noteRide(message.now.step, shownPlan.current?.legs[message.now.leg]);   // 버그 신고 기록: 걷기 · 기다리기 · 타기 단계
        break;
      // 버스 정류장 이름(공유 · 잠금 화면 맡김의 버스 구간 stations): 적어 두고, 타는 중이면 공유에 바로 한 번 다시 넘긴다(잠금 화면은 다음 맡기기 때 실린다)
      case 'rideBusStops':
        setRideBusStops(message.stops);
        if (lastRideCard.current) rideShareFollow(shownPlan.current, rideTo.current);
        break;   // 잠금 화면 · 공유 · 잠금 중 판정(뒤에서 온 것은 앞에 올 때)
      // 개발자 타고 가기 기록 묶음: 앱이 Bearer 로 보내고 상태만 돌려준다. 그사이 지도가 다시 떴으면 답하지 않는다(웹 기록기는 30초 뒤 끊김으로 보고 다시 보낸다)
      case 'rideLogSend': {
        const { id, events } = message;
        void sendRideLog(events).then((status) => { if (readyNow.current) map.current?.send({ type: 'rideLogSent', id, status }); });
        break;
      }
      case 'view': setMapView({ lat: message.lat, lng: message.lng }); centerWait.current?.({ lat: message.lat, lng: message.lng }); break;
      // 타는 중(롤코 · 타고 가기)에는 웹이 보내지 않지만 앱도 한 번 더 막는다
      // 길찾기 시트가 떠 있으면 먼저 묻는다: 한쪽이 정해진 검색이면 시트 안에서 반대쪽만 고른다(시트를 바꾸면 정한 출발 · 도착이 사라졌다 — 2026-12-13 사용자 · 웹 #352 와 같게)
      case 'mapLongPress': {
        if (lastRideCard.current) break;
        const at = { lat: message.lat, lng: message.lng };
        if (selectedNow.current?.kind === 'journey' && journeyPress.current?.(at)) break;
        setSelected({ kind: 'mapPoint', at });
        break;
      }
      case 'busUpdate': setSelected((current) => (current?.kind === 'bus' ? { ...current, view: message.view, selection: message.selection } : current)); break;
      case 'busClosed':
        if (selectedNow.current?.kind === 'bus') mapClosedBus.current = true;
        setSelected((current) => (current?.kind === 'bus' ? null : current));
        break;
      // 건물 가게 목록(웹 지도가 그린다): 앱 시트 · 길찾기 단추를 치운다. 다른 건물로 바뀔 때도 또 온다(이미 가게면 그대로 — 되돌릴 검색을 잃지 않게)
      case 'shopsOpened':
        mapClosedShops.current = false;
        setSelected((current) => coverByShops(current, journeyHalf.current));
        break;
      // 앱이 다른 시트를 고른 뒤에 늦게 올 수 있다 — 지금 고른 것이 가게일 때만 되돌린다
      case 'shopsClosed':
        if (selectedNow.current?.kind === 'shops') mapClosedShops.current = true;
        setSelected((current) => (current?.kind === 'shops' ? afterClose(current, journeyOn.current && !lastRideCard.current) : current));
        break;
      case 'followChanged': {
        // 시트가 보고 있는 것을 놓쳤을 때만 단추를 보인다 — 시트를 닫거나 바꾸며 놓은 것(unwatchTrain · closeBus)은 아니다
        const shown = selectedNow.current;
        const shownId = shown?.kind === 'train' ? shown.train.id : shown?.kind === 'bus' ? shown.selection.id : null;
        setFollow((current) => ({ id: message.id, letGo: message.id === null && current.id === shownId ? current.id : null }));
        break;
      }
      case 'rideChanged': {
        if (!message.riding) { setRide(null); break; }
        const current = selectedNow.current;
        const train = current?.kind === 'train' ? current.train : null;
        setRide((before) => ({ text: message.text, train: before?.train ?? train }));
        setSelected(null);
        break;
      }
      case 'modeChanged': setMode(message.mode); setWantedMode(message.mode); noteMapMode(message.mode); diag({ k: 'mode', name: message.mode }); break;   // 타고 가기 기록 사건의 mapMode(rideLog.ts)
      case 'error':
        console.warn('지도 다리 오류', message.code, message.request ?? '', message.message);
        if (message.request === 'setMode') setWantedMode((current) => (current === mode ? current : mode));
        if (message.request === 'setShopKind') keepShopKind(null);   // 이 칸을 모르는 옛 지도 — 골랐다고 보이지 않게
        if (message.request === 'rideArrived') serverArrivalRefused(message.code);   // 옛 지도면 웹이 스스로 도착할 때까지 평소대로
        if (message.request === 'headingUp') setHeadingUp(false);
        if (message.request === 'rideBegin') setNotice(t('ride.beginFailed'));
        if (message.request === 'showRoute') { shownPlan.current = null; previewed.current = null; }
        break;
    }
  }, [followLayers, keepShopKind, mode, placeEvents, routeBottom, tapFunPlace]);

  // 지도가 처음부터 다시 뜬다 — ready 전에는 명령을 보내지 않는다(그린 경로는 ready 때 다시 그린다)
  // 개발자 모드(개발자 회원 + 켬)면 지도를 가짜 GPS 주소로 연다 — 바꾸면 지도가 다시 뜬다
  const devMode = useDevMode();
  // 다시 뜬 지도는 타고 가기를 이어 가지 않는다 — 진단 기록도 끝으로 적어 그 뒤 위치가 타는 중으로 쌓이지 않게
  const onReloading = useCallback(() => { noteRide('end'); setRideBackground(null); setLockRide(null); setReady(false); setHeadingUp(false); setAboard(false); setSelected(null); setMenuOpen(false); setRide(null); setRideCard(null); setResuming(false); lastRideCard.current = null; setRideSky(null); setRideHeight(0); setFollow({ id: null, letGo: null }); }, []);

  const clearRoute = useCallback(() => { shownPlan.current = null; send({ type: 'clearRoute' }); }, [send]);
  const showRoute = useCallback((plan: Plan) => {
    shownPlan.current = plan;
    pendingFocus.current = null;   // 경로를 보이면 고른 곳으로 되돌아가지 않는다
    send({ type: 'showRoute', plan, padding: { bottom: Math.max(routeBottom, sentHeight.current) } });
  }, [routeBottom, send]);
  const dropJourney = useCallback(() => { setJourney(null); clearRoute(); }, [clearRoute]);
  // 시트 닫기: 길찾기 중(지난 검색이 있고 타고 가는 중이 아님)이면 역 · 열차 시트가 길찾기 시트를 잠깐 가린 것이라 길찾기 목록으로 돌아간다(아래 막대를 없애 돌아올 곳이 여기뿐 — 웹 journey-ui 와 같게)
  const closeSheet = useCallback(() => setSelected((current) => afterClose(current, journey !== null && !lastRideCard.current)), [journey]);
  // 길찾기 시트를 닫으면(✕ · 손잡이 내려 끌기 · 안드로이드 뒤로) 길찾기 끝 — 고른 길과 지도 경로를 지운다(2026-12-04 사용자 · 아래 막대 없앰).
  // 「이 길로 출발」은 시트만 닫아(setSelected(null)) 타고 가는 동안 경로를 둔다(타고 가기가 끝나면 rideCard 가 지운다)
  const closeJourney = useCallback(() => { dropJourney(); setSelected(null); }, [dropJourney]);
  const beginRide = useCallback((to: string, from: string, sharedFrom: string | null) => { rideTo.current = to; forgetServerArrival(); setRideBusStops(null); rideShareBegin(sharedFrom); send(rideBeginCommand(to, from)); }, [send]);
  // 잠금 화면 Live Activity 를 서버가 뒤에서 「슝 도착!」으로 끝냈다(앱이 앞에 올 때 · 지도가 이어 가기로 다시 뜰 때 안다) — 지도 타고 가기도 도착으로(2026-12-04 사용자 결정 B).
  // 지도가 아직 안 떴으면 이 글은 사라지지만 ready.ride 때 resumeRideActivity 가 다시 알린다
  useEffect(() => onServerArrival(() => map.current?.send({ type: 'rideArrived' })), []);

  // 로그인이 끝나면(로그아웃 · 만료 · 탈퇴) 길찾기 · 타고 가기를 전부 비운다(2026-12-03 사용자 「길찾기 도중 로그아웃하면 그대로 남아」 · 「전부 초기화」).
  // 타고 가기는 웹이 끝내야(rideAct close) 웹의 이어 가기 저장(subway-ride)까지 지워지고 rideCard null 로 앱 카드도 닫힌다.
  // 잠금 화면 Live Activity 는 그 답을 기다리지 않고 바로 끝내 서버 장부에서도 지운다(도착 뒤 5분 남기는 「슝 도착!」까지)
  useEffect(() => whenSignedOut(() => {
    endRideActivity();
    rideShareEnded(false);   // 웹 signedOut 과 같다 — 로그인이 끝났으니 DELETE 는 401 이어도 앱 쪽 공유 표시는 끈다
    if (!ready) dropRideOnReady.current = true;
    else if (lastRideCard.current) send({ type: 'rideAct', act: 'close' });
    setJourney(null);
    shownPlan.current = null;
    previewed.current = null;
    send({ type: 'clearRoute' });
    setSelected((current) => {
      if (current?.kind === 'shops') return { kind: 'shops', half: null };   // 가게 목록은 두되, 그 밑에 가린 검색도 비운다(닫을 때 되살아나지 않게)
      return current?.kind === 'journey' ? null : current;
    });
  }), [ready, send]);

  // 위치 동의를 철회하면 길찾기 시트가 닫혀 있는 동안(역 시트 · 가게 목록이 가림 · 타고 가는 중) 들고 있던 것에서도 기기에서 받은 좌표를 비운다(열린 시트는 스스로 비운다)
  useEffect(() => whenWithdrawn(() => {
    rideShareWithdrawn();   // 타고 가는 중이면 위치 공유도 바로 끈다(잠금 중 위치 받기는 rideBackground 가 스스로 멈춘다)
    forgetLockFix();
    setJourney(forgetLiveMemory);
    setSelected((current) => (current?.kind === 'shops' && current.half?.place.live ? { kind: 'shops', half: null } : current));
    forgetHere(readyNow.current ? (command) => map.current?.send(command) : null);
    if (readyNow.current) {
      map.current?.send({ type: 'heading', heading: null, accuracy: null });
      map.current?.send({ type: 'headingUp', on: false });
    }
  }), []);
  // 지도가 뜨기 전에 철회한 것은 준비된 뒤 보낸다 — 아래 rideLogDeveloper 를 받으면 웹이 쌓인 기록을 바로 보내니 그보다 먼저
  useEffect(() => { if (ready) sendWaitingForget(send); }, [ready, send]);

  // 개발자 타고 가기 기록(2026-12-03): 지도가 뜰 때 · 회원이 바뀔 때 개발자 회원인지 알린다(알 때만 — rideLog.ts).
  // 웹 기록기는 출발 때 이미 개발자인 줄 알아야 기록을 시작하니, 메뉴를 열지 않았어도 지도가 뜨면 회원 정보를 받아 둔다(토큰이 없으면 받지 않고 바로 비회원)
  const session = useSession();
  const rideLogDeveloper = rideLogDeveloperOf(session);
  const sessionLoading = session.status === 'loading';
  useEffect(() => { if (ready && sessionLoading) void bootSession(); }, [ready, sessionLoading]);
  useEffect(() => { if (ready && rideLogDeveloper !== null) send({ type: 'rideLogDeveloper', on: rideLogDeveloper }); }, [ready, rideLogDeveloper, send]);
  // Android 웹뷰는 env(safe-area-inset-*) 가 늘 0 이라 지도 출처 등이 내비 줄 밑에 깔린다 — 아는 안전 영역을 넘긴다(iOS 는 웹뷰 env() 가 맞아 보내지 않는다).
  // 위도 넘긴다: 지도가 화면 맨 위(상태 줄 뒤)부터 시작한다
  useEffect(() => {
    if (ready && Platform.OS === 'android') send({ type: 'setInsets', top: insets.top, bottom: insets.bottom, left: insets.left, right: insets.right });
  }, [ready, insets.top, insets.bottom, insets.left, insets.right, send]);

  useEffect(() => { selectedNow.current = selected; }, [selected]);
  useEffect(() => { journeyOn.current = journey !== null; }, [journey]);
  // 앱 테마(메뉴 자동/라이트/다크)와 시스템 모양을 맞춘다 — 안 맞추면 폰이 라이트일 때 다크 앱의 상태바 시각 글자가 검정으로 남는다
  useEffect(() => { Appearance.setColorScheme(theme.name); }, [theme.name]);

  // 버스 시트가 어떤 길로든 사라지면(뒤로가기 · 역 · 열차 · 검색) 지도의 버스 선택도 놓는다. 지도가 먼저 닫았으면(busClosed) 다시 보내지 않는다 — 그 사이 고른 다른 버스를 지우지 않게
  const busOpen = useRef(false);
  const selectedKind = selected?.kind;
  useEffect(() => {
    const open = selectedKind === 'bus';
    if (busOpen.current && !open && !mapClosedBus.current) send({ type: 'closeBus' });
    busOpen.current = open;
    mapClosedBus.current = false;
  }, [selectedKind, send]);
  // 건물 가게 목록도 같게: 다른 시트를 열거나 안드로이드 뒤로 가기로 앱이 먼저 치웠을 때만 웹 시트를 닫는다
  const shopsOpen = useRef(false);
  useEffect(() => {
    const open = selectedKind === 'shops';
    if (shopsOpen.current && !open && !mapClosedShops.current) send({ type: 'closeShops' });
    shopsOpen.current = open;
    mapClosedShops.current = false;
  }, [selectedKind, send]);

  // 시트 높이를 지도에 알린다(따라가기 · 맞추기가 시트 위로 잡게). 지도가 패딩을 움직이는 동안 경로를 맞추면 그 움직임이 끊겨 패딩이 옛 값에 남으니,
  // 움직임이 끝난 뒤에 길찾기 중이거나 시트가 닫혔으면 경로를 다시 맞춘다
  // 타고 가기 중에는 다시 맞추지 않는다 — 카드 높이는 단계 글 · 「다시 따라가기」 단추마다 바뀌는데, 그때마다 showRoute 가 전체 경로로 줌아웃하고
  // 따라가기 카메라가 다시 줌인했다(2026-11-30 사용자 「지도 이동할 때마다 줌아웃돼서 전체 경로를 보여줘」). 패딩만 보내 따라가기가 카드 위로 잡게 한다
  const refitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 길찾기 고른 곳 새싹이(웹 길찾기와 같은 그림 · 지도 방향을 따라 돈다). 옛 지도는 모르는 명령이라 오류로 답만 한다(그림 없음 — 깨지지 않는다)
  const placeMarker = useCallback((at: { lat: number; lng: number } | null) => {
    send(at ? { type: 'placeMarker', lat: at.lat, lng: at.lng } : { type: 'placeMarker' });
  }, [send]);
  const focusPlace = useCallback((lat: number, lng: number, zoom: number) => {
    pendingFocus.current = { lat, lng, zoom, at: Date.now() };
    send({ type: 'focusPoint', lat, lng, zoom });
  }, [send]);
  const riding = rideCard !== null;
  const screen = useWindowDimensions(), twoRows = rideTwoRowsOf(screen.width, screen.height);
  useEffect(() => {
    if (riding && refitTimer.current) { clearTimeout(refitTimer.current); refitTimer.current = null; }   // 타기 직전에 걸어 둔 맞추기도 버린다
    if (!ready) { sentHeight.current = 0; return; }
    if (sentHeight.current === padBottom) return;
    sentHeight.current = padBottom;
    send({ type: 'setPadding', bottom: padBottom });
    if (refitTimer.current) clearTimeout(refitTimer.current);
    if (riding) return;
    refitTimer.current = setTimeout(() => {
      const focus = pendingFocus.current;
      pendingFocus.current = null;
      const kind = selectedNow.current?.kind;
      // 그 사이 열차 · 버스 등 다른 것을 열었으면 옮기지 않는다(따라가기를 끊는다)
      if (focus && Date.now() - focus.at < FOCUS_WAIT_MS && (kind === 'journey' || kind === 'station')) {
        pendingFocus.current = { ...focus, at: Date.now() };
        send({ type: 'focusPoint', lat: focus.lat, lng: focus.lng, zoom: focus.zoom });
        return;
      }
      if (previewed.current) { send({ type: 'showRoute', plan: previewed.current.plan, padding: { bottom: previewed.current.bottom } }); return; }
      if (shownPlan.current && (kind === 'journey' || kind === undefined)) send({ type: 'showRoute', plan: shownPlan.current, padding: { bottom: Math.max(routeBottom, sentHeight.current) } });
    }, PADDING_EASE_MS);
  }, [padBottom, ready, riding, routeBottom, send]);
  useEffect(() => () => { if (refitTimer.current) clearTimeout(refitTimer.current); }, []);

  // 내리기: 웹 '내리기' 처럼 그 열차 시트로 돌아간다(그 사이 없어졌으면 trainGone 이 닫는다)
  const leaveRide = useCallback(() => {
    send({ type: 'stopRide' });
    const train = ride?.train ?? null;
    setRide(null);
    if (train) { setTrainUpdate(null); setSelected({ kind: 'train', train }); }
  }, [ride, send]);

  // 회원 화면(모달)이 위에 떠 있는가 — 뒤로 키 차례 · 메뉴 돌아오기 · 토스트 자리
  const [covered, setCovered] = useState(false);
  useFocusEffect(useCallback(() => { setCovered(false); return () => setCovered(true); }, []));

  // 폰 방향을 지도에 넘긴다. 탈것을 탄 동안(타고 가기 · 롤코)은 이동 방향을 보니 쉬고, 지도가 안 보이는 동안도 쉰다(발열)
  const headingPoint = usePhoneHeading(ready && following && !covered && !ride && !aboard && !rideCard?.info, send);
  // 측정 상자(10단계 · 개발자 회원이 메뉴에서 켰을 때만): 화면 fps · 방향 값 간격 · 센서 간격 · 지연을 지도 구석에 보인다
  useHeadingMeasure(ready, send);

  // 진단 기록 screen — 지도 위 시트 · 메뉴 서랍 · 행사 창(경로 화면은 뿌리 레이아웃)
  useDiagScreen(selected ? `sheet.${selected.kind}` : null);
  useDiagScreen(menuOpen ? 'menu' : null);
  useDiagScreen(eventModal ? 'event' : null);
  useDiagScreen(funPlace ? 'funPlace' : null);
  useDiagScreen(rideEnding ? 'rideEnd' : null);
  // 메뉴를 열고 닫을 때 지도에 알린다(다리 v2 — 그래야 기온 · 날씨 글이 온다)
  const openMenu = useCallback((open: boolean) => { setMenuOpen(open); send({ type: 'skyOpen', open }); }, [send]);

  // 안드로이드 뒤로가기: 탑승 → 시트 → 경로 차례로 닫고, 다 닫혔으면 시스템 기본(메뉴는 Menu 가 먼저 받는다)
  useEffect(() => {
    // 차례대로 하나 닫기 — 닫은 것이 있으면 true
    const backStep = (): boolean => {
      // 타고 가기 중 뒤로가기도 끝내기라 같은 확인을 탄다 — 묻는 중이면 물음만 닫는다(= 계속 가기 · 2026-12-03 아테나 결정).
      // 도착 카드(말풍선을 숨기고 웹이 도착 연기를 그림)는 물을 자리가 없어 그대로 끝낸다
      if (rideCard) {
        if (rideCard.arrival) send({ type: 'rideAct', act: 'close' });
        else setRideEnding(!rideEnding);
        return true;
      }
      if (ride) { leaveRide(); return true; }
      if (selected?.kind === 'journey' && journeyBack.current) { journeyBack.current(); return true; }   // 길찾기는 시트 안 단계부터(더 없으면 시트가 닫는다)
      if (selected?.kind === 'station' && selected.found !== undefined) { setSelected({ kind: 'journey', find: selected.found }); return true; }   // 검색에서 온 역은 그 목록으로
      if (selected) { closeSheet(); return true; }
      if (journey) { dropJourney(); return true; }
      return false;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (covered) return false;   // 회원 화면이 위에 있으면 그 화면 차례
      const handled = backStep();
      if (handled) diag({ k: 'nav', op: 'back' });
      return handled;
    });
    return () => subscription.remove();
  }, [covered, ride, rideCard, rideEnding, send, leaveRide, selected, journey, dropJourney, closeSheet]);

  const pickStation = (end: EndKind, station: StationInfo) => {
    searchCenter.current = { lat: station.lat, lng: station.lon };
    setSelected({ kind: 'journey', initial: { end, place: { lat: station.lat, lng: station.lon, name: station.name }, station } });
  };
  // 내 정보 · 승차권은 메뉴 안의 한 쪽(웹 menu-page): 서랍을 연 채 위에 같은 자리로 올리고, 뒤로 하면 서랍 첫 단계가 그대로 있다.
  // 로그인은 웹처럼 서랍을 닫고 시트만(account/AccountScreen).
  const openAccount = () => { router.push('/account'); };
  const openTickets = () => { router.push('/account/tickets'); };
  const openReport = () => { router.push('/account/report'); };
  // 길찾기 「승차권 등록」: 경로 목록은 그대로 두고 그 위에 값이 채워진 발권 화면(로그인 전이면 계정 묶음이 로그인 시트로 돌린다)
  const openTicketFrom = (draft: TicketDraft) => { setTicketDraft(draft); router.push('/account/ticket'); };
  const [menuAside, setMenuAsideState] = useState(false);
  useEffect(() => {
    linkMenu(menuOpen ? { close: () => openMenu(false), setAside: setMenuAsideState } : null);
    // 닫힐 때 비켜 둠도 푼다 — 경로 선택의 닫기는 줄을 먼저 끊어 그 화면의 정리(setMenuAside(false))가 여기 닿지 못한다
    return () => { linkMenu(null); setMenuAsideState(false); };
  }, [menuOpen, openMenu]);

  // 승차권 경로 미리보기: 웹 ticketRoute.show 처럼 길찾기 · 시트를 치우고 그 경로만 패널 위에 맞춘다
  useEffect(() => {
    linkRouteMap({
      show: (plan, bottom) => {
        setJourney(null);
        setSelected(null);
        shownPlan.current = null;
        previewed.current = { plan, bottom };
        send({ type: 'showRoute', plan, padding: { bottom } });
      },
      clear: () => {
        if (!previewed.current) return;
        previewed.current = null;
        send({ type: 'clearRoute' });
      },
    });
    return () => linkRouteMap(null);
  }, [send]);


  const needEvents = useCallback(() => { if (eventsLoad.kind === 'idle' || eventsLoad.kind === 'failed') loadEvents(); }, [eventsLoad.kind, loadEvents]);
  useEffect(() => { if (ready && eventsOn) send({ type: 'setEventKind', kind: eventKind }); }, [ready, eventsOn, eventKind, send]);
  useEffect(() => { if (ready && eventsOn) send({ type: 'setSightGroup', group: sightGroup }); }, [ready, eventsOn, sightGroup, send]);
  const events = eventsLoad.kind === 'ready' ? eventsLoad.events : null;
  useEffect(() => { eventsNow.current = events ?? []; }, [events]);
  // 목록 기준점: 내 위치 → 지도 가운데(askView) → 검색 기준
  const listFrom = myLocation ? { lat: myLocation[1], lng: myLocation[0] } : (mapView ?? SEARCH_CENTER);
  const eventList: EventListState = eventsLoad.kind === 'ready'
    ? { kind: 'rows', rows: eventRows(eventsLoad.events, listFrom, eventKind), filtered: eventKind !== 'all' }
    : { kind: eventsLoad.kind === 'failed' ? 'failed' : 'loading' };
  const sightList: SightListState = funPlaces.length
    ? { kind: 'rows', rows: listTab === 'sights' ? funPlaceRows(funPlaces, listFrom, sightGroup) : [] }
    : { kind: funPlacesFailed ? 'failed' : 'loading' };
  // 탭 바꾸기: 접혀 있으면 목록이 보이게 낮은 높이로 편다. 못 받은 목록이면 다시 받아 본다
  const pickTab = (tab: ListTab) => {
    setListTab(tab);
    if (eventPlace === 'head') placeEvents(0);
    if (!myLocation) send({ type: 'askView' });
    if (tab === 'sights' && funPlacesFailed) loadFunPlaces();
    if (tab === 'events' && eventsLoad.kind === 'failed') loadEvents();
  };
  const pickGroup = (group: SightGroup) => {
    setSightGroup(group);
    if (!myLocation) send({ type: 'askView' });
  };
  const pickKind = (kind: EventKind) => {
    setEventKind(kind);
    if (!myLocation) send({ type: 'askView' });
    if (eventsLoad.kind === 'failed') loadEvents();
  };
  // 상단 「문화 · 명소」 칸(지도가 행사 · 즐길 곳을 같이 켠다): 켜면 열려 있던 시트를 치우고 행사 시트를 보인다(길찾기 중이면 그 시트를 둔다 — 정한 길을 잃지 않게)
  const toggleEvents = () => {
    if (!eventsOn) {
      if (journey === null) setSelected(null);
      if (!myLocation) send({ type: 'askView' });
    }
    send({ type: 'setPref', key: 'events', value: !eventsOn });
  };
  // 상단 줄 아래: 못 받았으면 다시 받기(지도 층도 켜기를 다시 받으면 다시 받는다), 핀이 안 보이는 줌이면 지금 가운데로 확대
  const underTopBar = () => {
    if (!funPlacesOn) return null;
    if (funPlacesFailed) return { text: t('funPlaces.listFailed'), failed: true, onPress: () => { loadFunPlaces(); send({ type: 'setPref', key: 'events', value: true }); } };
    if (!funPlacesFar) return null;
    return { text: t('funPlaces.near'), failed: false, onPress: () => { void askCenter().then((at) => { if (at) send({ type: 'focusPoint', lat: at.lat, lng: at.lng, zoom: FUN_PLACE_ZOOM + 0.3 }); }); } };
  };
  const pickShopKind = (pressed: ShopKind) => {
    const kind = nextShopKind(shopKind, pressed);
    keepShopKind(kind);
    send({ type: 'setShopKind', kind });
  };
  // 행사 시트는 고른 것이 아니라 바탕이다: 행사가 켜져 있고 다른 시트 · 탑승 · 길찾기가 없으면 늘 보인다(다른 시트를 닫으면 저절로 돌아온다)
  const eventSheetShown = ready && eventsOn && !selected && !ride && !riding && journey === null;
  useEffect(() => { eventSheetNow.current = eventSheetShown; }, [eventSheetShown]);
  const mapPointPick = (end: EndKind, place: JourneyEnd & { name: string }) => {
    searchCenter.current = { lat: place.lat, lng: place.lng };
    setSelected({ kind: 'journey', initial: { end, place } });
  };
  // 창의 「가는 길」: 길찾기 시트가 이미 떠 있어도 새 도착으로 다시 뜨게 번호를 올린다(시트는 initial 을 처음 뜰 때만 읽는다)
  const placeRoute = (place: { name: string; lat: number; lng: number }) => {
    setEventModal(null);
    closeFunPlace();
    setRouteTurn((turn) => turn + 1);
    searchCenter.current = { lat: place.lat, lng: place.lng };
    setSelected({ kind: 'journey', initial: { end: 'to', place: { lat: place.lat, lng: place.lng, name: place.name } } });
  };
  // 출발 전 알림을 누름 → 그 승차권의 길 안내. 앱이 닫혀 있다 켜졌으면 지도가 준비될 때까지 번호를 들고 있는다. 타고 가는 중이면 지금 안내를 끊지 않는다(앱만 앞으로)
  const [alertTicket, setAlertTicket] = useState<number | null>(null);
  useEffect(() => whenAlertOpened(setAlertTicket), []);
  const openAlertTicket = useEffectEvent((ticketId: number) => {
    setAlertTicket(null);
    if (riding) return;
    if (covered) closeAll();
    if (ride) { send({ type: 'stopRide' }); setRide(null); }
    setMenuOpen(false);
    setEventModal(null);
    closeFunPlace();
    dropJourney();
    setRouteTurn((turn) => turn + 1);
    setSelected({ kind: 'journey', ticketId });
  });
  useEffect(() => {
    if (!ready || alertTicket === null) return;
    return openWhenKnown({ resuming, stopWaiting: () => setResuming(false), open: () => openAlertTicket(alertTicket) });
  }, [ready, resuming, alertTicket]);
  // 타고 가기: 카드의 「다른 길 찾기」는 웹 시트가 앱 모드에서 숨어 있어 카드를 닫고 앱 길찾기를 연다
  const rideDetour = useCallback(() => { send({ type: 'rideAct', act: 'close' }); setSelected({ kind: 'journey' }); }, [send]);
  const body = { color: theme.color.secondary, fontFamily: theme.font.body };
  const headingShown = ready && !ride && !aboard && !rideCard?.info && !rideCard?.arrival && !rideEnding && (headingPoint !== null || headingUp);

  return (
    <View style={[styles.screen, { backgroundColor: theme.color.board }]}>
      <StatusBar style={theme.name === 'light' ? 'dark' : 'light'} />
      {/* Android 아래 내비 줄 단추 색도 앱 테마에 맞춘다(iOS 는 아무것도 안 한다). RN edge-to-edge 는 시작할 때 시스템 테마로 정하고 다시 안 정해서
          폰이 라이트 · 앱이 다크면 어두운 화면 위에 흰 막 + 검은 단추가 깔렸다(2026-12-09). 막은 app.json 플러그인 enforceContrast:false 로 없앤다 */}
      <NavigationBar style={theme.name === 'light' ? 'dark' : 'light'} />
      {/* collapsable={false}: 이 칸을 쌓기 맥락으로 묶는다. 없으면 Fabric 이 이 레이아웃 전용 View 를 납작하게 펴서 안의 타고 가기 줄(zIndex 21) ·
          끝 단추(22)가 메뉴 서랍(20)과 같은 층에서 겨뤄 메뉴 위로 올라왔다(2026-12-09 사용자 「햄버거 메뉴 클릭하면 지도에 떠있는 단추버튼이랑 겹친다」) */}
      <View style={styles.mapArea} collapsable={false}>
        <MapWebView ref={map} onMessage={onMessage} onReloading={onReloading} onLoadFailed={setLoadError} fakeGps={devMode.on} developer={rideLogDeveloper} onFollowing={setFollowing} />

        {!ready && !loadError && introDone ? (
          <View style={[styles.cover, { backgroundColor: theme.color.board }]} pointerEvents="none">
            <ActivityIndicator size="large" />
            <Text style={[styles.coverText, body]}>{t('map.opening')}</Text>
          </View>
        ) : null}
        {loadError ? (
          <View style={[styles.cover, { backgroundColor: theme.color.board }]}>
            <Text style={[styles.coverText, body]}>{loadError}</Text>
            <View style={styles.coverButton}><SheetButton label={t('map.reopen')} onPress={() => { setLoadError(null); map.current?.reload(); }} /></View>
          </View>
        ) : null}

        <TopFade />
        {/* 타고 가는 동안도 남는다 — 그 아래로 끝내기 · 위치 공유(RideCard · 2026-12-30 사용자). 롤코 등 열차 타기 동안만 숨긴다 */}
        {!ride ? <MenuButton {...rideColumnOf(insets, !!rideCard?.info, screen.width, screen.height)} raised={riding} open={menuOpen} onPress={() => { diag({ k: 'tap', id: 'menu.open' }); openMenu(true); }} /> : null}
        {/* 행사를 꺼도 칸은 안 고른 모양으로 남는다. 열차 타기 · 타고 가기 동안은 줄째 숨긴다 */}
        {ready && !ride && !riding ? (
          <TopBar top={topRowOf(insets)} right={TOP_BAR_RIGHT} events={prefs?.events === undefined ? null : eventsOn} under={underTopBar()} shopKind={shopKind} onEvents={toggleEvents} onShopKind={pickShopKind} />
        ) : null}
        {notice ? <Text style={[styles.notice, body, { backgroundColor: theme.color.paper, top: topRowOf(insets) + 52 }, riding && twoRows && styles.noticeTwoRows]} onPress={() => setNotice(null)}>{notice}</Text> : null}

        {/* 폰 방향으로 지도 돌리기: 내 위치 단추 아래, 타고 가는 동안은 메뉴 · 끝내기 · 위치 공유 단추 아래(웹 .heading-ctrl 과 같은 자리). 방향을 받은 뒤에만 보인다 */}
        {headingShown ? (
          <HeadingButton on={headingUp} point={headingPoint} top={topRowOf(insets) + headingBelow(riding, twoRows)} onPress={() => { diag({ k: 'tap', id: 'headingUp' }); send({ type: 'headingUp', on: !headingUp }); }} />
        ) : null}

        {/* 개발자 회원: 지금 줌 — 그때 서 있는 단추 · 막대 바로 아래(components/zoomTop). 롤코 · 타고 가는 동안도 남는다(탄 동안의 정보 화면은 지도째 덮는다) */}
        {ready && rideLogDeveloper === true ? (
          <ZoomChip top={zoomChipTop({ firstRow: topRowOf(insets), heading: headingShown, coasterBarBottom: ride ? rideBarTopOf(insets) + rideBarHeight : null,
            ride: rideCard?.arrival ? 'arrived' : rideCard && !rideCard.info ? 'walking' : 'none', share: shareShown, twoRows })} />
        ) : null}

        {ride ? <RideBar text={ride.text} color={ride.train ? colors[ride.train.line] : undefined} onLeave={leaveRide} onHeight={setRideBarHeight} /> : null}
        {/* 행사가 켜져 있는 동안은 시트를 머리만 남게 내려도 숨긴다(2026-12-17 사용자) */}
        {ready && !selected && !ride && !riding && !eventsOn ? <SearchBar onSearch={() => { diag({ k: 'tap', id: 'search' }); setSelected({ kind: 'journey', find: '' }); }} onRoute={() => { diag({ k: 'tap', id: 'route' }); setSelected({ kind: 'journey' }); }} /> : null}

        {/* 도착(view.arrival)은 웹이 지도 속 도착 연기(MapArrival)를 그린다 — 앱 말풍선은 숨긴다(2026-12-01 사용자 ㉯ · 끝은 그대로 rideCard null) */}
        {rideCard && !rideCard.arrival ? <RideCard view={rideCard} sky={rideSky} onAct={(act) => send({ type: 'rideAct', ...act })} onDetour={rideDetour} onHeight={setRideHeight} ending={rideEnding} onEnding={setRideEnding} /> : null}

        <SheetHeightContext.Provider value={setSheetHeight}>
        {selected?.kind === 'station' ? (
          <StationSheet key={selected.station.id} station={selected.station} colors={colors} onClose={closeSheet} onPick={(end) => pickStation(end, selected.station)}
            onBack={selected.found === undefined ? undefined : () => setSelected({ kind: 'journey', find: selected.found ?? '' })} />
        ) : null}
        {selected?.kind === 'train' ? (
          <TrainSheet key={selected.train.id} train={selected.train} update={trainUpdate?.id === selected.train.id ? trainUpdate : null} colors={colors} letGo={follow.letGo === selected.train.id} send={sendSheet} onClose={closeSheet} />
        ) : null}
        {selected?.kind === 'bus' ? <BusSheet key={selected.selection.id} view={selected.view} followAgainId={selected.selection.kind === 'bus' && follow.letGo === selected.selection.id ? selected.selection.id : null} send={sendSheet} onClose={closeSheet} /> : null}
        {eventSheetShown ? (
          <EventListSheet tab={listTab} onTab={pickTab} sights={sightList} group={sightGroup} onGroup={pickGroup} onSight={({ place }) => {
            send({ type: 'focusPoint', lat: place.lat, lng: place.lng, zoom: FUN_PLACE_ZOOM + 0.3 });
            openFunPlace(place, []);
          }} state={eventList} kind={eventKind} onKind={pickKind} place={eventPlace} onPlace={placeEvents} onPick={(index) => {
            const row = eventsLoad.kind === 'ready' ? eventRows(eventsLoad.events, listFrom, eventKind)[index] : undefined;
            if (!row) return;
            send({ type: 'focusPoint', lat: row.event.lat, lng: row.event.lng });
            setEventModal(placeOfEvent(row.event));
          }} />
        ) : null}
        {selected?.kind === 'mapPoint' ? (
          <MapPointSheet key={`${selected.at.lat},${selected.at.lng}`} at={selected.at} onClose={closeSheet} onMarker={placeMarker} onPick={mapPointPick} />
        ) : null}
        {selected?.kind === 'journey' ? (
          <JourneySheet key={routeTurn} colors={colors} center={() => searchCenter.current} myLocation={myLocation} {...(selected.initial ? { initial: selected.initial } : {})} {...(selected.ticketId === undefined ? {} : { ticketId: selected.ticketId })} {...(selected.find === undefined ? {} : { find: selected.find })}
            memory={selected.find === undefined ? journey : null} onMemory={setJourney} events={events} needEvents={needEvents} onStation={(station, found) => { focusPlace(station.lat, station.lon, STATION_ZOOM); setSelected({ kind: 'station', station, ...(found === undefined ? {} : { found }) }); }}
            onPlace={(hit) => focusPlace(hit.lat, hit.lng, PICK_ZOOM)} onMarker={placeMarker} onCenterPin={centerPin} askCenter={askCenter} showRoute={showRoute} clearRoute={clearRoute} onClose={closeJourney}
            onRide={(to, from, sharedFrom) => { setSelected(null); beginRide(to, from, sharedFrom); }} onTicket={openTicketFrom} backKeyRef={journeyBack} pressRef={journeyPress} halfRef={journeyHalf} />
        ) : null}
        </SheetHeightContext.Provider>
        {eventModal ? <EventModal view={eventModal} onRoute={() => placeRoute({ name: eventModal.routeName, lat: eventModal.lat, lng: eventModal.lng })} onClose={() => setEventModal(null)} /> : null}
        {funPlace ? <FunPlaceModal id={funPlace.id} view={funPlace.view} others={funPlace.others} onOther={openOtherFunPlace} onRoute={() => placeRoute({ name: funPlace.routeName, lat: funPlace.lat, lng: funPlace.lng })} onClose={closeFunPlace} /> : null}
      </View>
      <Menu open={menuOpen} covered={covered} aside={menuOpen && menuAside} onClose={() => openMenu(false)} wantedMode={wantedMode} onAccount={openAccount} onTickets={openTickets} onReport={openReport}
        themeState={themeState} sky={sky} prefs={prefs} onTheme={(choice) => send({ type: 'setTheme', choice })}
        onPref={(key, value) => { if (key === 'speed') send({ type: 'setPref', key, value: Number(value) }); else send({ type: 'setPref', key, value: value === true }); }}
        onPickMode={(next) => { setWantedMode(next); send({ type: 'setMode', mode: next }); }} />
      {/* Android 내비 줄 띠: 대비 막을 꺼서(app.json enforceContrast:false) 3버튼 줄 뒤로 시트 · 지도 글이 비쳤다 — 내비 줄 높이만큼 시트와 같은 바탕색을 깐다.
          메뉴 서랍(20) 아래 층(15)이라 메뉴가 열리면 어둡게 덮이고, 서랍 안은 Menu.tsx 가 따로 막는다(2026-12-09 결정 R1 「앱 바탕색 띠 추가」) */}
      {Platform.OS === 'android' && insets.bottom > 0 ? (
        <View pointerEvents="none" style={[styles.navBand, { height: insets.bottom, backgroundColor: theme.color.paper }]} />
      ) : null}
      {covered ? null : <Toast inPanel={menuOpen} />}
      {/* 첫 실행 인트로: 지도가 준비되면(못 열었으면 그 안내를 보이게 바로) 걷힌다 */}
      {introDone ? null : <Intro ready={ready || loadError !== null} onDone={() => setIntroDone(true)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  mapArea: { flex: 1 },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: tokens.space[3], padding: 32 },
  coverText: { fontSize: tokens.text[15], textAlign: 'center' },
  coverButton: { flexDirection: 'row', width: 160 },
  navBand: { position: 'absolute', zIndex: 15, left: 0, right: 0, bottom: 0 },
  noticeTwoRows: { right: 62 + BUTTON_STEP },   // 작은 화면에서 타고 가는 동안: 같은 줄의 끝내기 · 위치 공유 단추를 비킨다
  notice: { position: 'absolute', zIndex: 7, left: 10, right: 62, padding: tokens.space[2], borderRadius: tokens.radius[8], fontSize: tokens.text[12] },
});
