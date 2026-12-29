// 여정 지도 표시: 길찾기 결과 · 버스 노선 번호를 지도에 그린다(걷기 점선 · 탄 구간은 노선 경로 · 타고 내리는 점 · 출발/도착), 둘레를 흐리게(veil), 맞춰 보기.
// 여정 상태(displayedRoute · routeBounds · busRouteFocus · routeFocus · subwayOff)의 주인 — 바깥은 같은 이름의 getter · setter. 길찾기 입력 화면(lib/journey-ui)은 본체가 그대로 부른다.
// 다른 화면 파일을 import 하지 않는다: 바뀌는 값(버스 층 · 지금 모드 설정 settings · 역 흐림 stationAlpha)은 live.<이름> 으로 그때그때 읽고 쓴다.
import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import type { DataDrivenPropertyValueSpecification, GeoJSONSource, LngLatBounds, Map as MapLibre, PaddingOptions } from 'maplibre-gl';
import type { Settings } from '../modes/merge.mts';
import { LIVE_ZOOM } from '../trains/live_feed.mts';   // 평소 지도가 열차를 보이는 줌(13 · 12.5 아래서 사라짐)

type Position = [number, number];
// 투명도(수 또는 고가가 돌려주는 MapLibre 식 — paint 에 그대로)
type Opacity = DataDrivenPropertyValueSpecification<number>;
// 길찾기 결과 한 구간(서버 /route 응답 legs — 이 파일이 읽는 칸만)
// 종류는 셋(server/services/journey_graph.py legs): 걷기 · 지하철 · 버스. path 는 그리는 선(걷기 · 버스는 서버가, 지하철은 여기서 노선 경로로)
export interface WalkLeg { type:'walk'; path?:Position[] }
export interface RideLeg { type:'ride'; line:string; stations:number[]; trainNo?:string | null; path?:Position[] }
export interface BusLeg { type:'bus'; path:Position[] }
export type JourneyLeg = WalkLeg | RideLeg | BusLeg;
export interface JourneyPlan { legs:JourneyLeg[] }
interface DisplayedRoute { plan:JourneyPlan; busSelection:boolean }
// 탈 구간 + 이웃한 두 역 짝
type Ride = RideLeg & { pairs:Map<string, Set<string>> };
// 열차 계획(trains/plan)에서 이 파일이 읽는 칸
interface TrainPlanLike { id:string; t:{ line:string }; seq:{ id:number|string }[]; cum:number[] }
type StationLike = import('../trains/types.mts').MapStation;
// 버스 층에서 이 파일이 부르는 것
interface BusLayerLike { setJourney(legs:JourneyLeg[]):void; raiseRoute():void; clearSelection(options?:{ journey?:boolean }):void }
// 늦게 생기는 값 · 바뀌는 값(본체가 getter 로 넘긴다)
interface JourneyLive { busLayer?:BusLayerLike|null; eventLayer?:{ setFade(alpha:number):void }|null; funLayer?:{ setFade(alpha:number):void }|null; crowdLayer?:{ setFade(alpha:number):void }|null; settings:Settings & { track:{ kind:string } }; stationAlpha:number }
export interface JourneyMapDeps {
  map:MapLibre; maplibregl:typeof import('../vendor/maplibre-gl.mjs'); colors:Record<string,string>; byId:Map<number, StationLike>;
  cityCoords:(line:string, a:number, b:number)=>Position[]; stopPos:(line:string, station:StationLike)=>Position;
  stationTrack:(line:string, station:StationLike, reach:number)=>Position[];   // 그 역을 지나는 선로 한 줄(앞 · 뒤로 reach m) — 역 안 걷기가 따라간다
  cityViaduct:{ routeOpacity(focus:boolean):unknown; railOpacity():unknown; deckFade():unknown }; sheetPad:()=>number;   // (둘 다 MapLibre 식 — 그대로 paint 에 넣는다)
  journeyCasingPaint:()=>object; journeyRidePaint:()=>object; journeyStopPaint:()=>object; live:JourneyLive;
  unlockLocation?:()=>void;   // 경로 전체를 보일 때 내 위치 따라가기를 푼다(점은 그대로 · 본체 — 안 주면 아무것도 안 함)
  rowEnd?:()=>number;   // 지도 위 끝에서 첫 줄(카테고리 · 메뉴) 아래 끝까지 px — 폰의 상태 줄 높이마다 다르다(본체가 잰다)
}

// 역 안 걷기(승강장 점 ↔ 출구): 역 안 통로 자료가 없어 그 역의 선로를 따라 출구에서 가장 가까운 선로 위 점까지 간 뒤 출구로 꺾는다.
// 선로가 없거나 길이 이상하면(돌아가는 길이 직선의 두 배 넘음 · 출구가 선로보다 승강장에 더 가까움) 직선.
const INSIDE_REACH_M=350;
// 경로 보기 때 지도 위 표시(역 승강장 · 이름표 · 문화행사)가 물러나는 투명도
const ROUTE_FADE=.35;
// 경로 맞추기가 위 · 아래 여백 사이에 남길 높이(px)
const FIT_ROOM=120;
export function insideWalk(track:readonly Position[], platform:Position, exit:Position):Position[]{
  const straight:Position[]=[platform,exit];
  if(track.length<2)return straight;
  const kx=Math.cos(platform[1]*Math.PI/180),M=111320;
  const metres=(a:Position,b:Position)=>Math.hypot((b[0]-a[0])*kx,b[1]-a[1])*M;
  // 점 하나에서 가장 가까운 선로 조각 · 그 조각 위 점 · 거리(m)
  const nearest=(p:Position)=>{
    let best={index:0,point:track[0]!,distance:Infinity};
    for(let i=0;i+1<track.length;i++){
      const a=track[i]!,b=track[i+1]!,dx=(b[0]-a[0])*kx,dy=b[1]-a[1],len2=dx*dx+dy*dy;
      const t=len2?Math.max(0,Math.min(1,(((p[0]-a[0])*kx)*dx+(p[1]-a[1])*dy)/len2)):0;
      const point:Position=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],distance=metres(p,point);
      if(distance<best.distance)best={index:i,point,distance};
    }
    return best;
  };
  const from=nearest(platform),to=nearest(exit);
  const middle:Position[]=[];
  if(to.index>=from.index)for(let i=from.index+1;i<=to.index;i++)middle.push(track[i]!);
  else for(let i=from.index;i>to.index;i--)middle.push(track[i]!);
  const way:Position[]=[platform,from.point,...middle,to.point,exit];
  let along=0;for(let i=1;i<way.length;i++)along+=metres(way[i-1]!,way[i]!);
  const direct=metres(platform,exit);
  if(direct<25||to.distance>=direct*.8||along>direct*2+60)return straight;
  return way.filter((point,i)=>i===0||metres(way[i-1]!,point)>.5);   // 겹친 점 정리
}
export function createJourneyMap({map,maplibregl,colors,byId,cityCoords,stopPos,stationTrack,cityViaduct,sheetPad,journeyCasingPaint,journeyRidePaint,journeyStopPaint,live,unlockLocation,rowEnd}:JourneyMapDeps){
  // 길찾기 route on the map: walking dashed, rides along the line's track, in the line's colour
  function rideCoords(line:string,ids:number[]):Position[]{
    const out:Position[]=[];
    for(let i=1;i<ids.length;i++){const a=ids[i-1]!,b=ids[i]!;let c=cityCoords(line,Math.min(a,b),Math.max(a,b));if(a>b)c=c.slice().reverse();out.push(...(out.length?c.slice(1):c))}   // 여정도 선택한 노선 경로를 따라가요.
    return out;
  }
  function showRoute(plan:JourneyPlan,busSelection=false,refit=true):void{   // bus: a stop's number uses the same fit, focus and journey styles
    displayedRoute={plan,busSelection};
    busRouteFocus=busSelection;if(!busSelection){setSubwayOff(false);live.busLayer?.setJourney(plan.legs)}   // bus: 길찾기 경로는 지하철을 다시 보인다   // bus: keep the stop sheet's selection intact
    const feats:Feature[]=[],pts:Feature[]=[];
    plan.legs.forEach((l,i)=>{
      if(l.type==='walk')feats.push({type:'Feature',properties:{kind:'walk',leg:i},geometry:{type:'LineString',coordinates:l.path!}});   // 걷기는 서버가 길을 준다
      else if(l.type==='bus'){}   // bus: road-matched line and boarding markers share busLayer's journey styles
      else{const c=rideCoords(l.line,l.stations);feats.push({type:'Feature',properties:{kind:'ride',color:colors[l.line]||'#888'},geometry:{type:'LineString',coordinates:c}});
        // boarding and alighting where the ride is drawn from (the platform on the track), not the
        // station's centre point, which sat 50–270 m off both the ride and the exit the walk reached
        const s0=byId.get(l.stations[0]!),s1=byId.get(l.stations[l.stations.length-1]!);
        for(const s of [s0,s1])if(s)pts.push({type:'Feature',properties:{kind:'stop',color:colors[l.line]||'#888'},geometry:{type:'Point',coordinates:stopPos(l.line,s)}});
        // the walk ends at an exit: join it to the platform, fainter (inside the station)
        const prev=plan.legs[i-1],next=plan.legs[i+1];
        if(prev&&prev.type==='walk'&&prev.path&&s0)feats.push({type:'Feature',properties:{kind:'inside'},geometry:{type:'LineString',coordinates:insideWalk(stationTrack(l.line,s0,INSIDE_REACH_M),stopPos(l.line,s0),prev.path[prev.path.length-1]!).reverse()}});   // 출구 → 승강장(선로 따라)
        // 같은 역 환승(ride → ride, 걷기 없음): 노선마다 승강장 점이 달라 두 점을 선로 따라 잇는다
        const nextStart=next&&next.type==='ride'?byId.get(next.stations[0]!):null;
        if(next&&next.type==='ride'&&nextStart&&s1&&nextStart.id===s1.id)feats.push({type:'Feature',properties:{kind:'inside'},geometry:{type:'LineString',coordinates:insideWalk(stationTrack(l.line,s1,INSIDE_REACH_M),stopPos(l.line,s1),stopPos(next.line,nextStart))}});
        if(next&&next.type==='walk'&&next.path&&s1)feats.push({type:'Feature',properties:{kind:'inside'},geometry:{type:'LineString',coordinates:insideWalk(stationTrack(l.line,s1,INSIDE_REACH_M),stopPos(l.line,s1),next.path[0]!)}})}

    });
    const first=plan.legs[0]!,last=plan.legs[plan.legs.length-1]!;   // 여정은 늘 구간이 있다
    if(first.path&&!busSelection)pts.push({type:'Feature',properties:{kind:'start'},geometry:{type:'Point',coordinates:first.path[0]!}});   // bus: a route number has stops, not journey origin/destination pins
    if(last.path&&!busSelection)pts.push({type:'Feature',properties:{kind:'end'},geometry:{type:'Point',coordinates:last.path[last.path.length-1]!}});   // bus
    const data:FeatureCollection={type:'FeatureCollection',features:feats},dots:FeatureCollection={type:'FeatureCollection',features:pts};
    routeData=data;
    if(!map.getSource('journey')){
      // veil: everything under the route (base map, other lines, station names) fades back
      map.addSource('journey-veil',{type:'geojson',data:{type:'Feature',geometry:{type:'Polygon',coordinates:[[[-180,-85],[180,-85],[180,85],[-180,85],[-180,-85]]]}} as Feature});
      // under the base map's labels: the ground fades back, street and place names stay readable
      // (over everything at .68 the map around a route was too dim to read); the other lines fade
      // by their own opacity in focusRoute
      map.addLayer({id:'journey-veil',type:'fill',source:'journey-veil',paint:{'fill-color':veilColor(),'fill-opacity':.45,'fill-opacity-transition':{duration:300}}},map.getLayer('bm-label-water')?'bm-label-water':undefined);
      map.addSource('journey',{type:'geojson',data});
      // 점은 따로 둔다: 타고 가기로 걷는 동안 선만 1초마다 바뀐다(markWalked) — 같이 두면 스케치의 점 그림(symbol)이 그때마다 다시 배치돼 지도를 스무 장쯤 더 그린다
      map.addSource('journey-dots',{type:'geojson',data:dots});
      map.addLayer({id:'journey-casing',type:'line',source:'journey',filter:['==',['get','kind'],'ride'],layout:{'line-cap':'round','line-join':'round'},paint:journeyCasingPaint()});   // bus: shared casing
      map.addLayer({id:'journey-ride',type:'line',source:'journey',filter:['==',['get','kind'],'ride'],layout:{'line-cap':'round','line-join':'round'},paint:journeyRidePaint()});   // bus: shared stroke
      map.addLayer({id:'journey-walk',type:'line',source:'journey',filter:['==',['get','kind'],'walk'],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':walkColor(),'line-width':['interpolate',['linear'],['zoom'],10,3,16,6],'line-dasharray':[0.1,1.8]}});
      map.addLayer({id:'journey-walked',type:'line',source:'journey',filter:['==',['get','kind'],'walked'],layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':walkColor(),'line-opacity':.25,'line-width':['interpolate',['linear'],['zoom'],10,3,16,6],'line-dasharray':[0.1,1.8]}});   // 타고 가기: 지나온 걷기 길은 흐리게(markWalked)
      map.addLayer({id:'journey-inside',type:'line',source:'journey',filter:['==',['get','kind'],'inside'],layout:{'line-cap':'round'},paint:{'line-color':walkColor(),'line-opacity':.45,'line-width':['interpolate',['linear'],['zoom'],10,2,16,4],'line-dasharray':[0.1,2.2]}});
      map.addLayer({id:'journey-stop',type:'circle',source:'journey-dots',filter:['==',['get','kind'],'stop'],paint:journeyStopPaint()});   // bus: shared stop marker
      map.addLayer({id:'journey-ends',type:'circle',source:'journey-dots',filter:['in',['get','kind'],['literal',['start','end']]],paint:{'circle-radius':8,'circle-color':endFill(),'circle-stroke-color':endRim(),'circle-stroke-width':3}});
    }else{map.getSource<GeoJSONSource>('journey')!.setData(data);map.getSource<GeoJSONSource>('journey-dots')!.setData(dots)}
    live.busLayer?.raiseRoute();focusRoute(true);   // bus: keep selected lanes above the lazily created veil
    const all=[...feats,...pts].flatMap(f=>f.geometry.type==='Point'?[f.geometry.coordinates as Position]:(f.geometry as LineString).coordinates as Position[]);   // 점 · 선만 넣었다
    all.push(...plan.legs.filter(l=>l.type==='bus').flatMap(l=>l.path));   // bus: retain journey fitting without a duplicate line
    routeBounds=all.length?all.reduce((bb,c)=>bb.extend(c),new maplibregl.LngLatBounds(all[0],all[0])):null;
    if(refit)fitRoute(sheetPad()+30);
  }
  // 타고 가기(ui/ride_along): 지나온 걷기 길을 흐리게. leg 앞의 걷기는 다 지나왔고, cut 이 있으면 leg 의 걷기를 그 자리에서 나눈다 · leg<0 이면 처음대로
  let routeData:FeatureCollection|null=null;
  function markWalked(leg:number,cut:{done:Position[];rest:Position[]}|null):void{
    const source=map.getSource<GeoJSONSource>('journey');
    if(!routeData||!source)return;
    const features=routeData.features.flatMap((feature):Feature[]=>{
      const at=feature.properties?.kind==='walk'?Number(feature.properties.leg):NaN;
      if(leg<0||Number.isNaN(at)||at>leg)return [feature];
      if(at<leg||!cut)return [{...feature,properties:{...feature.properties,kind:'walked'}}];
      return [{type:'Feature',properties:{kind:'walked',leg:at},geometry:{type:'LineString',coordinates:cut.done}},{type:'Feature',properties:{kind:'walk',leg:at},geometry:{type:'LineString',coordinates:cut.rest}}];
    });
    source.setData({type:'FeatureCollection',features});
  }
  let displayedRoute:DisplayedRoute|null=null;   // 모드 전환 때 표시 중인 여정만 다시 그려요.
  let routeBounds:LngLatBounds|null=null,busRouteFocus=false;   // bus: route-number focus is released with its detail sheet
  // MapLibre 는 fitBounds 의 padding 에 지도에 남은 padding(따라가기 카메라가 jumpTo 로 둔 시트 높이)을 더한다 — 그대로 주면 시트 높이가
  // 두 번 빠져 높은 시트에서 '들어갈 자리 없음'으로 아무것도 안 했다(2026-10-12 덕배: 곧 올 버스 따라가기 뒤 노선 전체로 안 돌아옴). 남은 만큼 빼서 준다
  // 남은 여백이 더 크면 음수로 준다(라이브러리는 더해서만 쓴다 — 줌 · 가운데 둘 다 맞다). 0 에서 멈추면 역을 고를 때 비운 62%(journey-ui STATION_SHEET)가 그대로 남아 경로가 작게 잡혔다(2026-12-29)
  // right: 오른쪽 여백(데스크톱 서랍 옆 승차권 경로 고르기 — 서랍 너비만큼, 기본 40)
  // 내 위치 따라가기(GeolocateControl ACTIVE_LOCK)는 손으로 움직일 때만 풀리고 fitBounds 는 줌이 바뀌어(isZooming) 안 풀린다 — 그대로 두면 다음 위치에
  //  카메라가 내 위치로 돌아갔다(2026-12-02 사용자 「경로 선택하면 전체 경로 보여줬다가 바로 내 위치로」 · 가짜 GPS 는 1초마다라 곧바로). 경로를 보일 땐 먼저 푼다
  function fitRoute(bottom:number,right=40):void{if(!routeBounds)return;unlockLocation?.();const p:Partial<PaddingOptions>=map.getPadding?.()||{},less=(v:number,k:keyof PaddingOptions)=>v-(p[k]||0);
    // 위 여백: 경로 끝이 첫 줄에 가리지 않게 그 아래 끝 + 32(상태 줄이 없으면 58 + 32 = 90). 높은 시트로 자리가 모자라면 들어갈 자리가 없어 아무것도 안 하지 않게 90 까지 줄인다
    const top=rowEnd?Math.max(90,Math.min(rowEnd()+32,map.getContainer().clientHeight-bottom-FIT_ROOM)):90;
    map.fitBounds(routeBounds,{padding:{top:less(top,'top'),bottom:less(bottom,'bottom'),left:less(40,'left'),right:less(right,'right')},maxZoom:16,pitch:0,duration:800})}
  // 지도의 여정 선 · 점을 비운다
  function emptyRoute(){for(const id of ['journey','journey-dots'])map.getSource<GeoJSONSource>(id)?.setData({type:'FeatureCollection',features:[]})}
  function clearRoute(){displayedRoute=null;routeData=null;live.busLayer?.clearSelection({journey:true});routeBounds=null;emptyRoute();focusRoute(false)}   // bus: clear journey selection with its route
  const veilColor=()=>document.documentElement.dataset.theme==='dark'?'#0b0c0e':'#fbfaf4';
  const walkColor=()=>document.documentElement.dataset.theme==='dark'?'#f1efe6':'#141414';
  // 경로 양끝 점: 출발은 노란 속 · 도착은 노란 테두리(다크는 덜 쨍한 노랑)
  const endYellow=()=>document.documentElement.dataset.theme==='dark'?'#e3c54f':'#ffd400';
  const endFill=():DataDrivenPropertyValueSpecification<string>=>['match',['get','kind'],'start',endYellow(),'#141414'];
  const endRim=():DataDrivenPropertyValueSpecification<string>=>['match',['get','kind'],'start','#141414',endYellow()];
  // The lines on the ground: faded under a found route; on the 롤러코스터 a faint shadow of its track (the track itself
  // is not drawn zoomed out below 12.5: there they come back in full)
  let routeFocus=false;
  // bus: 버스 노선을 고르면(정류장 팝업의 번호 · 지도 위 버스) 지하철 — 노선 · 승강장 · 이름표 · 열차 · 출구 — 을 감추고, 놓으면 다시(2026-10-08 덕배)
  let subwayOff=false;
  function setSubwayOff(on:boolean):void{
    if(subwayOff===on)return;subwayOff=on;
    for(const id of ['routes','stations-casing','stations','station-names','station-labels','exit-refs'])if(map.getLayer(id))map.setLayoutProperty(id,'visibility',on?'none':'visible');   // 감춘 역은 눌리지도 않게
    live.stationAlpha=on?0:routeFocus?ROUTE_FADE:1;map.triggerRepaint();
  }
  const setRouteOpacity=()=>{if(map.getLayer('routes'))map.setPaintProperty('routes','line-opacity',live.settings.track.kind!=='ground'?cityViaduct.routeOpacity(routeFocus) as Opacity:routeFocus?.25:.9);   // 롤코도 고가 위: 상판이 나오면 땅 위 노선은 사라져요
    if(map.getLayer('bm-rail'))map.setPaintProperty('bm-rail','line-opacity',live.settings.track.kind!=='ground'?cityViaduct.railOpacity() as Opacity:1);   // 롤코: 노선 줄을 끈 줌부터 바탕 철도 점선도 끈다(솟은 선로 옆에 따로 남는다)
    // 길찾기 탄 구간도 같다: 상판이 나오면 땅 위 선 · 타고 내리는 점은 사라지고 고가가 노선색으로 밝아진다(viaduct journeyFocus, 2026-10-11 행님)
    if(map.getLayer('journey-ride')){const o=live.settings.track.kind!=='ground'?cityViaduct.deckFade() as Opacity:1;for(const id of ['journey-casing','journey-ride'])map.setPaintProperty(id,'line-opacity',o);for(const k of ['circle-opacity','circle-stroke-opacity'] as const)map.setPaintProperty('journey-stop',k,o)}};
  // 길찾기 중에는 내가 가는 방향의 열차만(2026-10-11): 탈 노선에서, 지금 자리(dist — 그리는 거리)부터의 앞길(seq, 최대 8정거장)에
  // 탈 구간의 두 역을 그 순서로 지나는 열차 — 탈 역으로 오는 것과 탄 구간 안의 것. 반대 방향 · 내릴 역을 지난 것 · 다른 노선은 숨긴다.
  // (seq[0] 은 이미 떠난 역이고 '출발' 기록은 그 역을 지난 뒤라 지금 자리부터 센다.) 버스만 타는 경로면 열차는 없다.
  // 길찾기가 알려 준 실시간 열차(trainNo)는 늘 보인다. 버스 노선 번호를 고른 동안(busSelection)은 따로(subwayOff)
  let ridesOf:DisplayedRoute|null=null,ridesList:Ride[]|null=null;   // 매 프레임 열차마다 묻는다: 여정이 바뀔 때만 다시 고른다
  const rides=()=>{if(ridesOf!==displayedRoute){ridesOf=displayedRoute;ridesList=displayedRoute&&!displayedRoute.busSelection?displayedRoute.plan.legs.filter((l):l is RideLeg=>l.type==='ride').map(l=>({...l,pairs:ridePairs(l.stations||[])})):null}return ridesList};
  // 탈 구간의 이웃한 두 역 짝: 뒤 역 → 앞 역들(같은 역을 두 번 지나는 6호선 응암 고리도 짝마다 따로)
  const ridePairs=(ids:readonly (number|string)[])=>{const m=new Map<string,Set<string>>();for(let k=1;k<ids.length;k++){const b=String(ids[k]);if(!m.has(b))m.set(b,new Set());m.get(b)!.add(String(ids[k-1]))}return m};
  const passes=(seq:TrainPlanLike['seq'],pairs:Map<string,Set<string>>)=>{const seen=new Set();for(const s of seq){const id=String(s.id),from=pairs.get(id);if(from)for(const a of from)if(seen.has(a))return true;seen.add(id)}return false};   // 탈 구간의 이웃한 두 역을 그 순서로
  const ahead=(p:TrainPlanLike,dist:number)=>{let i=0;while(i<p.seq.length-1&&p.cum[i+1]!<dist)i++;return p.seq.slice(i)};   // 지금 달리는 칸의 앞 역부터
  const isJourneyTrain=(p:TrainPlanLike,l:Ride)=>!!l.trainNo&&p.id===`${l.line}:${l.trainNo}`;
  // 경로를 보는 동안에도 열차는 평소 지도처럼 줌 13 이상에서만(2026-12-01 — 경로 전체 줌 11~12 에서 겹쳐 보였다). 13 에 나타나고 12.5 아래서 사라진다(live_feed 와 같은 히스테리시스).
  //  받기(live_feed)는 줌과 상관없이 탈 노선을 계속 받는다 — 타고 가기(ride_along)가 열차를 따라가야 해서. 타고 가는 열차는 본체가 따로 늘 보인다(rideAlong.rideTrain)
  let zoomOn=false;
  const zoomShows=()=>{const z=map.getZoom();zoomOn=z>=LIVE_ZOOM||(zoomOn&&z>=LIVE_ZOOM-.5);return zoomOn};
  function trainShown(p:TrainPlanLike,dist:number):boolean{const R=rides();return !R||(zoomShows()&&R.some(l=>l.line===p.t.line&&(isJourneyTrain(p,l)||passes(ahead(p,dist),l.pairs))))}
  function journeyRides(){return rides()}   // 고가(viaduct journeyFocus): 같은 여정이면 같은 배열 — 없으면 null, 버스만 타면 []
  function rideLines(){const L=[...new Set((rides()||[]).map(l=>l.line))];return L.length?L:null}   // 실시간은 줌과 상관없이 이 노선만 받는다(live_feed — 그리기는 trainShown 이 줌 13 이상만)
  // route focus: veil on, my location kept above the veil (열차 · 버스는 흐리게 하지 않고 이 여정의 것만 남긴다 — trainShown · BusLayer.journeyEnds)
  function focusRoute(on:boolean):void{
    if(map.getLayer('journey-veil')){map.setLayoutProperty('journey-veil','visibility',on?'visible':'none');map.setPaintProperty('journey-veil','fill-color',veilColor());map.setPaintProperty('journey-ends','circle-color',endFill());map.setPaintProperty('journey-ends','circle-stroke-color',endRim());map.setPaintProperty('journey-walk','line-color',walkColor());if(map.getLayer('journey-walked'))map.setPaintProperty('journey-walked','line-color',walkColor());if(map.getLayer('journey-inside'))map.setPaintProperty('journey-inside','line-color',walkColor())}
    routeFocus=on;setRouteOpacity();
    live.stationAlpha=subwayOff?0:on?ROUTE_FADE:1;map.triggerRepaint();
    live.funLayer?.setFade(on?ROUTE_FADE:1);
    live.eventLayer?.setFade(on?ROUTE_FADE:1);   // 문화행사 점 · 핀 · 이름표도 역과 같은 만큼(버스 노선을 골라도 감추지 않고 흐리게만)
    live.crowdLayer?.setFade(on?ROUTE_FADE:1);   // 혼잡 이름표도 같은 만큼(칠하기 · 테두리는 가림막 아래라 같이 물러난다)
    for(const id of ['bm-label-shop-kr','bm-label-shop','bm-label-poi','bm-label-bld'])if(map.getLayer(id)){map.setPaintProperty(id,'text-opacity',on?ROUTE_FADE:1);map.setPaintProperty(id,'icon-opacity',on?ROUTE_FADE:1)}   // 가게 · 큰 곳 · 건물 이름표(map/buildings.mts BUILDING_NAME_LAYER)는 3D 건물 위(가림막 위)라 가림막에 안 흐려진다 — 길찾기 동안만 같은 만큼 흐리게
    if(on)for(const id of ['me-ring','me-dot'])if(map.getLayer(id))map.moveLayer(id);
  }
  return {rideCoords,showRoute,fitRoute,clearRoute,emptyRoute,markWalked,setSubwayOff,setRouteOpacity,focusRoute,trainShown,rideLines,journeyRides,get displayedRoute(){return displayedRoute},set displayedRoute(v:DisplayedRoute|null){displayedRoute=v},get routeBounds(){return routeBounds},set routeBounds(v:LngLatBounds|null){routeBounds=v},get busRouteFocus(){return busRouteFocus},set busRouteFocus(v:boolean){busRouteFocus=v},get routeFocus(){return routeFocus},set routeFocus(v:boolean){routeFocus=v},get subwayOff(){return subwayOff},set subwayOff(v:boolean){subwayOff=v}};
}
