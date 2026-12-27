import test from 'node:test';
import assert from 'node:assert/strict';
import {secondsToDist,trainLayerClass} from '../web/trains/draw.mts';

// 화면에 열차가 없을 때: 가장 먼저 들어올 때 한 번만 깨운다(전에는 다음 자료가 올 때까지 최대 약 20초 안 보였다)
const stops=[0,1000,2000].map((x,i)=>({id:i+1,x}));
const phase=(i,j,k0,k1,dur,ease)=>({from:stops[i],to:stops[j],k0,k1,dur,ease});
// 1역에서 10초 서고 100초 동안 고르게 2역까지, 20초 서고, 100초 동안 3역까지 간 뒤 멈춤
const makePlan=(phases=[phase(0,1,0,0,10),phase(0,1,0,1,100),phase(1,2,0,0,20),phase(1,2,0,1,100),phase(1,2,1,1,Infinity)])=>
  ({id:'7호선:1',t:{line:'7호선',receivedAt:0},seq:stops,cum:[0,1000,2000],lead:0,phases,cars:8,carMetres:20});
const near=(got,want,slack=1e-3)=>assert.ok(Math.abs(got-want)<=slack,`${got} ≈ ${want}`);

test('secondsToDist: 정차 · 주행 단계를 이어 그 거리까지 남은 초',()=>{
  const plan=makePlan();
  near(secondsToDist(plan,500,0),60);near(secondsToDist(plan,500,30),30);near(secondsToDist(plan,1500,0),180);
  assert.ok(secondsToDist(plan,500,90)<0,'이미 지났다');
  assert.equal(secondsToDist(makePlan([phase(0,1,0,1,100),phase(0,1,1,1,Infinity)]),1500,0),Infinity,'예측이 닿지 않는다');
  near(secondsToDist(plan,500,0,true),10);   // paced: 구간을 달리기 시작하는 때
});

test('secondsToDist: ease 마다 그 초에 그 자리에 있다',()=>{
  const place={both:u=>u*u*(3-2*u),in:u=>u*u,out:u=>1-(1-u)*(1-u),none:u=>u};
  for(const [ease,run] of Object.entries(place)){
    const plan=makePlan([phase(0,1,0,1,100,ease==='none'?undefined:ease)]);
    for(const u of [.2,.5,.8])near(secondsToDist(plan,1000*run(u),0),100*u);
  }
});

// 화면은 x 가 [left,left+400] · y 가 ±200 인 네모, 열차는 y=0 을 x 쪽으로 달린다(mercator 1 = 1 m)
const gl=new Proxy({},{get:()=>()=>{}});   // 그리기는 하지 않는다 — 예약만 본다
function setup(t,{left=700,dist=0,moving=false,elapsed=0,plans=[makePlan()],live={},track='ground'}={}){
  const before=globalThis.document;globalThis.document={documentElement:{dataset:{}}};t.after(()=>{globalThis.document=before});
  const calls=[],settings={trains:{look:'commuter',timeWarp:track==='coaster'},track:{kind:track}};
  const point=x=>({x,y:0,tx:1,ty:0,meterInMercatorCoordinateUnits:()=>1}),state={left,dist,moving,elapsed,isMoving:false};
  const map={getZoom:()=>-9,getBounds:()=>({getSouthWest:()=>({x:state.left,y:200}),getNorthEast:()=>({x:state.left+400,y:-200}),contains:()=>false}),
    getCenter:()=>({x:state.left+200,y:0}),getBearing:()=>0,getPitch:()=>0,isMoving:()=>state.isMoving};
  const planner={plans,age:()=>state.elapsed,clock:()=>0};
  const Layer=trainLayerClass({map,JOSEON_STYLE:{},planner,trainBodyPx:()=>1,TRAIN_MIN_PX:1,TRAIN_ICON_RATIO:4,
    cityViaduct:{train:()=>({lanePx:0})},laneOffsetPx:()=>0,maplibregl:{MercatorCoordinate:{fromLngLat:q=>q}},
    trainPose:()=>({dist:state.dist,moving:state.moving}),trackPoint:(_plan,d)=>point(d),trainMid:(_plan,d)=>point(d),
    trainNear:()=>true,blendShift:()=>null,lastPose:new Map(),hexRGB:()=>[1,1,1],colors:{},sunPosition:()=>null,mercStop:(_line,stop)=>point(stop.x),smooth:u=>u,trainFrameSoon:ms=>calls.push(ms),followSoon(){},TRAIN_FPS:20,
    live:{settings,trainsEnabled:true,subwayOff:false,myLocation:null,rider:{},riding:()=>null,trainShown:()=>true,coveredFrom:null,sunTrainShadow:[0,0],...live}});
  const layer=new Layer();layer.program=()=>{};layer.attr={};layer.uni={};
  return {layer,calls,state,planner,render:()=>{calls.length=0;layer.render(gl,{defaultProjectionData:{mainMatrix:new Array(16).fill(0)}});return [...calls]}};
}

test('빈 화면: 들어올 때 한 번만 예약한다',t=>{
  const {render,layer,state}=setup(t),got=render();
  assert.equal(got.length,1);
  near(got[0],68050,20);   // 화면 왼쪽 700 − 여유 120(폭의 10% 40 + 열차 반 길이 80) = 580 m → 정차 10초 + 58초, 살짝 늦춤 50 ms
  const arrives=layer.arrivesIn;let counted=0;layer.arrivesIn=function(...args){counted++;return arrives.apply(this,args)};
  const again=render();assert.equal(counted,0,'같은 자료 · 같은 화면이면 다시 셈하지 않는다');assert.ok(again[0]<=got[0]);
  state.left=800;assert.ok(render()[0]>got[0]+9000,'화면이 바뀌면 다시 셈한다');assert.equal(counted,1);
});

test('빈 화면: 들어올 열차가 없거나 꺼 뒀으면 깨우지 않는다',t=>{
  assert.deepEqual(setup(t,{left:5000}).render(),[],'앞 선로가 화면을 지나지 않는다');
  assert.deepEqual(setup(t,{left:-3000,dist:1500,elapsed:180}).render(),[],'이미 지나갔다');
  assert.deepEqual(setup(t,{plans:[makePlan([phase(0,1,0,0,Infinity)])]}).render(),[],'예측이 닿지 않는다');
  assert.deepEqual(setup(t,{live:{trainsEnabled:false}}).render(),[],'열차 끔');
  assert.deepEqual(setup(t,{live:{subwayOff:true}}).render(),[],'버스 노선을 고른 동안');
  assert.deepEqual(setup(t,{live:{trainShown:()=>false}}).render(),[],'길찾기에서 감춘 열차');
});

test('빈 화면: 여러 대면 가장 이른 열차 · 예측보다 늦은 열차는 1초 뒤 다시',t=>{
  const late=makePlan(),soon={...makePlan(),phases:makePlan().phases.slice(1)};
  near(setup(t,{plans:[late]}).render()[0]-setup(t,{plans:[late,soon]}).render()[0],10000,60);
  assert.deepEqual(setup(t,{elapsed:100}).render().map(Math.round),[1000]);
});

test('빈 화면: 지도가 움직이는 동안은 셈을 미루고, 롤코 배속은 일찍 깨되 1초보다 잦지 않다',t=>{
  const moving=setup(t);moving.state.isMoving=true;assert.deepEqual(moving.render(),[250]);
  const [ms]=setup(t,{track:'coaster'}).render();assert.ok(ms>=999&&ms<=1001,String(ms));
});

test('화면에 열차가 있으면 전과 같다: 달리면 TRAIN_FPS, 서 있으면 1초에 한 번',t=>{
  for(const [moving,ms] of [[true,50],[false,1000]]){
    const {layer,render}=setup(t,{dist:900,moving,elapsed:100});layer.arrivesIn=()=>assert.fail('들어올 때를 셈하지 않는다');
    assert.deepEqual(render(),[ms]);
  }
});
