import test from 'node:test';
import assert from 'node:assert/strict';
import {courseView,safeLink} from '../web/lib/course.mts';

const station={id:222,name:'강남',lat:37.4979,lng:127.0276};
const body=(places,area=null,attribution=['카카오맵'])=>({ok:true,station,places,area,attribution,updatedAt:'2026-11-29T18:00:00+09:00'});
const cafe={name:'카페',kind:'cafe',category:'음식점 > 카페',lat:37.5,lng:127.03,link:'https://place.map.kakao.com/1',source:'kakao',walkMin:3};

const show={...cafe,name:'전시',kind:'event',category:'전시/미술',source:'seoul_event',event:{venue:'구민회관',date:'2026-12-01',free:true,fee:'',image:'https://culture.seoul.go.kr/img?id=1'}};

test('목록은 문화행사만 · 행사 줄: 분류 · 걷는 분 · 링크 · 썸네일', ()=>{
  const view=courseView(body([cafe,show]));
  assert.deepEqual(view.places,[{name:'전시',kind:'전시/미술',walk:'걸어서 3분',event:'구민회관 · 2026-12-01 · 무료',link:'https://place.map.kakao.com/1',image:'https://culture.seoul.go.kr/img?id=1'}]);
  assert.equal('attribution' in view,false); // 출처는 칸에 안 쓴다(메뉴 데이터 출처)
});

test('썸네일: http(s) 만 · 없거나 칸이 없으면 빈 글자', ()=>{
  const image=value=>courseView(body([{...show,event:{...show.event,image:value}}])).places[0].image;
  assert.equal(image('javascript:alert(1)'),'');
  assert.equal(image(''),'');
  assert.equal(image(undefined),'');
});

test('행사: 원문 분류 · 장소 · 날짜 · 무료/요금', ()=>{
  const event=(free,fee)=>({...cafe,name:'전시',kind:'event',category:'전시/미술',source:'seoul_event',event:{venue:'구민회관',date:'2026-12-01~2026-12-31',free,fee}});
  assert.equal(courseView(body([event(true,'')])).places[0].kind,'전시/미술');
  assert.equal(courseView(body([event(true,'')])).places[0].event,'구민회관 · 2026-12-01~2026-12-31 · 무료');
  assert.equal(courseView(body([event(false,'')])).places[0].event,'구민회관 · 2026-12-01~2026-12-31');
  assert.equal(courseView(body([event(false,'1만원')])).places[0].event,'구민회관 · 2026-12-01~2026-12-31 · 1만원');
});

test('링크는 http(s) 만', ()=>{
  assert.equal(safeLink('javascript:alert(1)'),'');
  assert.equal(safeLink(' https://a.kr/x '),'https://a.kr/x');
  assert.equal(safeLink('HTTP://a.kr'),'HTTP://a.kr');
  assert.equal(safeLink('//a.kr'),'');
  assert.equal(courseView(body([{...show,link:'data:text/html,x'}])).places[0].link,'');
});

test('상권은 화면에 안 씀 · 3곳까지 · 행사 0곳이면 null', ()=>{
  const area={name:'강남역',kind:'발달상권',quarter:'20262',top:['한식음식점','커피-음료'],source:'seoul_area'};
  assert.equal('area' in courseView(body([show],area)),false);
  assert.equal(courseView(body([],area)),null);
  assert.equal(courseView(body([cafe,cafe],area)),null);
  assert.equal(courseView(body([show,show,show,show])).places.length,3);
  assert.equal(courseView(body([cafe,cafe,cafe,show])).places.length,1);
  assert.equal(courseView(body([])),null);
  assert.equal(courseView({...body([show]),ok:false}),null);
  assert.equal(courseView(null),null);
  assert.equal(courseView(body([{...show,walkMin:undefined}])).places[0].walk,'');
});
