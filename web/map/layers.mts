// 지도 위 정적 층 등록(지도 load 때 한 번, 같은 차례로): 노선 · 승강장 · 역 이름표 자리(투명 글자), 내 위치 점, 출구 번호판, 바탕 지도(OpenFreeMap).
// 다른 화면 파일을 import 하지 않는다: 자료 · 만드는 함수는 본체가 넘기고, 바뀌는 값(지금 모드의 선로 live.track · 내 위치)은 live.<이름> 으로 읽고 쓴다. 모두 동기로 등록하고 자료 Promise 는 지금처럼 나중에 채운다.

import type { Feature } from 'geojson';
import { lang, type Lang } from '../i18n/index.mts';
import { nameReader } from '../lib/place-name.mts';
import { linesText, linesWidth, withLines } from '../lib/label-lines.mts';
import { latinBaseFeatures, latinPoiFeatures, type LatinBaseKind, type LngLatBox } from '../lib/romanize.mts';
import { addBuildingSource, addBuildingNames, BUILDING_NAME_LAYER, BUILDING_SOURCE, type BuildingKind } from './buildings.mts';
import { buildingHeightExpr } from './building_props.mts';
import { addRoadSource, ROAD_SOURCE } from './real_roads.mts';
import { buildRoadTileOff, mergeBuildingTilesOff } from './tile_jobs.mts';
import { addShopLayer, bigPoiFilter, buildingNameFilter, osmShopFilter } from './shops.mts';
import { OSM_ICON_EXPR, osmKind, SHOP_COLOR, SHOP_GLYPH, shopIcon } from './shop_kinds.mts';
import { addSidewalkLayer, SIDEWALK_LAYER } from './sidewalks.mts';
import { afterTurn } from '../ui/heading_up.mts';
import type { AddLayerObject, CircleLayerSpecification, CustomLayerInterface, ExpressionSpecification, FilterSpecification, GeoJSONSource, GeolocateControl, IControl, Map as MapLibre, SymbolLayerSpecification } from 'maplibre-gl';
// 스타일 식은 maplibre 타입이 정해진 길이의 튜플이라 펼친(...) 단계 목록은 식으로 알려 준다(실행 때 아무것도 안 한다)
type Expr = ExpressionSpecification;

// 바탕 지도(OpenMapTiles 꼴) 이름 칸: 화면 언어 이름 → (외국어면) 영어 · 로마자 → 원래 이름. 없는 칸은 coalesce 가 건너뛴다
export function placeNameKeys(code:Lang):string[] {
  if (code === 'ko') return ['name:ko'];
  const own = code === 'zh-Hans' || code === 'zh-Hant' ? [`name:${code}`, 'name:zh'] : code === 'en' ? [] : [`name:${code}`];
  return [...own, 'name:en', 'name:latin'];
}

// 늦게 정해지는 값(본체가 getter 로 넘긴다)
interface TransitLive { track:{ kind:string } }
interface LocationLive { myLocation:[number,number]|null }

// 노선 · 승강장(클릭용 투명 선 + 그리는 층 stationNames) · 역 이름표 자리. 줌마다 공유 선로 간격과 승강장을 다시, 이름표 자리는 줌이 끝난 뒤 한 번만(labelsStale 의 주인)
export interface TransitLayersDeps {
  map:MapLibre; shapesReady:Promise<unknown>; buildLineFeatures:()=>Feature[]; buildStationFeatures:()=>Feature[];
  basicRouteCache:Map<string,{ zoom?:number }>; rebuildLabels:()=>void; stationNames:CustomLayerInterface; STATION_WIDTH_STOPS:[number,number][];
  PHONE:boolean; signCollisionLayout:()=>SymbolLayerSpecification['layout']; live:TransitLive;
}
export function registerTransitLayers({map,shapesReady,buildLineFeatures,buildStationFeatures,basicRouteCache,rebuildLabels,stationNames,STATION_WIDTH_STOPS,PHONE,signCollisionLayout,live}:TransitLayersDeps){
  let labelsStale=false;
  map.addSource('routes',{type:'geojson',data:{type:'FeatureCollection',features:buildLineFeatures()}});
  shapesReady.then(()=>{map.getSource<GeoJSONSource>('routes')!.setData({type:'FeatureCollection',features:buildLineFeatures()});map.getSource<GeoJSONSource>('stations')!.setData({type:'FeatureCollection',features:buildStationFeatures()});rebuildLabels();map.triggerRepaint()});
  map.on('zoom',()=>{if(live.track.kind!=='ground')return;let changed=false;for(const [key,t] of basicRouteCache){const [line,a,b]=key.split(':');if(t.zoom&&t.zoom!==map.getZoom()){changed=true;break}}if(!changed)return;map.getSource<GeoJSONSource>('routes')!.setData({type:'FeatureCollection',features:buildLineFeatures()});map.getSource<GeoJSONSource>('stations')!.setData({type:'FeatureCollection',features:buildStationFeatures()});labelsStale=true});
  map.on('zoomend',()=>{if(labelsStale){labelsStale=false;rebuildLabels()}});   // 승강장 좌표가 줌마다 바뀌어요. 이름표 자리는 줌이 끝난 뒤 한 번만 다시(줌 중 매 프레임 setData 하면 깜빡여요)
  map.addLayer({id:'routes',type:'line',source:'routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','color'],'line-width':['interpolate',['linear'],['zoom'],8,1.5,15,4],'line-offset':['get','offset'],'line-opacity':.9}});
  map.addSource('stations',{type:'geojson',data:{type:'FeatureCollection',features:buildStationFeatures()}});
  // Stations: square-ended platform rectangles filled with the line colour (no outline), widths shared with the name boxes.
  // line layers kept (invisible) for clicking; the visible platforms are drawn by the station-names layer
  map.addLayer({id:'stations-casing',type:'line',source:'stations',layout:{'line-cap':'butt','line-join':'miter'},paint:{'line-opacity':0,'line-color':['get','color'],'line-offset':['get','offset'],'line-width':['interpolate',['linear'],['zoom'],...STATION_WIDTH_STOPS.flat()] as Expr}});
  map.addLayer({id:'stations',type:'line',source:'stations',layout:{'line-cap':'butt','line-join':'miter'},paint:{'line-opacity':0,'line-color':['get','color'],'line-offset':['get','offset'],'line-width':['interpolate',['linear'],['zoom'],...STATION_WIDTH_STOPS.map(([z,w])=>[z,Math.max(1,w-4)]).flat()] as Expr}});
  map.addLayer(stationNames);   // platforms under the trains
  map.addSource('station-labels',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  // 역마다 작은 알약 이름표과 위쪽 노선 점을 놓고, 놓인 것만 열차 · 고가 위에 그려요.
  // 투명 아이콘은 전체 영역을 예약해요. 치수는 SIGN 과 맞춰요(lib/station_signs.mjs).
  {const R=2,W=32,H=32;
   map.addImage('station-sign',{width:W*R,height:H*R,data:new Uint8Array(W*R*H*R*4)},{pixelRatio:R,stretchX:[[0,W*R]],stretchY:[[0,H*R]],content:[0,0,W*R,H*R]})}
  const SIGN_LAYOUT:SymbolLayerSpecification['layout']={'text-font':['Noto Sans Bold'],'text-size':['interpolate',['linear'],['zoom'],13,10,16,12.5,18,14],'symbol-sort-key':['get','rank'],...signCollisionLayout()};
  const SIGN_PAINT:SymbolLayerSpecification['paint']={'text-color':'#141414','text-halo-color':'#ffffff','text-halo-width':0,'text-opacity':0,'icon-opacity':0};
  map.addLayer({id:'station-labels',type:'symbol',source:'station-labels',minzoom:PHONE?12.01:13.01,layout:{'text-field':['get','ph'],...SIGN_LAYOUT},paint:SIGN_PAINT});
}
// 내 위치: 열차 아래 땅에 그리는 점(위치를 받으면 본체 myLocation 을 먼저 바꾸고 점을 옮긴다). dotMaxzoom 부터는 점 대신 캐릭터(map/avatar.mjs)
// 지도 아래 출처 줄: 바탕 지도가 화면에 보인 때부터 5초 뒤 떼어 낸다(2026-12-28 사용자 「5초만 보엿다가 사라지게해줘」 — OSM 안내가 5초는 보이라고 한다). 자세한 출처는 메뉴 「정보 출처」에 늘 있다.
// 세지 않는 시간: 앱 시작 화면이 덮은 동안(cover ms) · 출처 글이나 바탕 지도를 아직 못 받은 동안 · 창이 가려진 동안. 끝내 못 받으면 떼지 않는다
export const CREDIT_MS = 5000, CREDIT_STEP_MS = 250;
export function dropCreditLater({map,credit,cover=0}:{map:Pick<MapLibre,'getContainer'|'getSource'|'isSourceLoaded'|'removeControl'>;credit:IControl;cover?:number}):void{
  let covered=cover,left=CREDIT_MS,drawn=false;
  const timer=setInterval(()=>{
    if(document.hidden)return;
    if(covered>0){covered-=CREDIT_STEP_MS;return}
    drawn||=!!map.getContainer().querySelector('.maplibregl-ctrl-attrib a')&&!!map.getSource('ofm')&&map.isSourceLoaded('ofm');
    if(!drawn||(left-=CREDIT_STEP_MS)>0)return;
    clearInterval(timer);map.removeControl(credit);
  },CREDIT_STEP_MS);
}

export function registerLocationLayers({map,geolocate,live,dotMaxzoom=24}:{map:MapLibre,geolocate:GeolocateControl,live:LocationLive,dotMaxzoom?:number}){
  // My location, drawn on the ground under the trains (the control's own DOM dot is hidden in CSS).
  map.addSource('me',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  const pa:CircleLayerSpecification['paint']={'circle-pitch-alignment':'map','circle-pitch-scale':'map'};
  // the pulse is drawn with the trains (their canvas), so it does not redraw the map
  map.addLayer({id:'me-ring',type:'circle',source:'me',maxzoom:dotMaxzoom,paint:{...pa,'circle-radius':14,'circle-color':'#ffffff','circle-blur':.15}});
  map.addLayer({id:'me-dot',type:'circle',source:'me',maxzoom:dotMaxzoom,paint:{...pa,'circle-radius':9,'circle-color':'#ffd400','circle-stroke-color':'#141414','circle-stroke-width':2.5}});
  geolocate.on('geolocate',e=>{
    const {longitude:x,latitude:y}=e.coords;live.myLocation=[x,y];
    map.getSource<GeoJSONSource>('me')!.setData({type:'Feature',geometry:{type:'Point',coordinates:[x,y]},properties:{}});
  });
}
// 출구: 줌 16 부터 노란 번호판(역 이름표가 먼저 자리를 잡게 그 아래로)
export function registerExitLayers({map,exitsReady,exitFeatures,EXIT_MINZOOM}:{map:MapLibre,exitsReady:Promise<unknown>,exitFeatures:()=>Feature[],EXIT_MINZOOM:number}){
  // exits: yellow number discs (like station exit signs) from zoom 16
  map.addSource('exits',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  // exit sign: flat yellow rounded square with a thin ink rim, stretched to the number
  // 다크 테마는 덜 쨍한 노랑 그림(어느 쪽을 쓸지는 map/theme.mts applyTheme 가 고른다)
  for(const [image,fill] of [['exit-sign','#ffd400'],['exit-sign-dark','#e3c54f']] as const){const R=2,S=26*R,canvas=document.createElement('canvas');canvas.width=S;canvas.height=S+2*R;const paint=canvas.getContext('2d')!;
   paint.beginPath();paint.roundRect(R,R,S-2*R,S-2*R,4*R);paint.fillStyle='#141414';paint.fill();
   paint.beginPath();paint.roundRect(2.2*R,2.2*R,S-4.4*R,S-4.4*R,3*R);paint.fillStyle=fill;paint.fill();   // flat: thin ink rim, no drop shadow
   map.addImage(image,paint.getImageData(0,0,S,S+2*R),{pixelRatio:R,stretchX:[[10*R,16*R]],stretchY:[[10*R,16*R]],content:[5*R,4*R,S-5*R,S-4*R]})}
  map.addLayer({id:'exit-refs',type:'symbol',source:'exits',minzoom:EXIT_MINZOOM,layout:{'text-field':['get','ref'],'text-font':['Noto Sans Bold'],'text-size':['interpolate',['linear'],['zoom'],16,10,18,12.5],'icon-image':'exit-sign','icon-text-fit':'both','icon-text-fit-padding':[2,3,2,3],'icon-allow-overlap':true,'text-allow-overlap':true},paint:{'text-color':'#141414','text-opacity':0,'icon-opacity':0}});   // invisible: holds the exits' room so station names make way (the pillars are drawn with the trains)
  map.moveLayer('exit-refs','station-labels');   // 역 이름표가 먼저 자리를 잡아요: 표지판은 역 바로 위에만 서서, 출구 자리를 비키면 기울인 화면에선 설 곳이 없어요(이름표가 기둥 위에 그려져요)
  exitsReady.then(()=>map.getSource<GeoJSONSource>('exits')!.setData({type:'FeatureCollection',features:exitFeatures()}));
}

// 가게 · 건물 이름표의 종류는 map/shop_kinds.mts 표(바탕 지도 poi 층 class · subclass → OSM_ICON_EXPR)
// 같은 표의 JS 판(지붕 이름표 city/roof_labels.mts 가 아이콘 poi-<종류> 를 고른다 — 칸 kind 가 있으면 공공 상가정보 가게(map/shops.mts), 없으면 OSM class)
export const poiKind=(props:Readonly<Record<string,unknown>>):string=>typeof props.kind==='string'?shopIcon(props):osmKind(props.class,props.subclass);
// 종류 아이콘: 지름 16px 색 원판 + 흰 그림(테마와 상관없이 같은 그림 — 다크에서도 원판 색이 보인다). 캔버스로 그려 등록(출구 번호판과 같은 방법)
function addPoiIcons(map:MapLibre){
  const R=2,S=16*R,C=S/2;
  for(const [kind,parts] of Object.entries(SHOP_GLYPH)){
    const canvas=document.createElement('canvas');canvas.width=S;canvas.height=S;const pen=canvas.getContext('2d')!;
    pen.beginPath();pen.arc(C,C,C-.5*R,0,Math.PI*2);pen.fillStyle=SHOP_COLOR[kind as keyof typeof SHOP_COLOR];pen.fill();pen.lineWidth=R;pen.strokeStyle='rgba(255,255,255,.9)';pen.stroke();   // 얇은 흰 테 — 어두운 바탕 · 건물 위에서도 떨어져 보이게
    pen.translate(C,C);pen.scale(R,R);pen.fillStyle=pen.strokeStyle='#ffffff';pen.lineWidth=1.3;pen.lineCap='round';pen.lineJoin='round';
    for(const part of parts){
      if(part.text){pen.font=`800 ${part.size}px system-ui,sans-serif`;pen.textAlign='center';pen.textBaseline='middle';pen.fillText(part.text,0,.4)}
      else{const shape=new Path2D(part.d);if(part.fill)pen.fill(shape,'evenodd');else pen.stroke(shape)}
    }
    map.addImage(`poi-${kind}`,pen.getImageData(0,0,S,S),{pixelRatio:R});
  }
}

// 외국어 화면의 가게 · 큰 곳 이름표 자료: 지도가 멈추거나 바탕 타일이 다 오면 화면(가로 · 세로 반씩 더) 안 타일 poi 를 꺼내 이름표 글을 붙여 GeoJSON 으로 넘긴다.
// 줌 15(큰 곳 층 minzoom) 밑에서는 안 짓는다. 보낼 것이 전과 같으면 setData 를 건너뛴다(다시 그리기 · worker 일 줄이기). 자료 고르기 · 겹침 거르기는 lib/romanize.mts latinPoiFeatures
const POI_LATIN_SOURCE='bm-poi-latin';
const POI_LATIN_MINZOOM=15;
const POI_EM=8,BASE_EM=10;   // 이름표 최대 폭(글자 — text-max-width · BASE_EM 은 지도 기본값)
function followLatinPoi(map:MapLibre,keys:readonly string[]){
  const labels=new Map<string,string|null>();
  followTileNames(map,POI_LATIN_SOURCE,POI_LATIN_MINZOOM,box=>withLines(latinPoiFeatures(map.querySourceFeatures('ofm',{sourceLayer:'poi',filter:['has','name']}),keys,box,labels,nameReader()),'label',POI_EM));
}
// 외국어 화면의 지명 · 길 · 물 · 공원 이름 중 한글뿐인 것(타일에 화면 언어 · 영어 · 로마자 칸이 없다 — name:nonlatin 만): 로마자로 옮겨 GeoJSON 으로 넘기고 bm-label-*-latin 층이 그린다(2026-12-24 사용자 「지도 지명들도!」).
// 공식 외국어 이름이 있는 것은 타일 층(bm-label-*)이 그대로 그린다 — 타일을 다시 만들지 않는다
const BASE_LATIN_SOURCE='bm-base-latin';
const BASE_LATIN_LAYERS:readonly { kind:LatinBaseKind; layer:string; minzoom:number }[]=[{kind:'place',layer:'place',minzoom:10},{kind:'water',layer:'water_name',minzoom:11},{kind:'road',layer:'transportation_name',minzoom:13},{kind:'park',layer:'park',minzoom:14}];
// 일본어 화면은 영어 칸이 거의 로마자라(퇴계로 Toegye-ro) 타일 층에는 name:ja 만 맡기고 나머지는 여기서 고른다: 길은 가타카나, 지명 · 물 · 공원은 뜻을 옮긴 영어 이름이 있으면 그것 · 없으면 가타카나(lib/romanize.mts latinPlaceLabel)
const tileNameKeys=(code:Lang):string[]=>code==='ja'?['name:ja']:placeNameKeys(code);
function followLatinBase(map:MapLibre,keys:readonly string[]){
  const labels=new Map<string,string>();
  followTileNames(map,BASE_LATIN_SOURCE,10,box=>BASE_LATIN_LAYERS.filter(({minzoom})=>map.getZoom()>=minzoom).flatMap(({kind,layer})=>{
    const own=BASE_LABEL_FILTER[kind];
    const features=latinBaseFeatures(map.querySourceFeatures('ofm',{sourceLayer:layer,filter:['all',['has','name:nonlatin'],...keys.map((key):Expr=>['!',['has',key]]),...(own?[own]:[])] as FilterSpecification}),kind,box,labels,placeNameKeys(lang()),nameReader());
    return kind==='road'?features:withLines(features,'label',BASE_EM);   // 길은 선을 따라 한 줄
  }));
}
function followTileNames(map:MapLibre,sourceId:string,minzoom:number,build:(box:LngLatBox)=>Feature[]){
  let lastKey='',timer=0;
  const rebuild=()=>{
    timer=0;
    const source=map.getSource<GeoJSONSource>(sourceId);
    if(!source||map.getZoom()<minzoom)return;
    const bounds=map.getBounds(),padLng=(bounds.getEast()-bounds.getWest())/2,padLat=(bounds.getNorth()-bounds.getSouth())/2;
    const features=build({west:bounds.getWest()-padLng,east:bounds.getEast()+padLng,south:bounds.getSouth()-padLat,north:bounds.getNorth()+padLat});
    const setKey=JSON.stringify(features);   // 보낼 좌표 · 글 · 분류 전부로 바뀜을 본다(번역명 · 분류만 바뀌어도 다시 넣는다)
    if(setKey===lastKey)return;
    lastKey=setKey;
    source.setData({type:'FeatureCollection',features});
  };
  const soon=()=>{if(!timer)timer=window.setTimeout(rebuild,120)};
  const later=afterTurn(soon);   // 지도 돌리기 · 따라가기의 프레임 이동 · 그동안 온 타일은 멈춘 뒤 한 번(ui/heading_up afterTurn)
  map.on('moveend',later);
  map.on('sourcedata',event=>{if(event.sourceId==='ofm'&&event.isSourceLoaded)later()});
  soon();
}
// 바탕 이름표가 그리는 종류(타일 층과 로마자 층이 같은 것을 고른다)
const BASE_LABEL_FILTER:Partial<Record<LatinBaseKind,Expr>>={
  road:['in',['get','class'],['literal',['motorway','trunk','primary','secondary','tertiary']]],
  place:['in',['get','class'],['literal',['city','town','suburb','quarter','neighbourhood']]],
};

// 바탕 도로 층(아래부터): 먼 줌 큰길 · 인도 길 · 인도 띠 · 골목 테두리 · 골목 · 연석 · 차도. 도시 모드는 숨기고 city/style.mts 의 실폭 층(city-real-*)을 쓴다(city/style.mts applyCityStyle)
export const BASE_ROAD_LAYERS=['bm-road-far','bm-road-path','bm-road-walk','bm-road-alley-case','bm-road-alley','bm-road-case','bm-road-car'];
// 땅 크기 폭: m → 화면 px(512 px 타일 · 수도권 위도 37.5° — 다른 위도는 조금 다를 뿐 그리는 데 문제없다). 줌 13~20 사이 2배씩
const MPP_Z0=78271.517*Math.cos(37.5*Math.PI/180);
const groundPx=(meters:Expr|number,z:number):Expr=>['/',meters,MPP_Z0/2**z];
const byGround=(fn:(z:number)=>Expr):Expr=>['interpolate',['exponential',2],['zoom'],13,fn(13),20,fn(20)];
function addBaseRoads(L:(o:AddLayerObject)=>void){
  const cls:Expr=['get','class'],lay={'line-cap':'round' as const,'line-join':'round' as const};
  // 차도 폭 cw(잰 값 — 없으면 등급 폭: 큰길 14 · 2차 10 · 3차 7 · 골목 5 · 서비스 3 m) · 한쪽 인도 띠 sb(없으면 0)
  const cw:Expr=['coalesce',['get','cw'],['match',cls,['motorway','trunk','primary'],14,'secondary',10,'tertiary',7,'minor',5,3]];
  const sb:Expr=['coalesce',['get','sb'],0];
  // 골목: 주택가 길 · 서비스 길이면서 인도 띠가 없는 것(면 폭 8 m 미만이면 sb 0 · 면 밖) — 앞 계획서 조사 ④(먹골 골목 96 % 가 8 m 미만)
  const alley:Expr=['all',['in',cls,['literal',['minor','service']]],['==',sb,0]];
  const road:FilterSpecification=['!',alley] as FilterSpecification,alleyOnly=alley as FilterSpecification;
  const off=byGround(z=>groundPx(['coalesce',['get','off'],0],z)),walkOff=byGround(z=>groundPx(['coalesce',['get','co'],['get','off'],0],z));
  const line={type:'line' as const,source:ROAD_SOURCE,'source-layer':'line',layout:lay};
  L({id:'bm-road-far',type:'line',source:'ofm','source-layer':'transportation',maxzoom:13,filter:['in',['get','class'],['literal',['motorway','trunk','primary','secondary']]],paint:{'line-color':'#ffffff','line-width':['interpolate',['linear'],['zoom'],10,.8,13,2.4]}});
  L({id:'bm-road-path',type:'line',source:'ofm','source-layer':'transportation',minzoom:15,filter:['all',['in',['get','class'],['literal',['path','track']]],['!=',['coalesce',['get','brunnel'],''],'tunnel'],['!=',['get','subclass'],'platform'],['==',['geometry-type'],'LineString']],layout:lay,paint:{'line-color':'#d5cebf','line-width':byGround(z=>['max',1,groundPx(3,z)])}});
  L({id:'bm-road-walk',...line,filter:road,paint:{'line-color':'#e2ddd3','line-width':byGround(z=>['max',1,groundPx(['+',cw,['*',2,sb]],z)]),'line-offset':walkOff}});
  L({id:'bm-road-alley-case',...line,filter:alleyOnly,paint:{'line-color':'#d9cdb5','line-width':byGround(z=>['+',1,['max',.8,groundPx(cw,z)]]),'line-offset':off}});
  L({id:'bm-road-alley',...line,filter:alleyOnly,paint:{'line-color':'#f3ead8','line-width':byGround(z=>['max',.8,groundPx(cw,z)]),'line-offset':off}});
  L({id:'bm-road-case',...line,filter:road,paint:{'line-color':'#b9c4c9','line-width':byGround(z=>['+',1,['max',1,groundPx(cw,z)]]),'line-offset':off}});
  L({id:'bm-road-car',...line,filter:road,paint:{'line-color':['match',cls,['motorway','trunk','primary'],'#fff1c2','#ffffff'],'line-width':byGround(z=>['max',1,groundPx(cw,z)]),'line-offset':off}});
}
export const BASEMAP_LAYERS=['bm-landcover','bm-park','bm-water','bm-bld','bm-bld-line','bm-bld3d',SIDEWALK_LAYER,...BASE_ROAD_LAYERS,'bm-rail','bm-label-water','bm-label-water-latin','bm-label-park','bm-label-park-latin','bm-label-road','bm-label-road-latin',BUILDING_NAME_LAYER,'bm-label-shop-kr','bm-label-shop','bm-label-poi','bm-label-place','bm-label-place-latin'];
export function addBasemap({map,maplibre,buildingKind,sunShadows,PHONE,CITY_STYLE,addCityLayers,applyTheme}:{map:MapLibre,maplibre:Parameters<typeof addBuildingSource>[1],buildingKind:BuildingKind,sunShadows:CustomLayerInterface,PHONE:boolean,CITY_STYLE:unknown,addCityLayers:(map:MapLibre,options:{pack:unknown})=>void,applyTheme:()=>void}){
  map.addSource('ofm',{type:'vector',url:'https://tiles.openfreemap.org/planet',attribution:'<a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>'});
  // 건물은 source 'bld'(map/buildings.mts — 수도권은 국토부 GIS건물통합정보, 그 밖은 OpenFreeMap 타일 그대로)
  addBuildingSource(map,maplibre,buildingKind,mergeBuildingTilesOff);   // (국토부 + 겹치지 않는 OSM 건물 합치기는 Worker — map/building_merge.mts)
  addRoadSource(map,maplibre,buildRoadTileOff);   // 실폭도로(바탕 도로 bm-road-* · 도시 모드 city-real-* 가 읽는다 — 타일 만들기는 Worker)
  const L=(o:AddLayerObject)=>map.addLayer(o,'routes');
  L({id:'bm-landcover',type:'fill',source:'ofm','source-layer':'landcover',filter:['in',['get','class'],['literal',['wood','grass']]],paint:{'fill-color':'#e1eadf','fill-opacity':.7}});
  L({id:'bm-park',type:'fill',source:'ofm','source-layer':'park',paint:{'fill-color':'#dde8da','fill-opacity':.8}});
  L({id:'bm-water',type:'fill',source:'ofm','source-layer':'water',paint:{'fill-color':'#cfe0e8'}});
  L({id:'bm-bld',type:'fill',source:BUILDING_SOURCE,'source-layer':'building',minzoom:15,paint:{'fill-color':'#dfe4e6','fill-opacity':['interpolate',['linear'],['zoom'],15,0,16,.9]}});
  L({id:'bm-bld-line',type:'line',source:BUILDING_SOURCE,'source-layer':'building',minzoom:15,paint:{'line-color':'#b3bec7','line-width':['interpolate',['linear'],['zoom'],15,.4,17,1]}});   // 건물 테두리 — 블록이 바탕에 묻히지 않게(색 map/theme.mts bldLine)
  // 건물 보이는 줌(2026-12-12 사용자 「더 가까이서만 · 모든 모드」 — 한 줌씩 올림): 평면 15 부터 · 3D 는 PC 15 · 폰 16 부터 솟는다. 열차가 깊이를 읽어 건물 사이로 지나간다
  //  (같은 문턱: map/theme.mts 평면 투명도 · trains/draw.mts 열차 깊이 · 본체 updateSun 해 그림자 · 도시 모드는 city/zoom_gate.mts)
  map.addLayer(sunShadows,'routes');   // on the ground: over water/parks/building footprints, under streets (added next), lines and 3D buildings
  // Translucent buildings drawn last, over lines, platforms and trains: whatever is behind a building
  // shows through it; trains write their depth first so a building behind a train doesn't cover it.
  // 높이: 국토부 height(층당 10 m 를 넘으면 층수 × 3.2 m) → 층수 × 3.2 m → OSM render_height → 10 m(map/building_props.mts)
  map.addLayer({id:'bm-bld3d',type:'fill-extrusion',source:BUILDING_SOURCE,'source-layer':'building',minzoom:PHONE?16:15,paint:{'fill-extrusion-color':'#d9dde0','fill-extrusion-height':['interpolate',['linear'],['zoom'],15,0,16,buildingHeightExpr(10) as Expr],'fill-extrusion-base':['coalesce',['get','render_min_height'],0],'fill-extrusion-opacity':.5}});
  // 도로(2026-12-15 사용자 「실폭 자료를 기본 지도 베이스로」 · 확정 시안): 모든 모드가 같이 쓰는 바탕 길을 땅 크기(실제 폭)로 그린다 — source 'roads' 층 line
  //  (map/real_roads.mts lineRuns: OFM 차 길 선 + 실폭도로 면에서 잰 차도 cw · 한쪽 인도 띠 sb · 반쪽 비킴 off · co m). 잰 폭이 없는 선(면 밖 · 램프 · 수도권 밖)은 등급 폭.
  //  차도 · 골목(차와 사람이 같이 다니는 길) · 인도 띠 · 인도 길(OFM path) 을 다른 색으로(색은 map/theme.mts — palette road* · walk*). 줌 13 밑은 OFM 큰길 선(bm-road-far)
  addBaseRoads(L);
  // 인도 면(국토지리정보원 보도경계면 · 서버 자료가 있을 때만 — map/sidewalks.mts): 바탕 길 맨 아래에 인도 띠와 같은 색으로. 없으면 위의 인도 띠만
  addSidewalkLayer(map);
  try{addPoiIcons(map)}catch(err){console.warn('가게 아이콘을 못 그렸다 — 이름만 보인다',err)}   // 아이콘이 실패해도 아래 이름표 · 도시 층은 그대로 등록한다
  // labels: glyphs from OpenFreeMap for Latin; Hangul is drawn with the device's own font (localIdeographFontFamily)
  try{if(!map.getGlyphs?.())map.setGlyphs('https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf')}catch{}
  const foreign=lang()!=='ko';
  // 외국어 화면: 한글뿐인 이름(name:nonlatin)은 비우고 로마자 층(bm-label-*-latin)이 그린다
  const plain:Expr=foreign?['case',['has','name:nonlatin'],'',['get','name']]:['get','name'];
  const name:Expr=['coalesce',...tileNameKeys(lang()).map((key):Expr=>['get',key]),plain],font=['Noto Sans Regular'],halo={'text-halo-color':'rgba(255,255,255,.9)','text-halo-width':1.4};
  L({id:'bm-rail',type:'line',source:'ofm','source-layer':'transportation',filter:['==',['get','class'],'rail'],minzoom:12,paint:{'line-color':'#c3cbcf','line-width':1.2,'line-dasharray':[3,2]}});
  // symbols sit under the route lines so map text never covers lines, stations or trains
  if(foreign)map.addSource(BASE_LATIN_SOURCE,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  const sym=(kind:LatinBaseKind,layer:string,minzoom:number,layout:SymbolLayerSpecification['layout'],paint:SymbolLayerSpecification['paint'])=>{
    const id=`bm-label-${kind}`,own=BASE_LABEL_FILTER[kind],look={type:'symbol' as const,minzoom,paint:{...halo,...paint}};
    map.addLayer({...look,id,source:'ofm','source-layer':layer,...(own?{filter:own as FilterSpecification}:{}),layout:{'text-field':name,'text-font':font,...layout}},'routes');
    if(foreign)map.addLayer({...look,id:`${id}-latin`,source:BASE_LATIN_SOURCE,filter:['==',['get','kind'],kind],layout:{'text-field':linesText('label'),'text-font':font,'text-max-width':linesWidth(BASE_EM),...layout}},'routes');
  };
  sym('water','water_name',11,{'text-size':12,'text-letter-spacing':.1},{'text-color':'#5d8aa3'});
  sym('park','park',14,{'text-size':11,'symbol-placement':'point'},{'text-color':'#5f8a5a'});
  sym('road','transportation_name',13,{'text-size':['interpolate',['linear'],['zoom'],13,10,17,13],'symbol-placement':'line','text-max-angle':30},{'text-color':'#7a8589'});
  // 큰 곳(학교 · 병원 · 공원 · 경기장 · 박물관 …): 줌 15 부터 이름만 — 병원만 십자 그림도(2026-12-17 — 순위가 높은 동네 의원도 이 층에 와서 옆 병원과 달리 그림이 없었다)
  const BIG_POI:FilterSpecification=['all',['<=',['get','rank'],8],['in',['get','class'],['literal',['college','school','hospital','park','stadium','castle','monument','museum','townhall','attraction']]]];
  // 가게 · 건물 이름(2026-12-10 사용자 「건물만 띡있으니깐 지도에서 찾기가 힘드네」 · 카카오맵처럼): 줌 16 부터 작은 종류 아이콘 + 이름. 겹치면 rank(타일 안 중요한 차례 — 작을수록 앞)가 먼저 자리를 잡는다.
  //  이름 없는 것 · 위의 큰 곳(이미 그린다) · 이름표로 쓸모없는 것(정류장 · 주차장 · 지하철 출입구(역 · 출구는 우리가 그린다) · 자전거 대여 · 놀이터 · 화장실 …)은 뺀다(OpenFreeMap 강남 z14 타일에서 본 class 값)
  //  큰 곳 층(bm-label-poi) 아래에 둬서 큰 곳 이름이 먼저 자리를 잡는다. 글자색은 큰 곳과 같은 P.poi(map/theme.mts — 다크 · 모드 색)
  //  가게 · 큰 곳 이름표는 다른 바탕 이름표와 달리 3D 건물(bm-bld3d) 위에 둔다(2026-12-10 사용자 「건물들땜에 가려져서 잘 안보이는」 — 건물 아래면 반투명 건물이 덮어 흐려졌다).
  //  MapLibre 는 위 층부터 자리를 잡으니, 보이지 않는 역 이름표 자리(station-labels)는 그 위로 다시 올려 역 이름이 먼저 자리를 잡게 한다
  // 외국어 화면(2026-12-11 사용자 안 A): 타일 가게 이름은 대부분 한글뿐이고 로마자 칸이 없다 — 가게 · 큰 곳 두 층만 같은 id 로 GeoJSON(bm-poi-latin)에서 읽고
  //  글은 화면 언어 → 영어 · 로마자 → 한글을 로마자로 옮긴 이름(lib/romanize.mts). 자료는 followLatinPoi 가 화면 근처 타일 poi 에서 채운다. 한국어 화면은 전과 같다(타일 그대로)
  if(foreign)map.addSource(POI_LATIN_SOURCE,{type:'geojson',data:{type:'FeatureCollection',features:[]}});
  const poiSource=foreign?{source:POI_LATIN_SOURCE}:{source:'ofm','source-layer':'poi'};
  const poiText:Expr=foreign?linesText('label'):name;
  map.addLayer({id:'bm-label-shop',type:'symbol',...poiSource,minzoom:16,
    // (줌 18 아래는 순위 높은 가게만 거리 칸마다 하나 — 고른 번호를 osmShopFilter 가 붙인다 · map/shops.mts)
    filter:osmShopFilter(['all',['has','name'],['!',BIG_POI],['!',['in',['get','class'],['literal',['bus','parking','entrance','bicycle_rental','railway','recycling','garden','playground','gate','toilets','pitch','shelter','waste_basket','bollard','bench','drinking_water']]]]] as Expr) as FilterSpecification,
    layout:{'text-field':poiText,'text-font':font,'text-size':11,'text-anchor':'top','text-offset':[0,.75],'text-max-width':linesWidth(POI_EM),'icon-image':['concat','poi-',OSM_ICON_EXPR],'icon-size':1,'symbol-sort-key':['get','rank']},
    paint:{...halo,'text-color':'#8a7f6d'}});
  map.addLayer({id:'bm-label-poi',type:'symbol',...poiSource,filter:bigPoiFilter(BIG_POI) as FilterSpecification,minzoom:15,layout:{'text-field':poiText,'text-font':font,'text-size':11,'text-max-width':linesWidth(BASE_EM),'text-anchor':'top',
    'text-offset':['match',['get','class'],'hospital',['literal',[0,.75]],['literal',[0,.3]]],'icon-image':['match',['get','class'],'hospital','poi-hospital',''],'icon-size':1},paint:{...halo,'text-color':'#8a7f6d'}});
  // 건물 이름(줌 17 부터 · 아이콘 없는 작은 회색 글자): 가게 이름표 밑 — 가게 · 큰 곳이 먼저 자리를 잡는다
  addBuildingNames(map,{before:'bm-label-shop',font,halo,foreign,filter:buildingNameFilter() as FilterSpecification});
  // 공공 상가정보 가게(2026-12-15 바탕 지도 정밀화 4단계): 서버 자료가 있으면 bm-label-shop 바로 밑에 bm-label-shop-kr 을 붙인다 — OSM 가게가 먼저 자리를 잡고 상가정보는 빈자리만 채운다(map/shops.mts)
  addShopLayer(map,{font,halo,foreign});
  if(map.getLayer('station-labels'))map.moveLayer('station-labels');
  sym('place','place',10,{'text-size':['match',['get','class'],'suburb',14,'quarter',12,'neighbourhood',11,15],'text-letter-spacing':.05},{'text-color':'#56656a'});
  if(foreign){followLatinPoi(map,placeNameKeys(lang()));followLatinBase(map,tileNameKeys(lang()))}
  addCityLayers(map,{pack:CITY_STYLE});   // city-life: the city ground's layers (hidden until a city mode is on)
  applyTheme();
}
