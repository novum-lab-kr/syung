import test from 'node:test';
import assert from 'node:assert/strict';
import {eventLabel,eventPoints,eventCardView,eventTapInfo,createEventLayer,EVENTS_URL,distanceText,eventRows,eventRowView,eventModalView} from '../web/map/events.mts';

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

test('앱에 보낼 칸(eventTap): 글자 다듬기 · 링크 · 그림은 http(s) 만 · walk null', ()=>{
  assert.deepEqual(eventTapInfo(show),{name:'겨울 사진전',category:'전시/미술',venue:'구민회관',date:'2026-11-20~2026-12-31',free:true,fee:'',link:'https://culture.seoul.go.kr/x',image:'https://culture.seoul.go.kr/img?id=1',walk:null});
  const bad=eventTapInfo({...show,link:'javascript:alert(1)',image:'data:image/png,x'});
  assert.equal(bad.link,'');assert.equal(bad.image,'');
});

// 가짜 지도: 층 · 소스 · 보이기만 기억한다
function fakeMap(hits=[]){
  const layers=new Map(),sources=new Map(),set=[];
  return {layers,sources,set,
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
  assert.equal(map.layers.get('day-events-name').layout.visibility,'none');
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
