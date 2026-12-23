import test from 'node:test';
import assert from 'node:assert/strict';
import {setLang} from '../web/i18n/index.mts';
import {eventLabel,eventEnd,EVENT_LAYERS,eventPoints,eventCardView,eventTapInfo,createEventLayer,EVENTS_URL,distanceText,eventRows,eventRowView,eventModalView,eventKind,eventKindCounts,eventLookId,eventKindColor,EVENT_KINDS,EVENT_LOOK} from '../web/map/events.mts';

const show={name:' 겨울 사진전 ',category:'전시/미술',venue:'구민회관',date:'2026-11-20~2026-12-31',free:true,fee:'',lat:37.5,lng:127.03,link:'https://culture.seoul.go.kr/x',image:'https://culture.seoul.go.kr/img?id=1'};
const body=events=>({ok:true,date:'2026-11-29',events,attribution:['서울 열린데이터광장 문화행사 정보(OA-15486)'],updatedAt:'2026-11-29T18:00:00+09:00'});

test('응답 → 지도 점: 좌표 · 이름 있는 것만 · i 는 응답 자리', ()=>{
  const points=eventPoints(body([show,{...show,lat:NaN},{...show,name:'  '},{...show,lng:126.9}]));
  assert.deepEqual(points.features.map(f=>[f.properties.i,f.properties.name,f.geometry.coordinates]),[[0,'겨울 사진전',[127.03,37.5]],[3,'겨울 사진전',[126.9,37.5]]]);
  assert.deepEqual(eventPoints(null).features,[]);
  assert.deepEqual(eventPoints({...body([show]),ok:false}).features,[]);
});

test('정보창 카드: 분류 · 장소 · 날짜 · 무료/요금 · 링크 · 그림은 http(s) 만', ()=>{
  assert.deepEqual(eventCardView(show),{name:'겨울 사진전',kind:'전시/미술',walk:'',event:'구민회관 · 2026-11-20~2026-12-31 · 무료',link:'https://culture.seoul.go.kr/x',image:'https://culture.seoul.go.kr/img?id=1'});
  const bad=eventCardView({...show,free:false,fee:'1만원',link:'javascript:alert(1)',image:'data:image/png,x'});
  assert.equal(bad.event,'구민회관 · 2026-11-20~2026-12-31 · 1만원');
  assert.equal(bad.link,'');assert.equal(bad.image,'');
});

test('자세히 보기 모달: 칸 따로 · 무료면 「무료」 · 링크 · 그림은 http(s) 만', ()=>{
  assert.deepEqual(eventModalView(show),{name:'겨울 사진전',kind:'전시/미술',venue:'구민회관',date:'2026-11-20~2026-12-31',fee:'무료',link:'https://culture.seoul.go.kr/x',image:'https://culture.seoul.go.kr/img?id=1'});
  const bad=eventModalView({...show,free:false,fee:' 1만원 ',link:'javascript:alert(1)',image:'data:image/png,x'});
  assert.equal(bad.fee,'1만원');assert.equal(bad.link,'');assert.equal(bad.image,'');
});

test('앱에 보낼 칸(eventTap): 글자 다듬기 · 링크 · 그림은 http(s) 만 · walk null · 행사 자리 lat · lng', ()=>{
  assert.deepEqual(eventTapInfo(show),{name:'겨울 사진전',category:'전시/미술',venue:'구민회관',date:'2026-11-20~2026-12-31',free:true,fee:'',link:'https://culture.seoul.go.kr/x',image:'https://culture.seoul.go.kr/img?id=1',walk:null,lat:37.5,lng:127.03});
  const bad=eventTapInfo({...show,link:'javascript:alert(1)',image:'data:image/png,x'});
  assert.equal(bad.link,'');assert.equal(bad.image,'');
});

// 가짜 지도: 층 · 소스 · 보이기만 기억한다
function fakeMap(hits=[]){
  const layers=new Map(),sources=new Map(),set=[],filters=new Map(),moved=[];
  return {layers,sources,set,filters,moved,setFilter:(id,filter)=>filters.set(id,filter),moveLayer:(id,before)=>moved.push([id,before]),
    addSource:(id,spec)=>sources.set(id,{data:spec.data,setData(d){this.data=d}}),getSource:id=>sources.get(id),
    addLayer:(spec)=>layers.set(spec.id,{...spec}),getLayer:id=>layers.get(id),hasImage:()=>true,
    setLayoutProperty:(id,k,v)=>{layers.get(id).layout[k]=v},setPaintProperty:(id,k,v)=>set.push([id,k,v]),
    queryRenderedFeatures:()=>hits};
}
const fetchOnce=(answer)=>{const calls=[];const fetcher=async url=>{calls.push(url);return {ok:true,json:async()=>answer}};return {calls,fetcher}};

test('기본 꺼짐: 켜기 전엔 받지도 그리지도 않고, 켜면 받아 그린다 · 끄면 숨김', async ()=>{
  const map=fakeMap(),{calls,fetcher}=fetchOnce(body([show]));
  const layer=createEventLayer({map,fetcher,theme:'light'});
  assert.equal(calls.length,0);assert.equal(map.layers.size,0);
  layer.setEnabled(true);await new Promise(r=>setTimeout(r,0));
  assert.deepEqual(calls,[EVENTS_URL]);
  assert.equal(map.sources.get('day-events').data.features.length,1);
  assert.equal(map.layers.get('day-events-dot').layout.visibility,'visible');
  layer.setEnabled(false);
  assert.equal(map.layers.get('day-events-dot').layout.visibility,'none');
  for(const id of EVENT_LAYERS)assert.equal(map.layers.get(id).layout.visibility,'none');
  layer.setEnabled(true);await new Promise(r=>setTimeout(r,0));
  assert.equal(calls.length,1,'30분 안엔 다시 받지 않는다');
});

test('누르기: 켜져 있을 때만 그 자리 행사 · 받기 실패는 조용히', async ()=>{
  const map=fakeMap([{properties:{i:0}}]),{fetcher}=fetchOnce(body([show]));
  const layer=createEventLayer({map,fetcher,theme:'dark'});
  assert.equal(layer.pickAt({x:1,y:1}),null);
  layer.setEnabled(true);await new Promise(r=>setTimeout(r,0));
  assert.equal(layer.pickAt({x:1,y:1}),show);
  layer.setEnabled(false);assert.equal(layer.pickAt({x:1,y:1}),null);
  const broken=createEventLayer({map:fakeMap(),fetcher:async()=>{throw new Error('끊김')},theme:'light'});
  broken.setEnabled(true);await new Promise(r=>setTimeout(r,0));
  assert.equal(broken.pickAt({x:1,y:1}),null);
});

test('지도 이름표는 8글자 넘으면 앞 8글자 + … (정보창은 전체)',()=>{
  assert.equal(eventLabel(' 겨울 사진전 '),'겨울 사진전');
  assert.equal(eventLabel('가나다라마바사아'),'가나다라마바사아');
  assert.equal(eventLabel('2026 서울 빛초롱 축제'),'2026 서울…');
  assert.equal(eventLabel('서울 겨울 빛 축제와 공연'),'서울 겨울 빛…');
  const long={...show,name:'2026 서울 빛초롱 축제'};
  assert.equal(eventPoints(body([long])).features[0].properties.name,'2026 서울…');
  assert.equal(eventCardView(long).name,'2026 서울 빛초롱 축제');
});

test('행사 목록: 기준점에서 가까운 차례 · 좌표 · 이름 없는 것 빼기 · i 는 응답 자리 · 거리 글자',()=>{
  const far={...show,name:'먼 행사',lat:37.6},near={...show,name:'가까운 행사',lat:37.5005};
  const rows=eventRows(body([far,{...show,lat:NaN},near,{...show,name:' '}]),{lat:37.5,lng:127.03});
  assert.deepEqual(rows.map(row=>[row.i,row.event.name]),[[2,'가까운 행사'],[0,'먼 행사']]);
  assert.ok(Math.abs(rows[0].metres-55.6)<1);
  assert.deepEqual(eventRows(null,{lat:37.5,lng:127}),[]);
  assert.equal(distanceText(3),'10m');assert.equal(distanceText(347),'350m');assert.equal(distanceText(999),'1.0km');assert.equal(distanceText(1234),'1.2km');assert.equal(distanceText(11120),'11.1km');
  assert.deepEqual(eventRowView(rows[0]),{...eventCardView(near),walk:'60m'});
});

test('행사 목록용 받기: 층이 꺼져 있어도 load 로 받고 body 로 읽는다(지도에는 안 그림)',async()=>{
  const map=fakeMap(),{calls,fetcher}=fetchOnce(body([show]));
  const layer=createEventLayer({map,fetcher,theme:'light'});
  assert.equal(layer.body,null);
  await layer.load();
  assert.deepEqual(calls,[EVENTS_URL]);assert.equal(layer.body.events[0],show);
  assert.equal(map.layers.size,0);assert.equal(layer.enabled,false);
  await layer.load();assert.equal(calls.length,1);   // 막 받았으면 다시 안 받는다
});

test('분류 칸: 서울시 분류 → 전시 · 체험 · 공연 · 영화 · 축제 · 표에 없거나 기타는 전체에만',()=>{
  assert.deepEqual(EVENT_KINDS.map(kind=>kind.name),['전체','전시','체험','공연','영화','축제']);
  const cases={'전시/미술':'exhibit','교육/체험':'program','콘서트':'stage','클래식':'stage','국악':'stage','뮤지컬/오페라':'stage','연극':'stage','무용':'stage','독주/독창회':'stage','영화':'film','축제-문화/예술':'festival',' 축제-전통/역사 ':'festival','기타':'','':'','constructor':'','toString':''};
  for(const [category,kind] of Object.entries(cases))assert.equal(eventKind(category),kind,category);
});

test('분류 모양: 칸마다 색 하나씩(겹치지 않음) · 전체 · 기타 · 표에 없는 분류는 기타(회색 별) · 딱지 색은 핀과 같은 색',()=>{
  const colors=Object.values(EVENT_LOOK).map(look=>look.color);
  assert.equal(new Set(colors).size,colors.length);
  assert.equal(eventLookId('all'),'etc');assert.equal(eventLookId(''),'etc');assert.equal(eventLookId('film'),'film');
  assert.equal(eventKindColor('무용'),EVENT_LOOK.stage.color);
  assert.equal(eventKindColor('없는 분류'),EVENT_LOOK.etc.color);
});

test('분류 개수 · 목록 거르기: 지도에 놓이는 행사만 세고 전체 = 모두(기타 포함)',()=>{
  const answer=body([show,{...show,category:'연극'},{...show,category:'무용',lat:37.6},{...show,category:'기타'},{...show,category:'연극',lat:NaN}]);
  assert.deepEqual(eventKindCounts(answer),{all:4,exhibit:1,program:0,stage:2,film:0,festival:0});
  assert.deepEqual(eventKindCounts(null),{all:0,exhibit:0,program:0,stage:0,film:0,festival:0});
  const from={lat:37.5,lng:127.03};
  assert.deepEqual(eventRows(answer,from,'stage').map(row=>row.i),[1,2]);
  assert.deepEqual(eventRows(answer,from,'film'),[]);
  assert.equal(eventRows(answer,from).length,4);
  assert.deepEqual(eventPoints(answer).features.map(f=>f.properties.kind),['exhibit','stage','stage','']);
});

test('분류 고르기: 점 · 안내판 층에 같은 거르기 · 전체면 거르지 않음 · 켜기 전에 고른 것도 켤 때 건다',async()=>{
  const map=fakeMap(),{filters}=map,hasStage=filter=>JSON.stringify(filter).includes('"stage"');
  const layer=createEventLayer({map,fetcher:fetchOnce(body([show])).fetcher,theme:'light'});
  layer.setKind('stage');
  assert.equal(layer.kind,'stage');assert.equal(filters.size,0,'층이 없으면 건너뛴다');
  layer.setEnabled(true);await new Promise(r=>setTimeout(r,0));
  for(const id of EVENT_LAYERS)assert.ok(hasStage(map.layers.get(id).filter),id);
  layer.setKind('all');
  assert.deepEqual([...filters.keys()].sort(),[...EVENT_LAYERS].sort());
  for(const filter of filters.values())assert.ok(!hasStage(filter));
  layer.setKind('film');for(const filter of filters.values())assert.ok(JSON.stringify(filter).includes('"film"'));
});
test('경로 보기 흐림: 점 · 안내판 투명도를 같이 · 켜기 전에 흐려 둔 것도 켤 때 따른다 · 1 이면 되돌림',async()=>{
  const map=fakeMap(),layer=createEventLayer({map,fetcher:fetchOnce(body([show])).fetcher,theme:'light'});
  layer.setFade(.35);
  assert.equal(map.set.length,0,'층이 없으면 건너뛴다');
  layer.setEnabled(true);await new Promise(r=>setTimeout(r,0));
  const faded=new Map(map.set.map(([id,key,value])=>[`${id} ${key}`,value]));
  assert.deepEqual(faded,new Map([['day-events-dot circle-opacity',.35],['day-events-dot circle-stroke-opacity',.35],...EVENT_LAYERS.slice(1).flatMap(id=>[[`${id} icon-opacity`,.35],[`${id} text-opacity`,.35]])]));
  map.set.length=0;layer.setFade(1);
  assert.equal(map.set.length,8);for(const [,,value] of map.set)assert.equal(value,1);
});

test('행사 번역: 화면 언어 글이 있으면 그것 · 없는 칸 · 없는 언어는 한국어 원문 · 앱에 넘기는 것은 늘 원문',()=>{
  const told={...show,free:false,fee:'4,000원',i18n:{en:{name:"Picture Book Studio: Small and Special",venue:"Special Exhibition Room B1, Seoul Children's Museum",fee:'Free (admission fee 4,000 KRW separate)'},ja:{name:'絵本スタジオ'}}};
  const seen=code=>{setLang(code);try{const view=eventModalView(told);return [view.name,view.venue,view.fee,eventPoints(body([told])).features[0].properties.name]}finally{setLang('ko')}};
  assert.deepEqual(seen('en').slice(0,3),['Picture Book Studio: Small and Special',"Special Exhibition Room B1, Seoul Children's Museum",'Free (admission fee 4,000 KRW separate)']);
  assert.match(seen('en')[3],/^Picture/);
  assert.deepEqual(seen('ja'),['絵本スタジオ','구민회관','4,000원','絵本スタジオ']);
  assert.deepEqual(seen('zh-Hant'),['겨울 사진전','구민회관','4,000원','겨울 사진전']);
  setLang('en');try{assert.equal(eventTapInfo(told,0).name.trim(),'겨울 사진전')}finally{setLang('ko')}
});

test('언제 끝나나: 오늘 · 이번 주 일요일까지 · 그 뒤 · 못 읽는 날짜(2026-12-23 은 수요일)',()=>{
  const end=date=>{const {rank,when}=eventEnd({...show,date},'2026-12-23');return [rank,when]};
  assert.deepEqual(end('2026-11-11~2026-12-23'),[0,'오늘까지']);
  assert.deepEqual(end('2026-12-02~2026-12-24'),[1,'목요일까지']);
  assert.deepEqual(end('2026-12-02~2026-12-27'),[1,'일요일까지']);
  assert.deepEqual(end('2026-12-02~2026-12-28'),[2,'']);
  assert.deepEqual(end('상시'),[2,'']);assert.deepEqual(end(''),[2,'']);
  const sunday=date=>eventEnd({...show,date},'2026-12-27').rank;
  assert.deepEqual([sunday('~2026-12-27'),sunday('~2026-12-28')],[0,2]);
});
test('안내판 차례: 먼저 끝나는 것부터 · i 는 응답 자리 · 이름 앞 [주최] 는 뺀다',()=>{
  const points=eventPoints(body([show,{...show,name:'[서울관] 마지막 날',date:'2026-11-29~2026-11-29'},{...show,name:'[이름뿐]'}]));
  assert.deepEqual(points.features.map(f=>[f.properties.i,f.properties.order,f.properties.rank,f.properties.name]),[[1,0,0,'마지막 날'],[0,1,2,'겨울 사진전'],[2,2,2,'[이름뿐]']]);
});
test('고른 안내판: 역 이름표 바로 아래에 하나 · 찾기(pickAt)는 고른 것을 안 바꾼다 · null · 칸 바꾸기 · 끄기로 풀린다',async()=>{
  const hits=[{properties:{i:1}}],map=fakeMap(hits),other={...show,name:'둘째'},layer=createEventLayer({map,fetcher:fetchOnce(body([show,other])).fetcher,theme:'light',beforeId:'station-labels'});map.layers.set('station-labels',{layout:{}});
  const picked=()=>map.filters.get('day-events-picked').at(-1)[2];
  layer.setEnabled(true);await new Promise(r=>setTimeout(r,0));
  layer.choose(show);assert.equal(picked(),0);assert.deepEqual(map.moved.at(-1),['day-events-picked','station-labels']);
  assert.equal(layer.pickAt({x:1,y:1}),other);assert.equal(picked(),0);
  layer.choose(null);assert.equal(picked(),-1);
  layer.choose(other);layer.setKind('exhibit');assert.equal(picked(),-1);
  layer.choose(other);layer.setEnabled(false);assert.equal(picked(),-1);
});
