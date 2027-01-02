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

test('메뉴: 「위치 동의」 스위치는 「설정」 묶음의 「언어」 바로 아래 · 동의 전에도 보이고 안쪽 쪽은 없다', async () => {
  const fs = await import('node:fs'), read = name => fs.readFileSync(new URL(`../web/${name}`, import.meta.url), 'utf8');
  const settings = read('components/settings.tsx'), menu = read('ui/settings_menu.tsx'), main = read('maplibre_runtime.mts');
  const nav = settings.slice(settings.indexOf('export const MenuNav ='), settings.indexOf('// ---- 언어 쪽'));
  const [language, location, tools] = ['menuLanguage', 'id="toggleLocation"', 'menuDevTools'].map(word => nav.indexOf(word));
  assert.ok(nav.indexOf('menuGroupSettings') < language && language < location && location < tools);
  assert.match(nav, /\{location !== undefined && <SettingSwitch id="toggleLocation"[^\n]*pressed=\{location\}/, '동의 안 함(false)이어도 꺼진 스위치로 보인다');
  assert.doesNotMatch(nav.match(/<SettingSwitch id="toggleLocation"[^\n]*/)[0], /note/, '설명 없이 이름만(철회 안내는 처리방침 · 위치 약관에 있다)');
  assert.match(menu, /location=\{document\.documentElement\.dataset\.app !== 'map' \? state\.pressed\.toggleLocation : undefined\}/, '앱 지도 모드는 앱 메뉴에 있어 숨긴다');
  assert.doesNotMatch(read('index.html') + settings + menu + main, /menuLocation/);
  assert.match(main, /!path\.includes\(panel\)&&!path\.includes\(\$\('locConsentSheet'\)\)\)setOpen\(false\)/, '서랍 위 동의 시트에서 취소 · 동의를 눌러도 서랍은 닫히지 않는다');
});

test('메뉴: 「위치 동의」를 끄면 바로 철회하고 · 켜면 동의 시트 답에 따른다(취소면 꺼짐 그대로)', async () => {
  const fs = await import('node:fs'), {createLocationConsent} = await import('../web/user/location_consent.mts');
  const main = fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8');
  const from = main.indexOf("if(!appMapMode()){menu.press('toggleLocation'"), code = main.slice(from, main.indexOf('\n}}})}', from) + 6);
  assert.ok(from > 0 && code.length < 800);
  const answers = [false, true], shown = [], seen = {asked: 0, withdrawn: 0, focused: 0};
  const locationConsent = createLocationConsent({appMode: false, now: () => 0, storage: null, ask: async () => { seen.asked++; return answers.shift(); }});
  let press;
  const menu = {press: (id, on) => shown.push(on), on: more => { press = more.switches.toggleLocation; }};
  new Function('appMapMode', 'menu', 'locationConsent', 'withdrawLocation', 'document', code)(() => false, menu, locationConsent,
    () => { seen.withdrawn++; locationConsent.withdraw(); }, {getElementById: () => ({focus: () => { seen.focused++; }})});
  const settle = () => new Promise(done => setTimeout(done));
  assert.deepEqual(shown, [false]);
  press(); await settle();
  assert.deepEqual([shown, seen], [[false], {asked: 1, withdrawn: 0, focused: 1}]);
  press(); await settle();
  assert.deepEqual([shown, seen], [[false, true], {asked: 2, withdrawn: 0, focused: 2}]);
  press();
  assert.deepEqual([shown, seen], [[false, true, false], {asked: 2, withdrawn: 1, focused: 2}]);
});
