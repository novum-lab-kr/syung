// 열차 캔버스(지도 위에 따로 둔 GL)와 역 이름표 캔버스: 한 프레임에 그리는 차례 — 지우기 → 심시티 x-ray → 건물 깊이 → 놀이기구 → 도시 생활 → 버스 → 고가 · 랜드마크
// → 롤코 선로 → 열차 → 밤 공원 → 유리 건물 → 출구 기둥 → 1인칭 내 칸 → 역 이름표. 지도 load 안에서 한 번 만들고, render · idle · moveend · sourcedata 에 붙는다.
// 캔버스 · 이름표 배치 · 놀이기구 · 도시 생활 · 밤 공원 · 벽 타이머의 주인. 본체의 drawTrains · wallsNow 를 live setter 로 채운다(그 전엔 빈 함수).
// 다른 화면 파일을 import 하지 않는다: 열차 · 건물 깊이 클래스(trains/draw.mjs)와 lib 클래스는 본체가 넘기고, 바뀌는 값은 live.<이름> 으로 그때그때 읽는다.
import {useFirstVertex} from './first_vertex.mts';
import type { Map as MapLibre, MapGeoJSONFeature, MercatorCoordinate } from 'maplibre-gl';
import type { Point } from 'geojson';
import type { EdgeGeom } from '../modes/coaster/types.mts';
import type { RoofLabels } from '../city/roof_labels.mts';
import type { Settings } from '../modes/merge.mts';
import type { trainLayerClass, buildingDepthClass } from '../trains/draw.mts';
import type { CityLife, SpotAvoid } from '../city/life.mts';
import type { CityBuildings } from '../city/buildings.mts';
import type { CityLandmarks } from '../city/landmarks.mts';
import type { CityViaduct } from '../city/viaduct.mts';
import type { NightBloom } from '../city/bloom.mts';
import type { PixelPalette } from '../city/pixel_palette.mts';
import type { NightLayer } from '../modes/coaster/night.mts';
import type { RideLayer } from '../modes/coaster/rides.mts';
import type { CoasterRidePlacement, sampleRideTracks } from '../modes/coaster/ride_placement.mts';
import type { FestoonLayer } from '../modes/coaster/festoon.mts';
import type { createCoasterTrack } from '../modes/coaster/track.mts';
import type { createCoasterGeometry } from '../modes/coaster/geometry.mts';
import type { LifeUnits } from '../modes/starcraft/life_units.mts';
import type { AvatarRenderer, createMyMotion } from './avatar.mts';
import type { ExitPillars } from './platform.mts';
import type { createJourneyMap } from '../ui/journey.mts';
import type { createBusLayer, BusSize } from '../bus/layer.mts';
import type { StaticLayer } from './static_layer.mts';
import type { createSmoothTarget } from './smooth_target.mts';
import type { dodgeSign, drawStationSigns, perspectiveRatio, signBounds, signRows, signTextSize, StationSign } from '../lib/station_signs.mts';

type LifeOptions = NonNullable<Parameters<CityLife['render']>[2]>;
type LandmarkOptions = NonNullable<Parameters<CityLandmarks['render']>[2]>;
// 지금 모드 설정에서 이 파일이 읽는 칸
type OverlaySettings = Settings & {
  track:{ kind:string }; buses:{ look:string; size:BusSize }; me:{ look:Parameters<AvatarRenderer['render']>[2]['look'] };
  park:{ enabled:boolean; towerM:number; landmarkRides:NonNullable<ConstructorParameters<typeof RideLayer>[1]>['landmarks'] };
  city:{ enabled:boolean; heritage:boolean; xray:boolean; tone:LifeOptions['tone']; lampPool:LifeOptions['lampPool']; landmarks:LandmarkOptions['look']; life:{ cars:LifeOptions['cars']; crossings:LifeOptions['crossings']; units:LifeOptions['units'] } };
  map:{ buildings:string; pixel:{ enabled:boolean; palette:string; outline:NonNullable<Parameters<PixelPalette['render']>[1]>['outline'] } };
};
// 프레임 통계(본체 frameStats) 가운데 이 파일이 세는 칸
interface FrameStats { signs:number; signQueries:number; trains:number; mapRenders:number }
// 밤 빛 번짐(본체 nightNow()) — bloom 이 켜졌는지와 밤 설정의 번짐 값
type BloomTune = Partial<Omit<NonNullable<Parameters<NightBloom['render']>[1]>, 'tint'>> & { tint?:string };
interface NightNow { bloom:boolean; ground?:boolean; N:{ bloom:BloomTune & { overlay?:BloomTune } } }
type Life = LifeOptions['night'];
// 늦게 생기는 값 · 바뀌는 값(본체가 getter 로 넘긴다). drawTrains · wallsNow 는 이 파일이 채운다(setter)
interface OverlayLive {
  placeMarker:readonly number[] | null; centerPin:boolean; me:ReturnType<typeof createMyMotion>; meHidden:boolean; headingUp:boolean; frameStats:FrameStats; frameMs:number; saver:boolean; trainFrameDue:number; coveredFrom:number | null; LifeUnits:typeof LifeUnits | undefined; night:NightNow & Life;
  bloomTune:BloomTune | null | undefined; NightBloom:typeof NightBloom | undefined; PixelPalette:typeof PixelPalette | undefined;
  CoasterRidePlacement:typeof CoasterRidePlacement; FestoonLayer:typeof FestoonLayer; RideLayer:typeof RideLayer; busLayer:ReturnType<typeof createBusLayer> | null;
  cityBuildings:CityBuildings | null; cityLandmarks:CityLandmarks | null; settings:OverlaySettings; kitReady:boolean; sampleRideTracks:typeof sampleRideTracks;
  selected:NonNullable<Parameters<CityViaduct['render']>[2]>['selected']; stationAlpha:number; brightStations:ReadonlySet<string>; drawTrains:()=>void; wallsNow:()=>void;
  roofLabels:RoofLabels | null;   // 심시티 지붕 이름표(모드 코드와 같이 온다 — 본체)
}
// 본체가 넘기는 것(이 파일이 쓰는 칸만)
export interface TrainOverlayDeps {
  map:MapLibre; maplibregl:{ MercatorCoordinate:typeof MercatorCoordinate }; signTextSize:typeof signTextSize; rider:{ ride:unknown }; perspectiveRatio:typeof perspectiveRatio;
  signRows:typeof signRows; drawStationSigns:typeof drawStationSigns; signBounds:typeof signBounds; dodgeSign:typeof dodgeSign; effectiveTheme:()=>string; REDUCED:MediaQueryList; TRAIN_FPS:number;
  TrainLayer:ReturnType<typeof trainLayerClass>; BuildingDepth:ReturnType<typeof buildingDepthClass>; cityOn:()=>boolean; cityXrayTargets:()=>Parameters<CityBuildings['setXray']>[0];
  mapPalette:()=>{ bld3dOpacity:number; krBld3dOpacity?:number }; coasterGeo:ReturnType<typeof createCoasterGeometry>; coasterTrack:ReturnType<typeof createCoasterTrack>;
  geom:(line:string, lo:number, hi:number)=>EdgeGeom; edgeOffset:(line:string, lo:number, hi:number)=>number; coasterBodyPx:(zoom:number)=>number; trainBodyPx:(zoom:number)=>number;
  cityViaduct:CityViaduct; CORK_HEART:number; PHONE:boolean; trainFrameSoon:(ms:number)=>void; CityLife:typeof CityLife; CITY_STYLE:NonNullable<ConstructorParameters<typeof CityLife>[0]>['pack']; cityPack:()=>LifeOptions['look'];
  $:unknown; sunPosition:()=>LifeOptions['sun']; NightLayer:typeof NightLayer; journeyMap:ReturnType<typeof createJourneyMap>; exitPillars:ExitPillars; RIDE_ZOOM:number;
  nearMatrix:(M:ArrayLike<number>, near:number)=>ArrayLike<number>; COCKPIT_NEAR_M:number; AvatarRenderer:typeof AvatarRenderer; avatarScale:(zoom:number)=>number; AVATAR_MINZOOM:number;
  StaticLayer:typeof StaticLayer; createSmoothTarget:typeof createSmoothTarget; busStopClearM:(zoom:number)=>number;
  live:OverlayLive;
}
type Towers = ConstructorParameters<typeof RideLayer>[0];
// 다른 모듈이 받는 지도 · 자리 모양(그 모듈이 maplibre 비공개 칸 · 쓰는 칸만 적어 둔 것)으로 넘긴다
type PlacementMap = NonNullable<ConstructorParameters<typeof CoasterRidePlacement>[1]>['map'];
type LifeMap = Parameters<CityLife['init']>[2];
type FestoonMap = Parameters<FestoonLayer['update']>[0];
type RideSites = Parameters<RideLayer['setSites']>[0];
type XY = [number, number];
// 점검 스크립트가 읽는 자리(본체가 만든다)
declare global { interface Window { __subwayWebGL:Record<string, unknown> } }
// 내 위치 캐릭터가 건물에 가린 부분의 진하기
const ME_BEHIND=.5;
// 화면 윤곽 → 상자(지붕 이름표가 비켜 갈 자리)
const shapeBox=(shape:readonly (readonly [number, number])[])=>{const xs=shape.map(([x])=>x),ys=shape.map(([,y])=>y);return{left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)}};
const LIFE_PHONE_FPS=15;   // 휴대폰에서 도시 생활(차 · 사람)만 움직일 때 열차 캔버스를 다시 그리는 횟수(1초) — 절전 SAVER_FPS 와 같은 값
export function createTrainOverlay({map,maplibregl,signTextSize,rider,perspectiveRatio,signRows,drawStationSigns,signBounds,dodgeSign,effectiveTheme,REDUCED,TRAIN_FPS,TrainLayer,BuildingDepth,cityOn,cityXrayTargets,mapPalette,coasterGeo,coasterTrack,geom,edgeOffset,coasterBodyPx,trainBodyPx,cityViaduct,StaticLayer,createSmoothTarget,CORK_HEART,PHONE,trainFrameSoon,CityLife,CITY_STYLE,cityPack,$,sunPosition,NightLayer,journeyMap,exitPillars,RIDE_ZOOM,nearMatrix,COCKPIT_NEAR_M,AvatarRenderer,avatarScale,AVATAR_MINZOOM,busStopClearM,live}:TrainOverlayDeps){
  const c=document.createElement('canvas');c.className='train-overlay';map.getCanvas().after(c);   // right above the map, under markers and popups
  c.style.cssText='position:absolute;left:0;top:0;pointer-events:none';
  const gl=c.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:!PHONE})!;   // 휴대폰은 끈다 — 발열 · 배터리(지도 캔버스와 같이, 2026-12-25 사용자 선택)
  useFirstVertex(gl);
  const smooth=PHONE?createSmoothTarget(gl):null;   // 롤코 1인칭으로 타는 동안만 다시 매끈하게(레일 · 침목이 이 캔버스에 있다)
  // 역 이름표 캔버스: 열차 캔버스 바로 위(마커 · 팝업 아래)
  const sc=document.createElement('canvas');sc.className='station-signs';c.after(sc);sc.style.cssText='position:absolute;left:0;top:0;pointer-events:none';
  const SIGN_PR=Math.min(globalThis.devicePixelRatio||1,PHONE?2:3);   // 이름표 캔버스는 제 해상도(지도 캔버스가 도트로 낮아져도 글자는 선명하게)
  const sctx=sc.getContext('2d')!;let signFeatures:MapGeoJSONFeature[]=[],signAt=0,signMatrix:ArrayLike<number> | null=null,signTimer:ReturnType<typeof setTimeout> | 0=0,signShown=false,signQM:number[] | null=null,meShape:[number, number][] | null=null,drawnSigns:LabeledSign[]=[];   // signQM: 이름표 목록을 받은 때의 카메라 · meShape: 내 위치 캐릭터의 화면 윤곽(CSS px — 이름표에 구멍)
  // 그릴 이름표가 없으면 캔버스를 숨긴다: 다 지우고 아무것도 안 그리면 크롬이 직전 그림을 계속 띄웠다 — 크게 옮긴 뒤 전 자리의 역 이름이
  // 같은 화면 자리에 몇 초씩 남았다(2026-10-10 덕배, 잠실 → 여의도). 캔버스 픽셀은 비어 있었다
  const showSigns=(on:boolean)=>{if(on!==signShown){signShown=on;sc.style.visibility=on?'':'hidden'}};
  const drawSigns=(M:ArrayLike<number>)=>{
    const m=map.getCanvas(),W=m.clientWidth,H=m.clientHeight;signMatrix=M;live.frameStats.signs++;
    const SW=Math.round(W*SIGN_PR),SH=Math.round(H*SIGN_PR);if(sc.width!==SW||sc.height!==SH){sc.width=SW;sc.height=SH}
    sc.style.width=m.style.width;sc.style.height=m.style.height;sctx.clearRect(0,0,sc.width,sc.height);
    const now=performance.now();   // 놓인 이름표 목록은 가끔만 다시 받아요(배치도 그 정도 간격으로 바뀌어요). 위치는 매 프레임 투영
    // 카메라가 그대로면 1초에 한 번만(멈춘 화면에서 0.15초마다 조회하던 것 — 2026-10-23 발열 · 배터리), 움직이면 지금처럼 0.15초마다
    const moved=!signQM||signQM.length!==M.length||signQM.some((v,i)=>v!==M[i]);
    if(now-signAt>(moved?150:1000)){signAt=now;signQM=Array.from(M);live.frameStats.signQueries++;signFeatures=map.getLayer('station-labels')?map.queryRenderedFeatures({layers:['station-labels']}):[]}
    if(!signFeatures.length){drawnSigns=[];showSigns(false);return}
    const clip=(x:number,y:number):[number, number, number]=>[M[0]!*x+M[4]!*y+M[12]!,M[1]!*x+M[5]!*y+M[13]!,M[3]!*x+M[7]!*y+M[15]!];
    const O=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),cw=clip(O.x,O.y)[2],z=map.getZoom(),size=signTextSize(z),seen=new Set<string>(),items:LabeledSign[]=[];
    const bright=live.stationAlpha<1?live.brightStations:null,lit=new Set<StationSign>();   // 흐리게 하지 않을 역(타고 가기 중 내 지하철 구간)의 이름표
    for(const f of signFeatures){
      const [lng,lat]=(f.geometry as Point).coordinates as XY,k=`${lng},${lat}`;if(seen.has(k))continue;seen.add(k);
      const q=maplibregl.MercatorCoordinate.fromLngLat([lng,lat]),[x,y,w]=clip(q.x,q.y);if(!(w>0))continue;
      const sx=(x/w*.5+.5)*W,sy=(.5-y/w*.5)*H;if(rider.ride&&!(sy>=0&&sy<=H))continue;   // 롤코 1인칭: 지나온 역 이름표가 화면 아래에서 탄 칸 위로 올라오지 않게
      items.push({x:sx,y:sy,scale:perspectiveRatio(cw,w),size,rows:signRows(f.properties),phase:(lng*977+lat*613)%(Math.PI*2),id:String(f.properties.id)});   // id: 누른 이름표의 역(stationSignAt)   // phase: 팻말마다 다른 박자로 둥둥
      if(bright?.has(String(f.properties.id)))lit.add(items.at(-1)!);
    }
    items.sort((a,b)=>a.y-b.y);   // 먼 것(화면 위)부터, 가까운 것을 그 위에(출구 기둥과 같은 순서)
    if(meShape&&meShape.length>2){   // 내 위치 캐릭터와 겹친 이름표만 캐릭터 옆으로 비킨다(다른 이름표 자리는 그대로)
      const xs=meShape.map(([x])=>x),ys=meShape.map(([,y])=>y),avoid={left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
      for(let i=0;i<items.length;i++){const moved=dodgeSign(items[i]!,signBounds(sctx,items[i]!),avoid);if(lit.delete(items[i]!))lit.add(moved);items[i]=moved}}
    drawnSigns=items;showSigns(items.length>0);
    const still=REDUCED.matches||live.saver;   // 절전을 켜면 이름표 둥둥도 멈춘다(2026-11-29 사용자) — 절전은 늘 켬이라 끈 개발자 기기만 흔든다(2026-12-29 사용자)
    const signOptions={dpr:SW/Math.max(1,W),dark:effectiveTheme()==='dark',now,still};
    drawStationSigns(sctx,lit.size?items.filter(item=>!lit.has(item)):items,{...signOptions,alpha:live.stationAlpha});
    if(lit.size)drawStationSigns(sctx,items.filter(item=>lit.has(item)),{...signOptions,alpha:1});
    if(meShape&&meShape.length>2){   // 내 위치 캐릭터가 이름표 앞에 보이게: 캐릭터 윤곽만큼 이름표를 지운다(가장자리 1 px 더)
      const k=SW/Math.max(1,W);sctx.save();sctx.globalCompositeOperation='destination-out';sctx.beginPath();
      for(const [x,y] of meShape)sctx.lineTo(x*k,y*k);
      sctx.closePath();sctx.fill();sctx.lineWidth=2*k;sctx.lineJoin='round';sctx.stroke();sctx.restore()}
    // 둥둥 타이머: 열차 층 프레임이 곧(40 ms 안) 그리면 그쪽이 이름표도 그리므로 건너뛴다 — 움직이는 동안 이름표를 1초 60번(열차 30 + 자기 30) 그리던 것. 숨긴 탭은 걸지 않는다
    // 메뉴 서랍이 열려 있으면 서랍 밖 띠에 걸친 이름표가 있을 때만 둥둥(가려진 이름표만이면 멈춤 — 서랍을 닫으면 열차 층 프레임이 다시 그린다 · 사용성 조사 #8)
    const cover=live.coveredFrom,bobVisible=cover===null||items.some(sign=>signBounds(sctx,sign).left<cover);
    if(bobVisible&&!still&&!signTimer&&!document.hidden)signTimer=setTimeout(()=>{signTimer=0;if(!map.isMoving()&&signMatrix&&!(live.trainFrameDue-performance.now()<Math.max(40,live.frameMs)))drawSigns(signMatrix)},live.frameMs);   // 둥둥: 팻말 캔버스만 다시(카메라가 움직이면 지도 프레임마다 drawTrains 가 그려요)
  };
  map.on('idle',()=>{signAt=0;if(signMatrix)drawSigns(signMatrix)});   // 멈춘 뒤 마지막 배치로
  const layer=new TrainLayer();layer.onAdd(map,gl);const walls=new BuildingDepth(gl);let lifeUnits:LifeUnits | null=null;
  // 스타크래프트: 사람 · 차 대신 유닛(모드 설정 city.life.units — 모드 코드 받기의 LifeUnits). 그 모드를 나가면 GL 을 치운다
  // 바탕 3D 건물에 실제로 칠한 투명도(map/theme.mts 와 같은 고르기 — 국토부 건물이면 kr 값): 건물 뒤 열차 · 버스가 비치는 정도
  const bld3dOpacity=(S:OverlaySettings)=>{const P=mapPalette();return S.map.buildings==='kr'?P.krBld3dOpacity??P.bld3dOpacity:P.bld3dOpacity};
  const lifeUnitsFor=(gl:WebGL2RenderingContext,S:OverlaySettings)=>{if(S.city.life.units&&live.LifeUnits)return lifeUnits??=new live.LifeUnits();if(lifeUnits){lifeUnits.dispose(gl);lifeUnits=null}return null};
  let avatar:AvatarRenderer | null=null,rides:RideLayer | null=null,night:(NightLayer & { trackSrc?:unknown }) | null=null,festoon:FestoonLayer | null=null,cityLife:CityLife | null=null,ridePlacement:CoasterRidePlacement | null=null,bloom:NightBloom | null=null,pixels:PixelPalette | null=null;   // bloom: 밤 빛 번짐(도시 모드 · 다크에서만, 나가면 치운다)   // coaster: checked ride sites; cityLife: city-life's props
  // 정적 층 캐시(심시티 성능 ⑤ — map/static_layer.mts): 카메라가 멈춘 타이머 장에서는 도시 생활의 정적 몫 · 고가 · 랜드마크를 담아 둔 것으로 되살리고,
  // 건물은 지우개(깊이 + 색 0)로 그 위에, 움직이는 것(차 · 사람 · 버스 · 열차 …)만 새로 그린다. 지도가 다시 그린 장 · 카메라가 움직인 장 · 공원은 지금 길 그대로
  // 붓 그림 나무(스케치 · 수채화 — 깊이를 안 쓴다)는 건물 지우개가 건물 앞 것까지 지우므로 둘째 층(treeLayer)에 색 + 깊이로 따로 담아, 차 · 버스 다음에 깐다(2026-12-26 · 차례 2026-12-28)
  let statik:StaticLayer | null=null,treeLayer:StaticLayer | null=null,lastKey:unknown[] | null=null,mapFrame=false,treeWait=false,viaWait=false,stirred=0;   // treeWait: 붓 그림 나무 장인데 짓는 중이라 못 담았다 — 다 지어질 때까지 지금 길(viaWait: 그 장의 고가가 짓는 중)
  const STATIC_MAX_MS=2000;   // 멈춰 있어도 이만큼 지나면 정적을 새로 그린다(교각 재시도 · 화면 밖 칸 묻기 같은 속사정이 따라오게)
  const STATIC_QUIET_MS=500;   // 지도가 이만큼 조용한 뒤에 정적을 담는다
  const lifeNow=()=>{if(!cityLife){cityLife=new CityLife({pack:CITY_STYLE,exits:()=>Object.values(exitPillars.d.getExits()).flat() as unknown as XY[],deck:(x,y,r)=>cityViaduct.deckProbe(x,y,r)});cityLife.init(gl,maplibregl,map as unknown as LifeMap);window.__subwayWebGL.cityLife=cityLife}return cityLife};
  const lifeDraw=(S:OverlaySettings,M:ArrayLike<number>,part?:LifeOptions['part'],holdFlat=false)=>{const b=map.getBounds(),A=maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()),B=maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()),m=map.getCanvas();
    lifeNow().render(gl,M,{peopleDeck:S.city.heritage?live.cityLandmarks?.mon?.deck??null:null,treeKeepOut:S.city.heritage?live.cityLandmarks?.mon?.inPalace??null:null,look:cityPack(),night:live.night,now:performance.now(),zoom:map.getZoom(),bearing:map.getBearing(),dark:effectiveTheme()==='dark',tone:S.city.tone,lampPool:S.city.lampPool,cars:S.city.life.cars,crossings:S.city.life.crossings,people:true,units:S.city.life.units,lifeUnits:lifeUnitsFor(gl,S) as LifeOptions['lifeUnits'],phone:PHONE,reducedMotion:REDUCED.matches,pixelRatio:c.width/Math.max(1,m.clientWidth),bounds:[A.x,B.y,B.x,A.y],mapOn:true,moving:map.isMoving(),sun:sunPosition(),part,holdFlat,treesLater:!!cityPack()?.props.toy?.sketch})};
  // 고가. 아직 짓는 중이면 true
  const viaductDraw=(M:ArrayLike<number>,part?:'still'|'water')=>{   // part: 조선 수로를 나눠 그릴 때(정적 캐시 장 — 'still' 물 빼고 · 'water' 흐르는 물만)
    const b=map.getBounds(),A=maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()),B=maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast()),zoom=map.getZoom();
    cityViaduct.setPack(cityPack());   // 조선 모드: 같은 고가를 물 채운 돌 수로로
    const pending=!!cityViaduct.render(gl,M,{now:performance.now(),zoom,dark:effectiveTheme()==='dark',phone:PHONE,bounds:[A.x,B.y,B.x,A.y],sun:sunPosition(),life:cityLife,selected:live.selected,moving:map.isMoving(),bodyPx:trainBodyPx(zoom),journey:journeyMap.journeyRides(),part});if(pending)trainFrameSoon(50);
    return pending};
  const landmarksDraw=(S:OverlaySettings,M:ArrayLike<number>)=>live.cityLandmarks?.render(gl,M,{zoom:map.getZoom(),dark:effectiveTheme()==='dark',look:S.city.landmarks,sun:sunPosition(),phone:PHONE});   // 랜드마크: 조각 건물은 city_mesh 가 뺐다. 롤코에서도 같은 모델(2026-10-10 행님: 심시티만 바뀌고 롤코는 예전 그대로였다) — 그 자리 자이로드롭은 뺐고, 8호선 코스는 반지름 150 m 로 그 둘레를 감아 오른다
  const monumentsDraw=(M:ArrayLike<number>)=>{const b=map.getBounds(),A=maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()),B=maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast());
    live.cityLandmarks!.renderMonuments(gl,M,{zoom:map.getZoom(),dark:effectiveTheme()==='dark',sun:sunPosition(),bounds:[A.x,B.y,B.x,A.y],phone:PHONE,center:[map.getCenter().lng,map.getCenter().lat]})};
  // 이번 장의 길: 'reuse' 담아 둔 정적을 되살림 · 'build' 정적을 그려 담음 · null 지금 길(차례 그대로)
  const staticFrame=(S:OverlaySettings,park:boolean,M:ArrayLike<number>):'reuse' | 'build' | null=>{
    const city=S.city.enabled&&!park&&cityOn()&&!!live.cityBuildings;
    if(!city){if(statik){statik.dispose();statik=null;delete window.__subwayWebGL.staticLayer}treeLayer?.dispose();treeLayer=null;lastKey=null;return null}
    const n=live.night,sun=sunPosition(),key=[...Array.from(M),c.width,c.height,S,effectiveTheme(),Math.round((sun?.azimuth??0)*2),Math.round((sun?.elevation??0)*2),cityPack(),n.lights,n.ground,n.bloom,n.N,live.selected,journeyMap.journeyRides(),S.city.heritage?live.cityLandmarks?.mon?.inPalace??null:null,REDUCED.matches];   // (월대 deck 은 사람만 쓰고 부를 때마다 새 객체라 넣지 않는다)
    const same=!!lastKey&&lastKey.length===key.length&&lastKey.every((v,i)=>Object.is(v,key[i]));lastKey=key;
    if(mapFrame||!same||map.isMoving()||smooth?.on||cityLife?.flatTrees&&treeLayer?.broken){statik?.invalidate();stirred=performance.now();return null}   // 지도가 다시 그린 장(타일 …) · 카메라가 움직인 장 · 매끈한 그림판에 그리는 장(담는 깊이 형식이 화면과 다르다) · 붓 그림 나무가 있는데 나무 층을 못 담는 기기(건물 지우개가 건물 앞 나무까지 지운다 — 멈추면 나무가 사라지고 움직이면 돌아왔다 · 2026-12-26)
    if(treeWait){if(cityLife?._animS||viaWait){statik?.invalidate();return null}treeWait=false}   // 붓 그림 나무 장은 못 담으면 지우고 다시 그린다 — 짓는 동안 장마다 두 번 그리지 않게, 다 지어진 다음 장부터 다시 담아 본다(휴대폰 폭에서 타일을 기다리는 칸이 남아 호출이 1.7배였다 · 2026-12-26)
    if(!statik){statik=new StaticLayer(gl);window.__subwayWebGL.staticLayer=statik}if(statik.broken)return null;   // (점검 스크립트: staticLayer.broken=true 면 지금 길 — 전 · 후 캡처 견주기)
    if(statik.has(key,c.width,c.height)&&performance.now()-statik.at<STATIC_MAX_MS)return'reuse';
    return performance.now()-stirred<STATIC_QUIET_MS?null:'build'};   // 밀다 잠깐 멈춘 사이에는 지도가 이름표 · 타일로 또 그려 담자마자 버린다(0.4초씩 10번 멈추는 동안 25~42번 · 수채화 밀기 CPU +2~3 % · 2026-12-28)
  live.drawTrains=()=>{
    live.frameStats.trains++;
    const S=live.settings,K=S.track.kind,park=S.park.enabled;   // 지금 모드 설정: 선로 종류(고가 · 롤코 길), 공원(놀이기구 · 밤 선로 · 1인칭)
    const m=map.getCanvas();if(c.width!==m.width||c.height!==m.height){c.width=m.width;c.height=m.height}
    c.style.width=m.style.width;c.style.height=m.style.height;
    smooth?.use(!!rider.ride);
    gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,0);gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);   // bus: clear instanced geometry depth even after a no-write pass
    const pd=map.painter.transform.getProjectionDataForCustomLayer(true);   // the transform the map just drew with
    if(cityOn()&&live.cityBuildings)live.cityBuildings.setXray(S.city.xray?cityXrayTargets():null);   // city-build: 심시티 x-ray boxes (none on the coaster)
    let cache=staticFrame(S,park,pd.mainMatrix);
    // 문화유산도 정적 묶음에: 색표 · 빛 번짐이 없을 때만(그 둘은 문화유산을 뒤에 그려야 실물 색 · 번짐 없는 그대로). 짓는 중엔 지도에 다시 그리기를 부탁해 캐시가 풀린다
    const monOk=S.city.heritage&&!!live.cityLandmarks&&!live.night.bloom&&!(S.map.pixel.enabled&&S.map.pixel.palette!=='none');
    let flat=false;   // 이번 장은 담아 둔 붓 그림 나무 층을 차 · 버스 다음에 깐다
    if(cache==='build'){   // 정적을 건물 깊이 없이 먼저 그려 담는다(건물이 앞인 곳은 바로 아래 지우개가 지운다 — 원래 차례와 같은 그림). 짓는 중이면 담지 않는다. 조선 수로는 흐르는 물만 빼고 담는다(물은 아래에서 매 장)
      lifeDraw(S,pd.mainMatrix,'static',true);   // (붓 그림 나무는 빼고 — 아래에서 따로 담는다)
      const pending=K!=='ground'&&viaductDraw(pd.mainMatrix,'still');landmarksDraw(S,pd.mainMatrix);if(monOk)monumentsDraw(pd.mainMatrix);
      const kept=!pending&&!cityLife!._animS&&statik!.snapshot(lastKey!,c.width,c.height,performance.now());if(!kept)statik!.invalidate();
      if(cityLife!.flatTrees){   // 붓 그림 나무가 있는 장: 나무만 색 + 깊이로 둘째 층에 담고 정적을 되살린다. 못 담았으면(짓는 중 …) 지우고 지금 길로 다시
        const wipe=()=>{gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)},keep=()=>treeLayer!.snapshot(lastKey!,c.width,c.height,performance.now());
        if(kept){   // 고가는 나무 위에 보여야 한다(지금 길에선 나무 다음에 그린다) — 건물에 안 가린 고가를 잠깐 담았다가, 그 화소의 나무를 지우고 나무 층으로 다시 담는다
          treeLayer??=new StaticLayer(gl);let deck=K==='ground';
          if(!deck){wipe();live.cityBuildings!.drawDepth(gl,pd.mainMatrix);viaductDraw(pd.mainMatrix,'still');deck=keep()}
          if(deck){   // 나무마다 건물 · 랜드마크 뒤인지 가려서 담는다 — 담은 깊이는 맨 앞 나무 하나뿐이라, 안 가리고 담으면 앞 나무의 비치는 자리로 건물 뒤 나무가 보였다(2026-12-28)
            wipe();live.cityBuildings!.drawDepth(gl,pd.mainMatrix);landmarksDraw(S,pd.mainMatrix);if(monOk)monumentsDraw(pd.mainMatrix);gl.colorMask(true,true,true,true);gl.clear(gl.COLOR_BUFFER_BIT);
            lifeDraw(S,pd.mainMatrix,'trees');if(K!=='ground')treeLayer.restore('erase');flat=keep();
            const X=live.cityBuildings!.P.xray;
            if(flat&&S.city.xray&&X?.on&&X.trains){   // 열차가 뒤를 지나면 건물이 유리가 되는 모드(스케치): 건물에 가린 나무도 제 깊이로 담아 둔다 — 건물이 서 있으면 깊이에 가려지고 유리가 되면 그 장에 바로 비친다(전에는 다음에 담을 때까지 최대 2초 빈 채였다 · 2026-12-28)
              wipe();landmarksDraw(S,pd.mainMatrix);if(monOk)monumentsDraw(pd.mainMatrix);
              if(K!=='ground'){gl.depthRange(0,0);viaductDraw(pd.mainMatrix,'still');gl.depthRange(0,1)}   // 고가 자리는 맨 앞 깊이를 찍어 나무를 막는다(고가가 나무 위)
              gl.colorMask(true,true,true,true);gl.clear(gl.COLOR_BUFFER_BIT);lifeDraw(S,pd.mainMatrix,'trees');treeLayer.restore('fill');flat=keep()}}}   // 건물 앞 나무가 있는 화소는 위에서 담은 그대로
        wipe();if(flat)statik!.restore();else{treeWait=!kept;statik!.invalidate();cache=null}}
      else if(treeLayer){treeLayer.dispose();treeLayer=null}}
    else if(cache==='reuse'){statik!.restore();flat=!!treeLayer?.has(lastKey!,c.width,c.height)}
    const monStatic=!!cache&&monOk;
    const drawn=cityOn()&&live.cityBuildings?live.cityBuildings.drawDepth(gl,pd.mainMatrix,!!cache):walls.draw(pd.mainMatrix),behind=drawn&&!cityOn()?1-bld3dOpacity(S):0;   // city-build: in a city mode the city's own (opaque) walls
    if(cityOn()&&live.cityBuildings?.xr?.fading)trainFrameSoon(0);   // x-ray 가 흐려지는 동안은 화면 장마다(열차 캔버스만 — 지도 쪽 건물 패스는 x-ray 를 읽지 않아 지도는 그대로)
    if(park&&live.kitReady&&coasterGeo.bld?.towers?.length){   // the rides: one for each tower, in the parks round it (the towers stay buildings) — first, so the track and trains depth-test against them
      if(!rides){   // coaster: only expose a neighbourhood after its buildings and rails have been checked
        rides=new live.RideLayer(coasterGeo.bld.towers as Towers,{deferPlacement:true,landmarks:S.park.landmarkRides});rides.init(gl,maplibregl);if(window.__subwayWebGL)window.__subwayWebGL.rides=rides;   // 캡처 · 점검용: 놀이기구 자리(rides.sites())
        if(ridePlacement)rides.setSites(ridePlacement.sites as RideSites);   // 다시 들어왔을 때: 자리 계산(CPU)은 남겨 두었다
        else ridePlacement=new live.CoasterRidePlacement(rides.candidates.filter(c=>!c.lotte&&c.height_m>=S.park.towerM),{   // 놀이기구 씨앗: towerM 이상 탑(롯데월드타워는 8호선 코스가 감아 오르는 자리라 빼고), 자리는 공원 안(inPark)
          map:map as unknown as PlacementMap,minH:live.cityBuildings!.P.minH,missingH:live.cityBuildings!.P.missingH,
          getTracks:bounds=>live.sampleRideTracks(coasterTrack,bounds,{geometry:e=>geom(e.line,e.lo,e.hi),offset:e=>edgeOffset(e.line,e.lo,e.hi),bodyPx:coasterBodyPx(14),lanePx:cityViaduct.train(14,coasterBodyPx(14)).lanePx,heart:CORK_HEART}),
          onChange:sites=>{rides?.setSites(sites as RideSites);map.triggerRepaint()}});window.__subwayWebGL.ridePlacement=ridePlacement;   // (공원을 나간 뒤 늦게 온 자리는 다음에 들어올 때 받는다)
      }
      const b=map.getBounds(),A=maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()),B=maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast());
      if(coasterTrack.edges)ridePlacement!.update([A.x,B.y,B.x,A.y]);   // coaster: tile loading is asynchronous; pending sites stay hidden
      rides.render(gl,pd.mainMatrix,{now:performance.now(),dark:effectiveTheme()==='dark',night:effectiveTheme()==='dark',pixelRatio:c.width/Math.max(1,m.clientWidth),zoom:map.getZoom(),phone:PHONE,reducedMotion:REDUCED.matches,bounds:[A.x,B.y,B.x,A.y]});
      if(rides.animating())trainFrameSoon(1000/TRAIN_FPS)}
    else if(!park&&rides){rides.dispose(gl);rides=null;if(window.__subwayWebGL)delete window.__subwayWebGL.rides}   // 공원을 나가면 놀이기구 GL 을 치운다(자리 계산 ridePlacement 은 남긴다)
    // 붓 그림 나무(스케치 팩 — 깊이를 쓰지 않는다)가 있는 모드: 나무보다 뒤에 그린 것은 앞에 선 나무까지 덮는다(궁 담장이 담장 앞 가로수 잎을 가로로 잘랐다 · 2026-12-26).
    // 그런 장은 랜드마크 · 문화유산을 나무보다 먼저 그려 나무가 그 깊이에 가려지게 한다 — 앞 나무는 온전히, 뒤 나무는 가려진다. 색표(레트로)가 있으면 문화유산은 원래 자리(색표 뒤)에 그린다
    const early=!cache&&S.city.enabled&&!!cityPack()?.props.toy?.sketch,monEarly=early&&S.city.heritage&&!!live.cityLandmarks&&!(S.map.pixel.enabled&&S.map.pixel.palette!=='none');
    if(early)landmarksDraw(S,pd.mainMatrix);if(monEarly)monumentsDraw(pd.mainMatrix);
    if(S.city.enabled){   // city-life: the living city (trees, lamps, cars, people) once the walls and rides have their depth, before the track and the trains. The people walk in both modes (LIFE-01): the same figures in the same places, only toned by the mode
      lifeDraw(S,pd.mainMatrix,cache?'moving':undefined);   // (정적 캐시 장: 차 · 사람 · 전구만)
      if(cityLife!.animating())trainFrameSoon(1000/(PHONE?LIFE_PHONE_FPS:TRAIN_FPS))}   // 휴대폰: 차 · 사람만 움직이면 15번(발열 — 2026-12-14 사용자 선택). 열차 · 버스 · 내 위치가 움직이면 그쪽이 더 이른 장을 부른다
    if(live.busLayer){live.busLayer.look=S.buses.look;live.busLayer.size=S.buses.size}const brush=S.city.enabled&&!!cityPack()?.props.toy?.sketch;live.busLayer?.render(gl,pd.mainMatrix,behind,brush);   // 조선 모드: 버스 대신 가마   // bus: shared walls/depth, instanced road vehicles and BUS posts in every mode — 건물 뒤는 열차와 같은 투명도로 비친다
    // 붓 그림 나무(스케치 팩 — 깊이를 안 쓴다): 차 · 사람 · 가로등 · 버스가 깊이를 쓴 뒤에 그려 나무 뒤의 차가 잎 위에 뜨지 않게 한다(2026-12-27).
    // 정류장 표시 · 고가 · 선로 · 열차는 나무 다음에 그려 전처럼 나무 위에 보인다 — 고가를 나무보다 먼저 그리면 앞 나무에 노선이 끊겨 보였다
    // 담아 둔 장은 그 자리에 나무 층(treeLayer)을 깔아 차례가 같다: 깊이 시험으로 차 · 건물 뒤 나무는 떨어지고, 고가가 보이는 화소는 담을 때 비워 두었다
    if(brush){if(flat)treeLayer!.restore('over');else cityLife?.paintLater(gl);live.busLayer?.paintStops()}
    viaWait=false;if(K!=='ground'&&(!cache||cityViaduct.aqueduct)){const pending=viaductDraw(pd.mainMatrix,cache?'water':undefined);viaWait=!cache&&pending}   // city-life: 심시티 고가 — (롤코도 이 고가 위를 달린다) the viaduct the trains ride (deck; piers kept off the buildings' footprints through cityLife; roofed platforms), once the cars and buses have their depth, before the trains (정적 캐시 장은 위에서 담아 두었다)
    if(S.city.enabled&&!cache&&!early)landmarksDraw(S,pd.mainMatrix);   // 랜드마크는 도시 쪽: 멀리 축소해 선로가 기본 모습이 되어도(city.zoomOutBasic) 그대로 그린다(정적 캐시 장은 위에서 담아 두었다)
    coasterTrack.render(gl,pd.mainMatrix,behind);   // under the trains
    layer.render(gl,{defaultProjectionData:pd,walls:drawn||!!rides&&park,occlude:behind});
    // the park at night (dark theme): bulbs under the track and fireworks over the river — after everything solid has its depth
    if(park&&effectiveTheme()==='dark'&&coasterTrack.edges){   // (edges: once the track has been set up)
      if(!night){night=new NightLayer();night.init(gl)}
      {const bp=coasterTrack.bulbs();if(night.trackSrc!==bp){night.setTrackBulbs(bp,coasterTrack.bulbRgb);night.trackSrc=bp}}   // 레일이 고가를 떠난 곳 아래 전구(다시 지으면 다시); 승강장 불빛은 고가 승강장의 밤 조명이 맡는다
      const b=map.getBounds(),A=maplibregl.MercatorCoordinate.fromLngLat(b.getSouthWest()),B=maplibregl.MercatorCoordinate.fromLngLat(b.getNorthEast());
      night.render(gl,pd.mainMatrix,{now:performance.now(),zoom:map.getZoom(),phone:PHONE,reducedMotion:REDUCED.matches,bounds:[A.x,B.y,B.x,A.y],pixelRatio:c.width/Math.max(1,m.clientWidth),trackBulbs:coasterTrack.raised()});   // 띠를 안 그리는 줌(상판 줌 아래 · 타지 않을 때)에서는 선로 전구 줄도 쉰다 — 솟은 높이에 전구만 떠 보였다(불꽃 · 놀이기구 불빛은 그대로)
      if(live.kitReady){   // 건물 축제 전구(modes/coaster/festoon.mjs): 지도가 받은 z14 건물 타일만(가까운 18장), 쉬는 틈에 한 타일씩 짓는다
        if(!festoon){festoon=new live.FestoonLayer();festoon.init(gl);if(window.__subwayWebGL)window.__subwayWebGL.festoon=festoon}
        festoon.update(map as unknown as FestoonMap);festoon.pump(map as unknown as FestoonMap,()=>map.triggerRepaint());
        festoon.render(gl,pd.mainMatrix,{now:performance.now(),zoom:map.getZoom(),phone:PHONE,reducedMotion:REDUCED.matches,bounds:[A.x,B.y,B.x,A.y],pixelRatio:c.width/Math.max(1,m.clientWidth)})}
      if(night.animating()||festoon?.animating()&&!REDUCED.matches)trainFrameSoon(1000/TRAIN_FPS)}
    else if(night||festoon){night?.dispose(gl);night=null;festoon?.dispose(gl);festoon=null;if(window.__subwayWebGL)delete window.__subwayWebGL.festoon}   // 낮 · 다른 모드: 밤 층 · 축제 전구 GL 을 치운다
    if(S.city.xray&&live.cityBuildings)live.cityBuildings.drawGlass(gl,pd.mainMatrix);   // city-build: 심시티 x-ray — the buildings hiding a station or a train, as glass over what was drawn behind them
    {const n=live.night;if(n.bloom&&live.NightBloom){if(!bloom){bloom=new live.NightBloom();bloom.init(gl)}const B={...n.N.bloom,...n.N.bloom.overlay,...live.bloomTune};bloom.render(gl,{strength:B.strength,threshold:B.threshold,knee:B.knee,levels:B.levels,tint:B.tint?[1,3,5].map(i=>parseInt(B.tint!.slice(i,i+2),16)/255):[1,1,1]})}else if(bloom){bloom.dispose(gl);bloom=null}}   // 밤 빛 번짐(도시 모드 · 다크): 3D(가로등 · 차 불빛 · 고가 · 롤코 전구 · 불꽃)를 다 그린 뒤, 출구 기둥 · 이름표 전에. 지도 캔버스(건물 창)는 본체의 custom layer 가 따로   // city-build: 심시티 x-ray — the buildings hiding a station or a train, as glass over what was drawn behind them
    if(!journeyMap.subwayOff){const fitM=fitStand()?exitPillars.clearM(map.getZoom()):0;exitPillars.render(gl,pd.mainMatrix,m.clientWidth,m.clientHeight,c.width/Math.max(1,m.clientWidth),cityOn()&&drawn,cityOn()&&cityLife?(id,lon,lat)=>cityViaduct.hasStair(id,lon,lat)?null:fitM?cityLife!.spotAt(lon,lat,fitM,true):cityLife!.exitSpot(lon,lat):null,spotStamp(fitM))}   // above the trains   // city-life: 심시티 too: behind the (opaque) buildings and the viaduct
    if(rider.ride&&park&&layer.c88ride?.n){   // 롤코 1인칭: 내 칸은 맨 마지막에, 깊이를 비우고 눈앞 10 cm 까지 그린다(지도는 기본에 가까운 가까운 면 — RIDE_NEAR_M)
      const ppm=512*2**RIDE_ZOOM*maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()).meterInMercatorCoordinateUnits();
      gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);layer.c88ride.draw(gl,nearMatrix(pd.mainMatrix,COCKPIT_NEAR_M*ppm),layer.ox,layer.oy,{...layer.c88o,part:'body',occlude:0})}
    {const X=S.map.pixel;if(X.enabled&&X.palette!=='none'&&live.PixelPalette){if(!pixels){pixels=new live.PixelPalette();pixels.init(gl)}pixels.render(gl,{palette:X.palette,outline:X.outline,alpha:true,soft:PHONE})}else if(pixels){pixels.dispose(gl);pixels=null}}   // 레트로: 열차 캔버스도 색표 · 윤곽(투명 바탕은 그대로, 나가면 치운다)
    if(S.city.heritage&&live.cityLandmarks){if(!monStatic&&!monEarly)monumentsDraw(pd.mainMatrix)}   // 우리나라 문화유산 모델(레트로 도트 색표 뒤에 그려 색표가 실물 색을 바꾸지 못한다): 모드 · 선로 종류와 상관없이 늘 같은 모델(landmarks.mts renderMonuments) — 정적 캐시 장은 위에서 담아 두었다
    else if(live.cityLandmarks?.mon||live.cityLandmarks?.monp)live.cityLandmarks.releaseMonuments();   // 문화유산 모드를 나가면 모델 · 나무 GL 을 치운다(받던 코드도 무효)
    // 내 위치 캐릭터: 줌 15 부터 점 대신. 앞서 그린 깊이를 비우고 건물 깊이만 다시 써, 건물 뒤인 부분은 반투명으로 비친다(2026-12-22 사용자).
    // 열차 · 고가 · 문화유산 모델에는 가리지 않고(슝 마커처럼 3D 를 다 그린 뒤),
    // 역 이름표 캔버스에는 캐릭터 윤곽만큼 구멍을 낸다(meShape — drawSigns). 방향을 아직 모르면 화면 쪽을 본다
    meShape=null;
    // meHidden: 버스를 타는 동안 탄 차를 내 위치에 그리면 캐릭터는 숨긴다(본체 hideMe)
    // 고른 곳 새싹(아래 markAt)이 떠 있는 동안도 숨긴다 — 새싹 둘이 같이 보였다(2026-12-13 사용자 「우클릭했을 때 내 위치 새싹이는 지워줘 · 종료하면 다시」). 고르기를 어떻게 끝내든 새싹이 지워지면 다시 보인다
    const markAt=live.centerPin?map.getCenter().toArray():live.placeMarker;
    {const me=live.me.at(),zoom=map.getZoom();
      if(me?.beam&&me.yaw!==null&&live.headingUp&&!rider.ride&&!live.meHidden&&!markAt){const q=maplibregl.MercatorCoordinate.fromLngLat(me.lngLat as XY),O=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());   // 폰이 향한 쪽(노란 점일 때도) — 지도 돌리기를 켰을 때만(2026-12-18 사용자 결정 「돌리기 켰을 때만」)
        if(!avatar)avatar=new AvatarRenderer();
        avatar.renderBeam(gl,pd.mainMatrix,{world:[q.x,q.y],origin:[O.x,O.y],yaw:me.yaw,zoom,faint:me.beam.faint,dark:effectiveTheme()==='dark'});
        if(zoom<AVATAR_MINZOOM&&me.animating)trainFrameSoon(1000/TRAIN_FPS)}
      if(me&&zoom>=AVATAR_MINZOOM&&!rider.ride&&!live.meHidden&&!markAt){const q=maplibregl.MercatorCoordinate.fromLngLat(me.lngLat as XY),O=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()),b=map.getBearing()*Math.PI/180;
        if(!avatar)avatar=new AvatarRenderer();
        const pose={look:S.me.look,world:[q.x,q.y],origin:[O.x,O.y],yaw:me.yaw??Math.atan2(Math.cos(b),-Math.sin(b)),scale:avatarScale(zoom),unit:1/(512*2**zoom),dark:effectiveTheme()==='dark'};
        avatar.init(gl);   // 맨 처음 장도 윤곽을 셈할 수 있게
        const shape=avatar.outline(pd.mainMatrix,pose,m.clientWidth,m.clientHeight),body=shape&&shape.length>2?shapeBox(shape):null;
        // 건물 깊이는 캐릭터 둘레(발밑 고리 · 걸음 들썩임까지 몸 폭의 절반 넉넉히)만 — 화면 전체로 한 번 더 쓰면 심시티에서 한 장이 두 배 가까이 걸렸다
        const pad=body?(body.right-body.left)/2:0,W=m.clientWidth,H=m.clientHeight,box=body?[(body.left-pad)/W*2-1,1-(body.bottom+pad)/H*2,(body.right+pad)/W*2-1,1-(body.top-pad)/H*2]:null;
        // 카메라 뒤(윤곽 없음)거나 화면 밖이면 건너뛴다 — 보이지도 않는데 화면 전체 건물 깊이를 한 번 더 쓰지 않게
        const seen=box&&box[0]!<1&&box[1]!<1&&box[2]!>-1&&box[3]!>-1?box:null;let hidden=false;
        gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);
        if(seen){gl.enable(gl.SCISSOR_TEST);gl.scissor(Math.floor((seen[0]!+1)/2*c.width),Math.floor((seen[1]!+1)/2*c.height),Math.ceil((seen[2]!-seen[0]!)/2*c.width)+1,Math.ceil((seen[3]!-seen[1]!)/2*c.height)+1);
          hidden=cityOn()&&live.cityBuildings?live.cityBuildings.drawDepth(gl,pd.mainMatrix,false,seen):walls.draw(pd.mainMatrix,[q.x,q.y,pose.scale*pose.unit]);
          gl.disable(gl.SCISSOR_TEST)}
        avatar.render(gl,pd.mainMatrix,{...pose,behind:hidden?ME_BEHIND:0,walk:REDUCED.matches?0:me.walk,phase:me.phase});
        meShape=shape;
        if(me.animating)trainFrameSoon(1000/TRAIN_FPS)}}
    // 장소 검색에서 고른 곳의 슝 마커: 어떤 3D 보다 위에(건물 · 열차에 가리지 않게). 지도가 다시 그릴 때만 그리고 다음 프레임을 부탁하지 않는다
    // 「지도에서 고르기」 중이면 지도 가운데에(움직이면 이 그리기가 다시 불려 따라간다 — 본체 centerPin · 앱 다리 centerPin)
    let markShape:[number, number][] | null=null;
    if(markAt&&!rider.ride){const q=maplibregl.MercatorCoordinate.fromLngLat(markAt as XY),O=maplibregl.MercatorCoordinate.fromLngLat(map.getCenter());
      if(!avatar)avatar=new AvatarRenderer();
      avatar.renderMarker(gl,pd.mainMatrix,{world:[q.x,q.y],origin:[O.x,O.y],zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch(),dark:effectiveTheme()==='dark'});
      if(live.roofLabels)markShape=avatar.markerOutline(pd.mainMatrix,{world:[q.x,q.y],zoom:map.getZoom(),bearing:map.getBearing()},m.clientWidth,m.clientHeight)}
    live.roofLabels?.draw(pd.mainMatrix,()=>[...drawnSigns.map(sign=>signBounds(sctx,sign)),...[meShape,markShape].flatMap(shape=>shape&&shape.length>2?[shapeBox(shape)]:[])],gl);   // 심시티 지붕 이름표: 이 캔버스에 그린 것 밑에 깐다(열차 · 노선이 위 · 도트 화면은 지도 캔버스와 이 캔버스 사이의 제 캔버스) — 지난 프레임 팻말 자리 · 내 위치 캐릭터 · 고른 곳 마커 자리는 비운다
    smooth?.show();
    drawSigns(pd.mainMatrix);   // 역 이름표: 3D 를 다 그린 뒤 그 위 캔버스에
  };
  map.on('render',()=>{live.frameStats.mapRenders++;mapFrame=true;try{live.drawTrains()}finally{mapFrame=false}});   // the camera moved or the map redrew: trains follow in the same frame
  // walls: again when new building tiles arrive or the view settles somewhere new
  let wallTimer=0;const wallsSoon=()=>{clearTimeout(wallTimer);wallTimer=setTimeout(()=>{if(map.isMoving())return;walls.rebuild();requestAnimationFrame(live.drawTrains)},250)};   // not while moving (tiles arriving mid-pan ran it, 50–350 ms a stall): moveend runs it   // city-life: the walkers' streets went with the walkers (city_life.mjs)
  live.wallsNow=()=>{walls.rebuild();requestAnimationFrame(live.drawTrains)};map.on('moveend',wallsSoon);map.on('sourcedata',e=>{if(e.sourceId==='bld'&&e.isSourceLoaded)wallsSoon()});   // 건물 벽은 지도 건물 source(map/buildings.mts)에서
  // 누른 자리의 역 이름표(마지막에 그린 것 · 위에 그린 것부터) → 역 id. 이름표는 캔버스 그림이라 지도 층 눌림에 안 잡힌다 — 본체 click 이 열차보다 먼저 묻는다(2026-11-28 사용성 조사 #2)
  const stationSignAt=(point:{ x:number; y:number }):string | null=>{
    if(!signShown)return null;
    for(let i=drawnSigns.length-1;i>=0;i--){const sign=drawnSigns[i]!,box=signBounds(sctx,sign);if(point.x>=box.left&&point.x<=box.right&&point.y>=box.top&&point.y<=box.bottom)return sign.id}
    return null;
  };
  // 출구 · 정류장 기둥 자리(국토부 건물 — 촘촘해 기둥이 건물 속에 서기 쉽다, 2026-12-13 사용자 「심시티는 추천으로」): 그 줌의 기둥 반지름만큼 벽에서 띄운 곳(CityLife.spotAt).
  // 버스 층이 정류장 기둥과 그 둘레 출구 비우기 칸에 쓴다. 그 밖(다른 모드 · 셀이 아직 · 고가 계단 출구)은 null = 제자리
  const fitStand=()=>cityOn()&&live.settings.map.buildings==='kr';
  let exitIds:{ of:object; by:Map<string, string> } | null=null;   // 출구 좌표 → 역 id(고가 계단이 내려오는 출구인지 hasStair 가 id 로 묻는다)
  const exitId=(lon:number,lat:number)=>{const E=exitPillars.d.getExits();if(exitIds?.of!==E){const by=new Map<string, string>();for(const [id,list] of Object.entries(E))for(const [x,y] of list as unknown as XY[])by.set(x+','+y,id);exitIds={of:E,by}}return exitIds.by.get(lon+','+lat)};
  // 출구 자리 답(hasStair · spotAt · exitSpot)이 그대로인 동안 같은 객체: 셋 다 도시 생활의 칸(spotGen) · 고가 계단(stairGen) · 기둥 폭(fitM)이 바뀔 때만 달라진다.
  // 답을 출구 줄에 붙여 두면(ExitPillars.render) 매 장 출구마다 소수 열쇠 Map 을 다섯 번 찾지 않는다
  let stampOf:{ life:CityLife | null; spots:number; stairs:number; fitM:number } | null=null;
  const spotStamp=(fitM:number)=>{const spots=cityLife?.spotGen??-1,stairs=cityViaduct.stairGen;
    if(!stampOf||stampOf.life!==cityLife||stampOf.spots!==spots||stampOf.stairs!==stairs||stampOf.fitM!==fitM)stampOf={life:cityLife,spots,stairs,fitM};return stampOf};
  // avoid: 더 피할 자리 — 버스 층이 정류장 기둥에 차도를 넘긴다(CityLife.spotAt)
  const standAt=(kind:'exit'|'stop',lngLat:readonly number[],zoom:number,avoid:SpotAvoid | null=null):XY | null=>{
    if(!cityLife||!fitStand())return null;const lon=lngLat[0]!,lat=lngLat[1]!;
    if(kind==='exit'){const id=exitId(lon,lat);if(id!=null&&cityViaduct.hasStair(id,lon,lat))return null}
    const q=cityLife.spotAt(lon,lat,kind==='exit'?exitPillars.clearM(zoom):busStopClearM(zoom),true,avoid);return q?[q.x,q.y]:null};   // 정류장도 고가 상판 · 승강장 밑을 피한다(혼자 선 정류장은 비켜 세우기를 안 거친다 — 리뷰 2026-12-13)
  const standKey=()=>fitStand()?cityLife?.spotGen??-1:-2;
  // 비켜 세운 정류장 자리(mercator)가 건물 바닥 · 벽 wallM 안이 아닌가를 묻는 함수 — 심시티 · 국토부 건물일 때만, 그 밖(다른 모드)은 null(버스 층이 옛 비키기 차례 그대로). 셀이 아직이면 참(거르지 않음)
  const freeAt=(world:Readonly<XY>,wallM:number)=>cityLife?.freeAt(world[0],world[1],wallM)!==false;
  const standFree=()=>cityLife&&fitStand()?freeAt:null;
  return {stationSignAt,standAt,standKey,standFree,trainCanvas:c};   // trainCanvas: 지붕 이름표 캔버스를 이 바로 앞에 끼운다(열차 · 고가 노선이 이름표를 덮게)
}
// 그린 이름표 + 그 역 id(dodgeSign 은 펼쳐 복사하니 id 가 따라간다)
type LabeledSign = StationSign & { id:string };
