// 앱 ↔ 지도 다리 v2(앱 쪽). 계약 정본: 계획서 plans/feature/20261030-슝-앱-만들기.md 6절 표 · 웹 web/ui/app_bridge.mts.
// 메시지 이름 · 칸을 바꾸려면 웹과 같이 바꾼다(아테나 승인 · version 을 올린다). 지도에서 온 글자는 바깥 입력이라 여기서 모양을 검사한다.
import type { RideCardView, RideFixAct, RideLegState } from '../../../web/lib/ride-along.mts';
import type { EventKind } from '../sheets/eventKinds';
import type { SightGroup } from '../sheets/funPlaceKinds';
import type { ShopKind } from '../sheets/shopKinds';
import type { BusSheetView, LineColors, SheetCommand, TrainUpdate } from '../sheets/types';

export const BRIDGE_VERSION = 2;

export interface StationInfo { id: number; name: string; lines: string[]; lat: number; lon: number }
export interface TrainInfo {
  id: string; line: string; trainNo: string; station: string; destination: string; direction: string; status: string;
  express: boolean; last: boolean; receivedAt: string | null;
}
// leg: plan.legs 차례(0부터) · step: 단계 · trainNo: 붙든 열차 「노선:번호」(지하철 기다리기 · 타기만 — 아니면 null) — 웹 lib/ride-along.mts RideLegState
// alightAt: 지금 구간의 내릴 역 시각(유닉스 초 · 앱 카드에 보이는 그 시각 — 지하철 타는 중이고 웹이 셈했을 때) · 마지막 걷기면 목적지 도착 시각(그 밖 · 옛 웹은 null)
// walk: 마지막 걷기의 길을 웹이 다시 찾았을 때만 그 새 길 — 잠긴 동안 이 길로 셈한다(rideLock · 서버로는 안 보낸다)
export type RideWalkAgain = NonNullable<RideLegState['walk']>;
export interface RideLeg { leg: number; step: 'walk' | 'wait' | 'ride'; trainNo: string | null; alightAt?: number | null; walk?: RideWalkAgain }
const RIDE_STEPS: readonly RideLeg['step'][] = ['walk', 'wait', 'ride'];
export type BridgeErrorCode = 'bad_message' | 'unknown_type' | 'bad_field' | 'not_ready' | 'failed';

// 지도 → 앱
export type MapMessage =
  | { type: 'ready'; version: number; mode: string; modes: string[]; colors: LineColors; theme: ThemeState | null; prefs: PrefsState | null; ride: ResumedRide | null }
  | { type: 'themeChanged'; theme: ThemeState }
  | { type: 'prefsChanged'; prefs: PrefsState }
  | { type: 'sky'; sky: SkyState }
  | { type: 'stationTap'; station: StationInfo }
  | { type: 'trainTap'; train: TrainInfo }
  | { type: 'modeChanged'; mode: string }
  | { type: 'trainUpdate'; update: TrainUpdate }
  | { type: 'trainGone'; id: string }
  | { type: 'busTap'; view: BusSheetView; selection: BusSelection }
  | { type: 'busUpdate'; view: BusSheetView; selection: BusSelection }
  | { type: 'busClosed' }
  // 건물 가게 목록(2026-12-17 더하기만 · version 2 그대로 · 칸 없음): 이 시트만 웹 지도가 그린다 — 열렸다(다른 건물로 바뀔 때도 또 온다) · 닫혔다
  | { type: 'shopsOpened' | 'shopsClosed' }
  | { type: 'eventTap'; event: EventInfo }
  // 즐길 곳 핀을 누름(2026-12-22 더하기만 · version 2 그대로 · 웹 FunPlaceTapInfo): others 는 같은 자리에 겹친 다른 곳들(없으면 [])
  | { type: 'funPlaceTap'; place: FunPlaceInfo; others: FunPlaceInfo[] }
  // 지도 줌(바뀔 때 · 초당 4번까지) — 실시간 글(live)은 화면이 쓰지 않아 읽지 않는다
  | { type: 'status'; zoom: number }
  // 타고 가기 카드(웹 엔진이 만든 글 · 바뀔 때만 · null = 끝) · 내릴 곳 날씨(at 은 [경도, 위도] · 못 받으면 talk null)
  | { type: 'rideCard'; view: RideCardView | null }
  | { type: 'rideSky'; at: [number, number]; talk: WeatherTalk | null }
  // 타고 가기 지금 자리(2026-12-01 syung-fe 더하기만 · 바뀔 때만 · null = 그만둠 · 도착) — Live Activity 서버 등록에 싣는다
  | { type: 'rideLeg'; now: RideLeg | null }
  // 타고 가는 길의 버스 정류장 이름(2026-12-13 syung-fe 와 맞춤 · 더하기만): legs 와 같은 길이 · 차례, 버스 구간은 웹 버스 층 journeyStops 원본(모르면 null) · 그 밖 null.
  //  타고 가기 시작 · 이어 가기 직후 한 번 + 버스 자료가 늦게 와 값이 바뀔 때만 온다. 서버 모양 검사는 앱이 싣기 전에 한다(liveActivity planForServer)
  | { type: 'rideBusStops'; stops: (string[] | null)[] }
  // 개발자 타고 가기 기록 묶음 하나(2026-12-03 더하기만 · 웹 user/dev_ride_log 가 POST /api/me/rides 에 싣는 events 그대로) — 앱이 보내고 rideLogSent 로 답한다
  | { type: 'rideLogSend'; id: string; events: unknown[] }
  // askView 의 답: 지금 지도 가운데 · 줌(행사 목록을 가까운 순으로 셀 기준)
  | { type: 'view'; lat: number; lng: number; zoom: number }
  // 지도 빈 자리를 길게 누름(2026-12-10 더하기만 · version 2 그대로 · 계획서 20261210 지도 길게 눌러 출발 · 도착) — 앱이 「여기서 출발 · 여기로 도착」을 묻는다
  | { type: 'mapLongPress'; lat: number; lng: number }
  // 지도 빈 곳을 눌렀다(2026-12-17 더하기만 · version 2 그대로 · 칸 없음): 행사 시트가 떠 있으면 「제목 + 종류 줄」 높이로 내린다(다른 시트는 그대로)
  | { type: 'mapTap' }
  // 지도가 멈춘 자리(2026-12-17 더하기만 · version 2 그대로): 웹뷰가 죽어 다시 뜰 때 되살릴 자리 — 메모리에만 둔다(mapSpot.ts)
  | ({ type: 'viewChanged' } & MapCamera)
  | { type: 'error'; code: string; message: string; request?: string }
  | { type: 'followChanged'; id: string | null }
  | { type: 'rideChanged'; riding: boolean; id: string | null; text: string }
  // 폰 방향으로 지도 돌리기가 켜짐 · 꺼짐(손으로 지도를 움직여 꺼짐 · 켜지 못함 포함)
  | { type: 'headingUp'; on: boolean }
  // 버그 신고 진단(2026-12-22 더하기만 · version 2 그대로 · 계획서 20261222 버그 신고 · syung-fe 와 맞춤 — 웹 web/lib/app_diag.mts):
  //  diagBeat 지도 심장박동(ready 뒤 1초마다 · 숨겨진 동안은 안 옴) · diagEvent 지도 오류 · 슝 API 실패 — 앱이 7일 기록(src/diag)에 쌓는다
  | { type: 'diagBeat'; at: number }
  | { type: 'diagEvent'; event: MapDiagEvent };
export type MapDiagEvent = { k: 'error'; msg: string; stack?: string } | { k: 'net'; path: string; status: number; ms: number };
// 지도 즐길 곳 층에서 누른 곳 하나
export interface FunPlaceInfo { id: string; kind: string; name: string; thumbnail: string; lat: number; lng: number }
// 지도 문화행사 층에서 누른 행사 하나(글자는 텍스트로만 그린다 · link · image 는 http(s) 만 남긴다)
export interface EventInfo { name: string; category: string; venue: string; date: string; free: boolean | null; fee: string | null; link: string | null; image: string | null; lat: number; lng: number }
// 날씨 한 줄(웹 map/sky_weather.mts WeatherTalk 와 같은 칸 — 그 파일은 서버 주소 모듈을 끌고 와 글로 둔다)
export type WeatherSaid = string | { text: string; mark: 'bold' };
export interface WeatherTalk { icon: 'sun' | 'cloud' | 'rain' | 'snow' | 'bolt'; said: WeatherSaid[]; tip: string | null }
// 타고 가기 카드 단추 하나(웹 app_bridge RideAct 와 같다)
export type RideAct =
  | { act: 'close' | 'detour' | 'follow' | 'played' }
  | { act: 'answer'; value: 'rode' | 'not_rode' }
  | { act: 'fix'; value: RideFixAct }
  | { act: 'pick'; value: string };
// 지도 카메라(viewChanged · restoreView) — 웹 app_bridge MapCamera 와 같다
export interface MapCamera { lat: number; lng: number; zoom: number; pitch: number; bearing: number }
export interface BusSelection { kind: string; id: string }
// 칸은 web/ui/app_bridge.mts ThemeState · PrefsState · SkyState 와 같다
export type ThemeChoice = 'auto' | 'light' | 'dark';
export interface ThemeState { choice: ThemeChoice; theme: 'light' | 'dark'; note: string }
// events 는 행사 층을 아는 지도만 준다(옛 지도에는 없다 — 스위치를 숨긴다) · funPlaces 는 즐길 곳 층을 아는 지도만(2026-12-22 더하기만 · 같은 규칙) · crowd 는 혼잡도 층을 아는 지도만(2026-12-01 더하기만 · 같은 규칙) · shadows 는 해 그림자 켜고 끄기를 아는 지도만(2026-12-13 더하기만 · 같은 규칙)
// devTools: 개발자 회원의 값인가(2026-12-29 더하기만) — rideLogDeveloper on 뒤 저장된 절전 · 미리 짓기를 적용하고 true. false · 없음(옛 지도)이면 일반 값이고 지도가 setPref prebuild · saver 를 듣지 않는다
export interface PrefsState { devTools?: boolean; prebuild: boolean; saver: boolean; speed: number; speedNote: string; events?: boolean; funPlaces?: boolean; crowd?: boolean; shadows?: boolean }
export interface SkyMotion { clouds: string | null; fall: string | null; trainSpeed: number }
export interface SkyState { layers: { back: string; sun: string; front: string }; temp: string | null; sunset: string; sunrise: string; night: boolean; label: string | null; motion: SkyMotion }

// /api/route 응답 plans[] 한 개 — 앱은 칸을 고치지 않고 그대로 지도에 넘긴다(검사는 지도 쪽)
export type RoutePlan = { legs: unknown[] } & Record<string, unknown>;

// ready.ride(2026-11-30 syung-fe 더하기만): 지도가 다시 뜰 때 웹이 기기에 적어 둔 타고 가기(localStorage subway-ride)를 이어 가면 그 목적지 · 경로.
// 칸이 없는 옛 지도는 null 과 같다(이어 가는 것이 없다)
export interface ResumedRide { to: string; plan: RoutePlan }

// 앱 → 지도
export type AppCommand =
  | { type: 'showRoute'; plan: RoutePlan; padding?: { bottom?: number; right?: number } }
  | { type: 'clearRoute' }
  | { type: 'focusStation'; id: number; zoom?: number }
  | { type: 'setMode'; mode: string }
  // 메뉴를 열고 닫을 때(그래야 기온 · 날씨 글이 온다)
  | { type: 'skyOpen'; open: boolean }
  | { type: 'setTheme'; choice: ThemeChoice }
  // 지금 시트 높이(화면 px) — 따라가기 · 경로 맞추기가 이만큼 위로 잡는다
  | { type: 'setPadding'; bottom: number }
  // 화면 가장자리 안전 영역(화면 px · 2026-12-09 더하기만 · version 2 그대로): Android 웹뷰는 env(safe-area-inset-*) 가 0 이라 앱이 넘긴다 — 웹 syung.css --safe-*
  | { type: 'setInsets'; top: number; bottom: number; left: number; right: number }
  | { type: 'setPref'; key: 'prebuild' | 'saver' | 'events' | 'funPlaces' | 'crowd' | 'shadows'; value: boolean }
  | { type: 'setPref'; key: 'speed'; value: number }
  // 행사 핀 분류 거르기(전체 = 'all') · 지도를 한 점으로 옮기기(zoom 기본 15) · 지금 지도 위치 묻기(답 'view')
  | { type: 'setEventKind'; kind: EventKind }
  // 명소 점 묶음 거르기(2026-12-23 더하기만 · version 2 그대로): 명소 탭에서 고른 묶음만 지도에. 끄면 지도가 스스로 'all' 로 돌아간다
  | { type: 'setSightGroup'; group: SightGroup }
  // 가게 종류 거르기(2026-12-17 더하기만 · version 2 그대로): 그 종류만 이름표 · 건물 가게 목록에 · null = 전체. 종류를 주면 지도가 행사를 끈다(prefsChanged 로 온다). 지도는 켤 때마다 null 이라 ready 뒤 다시 보낸다
  | { type: 'setShopKind'; kind: ShopKind | null }
  | { type: 'focusPoint'; lat: number; lng: number; zoom?: number }
  | { type: 'askView' }
  // 죽었다 다시 뜬 지도를 보던 자리 · 모드로(2026-12-17 더하기만 · version 2 그대로): ready 뒤 맨 먼저 한 번(mapSpot.ts)
  | ({ type: 'restoreView'; mode: string } & MapCamera)
  // 「지도에서 고르기」 가운데 핀(2026-12-10 더하기만 · version 2 그대로): on 이면 웹이 지도 보이는 가운데(setPadding 반영)에 길찾기 장소 핀을 고정해 그리고, off 면 지운다 — 고른 자리는 askView 로 묻는다
  | { type: 'centerPin'; on: boolean }
  // 길찾기 고른 곳 새싹이(2026-12-04 더하기만 · version 2 그대로): 좌표가 있으면 그 자리에 · 없으면 지움(웹 길찾기 setPlaceMarker 와 같은 그림 — 지도 방향을 따라 돈다)
  | { type: 'placeMarker'; lat?: number; lng?: number }
  // 건물 가게 목록 닫기(2026-12-17 더하기만 · version 2 그대로 · 칸 없음): 앱이 다른 시트를 열거나 안드로이드 뒤로 — 안 열려 있으면 웹이 조용히 무시한다
  | { type: 'closeShops' }
  // 타고 가기: 지금 showRoute 한 경로로 출발(to = 목적지 이름 · from = 출발 이름, 2026-12-03 더하기만 · 선택 칸 — 개발자 타고 가기 기록의 start 에 싣는다) · 카드 단추
  | { type: 'rideBegin'; to: string; from?: string }
  | ({ type: 'rideAct' } & RideAct)
  // 타고 가기 도착 맞추기(2026-12-04 더하기만 · version 2 그대로 · 칸 없음): 잠금 화면 Live Activity 를 서버가 이미 「슝 도착!」으로 끝냈다 —
  // 웹은 타고 가는 중이면 단계 · 위치 · 시각과 상관없이 바로 도착으로 넘기고, 아니면 조용히 무시한다(두 번 올 수 있다)
  | { type: 'rideArrived' }
  // 개발자 타고 가기 기록(2026-12-03 더하기만): 개발자 회원인가(알 때만 · ready 때 · 바뀔 때) · rideLogSend 를 보낸 HTTP 상태(연결 실패는 0)
  | { type: 'rideLogDeveloper'; on: boolean }
  | { type: 'rideLogSent'; id: string; status: number }
  // 위치 동의 철회(2026-12-17 더하기만 · version 2 그대로 · 칸 없음): 웹이 아직 보내지 않은 개발자 기록의 좌표를 비운다. 모르는 옛 지도는 error unknown_type 으로 답하고 앱은 콘솔에만 적는다
  | { type: 'forgetHere' }
  // 폰이 향한 쪽(진북 0 · 화면 위쪽 · 시계 방향 도, null = 모름)과 정확도(± 도) — 앱이 묶어 바뀔 때만 보낸다(usePhoneHeading)
  // 안드로이드는 방향 모듈(DeviceHeadingModule.kt)이 같은 모양을 지도 웹뷰에 직접 넣는다(0.1° 넘게 바뀔 때 · 16ms 간격 — RN 을 거치지 않음 · 못 넣을 때만 이 다리로)
  // pitch(2026-12-18 7단계 더하기만): 폰 앞뒤 기울기 0~180도(0 평평 · 90 세움 · null = 모름) — heading 이 null 이면 칸을 뺀다. 지도 돌리기가 켜진 동안 지도 기울기가 따라간다
  // at(2026-12-20 10단계 더하기만): 센서가 그 값을 잰 시각(유닉스 ms) — 측정 상자를 켠 동안만 싣는다(iOS 는 앱 JS 가 받은 때)
  | { type: 'heading'; heading: number | null; accuracy: number | null; pitch?: number | null; at?: number | null }
  // 폰 방향으로 지도 돌리기 켜기 · 끄기. 방향이나 위치를 모르면 안 켜지고 지도가 on:false 로 답한다
  | { type: 'headingUp'; on: boolean }
  // 측정 상자(2026-12-20 10단계 더하기만 · version 2 그대로): on 이면 지도 왼쪽 아래 숫자 상자 · 켠 동안 1초마다 다시 보낸다 —
  // sensor = 지난 1초 방향 센서 간격 ms(n = 받은 수 · from 'sensor' 안드로이드 센서 시각 · 'js' 앱 JS 가 받은 때) · hz = 화면 주사율. 옛 지도는 unknown_type
  | { type: 'measure'; on: boolean; sensor?: MeasureSensor | null; hz?: number | null }
  | SheetCommand;

export interface MeasureSensor { avg: number; p90: number; max: number; n: number; from: 'sensor' | 'js' }

// rideBegin 하나 — 출발 이름은 화면에 보인 그대로 싣고, 비었으면 칸을 빼 옛 모양과 같게 둔다
export function rideBeginCommand(to: string, from: string): AppCommand {
  const start = from.trim();
  return start ? { type: 'rideBegin', to, from: start } : { type: 'rideBegin', to };
}

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isString);

function stationOf(value: unknown): StationInfo | null {
  if (!isRecord(value)) return null;
  const { id, name, lines, lat, lon } = value;
  if (!isNumber(id) || !isString(name) || !isStringList(lines) || !isNumber(lat) || !isNumber(lon)) return null;
  return { id, name, lines, lat, lon };
}

function trainOf(value: unknown): TrainInfo | null {
  if (!isRecord(value)) return null;
  const { id, line, trainNo, station, destination, direction, status, express, last, receivedAt } = value;
  const texts = [id, line, trainNo, station, destination, direction, status];
  if (!texts.every(isString) || typeof express !== 'boolean' || typeof last !== 'boolean') return null;
  if (receivedAt !== null && !isString(receivedAt)) return null;
  return {
    id: String(id), line: String(line), trainNo: String(trainNo), station: String(station), destination: String(destination),
    direction: String(direction), status: String(status), express, last, receivedAt,
  };
}

const isColors = (value: unknown): value is LineColors => isRecord(value) && Object.values(value).every(isString);

function updateOf(data: Fields): TrainUpdate | null {
  const { id, dest, now, raw, ride } = data;
  if (!isString(id) || !isString(dest) || !isString(now) || !isRecord(raw) || (ride !== null && !isRecord(ride))) return null;
  return data as unknown as TrainUpdate;   // raw · ride 속 칸은 지도가 만든 값 그대로 그린다(글자로만 쓴다)
}

function busOf(type: 'busTap' | 'busUpdate', data: Fields): MapMessage | null {
  const { view, selection } = data;
  if (!isRecord(view) || (view.kind !== 'stop' && view.kind !== 'route')) return null;
  if (!isRecord(selection) || !isString(selection.kind) || !isString(selection.id)) return null;
  return { type, view: view as unknown as BusSheetView, selection: { kind: selection.kind, id: selection.id } };
}

const webUrl = (value: unknown): string | null => (isString(value) && /^https?:\/\//i.test(value) ? value : null);
function eventOf(value: unknown): EventInfo | null {
  if (!isRecord(value)) return null;
  const { name, category, venue, date, free, fee, link, image, lat, lng } = value;
  if (!isNumber(lat) || !isNumber(lng)) return null;
  if (!isString(name) || !isString(category) || !isString(venue) || !isString(date)) return null;
  if ((free !== null && free !== undefined && typeof free !== 'boolean') || (fee !== null && fee !== undefined && !isString(fee))) return null;
  return { name, category, venue, date, free: free ?? null, fee: fee ?? null, link: webUrl(link), image: webUrl(image), lat, lng };
}
// 이름은 한국어 원문(번역은 앱이 id 로 찾는다) · 사진이 없으면 빈 글
function funPlaceOf(value: unknown): FunPlaceInfo | null {
  if (!isRecord(value)) return null;
  const { id, kind, name, thumbnail, lat, lng } = value;
  if (!isString(id) || !isString(kind) || !isString(name) || !isNumber(lat) || !isNumber(lng)) return null;
  return { id, kind, name, thumbnail: webUrl(thumbnail) ?? '', lat, lng };
}

const isNullableString = (value: unknown): value is string | null => value === null || isString(value);
function themeOf(value: unknown): ThemeState | null {
  if (!isRecord(value) || !isString(value.note)) return null;
  const { choice, theme, note } = value;
  if ((choice !== 'auto' && choice !== 'light' && choice !== 'dark') || (theme !== 'light' && theme !== 'dark')) return null;
  return { choice, theme, note };
}
function prefsOf(value: unknown): PrefsState | null {
  if (!isRecord(value)) return null;
  const { devTools, prebuild, saver, speed, speedNote, events, funPlaces, crowd, shadows } = value;
  if (typeof prebuild !== 'boolean' || typeof saver !== 'boolean' || !isNumber(speed) || !isString(speedNote)) return null;
  if (devTools !== undefined && typeof devTools !== 'boolean') return null;
  if (events !== undefined && typeof events !== 'boolean') return null;
  if (funPlaces !== undefined && typeof funPlaces !== 'boolean') return null;
  if (crowd !== undefined && typeof crowd !== 'boolean') return null;
  if (shadows !== undefined && typeof shadows !== 'boolean') return null;
  return { prebuild, saver, speed, speedNote, ...(devTools === undefined ? {} : { devTools }), ...(events === undefined ? {} : { events }), ...(funPlaces === undefined ? {} : { funPlaces }), ...(crowd === undefined ? {} : { crowd }), ...(shadows === undefined ? {} : { shadows }) };
}
function skyOf(value: Record<string, unknown>): SkyState | null {
  const { layers, temp, sunset, sunrise, night, label, motion } = value;
  if (!isRecord(layers) || !isString(layers.back) || !isString(layers.sun) || !isString(layers.front)) return null;
  if (!isNullableString(temp) || !isString(sunset) || !isString(sunrise) || typeof night !== 'boolean' || !isNullableString(label)) return null;
  if (!isRecord(motion) || !isNullableString(motion.clouds) || !isNullableString(motion.fall) || !isNumber(motion.trainSpeed)) return null;
  return {
    layers: { back: layers.back, sun: layers.sun, front: layers.front }, temp, sunset, sunrise, night, label,
    motion: { clouds: motion.clouds, fall: motion.fall, trainSpeed: motion.trainSpeed },
  };
}

// 모양이 틀리면 이어 가는 타고 가기가 없는 것으로 본다(앱이 평소처럼 경로를 다시 그린다)
function resumedOf(value: unknown): ResumedRide | null {
  if (!isRecord(value) || !isString(value.to) || !isRecord(value.plan) || !Array.isArray(value.plan.legs)) return null;
  return { to: value.to, plan: value.plan as RoutePlan };
}

// 다시 찾은 걷는 길 — 모양이 틀리면 없는 것으로(옛 길로 셈한다)
function readWalkAgain(value: unknown): RideWalkAgain | null {
  if (!isRecord(value) || !isNumber(value.seconds) || !isNumber(value.metres) || !Array.isArray(value.path) || value.path.length < 2) return null;
  const path = value.path.filter((spot: unknown): spot is [number, number] => Array.isArray(spot) && spot.length === 2 && isNumber(spot[0]) && isNumber(spot[1]));
  return path.length === value.path.length ? { seconds: value.seconds, metres: value.metres, path } : null;
}

// 지도 진단 사건 — 오류 · 슝 API 실패만(그 밖 k 는 버린다). 글자 수 · 쿼리 떼기는 기록기(src/diag/rules.ts)가 다시 한다
function diagEventOf(value: unknown): MapDiagEvent | null {
  if (!isRecord(value)) return null;
  if (value.k === 'error' && isString(value.msg)) return { k: 'error', msg: value.msg, ...(isString(value.stack) ? { stack: value.stack } : {}) };
  if (value.k === 'net' && isString(value.path) && isNumber(value.status) && isNumber(value.ms)) return { k: 'net', path: value.path, status: value.status, ms: value.ms };
  return null;
}

// 웹뷰 onMessage 의 글자 하나 → 지도 메시지. 모양이 틀리면 null(버린다 — 지도 쪽 버그는 개발 중 콘솔로 본다)
export function parseMapMessage(text: string): MapMessage | null {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return null; }
  if (!isRecord(data) || !isString(data.type)) return null;
  switch (data.type) {
    case 'ready':
      if (!isNumber(data.version) || !isString(data.mode) || !isStringList(data.modes)) return null;
      return { type: 'ready', version: data.version, mode: data.mode, modes: data.modes, colors: isColors(data.colors) ? data.colors : {}, theme: themeOf(data.theme), prefs: prefsOf(data.prefs), ride: resumedOf(data.ride) };
    case 'stationTap': {
      const station = stationOf(data.station);
      return station ? { type: 'stationTap', station } : null;
    }
    case 'trainTap': {
      const train = trainOf(data.train);
      return train ? { type: 'trainTap', train } : null;
    }
    case 'modeChanged':
      return isString(data.mode) ? { type: 'modeChanged', mode: data.mode } : null;
    case 'error': {
      if (!isString(data.code) || !isString(data.message)) return null;
      return { type: 'error', code: data.code, message: data.message, ...(isString(data.request) ? { request: data.request } : {}) };
    }
    case 'trainUpdate': {
      const update = updateOf(data);
      return update ? { type: 'trainUpdate', update } : null;
    }
    case 'trainGone':
      return isString(data.id) ? { type: 'trainGone', id: data.id } : null;
    case 'busTap': case 'busUpdate':
      return busOf(data.type, data);
    case 'busClosed':
      return { type: 'busClosed' };
    case 'shopsOpened': case 'shopsClosed': case 'mapTap':
      return { type: data.type };
    case 'eventTap': {
      const event = eventOf(data.event);
      return event ? { type: 'eventTap', event } : null;
    }
    case 'funPlaceTap': {
      const place = funPlaceOf(data.place);
      return place && Array.isArray(data.others) ? { type: 'funPlaceTap', place, others: data.others.flatMap((other: unknown) => funPlaceOf(other) ?? []) } : null;
    }
    case 'rideCard': {
      if (data.view === null) return { type: 'rideCard', view: null };
      const view = data.view;
      if (!isRecord(view) || !isString(view.title) || !isString(view.sub) || !isString(view.image) || typeof view.detour !== 'boolean' || typeof view.flip !== 'boolean' || typeof view.following !== 'boolean') return null;
      return { type: 'rideCard', view: view as unknown as RideCardView };   // info · fix · arrival · dev 속 칸은 지도가 만든 값 그대로 글자로만 그린다
    }
    case 'rideLeg': {
      if (data.now === null) return { type: 'rideLeg', now: null };
      const now = data.now;
      if (!isRecord(now) || !isNumber(now.leg) || !Number.isInteger(now.leg) || now.leg < 0 || (now.trainNo !== null && !isString(now.trainNo))) return null;
      const step = RIDE_STEPS.find((item) => item === now.step);
      const walk = readWalkAgain(now.walk);
      return step ? { type: 'rideLeg', now: { leg: now.leg, step, trainNo: now.trainNo, alightAt: isNumber(now.alightAt) ? now.alightAt : null, ...(walk ? { walk } : {}) } } : null;
    }
    case 'rideBusStops': {
      const { stops } = data;
      if (!Array.isArray(stops) || !stops.every((row) => row === null || (Array.isArray(row) && row.every(isString)))) return null;
      return { type: 'rideBusStops', stops: stops as (string[] | null)[] };
    }
    case 'rideLogSend': {
      // events 속 칸은 서버가 검사한다(앱은 고치지 않고 그대로 싣는다)
      const { id, events } = data;
      if (!isString(id) || !id || !Array.isArray(events) || !events.every(isRecord)) return null;
      return { type: 'rideLogSend', id, events };
    }
    case 'rideSky': {
      const { at, talk } = data;
      if (!Array.isArray(at) || !isNumber(at[0]) || !isNumber(at[1])) return null;
      if (talk !== null && (!isRecord(talk) || !Array.isArray(talk.said) || !isString(talk.icon))) return null;
      return { type: 'rideSky', at: [at[0], at[1]], talk: talk as WeatherTalk | null };
    }
    case 'view':
      return isNumber(data.lat) && isNumber(data.lng) && isNumber(data.zoom) ? { type: 'view', lat: data.lat, lng: data.lng, zoom: data.zoom } : null;
    case 'viewChanged': {
      const { lat, lng, zoom, pitch, bearing } = data;
      if (!isNumber(lat) || !isNumber(lng) || !isNumber(zoom) || !isNumber(pitch) || !isNumber(bearing)) return null;
      return { type: 'viewChanged', lat, lng, zoom, pitch, bearing };
    }
    case 'mapLongPress': {
      const { lat, lng } = data;
      if (!isNumber(lat) || !isNumber(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
      return { type: 'mapLongPress', lat, lng };
    }
    case 'themeChanged': {
      const { type: _type, ...rest } = data;
      const theme = themeOf(rest);
      return theme ? { type: 'themeChanged', theme } : null;
    }
    case 'prefsChanged': {
      const prefs = prefsOf(data.prefs);
      return prefs ? { type: 'prefsChanged', prefs } : null;
    }
    case 'sky': {
      const sky = skyOf(data);
      return sky ? { type: 'sky', sky } : null;
    }
    case 'followChanged':
      return isNullableString(data.id) ? { type: 'followChanged', id: data.id } : null;
    case 'rideChanged':
      return typeof data.riding === 'boolean' && isNullableString(data.id) && isString(data.text) ? { type: 'rideChanged', riding: data.riding, id: data.id, text: data.text } : null;
    case 'headingUp':
      return typeof data.on === 'boolean' ? { type: 'headingUp', on: data.on } : null;
    case 'diagBeat':
      return isNumber(data.at) ? { type: 'diagBeat', at: data.at } : null;
    case 'diagEvent': {
      const event = diagEventOf(data.event);
      return event ? { type: 'diagEvent', event } : null;
    }
    case 'status':
      return isNumber(data.zoom) ? { type: 'status', zoom: data.zoom } : null;
    default:
      return null;
  }
}
