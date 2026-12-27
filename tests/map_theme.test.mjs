import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createModeRegistry} from '../web/modes/index.mts';
import {createMapTheme} from '../web/map/theme.mts';
import {mergeSettings} from '../web/modes/merge.mts';

const defs=await Promise.all(['basic','simcity','joseon','coaster'].map(n=>import(`../web/modes/${n}/index.mts`).then(m=>m.default)));

// 테마는 지금 모드 설정(live.settings)의 색 자료를 읽는다: 모드가 map.themes 를 덧쓰면 그 색(4-6)
function theme(S,t,prefs={get:()=>null,set:(_k,v)=>v},followSky){
  const el={closest:()=>({}),setAttribute(){},innerHTML:''};
  globalThis.document??={head:{insertAdjacentHTML(){}},querySelectorAll:()=>[],querySelector:()=>null,documentElement:{dataset:{}}};
  globalThis.localStorage??={getItem:()=>null,setItem(){}};
  t.mock.method(globalThis,'setInterval',()=>0);
  return createMapTheme({followSky,map:{},$:()=>el,menu:{theme(){},sky(){},on(){}},ICONS:{},seoulSun:()=>({rise:new Date(0),set:new Date(1)}),sunPosition:()=>({elevation:30,azimuth:180}),
    cityPalette:(_t,{pack})=>({cityPack:pack.id}),applyCityStyle(){},applyGroundTexture(){},syncCity(){},updateSun(){},focusRoute(){},journeyMap:{},rider:{},prefs,
    live:{get settings(){return S()},coaster:false,busLayer:null,ready:false}});
}

test('지도 색은 지금 모드 설정에서: 기본 · 심시티(도시 땅) · 롤코(공원) 차례, 모드의 색 덧쓰기도 따른다', t => {
  const R=createModeRegistry(defs);let id='basic';const T=theme(()=>R.settings(id),t);
  const base=T.mapPalette('light');assert.equal(base.stationText,'#141414');assert.equal(base.cityPack,undefined);
  id='simcity';assert.equal(T.mapPalette('light').cityPack,'seoul');
  id='joseon';assert.equal(T.mapPalette('light').cityPack,'joseon');
  id='coaster';const C=T.mapPalette('light');assert.equal(C.bld3dOpacity,1);assert.equal(C.cityPack,'seoul');assert.ok(Array.isArray(C.bld3d),'공원 건물은 id 로 고른 색');
  // 심시티가 이름표 색을 덧쓰면 심시티와 그 자식(조선 · 롤코)에서 바뀌고 기본은 그대로
  const d=defs.map(x=>x.id==='simcity'?{...x,settings:mergeSettings(x.settings,{map:{themes:{light:{stationText:'#123456'}}}})}:x);
  const R2=createModeRegistry(d);let id2='simcity';const T2=theme(()=>R2.settings(id2),t);
  assert.equal(T2.mapPalette('light').stationText,'#123456');
  id2='joseon';assert.equal(T2.mapPalette('light').stationText,'#123456','조선은 심시티에서 물려받는다');
  id2='coaster';assert.equal(T2.mapPalette('light').stationText,'#123456','롤코도 심시티에서 물려받는다');
  id2='basic';assert.equal(T2.mapPalette('light').stationText,'#141414');
});

test('테마: 고른 값이 없으면 지금 모드의 기본값을 그때그때, 고르면 그 값 · 지도 색: 메뉴에서 빠져 저장값은 안 읽고 늘 모드 기본값', t => {
  const d=defs.map(x=>x.id==='simcity'?{...x,settings:mergeSettings(x.settings,{themeChoice:'dark',mapColor:'color'})}:x);
  const R=createModeRegistry(d);let id='basic';const store={};const prefs={get:k=>store[k]??null,set:(k,v)=>(store[k]=v)};
  const T=theme(()=>R.settings(id),t,prefs);
  assert.deepEqual([T.themeChoice,T.mapColor],['auto','calm']);
  id='simcity';assert.deepEqual([T.themeChoice,T.mapColor,T.effectiveTheme()],['dark','color','dark'],'모드가 바뀌면 그 모드의 기본값');
  prefs.set('themeChoice','light');assert.equal(T.themeChoice,'light','고른 테마가 이긴다');
  prefs.set('mapColor','calm');assert.equal(T.mapColor,'color','저장된 지도 색은 읽지 않는다(2026-10-26 메뉴에서 뺌)');
  id='basic';assert.deepEqual([T.themeChoice,T.mapColor],['light','calm']);
});

test('테마: 소개 사이트에 끼운 지도(followSky)는 저장한 테마를 읽지 않고 늘 자동 · 저장값은 그대로', t => {
  const R=createModeRegistry(defs);const store={themeChoice:'light'};const prefs={get:k=>store[k]??null,set:(k,v)=>(store[k]=v)};
  const T=theme(()=>R.settings('basic'),t,prefs,true);
  assert.deepEqual([T.themeChoice,T.effectiveTheme()],['auto','dark']);   // 가짜 해: 1970년에 지고 끝 — 지금은 밤
  assert.equal(store.themeChoice,'light');
});

// 낮에 스케치 · 수채화를 켠 채 밤으로 바꾸면 길만 낮 색으로 하얗게 남던 것(2026-12-27): 테마가 바뀌는 길마다 그림체도 다시 칠한다
test('테마: 메뉴 · 앱에서 고르기, 5분 자동 전환, 본체의 applyTheme 모두 지도 색을 칠한 뒤 afterApply 를 부른다', t => {
  t.mock.method(globalThis,'queueMicrotask',()=>{});
  const R=createModeRegistry(defs),calls=[],store={};let pick,tick,day=true,ready=true;
  t.mock.method(globalThis,'setInterval',run=>{tick=run;return 0});
  globalThis.document={head:{insertAdjacentHTML(){}},querySelectorAll:()=>[],querySelector:()=>null,documentElement:{dataset:{}}};
  t.after(()=>{delete globalThis.document});
  const T=createMapTheme({map:{getLayer:()=>undefined,triggerRepaint(){}},$:()=>null,menu:{theme(){},sky(){},on(handlers){pick=handlers.theme}},
    seoulSun:()=>day?{rise:new Date(0),set:new Date(Date.now()+36e5)}:{rise:new Date(0),set:new Date(1)},
    cityPalette:()=>({}),applyCityStyle(){},applyGroundTexture(){},syncCity(){calls.push('city')},updateSun(){},focusRoute(){},journeyMap:{},rider:{},
    prefs:{get:key=>store[key]??null,set:(key,value)=>(store[key]=value)},afterApply:()=>calls.push(T.effectiveTheme()),
    live:{get settings(){return R.settings('simcity')},get ready(){return ready}}});
  const seen=run=>{calls.length=0;run();return calls.slice()};
  assert.deepEqual(seen(()=>T.applyTheme()),['city','light']);
  day=false;assert.deepEqual(seen(()=>tick()),['city','dark'],'해가 져서 자동으로 밤');
  day=true;assert.deepEqual(seen(()=>tick()),['city','light'],'해가 떠서 자동으로 낮');
  assert.deepEqual(seen(()=>pick('dark')),['city','dark'],'메뉴');
  assert.deepEqual(seen(()=>T.choose('light')),['city','light'],'앱 setTheme');
  ready=false;assert.deepEqual(seen(()=>T.choose('dark')),[],'지도가 뜨기 전에는 칠하지 않는다');
});

test('테마: 본체는 그림체 맞추기(syncWatercolor)를 afterApply 로 넘긴다', async () => {
  const runtime=await readFile(new URL('../web/maplibre_runtime.mts',import.meta.url),'utf8');
  assert.match(runtime,/createMapTheme\(\{[^\n]*afterApply:\(\)=>syncWatercolor\(\)/);
});
