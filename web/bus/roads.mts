// Bus display geometry uses the same OFM centre lines, road profiles and connected
// graph as CityLife. Feed distances remain untouched: they index this display path.
import SEOUL from '../modes/basic/city.mts';
import {RoadGraph} from '../city/traffic.mts';
import {busMercator} from './mesh.mts';
import {busPointAt} from './motion.mts';
import {roadAreaIndex,measureLines} from '../city/road_width.mts';
import type {Edge, GraphNode} from '../city/traffic.mts';
import type {BusPath, BusPoint, LngLatPt} from './motion.mts';

type XY = [number, number];
// 도시 팩의 도로 칸(이 파일이 읽는 것)
interface RoadPack { roads:{ aliases?:Record<string, string>; classes:Record<string, { widthM:number; sidewalkM:number }> } }
// OFM 도로 타일 지물의 속성 · 지물
export interface RoadProps { class?:string; brunnel?:string; oneway?:number; ramp?:number }
export interface RoadFeature { tile?:{ z:number; x:number; y:number } | null; properties?:RoadProps | null; geometry?:{ type:string; coordinates?:unknown } | null }
// 실폭도로 면(source 'roads' 층 road — 칸 w)
export interface RoadAreaFeature { tile?:{ z:number; x:number; y:number } | null; properties?:{ w?:unknown } | null; geometry?:{ type:string; coordinates?:unknown } | null }
export type BusRoad = NonNullable<ReturnType<typeof busRoadProfile>>;
interface GridSeg { e:Edge; a:XY; b:XY; len:number; s:number }
// 도로 후보: 길 · 길 위 거리 · 방향 · 거리 오차 · 점수 · 도로 중심선 위 자리
interface Candidate { e:Edge; s:number; dir:number; error:number; score:number; x:number; y:number }
interface Part { e:Edge; from:number; to:number; dir:number }
export interface RoadPoint { coordinate:LngLatPt; width:number; laneWidth:number; offset:number; edge:number; distance?:number }
interface Joined { length:number; parts?:Part[]; points?:RoadPoint[] }
// 노선 표시선 샘플: 중심선 위 자리 · 버스가 달리는 차로 · 차로 폭 · 도로 폭(못 찾으면 null)
export interface LineSample { distance:number; coordinate:LngLatPt; lane:LngLatPt; laneWidth:number; width:number | null }
export interface SnappedLine { samples:LineSample[]; step:number; version:number }
export interface MatchedRoad { chunks:RoadPoint[][]; matched:number; total:number; version:number }
interface SnapState { c:Candidate | null; x:number; y:number; emit:number; cost?:number; back?:number }
interface SnapLayer { s:number; pose:BusPoint; states:SnapState[] }
interface Hit { d:number; nx:number; ny:number; half:number; walk:number }

const EARTH=40075016.685578488, LAT=37.5665, ORIGIN=busMercator([126.978,LAT]);
const MU=1/(EARTH*Math.cos(LAT*Math.PI/180)), CELL=64;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const metric=(p:readonly number[]):XY=>{const w=busMercator(p);return[(w[0]-ORIGIN[0])/MU,(w[1]-ORIGIN[1])/MU];};
const coordinate=([x,y]:readonly number[]):LngLatPt=>[(ORIGIN[0]+x!*MU-.5)*360,Math.atan(Math.sinh(Math.PI*(1-2*(ORIGIN[1]+y!*MU))))*180/Math.PI];
const cellId=(cx:number,cy:number)=>(cx+1e6)*2e6+(cy+1e6); // 문자열 없이 칸을 찾는 숫자 키(서울 반경 수백 km 안에서 겹치지 않는다)
export const busMetresPerPixel=(zoom:number,lat=37.5)=>EARTH*Math.cos(lat*Math.PI/180)/(512*2**zoom);

const laneCount=(width:number,oneway:number)=>oneway?(width<7?1:Math.max(2,2*Math.round(width/6.6))):Math.max(1,Math.round(width/3.5/2));   // (city/life.mts 와 같은 셈)
export function busRoadProfile(p:RoadProps,pack:RoadPack=SEOUL){
  const cls=pack.roads.aliases?.[p.class!]??p.class,spec=pack.roads.classes[cls!];
  if(!spec||p.brunnel==='tunnel')return null;
  const oneway=p.oneway===1?1:p.oneway===-1?-1:0,ramp=p.ramp===1;
  const width=spec.widthM*(oneway?.72:1)*(ramp?.55:1);
  const lanes=laneCount(width,oneway);
  return {cls:p.class!,width,lanes,oneway,ramp,level:p.brunnel==='bridge'?1:0,sidewalk:ramp?0:spec.sidewalkM,shift:0,kerbSide:0};
}
// dir: 버스가 가는 쪽(1 = 길의 점 차례 · −1 거꾸로) — 실폭도로 반쪽 길(shift)은 차도 가운데가 선에서 비켜나 있다(city/road_width.mts MeasuredRoad off)
export function busRoadLane(road:{ width:number; lanes:number; oneway:number; shift?:number } | null | undefined,dir=1){
  if(!road)return {offset:1.5,laneWidth:3}; // One lane at most; never a zoom-driven metre offset.
  const laneWidth=road.width/(road.lanes*(road.oneway?1:2));
  return {offset:Math.max(0,road.width/2-laneWidth/2)+(road.shift||0)*dir,laneWidth};
}

export class BusRoadNetwork {
  declare graph:RoadGraph; declare tiles:Map<string, string>; declare grid:Map<number, GridSeg[]>; declare version:number;
  // keep: 쥐고 있는 타일 수의 한도(휴대폰은 layer 가 줄여 넘긴다 — 한 칸이 약 1.5 MB, 새 동네로 계속 밀면 32칸까지 차 49 MB 가 늘었다 · 2026-12-26). 지금 받은 타일은 한도를 넘어도 버리지 않는다
  declare keep:number;
  constructor(keep=32){this.keep=keep;this.graph=new RoadGraph();this.tiles=new Map();this.grid=new Map();this.version=0;}
  // areas: 실폭도로 면(바탕 지도 source 'roads' — 도시 생활과 같은 폭 셈 city/road_width.mts). 없으면 등급 폭 그대로
  // drawn: features 가 바뀐 타일 것뿐일 때 지금 그리는 타일 전부의 열쇠(map/tile_stamp.mts createChangedTiles) — 안 바뀐 타일은 쥔 것을 그대로 두고 버릴 차례만 뒤로 옮긴다
  update(features:Iterable<RoadFeature>,areas:Iterable<RoadAreaFeature> | null=null,drawn:readonly string[]=[]){
    const areaBy=new Map<string, { rings:XY[][]; w:number }[]>();
    for(const f of areas||[]){
      const t=f.tile,g=f.geometry,w=Number(f.properties?.w);if(!t||t.z<14||!g)continue;
      const key=`${t.z}/${t.x}/${t.y}`;let list=areaBy.get(key);if(!list)areaBy.set(key,list=[]);
      const polys=(g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[]) as number[][][][];
      for(const pg of polys)list.push({rings:pg.map(ring=>ring.map(metric)),w});
    }
    const groups=new Map<string, { t:RoadFeature['tile']; lines:(BusRoad & { pts:XY[] })[]; seen:Set<string> }>();
    for(const f of features){
      const t=f.tile;if(t&&t.z<14)continue; // Coarse overview tiles cannot position a vehicle.
      const profile=busRoadProfile(f.properties||{}),g=f.geometry;
      if(!profile||!['LineString','MultiLineString'].includes(g?.type!))continue;
      const key=t?`${t.z}/${t.x}/${t.y}`:'fixture';
      if(!groups.has(key))groups.set(key,{t,lines:[],seen:new Set()});
      const group=groups.get(key)!;
      for(const cs of (g!.type==='LineString'?[g!.coordinates]:g!.coordinates) as number[][][]){
        const id=JSON.stringify([profile,cs]);if(group.seen.has(id))continue;group.seen.add(id);
        group.lines.push({...profile,pts:cs.map(metric)});
      }
    }
    let changed=false,kept=0;
    for(const key of drawn){const old=groups.has(key)?undefined:this.tiles.get(key);if(old===undefined)continue;this.tiles.delete(key);this.tiles.set(key,old);kept++;}
    for(const [key,g] of groups){
      const polys=areaBy.get(key),signature=[...g.seen].sort().join('|')+(polys?`|areas:${polys.length}`:''),old=this.tiles.get(key);
      this.tiles.delete(key);this.tiles.set(key,signature);
      if(old===signature)continue;
      if(polys?.length){   // 실폭도로: 면의 폭으로 차도 · 차로 수 · 인도를 덮어쓴다(램프 · 면 밖 줄은 그대로)
        const flat=g.lines.filter(line=>!line.ramp),got=measureLines(roadAreaIndex(polys),flat);
        flat.forEach((line,i)=>{const m=got[i];if(!m)return;line.width=m.width;line.lanes=laneCount(m.width,line.oneway);line.sidewalk=m.sidewalk;line.shift=m.off;line.kerbSide=m.outer;});   // 반쪽 길: 차도 비킴 · 인도는 바깥쪽만(도시 생활 · 지도와 같이)
      }
      const n=g.t?2**g.t.z:0;
      const box:[number, number, number, number]=g.t?[(g.t.x/n-ORIGIN[0])/MU,(g.t.y/n-ORIGIN[1])/MU,((g.t.x+1)/n-ORIGIN[0])/MU,((g.t.y+1)/n-ORIGIN[1])/MU]:[-1e6,-1e6,1e6,1e6];
      this.graph.addCell(key,g.lines,box);changed=true;
    }
    const limit=Math.max(this.keep,groups.size+kept);   // 이번에 받은 것은 위에서 끝으로 옮겨져 있다 → 앞의 오래된 것부터 버린다
    while(this.tiles.size>limit){const key=this.tiles.keys().next().value!;this.tiles.delete(key);this.graph.removeCell(key);changed=true;}
    if(!changed)return false;
    this.grid.clear();
    for(const e of this.graph.edges)for(let i=1;i<e.xs.length;i++){
      const a:XY=[e.xs[i-1]!,e.ys[i-1]!],b:XY=[e.xs[i]!,e.ys[i]!],len=e.cum[i]!-e.cum[i-1]!;if(len<.01)continue;
      const seg:GridSeg={e,a,b,len,s:e.cum[i-1]!};
      for(let x=Math.floor(Math.min(a[0],b[0])/CELL);x<=Math.floor(Math.max(a[0],b[0])/CELL);x++)
        for(let y=Math.floor(Math.min(a[1],b[1])/CELL);y<=Math.floor(Math.max(a[1],b[1])/CELL);y++){
          const key=cellId(x,y),list=this.grid.get(key);if(list)list.push(seg);else this.grid.set(key,[seg]);
        }
    }
    this.version++;return true;
  }
  near(x:number,y:number){
    const cx=Math.floor(x/CELL),cy=Math.floor(y/CELL);
    for(let gx=-1;gx<=1;gx++)for(let gy=-1;gy<=1;gy++)if(this.grid.has(cellId(cx+gx,cy+gy)))return true;
    return false;
  }
  candidates(p:readonly number[],heading:number){
    const [x,y]=metric(p),h=heading*Math.PI/180,hx=Math.sin(h),hy=-Math.cos(h),found:Candidate[]=[],seen=new Set<GridSeg>(),cx=Math.floor(x/CELL),cy=Math.floor(y/CELL);
    for(let gx=-1;gx<=1;gx++)for(let gy=-1;gy<=1;gy++)for(const seg of this.grid.get(cellId(cx+gx,cy+gy))||[]){
      if(seen.has(seg))continue;seen.add(seg);
      const {e,a,b,len}=seg,dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len,dot=dx*hx+dy*hy,dir=e.oneway|| (dot>=0?1:-1);
      if(dot*dir<.15)continue;
      const along=clamp((x-a[0])*dx+(y-a[1])*dy,0,len),error=Math.hypot(x-a[0]-along*dx,y-a[1]-along*dy);
      if(error>45)continue;
      found.push({e,s:seg.s+along,dir,error,score:error+(1-dot*dir)*22+(e.cls==='service'?5:0),x:a[0]+along*dx,y:a[1]+along*dy});
    }
    return found.sort((a,b)=>a.score-b.score).filter((a,i,all)=>all.findIndex(b=>b.e===a.e&&b.dir===a.dir)===i).slice(0,5);
  }
  connect(a:Candidate,b:Candidate,limit:number):Joined | null {
    if(a.e===b.e&&a.dir===b.dir&&(b.s-a.s)*a.dir>=-.1)
      return {length:Math.abs(b.s-a.s),parts:[{e:a.e,from:a.s,to:b.s,dir:a.dir}]};
    const start=a.dir>0?a.e.b:a.e.a,goal=b.dir>0?b.e.a:b.e.b;
    const first:Part={e:a.e,from:a.s,to:a.dir>0?a.e.len:0,dir:a.dir},last:Part={e:b.e,from:b.dir>0?0:b.e.len,to:b.s,dir:b.dir};
    const tail=Math.abs(last.to-last.from),queue:{ node:GraphNode; cost:number; parts:Part[] }[]=[{node:start,cost:Math.abs(first.to-first.from),parts:[first]}],best=new Map<GraphNode, number>();let visits=0;
    while(queue.length&&visits++<160){
      queue.sort((x,y)=>y.cost-x.cost);const q=queue.pop()!;
      if(q.cost+tail>limit||q.cost>=(best.get(q.node)??Infinity))continue;best.set(q.node,q.cost);
      if(q.node===goal)return {length:q.cost+tail,parts:[...q.parts,last]};
      for(const {e,end} of q.node.out){
        const dir=end===0?1:-1;if(e.oneway&&e.oneway!==dir)continue;
        const next=dir>0?e.b:e.a,cost=q.cost+e.len;
        if(cost+tail<=limit&&cost<(best.get(next)??Infinity))queue.push({node:next,cost,parts:[...q.parts,{e,from:dir>0?0:e.len,to:dir>0?e.len:0,dir}]});
      }
    }
    return this.joinOnRoad(a,b);
  }
  joinOnRoad(a:Candidate,b:Candidate):Joined | null {
    // OFM occasionally gives contiguous ways endpoints just outside RoadGraph's
    // 0.7m node tolerance. Only bridge a near-straight seam whose entire lane
    // (including its casing) is covered by same-level road surfaces.
    if(a.e.level!==b.e.level)return null;
    const A=this.graph.poseAt(a.e,a.s,0,a.dir),B=this.graph.poseAt(b.e,b.s,0,b.dir);
    if(A.fx*B.fx+A.fy*B.fy<.96)return null;
    const laneA=busRoadLane(a.e,a.dir),laneB=busRoadLane(b.e,b.dir),laneWidth=Math.min(laneA.laneWidth,laneB.laneWidth);
    const p:XY=[A.x-A.fy*laneA.offset,A.y+A.fx*laneA.offset],q:XY=[B.x-B.fy*laneB.offset,B.y+B.fx*laneB.offset],length=Math.hypot(q[0]-p[0],q[1]-p[1]);
    if(length>45||(q[0]-p[0])*A.fx+(q[1]-p[1])*A.fy<-.1)return null;
    const steps=Math.max(1,Math.ceil(length));
    for(let i=0;i<=steps;i++){
      const x=p[0]+(q[0]-p[0])*i/steps,y=p[1]+(q[1]-p[1])*i/steps,cx=Math.floor(x/CELL),cy=Math.floor(y/CELL);let inside=false;
      for(let gx=-1;gx<=1&&!inside;gx++)for(let gy=-1;gy<=1&&!inside;gy++)for(const seg of this.grid.get(cellId(cx+gx,cy+gy))||[]){
        if(seg.e.level!==a.e.level)continue;
        const dx=seg.b[0]-seg.a[0],dy=seg.b[1]-seg.a[1],t=clamp(((x-seg.a[0])*dx+(y-seg.a[1])*dy)/(seg.len*seg.len),0,1);
        if(Math.hypot(x-seg.a[0]-dx*t,y-seg.a[1]-dy*t)+laneWidth*.46<=seg.e.width/2+Math.abs(seg.e.shift||0)){inside=true;break;}
      }
      if(!inside)return null;
    }
    return {length,points:[{coordinate:coordinate(p),width:a.e.width,laneWidth,offset:laneA.offset,edge:a.e.id},
      {coordinate:coordinate(q),width:b.e.width,laneWidth,offset:laneB.offset,edge:b.e.id}]};
  }
  partPoints({e,from,to,dir}:Part){
    const {offset,laneWidth}=busRoadLane(e,dir),distances=[from,...Array.from(e.cum).filter(s=>s>Math.min(from,to)+.01&&s<Math.max(from,to)-.01),to].sort((a,b)=>(a-b)*dir),points:RoadPoint[]=[];
    for(let i=0;i<distances.length;i++){
      const s=distances[i]!,sides=i===0?[dir]:i===distances.length-1?[-dir]:[-dir,dir];
      for(const side of sides){
        // Bevel bends inside the road instead of extending a mitre beyond the kerb.
        const centre=this.graph.poseAt(e,s,0,dir),tangent=this.graph.poseAt(e,clamp(s+side*.01,0,e.len),0,dir);
        points.push({coordinate:coordinate([centre.x-tangent.fy*offset,centre.y+tangent.fx*offset]),width:e.width,laneWidth,offset,edge:e.id});
      }
    }
    return points;
  }
  // 노선 표시선을 심시티가 그리는 도로(같은 OFM 중심선 · 폭) 안으로: STEP m 마다 진행 방향이 맞는 도로 후보를
  // 찾고, 노선 전체에서 한 번에 고른다(비터비). 점마다 따로 가장 가까운 도로를 고르면 나란한 길(서부간선 ·
  // 안양천로)이나 분리 차도 사이를 지나는 곳에서 선이 이 길 저 길로 옮겨 다니며 지그재그가 됐다. 그래서
  // 도로에서 조금 먼 것(error)보다 옆 도로로 건너뛰는 것(앞 점과의 거리가 STEP 보다 긴 만큼)을 더 비싸게 친다.
  // 맞는 도로가 없으면 원래 점을 둔다(선이 끊기지 않게). 차로 쪽으로 밀지 않는다.
  // 분리 차도는 진행 방향으로 자기 차도를 고르므로, 한 줄로 모아 둔 상하행이 각자 차도로 갈라진다.
  snapLine(path:BusPath,box:readonly number[] | null=null,step=6):SnappedLine {
    const inside=(p:readonly number[])=>!box||(p[0]!>=box[0]!&&p[0]!<=box[2]!&&p[1]!>=box[1]!&&p[1]!<=box[3]!),layers:SnapLayer[]=[];
    const poses:BusPoint[]=[];for(let s=0;;s=Math.min(path.total,s+step)){poses.push(busPointAt(path,s));if(s>=path.total)break;}
    const at=poses.map(p=>metric(p.coordinate)),headings=chordHeadings(at,poses,step);
    for(let i=0;i<poses.length;i++){
      const s=Math.min(path.total,i*step),pose=poses[i]!,[x,y]=at[i]!,states:SnapState[]=[{c:null,x,y,emit:SNAP_NONE}];
      // 진행 방향은 앞뒤 CHORD m 를 이은 방향: 선에 남은 몇 m 짜리 되돌이 꺾임에서 방향이 뒤집혀
      // 반대 차도로 건너가지 않게.
      const heading=headings[i]!,h=heading*Math.PI/180,hx=Math.sin(h),hy=-Math.cos(h);
      // 근처에 불러온 도로 칸이 없으면(화면 밖 대부분) 후보를 찾지 않는다 — 타일이 들어올 때마다 노선 전체를 다시 붙인다.
      if(inside(pose.coordinate)&&this.near(x,y)){
        for(const c of this.candidates(pose.coordinate,heading)){
          if(c.error>25||c.e.cls==='service')continue;
          states.push({c,x:c.x,y:c.y,emit:c.score}); // 후보를 찾을 때 내린 도로 중심선 위 자리
        }
      }
      const previous=layers.at(-1),gap=previous?s-previous.s:0;
      for(const st of states){
        st.cost=st.emit;st.back=-1;
        if(!previous)continue;
        let best=Infinity;
        for(let k=0;k<previous.states.length;k++){
          const q=previous.states[k]!;
          // 옆으로(진행 방향에 수직) 건너뛴 만큼과, 앞으로 간 거리가 샘플 간격과 다른 만큼
          const dx=st.x-q.x,dy=st.y-q.y,along=dx*hx+dy*hy,side=Math.abs(dx*hy-dy*hx);
          let move=Math.max(0,side-1)*SNAP_HOP+Math.max(0,Math.abs(along-gap)-2)*SNAP_HOP/3;
          if(q.c&&st.c&&q.c.e===st.c.e&&q.c.dir!==st.c.dir)move+=SNAP_HOP*10; // 같은 도로에서 방향만 뒤집기
          else if(q.c&&st.c&&q.c.e!==st.c.e)move+=.5;                        // 비슷하면 가던 도로
          if(q.cost!+move<best){best=q.cost!+move;st.back=k;}
        }
        st.cost!+=best;
      }
      layers.push({s,pose,states});
    }
    const samples:LineSample[]=new Array(layers.length),xy=new Float64Array(layers.length*2);
    let k=layers.at(-1)!.states.reduce((m,st,i,all)=>st.cost!<all[m]!.cost!?i:m,0);
    for(let i=layers.length-1;i>=0;i--){
      const {s,pose,states}=layers[i]!,c=states[k]!.c;
      xy[i*2]=states[k]!.x;xy[i*2+1]=states[k]!.y;
      if(c){
        // 선은 도로 중심선, 버스는 같은 자리에서 진행 방향 오른쪽 바깥 차로(lane)로.
        const {offset,laneWidth}=busRoadLane(c.e,c.dir),q=this.graph.poseAt(c.e,c.s,offset,c.dir);
        samples[i]={distance:s,coordinate:coordinate([states[k]!.x,states[k]!.y]),lane:coordinate([q.x,q.y]),laneWidth,width:c.e.width};
      }else samples[i]={distance:s,coordinate:pose.coordinate,lane:pose.coordinate,laneWidth:3,width:null};
      k=states[k]!.back!;
    }
    straightenHops(samples,headings,step,xy);
    easeSwitches(samples,headings,xy);
    smoothLanes(samples,step);
    return {samples,step,version:this.version};
  }
  // 심시티 차도(중심선 ± 폭/2) 안에 찍힌 정류장을 차도 끝 너머 인도로 옮긴다. 고가 도로도 위에서 보면 정류장을
  // 덮으므로 함께 피한다(화랑대역: 북부간선 고가 밑). 양쪽으로 밀어 보고 덜 움직이는 쪽을 고른다.
  // 한 방향으로 계속 밀어서 분리 차도 · 고가가 이어지면 그 너머까지 간다. 차도 끝 1.5 m 안(좁은 틈)도 도로 위로 본다.
  roadAt(x:number,y:number,decks=true){
    let hit:Hit | null=null;const cx=Math.floor(x/CELL),cy=Math.floor(y/CELL);
    for(let gx=-1;gx<=1;gx++)for(let gy=-1;gy<=1;gy++)for(const seg of this.grid.get(cellId(cx+gx,cy+gy))||[]){
      if(seg.e.cls==='service'||(!decks&&seg.e.level!==0))continue;
      const dx=(seg.b[0]-seg.a[0])/seg.len,dy=(seg.b[1]-seg.a[1])/seg.len,t=(x-seg.a[0])*dx+(y-seg.a[1])*dy;
      if(t<0||t>seg.len)continue;
      const d=(x-seg.a[0])*-dy+(y-seg.a[1])*dx-(seg.e.shift||0),half=seg.e.width/2;   // d: 차도 가운데에서(반쪽 길은 선에서 shift 비켜남)
      if(Math.abs(d)<half+1.5&&(!hit||Math.abs(d)<Math.abs(hit.d)))hit={d,nx:-dy,ny:dx,half,walk:seg.e.sidewalk||3};
    }
    return hit;
  }
  // 이 자리(mercator)가 지상 차도(+ 끝 1.5 m) 위인가 — 정류장 기둥을 벽에서 띄울 때 차도로 나가지 않게(심시티 spotAt · 비켜 세우기)
  onRoad(mx:number,my:number){return !!this.roadAt((mx-ORIGIN[0])/MU,(my-ORIGIN[1])/MU,false);}
  kerbside(p:LngLatPt){
    // 고가까지 넘으면 30 m 넘게 멀어지는 곳은 지상 차도 끝까지만 옮긴다(정류장이 버스 길에서 너무 멀어지지 않게).
    const [x0,y0]=metric(p),far=this.kerbMove(x0,y0,true),best=far&&far.moved<=30?far:this.kerbMove(x0,y0,false);
    return best?coordinate([best.x,best.y]):p;
  }
  kerbMove(x0:number,y0:number,decks:boolean){
    const first=this.roadAt(x0,y0,decks);if(!first)return null;
    let best:{ x:number; y:number; moved:number } | null=null;
    for(const side of [1,-1]){
      const push=[first.nx*side,first.ny*side];let x=x0,y=y0,hit:Hit | null=first,ok=false;
      for(let round=0;round<8;round++){
        const along=hit!.nx*push[0]!+hit!.ny*push[1]!;if(Math.abs(along)<.3)break;
        const target=(along>0?1:-1)*(hit!.half+Math.max(2,Math.min(hit!.walk,4)/2));
        const move=(target-hit!.d)/along;x+=push[0]!*move;y+=push[1]!*move;
        hit=this.roadAt(x,y,decks);if(!hit){ok=true;break;}
      }
      const moved=Math.hypot(x-x0,y-y0);
      if(ok&&(!best||moved<best.moved))best={x,y,moved};
    }
    return best;
  }
  match(path:BusPath):MatchedRoad {
    const chunks:RoadPoint[][]=[];let previous:(Candidate & { distance:number }) | null=null,chunk:RoadPoint[] | null=null,matched=0,total=0;
    for(let i=1;i<path.points.length;i++){
      const start=path.distances[i-1]!,length=path.distances[i]!-start,steps=Math.max(1,Math.ceil(length/24));
      for(let j=i===1?0:1;j<=steps;j++){
        const distance=start+length*j/steps,pose=busPointAt(path,distance),candidates=this.candidates(pose.coordinate,pose.heading);total++;
        if(!candidates.length){previous=null;chunk=null;continue;}
        let picked=candidates[0]!,link:Joined | null=null;
        if(previous){
          const delta=distance-previous.distance;let score=Infinity;
          for(const c of candidates){
            const joined=this.connect(previous,c,delta*3+35);if(!joined)continue;
            const cost=c.score+Math.abs(joined.length-delta)*.6;
            if(cost<score){score=cost;picked=c;link=joined;}
          }
        }
        matched++;
        if(link){
          const points=link.points??link.parts!.flatMap(part=>this.partPoints(part)),lengths=[0];
          for(let k=1;k<points.length;k++){const a=metric(points[k-1]!.coordinate),b=metric(points[k]!.coordinate);lengths.push(lengths.at(-1)!+Math.hypot(a[0]-b[0],a[1]-b[1]));}
          const length=lengths.at(-1)||1;
          points.forEach((p,k)=>{p.distance=previous!.distance+(distance-previous!.distance)*lengths[k]!/length;});
          if(!chunk){chunk=[];chunks.push(chunk);}chunk.push(...points);
        }else chunk=null;
        previous={...picked,distance};
      }
    }
    return {chunks:chunks.filter(c=>c.length>1),matched,total,version:this.version};
  }
}

// SNAP_NONE: 도로를 못 찾은 점의 값(어떤 후보보다 비싸게) · SNAP_HOP: 옆 도로로 건너뛴 1 m 의 값
const CHORD=12,HOP_RUN=6,SNAP_NONE=45,SNAP_HOP=6;
// 샘플마다 앞뒤 CHORD m(샘플 몇 개) 를 이은 방향(도, 북쪽에서 시계 방향)
function chordHeadings(at:XY[],poses:BusPoint[],step:number){
  const n=Math.max(1,Math.round(CHORD/step));
  return at.map((p,i)=>{
    const A=at[Math.max(0,i-n)]!,B=at[Math.min(at.length-1,i+n)]!,dx=B[0]-A[0],dy=B[1]-A[1];
    return Math.hypot(dx,dy)<1?poses[i]!.heading:(Math.atan2(dx,-dy)*180/Math.PI+360)%360;
  });
}
// 곧은 길에서 앞뒤 샘플은 같은 처지(둘 다 도로에 붙음 · 둘 다 도로 못 찾음)인데 그 사이 HOP_RUN 개(36 m) 이하만
// 옆 도로 · 반대 차도 · 원래 선으로 튀었다 돌아오면(지그재그 · 가로 막대) 그 조각을 앞뒤 샘플 사이 곧은 선으로
// 바꾼다. 도로 타일이 덜 들어온 가장자리에서 샘플 하나만 옆 골목에 붙는 것도 같다.
// 꺾이는 길(교차로 회전)은 건드리지 않는다. 길게 못 찾은 구간(지하차도 등)도 그대로 둔다.
// xy: 샘플 중심선 자리(m) — 샘플마다 좌표를 다시 바꾸지 않게 같이 고친다.
function straightenHops(S:LineSample[],H:number[],step:number,xy:Float64Array){
  const jump=step*1.5,dist=(i:number,j:number)=>Math.hypot(xy[i*2]!-xy[j*2]!,xy[i*2+1]!-xy[j*2+1]!);
  const turn=(i:number,j:number)=>{const d=Math.abs(H[i]!-H[j]!)%360;return Math.min(d,360-d);};
  const hop=(i:number,j:number)=>!S[i]!.width!==!S[j]!.width||dist(i,j)>jump;
  for(let i=1;i<S.length-1;i++){
    const a=S[i-1]!;if(!hop(i-1,i))continue;
    for(let j=i;j<Math.min(S.length-1,i+HOP_RUN);j++){
      const b=S[j+1]!;if(!a.width!==!b.width||!hop(j,j+1))continue;
      if(dist(i-1,j+1)>(b.distance-a.distance)*1.3+8||turn(i-1,j+1)>30)continue;
      for(let k=i;k<=j;k++){
        const t=(S[k]!.distance-a.distance)/(b.distance-a.distance),mix=(p:LngLatPt,q:LngLatPt)=>p.map((v,n)=>v+(q[n]!-v)*t) as LngLatPt;
        S[k]={distance:S[k]!.distance,coordinate:mix(a.coordinate,b.coordinate),lane:mix(a.lane,b.lane),laneWidth:a.laneWidth,width:a.width};
        for(const n of [0,1])xy[k*2+n]=xy[(i-1)*2+n]!+(xy[(j+1)*2+n]!-xy[(i-1)*2+n]!)*t;
      }
      i=j;break;
    }
  }
}

// 정말 다른 도로로 옮겨 가는 곳(램프 → 간선처럼 중심선이 옆으로 몇 m 떨어진 곳)은 한 샘플에서 꺾지 않고
// 앞뒤 두 샘플씩(24 m)에 걸쳐 1-2-3-2-1 로 섞어 부드럽게 옮긴다. 교차로 회전은 둥글리지 않는다.
function easeSwitches(S:LineSample[],H:number[],xy:Float64Array){
  const W=[1,2,3,2,1],old=S.map(p=>({coordinate:p.coordinate,lane:p.lane})),m=(p:number):XY=>[xy[p*2]!,xy[p*2+1]!];
  const turn=(i:number,j:number)=>{const d=Math.abs(H[i]!-H[j]!)%360;return Math.min(d,360-d);};
  for(let i=3;i<S.length-3;i++){
    if(!S[i-1]!.width||!S[i]!.width)continue;
    const a=m(i-1),b=m(i),A=m(i-2),dx=a[0]-A[0],dy=a[1]-A[1],l=Math.hypot(dx,dy);
    if(l<.5||Math.abs((b[0]-a[0])*dy-(b[1]-a[1])*dx)/l<2||turn(i-3,i+2)>30)continue;
    for(let k=Math.max(2,i-2);k<=Math.min(S.length-3,i+1);k++){
      if(!S[k]!.width)continue;
      const mix=(key:'coordinate' | 'lane')=>[0,1].map(n=>W.reduce((sum,w,j)=>sum+w*old[k-2+j]![key][n]!,0)/9) as LngLatPt;
      S[k]={...S[k]!,coordinate:mix('coordinate'),lane:mix('lane')};
    }
  }
}

// 버스가 달리는 차로(lane)를 앞으로만 가는 한 줄로: 차로 점은 샘플마다 도로 중심선에서 오른쪽으로 민 자리라, 코너에서는 앞 도로의 차로가
// 교차점을 지나쳤다가 다음 도로의 차로로 되돌아오고(우회전 — 버스가 엉뚱한 쪽으로 갔다 온다), 도로를 못 찾은 구간의 경계 · 옆 도로로 옮겨
// 붙는 곳에서는 6 m 만에 옆으로 20~50 m 튀었다(2026-12-28 강남 · 종로 · 홍대). 그런 걸음의 앞뒤를 곡선 하나로 잇는다. 중심선(coordinate)은 그대로.
const LANE_LONG=1.7,LANE_PAD=[2,1],LANE_WIDEN=6,LANE_RUN=16;   // 걸음 길이 한도(× step) · 곡선이 더 잡는 샘플(곧은 길 · 코너) · 더 넓혀 보는 횟수 · 한 번에 고치는 걸음 수
function smoothLanes(S:LineSample[],step:number){
  const lane=S.map(p=>metric(p.lane)),centre=S.map(p=>metric(p.coordinate)),last=S.length-1;
  const unit=(a:XY,b:XY):XY=>{const x=b[0]-a[0],y=b[1]-a[1],l=Math.hypot(x,y);return l<.01?[0,0]:[x/l,y/l];};
  const dot=(a:XY,b:XY)=>a[0]*b[0]+a[1]*b[1],at=(i:number)=>Math.max(0,Math.min(last,i));
  const bad=(i:number)=>{
    const v:XY=[lane[i]![0]-lane[i-1]![0],lane[i]![1]-lane[i-1]![1]],gap=S[i]!.distance-S[i-1]!.distance;
    return Math.hypot(...v)>Math.max(gap,step)*LANE_LONG||dot(v,unit(centre[at(i-3)]!,centre[at(i+2)]!))<-.05;
  };
  for(let i=1;i<=last;i++){
    if(!bad(i))continue;
    let end=i;
    for(let k=i+1;k<=Math.min(last,end+4);k++)if(bad(k))end=k;
    if(end-i>LANE_RUN)end=i+LANE_RUN;
    // 들어오는 · 나가는 방향은 그 앞뒤 중심선 30 m 로 본다(꺾임이 섞이지 않게)
    const turning=dot(unit(centre[at(i-8)]!,centre[at(i-3)]!),unit(centre[at(end+2)]!,centre[at(end+7)]!))<.8;
    const pad=LANE_PAD[turning?1:0]!;
    for(let more=0;more<=LANE_WIDEN;more++){
      const from=i-1-pad-more,to=end+pad+more;
      if(from<1||to>=last)break;
      const curve=laneCurve(lane[from]!,unit(lane[from-1]!,lane[from]!),lane[to]!,unit(lane[to]!,lane[to+1]!));
      if(!curve)continue;
      const a=S[from]!.distance,b=S[to]!.distance;
      for(let k=from+1;k<to;k++){lane[k]=curve((S[k]!.distance-a)/(b-a));S[k]={...S[k]!,lane:coordinate(lane[k]!)};}
      end=Math.max(end,to-1);break;
    }
    i=end;
  }
}
// A 에서 u 방향으로 나가 B 에 v 방향으로 닿는 곡선(0~1, 길이에 고르게). 앞으로만 갈 수 없는 자리면 null — 부른 쪽이 더 넓게 잡는다
function laneCurve(A:XY,u:XY,B:XY,v:XY):((t:number)=>XY) | null {
  const d:XY=[B[0]-A[0],B[1]-A[1]],cross=u[0]*v[1]-u[1]*v[0],same=u[0]*v[0]+u[1]*v[1],length=Math.hypot(...d);
  if(length<1||(!u[0]&&!u[1])||(!v[0]&&!v[1]))return null;
  let P:XY,Q:XY;
  if(Math.abs(cross)>.35){   // 코너: 두 차로가 만나는 점을 향해 돈다
    const s=(d[0]*v[1]-d[1]*v[0])/cross,r=(u[0]*d[1]-u[1]*d[0])/cross;   // A 에서 · B 에서 만나는 점까지(m)
    if(!(s>0)||!(r>0)||s>length*3||r>length*3)return null;
    P=[A[0]+u[0]*s*2/3,A[1]+u[1]*s*2/3];Q=[B[0]-v[0]*r*2/3,B[1]-v[1]*r*2/3];
  }else{   // 곧은 길의 옆 이동 · 유턴
    if(same>0&&(d[0]*u[0]+d[1]*u[1]<length*.6||d[0]*v[0]+d[1]*v[1]<length*.6))return null;
    const k=length*(same>0?.4:.66);P=[A[0]+u[0]*k,A[1]+u[1]*k];Q=[B[0]-v[0]*k,B[1]-v[1]*k];
  }
  const N=24,point=(t:number):XY=>{const m=1-t,a=m*m*m,b=3*m*m*t,c=3*m*t*t,e=t*t*t;return [a*A[0]+b*P[0]+c*Q[0]+e*B[0],a*A[1]+b*P[1]+c*Q[1]+e*B[1]];};
  const points=Array.from({length:N+1},(_,i)=>point(i/N)),cum=[0];
  for(let i=1;i<=N;i++)cum.push(cum[i-1]!+Math.hypot(points[i]![0]-points[i-1]![0],points[i]![1]-points[i-1]![1]));
  return t=>{
    const want=clamp(t,0,1)*cum[N]!;let i=1;while(i<N&&cum[i]!<want)i++;
    const f=(want-cum[i-1]!)/((cum[i]!-cum[i-1]!)||1),a=points[i-1]!,b=points[i]!;
    return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
  };
}

// 노선 선(snapLine) 위 distance 지점의 버스 자리: 그 도로의 진행 방향 오른쪽 차로. 선이 끊기지 않으므로 늘 있다.
export function busLinePointAt(snapped:SnappedLine,distance:number){
  const S=snapped.samples,i=clamp(Math.floor(distance/snapped.step),0,Math.max(0,S.length-2)),a=S[i]!,b=S[Math.min(S.length-1,i+1)]!;
  const t=clamp((distance-a.distance)/((b.distance-a.distance)||1),0,1),A=metric(a.lane),B=metric(b.lane);
  // 같은 점 두 개면 앞뒤 샘플로 방향을 잡는다.
  let H:XY=[B[0]-A[0],B[1]-A[1]];
  if(Math.hypot(...H)<.01){const P=metric(S[Math.max(0,i-1)]!.lane),Q=metric(S[Math.min(S.length-1,i+2)]!.lane);H=[Q[0]-P[0],Q[1]-P[1]];}
  return {coordinate:a.lane.map((v,k)=>v+(b.lane[k]!-v)*t) as LngLatPt,heading:(Math.atan2(H[0],-H[1])*180/Math.PI+360)%360,
    laneWidth:Math.min(a.laneWidth,b.laneWidth),width:Math.min(a.width??6,b.width??6),distance};
}

export function busRoadPointAt(matched:MatchedRoad,distance:number){
  for(const chunk of matched.chunks){
    if(distance<chunk[0]!.distance!||distance>chunk.at(-1)!.distance!)continue;
    let lo=0,hi=chunk.length-1;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(chunk[mid]!.distance!<=distance)lo=mid;else hi=mid;}
    const a=chunk[lo]!,b=chunk[hi]!,t=clamp((distance-a.distance!)/(b.distance!-a.distance!||1),0,1),A=metric(a.coordinate),B=metric(b.coordinate);
    return {coordinate:a.coordinate.map((v,i)=>v+(b.coordinate[i]!-v)*t) as LngLatPt,heading:(Math.atan2(B[0]-A[0],A[1]-B[1])*180/Math.PI+360)%360,
      laneWidth:Math.min(a.laneWidth,b.laneWidth),width:Math.min(a.width,b.width),distance};
  }
  return null; // Missing/disconnected roads must not create a shortcut through a building.
}
