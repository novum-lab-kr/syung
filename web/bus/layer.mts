// Seoul bus map contract v1: /data/bus/{routes,stops}.json and /api/bus/live.
// Selected routes sit below the subway. Buses and BUS posts share the train WebGL overlay.
import { liveText, locale, tr, trPieces } from '../i18n/index.mts';
import { busLabel, busWords, placeLabel } from '../lib/place-name.mts';
import {buildBusPath, busPointAt, busPathSlice, busPathPasses, snapBusToPath, nextBusMotion, retimeBusMotion, followBusPace, withBusFade, busFade, busLeadDistance, busPaceLead, busKstHour, busMotionDistance,
  validCoordinate, intersects, contains} from './motion.mts';
import {BusRenderer, busMercator, projectBusPoint, busModelScale, busPostScale, busStopGrowFrom} from './mesh.mts';
import {BusRoadNetwork,busLinePointAt,busMetresPerPixel} from './roads.mts';
import {BUS_REGIONS,BusRegionFeed,busRegionOf,pickRegionRoutes,readRegionIndex,readRegionRoute,regionCandidates,regionLead,regionLimit} from './regions.mts';
import {createChangedTiles} from '../map/tile_stamp.mts';
import {journeyCasingPaint,journeyRidePaint,journeyStopPaint} from '../lib/journey_map_style.mts';
import {afterTurn} from '../ui/heading_up.mts';
import type {ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MapLibre, MapSourceDataEvent} from 'maplibre-gl';
import type {FeatureCollection} from 'geojson';
import type {Box, BusMotion, BusPath, BusPoint, LngLatPt} from './motion.mts';
import type {BusItem} from './mesh.mts';
import type {BusRegion,RegionRoute} from './regions.mts';
import type {SnappedLine, LineSample, RoadFeature, RoadAreaFeature} from './roads.mts';

// 버스 자료 v1(/data/bus/routes.json · stops.json · /api/bus/live) 가운데 이 파일이 읽는 칸
interface RawStop { id:unknown; name?:unknown; lng:number; lat:number; arsId?:string }
interface RawRoute { id:unknown; name?:unknown; type?:string; path:unknown; line?:unknown; stopIds?:unknown; stopSequences?:unknown[]; pathSource?:string; start?:string; end?:string }
export interface BusStop { id:string; name:string; lng:number; lat:number; arsId?:string; kerb?:{ version:number; coordinate:LngLatPt } }
// 노선 선 + 그 선 위 정류장 거리(geometry 가 붙인다)
type StopsPath = BusPath & { stops:{ stop:BusStop; distance:number }[] };
export interface BusRoute {
  id:string; name:string; type:string; path:LngLatPt[]; line?:unknown; stopIds:string[]; stopSequences:(number | null)[]; bbox:Box; approximate:boolean;
  geometry:StopsPath | null; snapped?:SnappedLine; start?:string; end?:string;
  marks?:number[];   // 서울 밖 지역 노선: 정류소 순번 - 1 → 선 위 거리(m) — 서지 않고 지나는 지점도 순번을 차지한다(geometry.stops 에는 서는 곳만)
}
export interface BusData { routeById:Map<string, BusRoute>; stopById:Map<string, BusStop>; routesByStop:Map<string, BusRoute[]>; source?:unknown }
// 실시간 응답(/api/bus/live?routes=…)
interface LiveRow { id:string; routeId:string; lng:number; lat:number; heading?:number | null; receivedAt?:unknown; stopSequence?:unknown; mock?:boolean; precision?:string; remainingSeats?:unknown }
interface RouteState { status?:string; retryAfterSeconds?:number; refreshSeconds?:number; fetchedAt?:unknown; ageSeconds?:unknown }
interface LivePayload { schemaVersion?:number; mode?:string; buses:LiveRow[]; routes?:Record<string, RouteState>; fetchedAt?:unknown; pollAfterSeconds?:unknown }
// 도착 정보 응답(/api/bus/live?stop=…)의 줄 · 버스(etaAt 은 이 화면이 붙인다)
interface ArrivalBus { message?:string; seconds?:number; last?:boolean; etaAt?:number | null }
interface ArrivalRow { routeId:string; name?:string; type?:string; direction?:string; buses?:ArrivalBus[] }
interface ArrivalsPayload { schemaVersion?:number; arrivals:ArrivalRow[]; status:string; mode?:string; fetchedAt?:unknown; ageSeconds?:unknown; errors?:{ code?:string }[] }
// 정류장 시트 한 줄: 우리 노선(live) 또는 도착 정보에만 있는 번호
interface StopItem { route:BusRoute | { id:string; name?:string; type?:string }; row:ArrivalRow | undefined; live:boolean }
interface Arrivals { stopId:string; state:string; rows:ArrivalRow[]; misses:number; mode?:string; fetchedAt?:number | null; gotAt?:number; code?:string }
// 선을 그릴 수 있는 노선(자료의 노선, 또는 노선을 못 맞춘 길찾기 구간의 임시 노선)
type RouteLike = Pick<BusRoute, 'id' | 'name' | 'path' | 'type' | 'approximate' | 'stopIds'> & Partial<Pick<BusRoute, 'geometry' | 'snapped' | 'line'>>;
// 길찾기 버스 구간(ui/journey 가 넘긴다) — displayRoute 는 노선을 못 맞췄을 때 이 화면이 붙인다
// routeId · fromId · fromArs: 서버가 서울 버스 자료에 맞춘 노선만 싣는 노선 id · 타는 정류장 id · 번호(경기 · 인천 · 마을은 없다 · 번호는 빈 글자일 수 있다)
export interface BusLeg { type:string; routeId?:unknown; route?:unknown; fromId?:unknown; fromArs?:unknown; toId?:unknown; path:LngLatPt[]; color?:string; shaped?:boolean; displayRoute?:RouteLike }
type JourneyLegIn = Omit<BusLeg, 'path'> & { path?:LngLatPt[] };   // 넘어오는 길찾기 구간(걷기 · 지하철은 path 가 없을 수 있다)
// 화면의 버스 한 대
interface FleetBus {
  row:LiveRow; route:BusRoute; path:StopsPath; motion:BusMotion; observed:number | null; fetched:number | null; received:number | null; stale:boolean; receivedWall:number;
  snapped:number; history:{ t:number; d:number }[]; mock:boolean; status?:string;
  spot?:{ distance:number; coordinate:LngLatPt };   // 원래 선 위 자리(regionSpot — 서 있는 동안 다시 쓴다)
  part?:{ from:number; to:number; line:SnappedLine };   // 버스 앞뒤만 도로에 맞춘 선(regionPose)
  since?:number | null;   // 서울 밖: snapped 정류소를 지난 때(regionMotion)
  passed?:Passed | null;   // 도착 정보로 안 '이 정류장은 지났다'(passedBy). 그 뒤의 새 위치를 받으면 버린다
}
interface Passed { t:number; d:number }
interface Pace { bin:number; hours:Record<string, unknown> }
type Selection = { kind:string; id:string };
// 남은 좌석 수: 0 은 만석. 모르거나(null) 칸이 없는 응답이면 null
const seatsLeft = (value:unknown):number | null => typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;

// 아래 시트 몸통(정류장 · 노선 · 버스)의 그릴 거리 — 고르기 · 셈은 여기(시험이 본다), 그리기는 bus/sheet_view.tsx(Preact)
// 글자 칸은 옛 HTML 에서 한 덩어리였던 글자 그대로(Preact 가 글자 노드를 둘로 가르면 글자 간격이 달라진다)
export interface BusBadgeView { name:string; ko:string; long:boolean; color:string }   // 노선 번호 배지(.bus-num) · ko: 외국어 화면에서 옆에 둘 원문(차에 적힌 번호 · 없으면 빈 글)
export interface BusStopButton { what:string; label:string; aria:string }   // [노선 전체] · [버스 따라가기] · [정류장으로] — aria '' 면 없음
export interface BusFollowLineView { following:boolean; badge:BusBadgeView; state:string; arrival:string; buttons:BusStopButton[] }
export type BusRowTime = { kind:'wait' } | { kind:'none' } | { kind:'soon' } | { kind:'eta'; where:string; at:number; left:string } | { kind:'away'; text:string };
export interface BusRowView { routeId:string; live:boolean; pressed:boolean; badge:BusBadgeView; direction:string; tag:string; time:BusRowTime }
export interface BusHeroView {
  one:boolean; button:boolean; routeId:string; pressed:boolean; badges:BusBadgeView[]; more:number; direction:string; onMap:boolean; next:string;
  trackRoute:string | null; ratio:number; prev:string; stop:string; after:string;
}
export interface BusEndedView { routeId:string; name:string; ko:string; live:boolean; pressed:boolean }
export interface BusStopSheetView {
  kind:'stop'; name:string; arsId:string; compact:boolean; refresh:{ clock:string; loading:boolean } | null; followLine:BusFollowLineView | null;
  note:string; stopNote:string; mock:boolean; hero:BusHeroView | null; rows:BusRowView[]; ended:BusEndedView[];
}
export interface BusRouteSheetView {
  kind:'route'; typeName:string; typeColor:string; name:string; ko:string; approx:boolean; note:string;
  grid:{ next:string; onPath:boolean; clockLabel:string; time:string; seats:number | null } | null;   // 버스를 골랐고 위치가 있을 때만 · seats: 남은 좌석 수(0 은 만석, null 은 모름 — 줄을 안 보인다)
}
export type BusSheetView = BusStopSheetView | BusRouteSheetView;
type Rect = [number, number, number, number];
type XY = [number, number];
type Timer = ReturnType<typeof setTimeout> | 0;
// 기둥 하나를 놓아 본 자리(fits)
interface Spot { world:Readonly<XY>; rectangle:Rect; spacing:Rect; base:ScreenPt; exit:Rect | undefined; crowded:boolean }
interface ScreenPt { x:number; y:number }
interface StopFeature { type:string; geometry:{ type:string; coordinates:LngLatPt }; properties:{ id:string; name:string; type:string } }
interface StopHit { id:string; x:number; y:number; bounds:Rect; visualBounds:Rect }
interface BusHit { x:number; y:number; bounds:Rect; bus:FleetBus; coordinate:LngLatPt; heading:number; laneWidth:number | undefined; scale:number }
interface StopView { project:(world:readonly number[], z:number)=>ScreenPt | null; width:number; height:number; zoom:number; unit:number; origin:Readonly<XY>; bearing?:number; phone?:boolean; selected?:string | null; tint?:((f:StopFeature)=>number[]) | null; growFrom?:number | null; stand?:StandAt | null; free?:StandFree | null; road?:((world:Readonly<XY>)=>boolean) | null }
// 기둥 자리(mercator): 국토부 건물(심시티)이면 건물 벽에서 띄운 곳, 아니면 null(제자리) — 본체가 열차 캔버스(map/overlay standAt)에서 받아 넘긴다
type StandAt = (kind:'exit' | 'stop', lngLat:readonly number[])=>Readonly<XY> | null;
// 비켜 세운 정류장 자리(mercator)가 건물 바닥 · 벽 wallM(m) 안이 아닌가 — 국토부 건물(심시티)일 때만 있다(본체가 넘기는 map/overlay standFree() 가 그때만 이 함수, 아니면 null)
type StandFree = (world:Readonly<XY>, wallM:number)=>boolean;
type BusLegOut = { type:string; routeId:string; route:string; path:LngLatPt[]; color:string } | null;
// 지도: 시험의 가짜 지도에는 없을 수 있는 것(코드가 ?. · 있는지 보고 쓴다)은 선택 칸
type Optional = 'querySourceFeatures' | 'project' | 'getBearing' | 'getPitch' | 'easeTo' | 'moveLayer' | 'isMoving' | 'getCenter' | 'triggerRepaint';
type BusMap = Omit<MapLibre, Optional> & Partial<Pick<MapLibre, Optional>>;
// 본체가 넘기는 것(이 파일이 쓰는 칸만)
export interface BusLayerOptions {
  map:BusMap; phone?:boolean; beforeId?:string; onSelect?:(view:BusSheetView | null)=>((view:BusSheetView | null)=>void) | null | undefined | void; onClear?:()=>void; onRelease?:()=>void; fetcher?:typeof fetch;
  requestRender?:()=>void; getExitCoordinates?:()=>LngLatPt[]; onRouteSelect?:(leg:BusLegOut, o?:{ fit:boolean })=>void; onFollow?:(id:string | null)=>void;
  followedBus?:()=>string | null; sheetPad?:()=>number; onFollowView?:(on:boolean)=>void; frameMs?:()=>number;
  standAt?:((kind:'exit' | 'stop', lngLat:readonly number[], zoom:number, avoid?:{ key:number; at:(mx:number, my:number)=>boolean } | null)=>Readonly<XY> | null) | null; standKey?:()=>unknown; standFree?:(()=>StandFree | null) | null;   // 출구 · 정류장 기둥 자리(StandAt) · 그 자리가 바뀌면 달라지는 값(배치 기억을 다시 셈)
  vehiclesOff?:()=>boolean;   // 참이면 움직이는 버스를 안 그린다(노선 선 · 정류장은 그대로) — 본체: 길찾기 경로를 보는 동안(타고 가기 전)
}
// 차 모양마다 크기 규칙(모델의 몫): widthK 모델 폭(차로에 맞출 때), halfWidth 클릭 상자 반폭, growFrom 이 줌 위로는 지도와 같이 커짐(없으면 화면 크기 상한)
// 가마(조선): 장대까지 폭 1.3, 줌 17 위로는 지도와 같이 커진다(2026-10-10 덕배: 확대할수록 작아 보여 안 보였다)
// sizeK: 줌 15 부터 크기 배수 — 버스는 따라가기(줌 17)에서 화면 약 37 × 12 px 라 '쥐똥만' 했다(2026-10-20 덕배), 가마는 따로 맞춰 둔 크기 그대로
// growFrom: 이 줌 위로는 화면 크기 고정을 풀고 지도와 같이 커진다 — 버스 18(행님 2026-10-22: 18 이상에서 축소되지 않게, 스타크래프트 버스 유닛도 이 칸) · 가마 17
// dotPx: 평면 모드 점 — 차로 · 땅 위 크기를 따르지 않고 늘 화면 지름 이만큼(줌 13 기준, 줌 하나 오를 때마다 2^(1/8)배 — 열차 점과 같은 비율, 조금 작게)
// screenK: 화면 크기 방식(size 'screen')일 때만 더 곱하는 배수 — 기본 지도 버스만 20% 작게(2026-12-29 사용자 「버스 크기좀 좀 줄이고싶은데」). 심시티(ground)는 그대로,
//   누르는 범위는 줄이기 전 크기로 잰다
// sameSize: 화면 크기 방식일 때 차로 폭에 맞추지 않는다 — 줌이 같으면 모두 보통 차로(약 3.6 m 이하)의 크기. 넓은 차로의 버스만 줌 18 에서 1.38배까지 컸다(2026-12-29 사용자 「버스 크기 큰게있고 작은게있는데?」)
type BusLook = { widthK:number; halfWidth:number; growFrom?:number; sizeK?:number; screenK?:number; sameSize?:boolean; dotPx?:number };
const UNIT_LOOK:BusLook={widthK:1.12,halfWidth:.56,growFrom:18,sizeK:1.6};   // 아래 표에 없는 모양(스타크래프트 유닛)
export const BUS_LOOKS:Record<string, BusLook>={bus:{...UNIT_LOOK,screenK:.8,sameSize:true},palanquin:{widthK:1.3,halfWidth:.65,growFrom:17,sizeK:1},dot:{widthK:1.2,halfWidth:.6,dotPx:16}};
// 도시 차가 멀리서 안 사라지게 키우는 규칙(city/life.mts grow — 도시 팩 carSizeM[0] 4.3 m 차가 5 px 밑으로 안 줄게): 땅 위 크기 버스도 같은 배수로 키운다
const CITY_CAR_M = 4.3, CITY_CAR_MIN_PX = 5;
// 땅 위 크기 버스를 모두 이만큼 키운다 — 줌 18 크기(약 14 m)를 그대로 두면 따라가기(줌 17)에서 약 30 × 11 px 로 '쥐똥만' 하던 37 × 12 px 보다 작았다
// (2026-12-14 사용자: 모두 조금 키움 → 실제 도로(차로 약 3.5 m) 줌 17 에서 약 37 × 14 px · 땅 위 약 18 m)
const GROUND_K = 1.15;
export type BusSize = 'screen' | 'ground';
// 도로 위 버스 크기(scale — 몸 길이 3.1 × scale 화면 px). laneWidth: 달리는 차로 폭(m) · lat: 위도
// size 'screen'(기본 모드): 줌 15 ~ growFrom 에서는 화면 크기를 지킨다 — 멀리서도 눈에 띄게
// size 'ground'(심시티 — 도시 차와 같이 달린다): growFrom 줌의 크기를 땅 위에 고정한다. 화면 크기를 지키면 축소할수록 땅 위에서 커져
//   줌 15 에서 몸 길이가 약 113 m(도시 차의 10배쯤)였다(2026-12-14 사용자 「심시티에서 화면 축소하면 버스크기가 어마어마해지네」). 멀리서는 도시 차와 같은 배수로만 키운다
export function busRoadScale(zoom:number, lat:number, laneWidth:number, look:BusLook, size:BusSize='screen'):number {
  const mpp=busMetresPerPixel(zoom,lat),fit=look.sameSize&&size==='screen'?0:laneWidth*.88/(look.widthK*mpp);   // 0 이면 늘 바닥(줌 15 크기) · 가마는 장대까지 폭이 1.3
  // 차로 폭에 맞추면 줌 15에서 4px · 16에서 8px 로 줄어 사라진 것처럼 보였다(2026-10-08 덕배): 줌 15 크기 밑으로는 줄이지 않는다
  const near=(z:number,f:number)=>Math.min(busModelScale(z),Math.max(busModelScale(BUS_ZOOM.buses),f));   // (fit 은 줌마다 2배: growFrom 줌의 값은 fit/grow)
  if(size==='ground'){const from=look.growFrom??18,grow=2**(zoom-from);return near(from,fit/grow)*grow*(look.sizeK||1)*GROUND_K*Math.max(1,CITY_CAR_MIN_PX*mpp/CITY_CAR_M);}
  // 조선 모드의 가마: 줌 17 위로는 지도와 같이 커진다 — 줌 17 에서 보이는 크기(땅 위 약 18 m)를 그대로 (2026-10-10 덕배: 확대할수록
  // 작아 보여 안 보인다. 화면 크기를 12~16.5 px 로 묶어 줌 20 에서는 땅 위 3 m 로 줄었다)
  const grow=2**(zoom-(look.growFrom??17));
  return (look.growFrom&&zoom>look.growFrom?near(look.growFrom,fit/grow)*grow:near(zoom,fit))*(look.sizeK||1)*(look.screenK||1);
}

// 정류장은 줌 16 부터(2026-12-10 사용자 「버스정류장은 너무 많으니 확대했을 때만」 — 정류장 이름도 정류장과 같이) — 버스는 15 그대로
export const BUS_ZOOM = {routes: 0, buses: 15, stops: 16, labels: 16, nearby: 16};   // nearby: 노선을 안 골라도 주변 버스를 받아 그리는 줌
// 노선 선은 줌 from~to 사이에서 미리 맞춘 표시선(lod 'plan') → 심시티 도로에 붙인 선(lod 'road')으로 엇갈려 바뀐다(2026-10-11 행님: 15 에서
// 선이 툭 바뀜). 도로 선은 진하게 밑에 깔고 위의 표시선이 from → to 동안 사라진다 — 둘 다 반투명해 흐려지는 때가 없게. 도로 모으기도 from 부터.
// 차량 차로 · BUS 기둥은 BUS_ZOOM 그대로. (속성 따라 다른 줌 식은 타일 줌 · 그 +1 에서만 값을 구하므로 멈춤점은 정수 줌 둘만)
export const BUS_ROAD_LINE = {from: 14, to: 15};
// 짝(도로에 붙인 선)이 없는 표시선(lod 없음)은 어느 줌에서나 그대로
const lodOpacity:ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], BUS_ROAD_LINE.from, 1, BUS_ROAD_LINE.to, ['match', ['get', 'lod'], 'plan', 0, 1]];
const JOURNEY_APPROACH_M = 5000;   // 길찾기: 탈 곳까지 이만큼(선 따라) 안에서 오는 버스만 — 열차의 앞길 8정거장과 비슷하게(10~15분)
export const BUS_TYPES:Record<string, { name:string; light:string; dark:string }> = {
  trunk: {name: tr('간선'), light: '#3567C8', dark: '#7FAAFF'},
  branch: {name: tr('지선'), light: '#328044', dark: '#7AC98C'},
  express: {name: tr('광역'), light: '#C74744', dark: '#FA9991'},
  circular: {name: tr('순환'), light: '#916900', dark: '#E8C455'},
  night: {name: tr('심야'), light: '#3567C8', dark: '#7FAAFF'},
  airport: {name: tr('공항'), light: '#63747B', dark: '#A4B5BB'},
  village: {name: tr('마을'), light: '#328044', dark: '#7AC98C'},
  other: {name: tr('버스'), light: '#63747B', dark: '#A4B5BB'},
};
const SOURCE_ROUTES = 'bus-routes';
const LAYERS = ['bus-route-casing','bus-route-road','bus-route-approx','bus-route-stop'] as const;
const STALE_MS = 120000, EXPIRE_MS = 600000;
const REGION_NEAR_M = 80;   // 서울 밖 지역 버스를 화면 안인지 거를 때의 여유(도로에 맞추며 옮겨지는 거리: 도로 후보 25 m + 차로)
const REGION_PART_M = 300, REGION_EDGE_M = 100;   // 서울 밖 지역 버스 앞뒤로 도로에 맞출 길이 · 다시 자를 가장자리(m)
const MOTION_SLACK_MS = 2000;   // 서버가 retryAfter 보다 조금 늦게 받는 차례(호출 간격 대기)에도 닿아서 서 있지 않게
// 주변 버스 노선 묶음: 가운데가 화면 짧은 변의 이만큼 옮겨지거나 줌이 이만큼 바뀌어야 다시 고른다(조금 밀 때마다 버스가 바뀌고 요청이 나가지 않게).
// 묶음이 바뀌어도 주변 버스 요청끼리는 이 간격을 둔다
const NEARBY_KEEP = {move: .25, zoom: .5}, NEARBY_GAP_MS = 2000;
const REGION_RETRY_MS = 30000;   // 서울 밖 지역의 노선 목록 · 노선 파일을 못 받았을 때 다시 받는 간격
interface NearbyView { at:readonly number[]; zoom:number; centre:LngLatPt }   // 지금 화면 가운데(mercator · 경위도)와 줌
const VIEW_MAX_WAIT_MS = 1000;   // 카메라가 쉬지 않고 움직일 때(따라가기) 화면 상자 · 도로 · 정류장 · 노선 선을 새로 잡는 간격
// #buslines: 노선 점검용. 서울 버스 노선 전체를 종류 색으로, z14 부터 번호까지 그린다(정류장은 BUS 간판이 있어 점을 찍지 않는다).
// 실제 화면과 같은 선: 도로에 맞춘 표시선, z15 부터는 화면 안을 심시티 도로 중심선에 붙인다.
// 선을 누르면 그 노선만 골라 버스 · 정류장을 위에 겹쳐 본다.
const SOURCE_CHECK = 'bus-check', CHECK_LAYERS = ['bus-check-line','bus-check-label'] as const;
const collection = (features:unknown[]) => ({type: 'FeatureCollection', features}) as FeatureCollection;
const feature = <P,>(type:string, coordinates:unknown, properties:P) => ({type: 'Feature', geometry: {type, coordinates}, properties});
const text = (value:unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'} as Record<string, string>)[c]!);
const timestamp = (value:unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const boundsArray = (bounds:{ getWest():number; getSouth():number; getEast():number; getNorth():number }):Box => [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];
const padded = (b:Readonly<Box>):Box => { const x = (b[2] - b[0]) * .12, y = (b[3] - b[1]) * .12; return [b[0] - x, b[1] - y, b[2] + x, b[3] + y]; };
const boundsOf = (points:LngLatPt[]) => points.reduce((b:Box, p):Box => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
const color = (route:{ type?:string }, theme:string) => (BUS_TYPES[route.type!] || BUS_TYPES.other!)[theme as 'light' | 'dark'];
// 노선 번호 배지: 흰 글자라 밝은 쪽 색. '7101파주' · '새벽A148' 같은 긴 번호(5글자 이상)는 글자를 줄여 칸 안에
// 지도 딱지 글: 프레임마다 대마다 묻는다 — 번호마다 한 번만 옮긴다(언어를 바꾸면 화면이 새로 열린다)
const vehicleLabels = new Map<string, string>();
const vehicleLabel = (name:string) => { let shown = vehicleLabels.get(name); if (shown === undefined) vehicleLabels.set(name, shown = busLabel(name)); return shown; };
const isLongNumber = (shown:string) => [...shown].length > 4;
const routeBadge = (route:{ name?:string; type?:string }) => { const shown = busLabel(String(route.name ?? '')); return `<span class="bus-num${isLongNumber(shown) ? ' bus-num-long' : ''}" style="--c:${color(route, 'light')}">${text(shown)}</span>`; };
const typeName = (route:{ type?:string }) => (BUS_TYPES[route.type!] || BUS_TYPES.other!).name;
const badgeView = (route:{ name?:string; type?:string }):BusBadgeView => { const {main, ko} = busWords(String(route.name ?? '')); return {name: main, ko, long: isLongNumber(main), color: color(route, 'light')}; };
const PASSED_M = 20;   // 지난 버스를 세울 자리(정류장 너머 m) — '오고 있는 버스' 여유 15 m(approachingBus) 바로 밖
const PASSED_CLOSING = 20;   // 지난 버스를 그리로 보내는 빠르기(m/s) — 보통(10)보다 빨리, 오는 것처럼 보이는 시간을 줄인다
const ARRIVAL_POLL_MS = 30000, ARRIVAL_RETRY_MS = 6000, ARRIVAL_RETRIES = 10;   // 정류장을 연 동안 30초마다 계속. 못 받으면 6초 뒤, 잇따라 10번 넘게 못 받으면 다시 30초마다
// 서울시 도착 문구 '6분후[3번째 전]' · '[막차] 10분후[6번째 전]' · '운행종료' → 크게 쓸 때 · 작게 쓸 덧말
export function arrivalParts(bus:ArrivalBus | null | undefined) {
  let message = String(bus?.message || '').trim(), last = !!bus?.last;
  if (message.includes('[막차]')) { last = true; message = message.replace(/\[막차\]\s*/g, ''); }
  const where = message.match(/\[([^\]]+)\]\s*$/);
  const when = (where ? message.slice(0, where.index) : message).trim()
    .replace(/^(\d+)분(\d+초)?\s*후$/, '$1분 후').replace(/^\d+초\s*후$/, '곧 도착') || '도착 정보 없음';
  return {when, detail: [where?.[1], last && '막차'].filter(Boolean).join(' · ')};
}
// 화면에 쓸 글: arrivalParts 는 서울시 한국어 원문을 다듬은 것(셈 · 견주기용)이라 보일 때만 지금 언어로 바꾼다. 모르는 서울시 글(출발대기 등)은 그대로
export function shownWhen(when:string):string {
  const minutes = when.match(/^(\d+)분 후$/);
  if (minutes) return tr('{n}분 후', { n: minutes[1]! });
  if (when === '곧 도착') return tr('곧 도착');
  if (when === '도착 정보 없음') return tr('도착 정보 없음');
  if (when === '운행종료') return tr('운행종료');
  return liveText(when);   // 출발대기 등 공공 자료 글 표(i18n/live) — 없으면 한국어 그대로
}
function shownDetail(detail:string):string {
  return detail.split(' · ').map(part => { const order = part.match(/^(\d+)번째 전$/); return order ? tr('{n}번째 전', { n: order[1]! }) : part === '막차' ? tr('막차') : bracketWord(part); }).join(' · ');
}
// 「[차고지출발]」 처럼 괄호째 표에 있는 글(arrivalParts 가 괄호를 뗀다) — 없으면 그대로
function bracketWord(part:string):string {
  const word = liveText(`[${part}]`);
  return word === `[${part}]` ? part : word;
}
// 가마꾼의 걸음 위상(0..1): 버스마다 고정, 한 줄로 달리는 가마들이 발을 맞추지 않게
function stepPhase(id:unknown) { let h = 2166136261; for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296; }
// 곧 오는 순서: 곧 도착(그 안에서는 남은 초), 남은 초, 출발 · 회차 대기, 운행 종료 · 정보 없음은 맨 뒤
function arrivalRank(row:ArrivalRow | null | undefined) {
  const first = row?.buses?.[0], message = String(first?.message || ''), seconds = Number.isFinite(first?.seconds) ? first!.seconds! : 0;
  if (!first || /운행종료/.test(message)) return 3e6;
  if (/곧 도착/.test(message)) return Math.min(999, Math.max(0, seconds)) / 1000;
  return seconds > 0 && /분|초/.test(message) ? seconds : 2e6;
}
const isSoon = (row:ArrivalRow | null | undefined) => /곧 도착/.test(String(row?.buses?.[0]?.message || ''));
// 첫 버스가 몇 번째 전인지(「3분후[2번째 전]」 → 2). 곧 도착 · 출발대기 · 회차대기 · 운행종료처럼 안 적힌 것은 null
const stopsAway = (row:ArrivalRow | null | undefined) => { const n = String(row?.buses?.[0]?.message || '').match(/\[(\d+)번째 전\]/); return n ? Number(n[1]) : null; };
const isEnded = (row:ArrivalRow | null | undefined) => /운행종료/.test(String(row?.buses?.[0]?.message || ''));
// 남은 초 → '7분 12초' · '48초' · '도착 중'(0이 되면 새 정보가 올 때까지)
export function countdownText(seconds:number) {
  const s = Math.max(0, Math.round(seconds));
  if (s <= 0) return tr('도착 중');
  return s < 60 ? tr('{s}초', { s }) : tr('{m}분 {s}초', { m: Math.floor(s / 60), s: String(s % 60).padStart(2, '0') });
}
const rgb = (hex:string) => [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255);
// 정류장의 버스 종류: 지나는 노선이 가장 많은 종류(같으면 BUS_TYPES 차례 — 간선 먼저). 조선 모드 청사초롱의 비단 색
export function stopType(data:BusData, id:string) {
  const count = new Map<string, number>();
  for (const route of data.routesByStop.get(id) || []) count.set(route.type, (count.get(route.type) || 0) + 1);
  let best = 'other', most = 0;
  for (const type of Object.keys(BUS_TYPES)) if ((count.get(type) || 0) > most) { best = type; most = count.get(type)!; }
  return best;
}

export function prepareBusData(routes:{ schemaVersion?:number; routes:RawRoute[]; source?:unknown }, stops:{ schemaVersion?:number; stops:RawStop[] }):BusData {
  if (routes?.schemaVersion !== 1 || stops?.schemaVersion !== 1 || !Array.isArray(routes.routes) || !Array.isArray(stops.stops)) {
    throw new Error('Unsupported bus data');
  }
  const stopById = new Map<string, BusStop>(), routeById = new Map<string, BusRoute>(), routesByStop = new Map<string, BusRoute[]>();
  for (const stop of stops.stops) {
    if (typeof stop.id !== 'string' || !validCoordinate([stop.lng, stop.lat])) continue;
    stopById.set(stop.id, {...stop, name: String(stop.name || tr('이름 없는 정류장'))} as BusStop);
  }
  for (const raw of routes.routes) {
    if (typeof raw.id !== 'string' || !Array.isArray(raw.path) || raw.path.length < 2 || !raw.path.every(validCoordinate)) continue;
    const stopEntries = Array.isArray(raw.stopIds) ? (raw.stopIds as string[]).map((id, i) => ({id, sequence: raw.stopSequences?.[i]})).filter(s => stopById.has(s.id)) : [];
    const route = {...raw, name: String(raw.name || raw.id), type: BUS_TYPES[raw.type!] ? raw.type! : 'other',
      stopIds: stopEntries.map(s => s.id), stopSequences: stopEntries.map(s => Number.isInteger(s.sequence) ? s.sequence as number : null),
      bbox: boundsOf(raw.path as LngLatPt[]), approximate: raw.pathSource !== 'api', geometry: null} as BusRoute;
    routeById.set(route.id, route);
    for (const id of new Set(route.stopIds)) {
      if (!routesByStop.has(id)) routesByStop.set(id, []);
      routesByStop.get(id)!.push(route);
    }
  }
  return {routeById, stopById, routesByStop, source: routes.source};
}

// 서울 밖 지역 노선 파일 → 지도에 그릴 노선. 정류소는 서울 정류장 자료(stopById · routesByStop)에 섞지 않는다 — 기둥 · 도착 정보 · 길찾기 이름 맞추기는 서울 것 그대로
export function regionBusRoute(raw:RegionRoute):BusRoute | null {
  const path = buildBusPath(raw.path) as StopsPath | null; if (!path) return null;
  // 파일의 점 번호 = 선의 점 번호. buildBusPath 가 겹친 점을 뺐으면 어긋나니 쓰지 않는다
  if (path.points.length !== raw.path.length) return null;
  const marks = raw.points.map(point => path.distances[point]!);
  path.stops = raw.stops.flatMap((stop, at) => raw.passing[at] ? [] : [{stop, distance: marks[at]!}]);
  return {id: raw.id, name: raw.name, type: BUS_TYPES[raw.type] ? raw.type : 'other', path: raw.path, stopIds: path.stops.map(item => item.stop.id), stopSequences: [],
    bbox: path.bbox, approximate: false, geometry: path, start: raw.start, end: raw.end, marks};
}

// Keep only segments touching the viewport. A long route's overall bbox is not enough:
// its two arms can straddle the whole screen without any of its roads being visible.
export function visibleBusRoutes(data:BusData, box:Readonly<Box>, selected:string | null = null) {
  const found:{ route:BusRoute; parts:LngLatPt[][]; rank:number }[] = [], cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
  for (const route of data.routeById.values()) {
    if (!intersects(route.bbox, box)) continue;
    const parts:LngLatPt[][] = []; let part:LngLatPt[] | null = null, rank = Infinity;
    for (let i = 1; i < route.path.length; i++) {
      const a = route.path[i - 1]!, b = route.path[i]!;
      if (!intersects([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], box)) { part = null; continue; }
      if (!part) { part = [a]; parts.push(part); } part.push(b);
      const dx = (b[0] - a[0]) * .8, dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((cx - a[0]) * .8 * dx + (cy - a[1]) * dy) / l2)) : 0;
      rank = Math.min(rank, ((a[0] + (b[0] - a[0]) * t - cx) * .8) ** 2 + (a[1] + (b[1] - a[1]) * t - cy) ** 2);
    }
    if (parts.length) found.push({route, parts, rank: route.id === selected ? -1 : rank});
  }
  return found.sort((a, b) => a.rank - b.rank || a.route.id.localeCompare(b.route.id));
}

// follow: 직접 누른 버스의 노선 — 서버가 그 노선만 10초마다 새로 받는다(하루 몫을 다 쓰면 평소 간격 · server/services/bus.py)
export function busRequestURL(routeIds:Iterable<string>, selected:string | null = null, follow:string | null = null) {
  const ids = [...new Set(routeIds)].slice(0, 8);
  const query = new URLSearchParams({routes: ids.join(',')});
  if (selected && ids.includes(selected)) query.set('focus', selected);
  if (follow && ids.includes(follow)) query.set('follow', follow);
  return `/api/bus/live?${query}`;
}

// 다음 받기까지(ms). 서버는 노선마다 캐시(30초)가 지나 새로 받을 수 있는 때(retryAfterSeconds)를 알려 준다: 그 바로 뒤에 물으면
// 대개 막 받은 자리를 받는다(30초마다 따로 물으면 캐시 나이 0~30초가 그대로 늦음에 더해졌다 — 2026-10-11 143번 중앙 69초).
// 고른 노선이 여럿이면 가장 먼저 새로워질 노선에 맞춘다. 서울시 호출은 서버가 노선마다 캐시 30초 · 하루 장부로 정해서
// 화면이 더 자주 물어도 노선마다 30초에 한 번을 넘지 않는다. 상한 60초: 서버는 90초 안에 물은 노선만 '보는 중'으로 먼저 새로 받는다.
const POLL_SLACK_MS = 2000, POLL_MIN_MS = 5000, POLL_MAX_MS = 60000, ROUTE_REFRESH_S = 30;
// 그 노선의 다음 새 자리가 서버에 생길 때까지(ms) — 모르면 null. 자주 받는 노선(refreshSeconds 10)은 묻는 그때 서버가 새로 받으니 여유 없이 묻는다
const pollSlack = (state:RouteState) => state.refreshSeconds != null && state.refreshSeconds < ROUTE_REFRESH_S ? 0 : POLL_SLACK_MS;
export const busRouteRefreshMs = (state:RouteState | null | undefined) => state && ['fresh', 'cached', 'stale'].includes(state.status!) && Number.isFinite(state.retryAfterSeconds)
  ? Math.min(POLL_MAX_MS, Math.max(POLL_MIN_MS, state.retryAfterSeconds! * 1000 + pollSlack(state))) : null;
export function busPollDelay(payload:Partial<LivePayload> | null | undefined, ids:readonly string[] = []) {
  const base = Math.min(POLL_MAX_MS, Math.max(15000, (Number(payload?.pollAfterSeconds) || 30) * 1000));   // 서버가 권하는 간격: 새 때를 모르는 노선(아직 못 받음 등)은 이대로
  return ids.length ? Math.min(...ids.map(id => busRouteRefreshMs(payload?.routes?.[id]) ?? base)) : base;
}

export function busRoutesNearStops(data:BusData, box:Readonly<Box>, chosen:readonly string[] = [], screen:{ project:(p:LngLatPt)=>ScreenPt; width:number; height:number } | null = null) {
  const priority = [...new Set(chosen)].filter(id => data.routeById.has(id));
  if (priority.length) return priority.slice(0,8);
  const cx=(box[0]+box[2])/2,cy=(box[1]+box[3])/2,rank=new Map<string, number>();
  for(const stop of data.stopById.values()) if(contains(box,[stop.lng,stop.lat])) {
    const point=screen?.project([stop.lng,stop.lat]);
    if(point&&(point.x<0||point.y<0||point.x>screen!.width||point.y>screen!.height))continue;
    const d=point?(point.x-screen!.width/2)**2+(point.y-screen!.height/2)**2:((stop.lng-cx)*.8)**2+(stop.lat-cy)**2;
    for(const route of data.routesByStop.get(stop.id)||[]) rank.set(route.id,Math.min(rank.get(route.id)??Infinity,d));
  }
  return [...rank].sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).slice(0,8).map(([id])=>id);
}

// Legacy journey legs have names, not Seoul route IDs. Require a unique name AND
// matching endpoint geometry before using an official ID for live requests.
// 길찾기 버스 구간 끝(정류장 점)에서 그린 선 끝까지 잇는 짧은 선: 원래 노선 선(plan)과 도로 보정선(road)을 따로 본다(1.5 m 미만이면 그 선은 안 잇는다)
export function busJoinLines(stop:LngLatPt, planEnd:LngLatPt, roadEnd:LngLatPt | null):{lod:'plan' | 'road'; coordinates:[LngLatPt, LngLatPt]}[]{
  const out:{lod:'plan' | 'road'; coordinates:[LngLatPt, LngLatPt]}[]=[];
  if(roadDistance(stop,planEnd)>=1.5)out.push({lod:'plan',coordinates:[stop,planEnd]});
  if(roadEnd&&roadDistance(stop,roadEnd)>=1.5)out.push({lod:'road',coordinates:[stop,roadEnd]});
  return out;
}
// 두 점 사이 거리(m)
function roadDistance(a:LngLatPt,b:LngLatPt):number{return Math.hypot((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1])*111320;}
// 도로에 붙인 선(roads.snapLine)의 distance m 자리: 이웃 샘플 사이를 보간(굵기는 앞 샘플)
function snappedAt(snapped:SnappedLine, distance:number):LineSample {
  const S = snapped.samples, i = Math.max(0, Math.min(S.length - 2, Math.floor(distance / snapped.step))), a = S[i]!, b = S[Math.min(S.length - 1, i + 1)]!;
  const t = Math.max(0, Math.min(1, (distance - a.distance) / ((b.distance - a.distance) || 1)));
  return {...a, distance, coordinate: a.coordinate.map((v, k) => v + (b.coordinate[k]! - v) * t) as LngLatPt};
}

export function journeyBusRouteIds(data:BusData | null | undefined, legs:readonly BusLeg[]) {
  if(!data)return [];
  const ids:string[]=[];
  for(const leg of legs) {
    if(leg.type!=='bus')continue;
    if(data.routeById.has(String(leg.routeId))){ids.push(String(leg.routeId));continue;}
    const matches=[...data.routeById.values()].filter(r=>r.name===String(leg.route)&&!busRegionOf(r.id));   // 서울 노선 이름으로만(서울 밖 노선은 지도에서 본 것만 들어 있다)
    if(matches.length!==1||!leg.path?.length)continue;
    const path=buildBusPath(matches[0]!.path);
    if(path&&[leg.path[0],leg.path.at(-1)].every(p=>snapBusToPath(path,p,{maxError:350})))ids.push(matches[0]!.id);
  }
  return [...new Set(ids)].slice(0,8);
}

// 정류장 도착 행 가운데 길찾기 노선 이름(route — 예 'M4403')의 것: 행 이름은 「노선 + 지역」(예 'M4403화성'). 이름 앞부분이 같고 바로 뒤가
// 숫자 · 영문 · '-' · '(' 가 아닌 것(6002 ≠ 6002-1화성 · 1101 ≠ 1101N용인)만, 예약 버스(「(예약)」 · '5100예약수원')는 뺀다(2026-11-08 사용자 결정).
// 하나로 못 좁히면 null — 그땐 걷는 시간만(예전 그대로)
export function busRowByName<Row extends { name?:unknown }>(rows:readonly Row[], route:string | null | undefined):Row | null {
  if (!route) return null;
  const found = rows.filter(row => { const name = String(row?.name ?? ''); return name.startsWith(route) && !/^[0-9A-Za-z(-]/.test(name.slice(route.length)) && !name.includes('예약'); });
  return found.length === 1 ? found[0]! : null;
}

// 길찾기 버스 구간이 노선 표시선(line)의 어디서 어디까지인지(m). 오가는 노선은 탄 곳 · 내릴 곳을 두 번씩 지나므로
// 탄 곳이 앞인 짝 가운데 길이가 탄 구간에 가깝고, 탄 구간의 ¼ · ½ · ¾ 지점이 그 사이 선에 붙는 것(같은 두 정류장 사이 다른 가지 가르기)을 고른다.
// 서버 구간의 첫 조각 방향은 정류장 → 도로 꺾임이라 쓰지 않는다. 못 맞추면 null — 그때는 노선 전체를 그린다.
const journeyRanges=new WeakMap<BusLeg, Map<BusPath | null | undefined, [number, number] | null>>();   // leg → Map(line → range): 지도를 움직일 때마다 다시 맞추지 않는다
export function journeyBusRange(line:BusPath | null | undefined, leg:BusLeg | null | undefined):[number, number] | null {
  if (!line || !leg) return null;
  let cache = journeyRanges.get(leg); if (!cache) journeyRanges.set(leg, cache = new Map());
  if (cache.has(line)) return cache.get(line)!;
  const ride = buildBusPath(leg.path); let best:{ score:number; range:[number, number] } | null = null;
  if (ride) for (const a of busPathPasses(line, ride.points[0])) for (const b of busPathPasses(line, ride.points.at(-1))) {
    if (b.distance <= a.distance) continue;
    let score = Math.abs(b.distance - a.distance - ride.total) + a.error + b.error;
    for (const q of [.25, .5, .75]) score += snapBusToPath(line, busPointAt(ride, ride.total * q).coordinate, {min: a.distance, max: b.distance, maxError: Infinity})?.error ?? Infinity;
    if (!best || score < best.score) best = {score, range: [a.distance, b.distance]};
  }
  cache.set(line, best?.range || null);
  return best?.range || null;
}

// 정류장 기둥(BUS 표지판)을 화면에 놓는다. features: 정류장 Point, exits: 출구 [lng,lat],
// view: {project(world,z), width, height, zoom, unit, origin, bearing, phone, selected, tint(f) → rgb, growFrom}. → {posts, hits}
// growFrom: 이 줌 위로는 기둥 · 출구 자리가 지도와 같이 커진다(조선 청사초롱 · 장승 — 줌 18 위에서 화면 크기 고정이면 너무 작았다, 덕배 2026-10-11)
// 정류장 기둥이 땅에서 차지하는 반지름(m) — 위 원판(반지름 7.5 · busPostScale 배 화면 px) + 0.5 m. 국토부 건물일 때 벽에서 이만큼 띄운다(CityLife.spotAt).
// 줌은 반 단계로 내려 셈(기억 칸이 줌마다 늘지 않게 · 낮은 쪽이 더 크다), 18 위로는 18 값. 커지는 모양(growFrom — 조선)은 국토부 건물 모드에 없다
// 건물 · 고가를 피해 비켜 세운 정류장은 원래 정류장 좌표에서 이만큼(지상 m)까지만 — 기둥 자리 찾기(city/life FIT_MOVE_M)와 같은 한도
const STAND_MOVE_M=15,SEOUL_M_PER_UNIT=40075016.686*Math.cos(37.5665*Math.PI/180);
export function busStopClearM(zoom:number) {
  const z=Math.min(18,Math.floor(zoom*2)/2);
  return Math.round((7.5*busPostScale(z)*SEOUL_M_PER_UNIT/(512*2**z)+.5)*10)/10;
}
export function placeStopPosts(features:StopFeature[], exits:readonly LngLatPt[], view:StopView) {
  const {project,width,height,zoom,unit,origin,bearing=0,phone=false,selected=null,tint=null,growFrom=null,stand=null,free=null,road=null}=view,posts:BusItem[]=[],hits:StopHit[]=[];
  const grow=growFrom==null?1:2**Math.max(0,zoom-growFrom);
  const bounds=(points:ScreenPt[]):Rect=>[Math.min(...points.map(p=>p.x)),Math.min(...points.map(p=>p.y)),Math.max(...points.map(p=>p.x)),Math.max(...points.map(p=>p.y))];
  const pad=(r:Readonly<Rect>,x:number,y=x):Rect=>[r[0]-x,r[1]-y,r[2]+x,r[3]+y];
  const hitBox=(r:Readonly<Rect>,minimum:number):Rect=>{const cx=(r[0]+r[2])/2,cy=(r[1]+r[3])/2,w=Math.max(minimum,r[2]-r[0]+6),h=Math.max(minimum,r[3]-r[1]+6);return[cx-w/2,cy-h/2,cx+w/2,cy+h/2];};
  // Reserve the full screen silhouettes of nearby exit pillars before placing BUS signs.
  // 출구 기둥 폭은 화면 px 로 줌 16 에서 11 · 18 에서 17(maplibre_runtime PILLAR_PX): 그 절반 + 2px 만 비운다(손가락 칸 크기로 비우면 출구 옆 정류장이 빠졌다)
  const occupied:Rect[]=[],exitHeight=(20+Math.max(0,Math.min(2,zoom-16))*8)*grow,exitHalf=(11+6*Math.max(0,Math.min(1,(zoom-16)/2)))*grow/2+2;
  for(const coordinate of exits){
    const world=stand?.('exit',coordinate)??busMercator(coordinate),base=project(world,0),top=project(world,exitHeight*unit);
    if(base&&top)occupied.push(pad(bounds([base,top]),exitHalf,5));
  }
  const scale=busPostScale(zoom)*grow,c=Math.cos(bearing),s=Math.sin(bearing);
  const candidates=features.map(f=>({f,world:stand?.('stop',f.geometry.coordinates)??busMercator(f.geometry.coordinates)}));
  // Deterministic centre-first placement; a selected stop remains at the head of the list.
  candidates.sort((a,b)=>Number(b.f.properties.id===selected)-Number(a.f.properties.id===selected)||
    ((a.world[0]-origin[0])**2+(a.world[1]-origin[1])**2)-((b.world[0]-origin[0])**2+(b.world[1]-origin[1])**2));
  const placed:Spot[]=[];
  // 겹침은 보이는 기둥끼리만 본다. 손가락 칸(44px)으로 보면 붙어 있는 정류장을 빼서 강남역 줌 16 에서 24곳 중 13곳이 안 보였다(2026-10-08 덕배).
  // 손가락 칸은 겹쳐도 된다: 누르면 가운데가 가장 가까운 정류장이 골라진다
  // 줌 16 부터는 기둥이 반쯤 겹치는 것까지 그린다: 기둥이 실제 크기(약 15 m)로 커져 13 m 떨어진 정류장(강남역7번출구 · 강남역.삼성전자)은 어느 줌에서도 하나만 보였다
  const at:XY=[0,0];   // (모서리 하나 — project 는 읽기만 한다)
  const fits=(world:Readonly<XY>):Spot | null=>{
    // 기둥 상자 여덟 모서리의 화면 사각(하나라도 안 보이면 null). 지도를 미는 동안 매 장 · 정류장마다 돌아 배열 없이 셈한다(2026-12-27)
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(let corner=0;corner<8;corner++){
      const x=corner&4?7.5:-7.5,y=corner&2?7.5:-7.5;at[0]=world[0]+(c*x-s*y)*scale*unit;at[1]=world[1]+(s*x+c*y)*scale*unit;
      const p=project(at,(corner&1?25.5:0)*scale*unit);if(!p)return null;
      left=Math.min(left,p.x);top=Math.min(top,p.y);right=Math.max(right,p.x);bottom=Math.max(bottom,p.y);
    }
    const rectangle:Rect=[left,top,right,bottom];
    if(!intersects(rectangle,[0,0,width,height]))return null;
    const spacing=pad(rectangle,2),base=project(world,0)!,postWidth=rectangle[2]-rectangle[0];
    const exit=occupied.find(r=>intersects(spacing,r));
    const crowded=zoom<16?placed.some(q=>intersects(spacing,q.spacing)):placed.some(q=>Math.hypot(q.base.x-base.x,q.base.y-base.y)<postWidth/2);
    return {world,rectangle,spacing,base,exit,crowded};
  };
  for(const {f,world} of candidates){
    let spot=fits(world);
    // 출구 기둥 자리에 찍힌 정류장(청담역 11번 출구 = 진흥아파트, 1 m)은 빼지 않고 기둥 옆으로 비켜 세운다(2026-10-09 덕배)
    // 줌 16 부터는 다른 정류장과 같은 자리(1~3 m, 석계역1번출구.A · B 등 서울 29쌍)여도 옆에 나란히 세운다
    if(spot&&(spot.exit||spot.crowded&&zoom>=16)){
      const block=(spot.exit||placed.find(q=>Math.hypot(q.base.x-spot!.base.x,q.base.y-spot!.base.y)<(spot!.rectangle[2]-spot!.rectangle[0])/2)?.rectangle)!;
      const away=Math.sign((spot.rectangle[0]+spot.rectangle[2])-(block[0]+block[2]))||1;
      // 국토부 건물(free): 비킨 자리가 건물 속 · 벽 · 고가 밑이면 거른다 — 먼저 기둥 반지름만큼 띄운 곳, 없으면 바닥만 피한 곳(강남역서초현대타워앞 줌 17, 2026-12-13).
      // 옆(화면 가로) 두 쪽이 건물 · 고가로 막히기 쉬워 화면 세로 두 쪽도 본다(가로 먼저 — free · road 가 없으면 옛 차례 그대로).
      // 비킨 자리는 원래 정류장 좌표에서 15 m 안만(stand 가 벽을 피해 이미 옮겼으면 그만큼 덜 — 리뷰 2026-12-13).
      // 그래도 다 막히면 예전처럼 건물을 안 보고 비켜 세운다(wall -1) — 정류장을 빼지는 않는다(55° 에서 강남역 둘레 두 곳이 빠졌다)
      // road: 비킨 자리가 차도 위면 거른다 — 마지막(wall -1)이 고른 자리가 차도 위일 때만 차도 밖 다른 자리(-1 가로 다음 칸 → 화면 세로까지 · 건물 · 15 m 한도는 안 봄 = wall 0)를 찾고, 없으면 그 자리 그대로.
      // 차도가 없는 곳은 예전 자리와 같다(다른 모드 포함). 종로3가역9번출구 · 신촌오거리 줌 17.6 이 -1 로 찻길에 섰다(2026-12-13)
      const home=busMercator(f.geometry.coordinates),near=(w:Readonly<XY>)=>Math.hypot(w[0]-home[0],w[1]-home[1])*SEOUL_M_PER_UNIT<=STAND_MOVE_M;
      const walls=[...free?[busStopClearM(zoom),.5]:[],-1,...road?[0]:[]],across:[number,number,number][]=[[c,s,away],[c,s,-away]],along:[number,number,number][]=[...across,[-s,c,1],[-s,c,-1]];
      let onRoad:typeof spot|null=null;
      nudge:for(const wall of walls)for(const k of [1,1.5,2,2.5])for(const [wx,wy,side] of wall<0?across:along){
        if(wall===0&&!onRoad)break nudge;   // -1 이 차도 위 자리를 못 골랐으면(다 막혀 빠지는 경우 포함) 예전 그대로 — 세로를 더 보지 않는다
        const d=15*k*side*scale*unit,moved=fits([world[0]+wx*d,world[1]+wy*d]);
        if(!moved||moved.exit||moved.crowded)continue;
        if(wall>0&&!(near(moved.world)&&free?.(moved.world,wall)))continue;
        if(!road?.(moved.world)){spot=moved;break nudge;}
        if(wall<0)onRoad??=moved;
      }
      if((spot.exit||spot.crowded)&&onRoad)spot=onRoad;
      if(spot.exit||spot.crowded)spot=null;
    }
    if(!spot||spot.exit||spot.crowded)continue;
    const touch=hitBox(spot.rectangle,phone?44:28);
    placed.push(spot);
    posts.push({world:spot.world,yaw:bearing,scale,rgb:tint?tint(f):[.25,.29,.30],selected:selected===f.properties.id});
    hits.push({id:f.properties.id,x:(touch[0]+touch[2])/2,y:(touch[1]+touch[3])/2,bounds:touch,visualBounds:spot.rectangle});
    if(posts.length>=(phone?700:1400))break;
  }
  return {posts,hits};
}

export function createBusLayer(options:BusLayerOptions) { return new BusLayer(options); }

class BusLayer {
  // 필드는 선언만(declare — 실행 코드 없음, 값은 constructor 와 메서드가 넣는다)
  declare map:BusMap; declare phone:boolean; declare frameMs:()=>number; declare beforeId:string; declare onSelect:NonNullable<BusLayerOptions['onSelect']>; declare onClear:()=>void; declare onRelease:()=>void;
  declare fetcher:(...args:Parameters<typeof fetch>)=>Promise<Response>; declare requestRender:()=>void; declare vehiclesOff:()=>boolean; declare getExitCoordinates:()=>LngLatPt[]; declare standAt:BusLayerOptions['standAt'] | null; declare standKey:()=>unknown; declare standFree:(()=>StandFree | null) | null; declare renderer:BusRenderer;
  declare stopHits:StopHit[]; declare requested:string[]; declare journeyLegs:BusLeg[]; declare journeyIds:string[]; declare roads:BusRoadNetwork;
  // 타고 가기로 탄 차와 그 차를 그릴 노선 선 위 거리(내 GPS 를 비춘 자리 — rideWith)
  declare ridden:{ id:string; distance:number } | null;
  declare watchId:string | null;
  declare nearbySet:{ data:BusData; at:readonly number[]; zoom:number; ids:string[] } | null; declare nearbyAt:number;   // 지금 주변 노선 묶음과 고른 자리 · 마지막 주변 요청 시각
  declare routeOnly:boolean; declare routeStops:{ legs:BusLeg[]; data:BusData; ids:Set<string> } | undefined;   // 타고 가기 동안 정류장 기둥은 경로 것만(setRouteOnly)
  declare onRouteSelect:NonNullable<BusLayerOptions['onRouteSelect']>; declare onFollow:(id:string | null)=>void; declare followedBus:()=>string | null; declare sheetPad:()=>number; declare onFollowView:(on:boolean)=>void;
  declare followOn:boolean; declare followUI:HTMLDivElement | null; declare followKeys:Record<string, string>; declare followParts:Record<'summary' | 'details' | 'controls', HTMLDivElement>; declare followExpanded:boolean;
  declare stopView:string | null; declare stopFollow:string | null; declare stopCamera:{ center:{ lng:number; lat:number }; zoom:number; bearing:number; pitch:number } | null;
  declare theme:string; declare enabled:boolean; declare disposed:boolean; declare data:BusData | null; declare visible:ReturnType<typeof visibleBusRoutes>; declare fleet:Map<string, FleetBus>; declare hits:BusHit[];
  declare selectedRoute:string | null; declare selection:Selection | null; declare updateDetail:((view:BusSheetView | null)=>void) | null; declare mode:string; declare status:string;
  declare pollMs:number; declare rtt:number; declare frame:number; declare frameTimer:Timer; declare pollTimer:Timer; declare viewTimer:Timer; declare moveSince:number | null; declare freshnessTimer:ReturnType<typeof setInterval> | 0; declare detailAt:number;
  declare paces:Map<string, Pace | null | Promise<void>>; declare paceIndex:Promise<Set<unknown>> | null; declare reduced:MediaQueryList; declare nearby:HTMLButtonElement | null; declare notice:HTMLParagraphElement; declare check:boolean;
  declare move:ReturnType<typeof afterTurn>; declare visibility:()=>void; declare motionChanged:()=>void; declare zoom:()=>void; declare inspect:()=>void; declare routeClick:(event:MouseEvent)=>void; declare remove:()=>void;
  declare stopNote:string; declare followNote:(text:string)=>void; declare stopNoteTimer:Timer | undefined; declare roadSoon:(ms:number)=>void; declare roadTimer:Timer | undefined; declare roadData:(e:MapSourceDataEvent)=>void;
  declare lineZoom:number; declare roadLines:boolean; declare box:Box | undefined; declare checkDetail:boolean | null | undefined; declare loading:boolean; declare staticController:AbortController | null | undefined;
  declare exitCoordinates:LngLatPt[] | undefined; declare requestKey:string | null | undefined; declare liveController:AbortController | null | undefined; declare routeStates:Record<string, RouteState> | undefined;
  feeds=BUS_REGIONS.map(region=>new BusRegionFeed(region));   // 서울 밖 지역마다 받기 상태 하나(서울은 requested · liveController …)
  declare changedRoads:ReturnType<typeof createChangedTiles>;   // 지난번 뒤로 바뀐 타일의 길만(refreshView)
  declare stopsLater:(() => void) | undefined;   // 담아 둔 정류장 표시 그리기(render stopsLater) — paintStops 가 그리고 비운다
  declare stopPlace:{ key:unknown[]; result:ReturnType<typeof placeStopPosts> } | undefined;   // 정류장 기둥 자리 기억(render)
  declare stopFeatures:StopFeature[] | undefined; declare ends:{ legs:BusLeg[]; data:BusData; map:Map<string, [number, number][]> } | undefined; declare look:string; size:BusSize='screen'; declare restoreFocus:HTMLElement | null | undefined;
  declare arrivals:Arrivals | null | undefined; declare arrivalTick:ReturnType<typeof setInterval> | 0 | undefined; declare arrivalTimer:Timer | undefined; declare arrivalController:AbortController | null | undefined;
  constructor({map, phone = false, beforeId = 'routes', onSelect = () => {}, onClear = () => {}, onRelease = () => {}, fetcher = fetch,
    requestRender = () => map.triggerRepaint?.(), getExitCoordinates = () => [], standAt = null, standKey = () => 0, standFree = null, onRouteSelect = () => {}, onFollow = () => {}, followedBus = () => null, sheetPad = () => 0, onFollowView = () => {}, frameMs = () => 0, vehiclesOff = () => false}:BusLayerOptions) {   // frameMs: 절전일 때 움직임 간격(ms, 본체)   // onFollowView(켬): 지도 우선 따라가기 화면 — 아래 시트를 내리고 올린다   // followedBus: 카메라가 지금 따라가는 버스 id(시트 쪽 주인)
    this.map = map; this.phone = phone; this.frameMs = frameMs; this.beforeId = beforeId; this.onSelect = onSelect; this.onClear = onClear; this.onRelease = onRelease;   // onRelease: 고른 정류장 · 노선 · 버스를 놓았다(앱 지도 모드 다리 busClosed)
    this.fetcher = (...args:Parameters<typeof fetch>) => fetcher(...args); // Window.fetch must not receive the BusLayer as its receiver.
    this.requestRender=requestRender;this.vehiclesOff=vehiclesOff;this.getExitCoordinates=getExitCoordinates;this.standAt=standAt;this.standKey=standKey;this.standFree=standFree;this.renderer=new BusRenderer();
    this.stopHits=[];this.requested=[];this.journeyLegs=[];this.journeyIds=[];this.ridden=null;this.watchId=null;this.routeOnly=false;this.nearbySet=null;this.nearbyAt=-Infinity;
    this.roads=new BusRoadNetwork(phone?8:32);this.changedRoads=createChangedTiles(map,[['ofm','transportation'],['roads','road']]);this.onRouteSelect=onRouteSelect;this.onFollow=onFollow;this.followedBus=followedBus;this.sheetPad=sheetPad;this.onFollowView=onFollowView;this.followOn=false;this.followUI=null;this.followKeys={};
    this.stopView=null;this.stopFollow=null;this.stopCamera=null;   // 정류장 시트에서 고른 번호: 'follow'(곧 올 버스 따라가기) | 'route'(노선 전체) · 그 버스 · 번호를 누르기 전 카메라([정류장으로])
    this.theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    this.enabled = false; this.disposed = false; this.data = null; this.visible = []; this.fleet = new Map(); this.hits = [];
    this.selectedRoute = null; this.selection = null; this.updateDetail = null; this.mode = 'unavailable'; this.status = '';
    this.pollMs = 30000; this.rtt = 500; this.frame = 0; this.frameTimer = 0; this.pollTimer = 0; this.viewTimer = 0; this.moveSince = null; this.freshnessTimer = 0; this.detailAt = 0;
    this.paces = new Map(); this.paceIndex = null;   // 배운 구간 빠르기: 노선 → {bin, hours} · null(없음) · 받는 중(Promise)
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)');
    this.nearby = document.getElementById('inspectNearbyBus') as HTMLButtonElement | null;
    this.notice = document.createElement('p'); this.notice.className = 'bus-notice'; this.notice.hidden = true;
    this.notice.setAttribute('role', 'status'); map.getContainer().append(this.notice);
    this.check = /buslines/.test(globalThis.location?.hash || ''); this.installLayers();
    // 멈춘 뒤 200 ms 에 화면 상자 · 도로 · 정류장을 새로 잡는다. 따라가기는 매 프레임 jumpTo → moveend 라 이 기다림이 끝나지 않아
    // 상자가 시작 자리에 얼고 상자 밖으로 나간 버스를 render 가 뺐다(2026-10-11 행님: 따라가는데 버스가 안 보임) — 계속 움직여도 VIEW_MAX_WAIT_MS 마다는 새로.
    // (버스 거르기는 render 가 지금 화면으로 한다. 이건 정류장 기둥 · 도로 차로 · 노선 선이 따라오게)
    // 지도 돌리기 · 따라가기의 프레임 이동(ui/heading_up afterTurn)은 멈춘 뒤 한 번 — 도는 내내 VIEW_MAX_WAIT_MS 마다 도로 · 노선 선을 다시 넣지 않게
    this.move = afterTurn(() => {
      clearTimeout(this.viewTimer); const now = performance.now(); this.moveSince ??= now;
      if (now - this.moveSince >= VIEW_MAX_WAIT_MS) { this.moveSince = null; this.refreshView(); return; }
      this.viewTimer = setTimeout(() => { this.moveSince = null; this.refreshView(); }, 200);
    });
    this.visibility = () => {
      this.stopLive();
      if (!document.hidden) { this.refreshView(); if (this.arrivals) this.loadArrivals(); }   // 다시 보면 도착정보도 30초를 기다리지 않고 바로
      else this.clearScene();
    };
    this.motionChanged = () => {
      // 움직임 줄이기는 motion.to 에 그린다 — 따라가던 버스를 track 끝(최대 2분 앞)이 아니라 지금 자리에 세운다
      if (this.reduced.matches) for (const bus of this.fleet.values()) if (bus.motion.track || busRegionOf(bus.route.id)) this.stand(bus);
      this.stopAnimation(); this.draw();
    };
    this.zoom = () => {
      if (!this.active()) this.stopLive();
      // 핀치로 줌 from 을 넘는 중이면 손 떼기(moveend)를 기다리지 않고 도로에 붙인 선을 만든다 — 없으면 표시선만 남았다가 손 뗄 때 툭 바뀐다
      if (this.lineZoom < BUS_ROAD_LINE.from && this.roadLinesPending()) this.roadSoon(0);
      this.draw(); this.updateStatus();
    };
    this.inspect = () => this.inspectNearby();
    this.routeClick = event => {
      const button=(event.target as Element).closest?.<HTMLElement>('.bus-detail [data-bus-route], .bus-detail [data-bus-refresh], .bus-detail [data-bus-stop-view]');if(!button)return;
      if(button.dataset.busRefresh!==undefined){this.refreshArrivals();return;}
      if(button.dataset.busStopView!==undefined){this.stopViewAction(button.dataset.busStopView);return;}
      this.pressRoute(button.dataset.busRoute!);
    };
    this.stopNote='';
    this.followNote=(text:string)=>{clearTimeout(this.stopNoteTimer);this.stopNote=text;if(text)this.stopNoteTimer=setTimeout(()=>{this.stopNote='';this.refreshDetail();this.renderFollowUI();},3000);};
    this.remove = () => this.destroy();
    // 도로 타일이 들어오면 새로 붙인다 — 움직이는 중에는 아직 도로에 붙인 선이 하나도 없을 때만(핀치로 막 줌 14 를 넘었을 때)
    this.roadSoon=(ms:number)=>{clearTimeout(this.roadTimer);this.roadTimer=setTimeout(()=>{if(!map.isMoving?.()||this.roadLinesPending())this.refreshView();},ms);};
    // (지도 돌리기 · 따라가기 중 온 타일은 멈춘 뒤의 한 번에 합친다 — 도는 내내 도로 · 노선 선을 다시 넣었다 · 18단계)
    this.roadData=(e:MapSourceDataEvent)=>{if(e.sourceId!=='ofm'||!e.isSourceLoaded)return;if(this.move.waiting())this.move();else this.roadSoon(250);};
    map.on('moveend', this.move); map.on('zoom', this.zoom); map.on('remove', this.remove);
    map.on('sourcedata',this.roadData);
    document.addEventListener('visibilitychange', this.visibility); this.reduced.addEventListener('change', this.motionChanged);
    document.addEventListener('click',this.routeClick);
    this.nearby?.addEventListener('click', this.inspect);
    // 노선을 안 골라도 줌 BUS_ZOOM.nearby 부터 주변 노선(최대 8개) 버스를 보인다(2026-12-28 사용자 결정 — 2026-10-07 에 껐던 것을 줌을 좁혀 다시)
    this.setEnabled(true);
    if (this.check) this.loadStatic();
  }

  installLayers() {
    const map = this.map;
    map.addSource(SOURCE_ROUTES, {type: 'geojson', data: collection([]), tolerance: 0, maxzoom: 18});   // 출처는 메뉴 '데이터 출처' 쪽에(지도 출처 칸은 지도 한 줄만)
    const layout={'line-cap':'round','line-join':'round'} as const,ride:FilterSpecification=['==',['get','kind'],'ride'];
    map.addLayer({id:LAYERS[0],type:'line',source:SOURCE_ROUTES,filter:ride,layout,paint:{...journeyCasingPaint({thin:true}),'line-opacity':lodOpacity}});
    for (const approximate of [false, true]) map.addLayer({id: approximate ? LAYERS[2] : LAYERS[1], type: 'line', source: SOURCE_ROUTES,
      filter: ['all',ride,['==', ['get', 'approximate'], approximate]], layout,
      paint: {...journeyRidePaint({thin:true}), 'line-opacity': lodOpacity, ...(approximate ? {'line-dasharray': [2, 2]} : {})}});
    map.addLayer({id:LAYERS[3],type:'circle',source:SOURCE_ROUTES,filter:['==',['get','kind'],'stop'],
      paint:{...journeyStopPaint(),'circle-opacity':lodOpacity,'circle-stroke-opacity':lodOpacity}});
    this.raiseRoute();
    if (this.check) this.installCheckLayers();
  }

  installCheckLayers() {
    const map = this.map, before = map.getLayer(this.beforeId) ? this.beforeId : undefined;
    map.addSource(SOURCE_CHECK, {type: 'geojson', data: collection([]), tolerance: 0});
    const line:FilterSpecification = ['==', ['geometry-type'], 'LineString'];
    map.addLayer({id: CHECK_LAYERS[0], type: 'line', source: SOURCE_CHECK, filter: line, layout: {'line-cap': 'round', 'line-join': 'round'},
      paint: {'line-color': ['get', 'color'], 'line-opacity': .75, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, .8, 14, 1.6, 17, 3]}}, before);
    map.addLayer({id: CHECK_LAYERS[1], type: 'symbol', source: SOURCE_CHECK, minzoom: 14, filter: line,
      layout: {'symbol-placement': 'line', 'symbol-spacing': 260, 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 11},
      paint: {'text-color': ['get', 'color'], 'text-halo-color': '#ffffff', 'text-halo-width': 1.6}}, before);
  }

  renderCheck() {
    if (!this.check || !this.data) return;
    // 공식 경로는 도로 중심선에서 중간값 6.5 m(10 m 넘게 22 %) 비껴 있어 점검 화면에서도 쓰지 않는다.
    const box = this.box, detail = !!box && this.map.getZoom() >= BUS_ZOOM.buses && !!this.map.querySourceFeatures;
    if (!detail && this.checkDetail === false) return; // 멀리서는 한 번 그린 전체 선 그대로
    this.checkDetail = detail;
    const features = [];
    for (const route of this.data.routeById.values()) {
      const properties = {routeId: route.id, name: busLabel(route.name), color: color(route, this.theme)}, line = this.lineGeometry(route);
      if (!detail || !line) { features.push(feature('LineString', line?.points || route.path, properties)); continue; }
      if (!intersects(route.bbox, box)) continue;
      // 화면 안 구간만 도로에 붙여 그린다(전 노선 전체를 6 m 간격으로 보내지 않게).
      let part:LngLatPt[] = [];
      const flush = () => { if (part.length > 1) features.push(feature('LineString', part, properties)); part = []; };
      for (const p of this.roads.snapLine(line, box).samples) { if (contains(box, p.coordinate)) part.push(p.coordinate); else flush(); }
      flush();
    }
    this.map.getSource<GeoJSONSource>(SOURCE_CHECK)?.setData(collection(features));
  }

  setTheme(theme:string) {
    if (this.disposed) return;
    this.theme = theme === 'dark' ? 'dark' : 'light';
    this.checkDetail = null; this.renderStatic(); this.renderCheck(); this.draw(); this.refreshDetail();
  }

  setEnabled(enabled:unknown) {
    if (this.disposed) return;
    this.enabled = !!enabled;
    if (!this.enabled && !this.liveIds().length) {this.stopLive();this.fleet.clear();this.hits=[];}
    this.refreshView();this.draw();
    this.updateStatus();
  }

  async loadStatic() {
    if (this.loading || this.data || this.disposed) return;
    this.loading = true; this.status = ''; const controller = new AbortController(); this.staticController = controller; this.updateStatus();
    try {
      const read = async (url:string) => { const r = await this.fetcher(url, {signal: controller.signal}); if (!r.ok) throw new Error('Bus data unavailable'); return r.json(); };
      const results = await Promise.all([read('/data/bus/routes.json'), read('/data/bus/stops.json')]) as Parameters<typeof prepareBusData>;
      if (controller.signal.aborted || this.disposed) return;
      this.data = prepareBusData(...results); this.loading = false;
      this.journeyIds=journeyBusRouteIds(this.data,this.journeyLegs);
      this.renderCheck(); this.refreshView();
    } catch (error) {
      if (!controller.signal.aborted) { this.loading = false; this.status = tr('버스 노선을 불러오지 못했어요 · 새로고침해 주세요'); this.updateStatus(); }
    } finally { if (this.staticController === controller) this.staticController = null; }
  }

  refreshView() {
    if (this.disposed || document.hidden) return;
    if (this.map.getZoom() < BUS_ZOOM.routes) { this.stopLive(); this.visible = []; this.renderStatic(); this.updateStatus(); return; }
    if (!this.data) { if(this.map.getZoom()>=Math.min(BUS_ZOOM.buses,BUS_ZOOM.stops)||this.journeyLegs.length)this.loadStatic(); return; }   // 버스(15)가 정류장(16)보다 먼저 보이니 자료는 둘 중 낮은 줌부터
    this.box = padded(boundsArray(this.map.getBounds()));
    this.visible = visibleBusRoutes(this.data, this.box, this.selectedRoute);
    // 정류장 기둥이 보이는 줌(BUS_ZOOM.stops)이면 노선을 안 골라도 도로를 불러온다 — 차도 안에 찍힌 정류장을 인도로 옮기는(kerbside) 기준이다.
    // 노선을 고르기 전엔 도로가 비어 기둥이 차도 위에 섰다(강남역 줌 17.6 · 2026-12-13)
    const zoom=this.map.getZoom();
    if(zoom>=Math.min(BUS_ZOOM.buses,BUS_ROAD_LINE.from)&&(this.check||this.chosenIds().length||zoom>=BUS_ZOOM.stops)){
      try{const read=this.changedRoads();if(!read)this.roads.update(this.map.querySourceFeatures?.('ofm',{sourceLayer:'transportation'})||[],this.map.querySourceFeatures?.('roads',{sourceLayer:'road'})||[]);else if(read.changed.size)this.roads.update(read.features[0] as RoadFeature[],read.features[1] as RoadAreaFeature[],read.keys);}catch{/* Tiles may still be loading. */}   // 실폭도로 면으로 폭(도시 생활과 같은 셈 — 모든 모드)
    }
    this.exitCoordinates=this.getExitCoordinates().filter(p=>contains(this.box!,p));
    const canvas=this.map.getCanvas(),screen=this.map.project?{project:(p:LngLatPt)=>this.map.project!(p),width:canvas.clientWidth,height:canvas.clientHeight}:null;
    const nearby=this.nearbyOn();
    this.requested=nearby?this.nearbyRoutes(this.data,screen):this.liveIds().length?busRoutesNearStops(this.data,boundsArray(this.map.getBounds()),this.liveIds(),screen).filter(id=>!busRegionOf(id)):[];
    this.renderStatic(); this.renderCheck(); this.draw(); this.updateStatus();
    if (!this.active()) { this.stopLive(); return; }
    for (const feed of this.feeds) this.refreshRegion(feed);
    const ids = this.requested, key = `${ids.join(',')}|${this.selectedRoute || this.journeyIds[0] || ''}|${this.pressedBusRoute() || ''}`;
    if (!this.freshnessTimer) this.freshnessTimer = setInterval(() => this.checkFreshness(), 30000);
    if (!ids.length) { this.stopSeoul(); return; }
    if (key !== this.requestKey) {
      this.stopSeoul(); this.requestKey = key;
      const wait = nearby ? this.nearbyAt + NEARBY_GAP_MS - performance.now() : 0;
      if (wait > 0) this.pollTimer = setTimeout(() => this.pollLive(), wait); else this.pollLive();
    }
    else if (!this.liveController && !this.pollTimer) this.pollLive();
  }

  // 서울 밖 지역 하나: 받을 노선을 정해 묻는다. 고른 노선이 있으면 그 지역의 고른 노선만, 없으면 주변 노선(화면이 멀리 안 옮겨졌으면 지금 묶음 그대로)
  refreshRegion(feed:BusRegionFeed) {
    if (!this.nearbyOn()) { feed.picking = null; this.requestRegion(feed, this.liveIds().filter(id => busRegionOf(id) === feed.region && this.data!.routeById.has(id))); return; }
    if (!feed.index) { this.loadRegionIndex(feed); return; }
    const near = this.nearbyView();
    if (!(feed.picked && performance.now() < feed.picked.until && this.nearbyKept(feed.picked, near)) && !(feed.picking && this.nearbyKept(feed.picking, near))) this.pickRegion(feed, near);
    else if (feed.picked && feed.picked.until < Infinity && !feed.retry) this.retryRegion(feed);   // 숨기는 동안 지워진 예약을 다시 건다
    this.requestRegion(feed, feed.picked?.ids ?? []);   // 새로 고르는 동안은 지난 묶음
  }
  async loadRegionIndex(feed:BusRegionFeed) {
    if (feed.indexLoading || feed.retry) return;
    feed.indexLoading = true;
    try {
      const r = await this.fetcher(`${feed.region.base}/index.json`); if (!r.ok) throw new Error('Bus region index unavailable');
      feed.index = readRegionIndex(await r.json());
    } catch { this.retryRegion(feed); }
    feed.indexLoading = false;
    if (feed.index && !this.disposed) this.refreshView();
  }
  // 목록 · 노선 파일을 못 받았다: 지도를 안 움직여도 조금 뒤 다시(화면을 숨기거나 줌을 줄이면 stop 이 지운다)
  retryRegion(feed:BusRegionFeed) {
    if (this.disposed || !this.active()) return;
    clearTimeout(feed.retry);
    feed.retry = setTimeout(() => { feed.retry = 0; this.refreshView(); }, REGION_RETRY_MS);
  }
  async pickRegion(feed:BusRegionFeed, near:NearbyView) {
    const picking = feed.picking = {at: near.at, zoom: near.zoom}, canvas = this.map.getCanvas(), width = canvas.clientWidth, height = canvas.clientHeight, box = boundsArray(this.map.getBounds());
    const measure = (point:Readonly<LngLatPt>) => {
      if (!contains(box, point)) return null;
      const at = this.map.project?.(point as LngLatPt);
      if (!at) return ((point[0] - near.centre[0]) * .8) ** 2 + (point[1] - near.centre[1]) ** 2;
      return at.x < 0 || at.y < 0 || at.x > width || at.y > height ? null : (at.x - width / 2) ** 2 + (at.y - height / 2) ** 2;
    };
    let missed = false;
    const load = async (id:string) => {
      let route = feed.files.get(id) ?? null;
      if (!route && feed.picking !== picking) return null;   // 그사이 지도를 멀리 옮겼다 — 남은 파일은 받지 않는다
      try {
        if (!route) { const r = await this.fetcher(`${feed.region.base}/${encodeURIComponent(id)}.json`); if (!r.ok) throw new Error('Bus region route unavailable'); route = readRegionRoute(await r.json()); }
        feed.remember(route);
      } catch { missed = true; }
      return route;
    };
    const routes = await pickRegionRoutes(regionCandidates(feed.index!, box, near.centre), measure, load);
    if (this.disposed || feed.picking !== picking) return;
    feed.picking = null;
    const ids:string[] = [];
    for (const raw of routes) {
      const route = this.data!.routeById.get(raw.id) ?? regionBusRoute(raw); if (!route) continue;
      this.data!.routeById.set(route.id, route); ids.push(route.id);
    }
    this.forgetRegionRoutes(feed, ids);
    feed.picked = {...picking, ids, until: missed ? performance.now() + REGION_RETRY_MS : Infinity};
    if (missed) this.retryRegion(feed);
    if (!this.nearbyOn() || document.hidden) return;
    this.requestRegion(feed, ids); this.draw();
  }
  // 지나온 동네의 노선은 노선 표에서 뺀다(선 · 도로에 맞춘 선까지 쥐고 있어 오래 밀고 다니면 쌓인다). 고른 노선 · 화면에 버스가 남은 노선은 둔다
  forgetRegionRoutes(feed:BusRegionFeed, ids:string[]) {
    const keep = new Set([...ids, ...this.liveIds(), ...[...this.fleet.values()].map(bus => bus.route.id)]);
    if (this.selectedRoute) keep.add(this.selectedRoute);
    for (const id of this.data!.routeById.keys()) if (busRegionOf(id) === feed.region && !keep.has(id)) this.data!.routeById.delete(id);
  }
  requestRegion(feed:BusRegionFeed, ids:string[]) {
    feed.requested = ids;
    if (!ids.length) { if (feed.key != null) feed.halt(); return; }
    const key = `${ids.join(',')}|${this.selectedRoute || ''}|${this.pressedBusRoute() || ''}`;
    if (key === feed.key) { if (!feed.controller && !feed.timer) this.pollRegion(feed); return; }
    feed.halt(); feed.key = key;
    const wait = this.nearbyOn() ? feed.nearbyAt + NEARBY_GAP_MS - performance.now() : 0;
    if (wait > 0) feed.timer = setTimeout(() => this.pollRegion(feed), wait); else this.pollRegion(feed);
  }
  // pollLive 와 같은 차례(12초에 끊고 못 받으면 15초 뒤 다시). 다른 점: 못 받아도 버스를 흐리게 하지 않는다 — 자리가 staleMs 보다 오래되면 그때 흐려진다
  async pollRegion(feed:BusRegionFeed) {
    clearTimeout(feed.timer); feed.timer = 0;
    if (feed.controller || !this.active() || !feed.requested.length) return;
    const ids = feed.requested, controller = feed.controller = new AbortController();
    if (this.nearbyOn()) feed.nearbyAt = performance.now();
    const timeout = setTimeout(() => controller.abort(), 12000), started = performance.now();
    try {
      const r = await this.fetcher(busRequestURL(ids, this.selectedRoute, this.pressedBusRoute()), {cache: 'no-store', signal: controller.signal});
      if (!r.ok) throw new Error('Bus live unavailable');
      const payload = await r.json();
      feed.rtt = feed.rtt * .7 + Math.min(5000, performance.now() - started) * .3;
      if (!controller.signal.aborted && this.active()) this.setLiveData(payload, ids, feed);
    } catch {
      if (feed.controller === controller && this.active()) { feed.mode = 'error'; feed.pollMs = 15000; this.updateStatus(); this.refreshDetail(); this.draw(); }
    } finally {
      clearTimeout(timeout);
      if (feed.controller === controller) {
        feed.controller = null;
        if (this.active()) feed.timer = setTimeout(() => this.pollRegion(feed), feed.pollMs);
      }
    }
  }

  // 주변 버스를 보일 때: 고른 노선 · 길찾기 · 타고 가기가 없고(그 화면은 자기 버스만) 줌이 BUS_ZOOM.nearby 이상
  nearbyOn() { return this.enabled && !this.liveIds().length && !this.journeyLegs.length && !this.routeOnly && this.map.getZoom() >= BUS_ZOOM.nearby && !this.vehiclesOff(); }
  nearbyView():NearbyView {
    const box = boundsArray(this.map.getBounds()), middle = this.map.getCenter?.(), centre:LngLatPt = middle ? [middle.lng, middle.lat] : [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    return {at: busMercator(centre), zoom: this.map.getZoom(), centre};
  }
  // 고른 자리에서 화면이 NEARBY_KEEP 안으로만 옮겨졌나(노선 묶음을 그대로 둔다)
  nearbyKept(last:{ at:readonly number[]; zoom:number }, {at, zoom}:NearbyView) {
    const canvas = this.map.getCanvas();
    return Math.abs(zoom - last.zoom) < NEARBY_KEEP.zoom
      && Math.hypot(at[0]! - last.at[0]!, at[1]! - last.at[1]!) * 512 * 2 ** zoom < Math.min(canvas.clientWidth, canvas.clientHeight) * NEARBY_KEEP.move;
  }
  nearbyRoutes(data:BusData, screen:Parameters<typeof busRoutesNearStops>[3]) {
    const near = this.nearbyView(), last = this.nearbySet;
    if (last?.data === data && last.ids.length && this.nearbyKept(last, near)) return last.ids;
    const ids = busRoutesNearStops(data, boundsArray(this.map.getBounds()), [], screen);
    this.nearbySet = {data, at: near.at, zoom: near.zoom, ids};
    return ids;
  }

  renderStatic() {
    if (this.disposed) return;
    const features:ReturnType<typeof feature>[] = [], stopFeatures:StopFeature[] = [], chosen=new Set(this.chosenIds()), zoom=this.map.getZoom();
    this.lineZoom=zoom;this.roadLines=false;
    const drawRoute=(route:RouteLike,markers:({ distance:number; coordinate?:undefined } | { coordinate:LngLatPt | undefined; distance?:undefined })[],range:[number, number] | null=null,joins:[LngLatPt, LngLatPt] | null=null)=>{   // range: 그 선의 [from,to] m 만(길찾기 버스 구간)
      const properties={routeId:route.id,name:route.name,color:color(route,this.theme),kind:'ride',selected:true,approximate:route.approximate};
      // 지하철 노선처럼 끊김 없는 한 줄: 미리 도로 중앙선에 맞춘 선(pipeline/bus_match_lines.py),
      // 없으면 공식 경로. 화면 타일로 차로를 맞추던 조각선은 끊기고 갈고리가 생겨 쓰지 않는다.
      // 줌 BUS_ROAD_LINE.from 이상은 그 선을 심시티가 그리는 도로 중심선에 다시 붙인 선(굵기는 도로 폭 안 laneWidth)도 같이 넣고
      // 층 투명도(lodOpacity)가 줌으로 둘을 엇갈려 바꾼다. 아직 붙은 도로가 없으면(타일 전) 짝 없이 표시선만.
      const line=this.lineGeometry(route),road=line&&zoom>=BUS_ROAD_LINE.from&&this.map.querySourceFeatures?this.snappedLine(route,line):null;
      const snapped=road?.samples.some(p=>p.width!=null)?road:null;
      if(range&&!line)range=null;
      if(snapped)this.roadLines=true;
      const plan=snapped?{...properties,lod:'plan'}:properties,ends=[];
      if(snapped){
        // 구간이면 양 끝은 이웃 샘플 사이를 보간한 점(타고 내리는 표시점과 같은 자리)
        const samples=range?[snappedAt(snapped,range[0]),...snapped.samples.filter(p=>p.distance>range[0]&&p.distance<range[1]),snappedAt(snapped,range[1])]:snapped.samples;
        let part:LngLatPt[]=[],width=samples[0]?.width;
        const flush=()=>{if(part.length>1)features.push(feature('LineString',part,{...properties,lod:'road',...width?{laneWidth:width}:{}}));};
        for(const p of samples){
          if(p.width!==width){flush();part=part.length?[part.at(-1)!]:[];width=p.width;}
          part.push(p.coordinate);
        }flush();
      }
      features.push(feature('LineString',range?busPathSlice(line!,...range):line?.points||route.path,plan));   // 표시선은 도로 선 위에
      // 길찾기 구간의 양 끝: 걷기가 닿는 정류장 점(서버 path 끝)에서 그린 선(노선 모양 위)의 끝까지 짧게 잇는다 — 둘이 떨어져 길이 끊겨 보였다
      if(range&&joins){
        const roadWidth=snapped?.samples.find(p=>p.width!=null)?.width;
        [[joins[0],range[0]],[joins[1],range[1]]].forEach(([stop,distance])=>{
          const joined=busJoinLines(stop as LngLatPt,busPointAt(line!,distance as number).coordinate,snapped?snappedAt(snapped,distance as number).coordinate:null);
          for(const join of joined)features.push(join.lod==='plan'?feature('LineString',join.coordinates,plan):feature('LineString',join.coordinates,{...properties,lod:'road',...roadWidth?{laneWidth:roadWidth}:{}}));
        });
      }
      for(const marker of markers){
        const snap=marker.distance!=null?{distance:marker.distance}:line&&snapBusToPath(line,marker.coordinate,{maxError:80});
        if(snapped){
          const on=snap&&(marker.distance!=null?snappedAt(snapped,snap.distance):snapped.samples[Math.min(snapped.samples.length-1,Math.round(snap.distance/snapped.step))]!).coordinate;
          ends.push(feature('Point',on||marker.coordinate,{...properties,lod:'road',kind:'stop'}));
        }
        const at=snap&&busPointAt(line!,snap.distance).coordinate;
        ends.push(feature('Point',at||marker.coordinate,{...plan,kind:'stop'}));
      }
      features.push(...ends);
    };
    for(const id of chosen){
      const route=this.data?.routeById.get(id);if(!route)continue;
      const path=this.geometry(route),legs=this.journeyLegs.filter(l=>journeyBusRouteIds(this.data,[l]).includes(id));
      // 노선 위 정류장 동그라미는 그리지 않는다(정류장은 BUS 기둥으로). 길찾기의 타는 곳 · 내리는 곳만 남긴다.
      // 길찾기는 탄 곳 → 내릴 곳 구간만(2026-10-11 행님: 노선 전체가 보였다). 정류장 · 노선 번호로 고른 노선은 전체.
      const ranges=legs.map(l=>journeyBusRange(path,l));
      if(legs.length&&ranges.every(Boolean))legs.forEach((l,i)=>drawRoute(route,ranges[i]!.map(distance=>({distance})),ranges[i]!,[l.path[0]!,l.path.at(-1)!]));
      else drawRoute(route,legs.flatMap(l=>[l.path[0],l.path.at(-1)].map(coordinate=>({coordinate}))));
    }
    for(const leg of this.journeyLegs) if(!journeyBusRouteIds(this.data,[leg]).length){
      leg.displayRoute??={id:'',name:String(leg.route),path:leg.path,type:'other',approximate:leg.shaped!==true,stopIds:[]};
      drawRoute(leg.displayRoute,[leg.path[0],leg.path.at(-1)].map(coordinate=>({coordinate})));
    }
    // 정류장은 우리가 그리는 노선과 상관없이 화면 안의 것을 다 찍는다(마을버스 · 경기 버스만 서는 정류장도) — 타고 가기 동안은 경로 것만(setRouteOnly)
    if (this.data && this.box && this.map.getZoom() >= BUS_ZOOM.stops) {
      const data = this.data, only = this.routeOnly ? this.journeyStopIds() : null;
      const stops = only ? [...only].flatMap(id => { const stop = data.stopById.get(id); return stop ? [[id, stop] as const] : []; }) : data.stopById;
      for (const [id, stop] of stops) {
        if (contains(this.box, [stop.lng, stop.lat])) stopFeatures.push(feature('Point', this.kerbside(stop), {id, name: stop.name, type: stopType(data, id)}) as StopFeature);
        if (stopFeatures.length >= (this.phone ? 700 : 1400)) break;
      }
    }
    this.map.getSource<GeoJSONSource>(SOURCE_ROUTES)?.setData(collection(features));
    this.raiseRoute();
    this.stopFeatures = stopFeatures;
  }
  // 줌 BUS_ROAD_LINE.from 위인데 도로에 붙인 선이 아직 하나도 없다(고른 노선 · 길찾기 버스가 있을 때)
  roadLinesPending(){return !this.disposed&&!!this.data&&this.map.getZoom()>=BUS_ROAD_LINE.from&&!this.roadLines&&this.chosenIds().length>0;}

  async pollLive() {
    clearTimeout(this.pollTimer); this.pollTimer = 0;
    if (this.liveController || !this.active() || !this.requested.length) return;
    const ids = this.requested, controller = new AbortController();
    this.liveController = controller;
    if (this.nearbyOn()) this.nearbyAt = performance.now();
    const timeout = setTimeout(() => controller.abort(), 12000), started = performance.now();
    try {
      const r = await this.fetcher(busRequestURL(ids, this.selectedRoute||this.journeyIds[0], this.pressedBusRoute()), {cache: 'no-store', signal: controller.signal});
      if (!r.ok) throw new Error('Bus live unavailable');
      const payload = await r.json();
      this.rtt = this.rtt * .7 + Math.min(5000, performance.now() - started) * .3;   // 묻고 받기까지(서울시를 새로 부르면 그만큼 길다)
      if (!controller.signal.aborted && this.active()) this.setLiveData(payload, ids);
    } catch {
      if (this.liveController === controller && this.active()) {
        this.mode = 'error'; this.pollMs = 15000; for (const bus of this.fleet.values()) if (!busRegionOf(bus.route.id)) this.freeze(bus);   // 통신 오류는 지난 응답의 일정과 따로 15초 뒤 다시
        this.updateStatus(); this.refreshDetail(); this.draw();
      }
    } finally {
      clearTimeout(timeout);
      if (this.liveController === controller) {
        this.liveController = null;
        if (this.active()) this.pollTimer = setTimeout(() => this.pollLive(), this.pollMs);
      }
    }
  }

  kerbside(stop:BusStop) {
    // 차도 안에 찍힌 정류장 기둥은 심시티 도로 기준 인도로(도로를 불러온 줌에서만).
    if(stop.kerb?.version!==this.roads.version)stop.kerb={version:this.roads.version,coordinate:this.roads.kerbside([stop.lng,stop.lat])};
    return stop.kerb!.coordinate;
  }
  snappedLine(route:RouteLike,line:BusPath):SnappedLine {
    if(route.snapped?.version!==this.roads.version)route.snapped=this.roads.snapLine(line);
    return route.snapped;
  }
  // 서울 밖 지역 버스의 자리. 노선 맞추기는 도로 칸이 들어올 때마다 다시 하는데 경기 노선은 길고 한꺼번에 8개가 더해져, 노선 전체를 맞추면 지도를 밀 때 느려진다.
  // 그래서 버스 앞뒤 REGION_PART_M 만 맞추고, 가장자리(REGION_EDGE_M)에 가까워지면 새로 자른다. 고른 노선은 선을 그리느라 이미 전체를 맞췄으니 그것을 쓴다
  regionSpot(bus:FleetBus,distance:number):LngLatPt {
    if(bus.spot?.distance!==distance)bus.spot={distance,coordinate:busPointAt(bus.path,distance).coordinate};
    return bus.spot.coordinate;
  }
  regionPose(bus:FleetBus,distance:number) {
    if(this.selectedRoute===bus.route.id)return busLinePointAt(this.snappedLine(bus.route,bus.path),distance);
    const {total}=bus.path,old=bus.part;
    const fits=old&&old.line.version===this.roads.version&&(old.from===0||distance>=old.from+REGION_EDGE_M)&&(old.to===total||distance<=old.to-REGION_EDGE_M);
    if(!fits){
      const from=Math.max(0,Math.floor((distance-REGION_PART_M)/6)*6),to=Math.min(total,distance+REGION_PART_M);   // 6 m: snapLine 의 표본 간격 — 전체를 맞출 때와 같은 자리에서 잰다
      bus.part={from,to,line:this.roads.snapLine(buildBusPath(busPathSlice(bus.path,from,to))||bus.path)};
    }
    const {from,line}=bus.part!;
    return busLinePointAt(line,distance-from);
  }
  lineGeometry(route:RouteLike) { return this.geometry(route); }
  geometry(route:RouteLike):StopsPath | null {
    // 노선 선 · 정류장 거리 · 버스 위치가 모두 같은 도로에 맞춘 선(line) 위에서 정해진다(없으면 공식 경로).
    if (route.geometry) return route.geometry;
    const path = buildBusPath(route.line) || buildBusPath(route.path); if (!path) return null;
    let previous = 0;
    (path as StopsPath).stops = route.stopIds.map(id => {
      const stop = this.data!.stopById.get(id)!;
      const snapped = snapBusToPath(path, [stop.lng, stop.lat], {hint: previous, min: previous, maxError: 1000});
      previous = snapped?.distance ?? previous;
      return {stop, distance: previous};
    });
    route.geometry = path as StopsPath; return path as StopsPath;
  }

  // feed: 서울 밖 지역의 응답(없으면 서울). 응답은 그 지역 버스만 바꾼다
  setLiveData(payload:LivePayload, requested:string[] = this.requested, feed:BusRegionFeed | null = null) {
    if (!this.data || this.disposed) return;
    if (payload?.schemaVersion !== 1 || !Array.isArray(payload.buses)) throw new Error('Unsupported bus live data');
    const now = performance.now(), wall = Date.now(), seen = new Set(), allowed = new Set(requested);
    const mode = ['live', 'mock', 'unavailable'].includes(payload.mode!) ? payload.mode! : 'unavailable', pollMs = busPollDelay(payload, requested), rtt = feed?.rtt ?? this.rtt;
    if (feed) { feed.mode = mode; feed.states = payload.routes || {}; feed.pollMs = pollMs; }
    else { this.mode = mode; this.routeStates = payload.routes || {}; this.pollMs = pollMs; }
    for (const row of payload.buses) {
      const route = this.data.routeById.get(row.routeId);
      if (!route || !allowed.has(row.routeId) || typeof row.id !== 'string' || !validCoordinate([row.lng, row.lat])) continue;
      const path = this.geometry(route); if (!path) continue;
      const state = payload.routes?.[row.routeId] || {}, previous = this.fleet.get(row.id);
      const received = timestamp(row.receivedAt), fetched = timestamp(state.fetchedAt) ?? timestamp(payload.fetchedAt);
      const observed = received ?? fetched;
      if (previous?.observed != null && observed != null && observed < previous.observed) {
        seen.add(row.id); // An older cache response is not a new position or a route correction.
        continue;
      }
      const age = Math.max(0, observed == null ? 0 : wall - observed, Number(state.ageSeconds || 0) * 1000);
      if (age > EXPIRE_MS) continue;
      // 서버의 'stale' 은 "이번 응답에서 새로 못 받음"(캐시 30초 지남 · 호출 간격 대기)일 뿐 — 지난 것인지는 자료 나이로 본다.
      // 상태로 얼리면 1분짜리 자리도 회색으로 길 위에 세웠다(2026-10-11 143번 첫 응답, 24대 15초)
      // 서울 밖 지역은 갱신이 한두 번 빠지는 일이 잦아 상태가 아니라 나이로만 본다(BusRegion.staleMs)
      const stale = observed == null || (feed ? age > feed.region.staleMs : ['error', 'deferred', 'unavailable'].includes(state.status!) || age > STALE_MS);
      // precision 'stop': 받은 자리는 버스가 마지막으로 지난 정류소다. 거기서 다음 정류소 앞까지 보통 걸리는 시간만큼 가 있는 것으로 그린다(regionMotion)
      if (feed && row.precision === 'stop') {
        const mark = Number.isInteger(row.stopSequence) ? route.marks?.[row.stopSequence as number - 1] : undefined;
        if (mark == null) continue;   // 순번이 노선 파일과 안 맞으면 어디인지 모른다
        seen.add(row.id);
        const interval = (busRouteRefreshMs(state) ?? pollMs) + rtt + MOTION_SLACK_MS;
        const {motion, since} = this.regionMotion(feed.region, previous, mark, route.marks![row.stopSequence as number], observed, stale, now, wall, interval);
        const bus:FleetBus = {row, route, path, motion: this.reduced.matches ? motion : withBusFade(motion, previous?.motion, now), observed, fetched, received, stale, receivedWall: wall, snapped: mark, since, history: [],
          mock: payload.mode === 'mock' || row.mock === true, status: state.status};
        if (stale) this.freeze(bus);
        this.fleet.set(row.id, bus);
        continue;
      }
      let min = 0, max = path.total;
      // Original ordinals can have gaps. Only the explicit aligned mapping is a hint;
      // an absent/unmatched ordinal must never be treated as an array index.
      const seq = Number.isInteger(row.stopSequence) ? route.stopSequences.indexOf(row.stopSequence as number) : -1;
      if (seq >= 0 && path.stops[seq] && path.stops[seq + 1]) {
        min = Math.max(0, path.stops[seq]!.distance - 50); max = Math.min(path.total, path.stops[seq + 1]!.distance + 50);
      }
      const options = {hint: previous?.snapped ?? previous?.motion.to ?? null, min, max, heading: row.heading, maxError: route.approximate ? 700 : 250};
      const snap = snapBusToPath(path, [row.lng, row.lat], options);
      if (!snap) continue;
      seen.add(row.id);
      const same = previous && previous.observed === observed && Math.abs((previous.snapped ?? previous.motion.to) - snap.distance) < 1;
      // 그 노선의 다음 새 응답이 올 때(+ 왕복 + 여유) 닿는다: 일찍 닿아 길 위에 서는 것을 줄인다. 원자료가 안 바뀌었으면(same)
      // 가던 길만 그때까지 늘인다(retimeBusMotion) — 목표 너머로는 가지 않는다
      const interval = (busRouteRefreshMs(state) ?? pollMs) + rtt + MOTION_SLACK_MS;
      // 같은 운행의 최근 2분 관측(뒤로 30 m 넘게 가면 새 운행 · 회차로 보고 버린다)으로 닿을 때의 자리를 앞지른다
      const history = same ? previous.history : previous?.snapped == null || observed == null || previous.observed == null ? []
        : [...previous.history, {t: previous.observed, d: previous.snapped}].filter(h => observed - h.t <= 120000 && h.d <= snap.distance + 30);
      // 배운 구간 빠르기(그 노선 · 원자료 시각의 시간대)가 있으면 그것으로, 없으면 최근 2분 속도로 앞지른다
      const pace = this.paceFor(row.routeId), hourPace = pace && observed != null ? pace.hours[busKstHour(observed)] : null;
      const passed = this.passedBy(route, path, snap.distance, observed) ?? (previous?.passed && observed != null && previous.passed.t > observed ? previous.passed : null);
      const lead = stale || observed == null ? snap.distance
        : busPaceLead(hourPace, pace?.bin!, snap.distance, observed, wall + interval) ?? busLeadDistance(history, snap.distance, observed, wall + interval, path.stops.map(s => s.distance));
      const target = Math.max(lead, passed?.d ?? 0);
      const motion = (stale ? null : this.follow(row.routeId, previous?.motion, snap.distance, observed, passed)) ?? (same && (passed?.d ?? 0) <= previous.motion.to ? retimeBusMotion(previous.motion, now, interval) : nextBusMotion(previous?.motion, target, now, {interval, reduced: this.reduced.matches, stale, hold: true}));   // 앞질렀던 자리에서 뒤로 끌려가지 않게
      const bus = {row, route, path, motion: this.reduced.matches ? motion : withBusFade(motion, previous?.motion, now), observed, fetched, received, stale, receivedWall: wall, snapped: snap.distance, history, passed,
        mock: payload.mode === 'mock' || row.mock === true || row.id.startsWith('mock:'), status: state.status};
      if (stale) this.freeze(bus);
      this.fleet.set(row.id, bus);
    }
    for (const [id, bus] of this.fleet) {
      if (busRegionOf(bus.route.id) !== (feed?.region ?? null)) continue;   // 다른 지역 버스는 그 지역 응답이 치운다
      const held = !!feed && allowed.has(bus.route.id) && !['fresh', 'cached'].includes(payload.routes?.[bus.route.id]?.status!);   // 서울 밖: 이번에 새로 못 받은 노선의 버스는 두던 대로 둔다
      if (!seen.has(id) && !held && (allowed.has(bus.route.id) || this.nearbyOn())) this.fleet.delete(id);   // 주변 버스: 묶음에서 빠진 노선의 버스도 치운다(지도를 밀고 다니는 동안 쌓이지 않게)
      else if (wall - bus.receivedWall > EXPIRE_MS) this.fleet.delete(id);
    }
    this.updateStatus(); this.refreshDetail(); this.draw();
  }

  // 지난 정류소만 아는 버스의 움직임. 처음 본 버스도 받은 때부터 바로 간다(전에는 다음 정류소 소식이 올 때까지 30~40초 서 있었다).
  // since: 그 정류소를 지난 때 — 처음 보면 받은 때(그 전인 것만 안다), 보던 중에 넘어갔으면 두 소식의 가운데
  regionMotion(region:BusRegion, previous:FleetBus | undefined, mark:number, next:number | undefined, observed:number | null, stale:boolean, now:number, wall:number, interval:number):{ motion:BusMotion; since:number | null } {
    const same = !!previous && Math.abs(previous.snapped - mark) < 1, limit = regionLimit(mark, next), stand = (at:number):BusMotion => ({from: at, to: at, startedAt: now, duration: 0});
    const since = same ? previous.since ?? observed : previous?.observed != null && observed != null && previous.snapped < mark ? (previous.observed + observed) / 2 : observed;
    const shown = previous ? busMotionDistance(previous.motion, now) : mark;
    if (this.reduced.matches || since == null || observed == null) return {motion: stand(mark), since};
    if (stale) return {motion: stand(same ? Math.max(mark, Math.min(shown, limit)) : mark), since};
    const lead = (at:number) => regionLead(region, mark, next, since, at), start = lead(wall);
    // 같은 정류소면 가던 때보다 일찍 닿게 당기지 않는다(다음 새 응답 때가 바뀌어도 갑자기 빨라지지 않게)
    const end = Math.max(interval, same && !previous.stale ? previous.motion.startedAt + previous.motion.duration - now : 0);
    const target = Math.max(lead(Math.min(wall + Math.min(end, 90000), observed + region.staleMs)), Math.min(shown, limit));
    const jump = !previous || shown > limit + 30 || (previous.stale && Math.abs(start - shown) > 350);   // 새 운행(뒤로) · 오래 못 받은 뒤 멀리: 옮겨 놓는다
    const from = jump ? start : shown;
    return {motion: Math.abs(target - from) < 1 ? stand(from) : nextBusMotion(stand(from), target, now, {interval: end, along: true}), since};
  }

  // 밤마다 배운 노선 구간 빠르기(/data/bus/pace/<노선>.json · 배운 노선 목록 index.json, pipeline/bus_pace.mjs).
  // 처음 물을 땐 받기만 시작하고 null(그 응답은 최근 2분 속도로). 없거나 못 받으면 이 화면에서는 다시 묻지 않는다.
  paceFor(id:string) {
    const known = this.paces.get(id);
    if (known !== undefined) return known instanceof Promise ? null : known;
    const json = (url:string) => Promise.resolve().then(() => this.fetcher(url, {cache: 'no-store'})).then(r => r?.ok ? r.json() : null);
    this.paceIndex ??= json('/data/bus/pace/index.json').then(j => new Set(Array.isArray(j?.routes) ? j.routes : [])).catch(() => new Set());
    const pending = this.paceIndex.then(ids => ids.has(id) ? json(`/data/bus/pace/${encodeURIComponent(id)}.json`) : null)
      .then(j => j?.schemaVersion === 1 && j.bin > 0 && j.hours && typeof j.hours === 'object' ? {bin: j.bin, hours: j.hours} : null)
      .catch(() => null).then(v => { this.paces.set(id, v); if (v) this.followWaiting(id); });
    this.paces.set(id, pending);
    return null;
  }

  // 배운 빠르기가 있는 노선: 원자료 시각부터 흐른 만큼 간 자리를 매 순간 그린다(처음 본 버스도 바로). 없으면 null — 지어내지 않는다. 자료가 2분 지나면 선다(STALE_MS)
  // passed 가 있으면 그 정류장 너머에서 그때부터 간 자리와 견줘 앞선 쪽
  follow(id:string, previous:BusMotion | undefined, distance:number, observed:number | null, passed:Passed | null = null):BusMotion | null {
    const pace = this.paceFor(id);
    if (!pace || observed == null || this.reduced.matches) return null;
    const wall = Date.now(), hourPace = pace.hours[busKstHour(observed)];
    return followBusPace(previous, performance.now(), ahead => {
      const lead = busPaceLead(hourPace, pace.bin, distance, observed, wall + ahead, {horizon: STALE_MS, cap: 1600});
      return lead == null || !passed ? lead : Math.max(lead, busPaceLead(hourPace, pace.bin, passed.d, passed.t, wall + ahead, {horizon: STALE_MS, cap: 1600}) ?? passed.d);
    }, Math.min(STALE_MS, observed + STALE_MS - wall), passed ? PASSED_CLOSING : undefined);   // 기기 시계가 늦어도 2분치까지만
  }
  // 연 정류장의 도착 정보로 '이 버스는 벌써 지났다'를 안다: 위치 자료는 중앙 70초 늦지만 도착 정보는 지난 때와 20초 안에 다음 차로 바뀐다(2026-12-28 정류장 5곳 기록).
  // 바로 앞 정류장과 이 정류장 사이에서 본 버스인데 그 뒤에 받은 도착 정보의 첫 버스가 2번째 전 이상이면, 그 사이에 버스가 없다 = 이 버스는 지났다.
  // 어느 차가 첫 버스인지는 맞추지 않는다. 노선이 이 정류장에 두 번 서면(어느 쪽 도착인지 모른다) 쓰지 않는다
  passedBy(route:BusRoute, path:StopsPath, distance:number, observed:number | null):Passed | null {
    const a = this.arrivals;
    if (observed == null || !a?.gotAt || !['fresh', 'cached'].includes(a.state) || a.gotAt <= observed || this.selection?.kind !== 'stop' || this.selection.id !== a.stopId) return null;
    if ((stopsAway(a.rows.find(r => r.routeId === route.id)) ?? 0) < 2) return null;
    const at = path.stops.findIndex(s => s.stop.id === a.stopId);
    if (at < 1 || path.stops.some((s, i) => i > at && s.stop.id === a.stopId)) return null;
    const stop = path.stops[at]!.distance;
    return distance > path.stops[at - 1]!.distance && distance < stop + PASSED_M ? {t: a.gotAt, d: Math.min(path.total, stop + PASSED_M)} : null;
  }
  // 도착 정보를 새로 받은 때: 다음 위치를 기다리지 않고 지난 버스를 정류장 너머로 보낸다
  applyPassed() {
    const now = performance.now();
    for (const bus of this.fleet.values()) {
      const passed = this.passedBy(bus.route, bus.path, bus.snapped, bus.observed); if (!passed) continue;
      bus.passed = passed;
      const shown = busMotionDistance(bus.motion, now), to = Math.max(shown, passed.d);
      const motion = (bus.stale ? null : this.follow(bus.route.id, bus.motion, bus.snapped, bus.observed, passed))
        ?? (to <= bus.motion.to ? bus.motion : {from: bus.stale || this.reduced.matches ? to : shown, to, startedAt: now, duration: bus.stale || this.reduced.matches ? 0 : (to - shown) / PASSED_CLOSING * 1000});
      bus.motion = this.reduced.matches ? motion : withBusFade(motion, bus.motion, now);
    }
    this.draw();
  }
  // 배운 빠르기는 첫 위치보다 조금 늦게 온다 — 다음 응답(30초 뒤)을 기다리지 않고 그때 출발시킨다
  followWaiting(id:string) {
    if (this.disposed) return;
    for (const bus of this.fleet.values()) if (bus.route.id === id && !bus.stale && bus.snapped != null) {
      const motion = this.follow(id, bus.motion, bus.snapped, bus.observed, bus.passed);
      if (motion) bus.motion = withBusFade(motion, bus.motion, performance.now());
    }
    this.draw();
  }

  staleMs(bus:FleetBus) { return busRegionOf(bus.route.id)?.staleMs ?? STALE_MS; }
  freeze(bus:FleetBus) { bus.stale = true; this.stand(bus); }
  stand(bus:FleetBus) {
    const to = bus.motion.track || busRegionOf(bus.route.id) ? busMotionDistance(bus.motion, performance.now()) : bus.motion.to;   // 따라가던 버스는 지금 자리에 선다(끝 자리로 건너뛰지 않게)
    bus.motion = {from: to, to, startedAt: bus.motion.startedAt, duration: 0, ...(bus.motion.leave == null ? {} : {leave: bus.motion.leave})};
  }
  checkFreshness() {
    const now = Date.now();
    for (const [id, bus] of this.fleet) {
      const age = now - (bus.observed ?? bus.receivedWall);
      if (age > EXPIRE_MS) this.fleet.delete(id);
      else if (age > this.staleMs(bus)) this.freeze(bus);
    }
    this.updateStatus(); this.refreshDetail(); this.draw();
  }
  chosenIds(){return this.selectedRoute?[this.selectedRoute]:this.journeyIds;}
  // 실시간으로 받을 노선: 고른 노선(없으면 길찾기 노선) + 타고 가기가 기다리거나 타는 노선(watchRoute — 그리기는 chosenIds 그대로).
  // 노선을 고르면 길찾기 노선이 지워져(select) 타고 가기가 곧 올 차 · 탄 차를 못 봤다
  // (2026-11-08 운영 10케이스 #8 — 타는 중 140번 선이 골라진 채 603 을 25분 못 탐 · 273 탄 차가 10분 뒤 실시간 목록에서 빠짐)
  liveIds(){return this.watchId?[...new Set([...this.chosenIds(),this.watchId])]:this.chosenIds();}
  // 타고 가기(ui/ride_along): 기다리거나 타는 버스 노선(서울 노선 id — 그만두면 null). 노선 · 정류장을 눌러도 이 노선은 계속 받는다
  watchRoute(routeId:string | null){
    if(this.watchId===routeId)return;
    this.watchId=routeId;
    if(!this.enabled&&!this.liveIds().length){this.stopLive();this.fleet.clear();}
    this.refreshView();
  }
  // 타고 가기(ui/ride_along · 2026-11-10 사용자 결정 — 배터리): 그동안 정류장 기둥은 내 경로의 버스 정류장만 그린다(화면 안 정류장 전부를 1초마다 훑지도 않는다). 그만두면 다시 전부
  setRouteOnly(on:boolean){
    if(this.disposed||this.routeOnly===on)return;
    this.routeOnly=on;
    this.refreshView();this.draw();
  }
  // 길찾기 버스 구간의 정류장 id: 서버가 준 타고 내릴 정류장(fromId · toId) + 노선 정류장 가운데 탄 구간(journeyBusRange) 안의 것. 여정이 바뀔 때만 다시 고른다
  journeyStopIds():Set<string>{
    if(!this.data)return new Set();
    if(this.routeStops?.legs===this.journeyLegs&&this.routeStops.data===this.data)return this.routeStops.ids;
    const ids=new Set<string>();
    for(const leg of this.journeyLegs){
      for(const id of [leg.fromId,leg.toId])if(id!=null&&id!=='')ids.add(String(id));
      for(const id of journeyBusRouteIds(this.data,[leg])){
        const path=this.geometry(this.data.routeById.get(id)!),range=journeyBusRange(path,leg);
        if(path&&range)for(const item of path.stops)if(item.distance>=range[0]-5&&item.distance<=range[1]+5)ids.add(item.stop.id);
      }
    }
    this.routeStops={legs:this.journeyLegs,data:this.data,ids};
    return ids;
  }
  // 타고 가기(ui/ride_along): 길찾기 버스 구간에서 내 위치의 지금 정류장 · 다음 정류장 이름. 노선 정류장(geometry.stops) 가운데 탄 구간(journeyBusRange) 안의 것만 보고,
  // 내 위치는 그 노선 선에 비춘 거리로 견준다(지난 정류장 = 지금, 그다음 = 다음 · 15m 안이면 닿은 것으로). 노선 · 구간 · 내 위치를 못 맞추면 null.
  // now null = 구간 안 정류장을 아직 하나도 못 지남(탄 정류장이 선 위에서 구간 시작보다 조금 앞에 비춰져 빠진 때 — 부르는 쪽이 탄 정류장 이름으로 채운다)
  // share: 부르는 쪽이 앞으로만 셈한 구간 안 내 자리(0~1 — 모르면 null). 있으면 구간 안 그 자리 ±300m 에서 먼저 찾는다 — 고리 노선(같은 정류장을
  // 두 번 지남)에서 힌트 없이 찾으면 두 쪽 사이를 오갔다(2026-11-08 운영 10케이스 #7 6616 — 지금 수궁119안전센터 ↔ 예림디자인고)
  journeyStopAt(leg:BusLeg, spot:LngLatPt, share:number | null = null):{ now:string | null; next:string | null } | null {
    if(!this.data)return null;
    for(const id of journeyBusRouteIds(this.data,[leg])){
      const path=this.geometry(this.data.routeById.get(id)!),range=journeyBusRange(path,leg);
      if(!path||!range)continue;
      const guess=share===null?null:range[0]+(range[1]-range[0])*share;
      const near=guess===null?null:snapBusToPath(path,spot,{min:Math.max(range[0],guess-300),max:Math.min(range[1],guess+300),maxError:60});
      const snap=near||snapBusToPath(path,spot,{min:range[0],max:range[1],maxError:150});
      if(!snap)continue;
      const stops=path.stops.filter(item=>item.distance>=range[0]-5&&item.distance<=range[1]+5);
      const passed=stops.filter(item=>item.distance<=snap.distance+15);
      return {now:passed.at(-1)?.stop.name??null,next:stops[passed.length]?.stop.name??null};
    }
    return null;
  }
  // 타고 가기 정보 화면의 정류장 목록: 버스 구간(탄 곳 → 내릴 곳)의 정류장 이름 차례대로(journeyStopAt 과 같은 범위). 노선 · 구간을 못 맞추면 null
  journeyStops(leg:BusLeg):string[] | null {
    if(!this.data)return null;
    for(const id of journeyBusRouteIds(this.data,[leg])){
      const path=this.geometry(this.data.routeById.get(id)!),range=journeyBusRange(path,leg);
      if(!path||!range)continue;
      const stops=path.stops.filter(item=>item.distance>=range[0]-5&&item.distance<=range[1]+5);
      if(stops.length>=2)return stops.map(item=>item.stop.name);
    }
    return null;
  }
  // 타고 가기 기다리기: 버스 구간의 탈 정류장(노선 정류장 가운데 선 위 거리가 구간 시작에 가장 가까운 것 · 60m 안) — 정류장 도착(arsId)을 받고 곧 올 차를 고른다
  // 서버가 서울 노선 id · 타는 정류장 id 를 실었고 그 노선이 그 정류장에 서면 그대로 쓴다(선 · 이름으로 짐작하지 않는다)
  // 서울 자료에 없는 노선(경기 · 광역 · 맞추지 못한 서울 패턴): 서버가 타는 정류장 id · 번호만 실으면(2026-11-08 계약 syung-be 787289b) 노선 id 없이
  // routeName(구간 노선 이름)으로 — 도착은 이름으로 고르고(busRowByName) 곧 올 차 · 탄 차는 모른다(routeId '')
  journeyBoard(leg:BusLeg):{ routeId:string; stopId:string; arsId:string | null; routeName?:string } | null {
    if(!this.data)return null;
    const named=this.data.routeById.get(String(leg.routeId)),fromId=String(leg.fromId??'');
    if(named&&fromId&&named.stopIds.includes(fromId))return {routeId:named.id,stopId:fromId,arsId:String(leg.fromArs??'')||this.data.stopById.get(fromId)?.arsId||null};
    for(const id of journeyBusRouteIds(this.data,[leg])){
      const path=this.geometry(this.data.routeById.get(id)!),range=journeyBusRange(path,leg);
      if(!path||!range)continue;
      let best:{ stop:BusStop; distance:number } | null=null;
      for(const item of path.stops)if(!best||Math.abs(item.distance-range[0])<Math.abs(best.distance-range[0]))best=item;
      if(best&&Math.abs(best.distance-range[0])<=60)return {routeId:id,stopId:best.stop.id,arsId:best.stop.arsId||null};
    }
    const fromArs=String(leg.fromArs??''),routeName=String(leg.route??'');
    if(!named&&fromArs&&routeName)return {routeId:'',stopId:fromId,arsId:fromArs,routeName};
    return null;
  }
  // 그 정류장에 곧 올 차(정류장 15m 뒤까지 · 가장 가까운 것 — approachingBus 와 같은 셈, skip 의 차는 빼고) · 그 차가 정류장에 들어왔나(정류장 15m 앞을 넘음 · 차가 안 보이면 null)
  journeyApproach(routeId:string, stopId:string, skip:ReadonlySet<string>):string | null {
    const route=this.data?.routeById.get(routeId),stops=route?this.geometry(route)?.stops||[]:[],now=performance.now();
    let best:string | null=null,gap=Infinity;
    for(const bus of this.fleet.values()){
      if(bus.route.id!==routeId||bus.stale||skip.has(bus.row.id))continue;
      const distance=busMotionDistance(bus.motion,now);
      for(const item of stops)if(item.stop.id===stopId&&item.distance-distance>=-15&&item.distance-distance<gap){gap=item.distance-distance;best=bus.row.id;}
    }
    return best;
  }
  journeyAtStop(vehicleId:string, stopId:string):boolean | null {
    const bus=this.fleet.get(vehicleId); if(!bus||bus.stale)return null;
    const distance=busMotionDistance(bus.motion,performance.now());
    const at=bus.path.stops.filter(item=>item.stop.id===stopId).sort((first,second)=>Math.abs(first.distance-distance)-Math.abs(second.distance-distance))[0];
    return at?distance>=at.distance-15:null;
  }
  // 그 정류장 도착(/api/bus/live?stop= · 정류장 시트와 같은 자료)에서 그 노선 버스가 올 때(이 기기 시계 ms · 곧 도착은 지금). 못 받으면 null
  // routeId 가 비면(서울 자료에 없는 노선) routeName 으로 행을 고른다(busRowByName)
  async journeyArrivals(arsId:string, routeId:string, routeName:string | null = null):Promise<number[] | null> {
    try{
      const response=await this.fetcher(`/api/bus/live?stop=${encodeURIComponent(arsId)}`,{cache:'no-store'});
      const body:ArrivalsPayload=await response.json();
      if(body?.schemaVersion!==1||!Array.isArray(body.arrivals))return null;
      // 남은 초는 서버가 받은 때 기준 — 서버 캐시에 있던 시간(ageSeconds)만큼 뺀다(loadArrivals 와 같게)
      const got=Date.now(),age=Number(body.ageSeconds)||0,row=routeId?body.arrivals.find(item=>item?.routeId===routeId):busRowByName(body.arrivals,routeName);
      const times:number[]=[];
      for(const bus of row?.buses||[]){
        const message=String(bus?.message||''),seconds=Number.isFinite(bus?.seconds)?bus.seconds!:null;
        if(/곧 도착/.test(message))times.push(got);
        else if(seconds!=null&&seconds>0&&/분|초/.test(message))times.push(got+Math.max(0,seconds-age)*1000);
      }
      return times;
    }catch{return null;}
  }
  // 탄 차는 슝 실시간 위치 대신 내 GPS 를 그 노선 선에 비춘 자리에 그린다(2026-11-07 사용자 결정 — 버스 안 GPS 가 더 정확). 차 · 위치를 모르면 원래대로
  rideWith(vehicleId:string | null, spot:LngLatPt | null) {
    const bus=vehicleId?this.fleet.get(vehicleId):null;
    const snap=bus&&spot?snapBusToPath(bus.path,spot,{hint:busMotionDistance(bus.motion,performance.now()),maxError:150}):null;
    this.ridden=bus&&snap?{id:bus.row.id,distance:snap.distance}:null;
  }
  shownDistance(bus:FleetBus, now:number):number {
    if(this.ridden?.id===bus.row.id)return this.ridden.distance;
    return this.reduced.matches?bus.motion.to:busMotionDistance(bus.motion,now);
  }
  // 길찾기 버스 노선마다 보일 차의 선 위 거리 창 [탈 곳 − JOURNEY_APPROACH_M, 내릴 곳](m) — 선 순서상 탈 곳 앞에서 오는 차 · 탄 구간 안의 차
  // (2026-10-11: 내가 가는 방향만). 지난 차 · 반대 방향(오가는 노선의 다른 쪽)은 창 밖. 회차점 바로 앞의 차는 곧 돌아와 내 정류장에 오므로 보인다.
  // 노선 번호 · 버스로 고른 동안은 null(그 노선 전체). 맞추지 못한 노선은 창 없음(다 보인다). 여정이 바뀔 때만 다시 계산한다.
  journeyEnds(){
    if(this.selectedRoute||!this.journeyLegs.length||!this.data)return null;
    if(this.ends?.legs===this.journeyLegs&&this.ends.data===this.data)return this.ends.map;
    const map=new Map<string, [number, number][]>();
    for(const leg of this.journeyLegs)for(const id of journeyBusRouteIds(this.data,[leg])){
      const range=journeyBusRange(this.geometry(this.data.routeById.get(id)!),leg);
      if(!map.has(id))map.set(id,[]);
      map.get(id)!.push(range?[range[0]-JOURNEY_APPROACH_M,range[1]]:[-Infinity,Infinity]);
    }
    this.ends={legs:this.journeyLegs,data:this.data,map};
    return map;
  }
  // 지도에서 직접 누른 버스의 노선(정류장에서 따라가기 · 노선 고르기 · 길찾기는 아니다). 버스가 지도에서 사라지면 null
  pressedBusRoute():string | null {
    const bus = this.selection?.kind === 'bus' ? this.fleet.get(this.selection.id) : null;
    return bus && bus.route.id === this.selectedRoute ? bus.route.id : null;
  }
  // 정류장 팝업에서 고른 노선 하나는 노선 전체가 보이게 멀리 빼도 그 노선 버스를 계속 받는다(호출은 노선 1개)
  // 길찾기 버스 노선(맞춘 것만)도 고른 노선처럼 멀리서도 받는다(경로 전체를 보는 줌에서 탈 버스가 보이게, 2026-10-11) — 1~2개 노선
  active() { return !this.disposed && !document.hidden && (this.liveIds().length>0 || this.nearbyOn()); }
  stopAnimation() { clearTimeout(this.frameTimer); cancelAnimationFrame(this.frame); this.frameTimer = 0; this.frame = 0; }
  stopLive() {
    this.stopSeoul(); for (const feed of this.feeds) feed.stop();
    this.stopAnimation(); clearInterval(this.freshnessTimer); this.freshnessTimer = 0;
  }
  stopSeoul() {
    clearTimeout(this.pollTimer); this.pollTimer = 0;
    this.liveController?.abort(); this.liveController = null; this.requestKey = null;
  }
  clearScene() { this.hits=[];this.stopHits=[]; }
  paintStops() { const paint=this.stopsLater;this.stopsLater=undefined;paint?.(); }   // 담아 둔 정류장 표시(render 의 stopsLater)를 지금 그린다

  selectedLeg(){
    const r=this.data?.routeById.get(this.selectedRoute!);
    return r?{type:'bus',routeId:r.id,route:r.name,path:r.path,color:color(r,this.theme)}:null;
  }
  raiseRoute(){
    // Above journey's ground veil, below raised buildings: a road line must not
    // paint over a roof simply because the selection layers were created last.
    const before=this.map.getLayer('city-buildings')?'city-buildings':this.map.getLayer('bm-bld3d')?'bm-bld3d':undefined;
    if(this.map.moveLayer)for(const id of LAYERS)if(this.map.getLayer(id))this.map.moveLayer(id,before);
  }

  refreshAnimatedDetail(now:number) {
    const selectedBus=this.selection?.kind==='bus'?this.fleet.get(this.selection.id):null;
    if(!selectedBus)return false;
    const completedAt=selectedBus.motion.startedAt+selectedBus.motion.duration;
    if(now-this.detailAt>=1000||(now>=completedAt&&this.detailAt<completedAt)){this.detailAt=now;this.refreshDetail();}
    return !this.reduced.matches&&!selectedBus.stale&&now<completedAt;
  }
  draw(){if(this.disposed)return;this.refreshAnimatedDetail(performance.now());this.requestRender();}

  // Called from drawTrains, after its building depth pass. Never creates another canvas.
  // stopsLater: 정류장 표시는 이번에 그리지 않고 담아만 둔다 — 부른 쪽이 붓 그림 나무를 그린 뒤 paintStops 로 그린다(차는 나무 뒤로 가려지고 정류장 표시는 전처럼 나무 위)
  render(gl:WebGL2RenderingContext,matrix:ArrayLike<number>,occlude=0,stopsLater=false) {   // occlude: 건물 뒤를 비치게 그릴 불투명도(열차와 같은 값)
    this.clearScene();this.stopsLater=undefined;
    if(this.disposed||document.hidden||!this.data||this.map.getZoom()<BUS_ZOOM.stops&&!this.active()){this.renderer.stats={vehicles:0,stops:0,drawCalls:0};return;}
    const now=performance.now(),wall=Date.now(),zoom=this.map.getZoom(),canvas=this.map.getCanvas();
    const width=canvas.clientWidth,height=canvas.clientHeight,unit=1/(512*2**zoom),box=boundsArray(this.map.getBounds());
    const origin=busMercator([(box[0]+box[2])/2,(box[1]+box[3])/2]),vehicles:BusItem[]=[],posts:BusItem[]=[],view=padded(box),near:Box=[view[0]!-REGION_NEAR_M/88000,view[1]!-REGION_NEAR_M/111000,view[2]!+REGION_NEAR_M/88000,view[3]!+REGION_NEAR_M/111000];
    const project=(world:readonly number[],z:number)=>projectBusPoint(matrix,world[0]!,world[1]!,z,width,height);
    const bounds=(points:ScreenPt[]):Rect=>[Math.min(...points.map(p=>p.x)),Math.min(...points.map(p=>p.y)),Math.max(...points.map(p=>p.x)),Math.max(...points.map(p=>p.y))];
    const pad=(r:Readonly<Rect>,x:number,y=x):Rect=>[r[0]-x,r[1]-y,r[2]+x,r[3]+y];
    const hitBox=(r:Readonly<Rect>,minimum:number):Rect=>{const cx=(r[0]+r[2])/2,cy=(r[1]+r[3])/2,w=Math.max(minimum,r[2]-r[0]+6),h=Math.max(minimum,r[3]-r[1]+6);return[cx-w/2,cy-h/2,cx+w/2,cy+h/2];};
    let moving=false;
    const allowed=new Set(this.chosenIds().length?this.chosenIds():[...this.requested,...this.feeds.flatMap(feed=>feed.requested)]),ends=this.journeyEnds();
    if(this.active()&&!this.vehiclesOff())for(const bus of [...this.fleet.values()].sort((a,b)=>Number(b.row.id===this.selection?.id)-Number(a.row.id===this.selection?.id))){
      if(!(allowed.has(bus.route.id)||bus.row.id===this.ridden?.id)||wall-bus.receivedWall>EXPIRE_MS)continue;   // 탄 차는 다른 노선을 골라도 그린다
      if(bus.observed!=null&&wall-bus.observed>this.staleMs(bus))this.freeze(bus);
      const fade=this.ridden?.id===bus.row.id||this.reduced.matches?null:busFade(bus.motion,now),distance=fade?.fading?fade.distance:this.shownDistance(bus,now);
      if(ends&&!(ends.get(bus.route.id)||[[-Infinity,Infinity]] as [number, number][]).some(([a,b])=>distance>=a&&distance<=b+30))continue;   // 길찾기: 탈 곳으로 오는 차 · 탄 구간 안의 차만
      // API 좌표는 노선 선 위 지점(distance)으로만 쓴다. 멀리서는 그 선 위, 줌 15 부터는 심시티 도로의 진행 방향 오른쪽 차로.
      const overview=zoom<BUS_ZOOM.buses||!this.map.querySourceFeatures;
      const regional=!overview&&!!busRegionOf(bus.route.id);
      if(regional&&!contains(near,this.regionSpot(bus,distance)))continue;   // 화면 밖이면 도로에 맞추지 않는다. 맞춘 자리는 원래 선에서 수십 m 안이라 REGION_NEAR_M 만큼 넓혀 거른다
      let pose:BusPoint & { laneWidth?:number };
      if(overview)pose=busPointAt(bus.path,distance);
      else pose=regional?this.regionPose(bus,distance):busLinePointAt(this.snappedLine(bus.route,bus.path),distance);
      if(!pose||!contains(view,pose.coordinate))continue;   // 지금 화면으로(this.box 는 멈춘 뒤에야 새로 잡혀 따라가는 동안 낡는다)
      // 차로가 충분히 넓은 줌(18쯤)에서는 바퀴까지 차로 안에. 그보다 멀면 최소 크기를 지킨다(busRoadScale)
      const L=BUS_LOOKS[this.look]||UNIT_LOOK;   // 모양(모드 설정 buses.look): 버스 · 가마 · 유닛
      // 고른 노선을 멀리서 볼 때(노선 전체): 노선 선과 같은 색 · 작은 크기라 버스가 선에 묻혔다(2026-10-20 덕배) — 1.5배. 버스는 모두 같은 크기,
      // 고른 · 곧 올 버스는 키우지 않고 바닥 파장으로(덕배: 일부러 키우지 말자).
      // 색은 노선과 같은 계열을 조금 진하게(밝은 화면 × .88 · 다크 × .65) 하고 아래에 밝은 타원 바탕(mesh 의 그림자 원반, selected 2 · 3)으로 선과 떼어 놓는다
      // (흑백 몸은 '까매서 이상하다' — 덕배 · Codex 2026-10-20)
      const routeView=overview&&this.selectedRoute===bus.route.id;
      const scale=L.dotPx?L.dotPx*2**((zoom-13)/8)/1.2*(routeView?1.3:1)   // 평면 점: 늘 화면 크기(메시 지름 1.2)
        :routeView?busModelScale(zoom)*1.5:overview?busModelScale(zoom)
        :busRoadScale(zoom,pose.coordinate[1],pose.laneWidth!,L,this.size);   // 크기 방식(모드 설정 buses.size): 화면 · 땅 위
      const world=busMercator(pose.coordinate),yaw=(pose.heading-90)*Math.PI/180;
      const c=Math.cos(yaw),s=Math.sin(yaw);
      const boxAt=(size:number):Rect|null=>{   // 이 크기로 그렸을 때 화면 네모
        const corners:ScreenPt[]=[];
        for(const x of [-1.55,1.55])for(const y of [-L.halfWidth,L.halfWidth])for(const z of [0,1.35]){
          const q=project([world[0]+(c*x-s*y)*size*unit,world[1]+(s*x+c*y)*size*unit],z*size*unit);if(q)corners.push(q);
        }
        return corners.length===8?bounds(corners):null;
      };
      const rectangle=boxAt(scale);
      if(!rectangle||!intersects(rectangle,[0,0,width,height]))continue;
      const shrink=!overview&&this.size!=='ground'?L.screenK||1:1,touch=shrink===1?rectangle:boxAt(scale/shrink)||rectangle;   // 누르는 범위는 줄이기 전 크기
      const p=project(world,.7*scale*unit),selected=this.selection?.kind==='bus'&&this.selection.id===bus.row.id||this.stopFollow===bus.row.id;
      const run=!this.reduced.matches&&!bus.stale&&now<bus.motion.startedAt+bus.motion.duration;
      const moves=run&&busMotionDistance(bus.motion,now+250)-busMotionDistance(bus.motion,now)>.01;   // 조선 모드의 가마꾼은 실제로 나아가는 동안만 달린다(앞질러 서서 기다리는 동안은 선다)
      const body=routeView?rgb(color(bus.route,this.theme)).map(v=>v*(this.theme==='dark'?.65:.88)):rgb(bus.route.type==='circular'?'#EAB308':color(bus.route,this.theme));
      vehicles.push({world,yaw,scale,rgb:body,alpha:(bus.stale?.55:1)*(fade?.alpha??1),label:vehicleLabel(bus.route.name),selected:routeView?(this.stopFollow===bus.row.id?3:2):selected,moving:moves,phase:stepPhase(bus.row.id)});
      this.hits.push({x:p!.x,y:p!.y,bounds:hitBox(touch,this.phone?44:24),bus,coordinate:pose.coordinate,heading:pose.heading,laneWidth:pose.laneWidth,scale});
      if(run||selected||fade?.fading)moving=true;   // 고른 버스의 바닥 파장도 움직이는 동안처럼 다시 그린다
      if(vehicles.length>=(this.phone?160:320))break;
    }
    // 정류장 기둥 자리: 카메라(행렬) · 화면 크기 · 정류장 · 출구 · 고른 것 · 테마 · 모양이 그대로면 지난번 결과를 그대로 쓴다 — 열차가 움직여 다시 그릴 때마다(1초 20~30번)
    // 같은 자리를 다시 셈했다(멈춘 화면 rAF 의 약 1.7% — 2026-11-27 잼). 결과는 읽기만 한다(posts · stopHits 로 옮겨 담을 뿐)
    const stopFeatures=zoom<BUS_ZOOM.stops?null:(this.stopFeatures||null),bearing=(this.map.getBearing?.()||0)*Math.PI/180,chosenStop=this.selection?.id;
    // 정류장 기둥은 벽에서 띄우거나 옆으로 비킬 때 차도(버스 도로망 — kerbside 와 같은 기준)로 나가지 않는다. 도로망 판(version)이 바뀌면 다시 셈
    const roads=this.roads,onRoad={key:roads.version,at:(mx:number,my:number)=>roads.onRoad(mx,my)};
    const standAt=this.standAt,placeKey:unknown[]=[stopFeatures,roads.version,this.exitCoordinates,width,height,zoom,bearing,this.phone,chosenStop,this.theme,this.look,this.standKey(),...Array.from(matrix)];
    const last=this.stopPlace,placement=last&&last.key.length===placeKey.length&&last.key.every((v,i)=>v===placeKey[i])?last.result
      :placeStopPosts(stopFeatures||[],this.exitCoordinates||[],
        {project,width,height,zoom,unit,origin,bearing,phone:this.phone,selected:chosenStop,
          tint:f=>rgb(color({type:f.properties.type},this.theme)),growFrom:busStopGrowFrom(this.look),stand:standAt?(kind,c)=>standAt(kind,c,zoom,kind==='stop'?onRoad:null):null,free:this.standFree?.()??null,road:w=>roads.onRoad(w[0],w[1])});   // 정류장 색 = 버스 종류 색(BUS 기둥은 쓰지 않고, 조선 청사초롱 비단이 쓴다)
    this.stopPlace={key:placeKey,result:placement};
    posts.push(...placement.posts);this.stopHits.push(...placement.hits);
    const scene={origin,unit,pitch:(this.map.getPitch?.()||0)*Math.PI/180,dark:this.theme==='dark',vehicles,stops:posts,occlude,look:this.look,time:now/1000};
    this.renderer.render(gl,matrix,{...scene,only:stopsLater?'vehicles':undefined});
    if(stopsLater)this.stopsLater=()=>this.renderer.render(gl,matrix,{...scene,only:'stops'});
    moving=this.refreshAnimatedDetail(now)||moving;
    if(moving&&this.active()&&!this.frameTimer&&!this.frame){
      this.frameTimer=setTimeout(()=>{this.frameTimer=0;this.draw();},Math.max(1000/(this.phone?24:30),this.frameMs()||0));
    }
  }

  // 따라가기(지도 쪽 카메라): 그 버스가 지금 그려지는 자리 — render 와 같은 계산(멀리서는 노선 선, 줌 15 부터는 차로)
  // 이 정류장에 곧 올 버스: 그 노선 버스 가운데 정류장 앞(지나친 지 15 m 안 포함)에서 가장 가까운 것. 도는 노선은 정류장이 두 번 나와도 가까운 쪽
  approachingBus(route:RouteLike | null | undefined, stopId:string) {
    const stops = route?.stopIds ? this.geometry(route)?.stops || [] : [], now = performance.now();
    let best:string | null = null, gap = Infinity;
    for (const bus of this.fleet.values()) {
      if (bus.route.id !== route!.id || bus.stale) continue;
      const d = this.reduced.matches ? bus.motion.to : busMotionDistance(bus.motion, now);
      for (const s of stops) if (s.stop.id === stopId && s.distance - d >= -15 && s.distance - d < gap) { gap = s.distance - d; best = bus.row.id; }
    }
    return best;
  }
  vehiclePosition(id:string) {
    const bus = this.fleet.get(id); if (!bus || !this.active()) return null;
    const zoom = this.map.getZoom(), distance = this.shownDistance(bus, performance.now());
    const pose = zoom < BUS_ZOOM.buses || !this.map.querySourceFeatures ? busPointAt(bus.path, distance) : busLinePointAt(this.snappedLine(bus.route, bus.path), distance);
    return pose?.coordinate || null;
  }
  // 누른 자리에 버스 · 정류장이 있는가(고르지 않는다 — 지도 길게 누르기는 그 위에선 안 뜬다 · ui/map_press.mts). 노선 선은 빈 땅처럼 본다
  hasAt(point:ScreenPt) {
    if (!this.data) return false;
    const inside = (hit:{ bounds:Parameters<typeof contains>[0] }) => contains(hit.bounds, [point.x, point.y]);
    return this.hits.some(inside) || (this.map.getZoom() >= BUS_ZOOM.stops && this.stopHits.some(inside));
  }
  // stops:false — 정류장은 열지 않는다(타고 가기 중 · 2026-11-07 사용자 결정). 정류장을 누른 것은 빈 곳처럼 false(그 아래 노선 선도 고르지 않는다) · 버스는 그대로
  selectAt(point:ScreenPt, {stops = true}:{ stops?:boolean } = {}) {
    if (!this.data) return false;
    let nearest:BusHit | null = null, distance = Infinity;
    for (const hit of this.hits) { const d = Math.hypot(hit.x - point.x, hit.y - point.y); if (contains(hit.bounds,[point.x,point.y])&&d<distance) { nearest=hit;distance=d; } }
    if (nearest) { this.select({kind: 'bus', id: (nearest as BusHit).bus.row.id}, (nearest as BusHit).bus.route.id); return true; }
    if (this.map.getZoom() < BUS_ZOOM.stops) return false;
    const stop=this.stopHits.filter(h=>contains(h.bounds,[point.x,point.y])).sort((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y))[0];
    if(stop){if(!stops)return false;this.select({kind:'stop',id:stop.id},null);return true;}
    const routes = this.map.queryRenderedFeatures([[point.x - 4, point.y - 4], [point.x + 4, point.y + 4]], {layers: [...LAYERS.slice(0, 2), ...(this.check ? CHECK_LAYERS.slice(0, 1) : [])]});
    // 짝이 있는 표시선(lod 'plan')은 이 줌(stops ≥ BUS_ROAD_LINE.to)에서 투명하다 — 조회는 투명도를 보지 않으므로 뺀다(Codex 검토)
    const route = routes.find(f => f.properties.lod !== 'plan');
    if (route) { const id = route.properties.routeId as string; this.select({kind: 'route', id}, id); return true; }
    return false;
  }

  inspectNearby() {
    const c = this.map.getCanvas(), centre = {x: c.clientWidth / 2, y: c.clientHeight / 2};
    const hit = [...this.stopHits].sort((a, b) => Math.hypot(a.x - centre.x, a.y - centre.y) - Math.hypot(b.x - centre.x, b.y - centre.y))[0];
    if (hit) this.select({kind: 'stop', id: hit.id}, null);
    else if (this.stopFeatures?.length) {
      const stops = this.stopFeatures.map(f => ({f, p: this.map.project!(f.geometry.coordinates)}));
      stops.sort((a, b) => Math.hypot(a.p.x - centre.x, a.p.y - centre.y) - Math.hypot(b.p.x - centre.x, b.p.y - centre.y));
      this.select({kind: 'stop', id: stops[0]!.f.properties.id}, null);
    } else if (this.visible[0]) this.select({kind: 'route', id: this.visible[0].route.id}, this.visible[0].route.id);
    else return;
    const panel = document.getElementById('settingsPanel'); if (panel) panel.hidden = true;
    document.getElementById('settingsButton')?.setAttribute('aria-expanded', 'false');
    this.restoreFocus = document.getElementById('settingsButton');
    document.querySelector<HTMLElement>('.bus-detail h3')?.focus({preventScroll: true});
  }

  select(selection:Selection | null, routeId:string | null) {
    this.stopView=null;this.stopFollow=null;this.stopCamera=null;this.followNote?.('');
    if(routeId){this.journeyLegs=[];this.journeyIds=[];}   // 노선 · 버스를 고르면 그 노선이 여정 표시를 대신한다. 정류장만 누르면 길찾기 버스 구간은 남는다
    this.selection = selection; this.selectedRoute = routeId;
    this.stopArrivals();
    if (selection?.kind === 'stop') { this.loadArrivals(); this.arrivalTick = setInterval(() => this.tickArrivals(), 1000); }
    this.updateDetail = this.onSelect(this.detailView()) || null;
    this.refreshView();
    this.onRouteSelect(this.selectedLeg());
    this.renderFollowUI();
  }
  // 시트를 닫거나 다른 시트를 열면 정류장 · 노선 번호 · 버스 선택만 놓는다. 길찾기 버스 구간은 여정과 함께 지도에 남고
  // 여정을 지울 때(journey:true)만 지운다(2026-10-11 행님: 경로를 고르면 시트가 닫히며 버스 경로만 사라졌다)
  clearSelection({journey=false}={}) {
    if (!this.selection&&!this.selectedRoute&&!(journey&&this.journeyLegs.length)) {
      if (journey) this.refreshView();   // 버스 없는 길찾기를 지웠다 — 쉬던 주변 버스를 지도를 밀기 전에 다시
      return;
    }
    if (document.activeElement?.closest?.('.bus-detail')) this.restoreFocus?.focus({preventScroll: true});
    this.restoreFocus=null;this.selection=null;this.selectedRoute=null;this.updateDetail=null;this.stopView=null;this.stopFollow=null;this.stopCamera=null;this.followNote?.('');
    if(journey){this.journeyLegs=[];this.journeyIds=[];}
    this.stopArrivals();
    if(!this.enabled&&!this.liveIds().length){this.stopLive();this.fleet.clear();}
    this.refreshView();this.renderStatic();this.draw();
    this.onRouteSelect(null);this.renderFollowUI();this.onRelease();
  }
  // 시트의 노선 번호 · 줄 누르기(앱 지도 모드는 다리 busRoute 가 같은 길)
  pressRoute(id:string) {
    if(!this.data?.routeById.has(id))return;
    this.journeyLegs=[];this.journeyIds=[];
    if(this.selection?.kind==='stop'){this.stopRoute(id);return;}
    // 정류장 밖(노선 시트 등): 누르면 그 노선, 같은 번호 다시 누르면 해제
    this.selectedRoute=this.selectedRoute===id?null:id;this.onFollow(null);this.refreshView();this.refreshDetail();this.onRouteSelect(this.selectedLeg());
  }
  setJourney(legs:readonly JourneyLegIn[] | null | undefined){   // 길찾기 구간 전부(걷기 · 지하철도) — 그릴 수 있는 버스 구간만 고른다
    if(this.selection)this.onRelease();
    this.selection=null;this.selectedRoute=null;this.updateDetail=null;this.stopArrivals();
    this.journeyLegs=(legs||[]).filter((l):l is BusLeg=>l.type==='bus'&&Array.isArray(l.path)&&l.path.length>1&&l.path.every(validCoordinate));
    this.journeyIds=this.data?journeyBusRouteIds(this.data,this.journeyLegs):[];this.refreshView();
  }
  refreshDetail() { if (this.selection && this.updateDetail) this.updateDetail(this.detailView()); this.renderFollowUI(); }
  followChanged() { if (this.selection?.kind === 'stop') this.refreshDetail(); else this.renderFollowUI(); }   // 카메라가 따라가기를 시작 · 멈춤(끌기 · 버스 사라짐)
  // 정류장 시트에서 번호를 누르면(2026-10-17 덕배 · Codex 상의): 숨은 단계 없이 곧 올 버스를 바로 따라가고, 그다음은 이름 있는 버튼으로만
  // ([노선 전체] · [버스 따라가기] · [정류장으로]). 같은 번호를 다시 눌러도 꺼지지 않는다(곧 올 버스를 다시 찾아 따라간다).
  stopRoute(id:string) {
    if (!this.stopCamera && this.map.getCenter) { const m = this.map; this.stopCamera = {center: m.getCenter!(), zoom: m.getZoom(), bearing: m.getBearing?.() ?? 0, pitch: m.getPitch?.() ?? 0}; }
    const changed = this.selectedRoute !== id; this.selectedRoute = id;
    this.stopFollow = this.approachingBus(this.data!.routeById.get(id), this.selection!.id);
    this.stopView = this.stopFollow ? 'follow' : 'route';   // 곧 올 버스 위치가 없으면 노선 전체로(시트에 계속 알림)
    if (changed) this.refreshView();
    this.renderFollowUI();   // 시트를 먼저 내려야 노선 맞추기 · 카메라가 넓어진 지도를 쓴다
    this.onRouteSelect(this.selectedLeg(), {fit: !this.stopFollow});   // 따라갈 버스가 있으면 노선 전체로 멀어졌다 오지 않는다
    this.onFollow(this.stopFollow); this.refreshDetail(); this.draw();
    document.querySelector<HTMLElement>('.bus-detail .bus-follow button')?.focus({preventScroll: true});
  }
  stopViewAction(what:string | undefined) {
    if (!this.selectedRoute || this.selection?.kind !== 'stop') return;
    if (what === 'follow') {
      // 곧 올 버스가 지금 없으면(막 지나감 · 위치가 아직 안 옴) 노선을 다시 맞추지 않고 그 자리에서 알린다 — 아무 일도 안 일어나 여러 번 눌러야 하는 것처럼 보였다(2026-10-20 덕배)
      if (!this.approachingBus(this.data!.routeById.get(this.selectedRoute), this.selection.id)) { this.followNote(tr('곧 올 버스 위치가 아직 없어요')); this.renderFollowUI(); return; }
      this.stopRoute(this.selectedRoute); return;
    }
    if (what === 'route') { this.stopView = 'route'; this.onFollow(null); this.renderFollowUI(); this.onRouteSelect(this.selectedLeg(), {fit: true}); this.refreshDetail(); return; }
    // 정류장으로: 번호 선택을 놓고 그 정류장이 시트 위 지도에 보이게(누르기 전 카메라의 방향 · 기울기, 줌은 16~18 — 멀리서 눌렀어도 정류장이 보이게, Codex 검토)
    const cam = this.stopCamera, stop = this.data!.stopById.get(this.selection.id); this.selectedRoute = null; this.stopFollow = null; this.stopView = null; this.stopCamera = null;
    this.onFollow(null); this.refreshView(); this.onRouteSelect(null); this.refreshDetail(); this.draw();
    if (stop) this.map.easeTo?.({center: [stop.lng, stop.lat], zoom: Math.min(18, Math.max(16, cam?.zoom ?? 16.5)), bearing: cam?.bearing ?? 0, pitch: cam?.pitch ?? 0,
      padding: {top: 0, bottom: this.sheetPad(), left: 0, right: 0}, duration: 600});
    document.querySelector<HTMLElement>('.bus-detail h3')?.focus({preventScroll: true});
  }
  // 따라가기 집중 화면(2026-10-20 덕배가 고른 Codex 2차 시안 02, 머리 띠는 그대로): 정류장에서 고른 버스를 따라가는 동안(멈춤 포함) 아래 시트를 내리고
  // 검색창 · 확대 버튼도 숨겨(body.bus-following) 지도를 넓게, 아래 한 칸에 '470 종로2가까지 약 3분 ⌄ / 3정거장 전 · 따라가는 중' 과 버튼만. ⌄ 는 방면 · 다음 정류장 · 자료 나이
  // 노선 전체도 같은 칸(2026-10-20 덕배: 노선 전체를 볼 때 정류장 시트가 아래 60 % 를 덮어 노선이 위에 눌려 보였다) — 정류장 시트는 [정류장으로] 에서만
  followView() { return this.selection?.kind === 'stop' && (this.stopView === 'follow' && !!this.stopFollow || this.stopView === 'route') && !!this.data?.routeById.get(this.selectedRoute!); }
  renderFollowUI() {
    const on = this.followView();
    if (on !== this.followOn) { this.followOn = on; this.followExpanded = false; this.onFollowView(on); }
    if (!on) { if (this.followUI) this.followUI.hidden = true; this.followKeys = {}; return; }
    if (!this.followUI) {
      const make = (tag:'div', cls:string, attrs:Record<string, string> = {}) => { const n = document.createElement(tag); n.className = cls; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
      const el = this.followUI = make('div', 'bus-follow-ui'), panel = make('div', 'bfu-panel');
      const parts = this.followParts = {summary: make('div', 'bfu-summary', {role: 'status'}), details: make('div', 'bfu-details'), controls: make('div', 'bfu-controls')};
      panel.append(parts.summary, parts.details, parts.controls); el.append(panel);
      el.addEventListener('click', e => {
        if ((e.target as Element).closest?.('[data-bfu-more]')) { this.followExpanded = !this.followExpanded; this.renderFollowUI(); return; }
        const b = (e.target as Element).closest?.<HTMLElement>('[data-bus-stop-view]'); if (b) this.stopViewAction(b.dataset.busStopView);
      });
      this.map.getContainer?.().append(el);
    }
    const el = this.followUI, parts = this.followParts; el.hidden = false;
    const route = this.data!.routeById.get(this.selectedRoute!)!, stop = this.data!.stopById.get(this.selection!.id)!, bus = this.fleet.get(this.stopFollow!);
    const following = this.followedBus() === this.stopFollow, now = performance.now();
    const stops = this.geometry(route)?.stops || [], d = bus ? (this.reduced.matches ? bus.motion.to : busMotionDistance(bus.motion, now)) : null;
    const target = d == null ? null : stops.find(s => s.stop.id === stop.id && s.distance >= d - 15);
    const ahead = target ? stops.filter(s => s.distance > d! + 15 && s.distance <= target.distance) : [];
    const row = this.arrivals?.stopId === stop.id ? this.arrivals.rows?.find(r => r.routeId === route.id) : null, first = row?.buses?.[0];
    const secs = first?.etaAt ? (first.etaAt - Date.now()) / 1000 : null;
    const eta = isSoon(row) || (secs != null && secs <= 45) ? tr('곧 도착') : secs != null ? tr('약 {min}분', { min: Math.max(1, Math.ceil(secs / 60)) }) : first ? shownWhen(arrivalParts(first).when) : '';
    const age = bus?.observed != null ? Math.max(0, Math.round((Date.now() - bus.observed) / 1000)) : null;
    const set = (key:'summary' | 'details' | 'controls', html:string) => { if (this.followKeys[key] !== html) { this.followKeys[key] = html; parts[key].innerHTML = html; } };   // 바뀐 칸만(버튼 포커스가 1초마다 날아가지 않게)
    const open = !!this.followExpanded, whole = this.stopView === 'route';
    // 펼침: 둘째 줄 오른쪽 '자세히' 칩(덕배가 고른 Codex 시안 03 — 시간 옆 ⌄ 는 작고 시간에 붙어 보였다)
    const chev = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    // 노선 전체 칸은 글자 없이 화살표만, 칸 오른쪽 위에(행님 2026-10-20)
    const more = `<button type="button" class="bfu-more${whole ? ' icon' : ''}" data-bfu-more aria-expanded="${open}" aria-label="${text(tr('{line}번 방면 · 다음 정류장 · 위치 자료', { line: busLabel(route.name) }))} ${open ? tr('접기') : tr('펼치기')}">${whole ? '' : `<span>${open ? tr('접기') : tr('자세히')}</span>`}${chev}</button>`;
    const ends = route.start && route.end ? `${text(placeLabel(route.start))} ↔ ${text(placeLabel(route.end))}` : tr('노선 전체');
    set('summary', whole
      // 노선 전체(덕배가 고른 Codex 노선 시안 01 '노선의 양 끝'): 이 노선이 어디서 어디까지인지 + 내 정류장 도착
      ? `<div class="bfu-line">${routeBadge(route)}<b class="bfu-stop">${ends}</b>${more}</div>` +
        `<div class="bfu-line2"><span class="bfu-lead"><b>${text(placeLabel(stop.name))}</b> ${this.stopFollow ? (eta ? `<b class="bfu-eta-s">${text(eta)}</b>` : '') : `· ${tr('위치 확인 불가')}`}</span>` +
        `${this.stopNote ? `<span class="bfu-sub"><b class="bfu-note">${text(this.stopNote)}</b></span>` : this.stopFollow && ahead.length ? `<span class="bfu-sub">${tr('{n}정거장 전', { n: ahead.length })}</span>` : ''}</div>`
      : `<div class="bfu-line">${routeBadge(route)}${trPieces('{stop}까지', {}, { stop: { html: `<b class="bfu-stop">${text(placeLabel(stop.name))}</b>` } }).map(part => typeof part === 'string' ? `<span class="bfu-to">${text(part)}</span>` : part.html).join('')}${eta ? `<b class="bfu-eta">${text(eta)}</b>` : ''}</div>` +
        `<div class="bfu-line2"><span class="bfu-lead">${ahead.length ? tr('{n}정거장 전', { n: ahead.length }) : ''}</span><span class="bfu-state${following ? '' : ' off'}"><i aria-hidden="true"></i>${following ? tr('따라가는 중') : tr('따라가기 멈춤')}</span>${more}</div>`);
    const next = ahead[0]?.stop.name, running = [...this.fleet.values()].filter(b => b.route.id === route.id && !b.stale).length;
    set('details', open ? `<p><b>${text(tr('{line}번', { line: busLabel(route.name) }))}${row?.direction ? ` · ${text(tr('{place} 방면', { place: placeLabel(row.direction) }))}` : ''}</b></p>${route.start && route.end ? `<p>${ends}</p>` : ''}` +
      `${next ? `<p>${tr('다음 정류장')} · ${text(placeLabel(next))}</p>` : ''}${whole && running ? `<p>${tr('지금 다니는 버스 {n}대', { n: running })}</p>` : ''}` +
      `${age != null ? `<p>${age < 60 ? tr('위치 자료 {s}초 전에 받음', { s: age }) : tr('위치 자료 {m}분 전에 받음', { m: Math.round(age / 60) })}</p>` : ''}<p>${tr('실제 위치는 20~60초 늦을 수 있어요.')}</p>` : '');
    parts.details.hidden = !open;
    const btn = (what:string, label:string, cls:string, aria?:string) => `<button type="button" data-bus-stop-view="${what}" class="${cls}"${aria ? ` aria-label="${text(aria)}"` : ''}>${label}</button>`;
    set('controls', whole ? btn('follow', tr('버스 따라가기'), 'primary', tr('{line}번 곧 올 버스 따라가기', { line: busLabel(route.name) })) + btn('stop', tr('정류장으로'), 'outline')
      : following ? btn('route', tr('노선 전체'), 'primary') + btn('stop', tr('정류장으로'), 'outline')
      : btn('follow', tr('다시 따라가기'), 'primary', tr('{line}번 다시 따라가기', { line: busLabel(route.name) })) + btn('route', tr('노선 전체'), 'outline') + btn('stop', tr('정류장으로'), 'outline'));
  }
  // 정류장 시트 위쪽: 고른 번호의 지금 상태와 다음에 할 수 있는 것(접힌 시트에서도 보이게 맨 위)
  followLine(rowOf:(id:string)=>string):BusFollowLineView | null {
    const route = this.selectedRoute && this.data?.routeById.get(this.selectedRoute); if (!route || !this.stopView) return null;
    const following = !!this.stopFollow && this.followedBus() === this.stopFollow;
    const state = !this.stopFollow ? tr('곧 올 버스 위치를 아직 확인할 수 없어요')
      : following ? tr('따라가는 중') : this.stopView === 'follow' ? tr('따라가기 멈춤') : tr('노선 전체');
    const btn = (what:string, label:string, aria = ''):BusStopButton => ({what, label, aria});
    const paused = !following && this.stopView === 'follow' && !!this.stopFollow;   // 멈춘 뒤에도 노선 전체로 바로(Codex 검토)
    const buttons = [following ? btn('route', tr('노선 전체')) : btn('follow', paused ? tr('다시 따라가기') : tr('버스 따라가기'), tr('{line}번 곧 올 버스 따라가기', { line: busLabel(route.name) })), ...(paused ? [btn('route', tr('노선 전체'))] : []), btn('stop', tr('정류장으로'))];
    return {following, badge: badgeView(route), state, arrival: rowOf(route.id), buttons};
  }

  // 정류장 도착 정보: 정류장 하나 = 서버 호출 1번(같은 정류장은 서버가 20초 동안 함께 쓴다)
  async loadArrivals(fresh = false) {
    clearTimeout(this.arrivalTimer); this.arrivalTimer = 0;
    const stop = this.selection?.kind === 'stop' ? this.data?.stopById.get(this.selection.id) : null; if (!stop) return;
    if (!stop.arsId) { this.arrivals = {stopId: stop.id, state: 'none', rows: [], misses: 0}; return; }   // 번호 없는 가상 정류장
    const previous = this.arrivals?.stopId === stop.id ? this.arrivals : null;
    const schedule = () => {
      // 못 받았으면(서울시 서버가 401 을 가끔 섞어 준다) 6초 뒤 다시, 받았으면 30초 뒤
      const missed = this.arrivals!.misses, wait = missed && missed <= ARRIVAL_RETRIES ? ARRIVAL_RETRY_MS : ARRIVAL_POLL_MS;
      if (this.selection?.kind === 'stop' && this.selection.id === stop.id) this.arrivalTimer = setTimeout(() => this.loadArrivals(), wait);
    };
    if (previous && document.hidden) { schedule(); return; }   // 안 보는 동안은 부르지 않는다
    this.arrivals = {...previous, stopId: stop.id, rows: previous?.rows || [], state: previous?.state || 'loading', misses: previous?.misses || 0};
    this.arrivalController?.abort();
    const controller = this.arrivalController = new AbortController(), timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const r = await this.fetcher(`/api/bus/live?stop=${encodeURIComponent(stop.arsId)}${fresh ? '&fresh=1' : ''}`, {cache: 'no-store', signal: controller.signal});
      const body:ArrivalsPayload = await r.json();
      if (controller !== this.arrivalController) return;
      if (body?.schemaVersion !== 1 || !Array.isArray(body.arrivals)) throw new Error('Unsupported bus arrival data');
      // 남은 초는 서버가 받은 때 기준: 서버 캐시에 있던 시간(ageSeconds)만큼 빼서 이 기기 시계로 도착 시각을 잡는다
      const got = Date.now(), age = Number(body.ageSeconds) || 0;
      const rows = body.arrivals.filter(a => a && typeof a.routeId === 'string').map(a => ({...a, buses: (a.buses || []).map(b =>
        ({...b, etaAt: Number.isFinite(b?.seconds) && b.seconds! > 0 ? got + (b.seconds! - age) * 1000 : null}))}));
      this.arrivals = {...this.arrivals, state: body.status, mode: body.mode, rows, gotAt: got - age * 1000, fetchedAt: timestamp(body.fetchedAt), code: body.errors?.[0]?.code || ''};
      this.applyPassed();
    } catch {
      if (controller !== this.arrivalController) return;
      this.arrivals = {...this.arrivals, state: this.arrivals.rows.length ? 'stale' : 'error', code: ''};
    } finally {
      clearTimeout(timeout);
      if (controller === this.arrivalController) {
        this.arrivalController = null;
        this.arrivals!.misses = ['error', 'stale'].includes(this.arrivals!.state) ? this.arrivals!.misses + 1 : 0;
        schedule();
      }
    }
    this.refreshDetail();
  }
  refreshArrivals() {
    if (!this.arrivals || this.arrivals.state === 'none') return;
    this.arrivals.misses = 0;   // 새로고침하면 6초 다시 받기도 처음부터
    this.loadArrivals(true); this.refreshDetail();
  }
  // 1초마다: 남은 시간 글자와 곧 도착 카드의 버스 아이콘만 고친다(팝업을 다시 그리지 않아 누르던 버튼 포커스가 그대로)
  tickArrivals() {
    this.renderFollowUI();
    const sheet = document.querySelector?.('.bus-detail .bus-stop'); if (!sheet) return;
    for (const el of sheet.querySelectorAll<HTMLElement>('[data-eta]')) {
      const left = countdownText((Number(el.dataset.eta) - Date.now()) / 1000), node = el.firstChild;
      // 글자 노드를 바꿔 끼우지 않고 그 글자만(시트 조각(Preact)이 그 노드를 들고 다시 그린다)
      if (node?.nodeType === 3 && !node.nextSibling) { if (node.nodeValue !== left) node.nodeValue = left; }
      else if (el.textContent !== left) el.textContent = left;
    }
    const icon = sheet.querySelector<HTMLElement>('[data-track-route]'), stop = this.selection?.kind === 'stop' ? this.selection.id : null;
    const route = icon && this.data?.routeById.get(icon.dataset.trackRoute!);
    if (route && stop) icon!.style.left = `${this.approach(route, stop).ratio * 50}%`;
  }
  stopArrivals() {
    clearInterval(this.arrivalTick); this.arrivalTick = 0;
    clearTimeout(this.arrivalTimer); this.arrivalTimer = 0;
    const controller = this.arrivalController; this.arrivalController = null; controller?.abort();
    this.arrivals = null;
  }
  // 이 정류장으로 오는 구간: 이전 · 다음 정류장 이름과, 그 노선을 지도에 띄웠다면 지도 위 버스가 구간의 어디쯤인지(0 이전 정류장 ~ 1 이 정류장)
  approach(route:RouteLike | null | undefined, stopId:string) {
    const path = route?.stopIds ? this.geometry(route) : null, stops = path?.stops || [];
    const now = performance.now(), found:number[] = [];
    stops.forEach((s, i) => { if (i > 0 && s.stop.id === stopId) found.push(i); });
    let best:{ i:number | undefined; ratio:number | null } = {i: found[0], ratio: null};
    if (route?.id === this.selectedRoute) for (const i of found) {
      const from = stops[i - 1]!.distance, to = stops[i]!.distance; if (!(to > from)) continue;
      for (const bus of this.fleet.values()) {
        if (bus.route.id !== route.id || bus.stale) continue;
        const d = this.reduced.matches ? bus.motion.to : busMotionDistance(bus.motion, now);
        if (d >= from - 20 && d <= to + 5 && (best.ratio == null || (d - from) / (to - from) > best.ratio)) best = {i, ratio: (d - from) / (to - from)};
      }
    }
    return {prev: best.i ? stops[best.i - 1]?.stop.name : '', next: best.i ? stops[best.i + 1]?.stop.name : '',
      ratio: best.ratio == null ? .52 : Math.max(.06, Math.min(.96, best.ratio))};   // 모르면 구간 가운데쯤
  }
  // 정류장 팝업(2026-10-07 행님 시안): 번호 배지 · 이름 · 새로고침 / 곧 도착 카드 / 한 줄 목록 / 운행 종료 — 그리기는 bus/sheet_view.tsx
  stopSheet(stop:BusStop, routes:BusRoute[], mock:boolean):BusStopSheetView {
    const a = this.arrivals?.stopId === stop.id ? this.arrivals : null;
    const rows = new Map((a?.rows || []).map(row => [row.routeId, row])), known = new Set(routes.map(r => r.id));
    const answered = a && ['fresh', 'cached', 'stale', 'mock'].includes(a.state), waiting = !a || a.state === 'loading';
    const clock = a?.fetchedAt == null ? '' : new Date(a.fetchedAt).toLocaleTimeString(locale(), {hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul'});
    const note = !a || waiting ? '' : a.state === 'none' ? tr('이 정류장은 도착 정보가 없어요.') : a.state === 'unavailable' ? tr('지금은 도착 정보를 쓸 수 없어요.')
      : a.mode === 'mock' ? tr('예시 데이터 · 실제 운행 정보 아님') : a.state === 'stale' ? tr('도착 정보 갱신 지연 · 마지막으로 받은 정보예요.')
      : answered ? '' : a.code === 'daily_limit' ? tr('오늘 도착 정보 조회 한도를 다 썼어요.') : tr('도착 정보를 불러오지 못했어요.');
    // 우리 노선 자료에 없는 번호(공항버스 등)도 도착 정보는 보여 주되, 지도에 그릴 경로가 없어 누를 수 없다
    const items:StopItem[] = [...routes.map(route => ({route, row: rows.get(route.id), live: true})),
      ...[...rows.values()].filter(row => !known.has(row.routeId)).map(row => ({route: {id: row.routeId, name: row.name, type: row.type}, row, live: false}))];
    items.sort((x, y) => arrivalRank(x.row) - arrivalRank(y.row));
    const soon = items.filter(i => isSoon(i.row)), ended = items.filter(i => isEnded(i.row)), list = items.filter(i => !isEnded(i.row));
    // 곧 도착 카드: 1대면 번호 · 방면 · 다음 버스, 여러 대면 번호만(6대까지, 7대부터 5대 + '+N')
    let hero:BusHeroView | null = null;
    if (soon.length) {
      const lead = soon[0] as StopItem & { row:ArrivalRow }, near = this.approach(lead.live ? lead.route as BusRoute : null, stop.id), one = soon.length === 1;
      const nextBus = one && lead.row.buses?.[1] ? arrivalParts(lead.row.buses[1]).when : '';
      // 여러 대: 한 줄에 들어가는 만큼만(휴대폰 카드 안쪽 약 300px, 배지 16px 글씨), 넘치면 '+N' 칩 자리를 남긴다
      const width = (name:unknown) => { const chars = [...busLabel(String(name))], long = chars.length > 4;   // 긴 번호는 13px(.is-many .bus-num-long)
        return (long ? 12 : 16) + chars.reduce((w, c) => w + (c.charCodeAt(0) < 128 ? 9 : 15), 0) * (long ? 13 / 16 : 1) + 5; };
      const fits = (list:StopItem[]) => list.reduce((w, i) => w + width(i.route.name), 0) <= 300;
      let shown = soon;
      if (!fits(soon)) { shown = []; for (const i of soon) { if (!fits([...shown, i]) || shown.reduce((w, x) => w + width(x.route.name), 0) + width(i.route.name) > 300 - 44) break; shown.push(i); } }
      const nextMinutes = nextBus.match(/^(\d+)분 후$/);
      const next = nextBus === '곧 도착' ? tr('다음 버스도 곧 도착') : nextMinutes ? tr('다음 {n}분', { n: nextMinutes[1]! }) : '';
      hero = {one, button: one && lead.live, routeId: lead.route.id, pressed: lead.route.id === this.selectedRoute,
        badges: (one ? [lead] : shown).map(i => badgeView(i.route)), more: one ? 0 : soon.length - shown.length,
        direction: lead.row.direction ? tr('{place} 방면', { place: placeLabel(lead.row.direction) }) : typeName(lead.route), onMap: lead.live && lead.route.id === this.selectedRoute, next,
        trackRoute: lead.live ? lead.route.id : null, ratio: near.ratio, prev: placeLabel(near.prev || ''), stop: placeLabel(stop.name), after: placeLabel(near.next || '')};
    }
    const rowView = ({route, row, live}:StopItem):BusRowView => {
      const first = row?.buses?.[0], parts = first ? arrivalParts(first) : null;
      const where = shownDetail(parts?.detail.split(' · ').filter(t => t !== '막차' && t !== '0번째 전').join(' · ') || '');   // 서울시가 가끔 주는 '0번째 전'은 뺀다
      const tag = parts?.detail.includes('막차') ? tr('막차') : live ? '' : tr('지도 없음');
      const time:BusRowTime = waiting && !row ? {kind: 'wait'}
        : !row ? {kind: 'none'}
        : isSoon(row) ? {kind: 'soon'}
        : first?.etaAt ? {kind: 'eta', where, at: Math.round(first.etaAt), left: countdownText((first.etaAt - Date.now()) / 1000)}
        : {kind: 'away', text: shownWhen(parts!.when)};
      return {routeId: route.id, live, pressed: route.id === this.selectedRoute, badge: badgeView(route), direction: row?.direction ? tr('{place} 방면', { place: placeLabel(row.direction) }) : typeName(route), tag, time};
    };
    // 고른 번호의 상태 칸(맨 위): 그 노선의 첫 버스 도착 · 방면
    const followLine = this.followLine(id => { const r = rows.get(id), first = r?.buses?.[0];
      return [r?.direction ? tr('{place} 방면', { place: placeLabel(r.direction) }) : '', isSoon(r) ? tr('곧 도착') : first ? shownWhen(arrivalParts(first).when) : ''].filter(Boolean).join(' · ') });
    return {kind: 'stop', name: placeLabel(stop.name), arsId: stop.arsId || '',
      // 따라가는 동안(멈춤 포함)은 시트에 상태 칸만: 지도를 가리지 않게(2026-10-19 덕배). 정류장 이름은 화면 읽기 · 포커스용으로만 둔다
      compact: this.stopView === 'follow' && !!followLine,
      refresh: stop.arsId ? {clock, loading: !!this.arrivalController} : null, followLine, note, stopNote: this.stopNote, mock, hero,
      rows: list.map(rowView), ended: ended.map(({route, live}) => ({routeId: route.id, name: busLabel(route.name ?? ''), ko: busWords(route.name ?? '').ko, live, pressed: route.id === this.selectedRoute}))};
  }

  // 아래 시트 몸통의 그릴 거리(정류장 · 노선 · 버스). 고른 것이 없거나 자료에 없으면 null(빈 몸통)
  detailView():BusSheetView | null {
    const selection = this.selection; if (!selection) return null;
    if (selection.kind === 'stop') {
      const stop = this.data!.stopById.get(selection.id); if (!stop) return null;
      const routes = this.data!.routesByStop.get(stop.id) || [];
      const chosen=this.data!.routeById.get(this.selectedRoute!);
      const mock=!!chosen&&(this.mode==='mock'||[...this.fleet.values()].some(b=>b.route.id===chosen.id&&b.mock));
      return this.stopSheet(stop, routes, mock);
    }
    const bus = selection.kind === 'bus' ? this.fleet.get(selection.id) : null;
    const route = bus?.route || this.data!.routeById.get(this.selectedRoute!); if (!route) return null;
    const head = {kind: 'route' as const, typeName: BUS_TYPES[route.type]!.name, typeColor: color(route, this.theme), name: busLabel(route.name), ko: busWords(route.name).ko, approx: !!route.approximate};
    if (!bus) return {...head, grid: null, note: selection.kind === 'bus' ? tr('이 버스의 최신 위치를 확인하지 못했어요.') : tr('{n}개 정류장', { n: route.stopIds.length })};
    const position = busMotionDistance(bus.motion, performance.now());
    const next = bus.path.stops.find(s => s.distance > position + 8)?.stop;
    const clock = bus.received ?? bus.fetched;
    const time = clock == null ? tr('확인되지 않음') : new Date(clock).toLocaleTimeString(locale(), {hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Seoul'});
    const state = bus.mock ? tr('예시 데이터 · 실제 운행 정보 아님') : bus.stale ? tr('위치 갱신 지연 · 마지막 위치') : tr('마지막 수신 위치를 연결해 보여요');
    return {...head, grid: {next: next ? placeLabel(next.name) : tr('정보 없음'), onPath: !!next, clockLabel: bus.received ? tr('수신 시각') : tr('조회 시각'), time, seats: seatsLeft(bus.row.remainingSeats)}, note: state};
  }

  updateStatus() {
    if (this.disposed) return;
    const zoom = this.map.getZoom();
    // 지연 알림은 우리 쪽(노선을 못 받았거나 늦음)만. 버스 한 대의 위치가 오래된 건(차고지 대기 등, 2026-10-07 149대 중 2대) 그 버스만 흐리게
    // 주변 버스는 알리지 않는다(노선 여럿을 차례로 받아 늘 몇 개는 늦고, 사용자가 고른 것이 아니다)
    // 서울 밖 지역 노선을 골랐을 때: 갱신이 한두 번 빠진 것은 알리지 않고, 아직 쓸 만한 자리가 하나도 없을 때만
    const region = this.selectedRoute ? busRegionOf(this.selectedRoute) : null, feed = region && this.feeds.find(item => item.region === region);
    const late = (mode:string, states:Record<string, RouteState>) => mode === 'error' || Object.values(states).some(s => ['stale', 'deferred', 'error'].includes(s.status!));
    const delayed = this.liveIds().length>0 && (feed ? late(feed.mode, feed.states) && ![...this.fleet.values()].some(bus => bus.route.id === this.selectedRoute && !bus.stale) : late(this.mode, this.routeStates || {}));
    if (this.nearby) { this.nearby.hidden = false; this.nearby.disabled = !this.stopFeatures?.length || zoom < BUS_ZOOM.stops; }
    const chosen=new Set(this.chosenIds()),approximate=this.visible.some(v=>chosen.has(v.route.id)&&v.route.approximate),mock=this.mode==='mock'||[...this.fleet.values()].some(b=>b.mock);
    const notice = this.status || (mock ? tr('버스 예시 데이터 · 실제 운행 정보 아님') : delayed ? tr('버스 위치 갱신 지연') : '');   // 스위치 설명이 없어져 불러오기 실패도 지도 알림으로
    this.notice.textContent = [notice, approximate ? (notice ? tr('정류장 연결선') : tr('버스 · 정류장 연결선')) : ''].filter(Boolean).join(' · ');
    this.notice.hidden = !(chosen.size||this.journeyLegs.length||mock&&this.nearbyOn()) || !this.active() || !this.notice.textContent;
  }

  destroy() {
    if (this.disposed) return;
    this.stopLive(); this.stopArrivals(); clearTimeout(this.viewTimer);clearTimeout(this.roadTimer);clearTimeout(this.stopNoteTimer); this.staticController?.abort(); this.disposed = true;
    this.map.off('moveend', this.move); this.map.off('zoom', this.zoom); this.map.off('remove', this.remove);
    this.map.off('sourcedata',this.roadData);
    document.removeEventListener('visibilitychange', this.visibility); this.reduced.removeEventListener('change', this.motionChanged);
    document.removeEventListener('click',this.routeClick);
    this.nearby?.removeEventListener('click', this.inspect);
    this.renderer.dispose();this.notice.remove();this.fleet.clear();
  }
}
