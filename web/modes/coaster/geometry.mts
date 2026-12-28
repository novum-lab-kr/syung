// 롤코 길 · 언덕 계산: 역 사이 롤코 경로(타워 코스) · 언덕 높이 · 루프 · 코르크스크루 · 옆 굽이 · 다른 노선과 엇갈리는 곳 · 건물 높이 받기.
// 다른 화면 파일을 import 하지 않는다: 지도 · 노선 자료 · 공용 도형(geom · cityGeom · edgeGeom 캐시)은 본체가 넘긴다.
// onFresh: 고가 높이가 바뀌어 언덕을 다시 지을 때 본체가 주행 시간 · 선로를 함께 버리게 부른다.
import { serverUrl } from '../../lib/server_url.mts';   // 앱 지도 모드면 운영 서비스 주소로
import type { MercatorCoordinate } from 'maplibre-gl';
import type { CityViaduct } from '../../city/viaduct.mts';
import type { LinePaths } from '../../lib/routing.mts';
import type { MapStation } from '../../trains/types.mts';
import type { CoasterPoint, CoasterProfile, EdgeCache, EdgeGeom, LoopSplit, PathPt } from './types.mts';

// 솟기 시작 · 끝 둥글게(낮추는 쪽): 덧높이 ex(칸 간격 st m)가 0 인 자리에서 잰 거리 u(0~1 · 완화 거리로 나눈 값)로 u(2-u) 를 곱한다 — 기울기 0 에서 시작해
// 완화 거리에서 원래 높이 · 기울기로 돌아간다(그 사이는 원래보다 낮다). 낮아진 값이 건물 여유 need(원래 높이가 이미 그보다 낮던 자리는 원래 높이) 아래로
// 내려가면 그 쪽만 완화 거리를 줄인다(RISE_EASES 차례 · 시작 쪽과 끝 쪽을 따로 고른다). 끝의 0 = 완화 안 함 — 모자란 칸만 올려 맞추면 그 자리가 다시 꺾인다
// (2026-12-25 잼: 올려 맞추던 판은 한 칸 꺾임 16° 넘는 이음이 0 → 442 곳). 배열 끝에 닿은 쪽은 완화하지 않는다(이웃 구간과 이어지는 자리). ex 를 그 자리에서 고친다
export const RISE_EASES=[160,120,80,40,0];
export function easeRises(ex:Float32Array,need:Float32Array,st:number):void{
  const last=ex.length-1,orig=ex.slice();
  const round=(metres:number,cells:number)=>{if(!(metres>0)||!Number.isFinite(cells))return 1;const part=Math.min(1,cells*st/metres);return part*(2-part)};
  for(let from=0;from<=last;from++){
    if(!(orig[from]!>0))continue;
    let to=from;while(to<last&&orig[to+1]!>0)to++;
    const left=from>0?from-1:-Infinity,right=to<last?to+1:Infinity;   // 덧높이가 0 인 양옆 칸
    const eased=(at:number,before:number,after:number)=>orig[at]!*round(before,at-left)*round(after,right-at);
    const clears=(before:number,after:number)=>{for(let at=from;at<=to;at++)if(eased(at,before,after)<Math.min(orig[at]!,need[at]!)-.01)return false;return true};
    const before=RISE_EASES.find(metres=>clears(metres,0))??0,after=RISE_EASES.find(metres=>clears(before,metres))??0;
    for(let at=from;at<=to;at++)ex[at]=eased(at,before,after);
    from=to;
  }
}
// 솟기 시작 · 끝 둥글게(올리는 쪽): 덧높이가 0 에서 잘려 꺾이는 자리 앞의 빈 구간(상판 위에 있지 않아도 되는 0 칸)으로 포물선을 미리 깔아 잇는다.
// 원점은 솟기 시작 칸에서 바깥으로 FILLET_LEAD m 까지(상판 위에 있어야 하는 자리 — deckBefore · deckAfter 가 0 인 곳 — 는 넘지 않고, 이웃 솟는 구간과는 반씩),
// 곡률은 솟은 쪽 FILLET_REACH m 안의 원래 높이를 모두 덮는 가장 작은 값 — 그 포물선이 원래 높이에 닿는 칸까지만 올린다(닿는 자리에서 기울기가 같다).
// 올리기만 하므로 건물 여유는 그대로 지켜진다. deckBefore · deckAfter: 그 칸에서 앞 · 뒤쪽으로 가장 가까운 「상판 위에 있어야 하는 자리」까지 m(없으면 Infinity)
export const FILLET_LEAD=60,FILLET_REACH=160;
// 상판에서 x m 떨어진 자리에 보통 기울기 grade(둥글게 시작하는 거리 round m)로 닿는 높이 — 옆 건물을 지키는 한도
export const sideLimit=(x:number,grade=.7,round=60):number=>x<=0?0:x<round?grade*x*x/(2*round):grade*(x-round/2);
// 건물 여유 need(둘레 약 30 m 의 가장 높은 건물 기준) 가운데 선로와 겹치지 않는 옆 건물 몫을 줄인다: 겹치는 건물의 여유 over 는 그대로 두고,
// 나머지는 상판 위여야 하는 자리(deckBefore · deckAfter 가 0 인 곳)에서 lead m 를 뺀 거리에 보통 기울기로 닿는 높이(sideLimit)까지만.
// lead = 뒤에서 여유를 앞뒤로 넓히는 거리(넓힌 뒤에도 보통 기울기 안에 들게). 상판에서 멀면 한도가 커서 need 그대로다
export function dropSideNeed(need:Float32Array,over:ArrayLike<number>,deckBefore:ArrayLike<number>,deckAfter:ArrayLike<number>,lead:number):void{
  for(let at=0;at<need.length;at++)need[at]=Math.max(over[at]!,Math.min(need[at]!,sideLimit(Math.min(deckBefore[at]!,deckAfter[at]!)-lead)));
}
export function filletRises(ex:Float32Array,deckBefore:ArrayLike<number>,deckAfter:ArrayLike<number>,st:number):void{
  const last=ex.length-1,orig=ex.slice(),inside=(at:number)=>at>=0&&at<=last;
  for(let from=0;from<=last;from++){
    if(!(orig[from]!>0))continue;
    let to=from;while(to<last&&orig[to+1]!>0)to++;
    for(const side of [{zero:from-1,into:1,deck:deckBefore},{zero:to+1,into:-1,deck:deckAfter}]){
      const {zero,into,deck}=side;if(!inside(zero))continue;
      let empty=0;while(inside(zero-into*(empty+1))&&!(orig[zero-into*(empty+1)]!>0))empty++;
      const shared=inside(zero-into*(empty+1)),room=Math.max(0,Math.min(deck[zero]!,FILLET_LEAD,(shared?empty/2:empty)*st));
      let curve=0,touch=zero;
      for(let at=zero+into;at>=from&&at<=to&&Math.abs(at-zero)*st<=FILLET_REACH;at+=into){
        const reach=room+Math.abs(at-zero)*st,bend=2*orig[at]!/(reach*reach);if(bend>curve){curve=bend;touch=at}}
      for(let at=zero-into*Math.floor(room/st);at!==touch;at+=into){const reach=room+(at-zero)*into*st;if(reach>0)ex[at]=Math.max(ex[at]!,curve*reach*reach/2)}
    }
    from=to;
  }
}

// 엇갈리는 노선 앞뒤의 뾰족한 꼭대기 둥글리기(2026-12-27): 역에서 급히 오르던 길(건물 때문에 기울기 COASTER_DROP 까지)이 엇갈림 쪽 내리막 한도(곧은 기울기 COASTER_GRADE)와
// 만나는 자리는 한 칸 만에 +47° → -20° 로 꺾였다(6호선 삼각지→효창공원앞 · 2호선 홍대입구→신촌). 꼭대기 밑에 들어가는 포물선(굽음 bend /m)까지 깎는다 — 낮추기만 하고,
// 깎이는 자리의 양 끝은 기울기가 이어진다. 한도가 만든 꼭대기(ceil 이 덧높이에서 CREST_NEAR m 안)만 깎고, 건물 위를 지나던 칸이 건물 여유(need) 아래로 내려가면 그 꼭대기는 더 뾰족한 굽음으로
// 다시 본다(여유 clear m 를 통째로 잃어 이미 건물 속이던 칸은 막지 않는다). ex 를 그 자리에서 고친다
export const CREST_BENDS=[.0275,.04,.06,.1],CREST_NEAR=12;   // .0275 = 승강장에서 솟기 시작하는 굽음(COASTER_DROP / 80 m)
export function roundCrests(ex:Float32Array,ceil:ArrayLike<number>,need:ArrayLike<number>,st:number,clear:number):void{
  const last=ex.length-1;
  for(const bend of CREST_BENDS){
    const span=Math.ceil(Math.sqrt(2*Math.max(...ex)/bend)/st),drop=(cells:number)=>bend*(cells*st)**2/2;   // span: 포물선이 가장 높은 꼭대기에서 0 까지 내려오는 칸 수
    const under=new Float32Array(last+1),round=new Float32Array(last+1);
    for(let at=0;at<=last;at++){let low=Infinity;for(let to=Math.max(0,at-span);to<=Math.min(last,at+span);to++)low=Math.min(low,ex[to]!+drop(to-at));under[at]=low}   // at 에 꼭대기를 둔 포물선이 선로 밑에 들어가는 가장 높은 자리
    for(let at=0;at<=last;at++){let high=0;for(let from=Math.max(0,at-span);from<=Math.min(last,at+span);from++)high=Math.max(high,under[from]!-drop(from-at));round[at]=Math.min(ex[at]!,high)}
    const cut=(at:number)=>ex[at]!-round[at]!>.001;
    for(let from=0;from<=last;from++){
      if(!cut(from))continue;
      let to=from,capped=false,clears=true;
      for(;to<=last&&cut(to);to++){capped||=ex[to]!>ceil[to]!-CREST_NEAR;if(ex[to]!>need[to]!-clear&&round[to]!<Math.min(ex[to]!,need[to]!)-.01)clears=false}
      if(capped&&clears)for(let at=from;at<to;at++)ex[at]=round[at]!;
      from=to;
    }
  }
}

// 승강장 위 건물이 만든 헛언덕(2026-12-27): 역 바로 위 건물의 여유는 지킬 수 없다(선로는 승강장에서 상판 위여야 한다) — 그런데도 그 여유를 향해 오르다가 승강장 쪽 한도에 눌려
// 한 칸에 -8° → -48° 로 꺾였다(4호선 평촌→범계 · 범계역 위 140 m 건물). 이렇게 PLATFORM_CREST 넘게 꺾인 역 사이만 승강장 위 여유를 PLATFORM_SHARE 만큼만 친다. 문턱 아래(다음은 합정→홍대입구 39.5°)는 그대로 둔다.
// 0 으로 없애면 역 앞 낮은 건물까지 급히 내려와 다시 꺾인다(절반 16° · 0 이면 32°)
export const PLATFORM_CREST=40*Math.PI/180,PLATFORM_SHARE=.5;
// 한 칸(st m)에 아래로 가장 크게 꺾이는 각도(라디안)
export function sharpestCrest(ex:ArrayLike<number>,st:number):number{
  let most=0,before=Math.atan((ex[1]!-ex[0]!)/st);
  for(let at=1;at<ex.length-1;at++){const after=Math.atan((ex[at+1]!-ex[at]!)/st);most=Math.max(most,before-after);before=after}
  return most;
}

// 루프 벌림(2026-12-27): 한 바퀴의 들어가는 선로와 나오는 선로는 아래쪽에서 같은 땅 자리 · 같은 높이를 지난다(루프 식으로 u ≈ .138 · .862) — 그 자리에서
// 두 선로 가운데가 LOOP_APART m 떨어지게 옆으로 나눠 비킨다. 솟은 레일에서 루프 앞까지 다 비켜 두고, 교차점을 지난 뒤 꼭대기를 넘으며 반대쪽으로 옮기고, 루프를
// 나와서 되돌린다. 옮기는 곳마다 5차 곡선이라 이음 자리(루프 양 끝 · 교차점)에서 비킴의 기울기 · 굽음이 0 이다 — 열차 길이가 땅 거리의 몇 배로 늘어나는 루프 경계에서도 꺾이지 않는다.
export const LOOP_APART=22,LOOP_LEAD=150,LOOP_CROSS=.138;   // APART: 가까이 본 화면(줌 17 이상)의 상판 폭 최대 10.6 m, 줌 16.5 에서 20.4 m + 여유(더 축소하면 상판이 화면 px 굵기라 28 m 넘게 넓어진다 — 거기까지는 벌리지 않는다)
const ease5=(x:number)=>{const u=Math.max(0,Math.min(1,x));return u*u*u*(10-15*u+6*u*u)};
// side: 옆 굽이만으로 교차점에서 이미 벌어진 폭(나오는 쪽 − 들어가는 쪽, m), roomBefore · roomAfter: 루프 앞뒤로 레일이 솟아 있는 길이
export function splitLoop(start:number,end:number,side:number,roomBefore:number,roomAfter:number,turn:number):LoopSplit{
  const extra=Math.max(0,LOOP_APART-Math.abs(side))*(side?Math.sign(side):turn),leadBefore=Math.min(LOOP_LEAD,Math.max(0,roomBefore)),leadAfter=Math.min(LOOP_LEAD,Math.max(0,roomAfter)),room=leadBefore+leadAfter||1;
  return {start,end,before:-extra*leadBefore/room,after:extra*leadAfter/room,leadBefore,leadAfter};   // 자리가 있는 쪽이 더 비킨다 — 양쪽 비탈이 같다
}
export function splitAt(split:LoopSplit,m:number):number{
  const {start,end,before,after,leadBefore,leadAfter}=split;
  if(m<=start)return leadBefore?before*ease5((m-start+leadBefore)/leadBefore):0;
  if(m>=end)return leadAfter?after*ease5((end+leadAfter-m)/leadAfter):0;
  return before+(after-before)*ease5(((m-start)/(end-start)-LOOP_CROSS)/(1-2*LOOP_CROSS));
}

// 옆으로 비키는 방향(2026-12-27): 땅 길은 꺾은선이라 선분이 바뀌는 자리마다 옆 방향이 계단처럼 바뀐다 — 거기에 옆 비킴(최대 백여 m)을 곱하면 선로가 그 자리마다 몇 m 씩
// 건너뛰거나 뒤로 갔다(5호선 오금→방이 루프가 톱니처럼 들쭉날쭉). 칸(st m)마다 땅 길이 나아간 방향을 앞뒤 SIDE_EASE m 로 두 번 고르게 해서 매끈하게 돌린다.
// 값: 칸 i 의 [x, y] 단위 방향(lo → hi)을 차례로
export const SIDE_EASE=90;
export function easeHeadings(pts:readonly {x:number;y:number}[],st:number):Float64Array{   // pts: 땅 길 위 st m 마다의 점 n + 1개
  const n=pts.length-1,reach=Math.max(1,Math.round(SIDE_EASE/st)),out=new Float64Array(2*(n+1));
  for(let axis=0;axis<2;axis++){
    const value=(i:number)=>axis?pts[i]!.y:pts[i]!.x;
    let row=Float64Array.from({length:n+1},(_,i)=>{const a=Math.max(0,i-1),b=Math.min(n,i+1);return (value(b)-value(a))/(b-a)});
    for(let pass=0;pass<2;pass++){const sum=new Float64Array(n+2);for(let i=0;i<=n;i++)sum[i+1]=sum[i]!+row[i]!;
      row=row.map((_,i)=>{const a=Math.max(0,i-reach),b=Math.min(n,i+reach);return (sum[b+1]!-sum[a]!)/(b+1-a)})}
    for(let i=0;i<=n;i++)out[2*i+axis]=row[i]!;
  }
  for(let i=0;i<=n;i++){const l=Math.hypot(out[2*i]!,out[2*i+1]!)||1;out[2*i]!/=l;out[2*i+1]!/=l}
  return out;
}

// ── 건물 위로 넘는 봉우리(2026-12-28) ──
// 화면에 서는 건물(국토부 + OSM)을 뚫던 자리만 덧높이를 봉우리로 올린다. 자리 목록 coaster_over.json 은 tools/coaster_over/make.mjs 가 만든다 — 손으로 고치지 않는다.
// 언덕을 정하는 coaster_buildings.bin 은 OSM 만이라 국토부에만 있는 건물을 모른다. 그것을 다시 만들면 뚫지 않던 언덕의 모양까지 바뀌어, 뚫는 자리만 따로 적는다.
export interface OverSpot { from:number; to:number; top:number }   // m(lo → hi) · 건물 꼭대기 m
export interface OverEdge { length:number; spots:OverSpot[] }
// 받은 JSON 을 읽는다: 모양이 다른 역 사이는 빼고, 통째로 다르면 빈 목록(그러면 선로는 봉우리 없이 전과 같다)
export function readOver(data:unknown):Map<string, OverEdge>{
  const out=new Map<string, OverEdge>(),edges=(data as {edges?:unknown}|null)?.edges;
  if(!edges||typeof edges!=='object')return out;
  for(const [id,edge] of Object.entries(edges as Record<string, {L?:unknown;at?:unknown}|null>)){
    if(typeof edge?.L!=='number'||!Array.isArray(edge.at))continue;
    const spots:OverSpot[]=[];
    for(const spot of edge.at as unknown[]){
      if(!Array.isArray(spot)||spot.length!==3||!spot.every(Number.isFinite))continue;
      const [from,to,top]=spot as [number, number, number];if(from<=to)spots.push({from,to,top})}
    if(spots.length)out.set(id,{length:edge.L,spots});
  }
  return out;
}
// 봉우리의 굽음(1/m) — 완만한 것부터 자리에 들어가는 첫 값. 건물 앞뒤로 OVER_EDGE m 까지는 꼭대기 높이 그대로
export const OVER_BENDS=[.0117,.018,.0275],OVER_EDGE=8;
// 높이 height m 를 다 내려오는 데 드는 거리 m: 굽음 bend 로 둥글게 시작 · 끝나고 그 사이는 기울기 grade
export const bumpRun=(height:number,grade:number,bend:number):number=>height>=grade*grade/bend?height/grade+grade/bend:2*Math.sqrt(height/bend);
// 꼭대기 끝에서 x m 떨어진 자리의 높이(앞 · 뒤 반이 대칭)
export function bumpAt(height:number,x:number,grade:number,bend:number):number{
  const run=bumpRun(height,grade,bend);if(x<=0)return height;if(x>=run)return 0;
  const drop=(far:number)=>far<=grade/bend?bend*far*far/2:grade*far-grade*grade/(2*bend);
  return x<=run/2?height-drop(x):drop(run-x);
}
// 거리 room m 안에서 다 내려올 수 있는 가장 높은 봉우리 m(bumpRun 의 거꾸로)
const highestIn=(room:number,grade:number,bend:number):number=>room>=2*grade/bend?grade*room-grade*grade/bend:bend*room*room/4;
// 이웃한 봉우리 · 언덕 사이의 뾰족한 골을 메운다: 굽음 bend 의 포물선이 들어가지 못하는 골만 올린다(값이 낮아지는 칸은 없다)
function fillValleys(row:Float32Array,st:number,bend:number):Float32Array{
  const last=row.length-1,span=Math.ceil(Math.sqrt(2*Math.max(...row)/bend)/st),lift=(cells:number)=>bend*(cells*st)**2/2,high=new Float32Array(last+1);
  for(let at=0;at<=last;at++)for(let near=Math.max(0,at-span);near<=Math.min(last,at+span);near++)high[at]=Math.max(high[at]!,row[near]!-lift(near-at));
  return row.map((_,at)=>{let low=Infinity;for(let near=Math.max(0,at-span);near<=Math.min(last,at+span);near++)low=Math.min(low,high[near]!+lift(near-at));return low});
}
// wants 의 자리마다(height = 상판에서 넘어야 할 높이 m) 봉우리를 얹는다. 상판 위여야 하는 자리(deckBefore · deckAfter 가 0 — 승강장 · 엇갈리는 노선)까지
// 다 내려올 수 없는 건물은 올리지 않는다 — least(적어도 올려야 할 높이 m)를 준 자리만 여유를 줄여, 들어가는 만큼 낮게라도 얹는다. ex 를 그 자리에서 고치고 올린 수를 준다
export function raiseOver(ex:Float32Array,wants:readonly {from:number;to:number;height:number;least?:number}[],deckBefore:ArrayLike<number>,deckAfter:ArrayLike<number>,st:number,grade:number):number{
  const last=ex.length-1,top=new Float32Array(last+1);let raised=0;
  for(const {from,to,height:full,least} of wants){
    let height=full,first=Math.max(0,Math.floor((from-OVER_EDGE)/st)),end=Math.min(last,Math.ceil((to+OVER_EDGE)/st));
    if(!(height>0)||first>end)continue;
    let room=Math.min(deckBefore[first]!,deckAfter[end]!),bend=OVER_BENDS.find(value=>bumpRun(height,grade,value)<=room);
    if(!bend&&least!==undefined){
      first=Math.max(0,Math.floor(from/st));end=Math.min(last,Math.ceil(to/st));room=Math.min(deckBefore[first]!,deckAfter[end]!);
      const steep=OVER_BENDS.at(-1)!;height=Math.min(full,highestIn(room,grade,steep));if(height>=least)bend=steep}
    let free=true;for(let at=first;at<=end;at++)if(!deckBefore[at]||!deckAfter[at])free=false;
    if(!free||!bend)continue;
    raised++;const reach=Math.ceil(bumpRun(height,grade,bend)/st);
    for(let at=Math.max(0,first-reach);at<=Math.min(last,end+reach);at++)top[at]=Math.max(top[at]!,bumpAt(height,Math.max(first-at,at-end,0)*st,grade,bend));
  }
  if(!raised)return 0;
  // 원래 언덕의 골은 그대로 둔다: 봉우리를 얹어서 달라진 몫만 더한다
  const bend=OVER_BENDS.at(-1)!,both=fillValleys(ex.map((value,at)=>Math.max(value,top[at]!)),st,bend),was=fillValleys(ex,st,bend);
  for(let at=0;at<=last;at++)if(deckBefore[at]&&deckAfter[at])ex[at]=ex[at]!+Math.max(0,both[at]!-was[at]!);
  return raised;
}
type V3 = [number, number, number];   // 3차원 방향(메르카토르 x · y · 높이)
// 본체가 넘기는 것(이 파일이 쓰는 칸만)
export interface CoasterGeometryDeps {
  maplibregl:{ MercatorCoordinate:typeof MercatorCoordinate };
  paths:LinePaths; byId:Map<number, MapStation>; cityViaduct:CityViaduct; edgeGeom:EdgeCache;
  geom:(line:string, a:number, b:number)=>EdgeGeom; cityGeom:(line:string, a:number, b:number)=>EdgeGeom;
  withCum:(pts:PathPt[])=>EdgeGeom; metresBetween:(a:number[], b:number[])=>number; smooth:(x:number)=>number; onFresh:()=>void;
}
// 타워 코스(손으로 고른 역 사이): 감아 오를 건물 at · 고리 반지름 R · 바퀴 수 · 오를 높이 top · 실제 선로로 돌아갈 곳 off(m)
interface TowerCourse { line:string; lo:number; hi:number; at:[number, number]; tower:number; R:number; turns:number; top:number; off:number }
// 엇갈림 찾기: 역 사이 하나(e)와 그 위 10 m 마다의 점(q)
interface CrossEdge { line:string; lo:number; hi:number; k:string; r:number; mu:number }
interface CrossPt { e:CrossEdge; s:number; x:number; y:number; fx:number; fy:number }
// 줄 따라 건물 높이(coaster_buildings.bin): 32×32 칸 묶음 blocks, 칸 크기 C · 가로 칸 수 W(받기 전 · 실패면 blocks 만)
interface CoasterBuildings { blocks:Map<number, Uint16Array>; towers:unknown[]; x0?:number; y0?:number; C?:number; W?:number }
export function createCoasterGeometry({maplibregl,paths,byId,cityViaduct,edgeGeom,geom,cityGeom,withCum,metresBetween,smooth,onFresh}:CoasterGeometryDeps){
  // 롤러코스터 경로: 심시티 고가와 같은 도로 맞춤 경로(cityGeom) 위를 달린다 — 고가에서 솟는 구간도 그 위로만 오르내린다
  // (2026-10-05 덕배: 롤코도 고가화). 롯데월드타워를 감아 오르는 타워 코스만 제 길(towerPath)로 간다.
  function coasterPath(line:string,a:number,b:number){
    const lo=Math.min(a,b),hi=Math.max(a,b),T=towerCourse(line,lo,hi);if(!T)return cityGeom(line,lo,hi);
    const id=`c:${line}:${lo}:${hi}`;let g=edgeGeom.get(id) as EdgeGeom|undefined;if(g)return g;
    g=towerPath(T,cityGeom(line,lo,hi));edgeGeom.set(id,g);return g;
  }
  const corrRank=()=>corrRanks??=new Map(Object.keys(paths).sort((a,b)=>a.localeCompare(b,'ko')).map((l,i)=>[l,i]));let corrRanks:Map<string, number>|null=null;   // the lines in name order (localeCompare per sample took 0.3 s)
  const COASTER_H=110,COASTER_LOW=18,COASTER_FLAT=110,COASTER_RISE=160;   // m: the tallest and lowest tops; flat this far either side of a station; climb over this
  const hash=(a:number,b:number,c=0)=>{let x=Math.imul(a^0x9e3779b9,0x85ebca6b)^Math.imul(b+0x6b43a9b5,0xc2b2ae35)^Math.imul(c+0x27d4eb2f,0x165667b1);x^=x>>>15;x=Math.imul(x,0x2c1b3c6d);x^=x>>>12;return (x>>>0)/4294967296};   // 0..1, the same every time
  // The frame across (R) and up (U) of a track or car going along F, from the flat right r, turned by roll about F.
  const rolled=(r:readonly number[],F:readonly number[],roll:number):[V3,V3]=>{const d=r[0]!*F[0]!+r[1]!*F[1]!;let R=[r[0]!-d*F[0]!,r[1]!-d*F[1]!,-d*F[2]!];const l=Math.hypot(...R)||1;R=R.map(c=>c/l);
    const U=[F[1]!*R[2]!-F[2]!*R[1]!,F[2]!*R[0]!-F[0]!*R[2]!,F[0]!*R[1]!-F[1]!*R[0]!];if(!roll)return [R,U] as [V3,V3];const c=Math.cos(roll),s=Math.sin(roll);
    return [[c*R[0]!-s*U[0]!,c*R[1]!-s*U[1]!,c*R[2]!-s*U[2]!],[c*U[0]!+s*R[0]!,c*U[1]!+s*R[1]!,c*U[2]!+s*R[2]!]]};
  const INV_GAP=2500,INV_LOOP=.3,INV_CORK=.25;   // 2026-10-05: 고가 위 롤코에선 솟는 곳이 드물게(2500 → 8000 m) · 2026-10-06 덕배: 더 활발하게 다시 2500 m
  let invMap:Map<string, string>|null=null;
  function inversion(lo:number,hi:number){
    if(!invMap){invMap=new Map();
      for(const chunks of Object.values(paths))for(const ids of chunks){let since=INV_GAP;
        for(let i=1;i<ids.length;i++){const a=Math.min(ids[i-1]!,ids[i]!),b=Math.max(ids[i-1]!,ids[i]!),k=a+':'+b,A=byId.get(a),B=byId.get(b);if(!A||!B)continue;
          const L=metresBetween([A.lon,A.lat],[B.lon,B.lat]);
          if(!invMap.has(k)){let pick='';if(since+L/2>=INV_GAP&&!towerEdge(a,b))pick=hash(a,b,1)<INV_LOOP?'loop':hash(a,b,3)<INV_CORK?'cork':'';invMap.set(k,pick)}
          since=invMap.get(k)?L/2:since+L}}}
    return invMap.get(lo+':'+hi)||'';
  }
  // A long edge (≥ LOOP_MIN) picked for it (inversion) turns a loop at its middle: over D of ground the train's ground
  // point runs a prolate trochoid (on, back under itself at the top, on) while it climbs a circle of radius R,
  // R = 45..100 m by edge, D = R·LOOP_DR.
  const LOOP_DR=80/38,LOOP_MIN=800;   // m
  const loopD=(L:number,lo:number,hi:number,line:string)=>{if(L<LOOP_MIN||inversion(lo,hi)!=='loop')return 0;const D=(45+55*hash(lo,hi,2))*LOOP_DR;return L>=D*4&&!crossedNear(line,lo,hi,L/2-D/2-40,L/2+D/2+40)?D:0};   // 다른 노선과 엇갈리는 곳에는 루프를 두지 않음(그곳은 고가 높이)   // m of ground, 0: none
  // An edge (≥ 700 m) picked for it (inversion) turns a corkscrew (as 88열차): over D of ground (200–250 m a turn: shorter, a car spanned a
  // quarter turn and looked wrung) the cars roll once or twice about their own middle (θ, eased in and out) and the rails
  // wind round them (CORK_HEART: the shaders turn both about a line half a body up). Off the loop, clear of the climbs at
  // either end. [start m from lo, D m, turns] or null.
  const corkOf=(L:number,lo:number,hi:number,line:string):[number, number, number]|null=>{
    if(L<700||inversion(lo,hi)!=='cork')return null;const T=hash(lo,hi,4)<.3?2:1,D=(200+50*hash(lo,hi,5))*T,end=COASTER_FLAT+COASTER_RISE,LD=loopD(L,lo,hi,line);
    const ok=(c:number)=>c-D/2>=end&&c+D/2<=L-end&&(!LD||Math.abs(c-L/2)>=LD/2+D/2+30)&&!crossedNear(line,lo,hi,c-D/2-40,c+D/2+40);
    const want=LD?(hash(lo,hi,6)<.5?.27:.73)*L:(.35+.3*hash(lo,hi,6))*L;
    for(const c of [want,L-want,.25*L,.75*L,.5*L])if(ok(c))return [c-D/2,D,T];return null};
  const CORK_HEART=.34;   // × body px: the corkscrew's axis above the rails, the cars' middle (their height is .68 body)
  // roll at u (0..1) of the way through: a steady rate with 15 % ramps at either end (eased all the way, the middle turned
  // twice as fast and wrung the cars there)
  const corkTheta=(u:number,T:number)=>{const e=.15,f=u<e?u*u/(2*e):u>1-e?1-e-(1-u)*(1-u)/(2*e):u-e/2;return 2*Math.PI*T*f/(1-e)};
  // [ground distance, height] (mercator units, lo→hi) where the track is at distance s along that line's edge
  // The hills alone, m at s (mercator) along an edge of length L m: knots at irregular spacing (a top or a dip every
  // ~375 m: at ~190 m the track rippled all the way), tops and dips alternating, each its own height; eased from knot to knot
  function hillsAt(lo:number,hi:number,L:number,k:number){
    const d=Math.min(k,1-k)*L,env=smooth(Math.max(0,Math.min(1,(d-COASTER_FLAT)/COASTER_RISE)));if(!env)return 0;
    const n=Math.max(1,Math.round(L/750)),m=2*n+1,x=k*m,j=Math.min(m-1,Math.floor(x));
    const knot=(i:number)=>{if(i<=0||i>=m)return i<=0?0:1;return (i+(hash(lo,hi,10+i)-.5)*.6)/m},hk=(i:number)=>{const r=hash(lo,hi,40+i);
      return i%2?COASTER_LOW+(COASTER_H-COASTER_LOW)*r*r*.35:COASTER_LOW+(COASTER_H-COASTER_LOW)*(.25+.75*r)};   // odd: dips, low; even: tops, any height
    let a=j;while(a>0&&knot(a)>k)a--;while(a<m-1&&knot(a+1)<=k)a++;const u=(k-knot(a))/((knot(a+1)-knot(a))||1);
    return env*(hk(a)+(hk(a+1)-hk(a))*smooth(Math.max(0,Math.min(1,u))));
  }
  // Tower courses: on an edge running by a very tall building the track leaves the platform, swings round onto a ring
  // about the tower and climbs it turn after turn to near its top, then comes off the ring and drops the long way down
  // to the far station. Chosen by hand (the station has to leave room); lo → hi is the way up.
  const TOWER_COURSES:TowerCourse[]=[{line:'8호선',lo:24,hi:465,at:[127.102659,37.512537],tower:68,R:150,turns:5,top:440,off:800}];   // 잠실 → 석촌, 롯데월드타워 (555 m)
  const towerCourse=(line:string,lo:number,hi:number)=>TOWER_COURSES.find(c=>c.line===line&&c.lo===lo&&c.hi===hi);
  const towerEdge=(lo:number,hi:number)=>TOWER_COURSES.some(c=>c.lo===lo&&c.hi===hi);   // no loop or corkscrew there
  // Its ground path: the real track through the platform; then steered (turning at most 1/35 m) onto the ring of radius R
  // round the tower, the way the track already passes it; `turns` and a bit round it, leaving where the ring heads best
  // for the point `off` m along the real track; a cubic from there onto the real track, and on to the far station.
  // spiral: {a, r0, r1, b} in mercator along it — off the platform, on and off the ring, back on the real track.
  function towerPath(C:TowerCourse,g0:EdgeGeom){
    const mu=g0.pts[0]!.meterInMercatorCoordinateUnits(),T=maplibregl.MercatorCoordinate.fromLngLat(C.at),R=C.R*mu,ds=2*mu;
    const at=(s:number)=>{let i=1;while(i<g0.pts.length-1&&g0.cum[i]!<s)i++;const P=g0.pts[i-1]!,Q=g0.pts[i]!,l=(g0.cum[i]!-g0.cum[i-1]!)||1,u=Math.max(0,Math.min(1,(s-g0.cum[i-1]!)/l));return {x:P.x+(Q.x-P.x)*u,y:P.y+(Q.y-P.y)*u,fx:(Q.x-P.x)/l,fy:(Q.y-P.y)/l,i}};
    const sA=(COASTER_FLAT+10)*mu,sB=Math.min(C.off*mu,g0.total-(COASTER_FLAT+300)*mu),A=at(sA),B=at(sB),pts:{x:number;y:number;meterInMercatorCoordinateUnits?:()=>number}[]=[];
    for(let i=0;i<A.i;i++)pts.push({x:g0.pts[i]!.x,y:g0.pts[i]!.y});pts.push({x:A.x,y:A.y});
    const sg=Math.sign((A.x-T.x)*A.fy-(A.y-T.y)*A.fx)||1;   // the way round it the track already goes
    let x=A.x,y=A.y,hd=Math.atan2(A.fy,A.fx);const turn=ds/(35*mu);
    for(let k=0;k<3000;k++){const ex=x-T.x,ey=y-T.y,r=Math.hypot(ex,ey),e=[ex/r,ey/r],tau=[-sg*e[1]!,sg*e[0]!],w=2*(R-r)/R;
      const want=Math.atan2(tau[1]!+w*e[1]!,tau[0]!+w*e[0]!);let d=want-hd;d=Math.atan2(Math.sin(d),Math.cos(d));
      if(Math.abs(r-R)<.5*mu&&Math.abs(Math.atan2(Math.sin(Math.atan2(tau[1]!,tau[0]!)-hd),Math.cos(Math.atan2(tau[1]!,tau[0]!)-hd)))<.03)break;
      hd+=Math.max(-turn,Math.min(turn,d));x+=Math.cos(hd)*ds;y+=Math.sin(hd)*ds;pts.push({x,y})}
    const r0=pts.length-1;let f0=Math.atan2(y-T.y,x-T.x);
    // leave where the ring's heading points best at B
    let fx=f0,best=-2;for(let k=0;k<360;k++){const f=f0+sg*k/360*2*Math.PI,P=[T.x+R*Math.cos(f),T.y+R*Math.sin(f)],t=[-sg*Math.sin(f),sg*Math.cos(f)],v=[B.x-P[0]!,B.y-P[1]!],l=Math.hypot(...v);const sc=(t[0]!*v[0]!+t[1]!*v[1]!)/l;if(sc>best){best=sc;fx=f}}
    const sweep=2*Math.PI*C.turns+Math.abs(fx-f0),m=Math.ceil(sweep*R/ds);
    for(let k=1;k<=m;k++){const f=f0+sg*sweep*k/m;pts.push({x:T.x+R*Math.cos(f),y:T.y+R*Math.sin(f)})}
    const r1=pts.length-1,P=pts[r1]!,tx=-sg*Math.sin(f0+sg*sweep),ty=sg*Math.cos(f0+sg*sweep),D=Math.hypot(B.x-P.x,B.y-P.y),hl=.4*D,nb=Math.ceil(1.6*D/ds);
    const c1=[P.x+tx*hl,P.y+ty*hl],c2=[B.x-B.fx*hl,B.y-B.fy*hl];
    for(let k=1;k<=nb;k++){const u=k/nb,v=1-u;pts.push({x:v*v*v*P.x+3*v*v*u*c1[0]!+3*v*u*u*c2[0]!+u*u*u*B.x,y:v*v*v*P.y+3*v*v*u*c1[1]!+3*v*u*u*c2[1]!+u*u*u*B.y})}
    const b=pts.length-1;for(let i=B.i;i<g0.pts.length;i++)pts.push({x:g0.pts[i]!.x,y:g0.pts[i]!.y});
    for(const q of pts)q.meterInMercatorCoordinateUnits=()=>mu;
    const g=withCum(pts as PathPt[]),aI=A.i;g.spiral={a:g.cum[aI]!,r0:g.cum[r0]!,r1:g.cum[r1]!,b:g.cum[b]!,T,tower:C.tower,top:C.top};return g;
  }
  // Building heights along the lines (pipeline/build_coaster_buildings.py: a sparse 20 m grid in web mercator), loaded
  // when the 롤러코스터 first turns on; the courses wait for it, so they never change under a running train.
  let coasterOver=new Map<string, OverEdge>();   // 봉우리를 얹을 자리(coaster_over.json) — 없거나 못 읽으면 비어 있다
  let coasterBld:CoasterBuildings|null=null,coasterBldLoad:Promise<void>|null=null;
  function loadCoasterBuildings(){
    return coasterBldLoad??=Promise.all([fetch(serverUrl('./coaster_buildings.bin'),{cache:'no-cache'}).then(r=>r.ok?r.arrayBuffer():null),fetch(serverUrl('./coaster_towers.json'),{cache:'no-cache'}).then(r=>r.ok?r.json():[]),
      fetch('./coaster_over.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null)]).then(([buf,towers,over])=>{coasterOver=readOver(over);
      const B:CoasterBuildings={blocks:new Map(),towers:towers||[]};
      if(buf&&new TextDecoder().decode(new Uint8Array(buf,0,4))==='CBLD'){const v=new DataView(buf);
        Object.assign(B,{x0:v.getFloat64(8,true),y0:v.getFloat64(16,true),C:v.getFloat64(24,true),W:v.getUint32(32,true)});const n=v.getUint32(40,true);
        for(let i=0;i<n;i++){const c=v.getUint32(44+4*i,true),h=v.getUint16(44+4*n+2*i,true),ix=c%B.W!,iy=(c-ix)/B.W!,key=(iy>>5)*65536+(ix>>5);   // 32×32-cell blocks
          let blk=B.blocks.get(key);if(!blk)B.blocks.set(key,blk=new Uint16Array(1024));blk[(iy&31)*32+(ix&31)]=h}}
      coasterBld=B}).catch(()=>{coasterBld={blocks:new Map(),towers:[]}});
  }
  // the tallest building (m) over the 20 m cell at mercator x,y and its eight neighbours (the track's width and some)
  function buildingNear(x:number,y:number){
    const B=coasterBld;if(!B?.W)return 0;const cx=Math.floor((x-B.x0!)/B.C!),cy=Math.floor((y-B.y0!)/B.C!);let h=0;
    for(let iy=cy-1;iy<=cy+1;iy++)for(let ix=cx-1;ix<=cx+1;ix++){if(ix<0||iy<0)continue;const blk=B.blocks.get((iy>>5)*65536+(ix>>5));if(blk){const v=blk[(iy&31)*32+(ix&31)]!;if(v>h)h=v}}
    return h;
  }
  // 선로 자리에서 reach(mercator) 안에 칸 가운데가 드는 건물만 — 선로와 실제로 겹치는 건물(옆으로 비켜 선 건물은 뺀다). 자료가 20 m 칸이라
  // 「겹친다」는 COASTER_OVER m 안으로 본다(실물 선로 반폭 약 6 m + 옆 여유 5 m + 칸 반 대각선 14 m)
  function buildingOver(x:number,y:number,reach:number){
    const B=coasterBld;if(!B?.W)return 0;const cell=B.C!,span=Math.ceil(reach/cell),cx=Math.floor((x-B.x0!)/cell),cy=Math.floor((y-B.y0!)/cell);let h=0;
    for(let iy=cy-span;iy<=cy+span;iy++)for(let ix=cx-span;ix<=cx+span;ix++){if(ix<0||iy<0)continue;const blk=B.blocks.get((iy>>5)*65536+(ix>>5));if(!blk)continue;
      const v=blk[(iy&31)*32+(ix&31)]!;if(v>h&&Math.hypot(B.x0!+(ix+.5)*cell-x,B.y0!+(iy+.5)*cell-y)<=reach)h=v}
    return h;
  }
  // An edge's heights, every 10 m of s, over the 심시티 고가 (2026-10-05 덕배: 롤코도 고가화): the base is the viaduct's rail
  // height there (cityViaduct.heightAt: the stations' levels and the ramps between), and only on some edges (riseEdge) the
  // track leaves the deck: the hills, raised to clear the buildings (8 m over the tallest within ~30 m) with ramps of at most
  // COASTER_GRADE, smoothed; level with the deck through the platforms (COASTER_FLAT), climbing from there at COASTER_GRADE
  // at most. Where it crosses another line it comes back down to the deck (the viaduct's levels keep the two apart). Metres.
  const COASTER_GRADE=.7,COASTER_DROP=2.2,COASTER_CLEAR=8,COASTER_OVER=25;
  // 덧높이가 붙는(고가를 떠나는) 역 사이: RISE_MIN m 이상인 것 가운데 RISE_SHARE 몫과 루프 · 코르크스크루가 뽑힌 곳, 타워 코스
  const RISE_MIN=600,RISE_SHARE=.35,RISE_EPS=.4;   // 2026-10-06 덕배: 더 활발하게(10 → 35 %)
  const riseEdge=(line:string,lo:number,hi:number,L:number)=>!!towerCourse(line,lo,hi)||L>=RISE_MIN&&(hash(lo,hi,20)<RISE_SHARE||!!inversion(lo,hi));
  // Lines crossing on the coaster: where two lines' tracks cross (within CROSS_NEAR m, not side by side), both stay on the
  // deck there (no hill, loop or corkscrew within CROSS_NEAR m and the ramps either side).
  // crossings(): per edge, the metres along it (lo → hi) where another line crosses, built once.
  const CROSS_NEAR=35;let crossIdx:Map<string, number[]>|null=null;
  function crossings(){
    if(crossIdx)return crossIdx;crossIdx=new Map();const R=corrRank(),cells=new Map<string, CrossPt[]>(),seen=new Set<string>(),all:CrossPt[]=[];let cell=0;
    for(const [line,chunks] of Object.entries(paths))for(const ids of chunks)for(let i=1;i<ids.length;i++){
      const lo=Math.min(ids[i-1]!,ids[i]!),hi=Math.max(ids[i-1]!,ids[i]!),k=`${line}:${lo}:${hi}`;if(seen.has(k)||!byId.has(lo)||!byId.has(hi)||towerCourse(line,lo,hi))continue;seen.add(k);
      const g=coasterPath(line,lo,hi),mu=g.pts[0]!.meterInMercatorCoordinateUnits();cell||=2*CROSS_NEAR*mu;const e:CrossEdge={line,lo,hi,k,r:R.get(line)??0,mu};let j=1;
      for(let s=0;s<=g.total;s+=10*mu){while(j<g.pts.length-1&&g.cum[j]!<s)j++;const A=g.pts[j-1]!,B=g.pts[j]!,l=Math.hypot(B.x-A.x,B.y-A.y)||1,u=Math.max(0,Math.min(1,(s-g.cum[j-1]!)/((g.cum[j]!-g.cum[j-1]!)||1)));
        const q:CrossPt={e,s,x:A.x+(B.x-A.x)*u,y:A.y+(B.y-A.y)*u,fx:(B.x-A.x)/l,fy:(B.y-A.y)/l},c=Math.floor(q.x/cell)+','+Math.floor(q.y/cell);
        if(!cells.has(c))cells.set(c,[]);cells.get(c)!.push(q);all.push(q)}}
    // nearest pair per (edge, other edge, ~100 m stretch); each pair once, then marked on both edges
    const best=new Map<string, {d:number;q:CrossPt;o:CrossPt}>();
    for(const q of all){const ix=Math.floor(q.x/cell),iy=Math.floor(q.y/cell);
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const o of cells.get((ix+dx)+','+(iy+dy))||[]){
        if(o.e.line===q.e.line||o.e.r>q.e.r||o.e.r===q.e.r&&o.e.k>q.e.k)continue;   // q's edge is the later one
        if(Math.abs(q.fx*o.fx+q.fy*o.fy)>.9)continue;   // side by side: each on its own lane
        const d=Math.hypot(q.x-o.x,q.y-o.y);if(d>cell/2)continue;const key=q.e.k+'|'+o.e.k+'|'+Math.round(o.s/(cell*1.5));
        const b=best.get(key);if(!b||d<b.d)best.set(key,{d,q,o})}}
    const add=(k:string,m:number)=>{if(!crossIdx!.has(k))crossIdx!.set(k,[]);crossIdx!.get(k)!.push(m)};
    for(const {q,o} of best.values()){add(q.e.k,q.s/q.e.mu);add(o.e.k,o.s/o.e.mu)}
    return crossIdx;
  }
  // is another line crossing this edge between a and b metres along it (lo → hi)
  const crossedNear=(line:string,lo:number,hi:number,a:number,b:number)=>!!line&&(crossings().get(`${line}:${lo}:${hi}`)||[]).some(m=>m>=a&&m<=b);
  // The viaduct's levels arrive with the station rectangles (and change if they do): the heights built on them are rebuilt then.
  let coasterLevels=-1;const riseCache=new Map<string, [number, number][]>();
  function coasterFresh(){
    cityViaduct.levelsOf();const v=cityViaduct.levelsVersion;if(v===coasterLevels)return;coasterLevels=v;
    for(const k of [...edgeGeom.keys()])if(k.startsWith('h:'))edgeGeom.delete(k);riseCache.clear();onFresh();
  }
  // 2026-10-06 덕배(롤코 더 활발하게 2단계): 고가를 떠나 솟은 구간에서는 옆으로도 크게 휘고 출렁인다 — 고가화 전 롤코 길(4899978 에서 뺀
  // 굽이 · 출렁임)을 솟은 곳에만 되살린 것. 모양은 역 사이마다 고정(줄 · 역 해시): 3차 곡선 한 굽이(역 사이의 SWAY_BEND[0] 몫,
  // 최대 SWAY_BEND[1] m — 넷 중 하나는 거의 곧게) 위에 1~3번 출렁임(SWAY_WAVE, SWAY_WAVE_M m 마다 하나까지). 실제 비킴은 profile 의 sw
  // (덧높이 SWAY_UP m 에서 다 비킴, 역 · 다른 노선과 엇갈리는 곳 · 고가 위로 SWAY_EASE m 에 걸쳐 0 으로)를 곱한 값. 타워 코스는 빼요.
  const SWAY_BEND=[.15,100],SWAY_WAVE=[.07,35],SWAY_WAVE_M=450,SWAY_UP=20,SWAY_EASE=120;
  function swayOf(line:string,lo:number,hi:number,L:number){
    let ls=0;for(const ch of line)ls=Math.imul(ls,31)+ch.charCodeAt(0)|0;const r=(i:number)=>hash(lo^ls,hi,100+i);
    const amp=Math.min(SWAY_BEND[0]!*L,SWAY_BEND[1]!)*(r(0)<.25?.25:.5+.5*r(1)),o1=(r(2)*2-1)*amp,o2=(r(3)<.5?-1:1)*(.3+.7*r(4))*amp*(r(5)<.5?1:-Math.sign(o1)||1);
    const sway=Math.min(SWAY_WAVE[0]!*L,SWAY_WAVE[1]!)*r(6),waves=Math.max(1,Math.min(1+(r(7)*3|0),Math.floor(L/SWAY_WAVE_M))),ph=r(8)*6.283;
    return (m:number)=>{const u=Math.max(0,Math.min(1,m/L)),v=1-u;return 3*v*v*u*o1+3*v*u*u*o2+sway*Math.sin(2*Math.PI*waves*u+ph)*Math.sin(Math.PI*u)};   // m 옆(lo→hi 오른쪽 +), m 은 lo 에서 m
  }
  // 땅 길을 n 칸으로 고르게 나눈 점 n + 1개
  function groundPoints(g:EdgeGeom,n:number){
    let j=1;return Array.from({length:n+1},(_,i)=>{const s=g.total*i/n;while(j<g.pts.length-1&&g.cum[j]!<s)j++;const A=g.pts[j-1]!,B=g.pts[j]!,u=Math.max(0,Math.min(1,(s-g.cum[j-1]!)/((g.cum[j]!-g.cum[j-1]!)||1)));
      return {x:A.x+(B.x-A.x)*u,y:A.y+(B.y-A.y)*u}});
  }
  const OVER_LENGTH=20;   // 목록을 만들 때와 역 사이 길이가 이만큼(m) 달라졌으면 길이 바뀐 것이라 봉우리를 얹지 않는다
  // 여유를 줄여서라도 넘는 역 사이. 손으로 고른다: 모든 역 사이에 적용하면 그대로 두기로 한 다른 선로 11~13곳의 모양까지 바뀐다(2026-12-28 잼).
  //  4호선:5:13(동대문 ↔ 동대문역사문화공원) — DDP 지붕 끝이 2호선과 엇갈리는 구역(앞뒤 CROSS_NEAR m)에 걸려 봉우리가 통째로 빠졌다. 4호선이 위(18.4 m)로,
  //  2호선이 아래(11.3 m)로 지나 더 올려도 부딪히지 않으니 그 구역을 보지 않는다 — 다른 역 사이를 넣을 땐 엇갈리는 노선보다 위인지 먼저 본다
  const OVER_LOW=new Set(['4호선:5:13']),OVER_DECK=2;   // OVER_DECK: 상판 두께 1.8 m 를 넘는 값 — 이만큼도 지붕 위로 못 올리면 올리지 않는다
  // 상판 위여야 하는 자리(승강장 평평한 구간 · 엇갈리는 노선 구역 — crossed 가 false 면 승강장만)에서 떨어진 거리 m — 앞쪽 · 뒤쪽
  function deckGaps(line:string,lo:number,hi:number,n:number,st:number,crossed=true){
    const flat=new Uint8Array(n+1),deckBefore=new Float32Array(n+1),deckAfter=new Float32Array(n+1);
    if(crossed)for(const m of crossings().get(`${line}:${lo}:${hi}`)||[])flat.fill(1,Math.max(0,Math.floor((m-CROSS_NEAR)/st)),Math.min(n,Math.ceil((m+CROSS_NEAR)/st))+1);
    let gap=Infinity;for(let i=0;i<=n;i++){gap=flat[i]?0:gap+st;deckBefore[i]=Math.max(0,Math.min(gap,i*st-COASTER_FLAT))}
    gap=Infinity;for(let i=n;i>=0;i--){gap=flat[i]?0:gap+st;deckAfter[i]=Math.max(0,Math.min(gap,(n-i)*st-COASTER_FLAT))}
    return {deckBefore,deckAfter};
  }
  function coasterProfile(line:string,lo:number,hi:number):CoasterProfile{
    coasterFresh();const id=`h:${line}:${lo}:${hi}`;let P=edgeGeom.get(id) as CoasterProfile|undefined;if(P)return P;
    const g=geom(line,lo,hi),mu=g.pts[0]!.meterInMercatorCoordinateUnits(),L=g.total/mu,n=Math.max(2,Math.ceil(L/10)),st=L/n,base=new Float32Array(n+1),ex=new Float32Array(n+1),rise=riseEdge(line,lo,hi,L);
    for(let i=0;i<=n;i++)base[i]=cityViaduct.heightAt(line,lo,hi,i/n);
    const SW=rise&&!g.spiral?swayOf(line,lo,hi,L):null;let sw:Float32Array|null=null;
    const side=SW?easeHeadings(groundPoints(g,n),st):null;
    if(rise){
      const need=new Float32Array(n+1),over=new Float32Array(n+1),h=new Float32Array(n+1),reach=COASTER_OVER*mu;
      let j=1;for(let i=0;i<=n;i++){const s=g.total*i/n;while(j<g.pts.length-1&&g.cum[j]!<s)j++;const A=g.pts[j-1]!,B=g.pts[j]!,u=Math.max(0,Math.min(1,(s-g.cum[j-1]!)/((g.cum[j]!-g.cum[j-1]!)||1)));
        // (a tower course does not count its own tower)
        const X=A.x+(B.x-A.x)*u,Y=A.y+(B.y-A.y)*u,S=g.spiral,sw=SW?SW(i*st)*mu:0,bx=side?-side[2*i+1]!*sw:0,by=side?side[2*i]!*sw:0;   // 옆으로 비키는 자리(다 비킨 곳과 그 중간)의 건물도
        const b=S&&Math.hypot(X-S.T.x,Y-S.T.y)<(S.tower+40)*mu?0:Math.max(buildingNear(X,Y),SW?buildingNear(X+bx,Y+by):0,SW?buildingNear(X+bx/2,Y+by/2):0);need[i]=b?Math.max(0,b+COASTER_CLEAR-base[i]!):0;h[i]=hillsAt(lo,hi,L,i/n);
        if(b&&!S){let o=buildingOver(X,Y,reach);if(SW)for(const part of [.25,.5,.75,1])o=Math.max(o,buildingOver(X+bx*part,Y+by*part,reach));   // 비키는 길 위 어디에 있든(비킴 최대 약 135 m 를 넷으로 — 칸 사이가 reach 두 배를 넘지 않게)
          over[i]=o?Math.max(0,o+COASTER_CLEAR-base[i]!):0}}
      // crossing lines: down on the deck (ceiling 0) within CROSS_NEAR m of each
      const ceil=new Float32Array(n+1).fill(Infinity);
      for(const m of crossings().get(`${line}:${lo}:${hi}`)||[]){const a=Math.max(0,Math.floor((m-CROSS_NEAR)/st)),b=Math.min(n,Math.ceil((m+CROSS_NEAR)/st));for(let i=a;i<=b;i++){ceil[i]=0;need[i]=0;over[i]=0}}
      // Over the buildings without corners (clamping to them after rounding, or rounding only ±20 m, bent the climbs at sharp
      // elbows): what they need, sloped off at COASTER_GRADE either side, widened by 3·W and rounded over ±W three times — so
      // never under it — then joined to the hills and to the platforms' cap with a soft max / min (no corner where they meet).
      const {deckBefore,deckAfter}=deckGaps(line,lo,hi,n,st);
      const G=COASTER_GRADE*st,W=Math.max(1,Math.round(30/st));
      // 옆 건물 때문에 급히 솟지 않게(2026-12-25 금호: 선로에서 28 m 떨어진 59 m 건물 탓에 역 끝 90 m 안에 53 m 를 올랐다): 선로와 겹치지 않는
      // 건물(need 에만 있고 over 에는 없는 몫)은 상판에서 보통 기울기(COASTER_GRADE)로 닿는 높이까지만 지킨다 — 아래에서 여유를 3·W 칸
      // 넓히니 그만큼 당겨서 잰다. 겹치는 건물(over)은 그대로 다 지킨다(거기서만 COASTER_DROP 까지 급해진다). 타워 코스는 그대로
      if(!g.spiral)dropSideNeed(need,over,deckBefore,deckAfter,3*W*st);
      const lift=(wants:Float32Array)=>{const env=wants.slice();
        for(let i=1;i<=n;i++)env[i]=Math.max(env[i]!,env[i-1]!-G);for(let i=n-1;i>=0;i--)env[i]=Math.max(env[i]!,env[i+1]!-G);
        {const c=env.slice();for(let i=0;i<=n;i++){let m=0;for(let j=Math.max(0,i-3*W);j<=Math.min(n,i+3*W);j++)m=Math.max(m,c[j]!);env[i]=m}}
        for(let pass=0;pass<3;pass++){const c=env.slice(),at=(i:number)=>c[Math.max(0,Math.min(n,i))]!;let sum=0;for(let i=-W;i<=W;i++)sum+=at(i);
          for(let i=0;i<=n;i++){if(i)sum+=at(i+W)-at(i-W-1);env[i]=sum/(2*W+1)}}
        return env};
      // the hills, sloped off at COASTER_GRADE at most (close knots climbed at 0.9) and rounded twice over ±W
      for(let i=1;i<=n;i++)h[i]=Math.max(h[i]!,h[i-1]!-G);for(let i=n-1;i>=0;i--)h[i]=Math.max(h[i]!,h[i+1]!-G);
      for(let pass=0;pass<2;pass++){const c=h.slice(),at=(i:number)=>c[Math.max(0,Math.min(n,i))]!;let sum=0;for(let i=-W;i<=W;i++)sum+=at(i);
        for(let i=0;i<=n;i++){if(i)sum+=at(i+W)-at(i-W-1);h[i]=sum/(2*W+1)}}
      const K=12,smax=(a:number,b:number)=>(a+b+Math.hypot(a-b,K))/2,smin=(a:number,b:number)=>(a+b-Math.hypot(a-b,K))/2,sminK=(a:number,b:number,k:number)=>(a+b-Math.hypot(a-b,k))/2;
      // the platforms: level with the deck, eased off it
      // (the hills keep to COASTER_GRADE off the platform; over a building it may drop as steep as COASTER_DROP, a coaster's
      // first drop — at 0.7 a tall block 200–300 m from a station stood through the track: 7호선 태릉입구→먹골, 118 m)
      const join=(env:Float32Array,out:Float32Array)=>{for(let i=0;i<=n;i++){const x=Math.min(i,n-i)*st-COASTER_FLAT,cap=(G:number,R:number)=>x<=0?0:x<R?G*x*x/(2*R):G*(x-R/2);out[i]=Math.max(0,sminK(smax(smin(h[i]!,cap(COASTER_GRADE,60)),env[i]!),cap(COASTER_DROP,80),30))}};
      join(lift(need),ex);
      // at a crossing line: the ceiling sloped off at COASTER_GRADE either side, met softly (a soft min under 0 is clamped back to the deck)
      if(ceil.some(Number.isFinite)){for(let i=1;i<=n;i++)ceil[i]=Math.min(ceil[i]!,ceil[i-1]!+G);for(let i=n-1;i>=0;i--)ceil[i]=Math.min(ceil[i]!,ceil[i+1]!+G);
        for(let i=0;i<=n;i++)if(Number.isFinite(ceil[i]))ex[i]=Math.max(0,Math.min(ex[i]!,smin(ex[i]!,ceil[i]!)))}
      // 솟기 시작 · 끝(덧높이가 0 이 되는 자리 — 역 앞뒤 · 엇갈리는 노선 앞뒤)을 둥글게: 위 식은 0 에서 잘려(Math.max) 오르막 기울기가 0 에서 약 .65 로
      // 한 번에 꺾였다(2026-12-25 식으로 셈: 역에서 150 m 자리 1.0 m → 160 m 자리 7.6 m) — 고가 상판과 이어지는 자리가 각져 보였다.
      // ① 올리는 쪽(filletRises): 승강장 평평한 구간 끝 · 엇갈리는 노선 구역 끝에서 솟기 시작까지 비어 있던 구간에 포물선을 깔아 잇는다 — 건물 여유를 건드리지 않는다
      // ② 낮추는 쪽(easeRises): 그래도 남는 꺾임(빈 구간이 없는 엇갈림 앞뒤 등)은 건물 여유(need)를 지키는 가장 긴 거리로 낮춰 둥글린다
      filletRises(ex,deckBefore,deckAfter,st);
      easeRises(ex,need,st);
      // 승강장 위 건물이 만든 헛언덕: 그 여유를 줄여 다시 그리되, 다른 건물 위에서 지키던 높이는 그대로 지킨다. 엇갈리는 노선이 있으면 한도(ceil)가 만든 꼭대기라 아래 ③ 이 본다
      if(!g.spiral&&!ceil.some(Number.isFinite)&&sharpestCrest(ex,st)>PLATFORM_CREST){
        const calm=new Float32Array(n+1);join(lift(need.map((v,i)=>deckBefore[i]&&deckAfter[i]?v:v*PLATFORM_SHARE)),calm);
        filletRises(calm,deckBefore,deckAfter,st);easeRises(calm,need,st);
        for(let i=0;i<=n;i++)ex[i]=Math.max(calm[i]!,Math.min(ex[i]!,need[i]!))}
      if(ceil.some(Number.isFinite))roundCrests(ex,ceil,need,st,COASTER_CLEAR);   // ③ 엇갈리는 노선 쪽 내리막 한도가 만든 뾰족한 꼭대기
      const S=g.spiral;if(S){   // a tower course: up off the platform, along the ring to S.top, then the long drop (quintic eases, level at the joins)
        const E=(u:number)=>{u=Math.max(0,Math.min(1,u));return u*u*u*(10-15*u+6*u*u)},h0=30,end=g.total-COASTER_FLAT*mu;
        for(let i=0;i<=n;i++){const s=g.total*i/n;let v=s<=S.r0?h0*E((s-COASTER_FLAT*mu)/(S.r0-COASTER_FLAT*mu)):s<=S.r1?h0+(S.top-h0)*(s-S.r0)/(S.r1-S.r0):S.top*(1-E((s-S.r1)/(end-S.r1)));
          ex[i]=Math.max(v,s>S.r1&&deckAfter[i]!?need[i]!:0)}}   // 승강장 평평한 구간(deckAfter 0)의 건물은 다른 줄처럼 보지 않는다 — 석촌역 앞에서 37 m 상자처럼 솟았다 떨어졌다
      if(SW){   // 옆으로 비키는 몫: 덧높이로 0..1, 고가 상판 위(덧높이 RISE_EPS 아래 — 역 · 엇갈리는 곳)는 0, 거기서 SWAY_EASE m 에 걸쳐 S 자로 서서히
        // 0 인 곳을 고르는 폭(±kb 두 번 = 2·kb)보다 한 칸 더 넓힌 뒤 고른다 — 고른 값이 0 인 곳 안쪽으로 번지지 않아 상판 위 · 솟은 레일이 겹쳐 오는 자리는 정확히 0 이고
        // 거기서 기울기 0 으로 시작한다. 전에는 ±60 m 만 넓히고 ±60 m 로 두 번 골라 0 인 곳 안쪽까지 값이 번졌고(2026-12-25 잼: 겹친 12 m 안 최대 5.6 m ·
        // 460 구간 중 344 곳이 0.5 m 넘게 고가 차선과 어긋남), 거리로 다시 눌렀더니 솟자마자 30 m 안에 꺾였다
        sw=new Float32Array(n+1);for(let i=0;i<=n;i++)sw[i]=ex[i]!>RISE_EPS?smooth(Math.max(0,Math.min(1,ex[i]!/SWAY_UP))):0;
        const kb=Math.max(1,Math.round(SWAY_EASE/4/st)),k=2*kb+1;{const c=sw.slice();for(let i=0;i<=n;i++){let m=1;for(let j=Math.max(0,i-k);j<=Math.min(n,i+k);j++)m=Math.min(m,c[j]!);sw[i]=m}}
        for(let pass=0;pass<2;pass++){const c=sw.slice(),at=(i:number)=>c[Math.max(0,Math.min(n,i))]!;let sum=0;for(let i=-kb;i<=kb;i++)sum+=at(i);for(let i=0;i<=n;i++){if(i)sum+=at(i+kb)-at(i-kb-1);sw[i]=sum<1e-6?0:sum/(2*kb+1)}}
        sw[0]=sw[n]=0}
    }
    const O=coasterOver.get(`${line}:${lo}:${hi}`);let bumps=0;
    if(O&&Math.abs(O.length-L)<OVER_LENGTH&&!g.spiral){   // 옆 굽이(swayOf)는 켜지 않는다 — 고가 길 그대로 위로만
      const low=OVER_LOW.has(`${line}:${lo}:${hi}`),{deckBefore,deckAfter}=deckGaps(line,lo,hi,n,st,!low);
      bumps=raiseOver(ex,O.spots.map(({from,to,top})=>{let deck=Infinity;for(let i=Math.max(0,Math.floor(from/st));i<=Math.min(n,Math.ceil(to/st));i++)deck=Math.min(deck,base[i]!);return {from,to,height:top+COASTER_CLEAR-deck,...low&&{least:top+OVER_DECK-deck}}}),deckBefore,deckAfter,st,COASTER_GRADE)}
    const h=new Float32Array(n+1);for(let i=0;i<=n;i++)h[i]=base[i]!+ex[i]!;
    P={h,ex,n,st,mu,rise:rise||bumps>0,sw,SW,side};edgeGeom.set(id,P);return P;
  }
  // m 에서 한쪽(way −1 lo 쪽 · 1 hi 쪽)으로 레일이 고가 상판에서 떠 있는 길이 m
  const LOOP_DECK=30;   // 상판에 닿기 전 이만큼은 비키지 않는다(솟은 레일이 상판 위로 겹쳐 오는 자리는 차선과 맞아야 한다)
  const risenFrom=(P:CoasterProfile,m:number,way:number)=>{let i=way<0?Math.floor(m/P.st):Math.ceil(m/P.st);while(i>=0&&i<=P.n&&P.ex[i]!>RISE_EPS)i+=way;return Math.max(0,(i*P.st-m)*way)};
  // [ground distance, height, lateral, roll, height over the deck, 옆 비킴의 x · y] (mercator units, lo→hi) where the track is at distance s along that line's edge
  function coasterAt(line:string,lo:number,hi:number,s:number):CoasterPoint{
    const g=geom(line,lo,hi),mu=g.pts[0]!.meterInMercatorCoordinateUnits(),L=g.total/mu,k=g.total?s/g.total:0;
    const P=coasterProfile(line,lo,hi),x=Math.max(0,Math.min(P.n,k*P.n)),i=Math.min(P.n-1,Math.floor(x));
    let sg=s,h=(P.h[i]!+(P.h[i+1]!-P.h[i]!)*(x-i))*mu,up=(P.ex[i]!+(P.ex[i+1]!-P.ex[i]!)*(x-i))*mu;
    if(!P.rise)return [s,h,0,0,0,0,0];
    const LD=loopD(L,lo,hi,line);
    if(LD){const D=LD*mu,s0=g.total/2-D/2,u=(s-s0)/D;
      if(u>0&&u<1){const t=2*Math.PI*u,r=D/LOOP_DR,dh=r*(1-Math.cos(t));sg=s0+D*u+r*Math.sin(t);h+=dh;up+=dh}}
    const C=corkOf(L,lo,hi,line);let lat=0,roll=0,ox=0,oy=0;
    if(C){const u=(s/mu-C[0])/C[1];if(u>0&&u<1)roll=corkTheta(u,C[2])}
    if(P.sw){   // 옆으로 비킴: 루프 · 코르크스크루 안에서는 들어가는 자리 값에서 나오는 자리 값으로 3차 곡선(양 끝 기울기 맞춤)으로 옮겨 간다
      // (2026-10-10 덕배: 들어가는 자리 값에 묶어 두었더니 나오는 순간 옆으로 최대 62 m 건너뛰어 "한 바퀴 돌고 뚝 떨어지게" 이어졌다 — 군자→아차산 27 m)
      const latAt=(m:number)=>{const y=Math.max(0,Math.min(P.n,m/L*P.n)),j=Math.min(P.n-1,Math.floor(y));return P.SW!(m)*(P.sw![j]!+(P.sw![j+1]!-P.sw![j]!)*(y-j))};
      const across=(a:number,D:number,m:number)=>{const u=(m-a)/D,A=latAt(a),B=latAt(a+D),dA=(A-latAt(a-1))*D,dB=(latAt(a+D+1)-B)*D,u2=u*u,u3=u2*u;
        return (2*u3-3*u2+1)*A+(u3-2*u2+u)*dA+(-2*u3+3*u2)*B+(u3-u2)*dB};
      const m=s/mu;lat=LD&&Math.abs(m-L/2)<LD/2?across(L/2-LD/2,LD,m):C&&m>C[0]&&m<C[0]+C[1]?across(C[0],C[1],m):latAt(m);
      if(LD){const a=L/2-LD/2;P.split??=splitLoop(a,a+LD,across(a,LD,a+LD*(1-LOOP_CROSS))-across(a,LD,a+LD*LOOP_CROSS),risenFrom(P,a,-1)-LOOP_DECK,risenFrom(P,a+LD,1)-LOOP_DECK,hash(lo,hi,7)<.5?-1:1);lat+=splitAt(P.split,m)}
      lat*=mu;
      if(P.side&&lat){const y=Math.max(0,Math.min(P.n,sg/g.total*P.n)),j=Math.min(P.n-1,Math.floor(y)),part=(axis:number)=>P.side![2*j+axis]!+(P.side![2*j+2+axis]!-P.side![2*j+axis]!)*(y-j);ox=-part(1)*lat;oy=part(0)*lat}}
    return [sg,h,lat,roll,up,ox,oy];   // lat: across (+ to the right going lo→hi; 솟은 구간의 굽이 · 출렁임), roll: about the way lo→hi
  }
  // 고가 상판을 끊는 구간(가장자리 길이의 몫): 레일이 떠난 곳
  const coasterGaps=(line:string,lo:number,hi:number)=>{const P=coasterProfile(line,lo,hi),L=P.n*P.st;return coasterRises(line,lo,hi).map(([a,b])=>[a/L,b/L])};
  // 레일이 고가를 떠나 있는 구간 [[a, b] m, lo → hi]: 덧높이가 RISE_EPS m 넘는 곳과 루프 · 코르크스크루 (그 밖은 고가 상판 위)
  function coasterRises(line:string,lo:number,hi:number){
    coasterFresh();const id=`${line}:${lo}:${hi}`;let R=riseCache.get(id);if(R)return R;R=[];
    const P=coasterProfile(line,lo,hi),L=P.n*P.st;
    if(P.rise){let a=-1;for(let i=0;i<=P.n;i++){const up=P.ex[i]!>RISE_EPS;if(up&&a<0)a=i;if(a>=0&&(!up||i===P.n)){R.push([Math.max(0,a-1)*P.st,Math.min(P.n,i)*P.st]);a=-1}}
      const LD=loopD(L,lo,hi,line),C=corkOf(L,lo,hi,line);if(LD)R.push([L/2-LD/2,L/2+LD/2]);if(C)R.push([C[0],C[0]+C[1]]);
      R.sort((p,q)=>p[0]-q[0]);const M:[number, number][]=[];for(const r of R){const t=M[M.length-1];if(t&&r[0]<=t[1])t[1]=Math.max(t[1],r[1]);else M.push([...r])}R=M}
    riseCache.set(id,R);return R;
  }
  // 선로 모양 자료를 새로 받으면(본체 shapesReady) 캐시를 비운다 — 본체가 edgeGeom 도 같이 비운다
  function reset(){riseCache.clear();coasterLevels=-1;crossIdx=null}
  return {coasterPath,rolled,CORK_HEART,coasterProfile,coasterAt,coasterGaps,coasterRises,inversion,loopD,corkOf,loadCoasterBuildings,reset,get bld(){return coasterBld}};
}
