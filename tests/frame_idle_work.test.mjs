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
test('출구 번호판: 같은 출구 자료면 번호를 다시 모으지 않고, 자료가 바뀌면 다시 본다', () => {
  let reads=0;const data=()=>({get 1(){reads++;return [[127,37,'1']]}});let exits=data();
  const pillars=new ExitPillars({getExits:()=>exits,document:{}});pillars.key='1';   // 이미 만든 번호판과 같은 번호 — 캔버스를 다시 그리지 않는 길
  pillars.atlas();assert.equal(reads,1);pillars.atlas();pillars.atlas();assert.equal(reads,1);
  exits=data();pillars.atlas();assert.equal(reads,2);
});
