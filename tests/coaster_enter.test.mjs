import test from 'node:test';
import assert from 'node:assert/strict';
import {createCoasterEnter} from '../web/modes/coaster/enter.mts';

// 시간은 손으로 돌린다. 지도는 부른 것만 적는 stub.
function setup({pitch=45,zoom=15}={}){
  let now=0,timer=null,ready=false,moving=false,ended=null,blocked=false,loaded=false;const eases=[],stops=[],touch={},asked=[];
  const map={getPitch:()=>pitch,getZoom:()=>zoom,isMoving:()=>moving,easeTo(view){eases.push(view);moving=true},stop(){stops.push(now);moving=false;ended?.();ended=null},
    once(_name,done){ended=done},getCanvasContainer:()=>({addEventListener(name,done){touch[name]=done}})};
  const enter=createCoasterEnter({map,urls:['a.bin','b.json'],loaded:()=>loaded,trackReady:()=>ready,blocked:()=>blocked,now:()=>now,
    later:done=>{timer=done;return 1},forget(){timer=null},fetcher:url=>{const job={url};job.done=new Promise((ok,fail)=>{job.ok=()=>ok({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});job.fail=()=>fail(Error('끊김'))});asked.push(job);return job.done}});
  const run=ms=>{for(const until=now+ms;now<until&&timer;){now+=50;const done=timer;timer=null;done()}};
  return {enter,eases,stops,touch,asked,run,now:()=>now,waiting:()=>!!timer,setReady:v=>{ready=v},setMoving:v=>{moving=v},setBlocked:v=>{blocked=v},setLoaded:v=>{loaded=v},setPitch:v=>{pitch=v},end(){moving=false;ended?.();ended=null}};
}

test('기울이기: 첫 선로가 나온 뒤에 한 번만 움직인다',()=>{
  const r=setup({zoom:13});r.enter.tilt();assert.equal(r.eases.length,0,'누른 순간에는 멈춰 있다');
  r.run(300);assert.equal(r.eases.length,0);
  r.setReady(true);r.run(50);assert.deepEqual(r.eases,[{pitch:60,zoom:14.5,duration:900}]);
  r.end();r.run(3000);assert.equal(r.eases.length,1);
});
test('기울이기: 선로가 늦어도 1.5초면 움직이고, 선로를 안 그리는 줌이면 바로 움직인다',()=>{
  const r=setup();r.enter.tilt();r.run(1450);assert.equal(r.eases.length,0);r.run(50);assert.equal(r.eases.length,1);
  const far=setup({zoom:11});far.enter.tilt();assert.equal(far.eases.length,1);
});
test('기울이기: 이미 기울어 있으면(50 이상) 움직이지 않는다',()=>{
  const r=setup({pitch:55});r.enter.tilt();r.run(3000);assert.equal(r.eases.length,0);
  const late=setup();late.enter.tilt();late.setPitch(60);late.run(3000);assert.equal(late.eases.length,0,'기다리는 사이 기울었으면 그대로');
});
for(const name of ['pointerdown','touchstart','wheel'])test(`기울이기: 지도를 만지면(${name}) 기다림도 움직임도 멈춘다`,()=>{
  const r=setup();r.enter.tilt();r.run(200);r.touch[name]();r.setReady(true);r.run(3000);assert.equal(r.eases.length,0);assert.equal(r.stops.length,0,'움직이기 전이면 지도를 건드리지 않는다');
  r.enter.tilt();r.run(50);assert.equal(r.eases.length,1);r.touch[name]();assert.equal(r.stops.length,1);
  r.touch[name]();assert.equal(r.stops.length,1,'우리가 움직이는 중이 아니면 남의 이동을 끊지 않는다');
});
test('기울이기: 다른 이동이 끝나길 기다리고, 오래 끝나지 않으면 그만둔다',()=>{
  const r=setup();r.setReady(true);r.setMoving(true);r.enter.tilt();r.run(2000);assert.equal(r.eases.length,0);r.setMoving(false);r.run(50);assert.equal(r.eases.length,1);
  const long=setup();long.setReady(true);long.setMoving(true);long.enter.tilt();long.run(9000);assert.equal(long.eases.length,0);assert.equal(long.waiting(),false);
});
test('기울이기: 거두면(롤코 끄기 · 자리 되살리기) 움직이지 않고, 1인칭이면 하지 않는다',()=>{
  const r=setup();r.enter.tilt();r.enter.cancel();r.setReady(true);r.run(3000);assert.equal(r.eases.length,0);
  r.setReady(false);r.enter.tilt();r.setBlocked(true);r.run(3000);assert.equal(r.eases.length,0);assert.equal(r.waiting(),false);
});

test('자료 미리 받기: 메뉴를 여러 번 열어도 한 번만 받고, 받는 중 누르면 끝난 뒤 읽는다',async()=>{
  const r=setup();let reads=0;const read=()=>{reads++;return Promise.resolve()};
  r.enter.warm();r.enter.warm();assert.deepEqual(r.asked.map(j=>j.url),['a.bin','b.json']);
  const ready=r.enter.ready(read);assert.equal(reads,0,'같은 파일을 두 번 받지 않는다');
  r.asked.forEach(j=>j.ok());await ready;assert.equal(reads,1);
  r.enter.warm();assert.equal(r.asked.length,2);
});
test('자료 미리 받기: 실패해도 누르면 읽고, 다음에 메뉴를 열면 다시 받는다',async()=>{
  const r=setup();let reads=0;r.enter.warm();const ready=r.enter.ready(()=>{reads++;return Promise.resolve()});
  r.asked[0].fail();r.asked[1].ok();await ready;assert.equal(reads,1);
  r.enter.warm();assert.equal(r.asked.length,4);
});
test('자료 미리 받기: 이미 읽었으면 받지 않고, 받는 중이 아니면 바로 읽는다',()=>{
  const r=setup();r.setLoaded(true);r.enter.warm();assert.equal(r.asked.length,0);
  let reads=0;r.enter.ready(()=>{reads++;return Promise.resolve()});assert.equal(reads,1);
});

test('바꾸기 전 기다림: 준비가 끝나고 화면이 한 번 그려진 뒤에 풀린다',async()=>{
  const frames=[],timers=[];let loaded;const map={getCanvasContainer:()=>({addEventListener(){}})};
  const enter=createCoasterEnter({map,urls:[],loaded:()=>true,trackReady:()=>true,blocked:()=>false,frame:done=>frames.push(done),later:(done,ms)=>timers.push({done,ms})});
  const tick=()=>new Promise(done=>setImmediate(done));
  let open=false;enter.shown(new Promise(done=>{loaded=done})).then(()=>{open=true});
  await tick();assert.equal(frames.length,0,'받는 동안에는 프레임을 기다리지 않는다');
  loaded();await tick();assert.equal(frames.length,1);assert.equal(open,false);
  frames[0]();await tick();assert.equal(open,false,'프레임 콜백은 그리기 앞이다');
  timers.at(-1).done();await tick();assert.equal(open,true);
  let hidden=false;enter.shown(true).then(()=>{hidden=true});await tick();const wait=timers.at(-1);assert.equal(wait.ms,300);
  wait.done();await tick();assert.equal(hidden,true,'가려진 탭이라 프레임이 안 와도 바꾼다');
  await assert.rejects(enter.shown(Promise.reject(Error('끊김'))),/끊김/);
});
