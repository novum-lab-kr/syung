import test from 'node:test';
import assert from 'node:assert/strict';
import {setLang} from '../web/i18n/index.mts';
import {funPlaceRows,funPlaceRowView,createFunPlaceLayer,funPlacePoints,funPlaceTapInfo,funPlaceView,funPlaceLook,funPlaceLabel,FUN_PLACES_URL,FUN_PLACE_LAYERS,FUN_PLACE_ZOOM} from '../web/map/fun_places.mts';

const tower={id:'hp-1',kind:'landmark',lat:37.551,lng:126.988,thumbnail:'https://example.com/small.jpg',name:'남산서울타워',i18n:{en:{name:'N Seoul Tower'}}};
const body=places=>({ok:true,places,attribution:['한국관광공사 TourAPI'],updatedAt:null});
const detail={id:'hp-1',kind:'landmark',lat:37.551,lng:126.988,image:'https://example.com/big.jpg',imageLicense:'Type3',name:'남산서울타워',address:'서울 용산구',overview:'전망대',i18n:{en:{name:'N Seoul Tower',overview:'Observatory'}}};

function fakeMap(hits=[]){
  const layers=new Map(),paint=[],data=[];
  return {layers,paint,data,addSource:(_id,source)=>data.push(source.data),getSource:()=>({setData:next=>data.push(next)}),hasImage:()=>true,
    addLayer:layer=>layers.set(layer.id,layer),getLayer:id=>layers.get(id),setLayoutProperty:(id,key,value)=>{layers.get(id).layout[key]=value},
    setPaintProperty:(...args)=>paint.push(args),queryRenderedFeatures:()=>hits};
}
const answering=(answer,asked=[])=>url=>{asked.push(url);return Promise.resolve({ok:true,json:()=>Promise.resolve(answer)})};

test('응답 → 지도 점: 자리 · 이름 있는 곳만 · i 는 응답 자리 · 모르는 종류는 etc',()=>{
  const points=funPlacePoints(body([{...tower,lat:NaN},tower,{...tower,name:' ',i18n:undefined},{...tower,kind:'constructor'}]));
  assert.deepEqual(points.features.map(f=>[f.properties.i,f.properties.kind]),[[1,'landmark'],[3,'etc']]);
  assert.deepEqual(funPlacePoints(null).features,[]);
  assert.equal(funPlaceLook('toString').name,'즐길 곳');
});

test('창: 누르자마자 목록 값 · 상세가 오면 채움 · 못 받으면 failed · 그림은 http(s) 만',()=>{
  assert.deepEqual(funPlaceView(tower,null,['출처']),{name:'남산서울타워',kind:'landmark',address:'',overview:'',image:'https://example.com/small.jpg',source:'출처',state:'loading'});
  const full=funPlaceView(tower,detail,[]);
  assert.deepEqual([full.address,full.overview,full.image,full.state],['서울 용산구','전망대','https://example.com/big.jpg','ready']);
  assert.equal(funPlaceView(tower,{...detail,image:''},[]).image,'https://example.com/small.jpg');
  assert.equal(funPlaceView({...tower,thumbnail:'javascript:alert(1)'},'failed',[]).image,'');
  assert.equal(funPlaceView(tower,'failed',[]).state,'failed');
});

test('외국어: 그 언어 글이 있으면 그것 · 빠진 칸은 한국어 · 앱에는 늘 원문',()=>{
  setLang('en');
  try{
    const said=funPlaceView(tower,detail,[]);
    assert.deepEqual([said.name,said.overview,said.address],['N Seoul Tower','Observatory','서울 용산구']);
    assert.deepEqual(funPlaceTapInfo(tower),{id:'hp-1',kind:'landmark',name:'남산서울타워',thumbnail:'https://example.com/small.jpg',lat:37.551,lng:126.988});
  }finally{setLang('ko')}
});

test('기본 꺼짐: 켜야 받고 그린다(줌 15 부터) · 다시 켜도 또 받지 않음 · 끄면 숨기고 누르기도 없음',async()=>{
  const map=fakeMap([{properties:{i:1}},{properties:{i:0}},{properties:{i:1}}]),asked=[],layer=createFunPlaceLayer({map,fetcher:answering(body([tower,{...tower,id:'hp-2'}]),asked),theme:'light'});
  layer.setEnabled(false);assert.equal(asked.length+map.layers.size,0);
  layer.setEnabled(true);await layer.load();
  assert.deepEqual(asked,[FUN_PLACES_URL]);
  for(const id of FUN_PLACE_LAYERS){assert.equal(map.layers.get(id).minzoom,FUN_PLACE_ZOOM);assert.equal(map.layers.get(id).layout.visibility,'visible')}
  assert.equal(map.data.at(-1).features.length,2);
  assert.deepEqual(layer.pickAt({x:1,y:1}).map(place=>place.id),['hp-2','hp-1']);   // 겹친 곳은 위에 보이는 것부터 · 핀과 이름표가 둘 다 걸려도 한 번
  layer.setEnabled(false);layer.setEnabled(true);await layer.load();assert.equal(asked.length,1);
  layer.setEnabled(false);assert.deepEqual(layer.pickAt({x:1,y:1}),[]);
  assert.equal(map.layers.get(FUN_PLACE_LAYERS[0]).layout.visibility,'none');
});

test('서버가 아직 빈 목록이면 다음에 켤 때 다시 받는다 · 실패는 조용히',async()=>{
  const asked=[],layer=createFunPlaceLayer({map:fakeMap(),fetcher:answering(body([]),asked),theme:'light'});
  await layer.load();await layer.load();assert.equal(asked.length,2);
  const down=createFunPlaceLayer({map:fakeMap(),fetcher:()=>Promise.reject(new Error('끊김')),theme:'dark'});
  await down.load();assert.equal(await down.detail('hp-1'),'failed');
});

test('받기가 끝날 때마다 알리고 보일 곳이 없으면 failed · 다시 받아 곳이 오면 풀린다',async()=>{
  let turn=0,told=[];
  const answers=[()=>Promise.reject(new Error('끊김')),async()=>({ok:false,json:async()=>({})}),async()=>({ok:true,json:async()=>body([])}),async()=>({ok:true,json:async()=>body([tower])})];
  const layer=createFunPlaceLayer({map:fakeMap(),fetcher:()=>answers[turn++](),theme:'light',onLoad:()=>told.push(layer.failed)});
  assert.equal(layer.failed,false);
  for(let i=0;i<4;i++){const wait=layer.load();assert.equal(layer.failed,false);await wait}   // 받는 중에는 문구를 거둔다
  assert.deepEqual(told,[true,true,true,false]);
});

test('상세 받기: id 는 주소에 맞게 바꿔 싣는다 · 경로 보기 흐림은 켜기 전 값도 따른다',async()=>{
  const asked=[],map=fakeMap(),layer=createFunPlaceLayer({map,fetcher:answering({ok:true,place:detail},asked),theme:'light'});
  assert.equal((await layer.detail('a&b')).id,'hp-1');assert.equal(asked[0],`${FUN_PLACES_URL}/detail?id=a%26b`);
  layer.setFade(.3);layer.setEnabled(true);assert.equal(map.layers.get(FUN_PLACE_LAYERS[0]).paint['circle-opacity'],.3);
  layer.setFade(1);assert.deepEqual(map.paint,[[FUN_PLACE_LAYERS[0],'circle-opacity',1],[FUN_PLACE_LAYERS[0],'circle-stroke-opacity',1],[FUN_PLACE_LAYERS[1],'text-opacity',1]]);
});

test('핀 이름: 한글은 행사와 같은 길이 · 라틴은 길게',()=>{
  assert.equal(funPlaceLabel('National Palace Museum'),'National Palace Museum');
  assert.match(funPlaceLabel('National Museum of Korean Contemporary History'),/^National Museum of Korean.*…$/);
  assert.ok(funPlaceLabel('가락농수산물종합도매시장').endsWith('…'));
});

test('명소 탭 줄: 가까운 차례 · i 는 응답의 자리 · 자리나 이름 없는 곳은 뺀다 · 행사 줄과 같은 칸',()=>{
  const near={...tower,id:'near',kind:'market',lat:37.5,lng:127,thumbnail:'javascript:alert(1)'},far={...tower,id:'far',lat:37.6,lng:127};
  const rows=funPlaceRows(body([far,{...near,name:' ',i18n:undefined},{...near,lat:NaN},near]),{lat:37.5,lng:127.001});
  assert.deepEqual(rows.map(row=>[row.i,row.place.id]),[[3,'near'],[0,'far']]);
  const {place,color}=funPlaceRowView(rows[0]);
  assert.equal(place.kind,'시장');assert.equal(place.walk,'90m');assert.equal(place.image,'');assert.equal(place.event,'');assert.equal(color,funPlaceLook('market').color);
  assert.deepEqual(funPlaceRows(null,{lat:37.5,lng:127}),[]);
});
