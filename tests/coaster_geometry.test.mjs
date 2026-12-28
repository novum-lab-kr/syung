import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceGrid, trackMetrics } from '../web/modes/coaster/metrics.mts';
import { buildCoasterTrackMesh } from '../web/modes/coaster/track_mesh.mts';
import {dropSideNeed, easeRises, filletRises, FILLET_LEAD, RISE_EASES, sideLimit,createCoasterGeometry,splitLoop,splitAt,LOOP_APART,LOOP_CROSS,easeHeadings,roundCrests,raiseOver,readOver,OVER_BENDS} from '../web/modes/coaster/geometry.mts';

test('track ties stay on the same edge grid across chunk and LOD boundaries',()=>{
  const whole=distanceGrid(0,407,7.5), chunks=[...distanceGrid(0,200,7.5),...distanceGrid(200,407,7.5)];
  assert.deepEqual(chunks,whole);assert.equal(new Set(chunks).size,chunks.length);
  assert.ok(distanceGrid(0,407,7.5,2).every(x=>whole.includes(x)));
  for(const zoom of [12,14.5,16,17.5,18]){
    const m=trackMetrics(zoom);assert.ok(m.rail>=1&&m.rail<=1.7);assert.ok(m.spineDepth>=1.2&&m.spineDepth<=2.6);
  }
});

test('coaster mesh stays finite through an inversion and keeps a bounded footprint',()=>{
  const mu=1/32000000;
  const at=s=>({x:s,y:0,h:100*mu,R:[0,1],F:[1,0,0],U:[0,0,-1],G:[1,0,0],loop:true});
  const mesh=buildCoasterTrackMesh({points:[at(0),at(100*mu)],at,columns:[],s0:0,s1:100*mu,mu,offset:0,lvl:8,color:[0,.5,0]});
  assert.equal(mesh.length%22,0);assert.ok(mesh.length>0);assert.ok(mesh.every(Number.isFinite));
  assert.ok(mesh.byteLength<300000,'one 100 m chunk stays small');
});

test('줌 19.5 이상에서는 선로 · 기둥을 실제 굵기로 그린다(픽셀 상한에 묶여 납작해지지 않게)',()=>{
  const m=trackMetrics(20),mpp=m.mpp;
  assert.ok(Math.abs(m.post-1.25/mpp)<1e-9&&Math.abs(m.rail-.32/mpp)<1e-9&&Math.abs(m.spineDepth-1.2/mpp)<1e-9);
  assert.ok(trackMetrics(19).post>trackMetrics(18).post);
});

// 솟기 시작 · 끝을 둥글게 낮추는 완화가 건물 여유보다 선로를 낮추지 않는지(2026-12-25 리뷰: 160 m 완화가 역에서 가까운 높은 건물 위에서 최대 약 25 m 낮췄다)
const STEP=10,riseOf=(count,heightAt)=>Float32Array.from({length:count+1},(_,index)=>index===0||index===count?0:heightAt(index));
test('솟기 완화: 건물이 없으면 가장 긴 거리로 둥글게 하고, 양 끝은 기울기 0 에서 시작한다',()=>{
  const ex=riseOf(60,()=>40),need=new Float32Array(61);easeRises(ex,need,STEP);
  const steps=RISE_EASES[0]/STEP,part=1/steps;
  assert.ok(Math.abs(ex[1]-40*part*(2-part))<1e-3,String(ex[1]));assert.ok(Math.abs(ex[59]-ex[1])<1e-3,'양 끝이 같은 모양');
  assert.equal(ex[steps],40);assert.equal(ex[30],40);assert.equal(ex[0],0);assert.equal(ex[60],0);
});
test('솟기 완화: 솟자마자 높은 건물이 있으면 그 구간만 완화 거리를 줄여 여유를 지킨다',()=>{
  // 솟기 시작 50 m 자리에 30 m 여유가 필요한 건물 — 160 m 완화면 40·u(2-u) = 21.1 m 로 모자라고, 80 m 면 34.4 m 로 넘는다
  const ex=riseOf(60,()=>40),need=new Float32Array(61);need[5]=30;const orig=ex.slice();easeRises(ex,need,STEP);
  for(let index=0;index<=60;index++)assert.ok(ex[index]>=Math.min(orig[index],need[index])-.01,`칸 ${index}: ${ex[index]} < ${need[index]}`);
  const part=5/(80/STEP);assert.ok(Math.abs(ex[5]-40*part*(2-part))<1e-3,`80 m 완화를 고른다 — ${ex[5]}`);
  assert.ok(ex[1]<orig[1],'여전히 둥글게(원래보다 낮게) 시작한다');
});
test('솟기 완화: 어떤 거리로도 모자란 쪽은 완화하지 않고(칸만 올려 맞추지 않는다), 반대쪽 · 다른 솟는 구간은 그대로 가장 긴 거리',()=>{
  const ex=new Float32Array(121);for(let index=1;index<60;index++)ex[index]=40;for(let index=61;index<120;index++)ex[index]=40;
  const need=new Float32Array(121);need[1]=35;const orig=ex.slice();easeRises(ex,need,STEP);
  assert.equal(ex[1],40);assert.equal(ex[2],40,'모자란 칸만 올려 다음 칸과 꺾이지 않게 그 쪽 전체를 그대로 둔다');
  for(let index=0;index<=120;index++)assert.ok(ex[index]>=Math.min(orig[index],need[index])-.01&&ex[index]<=orig[index]+1e-6,`칸 ${index}`);
  const part=1/(RISE_EASES[0]/STEP);assert.ok(Math.abs(ex[59]-40*part*(2-part))<1e-3,'같은 구간의 반대쪽은 160 m 완화');
  assert.ok(Math.abs(ex[61]-40*part*(2-part))<1e-3,'둘째 구간은 160 m 완화');
  // 원래 높이가 이미 여유보다 낮던 자리(승강장 앞 상한)는 원래 높이까지만 본다
  const low=riseOf(60,()=>40),lowNeed=new Float32Array(61).fill(90);easeRises(low,lowNeed,STEP);assert.equal(low[30],40);
});
test('솟기 완화: 배열 끝에 닿은 쪽은 완화하지 않는다(이웃 구간과 이어지는 자리)',()=>{
  const ex=new Float32Array(41).fill(40);ex[40]=0;const need=new Float32Array(41);easeRises(ex,need,STEP);
  assert.equal(ex[0],40);assert.ok(ex[39]<40);
});

// 솟기 시작을 올려서 둥글게: 0 에서 잘려 꺾이는 자리 앞의 빈 구간에 포물선을 깐다(2026-12-25 금호역 끝 — 낮추는 완화만으로는 건물 여유에 걸려 꺾임이 되살아났다)
const bendsOf=heights=>{const out=[];for(let index=1;index<heights.length-1;index++){const before=Math.atan((heights[index]-heights[index-1])/STEP),after=Math.atan((heights[index+1]-heights[index])/STEP);out.push(Math.abs(after-before)*180/Math.PI)}return out};
// 칸 10 까지 0, 거기서 기울기 .65 로 40 m 까지 오르는 꺾인 오르막. 칸 5 까지는 상판 위에 있어야 한다(승강장 평평한 구간)
const kinked=()=>Float32Array.from({length:61},(_,index)=>index<=10||index===60?0:Math.min(40,.65*(index-10)*STEP));
const deckOf=(count,free)=>Float32Array.from({length:count+1},(_,index)=>Math.max(0,free(index)));
test('솟기 이음: 빈 구간으로 포물선을 깔아 꺾임을 없애고, 원래보다 낮추지 않으며, 상판 위에 있어야 하는 칸은 그대로 0',()=>{
  const ex=kinked(),orig=ex.slice(),deckBefore=deckOf(60,index=>(index-5)*STEP),deckAfter=deckOf(60,index=>(60-index)*STEP-50);
  assert.ok(Math.max(...bendsOf(orig).slice(3,15))>30,'고치기 전에는 솟기 시작에서 한 칸에 30° 넘게 꺾인다');   // 칸 4~15(40 m 꼭대기 모서리는 뺀다)
  filletRises(ex,deckBefore,deckAfter,STEP);
  for(let index=0;index<=60;index++)assert.ok(ex[index]>=orig[index]-1e-6,`칸 ${index} 는 낮아지지 않는다`);
  for(let index=0;index<=5;index++)assert.equal(ex[index],0,`칸 ${index} 는 상판 위`);
  assert.ok(ex[6]>0&&ex[6]<1,'평평한 구간 바로 다음 칸부터 조금씩');
  assert.ok(Math.abs(ex[10]-8.125)<1e-3,`원점에서 50 m: 곡률 .0065 → 8.125 m — ${ex[10]}`);assert.equal(ex[15],orig[15]);assert.equal(ex[30],40);
  assert.ok(Math.max(...bendsOf(ex).slice(3,15))<5,`한 칸 꺾임 5° 아래 — ${Math.max(...bendsOf(ex).slice(3,15))}`);
});
test('솟기 이음: 빈 구간이 없으면(엇갈리는 노선 구역 바로 옆) 그대로 두고, 멀리 비어 있어도 FILLET_LEAD m 까지만 미리 올린다',()=>{
  const ex=kinked(),orig=ex.slice(),none=new Float32Array(61),far=new Float32Array(61).fill(Infinity);
  filletRises(ex,deckOf(60,index=>(index-10)*STEP),none,STEP);assert.deepEqual(ex,orig);
  filletRises(ex,far,none,STEP);const lead=FILLET_LEAD/STEP;
  assert.equal(ex[10-lead],0);assert.ok(ex[10-lead+1]>0);for(let index=0;index<10-lead;index++)assert.equal(ex[index],0);
});
test('솟기 이음 + 완화: 둘을 이어 써도 건물 여유(원래 높이가 그보다 낮던 자리는 원래 높이) 아래로 내려가지 않는다',()=>{
  const ex=kinked(),orig=ex.slice(),need=new Float32Array(61);need[11]=30;need[12]=12;need[40]=38;
  filletRises(ex,deckOf(60,index=>(index-5)*STEP),new Float32Array(61),STEP);easeRises(ex,need,STEP);
  for(let index=0;index<=60;index++)assert.ok(ex[index]>=Math.min(orig[index],need[index])-.01,`칸 ${index}: ${ex[index]}`);
  assert.ok(Math.max(...bendsOf(ex).slice(3,15))<8,`이음은 둥근 채 — ${Math.max(...bendsOf(ex).slice(3,15))}`);
});
test('옆 건물 빼기: 상판 가까이의 옆 건물은 보통 기울기로 닿는 높이까지만, 선로와 겹치는 건물은 다 지킨다',()=>{
  // 역 평평한 구간 끝이 칸 0, 10 m 칸 · 여유를 넓히는 거리 90 m. 칸 10(100 m) 옆 건물 55 m · 칸 12 겹치는 건물 40 m · 칸 50(500 m) 옆 건물 55 m
  const count=60,need=new Float32Array(count+1),over=new Float32Array(count+1),deckBefore=Float32Array.from({length:count+1},(_,index)=>index*STEP),deckAfter=new Float32Array(count+1).fill(Infinity);
  need[10]=55;need[12]=55;over[12]=40;need[50]=55;dropSideNeed(need,over,deckBefore,deckAfter,90);
  assert.ok(Math.abs(need[10]-sideLimit(10))<1e-6&&need[10]<1,`100 m 자리 옆 건물은 거의 안 올린다 — ${need[10]}`);
  assert.equal(need[12],40,'겹치는 건물의 여유는 그대로');
  assert.equal(need[50],55,'상판에서 먼 옆 건물은 그대로(보통 기울기로 닿는다)');
  for(let index=0;index<=count;index++)assert.ok(need[index]>=over[index],`칸 ${index}`);
});
test('옆 건물 빼기: 한도는 0 에서 둥글게 시작해 기울기 .7 을 넘지 않고, 엇갈리는 노선 쪽(뒤쪽) 거리도 같이 본다',()=>{
  assert.equal(sideLimit(-5),0);assert.equal(sideLimit(0),0);assert.ok(Math.abs(sideLimit(60)-21)<1e-9);assert.ok(Math.abs(sideLimit(160)-91)<1e-9);
  for(let metres=0;metres<300;metres+=5)assert.ok(sideLimit(metres+5)-sideLimit(metres)<=.7*5+1e-9,`${metres} m`);
  const need=new Float32Array([30,30,30]),far=[400,400,400],close=[400,95,400];dropSideNeed(need,new Float32Array(3),far,close,90);
  assert.equal(need[0],30);assert.ok(Math.abs(need[1]-sideLimit(5))<1e-6);assert.equal(need[2],30);
});

// 루프 벌림(2026-12-27): 들어가는 선로와 나오는 선로가 아래쪽 같은 자리 · 같은 높이에서 뚫고 지나가던 것
test('루프 벌림: 교차점에서 LOOP_APART m 떨어지고, 옆 굽이로 벌어진 만큼은 덜 벌린다',()=>{
  for(const side of [0,5,-5,12,-40])for(const [before,after] of [[300,300],[52,181],[0,200]]){
    const split=splitLoop(400,600,side,before,after,-1),cross=[400+200*LOOP_CROSS,600-200*LOOP_CROSS].map(metre=>splitAt(split,metre));
    assert.ok(Math.abs(side+cross[1]-cross[0])>=LOOP_APART-1e-6,`옆 ${side} · 자리 ${before}/${after}: ${side+cross[1]-cross[0]}`);
    if(Math.abs(side)>=LOOP_APART)assert.deepEqual(cross.map(Math.abs),[0,0]);
  }
});
test('루프 벌림: 비키고 되돌리는 길 밖은 0, 루프 양 끝에서 자리도 기울기도 이어진다',()=>{
  const split=splitLoop(400,600,0,120,300,1),at=metre=>splitAt(split,metre);
  for(const metre of [0,279,280,750,751,1000])assert.equal(Math.abs(at(metre)),0,`${metre} m`);
  for(let metre=250;metre<800;metre+=.5)assert.ok(Math.abs(at(metre+.5)-at(metre))<.2,`${metre} m 에서 건너뜀`);
  for(const edge of [280,400,600,750])for(const way of [-1,1])assert.ok(Math.abs(at(edge+way*.5)-at(edge))/.5<.01,`${edge} m 이음에서 꺾임`);
});
test('루프 벌림: 실제 선로 계산(coasterAt)에서도 같은 땅 자리를 지나는 두 선로가 상판 폭보다 멀다',()=>{
  const length=1600,mu=1,point=x=>({x,y:0,meterInMercatorCoordinateUnits:()=>mu}),count=160;
  const pts=Array.from({length:count+1},(_,index)=>point(index*length/count)),edge={pts,cum:pts.map(q=>q.x),total:length},ids=Array.from({length:80},(_,index)=>index+1);
  const byId=new Map(ids.map(id=>[id,{id,lon:id*.02,lat:0}])),metresBetween=(from,to)=>Math.hypot(from[0]-to[0],from[1]-to[1])*8e4;
  // 역 사이마다 멀리 떨어진 자리(엇갈리는 노선 없음)
  const geom=(line,a,b)=>{const id=Math.min(a,b);return {...edge,pts:pts.map(q=>({...q,y:id*5000}))}};
  const geo=createCoasterGeometry({maplibregl:{},paths:{'시험선':[ids]},byId,cityViaduct:{levelsOf(){},levelsVersion:1,heightAt:()=>12},edgeGeom:new Map(),geom,cityGeom:geom,withCum:q=>q,metresBetween,smooth:x=>x*x*(3-2*x),onFresh(){}});
  let loops=0;
  for(let id=1;id<80;id++){
    const D=geo.loopD(length,id,id+1,'시험선');if(!D)continue;loops++;
    const from=length/2-D/2,at=u=>geo.coasterAt('시험선',id,id+1,from+D*u);
    // 들어가는 쪽과 나오는 쪽에서 (땅 자리, 높이) 가 2 m 안으로 만나는 표본끼리 옆 거리를 잰다
    let least=Infinity;for(let enter=.05;enter<.3;enter+=.002){const P=at(enter);for(let leave=.7;leave<.95;leave+=.002){const Q=at(leave);if(Math.hypot(P[0]-Q[0],P[1]-Q[1])<2)least=Math.min(least,Math.abs(P[2]-Q[2]))}}
    assert.ok(least>18&&least<Infinity,`역 ${id} → ${id+1}: ${least} m`);
    for(const end of [from,from+D]){const step=.01,before=geo.coasterAt('시험선',id,id+1,end-step),after=geo.coasterAt('시험선',id,id+1,end+step);assert.ok(Math.hypot(before[0]-after[0],before[1]-after[1],before[2]-after[2])<.1,'루프 양 끝이 이어진다')}
  }
  assert.ok(loops>=5,`루프 ${loops}`);
});

// 옆 비킴의 방향(2026-12-27): 땅 길 꺾은선의 선분마다 옆 방향이 계단처럼 바뀌어, 비킨 선로가 그 자리마다 몇 m 씩 건너뛰거나 뒤로 갔다(5호선 오금→방이 루프)
test('옆 방향: 꺾은선 모서리에서 한 번에 돌지 않고, 단위 길이로 매끈하게 돈다',()=>{
  const step=10,corner=50,bend=Math.PI/6,pts=Array.from({length:101},(_,index)=>{const past=Math.max(0,index-corner)*step;return {x:Math.min(index,corner)*step+past*Math.cos(bend),y:past*Math.sin(bend)}});
  const side=easeHeadings(pts,step),angle=index=>Math.atan2(side[2*index+1],side[2*index]);
  assert.ok(Math.abs(angle(0))<1e-9);assert.ok(Math.abs(angle(100)-bend)<1e-9);assert.ok(Math.abs(angle(corner)-bend/2)<.02);
  for(let index=0;index<100;index++){assert.ok(Math.abs(Math.hypot(side[2*index],side[2*index+1])-1)<1e-9);const turn=angle(index+1)-angle(index);assert.ok(turn>=-1e-9&&turn<bend/8,`${index}: ${turn}`)}
});
test('옆 비킴: 굽은 꺾은선 길에서도 비킨 선로가 건너뛰거나 뒤로 가지 않는다',()=>{
  const length=1600,radius=300,parts=40,ids=Array.from({length:80},(_,index)=>index+1);   // 반지름 300 m 굽이를 40 m 선분(모서리마다 약 8°)으로
  const cum=[0],raw=[{x:0,y:0}];for(let index=0;index<parts;index++){const heading=(index+.5)*length/parts/radius,last=raw[index];raw.push({x:last.x+length/parts*Math.cos(heading),y:last.y+length/parts*Math.sin(heading)});cum.push(cum[index]+length/parts)}
  const geom=(line,a,b)=>{const id=Math.min(a,b);return {pts:raw.map(q=>({x:q.x,y:q.y+id*5000,meterInMercatorCoordinateUnits:()=>1})),cum,total:length}};
  const byId=new Map(ids.map(id=>[id,{id,lon:id*.02,lat:0}])),metresBetween=(from,to)=>Math.hypot(from[0]-to[0],from[1]-to[1])*8e4;
  const geo=createCoasterGeometry({maplibregl:{},paths:{'시험선':[ids]},byId,cityViaduct:{levelsOf(){},levelsVersion:1,heightAt:()=>12},edgeGeom:new Map(),geom,cityGeom:geom,withCum:q=>q,metresBetween,smooth:x=>x*x*(3-2*x),onFresh(){}});
  const spot=(id,s)=>{const [sg,h,lat,,,ox,oy]=geo.coasterAt('시험선',id,id+1,s),index=Math.min(parts-1,Math.floor(sg/length*parts)),share=sg/length*parts-index,A=raw[index],B=raw[index+1];
    assert.ok(Math.abs(Math.hypot(ox,oy)-Math.abs(lat))<=Math.abs(lat)*.01+1e-9,'비킨 거리는 옆 값 그대로');return {at:[A.x+(B.x-A.x)*share+ox,A.y+(B.y-A.y)*share+oy,h],lat}};
  let widest=0;
  for(let id=1;id<80;id++){
    const loop=geo.loopD(length,id,id+1,'시험선');   // 루프에서는 땅 거리 한 걸음의 길이가 원래 달라진다(뒤로 가는지만 본다)
    let before=null,last=spot(id,0);
    for(let s=1;s<=length;s++){const now=spot(id,s),move=now.at.map((value,axis)=>value-last.at[axis]);widest=Math.max(widest,Math.abs(now.lat));
      if(before){const change=Math.hypot(...move.map((value,axis)=>value-before[axis]));if(!loop)assert.ok(change<.5,`역 ${id} ${s} m: 한 걸음에 ${change.toFixed(1)} m 건너뜀`);assert.ok(move[0]*before[0]+move[1]*before[1]+move[2]*before[2]>0,`역 ${id} ${s} m: 뒤로 감`)}
      before=move;last=now}
  }
  assert.ok(widest>60,`가장 넓은 비킴 ${widest}`);
});

// 급꺾임(2026-12-27): 건물 때문에 급히 오르던 길이 엇갈리는 노선 쪽 내리막 한도(기울기 .7)와 만나는 꼭대기가 한 칸 만에 60° 넘게 꺾였다(6호선 삼각지→효창공원앞)
const crest=()=>{const ceil=Float32Array.from({length:41},(_,index)=>index>=36?0:.7*(36-index)*STEP),ex=Float32Array.from({length:41},(_,index)=>Math.max(0,Math.min(1.6*(index-8)*STEP,ceil[index])));return {ex,ceil}};
test('꼭대기 둥글리기: 엇갈리는 노선 한도가 만든 뾰족한 꼭대기를 낮추기만 해서 매끈하게 한다',()=>{
  const {ex,ceil}=crest(),before=ex.slice(),top=before.indexOf(Math.max(...before));
  assert.ok(Math.max(...bendsOf(before).slice(top-3,top+3))>60);
  roundCrests(ex,ceil,new Float32Array(41),STEP,8);
  assert.ok(Math.max(...bendsOf(ex).slice(top-6,top+6))<20,`꼭대기 꺾임 ${Math.max(...bendsOf(ex).slice(top-6,top+6))}`);
  for(let index=0;index<=40;index++)assert.ok(ex[index]<=before[index]+1e-4&&ex[index]>=0,`${index}: 올라감`);
});
test('꼭대기 둥글리기: 건물 여유 아래로는 깎지 않고, 엇갈리는 노선과 상관없는 꼭대기는 그대로 둔다',()=>{
  const {ex,ceil}=crest(),before=ex.slice(),top=before.indexOf(Math.max(...before)),need=new Float32Array(41);need[top]=before[top];
  roundCrests(ex,ceil,need,STEP,8);assert.deepEqual(ex,before);
  roundCrests(ex,new Float32Array(41).fill(Infinity),new Float32Array(41),STEP,8);assert.deepEqual(ex,before);
});
test('타워 코스: 내려온 역의 승강장 앞 건물 때문에 선로가 상자처럼 솟지 않는다',async()=>{
  const length=3000,count=300,point=(x,y)=>({x,y,meterInMercatorCoordinateUnits:()=>1}),pts=Array.from({length:count+1},(_,index)=>point(index*length/count,0)),cum=pts.map(q=>q.x);
  // 20 m 칸 건물 자료(CBLD): 역 앞 마지막 100 m 가운데 두 칸에 30 m 건물
  const WIDE=1024,cells=[145,147].map(column=>10*WIDE+column),bytes=new ArrayBuffer(44+6*cells.length),view=new DataView(bytes);
  [...'CBLD'].forEach((letter,index)=>view.setUint8(index,letter.charCodeAt(0)));view.setFloat64(8,0,true);view.setFloat64(16,-210,true);view.setFloat64(24,20,true);view.setUint32(32,WIDE,true);view.setUint32(40,cells.length,true);
  cells.forEach((cell,index)=>{view.setUint32(44+4*index,cell,true);view.setUint16(44+4*cells.length+2*index,30,true)});
  const withCum=list=>{const sums=[0];for(let index=1;index<list.length;index++)sums.push(sums[index-1]+Math.hypot(list[index].x-list[index-1].x,list[index].y-list[index-1].y));return {pts:list,cum:sums,total:sums.at(-1)}};
  const ground=()=>({pts,cum,total:length}),byId=new Map([[24,{id:24,lon:127.1,lat:37.513}],[465,{id:465,lon:127.107,lat:37.505}]]);
  const edgeGeom=new Map();let geo=null;
  geo=createCoasterGeometry({maplibregl:{MercatorCoordinate:{fromLngLat:()=>({x:400,y:200})}},paths:{'8호선':[[24,465]]},byId,cityViaduct:{levelsOf(){},levelsVersion:1,heightAt:()=>12},edgeGeom,geom:(line,from,to)=>geo.coasterPath(line,from,to),cityGeom:ground,withCum,metresBetween:()=>length,smooth:x=>x*x*(3-2*x),onFresh(){}});
  const realFetch=globalThis.fetch;globalThis.fetch=async url=>String(url).includes('.bin')?{ok:true,arrayBuffer:async()=>bytes}:{ok:true,json:async()=>[]};
  try{await geo.loadCoasterBuildings()}finally{globalThis.fetch=realFetch}
  assert.equal(geo.bld.blocks.size,1);
  const {ex,n,st}=geo.coasterProfile('8호선',24,465);
  assert.ok(Math.max(...ex)>400,'타워를 오른다');
  for(let index=0;index<=n;index++)if((n-index)*st<=110)assert.ok(ex[index]<.5,`역에서 ${((n-index)*st).toFixed(0)} m: 덧높이 ${ex[index].toFixed(1)} m`);
});
// 급꺾임(2026-12-27 · 4호선 평촌→범계): 도착 역 승강장 바로 위 높은 건물은 넘을 수 없는데(승강장에서는 상판 위) 그 여유를 향해 다시 오르다가 한 칸에 40° 꺾여 떨어졌다
test('승강장 위 높은 건물: 역 앞에서 다시 솟았다가 꺾여 떨어지지 않고, 역 앞 낮은 건물 위 높이는 지킨다',async()=>{
  const length=1267,count=127,base=11.4,pts=Array.from({length:count+1},(_,index)=>({x:index*length/count,y:0,meterInMercatorCoordinateUnits:()=>1})),cum=pts.map(q=>q.x);
  const WIDE=1024,tall=new Map();for(let column=32;column<=36;column++)tall.set(column,156);for(let column=47;column<=55;column++)tall.set(column,20);tall.set(63,143);   // 20 m 칸(실제 자리와 같은 배치): 가운데 156 m · 역 앞 20 m · 마지막 20 m(승강장 위) 143 m
  const cells=[...tall.keys()],bytes=new ArrayBuffer(44+6*cells.length),view=new DataView(bytes);
  [...'CBLD'].forEach((letter,index)=>view.setUint8(index,letter.charCodeAt(0)));view.setFloat64(8,7,true);view.setFloat64(16,-210,true);view.setFloat64(24,20,true);view.setUint32(32,WIDE,true);view.setUint32(40,cells.length,true);
  cells.forEach((column,index)=>{view.setUint32(44+4*index,10*WIDE+column,true);view.setUint16(44+4*cells.length+2*index,tall.get(column),true)});
  const ground=()=>({pts,cum,total:length}),byId=new Map([[211,{id:211,lon:126.96,lat:37.394}],[212,{id:212,lon:126.95,lat:37.389}]]);
  const geo=createCoasterGeometry({maplibregl:{MercatorCoordinate:{fromLngLat:()=>({x:0,y:0})}},paths:{'4호선':[[211,212]]},byId,cityViaduct:{levelsOf(){},levelsVersion:1,heightAt:()=>base},edgeGeom:new Map(),geom:ground,cityGeom:ground,withCum:list=>list,metresBetween:()=>length,smooth:x=>x*x*(3-2*x),onFresh(){}});
  const realFetch=globalThis.fetch;globalThis.fetch=async url=>String(url).includes('.bin')?{ok:true,arrayBuffer:async()=>bytes}:{ok:true,json:async()=>[]};
  try{await geo.loadCoasterBuildings()}finally{globalThis.fetch=realFetch}
  const {ex,n,st}=geo.coasterProfile('4호선',211,212),row=Array.from(ex);
  assert.ok(Math.max(...row)>140,`가운데 건물을 넘는다 ${Math.max(...row)}`);
  const slope=index=>Math.atan((row[index+1]-row[index])/st)*180/Math.PI;
  for(let index=1;index<n;index++)if((n-index)*st<320)assert.ok(slope(index-1)-slope(index)<25,`역에서 ${((n-index)*st).toFixed(0)} m: ${(slope(index-1)-slope(index)).toFixed(0)}° 꺾임`);
  for(let index=0;index<=n;index++){const left=(n-index)*st;if(left>150&&left<320)assert.ok(row[index]+base>=20+8-.1,`역에서 ${left.toFixed(0)} m: 20 m 건물 위 여유 모자람 ${row[index].toFixed(1)}`)}
});
// 건물 위로 넘는 봉우리(2026-12-28): 평평한 역 사이가 화면의 건물을 뚫고 지나갔다 — 뚫는 자리 목록(coaster_over.json)대로 그 자리만 올린다
const overGeo=async overReply=>{   // 560 m(언덕을 만들지 않는 길이) · 고가 12 m 인 곧은 역 사이
  const length=560,count=56,pts=Array.from({length:count+1},(_,index)=>({x:index*length/count,y:0,meterInMercatorCoordinateUnits:()=>1})),ground=()=>({pts,cum:pts.map(q=>q.x),total:length});
  const byId=new Map([[1,{id:1,lon:127,lat:37.5}],[2,{id:2,lon:127.006,lat:37.5}]]),asked=[];
  const geo=createCoasterGeometry({maplibregl:{},paths:{'시험선':[[1,2]]},byId,cityViaduct:{levelsOf(){},levelsVersion:1,heightAt:()=>12},edgeGeom:new Map(),geom:ground,cityGeom:ground,withCum:list=>list,metresBetween:()=>length,smooth:x=>x*x*(3-2*x),onFresh(){}});
  const realFetch=globalThis.fetch;globalThis.fetch=async url=>{asked.push(String(url));return String(url).includes('coaster_over')?overReply():{ok:true,arrayBuffer:async()=>new ArrayBuffer(0),json:async()=>[]}};
  try{await geo.loadCoasterBuildings()}finally{globalThis.fetch=realFetch}
  return {asked,...geo.coasterProfile('시험선',1,2)};
};
const overJson=edges=>()=>({ok:true,json:async()=>({edges})});
test('건물 넘기: 뚫던 자리만 건물보다 8 m 위로 올리고, 승강장 110 m 안은 고가 높이 그대로 · 기울기 .7 안',async()=>{
  const {ex,h,n,st,rise,SW,asked}=await overGeo(overJson({'시험선:1:2':{L:560,at:[[270,290,30]]}}));
  assert.ok(asked.includes('./coaster_over.json'));assert.ok(rise,'솟은 구간으로 그린다');assert.equal(SW,null,'옆 굽이는 켜지 않는다');
  for(let index=0;index<=n;index++){const at=index*st;
    if(at>=270&&at<=290)assert.ok(h[index]>=38-1e-3,`${at} m: ${h[index]}`);
    if(Math.min(at,560-at)<=110)assert.equal(ex[index],0,`승강장 ${at} m`);
    if(index)assert.ok(Math.abs(h[index]-h[index-1])/st<=.7+1e-3)}
});
test('건물 넘기: 목록이 없거나 깨졌거나 길이가 달라졌으면 선로는 고가 그대로다',async()=>{
  const replies=[()=>({ok:false}),()=>{throw new Error('끊김')},()=>({ok:true,json:async()=>{throw new SyntaxError('깨짐')}}),overJson(null),overJson({'시험선:1:2':{L:560}}),overJson({'시험선:1:2':{L:560,at:[[1],'x',[280,270,30],[270,290,null]]}}),overJson({'시험선:1:2':{L:600,at:[[270,290,30]]}})];
  for(const reply of replies){const {ex,rise}=await overGeo(reply);assert.ok(ex.every(value=>value===0));assert.equal(rise,false)}
  assert.equal(readOver('글자').size,0);assert.equal(readOver(null).size,0);
});
test('건물 넘기: 상판 위여야 하는 자리(승강장 · 엇갈리는 노선)까지 다 내려올 수 없는 건물은 올리지 않고, 다른 봉우리는 그대로 올린다',()=>{
  const gaps=zero=>Array.from({length:81},(_,index)=>Math.abs(index-zero)*10),before=gaps(0).map((gap,index)=>index>=40?(index-40)*10:gap),after=gaps(80).map((gap,index)=>index<=40?(40-index)*10:gap);   // 양 끝 · 가운데 400 m 가 상판 위
  const ex=new Float32Array(81);assert.equal(raiseOver(ex,[{from:360,to:370,height:30},{from:200,to:210,height:20}],before,after,10,.7),1);
  assert.equal(ex[40],0);assert.ok(ex[20]>=20-1e-3&&ex[21]>=20-1e-3);assert.ok(ex.slice(40).every(value=>value===0));
  const same=new Float32Array(81).fill(5);assert.equal(raiseOver(same,[{from:395,to:405,height:30}],before,after,10,.7),0);assert.ok(same.every(value=>value===5),'올릴 것이 없으면 언덕을 건드리지 않는다');
});
test('건물 넘기: 이웃한 두 봉우리 사이에 뾰족한 골이 남지 않고, 이미 더 높은 언덕은 바뀌지 않는다',()=>{
  const far=new Array(101).fill(Infinity),ex=new Float32Array(101);
  assert.equal(raiseOver(ex,[{from:400,to:410,height:30},{from:480,to:490,height:30}],far,far,10,.7),2);
  for(let index=1;index<100;index++)assert.ok(ex[index-1]+ex[index+1]-2*ex[index]<=OVER_BENDS.at(-1)*100+.02,`${index*10} m 골`);
  const high=new Float32Array(101).fill(60),kept=high.slice();raiseOver(high,[{from:400,to:410,height:30}],far,far,10,.7);assert.deepEqual(high,kept);
});
test('건물 넘기: least 를 준 자리는 여유를 줄여 들어가는 만큼 낮게 올리고, 그것도 least 에 못 미치면 올리지 않는다',()=>{
  const before=Array.from({length:81},(_,index)=>index*10),after=before.toReversed(),want={from:600,to:770,height:30};   // 뒤쪽 여유 30 m
  const none=new Float32Array(81);assert.equal(raiseOver(none,[want],before,after,10,.7),0);assert.equal(raiseOver(none,[{...want,least:7}],before,after,10,.7),0);assert.ok(none.every(value=>value===0));
  const ex=new Float32Array(81);assert.equal(raiseOver(ex,[{...want,least:4}],before,after,10,.7),1);
  for(let index=60;index<=77;index++)assert.ok(ex[index]>=4&&ex[index]<30,`${index*10} m: ${ex[index]}`);
  assert.equal(ex[80],0);for(let index=1;index<80;index++)assert.ok(Math.abs(ex[index-1]+ex[index+1]-2*ex[index])<=OVER_BENDS.at(-1)*100+.02,`${index*10} m 꺾임`);
});
// DDP(2026-12-28): 지붕 끝이 아래로 지나는 2호선과 엇갈리는 구역에 걸려 봉우리가 통째로 빠지고 선로가 지붕을 뚫었다
test('건물 넘기: 4호선 동대문~동대문역사문화공원은 2호선과 엇갈려도 DDP 지붕 위로 넘고, 고르지 않은 역 사이는 그대로다',async()=>{
  const CUT=140,edge=JSON.parse(fs.readFileSync(new URL('../web/coaster_over.json',import.meta.url))).edges['4호선:5:13'],L=edge.L-CUT,at=edge.at.map(([from,to,top])=>[from-CUT,to-CUT,top]);   // 앞쪽 평평한 140 m 를 덜어 언덕을 만들지 않는 길이(600 m 아래)로
  const path=(length,place)=>{const pts=Array.from({length:Math.ceil(length/10)+1},(_,index,all)=>({...place(index*length/(Math.ceil(length/10))),meterInMercatorCoordinateUnits:()=>1}));return {pts,cum:pts.map((_,index)=>index*length/(pts.length-1)),total:length}};
  const across=path(980,metre=>({x:630-CUT,y:metre-940})),profile=async hi=>{
    const along=path(L,metre=>({x:metre,y:0})),ground=line=>line==='2호선'?across:along,byId=new Map([5,12,13,14].map(id=>[id,{id,lon:127+id/1000,lat:37.5}]));
    const geo=createCoasterGeometry({maplibregl:{},paths:{'4호선':[[5,hi]],'2호선':[[12,hi]]},byId,cityViaduct:{levelsOf(){},levelsVersion:1,heightAt:line=>line==='2호선'?11.3:18.39},edgeGeom:new Map(),geom:ground,cityGeom:ground,withCum:list=>list,metresBetween:()=>L,smooth:x=>x*x*(3-2*x),onFresh(){}});
    const realFetch=globalThis.fetch;globalThis.fetch=async url=>String(url).includes('coaster_over')?{ok:true,json:async()=>({edges:{[`4호선:5:${hi}`]:{L,at}}})}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(0),json:async()=>[]};
    try{await geo.loadCoasterBuildings()}finally{globalThis.fetch=realFetch}
    return geo.coasterProfile('4호선',5,hi)};
  const roofLow=({h,st},[from,to])=>Math.min(...Array.from(h).filter((_,index)=>index*st>=from-st&&index*st<=to+st)),picked=await profile(13),other=await profile(14);
  assert.ok(roofLow(picked,at[1])-1.8>at[1][2]+2,`상판 아래면이 지붕 위: ${roofLow(picked,at[1])}`);
  assert.ok(Math.abs(roofLow(picked,at[0])-28)<.1,'앞 봉우리는 8 m 여유 그대로');
  for(let index=0;index<=picked.n;index++)if(Math.min(index,picked.n-index)*picked.st<=110)assert.equal(picked.ex[index],0,'승강장 높이 그대로');
  assert.ok(roofLow(other,at[1])<at[1][2],'엇갈리는 구역에 걸리면 올리지 않는다');
});
test('건물 넘기 목록(web/coaster_over.json)은 도구가 쓴 모양 그대로 읽힌다',()=>{
  const data=JSON.parse(fs.readFileSync(new URL('../web/coaster_over.json',import.meta.url))),edges=readOver(data);
  assert.ok(edges.size>0);assert.equal(edges.size,Object.keys(data.edges).length);assert.match(data.make,/tools\/coaster_over\/make\.mjs/);
  for(const [id,{length,spots}] of edges){assert.equal(spots.length,data.edges[id].at.length,id);for(const {from,to} of spots)assert.ok(from>=100&&to<=length-100,`${id} 승강장 안 ${from}~${to}`)}
});
