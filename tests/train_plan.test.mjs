import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {createRouter,key,normStatus} from '../web/lib/routing.mts';
import {catchup,catchupAt} from '../web/lib/train_catchup.mts';
import {createTrainPlanner} from '../web/trains/plan.mts';

const record=(extra={})=>({line:'9호선',trainNo:'9001',station:'나',destination:'라',direction:'하행',status:'출발',...extra});

async function setup(t,timing={},extra={}){
  // 가 → 나 → 다 → 라, 역 사이 1 km. 급행은 나를 통과한다.
  const stations=['가','나','다','라'].map((name,i)=>({id:i+1,name,lines:[{name:'9호선'}],express:i===1?[]:['9호선']}));
  const {stationByLine,route}=createRouter({stations,paths:{'9호선':[[1,2,3,4]]}});
  const merc=s=>({x:(s.id-1)*1000,y:0,meterInMercatorCoordinateUnits:()=>1});
  const geom=(_line,a,b)=>({total:Math.abs(b-a)*1000});
  let trains=[],ride=false,poseOf=null;
  const poses=new WeakMap(),requests=[];
  t.mock.method(globalThis,'fetch',async url=>{
    requests.push(url);
    return {ok:true,json:async()=>url==='./live-timing.json'?timing:{}};
  });
  const planner=createTrainPlanner({stations,stationByLine,key,normStatus,route,merc,geom,realGeom:geom,
    trainPose:p=>{if(poseOf)return {dist:poseOf(p)};assert.ok(poses.has(p),'보정할 계획의 자세가 준비되어 있음');return {dist:poses.get(p)}},
    mercStop:(_line,s)=>merc(s),catchup,catchupAt,predictStops:()=>3,isRide:()=>ride,getTrains:()=>trains,...extra});   // 기본 모드 설정 trains.predictStops
  // 두 비동기 초기화를 끝낸 뒤 계획을 바꿔야 늦게 온 자료가 테스트 배열을 덮지 않는다.
  await setImmediate();
  assert.deepEqual(requests,['./live-timing.json','./edge_times.json']);
  return {planner,stations,poses,setTrains:v=>{trains=v},setRide:v=>{ride=v},poseOf:v=>{poseOf=v}};
}

// 단계의 역과 진행률만 비교하고, 시간은 정차 · 주행과 마지막 대기를 따로 확인한다.
const phaseEdges=p=>p.phases.map(({from,to,k0,k1})=>[from.id,to.id,k0,k1]);
const dwellStations=p=>p.phases.filter(ph=>Number.isFinite(ph.dur)&&ph.k0===ph.k1).map(ph=>ph.k0===0?ph.from.id:ph.to.id);

for(const [status,lead,first] of [
  ['도착',0,[[1,2,.85,1],[2,3,0,0]]],
  ['출발',15,[]],
  ['진입',0,[[1,2,.75,.85],[1,2,.85,1],[2,3,0,0]]],
])test(`planTrain: ${status} 기록의 phases · seq · lead와 마지막 대기`,async t=>{
  const {planner,stations}=await setup(t),train=record({status}),p=planner.planTrain(train);
  assert.equal(p.t,train);
  assert.equal(p.id,'9호선:9001');
  assert.deepEqual(p.seq,stations);
  p.seq.forEach((s,i)=>assert.equal(s,stations[i],'노선의 역 객체를 그대로 쓴다'));
  assert.deepEqual(p.cum,[0,1000,2000,3000]);
  assert.equal(p.lead,lead);
  assert.deepEqual(phaseEdges(p),[...first,[2,3,0,1],[3,4,0,0],[3,4,0,1],[3,4,1,1]]);
  assert.ok(p.phases.slice(0,-1).every(ph=>Number.isFinite(ph.dur)&&ph.dur>0));
  assert.equal(p.phases.at(-1).dur,Infinity);
  if(status!=='출발'){
    const brake=p.phases.find(ph=>ph.k0===.85&&ph.k1===1);
    // 기본 zone 62: 도착 뒤 42초 = 감속 20(이하로 줄이지 않는다) + 정차 22
    assert.equal(brake.dur,20,'도착 뒤 감속 시간');
    assert.equal(p.phases.find(ph=>ph.from.id===2&&ph.k0===ph.k1).dur,22,'감속 뒤 정차 시간');
  }
});

test('planTrain: 역을 찾지 못하면 null',async t=>{
  const {planner}=await setup(t);
  assert.equal(planner.planTrain(record({station:'없는역'})),null);
});

test('planTrain: 급행은 비정차역에서 서지 않는다',async t=>{
  const {planner}=await setup(t),train=record({station:'가'});
  const normal=planner.planTrain(train),express=planner.planTrain({...train,express:true});
  assert.deepEqual(normal.seq.map(s=>s.id),[1,2,3,4]);
  assert.deepEqual(express.seq.map(s=>s.id),[1,2,3,4],'비정차역도 주행 경로에는 남는다');
  assert.deepEqual(dwellStations(normal),[2,3]);
  assert.deepEqual(dwellStations(express),[3],'나에서는 서지 않고 다음 급행역 다에서 선다');
  const into=express.phases.find(ph=>ph.from.id===1&&ph.to.id===2&&ph.k0!==ph.k1);
  const out=express.phases.find(ph=>ph.from.id===2&&ph.to.id===3&&ph.k0!==ph.k1);
  assert.equal(into.ease,'in','비정차역으로 들어가며 감속하지 않는다');
  assert.equal(out.ease,'out','비정차역을 떠나며 정차부터 가속하지 않는다');
  assert.equal(express.phases.at(-1).dur,Infinity);
});

test('planTrain: 완행은 배운 대피 대기(waits — 역 · 방향 · 출퇴근)만큼 서고, 급행 · 다른 방향 · 다른 때는 그대로',async t=>{
  // 수요일 13:00 KST(낮) · 08:00 KST(출퇴근)
  const day=Date.parse('2026-10-21T13:00:00+09:00'),rushAt=Date.parse('2026-10-21T08:00:00+09:00');let now=day;
  t.mock.method(Date,'now',()=>now);
  const {planner}=await setup(t,{lines:{'9호선':{zone:60,waits:{'2:하행:day':200,'3:하행:rush':180}}},default:{pace:1,zone:62,approach:40}});
  const train=record({station:'가'}),standAt=(p,id)=>p.phases.find(ph=>Number.isFinite(ph.dur)&&ph.k0===0&&ph.k1===0&&ph.from.id===id).dur;
  // zone 60: 감속 20 · 정차 20, 대피 200 이면 정차 20 + (200 − 60)
  assert.equal(standAt(planner.planTrain(train),2),160,'낮의 하행 완행은 나에서 대피');
  assert.equal(standAt(planner.planTrain(train),3),20,'다는 낮에 대피하지 않는다');
  assert.equal(standAt(planner.planTrain({...train,direction:'상행'}),2),20,'다른 방향은 그대로');
  assert.equal(standAt(planner.planTrain({...train,express:true}),3),20,'급행은 대피하지 않는다');
  now=rushAt;
  const rush=planner.planTrain(train);
  assert.equal(standAt(rush,2),20,'출퇴근에는 나에서 대피하지 않는다');
  assert.equal(standAt(rush,3),140,'출퇴근에는 다에서 대피');
});

test('planTrain: 출퇴근의 완행은 아침(am) · 저녁(pm) 대피를 먼저 읽고, 없으면 rush → stops → zone',async t=>{
  let now=0;t.mock.method(Date,'now',()=>now);
  const kst=v=>Date.parse(`${v}+09:00`),halves={'2:하행:am':80,'2:하행:pm':220,'3:하행:am':90};
  const old={zone:60,stops:{'2':70},waits:{'2:하행:rush':200,'2:하행:day':100,'3:하행:rush':180}};
  const file=line=>({lines:{'9호선':line},default:{pace:1,zone:62,approach:40}});
  const {planner}=await setup(t,file({...old,waits:{...old.waits,...halves}}));
  const train=record({station:'가'}),standAt=(p,id)=>p.phases.find(ph=>Number.isFinite(ph.dur)&&ph.k0===0&&ph.k1===0&&ph.from.id===id).dur;
  // zone 60: 정차 20 + (배운 값 − 60). 경계는 build_live_timing.py RUSH(평일 07:00–09:30 · 17:30–20:00, 끝 시각은 뺀다)
  for(const [at,want] of [['06:59:59',60],['07:00:00',40],['09:29:59',40],['09:30:00',60],['17:29:59',60],['17:30:00',180],['19:59:59',180],['20:00:00',60]]){
    now=kst(`2026-10-21T${at}`);
    assert.equal(standAt(planner.planTrain(train),2),want,`수요일 ${at}`);
  }
  now=kst('2026-10-24T08:00:00');
  assert.equal(standAt(planner.planTrain(train),2),60,'토요일 아침은 출퇴근 밖(day)');
  now=kst('2026-10-21T18:00:00');
  assert.equal(standAt(planner.planTrain(train),3),140,'pm 이 없는 역은 rush');
  assert.equal(standAt(planner.planTrain({...train,direction:'상행'}),2),30,'배운 대피가 없는 방향은 stops');
  assert.equal(standAt(planner.planTrain({...train,direction:'상행'}),3),20,'stops 도 없으면 zone');
  assert.equal(standAt(planner.planTrain({...train,express:true}),3),20,'급행은 읽지 않는다');
});

test('planTrain: 아침 · 저녁 열쇠가 없는 파일(옛 파일 · 다른 노선)은 rush 그대로',async t=>{
  let now=0;t.mock.method(Date,'now',()=>now);
  const {planner}=await setup(t,{lines:{'9호선':{zone:60,stops:{'3':70},waits:{'2:하행:rush':200}}},default:{pace:1,zone:62,approach:40}});
  const train=record({station:'가'}),standAt=(p,id)=>p.phases.find(ph=>Number.isFinite(ph.dur)&&ph.k0===0&&ph.k1===0&&ph.from.id===id).dur;
  for(const at of ['08:00:00','18:00:00']){
    now=Date.parse(`2026-10-21T${at}+09:00`);
    const plan=planner.planTrain(train);
    assert.equal(standAt(plan,2),160,`${at} rush`);
    assert.equal(standAt(plan,3),30,`${at} stops`);
  }
});

test('planTrain: 출퇴근 밖(주말 종일)에는 배운 정차(stops · zone)에 dayZone 을 더하고, 대피(waits) 역 · 출퇴근은 그대로',async t=>{
  // 수요일 13:00 KST(낮) · 08:00 KST(출퇴근) · 토요일 08:00 KST(주말은 종일 출퇴근 밖)
  const day=Date.parse('2026-10-21T13:00:00+09:00'),rushAt=Date.parse('2026-10-21T08:00:00+09:00'),weekend=Date.parse('2026-10-24T08:00:00+09:00');let now=day;
  t.mock.method(Date,'now',()=>now);
  const {planner}=await setup(t,{lines:{'9호선':{zone:60,stops:{'3':70},waits:{'2:하행:day':200},dayZone:-3}},default:{pace:1,zone:62,approach:40}});
  const train=record({station:'가'}),standAt=(p,id)=>p.phases.find(ph=>Number.isFinite(ph.dur)&&ph.k0===0&&ph.k1===0&&ph.from.id===id).dur;
  // zone 60: 감속 20 · 정차 20. 다는 stops 70 → 정차 30, 낮에는 −3
  assert.equal(standAt(planner.planTrain(train),3),27,'낮에는 역 정차에 dayZone');
  assert.equal(standAt(planner.planTrain(train),2),160,'대피 역은 waits 그대로(dayZone 을 더하지 않는다)');
  assert.equal(standAt(planner.planTrain({...train,direction:'상행'}),2),17,'waits 가 없는 방향은 노선 zone 에 dayZone');
  const arrived=planner.planTrain(record({station:'다',status:'도착'}));
  assert.equal(standAt(arrived,3),27,'도착 기록의 역도 같은 셈(감속은 그대로)');
  now=rushAt;
  assert.equal(standAt(planner.planTrain(train),3),30,'출퇴근에는 그대로');
  now=weekend;
  assert.equal(standAt(planner.planTrain(train),3),27,'주말은 아침에도 출퇴근 밖');
});

// 공휴일(live-timing.json 맨 위 holidays — 한국 날짜)은 평일이어도 주말처럼 종일 출퇴근 밖이다(build_live_timing.py rush 와 같은 규칙)
const HOLIDAY_LINE={zone:60,stops:{'3':70},waits:{'2:하행:am':80,'2:하행:pm':220,'2:하행:day':100},dayZone:-3};
const holidayFile=extra=>({lines:{'9호선':HOLIDAY_LINE},default:{pace:1,zone:62,approach:40},...extra});
const standsAt=p=>[2,3].map(id=>p.phases.find(ph=>Number.isFinite(ph.dur)&&ph.k0===0&&ph.k1===0&&ph.from.id===id).dur);
// 나는 대피 waits(정차 20 + 배운 값 − 60), 다는 stops 70 → 정차 30(출퇴근 밖이면 dayZone −3)
const AM=[40,30],PM=[180,30],OFF=[60,27];

test('planTrain: 평일 공휴일은 한국 날짜로 보고 주말처럼 종일 출퇴근 밖',async t=>{
  let now=0;t.mock.method(Date,'now',()=>now);
  const {planner}=await setup(t,holidayFile({holidays:['2026-12-25','2027-01-01']}));
  const train=record({station:'가'});
  for(const [at,want,why] of [
    ['2026-12-31T23:00:00Z',OFF,'1/1(금) 08:00 KST — UTC 로는 아직 12/31'],
    ['2027-01-01T18:00:00+09:00',OFF,'1/1 저녁'],
    ['2026-12-25T08:00:00+09:00',OFF,'성탄절(금) 아침'],
    ['2026-12-31T08:00:00+09:00',AM,'공휴일 전날(목) 아침'],
    ['2026-12-31T18:00:00+09:00',PM,'공휴일 전날 저녁'],
    ['2027-01-04T08:00:00+09:00',AM,'다음 월요일 아침'],
    ['2027-01-04T18:00:00+09:00',PM,'다음 월요일 저녁'],
    ['2027-01-04T13:00:00+09:00',OFF,'평일 낮'],
    ['2027-01-02T08:00:00+09:00',OFF,'토요일 아침'],
  ]){
    now=Date.parse(at);
    assert.deepEqual(standsAt(planner.planTrain(train)),want,why);
  }
});

test('planTrain: 공휴일은 한국 자정에 시작하고 끝난다',async t=>{
  // 출퇴근 시간대는 자정에 닿지 않으니, 자정 앞뒤 하루씩을 공휴일로 두고 그날 아침 · 저녁이 갈리는지 본다
  let now=0;t.mock.method(Date,'now',()=>now);
  const {planner}=await setup(t,holidayFile({holidays:['2026-12-30']}));   // 수요일
  const train=record({station:'가'});
  for(const [at,want,why] of [
    ['2026-12-29T19:59:59+09:00',PM,'전날 저녁 끝'],
    ['2026-12-29T23:59:59+09:00',OFF,'자정 1초 전(밤)'],
    ['2026-12-30T00:00:00+09:00',OFF,'자정(밤)'],
    ['2026-12-30T07:00:00+09:00',OFF,'공휴일 아침 — UTC 로는 전날 22시'],
    ['2026-12-30T17:30:00+09:00',OFF,'공휴일 저녁'],
    ['2026-12-31T07:00:00+09:00',AM,'다음 날 아침 — UTC 로는 공휴일 날짜'],
  ]){
    now=Date.parse(at);
    assert.deepEqual(standsAt(planner.planTrain(train)),want,why);
  }
});

test('planTrain: holidays 칸이 없거나 배열이 아니면 요일만 본다',async t=>{
  let now=0;t.mock.method(Date,'now',()=>now);
  const train=record({station:'가'});
  for(const extra of [{},{holidays:null},{holidays:'2027-01-01'},{holidays:{'2027-01-01':true}},{holidays:20270101},{holidays:[]}]){
    const {planner}=await setup(t,holidayFile(extra)),why=JSON.stringify(extra);
    now=Date.parse('2027-01-01T08:00:00+09:00');
    assert.deepEqual(standsAt(planner.planTrain(train)),AM,`${why} 금요일 아침`);
    now=Date.parse('2027-01-02T08:00:00+09:00');
    assert.deepEqual(standsAt(planner.planTrain(train)),OFF,`${why} 토요일 아침`);
  }
});

test('planTrain: 공휴일 아침에는 rushPace 도 쓰지 않는다',async t=>{
  let now=0;t.mock.method(Date,'now',()=>now);
  const run=async holidays=>{
    const {planner}=await setup(t,{lines:{'9호선':{pace:1,rushPace:2}},default:{pace:1,zone:62,approach:40},holidays});
    return planner.planTrain(record({station:'가'})).phases.filter(ph=>Number.isFinite(ph.dur)&&ph.k0!==ph.k1).reduce((sum,ph)=>sum+ph.dur,0);
  };
  now=Date.parse('2027-01-01T13:00:00+09:00');const noon=await run([]);
  now=Date.parse('2027-01-01T08:00:00+09:00');
  assert.ok(await run([])>noon,'목록에 없으면 금요일 아침은 rushPace');
  assert.equal(await run(['2027-01-01']),noon,'공휴일 아침은 낮과 같은 pace');
});

test('rebuild · clear · plans: 현재 배열 참조를 그대로 읽고 교체한다',async t=>{
  const {planner,setTrains}=await setup(t),initial=planner.plans;
  assert.equal(planner.plans,initial);
  assert.deepEqual(initial,[]);
  const a=record();
  setTrains([a,record({station:'없는역'})]);
  planner.rebuild();
  const first=planner.plans;
  assert.notEqual(first,initial);
  assert.equal(planner.plans,first);
  assert.equal(first.length,1,'못 찾은 역의 기록은 제외한다');
  assert.equal(first[0].t,a);
  // getter가 다음 호출 때 읽는 새 자료를 사용하며 옛 배열을 고치지 않는다.
  const b=record({trainNo:'9002',station:'다'});
  setTrains([b]);
  planner.rebuild();
  const second=planner.plans;
  assert.notEqual(second,first);
  assert.equal(planner.plans,second);
  assert.equal(second.length,1);
  assert.equal(second[0].t,b);
  assert.equal(first[0].t,a);
  planner.clear();
  const cleared=planner.plans;
  assert.notEqual(cleared,second);
  assert.equal(planner.plans,cleared);
  assert.deepEqual(cleared,[]);
  assert.equal(second[0].t,b);
});

test('replacePlans: 새 자료가 뒤로 가면 역 사이에서 서지 않고 다음 역까지 느리게(4 m/s) 간다',async t=>{
  const {planner,poses}=await setup(t);
  const old=planner.planTrain(record()),next=planner.planTrain(record());
  poses.set(old,1200);poses.set(next,1100);
  planner.replacePlans([old]);
  const array=[next];
  planner.replacePlans(array);
  assert.equal(planner.plans,array,'넘겨받은 배열을 복사하지 않는다');
  assert.equal(planner.plans[0],next);
  const station=next.cum.find(c=>c>=1200);
  assert.equal(next.hold,station,'다음 역 승강장이 끝(역 사이 멈춤이 열차 한 시간에 3 ~ 8번이었다, 2026-10-19)');
  assert.equal(next.creep.from,1200);
  assert.equal(next.creep.ms,Math.max(2000,(station-1200)/4*1000),'4 m/s 로');
  assert.equal(next.creep.linear,true);
  assert.ok(Number.isFinite(next.creep.at));
  assert.equal(next.glide,undefined);
  assert.equal(old.hold,undefined,'옛 계획에는 보정을 쓰지 않는다');
});

test('replacePlans: 새 자료가 조금 앞이면 glide로 차이를 메운다',async t=>{
  const {planner,poses}=await setup(t);
  const old=planner.planTrain(record()),next=planner.planTrain(record());
  poses.set(old,1200);poses.set(next,1250);
  planner.replacePlans([old]);
  const array=[next];
  planner.replacePlans(array);
  assert.equal(planner.plans,array);
  assert.equal(planner.plans[0],next);
  assert.equal(next.hold,undefined);
  assert.equal(next.creep,undefined);
  assert.ok(Number.isFinite(next.glide.at));
  assert.equal(catchupAt(next.glide.c,0).left,50,'처음에는 기존 위치를 유지한다');
  const middle=catchupAt(next.glide.c,next.glide.c.T/2);
  assert.ok(middle.left>0&&middle.left<50,'달리면서 점차 차이를 줄인다');
  assert.equal(catchupAt(next.glide.c,next.glide.c.T).left,0);
  assert.equal(catchupAt(next.glide.c,next.glide.c.T).done,true);
  assert.equal(old.glide,undefined);
});

test('setFrame · clock: 탑승 중에는 프레임 시각, 그 밖에는 현재 시각',async t=>{
  const {planner,setRide}=await setup(t);
  let now=1000;
  t.mock.method(globalThis.performance,'now',()=>now);
  assert.equal(planner.clock(),1000);
  setRide(true);
  assert.equal(planner.clock(),1000,'아직 프레임이 없으면 현재 시각');
  planner.setFrame(900);
  assert.equal(planner.frameClock,900);
  assert.equal(planner.clock(),900);
  now=1100;
  assert.equal(planner.clock(),900,'같은 프레임에서 시계가 들쭉날쭉하지 않는다');
  setRide(false);
  assert.equal(planner.clock(),1100);
  setRide(true);
  now=1150;
  assert.equal(planner.clock(),1150,'프레임이 250 ms 멈추면 현재 시각으로 돌아간다');
  planner.setFrame(1140);
  assert.equal(planner.frameClock,1140);
  assert.equal(planner.clock(),1140,'새 프레임이 오면 다시 그 프레임 시각');
});

test('타고 가기 내릴 역 시각 재료: 마지막 소식(alightNews) · 역 사이 초(hopSeconds) — 서버 journey_graph 와 같은 셈',async t=>{
  t.mock.method(globalThis,'fetch',async url=>({ok:true,json:async()=>url==='./live-timing.json'?{default:{pace:1,zone:62},lines:{'9호선':{pace:.9,rushPace:2}}}:{edges:{'9호선:1:2':100}}}));
  const stations=['가','나'].map((name,i)=>({id:i+1,name,lines:[{name:'9호선'}],express:[]})),{stationByLine,route}=createRouter({stations,paths:{'9호선':[[1,2]]}});
  const planner=createTrainPlanner({stations,stationByLine,key,normStatus,route,merc:()=>({x:0,y:0}),geom:()=>({total:0}),realGeom:()=>({total:0}),trainPose:()=>({dist:0}),mercStop:()=>({x:0,y:0}),catchup,catchupAt,predictStops:()=>3,isRide:()=>false,getTrains:()=>[]});
  await setImmediate();
  const row=record({status:'전역 출발',receivedAt:'2026-12-17 08:10:00'});
  assert.deepEqual(planner.alightNews({t:row}),{station:2,status:'전역출발',atMs:Date.parse('2026-12-17T08:10:00+09:00'),express:false,standS:52,departsAtMs:null});
  assert.equal(planner.alightNews({t:{...row,departsAt:'2026-12-17 08:12:00'}}).departsAtMs,Date.parse('2026-12-17T08:12:00+09:00'));
  assert.equal(planner.alightNews({t:{...row,station:'없는역'}}),null);
  assert.equal(planner.hopSeconds('9호선',2,1),117);
  assert.equal(planner.hopSeconds('9호선',1,3),null);
});

// 모드 전환: 바꾸기 전 자리를 적어 두고(keep) 새 예측에 옮긴다(rebuild(kept)). rebuild 안의 자세는 새 계획의 예측 자리라 trainPose 를 덮어쓴다.
async function switching(t,at,predicted,status='출발'){
  const r=await setup(t);r.setTrains([record({status})]);r.planner.rebuild();
  const old=r.planner.plans[0];r.poses.set(old,at);const kept=r.planner.keep();
  r.poseOf(p=>p===old?at:predicted);r.planner.rebuild(kept);
  return {...r,kept,plan:r.planner.plans[0],old};
}
test('모드 전환: 새 예측이 앞이면 보이던 자리에서 따라잡는다',async t=>{
  const {plan,old}=await switching(t,1200,1300);
  assert.notEqual(plan,old);assert.equal(plan.hold,undefined);
  assert.ok(Math.abs(catchupAt(plan.glide.c,0).left-100)<1e-6,'처음 그리는 자리 = 바꾸기 직전 자리');
  assert.equal(catchupAt(plan.glide.c,600).done,true,'끝나면 새 예측과 차이 0');
});
test('모드 전환: 보이던 자리가 조금 앞이면 뒤로 가지 않고 예측을 기다린다',async t=>{
  const {plan}=await switching(t,1210,1200);
  assert.equal(plan.creep.from,1210);assert.equal(plan.hold,2000);assert.equal(plan.glide,undefined);
});
test('모드 전환: 예측이 한참 뒤면(롤코 배속에서 나올 때) 새 예측 자리로 바로 간다',async t=>{
  const {plan}=await switching(t,2900,1200);
  assert.equal(plan.hold,undefined);assert.equal(plan.creep,undefined);assert.equal(plan.glide,undefined);
});
test('모드 전환: 차이가 없으면 아무것도 붙이지 않고, 적어 둔 것이 없으면 처음부터 다시',async t=>{
  const {plan,planner}=await switching(t,1200,1200);assert.equal(plan.glide,undefined);assert.equal(plan.hold,undefined);
  planner.rebuild();assert.equal(planner.plans[0].glide,undefined);
});
test('모드 전환: 화면 근처 열차만 잇고, 새 자리는 그 열차 하나만 셈한다',async t=>{
  const asked=[],r=await setup(t,{},{near:(_p,dist)=>dist<2000,rawPose:p=>{asked.push(p.id);return {dist:1300}}});
  r.setTrains([record(),record({trainNo:'9002'})]);r.planner.rebuild();
  r.planner.plans.forEach((p,i)=>r.poses.set(p,i?2500:1200));   // 새 계획에는 자세가 없다: 모두를 셈하는 trainPose 를 부르면 여기서 실패한다
  const kept=r.planner.keep();assert.deepEqual([...kept.keys()],['9호선:9001']);
  r.planner.rebuild(kept);assert.deepEqual(asked,['9호선:9001']);
  assert.ok(r.planner.plans[0].glide);assert.equal(r.planner.plans[1].glide,undefined);
});
