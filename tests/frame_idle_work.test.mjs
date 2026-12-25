import test from 'node:test';
import assert from 'node:assert/strict';
import {createCoasterTrack} from '../web/modes/coaster/track.mts';
import {ExitPillars} from '../web/map/platform.mts';

// 바뀐 것이 없는 장에서 되풀이하던 셈이 되돌아오지 않는지(2026-12-24 폰 발열 · 배터리)
function track(pieces) {
  const built=[];let frames=0;const at=(lng,lat)=>({x:lng,y:lat});
  const map={getZoom:()=>15,getBounds:()=>({getSouthWest:()=>at(0,1),getNorthEast:()=>at(1,0)})};
  const T=createCoasterTrack({map,maplibregl:{MercatorCoordinate:{fromLngLat:p=>p}},HOME:{},paths:{},byId:new Map(),colors:{},PHONE:true,isCoaster:()=>true,getSelected:()=>'all',trainFrameSoon(){frames++},
    coasterTrackVertexShader:()=>'',COASTER_TRACK_FS:'',buildCoasterTrackMesh(){},geom(){},coasterProfile(){},coasterAt(){},coasterRises(){},loopD(){},corkOf(){},rolled(){},CORK_HEART:0,edgeOffset(){},hexRGB(){},coasterBodyPx(){},cityViaduct:{}});
  T.p={};T.cache=new Map();T.bytes=0;T.pieces=()=>pieces;T.piece=(piece,lvl)=>{built.push(piece.id);T.cache.set(piece.id+':'+lvl,{b:null,n:0})};
  const render=()=>{const real=performance.now;let asked=0;performance.now=()=>{asked++;return real.call(performance)};try{T.render({},null,0)}finally{performance.now=real}return asked};
  return {render,built,frames:()=>frames};
}
const piece=(id,x)=>({id,e:{id,line:'2호선'},box:[x,.4,x+.01,.5]});

test('롤코 선로: 미리 지을 조각이 없으면 조각마다 시각을 묻지 않고 다음 장도 부르지 않는다', () => {
  const T=track(Array.from({length:2000},(_,i)=>piece('far'+i,5+i)));
  assert.ok(T.render()<5);assert.equal(T.built.length,0);assert.equal(T.frames(),0);
});
test('롤코 선로: 화면 둘레의 조각은 전처럼 미리 짓고 한 번만 짓는다', () => {
  const T=track([piece('near',1.3),piece('far',9)]);   // 화면(0~1) 밖 · 미리 짓는 둘레(폭 0.6) 안
  T.render();assert.deepEqual(T.built,['near']);T.render();assert.deepEqual(T.built,['near']);
});
// 롤코로 바꾼 순간 전 노선 준비(조각 목록 → 기둥 → 전구)를 한 장에 다 하지 않는지(2026-12-25 전환 끊김)
function prepTrack(edgeCount) {
  let frames=0,clock=0;const log=[],deleted=[],at=(lng,lat)=>({x:lng,y:lat});
  const map={getZoom:()=>15,getBounds:()=>({getSouthWest:()=>at(0,1),getNorthEast:()=>at(1,0)})};
  const T=createCoasterTrack({map,maplibregl:{MercatorCoordinate:{fromLngLat:p=>p}},HOME:{},paths:{},byId:new Map(),colors:{},PHONE:true,isCoaster:()=>true,getSelected:()=>'all',trainFrameSoon(){frames++},
    coasterTrackVertexShader:()=>'',COASTER_TRACK_FS:'',buildCoasterTrackMesh(){},geom(){},coasterProfile(){},coasterAt(){},coasterRises(){},loopD(){},corkOf(){},rolled(){},CORK_HEART:0,edgeOffset(){},hexRGB(){},coasterBodyPx(){},cityViaduct:{}});
  T.p={};T.gl={deleteBuffer:b=>deleted.push(b)};T.cache=new Map();T.bytes=0;T.edges=Array.from({length:edgeCount},(_,i)=>({id:'e'+i,line:'2호선',lo:i,hi:i+1}));
  T.edgePieces=(e,list)=>{log.push('p'+e.id);list.push({id:e.id+':0',e,box:[9,9,9,9]})};T.edgeColumns=e=>log.push('c'+e.id);T.edgeBulbs=(e,P)=>{log.push('b'+e.id);P.out.push(1,2,3);P.rgb.push(4,5,6)};
  // 가장자리 하나가 한 장 몫(8 ms)을 다 쓰는 느린 기기 흉내: 시각을 물을 때마다 10 ms 지남
  const render=()=>{const real=performance.now;performance.now=()=>clock+=10;try{T.render(T.gl,null,0)}finally{performance.now=real}};
  return {T,render,log,deleted,frames:()=>frames};
}
test('롤코 선로: 준비는 장마다 조금씩 하고, 끝나기 전에는 전구 자리를 셈하지 않는다', async () => {
  const {T,render,log,frames}=prepTrack(2);T.begin();
  const empty=T.bulbs();assert.equal(empty.length,0);let told=false;const waiting=T.ready().then(()=>{told=true});
  render();assert.deepEqual(log,['pe0'],'한 장에 한 가장자리');assert.equal(frames(),1,'다음 장을 부른다');assert.equal(T.bulbs(),empty,'같은 빈 배열(밤 조명이 다시 올리지 않는다)');
  for(let i=0;i<5;i++)render();
  assert.deepEqual(log,['pe0','pe1','ce0','ce1','be0','be1'],'목록 → 기둥 → 전구 차례');
  assert.equal(T.prep,null);assert.equal(T.list.length,2);assert.deepEqual([...T.bulbs()],[1,2,3,1,2,3]);assert.deepEqual([...T.bulbRgb],[4,5,6,4,5,6]);
  await waiting;assert.ok(told,'기다리던 쪽(놀이기구 자리)을 깨운다');assert.equal(T.ready(),null);
});
test('롤코 선로: 고가 높이가 바뀌어 다시 준비하는 동안 전에 지은 버퍼를 그대로 두고, 끝나면 한꺼번에 바꾼다', () => {
  const {T,render,log,deleted}=prepTrack(1);T.begin();T.step(Infinity);log.length=0;
  const before=T.bulbs(),list=T.list;T.cache.set('old',{b:'buf',n:0});T.stale=true;
  render();assert.deepEqual(log,['pe0']);assert.equal(T.cache.size,1,'준비 중에는 안 지운다');assert.equal(T.bulbs(),before);assert.equal(T.list,list);
  render();render();assert.equal(T.prep,null);assert.deepEqual(deleted,['buf']);assert.notEqual(T.list,list);assert.notEqual(T.bulbs(),before);
});
test('롤코 선로: 목록을 바로 달라고 하면(pieces) 남은 준비를 끝까지 한다', () => {
  const {T,log}=prepTrack(2);T.begin();
  assert.equal(T.pieces().length,2);assert.equal(log.length,6);assert.equal(T.prep,null);
});
test('출구 번호판: 같은 출구 자료면 번호를 다시 모으지 않고, 자료가 바뀌면 다시 본다', () => {
  let reads=0;const data=()=>({get 1(){reads++;return [[127,37,'1']]}});let exits=data();
  const pillars=new ExitPillars({getExits:()=>exits,document:{}});pillars.key='1';   // 이미 만든 번호판과 같은 번호 — 캔버스를 다시 그리지 않는 길
  pillars.atlas();assert.equal(reads,1);pillars.atlas();pillars.atlas();assert.equal(reads,1);
  exits=data();pillars.atlas();assert.equal(reads,2);
});
