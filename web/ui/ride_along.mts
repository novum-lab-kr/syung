// 타고 가기(「이 길로 출발」 뒤): 카드 한 장이 경로 순서대로 걷기 → 기다리기 → 타기 → … → 「슝 도착!」.
// 셈 · 글은 lib/ride-along.mts, 카드 그리기는 components/ride_card.tsx(본체가 drawRideCard 로 넘긴다).
// 위치는 출발한 동안만 휴대폰 안에서 비교하고 서버로 보내지 않는다(내 위치 단추가 꺼져 있었으면 켰다가 끝날 때 끈다).
// 땅 위: 내 위치로 진행 · 지하철: 탄 열차(짐작 — 지도에서 같은 노선 열차를 누르면 그 열차로 바로잡기)의 실시간 위치로 · 위치도 열차도 없으면 시각으로.
// 버스: 기다리는 동안은 정류장 도착(남은 시간)과 노선 버스 위치(곧 올 차가 정류장에 들어오면 탄 것 · 승강장 시간 전이면 놓침 — 2026-11-07 사용자 결정),
// 탄 뒤에는 내 위치와 남은 정거장으로 · 탄 차는 슝 실시간 위치 대신 내 위치에 그린다(버스 안 GPS 가 더 정확 — 2026-11-07 사용자 결정)
import { lineName, stationName, tr, withLang } from '../i18n/index.mts';
import { noteSpot, placeLabel } from '../lib/place-name.mts';
import { loadPlaceNames } from '../lib/place-book.mts';
import { serverUrl } from '../lib/server_url.mts';
import { nextTurn } from '../lib/walk_turns.mts';   // 걷는 동안의 다음 회전(본체가 같은 단계에서 요청)
import type { RideAlertSink } from './ride_alerts.mts';
import {
  BAD_FIX_M, BOARD_GIVE_UP_MS, NEAR_HOLD_MS, NEAR_M, OFF_M, WALK_OFF_M, RUN_S, STATION_ACCESS_S, catchFromS, ringSwapAhead,
  arrivalFits, arrivedEarly, mapArrived, stillComing, ringEnded, ringSuccessor, RING_SWAP_STATION, catchable, rideAlerts, rideList, transferList, arriveOutcome, boardNow, characterOf, leftBehind, nearBoarding, nearestM, pickedArrived, doneParts, doneSub, rideEndSpot, leftStation, legOverByTime, walkOverByTime, measuredPace, metres, onPath, onPathFrom, pickedLeft, offFixes, rideOver, rideAhead, ridePickable, ridePlanProblem, rideShare, rideSteps, rideStops, shouldReroute, rideSub, rideTalk, stayedFixes, rideTitle, reached, splitPath, stopsLeft, stopsLeftByTime,
  transferS, waitText, waitTitle, boardWalkS, walkLeftM, walkLeftS, walkLengthM, walkPaceRatio, walkSub, walkTitle, rideFixView, rideTrainSpots, boardedPick,
  type LngLat, type RideFixAct, type RideBusLeg, type RideCardView, type RideWhere, type RideLeg, type RideStep, type RideTrainLeg,
} from '../lib/ride-along.mts';
import { gotOff, offTrainFixes } from '../lib/ride-along.mts';   // 내림 판정(위치로 · 2026-11-26 중화)
import { ALIGHT_STALE_MS, alightMs, clockMs, clockText, nextAlightMs, rideLegState, walkGoalMs, type AlightNews, type RideLegState } from '../lib/ride-along.mts';   // 앱에 넘기는 지금 자리(2026-12-01)
import { RIDE_NO_LOCATION_SAY } from '../lib/ride-along.mts';   // 위치 없이 따라갈 때 한 줄(2026-12-03)
import { waitNote, type WaitNoteInput } from '../lib/ride-along.mts';   // 개발자 기록의 기다리기 판정 근거 한 줄(2026-12-03)
import { boardingAway, walkStepJudge, waitStillHere, type BoardingSpot } from '../lib/ride-along.mts';   // 걷기 · 기다리기 판정(앱 잠금 중 판정과 같이 씀 · 2026-12-08)
import type { RideAnswer, RideLog, RideLogInfo } from '../user/dev_ride_log.mts';   // 타입만(개발자 기록기는 user/account 가 개발자일 때만 받는다)
import type { RideSaved } from '../lib/ride_resume.mts';
import { markLocationPress } from '../user/location_consent.mts';

// /api/live?arrivals= 한 줄(server/services/live.py index_arrivals — 이 파일이 읽는 칸)
export interface RideArrival { line:string; direction:string; destination?:string | null; trainNo?:string | null; eta:number | null; message:string; receivedAt:string | null }
interface RidePlanLike { id:string; seq:readonly { id:number }[]; cum:readonly number[]; t?:{ destination?:string } }
interface GeolocateLike { trigger():boolean; _watchState:string; on(type:'geolocate', listener:(event:{ coords:GeolocationCoordinates }) => void):unknown }
interface CameraMap {
  getZoom():number; isMoving():boolean; project(spot:[number, number]):{ x:number; y:number }; getContainer():{ clientWidth:number; clientHeight:number };
  easeTo(options:{ center:[number, number]; zoom?:number; padding:{ top:number; bottom:number; left:number; right:number }; duration:number }):unknown;
  jumpTo(options:{ center:{ lng:number; lat:number }; padding:{ top:number; bottom:number; left:number; right:number } }):unknown;
  getPadding():{ bottom?:number };
  on(type:'movestart', listener:(event:{ originalEvent?:unknown }) => void):unknown;
}
export interface RideCardActionsLike { close():void; detour():void; follow():void; played():void; answer(value:RideAnswer):void; fix(act:RideFixAct):void; pick(id:string):void }
export interface RideAlongDeps {
  // trainRenamed: 2호선 성수에서 번호가 바뀌어 지도에서 뺀 옛 번호 → 새 번호(trains/live_feed ringRenames · 열차 id `노선:번호` — 없으면 null)
  trainRenamed?:(id:string) => string | null;
  map:CameraMap; geolocate:GeolocateLike; planner:{ plans:readonly RidePlanLike[]; alightNews?:(plan:never) => AlightNews | null; hopSeconds?:(line:string, from:number, to:number) => number | null };
  // 실시간 열차 자료를 실제로 받은 때(ms — trains/live_feed freshAt · 오래됐으면 내릴 역 시각을 셈하지 않는다). 없으면 셈하지 않는다
  feedFreshAt?:() => number; trainPose:(plan:never) => { dist:number }; trainLngLat:(plan:never) => { lng:number; lat:number };
  arrivalRank:(row:never) => number; byId:ReadonlyMap<number, { lat:number; lon:number; name:string }>; animFrame:(() => void)[];
  drawRideCard:(host:HTMLElement, view:RideCardView | null, actions:RideCardActionsLike) => void;
  look:() => string | null | undefined; walked:(leg:number, cut:{ done:LngLat[]; rest:LngLat[] } | null) => void;
  // arrived: 「슝 도착!」 카드의 ✕(목적지에 닿은 뒤) — 길찾기를 다 끝낸다 · false 는 타는 도중 ✕(경로는 아래 막대로 남긴다)
  ended:(arrived:boolean) => void; detour:() => void;
  // 걷는 길에서 벗어남: 지금 위치 → 그 걷는 구간(plan.legs[index])의 끝까지 걷기만 다시 찾아 그 구간만 바꾼 경로(lib/journey-ui reroute — 탈 것은 그대로).
  // 못 찾으면 null · use() 는 그 경로를 지도 · 아래 막대에 둔다
  reroute:(spot:LngLat, plan:RidePlan, index:number) => Promise<{ plan:RidePlan; use():void } | null>;
  // 시트의 다른 따라가기(열차 · 버스 — ui/sheet.mts following · followBus): 켜져 있으면 타고 가기 카메라가 비키고, 「다시 따라가기」는 그쪽을 끈다
  otherFollow:{ active():boolean; stop():void };
  // 역의 모든 출구 좌표(본체가 받은 /exits.json — 역 번호 → 출구들 · 아직 못 받았거나 없으면 [])
  exitsOf:(stationId:number) => readonly LngLat[];
  // 버스 구간에서 내 위치의 지금 정류장 · 다음 정류장(bus/layer journeyStopAt — 버스 층이 없거나 노선을 못 맞추면 null · now null = 아직 탄 정류장 다음을 못 지남)
  busStopAt:(leg:RideBusLeg, spot:LngLat, share:number | null) => { now:string | null; next:string | null } | null;
  // 버스 기다리기 · 타기(bus/layer journeyBoard · journeyArrivals · journeyApproach · journeyAtStop · rideWith — 버스 층이 없으면 모두 null)
  bus:{
    // routeId '' + routeName: 서울 자료에 없는 노선(광역 등) — 도착만 이름으로 받고 곧 올 차 · 탄 차는 모른다
    board(leg:RideBusLeg):{ routeId:string; stopId:string; arsId:string | null; routeName?:string } | null;
    arrivals(arsId:string, routeId:string, routeName:string | null):Promise<number[] | null>;
    approach(routeId:string, stopId:string, skip:ReadonlySet<string>):string | null;
    atStop(vehicleId:string, stopId:string):boolean | null;
    // riding: 버스를 타는 단계인지 — 타는 동안은 탄 차를 놓쳐도(vehicleId null) 내 위치 캐릭터를 계속 숨긴다(2026-11-08 사용자 결정)
    ride(vehicleId:string | null, spot:LngLat | null, riding:boolean):void;
    // 기다리거나 타는 버스 노선(서울 노선 id — 버스 구간을 떠나면 null): 지도에서 다른 노선 · 정류장을 눌러도 이 노선 실시간은 계속 받는다
    watch(routeId:string | null):void;
    // 타고 가기 동안 버스 정류장 기둥은 내 경로의 것만(2026-11-10 사용자 결정 — 배터리 · bus/layer setRouteOnly). 그만두면 false
    routeOnly?(on:boolean):void;
  };
  // 알림(ui/ride_alerts — 앱 예약 · 브라우저 알림. 못 쓰면 없음): 지금 구간의 알림 때를 그릴 때마다 넘기고, 그만두면 비운다
  alerts?:RideAlertSink | null;
  // 열차가 그 역을 떠날 때(지도 예측 단계 — 1970 기준 ms · 예측에 그 역이 없으면 null)
  trainLeaves?:(plan:never, stationId:number) => number | null;
  // 타고 가기 기록기(user/dev_ride_log — 로그인과 상관없이 본체가 만든다 · 앱 지도 모드 · 받기 전이면 없고 그때는 아무것도 기록하지 않는다)
  devLog?:() => RideLog | null;
  // 카드를 웹이 그리지 않을 때(앱 지도 모드 — 카드는 앱이 그린다) 카메라가 비울 아래 높이(px). null 이면 웹 카드 높이
  cardPad?:() => number | null;
  // 위치를 덜 정확하게 · 드물게 받기(true) / 원래대로(false) — 본체가 내 위치 단추의 watch 를 다시 건다. 없으면 바꾸지 않는다
  gpsLowPower?:(on:boolean) => void;
  // 탄 열차를 따라가는 동안 이름표를 서서히 나타내지 않기(true) / 원래대로(false) — 카메라가 움직일 때마다 0.3초씩 지도를 프레임마다 다시 그렸다. 없으면 바꾸지 않는다
  quietLabels?:(on:boolean) => void;
  // 탄 동안 정보 화면이 지도를 덮었다 · 걷혔다 — 본체가 그동안 지도 다시 그리기를 멈춘다
  infoScreen?:(on:boolean) => void;
  // 정보 화면의 역 목록: 버스 구간의 정류장 이름 차례대로(bus/layer journeyStops — 못 맞추면 null = 그 구간은 한 줄) · 노선 색(본체 colors — 없으면 회색)
  busStops?:(leg:RideBusLeg) => string[] | null;
  lineColor?:(line:string) => string | undefined;
  // 이어 가기(lib/ride_resume): 단계 · 붙든 열차 같은 이어 갈 칸이 바뀔 때마다 그 값 · 끝나면(그만둠 · 도착) null — 본체가 기기에 적는다. 없으면 적지 않는다
  remember?:(ride:RideProgress | null) => void;
  // 지금 자리(구간 차례 · 단계 · 붙든 열차 — lib/ride-along rideLegState)를 그릴 때마다 · 끝나면 null — 본체가 앱 다리로 넘긴다(바뀔 때만 보내기는 다리가). 없으면 넘기지 않는다
  legState?:(state:RideLegState | null) => void;
  // 위치를 못 쓰게 됨(동의 취소 · 위치 권한 거부 — 본체가 알린다): 타는 중이면 새싹이가 「위치 없이 시간표로 따라가요」 한 줄. 듣는 함수를 넘겨 받는다
  locationRefused?:(listener:() => void) => void;
}
// 이어 가기에 적는 것(웹 길찾기 검색은 본체가 붙인다)
export type RideProgress = Omit<RideSaved, 'journey'>;
export interface RidePlan { arrives:string; legs:readonly unknown[] }

// ARRIVALS_STALE: 곧 올 열차 목록을 이만큼 못 새로 받으면 없는 것처럼(탈 시각으로)
// BUS_ARRIVALS_MS: 버스 정류장 도착은 서버가 하루 장부로 아껴 받는 자료라 정류장 시트(30초)와 같게 · BUS_MISS_MS: 놓친 버스가 아직 남은 도착 목록에서 그 버스로 볼 창
const BUS_ARRIVALS_MS = 30000, BUS_MISS_MS = 30000;
const TICK_MS = 1000, ARRIVALS_MS = 20000, ARRIVALS_STALE_MS = ARRIVALS_MS * 3, FIX_FRESH_MS = 30000;
// 화면이 숨은 동안 tick 간격 — 판정 · 알림 예약은 이어 가되 1초마다 돌지 않는다(배터리)
const HIDDEN_TICK_MS = 5000;
// 짧게 숨음(shortHide): 이 안이면 숨기 전 · 숨은 동안 위치를 믿는다(2026-12-13 ③ — 운영 숨김 약 10초 · 4분 숨으면 시각으로 끝내는 2026-12-08 결정 A 사이에서 고른 값)
const SHORT_HIDE_MS = 60000;
// 타는 중 → 걷기 되돌림(④): 걷는 길 위 같은 자리(오차 안)에 이만큼 머문 위치가 둘 넘게 와야 — 탄 뒤 처음 받은 위치 하나로는 되감지 않는다(선로가 걷는 길과 나란하면 열차 안 위치도 길 위다 · 2026-12-13 리뷰).
//  움직이는 열차는 30초면 수백 m 가서 같은 자리에 못 남는다
const WALK_BACK_HOLD_MS = 30000;
const FOLLOW_ZOOM = 16, RIDE_ZOOM = 15, FOLLOW_EASE = 0.25;
// 걷기 · 기다리기: 내 위치가 화면(카드 위 칸)의 가장자리 이 몫 안으로 들어왔을 때만 카메라를 옮긴다(위치마다 옮기면 1초에 0.6초씩 지도를 다시 그렸다 — 배터리, 2026-11-25 사용자 추천안 B)
const EDGE_SHARE = 0.2;

export function createRideAlong({trainRenamed = () => null, feedFreshAt = () => 0, map, geolocate, planner, trainPose, trainLngLat, arrivalRank, byId, animFrame, drawRideCard, look, walked, ended, detour, reroute, otherFollow, exitsOf, busStopAt, bus, devLog = () => null, alerts = null, trainLeaves, gpsLowPower = () => {}, quietLabels = () => {}, infoScreen = () => {}, busStops = () => null, lineColor = () => undefined, cardPad = () => null, remember = () => {}, legState = () => {}, locationRefused = () => {}}:RideAlongDeps) {
  const host = document.createElement('div');
  host.className = 'rg-host';
  document.body.append(host);

  type Ride = {
    legs:RideLeg[]; arrives:string; toName:string; steps:RideStep[]; at:number; startedMs:number; turn:number;
    // offFixes: 걷는 길에서 연달아 벗어난 위치 수 · rerouting: 길을 다시 찾는 중 · reroutedAt: 지난번 다시 찾은 때(ms, 0 = 아직) · detour: 다시 못 찾아 「다른 길 찾기 ›」
    nearSince:number; offFixes:number; rerouting:boolean; reroutedAt:number; detour:boolean; track:{ t:number; at:number }[];
    train:string | null; zeroSince:number; arrivals:RideArrival[] | null; arrivalsFor:number; leftM:number; waitFrom:{ s:number; at:number };
    // picked: 곧 올 목록에서 걸어서 탈 수 있어 고른 열차 · due: 그 열차가 올 때(ms) · arrivalsAt: 목록을 마지막으로 받은 때
    picked:string | null; pickedSaw:boolean; ringPick:string | null; due:{ trainNo:string; atMs:number } | null; arrivalsAt:number;
    // missed: 승강장 시간 전에 들어와 놓친 열차 번호(곧 올 열차 줄에서 빼고 다음 열차를 고른다)
    missed:Set<string>;
    // guessed: missed 가운데 슝이 남은 초 · 지도 예측만 보고 놓친 것으로 짐작한 열차(늦은 줄일 수 있어 새 줄이 아직 안 왔다고 하면 되살린다 — stillComing)
    guessed:Set<string>;
    // stayed: 탄 열차는 다음 역에 갔는데 내 위치가 탄 역에 그대로인 위치 수 · backed: 그래서 기다리기로 되돌아왔다(탈 시각으로는 다시 넘기지 않는다)
    stayed:number; backed:boolean;
    // waitByTime: 이 기다리기는 위치가 아니라 계획 시각으로 걷기를 끝내 들어왔다(위치가 없었거나 화면이 숨은 동안) — 화면이 보이는 채 받은 위치가 탈 역에서 멀면 걷기로 되돌린다(backToWalk)
    waitByTime:boolean;
    // 버스 기다리기: board 탈 정류장 · etas 그 노선 버스가 올 때(ms) · etasAt 받은 때 · car 지켜보는 곧 올 차 · missedAt 놓친 때(0 = 없음)
    // ridden: 탄 차(정류장에 들어온 그 차 — 모르면 null · 지도에서 내 위치에 그린다)
    busBoard:{ routeId:string; stopId:string; arsId:string | null; routeName?:string } | null; etas:number[] | null; etasAt:number; car:string | null; missedAt:number; ridden:string | null;
    // busAt: 버스 구간 길(leg.path) 위 지난 자리(m) — 고리 노선에서 앞으로만 찾는다(onPathFrom)
    busAt:number;
    // busFrom: 이 버스 기다리기에서 버스 길 위로 처음 본 자리(m) · 그 위치의 차례(fixSeq) — 차를 못 봤으면 그 뒤 다른 때 받은 위치가 길을 따라 나아가야 탄 것(한 점은 길 위에 서 있는 것과 못 가른다 · 2026-12-13 리뷰)
    busFrom:{ at:number; seq:number } | null;
    // walkBack: 타는 중에 바로 앞 걷는 길 위(탈 곳에서 먼 곳)에서 머물기 시작한 위치 · 받은 때 · 오차 m — 그 자리에 측정 오차 안으로 머문 위치가 WALK_BACK_HOLD_MS 뒤에도 와야 걷기로 되돌린다(rideBackToWalk · 2026-12-13 리뷰)
    walkBack:{ leg:number; spot:LngLat; t:number; accuracy:number } | null;
    // boardedMs: 지금 탄 구간에 탄 때(내림 준비 알림의 계획 시각 — 0 = 아직)
    boardedMs:number;
    // settled: 지하철을 탄 뒤 탄 역에 남겨졌는지(leftWithoutMe)는 더 볼 것이 없다 — 위치를 덜 정확하게 받아도 된다(gpsMode)
    settled:boolean;
    // 바로잡기(2026-11-26 사용자 결정 A+B): undo 슝이 스스로 놓침으로 되돌린 열차 id(「아니에요, 탔어요」로 다시 탄다 — null = 묻지 않는다) · choosing 지도에서 탄 열차를 고르는 중(「다른 열차」)
    undo:string | null; choosing:boolean;
  };
  let ride:Ride | null = null, timer:ReturnType<typeof setInterval> | 0 = 0, arrivalsTimer:ReturnType<typeof setInterval> | 0 = 0, busTimer:ReturnType<typeof setInterval> | 0 = 0;
  // fix.newAt: 좌표가 바뀐 위치를 마지막으로 받은 때 — 지하에서 브라우저가 마지막 위치를 그대로 다시 주면 t 만 늘고 newAt 은 그대로(2026-11-26 사용자 결정 A)
  let fix:{ spot:LngLat; t:number; newAt:number; accuracy:number } | null = null, following = true, turnedOn = false, cam:{ lng:number; lat:number } | null = null, camAt = 0, camKey = '';

  const step = () => ride ? ride.steps[ride.at]! : null;
  const legAt = (index:number) => ride?.legs[index];
  const freshFix = () => fix && Date.now() - fix.t < FIX_FRESH_MS ? fix.spot : null;
  // 카메라를 옮길 내 위치: 위치를 받는 중이면 마지막 위치(앱 위치 대역은 5 m 움직여야 새로 준다 — 서 있으면 30초가 지나도 그 자리다 · 2026-12-02),
  //  꺼져 있었으면 30초 안의 것만. fixWatch: fix 가 지금 켜진 위치 받기에서 왔나(타고 가기가 켠 위치 받기의 첫 위치 전에는 꺼 두기 전의 옛 위치다)
  let fixWatch = false;
  // fixSeq: 새 위치(같은 좌표 되풀이 아님)를 받을 때마다 하나씩 — 「다른 때 받은 위치」를 가린다(busMoved)
  let fixSeq = 0;
  let noLocation = false;   // 이번 타고 가기에서 위치를 못 쓰게 됐다(위치가 다시 오면 풀린다)
  locationRefused(() => { if (!ride || noLocation) return; noLocation = true; draw(); });
  const knownFix = () => fix && fixWatch && geolocate._watchState !== 'OFF' ? fix.spot : freshFix();
  // 짧게 숨음(2026-12-13 사용자 결정 ③): 화면이 숨은 지 SHORT_HIDE_MS 안 — 숨기 전 서 있던 위치 · 숨은 동안 받은 위치를 보이는 동안처럼 믿는다
  //  (운영 11:06:33 약 10초 숨은 사이 숨은 tick 하나가 출발지에 서 있는데 걷기 → 버스 → 다음 걷기를 계획 시각으로 한 번에 넘겼다). 오래 숨으면 예전대로 시각(화면 끄고 걸어가 타는 경우 · 2026-12-08 결정 A)
  const shortHide = () => document.hidden && Date.now() - hiddenAt < SHORT_HIDE_MS;
  // 새 위치가 끊긴 것이 「서 있음」인가(걷기를 시각으로 끝내지 않는다 — tick): 화면이 보이거나 짧게 숨었고 · 위치 받기가 꺼지거나 오류가 아니다
  //  위치를 아직 한 번도 못 받았어도(첫 위치를 기다리는 중) 서 있음 — 시각으로 끝내지 않는다(2026-12-13 사용자 결정 ①). 거부 · 꺼짐 · 오류면 시각
  const standingStill = () => !noLocation && (!document.hidden || shortHide()) && geolocate._watchState !== 'OFF' && !geolocate._watchState.endsWith('ERROR');
  // 판정에 쓸 내 자리: 서 있음이면 켜진 위치 받기에서 받은 마지막 위치(오래됐어도), 아니면 30초 안 위치(모르면 null) · 오차 m 와 같이
  const heldFix = ():{ spot:LngLat; accuracy:number } | null => fix && ((standingStill() && fixWatch) || Date.now() - fix.t < FIX_FRESH_MS) ? fix : null;
  // 출발 · 이어 가기 때 옮긴 자리(위치가 아직 없을 때의 걷는 길 처음 — 그 단계 동안만 · repad 가 새 패딩으로 다시 맞춘다)
  let aim:{ at:number; spot:LngLat } | null = null;
  // 내림 판정(2026-11-26 — 중화에서 내렸는데 계속 열차를 따라감): 지금 타는 구간 · 열차마다 따로 센다(구간 · 열차가 바뀌면 처음부터)
  //  sawLeg: 탄 열차 예측에 이 구간 역이 보인 적 있다(rideOver) · offFixes: 내릴 역에서 열차와 떨어진 새 위치 수(offTrainFixes) · fewest: 보여 준 가장 적은 남은 정거장
  //  ringSeen: 탄 2호선 열차 예측이 성수에서 끝난 때 지도에 있던 같은 노선 열차(null = 아직 안 끝남 — ringEnded · 그 밖의 새 번호를 이어 탈 열차로 고르는 중)
  //  ringDone: 성수에서 이어 탄 열차(한 구간에 한 번만 바꾼다)
  //  arriveMs: 탄 열차로 셈한 내릴 역 시각(ms · null = 아직 한 번도 못 셈함 — 계획 시각을 보인다 · 그 뒤로는 못 셈해도 마지막 값)
  let alight = {key: '', sawLeg: false, offFixes: 0, fewest: Infinity, ringSeen: null as Set<string> | null, ringDone: false, arriveMs: null as number | null};
  // 지금 걷기를 시작한 때(위치 없이 시각으로 끝낼 때 — walkOverByTime · tick 이 그 걷기를 처음 본 때)
  let walkAt = {key: '', ms: 0};
  const walkSince = (nowMs:number) => { const key = ride ? `${ride.startedMs}:${ride.at}` : ''; if (walkAt.key !== key) walkAt = {key, ms: nowMs}; return walkAt.ms; };
  const alightOf = () => {
    const key = ride ? `${ride.startedMs}:${ride.at}:${ride.train ?? ''}` : '';
    if (alight.key !== key) alight = {key, sawLeg: false, offFixes: 0, fewest: Infinity, ringSeen: null, ringDone: false, arriveMs: null};
    return alight;
  };
  // 마지막 걷기의 목적지 도착 시각(ms · 앱 다리 · 공유로 — 카드의 남은 걷기와 같은 셈). 서 있으면 카드의 분이 그대로라 시각이 밀리고, 위치가 끊기면 마지막 값.
  //  legs: 이 값을 셈한 길 — 길을 다시 찾으면(rerouteFrom) 새 배열이라 새로 셈한다
  let goal = {key: '', legs: null as RideLeg[] | null, ms: null as number | null};
  function walkGoal(index:number):number | null {
    if (!ride) return null;
    const key = `${ride.startedMs}:${ride.at}`;
    if (goal.key !== key || goal.legs !== ride.legs) goal = {key, legs: ride.legs, ms: null};
    if (goal.ms !== null && !freshFix() && !standingStill()) return goal.ms;
    const fresh = walkGoalMs(ride.legs, index, ride.leftM, measuredPace(ride.track), Date.now());
    if (fresh !== null) goal.ms = goal.ms === null ? fresh : nextAlightMs(goal.ms, fresh);
    return goal.ms;
  }
  // 마지막 걷기면 목적지 시각(walkGoal) · 타는 중(지하철)이면 내릴 역 시각을 새로 셈한다 — 낼 수 없으면 앞 값 그대로. 셈한 적 있으면 그 시각(ms), 아니면 null
  //  live: 지금 앱에 · 서버에 넘겨도 되는 값인가(화면이 보이고 자료가 새것) — 아니면 서버가 셈하게 null 을 보낸다
  function alightClock():{ ms:number | null; live:boolean } {
    const current = step(), leg = current?.kind === 'ride' ? legAt(current.leg) : null;
    if (current?.kind === 'walk') return {ms: walkGoal(current.leg), live: true};
    if (!ride || leg?.type !== 'ride') return {ms: null, live: false};
    const state = alightOf(), nowMs = Date.now(), live = !document.hidden && nowMs - feedFreshAt() <= ALIGHT_STALE_MS;
    const plan = live ? planOf(ride.train) : null, news = plan && planner.alightNews?.(plan as never);
    const fresh = news ? alightMs(news, leg.stations, (from, to) => planner.hopSeconds?.(leg.line, from, to) ?? null, nowMs) : null;
    if (fresh !== null) state.arriveMs = nextAlightMs(state.arriveMs ?? clockMs(leg.arrives, nowMs), fresh);
    return {ms: state.arriveMs, live};
  }
  // 도착 자리(지도 속 도착 표시 · 도착 때 카메라)
  const endSpot = ():LngLat | null => ride ? rideEndSpot(ride.legs, id => { const station = byId.get(id); return station ? [station.lon, station.lat] : null; }) : null;
  const planOf = (id:string | null) => id ? planner.plans.find(plan => plan.id === id) ?? null : null;
  const trackOf = (plan:RidePlanLike) => ({seqIds: plan.seq.map(station => station.id), cum: plan.cum, dist: trainPose(plan as never).dist});
  // 같은 노선 열차 모두의 진행(정보 화면 목록의 다른 열차 · 「탔어요」 자동 선택 — 방향은 lib 가 가린다)
  const lineTracks = (leg:RideTrainLeg) => planner.plans.filter(plan => plan.id.startsWith(`${leg.line}:`)).map(plan => ({id: plan.id, track: trackOf(plan)}));
  // 카드 높이만큼 아래를 비워 내 위치 · 열차가 말풍선(접혔으면 「…」) 위에 오게
  const pad = () => { const app = cardPad(); if (app !== null) return {top: 0, bottom: app, left: 0, right: 0}; const card = host.querySelector('.rg-talk, .rg-mini'); return {top: 0, bottom: card ? Math.max(0, innerHeight - card.getBoundingClientRect().top) : 0, left: 0, right: 0}; };

  // ---- 위치: 내 위치 단추(GeolocateControl)의 위치를 같이 받는다. 꺼져 있었으면 켜고 끝날 때 끈다
  // 출발 전에 받은 위치도 30초 안이면 쓴다(같은 자리면 다시 오지 않는다)
  geolocate.on('geolocate', event => {
    if (ride) devLog()?.gps(event.coords);   // 개발자 기록: 흐린 위치도 그대로(지하에서 어떻게 흐려지는지 보려고)
    if (event.coords.accuracy > BAD_FIX_M) return;
    const spot:LngLat = [event.coords.longitude, event.coords.latitude], nowMs = Date.now();
    const repeat = !!fix && fix.spot[0] === spot[0] && fix.spot[1] === spot[1];
    fix = {spot, t: nowMs, newAt: repeat ? fix!.newAt : nowMs, accuracy: event.coords.accuracy};
    fixWatch = true;
    noLocation = false;
    if (!repeat) fixSeq++;
    if (!ride) return;
    offTrack(fix.spot);
    // 같은 좌표 되풀이는 새 위치가 아니다(2026-11-26 사용자 결정 A · ①): 붙든 동안 열차를 따라갔는지 · 탄 뒤 탄 역에 남았는지 셀 거리가 없다
    //  지하에서 같은 좌표만 오는데 진짜로 못 탄 경우는 사용자가 「못 탔어요」로 바로잡는다
    // 「탐」 뒤에도 탈 곳에서 먼 걷는 길 위에 그대로면 걷기로(④ — 탄 것으로 보는 leftWithoutMe 의 settled 보다 먼저)
    //  되돌림 후보 위치(걷는 길 위 먼 곳)는 탄 역을 벗어난 위치로 치지 않는다 — settled 가 서면 머물러도 되돌리지 못한다
    const walkBack = !repeat && (!document.hidden || shortHide()) && rideBackToWalk(fix.spot, event.coords.accuracy);
    if (!repeat && !walkBack) leftWithoutMe(fix.spot);
    if (!repeat) offTrain(fix.spot);
    // 화면이 보이는 채 받은 위치 · 짧게 숨은 동안 받은 위치만(오래 숨은 동안 받은 위치는 그 뒤 움직였을 수 있다 — 2026-12-08 사용자 결정 「걷기로 되돌리기」 · 2026-12-13 ③)
    if (!document.hidden || shortHide()) backToWalk(fix.spot, event.coords.accuracy);
    tick();
    const current = step();
    if (following && current && current.kind !== 'done' && !(current.kind === 'ride' && legAt(current.leg)?.type === 'ride') && !infoOn && nearEdge(fix.spot)) map.easeTo({center: [...fix.spot], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 600});
  });
  // 내 위치가 보이는 칸(카드 위)의 가장자리 쪽이거나 밖인가 · 줌이 따라가기 줌보다 멀면(내 위치가 작게 보인다) 옮긴다
  function nearEdge(spot:LngLat):boolean {
    if (map.getZoom() < FOLLOW_ZOOM) return true;
    const {x, y} = map.project([spot[0], spot[1]]), box = map.getContainer(), width = box.clientWidth, height = box.clientHeight - pad().bottom;
    return x < width * EDGE_SHARE || x > width * (1 - EDGE_SHARE) || y < height * EDGE_SHARE || y > height * (1 - EDGE_SHARE);
  }
  const locate = () => { if (geolocate._watchState === 'OFF') { turnedOn = true; fixWatch = false; geolocate.trigger(); } };
  const unlocate = () => {
    if (!turnedOn) return;
    turnedOn = false;
    for (let tries = 0; tries < 3 && geolocate._watchState !== 'OFF'; tries++) geolocate.trigger();   // 한쪽으로 끈 지도(BACKGROUND)는 한 번 더 눌러야 꺼진다
  };
  // 손으로 지도를 움직이면 따라가기를 멈추고 「다시 따라가기」
  map.on('movestart', event => { if (ride && event.originalEvent && following) { following = false; draw(); } });

  // 지하철을 타는 동안 지도가 따라갈 열차가 있는가(탄 열차가 지도 목록에 있을 때만). 본체가 시트 따라가기 루프(ui/sheet.mts followLoop) · 열차 층(trains/draw.mts)에
  // 이 값을 넘겨 루프를 돌린다 — 아래 animFrame 콜백은 그 루프가 부른다(루프는 시트 따라가기 · 롤코 · 버스일 때만 돌아, 이 값이 없으면 콜백이 한 번도 안 불린다 — 2026-11-04 운영)
  const followingTrain = ():boolean => { const current = step(); return !!ride && following && !infoOn && !ride.choosing && current?.kind === 'ride' && legAt(current.leg)?.type === 'ride' && !!planOf(ride.train); };
  // 시트에서 다른 열차 · 버스 따라가기를 고르면 손으로 움직였을 때와 같게 끈다(카드에 「다시 따라가기」). 프레임에서(같은 프레임에 둘 다 jumpTo 하면 뒤인 이쪽이
  // 덮어 버린다 — Codex 리뷰 2026-11-04)와 1초 tick 에서(고른 열차가 역에 서 있으면 프레임 루프가 안 돌아 카드가 안 바뀌었다 — 2026-11-04 로컬 확인) 본다
  const yieldToOther = ():boolean => { if (!ride || !following || !otherFollow.active()) return false; following = false; draw(); return true; };
  // 지하철을 타는 동안: 탄 열차를 말풍선 위 가운데에(시트 따라가기처럼 부드럽게 · 같은 자리면 건너뛴다)
  animFrame.push(() => {
    if (!ride || !following || yieldToOther()) return;
    if (!followingTrain() || map.isMoving()) return;
    const spot = trainLngLat(planOf(ride.train) as never), now = performance.now();
    const fresh = !cam;   // 따라가기를 새로 잡았다 — 여백도 바로 맞춘다
    if (!cam || now - camAt > 1000) cam = {lng: spot.lng, lat: spot.lat};
    else { const share = 1 - Math.exp(-(now - camAt) / 1000 / FOLLOW_EASE); cam = {lng: cam.lng + (spot.lng - cam.lng) * share, lat: cam.lat + (spot.lat - cam.lat) * share}; }
    camAt = now;
    const padding = pad(), key = `${cam.lng.toFixed(7)},${cam.lat.toFixed(7)}`;
    // 말풍선 높이가 바뀌었다(접기 · 펼치기): 여백을 한 번에 바꾸면 지도가 한 프레임에 70px 쯤 튄다(2026-12-17) — 앱 카드 높이(본체 setPadding)와 같은 300ms 로 옮긴다.
    //  옮기는 동안은 map.isMoving 이라 이 콜백이 쉬고, 끝나면 새 여백으로 이어 따라간다
    if (!fresh && Math.abs(padding.bottom - (map.getPadding().bottom ?? 0)) > 0.5) { camKey = key; labelMode(); map.easeTo({center: [cam.lng, cam.lat], padding, duration: 300}); return; }
    if (key === camKey) return;
    camKey = key;
    labelMode();
    map.jumpTo({center: cam, padding});
  });

  // ---- 기다리는 역의 곧 올 열차(같은 노선 · 같은 방향)
  async function loadArrivals(index:number) {
    const leg = legAt(index);
    if (!ride || leg?.type !== 'ride' || !leg.direction) return;   // 방향을 모르는 구간(서버가 null — 9호선 등)은 곧 올 열차를 고를 수 없어 걷는 시간만
    const mine = ride;
    try {
      const response = await fetch(serverUrl(`./api/live?arrivals=${encodeURIComponent(leg.from.replace(/\([^)]*\)/g, ''))}`), withLang({cache: 'no-store'}));
      const answer = await response.json() as { arrivals?:RideArrival[] };
      if (ride !== mine || mine.steps[mine.at]?.kind !== 'wait') return;
      // 같은 노선 · 방향이고 내릴 역까지 가는 열차만(앞 종착 · 다른 지선 빼기 — 지도에 있는 열차는 예측 차례로)
      const seqOf = (row:RideArrival) => row.trainNo ? planOf(`${leg.line}:${row.trainNo}`)?.seq.map(station => station.id) ?? null : null;
      mine.arrivals = (answer.arrivals ?? []).filter(row => arrivalFits(row, leg, seqOf(row), id => byId.get(id)?.name));
      mine.arrivalsFor = index; mine.arrivalsAt = Date.now();
      draw();
    } catch { /* 다음 차례에 다시 */ }
  }
  // 길찾기가 알려 준 실시간 열차(trainNo)가 첫 짐작 — 곧 올 열차를 받으면 걸어서 탈 수 있는 첫 열차로 바꾼다
  const guessTrain = (index:number) => { const leg = legAt(index); return leg?.type === 'ride' && leg.trainNo ? `${leg.line}:${leg.trainNo}` : null; };
  const arrivalSecs = () => ride?.arrivals?.filter(row => !row.trainNo || !ride!.missed.has(row.trainNo)).map(row => ({row, s: arrivalRank(row as never)})).sort((first, second) => first.s - second.s) ?? null;
  // 놓친 열차가 줄에 아직 있나(카드를 「다음 열차」 글로)
  const missedShown = () => !!ride?.arrivals?.some(row => !!row.trainNo && ride!.missed.has(row.trainNo));

  // ---- 버스를 기다리는 정류장의 그 노선 도착(정류장 번호가 없는 가상 정류장 · 노선을 못 맞추면 받지 않는다 — 걷는 시간만)
  async function loadBusArrivals(index:number) {
    const leg = legAt(index), board = ride?.busBoard;
    if (!ride || leg?.type !== 'bus' || !board?.arsId) return;
    const mine = ride, times = await bus.arrivals(board.arsId, board.routeId, board.routeName ?? null);
    const current = mine.steps[mine.at];
    if (ride !== mine || current?.kind !== 'wait' || current.leg !== index || !times) return;
    mine.etas = times; mine.etasAt = Date.now();
    draw();
  }
  // 카드에 쓸 남은 초(놓친 버스는 그 뒤 30초 안에 오던 것으로 보고 뺀다 — 도착 자료에 차 번호가 없다)
  const busEtaSecs = (nowMs:number):number[] | null => ride?.etas?.filter(at => !ride!.missedAt || at > ride!.missedAt + BUS_MISS_MS).map(at => Math.max(0, (at - nowMs) / 1000)) ?? null;

  // 기다리기 카드가 뜬 순간 타는 곳까지 걷는 시간(초): 갈아타기는 환승 시간, 걸어온 길 끝이면 남은 길 + 승강장, 그 밖은 승강장까지만
  function walkFromS(index:number):number {
    const leg = legAt(index), previous = legAt(index - 1);
    if (!ride || !leg) return 0;
    if (previous?.type === 'ride' && leg.type === 'ride') return transferS(previous, leg);
    if (previous?.type === 'walk') return boardWalkS(ride.legs, index - 1, ride.leftM, walkPaceRatio(ride.legs, index - 1, measuredPace(ride.track)));
    return leg.type === 'ride' ? STATION_ACCESS_S : 0;
  }
  // 지금 남은 걷기: 카드가 뜬 뒤로 걸은 만큼 줄어든다(타는 곳에 닿은 뒤 들어오는 열차를 탈 열차로 고를 수 있게)
  const waitWalkS = () => ride ? Math.max(0, ride.waitFrom.s - (Date.now() - ride.waitFrom.at) / 1000) : 0;
  // since: 걷는 시간을 셀 때부터(위치가 끊겨 넘기면 마지막 위치를 받은 때 — 그 뒤 걸은 만큼 이미 줄어 있다)
  const startWait = (index:number, since = Date.now()) => { if (ride) ride.waitFrom = {s: walkFromS(index), at: since}; };
  const startBusWait = (index:number) => {
    const leg = legAt(index);
    if (!ride || leg?.type !== 'bus') return;
    Object.assign(ride, {busBoard: bus.board(leg), etas: null, etasAt: 0, car: null, missedAt: 0, ridden: null, busAt: 0, busFrom: null});
    bus.watch(ride.busBoard?.routeId || null);
    loadBusArrivals(index);
  };

  // ---- 한 걸음 나아가기(구간이 끝났다)
  function advance(waitSince?:number) {
    if (!ride) return;
    const was = step(), boardedMs = Date.now();
    if (was?.kind === 'walk') walked(was.leg + 1, null);
    ride.at = Math.min(ride.steps.length - 1, ride.at + 1);
    ride.turn++; ride.nearSince = 0; ride.offFixes = 0; ride.detour = false; ride.zeroSince = 0;
    ride.picked = null; ride.pickedSaw = false; ride.due = null; ride.arrivalsAt = 0; ride.missed = new Set(); ride.stayed = 0; ride.backed = false; ride.waitByTime = false; ride.settled = false; ride.undo = null; ride.choosing = false;
    if (was?.kind === 'ride') { ride.ridden = null; bus.ride(null, null, false); bus.watch(null); }   // 내린 버스는 다시 실시간 위치로
    const now = step()!;
    if (now.kind === 'wait' && legAt(now.leg)?.type === 'bus') startBusWait(now.leg);
    // 탄 차: 지켜보던 차가 정류장에 들어와 있을 때만(내 위치로 넘어왔는데 그 차가 아직 오기 전이면 다른 차를 탄 것 — 모름)
    if (now.kind === 'ride' && legAt(now.leg)?.type === 'bus') ride.ridden = ride.car && ride.busBoard && bus.atStop(ride.car, ride.busBoard.stopId) ? ride.car : null;
    if (now.kind === 'ride') ride.boardedMs = boardedMs;
    // 탔다: 걷기 · 기다리기 중에 지도를 끌어 꺼진 따라가기를 되살린다(타는 내내 「다시 따라가기」가 남고 지도가 열차로 안 가던 것 — 2026-11-26 운영)
    //  시트 따라가기가 켜져 있으면 yieldToOther 가 다음 프레임에 다시 끈다
    if (now.kind === 'ride') { following = true; camKey = ''; }
    if (now.kind === 'walk') { ride.track = []; ride.leftM = walkLengthM(legAt(now.leg)); }
    if (now.kind === 'wait') startWait(now.leg, waitSince);
    if (now.kind === 'wait' && legAt(now.leg)?.type === 'ride') { ride.arrivals = null; ride.train = guessTrain(now.leg); loadArrivals(now.leg); }
    if (now.kind === 'ride') {
      const leg = legAt(now.leg);
      if (leg?.type === 'ride') { const plan = planOf(ride.train); if (plan && following) map.easeTo({center: [trainLngLat(plan as never).lng, trainLngLat(plan as never).lat], zoom: RIDE_ZOOM, padding: pad(), duration: 700}); }
    }
    const spot = freshFix();
    if (following && spot && now.kind !== 'ride' && now.kind !== 'done') map.easeTo({center: [...spot], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 600});
    if (now.kind === 'done') {
      logArrived();
      stopTimers(); unlocate();
      // 화면이 숨겨진 동안 도착이면 연기 · 닫힘 시간을 다시 보일 때로 미룬다(아래 visibilitychange — 30초 뒤 돌아오면 이미 닫혀 연기를 못 보던 것 · 2026-12-03 사용자 「돌아오면 다시 틀기」)
      if (document.hidden) arrivalHeld = true;
      else doneTimer = setTimeout(() => actions.close(), DONE_CLOSE_MS);   // 도착 연기를 못 틀면(말풍선) 15초 뒤 사용자가 닫은 것과 같은 길로 끝낸다(먼저 닫으면 stop 이 지운다 · 연기가 끝나면 played 가 5초로 바꾼다)
      // 도착: 카메라를 도착 자리로(도착 표시가 화면에 보이게 — 모르면 내 위치) · 그 뒤 위치가 와도 따라가지 않는다(위 geolocate)
      const end = endSpot() ?? spot;
      if (end) map.easeTo({center: [...end], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 800});
    }
    cam = null;
    draw();
  }

  // ---- 걷는 길에서 벗어남: 위치를 받을 때마다 센다(1초 tick 은 같은 위치를 여러 번 보니 세지 않는다). 20m 넘게 연달아 3번이면 지금 위치에서 다시 찾는다
  function offTrack(spot:LngLat) {
    const current = step(), leg = current?.kind === 'walk' ? legAt(current.leg) : null;
    if (!ride || leg?.type !== 'walk' || !leg.path || leg.path.length < 2) return;
    ride.offFixes = offFixes(ride.offFixes, onPath(spot, leg.path).off);
    if (!ride.offFixes) ride.detour = false;
    if (shouldReroute({offFixes: ride.offFixes, busy: ride.rerouting, nowMs: Date.now(), lastMs: ride.reroutedAt})) rerouteFrom(spot);
  }
  // 새 걷기가 오면 시트 없이 그 걷는 구간만 바꿔 같은 단계를 이어 간다(나머지 구간 · 탈 열차 · 버스는 그대로). 못 찾으면(길 없음 · 연결 · 터무니없는 답)
  // 지금 길 그대로 「다른 길 찾기 ›」. 그 사이 걷기가 끝났거나 그만뒀으면 버린다
  async function rerouteFrom(spot:LngLat) {
    const mine = ride!, at = mine.at, index = (mine.steps[at] as { leg:number }).leg;
    mine.rerouting = true;
    const found = await reroute(spot, {arrives: mine.arrives, legs: mine.legs}, index).catch(() => null);
    mine.rerouting = false; mine.reroutedAt = Date.now();
    if (ride !== mine || mine.at !== at) return;
    if (!found || found.plan.legs.length !== mine.legs.length) { mine.detour = true; draw(); return; }
    found.use();
    mine.turn++;
    const legs = found.plan.legs as RideLeg[];
    Object.assign(mine, {legs, arrives: found.plan.arrives, steps: rideSteps(legs), nearSince: 0, offFixes: 0, detour: false, track: [], leftM: walkLengthM(legs[index])});
    cam = null;
    const now = freshFix();
    if (following && now) map.easeTo({center: [...now], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 600});
    draw();
  }

  // ---- 지하철을 탄 것으로 넘겼는데 열차만 떠남: 위치를 받을 때마다 센다(offTrack 처럼). 탄 열차가 다음 역에 닿았는데 내 위치가 탄 역에 연달아 3번이면
  // 그 열차를 놓친 것으로 보고 같은 구간의 기다리기로 되돌린다(승강장은 이미 닿았으니 걷기 0 · 놓친 열차는 빼고 다음 열차 — 2026-11-10 사용자 「안 탔는데 탄 걸로」)
  function leftWithoutMe(spot:LngLat) {
    const current = step();
    if (!ride || current?.kind !== 'ride') return;
    const leg = legAt(current.leg);
    if (leg?.type !== 'ride') return;
    const plan = planOf(ride.train), {stationM, exitM} = boardingAway(spot, boardingOf(leg)), atBoarding = nearBoarding({goalM: Infinity, stationM, exitM});
    if (stationM !== null && !atBoarding) ride.settled = true;   // 탄 역을 벗어난 좋은 위치(BAD_FIX_M 안) — 열차에 탔다
    ride.stayed = stayedFixes(ride.stayed, plan ? trackOf(plan) : null, leg.stations[1], atBoarding);
    if (!leftBehind(ride.stayed)) return;
    backToWait(leg, current.leg, true);
  }
  // 타는 중(지하철): 내릴 역에서 탄 열차와 떨어진 새 위치를 센다 — 연달아 3번이면 tick 이 내린 것으로 넘긴다(gotOff)
  const trainAway = (spot:LngLat, train:{ lng:number; lat:number }) => metres(spot, [train.lng, train.lat]);
  function offTrain(spot:LngLat) {
    const current = step();
    if (!ride || current?.kind !== 'ride') return;
    const leg = legAt(current.leg);
    if (leg?.type !== 'ride') return;
    const toId = leg.stations[leg.stations.length - 1], station = toId === undefined ? null : byId.get(toId), plan = planOf(ride.train);
    const state = alightOf();
    state.offFixes = offTrainFixes(state.offFixes, {stationM: station ? metres(spot, [station.lon, station.lat]) : null, exitM: toId === undefined ? null : nearestM(spot, exitsOf(toId)),
      trainM: plan ? trainAway(spot, trainLngLat(plan as never)) : null});
  }
  // 타는 중 → 같은 구간의 기다리기로 되돌림(슝이 탄 역에 남은 것을 봤을 때 · 사용자가 「못 탔어요」를 눌렀을 때). 탄 열차는 빼고 다음 열차
  //  guessed: 슝이 스스로 되돌림 — 「아니에요, 탔어요」로 물을 수 있게 그 열차를 남긴다(사용자가 누른 것이면 묻지 않는다)
  function backToWait(leg:RideTrainLeg, index:number, guessed:boolean) {
    if (!ride) return;
    const train = ride.train, trainNo = train ? train.slice(leg.line.length + 1) : null;
    ride.at--; ride.turn++;
    Object.assign(ride, {stayed: 0, backed: true, nearSince: 0, zeroSince: 0, picked: null, pickedSaw: false, due: null, train: null, missed: new Set(trainNo ? [trainNo] : []), guessed: new Set(), waitFrom: {s: 0, at: Date.now()}, settled: false,
      undo: guessed ? train : null, choosing: false});
    loadArrivals(index);
    cam = null;
    const spot = freshFix();
    if (following && spot) map.easeTo({center: [...spot], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 600});
    draw();
  }

  // 기다리기 → 바로 앞 걷기로 되돌림(2026-12-08 사용자 결정 「걷기로 되돌리기」): 계획 시각으로 걷기를 끝내 기다리기에 들어왔는데(화면이 숨은 동안 · 위치 없음)
  //  화면이 보이는 채 받은 위치가 탈 역에서 멀면(farFromBoarding) 아직 걷는 중 — 기다리기의 남은 걷기를 시계로 깎다 0 이 되면 서 있는 채 「탐」으로 넘어갔다(먹골 600 m 앞).
  //  걷기로 돌아가면 남은 길은 다음 tick 이 지금 위치에서 다시 재고, 화면이 보이는 동안은 standingStill 이 시각으로 끝내지 않는다. 지하철 구간만(버스 정류장은 boardingAway 가 모른다)
  function backToWalk(spot:LngLat, accuracy:number) {
    const current = step();
    if (!ride || current?.kind !== 'wait' || !ride.waitByTime) return;
    const leg = legAt(current.leg), previous = legAt(current.leg - 1), back = ride.steps[ride.at - 1];
    if (leg?.type !== 'ride' || previous?.type !== 'walk' || (previous.path?.length ?? 0) < 2 || back?.kind !== 'walk' || back.leg !== current.leg - 1) return;
    const path = previous.path!;
    if (waitStillHere(spot, path[path.length - 1]!, boardingOf(leg), accuracy)) return;
    ride.at--; ride.turn++;
    Object.assign(ride, {waitByTime: false, nearSince: 0, offFixes: 0, detour: false, track: [], zeroSince: 0, arrivals: null, arrivalsFor: -1, picked: null, pickedSaw: false, ringPick: null, due: null, arrivalsAt: 0,
      train: null, missed: new Set(), guessed: new Set(), undo: null, choosing: false});
    cam = null;
    draw();
  }

  // 다음 구간이 지하철이면 그 탈 역 한가운데 · 모든 출구(거리는 lib boardingAway — 모르면 null)
  function boardingOf(next:RideLeg | undefined):BoardingSpot | null {
    const stationId = next?.type === 'ride' ? next.stations[0] : undefined;
    if (stationId === undefined) return null;
    const station = byId.get(stationId);
    return {station: station ? [station.lon, station.lat] : null, exits: exitsOf(stationId)};
  }

  // 탈 곳 자리: 지하철은 역(boardingOf), 버스는 버스 길 처음(정류장 — 출구 없음)
  const boardingSpot = (leg:RideLeg | undefined):BoardingSpot | null => leg?.type === 'bus' ? (leg.path[0] ? {station: leg.path[0], exits: []} : null) : boardingOf(leg);
  // 탈 곳으로 가는 길 끝: 바로 앞 걷기 길 끝(정한 출구) — 없으면 탈 곳 자리 그대로
  const boardingGoal = (index:number):LngLat => {
    const previous = legAt(index - 1), path = previous?.type === 'walk' ? previous.path ?? [] : [];
    return path[path.length - 1] ?? boardingSpot(legAt(index))?.station ?? [0, 0];
  };
  // 타는 중 → 바로 앞 걷기로 되돌림(2026-12-13 사용자 결정 ④): 열차 · 버스를 탄 것으로 넘겼는데(시각 · 숨은 동안) 받은 위치가 탈 곳에서 멀고
  //  바로 앞 걷는 길 위(오차만큼 넓혀 WALK_OFF_M)면 아직 걷는 중 — 타고 간 사람은 선로 · 버스 길 쪽에 있다. 탄 곳을 벗어난 위치를 이미 봤으면(settled) 되돌리지 않는다
  //  위치 하나로는 되감지 않는다 — 같은 자리에 WALK_BACK_HOLD_MS 넘게 머문 위치가 와야(2026-12-13 리뷰).
  //  「같은 자리」는 머물기 시작한 위치에서 GPS 측정 오차(두 위치 오차 중 큰 것) 안 — 걷는 길 위인지 보는 거리(WALK_OFF_M + 오차)와 따로 본다.
  //  오차를 넘게 움직였으면 거기서 다시 센다(걷는 길과 나란한 선로를 천천히 가는 열차가 WALK_OFF_M 안에서 30초를 채워 되감겼다 · 2026-12-13 리뷰 2)
  //  돌려주는 값: 이 위치가 되돌림 후보(걷는 길 위 먼 곳)였나 — 그러면 탄 역을 벗어난 위치로 보지 않는다(leftWithoutMe 의 settled 를 세우지 않는다)
  function rideBackToWalk(spot:LngLat, accuracy:number):boolean {
    const current = step();
    if (!ride || current?.kind !== 'ride' || ride.settled) return false;
    if (!walkBackCandidate(current.leg, spot, accuracy)) { ride.walkBack = null; return false; }
    const anchor = ride.walkBack, nowMs = Date.now();
    if (!anchor || anchor.leg !== current.leg || metres(spot, anchor.spot) > Math.max(accuracy, anchor.accuracy)) { ride.walkBack = {leg: current.leg, spot, t: nowMs, accuracy}; return true; }
    if (nowMs - anchor.t < WALK_BACK_HOLD_MS) return true;
    const leg = legAt(current.leg)!, previous = legAt(current.leg - 1);
    if (previous?.type !== 'walk') return true;
    if (leg.type === 'bus') { ride.ridden = null; bus.ride(null, null, false); }
    ride.at -= 2; ride.turn++;
    Object.assign(ride, {waitByTime: false, nearSince: 0, offFixes: 0, detour: false, track: [], zeroSince: 0, arrivals: null, arrivalsFor: -1, picked: null, pickedSaw: false, ringPick: null, due: null, arrivalsAt: 0,
      train: null, missed: new Set(), guessed: new Set(), undo: null, choosing: false, stayed: 0, backed: false, boardedMs: 0, busBoard: null, car: null, busAt: 0, busFrom: null, walkBack: null, leftM: walkLengthM(previous)});
    cam = null;
    draw();
    return true;
  }
  // 되돌림 후보: 바로 앞이 걷기 단계이고, 탈 곳에서 멀고, 그 걷는 길 위(오차만큼 넓혀)이며, 버스면 버스 길 위가 아니다
  function walkBackCandidate(index:number, spot:LngLat, accuracy:number):boolean {
    if (!ride) return false;
    const leg = legAt(index), previous = legAt(index - 1), back = ride.steps[ride.at - 2];
    if (!leg || previous?.type !== 'walk' || (previous.path?.length ?? 0) < 2 || back?.kind !== 'walk' || back.leg !== index - 1) return false;
    const path = previous.path!;
    if (waitStillHere(spot, path[path.length - 1]!, boardingSpot(leg), accuracy)) return false;
    if (onPath(spot, path).off > WALK_OFF_M + accuracy) return false;
    return leg.type !== 'bus' || onPathFrom(spot, leg.path, 0).off > OFF_M;
  }

  // 1초마다(그리고 위치를 받을 때마다) 지금 단계가 끝났는지 본다
  function tick() {
    yieldToOther();
    const current = step();
    if (!ride || !current || current.kind === 'done') return;
    // 위치 받기가 꺼졌으면 남은 fix 는 지금 켜진 위치 받기에서 온 것이 아니다(손으로 껐다 켜도 — 다시 켜면 첫 위치를 기다린다 · 2026-12-13 리뷰 2)
    if (geolocate._watchState === 'OFF') fixWatch = false;
    const leg = legAt(current.leg)!, spot = freshFix(), nowMs = Date.now(), now = new Date();
    if (current.kind === 'walk') {
      const next = legAt(current.leg + 1), path = leg.type === 'walk' ? leg.path ?? [] : [], since = walkSince(nowMs);
      // 넘길지는 lib walkStepJudge 가 정한다(앱 잠금 중 판정과 같은 규칙) — 남은 길 · 걸은 길 그리기 · 서 있음 · 시각으로 끝내기는 여기
      const judged = walkStepJudge({spot, last: fix, path, hasNext: !!next, boarding: boardingOf(next), nearSince: ride.nearSince, nowMs});
      if (!spot || path.length < 2) {
        // 지하로 들어가 위치가 끊김: 마지막 위치가 타는 역 150m 안이거나 그 역 아무 출구 50m 안이면 기다리기로
        // (남은 길 0 · 승강장 시간만 마지막 위치를 받은 때부터 센다 — 2026-11-07 사용자 결정)
        if (judged.advance) { ride.leftM = judged.leftM; advance(judged.atMs); return; }
        // 첫 위치를 기다리는 중이면 길 점이 모자라도 서 있음을 본다(2026-12-13 ① · 리뷰 — 길이 없는 걷기도 시각으로 넘어갔다).
        //  첫 위치를 기다리는 중 = 위치가 없거나 지금 켜진 위치 받기에서 아직 못 받음(!fixWatch — 껐다 다시 켜면 옛 fix 가 남는다 · 리뷰 2). 켜짐 · 오류는 standingStill 이 본다
        if (path.length >= 2 || !fix || !fixWatch) {
          // 서 있음: 화면이 보이고 위치 받기가 켜져(오류 아님) 이번에 위치를 받았으면 새 위치가 안 와도 마지막 위치에 서 있는 것 — 시각으로 끝내지 않는다
          //  (브라우저는 움직이지 않으면 새 위치를 몇 분씩 안 준다 — 먹골에서 600 m 앞에 서 있는데 「승강장 도착」 · 2026-12-08 사용자 결정 A)
          //  시각으로 끝내기는 위치를 못 쓸 때(거부 · 꺼짐 · 오류)와 화면이 오래 숨은 동안만 — 첫 위치를 기다리는 중 · 짧게 숨음도 서 있음(2026-12-13 ① · ③)
          if (standingStill()) { draw(); return; }
        }
        if (walkOverByTime(ride.legs, current.leg, now, ride.arrives, since)) { advance(); ride.waitByTime = step()?.kind === 'wait'; } else draw();
        return;
      }
      const where = onPath(spot, path);
      ride.leftM = Math.max(0, where.total - where.at);
      ride.track.push({t: nowMs, at: where.at}); if (ride.track.length > 90) ride.track.shift();
      walked(current.leg, splitPath(path, where.at));
      // 다음 탈 곳(역 · 정류장) 30m 안이나 탈 역 아무 출구 20m 안에 5초 머물면(walkedToBoarding — 2026-12-02 100m · 50m 에서 줄임) 닿은 것 — 남은 걷기는 지금 자리에서 가까운 출구 · 길 끝까지 곧은 거리(길을 따라 남은 것보다 길지 않게) + 승강장 시간을 그때부터
      //  (예전엔 남은 길을 0 으로 봐 100m 앞에서 30초만 지나면 들어오는 열차를 탄 것으로 보고 따라가기가 켜졌다 — 2026-11-26 사용자 결정 · 신설동 재현 3회)
      //  마지막 걷기(다음 탈 것 없음)는 목적지 30m(DEST_NEAR_M) 안에서만 — 100m 앞에서 「슝 도착!」이 떴다(2026-11-28 사용자 결정)
      if (judged.advance) { ride.leftM = Math.min(ride.leftM, judged.leftM); advance(); return; }
      ride.nearSince = judged.nearSince;
      draw();
      return;
    }
    if (current.kind === 'wait') {
      // 붙든 내 자리가 탈 역 · 정류장에서 멀면 「탐」으로 넘기지 않는다(2026-12-13 ③ — 먹골 600 m 앞에서 열차 도착 · 시각으로 탔다). 버스는 길을 따라 나아갔으면 탄 것이라 아래에서 먼저 본다
      const held = heldFix(), far = !!held && !waitStillHere(held.spot, boardingGoal(current.leg), boardingSpot(leg), held.accuracy);
      if (leg.type === 'bus') {
        if (far) {
          if (busMoved(held!.spot, leg.path)) { advance(); return; }
          draw();
          return;
        }
        // 지켜보는 곧 올 차가 정류장에 들어왔다: 승강장 시간(걷기)이 끝났으면 그 순간 탄 것 · 아직이면 놓침 → 그 차를 빼고 다음 차(지하철과 같은 규칙 — 2026-11-07 사용자 결정)
        const board = ride.busBoard;
        if (board) {
          // 아직 정류장에 안 들어온 차는 틱마다 다시 고른다(가장 가까운 곧 올 차): 앞 차 위치가 몇 초 끊긴 사이 뒤 차를 붙들면
          //  돌아온 앞 차가 정류장에 들어와도 못 봤다(2026-11-07 운영 472 추적). 들어온 차(true)는 탈지 놓칠지 가릴 때까지 그대로
          if (ride.car && bus.atStop(ride.car, board.stopId) !== true) ride.car = null;
          if (board.routeId) ride.car ??= bus.approach(board.routeId, board.stopId, ride.missed);
          const carIn = ride.car ? bus.atStop(ride.car, board.stopId) === true : null, walkS = waitWalkS();
          const outcome = arriveOutcome(walkS, !!carIn, 0);
          noteWait(current.leg, {dueS: busEtaSecs(nowMs)?.[0] ?? null, walkS, arrived: carIn, outcome, place: '정류장'});
          if (outcome === 'board') { advance(); return; }
          // 놓침: 지우기 전에 놓친 차 번호를 기록에(지우고 나서 남기면 vehicle 이 빠졌다)
          if (outcome === 'missed' && ride.car) { ride.missed.add(ride.car); ride.missedAt = nowMs; logJudge(true); ride.car = null; draw(); return; }
        }
        // 차를 못 봤어도 탔다: 내 위치가 버스 길을 따라 타는 곳에서 100m 넘게 나아갔다. 위치 · 차가 없으면 출발 시각이 지나도 기다리기(2026-12-13 사용자 결정 ②)
        if (spot && busMoved(spot, leg.path)) { advance(); return; }
        draw();
        return;
      }
      if (leg.type !== 'ride') return;
      if (far) { draw(); return; }
      // 승강장에 거의 닿았는데(남은 걷기 1분 이하) 짐작으로 놓친 열차가 새 줄에선 아직 이 역에 안 왔다 — 되살려 그 열차를 다시 고른다(2026-11-30 합정 6호선 「다음 열차 14분」)
      if (ride.arrivals && nowMs - ride.arrivalsAt < ARRIVALS_STALE_MS) {
        for (const trainNo of stillComing(ride.arrivals, ride.guessed, waitWalkS(), leg.from)) { ride.missed.delete(trainNo); ride.guessed.delete(trainNo); }
      }
      const list = arrivalSecs(), walkS = waitWalkS(), fromId = leg.stations[0]!;
      // 새 목록으로 짐작을 바꾸기 전에: 먼저 고른 열차가 이 역을 떠났나 · 올 때가 지나 새 목록에서 사라졌나(곧 도착 0초를 피드가 건너뛰어도 탄 것으로)
      const pickedPlan = ride.picked === ride.train ? planOf(ride.picked) : null;
      const pickedTrack = pickedPlan ? trackOf(pickedPlan) : null;
      if (pickedTrack?.seqIds.includes(fromId)) ride.pickedSaw = true;
      const trainLeft = pickedTrack ? pickedLeft(pickedTrack, fromId, ride.pickedSaw) : null;
      // 고른 열차가 지도에서 아직 탈 역 전(오는 중)이면 줄이 비어도 탈 시각으로 넘기지 않는다(boardNow pickedComing — 2026-12-02 군자 7259)
      const pickedComing = !!pickedTrack && pickedTrack.seqIds.includes(fromId) && !reached(pickedTrack, fromId);
      // 고른 열차가 곧 올 열차 줄에서 몇 초 남았나(줄이 끊겼거나 빠졌으면 모름)
      const listFresh = nowMs - ride.arrivalsAt < ARRIVALS_STALE_MS;
      const pickedDueS = listFresh && ride.due ? list?.find(item => item.row.trainNo === ride!.due!.trainNo)?.s ?? null : null;
      // 고른 열차가 지금 줄에 없다(올 때가 지났으면 trainGone · 아직이면 예측이 뒤로 가 빠진 것 — 탈 시각이 지났으면 boardNow 가 탄 것으로)
      const pickedMissing = !!ride.due && !!list && !list.some(item => item.row.trainNo === ride!.due!.trainNo);
      // 성수에서 번호가 바뀔 열차(ringSwapAhead — 본 적 있으면 그 번호로 기억)가 줄에서 빠진 것은 사라진 것이 아니다: 새 번호로 다시 나올 때까지 다음 줄로 고르기만 하고 탄 것으로 넘기지 않는다
      if (leg.line === '2호선' && pickedTrack && ringSwapAhead(pickedTrack, fromId, id => byId.get(id)?.name)) ride.ringPick = ride.picked;
      //  단 올 때가 다 돼 빠진 것(dueSoon)은 예전대로 들어온 것 — 성수를 막 떠난 열차의 지도 예측 차례가 한동안 성수에서 끝난 채일 때가 있다(2026-12-02 11:46 건대입구 2208 「전역 출발」)
      const dueSoon = pickedMissing && ride.due!.atMs <= ride.arrivalsAt + ARRIVALS_MS;
      const lostPick = pickedMissing && (dueSoon || !ride.picked || ride.ringPick !== ride.picked);
      const trainGone = lostPick && dueSoon;
      // 짐작을 새 줄로 바꾸기 전에 — 고른 열차가 들어왔다(또는 올 때가 지나 줄에서 사라졌다): 승강장 시간이 끝났으면 그 순간 탄 것 · 아직이면 놓침 → 그 열차를 빼고 다음 열차로(2026-11-07 사용자 결정)
      // 고른 열차가 들어온 순간 탄 것으로 보고 타는 중 화면으로(출발을 기다리지 않는다 · 2026-11-26 사용자) — 남은 걷기 1분(RUN_S) 이하면 뛰어서 탈 수 있으니 놓침이 아니다
      //  못 탔으면 타는 중의 leftWithoutMe(다음 역 닿은 뒤 탄 역 근처 위치 연달아 3번) · 「못 탔어요」가 되돌린다
      const trainIn = pickedIn(leg) || trainGone, outcome = arriveOutcome(walkS, trainIn, RUN_S);
      noteWait(current.leg, {dueS: pickedDueS ?? list?.[0]?.s ?? null, walkS, arrived: ride.due ? trainIn : null, outcome, place: '역'});
      if (outcome === 'board') { advance(); return; }
      if (outcome === 'missed' && ride.due) {
        ride.missed.add(ride.due.trainNo); ride.guessed.add(ride.due.trainNo);
        logJudge(true);   // 놓친 열차 번호를 지우기 전에 기록에
        ride.picked = null; ride.pickedSaw = false; ride.due = null; ride.zeroSince = 0; ride.train = null;
        draw();
        return;
      }
      // 곧 올 열차 줄에 없는 열차가 지도에서 탈 역에 들어왔다(줄 두 칸을 멈춘 열차가 차지 — 2026-12-02 7호선 먹골 하행 7203): 고른 열차와 같은 기준으로
      //  남은 걷기 1분(RUN_S) 이하면 그 열차를 탄 것, 넘으면 놓친 것(승강장 시간이 끝난 뒤 서 있던 그 열차를 새로 골라 타지 않게 — arrivedEarly 와 같다)
      //  줄에 있는 열차는 위(고른 열차) · 아래(arrivedEarly)가 줄의 글로 가린다. 행선지가 내릴 역 앞에서 끝나는 열차는 줄과 같은 arrivalFits 로 뺀다
      const listed = new Set((ride.arrivals ?? []).map(row => row.trainNo));
      for (const id of mapArrived(lineTracks(leg), leg.stations)) {
        const trainNo = id.slice(leg.line.length + 1), plan = planOf(id);
        if (listed.has(trainNo) || ride.missed.has(trainNo) || !plan) continue;
        if (!arrivalFits({line: leg.line, direction: leg.direction ?? '', destination: plan.t?.destination ?? null, trainNo}, leg, trackOf(plan).seqIds, id => byId.get(id)?.name)) continue;
        if (walkS <= RUN_S) { ride.train = ride.picked = id; ride.due = null; advance(); return; }
        ride.missed.add(trainNo);
      }
      // 승강장에 닿기 전에 들어와 있는 다른 열차도 놓친 것(③) — 다음 차례부터 줄에서 빠진다
      for (const trainNo of arrivedEarly((list ?? []).map(item => item.row), walkS, leg.from)) ride.missed.add(trainNo);
      // 걸어서 탈 수 있는 첫 열차가 탈 열차(짐작) — 그 열차가 역에 닿으면(곧 도착 0초) 그 열차로 굳힌다
      //  화면이 숨기 전에 받은 줄로는 고르지 않는다: 남은 초가 글(「[N]번째 전역」)이면 시간이 지나도 줄지 않아, 다시 보인 첫 tick 이 고른 열차의 올 때를
      //  「지금 + 남은 초」로 미뤘다 — 숨은 동안 지나간 그 열차가 새 줄에서 빠져도 trainGone 으로 안 보고 다음 열차로 바꿨다(2026-12-03 사용자 「6분 뒤 다음 10분 뒤」)
      if (!ride.zeroSince && !trainGone && ride.arrivalsAt > hiddenAt) {
        const first = list?.find(item => item.s >= catchFromS(walkS, RUN_S));
        if (first?.row.trainNo) { const id = `${leg.line}:${first.row.trainNo}`; if (id !== ride.picked) ride.pickedSaw = false; ride.train = ride.picked = id; ride.due = {trainNo: first.row.trainNo, atMs: nowMs + first.s * 1000}; }
        if (first && first.s <= 0) ride.zeroSince = nowMs;
      }
      const zeroPlan = ride.zeroSince ? planOf(ride.train) : null;
      // 곧 올 열차를 모르면(못 받음 · 방향 모름 · 비었음 · 갱신이 끊김) 탈 시각 1분 뒤 — 단 승강장 걷기가 끝난 뒤에만. 탈 시각이 지나 닿은 갈아타기는
      // 곧 올 열차를 받기도 전(목록 0)에 바로 탄 것으로 넘어갔다(2026-11-08 운영 10케이스 #3 고속터미널 9호선 — 기다리기 2초)
      if (boardNow({nowMs, zeroSinceMs: ride.zeroSince, trainLeft: trainLeft ?? (zeroPlan ? leftStation(trackOf(zeroPlan), fromId) : null), pickedDueS, trainGone, pickedMissing: lostPick, pickedComing,
        listLength: list?.length ?? 0, listFresh, departsPassed: walkS <= 0 && !ride.backed && passedTime(leg.departs, now, 1)})) { advance(); return; }
      draw();
      return;
    }
    // 타는 중
    if (leg.type === 'ride') {
      let plan = planOf(ride.train), track = plan ? trackOf(plan) : null, state = alightOf();
      // 2호선 성수에서 번호가 바뀐 열차를 이어 탄다(ringEnded) — 바꾸면 내림 셈(alight)은 새 열차로 처음부터
      const ringId = leg.line === '2호선' ? leg.stations.find(id => byId.get(id)?.name === RING_SWAP_STATION) : undefined;
      if (ringId !== undefined) {
        // 지도가 옛 번호를 새 번호로 바꿔 뺐으면(live_feed ringRenames) 그 새 번호 — 옛 번호가 성수에 닿기 전에 빠져도 이어 탄다
        //  지도의 짝은 이어 탄 뒤에도 따른다: 이어 둔 짝이 B → C 로 옮겨지면(live_feed createRingRenames) 이미 B 로 이어 탄 사람도 C 로 넘어간다
        const renamed = ride.train && leg.stations.indexOf(ringId) < leg.stations.length - 1 ? trainRenamed(ride.train) : null;
        if (!renamed && !state.ringDone && !state.ringSeen && ringEnded(track, leg.stations, ringId)) state.ringSeen = new Set(lineTracks(leg).map(item => item.id));
        const next = renamed ?? (state.ringSeen ? ringSuccessor(lineTracks(leg), leg.stations, ringId, state.ringSeen) : null);
        // 이어 탄 새 번호는 성수에 있는 동안 예측이 성수에서 끝나 보여(행선지 성수) 성수에서 끝남(ringEnded)으로는 다시 바꾸지 않는다 — 안 그러면 그 뒤 열차로 한 번 더 옮겨 탔다(재생 시험 r01 3132 → 3134)
        if (next) { ride.train = next; plan = planOf(next); track = plan ? trackOf(plan) : null; const keptMs = state.arriveMs; state = alightOf(); state.ringDone = true; state.arriveMs = keptMs; }   // 같은 열차의 새 번호라 셈한 내릴 역 시각은 이어받는다
      }
      const late = new Date(nowMs - BOARD_GIVE_UP_MS);   // 먼 내릴 역이 예측에 아직 안 보일 때는 도착 시각 + 3분까지 열차를 따른다
      if (track?.seqIds.some(id => leg.stations.includes(id))) state.sawLeg = true;
      // 탄 역을 벗어난 적 없이 탄 역에 남은 새 위치를 세는 중이면(leftWithoutMe) 열차 도착으로 끝내지 않는다 — 한 정거장 구간은 다음 역이 곧 내릴 역이라
      //  열차만 내릴 역에 닿아도 놓침 판정(3번)보다 먼저 「슝 도착!」이 났다(자동 리뷰 권장 지적 #165). 위치가 끊기면(freshFix 없음) 원래대로
      const leftBehindNow = !ride.settled && ride.stayed > 0 && !!freshFix();
      if (gotOff(state.offFixes) || (!leftBehindNow && rideOver(track, leg.stations, legOverByTime(ride.legs, current.leg, now, ride.arrives), legOverByTime(ride.legs, current.leg, late, ride.arrives), state.sawLeg))) { advance(); return; }
    } else if (leg.type === 'bus') {
      bus.ride(ride.ridden, spot, true);
      const goal = leg.path[leg.path.length - 1];
      if (spot && goal && metres(spot, goal) <= NEAR_M) { ride.nearSince ||= nowMs; if (nowMs - ride.nearSince >= NEAR_HOLD_MS) { advance(); return; } }
      else if (!spot && legOverByTime(ride.legs, current.leg, now, ride.arrives)) { advance(); return; }
      else ride.nearSince = 0;
    }
    draw();
  }
  // 버스 구간 길 위 내 자리: 지난 자리부터 앞으로만 찾고(onPathFrom) 길 위로 맞춘 자리를 지난 자리로 둔다
  function busAlong(spot:LngLat, path:readonly LngLat[]) {
    const where = onPathFrom(spot, path, ride!.busAt);
    if (where.off <= OFF_M) ride!.busAt = where.at;
    return where;
  }
  // 차를 못 봤는데 버스를 탔나: 버스 길 위(OFF_M 안) 위치가 타는 곳에서 NEAR_M 넘게 나아갔고, 이 기다리기에서 처음 본 길 위 자리보다 뒤에 받은 새 위치로 NEAR_M 넘게 나아갔다
  //  (한 점만 보면 정류장에서 진행 방향으로 먼 길 위에 서 있는 사람도 탄 것이 된다 — 2026-12-13 리뷰). 같은 좌표 되풀이는 fixSeq 가 그대로라 나아감으로 안 친다
  function busMoved(spot:LngLat, path:readonly LngLat[]):boolean {
    const where = busAlong(spot, path);
    if (!ride || !fix || where.off > OFF_M) return false;
    if (!ride.busFrom) { ride.busFrom = {at: where.at, seq: fixSeq}; return false; }
    return fixSeq > ride.busFrom.seq && where.at > NEAR_M && where.at - ride.busFrom.at > NEAR_M;
  }
  const passedTime = (time:string, now:Date, extraMin = 0) => { const [hours = 0, minutes = 0] = time.split(':').map(Number); return ((now.getHours() * 60 + now.getMinutes() - hours * 60 - minutes - extraMin + 1440) % 1440) < 720; };

  // ---- 카드
  function view():RideCardView | null {
    const current = step();
    if (!ride || !current) return null;
    const character = characterOf(look()), base = {image: character.file, flip: character.flip, following, detour: false, say: noLocation ? RIDE_NO_LOCATION_SAY : null};
    if (current.kind === 'done') {
      const now = new Date(), done = {...base, following: true, say: null, done: true as const, title: tr('슝 도착!'), sub: doneSub(ride.toName, now, ride.startedMs)};
      // 미룬 도착은 연기(arrival)를 빼고 그린다 — 다시 보일 때 연기를 붙여 그리면 처음부터 튼다
      return arrivalHeld ? done : {...done, arrival: {...doneParts(ride.toName, now, ride.startedMs), at: endSpot()}};
    }
    const leg = legAt(current.leg)!;
    if (current.kind === 'walk') {
      const leftS = walkLeftS(ride.legs, current.leg, ride.leftM, walkPaceRatio(ride.legs, current.leg, measuredPace(ride.track)));
      // 길을 벗어난 동안은 길 위 자리를 믿을 수 없어 회전 안내를 뺀다
      const turn = ride.detour || noLocation ? null : nextTurn(leg as {turns?:unknown; path?:readonly LngLat[]}, walkLengthM(leg) - ride.leftM);
      return {...base, ...(turn ? {turn} : {}), detour: ride.detour, title: walkTitle(ride.legs, current.leg, ride.toName), sub: walkSub(walkLeftM(ride.legs, current.leg, ride.leftM), leftS)};
    }
    const transit = leg as RideTrainLeg | RideBusLeg;
    if (current.kind === 'wait') {
      // 버스는 말풍선 없이(말풍선 글이 열차 · 승강장 이야기다 — 도착 시간을 넣기 전처럼)
      if (transit.type === 'bus') return {...base, title: waitTitle(transit), sub: waitText(ride.legs, current.leg, waitWalkS(), busEtaSecs(Date.now()), ride.turn, false, !!ride.missedAt).sub};
      const list = ride.arrivalsFor === current.leg ? arrivalSecs()?.map(item => item.s) ?? null : null;
      const arrived = !!list && pickedIn(transit);
      const asked = rideFixView({step: 'wait', undo: !!ride.undo, choosing: ride.choosing});
      const said = waitText(ride.legs, current.leg, waitWalkS(), list, ride.turn, arrived, missedShown());
      const card = {...base, title: asked.title ?? waitTitle(transit), say: asked.say ?? said.say ?? base.say, sub: said.sub, fix: asked.fix};
      // 지하철에서 내려 바로 지하철로 갈아타는 동안만(앞 탈 것 · 다음 탈 것 둘 다 지하철 — 다음이 버스면 위에서 이미 지도로 나갔다 · 사이 걷기 구간 없음) 지도 대신 정보 화면 그대로 — 역 안이라 위치를 못 받아 지도에 제대로 못 그린다(2026-11-26 사용자).
      // 이번 역 줄 = 갈아타는 역(내린 구간의 마지막 역) · 말풍선은 기다리기 카드 글 그대로(talk 없음)
      // 승강장까지 걷는 동안은 내린 노선의 갈아타는 역 줄에 「환승구간 걷는 중」 · 승강장에 닿으면 탈 노선의 그 역 줄에 「지금 여기예요」(lib/ride-along transferList — 2026-12-03 사용자)
      //  이미 내렸으니 갈아타는 역 줄의 「여기서 내려요」 표는 뺀다(2026-11-26 사용자 — 타는 중의 내릴 역 표는 그대로)
      const stops = transferList(ride.legs, current.leg, waitWalkS(), stopNames, legColor);
      if (!stops || ride.choosing) return card;   // 고르는 중에는 지도(정보 화면을 걷는다)
      return {...card, info: {talk: null, list: stops}};
    }
    const {left, where} = rideProgress(transit), alightAtMs = alightClock().ms, arrives = alightAtMs === null ? null : clockText(alightAtMs);
    // 이번 역(정류장)을 알 때만 지도 대신 정보 화면 — 모르면(탄 열차가 지도에 없음 · 버스 위치 없음) 지도 그대로(2026-11-25 사용자 결정) · 고르는 중에는 지도(정보 화면을 걷는다)
    // 목록의 열차 그림(2026-11-26 사용자 시안5): 탄 것 + 지하철이면 같은 노선 · 가는 방향 다른 열차(누르면 그 열차로 — actions.pick). 버스는 다른 차 자리를 구간 정류장과 맞추지 않아 탄 차만
    const trains = transit.type === 'ride' ? {mine: ride.train, bus: false, others: rideTrainSpots(lineTracks(transit), transit.stations, ride.train).map(spot => ({...spot, name: trainName(transit, spot.id)}))} : {mine: null, bus: true, others: []};
    const list = where && !ride.choosing ? rideList(ride.legs, current.leg, where, stopNames, legColor, trains) : null;
    const asked = transit.type === 'ride' ? rideFixView({step: 'ride', undo: false, choosing: ride.choosing, listed: !!list}) : null;
    const card = {...base, title: asked?.title ?? rideTitle(transit), sub: rideSub(ride.legs, current.leg, left, where, arrives), ...(asked ? {fix: asked.fix} : {})};
    if (!list) return card;
    const skyAt = alightSpot(transit);
    return {...card, info: {talk: rideTalk(ride.legs, current.leg, left, arrives), list,
      ...(skyAt ? {sky: {name: transit.type === 'bus' ? placeLabel(transit.to) : stationName(transit.to), at: skyAt}} : {})}};
  }
  // 목록의 다른 열차 이름(누르면 뜨는 확인 팝업 — 「7호선 장암행」 · 행선지를 모르면 노선만)
  const trainName = (leg:RideTrainLeg, id:string):string => { const dest = planOf(id)?.t?.destination; return dest ? tr('{line} {station}행', {line: lineName(leg.line), station: stationName(dest)}) : lineName(leg.line); };
  // 정보 화면 역 목록의 구간별 역 이름 · 색(lib/ride-along rideList) — 지하철은 구간 역 번호(사이 역 모두)의 이름 · 하나라도 모르면 null
  function stopNames(leg:RideTrainLeg | RideBusLeg):string[] | null {
    if (leg.type === 'bus') return busStops(leg);
    const names = leg.stations.map(id => byId.get(id)?.name);
    return names.every((name):name is string => !!name) ? names : null;
  }
  const legColor = (leg:RideTrainLeg | RideBusLeg):string => (leg.type === 'bus' ? leg.color : lineColor(leg.line)) ?? '#888';
  // 내릴 곳 자리([lng, lat] — 지하철은 내릴 역 · 버스는 탄 길의 끝. 모르면 null)
  function alightSpot(transit:RideTrainLeg | RideBusLeg):[number, number] | null {
    if (transit.type === 'bus') { const end = transit.path.at(-1); return end ? [end[0], end[1]] : null; }
    const last = transit.stations.at(-1), station = last === undefined ? undefined : byId.get(last);
    return station ? [station.lon, station.lat] : null;
  }
  // 타는 중 남은 정거장 · 지금 역(카드 글과 내림 준비 알림이 같이 쓴다)
  function rideProgress(transit:RideTrainLeg | RideBusLeg):{ left:number; where:RideWhere | null } {
    let left:number, where:RideWhere | null = null;
    if (!ride) return {left: transit.stops, where};
    if (transit.type === 'ride') {
      const plan = planOf(ride.train), track = plan ? trackOf(plan) : null, stops = track ? rideStops(track, transit.stations) : null;
      // 내릴 역이 예측에 없으면(먼 역) 지금 역의 구간 차례로 — stations 는 사이 역까지 모두(server journey_graph)
      const byStops = stops ? transit.stations.length - 1 - transit.stations.indexOf(stops.now) : null;
      left = (track && stopsLeft(track, transit.stations)) ?? byStops ?? stopsLeftByTime(transit, new Date());
      // 같은 열차로 가는 동안 남은 정거장은 늘지 않는다(예측에서 구간 역이 빠져 시각 셈으로 바뀌면 처음 정거장 수로 돌아갔다 — 2026-11-26 중화 「7정거장」)
      const state = alightOf();
      left = state.fewest = Math.min(state.fewest, left);
      const name = (id:number | null) => id == null ? null : byId.get(id)?.name ?? null, now = name(stops?.now ?? null);
      if (now) where = {now, next: name(stops?.next ?? null), ahead: !!track && !!stops && rideAhead(track, stops.now, stops.next), share: track && stops ? rideShare(track, stops.now, stops.next) : 0};
    } else {
      const spot = freshFix(), along = spot ? busAlong(spot, transit.path) : null;
      left = along && along.total ? Math.max(1, Math.ceil(transit.stops * (1 - along.at / along.total))) : stopsLeftByTime(transit, new Date());
      const at = spot ? busStopAt(transit, spot, along && along.total ? along.at / along.total : null) : null;
      if (at) where = {now: at.now ?? transit.from, next: at.next};   // 아직 아무 정류장도 못 지났으면 탄 정류장
    }
    return {left, where};
  }

  // ---- 알림 때(lib/ride-along rideAlerts): 기다리는 동안 탈 준비(실시간 도착 — 지하철은 tick 이 고른 열차 · 버스는 걸어서 탈 수 있는 첫 차) ·
  //  내릴 준비(탄 열차가 앞 역을 떠날 지도 예측 · 카드의 남은 정거장 · 계획 시각). 걷기 · 도착이면 빈 목록(남은 예약을 지운다)
  function pushAlerts() {
    if (!alerts || !ride) return;
    const current = step(), nowMs = Date.now();
    if (!current || current.kind === 'walk' || current.kind === 'done') { alerts.update([], nowMs); return; }
    const leg = legAt(current.leg) as RideTrainLeg | RideBusLeg;
    let boardAtMs:number | null = null, leaveAtMs:number | null = null, left:number | null = null;
    if (current.kind === 'wait') boardAtMs = boardAt(leg, nowMs);
    else {
      left = rideProgress(leg).left;
      const plan = leg.type === 'ride' ? planOf(ride.train) : null, previous = leg.type === 'ride' ? leg.stations.at(-2) : undefined;
      leaveAtMs = plan && previous !== undefined && trainLeaves ? trainLeaves(plan as never, previous) : null;
    }
    alerts.update(rideAlerts({legs: ride.legs, index: current.leg, step: current.kind, nowMs, tries: ride.missed.size, boardAtMs, boardedMs: ride.boardedMs || null, leaveAtMs, stopsLeft: left}), nowMs);
  }
  // 기다리는 열차 · 버스가 올 때(ms — 모르면 null): 지하철은 tick 이 고른 열차(지도에서 다른 열차로 바로잡았으면 모름)
  function boardAt(leg:RideTrainLeg | RideBusLeg, nowMs:number):number | null {
    if (leg.type === 'bus') return busBoardAt(nowMs);
    return ride?.due && ride.picked === ride.train ? ride.due.atMs : null;
  }
  // 버스가 올 때(ms): 기다리기 카드와 같이 걸어서 탈 수 있는 첫 차(도착 자료가 없으면 null)
  function busBoardAt(nowMs:number):number | null {
    const secs = busEtaSecs(nowMs), first = secs?.length ? catchable(secs, waitWalkS()).next[0] : undefined;
    return first === undefined ? null : nowMs + first * 1000;
  }
  // tick 이 고른 열차(고를 때 걸어서 탈 수 있던 첫 열차)가 이 역에 들어왔나. 지도에서 다른 열차로 바로잡았으면(picked ≠ train) 보지 않는다
  function pickedIn(leg:RideTrainLeg):boolean {
    const due = ride?.due;
    if (!ride || !due || ride.picked !== ride.train) return false;
    // 그 열차 줄 자체로 본다(곧 도착 0초가 되면 「걸어서 탈 수 있는 첫 열차」에서 빠지니 첫 열차로 보면 들어온 것을 못 본다 — 2026-11-07 화면 추적)
    const row = arrivalSecs()?.find(item => item.row.trainNo === due.trainNo);
    const plan = planOf(ride.picked), listFresh = Date.now() - ride.arrivalsAt < ARRIVALS_STALE_MS;
    return pickedArrived({zeroSinceMs: ride.zeroSince, pickedDueS: listFresh && row ? row.s : null, track: plan ? trackOf(plan) : null, stationId: leg.stations[0]!});
  }
  // 바로잡기 창구(2026-11-26 사용자 결정 A+B — 지하철 구간의 기다리기 · 타는 중만 · 글은 lib/ride-along rideFixView)
  //  boarded 탔어요: 지금 짐작한(붙든) 열차로 탄 것 · missed 못 탔어요(타는 중): 기다리기로 되돌림(슝이 가렸을 때와 같다)
  //  undo 아니에요, 탔어요: 슝이 놓침으로 본 그 열차로 다시 타는 중 · other 다른 열차: 지도에서 탄 열차를 누르게(tapTrain — 정보 화면은 걷는다) · stay 그만 고르기
  function fixRide(act:RideFixAct) {
    const current = step(), leg = current && current.kind !== 'walk' && current.kind !== 'done' ? legAt(current.leg) : undefined;
    if (!ride || !current || leg?.type !== 'ride') return;
    if (act === 'other' || act === 'stay') {
      ride.choosing = act === 'other';
      cam = null;
      const spot = freshFix(), station = byId.get(leg.stations[0]!), center:LngLat | null = spot ?? (station ? [station.lon, station.lat] : null);
      if (ride.choosing && center) map.easeTo({center: [...center], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 600});
      draw();
      return;
    }
    if (current.kind === 'ride') { if (act === 'missed') backToWait(leg, current.leg, false); return; }
    if (act === 'undo' && ride.undo) { ride.missed.delete(ride.undo.slice(leg.line.length + 1)); ride.guessed.delete(ride.undo.slice(leg.line.length + 1)); ride.train = ride.undo; }
    // 「탔어요 · 벌써 탔어요」: 같은 노선 · 가는 방향으로 탄 역을 지난 열차 가운데 가장 가까운 것(서 있으면 그것) — 없으면 붙든 열차 · 짐작한 열차 그대로(2026-11-26 사용자)
    else if (act === 'boarded') ride.train = boardedPick(lineTracks(leg), leg.stations) ?? ride.train;
    advance();
  }
  const actions:RideCardActionsLike = {
    close: () => { const arrived = step()?.kind === 'done'; stop(); ended(arrived); },
    played: () => { if (!doneTimer || step()?.kind !== 'done') return; clearTimeout(doneTimer); doneTimer = setTimeout(() => actions.close(), PLAYED_CLOSE_MS); },
    detour: () => { stop(); detour(); },
    answer: value => { devLog()?.answer(value, logInfo()); draw(); },
    fix: act => fixRide(act),
    // 목록의 열차 그림: 지도에서 누른 것과 같다(그 열차로 바꾸고 따라가기 켜기) — 마지막으로 그린 카드에 누를 수 있게 그린 열차만(앱 다리 rideAct pick 도 이 길)
    pick: id => { if (ridePickable(shown, id)) tapTrain({id}); },
    follow: () => {
      otherFollow.stop(); following = true; cam = null; camKey = ''; draw();   // camKey 도 비운다 — 그 사이 다른 따라가기가 카메라를 옮겼을 수 있다
      const current = step(), spot = freshFix();
      if (current?.kind === 'ride' && legAt(current.leg)?.type === 'ride') { const plan = planOf(ride!.train); if (plan) { const at = trainLngLat(plan as never); map.easeTo({center: [at.lng, at.lat], zoom: Math.max(map.getZoom(), RIDE_ZOOM), padding: pad(), duration: 600}); } }
      else if (spot) map.easeTo({center: [...spot], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 600});
    },
  };
  // ---- 개발자 기록(devLog 가 있을 때만): 사건마다 지금 구간의 탈 것 · 판정 이름
  // 걷기는 다음에 탈 것으로 본다(걷다가 역 · 정류장에 닿는 차례도 그 탈 것의 기록에 들게). 탈 것이 없으면(다 걷기) 지하철로
  function logInfo():RideLogInfo {
    const current = step(), legs = ride?.legs ?? [];
    const index = current && current.kind !== 'done' ? legs.findIndex((leg, at) => at >= current.leg && leg.type !== 'walk') : -1;
    const leg = index >= 0 ? legs[index] : undefined;
    if (leg?.type === 'bus') return {mode: 'bus', routeId: ride?.busBoard?.routeId || null, routeName: leg.route, vehicle: ride?.ridden ?? ride?.car ?? null, station: leg.from};
    if (leg?.type === 'ride') return {mode: 'subway', line: leg.line, train: ride?.train?.split(':')[1] ?? leg.trainNo ?? null, station: leg.from};
    return {mode: 'subway'};
  }
  // 개발자 기록: 기다리는 단계의 판정 근거(waitNote) — 그 구간의 기다리기에서만 판정 줄에 싣는다
  let waitNoteNow:{ leg:number; text:string } | null = null;
  const noteWait = (leg:number, input:WaitNoteInput) => { waitNoteNow = {leg, text: waitNote(input)}; };
  function logJudge(always = false) {
    const log = ride ? devLog() : null;
    if (!log?.recording) return;
    const current = step(), note = current?.kind === 'wait' && waitNoteNow?.leg === current.leg ? waitNoteNow.text : null;
    log.judge(judgeState(), logInfo(), {note, always});
  }
  // 도착 판정 → 끝(한 탑승에 한 번). 기록기가 아직 없으면 생긴 뒤 logReady 가 남긴다
  let logOver = false, logFrom:string | null = null;   // logOver: 이 탑승의 끝을 남겼다 · logFrom: 출발 이름(이어 가기는 모른다 — 첫 start 에 이미 실렸다)
  function logArrived() {
    const log = devLog();
    if (!log?.recording) return;
    log.judge('done', logInfo()); log.end('도착', logInfo());
    logOver = true;
  }
  // 기록기가 생겼거나 개발자 회원으로 알려졌다(본체가 부른다): 타는 중인데 기록이 없으면 같은 탑승으로 이어 적는다.
  //  새로고침 · 앱 웹뷰 다시 뜸은 타고 가기(resume)가 먼저고 기록기는 지도가 다 뜬 뒤라, resume 안에서는 이을 수 없다(2026-12-29)
  function logReady() {
    const log = ride && !logOver ? devLog() : null;
    if (!ride || !log?.developer || log.recording) return;
    log.resume(logInfo(), {origin: logFrom, dest: ride.toName}, ride.startedMs);
    if (step()?.kind === 'done') logArrived(); else draw();   // draw 가 지금 판정을 남기고 [탔음] [안 탔음] 을 보인다
  }
  // 판정 이름: 단계(walk · wait · ride · done) + 기다리기의 속사정(missed 놓침 · back 탄 줄 알았다 되돌아옴) + @구간 번호
  function judgeState():string {
    const current = step();
    if (!ride || !current) return 'none';
    if (current.kind === 'done') return 'done';
    let detail = '';
    if (current.kind === 'wait') detail = ride.backed ? ':back' : ride.missed.size || ride.missedAt ? ':missed' : '';
    return `${current.kind}${detail}@${current.leg}`;
  }
  // ---- 위치 정확도(2026-11-25 사용자 추천안 D): 지하철을 탄 단계에서 탄 역에 남겨졌는지(leftWithoutMe) 가린 뒤에는 덜 정확하게 · 드물게
  // (땅 밑에서 GPS 가 위성을 찾느라 배터리를 쓴다). 지하철 단계에서 위치에 기대는 판정은 leftWithoutMe 뿐 — 탄 역을 벗어난 좋은 위치가 왔거나(settled),
  // 탄 열차가 다음 역에 닿았는데(또는 지도에 없는데) 좋은 위치가 30초 넘게 없으면 바꾼다. 걷기 · 기다리기 · 버스는 원래대로(캐릭터 걷기 · 길 벗어남 · 탔는지 가리기)
  let lowGps = false;
  function gpsMode() {
    const current = step(), leg = current?.kind === 'ride' ? legAt(current.leg) : undefined;
    let want = false;
    if (ride && leg?.type === 'ride') {
      const plan = planOf(ride.train), track = plan ? trackOf(plan) : null, nextId = leg.stations[1];
      const passedNext = !track || nextId === undefined || reached(track, nextId) || leftStation(track, nextId);
      want = ride.settled || (passedNext && !freshFix());
    }
    if (want === lowGps) return;
    lowGps = want;
    gpsLowPower(want);
  }
  // 이름표 fade: 탄 열차를 따라가는 동안만 끈다(카메라 프레임 · draw · stop 에서 맞춘다 — 손으로 움직여 따라가기를 놓으면 draw 가 되돌린다)
  let labelsQuiet = false;
  function labelMode() {
    const want = followingTrain();
    if (want === labelsQuiet) return;
    labelsQuiet = want;
    quietLabels(want);
  }
  // 정보 화면(탄 동안 이번 · 다음 역 — components/ride_card RideInfo)이 지도를 덮는 동안: 탄 열차 따라가기(카메라 · 따라가기 루프)를 쉬고 본체에 알려 지도 그리기를 멈춘다(배터리 2단계 · 2026-11-25)
  let infoOn = false;
  function setInfo(on:boolean) {
    if (on === infoOn) return;
    infoOn = on;
    if (!on) cam = null;   // 지도로 돌아오면 탄 열차 자리로 바로
    infoScreen(on);
    labelMode();
  }
  // 이어 가기: 이어 갈 칸이 바뀌었을 때만 적는다(경로 · 단계는 turn 이 바뀔 때만 바뀐다) · 도착 · 그만둠은 지운다
  let kept = '';
  function keep() {
    const current = step();
    if (!ride || !current || current.kind === 'done') { if (kept) { kept = ''; remember(null); } return; }
    const key = `${ride.startedMs}|${ride.turn}|${ride.at}|${ride.train ?? ''}|${ride.boardedMs}|${[...ride.missed].join()}|${ride.waitFrom.at}`;
    if (key === kept) return;
    kept = key;
    remember({plan: {arrives: ride.arrives, legs: ride.legs}, toName: ride.toName, at: ride.at, startedMs: ride.startedMs, train: ride.train, boardedMs: ride.boardedMs, missed: [...ride.missed], waitFrom: {...ride.waitFrom}});
  }
  // painted: 마지막으로 그린 카드 글(JSON) · shown: 그 카드(목록 열차 고르기가 본다)
  let painted = '', shown:RideCardView | null = null;
  function draw() {
    const next = view();
    setInfo(!!next?.info);   // 따라가기 · 이름표(labelMode)보다 먼저 — 정보 화면이면 그쪽은 쉰다
    gpsMode();
    labelMode();
    pushAlerts();
    const log = ride ? devLog() : null;
    logJudge();
    // 개발자 회원만: [탔음] [안 탔음](기록은 누구나 — 2026-11-26 C안). 기다리기 · 타는 중에만 — 걷는 동안(정류장 · 역에 닿기 전 · 내린 뒤)은
    //  탈 것이 없어 누를 까닭이 없다(2026-11-26 사용자 「버스 타는 거 도착도 안 했는데 탔음 안 탔음 뜨는 게 말이 됨?」)
    const kind = step()?.kind;
    if (next && log?.recording && log.developer && (kind === 'wait' || kind === 'ride')) next.dev = {answered: log.answered};
    keep();
    const clock = alightClock();
    legState(rideLegState(step(), ride?.legs ?? [], ride?.train ?? null, clock.live && clock.ms !== null ? Math.floor(clock.ms / 1000) : null));
    const key = JSON.stringify(next);
    if (key === painted) return;
    painted = key; shown = next;
    drawRideCard(host, next, actions);
    document.body.classList.toggle('riding-along', !!next);
  }

  // ride 의 경로 칸을 이 경로 처음으로(「이 길로 출발」 — 출발 시각 · 목적지 이름 · 따라가기는 그대로)
  function begin(plan:RidePlan) {
    if (!ride) return;
    const legs = plan.legs as RideLeg[];
    Object.assign(ride, {legs, arrives: plan.arrives, steps: rideSteps(legs), at: 0, nearSince: 0, offFixes: 0, detour: false, track: [],
      train: null, zeroSince: 0, arrivals: null, arrivalsFor: -1, picked: null, pickedSaw: false, ringPick: null, due: null, arrivalsAt: 0, missed: new Set(), guessed: new Set(), stayed: 0, backed: false, busBoard: null, etas: null, etasAt: 0, car: null, missedAt: 0, ridden: null, busAt: 0, busFrom: null, walkBack: null, boardedMs: 0, settled: false, undo: null, choosing: false, waitFrom: {s: 0, at: Date.now()}, leftM: walkLengthM(legs[0]), waitByTime: false});
    const first = step()!;
    if (first.kind === 'wait') startWait(first.leg);
    if (first.kind === 'wait' && legs[first.leg]?.type === 'ride') { ride.train = guessTrain(first.leg); loadArrivals(first.leg); }
    if (first.kind === 'wait' && legs[first.leg]?.type === 'bus') startBusWait(first.leg);
  }
  // ---- 1초 tick · 곧 올 열차(20초) · 버스 도착(30초). 화면이 숨으면 받기는 멈추고 tick 만 HIDDEN_TICK_MS 로 느리게, 다시 보이면 바로 한 번 돌려 이어 간다(배터리 — 2026-11-25 사용자 추천안 C).
  // tick 을 아예 멈추면 숨은 동안 탔다 · 내릴 역 판정이 멈춰 알림(곧 도착 · 다음 역 내림) 예약도 멈춘다 — 알림은 화면을 끈 사람에게 가는 것이다(리뷰 2026-11-25)
  let slowTick = false;
  function startTimers() {
    slowTick = false;
    timer = setInterval(tick, TICK_MS);
    arrivalsTimer = setInterval(() => { const current = step(); if (current?.kind === 'wait') loadArrivals(current.leg); }, ARRIVALS_MS);
    busTimer = setInterval(() => { const current = step(); if (current?.kind === 'wait') loadBusArrivals(current.leg); }, BUS_ARRIVALS_MS);
  }
  // 도착 화면을 이만큼 보여 준 뒤 길찾기를 저절로 끝낸다(2026-11-26 사용자 「도착 이후 15초 있다가 길찾기 종료」) — 도착 연기(로티)를 못 틀어 말풍선일 때
  const DONE_CLOSE_MS = 15000;
  // 도착 연기(로티)가 끝나고 이만큼 뒤에 끝낸다(2026-11-26 사용자 「표현 끝나고 5초 있다 끄자」) — 그 사이 지도를 누르거나 ✕ · 그만두기면 그쪽이 먼저(stop 이 지운다)
  const PLAYED_CLOSE_MS = 5000;
  let doneTimer:ReturnType<typeof setTimeout> | 0 = 0;
  // 숨김 중에 도착해 연기 · 닫힘 시간을 미뤄 둔 중
  let arrivalHeld = false;
  // 화면이 마지막으로 숨은 때(ms — 0 = 숨은 적 없음): 그 전에 받은 곧 올 열차 줄로는 탈 열차를 다시 고르지 않는다(tick)
  let hiddenAt = 0;
  function stopTimers() { clearInterval(timer); clearInterval(arrivalsTimer); clearInterval(busTimer); timer = arrivalsTimer = busTimer = 0; slowTick = false; }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    // 미룬 도착: 다시 보이면 연기를 처음부터 틀고 그때부터 닫힘 시간을 센다
    if (ride && arrivalHeld && !document.hidden) { arrivalHeld = false; doneTimer = setTimeout(() => actions.close(), DONE_CLOSE_MS); draw(); return; }
    if (!ride || step()?.kind === 'done') return;
    if (document.hidden) { stopTimers(); timer = setInterval(tick, HIDDEN_TICK_MS); slowTick = true; return; }
    if (timer && !slowTick) return;
    stopTimers();
    startTimers();
    tick();
    const current = step();
    if (current?.kind === 'wait' && legAt(current.leg)?.type === 'ride') loadArrivals(current.leg);
    if (current?.kind === 'wait' && legAt(current.leg)?.type === 'bus') loadBusArrivals(current.leg);
  });
  // 판정 칸이 모두 처음인 ride(경로 칸은 begin · resume 이 채운다)
  const freshRide = (plan:RidePlan, toName:string, startedMs:number):Ride => ({legs: [], arrives: plan.arrives, toName, steps: [], at: 0, startedMs, turn: 0, nearSince: 0, offFixes: 0, rerouting: false, reroutedAt: 0, detour: false, track: [],
    train: null, zeroSince: 0, arrivals: null, arrivalsFor: -1, picked: null, pickedSaw: false, ringPick: null, due: null, arrivalsAt: 0, missed: new Set(), guessed: new Set(), stayed: 0, backed: false, busBoard: null, etas: null, etasAt: 0, car: null, missedAt: 0, ridden: null, busAt: 0, busFrom: null, walkBack: null, boardedMs: 0, settled: false, undo: null, choosing: false, waitFrom: {s: 0, at: Date.now()}, leftM: 0, waitByTime: false});
  // 「이 길로 출발」
  // fromName: 찾은 길의 출발 이름(개발자 기록 start 의 origin — 모르면 null · 앱 다리 rideBegin 의 from 이 없을 때)
  // 목적지의 번역된 이름(외국어 화면 — 행사 · 명소): 목록을 받고, 이름만 아는 곳(앱 다리 · 이어 가기)도 같은 이름의 다른 곳과 가르게 길 끝 자리를 적는다. 늦게 오면 다음 tick 이 다시 그린다
  function noteGoal(ride:Ride) {
    void loadPlaceNames();
    const end = endSpot();
    if (end) noteSpot(ride.toName, {lng: end[0], lat: end[1]}, true);
  }
  function start(plan:RidePlan, toName:string, fromName:string | null = null) {
    alerts?.ask();   // 브라우저 알림 권한: 누름 안에서 묻는다(D4 — 아직 안 정했을 때만)
    stop();
    ride = freshRide(plan, toName, Date.now());
    begin(plan);
    noteGoal(ride);
    bus.routeOnly?.(true);
    const legs = ride.legs;
    following = true; cam = null;
    logOver = false; logFrom = fromName;
    devLog()?.begin(logInfo(), {origin: fromName, dest: toName}, ride.startedMs);   // 누름 안에서(아이폰 센서 권한) — 첫 판정은 아래 draw 가 남긴다
    markLocationPress();   // 「이 길로 출발」(웹 누름 · 앱 다리 rideBegin 모두 손으로 누름) — 이어 가기(resume)는 부르지 않는다
    locate();
    draw();
    startTimers();
    // 내 위치로(아직 없으면 걷는 길 처음으로 — 위치가 오면 내 위치로)
    const walkPath = legs[0]?.type === 'walk' ? legs[0].path : null, spot = knownFix() ?? walkPath?.[0];
    aim = spot ? {at: ride.at, spot} : null;
    if (spot) map.easeTo({center: [...spot], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 700});
  }
  // 바깥(앱 다리 rideBegin)에서 온 경로로 출발: 타고 가기에 쓸 칸이 빠졌으면 아무것도 바꾸지 않고 던진다(타던 길도 그대로 · lib ridePlanProblem)
  //  웹의 「이 길로 출발」은 서버 응답을 그대로 넘겨 start 를 바로 부른다
  function startChecked(plan:RidePlan, toName:string, fromName:string | null = null) {
    const problem = ridePlanProblem(plan);
    if (problem) throw new Error(`타고 갈 수 없는 경로 — ${problem}`);
    start(plan, toName, fromName);
  }
  // 지도가 다시 떴다(lib/ride_resume — 앱 웹뷰가 백그라운드에서 죽어 다시 읽음 · 새로고침): 적어 둔 단계부터 이어 간다.
  //  붙든 · 탄 열차 · 탄 때 · 놓친 열차 · 승강장 걷기만 되살리고 나머지 판정 칸은 그 단계를 처음 볼 때처럼 새로 센다(그 사이 지난 일은 tick 이 따라잡는다).
  //  saved 는 본체가 lib/ride_resume loadRide 로 검사한 것(단계 차례가 경로 안 · 도착 전)
  function resume(saved:RideProgress) {
    stop();
    const legs = saved.plan.legs as RideLeg[];
    ride = {...freshRide(saved.plan, saved.toName, saved.startedMs), legs, steps: rideSteps(legs), at: saved.at, train: saved.train, boardedMs: saved.boardedMs, missed: new Set(saved.missed), waitFrom: {...saved.waitFrom}};
    noteGoal(ride);
    logOver = false; logFrom = null;   // 기록은 기록기가 준비되면 logReady 가 잇는다
    const now = step()!;
    if (now.kind === 'done') { ride = null; keep(); return; }
    if (now.leg > 0) walked(now.leg - 1, null);   // 지나온 걷기는 흐리게(지금 걷기는 위치가 오면 tick 이 나눈다)
    if (now.kind === 'walk') ride.leftM = walkLengthM(legAt(now.leg));
    if (now.kind === 'wait' && legAt(now.leg)?.type === 'ride') { ride.train ??= guessTrain(now.leg); loadArrivals(now.leg); }
    if (now.kind === 'wait' && legAt(now.leg)?.type === 'bus') startBusWait(now.leg);
    if (now.kind === 'ride') { const leg = legAt(now.leg); if (leg?.type === 'bus') bus.watch(bus.board(leg)?.routeId || null); }   // 탄 버스 노선 실시간은 계속(탄 차는 모른다 — 내 위치에 그린다)
    bus.routeOnly?.(true);
    following = true; cam = null; camKey = '';
    locate();
    draw();
    startTimers();
    tick();
    // 걷기 · 기다리기는 내 위치(아직 없으면 지금 걷는 길 처음)로 — 지하철을 타는 중이면 따라가기 루프가 탄 열차로 옮긴다
    const walkPath = now.kind === 'walk' ? (legAt(now.leg) as { path?:LngLat[] } | undefined)?.path : null, spot = knownFix() ?? walkPath?.[0];
    aim = spot && step()?.kind !== 'ride' ? {at: ride.at, spot} : null;
    if (spot && step()?.kind !== 'ride') map.easeTo({center: [...spot], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 700});
  }
  // 앱 카드 · 시트 높이가 바뀜(본체 setPadding): 걷기 · 기다리기 · 버스를 따라가는 중이면 내 위치(없으면 출발 때 옮긴 자리)를 새 패딩 위 가운데로 다시 옮기고 true.
  //  패딩만 옮기면(easeTo padding) 막 시작한 내 위치 이동이 끊겨 경로 전체 보기에 남았다 — 「이 길로 출발」 뒤 앱이 시트를 닫고 카드를 그리며 곧바로 보낸다.
  //  다음 위치가 와야(서 있으면 한참) 내 위치로 갔다(2026-12-02 사용자 「한참있다가 내위치로가네」).
  //  지하철을 타는 중(따라가기 프레임이 새 패딩으로 잡는다) · 도착 · 따라가기를 놓았으면 false — 본체가 패딩만 옮긴다
  function repad():boolean {
    const current = step();
    if (!ride || !current || !following || infoOn || current.kind === 'done' || (current.kind === 'ride' && legAt(current.leg)?.type === 'ride')) return false;
    const spot = knownFix() ?? (aim?.at === ride.at ? aim.spot : null);
    if (!spot) return false;
    map.easeTo({center: [...spot], zoom: Math.max(map.getZoom(), FOLLOW_ZOOM), padding: pad(), duration: 600});
    return true;
  }
  function stop() {
    if (!ride) return;
    const log = devLog();
    if (log?.recording) log.end('그만둠', logInfo());   // 도착 뒤 ✕ 는 이미 끝냈다
    stopTimers();
    clearTimeout(doneTimer); doneTimer = 0; arrivalHeld = false;
    ride = null; painted = ''; shown = null; aim = null; noLocation = false;
    keep();
    legState(null);
    setInfo(false);
    gpsMode();   // 덜 정확하게 받던 중이면 원래대로(아래 unlocate 가 끄기 전에)
    labelMode();
    alerts?.clear();
    bus.ride(null, null, false); bus.watch(null); bus.routeOnly?.(false);
    walked(-1, null);
    unlocate();
    drawRideCard(host, null, actions);
    document.body.classList.remove('riding-along');
  }
  // 지도에서 열차를 누름: 타고 가는 지하철 구간과 같은 노선이면 그 열차로 바로잡는다(시트는 열지 않는다). true 면 처리함
  function tapTrain(plan:{ id:string }):boolean {
    const current = step();
    if (!ride || !current || current.kind === 'walk' || current.kind === 'done') return false;
    const leg = legAt(current.leg);
    if (leg?.type !== 'ride' || !plan.id.startsWith(`${leg.line}:`)) return false;
    ride.train = plan.id; ride.choosing = false;
    // 「다른 열차예요 ›」로 고르려고 지도를 끌었어도 고른 열차를 따라간다 — 기다리기면 advance 가, 타는 중이면 여기서 따라가기를 켜고 그 열차로 옮긴다
    //  (열차가 역에 서 있으면 따라가기 루프가 깨지 않아 프레임 카메라만으로는 안 간다)
    if (current.kind === 'wait') { advance(); return true; }
    following = true; cam = null; camKey = '';
    const chosen = planOf(plan.id);
    if (chosen) { const at = trainLngLat(chosen as never); map.easeTo({center: [at.lng, at.lat], zoom: Math.max(map.getZoom(), RIDE_ZOOM), padding: pad(), duration: 600}); }
    draw();
    return true;
  }
  // 바깥에서 도착을 알림(앱 rideArrived — 잠금 화면 Live Activity 가 서버에서 「슝 도착!」으로 끝났다 · 2026-12-04 사용자 선택 B):
  //  지금 단계 · 위치 · 시각과 상관없이 평소 도착과 같은 길(advance)로 넘긴다. 타고 가기가 없거나 이미 도착이면 false(아무것도 안 한다)
  function arrive():boolean {
    const current = step();
    if (!ride || !current || current.kind === 'done') return false;
    walked(ride.legs.length - 1, null);   // 건너뛴 걷기까지 모두 흐리게
    ride.ridden = null; bus.ride(null, null, false); bus.watch(null);   // 타던 · 기다리던 버스는 놓는다
    ride.at = ride.steps.length - 2;   // 도착 바로 앞 단계에서 한 걸음 — 도착 판정 · 기록 · 카메라 · 카드는 advance 그대로
    advance();
    return true;
  }
  // 타고 가는(짐작 · 바로잡은) 열차: 길찾기가 고른 열차와 달라도 지도에 늘 보이게(journey trainShown 은 경로 구간을 지날 열차만 남긴다)
  const rideTrain = (plan:{ id:string }):boolean => !!ride && ride.train === plan.id;
  // 타고 가는 지하철 구간의 역 번호(지도에서 흐리게 하지 않는다) — 경로가 바뀔 때만 다시 모은다
  let lit:{ legs:RideLeg[] | null; ids:ReadonlySet<string> } = {legs: null, ids: new Set()};
  const stationIds = ():ReadonlySet<string> => {
    const legs = ride?.legs ?? null;
    if (lit.legs !== legs) lit = {legs, ids: new Set((legs ?? []).flatMap(leg => leg.type === 'ride' ? leg.stations.map(String) : []))};
    return lit.ids;
  };
  // 개발 도구(가짜 GPS · web/dev/fake_gps)가 경로를 따라 재생할 거리: 구간 · 지금 단계 · 붙든(없으면 짐작 · 탄) 열차 · 붙들었나(열차가 들어와 탈 수 있다)
  const devPlay = () => { const current = step(); return ride && current ? {legs: ride.legs, step: current, train: ride.train} : null; };
  return {start, startChecked, resume, stop, arrive, repad, logReady, tapTrain, rideTrain, devPlay, get active() { return !!ride; }, get followingTrain() { return followingTrain(); }, get infoScreen() { return infoOn; }, get riding() { return step()?.kind === 'ride'; }, get stationIds() { return stationIds(); }};
}
