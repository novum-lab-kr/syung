import * as maplibregl from './vendor/maplibre-gl.mjs';
import {tr,localizeDom,lang,withLang,publicWordsReady,stationName,lineName,liveText} from './i18n/index.mts';   // 화면 글 다국어(한국어 원문이 열쇠 · 사전은 index.html 첫 스크립트가 먼저 끼운 i18n/<언어>.js 전역)
import {key,normStatus,createRouter,NEW_NAMES} from './lib/routing.mts';
import {seoulSun,sunPosition as sunAt} from './lib/sun.mts';
import {learnPlaces} from './lib/place-name.mts';import './lib/place-book.mts';import {initJourney,forgetDraftHere} from './lib/journey-ui.mts';import {drawJourney,clearJourney} from './ui/journey_sheet.tsx';   // 길찾기 시트 몸통은 화면 조각(Preact)이 그린다
import {createCoasterTrack} from './modes/coaster/track.mts';   // 롤코 선로 층
import {createCoasterGeometry} from './modes/coaster/geometry.mts';   // 롤코 길 · 언덕 계산
import {createCoasterEnter} from './modes/coaster/enter.mts';   // 롤코 켤 때: 자료 미리 받기 · 첫 선로 뒤 기울이기
import {createCoasterMotion} from './modes/coaster/motion.mts';   // 롤코 주행 속도 · 탄 거리
import {createCoasterRide} from './modes/coaster/ride.mts';   // 롤코 1인칭 타기
import {createBottomSheet} from './ui/sheet.mts';import './ui/sheet_grab.mts';   // 아래 시트 · 따라가기 · 손잡이 공용 규칙(같은 단계에서 요청)
import {createPopups} from './ui/popups.mts';   // 열차 · 역 정보창
import './ui/station_sheet.tsx';import './bus/sheet_view.tsx';import './ui/journey_sheet.tsx';import './ui/train_sheet.tsx';import 'preact';import 'preact/jsx-runtime';import './components/route_card.tsx';import './components/step_list.tsx';import './components/turn_line.tsx';import './lib/walk_turns.mts';import './components/segmented.tsx';import './components/place_search.tsx';import './components/ticket_picks.tsx';import './components/time_field.tsx';import './lib/place-search.mts';import {BAD_FIX_M} from './lib/ride-along.mts';import {createPlaceHistory,PLACE_HISTORY_KEY} from './lib/place-history.mts';import './lib/where_motion.mts';import './lib/time-wheel.mts';import './components/journey_when.tsx';import './components/journey_summary.tsx';import './components/chip.tsx';import './components/icons.tsx';import './components/sheet_frame.tsx';import './components/drawer.tsx';import './components/login_button.tsx';import './components/station_sheet.tsx';import './components/train_sheet.tsx';import './components/live_notice.tsx';   // (역 도착 · 버스 · 길찾기 · 열차 시트 화면 조각 · Preact · 길찾기 시트 · 아래 시트 · 검색 · 서랍이 쓰는 기초 컴포넌트: 같은 단계에서 요청)
import './components/settings.tsx';import './user/bug_report.mts';   // (메뉴 · 설정 부품: 서랍 몸통과 같은 단계에서 요청)
import {settingsMenu as menu} from './ui/settings_menu.tsx';   // 설정 서랍의 몸통 칸(테마 · 도시 모드 · 성능) — 눌림 · 숨김은 이 창구로
import {createJourneyMap} from './ui/journey.mts';   // 여정 지도 표시
import {createCompass} from './ui/compass.mts';import {createHeadingUp} from './ui/heading_up.mts';import {COMPASS_POINTS,headingYaw,isFaint,steadyCompassPoint,turnDeg,type CompassPoint,type Heading} from './lib/heading.mts';   // 폰 방향(나침반)
import {createRideAlong} from './ui/ride_along.mts';import {forgetRideHere,loadRide,saveRide} from './lib/ride_resume.mts';import type {RideCardActionsLike} from './ui/ride_along.mts';import type {RideCardView} from './lib/ride-along.mts';import {rideAlertSink} from './ui/ride_alerts.mts';import {drawRideCard} from './components/ride_card.tsx';import {warmArrival} from './components/ride_arrival.tsx';import './components/layer_sheet.tsx';import './lib/ride-along.mts';import {LINE_COLORS} from './lib/line_colors.mts';import {createRideShareSend} from './ui/ride_share_send.mts';import './lib/ride-share-send.mts';import './components/ride_share.tsx';   // 타고 가기(「이 길로 출발」 뒤 카드 한 장 — 셈 · 글은 lib/ride-along, 같은 단계에서 요청 · layer_sheet 는 목록 열차 바꾸기 확인 팝업 · 노선 색표 line_colors — 위치 공유 받는 화면은 지도와 떼어 낸 share.html · share_page)
import {browserLocationConsent,markLocationPress} from './user/location_consent.mts';   // 위치를 처음 쓰기 전 동의(2026-12-01)
import {serverUrl,appMapMode,APP_SERVER_ORIGIN} from './lib/server_url.mts';import {installAppDiag} from './lib/app_diag.mts';   // 서버 주소 한 곳(앱 지도 모드면 운영 서비스 주소)
import {startAnalytics} from './lib/analytics.mts';   // GA4(운영 지도 주소의 웹에서만 · 앱 지도 #app 은 부르지 않는다)
import {createAppBridge,appNoticeLift,type NativeMeasure} from './ui/app_bridge.mts';import {createEmbedMove,fromIntroSite,inIntroSite} from './ui/embed_move.mts';import {createHeadingClock,delayText,gapText,platformName,refreshHz} from './lib/measure.mts';   // 앱 ↔ 지도 다리(앱 지도 모드에서만 켠다)
import {createTrainOverlay} from './map/overlay.mts';   // 열차 캔버스 · 역 이름표 캔버스 그리기 차례
import {StaticLayer} from './map/static_layer.mts';   // 열차 캔버스의 정적 층 캐시(멈춘 화면에서 나무 · 고가 · 랜드마크를 담아 두고 되살림)
import {useFirstVertex} from './map/first_vertex.mts';   // flat 값을 첫 꼭짓점에서(애플 기기 그래픽 메모리)
import {createSmoothTarget} from './map/smooth_target.mts';   // 휴대폰 롤코 1인칭 동안만 가장자리를 매끈하게(그림판에 그려 화면으로)
import {monumentBuildingFilter} from './city/monuments_data.mts';   // 문화유산 모델을 넣는 모드(city.heritage)에서 지도 건물 층의 기념물 자리 건물을 빼는 필터
import {registerTransitLayers,registerLocationLayers,dropCreditLater,registerExitLayers,addBasemap as addBasemapLayers,BASEMAP_LAYERS,placeNameKeys,poiKind} from './map/layers.mts';   // 정적 층 등록 · 바탕 지도
import {setBuildingKind,BUILDING_NAME_LAYER,BUILDING_SOURCE,type BuildingKind} from './map/buildings.mts';import {buildingHeightM,nearBox as nearBuildings,squeezeHeight} from './map/building_props.mts';   // 지도 건물 source 'bld'(수도권 국토부 · 그 밖 OpenFreeMap) · 건물 높이 규칙 — layers.mts · draw.mts 가 부르니 같은 단계에서 요청
import {capTileCache} from './map/tile_cache.mts';import {LABEL_GRAPHEMES_URL} from './map/label_graphemes.mts';import './map/real_roads.mts';import './map/tile_stamp.mts';import './map/tile_refilter.mts';import './city/road_width.mts';import './map/tile_jobs.mts';import './map/building_merge.mts';import {shopName} from './map/shops.mts';import './map/sidewalks.mts';import './map/tilejson.mts';   // (실폭도로 source 'roads' · 그 면으로 길 폭 재기 · 타일 셈 Worker 창구 · 건물 타일 합치기 · 공공 상가정보 가게 층 — layers · 도시 생활 · 버스 · tile_jobs 가 부른다: 같은 단계에서 요청)
import './lib/place-name.mts';import './lib/romanize.mts';import './lib/katakana.mts';import './lib/label-lines.mts';   // (외국어 화면 가게 이름 로마자 — layers 가 부른다: 같은 단계에서 요청)
import {ownGpsWatch,type GpsWatchControl} from './map/gps_watch.mts';   // 내 위치 단추의 GPS 옵션(켤 때마다 · 타고 가기 낮춤)
import {createMapTheme} from './map/theme.mts';   // 테마 · 지도 색 · 해 위치 아이콘
import {createUserPrefs,prebuildStart,saverStart} from './user/prefs.mts';   // 내 설정 창구(테마 · 지도 색 — 지금은 이 기기)
import {createModeRegistry} from './modes/index.mts';   // 모드 목록 · 설정 상속(기본 → 모드 → 내 설정)
import {createModeController,STARCRAFT,NATIONS,CITY_FAMILY,createModeGate} from './modes/transition.mts';   // 모드 전환: 지금 · 원하는 모드, 마지막 요청, 롤코 배속
import {zoomOutSettings} from './modes/zoom_out.mts';   // 축소하면 기본 지하철(city.zoomOutBasic): 멀리선 노선 · 역 · 열차 굵기를 기본 모드 것으로
import './modes/merge.mts';   // (모드 목록이 부르는 합치기: 같은 단계에서 요청)
import BASIC_MODE from './modes/basic/index.mts';   // 기본 모드: 모든 설정의 원본
import './modes/basic/palette.mts';   // (기본 모드의 지도 색 자료: 같은 단계에서 요청)
import './map/building_use.mts';   // (건물 용도 묶음 — 도시 엔진이 부른다: 같은 단계에서 요청)
import CITY_STYLE from './modes/basic/city.mts';   // city-life: the one style pack (colours, metres, zooms) the city reads — 기본 모드의 도시 팩 원본
import SIMCITY_MODE from './modes/simcity/index.mts';
import JOSEON_MODE from './modes/joseon/index.mts';
import './modes/joseon/style.mts';   // (조선 모드의 도시 팩 덧쓰기: 같은 단계에서 요청)
import COASTER_MODE from './modes/coaster/index.mts';
import STARCRAFT_MODES from './modes/starcraft/index.mts';
import SKETCH_MODE from './modes/sketch/index.mts';import {applyWatercolorGround} from './modes/sketch/ground.mts';import {strokeLook} from './modes/sketch/strokes.mts';import {applyWatercolorLabels} from './modes/sketch/labels.mts';import {applyPenMarks} from './modes/sketch/pen_marks.mts';import {setShaderLook} from './lib/shader_look.mts';import './modes/sketch/style.mts';import WATERCOLOR_MODE from './modes/watercolor/index.mts';import './modes/watercolor/style.mts';import COLORPEN_MODE from './modes/colorpen/index.mts';import './modes/colorpen/style.mts';import './lib/pen_lines.mts';import './lib/paper_grain.mts';import './city/watercolor_trees.mts';   // (스케치 도시 팩 · 손으로 그린 나무(city/life 가 부른다): 같은 단계에서 요청) 스케치: 심시티 도시를 펜 스케치로(종이 · 펜 선 · 손글씨 — 그림체 뼈대는 팩 watercolor)
import RETRO_MODE from './modes/retro/index.mts';   // 레트로: 심시티 도시를 도트로
import FLAT_MODE from './modes/flat/index.mts';   // 평면: 위에서 내려다보는 2D(기울기 없음 · 3D 건물 없음 · 열차 · 버스 점)
import './modes/retro/style.mts';import './modes/retro/village.mts';import './modes/retro/signs.mts';import './modes/retro/place_names.mts';   // (레트로 도시 팩 덧쓰기 · 게임 마을 팩 · 도트 이름표: 같은 단계에서 요청)
import NATION_MODES from './modes/nations/index.mts';   // 나라: 나라마다 모드 하나(그리스 …)
import './modes/nations/greece.mts';import './modes/nations/netherlands.mts';import './modes/nations/paris.mts';import './modes/nations/egypt.mts';   // (나라 도시 팩: 같은 단계에서 요청)
import './modes/starcraft/style.mts';   // (스타크래프트 종족 도시 팩: 같은 단계에서 요청)
import {UNIT_SHAPES} from './modes/starcraft/unit_shapes.mts';   // 스타크래프트 유닛 모양(Codex 시안)
import {unitBusLook} from './modes/starcraft/units.mts';   // 스타크래프트 버스 모양 등록 자료(유닛 → 버스 메시)   // 스타크래프트: 종족 셋(테란 · 저그 · 프로토스), 모드 하나씩
import {SunShadowLayer,hull} from './map/sun.mts';   // 해 그림자 층
import {createStationLabels} from './map/labels.mts';   // 역 이름표 자료
import {StationNameLayer,ExitPillars} from './map/platform.mts';   // 승강장 막대 · 출구 통로 · 출구 기둥
import {createTrainPlanner} from './trains/plan.mts';   // 열차 예측
import {createLiveFeed} from './trains/live_feed.mts';   // 실시간 열차 받기 · 기록
import {trainLayerClass,buildingDepthClass} from './trains/draw.mts';   // 열차 그리기 · 건물 깊이
import {createCrowdLayer,type CrowdNowView} from './map/crowd.mts';import {drawCrowdTip} from './components/crowd_line.tsx';   // 서울 실시간 혼잡도 층(약간 붐빔 · 붐빔만 칠함)과 글 한 줄 조각 — 같은 단계에서 요청
import {createEventLayer,eventModalView,eventTapInfo,wordsOf,eventRows,eventRowView,type DayEvent,type EventKind} from './map/events.mts';import {drawEventModal,clearEventModal} from './components/event_modal.tsx';import 'preact/hooks';import './lib/course.mts';import {drawEventList,type EventListState,type ListTab} from './components/event_list.tsx';import {createEventSheet} from './ui/event_sheet.mts';import {KindBar} from './components/kind_bar.tsx';import './components/shop_glyph.tsx';import type {ShopKind} from './map/shop_kinds.mts';import './map/shop_kinds.mts';import {h as viewNode,render as renderView} from 'preact';   // 문화행사 층(설정 「지도에 보기」 · 지도 위 단추 · 기본 꺼짐)과 행사 자세히 보기 모달 · 오늘 행사 목록 — 그것들이 부르는 셈 · 부품도 같은 단계에서 요청
import {createFunPlaceLayer,funPlaceRouteName,funPlaceTapInfo,funPlaceView,funPlaceRows,funPlaceRowView,FUN_PLACE_ZOOM,type FunPlace,type FunPlaceDetail,type SightGroup} from './map/fun_places.mts';import {drawFunPlaceModal,clearFunPlaceModal} from './components/fun_place_modal.tsx';   // 즐길 곳 층(상단 줄 · 설정 · 기본 꺼짐)과 자세히 보기 창
import {createBuildingShops} from './ui/building_shops.mts';import {drawBuildingShops,clearBuildingShops} from './ui/building_shops_sheet.tsx';import './map/shop_floors.mts';   // 건물 누르면 이름순 가게 시트 — 같은 단계에서 요청
import {createMapPress,createPinFollow} from './ui/map_press.mts';   // 지도 길게 누름 · 오른쪽 클릭 · 「지도에서 고르기」(고르기 · 주소 · 핀 따라가기)
import {createBusLayer,busStopClearM} from './bus/layer.mts';import {drawBusSheet,clearBusSheet} from './bus/sheet_view.tsx';   // bus: optional Seoul routes, stops and live vehicles
import './bus/regions.mts';import {registerBusLook,buildBusDotMesh} from './bus/mesh.mts';   // 버스 모양 등록(조선 가마 · 평면 점)
import {AvatarRenderer,createMyMotion,registerAvatar,avatarScale,AVATAR_MINZOOM} from './map/avatar.mts';   // 내 위치 캐릭터(줌 15 부터 점 대신)
import * as sproutAvatar from './map/avatars/sprout.mts';   // 내 위치 캐릭터 모양(모드 설정 me.look): 기본 새싹 볼빵 후디
import * as builderAvatar from './map/avatars/builder.mts';import * as seonbiAvatar from './map/avatars/seonbi.mts';import * as visitorAvatar from './map/avatars/visitor.mts';
import * as scvAvatar from './map/avatars/scv.mts';import * as droneAvatar from './map/avatars/drone.mts';import * as probeAvatar from './map/avatars/probe.mts';   // 스타크래프트 종족 일꾼(테란 SCV · 저그 드론 · 프로토스 프로브)   // 심시티 건설 반장 · 조선 선비 · 롤코 놀이공원 아이(작은 상자 목록이라 첫 화면에 같이)
import {buildPalanquinMesh,buildChorongPostMesh,buildChorongGlowMesh} from './modes/joseon/palanquin.mts';   // 조선 모드의 가마 · 청사초롱 정류장 메시
import {journeyCasingPaint,journeyRidePaint,journeyStopPaint} from './lib/journey_map_style.mts';   // bus: one journey presentation for route numbers and search results
import './modes/basic/park.mts';   // coaster: shared park palette and metre/pixel dimensions — 기본 모드의 공원 자료(같은 단계에서 요청)
import './modes/coaster/metrics.mts';   // (공원 치수 계산: 같은 단계에서 요청)
import {buildCoasterTrackMesh,packCoasterTrack,quadIndex,coasterTrackVertexShader,COASTER_TRACK_FS} from './modes/coaster/track_mesh.mts';   // 롤코 선로 메시 · 셰이더(선로 층에 넘김)
import {NightLayer} from './modes/coaster/night.mts';
import {RIDE_ZOOM,rideFov,RIDE_NEAR_M,COCKPIT_NEAR_M,nearMatrix,RIDE_FAR_M,seatRows,seatIndex,seatNumber,seatEye,rideCamera,seatPickerHTML,seatLabel} from './modes/coaster/first_person.mts';   // 롤코 1인칭: 자리 고르기 · 그 자리 눈의 카메라
import {addCityLayers,applyCityStyle,applyGroundTexture,cityPalette} from './city/style.mts';   // city-life: the miniature city's ground (zone floors, roads, lane marks)
import {CityLife} from './city/life.mts';import './city/zoom_gate.mts';   // (건물이 보이는 줌 — 도시 생활이 부른다: 같은 단계에서 요청)
import {platformStroke} from './lib/platform_stroke.mts';
import {drawStationSigns,signBounds,dodgeSign,signRows,signTextSize,perspectiveRatio,placeholderText,sortLines,signCollisionLayout,signAnchor} from './lib/station_signs.mts';   // 역 이름표: 열차 · 고가 위에 떠 있는 팻말
import {catchup,catchupAt} from './lib/train_catchup.mts';   // 앞선 예측을 따라잡을 때 더하는 속도에 상한
import {offsetCoords,trackStart,extendStart,closestPlatformPoint} from './lib/platform_route.mts';
import {CityViaduct} from './city/viaduct.mts';
import {stops as snapStops} from './city/viaduct_snap.mjs';   // 기본·심시티: 도로 위로 옮긴 지하 역 점(곧은 승강장이면 방향도)   // city-life: 심시티 — the viaduct every line rides in that mode (deck, piers, roofed platforms; the trains are lifted onto it below)
// 타입만(빌드 결과에 없다 — 요청 차례 그대로)
import type {Map as MapLibre,CustomLayerInterface,GeoJSONSource,Point} from 'maplibre-gl';
import type {LinePaths,FeedTrain} from './lib/routing.mts';
import type {Settings,ModeDefinition} from './modes/merge.mts';
import type {MapStation,TrainPlan,LiveTrain,Merc} from './trains/types.mts';
import type {MapCamera,SafeInsets} from './ui/app_bridge.mts';
import type {TicketDesk} from './lib/journey-ui.mts';import type {AccountDesk} from './user/account.mts';
import type {RideLog} from './user/dev_ride_log.mts';   // 타입만(파일은 지도를 다 그린 뒤 받는다 — 아래 회원 받기와 같은 때)
import type {TrainLive} from './trains/draw.mts';
import type {TrainOverlayDeps} from './map/overlay.mts';
import type {StationRect} from './map/platform.mts';
import type {BusLook} from './bus/mesh.mts';import type {BusSheetView} from './bus/layer.mts';
import type {EdgeGeom,EdgeCache,PathPt} from './modes/coaster/types.mts';
import type {RailFrame} from './modes/coaster/ride_track.mts';

type LngLat=[number,number];
// 지금 모드 설정(modes/basic/index.mts 가 원본): 설정을 받는 모듈들이 읽는 칸 + 본체가 읽는 칸
// 도시 팩(modes/basic/city.mts 가 원본 · 모드가 덧쓴 것): 받는 엔진들이 읽는 칸 + 본체가 읽는 칸(밤 빛 · 그림자 · 한옥 높이)
type CityPack=import('./city/mesh.mts').MeshPack&import('./city/viaduct.mts').ViaductPack&import('./city/life.mts').LifePack&{
  night?:NightPack|null;modes?:Record<string,ShadowLook|undefined>;lighting?:{shadow?:{maxLengthM?:number;color?:string}};hanok:{tall:{towerMinH:number}};train?:{turtleShip?:unknown}};
interface ShadowLook{shadowOpacity?:Partial<Record<'dark'|'light',number>>}
interface RuntimeOwnSettings{
  track:{kind:string;platform:string};
  trains:{predictStops:number;timeWarp:boolean;body?:string};
  city:{enabled:boolean;heritage:boolean;tone:string;pack:CityPack;lowRise:{maxHeightM:number;zoom:readonly [number,number]}|null};
  park:{enabled:boolean};
  map:{exitLook:string;buildings:BuildingKind;fov?:number|null;view:string;buildings3d:boolean;shops:boolean;paletteKind:string;pixel:{enabled:boolean;size:number;palette:string;outline:boolean};park:Record<'dark'|'light',{lightK:number;light:string}>};
  sun:{light:string;lowHouseM?:number|null};
}
// 도시 팩 night(밤 빛): 불빛 · 바닥 빛 · 번짐
interface NightPack{lights?:unknown;ground?:unknown;bloom?:{phone?:boolean;strength?:number;threshold?:number;knee?:number;levels?:number;tint?:string}|null}
type ModeSettings=Settings&RuntimeOwnSettings&TrainLive['settings']&TrainOverlayDeps['live']['settings']&Parameters<typeof createMapTheme>[0]['live']['settings']
  &Parameters<typeof createPopups>[0]['live']['settings']&Parameters<typeof createJourneyMap>[0]['live']['settings'];
type ModeRegistry=Omit<ReturnType<typeof createModeRegistry>,'settings'>&{settings(name?:string,user?:unknown):ModeSettings};
type ModeCtl=Omit<ReturnType<typeof createModeController>,'settings'>&{settings(user?:unknown):ModeSettings};
// 길 찾기 도우미(lib/routing): 본체의 역 자료는 좌표가 있는 MapStation
type Router=Omit<ReturnType<typeof createRouter>,'byId'|'stationByLine'|'route'>&{byId:Map<number,MapStation>;stationByLine:Map<string,MapStation>;route:(t:FeedTrain,s:MapStation)=>{previous:MapStation|undefined;ahead:MapStation[]}};
// 출구(exits.json · pipeline/build_entrances.py): 역 번호 → [경도, 위도, 출구 번호, 휠체어]
type Exit=[number,number,string,number?];
// 지도 캔버스의 GL 효과 층(빛 번짐 · 도트 색표): 효과는 처음 그릴 때 만든다
// #fps 점검: 지도 한 프레임 그리기(MapLibre 안쪽 함수)를 감싸 잰다
type FpsMap=Omit<MapLibre,'_render'>&{_render:(...a:unknown[])=>unknown};
interface FxLayer<Fx>extends CustomLayerInterface{fx:Fx|null;gl?:WebGLRenderingContext|WebGL2RenderingContext}
// 열차 간격 맞추기(spaceTrains): 계획 · 자세 · 반 길이 · 1 m, 선로 위 자리와 방향
interface Spaced{p:RuntimePlan;pose:Pose;half:number;m:number;x:number;y:number;f:[number,number]}
// 역 사이 선로 도형(withCum) — 땅 위 화면 경로(basicDrawGeom)는 그 경로(track)를 붙여 둔다
type Geom=EdgeGeom&{track?:BasicTrack};
interface BasicTrack{zoom:number;train:LngLat[];coords:LngLat[];shifted:boolean}
// 선로 위 점(trackPoint): 자리 · 진행 방향 f · 오른쪽 r · 옆 칸 off(px) · 높이 h · 기울기 roll
interface TrackPt{x:number;y:number;f:[number,number];r:[number,number];off:number;h:number;roll?:number}
// 롤코 칸 · 레일 틀이 읽는 선로 위 점(trackPoint 결과 — 받는 쪽마다 r 을 배열로 적는다)
interface FramePt{x:number;y:number;h:number;off:number;r:readonly number[];roll?:number}
// 받는 모듈의 deps(넘기는 자리에서 그 모양으로 — 같은 자료를 모듈마다 쓰는 칸만 적었다)
type TransitDeps=Parameters<typeof registerTransitLayers>[0];
type ThemeDeps=Parameters<typeof createMapTheme>[0];
type BusDeps=NonNullable<Parameters<typeof createBusLayer>[0]>;
type JourneyLeg=import('./ui/journey.mts').JourneyLeg;type JourneyPlan=import('./ui/journey.mts').JourneyPlan;
type Theme=Parameters<ThemeDeps['cityPalette']>[0];
type CityStyleMap=import('./city/style.mts').CityStyleMap;
// 열차 예측(trains/plan) 계획에 본체가 붙이는 칸: 1 m(메르카토르) · 새 자료로 옮겨 그리는 출발점
type RuntimePlan=Omit<TrainPlan,'hold'|'creep'|'glide'>&{hold?:number|null;creep?:TrainPlan['creep']|null;glide?:TrainPlan['glide']|null;m?:number;blend?:{at:number;x:number;y:number}|null};
interface Pose{dist:number;moving:boolean;stand?:{t:number;dur:number;st:MapStation}|null}
// 승강장 자리(buildStationFeatures): 선 · 노선 칸 · 폭(m) · 승강장 몫 — 리본은 가운데 · 반 길이 · 출구 쪽 통로 끝도
interface Rect{coords:LngLat[];offset:number;widthM:number;plat:number;center?:LngLat;half?:number;reach?:LngLat|null;ends?:[Merc,Merc];ribbon?:{M:Merc[];cum:number[]}}
// track_shapes.json(pipeline/build_track_shapes.py) — 옛 판은 edges 없이 이 묶음 자체가 edges
interface TrackShapes{edges?:Record<string,LngLat[]>;stops?:Record<string,LngLat>;stopDirs?:Record<string,LngLat>;stopHalf?:Record<string,number>;platformHalf?:Record<string,number>;stopWidth?:Record<string,number>;stopReach?:Record<string,LngLat>}
// 점검 창구(window.__subwayWebGL — 점검 스크립트가 쓴다) · 해 시각 미리 보기(__sunTime)
declare global{interface Window{__sunTime?:Date;__subwayWebGL:Record<string,unknown>}}
// 가짜 GPS(web/dev/fake_gps.mts — 타고 가기 시험): 주소에 ?fakegps=1 이 있을 때만 받아 붙인다(없으면 파일도 안 받는다 · 2026-11-26 사용자). 앱 지도(#app)도 받는다 — 앱 개발자 모드가 ?fakegps=1 로 연다(2026-12-01 계획서 0-n).
// 지도가 위치를 묻기 전에(내 위치 단추 · 첫 위치) navigator.geolocation 을 바꿔 끼워야 해서 기다린다.
// 지도를 만들기 전 맨 앞에서 기다린다 — 지도를 만든 뒤에 기다리면 그사이 지도 load 가 지나가 뒤에 건 map.once('load') 가 안 불린다(지도가 빈 채로 — 2026-11-26 잼)
localizeDom(document);   // 정적 HTML(index.html)의 글 · aria-label 을 고른 언어로(한국어면 그대로)
const fakeGpsPage=new URLSearchParams(location.search).get('fakegps')==='1';
const fakeGps=fakeGpsPage?await import('./dev/fake_gps.mts').then(mod=>mod.installFakeGps()).catch(()=>null):null;
// 타고 가기 기록의 가짜 표시(fakeGps:true)는 패널이 켜져 가짜 위치를 보내는 동안만 — 페이지가 ?fakegps=1 이어도 패널이 꺼져 있으면 진짜 위치다(2026-12-08 #294 조사)
const fakeGpsSending=()=>fakeGps?.faking()??false;

// 모드 설정: 기본이 원본, 모드는 다른 것만. 시작할 때 한 번 검사 · 합치고 얼려 둔다(잘못된 정의는 여기서 멈춘다)
const modes=createModeRegistry([BASIC_MODE,SIMCITY_MODE,JOSEON_MODE,COASTER_MODE,...STARCRAFT_MODES,RETRO_MODE,SKETCH_MODE,WATERCOLOR_MODE,COLORPEN_MODE,...NATION_MODES,FLAT_MODE] as ModeDefinition[]) as ModeRegistry;
registerAvatar('sprout',sproutAvatar);registerAvatar('builder',builderAvatar);registerAvatar('seonbi',seonbiAvatar);registerAvatar('visitor',visitorAvatar);registerAvatar('scv',scvAvatar);registerAvatar('drone',droneAvatar);registerAvatar('probe',probeAvatar);   // 내 위치 캐릭터 모양(이름 = 모드 설정 me.look)
for(const k of ['siegeTank','ultralisk','reaver'])registerBusLook(k,unitBusLook(k) as BusLook);   // 스타크래프트 버스: 시즈 탱크 · 울트라리스크 · 리버
registerBusLook('palanquin',{build:buildPalanquinMesh,carriers:true,headlights:false,stop:buildChorongPostMesh,stopGlow:buildChorongGlowMesh,stopGrowFrom:18});   // 조선 모드의 버스 모양: 가마꾼은 움직이는 동안 걷고, 밤에 전조등 대신 초롱(메시 안) · 정류장은 청사초롱 장대(밤에 불)
registerBusLook('dot',{build:buildBusDotMesh,effects:false});   // 평면 모드의 버스: 버스 종류 색 점 + 가는 쪽 화살표(바닥 그림자 · 파장 없이)
const JOSEON_STYLE=modes.settings('joseon').city.pack;   // 조선 모드: the same city in packed earth and 기와집 (cityPack()) — 기본 팩 + 조선 덧쓰기, 한 번 합쳐 얼린 것
const json=(id:string):unknown=>JSON.parse(document.getElementById(id)!.textContent!);
const stations=(json('stationData') as MapStation[]).map(s=>NEW_NAMES[s.name]?{...s,name:NEW_NAMES[s.name]!}:s),counts=json('lineCounts'),paths=json('linePaths') as LinePaths;
const colors:Record<string,string>=LINE_COLORS;   // 노선 색표(lib/line_colors — 위치 공유 받는 화면 share_page 와 같이 쓴다)
const HOME={center:[126.98,37.53] as LngLat,zoom:10},LINE_GAP=5;
const edgeKey=(a:number,b:number)=>a<b?`${a}:${b}`:`${b}:${a}`;
const router=createRouter({stations,paths}) as unknown as Router,{byId,stationByLine,route,learnDirections}=router;
const sunPosition=(date=window.__sunTime||new Date())=>sunAt(date);   // __sunTime: preview another time of day
const merc=(s:MapStation&{m?:Merc})=>(s.m??=maplibregl.MercatorCoordinate.fromLngLat([s.lon,s.lat]));

// Shared track: every line on an edge gets a stable slot. Geometry is always emitted
// lower id → higher id so line-offset (which is relative to drawing direction) puts
// each line on the same side no matter which way its GTFS path runs.
const edgeLines=new Map<string,Set<string>>();
Object.entries(paths).forEach(([line,chunks])=>chunks.forEach(ids=>ids.slice(1).forEach((b,i)=>{const k=edgeKey(ids[i]!,b);if(!edgeLines.has(k))edgeLines.set(k,new Set());edgeLines.get(k)!.add(line)})));
// 열차마다 프레임에 몇 번씩 묻는데 답은 안 바뀐다(paths 고정): 노선 → 두 역 번호를 합친 숫자로 기억한다(칸 수 = 노선의 구간 수 안팎)
const edgeOffsets=new Map<string,Map<number,number>>();
function edgeOffset(line:string,a:number,b:number):number{
  const pair=Math.min(a,b)*1e6+Math.max(a,b);let known=edgeOffsets.get(line);if(!known)edgeOffsets.set(line,known=new Map());
  let offset=known.get(pair);if(offset!==undefined)return offset;
  const shared=[...(edgeLines.get(edgeKey(a,b))||[line])].sort((x,y)=>x.localeCompare(y,'ko'));offset=(shared.indexOf(line)-(shared.length-1)/2)*LINE_GAP;known.set(pair,offset);return offset;
}
// Real track geometry (OSM, built by build_track_shapes.py), keyed line:lo:hi and drawn lo→hi.
// Edges without a shape fall back to a straight station-to-station segment.
// Stops are each station projected onto that line's track, so a transfer station has one on-track point per line.
let shapes:Record<string,LngLat[]>={},stops:Record<string,LngLat>={},stopDirs:Record<string,LngLat>={},stopHalf:Record<string,number>={},platformHalf:Record<string,number>={},stopWidth:Record<string,number>={},stopReach:Record<string,LngLat>={};   // stopDirs: platform direction (east, north) per line:stop, along its street   // stopReach: 출구가 한쪽 끝 밖에 몰린 역의 통로 끝 [lon, lat]
// 기본·심시티는 도로 맞춤 경로 끝과 같은 옮긴 역 점을, 롤코는 원래 역 점(stops)을 써요. 원본 stops는 바꾸지 않아요.
const stopPos=(line:string,s:MapStation):LngLat=>{const k=`${line}:${s.id}`,m=(snapStops as Record<string,number[]|undefined>)[k];return m?[m[0]!,m[1]!]:stops[k]||[s.lon,s.lat]};   // 롤코도 같은 역 점: 롤코가 심시티 고가(cityGeom) 위를 달리게 된 뒤(4899978)에도 원본 역 점을 써서 승강장이 어긋났다(2026-10-10 화랑대)
// 열차마다 프레임에 몇 번씩 묻는다: 글자 열쇠를 만들지 않게 노선 → 역 번호 두 단으로 기억한다(칸 수 = 노선의 역 수)
const stopMerc=new Map<string,Map<number,Merc>>(),mercStop=(line:string,s:MapStation)=>{let known=stopMerc.get(line);if(!known)stopMerc.set(line,known=new Map());let m=known.get(s.id);if(!m){m=maplibregl.MercatorCoordinate.fromLngLat(stopPos(line,s));known.set(s.id,m)}return m};
// OSM track polylines are simplified to a few metres, which reads as kinks when zoomed in;
// round them with Chaikin corner-cutting (endpoints stay put so edges still meet at the stop).
function chaikin(pts:LngLat[],rounds=3){
  for(let r=0;r<rounds&&pts.length>2;r++){
    const out:LngLat[]=[pts[0]!];
    for(let i=0;i<pts.length-1;i++){const a=pts[i]!,b=pts[i+1]!;
      if(i>0)out.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25]);
      if(i<pts.length-2)out.push([a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]);}
    out.push(pts[pts.length-1]!);pts=out;
  }
  return pts;
}
const smoothCache=new Map<string,LngLat[]>();
const edgeCoords=(line:string,lo:number,hi:number):LngLat[]=>{const k=`${line}:${lo}:${hi}`;if(!shapes[k])return [stopPos(line,byId.get(lo)!),stopPos(line,byId.get(hi)!)];let c=smoothCache.get(k);if(!c){c=chaikin(shapes[k]);smoothCache.set(k,c)}return c};
// Where a station's label sits: its point on the selected line, else the middle of its per-line points.
function labelPos(s:MapStation){if(selected!=='all'&&s.lines.some(x=>x.name===selected))return stopPos(selected,s);const p=s.lines.map(x=>stopPos(x.name,s));return [p.reduce((a,c)=>a+c[0],0)/p.length,p.reduce((a,c)=>a+c[1],0)/p.length]}
const basicRouteCache=new Map<string,BasicTrack>();
const terminalStops=new Set<string>(),stopLinks=new Map<string,Set<number>>();{   // stopLinks: line:역 → 그 노선의 이웃 역들
  for(const [line,chunks] of Object.entries(paths))for(const ids of chunks)for(let i=1;i<ids.length;i++)for(const [a,b] of [[ids[i-1]!,ids[i]!],[ids[i]!,ids[i-1]!]] as [number,number][]){const k=`${line}:${a}`;if(!stopLinks.has(k))stopLinks.set(k,new Set());stopLinks.get(k)!.add(b)}
  for(const [key,set] of stopLinks)if(set.size===1)terminalStops.add(key);
}
// 공유 선로 칸이 역 앞뒤로 바뀌는 역(청량리 1호선: 제기동 쪽은 혼자, 회기 쪽은 경의중앙·경춘과 셋)은 승강장 안을 한 칸에 두고
// 승강장 밖 SLOT_EASE_M 동안 구간의 칸으로 옮겨 가요. 역의 칸은 함께 쓰는 노선이 가장 많은 이웃 구간의 칸(lo→hi 방향 기준).
const SLOT_EASE_M=80;
function stopSlot(line:string,id:number,lo:number,hi:number){
  let best:{size:number;o:number}|null=null;
  for(const n of stopLinks.get(`${line}:${id}`)||[]){
    const a=Math.min(id,n),b=Math.max(id,n),size=edgeLines.get(edgeKey(a,b))?.size||1,o=a===lo&&b===hi?edgeOffset(line,a,b):edgeOffset(line,a,b)*((id===hi)===(id===a)?1:-1);
    if(!best||size>best.size||size===best.size&&Math.abs(o)<Math.abs(best.o))best={size,o};
  }
  return best?best.o:edgeOffset(line,lo,hi);
}
// 구간의 열쇠와 칸(가운데 · 양 끝 역): 노선도로만 정해져 안 바뀐다 — 열차마다 프레임에 몇 번씩 물어 기억해 둔다
interface TrackSlots { key:string; mid:number; sLo:number; sHi:number; shifted:boolean }
const trackSlots=new Map<string,Map<number,TrackSlots>>();
function slotsOf(line:string,lo:number,hi:number):TrackSlots{
  const pair=lo*1e6+hi;let known=trackSlots.get(line);if(!known)trackSlots.set(line,known=new Map());
  let slots=known.get(pair);if(slots)return slots;
  const mid=edgeOffset(line,lo,hi),sLo=stopSlot(line,lo,lo,hi),sHi=stopSlot(line,hi,lo,hi);
  slots={key:`${line}:${lo}:${hi}`,mid,sLo,sHi,shifted:Boolean(mid||sLo||sHi)};known.set(pair,slots);return slots;
}
function basicTrack(line:string,lo:number,hi:number):BasicTrack{
  const {key,mid,sLo,sHi,shifted}=slotsOf(line,lo,hi),zoom=shifted?map.getZoom():0;
  let cached=basicRouteCache.get(key);if(cached?.zoom===zoom)return cached;
  const hLo=(platformHalf[`${line}:${lo}`]||PLATFORM_HALF)+5,hHi=(platformHalf[`${line}:${hi}`]||PLATFORM_HALF)+5,ease=(t:number)=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)};
  const slot=(d:number,total:number)=>{const a=1-ease((d-hLo)/SLOT_EASE_M),b=1-ease((total-d-hHi)/SLOT_EASE_M);return (sLo*a+sHi*b+mid*Math.max(0,1-a-b))/Math.max(1,a+b)};
  const train=offsetCoords(cityCoords(line,lo,hi),sLo===mid&&sHi===mid?mid:slot,map.getZoom()) as LngLat[],coords=[...train];
  const terminal=(id:number)=>terminalStops.has(`${line}:${id}`);
  if(terminal(lo))coords.unshift(extendStart(train,platformHalf[`${line}:${lo}`]||PLATFORM_HALF) as LngLat);
  if(terminal(hi))coords.push(extendStart([...train].reverse(),platformHalf[`${line}:${hi}`]||PLATFORM_HALF) as LngLat);
  cached={zoom,train,coords,shifted};basicRouteCache.set(key,cached);return cached;
}
function buildLineFeatures(){
  const features:GeoJSON.Feature<GeoJSON.LineString>[]=[],drawn=new Set<string>(),kind=modeCtl.settings().track.kind;
  Object.entries(paths).forEach(([line,chunks])=>chunks.forEach(ids=>ids.slice(1).forEach((b,i)=>{
    const lo=Math.min(ids[i]!,b),hi=Math.max(ids[i]!,b),id=`${line}:${lo}:${hi}`;
    if(drawn.has(id)||!byId.has(lo)||!byId.has(hi))return;drawn.add(id);
    const coords=kind==='coaster'?coasterPath(line,lo,hi).pts.map(q=>new maplibregl.MercatorCoordinate(q.x,q.y).toLngLat().toArray()):kind==='viaduct'?cityCoords(line,lo,hi):basicTrack(line,lo,hi).coords;   // 롤코는 고유 경로, 기본·심시티는 도로 맞춤 경로를 우선해요.
    features.push({type:'Feature',properties:{line,color:colors[line],offset:kind==='ground'?0:edgeOffset(line,lo,hi)},geometry:{type:'LineString',coordinates:coords}});
  })));
  return features;
}
const edgeGeom:EdgeCache=new Map();
// 역 사이 열차 경로는 도로 맞춤 경로를 우선하고, 롤코는 coasterPath를 유지해요.
function geom(line:string,a:number,b:number):Geom{return modeCtl.settings().track.kind==='coaster'?coasterPath(line,a,b):cityGeom(line,a,b)}
// 기본·심시티에서 스냅이 있으면 노선·열차·승강장·여정이 같은 도로 맞춤 경로를 따라가요.
// 스냅이 없으면 기존 선로 경로를 써요(롤코도 같은 경로 — 고가 위를 달려요).
const cityCoords=(line:string,lo:number,hi:number):LngLat[]=>cityViaduct.snapped(line,lo,hi)||edgeCoords(line,lo,hi);
function cityGeom(line:string,a:number,b:number):Geom{
  const pair=Math.min(a,b)*STATION_IDS+Math.max(a,b);let known=cityGeoms.get(line);if(!known)cityGeoms.set(line,known=new Map());
  let g=known.get(pair);if(g)return g;
  if(known.size>=CITY_GEOMS_MAX)known.clear();
  g=snappedGeom(line,a,b);known.set(pair,g);return g;
}
// cityGeom 의 빠른 길: 고가가 프레임마다 구간 수백 개를 묻는데 그때마다 글자 열쇠를 만들지 않게, 노선 → 두 역 번호를 합친 숫자로 찾는다.
// 도형의 주인은 edgeGeom 이라 edgeGeom 을 비우는 곳에서 같이 비운다. 역 번호는 STATION_IDS 보다 작은 정수라 서로 다른 구간이 같은 숫자가 되지 않고, 32768² = 2^30 이라 열쇠가 늘 작은 정수(Smi)다 — 넘으면 찾을 때마다 소수로 다뤄 느리다(tests/train_canvas_memo)
const STATION_IDS=32768,CITY_GEOMS_MAX=1000,cityGeoms=new Map<string,Map<number,Geom>>();   // CITY_GEOMS_MAX: 노선마다 기억하는 구간 수(노선의 구간은 많아야 백여 개)
function snappedGeom(line:string,a:number,b:number):Geom{const lo=Math.min(a,b),hi=Math.max(a,b),sn=cityViaduct.snapped(line,lo,hi);if(!sn)return realGeom(line,a,b);const id=`s:${line}:${lo}:${hi}`;let g=edgeGeom.get(id) as Geom|undefined;if(g)return g;g=withCum(sn.map(c=>maplibregl.MercatorCoordinate.fromLngLat(c)));edgeGeom.set(id,g);return g}
function basicDrawGeom(line:string,a:number,b:number):Geom{
  const lo=Math.min(a,b),hi=Math.max(a,b),track=basicTrack(line,lo,hi);if(!track.shifted)return cityGeom(line,a,b);
  const key=`b:${line}:${lo}:${hi}`;
  let g=edgeGeom.get(key) as Geom|undefined;if(g?.track===track)return g;
  g=withCum(track.train.map(c=>maplibregl.MercatorCoordinate.fromLngLat(c)));g.track=track;edgeGeom.set(key,g);return g;
}
const withCum=(pts:PathPt[]):Geom=>{const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]!+Math.hypot(pts[i]!.x-pts[i-1]!.x,pts[i]!.y-pts[i-1]!.y));return {pts,cum,total:cum[cum.length-1]!}};
function realGeom(line:string,a:number,b:number):Geom{
  const lo=Math.min(a,b),hi=Math.max(a,b),id=`${line}:${lo}:${hi}`;
  let g=edgeGeom.get(id) as Geom|undefined;if(g)return g;
  g=withCum(edgeCoords(line,lo,hi).map(c=>maplibregl.MercatorCoordinate.fromLngLat(c)));edgeGeom.set(id,g);return g;
}
// Point and heading at fraction k of the way from station `from` to station `to` along the track.
function along(line:string,from:MapStation,to:MapStation,k:number):{x:number;y:number;f:[number,number]}{
  if(from===to){const m=mercStop(line,from);return {x:m.x,y:m.y,f:[0,-1]}}
  const g=modeCtl.settings().track.kind==='ground'?basicDrawGeom(line,from.id,to.id):geom(line,from.id,to.id),rev=from.id>to.id,d=(rev?1-k:k)*g.total;
  let i=1;while(i<g.pts.length-1&&g.cum[i]!<d)i++;
  const A=g.pts[i-1]!,B=g.pts[i]!,seg=(g.cum[i]!-g.cum[i-1]!)||1,u=Math.max(0,Math.min(1,(d-g.cum[i-1]!)/seg));
  const len=Math.hypot(B.x-A.x,B.y-A.y)||1,sign=rev?-1:1;
  return {x:A.x+(B.x-A.x)*u,y:A.y+(B.y-A.y)*u,f:[sign*(B.x-A.x)/len,sign*(B.y-A.y)/len]};
}
// Stations are drawn as platform-length pills laid along the track (≈180 m), like Kakao Map:
// a dot when zoomed out, a platform when zoomed in, so a stopped train visibly sits "in" it.
const PLATFORM_HALF=90;
let rectsV=0;   // 승강장(stationRects)을 다시 지을 때마다 하나씩 — x-ray 승강장 조각 기억이 본다
function metresBetween(a:readonly number[],b:readonly number[]){return Math.hypot((b[0]!-a[0]!)*Math.cos(a[1]!*Math.PI/180),b[1]!-a[1]!)*111320}
// First `dist` metres of the track from station s toward neighbour n, starting at s.
function trackFrom(line:string,s:MapStation,n:MapStation,dist:number){
  const c=cityCoords(line,Math.min(s.id,n.id),Math.max(s.id,n.id)),pts=s.id<n.id?c:[...c].reverse(),out:LngLat[]=[pts[0]!];   // 승강장도 선택한 노선 경로를 따라가요.
  let left=dist;
  for(let i=1;i<pts.length&&left>0;i++){const d=metresBetween(pts[i-1]!,pts[i]!);if(d>=left){const u=left/d;out.push([pts[i-1]![0]+(pts[i]![0]-pts[i-1]![0])*u,pts[i-1]![1]+(pts[i]![1]-pts[i-1]![1])*u]);left=0}else{out.push(pts[i]!);left-=d}}
  return out;
}
function neighbours(line:string,s:MapStation):{prev?:MapStation|undefined;next?:MapStation|undefined}{for(const ids of paths[line]||[]){const i=ids.indexOf(s.id);if(i>=0)return {prev:byId.get(ids[i-1]!),next:byId.get(ids[i+1]!)}}return {}}
function platformNeighbours(line:string,s:MapStation){
  const result=neighbours(line,s);
  // 지선이 여러 chunk에 나뉜 역도 실제 인접 역을 찾아요.
  for(const ids of paths[line]||[]){const i=ids.indexOf(s.id);if(i<0)continue;const p=byId.get(ids[i-1]!),n=byId.get(ids[i+1]!);if(!result.prev&&p&&p!==result.next)result.prev=p;if(!result.next&&n&&n!==result.prev)result.next=n}
  return result;
}
// 그 역을 지나는 선로 한 줄: 앞 역 쪽 reach m + 뒤 역 쪽 reach m (여정의 역 안 걷기가 따라간다)
function stationTrack(line:string,s:MapStation,reach:number):LngLat[]{
  const {prev,next}=platformNeighbours(line,s),here=stopPos(line,s);
  const back=prev?trackFrom(line,s,prev,reach).reverse():[here],ahead=next?trackFrom(line,s,next,reach):[here];
  return [...back,...ahead.slice(1)];
}
const STATION_WIDTH_STOPS:[number,number][]=[[8,6],[12,11],[14,16],[16,24],[18,28]];   // [zoom, outline width px]
const stationWidthPx=(z:number)=>{const S=STATION_WIDTH_STOPS;if(z<=S[0]![0])return S[0]![1];for(let i=1;i<S.length;i++)if(z<=S[i]![0]){const [z0,w0]=S[i-1]!,[z1,w1]=S[i]!;return w0+(w1-w0)*(z-z0)/(z1-z0)}return S[S.length-1]![1]};
const stationRects=new Map<string,Rect>(),PLATFORM_SCALE=.3;   // platform bars: a third of the old outline width (names sit beside them now)
const platformPx=(r:StationRect&{widthM?:number},base:number)=>{if(!r.widthM)return base;const lat=r.coords[0]![1]*Math.PI/180,mpp=40075016.686*Math.cos(lat)/(512*2**map.getZoom());return Math.max(base,Math.min(base*2,r.widthM/mpp))};
function buildStationFeatures(){
  rectsV++;const {platform,kind}=modeCtl.settings().track,ribbon=platform==='ribbon',ground=kind==='ground';   // ribbon: 노선을 따라 휘는 띠(모든 모드), straight: 곧은 상자
  return stations.flatMap(s=>s.lines.map((x):GeoJSON.Feature<GeoJSON.LineString>=>{
    const line=x.name,{prev,next}=neighbours(line,s);
    const back=prev?trackFrom(line,s,prev,PLATFORM_HALF).reverse():[stopPos(line,s)],ahead=next?trackFrom(line,s,next,PLATFORM_HALF):[stopPos(line,s)];
    if(ribbon){
      const {prev,next}=platformNeighbours(line,s);
      const half=platformHalf[`${line}:${s.id}`]||PLATFORM_HALF;
      // 땅 위(기본): 공유 선로 칸을 넣은 열차 경로. 고가 · 롤코: 상판 중심선(cityCoords) — 칸은 상판처럼 px offset 으로 벌린다
      const from=(n:MapStation)=>{const lo=Math.min(s.id,n.id),hi=Math.max(s.id,n.id),t=ground?basicTrack(line,lo,hi).train:cityCoords(line,lo,hi);return s.id<n.id?t:[...t].reverse()};
      const incoming=prev?from(prev):null,outgoing=next?from(next):null;
      const bk=incoming?(trackStart(incoming,half) as LngLat[]).reverse():outgoing?[extendStart(outgoing,half) as LngLat,outgoing[0]!]:[stopPos(line,s)];
      const ah=outgoing?trackStart(outgoing,half) as LngLat[]:incoming?[incoming[0]!,extendStart(incoming,half) as LngLat]:[stopPos(line,s)];
      const coords=[...bk,...(metresBetween(bk.at(-1)!,ah[0]!)<.01?ah.slice(1):ah)],center=(outgoing||incoming)?.[0]||stopPos(line,s);
      const ref:[MapStation,MapStation]|null=next?[s,next]:prev?[prev,s]:null,offset=ground||!ref?0:edgeOffset(line,ref[0].id,ref[1].id)*(ref[0].id<ref[1].id?1:-1);   // 곧은 상자와 같은 칸(prev→next 오른쪽)
      stationRects.set(`${line}:${s.id}`,(ground?freshRect:keepRect)(`${line}:${s.id}`,{coords,center,offset,widthM:stopWidth[`${line}:${s.id}`]||0,plat:1,half,reach:stopReach[`${line}:${s.id}`]||null}));   // reach: 그쪽 끝에서 출구까지 늘린 통로 끝
      return {type:'Feature',properties:{id:s.id,name:s.name,line,lines:s.lines.map(y=>y.name).join('|'),color:colors[line],transfer:s.lines.length>1?1:0,offset},geometry:{type:'LineString',coordinates:coords}};
    }
    // A straight platform laid on the straight line that best fits the track through the station
    // (least squares), so the track runs through its middle. Where the track bends inside the
    // platform length, the rectangle is shortened (down to 60 m) until the track stays within
    // 6 m of its centre line — a clean rectangle on the straight part instead of a bent copy.
    const c=stopPos(line,s),kx=Math.cos(c[1]*Math.PI/180),M=111320;
    const fit=(half:number)=>{
      const bk=prev?trackFrom(line,s,prev,half).reverse():[c],ah=next?trackFrom(line,s,next,half):[c],raw=[...bk,...ah.slice(1)],pts:LngLat[]=[];
      for(let i=0;i<raw.length;i++){pts.push(raw[i]!);if(i<raw.length-1){const a=raw[i]!,b=raw[i+1]!,n=Math.ceil(metresBetween(a,b)/5);for(let k=1;k<n;k++)pts.push([a[0]+(b[0]-a[0])*k/n,a[1]+(b[1]-a[1])*k/n])}}
      const xy=pts.map((p):LngLat=>[(p[0]-c[0])*kx*M,(p[1]-c[1])*M]),mx=xy.reduce((t,p)=>t+p[0],0)/xy.length,my=xy.reduce((t,p)=>t+p[1],0)/xy.length;
      let sxx=0,syy=0,sxy=0;for(const [x,y] of xy){sxx+=(x-mx)**2;syy+=(y-my)**2;sxy+=(x-mx)*(y-my)}
      const th=.5*Math.atan2(2*sxy,sxx-syy);let dx=Math.cos(th),dy=Math.sin(th);
      if(xy.length<2||!isFinite(th)){dx=1;dy=0}
      const e0=xy[0]!,e1=xy[xy.length-1]!;if(((e1[0]-e0[0])*dx+(e1[1]-e0[1])*dy)<0){dx=-dx;dy=-dy}   // keep prev→next orientation
      const dev=Math.max(0,...xy.map(([x,y])=>Math.abs(-(x-mx)*dy+(y-my)*dx)));
      const t0=-mx*dx-my*dy;return {dx,dy,cx:mx+dx*t0,cy:my+dy*t0,dev};   // centre: the stop's foot on the fitted line
    };
    let h=stopHalf[`${line}:${s.id}`]||PLATFORM_HALF,f:{dx:number;dy:number;cx:number;cy:number;dev?:number};   // half length from the exits' spread, when known
    const sm=(snapStops as Record<string,number[]|undefined>)[`${line}:${s.id}`],sd=sm?.length!>3?[sm![2]!,sm![3]!]:stopDirs[`${line}:${s.id}`];   // 곧은 승강장으로 옮긴 역은 그 도로 방향
    if(sd){   // built along the station's street; the route line is threaded to its two ends
      let [ex,ey]=sd as LngLat;const t=next||prev;
      if(t){const tx=(t.lon-c[0])*kx*M,ty=(t.lat-c[1])*M,sg=next?1:-1;if((ex*tx+ey*ty)*sg<0){ex=-ex;ey=-ey}}
      f={dx:ex,dy:ey,cx:0,cy:0};
    }else{f=fit(h);while(f.dev!>6&&h>30){h-=10;f=fit(h)}}
    const {dx,dy,cx:cxm,cy:cym}=f;
    const toLL=(x:number,y:number):LngLat=>[c[0]+x/(kx*M),c[1]+y/M],coords=[toLL(cxm-dx*h,cym-dy*h),toLL(cxm+dx*h,cym+dy*h)];
    // The pill runs prev→next; put it on the same parallel track as the adjoining route line.
    const ref:[MapStation,MapStation]|null=next?[s,next]:prev?[prev,s]:null,offset=ref?edgeOffset(line,ref[0].id,ref[1].id)*(ref[0].id<ref[1].id?1:-1):0;
    // plat: platform share of the station length (the rest is passages out to the exits)
    const ph=platformHalf[`${line}:${s.id}`];
    stationRects.set(`${line}:${s.id}`,(ground?freshRect:keepRect)(`${line}:${s.id}`,{coords,offset,widthM:stopWidth[`${line}:${s.id}`]||0,plat:ph?Math.min(1,ph/h):1}));   // widthM: metres across, from the exits
    return {type:'Feature',properties:{id:s.id,name:s.name,line,lines:s.lines.map(y=>y.name).join('|'),color:colors[line],transfer:s.lines.length>1?1:0,offset},geometry:{type:'LineString',coordinates:coords}};
  }));
}

// 고가 승강장은 내용이 같으면 옛 객체를 그대로 쓴다: 고가 층은 객체가 바뀌면 높이를 다시 풀고, 그러면 롤코 언덕 · 선로도 처음부터 다시 짓는다(모드를 바꿀 때 두 번 짓던 까닭).
// 땅 위 승강장(기본)은 고가가 그리지 않으니 기억하지 않는다. 비교는 여기서 넣는 칸만(그리는 쪽이 box · ends 를 나중에 붙인다 — 모두 좌표에서 나온 값)
const cityRects=new Map<string,Rect>(),sameSpots=(a:readonly LngLat[],b:readonly LngLat[])=>a.length===b.length&&a.every((c,i)=>c[0]===b[i]![0]&&c[1]===b[i]![1]);
const spots=(p:LngLat|null|undefined)=>p?[p]:[];
function freshRect(_key:string,rect:Rect):Rect{return rect}
function keepRect(key:string,rect:Rect):Rect{
  const old=cityRects.get(key);
  if(old&&old.offset===rect.offset&&old.widthM===rect.widthM&&old.plat===rect.plat&&old.half===rect.half&&sameSpots(spots(old.center),spots(rect.center))&&sameSpots(spots(old.reach),spots(rect.reach))&&sameSpots(old.coords,rect.coords))return old;
  cityRects.set(key,rect);return rect;
}
const shapesReady=fetch(serverUrl('./track_shapes.json'),{cache:'no-cache'}).then(r=>r.ok?r.json():{}).then((d:TrackShapes|null)=>{d=d||{};shapes=d.edges||(d.stops?{}:d as unknown as Record<string,LngLat[]>);stops=d.stops||{};stopDirs=d.stopDirs||{};stopHalf=d.stopHalf||{};platformHalf=d.platformHalf||{};stopWidth=d.stopWidth||{};stopReach=d.stopReach||{};smoothCache.clear();basicRouteCache.clear();stationRects.clear();rectsV++;edgeGeom.clear();cityGeoms.clear();coasterMotion.clear();coasterGeo.reset();stopMerc.clear();if(Object.keys(shapes).length)document.querySelector('.provenance')?.insertAdjacentHTML('beforeend',' '+tr('선로 형태는 © OpenStreetMap contributors 자료를 사용했습니다.'));planner.rebuild()}).catch(()=>{});
// Phones (touch devices): render at most 2× device pixels and raise 3D buildings from zoom 16 (map/layers.mts).
const PHONE=matchMedia('(max-width:720px),(pointer:coarse)').matches;
// 롤코 1인칭 발열(덕배 2026-10-17): 휴대폰은 탈 때만 그리는 배율 1.5(점 수 약 44 % 줄임). 비교: 주소에 #ridepx=2(배율 그대로).
// (탄 열차가 역에 서 있을 때는 이미 거의 안 그린다 — 맥 측정 0 fps — 그래서 따로 묶지 않는다)
const RIDE_PX=(m=>m?+m[1]!:PHONE?1.5:0)(location.hash.match(/ridepx=([\d.]+)/));
// 안드로이드만(11단계 — 아이폰은 그대로): 폰 방향 이어 돌기 · 지도가 도는 동안 그리는 배율(turnPixels). #nocoast · #turnpx=0: 끄고 비교
const ANDROID=/Android/.test(navigator.userAgent),COAST=ANDROID&&!location.hash.includes('nocoast'),TURN_PX=(m=>m?+m[1]!:1.5)(location.hash.match(/turnpx=([\d.]+)/));
const REDUCED=matchMedia('(prefers-reduced-motion: reduce)');
// Animation redraws (trains, my-location pulse) are capped: each one redraws the whole 3D map,
// and at the display's 60–120 Hz that kept phones hot. Panning and zooming still render at full rate.
// One timer for all of them; animFrame hooks update animated paint just before the redraw.
// Trains, the selected-train ripple and the my-location pulse are drawn on their own canvas over
// the map (drawTrains), at TRAIN_FPS while something there moves: a map redraw (3D buildings and
// all) is only needed when the camera moves, and following a train moves it at FOLLOW_FPS.
const TRAIN_FPS=30,FOLLOW_FPS=30,SAVER_FPS=15,animFrame:(()=>void)[]=[];let trainTimer=0,trainAt=0,drawTrains=()=>{},myLocation:[number,number]|null=null,meHidden=false,rideInfoOn=false;   // meHidden: 버스를 타는 단계 동안 내 위치(캐릭터 · 점 · 파장)를 숨긴다(hideMe)
// 절전(설정 창 버튼, 이 기기에 저장): 움직임을 SAVER_FPS 로 — 30 fps 를 부르는 곳은 그대로 두고 예약 간격만 늘린다(이름표 · 따라가기 · 버스도 이 값)
// (타이머 뒤 requestAnimationFrame 이 화면 한 번을 더 기다려 60 Hz 화면의 '30'은 실제 약 20번이다 — 맥 측정 2026-10-26: 20 으로 두니 18번, 거의 그대로. 15 → 실제 약 13~15번)
// 메뉴 서랍이 덮은 곳의 왼쪽 끝(지도 화면 x px — 열려 있지 않으면 null) · 서랍 코드가 채운다. 열차 층이 가려진 열차의 다음 프레임을 부르지 않는다(사용성 조사 #8)
let drawerCover=():number|null=>null;
const cameraFrame:((time:number)=>void)[]=[];   // 이 열차 프레임에 먼저 옮길 지도 카메라(지도 돌리기 · 내 위치 따라가기 — headingUp)
let saverOn=false;const frameMs=()=>1000/(saverOn?SAVER_FPS:TRAIN_FPS);
// 다시 그린 횟수(쌓임): 열차 층 프레임 · 이름표 · 이름표 조회 · 지도 프레임 — 발열 · 배터리 점검(2026-10-23 덕배)이 1초에 몇 번인지 잰다(__subwayWebGL.frames)
const frameStats={trains:0,signs:0,signQueries:0,mapRenders:0};
// 버스를 타는 동안 탄 차를 내 위치에 그리면(버스 층 ridden) 내 위치 캐릭터 · 점 · 파장을 숨겨 탄 버스만 보이게(2026-11-07 사용자 결정).
// 버스를 타는 단계 동안은 탄 차를 못 정하거나 놓쳐도(ridden 없음) 계속 숨긴다(2026-11-08 사용자 결정 — 놓친 동안 캐릭터가 다시 보였다). 내리거나 그만두면 다시 보인다
function hideMe(on:boolean){if(on===meHidden)return;meHidden=on;
  for(const id of ['me-ring','me-dot'])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'none':'visible');
  trainFrameSoon(0)}
// 도착 연기(components/ride_arrival.tsx): 내 위치 캐릭터 · 점과 함께 경로의 도착 점(journey-ends 의 end)도 숨긴다 — 연기하는 캐릭터 발밑에 까만 공처럼 겹쳤다(2026-11-08 6차 녹화)
let arrivalEnds:ReturnType<MapLibre['getFilter']>|null=null;   // 숨기기 전 journey-ends 필터(되돌릴 때 이 값 그대로 — 층이 정한 필터를 여기서 다시 적지 않는다 · null = 아직 안 숨김)
function arrivalHideMe(on:boolean){hideMe(on);if(!map.getLayer('journey-ends'))return;if(on){arrivalEnds??=map.getFilter('journey-ends');map.setFilter('journey-ends',['==',['get','kind'],'start'])}else if(arrivalEnds!==null){map.setFilter('journey-ends',arrivalEnds||null);arrivalEnds=null}}
function trainFrameSoon(ms:number){if(document.hidden||rideInfoOn)return;if(saverOn&&ms>0&&ms<1000/SAVER_FPS)ms=1000/SAVER_FPS;const at=performance.now()+ms;   // 탭이 숨겨지면 예약하지 않는다(다시 보이면 visibilitychange 가 깨운다)
  if(trainTimer&&trainAt<=at)return;clearTimeout(trainTimer);trainAt=at;trainTimer=setTimeout(()=>{trainTimer=0;trainFrameRaf()},ms)}
let trainRaf=0;   // 부탁해 둔 열차 프레임(rAF) — 한 화면 프레임에 한 번만(타이머와 trainFrameNow 가 같이 불러도)
function trainFrameRaf(){if(!trainRaf)trainRaf=requestAnimationFrame(time=>{trainRaf=0;for(const run of cameraFrame.splice(0))run(time);if(!map.isMoving())drawTrains()})}   // while the map moves it draws them with each of its frames: a timer frame there used a newer camera than the map under it (tall rides slid and snapped back)
// 바로 다음 화면 프레임에(타이머를 거치지 않는다) — 지도 돌리기가 도는 동안. 타이머 0ms 뒤 rAF 는 바쁜 안드로이드에서 vsync 를 놓쳐 16 · 33ms 가 섞였다(2026-12-20 9단계)
function trainFrameNow(){if(document.hidden||rideInfoOn)return;trainFrameRaf()}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)trainFrameSoon(0)});   // 다시 보이면 한 번 깨운다(숨긴 동안 멈춘 움직임이 이어 간다)
let repaintTimer=0,repaintAt=0;   // coaster: keep map repaint scheduling outside the train timer's comment
function repaintSoon(ms:number){const at=performance.now()+ms;if(repaintTimer&&repaintAt<=at)return;clearTimeout(repaintTimer);repaintAt=at;repaintTimer=setTimeout(()=>{repaintTimer=0;for(const f of animFrame)f();map.triggerRepaint()},ms)}
// 한자 · 가나를 기기 글꼴로 그릴 때 그 언어 글꼴을 앞에(한국어 글꼴로 그리면 일본 · 중국 글자 모양이 어긋난다) — 한글은 뒤의 한국어 글꼴로
const IDEOGRAPH_FONTS:Record<ReturnType<typeof lang>,string>={ko:'',en:'',ja:'"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Yu Gothic",','zh-Hans':'"PingFang SC","Noto Sans SC","Microsoft YaHei",','zh-Hant':'"PingFang TC","Noto Sans TC","Microsoft JhengHei",'};
const map:MapLibre=new maplibregl.Map({container:'map',pixelRatio:Math.min(devicePixelRatio||1,PHONE?2:3),localIdeographFontFamily:IDEOGRAPH_FONTS[lang()]+'"Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif',...HOME,pitch:45,bearing:0,maxZoom:20,minZoom:7,zoomLevelsToOverscale:undefined,style:{version:8,sources:{},layers:[{id:'background',type:'background',paint:{'background-color':'#edf2f1'}}]},attributionControl:false,canvasContextAttributes:{antialias:!PHONE&&!ANDROID&&!location.hash.includes('noaa')},locale:{'GeolocateControl.FindMyLocation':tr('내 위치 찾기'),'GeolocateControl.LocationNotAvailable':tr('내 위치를 쓸 수 없어요')}});   // 내 위치 단추 글(aria-label · title — 라이브러리 기본은 영어, 2026-11-28 사용성 조사 #5)   // 모서리 계단 현상: 지도 캔버스도 MSAA(기본 꺼짐 — 1인칭에서 건물 · 고가 모서리가 깨지고 움직이면 반짝였다, 2026-10-06 덕배). 휴대폰은 끈다 — 발열 · 배터리(사선에 작은 계단이 보이는 것을 보고 사용자가 고름, 2026-12-25). #noaa: 끄고 비교(끊김 원인 찾기)   // 줌 20까지: zoomLevelsToOverscale(기본 4)을 끈다 — 켜 두면 줌 상한 20에서 바탕 타일을 z16 조각으로 잘라 받아 z14 타일만 쓰는 건물 · 버스 도로가 비었다(2026-10-09)
maplibregl.importScriptInWorkers(LABEL_GRAPHEMES_URL).catch(()=>{});   // 한글 이름표 글자 나누기를 빠르게(못 실으면 원래 길 — map/label_graphemes.mts)
if(PHONE)capTileCache(map,{roads:8,bld:8});   // 화면 밖 도로 · 건물 타일은 8장까지만(까닭 · 숫자는 map/tile_cache.mts)
useFirstVertex(map.getCanvas().getContext('webgl2') as WebGL2RenderingContext);
// 휴대폰 롤코 1인칭: 타는 동안만 지도 캔버스도 매끈하게(rider onRide 가 켜고 끈다). 안드로이드 지도 캔버스는 전부터 꺼져 있던 대로 둔다
const rideSmooth=PHONE&&!ANDROID&&!location.hash.includes('noaa')?createSmoothTarget(map.getCanvas().getContext('webgl2') as WebGL2RenderingContext):null;
if(rideSmooth){map.on('render',()=>rideSmooth.show());map.on('resize',()=>rideSmooth.fit())}
const BASE_PR=map.getPixelRatio(),BASE_FOV=map.getVerticalFieldOfView(),BASE_MAX_PITCH=map.getMaxPitch();   // 지도 캔버스 픽셀 비율 · 시야각(레트로일 때만 바꾼다 — syncPixels)
let crowdLayer:ReturnType<typeof createCrowdLayer>|null=null;   // 서울 실시간 혼잡도 층(지도가 뜬 뒤 만든다)
const crowdTip=document.createElement('div');crowdTip.className='crowd-tip';crowdTip.hidden=true;let crowdTipOn:{view:CrowdNowView;lngLat:{lng:number;lat:number}}|null=null;   // 칠한 영역을 누르면 그 자리 위 말풍선(지도 칸 안 · 웹 · 앱 지도 모드 같은 것) · 누른 땅 자리를 따라간다
let mapPress:ReturnType<typeof createMapPress>|null=null;   // 지도 길게 누름 → 길찾기 「고른 장소」 시트(지도가 뜬 뒤 만든다)
const showCrowdTip=(on:typeof crowdTipOn)=>{crowdTipOn=on;drawCrowdTip(crowdTip,on?.view??null,on?map.project(on.lngLat):undefined)};
let eventLayer:ReturnType<typeof createEventLayer>|null=null;   // 문화행사 층(지도가 뜬 뒤 만든다)
let funLayer:ReturnType<typeof createFunPlaceLayer>|null=null;   // 즐길 곳 층(지도가 뜬 뒤 만든다)
let busLayer:ReturnType<typeof createBusLayer>|null=null;   // bus: owns its loading, viewport culling and animation lifecycle
// 확대/축소(+ −) 단추는 두지 않는다(2026-11-29 사용자 결정) — 휠 · 두 손가락 · 두 번 탭 확대는 그대로
// My location (no station popup opens by itself; tap a station for its trains).
const me=createMyMotion();   // 내 위치 캐릭터의 걷기 · 서기 · 미끄러지듯 옮기기(위치마다 fix, 그릴 때 at)
const GPS:PositionOptions={enableHighAccuracy:true,maximumAge:2000};
// 내 위치로 옮길 때의 줌 상한: 처음 켤 때 저절로 옮기는 것과 「내 위치」 단추가 같은 16.5(2026-12-29 사용자 「처음 접근햇을떄 줌 16.5로」 · 「내 위치 단추도 16.5로 맞춰줘」).
//  위치 정확도가 낮으면 라이브러리의 fitBounds 가 정확도 원에 맞춰 더 넓게 잡는다
const LOCATE_ZOOM=16.5;
const geolocate=new maplibregl.GeolocateControl({positionOptions:GPS,trackUserLocation:true,showAccuracyCircle:false,fitBoundsOptions:{maxZoom:LOCATE_ZOOM}});
map.addControl(geolocate,'top-right');   // under +/−; alone on phones, where +/− are hidden   // 정확한 위치로 자주: 내 위치 캐릭터가 걷는지 알려면(배터리를 조금 더 쓴다, 2026-10-22 행님)
let autoLocating=false,lastFix:GeolocationCoordinates|null=null;
// 타고 가기로 지하철을 탄 동안은 위치를 덜 정확하게 · 드물게(ui/ride_along gpsMode — 땅 밑에서 GPS 가 위성을 찾느라 배터리를 쓴다, 2026-11-25 사용자 추천안 D).
// GeolocateControl 은 watch 를 켤 때만 옵션을 읽고 권한 거부가 한 번 난 뒤로는 제 옵션(덜 정확 · 10분 묵은 위치)으로 켜서, 단추가 켜는 watch 마다 map/gps_watch 가 지금 바라는 옵션으로 다시 건다 — 단추 상태는 그대로.
// 그사이 단추로 끄고 다시 켜도 낮춘 채로 켜진다(2026-11-27)
const gpsWatch=ownGpsWatch(geolocate as unknown as GpsWatchControl,()=>navigator.geolocation,GPS,{enableHighAccuracy:false,maximumAge:30000});
// 위치기반서비스 이용 동의: 내 위치 단추 · 타고 가기 · 가짜 GPS 패널이 모두 이 trigger 로 켠다 — 이 기기에서 처음이면 브라우저 권한 앞에 동의 시트를 먼저 띄우고 [동의하고 계속]일 때만 켠다(취소면 그 동작만 멈춤)
const locationConsent=browserLocationConsent(appMapMode(),()=>document.getElementById('locConsentSheet')!);
// 위치를 못 쓰게 됨(동의 취소 · 위치 권한 거부 code 1)을 듣는 곳: 타고 가기의 「위치 없이 시간표로 따라가요」(ui/ride_along locationRefused · 2026-12-03)
const locationRefusedListeners=new Set<()=>void>();
const locationRefused=()=>locationRefusedListeners.forEach(listener=>listener());
let ridingOn=false;   // 다시 열린 화면이 타고 가기를 이어 가는 중 — 사람이 누른 것이 아니라 [취소]했으면 다시 묻지 않는다
{const trigger=geolocate.trigger.bind(geolocate);geolocate.trigger=()=>{if(locationConsent.agreed()){compass?.ask();return trigger()}void (ridingOn?locationConsent.ensureQuietly():locationConsent.ensure()).then(ok=>{if(ok){compass?.ask();trigger()}else locationRefused()});return false}}
// 타고 가기로 탄 열차를 따라가는 동안은 이름표 fade 를 끈다(ui/ride_along labelMode — 카메라가 1초에 2번 움직일 때마다 fade 0.3초 동안 지도를 프레임마다 다시 그렸다 · 2026-11-25).
// MapLibre 는 fadeDuration 을 만들 때만 받아서 안쪽 값(_fadeDuration)을 바꾼다
// 시트에서 열차 · 버스를 따라가는 동안도 끈다 — 따라가기 카메라가 움직일 때마다 fade 가 다시 시작돼 지도를 1초 50~57번 다시 그렸다(2026-11-27 잼 · 모바일 점검 표 A #1).
// 두 주인(타고 가기 · 시트 따라가기)이 따로 켜고 끄니 MapLibre 가 읽는 그 칸을 getter 로 둔다(시트는 뒤에 생겨 followQuiet 를 그때 바꿔 낀다)
const labelFade=(map as unknown as {_fadeDuration:number})._fadeDuration;let rideQuiet=false,headingQuiet=false,followQuiet=()=>false;   // headingQuiet: 폰 방향으로 지도를 돌리는 동안(아래 headingUp)
// 안드로이드는 지도가 도는 동안(turning)만 fade 를 둔다(12단계): fade 0 이면 MapLibre 가 매 프레임 이름표 배치를 처음부터 다시 해(stillRecent 거짓) 기본 모드 z16 회전 렌더 23 ms 중 14 ms 였다 —
//  어차피 도는 동안은 매 프레임 그리니 fade 가 늘리는 그리기는 없고 배치만 300 ms 마다로 준다(렌더 9 ms · 초당 29 → 46). 멈춰 있을 땐 그대로 0(아이폰은 늘 그대로)
Object.defineProperty(map,'_fadeDuration',{configurable:true,get:()=>rideQuiet||(headingQuiet&&!turningNow())||followQuiet()?0:labelFade});
function turningNow(){return ANDROID&&headingUp.turning}   // 폰 방향으로 지도가 도는 중(안드로이드만) — 이름표 fade · 지붕 이름표가 묻는다
function quietLabels(on:boolean){rideQuiet=on}
// 타고 가기 정보 화면(탄 동안 이번 · 다음 역 — ui/ride_along infoScreen)이 지도를 덮는 동안은 지도를 다시 그리지 않는다(배터리 2단계 · 2026-11-25).
// 열차 층 · 버스 층 · 타일 · 실시간 받기가 모두 map.triggerRepaint 로 그리기를 부르니 그 문 하나를 막는다(그리지 않으면 층들의 다음 프레임 예약도 저절로 끊긴다).
// 열차 캔버스는 그 문과 따로 제 타이머(trainFrameSoon → drawTrains)로도 돈다 — 화면 안에 움직이는 열차가 있으면 정보 화면 뒤에서 1초 20번 계속 그렸다(2026-11-25 잼) → trainFrameSoon 도 rideInfoOn 이면 예약하지 않는다
// 걷히면 문을 되돌리고 한 번 그려 이어 간다. 위치 · 실시간 받기 · 단계 판정은 그리기와 따로 돌아 그대로
function rideInfoScreen(on:boolean){if(on===rideInfoOn)return;rideInfoOn=on;
  syncHeading();if(on){map.triggerRepaint=()=>map;return}
  Reflect.deleteProperty(map,'triggerRepaint');map.triggerRepaint();trainFrameSoon(0)}
function gpsLowPower(on:boolean){gpsWatch.lowPower(on)}
// 위치가 켜진 채(저절로 켜진 경우 포함) 버튼을 누르면 MapLibre 는 끈다 — 끄지 않고 내 위치로 지도를 옮긴다.
// 켜지는 중이면 그대로 기다린다. 오류 상태 · 지도를 움직여 둔 상태(background)는 라이브러리 그대로.
const geolocateButton=map.getContainer().querySelector<HTMLButtonElement>('.maplibregl-ctrl-geolocate');
geolocateButton?.addEventListener('click',ev=>{markLocationPress();if(locationConsent.agreed())compass?.ask();const cls=geolocateButton.classList;   // 손으로 누름(앱 위치 대역 — 영구 거절이면 설정 안내)
  if(!cls.contains('maplibregl-ctrl-geolocate-active')||cls.contains('maplibregl-ctrl-geolocate-active-error'))return;
  ev.stopImmediatePropagation();if(cls.contains('maplibregl-ctrl-geolocate-waiting')||!lastFix)return;
  map.fitBounds(maplibregl.LngLatBounds.fromLngLat(new maplibregl.LngLat(lastFix.longitude,lastFix.latitude),lastFix.accuracy),{maxZoom:LOCATE_ZOOM,bearing:map.getBearing()},{geolocateSource:true});   // 라이브러리가 위치를 받을 때 옮기는 것과 같게
},true);
// 내 위치 따라가기만 푼다(위치 받기 · 점은 그대로 · 단추는 「지도를 움직여 둔」 모양 — 누르면 다시 따라간다): 라이브러리가 손으로 움직였을 때(_onMoveStart) 하는 것과 같게.
//  경로를 보일 때(ui/journey fitRoute) — fitBounds 는 줌이 바뀌어 라이브러리가 안 풀어 다음 위치에 내 위치로 돌아갔다(2026-12-02)
function unlockLocation(){const control=geolocate as unknown as {_watchState:string};if(control._watchState!=='ACTIVE_LOCK')return;followFresh=true;
  control._watchState='BACKGROUND';geolocateButton?.classList.add('maplibregl-ctrl-geolocate-background');geolocateButton?.classList.remove('maplibregl-ctrl-geolocate-active')}   // trackuserlocationend 같은 알림은 듣는 곳이 없어 내지 않는다
// 앱이 되살린 자리(restoreView)를 내 위치가 덮지 않게: 켜지는 중이던 것도 점만 켜지게 바꾼다(라이브러리는 BACKGROUND 면 위치를 받아도 지도를 안 옮긴다)
let viewRestored=false;
// 폰이 향한 쪽(2026-12-18 D2): 웹은 센서(ui/compass), 앱은 다리 heading. 내 위치의 슝과 부채꼴이 그쪽을 본다 · 지도 돌리기(ui/heading_up)를 켜면 지도도.
// 위치가 꺼졌거나 · 화면이 안 보이거나 · 탈것을 타는 동안은 쓰지 않는다(방향을 못 받은 기기는 단추도 없이 지금 화면 그대로)
const locating=()=>!!lastFix&&(geolocate as unknown as {_watchState:string})._watchState!=='OFF';
const wantsHeading=()=>locating()&&!document.hidden&&!rideInfoOn&&!meHidden&&!rider.ride&&!rideAlong.riding;
// 내 위치 따라가기(2026-12-18 5단계 — 사용자 「그대로 두고 부드럽게」): 라이브러리는 따라가는 동안 위치마다 fitBounds(flyTo)로 지도를 한 번에 옮겨 뚝뚝 끊겼다.
//  따라가기를 시작할 때(첫 위치 · 단추로 다시 켬 · 다른 이동으로 풀린 뒤)만 라이브러리대로 맞추고(줌 포함), 그 뒤로는 지도 가운데를 슝이 그려진 자리에 붙여 같이 미끄러진다(headingUp 의 follow)
let followFresh=true;
const followSpot=()=>{if(followFresh||document.hidden||rideInfoOn||(geolocate as unknown as {_watchState:string})._watchState!=='ACTIVE_LOCK')return null;
  const at=me.shown();return at?{at:[at[0]!,at[1]!] as [number,number],walking:me.walking}:null};
// 돌리기 · 기울이기의 중심: 슝이 그려진 자리(me.shown — GPS 값 쪽으로 미끄러지는 중) — 날 GPS 값(lastFix)을 중심으로 돌리면 둘 사이만큼 도는 동안 슝이 화면에서 흔들렸다(GPS ±3 m · z18 에 3 px · 2026-12-21 19단계). 위치를 모르면(lastFix 없음) null
const meSpot=():[number,number]|null=>{if(!lastFix)return null;const at=me.shown();return at?[at[0]!,at[1]!]:[lastFix.longitude,lastFix.latitude]};
const headingUp=createHeadingUp({map:map as unknown as Parameters<typeof createHeadingUp>[0]['map'],here:meSpot,paused:()=>!wantsHeading()||followQuiet(),follow:followSpot,
  pace:ANDROID,coast:COAST,   // 값 간격에 맞춘 거르기 · 이어 돌기(값이 늦거나 몰려 와도 돌던 빠르기로 — 11단계)는 안드로이드(앱 · Chrome)만 — 아이폰은 9단계 전 그대로
  // 지도 카메라는 슝 · 열차 그리기와 같은 프레임(렌더 한 번 — 발열, 슝이 화면에서 떨리지 않게). 지도가 도는 동안(fast)만 매 프레임 — 화면 전체가 돌아 30 fps 도 계단으로 보인다.
  //  그 밖(따라가기)은 30 fps: 타이머를 반 프레임 당겨야 33 ms 프레임에 닿는다 — 33.3 ms 타이머 뒤 rAF 는 늘 다음 vsync(50 ms · 실제 20 fps)였다(2026-12-18 6단계 흉내)
  frame:(run,fast)=>{cameraFrame.push(time=>{run(time);turnPixels();turnLabels()});if(fast)trainFrameNow();else trainFrameSoon(frameMs()-1000/120)},
  changed:on=>{headingQuiet=on;appBridge?.headingUp(on);drawHeadingButton();trainFrameSoon(0);turnPixels();turnLabels()}});
// 폰 방향으로 지도가 도는 동안 그리는 배율을 TURN_PX 로 낮춘다(안드로이드만 — 화면 전체를 매 프레임 다시 그려 무겁다, 11단계 41 fps). 멈추고 TURN_PX_REST 뒤 되돌린다.
//  setPixelRatio 는 쓰지 않는다: resize 가 movestart 를 내 내 위치 따라가기가 풀린다 — 배율 칸만 바꾸고 캔버스만 다시 맞춘 뒤 바로 그린다(지운 캔버스가 한 프레임 비지 않게).
//  레트로(pixelSize) · 롤코 탑승은 저마다 배율을 정하니 건드리지 않는다 — 그쪽이 바꿨으면(지금 배율 ≠ TURN_PX) 되돌리지 않고 잊는다
const TURN_PX_REST=600;
let turnFrom=0,turnRest:ReturnType<typeof setTimeout>|0=0;   // 낮추기 전 배율(0 = 안 낮춤) · 되돌리기 타이머
function drawPixels(px:number){const inner=map as unknown as {_overridePixelRatio:number;_resizeInternal():void};inner._overridePixelRatio=px;inner._resizeInternal();map.redraw()}
function turnPixels(){
  if(ANDROID&&TURN_PX&&headingUp.turning&&!pixelSize&&!rider.ride){
    if(turnRest){clearTimeout(turnRest);turnRest=0}
    if(!turnFrom&&map.getPixelRatio()>TURN_PX){turnFrom=map.getPixelRatio();drawPixels(TURN_PX)}
  }else if(turnFrom&&!turnRest)turnRest=setTimeout(function rest(){
    if(rider.ride){turnRest=setTimeout(rest,TURN_PX_REST);return}   // 타는 동안은 탑승 배율 — 내린 뒤에
    turnRest=0;const from=turnFrom;turnFrom=0;if(map.getPixelRatio()===TURN_PX&&!pixelSize)drawPixels(from)},TURN_PX_REST);
}
// 이름표를 잠깐 숨기는 두 가지(역 이름 · 출구 · 경로 · 내 위치는 늘 그대로):
//  ① 가게 · 큰 곳 이름표 — 폰 방향으로 지도 돌리기(headingUp)가 켜진 동안 숨기고 끄면 다시 보인다(아이폰 · 안드로이드 둘 다 · 17단계 사용자 「카메라 방향 켜져있을땐 꺼두고」).
//     가게 기호가 많아 지도가 돌 때마다 이름표 배치 · 투명도 갱신이 가장 무거웠다(16단계 안드 18 시험판에서 가게를 켜면 느려짐)
//  ② 선을 따라 쓰는 이름표(symbol-placement line: 도로명 · 노선명) — 안드로이드에서 지도가 도는 동안만(15단계). 멈추고 TURN_LABEL_REST 뒤 다시 보인다
//  visibility 는 쓰지 않는다: setLayoutProperty 가 소스 타일을 다시 짓게 해(_updateLayer → 'reload') 끊긴다 · 그 층 visibility 는 지붕 이름표 · 건물 가게 시트도 바꾼다.
//  이름표 배치(continuePlacement)와 그리기(isHidden)는 층의 minzoom 을 보니, 숨긴 동안 그 층 객체의 minzoom 만 HIDE_ZOOM 으로 보이게 한다 — 배치 · 그리기를 같이 건너뛴다.
//  worker 로 보내는 serialize 에는 진짜 minzoom 을 싣는다(아니면 그 층 bucket 을 안 지어 다시 보일 때 안 나온다)
const PLACE_LABEL_LAYERS=['bm-label-shop-kr','bm-label-shop','bm-label-poi'],TURN_LABEL_REST=300,HIDE_ZOOM=24;
// 숨긴 가게 층 → 그 층 객체 · 되돌리기. 층 객체가 바뀌면(가게 층 bm-label-shop-kr 은 tiles.json 을 받은 뒤 늦게 붙는다) 새 객체를 다시 덮는다
const placeHidden=new Map<string,{layer:unknown,undo:()=>void}>(),lineUndo:(()=>void)[]=[];
//     절전을 켠 동안은 손으로 지도를 미는 중에도 숨긴다(아래 namesRest — 2026-12-26 사용자)
let placesAway=false,linesAway=false,labelRest:ReturnType<typeof setTimeout>|0=0;
let ridingNow=false;   // 롤코 1인칭으로 탄 동안(rider onRide): 가게 이름표 · 지붕 이름표도 같이 쉰다 — 배치 · 그리기 · 가게 타일 받기(2026-12-25 사용자 「1인칭 시점일때는 가게 이름 보여주지말자」)
function lowerLabel(id:string):(()=>void)|null{
  const layer=map.getLayer(id) as unknown as {minzoom?:number;serialize():unknown}|undefined;if(!layer)return null;
  const serialize=Object.getPrototypeOf(layer).serialize as ()=>unknown;let real=layer.minzoom,saving=false;
  Object.defineProperty(layer,'minzoom',{configurable:true,enumerable:true,get:()=>saving?real:HIDE_ZOOM,set:value=>{real=value}});
  layer.serialize=()=>{saving=true;try{return serialize.call(layer)}finally{saving=false}};
  return ()=>{delete (layer as {minzoom?:number}).minzoom;layer.minzoom=real;delete (layer as {serialize?:unknown}).serialize};
}
// 선을 따라 쓰는 이름표 층: 모드 · 테마마다 층이 바뀌니 숨길 때마다 찾는다(가게 층은 빼 둔다 — 한 층을 두 번 덮으면 되돌릴 때 숨긴 값이 남는다)
const lineLabelLayers=()=>map.getLayersOrder().filter(id=>!PLACE_LABEL_LAYERS.includes(id)&&map.getLayer(id)?.type==='symbol'&&map.getLayoutProperty(id,'symbol-placement')==='line');
function hideLineLabels(on:boolean){
  if(on===linesAway)return;linesAway=on;
  if(on)for(const id of lineLabelLayers()){const undo=lowerLabel(id);if(undo)lineUndo.push(undo)}
  else for(const undo of lineUndo.splice(0))undo();
  map.triggerRepaint();
}
function syncPlaceLabels(){   // 켜진 동안 층이 늦게 붙거나 바뀌어도 덮는다(styledata 마다 · 층 셋만 본다)
  let changed=false;
  for(const id of PLACE_LABEL_LAYERS){const layer=map.getLayer(id),held=placeHidden.get(id);
    if(held&&(!placesAway||held.layer!==layer)){if(held.layer===layer)held.undo();placeHidden.delete(id);changed=true}
    if(placesAway&&layer&&!placeHidden.has(id)){const undo=lowerLabel(id);if(undo){placeHidden.set(id,{layer,undo});changed=true}}}
  if(changed){map.triggerRepaint();trainFrameSoon(0)}   // 지붕 이름표는 열차 캔버스 차례에 그린다(deps.away 를 묻는다)
}
map.on('styledata',()=>{if(placesAway)syncPlaceLabels()});
function turnLabels(){
  const away=headingUp.on||ridingNow||namesMoving;
  if(away!==placesAway){placesAway=away;syncPlaceLabels();shopList?.hold(placesAway)}   // 숨긴 가게 층은 다시 세지 않는다(놓을 때 한 번 — ui/building_shops hold)
  if(ANDROID&&headingUp.turning){if(labelRest){clearTimeout(labelRest);labelRest=0}hideLineLabels(true)}
  else if(linesAway&&!labelRest)labelRest=setTimeout(()=>{labelRest=0;if(!headingUp.turning)hideLineLabels(false)},TURN_LABEL_REST);
}
// 절전: 손으로 지도를 옮기는 동안(관성까지) 가게 · 큰 곳 이름을 쉬게 하고, 멈춘 뒤 NAME_REST 지나면 다시 보인다 — 새 가게 타일 받기 · 글자 만들기도 같이 멈춘다.
//  사람 손(originalEvent)만 본다: 위치 · 열차 따라가기는 카메라가 계속 움직여 이름이 내내 안 보이게 된다
const NAME_REST=150;let namesMoving=false,nameRest:ReturnType<typeof setTimeout>|0=0,shopTiles:{pause():void;resume():void}|undefined;
function namesRest(on:boolean){
  if(nameRest){clearTimeout(nameRest);nameRest=0}
  if(on===namesMoving)return;namesMoving=on;
  if(on){shopTiles=(map.style as unknown as {tileManagers:Record<string,typeof shopTiles>}).tileManagers.shops;shopTiles?.pause()}
  else{shopTiles?.resume();shopTiles=undefined}
  turnLabels();
}
map.on('movestart',event=>{if(saverOn&&event.originalEvent)namesRest(true)});
map.on('moveend',()=>{if(!namesMoving)return;if(nameRest)clearTimeout(nameRest);nameRest=setTimeout(()=>namesRest(false),NAME_REST)});
{const control=geolocate as unknown as {_updateCamera:(position:GeolocationPosition)=>void},fit=control._updateCamera;
  control._updateCamera=position=>{if(followFresh||!me.has()){followFresh=false;fit(position)}else headingUp.wake()};
  geolocate.on('trackuserlocationstart',()=>{followFresh=true});
  map.on('movestart',event=>{if(!(event as {geolocateSource?:boolean}).geolocateSource&&!map.isZooming())followFresh=true})}   // 라이브러리가 따라가기를 푸는 것(_onMoveStart)과 같은 조건 — 두 손가락 확대는 따라가기를 안 푼다
let headingKnown=false;
let lastHeading:number|null=null,lastFaint=false;
// 방향 값은 초당 30번까지 온다(lib/heading 문턱 1° · 33 ms). 지도는 값마다 쫓고(headingUp), 지도가 돌고 있지 않으면 캐릭터 · 단추는 FACE_DEG 넘게 돌 때만 바꾼다(손 떨림에 다시 그리기 · 발열)
const FACE_DEG=3;
function phoneHeading(reading:Heading|null){const now=reading&&wantsHeading()?reading:null;headingKnown=!!now;
  if(!now&&!locating())headingUp.set(false,{north:true});headingUp.push(now&&now.heading,now?.pitch??null);   // 기울기(7단계): 돌리기가 켜진 동안 지도 기울기가 따라간다
  const faint=!!now&&isFaint(now.accuracy);
  if(now&&lastHeading!==null&&!headingUp.turning&&faint===lastFaint&&Math.abs(turnDeg(lastHeading,now.heading))<FACE_DEG)return;
  lastHeading=now&&now.heading;lastFaint=faint;
  me.face(now&&headingYaw(now.heading),faint);drawHeadingButton();trainFrameSoon(0)}
const headingClock=createHeadingClock();let measuring=false,nativeMeasure:NativeMeasure={sensor:null,hz:null};   // 측정 상자(아래 #fps) — 방향이 첫 값부터 올 수 있어 여기서 만든다
const compass=appMapMode()?null:createCompass({wanted:wantsHeading,on:reading=>{if(measuring)headingClock.arrived(null);phoneHeading(reading)}});
// 방향을 쓸 수 있는지가 바뀌었을 때(위치 · 정보 화면 · 화면 숨김): 웹은 센서를 켜고 끄고, 앱은 바뀔 때만 보내니 마지막으로 받은 값을 다시 넣는다
let appHeading:Heading|null=null;
function syncHeading(){if(compass)compass.sync();else phoneHeading(appHeading)}
document.addEventListener('visibilitychange',syncHeading);
// 지도 돌리기 단추: 방향을 받은 뒤에만 보인다. 앱 지도 모드는 앱이 그린다
// 번역 열쇠를 글자 그대로 부른다(번역 빠짐 시험 tests/i18n.test.mjs 는 글자로 적은 열쇠만 찾는다) — 차례는 COMPASS_POINTS 와 같다
const compassLabel=(point:CompassPoint)=>[tr('북'),tr('북동'),tr('동'),tr('남동'),tr('남'),tr('남서'),tr('서'),tr('북서')][COMPASS_POINTS.indexOf(point)]!;
let shownPoint:CompassPoint|null=null;
const headingButton=appMapMode()?null:document.createElement('button');
if(headingButton){const group=document.createElement('div');group.className='maplibregl-ctrl maplibregl-ctrl-group heading-ctrl';group.hidden=true;
  headingButton.type='button';headingButton.className='heading-up';headingButton.title=tr('폰 방향으로 지도 돌리기');headingButton.setAttribute('aria-label',headingButton.title);
  headingButton.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3 18.5 20 12 16.5 5.5 20z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="heading-point"></span>';   // 방위 글자(2026-12-18 5단계 — 사용자 「동서남북 해서 현재 어디를 보고있는지」)
  headingButton.addEventListener('click',()=>headingUp.set(!headingUp.on,{north:true}));
  group.append(headingButton);map.addControl({onAdd:()=>group,onRemove:()=>group.remove()},'top-right')}
// 개발자 회원에게만 늘 보이는 지금 줌(2026-12-29 사용자 「우측 상단 밑에 단추들처럼 줌 표시」): 오른쪽 위 단추 줄의 맨 아래 칸 — 누르는 기능 없음(syung.css .dev-zoom).
// 개발자가 아니면 줄에서 떼어 빈 자리도 줌 듣기도 없다. 앱 지도 모드(#app)는 앱이 제 화면에 그린다(devRides 는 웹만 부른다)
const devZoom=document.createElement('div');devZoom.className='maplibregl-ctrl maplibregl-ctrl-group dev-zoom';
const devZoomControl:maplibregl.IControl={onAdd:()=>devZoom,onRemove:()=>devZoom.remove()};
function drawDevZoom(){const text=map.getZoom().toFixed(1);if(devZoom.textContent!==text)devZoom.textContent=text}   // 보이는 값이 같으면 안 건드린다
function showDevZoom(on:boolean){if(on===map.hasControl(devZoomControl))return;
  if(on){drawDevZoom();map.addControl(devZoomControl,'top-right');map.on('zoom',drawDevZoom)}else{map.off('zoom',drawDevZoom);map.removeControl(devZoomControl)}}
function drawHeadingButton(){if(!headingButton)return;headingButton.parentElement!.hidden=!headingKnown&&!headingUp.on;headingButton.setAttribute('aria-pressed',String(headingUp.on));
  shownPoint=lastHeading===null?null:steadyCompassPoint(lastHeading,shownPoint);const text=shownPoint?compassLabel(shownPoint):'',label=headingButton.querySelector('.heading-point')!;
  if(label.textContent!==text)label.textContent=text}   // 폰이 향한 8방위(모르면 화살표만) — 경계에서 깜빡이지 않게 · 같으면 안 건드린다
function locateDotOnly(){const control=geolocate as unknown as {_watchState:string};if(control._watchState==='WAITING_ACTIVE')control._watchState='ACTIVE_LOCK';unlockLocation()}
// 권한 거부(code 1) 뒤 MapLibre 는 단추를 disabled 로 굳힌다(「Location not available」) — 다시 누를 수 있게 풀어 누를 때마다 동의 · 권한을 다시 묻는다(2026-12-03 범위 추가 ②).
//  라이브러리는 이미 watch 를 끄고 OFF 로 돌려 두니 단추만 되살린다
// 길찾기 출발 칸의 「내 위치」 줄(위치가 아직 없을 때 · 2026-12-03 범위 추가 ③): 동의 시트 → 내 위치 단추처럼 켜고 첫 위치를 기다린다(받으면 true · 취소 · 거부 · 15초 넘김 false)
function locateOnce():Promise<boolean>{if(myLocation)return Promise.resolve(true);
  return locationConsent.ensure().then(ok=>!ok?false:new Promise<boolean>(done=>{
    const finish=(got:boolean)=>{clearTimeout(timer);geolocate.off('geolocate',got1);geolocate.off('error',fail);done(got)};
    const got1=()=>finish(true),fail=(e:{code:number})=>{if(e.code===1||!myLocation)finish(false)},timer=setTimeout(()=>finish(!!myLocation),15000);
    geolocate.on('geolocate',got1);geolocate.on('error',fail);
    markLocationPress();if((geolocate as unknown as {_watchState:string})._watchState==='OFF')geolocate.trigger()}))}   // 「내 위치」 줄 누름에서만 부른다 = 손으로 누름
// 승차권 미리 찾기 · 바로 출발이 쓰는 위치: 이미 아는 위치, 없으면 동의했고 브라우저도 허락한 때만 조용히 한 번 받는다(동의 시트 · 권한 창을 새로 띄우지 않는다 · 2026-12-17)
async function quietLocation():Promise<{lat:number;lng:number}|null>{
  if(myLocation)return {lat:myLocation[1],lng:myLocation[0]};
  if(!navigator.geolocation||!locationConsent.agreed())return null;
  const allowed=await navigator.permissions?.query({name:'geolocation'}).then(status=>status.state==='granted',()=>false);
  if(!allowed)return null;
  return new Promise(done=>navigator.geolocation.getCurrentPosition(pos=>done(!locationConsent.agreed()||pos.coords.accuracy>BAD_FIX_M?null:{lat:pos.coords.latitude,lng:pos.coords.longitude}),()=>done(null),{enableHighAccuracy:false,timeout:5000,maximumAge:60000}))}
// 전에 고른 장소를 적는 이 기기 저장소(막힌 브라우저면 없이)
function placeHistoryStore(){try{return localStorage}catch{return null}}
function unfreezeLocate(){if(!geolocateButton)return;const label=(map as unknown as {_getUIString(key:string):string})._getUIString('GeolocateControl.FindMyLocation');
  geolocateButton.disabled=false;geolocateButton.title=label;geolocateButton.setAttribute('aria-label',label)}
geolocate.on('error',e=>{if(e.code===1){unfreezeLocate();locationRefused()}
  if(autoLocating){autoLocating=false;return}if(myLocation&&e.code!==1)return;   // 이미 위치를 받는 중의 일시 오류(정확한 위치로 계속 받으면 가끔 난다)는 알리지 않는다 — 권한 거부만
  // 앱 지도 모드: 위치 권한은 앱이 묻고(설정 열기도 앱 — app/src/map/webGeolocation.ts) 웹뷰에는 「브라우저」가 없다(2026-12-03 범위 추가 ⑦)
  updateLiveNotice(appMapMode()?tr('위치를 받지 못했어요. 내 위치 단추를 다시 누르면 다시 물어봐요.'):tr('위치를 가져오지 못했어요. 브라우저의 위치 권한을 확인해 주세요.'))});
// First visit: fly to where the viewer is (inside the 수도권 only; elsewhere, or without permission,
// keep the whole-network view). Asks once for location; after that the browser remembers the answer.
const METRO_AREA:[number,number,number,number]=[126.3,36.8,127.9,38.3];
map.once('load',()=>{
  if(!navigator.geolocation)return;   // 앱 지도 모드도 같다(2026-12-02 「동의하면 gps 바로 켜서 내 위치」 · 웹과 같게): navigator.geolocation 은 앱 대역(app/src/map/webGeolocation.ts)이라 앱 동의 시트 → OS 권한으로 이어지고 웹뷰 권한 창은 뜨지 않는다
  // 이 기기에서 처음이면 브라우저 권한 앞에 동의 시트부터(앱과 같게) — 동의한 기기만 자동으로 옮긴다(취소면 그대로 · 취소한 기기에는 저절로 다시 묻지 않는다 — 내 위치 · 타고 가기를 누를 때만)
  void locationConsent.ensureQuietly().then(ok=>{if(!ok)return;navigator.geolocation.getCurrentPosition(pos=>{
    const {longitude:x,latitude:y}=pos.coords,[w,s,e,n]=METRO_AREA;
    if(x<w||x>e||y<s||y>n)return;
    if((geolocate as unknown as {_watchState:string})._watchState!=='OFF')return;   // 그새 켰다(이어 간 타고 가기 · 손으로 누름): 또 누르면 꺼진다
    autoLocating=true;geolocate.trigger();   // 단추를 누른 것과 같게(파란 점)
    if(viewRestored)locateDotOnly();
  },()=>{},{enableHighAccuracy:false,timeout:8000,maximumAge:300000})});
});
geolocate.on('geolocate',e=>{
  autoLocating=false;lastFix=e.coords;me.fix(e);syncHeading();headingUp.wake();   // 따라가는 중이면 지도도 슝과 같이 옮긴다
});
let selected='all',trainsEnabled=true,ready=false,pendingLine:string|null=null;
const $=(id:string)=>document.getElementById(id)!;
const liveState=document.querySelector<HTMLElement>('#liveState span');   // the line filter panel is gone: every line is always shown

// ---- live train routing -------------------------------------------------------------
// 열차 예측(trains/plan.mjs): plans · 시계 · 시간표와 학습 자료의 주인. 본체는 planner.plans 로 읽는다
const planner=createTrainPlanner({stations,stationByLine,key,normStatus,route,merc,realGeom,geom,trainPose,mercStop,catchup,catchupAt,
  predictStops:()=>modeCtl.settings().trains.predictStops,isRide:()=>rider.ride,getTrains:()=>feed.trains,rawPose,near:(plan,dist)=>trainNear(plan,dist)});
const {age,clock}=planner;
// Station exits (OSM subway_entrance, built by pipeline/build_entrances.py): {station id: [[lon,lat,ref,wheelchair]]}
let exits:Record<string,Exit[]>={};const exitCol=new Map<string,number[]>();   // exit "lon,lat" → the colour of the line its passage joins
const EXIT_MINZOOM=16,EXIT_MAX_M=350;   // exits (and their passages) from this zoom; farther than this from every platform: no passage
const EXIT_PASSAGES=false;   // 2026-10-05: 승강장 → 출구 통로 선은 그리지 않는다(출구 번호를 이어지는 노선색으로 칠해 대신함)
const exitsReady=fetch(serverUrl('./exits.json'),{cache:'no-cache'}).then(r=>r.ok?r.json():{}).then((d:Record<string,Exit[]>|null)=>{exits=d||{}}).catch(()=>{});
function exitFeatures(){return Object.entries(exits).flatMap(([id,list])=>list.map(([lon,lat,ref,wc]):GeoJSON.Feature<GeoJSON.Point>=>({type:'Feature',properties:{ref,wc:wc??-1,station:+id},geometry:{type:'Point',coordinates:[lon,lat]}})))}
const smooth=(x:number)=>x*x*(3-2*x);
// 롤러코스터 (settings): between stations the lines rise off the ground like a coaster track and the
// trains ride on it; its clock can run faster (×modeCtl.speed): the trains then run ahead of the feed
// (warp s), a show rather than where they are. Flat at each platform, a climb, then hills of ~380 m,
// each its own height (COASTER_LOW..COASTER_H) and spacing.
// 모드 상태(web/modes/transition.mjs): 지금 · 원하는 모드, 마지막 요청 번호, 롤코 배속 · 앞서 달린 시간의 주인. 본체는 모드 이름 대신 지금 모드 설정(modeCtl.settings())을 묻는다 — modeOn 은 점검 창구(window.__subwayWebGL)의 simcity · joseon · coaster 용
// (심시티 모드: the miniature city — the coaster mode keeps its rides on the same city; 조선 모드: 심시티 (modeOn.simcity stays true: the viaduct,
// the trains on it, the x-ray) in the Joseon pack — 흙바닥, 기와집). 전환은 아래 '모드 전환'(prepareMode · commitMode).
// 앱 지도 모드(주소 #app — 슝 앱의 웹뷰): 웹 메뉴 · 아래 시트 · 정보창은 숨기고(syung.css html[data-app=map]) 역 · 열차 누름은 앱에 알린다, 앱은 경로 · 역 · 모드를 보낸다(ui/app_bridge.mts).
// 일반 웹(#app 없음)에서는 다리를 만들지 않는다 — 메시지를 받지도 보내지도 않는다
startAnalytics();
const appBridge=appMapMode()?createAppBridge({facts:{hasStation:id=>byId.has(id),hasLine:line=>line in paths,hasMode:id=>modes.has(id)},targets:{window,document,embed:event=>fromIntroSite(event,window)}}):null;
// 버그 신고 진단(lib/app_diag): 오류 · 슝 API 실패는 지금부터 앱에 · 심장박동은 ready 뒤(아래 appDiag?.startBeat)
const appDiag=appBridge?installAppDiag({origin:APP_SERVER_ORIGIN,beat:at=>appBridge.diagBeat(at),event:found=>appBridge.diagEvent(found)}):null;
// 다리 v2(앱 지도 모드): 앱 시트 높이(setPadding — 시트 따라가기 · 맞추기가 웹 시트 대신 이 값) · 줌 · 실시간 글(status) · 따라가는 것(followChanged)
let appPad=0,appSheetLift=0,appRouteLift=0;
function liftAppNotice(){document.documentElement.style.setProperty('--app-notice-lift',`${appNoticeLift(appSheetLift,appRouteLift)}px`)}   // 버스 안내 글을 앱 시트 · 경로 막대 위로(syung.css html[data-app=map] .bus-notice)
function appStatus(){if(appBridge)appBridge.status({zoom:map.getZoom(),live:{state:liveState!.parentElement!.dataset.state??'idle',text:liveState!.textContent??''}})}
function appFollow(){appBridge?.followChanged(sheetUI.following??sheetUI.followBus??null)}
let zoomedOut=false;   // 고가 상판이 나오기 전 줌보다 멀리 축소했나(syncZoomOut 이 정한다)
const modeCtl=createModeController({registry:modes,clock:()=>clock(),view:S=>zoomedOut?zoomOutSettings(S,modes.settings('basic')):S,prepare:id=>prepareMode(id),onRequest:(want,now)=>{showModeButtons(want);modeBusy.request(want,now)},onFail:now=>{showModeButtons(now);modeBusy.end();appBridge?.modeChanged(now)},
  commit:(prev,next,o)=>{commitMode(prev,next,o);modeBusy.committed(next);appBridge?.modeChanged(next);if(prev!==next)dispatchEvent(new CustomEvent('syung:mode',{detail:next}));if(location.hash.includes('debug'))console.info('[mode]',prev,'→',next,modes.explain(next))}}) as ModeCtl;   // #debug: 바꿀 때마다 최종 설정의 출처(키 → 적은 모드)
const modeOn=modeCtl.flags;
const cityPack=()=>modeCtl.settings().city.pack;   // the pack the ground, the buildings and their shadows read — 지금 모드 설정의 도시 팩(심시티 · 롤코 · 기본은 같은 참조)
// city-build: the miniature city's buildings (web/city/buildings.mjs): a custom layer under the station names (so names and
// labels stay readable over the city), and the same walls' depth for the train canvas; BuildingDepth and the map's own boxes
// stand down while a city mode is on. syncCity runs from applyTheme (mode, theme and the coaster's tower cut-off).
// 모드 코드: 심시티 · 조선 · 롤코에서만 쓰는 건물(city_buildings → city_mesh · city_hanok …) · 랜드마크 · 거북선 · 88열차 · 놀이기구는
// 첫 화면에서 받지 않는다 — 모드를 켤 때, 그리고 지도가 뜬 뒤 쉬는 틈에 받는다(2026-10-10 덕배: 첫 접속이 느리다, 첫 화면 JS 의 약 1/5).
// 모드는 이것이 다 온 뒤에야 켜진다(setSimcity · setCoaster 가 기다린다): 켜져 있으면 cityBuildings 등은 늘 있다
let CityBuildings!:typeof import('./city/buildings.mts').CityBuildings,CityLandmarks!:typeof import('./city/landmarks.mts').CityLandmarks,TurtleShips!:typeof import('./modes/joseon/turtle_ship.mts').TurtleShips,
  UnitConvoy!:typeof import('./modes/starcraft/convoy.mts').UnitConvoy,LifeUnits!:typeof import('./modes/starcraft/life_units.mts').LifeUnits,SkyUnits!:typeof import('./modes/starcraft/sky_units.mts').SkyUnits,
  CoasterTrain!:typeof import('./modes/coaster/train.mts').CoasterTrain,RideTrack!:typeof import('./modes/coaster/ride_track.mts').RideTrack,SLEEPER_M!:number,RideLayer!:typeof import('./modes/coaster/rides.mts').RideLayer,
  CoasterRidePlacement!:typeof import('./modes/coaster/ride_placement.mts').CoasterRidePlacement,sampleRideTracks!:typeof import('./modes/coaster/ride_placement.mts').sampleRideTracks,FestoonLayer!:typeof import('./modes/coaster/festoon.mts').FestoonLayer,
  NightBloom!:typeof import('./city/bloom.mts').NightBloom,RoofLabels:typeof import('./city/roof_labels.mts').RoofLabels|null=null,PixelPalette!:typeof import('./city/pixel_palette.mts').PixelPalette,kitReady=false,kitLoad:Promise<void>|null=null,kitAgain=0;
let cityBuildings:import('./city/buildings.mts').CityBuildings|null=null,cityLandmarks:import('./city/landmarks.mts').CityLandmarks|null=null;const cityOn=()=>modeCtl.settings().city.enabled;
// 모드 코드가 다시 정적으로 부르는 모듈: 함께 바로 요청한다(안 그러면 city_buildings 를 다 받고 읽은 뒤에야 city_mesh 를 요청 — 맥 측정 1.8 s 차례 대기)
const MODE_KIT_DEPS=['city/mesh','modes/nations/models','city/sign_text','city/parts','city/geom','city/mvt','city/through_buildings','city/landmarks_data','city/monuments_keep_data','modes/coaster/badges','modes/coaster/ride_sites','modes/starcraft/building_models','city/village_skin','city/watercolor_skin','city/roof_label_gl'];   // (web/ 기준 경로)
// 한 번 못 받으면(kitAgain) 그다음부터는 빌드가 한 파일로 묶어 둔 같은 코드를 받는다: 브라우저가 실패한 import 를 기억해 원래 주소로는 다시 요청하지 않는다(web/modes/kit_again.mts).
// 번호(#)를 바꿀 때마다 새로 받는다 — 서버에 가는 주소는 같다
function loadModeKit(){
  if(!kitLoad&&!kitAgain)for(const n of MODE_KIT_DEPS)import(`./${n}.mjs`).catch(()=>{});   // 미리 받기만: 실패는 아래 본 import 가 알린다
  return kitLoad??=(kitAgain?(import(`./mode_kit_again.mjs#${kitAgain}`) as Promise<typeof import('./modes/kit_again.mts')>).then(m=>m.kit):Promise.all([import('./city/buildings.mts'),import('./city/landmarks.mts'),import('./modes/joseon/turtle_ship.mts'),import('./modes/coaster/train.mts'),import('./modes/coaster/ride_track.mts'),import('./modes/coaster/rides.mts'),import('./modes/coaster/ride_placement.mts'),import('./modes/joseon/hanok.mts'),import('./modes/coaster/festoon.mts'),import('./city/bloom.mts'),import('./modes/starcraft/convoy.mts'),import('./modes/starcraft/race_buildings.mts'),import('./city/pixel_palette.mts'),import('./modes/nations/parts.mts'),import('./modes/starcraft/life_units.mts'),import('./modes/starcraft/sky_units.mts'),import('./city/roof_labels.mts')]))   // (city_hanok: 도시 부품 'hanok' 등록 — 건물을 짓기 전에) · 롤코 밤 축제 전구
    .then(([b,l,t,c,r,p,q,,f,nb,sc,,pp,,lu,sk,rl])=>{({RoofLabels}=rl);({UnitConvoy}=sc);({PixelPalette}=pp);({LifeUnits}=lu);({SkyUnits}=sk);({FestoonLayer}=f);({NightBloom}=nb);({CityBuildings}=b);({CityLandmarks}=l);({TurtleShips}=t);({CoasterTrain}=c);({RideTrack,SLEEPER_M}=r);({RideLayer}=p);({CoasterRidePlacement,sampleRideTracks}=q);
      cityBuildings=new CityBuildings({phone:PHONE});cityLandmarks=new CityLandmarks();kitReady=true;map.triggerRepaint()})
    .catch(e=>{kitLoad=null;kitAgain++;console.warn('mode kit: failed to load',e);throw e})}
// city-build: 심시티 x-ray — the station platforms and running trains near the view, as boxes in mercator for cityBuildings: the
// buildings hiding them turn to glass there (pack.xray). Platforms: the station rect at its viaduct level; trains: tail to head on the deck
// 승강장 조각은 카메라 · 승강장 · 고가 높이가 그대로면 지난 결과를 다시 쓴다(열차만 움직이는 멈춘 화면에서 프레임마다 다시 짓던 것)
type XrayBox=NonNullable<Parameters<import('./city/buildings.mts').CityBuildings['setXray']>[0]>[number];type XrayPack=NonNullable<import('./city/buildings.mts').CityBuildings['P']['xray']>;
let xrayPlat:{key:unknown[];out:XrayBox[]}|null=null;
function cityXrayTargets(){
  const X=cityBuildings!.P.xray;if(!X||!X.on)return null;
  const b=map.getBounds(),A=maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()),B=maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()),m=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()).meterInMercatorCoordinateUnits();
  const zoom=map.getZoom(),unit=1/(512*2**zoom),pad=(B.x-A.x)*.3,inV=(x:number,y:number)=>x>A.x-pad&&x<B.x+pad&&y>B.y-pad&&y<A.y+pad;
  cityViaduct.levelsOf();   // 높이를 먼저 맞춰 둔다(stationH 가 늦게 다시 셈하면 세대 값이 바뀐다)
  const key=[A.x,A.y,B.x,B.y,zoom,m,X,rectsV,stationRects.size,cityViaduct.levelsVersion,cityViaduct.V];
  if(!xrayPlat||xrayPlat.key.some((v,i)=>v!==key[i]))xrayPlat={key,out:xrayPlatforms(X,inV,m,unit).concat(xrayThrough(X,inV,m,unit,zoom))};
  const out=[...xrayPlat.out];
  if(X.trains&&trainsEnabled)xrayTrains(X,out,inV,m,unit,zoom);
  return out}
// 지도를 미는 동안 프레임마다 화면 밖 승강장까지 훑는다: 두 끝 좌표는 승강장 자료(r)에 적어 두고 쓴다 — 승강장을 다시 지으면 r 이 새것이라 같이 버려진다
function xrayPlatforms(X:XrayPack,inV:(x:number,y:number)=>boolean,m:number,unit:number){
  const out:XrayBox[]=[];
  for(const [k,r] of stationRects){const c=r.coords,i=k.lastIndexOf(':'),line=k.slice(0,i),id=+k.slice(i+1);
    const [P,Q]=r.ends??=[maplibregl.MercatorCoordinate.fromLngLat(c[0]!),maplibregl.MercatorCoordinate.fromLngLat(c[c.length-1]!)],cx=(P.x+Q.x)/2,cy=(P.y+Q.y)/2;if(!inV(cx,cy))continue;
    const h=cityViaduct.stationH(line,id)*m,box={z0:h-X.platformBelowM*m,z1:h+X.platformAboveM*m,w:(Math.max(r.widthM||0,10)/2+X.platformMarginM)*m+Math.abs(r.offset||0)*unit,m};
    if(r.center&&c.length>2){   // 리본(선로 따라 휜 승강장): 호를 고르게 pieceM 이하 조각으로 — 건물 층이 조각을 다시 자르지 않게(곧은 막대와 같은 조각 수)
      let ribbon=r.ribbon;if(!ribbon){const M=c.map(q=>maplibregl.MercatorCoordinate.fromLngLat(q)),cum=[0];for(let j=1;j<M.length;j++)cum.push(cum[j-1]!+Math.hypot(M[j]!.x-M[j-1]!.x,M[j]!.y-M[j-1]!.y));ribbon=r.ribbon={M,cum}}
      const {M,cum}=ribbon;
      const total=cum.at(-1)!,n=Math.max(1,Math.ceil(total/((X.pieceM||30)*m*.98)));let j=1;
      const at=(s:number):[number,number]=>{while(j<M.length-1&&cum[j]!<s)j++;const A=M[j-1]!,B=M[j]!,u=Math.max(0,Math.min(1,(s-cum[j-1]!)/((cum[j]!-cum[j-1]!)||1)));return [A.x+(B.x-A.x)*u,A.y+(B.y-A.y)*u]};
      let a=at(0);for(let i=1;i<=n;i++){const b=at(total*i/n);out.push({id:'s'+k+':'+i,ax:a[0],ay:a[1],bx:b[0],by:b[1],...box});a=b}
      continue}
    const dx=Q.x-P.x,dy=Q.y-P.y,d=Math.hypot(dx,dy)||1e-12,L=Math.max(20*m,d*Math.max(.1,Math.min(1,r.plat||1)))/2;
    out.push({id:'s'+k,ax:cx-dx/d*L,ay:cy-dy/d*L,bx:cx+dx/d*L,by:cy+dy/d*L,...box})}
  return out}
// 고가가 지나는 건물(city/through_buildings — 낙원상가 같은 관통 건물): 그 안을 지나는 고가 길도 상자로 — 지붕 · 앞벽이 고가를 덮던 것을 유리로 비친다
// (2026-12-13 사용자 「5호선 고가가 낙원상가에 가림」). 높이는 고가 바닥 밑 ~ 열차 지붕 위, 폭은 상판(두 줄 차로 + 열차 폭) + 승강장 여백
const xrayPaths=new WeakMap<object,Merc[]>();   // 관통 건물 길의 지도 좌표 — 미는 동안 프레임마다 다시 바꾸지 않는다(자료는 안 바뀐다)
function xrayThrough(X:XrayPack,inV:(x:number,y:number)=>boolean,m:number,unit:number,zoom:number){
  const out:XrayBox[]=[],T=cityBuildings!.through,seen=new Set<object>();if(!T)return out;
  const bodyPx=trainBodyPx(zoom),lane=cityViaduct.train(zoom,bodyPx).lanePx,w=X.platformMarginM*m+(lane+bodyPx)*unit;
  let n=0;for(const list of [...T.byId.values(),...T.byRing.values()])for(const e of list){if(seen.has(e)||!e.path)continue;seen.add(e);n++;
    let P=xrayPaths.get(e.path);if(!P)xrayPaths.set(e.path,P=e.path.map(q=>maplibregl.MercatorCoordinate.fromLngLat(q)));if(!P.some(q=>inV(q.x,q.y)))continue;
    for(let i=1;i<P.length;i++){const A=P[i-1]!,B=P[i]!;out.push({id:'h'+n+':'+i,ax:A.x,ay:A.y,bx:B.x,by:B.y,z0:(e.railM-X.trainBelowM)*m,z1:(e.railM+X.trainAboveM)*m,w,m})}}
  return out}
// 열차: 가운데 자리는 간격 맞추기 · 열차 층과 같이 쓰고(trainMid), 두 역 상자가 화면 여백 밖인 열차는 자리를 셈하지 않는다(nearBox)
function xrayTrains(X:XrayPack,out:XrayBox[],inV:(x:number,y:number)=>boolean,m:number,unit:number,zoom:number){
  const bodyPx=trainBodyPx(zoom),lane=cityViaduct.train(zoom,bodyPx).lanePx;
  // 미리 거르기는 간격 맞추기 상자(한 화면 · 1 km 여백 — trainPose 가 방금 맞춤)로: 두 역 사각형은 휜 선로를 다 못 덮어 좁은 상자면 화면 안 열차가 빠진다
  for(const plan of planner.plans){const pose=trainPose(plan);if(!nearBox(plan,pose.dist,spacedBox)||!routeTrainShown(plan,pose.dist))continue;const q=trainMid(plan,pose.dist);if(!inV(q.x,q.y))continue;   // 길찾기에 숨긴 열차는 건물 뒤 비침도 없다
    const half=(trainIcon()?bodyPx*TRAIN_ICON_RATIO*unit:Math.max(plan.cars*plan.carMetres*m,TRAIN_MIN_PX*unit))/2,a=trackPoint(plan,pose.dist-half),e=trackPoint(plan,pose.dist+half);
    out.push({id:'t'+plan.id,ax:a.x,ay:a.y,bx:e.x,by:e.y,z0:q.h-X.trainBelowM*m,z1:q.h+X.trainAboveM*m,w:X.trainHalfWidthM*m+(Math.abs(q.off||0)+lane+bodyPx)*unit,m})}}
// 켬 · 끔: 휴대폰 끔 · 컴퓨터 켬. 주소 #prebuild · #noprebuild 가 먼저, 이 기기에 고른 값은 개발자 회원만 따른다(메뉴 「개발 도구」 — 2026-12-29 사용자)
// (덕배 2026-10-12: 몇 분 쓰니 손가락이 뜨거울 만큼 발열 — 원인 확정 전, 버튼으로 껐다 켰다 비교)
// devTools: 개발자 회원으로 확인됐나(아래 devToolsFor) — 회원 답이 오기 전 · 로그아웃 뒤에는 일반 사용자와 같다
let devTools=false,prebuildOn:boolean|null=null;
const prebuildWant=()=>prebuildOn??=prebuildStart({developer:devTools,saved:prefs.get('prebuild'),hash:location.hash,phone:PHONE});
function prebuildCity(){if(prebuildWant()&&cityBuildings&&!cityOn()&&modeCtl.settings().map.buildings3d&&!document.hidden&&cityBuildings.basePack===modes.settings('simcity').city.pack)cityBuildings.prebuild(map)}   // (기본 모드 팩 = 심시티 팩: 다르면 짓지 않는다)
let heritageFilterOn:boolean|undefined;
function syncCity(){if(ready)setBuildingKind(map,modeCtl.settings().map.buildings);   // 지도 건물 자료: 모드 설정 map.buildings(국토부 · OpenFreeMap) — 바뀌면 source 를 갈아 끼운다(도시 건물은 타일 관리자가 바뀐 걸 보고 다시 짓는다)
  if(!ready||!cityBuildings)return;if(cityOn()&&!map.getLayer('city-buildings'))map.addLayer(cityBuildings,map.getLayer('station-names')?'station-names':undefined);
  placeShopLabels();syncRoofLabels();
  // 문화유산 모델: 기본 모드는 도시를 미리 짓는 중이라 심시티 설정을 따른다(바꿔 끼울 때 다시 짓지 않게)
  const heritage=!!(cityOn()?modeCtl.settings():modes.settings('simcity')).city.heritage;
  const lowRise=modeCtl.settings().map.buildings==='kr'?modeCtl.settings().city.lowRise:null;   // 저층 늦게 보이기는 국토부 건물(촘촘)일 때만
  cityBuildings.set({on:cityOn(),tone:modeCtl.settings().city.tone,theme:effectiveTheme(),pack:cityPack(),heritage,night:{lights:nightNow().lights},lowRise,passageLift:true,xray:modeCtl.settings().city.xray});
  const filterOn=!!modeCtl.settings().city.heritage;   // 지도 건물 층도 같은 자리를 비운다
  if(filterOn!==heritageFilterOn){heritageFilterOn=filterOn;for(const id of ['bm-bld','bm-bld3d'])if(map.getLayer(id))map.setFilter(id,(filterOn?monumentBuildingFilter():null) as never)}
  syncNightBloom();
}
// 가게 · 큰 곳 이름표(map/layers.mts — 기본 모드는 반투명 3D 건물 위): 도시 모드에선 도시 건물(불투명) 아래로 내려 건물 뒤 · 안 이름이 가려지게 하고, 나가면 bm-bld3d 바로 위로 되돌린다
// (2026-12-10 사용자 「건물에 가려져야할 건물이름들이 다 노출」 — #324 가 이름표를 맨 위로 올려 도시 건물 위에 그려졌다). 이미 그 자리면 옮기지 않는다
function placeShopLabels(){if(!map.getLayer('bm-label-shop')||!map.getLayer('bm-label-poi'))return;const order=map.getLayersOrder(),city=cityOn()&&order.includes('city-buildings');
  const placed=city?order.indexOf('bm-label-poi')<order.indexOf('city-buildings'):order.indexOf('bm-label-shop')>order.indexOf('bm-bld3d');
  if(placed)return;const before=city?'city-buildings':order[order.indexOf('bm-bld3d')+1];
  for(const id of [BUILDING_NAME_LAYER,'bm-label-shop-kr','bm-label-shop','bm-label-poi'])if(map.getLayer(id))map.moveLayer(id,before)}   // 건물 이름 → 가게 → 큰 곳 차례 그대로(위가 먼저 자리를 잡는다)
// 심시티 지붕 이름표(city/roof_labels.mts — 모드 코드와 같이 온다): 국토부 건물(map.buildings 'kr')인 도시 모드에서만 위 세 층 대신 지붕 높이에 그린다.
// 다른 도시 모드(OSM 건물)는 위처럼 도시 건물 밑 그대로. 캔버스는 열차 캔버스 바로 앞(trainCanvas — 열차 · 고가 노선이 이름표를 덮는다 · 열차 층이 지도에 붙은 뒤에 생긴다)
let roofLabels:import('./city/roof_labels.mts').RoofLabels|null=null,trainCanvas:HTMLCanvasElement|null=null;
const roofPoiText=(props:Record<string,unknown>)=>{const code=lang();if(code!=='ko')return typeof props.label==='string'?props.label:null;   // 지도 층 글과 같은 규칙(map/layers.mts — 외국어는 bm-poi-latin · bm-shop-latin 의 label)
  if(typeof props.kind==='string')return shopName(props);   // 공공 상가정보 가게: 상호 + 지점(map/shops.mts)
  for(const key of [...placeNameKeys(code),'name']){const value=props[key];if(typeof value==='string'&&value)return value}return null};
function syncRoofLabels(){
  const want=cityOn()&&modeCtl.settings().map.buildings==='kr'&&map.getLayersOrder().includes('city-buildings');
  if(want&&!roofLabels&&RoofLabels&&trainCanvas)roofLabels=new RoofLabels({map,phone:PHONE,before:trainCanvas,poiText:roofPoiText,poiKind,
    heights:()=>{const pack=cityPack() as {classification?:{minimumHeightM?:number;missingHeightM?:number};village?:{squeeze?:{aboveM:number;ratio:number}|null}|null}|null,C=pack?.classification;return {minH:C?.minimumHeightM??3,missingH:C?.missingHeightM??9,squeeze:pack?.village?.squeeze}},   // 도시 메시와 같은 기본값(city/mesh.mts)
    lowRise:()=>modeCtl.settings().city.lowRise,turning:turningNow,away:()=>placesAway});
  roofLabels?.set(want);
}
// 도시 모드 밤 빛(팩 night — web/modes/basic/city.mts): ① 불빛 다시 맞추기(lights) ② 빛 번짐(bloom, 휴대폰은 팩 night.bloom.phone 일 때만) ③ 바닥 빛(ground).
// 다크 테마 · 도시 모드에서만 켜진다. nightLook 은 점검 창구(window.__subwayWebGL.setNightLook)로 하나씩 끄고 켜는 스위치(시안 비교) — 평소엔 다 켬
const nightLook={lights:true,bloom:true,ground:true,bloomTune:null as NightPack['bloom']};   // bloomTune: 점검용 번짐 값 덮어쓰기({strength, threshold …})
function nightNow(){const N=cityPack()?.night,on=!!N&&cityOn()&&effectiveTheme()==='dark';return {lights:on&&nightLook.lights&&!!N.lights,ground:on&&nightLook.ground&&!!N.ground,bloom:on&&nightLook.bloom&&!!N.bloom&&(!PHONE||N.bloom.phone===true),N}}
// 지도 캔버스의 빛 번짐: 도시 건물(창 · 간판)과 바닥 빛 위, 역 이름표 · 글자 아래의 custom layer. 열차 캔버스는 overlay 가 따로 번지게 한다
const mapBloom:FxLayer<import('./city/bloom.mts').NightBloom>={id:'city-night-bloom',type:'custom',renderingMode:'2d',fx:null,
  onAdd(m,gl){this.gl=gl},onRemove(m,gl){this.fx?.dispose(gl as WebGL2RenderingContext);this.fx=null},
  render(gl){const n=nightNow();if(!n.bloom||!NightBloom)return;if(!this.fx){this.fx=new NightBloom();this.fx.init(gl)}const B={...n.N!.bloom,...nightLook.bloomTune};this.fx.render(gl,{strength:B.strength,threshold:B.threshold,knee:B.knee,levels:B.levels,tint:hexRgb01(B.tint||'#FFFFFF')})}};
const hexRgb01=(h:string)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
function syncNightBloom(){if(!ready)return;const on=nightNow().bloom&&!!map.getLayer('city-buildings');
  if(on&&!map.getLayer('city-night-bloom'))map.addLayer(mapBloom,map.getLayer('station-names')?'station-names':undefined);else if(!on&&map.getLayer('city-night-bloom'))map.removeLayer('city-night-bloom')}   // 나가면 GL 을 치운다(onRemove)
function setNightLook(o:Partial<typeof nightLook>|null){Object.assign(nightLook,o||{});applyTheme();map.triggerRepaint();return {...nightLook}}
const cityViaduct=new CityViaduct({pack:CITY_STYLE as unknown as CityPack,net:{paths,colors,geom,offset:edgeOffset,bodyPx:z=>trainBodyPx(z),get byId(){return byId},get rects(){return stationRects},get exits(){return exits}}});   // city-life: 심시티 고가 — on the mode's track (geom: the real one, or a tunnel stretch moved onto its street), drawn in drawTrains; trackPoint lifts the trains onto it (heightAt: the stations' levels and the ramps between); exits: the stairs down to them
const coasterGeo=createCoasterGeometry({maplibregl,paths,byId,cityViaduct,edgeGeom,geom,cityGeom,withCum,metresBetween,smooth,onFresh:()=>{coasterMotion.clear();coasterTrack.stale=true}});   // 롤코 길 · 언덕 · 건물 높이(높이가 바뀌면 주행 시간 · 선로도 다시)
const {coasterPath,rolled,CORK_HEART,coasterProfile,coasterAt,coasterGaps,coasterRises,inversion,loopD,corkOf,loadCoasterBuildings}=coasterGeo;
const warpNow=()=>modeCtl.warpNow();   // 롤코 배속으로 앞서 달린 시간(s)
// Loops and corkscrews are landmarks, not the rule (on half the edges each they all looked alike): along each line, in
// order, an edge may take one (not both) once INV_GAP m have passed since the last — a loop by chance INV_LOOP, else a
// corkscrew by INV_CORK. Chosen once per edge, the first line through it deciding; 'loop', 'cork' or ''.
const coasterMotion=createCoasterMotion({geom,coasterAt,isCoaster:()=>modeCtl.settings().track.kind==='coaster'});const {ridePace,toRide,fromRide}=coasterMotion;   // 롤코 주행 속도 · 탄 거리
// Where the middle of the train is, as a distance (mercator units) along plan.seq: the feed's prediction (rawPose), but
// never into the train ahead on the same track. Two reports a moment apart put trains on top of each other (2호선 2083
// leaving 잠실나루 and 6085 coming in 2 s later, 2026-10-03; a train held at its next platform after fresh data meets the
// one standing there): the one behind waits TRAIN_GAP_M back, as at a signal. Same line, direction and express or not
// (an express passes a local at a station). Worked out for all the trains at once, at most every 10 ms.
// 화면 근처(상자 + 한 화면 폭, 적어도 SPACE_NEAR_M)의 열차끼리만 맞춘다 — 멀리 있는 열차는 예측 그대로(그리지 않으니 선로 위 자리를 셈하지 않는다).
// 앞 열차가 여백 밖이면 이 열차가 화면에 보일 만큼 가깝지 않다.
const TRAIN_GAP_M=20,SPACE_NEAR_M=1000,spaced=new Map<RuntimePlan,Pose>();let spacedAt=-1e9,spacedFor:RuntimePlan[]|null=null;
function trainPose(p:RuntimePlan):Pose{const now=clock(),plans=planner.plans;if((now===planner.frameClock?now!==spacedAt:now-spacedAt>10)||spacedFor!==plans){spaceTrains();spacedAt=now;spacedFor=plans}return spaced.get(p)||rawPose(p)}
// 이번 차례 열차 가운데 자리(trackPoint(열차, 자세 거리)): 간격 맞추기 · x-ray · 열차 층이 같은 거리로 묻는 것을 한 번만 셈한다(간격을 다시 맞출 때 비운다 · 받은 쪽은 고치지 않는다)
const midAt=new Map<RuntimePlan,{d:number;q:TrackPt}>();
function trainMid(p:RuntimePlan,dist:number):TrackPt{const c=midAt.get(p);if(c&&c.d===dist)return c.q;const q=trackPoint(p,dist);midAt.set(p,{d:dist,q});return q}
// 열차가 상자(mercator [x0, y0, x1, y1]) 근처일 수 있나: 지금 달리는 두 역을 잇는 사각형으로 본다(trackPoint 없이 — 선로가 휘는 만큼은 상자 여백이 덮는다)
function nearBox(p:RuntimePlan,dist:number,box:readonly number[]):boolean{
  const {seq,cum}=p;let i=0;while(i<seq.length-2&&cum[i+1]!<dist)i++;
  const a=mercStop(p.t.line,seq[i]!),b=seq.length>1?mercStop(p.t.line,seq[i+1]!):a;
  return !(Math.max(a.x,b.x)<box[0]!||Math.min(a.x,b.x)>box[2]!||Math.max(a.y,b.y)<box[1]!||Math.min(a.y,b.y)>box[3]!)}
let spacedBox:number[]=[-Infinity,-Infinity,Infinity,Infinity];
// 열차 층: 간격 맞추기와 같은 상자 밖 열차는 그리지 않으니 자리도 셈하지 않는다
const trainNear=(p:RuntimePlan,dist:number)=>nearBox(p,dist,spacedBox);
function spaceBox():number[]{const b=map.getBounds(),A=maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()),B=maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()),pad=Math.max(B.x-A.x,A.y-B.y,SPACE_NEAR_M*A.meterInMercatorCoordinateUnits());return [A.x-pad,B.y-pad,B.x+pad,A.y+pad]}
function spaceTrains(){
  spaced.clear();midAt.clear();const groups=new Map<string,Spaced[]>(),at=(e:Spaced)=>{const q=trainMid(e.p,e.pose.dist);e.x=q.x;e.y=q.y;e.f=q.f},box=spacedBox=spaceBox(),now=planner.now();   // 시각은 한 번만 잰다(열차마다 재면 그 값이 셈의 반 남짓)
  for(const p of planner.plans){const pose=rawPose(p,now);spaced.set(p,pose);if(p.seq.length<2||!nearBox(p,pose.dist,box))continue;
    const m=mercStop(p.t.line,p.seq[0]!).meterInMercatorCoordinateUnits(),k=`${p.t.line}|${p.t.direction}|${p.t.express?1:0}`,e={p,pose,half:p.cars*p.carMetres*m/2,m} as Spaced;at(e);
    if(!groups.has(k))groups.set(k,[]);groups.get(k)!.push(e)}
  for(const g of groups.values())if(g.length>1)for(let pass=0;pass<2;pass++)for(const a of g)for(const b of g){if(a===b)continue;
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),need=a.half+b.half+TRAIN_GAP_M*a.m;if(d>=need)continue;
    const ahead=dx*(a.f[0]!+b.f[0]!)+dy*(a.f[1]!+b.f[1]!);if(ahead<0||ahead===0&&a.p.id<b.p.id)continue;   // b is not in front of a
    a.pose={...a.pose,dist:Math.max(0,a.pose.dist-(need-d))};at(a);spaced.set(a.p,a.pose)}
}
// 열차가 그 역을 떠날 때(ms — rawPose 와 같은 단계 시각: 받은 때부터 지난 초 + lead. 예측 단계에 그 역을 떠나는 칸이 없으면 null) — 타고 가기 내림 준비 알림(ui/ride_along)
function trainLeaves(p:RuntimePlan,id:number):number|null{let at=-(age(p.t.receivedAt)+p.lead);for(const x of p.phases){if(x.from.id===id&&x.to!==x.from)return Date.now()+at*1000;if(!Number.isFinite(x.dur))return null;at+=x.dur}return null}
function rawPose(p:RuntimePlan,now?:number):Pose{
  const S=modeCtl.settings();let el=age(p.t.receivedAt,now)+p.lead+(S.trains.timeWarp?warpNow():0),ph=p.phases[p.phases.length-1]!;
  for(const x of p.phases){if(el<x.dur){ph=x;break}el-=x.dur}
  const u=ph.dur===Infinity?1:Math.min(1,el/ph.dur),e=ph.ease==='both'||(ph.ease as unknown)===true?smooth(u):ph.ease==='in'?u*u:ph.ease==='out'?1-(1-u)*(1-u):u,k=S.track.kind==='coaster'&&ph.from!==ph.to?ridePace(p.t.line,ph.from.id,ph.to.id,ph.k0,ph.k1,e):ph.k0+(ph.k1-ph.k0)*e;
  const i=Math.max(0,p.seq.indexOf(ph.from)),len=(p.cum[i+1]??p.cum[i]!)-p.cum[i]!;
  const dist=p.cum[i]!+len*(ph.from===ph.to?0:k),moving=ph.k0!==ph.k1;
  // After fresh data (see replacePlans): never back up — wait where the train was drawn until the
  // new prediction passes it; a forward correction is run along the track instead of jumped.
  if(p.hold!=null){
    // ahead of fresh data: run on to the station it was heading for and wait at the platform there
    // (standing still between stations looked broken), then go on once the prediction catches up
    let at=p.hold,creeping=false;
    if(p.creep){const w=(clock()-p.creep.at)/p.creep.ms;if(w<1){at=p.creep.from+(p.hold-p.creep.from)*(p.creep.linear?w:1-(1-w)*(1-w));creeping=true}else p.creep=null}
    if(dist<p.hold)return dist>at?{dist,moving}:{dist:at,moving:creeping};   // 느리게 가는 중에 예측이 앞지르면 예측을 탄다(replacePlans CREEP_MPS)
    if(creeping&&at<dist&&!p.creep!.linear)p.glide={c:catchup((dist-at)/mercStop(p.t.line,p.seq[0]!).meterInMercatorCoordinateUnits()),at:clock()};
    p.hold=null;p.creep=null;
  }
  // 따라잡는 중: 예측보다 남은 차이(m)만큼 뒤에 그려요. 차이는 원래 주행 위에 더한 속도(상한 CATCHUP_MPS)로 줄어요.
  if(p.glide){const g=catchupAt(p.glide.c,(clock()-p.glide.at)/1000);if(!g.done)return {dist:Math.max(0,dist-g.left*mercStop(p.t.line,p.seq[0]!).meterInMercatorCoordinateUnits()),moving:true};p.glide=null}
  // stand: at a stop — s into it, how long it lasts and which station
  return {dist,moving,stand:!moving&&ph.dur!==Infinity?{t:el,dur:ph.dur,st:ph.k0===0?ph.from:ph.to}:null};
}
// Point on the track `dist` along plan.seq (clamped to its ends), with heading and lateral offset.
// Trains keep to the right of their travel direction (Korean right-hand running): looking along
// the 상행 direction, 상행 trains are right of the line and 하행 trains left of it.
function trackPoint(p:RuntimePlan,dist:number):TrackPt{
  const {seq,cum}=p,line=p.t.line,kind=modeCtl.settings().track.kind;
  if(seq.length<2&&kind==='ground'){
    const s=seq[0]!,{prev,next}=platformNeighbours(line,s),n=next||prev;
    if(n){const q=next?along(line,s,n,0):along(line,n,s,1);return {...q,r:[-q.f[1],q.f[0]],off:0,h:0,roll:0}}
  }
  if(seq.length<2){const m=mercStop(line,seq[0]!);return {x:m.x,y:m.y,f:[0,-1],r:[1,0],off:0,h:kind==='ground'||(kind==='coaster'&&!coasterRaised())?0:cityViaduct.stationH(line,seq[0]!.id)*m.meterInMercatorCoordinateUnits()}}   // city-life: 심시티 — on the viaduct, at this station's level (롤코는 선로가 솟아 보이는 줌에서만)
  const end=cum[cum.length-1]!,d=Math.max(0,Math.min(end,dist)),over=dist-d; // beyond either end: extend straight
  let i=0;while(i<seq.length-2&&cum[i+1]!<d)i++;
  const a=seq[i]!,b=seq[i+1]!,len=(cum[i+1]!-cum[i]!)||1;let k=(d-cum[i]!)/len,h=0,ox=0,oy=0,roll=0;const fw=a.id<b.id?1:-1;
  if(kind==='coaster'){const lo=Math.min(a.id,b.id),hi=Math.max(a.id,b.id),g=geom(line,lo,hi),[sg,hh,,ro,,sx,sy]=coasterAt(line,lo,hi,(fw>0?k:1-k)*g.total),q=g.total?sg/g.total:0;if(coasterRaised()){h=hh;ox=sx;oy=sy;roll=ro*fw}k=fw>0?q:1-q}   // on the coaster: its ground point, height, and the corkscrew's swing and roll (the way it runs) — 띠를 안 그리는 줌에서는 바닥 점만
  const pt=along(line,a,b,k),f=pt.f,r:[number,number]=[-f[1],f[0]],x=pt.x+f[0]*over+ox,y=pt.y+f[1]*over+oy;
  // Shared-track slot changes at stations; ease it over ~60 m either side instead of jumping.
  const o=(j:number)=>edgeOffset(line,seq[j]!.id,seq[j+1]!.id)*(seq[j]!.id<seq[j+1]!.id?1:-1),B=60*(p.m??=mercStop(line,seq[0]!).meterInMercatorCoordinateUnits());
  let off=o(i);
  if(i>0&&d-cum[i]!<B)off+=(o(i-1)-off)*.5*(1-(d-cum[i]!)/B);
  else if(i<seq.length-2&&cum[i+1]!-d<B)off+=(o(i+1)-off)*.5*(1-(cum[i+1]!-d)/B);
  if(kind==='ground')off=0;   // 기본 화면 경로에 기존 공유 선로 간격이 들어 있어요.
  if(kind==='viaduct')h=cityViaduct.heightAt(line,a.id,b.id,k)*p.m;   // city-life: 심시티 — the trains run on the viaduct's deck: its rail height here (the station's level, or the ramp between two), in mercator units
  return {x,y,f,r,off,h,roll};
}
// 롤코 선로가 솟아 보이나: 선로 띠는 고가 상판이 나오는 줌(고가 팩 lod.deck[0])부터만 그린다(modes/coaster/track.mts render). 그보다 멀면 바탕의 가는 노선 줄뿐이라
// 열차도 그 줄 위에 붙인다(높이 · 옆 흔들림 · 뒤집힘 0 — 그림자는 같은 꼭짓점을 바닥에 눌러 그리니 저절로 붙는다). 줌을 넘는 순간 띠와 열차가 같은 장에 한 번에 올라온다
// (걸쳐서 올리면 띠 없는 줌에서 열차가 다시 뜬다 — 2026-12-26 찍어 봄). 탄 동안(1인칭)은 줌과 상관없이 늘 솟은 선로
function coasterRaised():boolean{return map.getZoom()>=cityViaduct.deckFrom()||!!rider.ride}
const lastPose=new Map<string,{x:number;y:number}>(),BLEND_MS=1200;

// Train body width and lane offset in screen px, shared by the train layer, roof numbers,
// destination tags and click picking.
// 가까이(z16→17) 볼 때는 화면 폭 대신 실제에 가까운 폭(TRAIN_CLOSE_M, 실제 약 3.1 m 의 1.5배)으로 줄여 간다 — 모든 모드 공통.
// 크게 그린 열차(z17 에서 13 m)가 출구 · 보도를 덮던 문제(중화 7호선, 2026-10-05). z16 이하는 그대로.
const TRAIN_CLOSE_M=4.6,TRAIN_CLOSE_ZOOM=[16,17],pxPerMetre=(z:number)=>512*2**z/(40075016.686*Math.cos(37.5*Math.PI/180));
const farBodyPx=(z:number)=>15+13*smooth(Math.max(0,Math.min(1,(z-13)/4)));
// z17 위로는 실제 폭 그대로 — 지도와 같이 커진다(2026-10-10 덕배: 줌 18 위에서 노선 폭이 바뀐다 — 멀리서의 폭 28 px 상한에
// 걸려 z18.5 부터 지도는 커지는데 열차 · 고가 · 수로는 28 px 에 멈춰 상대적으로 가늘어졌다)
const bodyWidthPx=(z:number)=>{const far=farBodyPx(z),k=smooth(Math.max(0,Math.min(1,(z-TRAIN_CLOSE_ZOOM[0]!)/(TRAIN_CLOSE_ZOOM[1]!-TRAIN_CLOSE_ZOOM[0]!))));
  return k<=0?far:far*(TRAIN_CLOSE_M*pxPerMetre(z)/far)**k},TRAIN_MIN_PX=36;   // min on-screen length when zoomed out; 줄어드는 구간은 비율로 이어서 매끄럽게
const TRAIN_ICON_RATIO=2.7;   // 땅 선로 통근 열차: 칸 나눔 없는 캡슐 한 덩어리의 길이 ÷ 몸 폭(운영 낮은 줌 막대 아이콘 — 줌 13 2.4 · 줌 14 3.1 사이) — 그리기 · 고르기 · 건물 비침이 같이 쓴다
const trainIcon=()=>{const S=modeCtl.settings();return S.track.kind==='ground'&&S.trains.look==='commuter'};
const laneOffsetPx=(z:number,body=bodyWidthPx(z))=>(1.5+2.5*Math.max(0,Math.min(1,(z-8)/7)))/2+3.5+body/2;
// on the coaster (always car by car) zoomed out: a slimmer body, so a 20 m car stays longer than wide (≥ 7 px across)
const coasterBodyPx=(z:number)=>Math.min(bodyWidthPx(z),Math.max(7,20*pxPerMetre(z)/1.6));
// 기본 통근 열차(trains.look commuter · 땅 선로): 모든 줌에서 같은 캡슐 한 덩어리(길이 = 폭 × TRAIN_ICON_RATIO)를 크기만 바꿔 그린다
// (2026-11-13 사용자: 운영 낮은 줌처럼 하나만 보이게). 폭은 줌 13 에서 운영과 같은 15 px, 줌 하나 오를 때마다 2^(1/4)배(줌 15 약 21 · 17 약 30 · 19 약 42 px)
// — 실제 크기를 따르지 않는 아이콘이라 가까이서는 실제 열차(10량 200 m)보다 짧다
const commuterBodyPx=(z:number)=>15*2**((z-13)/4);
// 지금 모드의 열차 굵기(trains.body: wide · slim) — 그리기 · 클릭 · 고가 상판 · x-ray 가 같은 값을 쓴다
const trainBodyPx=(z:number)=>{const s=modeCtl.settings();if(s.trains.body==='slim')return coasterBodyPx(z);return s.trains.look==='commuter'&&s.track.kind==='ground'?commuterBodyPx(z):bodyWidthPx(z)};
// 1인칭으로 탈 수 있는지: 공원이 켜져 있고 롤코 길 위(자리 고르기 버튼 · 타기 · 내린 뒤 정보창이 같은 조건)
const canRide=()=>{const S=modeCtl.settings();return S.park.enabled&&S.track.kind==='coaster'};
// 롤코 칸 하나의 틀(fr: 뒤 끝 바닥 가운데, F 앞, R 오른쪽, U 위)과 길이 L(px) — drawTrains 와 1인칭 카메라가 같은 식을 써요.
// P: 탄 거리 → 선로 위 점, tail: 맨 뒤 끝, car: 칸 하나 길이, j: 칸 번호(0 = 맨 뒤), gap: 칸 사이 틈
function coasterCarFrame(P:(d:number)=>FramePt,tail:number,car:number,j:number,n:number,unit:number,bodyPx:number,lanePx:number,gap:number){
  const A=P(tail+j*car+(j?gap/2:0)),B=P(tail+(j+1)*car-(j<n-1?gap/2:0));
  const oa=(A.off+lanePx)*unit,ob=(B.off+lanePx)*unit;A.x+=A.r[0]!*oa;A.y+=A.r[1]!*oa;B.x+=B.r[0]!*ob;B.y+=B.r[1]!*ob;   // each end on its own lane (one normal for both pulled the far end off it on curves)
  const dx=B.x-A.x,dy=B.y-A.y,dz=B.h-A.h,len=Math.hypot(dx,dy,dz);if(len<unit*.1)return null;
  const F=[dx/len,dy/len,dz/len] as [number,number,number],[R,U]=rolled(A.r,F,P(tail+(j+.5)*car).roll||0);   // turned over in a corkscrew, as at its middle (the ends' 2π and 0 averaged to π: upside down under the track)
  const [,U0]=rolled(A.r,F,0),hc=CORK_HEART*bodyPx*unit;   // turned about its own middle (the rails wind round the same line)
  return {fr:[A.x+(U0[0]-U[0])*hc,A.y+(U0[1]-U[1])*hc,A.h+(U0[2]-U[2])*hc,F[0],F[1],F[2],R[0],R[1],R[2],U[0],U[1],U[2]],L:len/unit};
}
// 1인칭 레일 · 침목의 틀: d0..d1(탄 길이, step 간격)마다 차선 가운데의 레일 중심과 틀 — 칸과 같은 식(coasterCarFrame), 코르크스크루에선 같은 축을 돈다
function coasterRailFrames(P:(d:number)=>FramePt,d0:number,d1:number,step:number,unit:number,bodyPx:number,lanePx:number,front=d0,m=1){   // (front · m: 열차 앞 끝의 탄 길이와 1 m — 틀마다 앞 끝에서의 거리 d m)   // (마지막 틀에 end: 레일이 다음 틀로 이어지지 않는다)
  const on=(d:number)=>{const q=P(d),o=(q.off+lanePx)*unit;q.x+=q.r[0]!*o;q.y+=q.r[1]!*o;return q},hc=CORK_HEART*bodyPx*unit,out:RailFrame[]=[];
  let A=on(d0);
  for(let d=d0;d<=d1+1e-12;d+=step){
    const B=on(d+step),dx=B.x-A.x,dy=B.y-A.y,dz=B.h-A.h,len=Math.hypot(dx,dy,dz);
    if(len>unit*.01){const F=[dx/len,dy/len,dz/len] as [number,number,number],[R,U]=rolled(A.r,F,A.roll||0),[,U0]=rolled(A.r,F,0);out.push({p:[A.x+(U0[0]-U[0])*hc,A.y+(U0[1]-U[1])*hc,A.h+(U0[2]-U[2])*hc],F,R,U,d:(d-front)/m})}
    A=B;
  }
  if(out.length)out[out.length-1]!.end=true;
  return out;
}
// 새 자료로 옮겨 그리는 중: 예전 자리에서 미끄러져 오는 양(메르카토르), 끝났으면 null
function blendShift(plan:RuntimePlan,mid:{x:number;y:number}):[number,number]|null{if(!plan.blend)return null;const w=(clock()-plan.blend.at)/BLEND_MS;if(w>=1){plan.blend=null;return null}const e=1-smooth(w);return [(plan.blend.x-mid.x)*e,(plan.blend.y-mid.y)*e]}
const destLabel=(t:LiveTrain)=>{const d=String(t.destination||'');return !d?'':/순환$/.test(d)?tr('{station} 방면(순환)',{station:stationName(d.replace(/순환$/,''))}):tr('{station}행',{station:stationName(d)})};

// ---- train model --------------------------------------------------------------------
const hexRGB=(v:string)=>[parseInt(v.slice(1,3),16)/255,parseInt(v.slice(3,5),16)/255,parseInt(v.slice(5,7),16)/255];

// ---- bottom sheet: station and train details slide up from the bottom of the map -------------
const sheetUI=createBottomSheet({map,maplibregl,planner,trackPoint,trainPose,laneOffsetPx,animFrame,FOLLOW_FPS,trainFrameSoon,fitRoute:bottom=>fitRoute(bottom),
  live:{get frameMs(){return frameMs()},get journey(){return journey},get routeBounds(){return journeyMap.routeBounds},get busLayer(){return busLayer},get rider(){return rider},get rideFollow(){return rideAlong.followingTrain},get stopRide(){return stopRide},get appMode(){return !!appBridge},get appPad(){return appBridge?appPad:null}}});   // 아래 시트 · 따라가기
const {sheet,sheetBody,followBtn,openSheetView,closeSheet,sheetBusy,sheetPad,trainLngLat,follow,followBusStart,followSoon}=sheetUI;
followQuiet=()=>!!(sheetUI.following||sheetUI.followBus);   // 시트 따라가기 동안 이름표 fade 끄기(위 labelFade)
const journeyMap=createJourneyMap({map,maplibregl,colors,byId,cityCoords,stopPos,stationTrack,cityViaduct,sheetPad,journeyCasingPaint,journeyRidePaint,journeyStopPaint,unlockLocation:()=>{headingUp.set(false);unlockLocation()},   // 경로 전체를 보일 때: 지도 돌리기가 켜져 있으면 다음 방향에 지도가 다시 돌아 경로가 화면 밖으로 나갔다
  // 첫 줄 아래 끝: 바로 아래 내 위치 단추 칸이 그보다 2 위에서 시작한다(syung.css — 웹 56+상태 줄 · 앱 --app-row+42). PC 는 단추가 첫 줄 옆이라 작은 값이 나와 기본 여백 90 이 이긴다
  rowEnd:()=>(map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-top-right')?.offsetTop??0)+2,
  live:{get busLayer(){return busLayer},get eventLayer(){return eventLayer},get funLayer(){return funLayer},get crowdLayer(){return crowdLayer},get settings(){return modeCtl.settings()},get stationAlpha(){return stationAlpha},set stationAlpha(v){stationAlpha=v}}});   // 여정 지도 표시
const {rideCoords,showRoute,fitRoute,clearRoute,setSubwayOff,setRouteOpacity,focusRoute}=journeyMap;
// 승차권 경로 지도에서 보기(user/account — 늦게 받는다)와 길찾기 · 버스 노선은 지도의 여정 자리를 같이 쓴다: 한쪽이 그리면 다른 쪽 막대 · 길을 치운다(ticketRouteGone)
let ticketRouteGone:(()=>void)|null=null;
let placeMarker:readonly number[]|null=null;   // 장소 검색에서 고른 곳의 슝 마커(overlay 가 열차 캔버스에 그린다)
let centerPin=false;   // 앱 「지도에서 고르기」: 지도 가운데에 같은 슝 마커(앱 다리 centerPin — 웹은 길게 누름과 같은 「고른 장소」 시트 · placeMarker)
let ticketDesk:(()=>Promise<TicketDesk|undefined>)|null=null,accountDesk:(()=>Promise<AccountDesk|undefined>)|null=null;   // 승차권 등록: 회원 코드를 받은 뒤의 창구(아래 — 늦게 받는다)
const journey=initJourney({stations,showStation:station=>showStationPopup(station as MapStation),setPlaceMarker:spot=>{placeMarker=spot;trainFrameSoon(0)},pickOnMap:true,ticketDesk:async()=>ticketDesk?.(),openSheetView,drawJourney,clearJourney,closeSheet:()=>closeSheet(),map,colors,myLocation:()=>myLocation,locate:locateOnce,button:document.getElementById('routeButton')!,findButton:document.getElementById('findButton')!,showRoute:(...a)=>{ticketRouteGone?.();showRoute(...a);refreshLive()},clearRoute:()=>{ticketRouteGone?.();clearRoute();refreshLive()},rideStart:(plan,toName,fromName)=>rideAlong.start(plan,toName,fromName),shownPlan:()=>{const shown=journeyMap.displayedRoute;return shown&&!shown.busSelection?shown.plan as import('./lib/journey-ui.mts').Plan:null},history:createPlaceHistory(placeHistoryStore()),events:{list:()=>eventLayer?.body?.events??null,load:()=>eventLayer?.load()??Promise.resolve(),open:hit=>openSearchedEvent(hit)},crowd:{nowAt:(lat,lng)=>crowdLayer?.nowAt(lat,lng)??null,arriveAt:(lat,lng,at)=>crowdLayer?.arriveAt(lat,lng,at)??null}});   // 길찾기 노선만 받기 · 다시 전부
addEventListener('storage',event=>{if(event.key===null||event.key===PLACE_HISTORY_KEY)journey.placesChanged()});   // 다른 탭에서 로그아웃하거나 장소를 골랐다
for(const id of ['findButton','routeButton'])document.getElementById(id)!.addEventListener('click',()=>ticketRouteGone?.());   // 검색 · 길찾기 시트를 열면 승차권 길은 지운다
const ticketRoute={show(plan:JourneyPlan,pad?:{bottom:number;right:number}){journey.drop();closeSheet();showRoute(plan,false,false);fitRoute(pad?.bottom??110,pad?.right);refreshLive()},clear(plan:JourneyPlan){if(journeyMap.displayedRoute?.plan===plan){clearRoute();refreshLive()}},onGone(fn:(()=>void)|null){ticketRouteGone=fn}};   // 맞춰 보기는 아래 막대 자리만큼 띄운다(길찾기 막대와 같은 110) · pad: 경로 고르기의 서랍 자리(휴대폰 아래 · 데스크톱 오른쪽)
// ---- 롤코 1인칭: 고른 자리에 앉아 열차를 타요 ----------------------------------------------------
// 열차 정보창의 배치도에서 칸 · 줄 · 좌우를 고르고 타면, 카메라가 그 자리 눈(coaster_first_person.mjs)에서 진행 방향을 보고
// 오르내림 · 루프 · 코르크스크루를 칸과 함께 돌아요. 카메라와 내 열차는 같은 순간의 자리(ride.snap)로 그려 서로 밀리지 않아요.
// 지도를 끌거나 확대하면 · '내리기' · Esc · 롤코 끄기로 내려서 타기 전 카메라로 돌아가요.
const rider=createCoasterRide({map,maplibregl,RIDE_PX,planner,colors,cityViaduct,sheetBody,closeSheet,showTrainPopup:plan=>showTrainPopup(plan),applyTheme,effectiveTheme,coasterBodyPx,TRAIN_MIN_PX,mercStop,trainPose,trackPoint,blendShift,toRide,fromRide,coasterCarFrame,coasterRailFrames,riderState:plan=>riderState(plan),trainLngLat,
  stopFollowing:()=>{sheetUI.easing=false;sheetUI.following=null},isCoaster:canRide,getSheetTrain:()=>sheetUI.sheetTrain,getSleeperM:()=>SLEEPER_M,onRide:state=>{rideSmooth?.use(state.riding);if(state.riding!==ridingNow){ridingNow=state.riding;turnLabels()}appBridge?.rideChanged(state)}});
const {riding,rideRows,startRide,stopRide,rideFrame,rideBar}=rider;
animFrame.push(rideFrame);
// #fps: 실제 기기에서 지도 프레임 — 초당 프레임, 늦은 프레임(20 · 33 ms 넘게) 수, 가장 긴 간격, 지도 한 프레임 · 1인칭 카메라 JS 시간(ms). 서버 캡처로는 잴 수 없어서(2026-10-06 덕배)
// 측정 상자(2026-12-20 10단계): 같은 상자에 방향 값 도착 간격 · 센서 간격(앱이 잼) · 센서→웹 늦음 · 주사율 · 플랫폼 — 안드 · iOS 캡처를 견준다. 앱은 다리 measure 로 켜고 끈다(웹은 #fps)
let fpsBox:HTMLPreElement|null=null,fpsTimer=0,fpsWrapped=false,fpsLast=0;const iv:number[]=[],js:number[]=[],cam:number[]=[],raf:number[]=[];
function showFps(on:boolean){measuring=on;
  if(!on){if(fpsBox)fpsBox.hidden=true;clearInterval(fpsTimer);fpsTimer=0;return}
  if(fpsTimer)return;
  const appMap=document.documentElement.dataset.app==='map';
  if(!fpsBox){const o=fpsBox=document.createElement('pre');o.style.cssText='position:fixed;z-index:99;left:4px;bottom:4px;margin:0;padding:6px 8px;font:11px/1.35 ui-monospace,monospace;background:rgba(0,0,0,.78);color:#fff;border-radius:8px;pointer-events:none;white-space:pre';
    // 앱 지도 모드: 아래는 앱의 길찾기 단추 · 시트 자리라 위로 — 앱의 가게 종류 줄(14~58) 아래, 방향 단추(오른쪽 10 · 폭 44) 왼쪽. 좁으면 줄을 바꾼다
    if(appMap)o.style.cssText+=';bottom:auto;top:68px;left:calc(4px + var(--safe-left));max-width:calc(100% - 66px - var(--safe-left) - var(--safe-right));box-sizing:border-box;white-space:pre-wrap';document.body.append(o)}
  fpsBox.hidden=false;fpsBox.textContent='재는 중…';headingClock.reset();iv.length=js.length=cam.length=raf.length=0;fpsLast=0;
  if(!fpsWrapped){fpsWrapped=true;const r=(map as FpsMap)._render.bind(map);   // 감싸기는 한 번만(껐다 켜도 같은 묶음 — 끈 동안은 쌓지 않고, 켤 때 앞 프레임을 잊는다)
    (map as FpsMap)._render=(...a)=>{if(!fpsTimer)return r(...a);const t=performance.now();if(fpsLast)iv.push(t-fpsLast);fpsLast=t;const x=r(...a);js.push(performance.now()-t);return x};
    animFrame[animFrame.indexOf(rideFrame)]=()=>{const t=performance.now();rideFrame();if(fpsTimer&&rider.ride)cam.push(performance.now()-t)}}
  const o=fpsBox;let shown=performance.now(),rafLast=0;
  const tick=(t:number)=>{if(fpsTimer!==run)return;if(rafLast)raf.push(t-rafLast);rafLast=t;requestAnimationFrame(tick)};   // 주사율: 상자가 켜진 동안만 빈 rAF(그리기 없음)
  const ms=(a:number[])=>a.length?Math.max(...a).toFixed(0):'-',avg=(a:number[])=>a.length?(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1):'-';
  let f0={...frameStats};   // 열차 층 · 이름표 · 이름표 조회 1초당(2026-10-23 덕배: 폰에서 발열 · 배터리 점검)
  fpsTimer=window.setInterval(()=>{const now=performance.now(),s=now-shown;shown=now;const f1={...frameStats},per=(k:keyof typeof frameStats)=>((f1[k]-f0[k])*1000/s).toFixed(0);f0=f1;
    const {gaps,delays}=headingClock.take(),{sensor,hz}=nativeMeasure,fromJs=sensor?.from==='js'?'(JS부터)':'',webHz=refreshHz(raf);
    o.textContent=`${rider.ride?'탑승 중':'지도'} ${(iv.length*1000/s).toFixed(0)} fps · 늦은 프레임 ${iv.filter(x=>x>20).length} / ${iv.filter(x=>x>33).length} · 가장 긴 간격 ${ms(iv)} ms\n지도 JS 평균 ${avg(js)} · 최장 ${ms(js)} ms · 카메라 ${avg(cam)} / ${ms(cam)} ms\n${devicePixelRatio}x(그림 ${map.getPixelRatio()}x) ${innerWidth}×${innerHeight}\n줌 ${map.getZoom().toFixed(2)}`
      +`\n방향 도착 간격 ${gapText(gaps)} · 평균/p90/최대\n센서 간격${fromJs} ${gapText(sensor&&sensor.n?sensor:null)}\n센서→웹${fromJs} p50/p90 ${delayText(delays)}\n주사율 기기 ${hz?hz.toFixed(0):'-'} · 웹 rAF ${webHz?webHz.toFixed(0):'-'} Hz · ${platformName(navigator.userAgent)}`
      +`${cityBuildings?(i=>`\n건물 지음 ${i.built}개 · 짓기 ${(i.buildMs/1000).toFixed(1)} s · 들고 있는 것 ${i.ready}타일 ${(i.bytes/1e6).toFixed(0)} MB · 미리 짓기 ${prebuildWant()?'켬':'끔'}`)(cityBuildings.info()):''}\n열차 층 ${per('trains')} · 이름표 ${per('signs')} · 이름표 조회 ${per('signQueries')} 번/초 · 절전 ${saverOn?'켬':'끔'}`;   // (짓기: Worker 에 맡긴 때부터 받을 때까지의 합 — 발열 비교용, 덕배 2026-10-12)
    if(!appMap)o.style.bottom=`${4+(map.getPadding().bottom||0)}px`;   // 아래 여백(setPadding)이 있으면 그 위에
    iv.length=js.length=cam.length=raf.length=0},1000);
  const run=fpsTimer;requestAnimationFrame(tick)}
if(location.hash.includes('fps'))showFps(true);
map.on('movestart',e=>{if(rider.ride&&e.originalEvent)stopRide(false)});   // 끌기 · 확대 · 돌리기: 사람이 카메라를 잡으면 내려요

const popups=createPopups({map,maplibregl,planner,colors,age,destLabel,trainPose,trackPoint,mercStop,TRAIN_MIN_PX,TRAIN_ICON_RATIO,trainIcon,trainBodyPx,canRide,laneOffsetPx,cityViaduct,seatPickerHTML,seatLabel,rideRows,rider,openSheetView,follow,sheetUI,sheetBody,followBtn,
  live:{trainShown:(p,d)=>routeTrainShown(p,d),get settings(){return modeCtl.settings()},get trainsEnabled(){return trainsEnabled},get subwayOff(){return journeyMap.subwayOff},get exits(){return exits},get feed(){return feed},get crowd(){return crowdLayer}}});   // 열차 · 역 정보창, 열차 고르기, 실시간 알림
const {trainState,riderState,trainNow,showTrainPopup,pickTrain,liveNotice,updateLiveNotice,arrivalText,arrivalRank,showStationPopup}=popups;
// 타고 가기: 걷기 → 기다리기 → 타기 → 도착 카드(지도 위 열차를 누르면 탄 열차 바로잡기 — 같은 노선이면 시트를 열지 않는다)
// devRideLog: 타고 가기 기록기(개발자 회원만 쌓고 보낸다 — 2026-12-01) · rideDeveloper: 개발자 회원인가(웹은 user/account, 앱 지도 모드는 다리 rideLogDeveloper 가 알린다 · Known: 알린 적 있나)
let devRideLog:RideLog|null=null,rideDeveloper=false,rideDeveloperKnown=false;
// 앱 지도 모드의 기록기(2026-12-03 — 240번 못 탐 조사): 앱이 개발자라고 알리면(rideLogDeveloper on) 한 번 만들고 보내기는 앱에(rideLogSend → 앱이 Bearer 로 POST → rideLogSent).
//  웹뷰는 운영에 POST 를 못 하고(CORS 는 GET 만) 앱 토큰은 다리에 싣지 않는다. 가짜 GPS 페이지도 만들고 패널이 켜진 동안 쌓은 사건에 fakeGps:true 를 싣는다 · 401 · 403 이면 떼어 내고 다음 on 에 다시 만든다
let appRideLogAnswered:((id:string,status:number)=>void)|null=null,appRideLogAsked=false;
function appRideLogDeveloper(on:boolean){rideDeveloper=on;rideDeveloperKnown=true;devRideLog?.setDeveloper(on);rideAlong.logReady();const bridge=appBridge;if(!on||appRideLogAsked||!bridge)return;appRideLogAsked=true;
  import('./user/dev_ride_log.mts').then(m=>{const sender=m.bridgeSender((id,events)=>bridge.rideLogSend(id,events));const log=m.browserRideLog(()=>{if(devRideLog===log){devRideLog=null;appRideLogAnswered=null;appRideLogAsked=false}},sender.send,fakeGpsSending);log.setDeveloper(rideDeveloper);appRideLogAnswered=sender.answered;devRideLog=log;rideAlong.logReady()}).catch(()=>{appRideLogAsked=false})}
// 위치 동의 철회(웹 설정 스위치 · 앱 다리 forgetHere): 아직 보내지 않은 개발자 타고 가기 기록의 좌표를 비운다. 기록기가 없으면(아직 안 만듦 · 떼어 냄) 기기에 쌓인 글만
function forgetRideLog(){if(devRideLog)devRideLog.forgetHere();else void import('./user/dev_ride_log.mts').then(m=>devRideLog?devRideLog.forgetHere():m.forgetRideLogHere(rideStore)).catch(()=>{})}
// 타는 동안(도착 전 카드마다) 도착 연기 자료를 미리 받아 둔다(components/ride_arrival warmArrival — 받아 뒀으면 그대로) — 도착 순간에 처음 받다 못 받으면 「슝 도착!」 말풍선으로 떨어졌다(2026-12-04 앱 · 폰 잠금 뒤 앱 속 지도 서버)
// 앱 지도 모드의 타고 가기 카드(←10): 웹 카드는 그리지 않고 글을 앱에 보낸다 — 단 도착(view.arrival)은 웹과 똑같이 지도 속 도착 연기(components/ride_arrival MapArrival · 내 위치 캐릭터 숨김 · 지도 누르면 끝 · 연기 끝 5초 뒤 닫힘)를 웹이 그린다(2026-12-01 사용자 ㉯ — 앱은 rideCard 의 view.arrival 을 보고 제 카드를 숨긴다) · 단추 묶음은 rideAct 가 쓴다 · 내릴 곳 날씨는 웹이 받아(watchSky) 보낸다(늦게 온 옛 자리 답은 버린다)
// 앱 날씨 줄: 내릴 곳이 바뀌면 새로 걸고(lib/ride_info_motion watchSky — 바로 한 번 + 날씨 캐시가 풀리는 때마다) 카드가 그대로여도 다시 받아 보낸다 · 내릴 곳이 없어지면 멈춘다(#170 — 오래 타면 처음 날씨가 「지금」으로 남았다).
//  appSkyTurn: 건 차례 — 모듈을 받는 사이 내릴 곳이 바뀌었으면 옛 차례는 걸지 않는다(같은 곳으로 되돌아와도 둘을 걸지 않게)
let appRideActs:RideCardActionsLike|null=null,appSkyKey='',appSkyTurn=0,appSkyStop=()=>{};
function appRideCard(view:RideCardView|null,actions:RideCardActionsLike){appRideActs=view?actions:null;appBusStops(appStopsLegs);appBridge?.rideCard(view);const spot=view?.info?.sky,key=spot?spot.at.join():'';if(key===appSkyKey)return;appSkyKey=key;appSkyStop();appSkyStop=()=>{};const turn=++appSkyTurn;if(!spot)return;const at=spot.at;void import('./lib/ride_info_motion.mts').then(motion=>{if(appSkyTurn===turn)appSkyStop=motion.watchSky(at,talk=>appBridge?.rideSky(at,talk))}).catch(()=>{if(appSkyTurn===turn)appBridge?.rideSky(at,null)})}
// 앱 공유 버스 정류장(ui/app_bridge rideBusStops — 앱이 위치 공유 본문에 싣는다): 타고 가는 길이 바뀌면 잊고 다시 보낸다 · 버스 구간을 다 알 때까지 카드를 그릴 때 5초에 한 번 다시 본다(같은 값이면 다리가 안 보낸다)
let appStopsLegs:readonly unknown[]|null=null,appStopsDone=false,appStopsAt=0;
const isBusLeg=(leg:unknown)=>!!leg&&(leg as {type?:unknown}).type==='bus';
function appBusStops(legs:readonly unknown[]|null){if(!appBridge)return;const fresh=legs!==appStopsLegs;if(fresh){appStopsLegs=legs;appStopsDone=false;appBridge.rideBusStops(null)}if(!legs||appStopsDone||(!fresh&&Date.now()-appStopsAt<5000))return;appStopsAt=Date.now();
  const stops=legs.map(leg=>isBusLeg(leg)?busLayer?.journeyStops(leg as never)??null:null);appStopsDone=legs.every((leg,at)=>!isBusLeg(leg)||!!stops[at]);appBridge.rideBusStops(stops)}
// 타고 가기 이어 가기(lib/ride_resume): 기기 저장소 — 손대기만 해도 던지는 브라우저면 이어 가기 없이
const rideStore=(()=>{try{return localStorage}catch{return null}})();
// 위치 공유 보내기(ui/ride_share_send — 웹 타고 가기만): 앱 지도 모드는 앱이 보낸다. 로그인 안 했으면 표 안 안내의 [로그인]이 로그인 팝업(user/account askLogin — 늦게 받는다)
const rideShare=appBridge?null:createRideShareSend({fetch:(input,init)=>fetch(input,withLang(init)),store:rideStore,askLogin:message=>{void accountDesk?.().then(desk=>desk?.askLogin(message))},
  share:typeof navigator.share==='function'?data=>navigator.share(data):undefined,copy:navigator.clipboard?text=>navigator.clipboard.writeText(text):undefined,busStops:leg=>busLayer?.journeyStops(leg as never)??null});
// 공유 로그인 안내에서 [로그인]을 눌러 로그인하고 돌아옴(user/account 가 성공이면 syung:login) → 묻는 표를 다시 연다
addEventListener('syung:login',()=>rideShare?.back());
const rideAlong=createRideAlong({trainRenamed:id=>feed.renamed(id),feedFreshAt:()=>feed.freshAt,map,geolocate:geolocate as never,planner,trainPose:trainPose as never,trainLngLat:trainLngLat as never,arrivalRank:arrivalRank as never,byId,animFrame,drawRideCard:(host,view,actions)=>{if(view&&!view.arrival)warmArrival();if(appBridge){appRideCard(view,actions);drawRideCard(host,view?.arrival?view:null,actions,map,arrivalHideMe);return}drawRideCard(host,view,actions,map,arrivalHideMe,rideShare??undefined)},cardPad:()=>appBridge?appPad:null,legState:now=>{appBridge?.rideLeg(now);rideShare?.leg(now)},locationRefused:listener=>{locationRefusedListeners.add(listener)},otherFollow:{active:()=>!!sheetUI.following||!!sheetUI.followBus,stop:()=>sheetUI.stopFollow()},
  look:()=>modeCtl.settings().me?.look,walked:(leg,cut)=>journeyMap.markWalked(leg,cut&&{done:cut.done.map(([x,y])=>[x,y]),rest:cut.rest.map(([x,y])=>[x,y])}),ended:arrived=>{rideShare?.ended(arrived);journey.rideEnded()},detour:()=>{rideShare?.ended(false);journey.fromHere()},reroute:(spot,plan,index)=>journey.reroute(spot,plan,index),exitsOf:id=>(exits[id]||[]).map(([lon,lat]):[number,number]=>[lon,lat]),busStopAt:(leg,spot,share)=>busLayer?.journeyStopAt(leg as never,[spot[0],spot[1]],share)??null,busStops:leg=>busLayer?.journeyStops(leg as never)??null,lineColor:line=>colors[line],
  bus:{board:leg=>busLayer?.journeyBoard(leg as never)??null,arrivals:async(arsId,routeId,routeName)=>busLayer?await busLayer.journeyArrivals(arsId,routeId,routeName):null,approach:(routeId,stopId,skip)=>busLayer?.journeyApproach(routeId,stopId,skip)??null,
    atStop:(vehicleId,stopId)=>busLayer?.journeyAtStop(vehicleId,stopId)??null,ride:(vehicleId,spot,riding)=>{busLayer?.rideWith(vehicleId,spot&&[spot[0],spot[1]]);hideMe(riding)},watch:routeId=>busLayer?.watchRoute(routeId),routeOnly:on=>busLayer?.setRouteOnly(on)},devLog:()=>devRideLog,
  alerts:rideAlertSink(appBridge?list=>appBridge.rideAlerts(list):null),trainLeaves:(p,id)=>trainLeaves(p as RuntimePlan,id),gpsLowPower,quietLabels,infoScreen:rideInfoScreen,   // 타고 가기 알림: 앱이면 다리로(앱이 폰에 예약) · 브라우저면 웹 알림(ui/ride_alerts)
  remember:progress=>{appBusStops(progress?.plan.legs??null);rideShare?.ride(progress&&{...progress,fromName:journey.rideFrom()});saveRide(rideStore,progress&&{...progress,journey:appBridge?null:journey.rideSnapshot()})}});   // 이어 가기: 웹 길찾기 검색도 같이(앱은 앱이 검색한다)
fakeGps?.mount({map,ride:()=>rideAlong.devPlay(),trainAt:id=>{const plan=planner.plans.find(p=>p.id===id);if(!plan)return null;const at=trainLngLat(plan as never) as {lng:number;lat:number};return [at.lng,at.lat]},
  stationAt:id=>{const station=byId.get(id);return station?[station.lon,station.lat]:null},locate:()=>{if((geolocate as unknown as {_watchState:string})._watchState==='OFF')geolocate.trigger()}});   // 가짜 GPS 패널(위 · ?fakegps=1)
// 적어 둔 타고 가기를 지도에 되살린다(경로만 — 맞추지 않고 그린다). 웹은 길찾기 검색도 되살려 같은 경로면 그 경로 그대로(길 다시 찾기가 같은 구간 배열을 찾는다)
function resumeRide(){
  const saved=loadRide(rideStore,Date.now());
  if(!saved)return null;
  const fromJourney=appBridge?null:journey.rideResume(saved.journey);
  const plan=fromJourney&&JSON.stringify(fromJourney.legs)===JSON.stringify(saved.plan.legs)?fromJourney:null;
  if(!plan){if(fromJourney)journey.drop();ticketRouteGone?.();showRoute(saved.plan as JourneyPlan,false,false);refreshLive()}
  return plan?{...saved,plan:plan as typeof saved.plan}:saved;
}
const openTrain=(plan:TrainPlan)=>{if(rideAlong.tapTrain(plan))return;if(appBridge)appBridge.trainTap(plan);else showTrainPopup(plan)};   // 앱 지도 모드: 열차 시트 대신 앱에 알린다

// ---- station labels (DOM markers with box collision) --------------------------------
// Station names sit inside the platform rectangle, turned along it. Where the name is longer than
// the platform on screen, its box (same outline and fill) extends past it so the text still fits.
// They are drawn by a WebGL layer placed *below* the trains, so a train at a station stays visible.
const measure=(()=>{const c=document.createElement('canvas').getContext('2d')!,cache=new Map<string,number>();return (t:string,px:number)=>{const k=px.toFixed(1)+t;let w=cache.get(k);if(w==null){c.font=`700 ${px}px "Noto Sans KR",sans-serif`;w=c.measureText(t).width;cache.set(k,w)}return w}})();
// Screen-space placement of every visible name box (collision-culled), recomputed each frame.
const hexRGB3=(v:string)=>[parseInt(v.slice(1,3),16)/255,parseInt(v.slice(3,5),16)/255,parseInt(v.slice(5,7),16)/255];
// 3D building walls, depth only, for the train canvas: trains behind a building show through it
// as they did when drawn inside the map. Walls alone suffice for things on the ground outside the
// footprints (a ray through a building always crosses one); walls along tile edges lie inside
// the building, so they hide nothing it would not.
// 열차 그리기 · 건물 깊이(web/trains/draw.mjs): 바뀌는 값은 그때그때 읽게 getter 로 넘긴다
// 길찾기 경로를 보는 동안(타고 가기 전 · 승차권 경로 보기도)은 움직이는 열차 · 버스를 모두 숨긴다(2026-12-02 사용자 「전체 경로 보여줄 때 지하철이나 버스 지도에서 보여주는 건 빼자」 · A안 「오키」).
//  경로 선 · 역 · 정류장은 그대로. 타고 가기 동안은 전처럼 내 방향 열차 · 탄 열차(journey trainShown · rideAlong.rideTrain). 버스 노선 고르기(busSelection)는 그 노선 버스가 보인다
function routeBrowsing(){const shown=journeyMap.displayedRoute;return !!shown&&!shown.busSelection&&!rideAlong.active}
function routeTrainShown(plan:TrainPlan,dist:number){return !routeBrowsing()&&journeyMap.trainShown(plan,dist)}
const trainLive:TrainLive={trainShown:(p,d)=>rideAlong.rideTrain(p)||routeTrainShown(p,d),
get coveredFrom(){return drawerCover()},   // 타고 가는 열차는 늘 보인다(ui/ride_along)
get kitReady(){return kitReady},get RideTrack(){return RideTrack},get CoasterTrain(){return CoasterTrain as TrainLive['CoasterTrain']},get TurtleShips(){return TurtleShips as TrainLive['TurtleShips']},get UnitConvoy(){return UnitConvoy as TrainLive['UnitConvoy']},get SkyUnits(){return SkyUnits as unknown as TrainLive['SkyUnits']},unitLength:k=>UNIT_SHAPES[k]?.len??1,get myLocation(){return meHidden?null:(me.shown()||myLocation) as LngLat|null},get trainsEnabled(){return trainsEnabled},get subwayOff(){return journeyMap.subwayOff},get settings(){return modeCtl.settings()},get sunTrainShadow(){return sunTrainShadow},get following(){return sheetUI.following},get easing(){return sheetUI.easing},get rider(){return rider},get rideFollow(){return rideAlong.followingTrain},get ridingAlong(){return rideAlong.active},get riding(){return riding}};
const TrainLayer=trainLayerClass({map,JOSEON_STYLE,planner,trainBodyPx,TRAIN_MIN_PX,TRAIN_ICON_RATIO,cityViaduct,laneOffsetPx,maplibregl,trainPose,trackPoint,trainMid,trainNear,mercStop,blendShift,lastPose,toRide,hexRGB,colors,fromRide,coasterCarFrame,smooth,sunPosition,followSoon,trainFrameSoon,TRAIN_FPS,live:trainLive});
// 지붕 나누기(city/geom)는 첫 화면에서 받지 않고, 내 위치 캐릭터가 건물에 걸쳐 처음 필요할 때 한 번 받는다(못 받으면 벽만으로 가린다)
let roofCut:typeof import('./city/geom.mts').triangulate|null=null,roofCutAsked=false;
const triangulate=()=>{if(!roofCutAsked){roofCutAsked=true;import('./city/geom.mts').then(mod=>{roofCut=mod.triangulate;trainFrameSoon(0)}).catch(()=>{})}return roofCut};
const BuildingDepth=buildingDepthClass({cityOn,map,PHONE,maplibregl,live:trainLive,triangulate});
const exitPillars=new ExitPillars({map,maplibregl,stations,exitCol,colors,hexRGB3,EXIT_MINZOOM,document,getExits:()=>exits,getSelected:()=>selected,getLook:()=>modeCtl.settings().map.exitLook});
// 롤코 선로(modes/coaster/track.mjs)
const coasterTrack=createCoasterTrack({buildCoasterTrackMesh,packCoasterTrack,quadIndex,coasterTrackVertexShader,COASTER_TRACK_FS,map,maplibregl,HOME,paths,byId,colors,geom,coasterProfile,coasterAt,coasterRises,loopD,corkOf,rolled,CORK_HEART,edgeOffset,hexRGB,coasterBodyPx,cityViaduct,PHONE,trainFrameSoon,isCoaster:()=>modeCtl.settings().track.kind==='coaster',isRaised:coasterRaised,getSelected:()=>selected,getJourney:()=>journeyMap.journeyRides()});   // 길찾기 탄 구간: 노선색 · 나머지 물러남
let stationAlpha=1;   // station platforms and names: faded behind a 길찾기 route (focusRoute)
const stationNames=new StationNameLayer({map,maplibregl,stationRects,exitCol,cityViaduct,colors,hexRGB3,stationWidthPx,platformPx,PLATFORM_SCALE,closestPlatformPoint,platformStroke,EXIT_MINZOOM,EXIT_MAX_M,EXIT_PASSAGES,document,matchMedia:q=>matchMedia(q),
  getLabels:()=>stationLabels.list,getSelected:()=>selected,getExits:()=>exits,getStationAlpha:()=>stationAlpha,getTrack:()=>modeCtl.settings().track,getBright:()=>rideAlong.stationIds,getRectsVersion:()=>rectsV});   // city-life: 심시티 — the bars take the buildings' depth there too (see its render)
// 역 이름표(map/labels.mjs): 보이는 역의 이름표 자료와 그 자리. labels 의 주인
const stationLabels=createStationLabels({map,stations,stationRects,colors,getSelected:()=>selected});
const scheduleLabels=stationLabels.schedule;
function rebuildLabels(){stationLabels.rebuild()}
publicWordsReady().then(()=>{if(map.getSource('station-labels'))rebuildLabels()});   // 역 · 노선 외국어 이름 · 공공 자료 글(한국어가 아닐 때 첫 스크립트가 받기 시작) — 받으면 이름표를 그 언어로 다시

function filterLine(line:string){
  if(!ready){pendingLine=line;return}
  selected=line;
  map.setFilter('routes',line==='all'?null:['==',['get','line'],line]);
  for(const id of ['stations','stations-casing'])map.setFilter(id,line==='all'?null:['==',['get','line'],line]);
  rebuildLabels();
  const visible=stations.filter(s=>line==='all'||s.lines.some(x=>x.name===line));
  $('mapTitle').textContent=line==='all'?tr('{n}개 역 노드 전체 보기',{n:stations.length}):tr('{line} · {n}개 역',{line,n:visible.length});
  $('status').textContent=tr('{line} · {n}개 역 위치와 역명을 표시합니다.',{line:line==='all'?tr('전체 노선'):line,n:visible.length});
  feed.reset();planner.clear();lastPose.clear();map.triggerRepaint();
  if(line==='all')map.jumpTo(HOME);
  else{const b=new maplibregl.LngLatBounds();visible.forEach(s=>b.extend([s.lon,s.lat]));map.fitBounds(b,{padding:60,maxZoom:13})}
  refreshLive(true);
}
// 실시간 열차(trains/live_feed.mjs): 받은 기록으로 예측만 다시 세운다
const feed=createLiveFeed({journeyLines:()=>journeyMap.rideLines(),map,stations,destinationLeg:planner.destinationLeg,liveState:liveState!,getSelected:()=>selected,getSheetTrain:()=>sheetUI.sheetTrain,hasPlans:()=>planner.plans.length>0,age,updateLiveNotice,
  onTrains:trains=>{learnDirections(trains);planner.replacePlans(trains.map(planner.planTrain).filter(Boolean) as TrainPlan[]);lastPose.clear();return planner.plans.length},
  onClear:()=>{planner.clear();lastPose.clear();map.triggerRepaint()},onState:appStatus});
function refreshLive(force=false){return feed.refresh(force)}

map.on('load',()=>{
  registerTransitLayers({map,shapesReady,buildLineFeatures,buildStationFeatures,basicRouteCache,rebuildLabels,stationNames,STATION_WIDTH_STOPS,PHONE,signCollisionLayout:signCollisionLayout as TransitDeps['signCollisionLayout'],live:{get track(){return modeCtl.settings().track}}});   // 노선 · 승강장 · 역 이름표 자리(web/map/layers.mjs)
  // trains: their own canvas over the map (see TRAIN_FPS) — web/map/overlay.mjs
  const overlay=createTrainOverlay({map,maplibregl,signTextSize,rider,perspectiveRatio,signRows,drawStationSigns,signBounds,dodgeSign,effectiveTheme,REDUCED,TRAIN_FPS,TrainLayer,BuildingDepth,cityOn,cityXrayTargets,mapPalette:mapPalette as unknown as TrainOverlayDeps['mapPalette'],coasterGeo,coasterTrack,geom,edgeOffset,coasterBodyPx,trainBodyPx,cityViaduct,StaticLayer,createSmoothTarget,CORK_HEART,PHONE,trainFrameSoon,CityLife,CITY_STYLE:CITY_STYLE as unknown as CityPack,cityPack,$,sunPosition,NightLayer,journeyMap,exitPillars,RIDE_ZOOM,nearMatrix,COCKPIT_NEAR_M,AvatarRenderer,avatarScale,AVATAR_MINZOOM,busStopClearM,
    live:{get roofLabels(){return roofLabels},get coveredFrom(){return drawerCover()},get placeMarker(){return placeMarker},get centerPin(){return centerPin},get me(){return me},get meHidden(){return meHidden},get headingUp(){return headingUp.on},get frameStats(){return frameStats},get frameMs(){return frameMs()},get saver(){return saverOn},get trainFrameDue(){return trainTimer?trainAt:Infinity},get LifeUnits(){return LifeUnits},get night(){return nightNow() as TrainOverlayDeps['live']['night']},get bloomTune(){return nightLook.bloomTune},get NightBloom(){return NightBloom},get PixelPalette(){return PixelPalette},get CoasterRidePlacement(){return CoasterRidePlacement},get FestoonLayer(){return FestoonLayer},get RideLayer(){return RideLayer},get busLayer(){return busLayer},get cityBuildings(){return cityBuildings},get cityLandmarks(){return cityLandmarks},get settings(){return modeCtl.settings()},get kitReady(){return kitReady},get sampleRideTracks(){return sampleRideTracks},get selected(){return selected},get stationAlpha(){return stationAlpha},get brightStations(){return rideAlong.stationIds},get drawTrains(){return drawTrains},set drawTrains(v){drawTrains=v},get wallsNow(){return wallsNow},set wallsNow(v){wallsNow=v}}});
  trainCanvas=overlay.trainCanvas;syncRoofLabels();   // 지붕 이름표 캔버스 자리(모드 코드가 먼저 와 있으면 여기서 켠다)
  registerLocationLayers({map,geolocate,dotMaxzoom:AVATAR_MINZOOM,live:{get myLocation(){return myLocation},set myLocation(v){myLocation=v}}});   // 내 위치 점
  // 역 이름표(캔버스 그림)를 눌렀으면 열차보다 역 — 그 아래를 지나는 열차가 먼저 골라지던 것(2026-11-28 사용성 조사 #2). 타고 가기 중엔 지금처럼 역 정보창을 열지 않는다
  const signStation=(point:{x:number,y:number})=>{if(rideAlong.active)return null;const id=overlay.stationSignAt(point);return id==null?null:byId.get(+id)??null};
  const tapStation=(st:MapStation|undefined,lngLat:Parameters<typeof showStationPopup>[1])=>{if(appBridge){if(st)appBridge.stationTap(st)}else showStationPopup(st,lngLat)};
  const buildingShops=shopList=createBuildingShops({map,open:(view,closed)=>{openSheetView(body=>{sheet.classList.add('shops');drawBuildingShops(body,view);return ()=>{sheet.classList.remove('shops');clearBuildingShops(body);closed()}},'place')},sheet,sheetPad,solid:()=>modeCtl.settings().map.buildings3d,dark:()=>effectiveTheme()==='dark',off:()=>eventsOn||funOn,onShown:shown=>appBridge?.shopsShown(shown)});   // 층 거르기: 건물마다 1층 가게 하나 · 건물 · 지하상가 누르면 층별 가게 목록 · 누른 건물은 진하게 칠하고 시트 위로 옮김 · class shops = 가게 시트(머리 노랑 · 앱 지도 모드에서도 보이는 하나뿐인 웹 시트 — syung.css)
  map.on('click',e=>{showCrowdTip(null);if(rider.ride)return;if(map.queryRenderedFeatures(e.point,{layers:['stations','stations-casing']}).length)return;const sign=signStation(e.point);if(sign){tapStation(sign,e.lngLat);return}const pl=pickTrain(e.point);if(pl)openTrain(pl);else if(openEvent(e.point)){}else if(busLayer?.selectAt(e.point,{stops:!rideAlong.active})){if(busLayer.selection?.kind==='bus')followBusStart(busLayer.selection.id)}else if(!centerPin&&!rideAlong.active&&!sheetBusy()&&buildingShops.tap(e.point,e.lngLat)){}else{const view=crowdLayer?.tapAt(e.point),sheetUp=sheet.classList.contains('open');if(!sheetBusy())closeSheet();if(!sheetUp){if(appBridge)appBridge.mapTap();else eventSheet?.fold()}if(view)showCrowdTip({view,lngLat:e.lngLat})}});   // 칠한 혼잡 영역: 역 · 표지 · 열차 · 행사 · 버스 다음(빈 곳 누름처럼 시트는 닫고 말풍선만)   // bus: 누른 버스는 따라간다 · 하는 중인 시트는 빈 곳을 눌러도 둔다   // bus: subway picking keeps priority
  map.on('click','stations',e=>{if(rider.ride)return;const sign=signStation(e.point);if(sign){tapStation(sign,e.lngLat);return}const pl=pickTrain(e.point);if(pl){openTrain(pl);return}if(rideAlong.active)return;   // 타고 가기 중엔 역 정보창을 열지 않는다(열차는 위에서 그대로)
  const p=e.features![0]!.properties;tapStation(byId.get(+p.id),e.lngLat)});
  map.on('mouseenter','stations',()=>map.getCanvas().style.cursor='pointer');
  map.on('mouseleave','stations',()=>map.getCanvas().style.cursor='');
  ready=true;
  // 모드 코드는 첫 화면이 다 뜬 뒤 쉬는 틈에 미리 받아 둔다(모드를 누르면 바로 켜지게)
  map.once('idle',()=>{const go=()=>loadModeKit().then(prebuildCity).catch(()=>{});'requestIdleCallback' in window?requestIdleCallback(go,{timeout:4000}):setTimeout(go,1500)});
  // 도시 건물 미리 짓기(덕배 2026-10-12): 기본 모드에서 지도가 쉴 때마다 지금 보이는 곳의 심시티 · 롤코 건물(같은 팩)을 Worker 로 지어 둔다 —
  // 모드를 누르면 '건물 짓는 중' 없이 바로 올린다. 조선은 다른 팩이라 누를 때 짓는다
  map.on('idle',()=>{if(kitReady)('requestIdleCallback' in window?requestIdleCallback(prebuildCity,{timeout:3000}):setTimeout(prebuildCity,500))});
  // 지도 출처는 펼친 한 줄('ofm' 소스의 © OpenMapTiles © OpenStreetMap)만 — 열차 · 버스 자료 출처는 메뉴 '데이터 출처' 쪽(2026-10-26)
  const credit=new maplibregl.AttributionControl({compact:false});map.addControl(credit,'bottom-left');
  // recompute shadows when the view settles or building tiles arrive (debounced)
  let sunTimer=0;const sunSoon=()=>{clearTimeout(sunTimer);sunTimer=setTimeout(()=>{if(!map.isMoving())updateSun()},400)};   // not mid-pan (as the walls): moveend runs it
  map.on('moveend',sunSoon);map.on('sourcedata',e=>{if(e.sourceId===BUILDING_SOURCE&&e.isSourceLoaded&&e.tile)sunSoon()});
  addBasemap();
  // 서울 실시간 혼잡도 층: 바탕 이름표 · 지하철 선 밑(행사 · 열차 · 역 이름표는 위) · 자료가 있을 때만 그린다(없거나 실패면 층도 글 줄도 없음)
  crowdLayer=createCrowdLayer({map,fetcher:(input,init)=>fetch(typeof input==='string'?serverUrl(input):input,withLang(init)),theme:effectiveTheme(),enabled:crowdOn});
  map.getContainer().append(crowdTip);map.on('move',()=>{if(crowdTipOn)showCrowdTip(crowdTipOn)});map.on('dragstart',()=>showCrowdTip(null));
  // 빈 자리 길게 누름(한 손가락 0.5초 — MapLibre 가 움직임 · 두 손가락이면 취소) · 오른쪽 클릭 → 그 자리 「여기서 출발 · 여기로 도착」 → 길찾기 칸에 주소(ui/map_press.mts)
  // 역 · 역 이름표 · 열차 · 행사 · 버스 · 정류장 위와 타는 중 · 타고 가기 중엔 안 뜬다. 앱 지도 모드는 창 없이 앱에 mapLongPress
  mapPress=createMapPress({blockers:{busy:()=>!!rider.ride||rideAlong.active||centerPin,hitAt:(point:Point)=>map.queryRenderedFeatures(point,{layers:['stations','stations-casing']}).length>0||!!signStation(point)||!!pickTrain(point)||!!eventLayer?.pickAt(point)||!!funLayer?.pickAt(point)||!!busLayer?.hasAt(point)},app:appBridge,choose:at=>journey.pickPoint(at.lat,at.lng)});
  map.on('contextmenu',e=>{showCrowdTip(null);mapPress?.press(e.point,e.lngLat)});
  // 「고른 장소」 시트가 지도에서 고른 자리를 보이는 동안 손으로 지도를 움직이면 핀은 화면 그 자리에 고정 · 멈출 때마다 핀 아래 주소를 다시(ui/map_press.mts createPinFollow).
  // 손 움직임만: originalEvent(끌기 · 두 손가락 · 관성 이동까지 붙는다) — 휠 확대는 MapLibre 가 안 붙여 방금 지도에 휠을 굴렸는지로 본다(2026-12-10 실제 화면 확인) · 마커는 move 에서 옮겨 같은 프레임의 render 가 그린다
  {const pinFollow=createPinFollow({shown:()=>journey.pointShown(),project:at=>map.project([at.lng,at.lat]),unproject:(point:Point)=>{const at=map.unproject(point);return {lat:at.lat,lng:at.lng}},mark:at=>{placeMarker=[at.lng,at.lat]},settle:at=>journey.movePoint(at.lat,at.lng),hold:on=>journey.holdPoint(on)});
    let wheelAt=-Infinity;map.getCanvasContainer().addEventListener('wheel',()=>{wheelAt=performance.now()},{passive:true,capture:true});
    map.on('movestart',e=>pinFollow.start(!!e.originalEvent||performance.now()-wheelAt<250));map.on('move',()=>pinFollow.move());map.on('moveend',()=>pinFollow.end())}
  // 문화행사 층: 역 이름표 밑 · 켜져 있을 때만 받는다(설정에서 켠 이 기기 값 그대로)
  eventLayer=createEventLayer({map,fetcher:(input,init)=>fetch(typeof input==='string'?serverUrl(input):input,withLang(init)),theme:effectiveTheme(),beforeId:'station-labels',onLoad:()=>{if(eventLayer?.body?.events.length)learnPlaces('events',eventLayer.body.events);drawEvents()}});eventLayer.setEnabled(eventsOn);
  // 즐길 곳 층: 행사 층 바로 위 · 켜져 있을 때만 받는다. 줌 15 를 넘나들면 상단 줄의 「확대해서 보기」를 맞춘다
  funLayer=createFunPlaceLayer({map,fetcher:(input,init)=>fetch(typeof input==='string'?serverUrl(input):input,withLang(init)),theme:effectiveTheme(),beforeId:'station-labels',onLoad:()=>{if(funLayer?.body?.places.length)learnPlaces('sights',funLayer.body.places);if(funOn){drawKindBar();if(listTab==='sights')drawEvents()}}});funLayer.setEnabled(funOn);map.on('zoomend',()=>{if(funOn)drawKindBar()});
  drawKindBar();   // 상단 줄(행사 · 가게 종류)
  // bus: below subway lines, using the existing detail sheet and settings controls.
  busLayer=createBusLayer({map,phone:PHONE,fetcher:(input,init)=>fetch(typeof input==='string'?serverUrl(input):input,withLang(init)),frameMs,requestRender:()=>trainFrameSoon(0),vehiclesOff:routeBrowsing,getExitCoordinates:()=>Object.values(exits).flat() as unknown as ReturnType<BusDeps['getExitCoordinates']&{}>,standAt:overlay.standAt,standKey:overlay.standKey,standFree:overlay.standFree,onSelect:view=>{   // bus: redraw only the train canvas; reserve exit pillars
    if(appBridge){sheetUI.following=null;sheetUI.followBus=null;return appBus(view)}   // 앱 지도 모드: 웹 시트 대신 앱에(busTap · busUpdate)
    // 시트 몸통은 화면 조각(bus/sheet_view.tsx)이 그린다 — 다시 그릴 때 시트 안에 초점이 있었으면 옛 innerHTML 때처럼 제목으로(옛 글자는 브라우저가 고쳐 쓴 글자와 늘 달라 정류장 시트는 매번 갈아 끼웠다)
    sheetUI.following=null;sheetUI.followBus=null;sheetUI.sheetTrain=null;followBtn.hidden=true;const token=openSheetView(body=>{drawBusSheet(body,view);return ()=>clearBusSheet(body)},'bus');
    return next=>{if(sheetUI.sheetToken!==token)return;const focused=sheetBody.contains(document.activeElement);drawBusSheet(sheetBody,next);if(focused)sheetBody.querySelector('h3')?.focus({preventScroll:true})};
  },onRouteSelect:(leg,{fit}:{fit?:boolean}={})=>{   // bus: reuse journey's fitting/focus; closing or deselecting clears only this route-number presentation
    setSubwayOff(!!leg);
    if(leg){ticketRouteGone?.();showRoute({legs:[leg as JourneyLeg]},true,fit??busLayer?.selection?.kind!=='bus')}   // 버스를 눌렀거나 정류장에서 곧 올 버스를 따라가면(fit:false) 노선 전체로 멀어지지 않는다
    else if(journeyMap.busRouteFocus){journeyMap.displayedRoute=null;journeyMap.busRouteFocus=false;journeyMap.routeBounds=null;journeyMap.emptyRoute();focusRoute(false)}
  },onFollow:id=>{if(id)followBusStart(id,{zoom:17});else sheetUI.followBus=null},followedBus:()=>sheetUI.followBus,sheetPad,onFollowView:on=>{sheetUI.tuck(on);document.body.classList.toggle('bus-following',on)},   // 정류장 시트: 같은 번호를 두 번째 누르면 곧 올 버스를 따라간다
  onClear:()=>{if(sheetBody.querySelector('.bus-detail'))closeSheet()},onRelease:()=>appBridge?.busClosed()});
  window.__subwayWebGL.busLayer=busLayer;
  registerExitLayers({map,exitsReady,exitFeatures,EXIT_MINZOOM});   // 출구 번호판
  applyTheme();
  map.getContainer().append(liveNotice);map.getContainer().parentElement!.append(sheet,rideBar);if(eventSheet){sheet.before(eventPanel);if(eventsOn)eventSheet.show('head')}   // 지도가 뜨기 전에 설정에서 행사를 켰으면 시트를 이제 붙은 칸에 맞춘다
    // train number and destination live in the train popup, not on the map
  if(pendingLine)filterLine(pendingLine);else{rebuildLabels();refreshLive(true)}
  // 타고 가기 이어 가기: 지도가 처음부터 다시 떴는데(앱 웹뷰가 백그라운드에서 죽어 다시 읽음 · 새로고침) 적어 둔 타고 가기가 있으면 경로를 맞추지 않고 그린 뒤
  // 그 단계부터 이어 간다 — 앱에는 ready.ride 로 알리고 카드는 ready 뒤(rideCard · rideSky 가 ready 전이면 버려진다)
  const resumed=resumeRide();
  // 앱 지도 모드: 지도가 떴다고 알리고 이때부터 앱의 명령을 받는다. 경로는 승차권 경로 보기(ticketRoute)와 같은 자리 · 맞춰 보기
  dropCreditLater({map,credit,cover:appBridge?800:0});   // 앱은 ready 를 받고 0.8초 동안 시작 화면이 지도를 덮는다(app components/Intro.tsx HOP_LEAD + LEAVE_MS)
  appBridge?.ready({showRoute:(plan,pad)=>{ticketRoute.show(plan,{bottom:pad.bottom??110,right:pad.right??40});appRouteLift=pad.bottom??110;liftAppNotice()},
    clearRoute:()=>{clearRoute();refreshLive();appRouteLift=0;liftAppNotice()},
    focusStation:(id,zoom)=>{const st=byId.get(id)!;map.flyTo({center:[st.lon,st.lat],zoom:zoom??Math.max(map.getZoom(),15)})},
    setMode:id=>{void appMode(id)},...appActions()},
    {mode:modeCtl.current,modes:modes.list().map(mode=>mode.id),colors,theme:theme.themeState(),prefs:prefsState(),ride:resumed&&{to:resumed.toName,plan:resumed.plan as JourneyPlan}});
  if(resumed)try{ridingOn=true;rideAlong.resume(resumed)}catch(error){console.warn('타고 가기를 이어 가지 못했어요',error);rideAlong.stop();saveRide(rideStore,null)}finally{ridingOn=false}   // 던지면 지운다(뜰 때마다 같은 오류로 되풀이하지 않게)
  appDiag?.startBeat();   // 버그 신고 진단 심장박동(앱이 끊긴 길이로 지도 멈춤을 잰다)
  if(appBridge){const bridge=appBridge;map.on('moveend',()=>bridge.viewMoved(appCamera));animFrame.push(appFollow);map.on('dragstart',appFollow);setInterval(()=>{if(busLayer?.selection)busLayer.refreshDetail()},1000)}   // 끌어서 · 버스가 사라져 풀린 따라가기 · 곧 오는 버스 자리(hero.ratio)
});
// ---- 다리 v2 앱 → 지도 일(앱 지도 모드 — ui/app_bridge.mts) --------------------------------------------
// 버스 시트 자료: 고른 것(selection)과 함께. 자료가 없으면(고른 것을 놓음) 닫힘
function appBus(view:BusSheetView|null){
  const sel=busLayer?.selection;if(!view||!sel){appBridge!.busClosed();return null}
  appBridge!.busTap(view,{kind:sel.kind,id:sel.id});
  return (next:BusSheetView|null)=>{const now=busLayer?.selection;if(next&&now)appBridge!.busUpdate(next,{kind:now.kind,id:now.id})};
}
// 열차 시트(watch): 1초마다 시트와 같은 글자 · 예측이 5초 넘게 없으면 gone(새 자료로 계획이 바뀌는 사이는 같은 id 로 돌아온다 — ride.mts 와 같은 기다림)
let watchTimer:ReturnType<typeof setInterval>|undefined,watchMiss=0;
function watchTick(){
  const id=sheetUI.sheetTrain;if(!id){clearInterval(watchTimer);return}
  const plan=planner.plans.find(p=>p.id===id),now=performance.now();
  if(!plan){if(!watchMiss)watchMiss=now;else if(now-watchMiss>5000){clearInterval(watchTimer);sheetUI.sheetTrain=null;if(sheetUI.following===id)sheetUI.following=null;appFollow();appBridge!.trainGone(id)}return}
  watchMiss=0;appBridge!.trainUpdate({id,...trainNow(plan),ride:canRide()?{cars:plan.cars,rows:rideRows(plan),seat:{...rider.seat}}:null});
}
const hasTrain=(id:string)=>planner.plans.some(p=>p.id===id);
function needBus(){if(!busLayer)throw Error('버스 층이 아직 없다');return busLayer}
// 앱 · 소개 사이트가 보낸 모드: 숨긴 모드(스타크래프트 · 세계 여행)는 개발자 회원만(devToolsFor 가 알린다), 아니면 기본 지도로
const modeGate=createModeGate({request:id=>modeCtl.request(id),wanted:()=>modeCtl.desired}),appMode=(id:string)=>modeGate.ask(id);
// 앱이 적어 둘 자리(viewChanged): 롤코 1인칭 카메라는 되살릴 자리가 아니다(내리면 원래 자리로 멈춰 다시 불린다)
const appCamera=():MapCamera|null=>{if(rider.ride)return null;const center=map.getCenter();return {lat:center.lat,lng:center.lng,zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()}};
// 다시 뜬 지도를 앱이 적어 둔 자리 · 모드로(restoreView). 경로 · 따라가기 · 타고 가기가 화면을 잡고 있으면 자리는 그대로 두고 모드만
const cameraHeld=()=>!!rider.ride||!!sheetUI.following||!!sheetUI.followBus||rideAlong.active||!!journeyMap.displayedRoute;
function restoreView(view:MapCamera,mode:string){
  viewRestored=true;
  const held=cameraHeld;
  const put=()=>map.jumpTo({center:[view.lng,view.lat],zoom:view.zoom,pitch:view.pitch,bearing:view.bearing,padding:{top:0,bottom:appPad,left:0,right:0}});
  const placed=!held();if(placed){locateDotOnly();put()}
  const spot=map.getCenter(),zoom=map.getZoom(),pitch=map.getPitch(),bearing=map.getBearing();
  // 롤코 · 레트로는 켜지며 지도를 기울이고 돌린다: 그 사이 아무도 지도를 옮기지 않았으면 적어 둔 기울기 · 방향으로 되돌린다
  void Promise.resolve(appMode(mode)).then(done=>{const now=map.getCenter();
    if(done&&placed&&!held()&&now.lng===spot.lng&&now.lat===spot.lat&&map.getZoom()===zoom&&map.getPitch()===pitch&&map.getBearing()===bearing){coasterEnter.cancel();put()}});
}
// 소개 사이트에 끼운 지도의 이동(embedMove — ui/embed_move.mts): 화면을 잡은 것이 있으면 모드만(restoreView 와 같다)
const embedMove=createEmbedMove({map,lngLat:(lng,lat)=>new maplibregl.LngLat(lng,lat),held:cameraHeld,begin:()=>{viewRestored=true;locateDotOnly()},padding:()=>({top:0,bottom:appPad,left:0,right:0}),
  wanted:()=>modeCtl.desired,mode:id=>Promise.resolve(appMode(id)).then(done=>{coasterEnter.cancel();return done}),modeId:modeGate.shown,still:()=>REDUCED.matches});
function appActions(){return {
  restoreView,embedMove,
  setTheme:(choice:string)=>theme.choose(choice),
  setPadding:(bottom:number)=>{appPad=bottom;appSheetLift=bottom;liftAppNotice();if(!rider.ride&&!sheetUI.following&&!sheetUI.followBus&&!sheet.classList.contains('open')&&!rideAlong.repad())map.easeTo({padding:{top:0,bottom,left:0,right:0},duration:300})},   // 따라가는 중이면 다음 프레임이 이 값으로 · 웹 가게 시트가 열려 있으면 값만 적는다(누른 건물을 옮기는 중일 수 있다 — 닫힐 때 이 값으로) · 타고 가기로 내 위치를 따라가면 새 패딩으로 내 위치에 다시 맞춘다(패딩만 옮기면 출발 때의 내 위치 이동이 끊긴다 — ui/ride_along repad)
  setInsets:(insets:SafeInsets)=>{const root=document.documentElement.style;for(const [side,px] of Object.entries(insets))root.setProperty(`--app-inset-${side}`,`${px}px`)},   // 앱이 아는 안전 영역(Android 웹뷰 env() 는 0) — syung.css --safe-* 가 env() 와 큰 쪽을 쓴다
  watchTrain:(id:string)=>{clearInterval(watchTimer);sheetUI.sheetTrain=id;watchMiss=0;watchTimer=setInterval(watchTick,1000);watchTick();map.triggerRepaint()},
  unwatchTrain:()=>{clearInterval(watchTimer);sheetUI.sheetTrain=null;sheetUI.following=null;appFollow();map.triggerRepaint()},   // 웹 시트 닫기처럼 열차 따라가기도 놓는다
  followTrain:(id:string)=>{if(!hasTrain(id))throw Error('지금 지도에 없는 열차');sheetUI.sheetTrain=id;follow(id);appFollow()},
  stopFollow:()=>{sheetUI.easing=false;sheetUI.following=null;sheetUI.followBus=null;busLayer?.followChanged();appFollow()},
  startRide:(id:string,seat:{car:number;row:number;side:number})=>{if(!canRide())throw Error('롤코 모드에서만 탈 수 있다');if(rider.ride)throw Error('이미 타는 중');if(!hasTrain(id))throw Error('지금 지도에 없는 열차');
    rider.seat=seat;startRide(id)},
  stopRide:()=>stopRide(false),   // 내려도 웹 열차 시트는 열지 않는다(앱이 연다)
  setPref:(key:string,value:boolean|number)=>{if(key==='prebuild'||key==='saver'){if(devTools)(key==='saver'?setSaver:setPrebuild)(!!value)}   // 개발자 회원만 바꾼다(그 밖에는 그대로 — 앱 스위치는 prefs 를 따른다)
    else if(key==='events')setEvents(!!value);else if(key==='funPlaces')setFunPlaces(!!value);else if(key==='crowd')setCrowd(!!value);else if(key==='shadows')setShadows(!!value);
    else{if(modeCtl.current!=='coaster')throw Error('롤코 모드에서만 속도를 바꾼다');void setCoaster(true,value as number)}},   // 웹도 속도 단추는 롤코 모드에서만 보인다
  skyOpen:(open:boolean)=>{if(open)void theme.openSky(false);else theme.closeSky()},   // 날씨를 받아 sky 를 다시 보낸다(움직임은 앱이 그린다)
  closeBus:()=>needBus().clearSelection(),
  closeShops:()=>{if(sheet.classList.contains('open'))closeSheet()},   // 앱 지도 모드의 웹 시트는 건물 가게 목록뿐
  followBus:(id:string)=>{followBusStart(id);appFollow()},
  busRoute:(routeId:string)=>needBus().pressRoute(routeId),
  busRefresh:()=>needBus().refreshArrivals(),
  busStopView:(what:string)=>needBus().stopViewAction(what),
  // 문화행사(앱 네이티브 칸 줄 · 목록 · 창 — 지도 핀만 웹): 분류 거르기는 핀만(목록 · 칸 줄은 앱이) · 층을 끄면 웹처럼 전체로 돌아간다(setEvents)
  setEventKind:(kind:EventKind)=>{if(!eventLayer)throw Error('행사 층이 아직 없다');eventLayer.setKind(kind)},
  setSightGroup:(group:SightGroup)=>{if(!funLayer)throw Error('명소 층이 아직 없다');funLayer.setGroup(group)},
  setShopKind:(kind:ShopKind|null)=>setShopKind(kind),   // 앱 상단 줄 가게 종류(null = 전체) — 고르면 행사를 끈다(prefsChanged 로 알린다)
  focusPoint:(lat:number,lng:number,zoom:number)=>{map.flyTo({center:[lng,lat],zoom})},   // 시트 위 가운데는 setPadding 이 잡아 둔 padding 그대로
  placeMarker:(at:[number,number]|null)=>{placeMarker=at;trainFrameSoon(0)},   // 앱 길찾기의 고른 곳 새싹이(웹 길찾기 setPlaceMarker 와 같은 그림)
  heading:(reading:Heading|null,at:number|null)=>{if(measuring)headingClock.arrived(at);appHeading=reading;phoneHeading(reading)},
  measure:(on:boolean,native:NativeMeasure)=>{nativeMeasure=native;showFps(on)},   // 측정 상자(10단계 — 앱이 켜고 1초마다 센서 간격 · 주사율을 보낸다)
  headingUp:(on:boolean)=>{headingUp.set(on,{north:true});if(headingUp.on!==on)appBridge?.headingUp(headingUp.on)},   // 방향 · 위치를 모르면 안 켜진다
  centerPin:(on:boolean)=>{centerPin=on;trainFrameSoon(0)},   // 앱 「지도에서 고르기」의 가운데 마커(웹 고른 장소 핀과 같은 그림 · 좌표는 askView)
  rideBegin:(to:string,from:string|null)=>{const shown=journeyMap.displayedRoute;if(!shown||shown.busSelection)throw Error('보여 준 경로가 없다(showRoute 먼저)');rideAlong.startChecked(shown.plan as JourneyPlan&{arrives:string},to,from)},   // 칸이 빠진 경로는 엔진이 시작 전에 거절(타던 길 그대로 · failed)
  rideActions:()=>appRideActs,
  rideArrived:()=>{rideAlong.arrive()},   // 잠금 화면이 서버에서 도착으로 끝났다 — 타고 가는 중이면 바로 도착(없거나 이미 도착이면 조용히 · ui/ride_along arrive)
  // 앱 메뉴에서 위치 동의를 철회했다. 이 알림은 늦게 올 수 있다(지도 준비 전에 철회하면 준비 뒤) — 그새 다시 동의해 켠 위치는 끄지 않는다.
  // 철회하면 앱이 먼저 위치 오류(2)를 보내 …_ERROR 상태라, 오류 없이 켜져 있으면 다시 동의한 것이다(app/src/map/webGeolocation.ts)
  forgetHere:()=>{forgetSavedHere();if(!['WAITING_ACTIVE','ACTIVE_LOCK','BACKGROUND'].includes((geolocate as unknown as {_watchState:string})._watchState))stopHere()},
  rideLogDeveloper:(on:boolean)=>{appRideLogDeveloper(on);devToolsFor(on)},   // 개발 도구 값도 — prefs.devTools 로 답한다
  rideLogSent:(id:string,status:number)=>{appRideLogAnswered?.(id,status)},   // 기록기를 뗀 뒤 온 답은 버린다
  view:()=>{const center=map.getCenter();return {lat:center.lat,lng:center.lng,zoom:map.getZoom()}},   // askView 의 대답 — 앱 행사 목록의 기준점
}}

// ---- icon buttons ----------------------------------------------------------------------------
const svg=(d:string)=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS={
  auto:svg('<path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="9"/>'),
  zoom:svg('<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>'),
  coaster:svg('<path d="M2 18c3 0 4-11 7.5-11S12 14 15 14s3.5-6 7-6"/><path d="M5 21v-5M9.5 21V9M15 21v-5M20 21v-10"/>'),
  speed:svg('<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-5"/>'),
};
function iconButton(el:HTMLElement,icon:keyof typeof ICONS,label:string){el.innerHTML=ICONS[icon];el.setAttribute('aria-label',label);el.title=label}
document.head.insertAdjacentHTML('beforeend',`<style>
/* map / trains / theme sit in their own MapLibre control group under +/−, same size and look */
.maplibregl-ctrl-group .map-toggle,.maplibregl-ctrl-group .train-toggle{position:static!important;min-width:0!important;width:29px!important;height:29px!important;padding:0!important;margin:0;border:0!important;border-radius:0!important;box-shadow:none!important;background:transparent!important;color:#33434a!important;display:grid!important;place-items:center}
.maplibregl-ctrl-group .map-toggle svg,.maplibregl-ctrl-group .train-toggle svg{width:17px;height:17px}
.maplibregl-ctrl-group .map-toggle+.map-toggle,.maplibregl-ctrl-group .map-toggle+.train-toggle,.maplibregl-ctrl-group .train-toggle+.map-toggle{border-top:1px solid #ddd!important}
html[data-theme=dark] .maplibregl-ctrl-group .map-toggle+.map-toggle,html[data-theme=dark] .maplibregl-ctrl-group .map-toggle+.train-toggle,html[data-theme=dark] .maplibregl-ctrl-group .train-toggle+.map-toggle{border-top-color:#2b3a40!important}
.maplibregl-ctrl-group .map-toggle[aria-pressed=false],.maplibregl-ctrl-group .train-toggle[aria-pressed=false]{color:#a3b0b4!important}
html[data-theme=dark] .maplibregl-ctrl-group .map-toggle,html[data-theme=dark] .maplibregl-ctrl-group .train-toggle{color:#dbe5e8!important}
html[data-theme=dark] .maplibregl-ctrl-group .map-toggle[aria-pressed=false],html[data-theme=dark] .maplibregl-ctrl-group .train-toggle[aria-pressed=false]{color:#61737a!important}
.webgl-zoom{display:flex;align-items:center;gap:3px;padding:4px 7px!important;font-variant-numeric:tabular-nums}
.webgl-zoom svg{width:14px;height:14px}
.legend{display:none}   /* legend removed; data sources stay in the side panel */
</style>`);

// ---- light / dark theme (web/map/theme.mjs) ---------------------------------------------------
let wallsNow=()=>{};   // the train canvas's building walls, again (set up with it)
const prefs=createUserPrefs();   // 내 설정: 이 기기에 고른 테마 · 지도 색(허용 값만)
// 해 그림자(설정 「지도에 보기 · 그림자」 · 기본 꺼짐(2026-12-13 사용자 결정 — 켬으로 고른 때만 켬) — 끄면 updateSun 이 건물 그림자를 셈하지 않는다). updateSun 보다 먼저 정한다
let shadowsOn=prefs.get('shadows')==='on';
saverOn=saverStart({developer:devTools,saved:prefs.get('saver'),hash:location.hash});   // 절전: 늘 켬 — 개발자 회원이 이 기기에서 끔으로 고른 때만 끔(2026-12-29 사용자 · 회원 답이 오면 devToolsFor 가 다시 셈)
const theme=createMapTheme({map,$,menu,seoulSun,cityPalette:cityPalette as ThemeDeps['cityPalette'],applyCityStyle:(m,o)=>applyCityStyle(m as unknown as CityStyleMap,{...o,groundLight:nightNow().ground}),applyGroundTexture:applyGroundTexture as unknown as ThemeDeps['applyGroundTexture'],syncCity,updateSun,focusRoute,journeyMap,rider,prefs,followSky:inIntroSite(window),onTheme:state=>appBridge?.themeChanged(state),onSky:sky=>appBridge?.sky(sky),afterApply:()=>syncWatercolor(),live:{get settings(){return modeCtl.settings()},get busLayer(){return busLayer},get eventLayer(){return eventLayer},get funLayer(){return funLayer},get crowdLayer(){return crowdLayer},get ready(){return ready},get myLocation(){return myLocation}}});
// 앞에서 만든 층 · 1인칭이 값으로 받아 간 이름이라 끌어올려지는 함수로 남긴다(부르는 건 테마를 만든 뒤)
function effectiveTheme(){return theme.effectiveTheme()}
function mapPalette(t?:Theme){return t===undefined?theme.mapPalette():theme.mapPalette(t)}
let shopList:ReturnType<typeof createBuildingShops>|null=null;   // 건물 가게 시트(지도가 뜬 뒤 만든다) — 아래 applyTheme 가 부팅 때 먼저 불려 여기서 선언
function applyTheme(){syncPixels();syncShops();return theme.applyTheme()}   // 도트 · 가게는 모드 설정만 보니 여기서, 테마를 따르는 그림체는 theme 의 afterApply 에서
// 그림체 땅(종이결 · 번짐 층 · 펜 길 — 팩 watercolor 가 있는 모드만: 지금은 스케치). 다른 모드에서는 더한 것을 되돌리기만 한다
function syncWatercolor(){if(!ready)return;const pack=modeCtl.settings().city.pack as {watercolor?:{road:string;lines?:boolean}|null},spec=cityOn()?pack.watercolor:null;
  const pen=spec?.lines?'ink':'pen',stroke=spec?(spec.road==='pen'?pen:'paint'):null,font=applyWatercolorLabels(map,{stroke,theme:effectiveTheme(),colors:Object.values(colors),onFont:applyTheme});
  setShaderLook(stroke?strokeLook(stroke,font):null);applyPenMarks(map,{on:stroke==='ink',theme:effectiveTheme(),here:()=>myLocation});
  applyWatercolorGround(map,{on:!!pack.watercolor&&cityOn(),theme:effectiveTheme(),pack})}
// 도트(모드 설정 map.pixel — 레트로): 지도 캔버스를 size CSS px 한 칸으로 그리고(픽셀 비율 1/size) 브라우저가 이웃 픽셀 그대로 키운다(CSS pixelated).
// 열차 캔버스는 지도 캔버스 크기를 따라가 같이 도트가 되고, 역 이름표 캔버스는 제 해상도라 글자는 선명하다(overlay). 모드가 바뀔 때마다 applyTheme 가 부른다
// 시야각(map.fov): 좁히면 원근이 거의 없는 아이소메트릭 시점 — 바뀌어 켤 때 45° 대각선 · 55° 기울기로 돌린다(16비트 거리처럼), 끄면 기본 시야각만 되돌린다
let pixelSize:number|null=null,fovNow:number|null=null;
function syncPixels(){const M=modeCtl.settings().map,X=M.pixel,size=X.enabled?X.size:0;if(size!==pixelSize){pixelSize=size;const d=globalThis.devicePixelRatio||1;map.setPixelRatio(size?d/Math.max(1,Math.round(size*d)):BASE_PR);   // 도트 한 칸 = 기기 화소 정수 개(4 · 5 화소가 섞이면 흐릿하고 고르지 않다)
  map.getContainer().classList.toggle('pixel-art',!!size)}
  const solid=M.buildings3d&&!cityOn()?'visible':'none';if(map.getLayer('bm-bld3d')&&map.getLayoutProperty('bm-bld3d','visibility')!==solid)map.setLayoutProperty('bm-bld3d','visibility',solid);   // 3D 건물(map.buildings3d — 평면은 바닥 윤곽 bm-bld 만). 도시 모드는 도시 건물이 대신하니 끈다 — 투명도 0 으로 두면 안 보여도 타일마다 벽을 지어 올린다(서울 한 바퀴에 약 160 MB, 2026-12-17)
  const fov=M.fov??null;if(fov!==fovNow){const was=fovNow;fovNow=fov;map.setVerticalFieldOfView(fov??BASE_FOV);if(fov!=null&&was==null&&ready)map.easeTo({bearing:45,pitch:55,duration:700})}
  if(!ready)return;const want=!!size&&X.palette!=='none';   // 색표 · 윤곽 층: 지도 캔버스 맨 위(나중에 붙은 도시 층보다도 위로 다시 올린다)
  if(want){if(!map.getLayer('retro-pixels'))map.addLayer(mapPixels);else map.moveLayer('retro-pixels')}else if(map.getLayer('retro-pixels'))map.removeLayer('retro-pixels')}
const mapPixels:FxLayer<import('./city/pixel_palette.mts').PixelPalette>={id:'retro-pixels',type:'custom',renderingMode:'2d',fx:null,onAdd(){},onRemove(m,gl){this.fx?.dispose(gl as WebGL2RenderingContext);this.fx=null},   // 나가면 GL 을 치운다
  render(gl){const X=modeCtl.settings().map.pixel;if(!X.enabled||X.palette==='none'||!PixelPalette)return;if(!this.fx){this.fx=new PixelPalette();this.fx.init(gl)}this.fx.render(gl,{palette:X.palette,outline:X.outline,soft:PHONE&&!ANDROID})}};   // soft: 휴대폰은 antialias 를 꺼서 먹선이 진해진다(안드로이드는 전부터 꺼져 있었다 — 그대로)

// ---- sun light and shadows ----------------------------------------------------------------
// Real-time sun position over Seoul drives building face lighting (map light) and ground shadows:
// each building footprint is swept away from the sun by height ÷ tan(elevation) and the hull drawn
// on the ground under the lines. Trains cast their shadow the same way. No shadows after sunset.
let sunTrainShadow:[number,number]=[1.1,1.5];
const sunShadows=new SunShadowLayer();
let sunLightKey='';
function updateSun(){
  if(!ready)return;
  const {elevation:el,azimuth:az}=sunPosition(),up=el>1,dark=effectiveTheme()==='dark',S=modeCtl.settings();
  // face lighting: light comes from the sun (polar = 90° − elevation); a soft overhead light at night
  const K=S.sun.light==='park'&&S.map.park[dark?'dark':'light'];   // the park: a warm light, softer (no blue cast at night)
  // 빛 방향은 1° 단위로 · 같으면 setLight 를 건너뛴다 — 부를 때마다 0.3초 빛 전환이 새로 시작돼 그동안 지도를 프레임마다 다시 그렸다
  // (지도가 멈출 때마다 불려서 타고 가기로 따라가면 1초에 2번 · 배터리 2026-11-25)
  const light={anchor:'map' as const,position:[1.4,up?Math.round(az):0,up?Math.round(Math.max(10,90-el)):20] as [number,number,number],intensity:K?K.lightK:up?.55:.3,color:K?K.light:dark?'#9fb4c8':'#ffffff'},lightKey=JSON.stringify(light);
  if(lightKey!==sunLightKey){sunLightKey=lightKey;try{map.setLight(light)}catch{}}
  // trains: shadow away from the sun, longer when it is low
  const sh=up?Math.min(7,1.6/Math.tan(el*Math.PI/180)):1.2,away=(az+180)*Math.PI/180;
  sunTrainShadow=up?[Math.sin(away)*sh,-Math.cos(away)*sh]:[.8,1.1];
  // buildings — 해 그림자는 건물이 보일 때부터(폰 16 · 폰 도시 모드 15.5 · PC 15.5 — map/layers.mts bm-bld3d · city/zoom_gate.mts 문턱. 폰은 전에 3D 가 안 보이는 줌에서도 그림자를 셈했다)
  if(!shadowsOn||!up||map.getZoom()<(PHONE&&!cityOn()?16:15.5)||!map.getLayer('bm-bld3d')||!modeCtl.settings().map.buildings3d){sunShadows.set(null,0);map.triggerRepaint();return}
  const k=1/Math.tan(el*Math.PI/180),ux=Math.sin(away),uy=Math.cos(away),seen=new Set(),tris=[];
  const O=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),bb=map.getBounds(),near=nearBuildings({west:bb.getWest(),east:bb.getEast(),south:bb.getSouth(),north:bb.getNorth()},400);   // 화면 둘레 400 m(그림자 최대 250 m · 멈출 때만 다시 만드니 넉넉히) 밖 건물은 건너뜀(building_props nearBox — 외곽선 상자가 겹치는지)
  for(const f of map.querySourceFeatures(BUILDING_SOURCE,{sourceLayer:'building'})){
    const h0=buildingHeightM(f.properties)||10,h=squeezeHeight(S.sun.lowHouseM!=null&&h0<S.city.pack.hanok.tall.towerMinH?S.sun.lowHouseM:h0,S.city.pack?.village?.squeeze),g=f.geometry;   // 조선: a low building is a low house; a tall one keeps its height (한옥 고층 · 목탑)
    if(!h||!g)continue;
    const rings=g.type==='Polygon'?[g.coordinates[0]]:g.type==='MultiPolygon'?g.coordinates.map(p=>p[0]):[];
    for(const ring of rings){
      if(!ring||ring.length<3||!near(ring))continue;
      const key=ring[0]![0]!.toFixed(6)+ring[0]![1]!.toFixed(6)+h;if(seen.has(key))continue;seen.add(key);
      // real low-sun shadows run ~10× the height; on a map that blankets whole blocks, so cap at 3.5× height / 250 m
      const len=Math.min(S.city.enabled?+(S.city.pack.lighting?.shadow?.maxLengthM??80):250,h*Math.min(k,3.5)),kx=Math.cos(ring[0]![1]!*Math.PI/180),dx=ux*len/(111320*kx),dy=uy*len/111320;
      const pts:LngLat[]=[];for(const [x,y] of ring as LngLat[]){pts.push([x,y]);pts.push([x+dx,y+dy])}
      const hp=hull(pts).map((q):LngLat=>{const m=maplibregl.MercatorCoordinate.fromLngLat(q);return [m.x-O.x,m.y-O.y]});
      for(let i=1;i<hp.length-1;i++)tris.push(...hp[0]!,...hp[i]!,...hp[i+1]!);   // convex hull → triangle fan
    }
  }
  // fade in over the first ~8° after sunrise (and out before sunset): very long low-sun shadows get cut off otherwise
  const fade=Math.max(0,Math.min(1,(el-2)/13));   // fade in over the first ~15° after sunrise, out before sunset
  // phones: small bright screens make the same shade read much darker, so lighten it there
  const phone=matchMedia('(max-width:720px),(pointer:coarse)').matches?.35:1;
  const cityA=cityOn()?+(cityPack().modes?.[S.city.tone]?.shadowOpacity?.[dark?'dark':'light']??.14):null;   // city-build: the city's shadow strength and colour from the style pack
  const penned=cityA!=null&&!!(cityPack().watercolor as {lines?:boolean}|null|undefined)?.lines;   // 선으로 그린 그림(색 펜): 그림자를 빗금으로
  sunShadows.soft=cityA!=null&&cityPack().watercolor?(penned?2:5):1;sunShadows.hatch=penned?.4*fade*(dark?.7:1):0;
  sunShadows.color=cityA!=null?hexRGB3(cityPack().lighting?.shadow?.color||'#394D4B') as [number,number,number]:null;
  // 모든 모드 한 배수로 옅게(2026-12-13 사용자 「그림자는 좀 연하게」): 국토부 건물 타일(#334)로 저층 동네까지 건물이 차 그림자가 덮는 땅이 두 배쯤(군자 폰 22 → 47 %) — 동네 전체가 짙어 보였다
  const soft=.45;
  sunShadows.set({data:new Float32Array(tris),ox:O.x,oy:O.y},(cityA!=null?cityA*fade*phone:Math.min(S.map.paletteKind==='park-city'?mapPalette().shadow as number:.34,.14+el/150)*fade*(dark?.55:1)*phone)*soft);
  map.triggerRepaint();
}

applyTheme();

// Background map: OpenFreeMap vector tiles (OSM data, no key) drawn with only water, green space,
// streets and faint building footprints — no shops, stops or labels competing with the lines.
// 바탕 지도: OpenFreeMap 벡터 타일(web/map/layers.mjs) — 처음 켤 때 한 번 등록
function addBasemap(){addBasemapLayers({map,maplibre:maplibregl,buildingKind:modeCtl.settings().map.buildings,sunShadows,PHONE,CITY_STYLE,addCityLayers:addCityLayers as unknown as Parameters<typeof addBasemapLayers>[0]['addCityLayers'],applyTheme})}
// ---- 모드 전환 (상태의 주인: modeCtl — web/modes/transition.mjs) ----------------------------------------
// 준비: 모드 코드(심시티 · 조선 · 롤코 — 첫 화면에서는 받지 않았다), 롤코는 언덕을 정할 건물 높이도. 이미 있으면 true(바로 바꾼다)
const coasterEnter=createCoasterEnter({map,urls:[...['./coaster_buildings.bin','./coaster_towers.json'].map(url=>serverUrl(url)),'./coaster_over.json'],loaded:()=>!!coasterGeo.bld,
  trackReady:()=>!coasterTrack.stale&&(coasterRaised()?[...coasterTrack.cache?.values()??[]].some(piece=>piece.b):!coasterTrack.prep&&!!coasterTrack.list),blocked:()=>!!rider.ride});   // 띠를 안 그리는 줌(상판 줌 아래)에서는 지은 버퍼가 없으니 선로 준비가 끝났나로 본다
function prepareMode(id:string){
  if(id==='basic'||id==='flat')return true;   // 평면은 기본 선로 · 그리기만 써서 모드 킷(도시 건물 · 랜드마크 …)을 받지 않는다
  if(id==='coaster'){const load=coasterGeo.bld&&kitReady?true:Promise.all([coasterEnter.ready(loadCoasterBuildings),loadModeKit()]);   // its courses need the buildings: wait for them
    return modeCtl.current==='coaster'?load:coasterEnter.shown(load)}   // 배속만 바꿀 때는 그대로 바로
  return kitReady?true:loadModeKit();
}
// 모드 바꾸는 중 게이지(행님 2026-10-11: 바꾸면 2~3초 아무 표시 없이 그대로라 고장 난 줄 알았다): 받는 중(모드 코드 · 롤코 건물 높이) →
// 도시 모드면 지금 보이는 건물 타일을 다 지을 때까지 '건물 짓는 중 n/m'. 기본 모드 · 건물이 안 보이는 줌이면 바꾸자마자 닫는다
const modeBusy=(()=>{
  let el:HTMLElement|null=null,bar:HTMLElement|null=null,text:HTMLElement|null=null,timer=0,t0=0,want:string|null=null,phase='';
  const label=(id:string|null)=>(modes.list().find(d=>d.id===id)?.label??id) as string;
  const ro=(w:string)=>{const c=w.charCodeAt(w.length-1)-0xAC00;return c>=0&&c<11172&&c%28&&c%28!==8?'으로':'로'};   // 받침(ㄹ 빼고) 있으면 '으로'
  function show(sub:string,frac:number|null){
    if(!el){el=document.createElement('div');el.className='mode-busy';el.setAttribute('role','status');el.innerHTML='<b></b><span></span><i><em></em></i>';document.body.append(el);text=el.querySelector('span');bar=el.querySelector('em')}
    el.querySelector('b')!.textContent=tr('{mode}{_ro} 바꾸는 중',{mode:label(want),_ro:ro(label(want))});text!.textContent=sub;
    el.classList.toggle('mode-busy--wait',frac==null);bar!.style.width=frac==null?'':`${Math.round(Math.max(.06,frac)*100)}%`;el.hidden=false}
  function end(){clearInterval(timer);timer=0;phase='';if(el)el.hidden=true}
  function tick(){
    if(phase==='prepare'){if(modeCtl.desired!==want)end();return}
    const B=cityBuildings;if(!cityOn()||!B?.shown()||performance.now()-t0>20000)return end();
    const {ready,total}=B.progress();if(total&&ready>=total)return end();
    show(total?tr('건물 짓는 중 {ready}/{total}',{ready,total}):tr('건물 짓는 중'),total?ready/total:null)}
  return {
    request(id:string,now:string){want=id;if(id===now){end();return}phase='prepare';t0=performance.now();show(id==='coaster'&&!coasterGeo.bld?tr('롤코 자료 받는 중'):tr('모드 자료 받는 중'),null);clearInterval(timer);timer=setInterval(tick,200)},
    committed(id:string){if(id!==want)return;phase='build';t0=performance.now();if(!timer)timer=setInterval(tick,200);tick()},
    end};
})();
// 버튼: 원하는 모드(받는 중이면 그 모드)를 눌린 것으로, 준비가 실패하면 지금 모드로
function showModeButtons(want:string){menu.press('toggleSimcity',want==='simcity');menu.press('toggleJoseon',want==='joseon');menu.press('toggleRetro',want==='retro');menu.press('toggleWatercolor',want==='watercolor');menu.press('toggleColorpen',want==='colorpen');menu.press('toggleSketch',want==='sketch');menu.press('toggleFlat',want==='flat');showNation(want);menu.press('toggleCoaster',want==='coaster');showRace(want)}
let lastRace='terran';   // 마지막에 고른 종족(처음엔 테란) — 스위치만 켜면 이 종족으로
// 스타크래프트: 스위치는 종족 하나라도 켜져 있으면 눌림, 그 아래 종족 줄은 켜져 있을 때만(고른 종족이 눌림)
function showRace(want:string){const on=STARCRAFT.includes(want);if(on)lastRace=want;menu.press('toggleStarcraft',on);menu.hide('starcraftRace',!on);
  menu.race(want)}
// 시점(모드 설정 map.view): flat 이면 위에서 똑바로(기울기 0 · 북쪽 위로 돌린 뒤 최대 기울기 0 — 손가락 · 롤코 · 타고 가기의 기울이기도 0 에 멈춘다,
// 회전은 그대로 — 카카오맵처럼). 나가면 최대 기울기를 되돌리고 처음 기울기(45)로. 다른 모드의 기울이기(롤코 60 · 레트로 55)보다 먼저 부른다
let flatView=false;
function syncView(id:string){const flat=modes.settings(id).map.view==='flat';if(flat===flatView)return;flatView=flat;
  // once 를 easeTo 앞에 건다: 동작 줄이기(duration 0)면 easeTo 안에서 moveend 가 바로 끝나 뒤에 건 once 는 못 듣는다
  if(flat){map.stop();map.once('moveend',()=>{if(flatView)map.setMaxPitch(0)});map.easeTo({pitch:0,bearing:0,duration:REDUCED.matches?0:600})}
  else{map.setMaxPitch(BASE_MAX_PITCH);if(map.getPitch()<1)map.easeTo({pitch:45,duration:REDUCED.matches?0:600})}}
// 바꾸기: 옛 setCoaster · setSimcity 가 하던 차례 그대로(롤코 → 심시티는 롤코를 끈 뒤 심시티를 켠다)
function commitMode(prev:string,next:string,{speed}:{speed?:number}={}){
  syncView(next);
  if(next==='coaster'){applyCoaster(true,speed??(prev==='coaster'?modeCtl.speed:1));return}   // (심시티 · 조선에서 오면 applyCoaster 가 먼저 끈다)
  if(prev==='coaster')applyCoaster(false);
  if(next==='basic'||next==='flat'){if(CITY_FAMILY.includes(prev))applySimcity(false);   // 도시 없는 모드(기본 · 평면): 도시를 끄고, 평면을 오가면 그 모드 설정으로 다시 칠한다
    if(modeCtl.current!==next){modeCtl.enter(next);applyTheme();updateSun();map.triggerRepaint()}return}
  applySimcity(true,next);
}
// 롤러코스터: on, the lines are lifted onto their own paths (coasterPath; the route lines on the ground follow them, faintly) and the view
// tilts to show it; the speed buttons run its clock ×1/×5/×20 (1배 = back to the live positions)
// 롤코 속도 안내 한 줄(메뉴 · 다리 prefs 가 같이 쓴다)
function speedNote(){return modeCtl.speed>1?tr('실제보다 앞서 달려요'):tr('실시간')}
function applyCoaster(on:boolean,speed?:number){
  if(!on){stopRide(false);coasterEnter.cancel()}   // 롤코를 끄면 1인칭에서도 내려요(옛 상태를 읽을 수 있는 동안)
  const kept=on===(modeCtl.current==='coaster')?undefined:planner.keep();   // 열차가 지금 보이는 자리 — 선로 모양이 바뀌기 전에 적는다
  if(on&&modeCtl.current!=='basic'&&modeCtl.current!=='coaster'){modeCtl.enter('basic');menu.press('toggleSimcity',false);menu.press('toggleJoseon',false);showRace('coaster')}
  const was=modeCtl.current==='coaster';modeCtl.enter(on?'coaster':'basic');modeCtl.setSpeed(on?speed!:1);
  menu.press('toggleCoaster',on);menu.hide('coasterSpeed',!on);
  menu.speed(modeCtl.speed,speedNote());appBridge?.prefsChanged(prefsState());
  if(was!==on){stopMerc.clear();cityViaduct.setGaps(on?coasterGaps as Parameters<typeof cityViaduct.setGaps>[0]:null);setRouteOpacity();map.getSource<GeoJSONSource>('routes')?.setData({type:'FeatureCollection',features:buildLineFeatures()});
    if(map.getSource('stations')){map.getSource<GeoJSONSource>('stations')!.setData({type:'FeatureCollection',features:buildStationFeatures()});rebuildLabels()}
    planner.rebuild(kept);lastPose.clear();   // 승강장 뒤에: 이어 달릴 자리를 셈하며 롤코 길을 짓는데, 승강장 높이가 나중에 바뀌면 그 길을 버리고 다시 짓는다
    if(journeyMap.displayedRoute)showRoute(journeyMap.displayedRoute.plan,journeyMap.displayedRoute.busSelection,false);
    applyTheme();updateSun();wallsNow();if(on)coasterEnter.tilt()}   // the park colours, and the towers out of the shadows and walls
  map.triggerRepaint();
}
// 조선 · 스타크래프트 종족 are 심시티 in another pack or look (id: CITY_FAMILY 의 하나): switching between them changes only the look — 선로 설정(track)이 같으면(같은 참조) 경로 · 승강장은 그대로,
// 예측 정차 수(trains.predictStops)만 다르면 예측만 다시
function applySimcity(on:boolean,id='simcity'){
  const was=modeCtl.settings(),next=on?id:'basic',same=modeCtl.current===next,kept=same?undefined:planner.keep();modeCtl.enter(next);const now=modeCtl.settings();
  if(now.track===was.track){if(now.trains.predictStops!==was.trains.predictStops){planner.rebuild(kept);lastPose.clear()}if(!same){applyTheme();updateSun();map.triggerRepaint()}return}
  setRouteOpacity();planner.rebuild(kept);lastPose.clear();map.getSource<GeoJSONSource>('routes')?.setData({type:'FeatureCollection',features:buildLineFeatures()});if(map.getSource('stations')){map.getSource<GeoJSONSource>('stations')!.setData({type:'FeatureCollection',features:buildStationFeatures()});rebuildLabels()}applyTheme();updateSun();wallsNow();map.triggerRepaint()}   // 심시티에서는 노선 선의 투명도와 고가 표시를 바꾸고 같은 도로 맞춤 경로를 유지해요.
// 축소하면 기본 지하철(city.zoomOutBasic — web/modes/zoom_out.mts): 고가 상판이 나오기 시작하는 줌(고가 팩 lod.deck[0])을 넘나들면
// 보이는 선로 설정이 바뀌니 노선 · 역 · 열차 예측을 다시 짓는다(applySimcity 의 선로가 바뀔 때와 같다). 그 키가 없는 모드는 참조가 같아 할 일이 없다
function syncZoomOut(){const want=map.getZoom()<cityViaduct.deckFrom();if(want===zoomedOut)return;const was=modeCtl.settings().track;zoomedOut=want;if(modeCtl.settings().track===was)return;
  setRouteOpacity();planner.rebuild();lastPose.clear();map.getSource<GeoJSONSource>('routes')?.setData({type:'FeatureCollection',features:buildLineFeatures()});if(map.getSource('stations')){map.getSource<GeoJSONSource>('stations')!.setData({type:'FeatureCollection',features:buildStationFeatures()});rebuildLabels()}map.triggerRepaint()}
// 요청(버튼 · 창구). 끄기: 그 가족이 켜져 있으면 기본으로(롤코를 끄면 1인칭에서도 내려요 — 바꾸기 안에서 한 번), 받는 중이기만 하면 그 요청만 거둔다(지금 모드 그대로),
// 다른 가족만 켜져 있거나 받는 중이면 그대로 둔다
function offFamily(ids:readonly string[]){if(ids.includes(modeCtl.current))return modeCtl.request('basic');if(ids.includes(modeCtl.desired))modeCtl.cancel()}
function setCoaster(on:boolean,speed?:number){return on?modeCtl.request('coaster',{speed}):offFamily(['coaster'])}
function setSimcity(on:boolean,asJoseon=false){return on?modeCtl.request(asJoseon?'joseon':'simcity'):offFamily(['simcity','joseon'])}
// 스타크래프트: 종족(race)을 안 주면 마지막에 고른 종족(lastRace)
function setStarcraft(on:boolean,race?:string){return on?modeCtl.request(race??lastRace):offFamily(STARCRAFT)}
function setRetro(on:boolean){return on?modeCtl.request('retro'):offFamily(['retro'])}
function setSketch(on:boolean){return on?modeCtl.request('sketch'):offFamily(['sketch'])}
function setWatercolor(on:boolean){return on?modeCtl.request('watercolor'):offFamily(['watercolor'])}
function setColorpen(on:boolean){return on?modeCtl.request('colorpen'):offFamily(['colorpen'])}
function setFlat(on:boolean){return on?modeCtl.request('flat'):offFamily(['flat'])}
// 나라: 스위치는 나라 하나라도 켜져 있으면 눌림, 그 아래 나라 줄은 켜져 있을 때만. 나라를 안 주면 마지막에 고른 나라
let lastNation=NATIONS[0]!;
function showNation(want:string){const on=NATIONS.includes(want);if(on)lastNation=want;menu.press('toggleNation',on);menu.hide('nationRow',!on);
  menu.nation(want)}
function setNation(on:boolean,id?:string){return on?modeCtl.request(id??lastNation):offFamily(NATIONS)}
menu.on({switches:{toggleSimcity:()=>setSimcity(modeCtl.desired!=='simcity'),   // 받는 중에 다시 누르면 취소
  toggleJoseon:()=>setSimcity(modeCtl.desired!=='joseon',true),toggleStarcraft:()=>setStarcraft(!STARCRAFT.includes(modeCtl.desired)),
  toggleRetro:()=>setRetro(modeCtl.desired!=='retro'),toggleWatercolor:()=>setWatercolor(modeCtl.desired!=='watercolor'),toggleColorpen:()=>setColorpen(modeCtl.desired!=='colorpen'),toggleSketch:()=>setSketch(modeCtl.desired!=='sketch'),toggleFlat:()=>setFlat(modeCtl.desired!=='flat'),toggleNation:()=>setNation(!NATIONS.includes(modeCtl.desired)),toggleCoaster:()=>setCoaster(modeCtl.desired!=='coaster')},
  nation:id=>setNation(true,id),race:race=>setStarcraft(true,race),speed:speed=>setCoaster(true,speed)});
const setJoseon=(on:boolean)=>setSimcity(on,true);
// 건물 미리 짓기 버튼: 바꾸면 이 기기에 저장, 켜면 바로 한 번 짓는다(이미 지은 건 끌 때 그대로 — 비교는 바꾼 뒤 새로고침) — 앱의 setPref 도 같은 길
function setPrebuild(on:boolean){prebuildOn=on;prefs.set('prebuild',on?'on':'off');menu.press('togglePrebuild',on);if(on)prebuildCity();appBridge?.prefsChanged(prefsState())}
// 절전 버튼: 바꾸면 이 기기에 저장, 바로 다음 프레임부터
function setSaver(on:boolean){saverOn=on;prefs.set('saver',on?'on':'off');menu.press('toggleSaver',on);if(!on)namesRest(false);trainFrameSoon(0);appBridge?.prefsChanged(prefsState())}
// 문화행사 층 스위치: 기기에 기억하지 않는다 — 지도를 새로 열면 늘 꺼진 채(2026-12-17 사용자 「행사 클릭하면 열리게」) · 켜면 그때 받는다 — 앱의 setPref events 도 같은 길(prefsState.events)
let eventsOn=false;let crowdOn=prefs.get('crowd')!=='off';   // 혼잡도 층은 기본 켬(끔으로 고른 때만 끔)
// 켜면 안내판 · 명소 점 + 행사 시트(머리만 · 열려 있던 다른 시트는 치운다 — 길찾기는 정한 길을 잃지 않게 둔다), 끄면 둘 다 치운다. 상단 줄 · 메뉴 · 앱 setPref 모두 이 길
// 한 번에 하나만: 행사를 켜면 고른 가게 종류를 푼다(끌 때는 안 건드린다 — setShopKind 가 행사를 끌 때 서로 부르지 않게)
function setEvents(on:boolean){eventsOn=on;eventsFailed=false;if(on){pickShopKind(null);closeShops()}else{eventLayer?.setKind('all');funLayer?.setGroup('all');listTab='events'}
  funOn=on;funLayer?.setEnabled(on);if(!on)closeFunPlace();   // 웹 · 앱 모두 단추 하나로 행사 · 즐길 곳을 같이(2026-12-23 사용자 「문화 · 명소」 · ui/app_bridge.mts 계약)
  eventLayer?.setEnabled(on);
  if(eventSheet){if(on){if(!sheetBody.querySelector('.journey'))closeSheet();eventSheet.show('head')}else eventSheet.hide()}
  drawKindBar();drawEvents();appBridge?.prefsChanged(prefsState())}
// 즐길 곳만 켜고 끄기(다리 setPref funPlaces — 지금 앱은 events 하나로 같이 켜서 보내지 않는다): 기기에 기억하지 않고, 켜면 행사 · 가게 종류를 푼다
let funOn=false;
function dropFunPlaces(){if(!funOn)return;funOn=false;funLayer?.setEnabled(false);closeFunPlace()}   // 다른 것을 켤 때 조용히 끈다(다시 그리기 · 앱 알림은 부른 쪽이)
function setFunPlaces(on:boolean){if(!on)dropFunPlaces();else{pickShopKind(null);closeShops();if(eventsOn)setEvents(false);funOn=true;funLayer?.setEnabled(true)}
  drawKindBar();appBridge?.prefsChanged(prefsState())}
// 상단 줄의 가게 종류(기기에 기억하지 않는다 — 지도를 다시 열면 전체): 고른 종류만 지도 · 건물 목록에, 같은 칸을 다시 누르면 전체
let shopKind:ShopKind|null=null;
function pickShopKind(kind:ShopKind|null){if(kind===shopKind)return;shopKind=kind;shopList?.setKind(kind);closeShops()}   // 열려 있던 가게 목록은 앞 종류의 것이라 닫는다
// 가게를 숨기는 모드(map.shops 거짓): 들어가면 열려 있던 가게 목록도 닫는다. 모드가 바뀔 때마다 applyTheme 가 부른다
function syncShops(){const quiet=!modeCtl.settings().map.shops;if(quiet)closeShops();shopList?.setQuiet(quiet)}
function closeShops(){if(sheet.classList.contains('shops'))closeSheet()}   // 행사를 켤 때도: 행사가 켜진 동안은 가게 목록이 없다(앱은 행사 시트가 네이티브라 여기서만 닫힌다)
function setShopKind(kind:ShopKind|null){pickShopKind(kind);if(kind&&eventsOn)setEvents(false);else if(kind&&funOn)setFunPlaces(false);else drawKindBar()}
const kindBarBox=document.createElement('div');kindBarBox.className='event-kind-float';
function drawKindBar(){if(appBridge)return;if(!kindBarBox.isConnected)document.getElementById('map')?.append(kindBarBox);   // 앱 지도 모드: 상단 줄은 앱이(setPref events · setShopKind)
  renderView(viewNode(KindBar,{events:eventsOn,far:funOn&&map.getZoom()<FUN_PLACE_ZOOM,failed:funOn&&!!funLayer?.failed,onRetry:()=>{void funLayer?.load();drawKindBar()},onNear:()=>map.easeTo({zoom:FUN_PLACE_ZOOM+.3}),kind:shopKind,onEvents:()=>setEvents(!eventsOn),onKind:(kind:ShopKind)=>setShopKind(kind===shopKind?null:kind)}),kindBarBox)}
// 혼잡도 층(설정 「지도에 보기 · 혼잡도」 · 기본 켬 — 끄면 지도 색 · 이름표 · 누르면 안내만 숨김, 역 시트 · 길찾기 글 한 줄은 그대로)
function setCrowd(on:boolean){crowdOn=on;prefs.set('crowd',on?'on':'off');menu.press('toggleCrowd',on);if(!on)showCrowdTip(null);crowdLayer?.setEnabled(on);appBridge?.prefsChanged(prefsState())}
// 해 그림자 켬 · 끔(설정 「지도에 보기 · 그림자」 · 앱 setPref shadows 도 이 길): 끄면 그림자를 지우고 다시 셈하지 않는다
function setShadows(on:boolean){shadowsOn=on;prefs.set('shadows',on?'on':'off');menu.press('toggleShadows',on);updateSun();appBridge?.prefsChanged(prefsState())}
// 행사 시트(ui/event_sheet.mts · 속은 components/event_list.tsx): 행사가 켜져 있는 동안 떠 있는 칸 — 기존 아래 시트와 따로라 그쪽 동작은 그대로고, 그 시트 · 경로 막대 · 타고 가기 카드가 뜨면 CSS 로 물러난다.
// 목록은 내 위치(없으면 지도 가운데)에서 가까운 차례 · 줄을 누르면 그 위에 행사 모달. 앱 지도 모드는 앱이 제 시트로(null)
let listTab:ListTab='events';   // 시트의 탭(행사 · 명소) — 끄면 행사로
let eventsFailed=false,eventSheet:ReturnType<typeof createEventSheet>|null=null;
const eventPanel=document.createElement('section');eventPanel.className='sheet event-sheet';eventPanel.hidden=true;eventPanel.setAttribute('aria-label',tr('문화 · 명소'));
function drawEvents(){if(appMapMode())return;const layer=eventLayer,body=layer?.body??null,kind=layer?.kind??'all',at=map.getCenter();
  const from=myLocation?{lng:myLocation[0],lat:myLocation[1]}:at;let state:EventListState={kind:eventsFailed?'failed':'loading'};
  const group=funLayer?.group??'all';
  if(listTab==='sights'){const places=funLayer?.body;state=places?.places.length?{kind:'rows',rows:funPlaceRows(places,from,group).map(row=>({i:row.i,...funPlaceRowView(row)})),filtered:group!=='all'}:{kind:funLayer?.failed?'failed':'loading'}}
  else if(body){const rows=eventRows(body,from,kind);state={kind:'rows',rows:rows.map(row=>({i:row.i,place:eventRowView(row)})),filtered:kind!=='all'}}
  drawEventList(eventPanel,{tab:listTab,onTab:setListTab,state,kind,onKind:setEventKind,group,onGroup:setSightGroup,onPick:listTab==='sights'?openListedPlace:openListedEvent});eventSheet?.fit();
  if(!body&&eventsOn&&layer&&!eventsFailed)layer.load().then(()=>{if(!layer.body){eventsFailed=true;drawEvents()}})}   // 받으면 onLoad 가 다시 그린다
drawEvents();   // 속(손잡이 · 머리 · 목록 칸)을 먼저 그려 둔다 — 높이 셈이 그 칸을 찾는다
eventSheet=appMapMode()?null:createEventSheet(eventPanel);
// 종류 걸러보기: 고른 칸은 지도 핀 · 목록이 같이 따른다. 기기에 기억하지 않는다 — 행사를 끄면 전체로 돌아간다. 못 받았던 목록이면 다시 받아 본다
function setEventKind(kind:EventKind){eventLayer?.setKind(kind);eventsFailed=false;drawEvents();eventPanel.querySelector('.event-rows')?.scrollTo(0,0)}
// 명소 종류 줄: 행사와 같게 지도 점 · 목록이 같이 따르고, 끄면 전체로
function setSightGroup(group:SightGroup){funLayer?.setGroup(group);drawEvents();eventPanel.querySelector('.event-rows')?.scrollTo(0,0)}
// 탭 바꾸기: 접혀 있으면 목록이 보이게 낮은 높이로 편다. 못 받은 목록이면 다시 받아 본다(받으면 onLoad 가 다시 그린다)
function setListTab(tab:ListTab){listTab=tab;eventsFailed=false;if(tab==='sights'&&funLayer?.failed)void funLayer.load();drawEvents();eventPanel.querySelector('.event-rows')?.scrollTo(0,0);if(eventSheet?.place==='head')eventSheet.show(0)}
// 「가는 길」: 그 행사 자리(좌표)를 길찾기 도착으로 — 역 시트 「여기로 도착」과 같은 흐름(journey.openWith · 출발은 그 흐름의 기본값)
function routeToEvent(event:{name:string;lat:number;lng:number}){journey.openWith('to',{name:event.name.trim(),lat:event.lat,lng:event.lng})}
function openListedEvent(i:number){const event=eventLayer?.body?.events[i];if(!event)return;eventLayer?.choose(event);flyToListed(event);showEventModal(event)}
// 명소 탭에서 고른 곳: 같은 자리로 옮기고 즐길 곳 창(지도 핀을 누른 것과 같은 창)
function openListedPlace(i:number){const place=funLayer?.body?.places[i];if(!place)return;flyToListed(place);showFunPlace(place,[])}
// 목록에서 고른 행사: 안내판을 남기고 목록 시트에 가리지 않는 높이(화면 위 27%)로 간다 — 창을 닫으면 그 자리가 보인다
function flyToListed(spot:{lat:number;lng:number}){const pad=map.getPadding(),tall=map.getContainer().clientHeight,middle=(tall+(pad.top??0)-(pad.bottom??0))/2;
  map.flyTo({center:[spot.lng,spot.lat],zoom:Math.max(map.getZoom(),15.3),offset:[0,tall*.27-middle]})}
// 지도 검색(길찾기 장소 검색)에서 고른 행사 → 같은 모달. 찾은 뒤 목록을 다시 받았으면 자리가 바뀔 수 있어 이름으로 한 번 더 맞춰 본다
function openSearchedEvent(hit:{name:string;event?:{i:number}}){const event=hit.event&&eventLayer?.body?.events[hit.event.i];if(event&&wordsOf(event).name===hit.name)showEventModal(event)}
// 누른 자리의 행사 → 자세히 보기 모달(목록에서 고른 것과 같은 모양 · 아래 시트는 그대로). 행사가 없으면 false(버스 고르기 · 시트 닫기로 넘어간다)
function openEvent(point:{x:number;y:number}){const event=eventLayer?.pickAt(point)??null;eventLayer?.choose(event);if(!event)return openFunPlace(point);if(appBridge){appBridge.eventTap(eventTapInfo(event));return true}   // 앱 지도 모드: 웹 정보창(.sheet 는 숨김) 대신 앱에(eventTap)
  showEventModal(event);return true}
// 행사 모달: 화면 전체 위 칸 하나(body 끝 · 한 번에 하나) · 「가는 길」은 닫고 길찾기
const eventModalBox=document.createElement('div');document.body.append(eventModalBox);
function closeEventModal(){clearEventModal(eventModalBox)}
function showEventModal(event:DayEvent){if(appBridge)return;clearEventModal(eventModalBox);   // 앱 지도 모드: 행사 창은 앱이(누름은 eventTap)
  drawEventModal(eventModalBox,{view:eventModalView(event),onRoute:()=>{closeEventModal();routeToEvent(event)},onClose:closeEventModal})}
// 누른 자리의 즐길 곳 → 자세히 보기 창(행사가 없는 자리면 openEvent 가 이어 부른다). 목록에 있던 것으로 바로 열고 주소 · 소개는 받아서 채운다. 앱 지도 모드는 앱에(funPlaceTap)
let funShown:FunPlace|null=null;
function openFunPlace(point:{x:number;y:number}){const [place,...others]=funLayer?.pickAt(point)??[];if(!place)return false;if(appBridge)appBridge.funPlaceTap(funPlaceTapInfo(place),others.map(funPlaceTapInfo));else showFunPlace(place,others);return true}
function closeFunPlace(){funShown=null;clearFunPlaceModal(eventModalBox)}
function showFunPlace(place:FunPlace,others:FunPlace[]){clearFunPlaceModal(eventModalBox);funShown=place;
  const draw=(detail:FunPlaceDetail|null|'failed')=>drawFunPlaceModal(eventModalBox,{view:funPlaceView(place,detail,funLayer?.attribution??[]),others:others.map(other=>({id:other.id,kind:other.kind,name:funPlaceView(other,null,[]).name})),onOther:id=>{const next=others.find(other=>other.id===id);if(next)showFunPlace(next,[place,...others.filter(other=>other!==next)])},onRoute:()=>{closeFunPlace();routeToEvent({name:funPlaceRouteName(place),lat:place.lat,lng:place.lng})},onClose:closeFunPlace});
  draw(null);void funLayer?.detail(place.id).then(detail=>{if(funShown===place)draw(detail)})}
function prefsState(){return {devTools,prebuild:prebuildWant(),saver:saverOn,speed:modeCtl.speed,speedNote:speedNote(),events:eventsOn,funPlaces:funOn,crowd:crowdOn,shadows:shadowsOn}}
menu.press('togglePrebuild',prebuildWant());menu.press('toggleSaver',saverOn);menu.press('toggleCrowd',crowdOn);menu.press('toggleShadows',shadowsOn);
// 설정의 「위치 동의」 스위치(앱 지도 모드는 앱 메뉴에 있다). 끄기: 동의 기록을 지우고 위치 받기를 멈춘다(내 위치 점 · 단추 끔). 켜기: 동의 시트 — 취소하면 꺼짐 그대로, 답하면 초점을 스위치로 돌려준다
function withdrawLocation(){
  locationConsent.withdraw();stopHere();forgetSavedHere();
}
if(!appMapMode()){menu.press('toggleLocation',locationConsent.agreed());locationConsent.subscribe(on=>menu.press('toggleLocation',on));menu.on({switches:{toggleLocation:()=>{
  if(locationConsent.agreed())withdrawLocation();else void locationConsent.ensure().then(()=>document.getElementById('toggleLocation')?.focus({preventScroll:true}));
}}})}
// 위치 받기를 멈추고 지도에서 내 위치를 지운다(웹 철회 · 앱 다리 forgetHere). 타고 가는 중인 안내는 그대로 둔다
function stopHere(){
  const control=geolocate as unknown as {_watchState:string;_clearWatch():void};
  if(control._watchState!=='OFF'){control._clearWatch();control._watchState='OFF';
    geolocateButton?.classList.remove('maplibregl-ctrl-geolocate-active','maplibregl-ctrl-geolocate-active-error','maplibregl-ctrl-geolocate-background','maplibregl-ctrl-geolocate-background-error','maplibregl-ctrl-geolocate-waiting')}   // 켜진 모양이 남으면 위 누름 처리가 「이미 켜짐」으로 보고 막아 동의 시트가 다시 안 떴다(2026-12-29)
  myLocation=null;lastFix=null;compass?.sync();phoneHeading(null);me.clear();trainFrameSoon(0);
  (map.getSource('me') as maplibregl.GeoJSONSource|undefined)?.setData({type:'FeatureCollection',features:[]});
}
// 길찾기 · 이어 갈 타고 가기 · 승차권 초안 · 개발자 기록이 쥔 내 위치 좌표를 비운다
function forgetSavedHere(){journey.forgetHere();forgetRideHere(rideStore);forgetDraftHere();forgetRideLog()}
// 개발자 모드(앱 map/devMode.ts 와 같다): 개발자 회원(/api/me developer)에게만 메뉴 「개발 도구」 쪽에 보이고, 켠 값은 기기에 적는다(같은 이름 syung.dev-mode · on/off).
// 켜짐 = 지금 주소의 ?fakegps=1 — 누르면 적고 붙이거나 빼서 지도를 다시 연다(# 는 그대로). 켜 둔 개발자 회원이면 회원을 받자마자 ?fakegps=1 로 다시 연다(앱처럼 지도는 그 전에 한 번 뜬다).
// 앱 지도 모드(#app)는 앱 메뉴에 같은 칸이 있어 웹 칸은 늘 숨김(회원을 받지 않는다 — 아래 !appBridge)
const DEV_MODE_STORE='syung.dev-mode';
const devModeStored=()=>{try{return localStorage.getItem(DEV_MODE_STORE)==='on'}catch{return false}};
const reopenFakeGps=(on:boolean)=>{const url=new URL(location.href);if(on)url.searchParams.set('fakegps','1');else url.searchParams.delete('fakegps');location.assign(url.href)};
const devModeAllowed=(developer:boolean)=>{devToolsFor(developer);if(developer&&devModeStored()&&!fakeGpsPage)reopenFakeGps(true)};
menu.press('toggleDevMode',fakeGpsPage);menu.on({switches:{toggleDevMode:()=>{try{localStorage.setItem(DEV_MODE_STORE,fakeGpsPage?'off':'on')}catch{/* 못 적으면 다음에 꺼진 채로 시작할 뿐 */}reopenFakeGps(!fakeGpsPage)}}});
// 개발 도구(2026-12-29 사용자 「메뉴 빼긴한데 개발자들한테만 노출되게」): 개발자 회원인지가 바뀌면 절전 · 미리 짓기 · 성능 숫자를 다시 정하고 메뉴 줄을 보이거나 숨긴다.
// 고른 값은 이 기기에 남아 있다 — 개발자일 때만 따른다. 웹은 회원 답(devRides), 앱 지도 모드는 다리 rideLogDeveloper 가 부른다. 앱의 성능 숫자는 앱이 정한다(다리 measure)
function devToolsFor(on:boolean){if(on===devTools)return;devTools=on;prebuildOn=null;saverOn=saverStart({developer:on,saved:prefs.get('saver'),hash:location.hash});
  menu.press('togglePrebuild',prebuildWant());menu.press('toggleSaver',saverOn);if(!saverOn)namesRest(false);trainFrameSoon(0);prebuildCity();
  if(!appMapMode()){showFps(location.hash.includes('fps')||on&&prefs.get('fps')==='on');menu.press('toggleFps',measuring)}
  menu.developer(on);modeGate.developer(on);if(!on)leavePage('menuDevTools');appBridge?.prefsChanged(prefsState())}
function setFps(on:boolean){prefs.set('fps',on?'on':'off');showFps(on);menu.press('toggleFps',on)}
menu.on({switches:{toggleFps:()=>setFps(!measuring),togglePrebuild:()=>setPrebuild(!prebuildWant()),toggleSaver:()=>setSaver(!saverOn),toggleCrowd:()=>setCrowd(!crowdOn),toggleShadows:()=>setShadows(!shadowsOn)}});
// 언어(2026-12-09 사용자 「설정에 언어 변경」): 고른 값은 이 기기에(prefs lang · auto 가 기본 = 기기 · 브라우저 언어). 언어는 첫 스크립트가 사전을 끼워 넣을 때 정해지니 바꾸면 지도를 다시 연다
// 주소의 ?lang 은 고른 값보다 먼저라 다시 열 때 뺀다. 앱 지도 모드는 메뉴 줄이 숨어 부르지 않는다(앱이 ?lang 로 정함)
menu.language(prefs.get('lang')??'auto');
// 고른 언어를 적고 화면을 다시 연다(설정의 언어 쪽 · 위치 동의 시트가 같이 쓴다)
menu.on({language:choice=>{if(choice===(prefs.get('lang')??'auto'))return;prefs.set('lang',choice);const url=new URL(location.href);url.searchParams.delete('lang');location.assign(url.href)}});
// ---- settings (header hamburger → right drawer): on/off switches ----
let leavePage=(_id:string)=>{};
{
  map.on('zoom',syncZoomOut);syncZoomOut();   // 축소하면 기본 지하철
  map.on('zoom',appStatus);appStatus();   // 앱 다리에 줌이 바뀔 때마다 알린다(머리줄 줌 표시는 뺐다)
  const btn=$('settingsButton'),panel=$('settingsPanel');
  menu.icons(ICONS.coaster,ICONS.speed);
  // 설정 서랍(햄버거): 열 때 hidden 을 풀고 한 프레임 뒤 .open 으로 밀어 내고, 닫을 때 .open 을 떼고 밀려 들어간 뒤 hidden.
  // 버스 층은 panel.hidden=true 로 바로 닫는다 — 그래서 '열림'은 hidden 이 아니고 .open 이 붙은 때다
  const isOpen=()=>!panel.hidden&&panel.classList.contains('open');
  // 두 단계: 목록(#menuRoot)의 항목을 누르면 그 쪽(.menu-page)만 보이고 머리 제목이 그 이름, ‹ 로 목록에 돌아온다. 다시 열면 늘 목록부터
  const root=$('menuRoot'),back=$('menuBack'),title=$('settingsTitle'),pages=[...panel.querySelectorAll<HTMLElement>('.menu-page')];let pageFrom:HTMLElement|null=null;
  const slide=(el:HTMLElement,cls:string)=>{el.classList.remove('menu-in','menu-out');if(!slideMs)return;void el.offsetWidth;el.classList.add(cls)};
  const showPage=(id:string|null|undefined,animate=true)=>{
    const page=id?$(id):null;
    for(const p of pages)p.hidden=p!==page;
    root.hidden=!!page;back.hidden=!page;
    title.textContent=page?(page.getAttribute('aria-label')||page.querySelector('h3')?.textContent||''):tr('메뉴');
    if(!animate)return;
    if(page){slide(page,'menu-in');back.focus({preventScroll:true})}
    else{slide(root,'menu-out');pageFrom?.focus({preventScroll:true})}
    panel.querySelector('.menu-body')!.scrollTop=0;
  };
  for(const item of root.querySelectorAll<HTMLElement>('[data-menu-page]'))item.onclick=()=>{pageFrom=item;showPage(item.dataset.menuPage);if(item.dataset.menuPage==='menuModes')coasterEnter.warm()};   // 모드 메뉴를 연 사람만 롤코 자료를 미리 받는다
  back.onclick=()=>showPage(null);
  leavePage=id=>{if($(id).hidden)return;showPage(null,false);if(isOpen())$('settingsClose').focus({preventScroll:true})};   // 연 쪽의 줄이 사라지면(개발자가 아니게 됨) 목록으로
  const slideMs=matchMedia('(prefers-reduced-motion: reduce)').matches?0:260;let closeTimer=0;
  const setOpen=(o:boolean)=>{
    clearTimeout(closeTimer);btn.setAttribute('aria-expanded',String(o));
    if(o){showPage(null,false);panel.classList.remove('open');panel.hidden=false;measureCover();panel.classList.add('open');void theme.openSky();$('settingsClose').focus({preventScroll:true});return}
    theme.closeSky();trainFrameSoon(0);panel.classList.remove('open');closeTimer=setTimeout(()=>{if(!panel.classList.contains('open'))panel.hidden=true},slideMs);
  };
  const close=()=>{if(!isOpen())return;setOpen(false);btn.focus({preventScroll:true})};
  // 서랍이 덮은 곳의 왼쪽 끝은 열 때 · 화면 크기 · 서랍 class(hidden) 가 바뀔 때만 잰다(그릴 때마다 재면 레이아웃을 다시 셈).
  // 지도 폭 − 서랍 폭(offsetWidth 는 미끄러지는 transform 과 상관없다). 경로 고르기(.with-map)는 휴대폰(780px 이하 — syung.css 의 같은 미디어 조건)에서만 아래 절반 시트라 오른쪽 서랍이 아니다 — 그때만 가린 열차를 따지지 않는다(null). 데스크톱에선 오른쪽 서랍 그대로라 잰다. 폭이 780 을 넘나들면 resize 가 다시 잰다
  // 버스 층이 hidden 으로 바로 닫아도 isOpen 이 거짓이라 null — 가려졌던 열차는 1초 안에 다시 움직인다. 덮는 곳이 바뀌면 열차 프레임을 바로 부른다
  let coverLeft:number|null=null;const sheetPhone=matchMedia('(max-width:780px)');
  const measureCover=()=>{const next=panel.hidden||panel.classList.contains('with-map')&&sheetPhone.matches?null:map.getContainer().clientWidth-panel.offsetWidth;if(next!==coverLeft){coverLeft=next;trainFrameSoon(0)}};
  drawerCover=()=>isOpen()?coverLeft:null;
  new MutationObserver(measureCover).observe(panel,{attributes:true,attributeFilter:['class','hidden']});
  addEventListener('resize',()=>{if(isOpen())measureCover()});
  btn.onclick=e=>{e.stopPropagation();setOpen(!isOpen())};
  $('settingsClose').onclick=close;
  // 지도 모드를 고르면 서랍을 닫아 바뀐 지도를 바로 보인다(2026-11-28 사용성 조사 #7). 스타크래프트 · 세계 여행을 켤 땐 그 아래 종족 · 나라 줄이 열리니 그 줄에서 고를 때 닫는다. 롤코 열차 속도는 모드가 아니라 닫지 않는다
  // 잡는 단계(capture)에서 본다 — 단추의 onClick 이 눌림(aria-pressed)을 바꾸기 전 상태로 '켜는 중'을 가린다
  const MODE_SWITCHES=['toggleSimcity','toggleJoseon','toggleStarcraft','toggleRetro','toggleWatercolor','toggleColorpen','toggleSketch','toggleFlat','toggleNation','toggleCoaster'],OPENS_ROW=['toggleStarcraft','toggleNation'];
  $('menuModes').addEventListener('click',e=>{
    const pick=(e.target as Element).closest<HTMLButtonElement>('button');if(!pick||pick.disabled)return;
    const turningOn=pick.getAttribute('aria-pressed')!=='true';
    if(MODE_SWITCHES.includes(pick.id)?!(turningOn&&OPENS_ROW.includes(pick.id)):pick.dataset.race!=null||pick.dataset.nation!=null)close();
  },true);
  // 지도와 함께 보는 쪽(.with-map — 승차권 경로 고르기)에서는 지도 · 서랍 · 지도 조작 단추(+ − · 내 위치) · 아래 시트 위에서 누르기 시작했으면 서랍을 닫지 않는다.
  // 끌다가 서랍 · 머리줄 위에서 손을 떼면 click 이 둘의 공통 조상(body)으로 와 '밖을 눌렀다'로 읽히기 때문(누르기를 시작한 곳으로 본다). 길찾기 같은 지도 위 단추는 지금처럼 닫는다
  let pressKeeps=false;
  document.addEventListener('pointerdown',e=>{const at=e.target as Element|null;pressKeeps=panel.classList.contains('with-map')&&!!at&&(panel.contains(at)||map.getCanvasContainer().contains(at)||!!at.closest?.('.maplibregl-ctrl,.sheet'))},true);
  document.addEventListener('pointerup',()=>setTimeout(()=>{pressKeeps=false}),true);   // click 은 손을 뗀 바로 뒤에 오므로 그 뒤에 푼다(끌기만 하고 click 이 안 와도 남지 않게)
  // 안쪽인지는 composedPath(누른 순간의 길)로 본다 — 서랍 안 단추의 click 처리가 자기 목록을 다시 그리면 누른 요소가 문서에서 빠져 panel.contains 가 거짓이 된다
  document.addEventListener('click',e=>{if(pressKeeps){pressKeeps=false;return}const path=e.composedPath();if(isOpen()&&!path.includes(panel)&&!path.includes($('locConsentSheet')))setOpen(false)});   // 뒤 가림막(.menu-scrim)을 누르면 여기로 온다. 「위치 동의」 스위치가 서랍 위에 띄운 동의 시트에서 답해도 서랍은 그대로다
  document.addEventListener('keydown',e=>{
    if(!isOpen())return;
    if(e.key==='Escape'){close();return}
    if(e.key!=='Tab')return;   // 서랍이 열려 있는 동안 Tab 은 서랍 안에서만 돈다
    const items=[...panel.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input')].filter(el=>el.offsetParent);if(!items.length)return;   // 내 정보 쪽의 링크 · 입력칸도 돈다
    const first=items[0]!,last=items[items.length-1]!;
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  });
}
// 회원(로그인 줄 · 내 정보 · 승차권): 첫 화면 코드에 넣지 않고 지도가 한 번 다 그려진 뒤 받는다. 로그인에서 돌아온 주소(#login=…)면 바로,
// 그 전에 메뉴 버튼을 누르면 그때 바로(지도를 기다리느라 메뉴 칸이 늦게 뜨지 않게). 한 번만 받는다
// 회원 기능이 꺼져 있으면 user/account 가 개발자 아님으로 알려 기기에 쌓인 타고 가기 기록 · 옛 기기 id 를 지운다. 서버에 못 닿아 모르면 지우지 않는다 — 개발자의 못 보낸 기록이 새로고침 한 번에 사라진다(2026-12-29 · 앱 rideLogDeveloperOf 와 같게). 모르는 동안은 쌓지도 보내지도 않는다
// 로그아웃 · 탈퇴(signedOut): 타고 가기를 끝내고 이어 가기 저장(subway-ride)까지 지운 뒤 길찾기를 처음 상태로(2026-12-03 사용자 「전부 초기화」 — 기기 설정은 그대로)
if(!appBridge){const mapLoaded=new Promise<void>(done=>map.once('load',()=>done()));let desk:Promise<AccountDesk|undefined>|null=null;const go=()=>desk??=import('./user/account.mts').then(m=>m.initAccount({colors,routeMap:ticketRoute,myLocation:()=>myLocation,journeyReturn:search=>journey.ticketReturn(search),mapLoaded,ensureLocation:()=>locationConsent.ensure(),memberKnown:id=>journey.placeMember(id),savedTickets:picks=>journey.savedTickets(picks),quietLocation,stations,signedOut:()=>{rideShare?.ended(false);rideAlong.stop();saveRide(rideStore,null);journey.reset()},devRides:on=>{devModeAllowed(on);showDevZoom(on);rideDeveloper=on;rideDeveloperKnown=true;devRideLog?.setDeveloper(on);rideAlong.logReady()}})).catch(()=>undefined);ticketDesk=go;accountDesk=go;
  // 타고 가기 기록기: 회원 받기와 같은 때 한 번(로그인 기능이 꺼져 있어도 · 못 받으면 다음 부를 때 다시). 401 · 403(옛 서버)이면 떼어 낸다
  let rideLogAsked=false;   // 가짜 GPS 페이지(?fakegps=1)도 기록하되 패널이 켜져 가짜 위치를 보내는 동안의 사건에 fakeGps:true 를 싣는다 — 실제 탑승과 구분(2026-12-03 사용자 「가짜 표시 붙여서 남겨줘」 · 옛 2026-11-26 ⓐ 「안 보냄」을 바꿈)
  const startRideLog=()=>{if(rideLogAsked)return;rideLogAsked=true;import('./user/dev_ride_log.mts').then(m=>{const log=m.browserRideLog(()=>{if(devRideLog===log)devRideLog=null},undefined,fakeGpsSending);if(rideDeveloperKnown)log.setDeveloper(rideDeveloper);devRideLog=log;rideAlong.logReady()}).catch(()=>{rideLogAsked=false})};
  const goAll=()=>{startRideLog();return go()};   // colors: 승차권 경로 띠(길찾기와 같은 노선 색)
  if(location.hash.includes('login='))goAll();else{map.once('idle',()=>'requestIdleCallback' in window?requestIdleCallback(goAll,{timeout:4000}):setTimeout(goAll,1500));
    for(const type of ['pointerdown','click'])document.getElementById('settingsButton')?.addEventListener(type,goAll,{once:true})}}
map.on('move',scheduleLabels);map.on('resize',scheduleLabels);
feed.start();
window.__subwayWebGL={map,me,get roofLabels(){return roofLabels},setNightLook,get nightLook(){return {...nightLook}},get nightDebug(){return {night:nightNow(),mapLayer:!!map.getLayer('city-night-bloom'),mapFx:!!mapBloom.fx,mapErr:mapBloom.fx?map.painter.context.gl.getError():null,order:map.getStyle().layers.map(l=>l.id).slice(-12)}},modeSettings:(name:string)=>modes.settings(name),explainMode:(name:string)=>modes.explain(name),get cityBuildings(){return cityBuildings},loadModeKit,cityViaduct,setSimcity,setJoseon,setStarcraft,setCoaster,setRetro,get retro(){return modeCtl.current==='retro'},setSketch,get sketch(){return modeCtl.current==='sketch'},setWatercolor,get watercolor(){return modeCtl.current==='watercolor'},setColorpen,get colorpen(){return modeCtl.current==='colorpen'},setFlat,get flat(){return modeCtl.current==='flat'},setNation,get nation(){return NATIONS.includes(modeCtl.current)?modeCtl.current:null},get simcity(){return modeOn.simcity},get joseon(){return modeOn.joseon},get starcraft(){return modeOn.starcraft?modeCtl.current:null},get coaster(){return modeOn.coaster},refreshLive,updateSun,applyTheme,sunPosition,trackPoint,edgeCoords,coasterRises,coasterProfile,inversion,loopD,get paths(){return paths},get byId(){return byId},get plans(){return planner.plans},get renderer(){return map.getCanvas().getContext('webgl2')?'webgl2':'none'},showTrainPopup,startRide,stopRide,get ride(){return rider.ride},get c88(){return CoasterTrain.last},get ships(){return TurtleShips.last},get convoy(){return UnitConvoy?.last??null},get frames(){return {...frameStats}},get sky(){return SkyUnits?.last??null},rideFrame,set rideSeat(v:typeof rider.seat){rider.seat=v}};
