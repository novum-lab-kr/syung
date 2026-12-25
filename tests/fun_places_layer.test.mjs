import test from 'node:test';
import assert from 'node:assert/strict';
import {setLang} from '../web/i18n/index.mts';
import {FAMOUS_PLACES} from '../web/lib/famous-places.mts';
import {placeLabel} from '../web/lib/place-name.mts';
import {funPlaceRows,funPlaceRowView,createFunPlaceLayer,funPlacePoints,funPlaceRouteName,funPlaceTapInfo,funPlaceView,funPlaceLook,funPlaceLabel,FUN_PLACES_URL,FUN_PLACE_LAYERS,FUN_PLACE_LOOK,FUN_PLACE_ZOOM,SIGHT_GROUPS} from '../web/map/fun_places.mts';

const tower={id:'hp-1',kind:'landmark',lat:37.551,lng:126.988,thumbnail:'https://example.com/small.jpg',name:'남산서울타워',i18n:{en:{name:'N Seoul Tower'}}};
const body=places=>({ok:true,places,attribution:['한국관광공사 TourAPI'],updatedAt:null});
const detail={id:'hp-1',kind:'landmark',lat:37.551,lng:126.988,image:'https://example.com/big.jpg',imageLicense:'Type3',name:'남산서울타워',address:'서울 용산구',overview:'전망대',i18n:{en:{name:'N Seoul Tower',overview:'Observatory'}}};

function fakeMap(hits=[]){
  const layers=new Map(),paint=[],data=[];
  return {layers,paint,data,addSource:(_id,source)=>data.push(source.data),getSource:()=>({setData:next=>data.push(next)}),hasImage:()=>true,
    addLayer:layer=>layers.set(layer.id,layer),getLayer:id=>layers.get(id),setLayoutProperty:(id,key,value)=>{layers.get(id).layout[key]=value},
    setFilter:(id,filter)=>{layers.get(id).filter=filter},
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
  assert.deepEqual(funPlaceView(tower,null,['출처']),{name:'남산서울타워',kind:'landmark',address:'',overview:'',homepage:'',image:'https://example.com/small.jpg',source:'출처',state:'loading'});
  const full=funPlaceView(tower,detail,[]);
  assert.deepEqual([full.address,full.overview,full.image,full.state],['서울 용산구','전망대','https://example.com/big.jpg','ready']);
  assert.equal(funPlaceView(tower,{...detail,image:''},[]).image,'https://example.com/small.jpg');
  assert.equal(funPlaceView({...tower,thumbnail:'javascript:alert(1)'},'failed',[]).image,'');
  assert.equal(funPlaceView(tower,'failed',[]).state,'failed');
});

test('외국어: 그 언어 글이 있으면 그것 · 빠진 이름 · 주소는 로마자 · 앱에는 늘 원문',()=>{
  setLang('en');
  try{
    const said=funPlaceView(tower,detail,[]);
    assert.deepEqual([said.name,said.overview],['N Seoul Tower','Observatory']);assert.doesNotMatch(said.address,/[가-힣]/);assert.match(said.address,/^Seoul /);
    assert.deepEqual(funPlaceTapInfo(tower),{id:'hp-1',kind:'landmark',name:'남산서울타워',thumbnail:'https://example.com/small.jpg',lat:37.551,lng:126.988});
  }finally{setLang('ko')}
});

test('가는 길로 넘기는 이름: 번역이 있으면 번역 · 없으면 한국어 원문(저장되는 값이라 로마자로 바꾸지 않는다)',()=>{
  setLang('en');
  try{
    assert.equal(funPlaceRouteName(tower),'N Seoul Tower');
    const bare={...tower,i18n:undefined};
    assert.doesNotMatch(funPlaceView(bare,null,[]).name,/[가-힣]/);
    assert.equal(funPlaceRouteName(bare),'남산서울타워');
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

test('명소 묶음: 열두 종류가 다섯 묶음에 한 번씩 · 묶음 안은 핀 색이 같다 · 고른 묶음만 가까운 차례로 · 모르는 종류는 전체에만',()=>{
  const kinds=SIGHT_GROUPS.flatMap(group=>group.kinds);
  assert.deepEqual([...kinds].sort(),Object.keys(FUN_PLACE_LOOK).filter(kind=>kind!=='etc').sort());
  for(const group of SIGHT_GROUPS)for(const kind of group.kinds)assert.equal(funPlaceLook(kind).color,funPlaceLook(group.look).color);
  const places=body([{...tower,id:'절',kind:'temple',lat:37.6},{...tower,id:'새것',kind:'aquarium'},{...tower,id:'궁',kind:'heritage_site'},tower]),from={lat:37.55,lng:126.988};
  const ids=group=>funPlaceRows(places,from,group).map(row=>row.place.id);
  assert.deepEqual(ids('history'),['궁','절']);assert.deepEqual(ids('landmark'),['hp-1']);assert.deepEqual(ids('market'),[]);
  assert.equal(ids('all').length,4);assert.ok(ids('all').includes('새것'));
});

test('지도 점도 고른 묶음만: 켜기 전에 골라도 따른다 · 전체면 풀린다',()=>{
  const map=fakeMap(),layer=createFunPlaceLayer({map,fetcher:answering(body([tower])),theme:'light'});
  layer.setGroup('park');layer.setEnabled(true);assert.equal(layer.group,'park');
  for(const id of FUN_PLACE_LAYERS)assert.deepEqual(map.layers.get(id).filter,['in',['get','kind'],['literal',['park','nature']]]);
  layer.setGroup('all');for(const id of FUN_PLACE_LAYERS)assert.equal(map.layers.get(id).filter,null);
});

test('자세히 보기 주소: 그 언어 → 한국어 쪽 · http(s) 만 · 옛 서버(칸 없음)는 빈 글자',()=>{
  const linked={...detail,homepage:'http://ko.example.com',i18n:{en:{homepage:'https://example.com/eng'}}};
  assert.equal(funPlaceView(tower,linked,[]).homepage,'http://ko.example.com');
  setLang('en');
  try{assert.equal(funPlaceView(tower,linked,[]).homepage,'https://example.com/eng')}finally{setLang('ko')}
  setLang('ja');
  try{assert.equal(funPlaceView(tower,linked,[]).homepage,'http://ko.example.com')}finally{setLang('ko')}
  assert.equal(funPlaceView(tower,{...detail,homepage:'javascript:alert(1)'},[]).homepage,'');
  assert.equal(funPlaceView(tower,detail,[]).homepage,'');
});

test('목록의 틀린 외국어 이름은 지도 이름표 · 목록 줄 · 창 제목 · 가는 길 어디에도 안 나온다: 공식 이름 · 없으면 소리대로',()=>{
  const wrongChung="Sookmyung Women's University Chung Young Yang Embroidery Museum";
  const sight=(name,wrong,ja)=>({...tower,name,i18n:{en:{name:wrong},ja:{name:ja},'zh-Hans':{name:wrong},'zh-Hant':{name:wrong}}});
  const daily=sight('북촌생활사박물관','Bukchon Museum','北村生活史博物館'),sookmyung=sight('숙명여자대학교 박물관',wrongChung,'スンミョン女子大学博物館'),buk=sight('서울시립 북서울미술관','Seoul Museum of Art (SeMA)','ソウル市立北ソウル美術館');
  const shownAt=place=>[funPlaceView(place,null,[]).name,funPlaceView(place,{...detail,name:place.name,i18n:place.i18n},[]).name,funPlaceRowView({i:0,place,metres:10}).place.name];
  const pin=place=>funPlacePoints(body([place])).features[0].properties.name.replace(/\s+/g,' ');
  const official={en:'Seoul Museum of Art Buk Seoul','zh-Hans':'首尔市立北首尔美术馆','zh-Hant':'北首爾市立美術館'};
  try{
    for(const code of ['en','zh-Hans','zh-Hant']){
      setLang(code);
      const read=placeLabel(sookmyung.name);
      assert.deepEqual(shownAt(sookmyung),[read,read,read]);
      assert.equal(pin(sookmyung),funPlaceLabel(read).replace(/\s+/g,' '));
      assert.equal(funPlaceRouteName(sookmyung),sookmyung.name);   // 번역이 없는 곳처럼 원문을 넘긴다(길 안내가 소리대로 적는다)
      // 북촌박물관과 글이 같아도 이 박물관 이름이 맞다 — 목록 값 그대로
      assert.deepEqual([...shownAt(daily),funPlaceRouteName(daily)],Array(4).fill('Bukchon Museum'));
      assert.equal(pin(daily),funPlaceLabel('Bukchon Museum').replace(/\s+/g,' '));
      assert.deepEqual([...shownAt(buk),funPlaceRouteName(buk)],Array(4).fill(official[code]));
      assert.equal(pin(buk),funPlaceLabel(official[code]).replace(/\s+/g,' '));
      assert.equal(FAMOUS_PLACES.find(place=>place.name===buk.name).i18n[code].name,official[code],'길 안내 장부와 같은 이름');
      // 같은 외국어 이름의 진짜 주인은 그대로
      assert.equal(funPlaceRouteName(sight('북촌박물관','Bukchon Museum','')),'Bukchon Museum');
      assert.equal(funPlaceRouteName(sight('숙명여자대학교 정영양자수박물관',wrongChung,'')),wrongChung);
    }
    setLang('ja');for(const place of [daily,sookmyung,buk])assert.deepEqual([...shownAt(place),funPlaceRouteName(place)],Array(4).fill(place.i18n.ja.name));
    setLang('ko');for(const place of [daily,sookmyung,buk])assert.deepEqual([...shownAt(place),funPlaceRouteName(place)],Array(4).fill(place.name));
  }finally{setLang('ko')}
});
