// 앱 ↔ 지도 다리(웹 쪽): 슝 앱(React Native · Expo)이 웹뷰에 이 지도를 앱 지도 모드(주소 #app — index.html 첫 스크립트가 html[data-app=map])로 띄우면
// 지도 → 앱: window.ReactNativeWebView.postMessage(JSON 글자) — ready · stationTap · trainTap · modeChanged · error
//   v2(더하기만): themeChanged · trainUpdate · trainGone · followChanged · rideChanged · prefsChanged · status · sky · busTap · busUpdate · busClosed · rideAlerts · eventTap · view · rideCard · rideSky · rideLeg
// 앱 → 지도: 웹뷰의 postMessage(JSON 글자 — iOS 는 window, Android 는 document 의 message 이벤트) — showRoute · clearRoute · focusStation · setMode
//   v2(더하기만): setTheme · setPadding · setInsets · watchTrain · unwatchTrain · followTrain · stopFollow · startRide · stopRide · setPref · skyOpen
//   · closeBus · followBus · busRoute · busRefresh · busStopView · setEventKind · focusPoint · askView · rideBegin · rideAct · placeMarker · rideArrived · centerPin · forgetHere
// 문화행사 앱 네이티브(2026-11-30 더하기만 · version 2 그대로 · 계획서 plans/feature/20261129-슝-데이트-코스-외국인-관광-제휴.md ←8): 웹 행사 단추 · 칸 줄 · 목록 · 모달은 앱 지도 모드에서 안 쓰고
//   지도 핀만 웹이 그린다 — 분류 거르기(setEventKind · 명소 묶음은 2026-12-23 더하기만 setSightGroup) · 그 자리로 옮기기(focusPoint) · 지도 가운데 묻기(askView → view)는 앱이 부른다
// 타고 가기 이어 가기(2026-11-30 더하기만): ready.ride — 다시 뜬 지도가 이어 가는 타고 가기(없으면 null · ReadyRide)
// 타고 가기 앱 카드(2026-11-30 더하기만 · ←10): 엔진(ui/ride_along)은 웹이 그대로 돌리고 카드만 앱이 그린다 — rideCard(카드 글 · 바뀔 때만 · null = 끝) ·
//   rideSky(내릴 곳 날씨 — 웹이 받아 보낸다) / rideBegin(지금 showRoute 한 경로로 출발 · 2026-12-03 선택 칸 from = 출발 이름 — 개발자 기록 start 의 origin, 없으면 안 싣는다) · rideAct(카드 단추 — ui/ride_along RideCardActionsLike 와 1:1)
// 타고 가기 지금 자리(2026-12-01 더하기만 · version 2 그대로 · 계획서 plans/feature/20261130-슝-앱-잠금화면-다이내믹아일랜드-길찾기.md): rideLeg — 구간 차례 · 단계 · 붙든 열차
//   (앱이 Live Activity 를 서버 PUT /api/ride/activity 에 등록할 때 leg · step · trainNo 로 싣는다 · 2026-12-17 alightAt 더함 — 지금 구간 내릴 역 시각(마지막 걷기면 목적지 도착 시각), 유닉스 초 · 모르면 null · 바뀔 때만 · null = 끝 · 도착 ·
//    walk 선택 칸 — 마지막 걷기의 길을 다시 찾았을 때만 {seconds, metres, path} · 앱이 잠긴 동안 그 길로 셈한다 · 서버로는 안 보낸다)
// 개발자 타고 가기 기록(2026-12-03 더하기만 · version 2 그대로 · 계획서 plans/task/20261203-syung-fe-앱-지도-모드에서도-개발자-타고-가기-기록-POST-api-me-ride.md "공통 스펙"):
//   웹뷰는 운영 서버에 POST 를 못 하고(CORS 는 GET 만) 앱 토큰은 다리에 싣지 않아 보내기는 앱이 한다 — rideLogDeveloper(앱 → 지도: 개발자 회원인가 · ready 전에 오면 ready 때 쓴다) ·
//   rideLogSend(지도 → 앱: POST /api/me/rides 본문의 events 그대로 · id) · rideLogSent(앱 → 지도: 그 id 의 HTTP 상태 · 연결 실패는 0). 쌓기 · 다시 보내기는 웹 기록기(user/dev_ride_log)
// 고른 곳 새싹이(2026-12-04 더하기만 · version 2 그대로 — 판이 다르면 옛 앱에 알림이 뜬다 · 계획서 plans/task/20261204-syung-app-길찾기-결과에서-뒤로-목록-다시-누르면-접기-안드로이드-back-단계별-.md): placeMarker(앱 → 지도) —
//   lat · lng 가 있으면 그 자리에 고른 곳 마커(웹 길찾기의 작은 시트와 같은 것), 둘 다 없으면 지운다. 하나만 있거나 범위 밖 수면 bad_field
// 타고 가기 도착 맞추기(2026-12-04 더하기만 · version 2 그대로 · 계획서 plans/task/20261204-syung-app-타고-가기-도착-맞추기-잠금-화면이-도착으로-끝났으면-앱으로-돌아올-때-.md "공통 스펙"): rideArrived(앱 → 지도 · 다른 칸 없음) —
//   잠금 화면 Live Activity 가 서버에서 「슝 도착!」으로 끝났다. 타고 가는 중이면 단계 · 위치 · 시각과 상관없이 평소 도착과 같은 길로 넘기고, 타고 가기가 없거나 이미 도착이면 조용히 무시한다(같은 도착에 두 번 올 수 있다)
// 위치 동의 철회(2026-12-17 더하기만 · version 2 그대로 · 계획서 plans/task/20261217-syung-app-앱에서-위치-동의를-철회하면-개발자-기록-좌표도-비우기.md "공통 스펙"): forgetHere(앱 → 지도 · 다른 칸 없음) —
//   앱 메뉴에서 철회했다. 웹 설정의 철회처럼 쌓인 내 위치 좌표(개발자 타고 가기 기록 포함)를 비우고 지도의 내 위치 캐릭터 · 단추 켜짐을 지운다 — 그새 다시 동의해 위치가 켜져 있으면 좌표만(2026-12-29) (좌표 없는 기록 · 타고 가는 중인 안내는 그대로)
// 화면 가장자리 여백(2026-12-09 더하기만 · version 2 그대로 · 계획서 plans/task/20261209-syung-app-Android-하단-백버튼-줄과-겹치는-화면-전체-점검-햄버거-메뉴와-지.md): setInsets(앱 → 지도) —
//   top · bottom · left · right(화면 px · 0 이상). Android 웹뷰(Chrome 133 실측)는 env(safe-area-inset-*) 가 늘 0 이라 지도 출처 등이 내비 줄 밑에 깔린다 —
//   앱이 아는 안전 영역을 받아 html 의 --app-inset-* 에 넣고, syung.css 의 --safe-* 가 env() 와 이 값 중 큰 쪽을 쓴다(안 보내면 env() 그대로)
// 지도 길게 누름(2026-12-10 더하기만 · version 2 그대로 · 계획서 plans/feature/20261210-슝-지도-길게-눌러-출발-도착.md 「계약 정본」): mapLongPress(지도 → 앱) —
//   빈 자리를 길게 눌렀다(lat · lng = 누른 자리). 웹은 작은 창을 안 띄우고 앱이 「여기서 출발 · 여기로 도착」을 묻는다. 역 · 열차 · 행사 · 버스 위 · 타는 중이면 안 보낸다
// 지도에서 고르기(2026-12-10 더하기만 · version 2 그대로 · 같은 계획서): centerPin(앱 → 지도 · on:boolean) — true 면 지도 가운데(setPadding 반영)에 슝 마커를 고정해 그리고
//   지도를 움직이면 따라간다, false 면 지운다(placeMarker 와 따로 · 타는 중엔 안 그림). 고른 좌표는 앱이 기존 askView → view 로 받는다
// 타고 가기 버스 정류장 이름(2026-12-13 더하기만 · version 2 그대로 · 계획서 plans/task/20261213-syung-fe-슝-위치-공유-화면-버스-안-타고-출발지에-있는데-먹골역-가는-중-버스-.md · syung-app 과 맞춤): rideBusStops(지도 → 앱) —
//   stops 는 지금 타고 가는 길(rideBegin 한 showRoute 길 · ready.ride 이어 가기 길)의 legs 와 같은 길이 · 같은 차례. 버스 구간은 bus/layer journeyStops 그대로(모르면 null) · 버스 아닌 구간은 null.
//   타고 가기 시작 · 이어 가기 뒤 한 번, 그 뒤 버스 자료가 늦게 와 값이 바뀔 때만. 앱은 위치 공유 본문 버스 구간 stations 로 싣는다(모양 검사는 앱이 lib/ride-share-send shareBusStops 로 다시)
// 건물 가게 목록(2026-12-17 더하기만 · version 2 그대로 · 계획서 plans/task/20261216-syung-fe-슝-선택한-건물이-지도-움직일-때-깜빡이는-것-고치기-건물-가게-목록에-.md): 이 시트만 앱 지도 모드에서도 웹이 그린다 —
//   shopsOpened(지도 → 앱 · 칸 없음): 건물 · 지하상가를 눌러 시트가 열렸다(다른 건물로 바뀔 때도 또 온다) — 앱은 제 시트 · 길찾기 단추를 치운다 ·
//   shopsClosed(지도 → 앱 · 칸 없음): 닫혔다(끌어내림 · 빈 곳 누름 · closeShops) · closeShops(앱 → 지도 · 칸 없음): 앱이 다른 시트를 열거나 Android 뒤로 가기 — 안 열려 있으면 조용히
// 가게 종류 칸 · 행사 시트(2026-12-17 더하기만 · version 2 그대로 · 계획서 plans/task/20261217-syung-fe-슝-지도-상단-가게-종류-칸-줄-행사-고르기-창-가게-그림-8종.md 「다리 계약」): setShopKind(앱 → 지도 · kind: SHOP_KIND_IDS 하나 또는 null = 전체) — 그 종류 가게만 지도 · 건물 목록에.
//   한 번에 하나만은 지도가 지킨다: 종류를 주면 지도가 행사를 끄고 prefsChanged 로 알린다 · setPref events true 면 지도가 종류를 푼다(따로 알리지 않는다 — 앱은 prefs.events 가 켜지면 제 고른 종류를 푼다) ·
//   mapTap(지도 → 앱 · 칸 없음): 지도 빈 곳(역 · 열차 · 행사 · 버스 · 가게 건물이 아닌 곳)을 눌렀다 — 앱은 행사 시트가 떠 있으면 머리만 남게 내린다
// 지도 자리 되살리기(2026-12-17 더하기만 · version 2 그대로 · 계획서 plans/task/20261217-syung-fe-슝-앱-심시티-지도를-오래-밀면-발열-지도가-처음으로-돌아가는-것-원인-.md): 웹뷰가 죽어 지도가 처음부터 다시 떴을 때 보던 자리로 —
//   viewChanged(지도 → 앱 · lat · lng · zoom · pitch · bearing): 지도가 멈춘 자리. 계속 움직이면(따라가기는 장면마다 멈춤 알림이 온다) VIEW_GAP_MS 에 한 번 · 마지막 자리는 늦게라도. ready 전 · 롤코 1인칭으로 타는 중은 안 보낸다 ·
//   restoreView(앱 → 지도 · 같은 다섯 칸 + mode): 다시 뜬 뒤 ready 를 받으면 한 번. 움직임 없이 옮기고 모드를 켠다. 경로 · 따라가기 · 타고 가기가 이미 화면을 잡고 있으면 모드만. 칸 하나라도 틀리면 통째로 무시하고 error bad_field
// 소개 사이트에 끼운 지도(2026-12-24 더하기만 · version 2 그대로 · 계획서 plans/task/20261224-syung-fe-소개-사이트에-끼운-지도가-움직일-때-끊기는-것-고치기.md):
//   embedMove(소개 사이트 → 지도 · restoreView 와 같은 여섯 칸): 목표 자리. 첫 번은 바로 놓고, 다음부터는 지도가 프레임마다 부드럽게 쫓는다(부모가 사이 자리를 셈해 보내지 않는다 · 바뀔 때만 보내면 된다).
//   모드는 지금과 다를 때만 켠다. 이 창을 끼운 부모가 https://syung.novum-lab.com(개발은 로컬)일 때만 받는다 — 앱 · 다른 창에는 없는 명령(unknown_type). 셈은 ui/embed_move
// 버그 신고 진단(2026-12-22 더하기만 · version 2 그대로 · 계획서 plans/task/20261222-syung-be-슝-앱-버그-신고-폰에-7일-진단-기록-메뉴-버그-신고-버튼-모든-사용자.md · syung-app 과 맞춤):
//   diagBeat(지도 → 앱 · at: 보낸 시각 유닉스 ms): ready 뒤 1초마다 · 탭이 숨겨진 동안은 안 보낸다 — 앱이 간격 2초 넘으면 stall{where:'web'} ·
//   diagEvent(지도 → 앱 · event): {k:'error', msg, stack?} 잡히지 않은 오류 · {k:'net', path, status, ms} 슝 API 실패 — ready 전에도 보낸다(뜨다 죽은 오류가 가장 쓸모 있다). 고르기는 lib/app_diag
// 메시지 이름 · 칸은 계획서(plans/feature/20261030-슝-앱-만들기.md) 6절 "다리 v2" 표 — 바꾸면 앱도 같이 바꾼다(version 을 올린다).
// 폰 방향(2026-12-18 더하기만 · version 2 그대로 · 계획서 plans/feature/20261218-슝-도보-회전-안내-나침반.md 「계약 정본」): heading(앱 → 지도 · heading:진북 0 · 시계 방향 도 · 화면 위쪽 기준 | null = 모름 · accuracy:± 도 | null) —
//   앱이 lib/heading createHeadingFeed 로 묶어 바뀔 때만 보낸다(지도는 다시 묶지 않는다). 앱이 뒤로 가거나 탈것을 타면 null · headingUp(앱 → 지도 · on) 폰 방향으로 지도 돌리기 ·
//   headingUp(지도 → 앱 · on) 바뀔 때 — 손으로 지도를 움직이면 지도가 스스로 끈다. 방향을 모르면 켜 달라고 해도 안 켜진다(그때는 on:false 로 답한다)
//   2026-12-18 7단계 더하기만: heading 에 pitch(폰 앞뒤 기울기 0~180도 · 0 평평 · 90 세움 | null · 없음 = 모름) — 지도 돌리기가 켜진 동안 지도 기울기가 따라간다
// 측정 상자(2026-12-20 10단계 더하기만 · version 2 그대로 · 같은 계획서 「계약 정본」 측정 상자): heading 에 at(센서가 잰 시각 · 유닉스 ms | null · 없음 = 모름 — 앱은 상자를 켠 동안만 싣는다) ·
//   measure(앱 → 지도 · on · sensor:{avg,p90,max,n,from:'sensor'|'js'} | null · hz | null) — 지도 왼쪽 아래 숫자 상자를 켜고 끈다. 켠 동안 앱이 1초마다 네이티브 센서 간격 · 화면 주사율을 다시 보낸다
// 즐길 곳(2026-12-22 더하기만 · version 2 그대로 · 계획서 plans/feature/20261222-슝-나루-즐길-곳-함께-쓰기.md 「계약 정본」): setPref key funPlaces · prefs.funPlaces · funPlaceTap(지도 → 앱 · place · others = 같은 자리에 겹친 다른 곳들, 없으면 []). 핀은 줌 15 부터(앱은 status.zoom 으로 안내).
//   「문화 · 명소」 하나로(2026-12-23 · 메시지 모양 그대로): setPref events 가 행사 · 즐길 곳을 같이 켜고 끈다(prefs.events · prefs.funPlaces 가 같이 온다). 가게 종류를 고르면 지도가 둘 다 끈다.
//   setPref funPlaces 는 그대로 받는다: 켜면 행사 · 종류를 풀고 즐길 곳만(지금 앱은 보내지 않는다) — 모두 prefsChanged 로 온다(종류가 풀린 것은 따로 알리지 않는다)
// 상태 알림(themeChanged · status · sky · prefsChanged · followChanged · rideChanged · rideAlerts · busUpdate · rideLeg)은 같은 값이면 다시 보내지 않고, ready 전에는 보내지 않는다.
// 이 파일은 고르기 · 검사만 한다(화면 · 지도는 본체가 넘긴 함수로) — 다른 화면 파일을 import 하지 않는다(본체가 같은 단계에서 요청).
import type { MapStation, TrainPlan } from '../trains/types.mts';
import type { JourneyLeg, JourneyPlan } from './journey.mts';
import type { BusSheetView } from '../bus/layer.mts';
import type { EventKind } from '../map/events.mts';
import type { SightGroup } from '../map/fun_places.mts';
import type { ShopKind } from '../map/shop_kinds.mts';
import type { RideCardView, RideFixAct, RideLegState } from '../lib/ride-along.mts';
import type { WeatherTalk } from '../map/sky_weather.mts';
import type { RideCardActionsLike } from './ride_along.mts';
import type { RideAnswer } from '../user/dev_ride_log.mts';
import type { DiagEvent } from '../lib/app_diag.mts';

export const APP_BRIDGE_VERSION = 2;
// 앱 지도 모드 버스 안내 글의 아래 자리(px): 시트 위로 8px · 경로 막대는 앱이 showRoute padding 으로 잡아 둔 자리, 큰 쪽(둘 다 없으면 0 — 바닥값은 syung.css)
export const appNoticeLift = (sheet:number, route:number):number => Math.max(sheet?sheet+8:0, route);

type Position = [number, number];
// 지도 → 앱
export interface StationInfo { id:number; name:string; lines:string[]; lat:number; lon:number }
export interface TrainInfo {
  id:string; line:string; trainNo:string; station:string; destination:string; direction:string; status:string;
  express:boolean; last:boolean; receivedAt:string|null;
}
// v2 상태 칸(값은 본체가 만든다 — 문장은 웹과 같은 글자)
export type ThemeChoice = 'auto' | 'light' | 'dark';
export interface ThemeState { choice:string; theme:'light' | 'dark'; note:string }
// events: 문화행사 층 켬(2026-11-29 더하기만 — 웹 메뉴 「문화 · 명소」와 같은 값 · 기기에 저장하지 않는다 — 지도를 새로 열면 늘 꺼짐 2026-12-17)
// crowd: 혼잡도 층 켬(2026-12-01 더하기만 — 웹 메뉴 「혼잡도」와 같은 값 · 기기 저장 subway-crowd · 없으면 켜짐)
// shadows: 해 그림자 켬(2026-12-13 더하기만 — 웹 메뉴 「그림자」와 같은 값 · 기기 저장 subway-shadows · 없으면 꺼짐 — 2026-12-13 기본 꺼짐으로)
// funPlaces: 즐길 곳 층 켬(2026-12-22 더하기만 — 「문화 · 명소」 하나로 events 와 같이 켜진다 · 기기에 저장하지 않는다)
// devTools: 개발자 회원의 값인가(2026-12-29 더하기만) — rideLogDeveloper on 을 받아 저장된 절전 · 미리 짓기를 적용한 뒤 true. false 면 일반 값이고 setPref prebuild · saver 는 듣지 않는다(앱은 true 일 때만 두 스위치를 그린다)
export interface PrefsState { devTools:boolean; prebuild:boolean; saver:boolean; speed:number; speedNote:string; events:boolean; funPlaces:boolean; crowd:boolean; shadows:boolean }
export interface LiveStatus { state:string; text:string }   // state: idle · loading · ok · error(trains/live_feed.mts)
export interface MapStatus { zoom:number; live:LiveStatus }
export interface SkyMotion { clouds:string|null; fall:string|null; trainSpeed:number }   // 이름 = brand/sky-<이름>.json · 지하철(sky-train)은 늘
export interface SkyState {
  layers:{ back:string; sun:string; front:string }; temp:string|null; sunset:string; sunrise:string; night:boolean; label:string|null; motion:SkyMotion;
}
export interface Seat { car:number; row:number; side:number }   // 칸 1 = 맨 앞 · 줄 1 = 칸의 맨 앞 · side -1 왼쪽 · 1 오른쪽(modes/coaster/first_person.mts)
export interface TrainRaw { station:string; status:string; direction:string; destination:string; recorded:string; ageSec:number; fetched:string }   // ui/train_sheet.tsx TrainRawView 와 같은 칸
export interface TrainUpdate { id:string; dest:string; now:string; raw:TrainRaw; ride:{ cars:number; rows:number; seat:Seat } | null }
export interface RideState { riding:boolean; id:string|null; text:string }
// 타고 가기 알림 예약 하나(계획서 plans/feature/20261111-syung-타고-가기-앱-알림.md 6절): id 예약 이름(같은 id 는 같은 알림 — 때 · 글이 바뀌면 다시 건다) ·
//  at 울릴 때(1970 기준 ms — 이미 지났으면 바로 띄운다) · title 알림 제목 · body 알림 글('' 이면 글 없이)
export interface RideAlertInfo { id:string; at:number; title:string; body:string }
// 지도 문화행사 층에서 누른 행사 하나(2026-11-29 더하기만 · map/events.mts eventTapInfo — 글자는 텍스트로만 · link · image 는 http(s) 거나 '' · walk 는 아직 늘 null ·
//  lat · lng 는 행사 자리(2026-11-30 더하기만 — 앱의 「가는 길」 · focusPoint 에 쓴다)
export interface EventTapInfo { name:string; category:string; venue:string; date:string; free:boolean; fee:string; link:string; image:string; walk:number|null; lat:number; lng:number }
// 지도 즐길 곳 층에서 누른 곳(2026-12-22 더하기만 · map/fun_places.mts funPlaceTapInfo): 이름은 한국어 원문 · thumbnail 은 http(s) 거나 '' — 번역 · 상세는 앱이 id 로 /api/fun-places · /detail 에서
export interface FunPlaceTapInfo { id:string; kind:string; name:string; thumbnail:string; lat:number; lng:number }
// 지도 가운데 · 줌(askView 의 대답 — 앱 행사 목록의 가까운 차례 기준점. 웹 목록은 내 위치가 없을 때 이 점)
export interface MapView { lat:number; lng:number; zoom:number }
// 지도 카메라(viewChanged · restoreView)
export interface MapCamera extends MapView { pitch:number; bearing:number }
// 타고 가기 카드 단추 하나(앱 → 지도 rideAct): answer · fix · pick 만 value 가 있다
export type RideAct =
  | { act:'close' | 'detour' | 'follow' | 'played' }
  | { act:'answer'; value:RideAnswer }
  | { act:'fix'; value:RideFixAct }
  | { act:'pick'; value:string };
export interface BusSelection { kind:string; id:string }   // stop · route · bus(bus/layer.mts selection)
// ride: 지도가 처음부터 다시 떴는데(앱 웹뷰가 백그라운드에서 죽어 다시 읽음) 진행 중이던 타고 가기를 이어 간다 — 그 경로(to = 목적지 이름 · plan = 지도에 그린 경로).
//  웹이 경로를 이미 그렸으니 앱은 showRoute 를 다시 보내지 않는다(보내면 경로 전체로 맞춰 따라가기 카메라가 멀어진다). 카드는 ready 뒤 rideCard 로 온다 · 없으면 null
//  (2026-11-30 더하기만 · version 2 그대로 · 계획서 plans/feature/20261129-슝-데이트-코스-외국인-관광-제휴.md)
export interface ReadyRide { to:string; plan:JourneyPlan }
export interface ReadyInfo { mode:string; modes:string[]; colors:Record<string, string>; theme:ThemeState; prefs:PrefsState; ride:ReadyRide | null }
export type MapMessage =
  | ({ type:'ready'; version:number } & ReadyInfo)
  | ({ type:'themeChanged' } & ThemeState)
  | ({ type:'trainUpdate' } & TrainUpdate)
  | { type:'trainGone'; id:string }
  | { type:'followChanged'; id:string|null }
  | { type:'headingUp'; on:boolean }
  | ({ type:'rideChanged' } & RideState)
  | { type:'rideAlerts'; alerts:RideAlertInfo[] }
  | { type:'prefsChanged'; prefs:PrefsState }
  | ({ type:'status' } & MapStatus)
  | ({ type:'sky' } & SkyState)
  | { type:'busTap' | 'busUpdate'; view:BusSheetView; selection:BusSelection }
  | { type:'busClosed' }
  | { type:'shopsOpened' | 'shopsClosed' }
  | { type:'eventTap'; event:EventTapInfo }
  | { type:'funPlaceTap'; place:FunPlaceTapInfo; others:FunPlaceTapInfo[] }
  | ({ type:'view' } & MapView)
  | ({ type:'viewChanged' } & MapCamera)
  | { type:'rideCard'; view:RideCardView | null }
  | { type:'rideSky'; at:[number, number]; talk:WeatherTalk | null }
  | { type:'rideLeg'; now:RideLegState | null }
  | { type:'rideBusStops'; stops:(string[] | null)[] }
  | { type:'stationTap'; station:StationInfo }
  | { type:'trainTap'; train:TrainInfo }
  | { type:'modeChanged'; mode:string }
  | { type:'rideLogSend'; id:string; events:unknown[] }
  | { type:'mapLongPress'; lat:number; lng:number }
  | { type:'mapTap' }
  | { type:'diagBeat'; at:number }
  | { type:'diagEvent'; event:DiagEvent }
  | { type:'error'; code:ErrorCode; message:string; request?:string };
// 앱 → 지도(검사를 거친 것)
export interface RoutePadding { bottom?:number; right?:number }
export interface SafeInsets { top:number; bottom:number; left:number; right:number }   // 화면 가장자리 안전 영역(화면 px)
const INSET_SIDES = ['top', 'bottom', 'left', 'right'] as const;
export type AppCommand =
  | { type:'showRoute'; plan:JourneyPlan; padding:RoutePadding }
  | { type:'clearRoute' }
  | { type:'focusStation'; id:number; zoom:number|null }
  | { type:'setMode'; mode:string }
  | { type:'setTheme'; choice:ThemeChoice }
  | { type:'setPadding'; bottom:number }
  | { type:'setInsets'; insets:SafeInsets }
  | { type:'watchTrain' | 'followTrain' | 'followBus'; id:string }
  | { type:'unwatchTrain' | 'stopFollow' | 'stopRide' | 'closeBus' | 'busRefresh' | 'closeShops' }
  | { type:'startRide'; id:string; seat:Seat }
  | { type:'setPref'; key:'prebuild' | 'saver' | 'events' | 'funPlaces' | 'crowd' | 'shadows'; value:boolean }
  | { type:'setPref'; key:'speed'; value:number }
  | { type:'skyOpen'; open:boolean }
  | { type:'busRoute'; routeId:string }
  | { type:'busStopView'; what:'follow' | 'route' | 'stop' }
  | { type:'setEventKind'; kind:EventKind }
  | { type:'setSightGroup'; group:SightGroup }
  | { type:'setShopKind'; kind:ShopKind | null }
  | { type:'focusPoint'; lat:number; lng:number; zoom:number }
  | { type:'askView' }
  | { type:'restoreView'; view:MapCamera; mode:string }
  | { type:'embedMove'; view:MapCamera; mode:string }
  | { type:'placeMarker'; at:Position|null }
  | { type:'centerPin'; on:boolean }
  | { type:'heading'; heading:number|null; accuracy:number|null; pitch:number|null; at:number|null }
  | ({ type:'measure'; on:boolean } & NativeMeasure)
  | { type:'headingUp'; on:boolean }
  | { type:'rideBegin'; to:string; from:string|null }
  | ({ type:'rideAct' } & RideAct)
  | { type:'rideLogDeveloper'; on:boolean }
  | { type:'rideLogSent'; id:string; status:number }
  | { type:'rideArrived' }
  | { type:'forgetHere' };
// 앱이 잰 것(측정 상자): sensor = 지난 1초 센서 간격 ms(from: 'sensor' 네이티브 센서 시각 · 'js' 앱 JS 가 받은 때) · hz = 기기 화면 주사율
export interface SensorGaps { avg:number; p90:number; max:number; n:number; from:'sensor' | 'js' }
export interface NativeMeasure { sensor:SensorGaps | null; hz:number | null }
export type ErrorCode = 'bad_message' | 'unknown_type' | 'bad_field' | 'not_ready' | 'failed';
export type Parsed = { ok:true; command:AppCommand } | { ok:false; code:ErrorCode; message:string; request?:string } | null;

// 검사에 쓰는 지금 지도의 사실(본체가 넘긴다)
export interface BridgeFacts { hasStation(id:number):boolean; hasLine(line:string):boolean; hasMode(id:string):boolean }

const isRecord = (value:unknown):value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNumber = (value:unknown):value is number => typeof value === 'number' && Number.isFinite(value);
const isId = (value:unknown):value is string => typeof value === 'string' && value.length > 0;
const isCount = (value:unknown):value is number => isNumber(value) && Number.isInteger(value) && value >= 1;
const isSeat = (value:unknown):value is Seat => isRecord(value) && isCount(value.car) && isCount(value.row) && (value.side === -1 || value.side === 1);
export const COASTER_SPEEDS:readonly number[] = [1, 5, 20];   // 메뉴 속도 단추(ui/settings_menu.tsx)
// 행사 분류 칸(map/events.mts EVENT_KINDS 의 id 와 같은 차례 — 시험이 맞춰 본다 · 값을 가져오면 다리가 행사 층 파일을 부르게 돼 글로 둔다)
export const EVENT_KIND_IDS:readonly EventKind[] = ['all', 'exhibit', 'program', 'stage', 'film', 'festival'];
const isEventKind = (value:unknown):value is EventKind => typeof value === 'string' && (EVENT_KIND_IDS as readonly string[]).includes(value);
// 명소 묶음 칸(map/fun_places.mts SIGHT_GROUPS 의 id 와 같은 차례 — 위와 같은 까닭으로 글로 둔다 · 시험이 맞춰 본다)
export const SIGHT_GROUP_IDS:readonly SightGroup[] = ['all', 'landmark', 'park', 'history', 'art', 'market'];
const isSightGroup = (value:unknown):value is SightGroup => typeof value === 'string' && (SIGHT_GROUP_IDS as readonly string[]).includes(value);
// 가게 종류 칸(map/shop_kinds.mts SHOP_KINDS 와 같은 차례 — 위와 같은 까닭으로 글로 둔다 · 시험이 맞춰 본다)
export const SHOP_KIND_IDS:readonly ShopKind[] = ['food', 'cafe', 'bar', 'conv', 'clothes', 'shop', 'beauty', 'hospital', 'pharmacy', 'gym', 'edu', 'bank', 'estate', 'lodging'];
export const FOCUS_POINT_ZOOM = 15;   // focusPoint 에 zoom 이 없을 때
// rideAct 허용 목록(ui/ride_along RideCardActionsLike 의 칸 · 바로잡기 lib/ride-along RideFixAct · 개발자 답 user/dev_ride_log RideAnswer)
export const RIDE_PLAIN_ACTS = ['close', 'detour', 'follow', 'played'] as const;
export const RIDE_FIX_ACTS:readonly RideFixAct[] = ['boarded', 'missed', 'other', 'stay', 'undo'];
export const RIDE_ANSWERS:readonly RideAnswer[] = ['rode', 'not_rode'];
const isOneOf = <T extends string>(list:readonly T[], value:unknown):value is T => typeof value === 'string' && (list as readonly string[]).includes(value);
// [경도, 위도] — 유한수이고 경도 -180~180 · 위도 -90~90(틀린 좌표는 GeoJSON · 지도 맞추기를 깨뜨린다)
const isPosition = (value:unknown):value is Position => Array.isArray(value) && value.length >= 2
  && isNumber(value[0]) && value[0] >= -180 && value[0] <= 180 && isNumber(value[1]) && value[1] >= -90 && value[1] <= 90;
const isPath = (value:unknown):value is Position[] => Array.isArray(value) && value.length >= 2 && value.every(isPosition);

// 역 · 열차 → 앱에 보낼 칸(역 id 는 index.html stationData 의 id — /api/route 응답 legs[].stations 와 같은 번호)
export function stationInfo(station:MapStation):StationInfo {
  return { id:station.id, name:station.name, lines:station.lines.map(line => line.name), lat:station.lat, lon:station.lon };
}
export function trainInfo(plan:TrainPlan):TrainInfo {
  const train = plan.t;
  return {
    id:plan.id, line:String(train.line), trainNo:String(train.trainNo), station:String(train.station ?? ''), destination:String(train.destination ?? ''),
    direction:String(train.direction ?? ''), status:String(train.status ?? ''), express:!!train.express, last:!!train.last, receivedAt:train.receivedAt ?? null,
  };
}

// 길찾기 구간 하나 검사 — 지도가 그릴 때 읽는 칸만(ui/journey.mts showRoute): 걷기 path · 지하철 line · stations · path(있으면) · 버스 path. 나머지 칸은 그대로 둔다(버스 층이 읽는다)
// 걷기 path 는 꼭 있어야 한다: showRoute 가 걷기 선 · 출발/도착 핀을 path 로 그린다(/api/route 는 걷기마다 늘 싣는다 — server/services/journey_graph.py walk_path)
function legProblem(leg:unknown, index:number, facts:BridgeFacts):string|null {
  if (!isRecord(leg)) return `plan.legs[${index}] 가 객체가 아니다`;
  const pathProblem = `plan.legs[${index}].path 는 [경도, 위도](경도 -180~180 · 위도 -90~90) 둘 이상`;
  if (leg.type === 'walk' || leg.type === 'bus') return isPath(leg.path) ? null : pathProblem;
  if (leg.type !== 'ride') return `plan.legs[${index}].type 은 walk · ride · bus`;
  if (typeof leg.line !== 'string' || !facts.hasLine(leg.line)) return `plan.legs[${index}].line 이 지도에 없는 노선`;
  if (leg.path !== undefined && !isPath(leg.path)) return pathProblem;
  const stations = leg.stations;
  if (!Array.isArray(stations) || stations.length < 2) return `plan.legs[${index}].stations 는 역 id 둘 이상`;
  for (const id of stations) if (!isNumber(id) || !facts.hasStation(id)) return `plan.legs[${index}].stations 에 지도에 없는 역 id`;
  return null;
}

// 앱에서 온 메시지 하나 → 명령 · 오류. 다리 메시지가 아닌 것(JSON 이 아니거나 type 글자가 없음)은 null — 대답하지 않는다
export function parseAppMessage(raw:unknown, facts:BridgeFacts):Parsed {
  let data:unknown = raw;
  if (typeof raw === 'string') { try { data = JSON.parse(raw) } catch { return null } }
  if (!isRecord(data) || typeof data.type !== 'string') return null;
  const type = data.type, bad = (message:string):Parsed => ({ ok:false, code:'bad_field', message, request:type });
  switch (type) {
    case 'showRoute': {
      const plan = data.plan;
      if (!isRecord(plan) || !Array.isArray(plan.legs) || !plan.legs.length) return bad('plan.legs 는 구간 하나 이상(/api/route 응답 plans[] 한 개 그대로)');
      for (const [index, leg] of plan.legs.entries()) { const problem = legProblem(leg, index, facts); if (problem) return bad(problem) }
      const padding:RoutePadding = {}, pad = data.padding;
      if (pad !== undefined) {
        if (!isRecord(pad)) return bad('padding 은 { bottom, right }(화면 px)');
        for (const side of ['bottom', 'right'] as const) {
          const value = pad[side];
          if (value === undefined) continue;
          if (!isNumber(value) || value < 0) return bad(`padding.${side} 는 0 이상의 수(화면 px)`);
          padding[side] = value;
        }
      }
      return { ok:true, command:{ type, plan:{ ...plan, legs:plan.legs as JourneyLeg[] }, padding } };
    }
    case 'clearRoute': return { ok:true, command:{ type } };
    case 'focusStation': {
      if (!isNumber(data.id) || !facts.hasStation(data.id)) return bad('id 는 지도에 있는 역 id(stationTap 의 station.id)');
      if (data.zoom !== undefined && (!isNumber(data.zoom) || data.zoom < 7 || data.zoom > 20)) return bad('zoom 은 7~20');
      return { ok:true, command:{ type, id:data.id, zoom:isNumber(data.zoom) ? data.zoom : null } };
    }
    case 'setMode':
      if (typeof data.mode !== 'string' || !facts.hasMode(data.mode)) return bad('mode 는 ready 의 modes 중 하나');
      return { ok:true, command:{ type, mode:data.mode } };
    case 'setTheme':
      if (data.choice !== 'auto' && data.choice !== 'light' && data.choice !== 'dark') return bad('choice 는 auto · light · dark');
      return { ok:true, command:{ type, choice:data.choice } };
    case 'setPadding':
      if (!isNumber(data.bottom) || data.bottom < 0) return bad('bottom 은 0 이상의 수(화면 px)');
      return { ok:true, command:{ type, bottom:data.bottom } };
    case 'setInsets': {
      const insets:SafeInsets = { top:0, bottom:0, left:0, right:0 };
      for (const side of INSET_SIDES) {
        const value = data[side];
        if (!isNumber(value) || value < 0) return bad(`${side} 는 0 이상의 수(화면 px · top · bottom · left · right 다)`);
        insets[side] = value;
      }
      return { ok:true, command:{ type, insets } };
    }
    case 'watchTrain': case 'followTrain':
      if (!isId(data.id)) return bad('id 는 trainTap 의 train.id');
      return { ok:true, command:{ type, id:data.id } };
    case 'followBus':
      if (!isId(data.id)) return bad('id 는 busTap 의 selection.id(kind bus)');
      return { ok:true, command:{ type, id:data.id } };
    case 'unwatchTrain': case 'stopFollow': case 'stopRide': case 'closeBus': case 'busRefresh': case 'closeShops': return { ok:true, command:{ type } };
    case 'startRide':
      if (!isId(data.id)) return bad('id 는 trainTap 의 train.id');
      if (!isSeat(data.seat)) return bad('seat 는 { car, row (1 이상 정수), side (-1 · 1) }');
      return { ok:true, command:{ type, id:data.id, seat:{ car:data.seat.car, row:data.seat.row, side:data.seat.side } } };
    case 'setPref':
      if (data.key === 'prebuild' || data.key === 'saver' || data.key === 'events' || data.key === 'funPlaces' || data.key === 'crowd' || data.key === 'shadows') {
        if (typeof data.value !== 'boolean') return bad(`${data.key} 의 value 는 참 · 거짓`);
        return { ok:true, command:{ type, key:data.key, value:data.value } };
      }
      if (data.key === 'speed') {
        if (!isNumber(data.value) || !COASTER_SPEEDS.includes(data.value)) return bad('speed 의 value 는 1 · 5 · 20');
        return { ok:true, command:{ type, key:data.key, value:data.value } };
      }
      return bad('key 는 prebuild · saver · events · funPlaces · crowd · shadows · speed');
    case 'skyOpen':
      if (typeof data.open !== 'boolean') return bad('open 은 참 · 거짓');
      return { ok:true, command:{ type, open:data.open } };
    case 'busRoute':
      if (!isId(data.routeId)) return bad('routeId 는 busTap view 의 routeId');
      return { ok:true, command:{ type, routeId:data.routeId } };
    case 'busStopView':
      if (data.what !== 'follow' && data.what !== 'route' && data.what !== 'stop') return bad('what 은 follow · route · stop');
      return { ok:true, command:{ type, what:data.what } };
    case 'setEventKind':
      if (!isEventKind(data.kind)) return bad(`kind 는 ${EVENT_KIND_IDS.join(' · ')}`);
      return { ok:true, command:{ type, kind:data.kind } };
    case 'setSightGroup':
      if (!isSightGroup(data.group)) return bad(`group 은 ${SIGHT_GROUP_IDS.join(' · ')}`);
      return { ok:true, command:{ type, group:data.group } };
    case 'setShopKind':
      if (data.kind !== null && !isOneOf(SHOP_KIND_IDS, data.kind)) return bad(`kind 는 ${SHOP_KIND_IDS.join(' · ')} · null`);
      return { ok:true, command:{ type, kind:data.kind } };
    case 'focusPoint':
      if (!isNumber(data.lat) || data.lat < -90 || data.lat > 90 || !isNumber(data.lng) || data.lng < -180 || data.lng > 180) return bad('lat 은 -90~90 · lng 는 -180~180 의 수');
      if (data.zoom !== undefined && (!isNumber(data.zoom) || data.zoom < 7 || data.zoom > 20)) return bad('zoom 은 7~20');
      return { ok:true, command:{ type, lat:data.lat, lng:data.lng, zoom:isNumber(data.zoom) ? data.zoom : FOCUS_POINT_ZOOM } };
    case 'askView': return { ok:true, command:{ type } };
    case 'restoreView':
    case 'embedMove': {
      const { lat, lng, zoom, pitch, bearing, mode } = data;
      if (!isNumber(lat) || lat < -90 || lat > 90 || !isNumber(lng) || lng < -180 || lng > 180) return bad('lat 은 -90~90 · lng 는 -180~180 의 수');
      if (!isNumber(zoom) || !isNumber(pitch) || !isNumber(bearing)) return bad('zoom · pitch · bearing 은 수');
      if (typeof mode !== 'string' || !facts.hasMode(mode)) return bad('mode 는 ready 의 modes 중 하나');
      return { ok:true, command:{ type, view:{ lat, lng, zoom, pitch, bearing }, mode } };
    }
    case 'placeMarker':
      if (data.lat === undefined && data.lng === undefined) return { ok:true, command:{ type, at:null } };
      if (!isNumber(data.lat) || data.lat < -90 || data.lat > 90 || !isNumber(data.lng) || data.lng < -180 || data.lng > 180) return bad('lat 은 -90~90 · lng 는 -180~180 의 수(둘 다 없으면 지우기)');
      return { ok:true, command:{ type, at:[data.lng, data.lat] } };
    case 'heading': {
      const { heading, accuracy = null, pitch = null, at = null } = data;
      if (heading !== null && (!isNumber(heading) || heading < 0 || heading > 360)) return bad('heading 은 진북에서 시계 방향 0~360도(모르면 null)');
      if (accuracy !== null && (!isNumber(accuracy) || accuracy < 0)) return bad('accuracy 는 ± 도(모르면 null)');
      if (pitch !== null && (!isNumber(pitch) || pitch < 0 || pitch > 180)) return bad('pitch 는 폰 앞뒤 기울기 0~180도(모르면 null)');
      if (at !== null && (!isNumber(at) || at <= 0)) return bad('at 은 센서가 잰 시각(유닉스 ms · 모르면 null)');
      return { ok:true, command:{ type, heading, accuracy, pitch, at } };
    }
    case 'measure': {
      const { on, sensor = null, hz = null } = data;
      if (typeof on !== 'boolean') return bad('on 은 true · false');
      if (hz !== null && (!isNumber(hz) || hz <= 0)) return bad('hz 는 화면 주사율(모르면 null)');
      if (sensor === null) return { ok:true, command:{ type, on, sensor:null, hz } };
      if (!isRecord(sensor) || ![sensor.avg, sensor.p90, sensor.max, sensor.n].every(value => isNumber(value) && value >= 0) || (sensor.from !== 'sensor' && sensor.from !== 'js')) return bad('sensor 는 {avg, p90, max, n, from:sensor|js}(모르면 null)');
      const gaps = sensor as unknown as SensorGaps;
      return { ok:true, command:{ type, on, sensor:{ avg:gaps.avg, p90:gaps.p90, max:gaps.max, n:gaps.n, from:gaps.from }, hz } };
    }
    case 'headingUp': case 'centerPin':
      if (typeof data.on !== 'boolean') return bad('on 은 true · false');
      return { ok:true, command:{ type, on:data.on } };
    case 'rideBegin':
      if (typeof data.to !== 'string' || !data.to.trim()) return bad('to 는 목적지 이름(빈 글자 아님 — 카드 「○○까지」 · 「슝 도착!」 글에 쓴다)');
      if (data.from !== undefined && data.from !== null && typeof data.from !== 'string') return bad('from 은 출발 이름 글자(없어도 된다 — 개발자 기록의 origin)');
      return { ok:true, command:{ type, to:data.to.trim(), from:typeof data.from === 'string' && data.from.trim() ? data.from.trim() : null } };
    case 'rideAct': {
      const act = data.act, value = data.value;
      if (isOneOf(RIDE_PLAIN_ACTS, act)) return { ok:true, command:{ type, act } };
      if (act === 'answer') return isOneOf(RIDE_ANSWERS, value) ? { ok:true, command:{ type, act, value } } : bad(`answer 의 value 는 ${RIDE_ANSWERS.join(' · ')}`);
      if (act === 'fix') return isOneOf(RIDE_FIX_ACTS, value) ? { ok:true, command:{ type, act, value } } : bad(`fix 의 value 는 ${RIDE_FIX_ACTS.join(' · ')}`);
      if (act === 'pick') return isId(value) ? { ok:true, command:{ type, act, value } } : bad('pick 의 value 는 카드 목록 열차의 id(RideMark.id)');
      return bad(`act 는 ${[...RIDE_PLAIN_ACTS, 'answer', 'fix', 'pick'].join(' · ')}`);
    }
    case 'rideLogDeveloper':
      if (typeof data.on !== 'boolean') return bad('on 은 참 · 거짓(개발자 회원인가)');
      return { ok:true, command:{ type, on:data.on } };
    case 'rideLogSent':
      if (!isId(data.id)) return bad('id 는 rideLogSend 의 id');
      if (!isNumber(data.status) || !Number.isInteger(data.status) || data.status < 0 || data.status > 599) return bad('status 는 HTTP 상태(연결 실패는 0)');
      return { ok:true, command:{ type, id:data.id, status:data.status } };
    case 'rideArrived': case 'forgetHere': return { ok:true, command:{ type } };
    default: return { ok:false, code:'unknown_type', message:`모르는 type: ${type}`, request:type };
  }
}

// 지도 쪽이 다리에 넘기는 일(본체)
export interface BridgeActions {
  showRoute(plan:JourneyPlan, padding:RoutePadding):void;
  clearRoute():void;
  focusStation(id:number, zoom:number|null):void;
  setMode(id:string):void;
  // v2 — 없는 칸은 failed 로 답한다(데스크톱 점검 · 시험이 일부만 넘길 때)
  setTheme?(choice:ThemeChoice):void;
  setPadding?(bottom:number):void;
  setInsets?(insets:SafeInsets):void;
  watchTrain?(id:string):void;
  unwatchTrain?():void;
  followTrain?(id:string):void;
  stopFollow?():void;
  startRide?(id:string, seat:Seat):void;
  stopRide?():void;
  setPref?(key:'prebuild' | 'saver' | 'events' | 'funPlaces' | 'crowd' | 'shadows' | 'speed', value:boolean | number):void;
  skyOpen?(open:boolean):void;
  closeBus?():void;
  closeShops?():void;   // 건물 가게 목록 시트 닫기(안 열려 있으면 아무것도 안 한다)
  followBus?(id:string):void;
  busRoute?(routeId:string):void;
  busRefresh?():void;
  busStopView?(what:'follow' | 'route' | 'stop'):void;
  setEventKind?(kind:EventKind):void;
  setSightGroup?(group:SightGroup):void;
  setShopKind?(kind:ShopKind | null):void;   // null = 전체
  focusPoint?(lat:number, lng:number, zoom:number):void;
  placeMarker?(at:Position|null):void;   // at: [경도, 위도] · null 은 지우기
  heading?(reading:{ heading:number; accuracy:number|null; pitch:number|null }|null, at:number|null):void;   // 폰이 향한 쪽 · 기울기(null = 모름) · at: 센서가 잰 시각(측정 상자)
  measure?(on:boolean, native:NativeMeasure):void;   // 측정 상자 켜기 · 끄기 · 앱이 잰 값
  headingUp?(on:boolean):void;   // 폰 방향으로 지도 돌리기
  centerPin?(on:boolean):void;   // 「지도에서 고르기」 가운데 슝 마커 켜기 · 끄기
  view?():MapView;
  restoreView?(view:MapCamera, mode:string):void;
  embedMove?(view:MapCamera, mode:string):void;
  rideBegin?(to:string, from:string|null):void;
  // 지금 카드의 단추 묶음(타고 가는 중이 아니면 null — rideAct 는 failed)
  rideActions?():RideCardActionsLike | null;
  // 개발자 타고 가기 기록: 개발자 회원인가 · 앱이 보낸 결과
  rideLogDeveloper?(on:boolean):void;
  rideLogSent?(id:string, status:number):void;
  // 서버가 끝낸 도착(rideArrived): 타고 가는 중이 아니거나 이미 도착이면 아무것도 안 한다
  rideArrived?():void;
  // 위치 동의 철회(forgetHere): 쌓인 내 위치 좌표를 비우고, 다시 동의해 켠 위치가 아니면 지도의 내 위치도 지운다
  forgetHere?():void;
}
// 받는 곳: iOS 는 window, Android 는 document 에 message 이벤트(react-native-webview). 한 메시지가 두 번 오지 않게 각자 제 대상에서 생긴 것만
interface MessageTargets { window:EventTarget; document:EventTarget; embed?(event:MessageEvent):boolean }   // embed: 소개 사이트가 보낸 것인가
type Post = (text:string) => void;

declare global { interface Window { ReactNativeWebView?:{ postMessage(text:string):void } } }
// 앱 웹뷰가 넣어 주는 보내기 창구(보낼 때마다 찾는다 — 나중에 붙어도 · 데스크톱 점검에서 갈아 끼워도 된다). 없으면 버린다(일반 브라우저의 #app)
const defaultPost:Post = text => { globalThis.window?.ReactNativeWebView?.postMessage(text) };

// 명령 하나를 본체의 일로(없는 일은 던져 failed 로 답한다)
function need<T>(action:T|undefined, type:string):T { if (!action) throw new Error(`이 지도는 ${type} 를 못 한다`); return action }
// reply: 묻는 명령(askView)의 대답을 보낸다(같은 값이어도 물을 때마다)
function run(actions:BridgeActions, command:AppCommand, reply:(message:MapMessage) => void):void {
  switch (command.type) {
    case 'showRoute': actions.showRoute(command.plan, command.padding); return;
    case 'clearRoute': actions.clearRoute(); return;
    case 'focusStation': actions.focusStation(command.id, command.zoom); return;
    case 'setMode': actions.setMode(command.mode); return;
    case 'setTheme': need(actions.setTheme, command.type).call(actions, command.choice); return;
    case 'setPadding': need(actions.setPadding, command.type).call(actions, command.bottom); return;
    case 'setInsets': need(actions.setInsets, command.type).call(actions, command.insets); return;
    case 'watchTrain': need(actions.watchTrain, command.type).call(actions, command.id); return;
    case 'followTrain': need(actions.followTrain, command.type).call(actions, command.id); return;
    case 'followBus': need(actions.followBus, command.type).call(actions, command.id); return;
    case 'unwatchTrain': need(actions.unwatchTrain, command.type).call(actions); return;
    case 'stopFollow': need(actions.stopFollow, command.type).call(actions); return;
    case 'stopRide': need(actions.stopRide, command.type).call(actions); return;
    case 'closeBus': need(actions.closeBus, command.type).call(actions); return;
    case 'closeShops': need(actions.closeShops, command.type).call(actions); return;
    case 'busRefresh': need(actions.busRefresh, command.type).call(actions); return;
    case 'startRide': need(actions.startRide, command.type).call(actions, command.id, command.seat); return;
    case 'setPref': need(actions.setPref, command.type).call(actions, command.key, command.value); return;
    case 'skyOpen': need(actions.skyOpen, command.type).call(actions, command.open); return;
    case 'busRoute': need(actions.busRoute, command.type).call(actions, command.routeId); return;
    case 'busStopView': need(actions.busStopView, command.type).call(actions, command.what); return;
    case 'setEventKind': need(actions.setEventKind, command.type).call(actions, command.kind); return;
    case 'setSightGroup': need(actions.setSightGroup, command.type).call(actions, command.group); return;
    case 'setShopKind': need(actions.setShopKind, command.type).call(actions, command.kind); return;
    case 'focusPoint': need(actions.focusPoint, command.type).call(actions, command.lat, command.lng, command.zoom); return;
    case 'placeMarker': need(actions.placeMarker, command.type).call(actions, command.at); return;
    case 'heading': need(actions.heading, command.type).call(actions, command.heading === null ? null : { heading:command.heading, accuracy:command.accuracy, pitch:command.pitch }, command.at); return;
    case 'measure': need(actions.measure, command.type).call(actions, command.on, { sensor:command.sensor, hz:command.hz }); return;
    case 'headingUp': need(actions.headingUp, command.type).call(actions, command.on); return;
    case 'centerPin': need(actions.centerPin, command.type).call(actions, command.on); return;
    case 'askView': { const view = need(actions.view, command.type).call(actions); reply({ type:'view', lat:view.lat, lng:view.lng, zoom:view.zoom }); return }
    case 'restoreView': need(actions.restoreView, command.type).call(actions, command.view, command.mode); return;
    case 'embedMove': need(actions.embedMove, command.type).call(actions, command.view, command.mode); return;
    case 'rideBegin': need(actions.rideBegin, command.type).call(actions, command.to, command.from); return;
    case 'rideAct': {
      const card = need(actions.rideActions, command.type).call(actions);
      if (!card) throw new Error('타고 가는 중이 아니다(rideCard 가 null)');
      runRideAct(card, command);
      return;
    }
    case 'rideLogDeveloper': need(actions.rideLogDeveloper, command.type).call(actions, command.on); return;
    case 'rideLogSent': need(actions.rideLogSent, command.type).call(actions, command.id, command.status); return;
    case 'rideArrived': need(actions.rideArrived, command.type).call(actions); return;
    case 'forgetHere': need(actions.forgetHere, command.type).call(actions);
  }
}
// 카드 단추 하나 → 그 카드의 일(웹 카드 단추와 같은 함수)
export function runRideAct(card:RideCardActionsLike, command:RideAct):void {
  switch (command.act) {
    case 'close': card.close(); return;
    case 'detour': card.detour(); return;
    case 'follow': card.follow(); return;
    case 'played': card.played(); return;
    case 'answer': card.answer(command.value); return;
    case 'fix': card.fix(command.value); return;
    case 'pick': card.pick(command.value);
  }
}

export const STATUS_GAP_MS = 250;   // status 는 초당 4번까지(마지막 값은 늦게라도 보낸다)
export const VIEW_GAP_MS = 2000;   // viewChanged 는 2초에 한 번까지(마지막 자리는 늦게라도 보낸다)

export function createAppBridge({ facts, post = defaultPost, targets }:{ facts:BridgeFacts; post?:Post; targets?:MessageTargets }) {
  let actions:BridgeActions|null = null, busOpen = false;
  let developerSoon:AppCommand|null = null;   // ready 전에 온 rideLogDeveloper(마지막 것) — 앱은 회원 정보를 지도보다 먼저 알 수 있다
  const send = (message:MapMessage):void => { try { post(JSON.stringify(message)) } catch (error) { console.error('app bridge: 보내기 실패', error) } };
  // 상태 알림: 같은 값이면 안 보낸다. ready 전에는 마지막 값만 들고 있다가 ready 뒤에 보낸다(sky · status · followChanged · rideChanged)
  const lastSent = new Map<string, string>(), waiting = new Map<string, MapMessage>();
  function state(message:MapMessage):void {
    if (!actions) { waiting.set(message.type, message); return }
    const text = JSON.stringify(message);
    if (lastSent.get(message.type) === text) return;
    lastSent.set(message.type, text);
    try { post(text) } catch (error) { console.error('app bridge: 보내기 실패', error) }
  }
  let statusNext:MapStatus|null = null, statusAt = 0, statusTimer:ReturnType<typeof setTimeout>|null = null;
  function flushStatus():void { statusTimer = null; if (!statusNext) return; statusAt = Date.now(); state({ type:'status', ...statusNext }); statusNext = null }
  let viewRead:(() => MapCamera | null) | null = null, viewAt = 0, viewTimer:ReturnType<typeof setTimeout>|null = null;
  function flushView():void { viewTimer = null; const view = viewRead?.(); viewRead = null; if (!view) return; viewAt = Date.now(); state({ type:'viewChanged', ...view }) }
  // embed: 이 창을 끼운 소개 사이트가 보냈다(fromIntroSite) — embedMove 는 이때만
  function receive(raw:unknown, embed = false):void {
    const parsed = parseAppMessage(raw, facts);
    if (!parsed) return;
    if (!embed && (parsed.ok ? parsed.command.type : parsed.request) === 'embedMove') { send({ type:'error', code:'unknown_type', message:'embedMove 는 소개 사이트만 보낼 수 있다', request:'embedMove' }); return }
    if (!parsed.ok) { send({ type:'error', code:parsed.code, message:parsed.message, ...(parsed.request ? { request:parsed.request } : {}) }); return }
    const command = parsed.command;
    if (!actions && command.type === 'rideLogDeveloper') { developerSoon = command; return }
    if (!actions) { send({ type:'error', code:'not_ready', message:'지도를 준비하는 중 — ready 를 받은 뒤 보낸다', request:command.type }); return }
    runSafe(command);
  }
  function runSafe(command:AppCommand):void {
    if (!actions) return;
    try {
      run(actions, command, send);
    } catch (error) {
      console.error('app bridge: 명령 실패', command.type, error);
      send({ type:'error', code:'failed', message:String((error as Error)?.message ?? error), request:command.type });
    }
  }
  if (targets) for (const target of [targets.window, targets.document]) target.addEventListener('message', event => { if (event.target === target) receive((event as MessageEvent).data, targets.embed?.(event as MessageEvent)) });
  return {
    receive,
    // 지도가 다 떴다: 이때부터 명령을 받는다. 테마 · 내 설정은 ready 에 실어 보내고, 기다리던 하늘 · 상태는 바로 뒤에
    ready(nextActions:BridgeActions, info:ReadyInfo):void {
      actions = nextActions;
      send({ type:'ready', version:APP_BRIDGE_VERSION, ...info });
      lastSent.set('themeChanged', JSON.stringify({ type:'themeChanged', ...info.theme }));
      lastSent.set('prefsChanged', JSON.stringify({ type:'prefsChanged', prefs:info.prefs }));
      for (const type of ['sky', 'status', 'followChanged', 'rideChanged', 'rideAlerts', 'rideLeg', 'rideBusStops']) { const message = waiting.get(type); if (message) state(message) }
      waiting.clear();
      if (developerSoon) { const command = developerSoon; developerSoon = null; runSafe(command) }
    },
    stationTap(station:MapStation):void { send({ type:'stationTap', station:stationInfo(station) }) },
    trainTap(plan:TrainPlan):void { send({ type:'trainTap', train:trainInfo(plan) }) },
    modeChanged(mode:string):void { send({ type:'modeChanged', mode }) },
    themeChanged(theme:ThemeState):void { state({ type:'themeChanged', ...theme }) },
    prefsChanged(prefs:PrefsState):void { state({ type:'prefsChanged', prefs }) },
    sky(sky:SkyState):void { state({ type:'sky', ...sky }) },
    status(next:MapStatus):void {
      statusNext = next;
      if (statusTimer) return;
      const wait = STATUS_GAP_MS - (Date.now() - statusAt);
      if (wait <= 0) flushStatus(); else statusTimer = setTimeout(flushStatus, wait);
    },
    // 지도가 멈췄다(따라가는 동안은 장면마다 불린다): 값은 보낼 때만 읽는다 · read 가 null 이면 보내지 않는다
    viewMoved(read:() => MapCamera | null):void {
      if (!actions) return;
      viewRead = read;
      if (viewTimer) return;
      const wait = VIEW_GAP_MS - (Date.now() - viewAt);
      if (wait <= 0) flushView(); else viewTimer = setTimeout(flushView, wait);
    },
    // 열차 시트(watch 중): 1초마다 · 예측이 없어지면 gone
    trainUpdate(update:TrainUpdate):void { if (actions) send({ type:'trainUpdate', ...update }) },
    trainGone(id:string):void { if (actions) send({ type:'trainGone', id }) },
    headingUp(on:boolean):void { if (actions) send({ type:'headingUp', on }) },
    followChanged(id:string|null):void { state({ type:'followChanged', id }) },
    rideChanged(ride:RideState):void { state({ type:'rideChanged', ...ride }) },
    // 타고 가기 알림 예약 전체(전체 교체 — 목록에 없는 예약은 앱이 지운다 · 빈 목록 = 모두 지움. 이미 뜬 알림은 그대로)
    rideAlerts(alerts:readonly RideAlertInfo[]):void { state({ type:'rideAlerts', alerts:alerts.map(({ id, at, title, body }) => ({ id, at, title, body })) }) },
    // 버스: 누름은 늘 보내고(같은 자료여도 새로 연다), 바뀜은 값이 다를 때만, 닫힘은 열려 있을 때만
    busTap(view:BusSheetView, selection:BusSelection):void {
      if (!actions) return;
      busOpen = true;
      const message:MapMessage = { type:'busTap', view, selection };
      lastSent.set('busUpdate', JSON.stringify({ ...message, type:'busUpdate' }));
      send(message);
    },
    busUpdate(view:BusSheetView, selection:BusSelection):void { if (busOpen) state({ type:'busUpdate', view, selection }) },
    // 문화행사: 누름은 늘 보낸다(같은 행사여도 새로 연다 · 닫힘 알림은 없다 — 앱 시트가 제가 닫는다)
    funPlaceTap(place:FunPlaceTapInfo, others:FunPlaceTapInfo[]):void { if (actions) send({ type:'funPlaceTap', place, others }) },
    eventTap(event:EventTapInfo):void { if (actions) send({ type:'eventTap', event }) },
    mapLongPress(lat:number, lng:number):void { if (actions) send({ type:'mapLongPress', lat, lng }) },
    // 지도 빈 곳 누름(누를 때마다)
    mapTap():void { if (actions) send({ type:'mapTap' }) },
    // 타고 가기 카드: 글이 바뀔 때만(null = 끝 · 카드를 앱이 그린다) · 내릴 곳 날씨는 받을 때마다(본체가 자리가 바뀔 때만 받는다 · at 과 함께 — 못 받으면 talk null)
    rideCard(view:RideCardView | null):void { state({ type:'rideCard', view }) },
    // 타고 가기 지금 자리(lib/ride-along rideLegState): 구간 차례 · 단계 · 붙든 열차 · 내릴 역 시각(alightAt — 유닉스 초 · 모르면 null)이 바뀔 때만(null = 끝 · 도착 — 처음부터 null 이면 보내지 않는다)
    rideLeg(now:RideLegState | null):void { if (now || lastSent.has('rideLeg') || waiting.has('rideLeg')) state({ type:'rideLeg', now: now && { leg:now.leg, step:now.step, trainNo:now.trainNo, alightAt:now.alightAt ?? null, ...(now.walk ? { walk:now.walk } : {}) } }) },
    // 타고 가기 버스 정류장 이름(같은 값이면 안 보낸다 · null = 타고 가기 끝 — 보내지 않고 잊는다: 다음 타고 가기가 같은 길이어도 다시 보낸다)
    rideBusStops(stops:readonly (readonly string[] | null)[] | null):void {
      if (!stops) { lastSent.delete('rideBusStops'); waiting.delete('rideBusStops'); return }
      state({ type:'rideBusStops', stops:stops.map(names => names && [...names]) });
    },
    rideSky(at:[number, number], talk:WeatherTalk | null):void { if (actions) send({ type:'rideSky', at:[at[0], at[1]], talk }) },
    // 개발자 타고 가기 기록 묶음 하나(앱이 POST 하고 rideLogSent 로 답한다)
    rideLogSend(id:string, events:readonly unknown[]):void { send({ type:'rideLogSend', id, events:[...events] }) },
    busClosed():void { if (!busOpen) return; busOpen = false; lastSent.delete('busUpdate'); send({ type:'busClosed' }) },
    // 건물 가게 목록 시트(웹이 그린다): 열 때마다 · 닫힐 때
    shopsShown(shown:boolean):void { if (actions) send({ type:shown ? 'shopsOpened' : 'shopsClosed' }) },
    // 버그 신고 진단: 심장박동은 ready 뒤만 · 사건(오류 · API 실패)은 늘
    diagBeat(at:number):void { if (actions) send({ type:'diagBeat', at }) },
    diagEvent(event:DiagEvent):void { send({ type:'diagEvent', event }) },
  };
}
export type AppBridge = ReturnType<typeof createAppBridge>;
