import test from 'node:test';
import assert from 'node:assert/strict';
import {createUserPrefs, prebuildStart, saverStart, PREF_KEYS} from '../web/user/prefs.mts';

const mem=(init={})=>{const m=new Map(Object.entries(init));return {m,getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v))}};

test('내 설정: 저장 이름 그대로, 허용 값만 읽고 쓴다', () => {
  assert.deepEqual(PREF_KEYS,{themeChoice:'subway-theme',mapColor:'subway-map-color',prebuild:'subway-prebuild',saver:'subway-saver',fps:'subway-fps',crowd:'subway-crowd',shadows:'subway-shadows',lang:'subway-lang'},'첫 그리기 전 스크립트(index.html 등)와 같은 이름');
  const s=mem({'subway-theme':'dark','subway-map-color':'neon'}),P=createUserPrefs({storage:s});
  assert.equal(P.get('themeChoice'),'dark');assert.equal(P.get('mapColor'),null,'허용 안 된 값은 버린다 → 모드 기본값');
  assert.equal(P.set('mapColor','color'),'color');assert.equal(s.m.get('subway-map-color'),'color');
  assert.throws(()=>P.set('themeChoice','sepia'),/허용되지 않는/);assert.equal(s.m.get('subway-theme'),'dark');
  assert.throws(()=>P.set('city','x'),/허용되지 않는/);
  assert.deepEqual(P.all(),{themeChoice:'dark',mapColor:'color'});
  assert.equal(P.set('prebuild','off'),'off');assert.equal(s.m.get('subway-prebuild'),'off','기기에만 두는 미리 짓기');assert.throws(()=>P.set('prebuild','yes'),/허용되지 않는/);
  assert.equal(P.set('saver','on'),'on');assert.equal(s.m.get('subway-saver'),'on','기기에만 두는 절전');assert.throws(()=>P.set('saver','20'),/허용되지 않는/);
});

test('내 설정: 저장소가 막혀도(사생활 창) 이번 화면에서는 고른 값', () => {
  const blocked={getItem(){throw new Error('denied')},setItem(){throw new Error('denied')}};
  const P=createUserPrefs({storage:blocked});assert.equal(P.get('themeChoice'),null);
  assert.equal(P.set('themeChoice','light'),'light');assert.equal(P.get('themeChoice'),'light');
  assert.equal(createUserPrefs({storage:undefined}).get('mapColor'),null);
});

test('내 설정: localStorage 에 손대기만 해도 던지는 브라우저에서도 시작한다', t => {
  const d=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('SecurityError')}});
  try{const P=createUserPrefs();assert.equal(P.get('themeChoice'),null);assert.equal(P.set('themeChoice','dark'),'dark')}
  finally{if(d)Object.defineProperty(globalThis,'localStorage',d);else delete globalThis.localStorage}
});

test('내 설정: 해 그림자는 기본 꺼짐 — 켬으로 고른 기기만 켠다(2026-12-13 사용자 결정) · 혼잡도는 기본 켬 그대로', async () => {
  const fs=await import('node:fs');
  const runtime=fs.readFileSync(new URL('../web/maplibre_runtime.mts',import.meta.url),'utf8');
  assert.match(runtime,/let shadowsOn=prefs\.get\('shadows'\)==='on';/,'저장 값이 없으면 그림자 끔');
  assert.match(runtime,/let crowdOn=prefs\.get\('crowd'\)!=='off';/,'혼잡도는 끔으로 고른 때만 끔');
});

test('내 설정: 문화행사는 기억하지 않는다 — 전에 켜 둔 기기도 지도를 새로 열면 꺼진 채(2026-12-17 사용자)', async () => {
  const P=createUserPrefs({storage:mem({'subway-events':'on'})});
  assert.deepEqual(P.all(),{},'옛 저장값은 읽지 않는다');assert.throws(()=>P.set('events','on'),/허용되지 않는/);
  const fs=await import('node:fs');
  const runtime=fs.readFileSync(new URL('../web/maplibre_runtime.mts',import.meta.url),'utf8');
  assert.match(runtime,/let eventsOn=false;/,'꺼진 채 시작');assert.doesNotMatch(runtime,/prefs\.(get|set)\('events'/);
});

test('내 설정: 절전 · 미리 짓기는 개발자 회원만 고른 값을 따른다 — 일반 사용자는 늘 절전 켬 · 폰 미리 짓기 끔(2026-12-29 사용자)', () => {
  const saver=(developer,saved,hash='')=>saverStart({developer,saved,hash});
  for(const saved of [null,'on','off'])assert.equal(saver(false,saved),true,`일반 · 저장 ${saved}`);
  assert.equal(saver(true,null),true);assert.equal(saver(true,'on'),true);assert.equal(saver(true,'off'),false,'개발자가 끈 기기');
  assert.equal(saver(true,'off','#app'),false);assert.equal(saver(true,'off','#saver'),true,'주소 #saver 가 먼저');
  const prebuild=(developer,saved,phone,hash='')=>prebuildStart({developer,saved,phone,hash});
  for(const saved of [null,'on','off']){assert.equal(prebuild(false,saved,true),false,`일반 폰 · 저장 ${saved}`);assert.equal(prebuild(false,saved,false),true,`일반 컴퓨터 · 저장 ${saved}`)}
  assert.equal(prebuild(true,'on',true),true);assert.equal(prebuild(true,'off',false),false);assert.equal(prebuild(true,null,true),false);assert.equal(prebuild(true,null,false),true);
  assert.equal(prebuild(false,null,true,'#prebuild'),true);assert.equal(prebuild(true,'on',false,'#noprebuild'),false);
});

test('본체: 개발자 회원으로 확인되면 저장값을 적용하고, 아니게 되면 일반 값으로 돌아온다 — 저장값은 지우지 않는다', async () => {
  const fs=await import('node:fs'),{stripTypeScriptTypes}=await import('node:module');
  const main=stripTypeScriptTypes(fs.readFileSync(new URL('../web/maplibre_runtime.mts',import.meta.url),'utf8'));
  const cut=(head,tail)=>{const from=main.indexOf(head),to=main.indexOf(tail,from);assert.ok(from>=0&&to>from,head);return main.slice(from,to)};
  const run=({app=false,saved={},hash=''}={})=>{
    const storage=mem(saved),pressed={},sent=[],shown=[],prefs=createUserPrefs({storage});let left=0;
    const deps={prefs,location:{hash},PHONE:true,prebuildStart,saverStart,namesRest(){},trainFrameSoon(){},prebuildCity(){},appMapMode:()=>app,leavePage:()=>{left++},
      menu:{press:(id,on)=>{pressed[id]=on},developer:on=>{pressed.row=on}},modeGate:{developer:on=>{pressed.modes=on}},appBridge:{prefsChanged:state=>sent.push(state)}};
    const made=new Function(...Object.keys(deps),'shown',`let saverOn=saverStart({developer:false,saved:prefs.get('saver'),hash:location.hash}),measuring=false;const showFps=on=>{measuring=on;shown.push(on)};
      ${cut('let devTools=false','function prebuildCity(')}
      const prefsState=()=>({devTools,prebuild:prebuildWant(),saver:saverOn});
      ${cut('function devToolsFor(','menu.on({switches:{toggleFps')}
      return {devToolsFor,prefsState}`)(...Object.values(deps),shown);
    return {...made,pressed,sent,shown,prefs,left:()=>left};
  };
  const old={'subway-saver':'off','subway-prebuild':'on','subway-fps':'on'};
  const web=run({saved:old});assert.deepEqual(web.prefsState(),{devTools:false,prebuild:false,saver:true},'회원 답이 오기 전 = 일반 값');
  web.devToolsFor(false);assert.equal(web.sent.length,0,'그대로면 아무 일도 없다');
  web.devToolsFor(true);assert.deepEqual(web.sent.at(-1),{devTools:true,prebuild:true,saver:false});
  assert.deepEqual(web.pressed,{row:true,modes:true,togglePrebuild:true,toggleSaver:false,toggleFps:true});
  web.devToolsFor(false);assert.deepEqual(web.sent.at(-1),{devTools:false,prebuild:false,saver:true},'로그아웃');
  assert.equal(web.pressed.row,false);assert.equal(web.pressed.modes,false,'숨긴 모드도 닫는다');assert.equal(web.pressed.toggleFps,false);assert.equal(web.left(),1,'열린 쪽을 닫는다');assert.equal(web.prefs.get('saver'),'off','저장값은 남는다');
  const app=run({app:true,saved:old});app.devToolsFor(true);assert.deepEqual(app.shown,[],'앱의 성능 숫자는 앱이 정한다');
});

test('메뉴: 개발 도구 줄의 hidden 이 .menu-item 의 display:flex 에 지지 않는다', async () => {
  const fs=await import('node:fs'),css=fs.readFileSync(new URL('../web/syung.css',import.meta.url),'utf8');
  assert.match(css,/^\.menu-item\[hidden\]\{display:none\}/m);
});

test('메뉴: 위치 동의 철회 줄은 「설정」 묶음의 「언어」 바로 아래 · 표시 정보 쪽에는 없다', async () => {
  const fs = await import('node:fs'), settings = fs.readFileSync(new URL('../web/components/settings.tsx', import.meta.url), 'utf8');
  const nav = settings.slice(settings.indexOf('export const MenuNav ='), settings.indexOf('// ---- 언어 쪽'));
  const [language, withdraw, tools] = ['menuLanguage', 'page="menuLocation"', 'menuDevTools'].map(word => nav.indexOf(word));
  assert.ok(nav.indexOf('menuGroupSettings') < language && language < withdraw && withdraw < tools);
  assert.equal(settings.split('id="withdrawLocation"').length, 2, '철회 단추는 쪽 안에 하나뿐');
  assert.match(nav, /<MenuItem page="menuLocation"[^\n]*hidden=\{!location\} \/>/, '다른 줄과 같은 부품 · 늘 그리고 숨기기만(누름은 본체가 처음 한 번만 건다)');
  const menu = fs.readFileSync(new URL('../web/ui/settings_menu.tsx', import.meta.url), 'utf8');
  assert.match(menu, /location=\{state\.location\}/, '동의한 기기에만 줄이 보인다');
  const main = fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8');
  assert.match(main, /if\(!on\)leavePage\('menuLocation'\)/, '철회하면 쪽을 닫고 목록으로');
});
