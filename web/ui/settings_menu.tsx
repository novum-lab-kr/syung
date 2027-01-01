// 설정 서랍(햄버거 메뉴)의 몸통 칸 — 테마 고르기(하늘 그림 · 자동/라이트/다크 · 한 줄 안내) · 도시 모드 스위치 · 표시 정보 · 개발 도구(개발자 회원만).
// 겉모양은 components/settings.tsx · drawer.tsx — 이 파일은 상태와 누름 전달만. 머리줄 · 목록 줄 · 로그인 단추 · 데이터 출처도 여기서 한 번 그린다(서랍이 숨어 있는 칸이라 첫 화면이 늦어지지 않는다). 열기 · 닫기 · 쪽 넘기기 · Tab 가두기는 본체 · user/account.mts 그대로.
// 상태는 옛 DOM 이 들고 있던 그대로(스위치별 눌림 · 줄별 숨김 · 종족 · 나라 · 속도 버튼의 눌림 기준값 · 글자) — 모드 전환 · 테마의 주인(본체 · map/theme.mts)이
// 옛 setAttribute 자리에서 press · hide · race … 를 불러 바꾸고, 누르면 on() 으로 받은 함수를 부른다. 바뀔 때마다 바로(같은 작업 안에서) 다시 그린다.
// 표시(DOM 모양 · class · id · 문구 · aria)는 옛 index.html 과 같다. 첫 화면 코드: 본체가 preact 와 같은 단계에서 이 파일을 요청한다.
import { tr } from '../i18n/index.mts';
import { render } from 'preact';
import type { ComponentChildren } from 'preact';
import { DrawerHead } from '../components/drawer.tsx';
import { AccountRows, CityModes, DevTools, LanguagePicker, MapLayerSettings, MenuNav, ReportForm, SourceList, ThemePicker, WithdrawLocation } from '../components/settings.tsx';
import type { ModeRowId, ModeSwitchId } from '../components/settings.tsx';
import { createBugReport } from '../user/bug_report.mts';
import type { ReportState } from '../user/bug_report.mts';

type SwitchId = ModeSwitchId | 'togglePrebuild' | 'toggleSaver' | 'toggleFps' | 'toggleCrowd' | 'toggleShadows' | 'toggleDevMode';
type RowId = ModeRowId;
interface Handlers {
  switches:Partial<Record<SwitchId, () => void>>;
  race?:(race:string) => void; nation?:(nation:string) => void; speed?:(speed:number) => void; theme?:(choice:string) => void; language?:(choice:string) => void; withdrawLocation?:() => void;
}
interface MenuState {
  pressed:Record<SwitchId, boolean>; hidden:Record<RowId, boolean>;
  race?:string; nation?:string; speed?:number; speedNote:string;   // 눌림 기준값(그 값과 같은 버튼이 눌림 · 없으면 aria-pressed 없음)
  icons:{ coaster:string; speed:string };   // 롤코 · 속도 아이콘(본체 ICONS 의 SVG 글자)
  location:boolean;   // 위치에 동의한 기기인가(위치 동의 철회 줄 — 동의했을 때만 보인다 · 앱 지도 모드는 늘 false)
  theme?:string; sky:{ html:string; night:boolean; label?:string };   // label: 날씨 한 줄(있으면 하늘 그림이 그림 역할 aria-label)
  developer:boolean;   // 개발자 회원인가(개발 도구 줄 · 테마 쪽의 숨긴 모드)
  report:ReportState;   // 버그 신고 쪽(쓴 글 · 보내기 결과)
  language:string;   // 언어 쪽에서 고른 값(auto · 언어 코드)
}

const SWITCHES:SwitchId[] = ['toggleFlat', 'toggleSimcity', 'toggleJoseon', 'toggleStarcraft', 'toggleRetro', 'toggleColorpen', 'toggleSketch', 'toggleWatercolor', 'toggleNation', 'toggleCoaster', 'togglePrebuild', 'toggleSaver', 'toggleFps', 'toggleCrowd', 'toggleShadows', 'toggleDevMode'];
let state:MenuState = {
  pressed: Object.fromEntries(SWITCHES.map(id => [id, false])) as Record<SwitchId, boolean>,
  hidden: { starcraftRace: true, nationRow: true, coasterSpeed: true },
  speedNote: tr('실시간'), icons: { coaster: '', speed: '' }, location: false, sky: { html: '', night: false }, developer: false, report: { text: '', sent: { step: 'idle' } }, language: 'auto',
};
const handlers:Handlers = { switches: {} };

const Modes = () => <CityModes developer={state.developer} pressed={state.pressed} hidden={state.hidden} race={state.race} nation={state.nation} speed={state.speed} speedNote={state.speedNote} icons={state.icons}
  onSwitch={id => handlers.switches[id]?.()} onRace={race => handlers.race?.(race)} onNation={nation => handlers.nation?.(nation)} onSpeed={speed => handlers.speed?.(speed)} />;
const Tools = () => <DevTools prebuild={state.pressed.togglePrebuild} saver={state.pressed.toggleSaver} fps={state.pressed.toggleFps} devMode={state.pressed.toggleDevMode} speedIcon={state.icons.speed}
  onPrebuild={() => handlers.switches.togglePrebuild?.()} onSaver={() => handlers.switches.toggleSaver?.()} onFps={() => handlers.switches.toggleFps?.()} onDevMode={() => handlers.switches.toggleDevMode?.()} />;
const MapLayers = () => <MapLayerSettings crowd={state.pressed.toggleCrowd} shadows={state.pressed.toggleShadows} onCrowd={() => handlers.switches.toggleCrowd?.()} onShadows={() => handlers.switches.toggleShadows?.()} />;
// 철회하면 본체가 목록으로 돌려보내고 철회 줄은 사라진다 — 초점이 서랍 밖으로 새지 않게 바로 위 「언어」 줄로
const withdraw = () => { handlers.withdrawLocation?.(); document.querySelector<HTMLElement>('#menuRoot [data-menu-page=menuLanguage]')?.focus({ preventScroll: true }) };
const Nav = () => <MenuNav language={document.documentElement.dataset.app !== 'map'} report={document.documentElement.dataset.app !== 'map'} developer={state.developer}   // 앱 지도 모드는 앱이 언어를 정하고(?lang) 버그 신고도 앱 화면으로 받는다
  location={state.location} />;
const Theme = () => <ThemePicker theme={state.theme} sky={state.sky} onPick={choice => handlers.theme?.(choice)} />;
const Language = () => <LanguagePicker choice={state.language} onPick={choice => handlers.language?.(choice)} />;

const bugReport = createBugReport(report => paint({ report }));
const Report = () => <ReportForm {...state.report} onText={text => bugReport.type(text)} onSend={() => void bugReport.send()} />;

const roots:[Element | null, () => ComponentChildren][] = [
  [document.querySelector('#menuRoot .theme-pick'), () => <Theme />],
  [document.getElementById('menuModes'), () => <Modes />],
  [document.getElementById('menuDevTools'), () => <Tools />],
  [document.querySelector('#menuRoot .menu-nav'), () => <Nav />],
  [document.getElementById('menuMapShow'), () => <MapLayers />],
  [document.getElementById('menuLanguage'), () => <Language />],
  [document.getElementById('menuReport'), () => <Report />],
  [document.getElementById('menuLocation'), () => <WithdrawLocation onWithdraw={withdraw} />],
];
function paint(patch:Partial<MenuState>) {
  state = { ...state, ...patch };
  for (const [root, view] of roots) if (root) render(view(), root);
}

// 본체 · 테마가 부르는 창구(옛 setAttribute · hidden · textContent · innerHTML 자리)
export const settingsMenu = {
  press(id:SwitchId, on:boolean) { paint({ pressed: { ...state.pressed, [id]: on } }) },
  hide(id:RowId, hidden:boolean) { paint({ hidden: { ...state.hidden, [id]: hidden } }) },
  race(want:string) { paint({ race: want }) },
  nation(want:string) { paint({ nation: want }) },
  speed(speed:number, note:string) { paint({ speed, speedNote: note }) },
  icons(coaster:string, speed:string) { paint({ icons: { coaster, speed } }) },
  theme(choice:string) { paint({ theme: choice }) },
  language(choice:string) { paint({ language: choice }) },
  developer(on:boolean) { paint({ developer: on }) },
  location(agreed:boolean) { paint({ location: agreed }) },
  sky(html:string, night:boolean, label?:string) { paint({ sky: { html, night, label } }) },
  // 누르면 부를 함수(여러 번 불러 더한다 — 모드 · 미리 짓기 · 절전 · 테마가 따로 건다)
  on(more:Partial<Handlers>) {
    Object.assign(handlers.switches, more.switches);
    if (more.race) handlers.race = more.race;
    if (more.nation) handlers.nation = more.nation;
    if (more.speed) handlers.speed = more.speed;
    if (more.theme) handlers.theme = more.theme;
    if (more.language) handlers.language = more.language;
    if (more.withdrawLocation) handlers.withdrawLocation = more.withdrawLocation;
  },
};
export type SettingsMenu = typeof settingsMenu;

const once:[Element | null, ComponentChildren][] = [
  [document.querySelector('#settingsPanel .menu-head'), <DrawerHead title={tr('메뉴')} />],
  [document.getElementById('accountItem'), <AccountRows />],
  [document.getElementById('menuSources'), <SourceList />],
];
for (const [root, view] of once) if (root) render(view, root);

// HTML 에는 빈 칸만 있다 — 처음 모양을 바로 그린다
paint({});
