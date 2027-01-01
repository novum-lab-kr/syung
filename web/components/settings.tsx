// 메뉴 · 설정 부품: 라이트/다크 고르기 · 테마(지도 모드) 쪽 · 개발 도구 쪽 · 표시 정보 쪽 · 정보 출처 쪽 · 메뉴 첫 쪽의 목록. props 만 받아 그린다(전역 상태 없음).
// 상태와 누름 전달은 화면(ui/settings_menu.tsx). DOM · class · id · 문구 · aria 는 옛 index.html 그대로 — 스타일은 syung.css.
// 첫 화면 코드라 한 파일에 모았다(파일이 늘면 요청이 는다) — 본체가 preact 와 같은 단계에서 요청한다.
import { tr } from '../i18n/index.mts';
import type { ComponentChildren } from 'preact';
import { MenuItem, SettingSwitch } from './drawer.tsx';
import { EVENT_PIN, TICKET } from './icons.tsx';
import { LoginButton } from './login_button.tsx';
import { canSendReport, REPORT_TEXT_MAX } from '../user/bug_report.mts';
import type { ReportState } from '../user/bug_report.mts';
import { LOCATION_WITHDRAW_TEXT } from '../user/location_consent.mts';

export const ICON = {
  report: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-4.5 3.5V17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M12 7.5v4M12 14v.01"/></svg>,
  auto: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 0 0 18z" fill="#f5a524"/><path d="M12 3a9 9 0 0 1 0 18z" fill="#4a5b78"/><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".6"/></svg>,
  light: <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke-linecap="round"><circle cx="12" cy="12" r="4.2" fill="#f5a524" stroke="#d98a0b" stroke-width="1.6"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" stroke="#e39a17" stroke-width="2"/></svg>,
  dark: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="#b8c9da" stroke="#7f97b0" stroke-width="1"/></svg>,
  simcity: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18M4 21V10h6v11M10 21V3h9v18M7 13v1m0 3v1m6-11h3m-3 4h3m-3 4h3m-3 4h3"/></svg>,
  joseon: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10.5c3.5.3 6.5-1.8 10-5.5 3.5 3.7 6.5 5.8 10 5.5M5 9.5V20M19 9.5V20M3 20h18M9.5 20v-5h5v5"/></svg>,
  starcraft: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>,
  flat: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20"/></svg>,
  retro: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M4 4h4v4H4zM10 4h4v4h-4zM16 10h4v4h-4zM10 10h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4z"/></svg>,
  watercolor: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 4 11.5 12.5M9.5 12a3 3 0 0 1 3 3c0 3-3.5 5-8 4.5 1.5-1 2-2.5 2-4a3 3 0 0 1 3-3.5zM20 4l-5.5 10.5M20 4 9.5 9.5"/></svg>,
  sketch: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19zM14 6.5l3.5 3.5M5 15.5 8.5 19"/></svg>,
  nation: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z"/></svg>,
  prebuild: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V9l5-3v15M9 21V4h8v17M3 21h18M13 2l-2 4h4l-2 4"/></svg>,
  saver: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 11v2M7 10v4M10 10v4"/></svg>,
  tickets: TICKET,
  locationOff: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/><path d="M4 4l16 16"/></svg>,
  device: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>,
  crowd: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.3a5.2 5.2 0 0 1 3 5.2"/></svg>,
  // 해 그림자: 해 · 건물 · 땅에 비스듬히 누운 그림자
  shadow: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18.5" cy="5.5" r="2.2"/><path d="M5 20V9h5v11"/><path d="M10 20h9.5l-4-5H10"/></svg>,
  events: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{EVENT_PIN}</svg>,
  sources: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/></svg>,
};

// 눌림 글자: 기준값이 아직 없으면 속성 없음(옛 HTML 처음 모양)
const yes = (on:boolean) => on ? 'true' : 'false';
const pressedBy = <T,>(want:T | undefined, value:T) => want === undefined ? undefined : yes(want === value);
const Icon = ({ children }:{ children?:ComponentChildren }) => <span class="setting-icon" aria-hidden="true">{children}</span>;
const RawIcon = ({ svg }:{ svg:string }) => <span class="setting-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }}></span>;

// ---- 테마 고르기(메뉴 첫 쪽 맨 위) ----
// (단추 밑 한 줄 안내 '지금은 라이트 · 해 지면 다크로' 는 2026-12-03 사용자 요청으로 뺐다 — 자동 동작은 그대로)
export interface ThemePickerProps {
  theme?:string | undefined;
  sky:{ html:string; night:boolean; label?:string | undefined };   // label: 날씨 한 줄(있으면 하늘 그림이 그림 역할 aria-label)
  onPick?:(choice:string) => void;
}
const THEME_CHOICES:[string, ComponentChildren, string][] = [['auto', ICON.auto, tr('자동')], ['light', ICON.light, tr('라이트')], ['dark', ICON.dark, tr('다크')]];
export const ThemePicker = ({ theme, sky, onPick }:ThemePickerProps) => <>
  <div id="sunPath" class={sky.night ? 'sun-path is-night' : 'sun-path'} role={sky.label ? 'img' : undefined} aria-label={sky.label} ><div class="sun-svg" dangerouslySetInnerHTML={{ __html: sky.html }}></div><div id="skyMotion" class="sky-motion" aria-hidden="true"></div></div>
  <div class="theme-seg" role="group" aria-label={tr('테마')}>{THEME_CHOICES.map(([choice, icon, label]) =>
    <button type="button" data-theme-choice={choice} aria-pressed={pressedBy(theme, choice)} onClick={() => onPick?.(choice)}>{icon}<span>{label}</span></button>)}</div>
</>;

// ---- 테마(지도 모드) 쪽 ----
export type ModeSwitchId = 'toggleFlat' | 'toggleSimcity' | 'toggleJoseon' | 'toggleStarcraft' | 'toggleRetro' | 'toggleWatercolor' | 'toggleColorpen' | 'toggleSketch' | 'toggleNation' | 'toggleCoaster';
export type ModeRowId = 'starcraftRace' | 'nationRow' | 'coasterSpeed';
export interface CityModesProps {
  developer?:boolean;   // 개발자 회원인가 — 숨긴 모드(스타크래프트 · 옛 펜 스케치 · 세계 여행)는 개발자에게만 보인다(2027-01-01 · 여는 쪽은 modes/transition.mts createModeGate)
  pressed:Record<ModeSwitchId, boolean>; hidden:Record<ModeRowId, boolean>;
  race?:string | undefined; nation?:string | undefined; speed?:number | undefined; speedNote:string;   // 눌림 기준값(그 값과 같은 버튼이 눌림 · 없으면 aria-pressed 없음)
  icons:{ coaster:string; speed:string };   // 롤코 · 속도 아이콘(SVG 글자)
  onSwitch?:(id:ModeSwitchId) => void; onRace?:(race:string) => void; onNation?:(nation:string) => void; onSpeed?:(speed:number) => void;
}
const RACES = [['terran', tr('테란')], ['zerg', tr('저그')], ['protoss', tr('프로토스')]] as const;
const NATIONS = [['greece', tr('그리스')], ['netherlands', tr('네덜란드')], ['paris', tr('파리')], ['egypt', tr('이집트')]] as const;
const SPEEDS = [1, 5, 20];

// 스위치 줄: 지도 모드 설명은 도움말(#cityModeHelp)까지 같이 읽어 준다
function ModeSwitch({ id, name, desc, icon, controls, pressed, onSwitch }:{ id:ModeSwitchId; name:string; desc:string; icon:ComponentChildren; controls?:string; pressed:boolean; onSwitch:((id:ModeSwitchId) => void) | undefined }) {
  const key = id.slice(6).toLowerCase();   // toggleSimcity → simcity
  return <SettingSwitch id={id} name={name} note={desc} icon={icon} pressed={pressed} nameId={`${key}Name`} noteId={`${key}Description`} describedBy={`${key}Description cityModeHelp`} controls={controls} onClick={() => onSwitch?.(id)} />;
}

export function CityModes({ developer = false, pressed, hidden, race, nation, speed, speedNote, icons, onSwitch, onRace, onNation, onSpeed }:CityModesProps) {
  return <>
    <h3 id="cityModeTitle" class="sr">{tr('테마')}</h3>
    <ModeSwitch id="toggleFlat" name={tr('평면')} desc={tr('위에서 내려다보는 가벼운 2D 지도예요')} icon={<Icon>{ICON.flat}</Icon>} pressed={pressed.toggleFlat} onSwitch={onSwitch} />
    <ModeSwitch id="toggleSimcity" name={tr('미니 도시')} desc={tr('작은 서울을 거닐어요')} icon={<Icon>{ICON.simcity}</Icon>} pressed={pressed.toggleSimcity} onSwitch={onSwitch} />
    <ModeSwitch id="toggleJoseon" name={tr('조선')} desc={tr('한양 기와집 사이를 거닐어요')} icon={<Icon>{ICON.joseon}</Icon>} pressed={pressed.toggleJoseon} onSwitch={onSwitch} />
    {developer && <>
      <ModeSwitch id="toggleStarcraft" name={tr('스타크래프트')} desc={tr('종족을 골라 서울을 거닐어요')} icon={<Icon>{ICON.starcraft}</Icon>} controls="starcraftRace" pressed={pressed.toggleStarcraft} onSwitch={onSwitch} />
      <div id="starcraftRace" class="setting-row" hidden={hidden.starcraftRace}><Icon /><span class="setting-name">{tr('종족')}</span><div class="segmented" role="group" aria-label={tr('종족')}>
        {RACES.map(([value, label]) => <button type="button" data-race={value} aria-pressed={pressedBy(race, value)} onClick={() => onRace?.(value)}>{label}</button>)}</div></div>
    </>}
    <ModeSwitch id="toggleRetro" name={tr('레트로')} desc={tr('도트 게임 속 서울을 거닐어요')} icon={<Icon>{ICON.retro}</Icon>} pressed={pressed.toggleRetro} onSwitch={onSwitch} />
    {/* 「스케치」 = 색 펜 모드(colorpen). 옛 펜 스케치(sketch)는 개발자에게만 보인다 — 앱은 다리로 켠다 */}
    <ModeSwitch id="toggleColorpen" name={tr('스케치')} desc={tr('펜으로 그린 서울을 거닐어요')} icon={<Icon>{ICON.sketch}</Icon>} pressed={pressed.toggleColorpen} onSwitch={onSwitch} />
    {developer && <ModeSwitch id="toggleSketch" name={tr('옛 펜 스케치')} desc={tr('펜으로 그린 서울을 거닐어요')} icon={<Icon>{ICON.sketch}</Icon>} pressed={pressed.toggleSketch} onSwitch={onSwitch} />}
    <ModeSwitch id="toggleWatercolor" name={tr('수채화')} desc={tr('물감으로 그린 서울을 거닐어요')} icon={<Icon>{ICON.watercolor}</Icon>} pressed={pressed.toggleWatercolor} onSwitch={onSwitch} />
    {developer && <>
      <ModeSwitch id="toggleNation" name={tr('세계 여행')} desc={tr('서울을 다른 나라 풍으로 거닐어요')} icon={<Icon>{ICON.nation}</Icon>} controls="nationRow" pressed={pressed.toggleNation} onSwitch={onSwitch} />
      <div id="nationRow" class="setting-row" hidden={hidden.nationRow}><Icon /><span class="setting-name">{tr('나라')}</span><div class="segmented" role="group" aria-label={tr('나라')}>
        {NATIONS.map(([value, label]) => <button type="button" data-nation={value} aria-pressed={pressedBy(nation, value)} onClick={() => onNation?.(value)}>{label}</button>)}</div></div>
    </>}
    <ModeSwitch id="toggleCoaster" name={tr('롤러코스터')} desc={tr('도시 위를 달려요')} icon={<RawIcon svg={icons.coaster} />} controls="coasterSpeed" pressed={pressed.toggleCoaster} onSwitch={onSwitch} />
    <div id="coasterSpeed" class="setting-row" hidden={hidden.coasterSpeed}><RawIcon svg={icons.speed} /><span class="setting-name">{tr('열차 속도')}<small id="speedNote">{speedNote}</small></span><div class="segmented" role="group" aria-label={tr('열차 속도')}>
      {SPEEDS.map(value => <button type="button" data-speed={value} aria-pressed={pressedBy(speed, value)} onClick={() => onSpeed?.(value)}>{tr('{n}배', { n: value })}</button>)}</div></div>
    <p id="cityModeHelp" class="setting-help">{tr('한 번에 하나만 켤 수 있어요.')}<br />{tr('모두 끄면 기본 지도예요.')}</p>
  </>;
}

// ---- 개발 도구 쪽(개발자 회원만 · 2026-12-29 사용자): 절전 · 미리 짓기 · 성능 숫자(이 기기에 저장) · 개발자 모드(켜면 지도가 ?fakegps=1 로 다시 뜬다 — 본체) ----
// speedIcon: 성능 숫자 줄 그림(본체 ICONS 의 속도 SVG 글자 — 롤코 열차 속도 줄과 같은 그림)
export interface DevToolsProps { prebuild:boolean; saver:boolean; fps:boolean; devMode:boolean; speedIcon:string; onPrebuild?:() => void; onSaver?:() => void; onFps?:() => void; onDevMode?:() => void }
export const DevTools = ({ prebuild, saver, fps, devMode, speedIcon, onPrebuild, onSaver, onFps, onDevMode }:DevToolsProps) => <>
  <SettingSwitch id="togglePrebuild" name={tr('건물 미리 짓기')} note={tr('모드 전환이 빨라져요 · 발열 주의')} icon={<Icon>{ICON.prebuild}</Icon>} pressed={prebuild} onClick={onPrebuild} />
  <SettingSwitch id="toggleSaver" name={tr('절전')} note={tr('움직임을 조금 덜 부드럽게 · 배터리 아낌')} icon={<Icon>{ICON.saver}</Icon>} pressed={saver} onClick={onSaver} />
  <SettingSwitch id="toggleFps" name={tr('성능 숫자')} note={tr('지도 구석에 화면 · 방향 숫자를 보여요')} icon={<RawIcon svg={speedIcon} />} pressed={fps} onClick={onFps} />
  <SettingSwitch id="toggleDevMode" name={tr('개발자 모드')} note={tr('가짜 GPS로 타고 가기를 시험해요 · 지도가 다시 떠요')} icon={<Icon>{ICON.device}</Icon>} pressed={devMode} onClick={onDevMode} />
</>;

// ---- 표시 정보 쪽(켜고 끄는 지도 층 — 문화 · 명소는 지도 상단 버튼만(2026-12-29 사용자) · 혼잡도 기본 켬 · 그림자 기본 꺼짐) ----
export interface MapLayerSettingsProps { crowd:boolean; shadows:boolean; onCrowd?:() => void; onShadows?:() => void }
export const MapLayerSettings = ({ crowd, shadows, onCrowd, onShadows }:MapLayerSettingsProps) => <>
  <SettingSwitch id="toggleCrowd" name={tr('혼잡도')} note={tr('붐비는 서울 장소를 지도에 색으로')} icon={<Icon>{ICON.crowd}</Icon>} pressed={crowd} onClick={onCrowd} />
  <SettingSwitch id="toggleShadows" name={tr('그림자')} note={tr('건물의 해 그림자를 지도에')} icon={<Icon>{ICON.shadow}</Icon>} pressed={shadows} onClick={onShadows} />
</>;

// ---- 정보 출처 쪽 ----
const Out = ({ href, children }:{ href:string; children:ComponentChildren }) => <a href={href} target="_blank" rel="noopener">{children}</a>;
const SourceLink = ({ href, children }:{ href:string; children:ComponentChildren }) => <span class="source-link"><Out href={href}>{children}</Out></span>;
export const SourceList = () => <ul class="source-list">
  <li><b>{tr('노선 · 역 · 시간표')}</b><span>{tr('KTDB(국가교통DB, 한국교통연구원) 대중교통 GTFS')}</span><SourceLink href="https://www.ktdb.go.kr/">ktdb.go.kr</SourceLink></li>
  <li><b>{tr('실시간 열차 위치 · 도착')}</b><span>{tr('서울특별시 열린데이터광장 지하철 실시간 도착 · 위치 정보')}</span><SourceLink href="https://data.seoul.go.kr/">data.seoul.go.kr</SourceLink></li>
  <li><b>{tr('버스 노선 · 정류장')}</b><span>{tr('서울특별시 열린데이터광장 버스 노선 · 정류소 정보 · 공공누리 제1유형(출처표시)')}</span><SourceLink href="https://data.seoul.go.kr/">data.seoul.go.kr</SourceLink></li>
  <li><b>{tr('서울 마을버스 타는 시간')}</b><span>{tr('서울 교통빅데이터플랫폼 정류장 · 차량 운행 통계 · 출처표시')}</span><SourceLink href="https://t-data.seoul.go.kr/">t-data.seoul.go.kr</SourceLink></li>
  <li><b>{tr('실시간 버스 위치 · 도착')}</b><span>{tr('서울특별시 버스 정보 API(ws.bus.go.kr)')}</span></li>
  <li><b>{tr('날씨')}</b><span>{tr('기상청 단기예보 조회서비스(공공데이터포털) 초단기실황 · 초단기예보 · 공공누리 제1유형(출처표시)')}</span><SourceLink href="https://www.data.go.kr/data/15084084/openapi.do">data.go.kr</SourceLink></li>
  <li><b>{tr('명소')}</b><span>{tr('한국관광공사 TourAPI 관광 정보(공공데이터포털) · 사진은 사진마다 공공누리 제1유형 · 제3유형')}</span><SourceLink href="https://www.data.go.kr/data/15101578/openapi.do">data.go.kr</SourceLink></li>
  <li><b>{tr('문화행사')}</b><span>{tr('서울특별시 열린데이터광장 문화행사 정보(OA-15486) · 공공누리 제1유형(출처표시)')}</span><SourceLink href="https://data.seoul.go.kr/">data.seoul.go.kr</SourceLink></li>
  <li><b>{tr('건물(수도권 · 강원 · 충남)')}</b><span>{tr('국토교통부 GIS건물통합정보(V-World) · CC BY')}</span><SourceLink href="https://www.vworld.kr/">vworld.kr</SourceLink></li>
  <li><b>{tr('도로 폭(수도권 · 강원 · 충남)')}</b><span>{tr('행정안전부 도로명주소 실폭도로(V-World)')}</span><SourceLink href="https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=30057">vworld.kr</SourceLink></li>
  <li><b>{tr('인도(수도권 · 강원 · 충남)')}</b><span>{tr('국토지리정보원 국가기본도 보도경계면(V-World) · CC BY')}</span><SourceLink href="https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=20250121DS00018">vworld.kr</SourceLink></li>
  <li><b>{tr('횡단보도(수도권)')}</b><span>{tr('서울특별시 교통안전시설물 횡단보도')} · <Out href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</Out></span><SourceLink href="https://data.seoul.go.kr/">data.seoul.go.kr</SourceLink></li>
  <li><b>{tr('가게(수도권 · 강원 · 충남)')}</b><span>{tr('소상공인시장진흥공단 상가(상권)정보(공공데이터포털) · 이용허락범위 제한 없음')}</span><SourceLink href="https://www.data.go.kr/data/15083033/fileData.do">data.go.kr</SourceLink></li>
  <li><b>{tr('배경 지도 · 선로')}</b><span><Out href="https://openmaptiles.org/">© OpenMapTiles</Out> · <Out href="https://www.openstreetmap.org/copyright">© OpenStreetMap</Out> {tr('기여자(ODbL) · 지도 타일 OpenFreeMap')}</span></li>
</ul>;

// ---- 메뉴 첫 쪽 목록 ----
// 내 정보 · 승차권 줄과 숨은 쪽 열기 단추(화면이 hidden · 글자를 직접 고치고 눌러 쓴다 — 그래서 화면은 한 번만 그린다)
export const AccountRows = () => <>
  <LoginButton />
  <MenuItem id="accountRow" page="menuAccount" hidden nameId="accountItemName" icon={<span id="accountAvatar" class="account-avatar face" aria-hidden="true"></span>} />
  <MenuItem id="ticketsRow" page="menuTickets" hidden name={tr('승차권')} icon={<Icon>{ICON.tickets}</Icon>} />
  <button id="ticketOpen" type="button" data-menu-page="menuTicket" aria-controls="menuTicket" hidden tabIndex={-1}></button>
  <button id="routeOpen" type="button" data-menu-page="menuRoute" aria-controls="menuRoute" hidden tabIndex={-1}></button>
</>;
// 세 묶음(지도 · 설정 · 도움말): 작은 회색 머리 글씨 + 묶음 사이 가는 선. 도움말(plain)은 머리 글씨 없이 줄만 — 이름은 읽어 주기에만(2026-12-29 사용자). 앱 메뉴(app/src/components/menu/Menu.tsx)와 같은 이름 · 순서(하차 알림 줄은 앱에만)
const MenuGroup = ({ id, name, plain = false, children }:{ id:string; name:string; plain?:boolean; children:ComponentChildren }) =>
  <div class="menu-group" role="group" aria-label={plain ? name : undefined} aria-labelledby={plain ? undefined : id}>{!plain && <h3 id={id}>{name}</h3>}{children}</div>;
// language: 언어 줄을 보일지(앱 지도 모드는 앱이 언어를 정해 ?lang 로 넘기니 숨김)
// location: 위치 동의 철회 줄(언어 바로 아래 · 2026-12-29 사용자 — 위치에 동의한 기기에만 보인다 · 앱 지도 모드는 앱 메뉴에 있어 숨김). 누르면 WithdrawLocation 쪽
// report: 버그 신고 줄(누구나 · 앱 지도 모드는 앱 메뉴에 있어 숨김)
// developer: 개발 도구 줄(개발자 회원만)
export interface MenuNavProps { language?:boolean; report?:boolean; developer?:boolean; location?:boolean }
export const MenuNav = ({ language = true, report = true, developer = false, location = false }:MenuNavProps) => <>
  <MenuGroup id="menuGroupMap" name={tr('지도')}>
    <MenuItem page="menuModes" name={tr('테마')} icon={<Icon>{ICON.simcity}</Icon>} />
    <MenuItem page="menuMapShow" name={tr('표시 정보')} icon={<Icon>{ICON.events}</Icon>} />
  </MenuGroup>
  <MenuGroup id="menuGroupSettings" name={tr('설정')}>
    <MenuItem page="menuLanguage" name={tr('언어')} icon={<Icon>{ICON.nation}</Icon>} hidden={!language} />
    <MenuItem page="menuLocation" name={LOCATION_WITHDRAW_TEXT.name} icon={<Icon>{ICON.locationOff}</Icon>} hidden={!location} />
    <MenuItem page="menuDevTools" name={tr('개발 도구')} icon={<Icon>{ICON.device}</Icon>} hidden={!developer} />
  </MenuGroup>
  <MenuGroup id="menuGroupHelp" name={tr('도움말')} plain>
    <MenuItem page="menuReport" name={tr('버그 신고')} icon={<Icon>{ICON.report}</Icon>} hidden={!report} />
    <MenuItem page="menuSources" name={tr('정보 출처')} icon={<Icon>{ICON.sources}</Icon>} />
  </MenuGroup>
</>;

// ---- 위치 동의 철회 쪽(2026-12-29): 설명 한 줄 · 철회 단추. 칸 모양은 버그 신고 쪽과 같이 쓴다. 철회 뒤 목록으로 돌아가기는 본체 ----
export const WithdrawLocation = ({ onWithdraw }:{ onWithdraw?:() => void }) => <div class="report-form">
  <p id="withdrawNote" class="setting-help">{LOCATION_WITHDRAW_TEXT.note}</p>
  <button id="withdrawLocation" class="tf-save" type="button" aria-describedby="withdrawNote" onClick={() => onWithdraw?.()}>{LOCATION_WITHDRAW_TEXT.action}</button>
</div>;

// ---- 버그 신고 쪽(2026-12-29): 글 칸 · 안내 · 보내기 · 결과 한 줄. 상태와 보내기는 user/bug_report.mts. 안내는 웹이 실제로 보내는 것만 적는다(앱은 사용 기록도 보내 글이 다르다) ----
export const ReportForm = ({ text, sent, onText, onSend }:ReportState & { onText?:(text:string) => void; onSend?:() => void }) => {
  const sending = sent.step === 'sending';
  let result = '';
  if (sent.step === 'done') result = tr('접수됐어요 · 번호 {id}', { id: sent.id });
  if (sent.step === 'failed') result = sent.message;
  return <form class="report-form" onSubmit={event => { event.preventDefault(); onSend?.(); }}>
    <label class="tf-in report-text"><textarea rows={6} maxlength={REPORT_TEXT_MAX} placeholder={tr('불편했던 점을 적어 주세요')} aria-label={tr('버그 신고')} aria-describedby="reportNotes" readOnly={sending} value={text}
      onInput={event => onText?.(event.currentTarget.value)} /><small>{`${text.length}/${REPORT_TEXT_MAX}`}</small></label>
    <div id="reportNotes">
      <p class="setting-help"><b>{tr('글에 이름 · 전화번호 같은 개인정보는 쓰지 마세요.')}</b></p>
      <p class="setting-help">{tr('문제를 고치는 데만 써요. 쓰신 글과 웹 화면 판이 함께 가요. 로그인했으면 내 계정과 연결돼요.')}</p>
      <p class="setting-help">{tr('90일 보관하고 탈퇴하면 바로 지워요. 보내지 않으면 아무것도 서버로 가지 않아요.')}</p>
    </div>
    <button id="reportSend" class="tf-save" type="submit" disabled={!canSendReport({ text, sent })}>{sending ? tr('보내는 중…') : tr('보내기')}</button>
    <p class="report-result" role="status">{result}</p>
  </form>;
};

// ---- 언어 쪽(2026-12-09 사용자 「설정에 언어 변경」): 자동(기기 · 브라우저 언어 — 기본) 또는 다섯 언어. 이름은 그 언어 글자로(어느 화면에서도 자기 언어를 찾게) ----
// choice: 지금 고른 값(auto · 코드) · 누르면 onPick — 저장 · 다시 열기는 본체
const LANGUAGE_NAMES:[string, string][] = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh-Hans', '简体中文'], ['zh-Hant', '繁體中文']];
const CHECK = <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>;
const LanguageRow = ({ value, name, note, nameLang, choice, onPick }:{ value:string; name:string; note?:string; nameLang?:string; choice:string; onPick?:(choice:string) => void }) =>
  <button type="button" class="setting-switch lang-choice" data-lang-choice={value} aria-pressed={yes(choice === value)} onClick={() => onPick?.(value)}>
    <span class="setting-name"><span lang={nameLang}>{name}</span>{note && <small>{note}</small>}</span>
    <span class="lang-check">{choice === value && CHECK}</span>
  </button>;
export const LanguagePicker = ({ choice, onPick }:{ choice:string; onPick?:(choice:string) => void }) => <div class="lang-list" role="group" aria-label={tr('언어')}>
  <LanguageRow value="auto" name={tr('자동')} note={tr('기기 언어를 따라요')} choice={choice} onPick={onPick} />
  {LANGUAGE_NAMES.map(([value, name]) => <LanguageRow key={value} value={value} name={name} nameLang={value} choice={choice} onPick={onPick} />)}
</div>;
