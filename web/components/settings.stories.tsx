// 메뉴 · 설정 스토리: 메뉴 첫 쪽(테마 · 목록) · 라이트/다크 고르기 · 테마(지도 모드) · 개발 도구 · 버그 신고 · 정보 출처. 눌러서 바꿔 볼 수 있다. 라이트 · 다크는 위 막대 '테마'
import type { Meta, StoryObj } from '@storybook/preact-vite';
import { useState } from 'preact/hooks';
import { AccountRows, CityModes, DevTools, MapLayerSettings, MenuNav, ReportForm, SourceList, ThemePicker, WithdrawLocation } from './settings.tsx';
import type { CityModesProps, ModeSwitchId, ThemePickerProps } from './settings.tsx';
import type { ReportState } from '../user/bug_report.mts';
import { DrawerStage } from './story_drawer.tsx';
import { focusFirst } from './story_state.mts';
import { freeze } from './story_states.mts';

const meta:Meta = { title: '컴포넌트/메뉴 · 설정' };
export default meta;

// 하늘 그림은 화면에서 해 위치 · 날씨로 만든다 — 스토리는 보기용 그림 하나
const SKY = '<svg viewBox="0 0 320 96" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true"><rect width="320" height="96" fill="#bfe3f5"/><circle cx="210" cy="36" r="14" fill="#f5a524"/></svg>';
const NIGHT = '<svg viewBox="0 0 320 96" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true"><rect width="320" height="96" fill="#1c2a44"/><circle cx="80" cy="30" r="10" fill="#e6edf5"/></svg>';

function Theme({ first = 'auto', ...props }:Partial<ThemePickerProps> & { first?:string }) {
  const [theme, setTheme] = useState(first);
  return <div class="sb-paper"><div class="theme-pick"><ThemePicker theme={theme} sky={{ html: SKY, night: false }} onPick={setTheme} {...props} /></div></div>;
}
export const 테마_자동:StoryObj = { name: '테마 · 자동', render: () => <Theme /> };
export const 테마_고정:StoryObj = { name: '테마 · 고정', render: () => <Theme first="light" /> };
export const 테마_밤:StoryObj = { name: '테마 · 밤 하늘', render: () => <Theme first="dark" sky={{ html: NIGHT, night: true, label: '맑음 · 영상 12도' }} /> };
export const 테마_처음:StoryObj = { name: '테마 · 기준값 없음(처음 모양)', render: () => <div class="sb-paper"><div class="theme-pick"><ThemePicker sky={{ html: '', night: false }} /></div></div> };
export const 테마_누름:StoryObj = { name: '테마 · 누름', render: () => <Theme />, play: ({ canvasElement }) => freeze(canvasElement, '.theme-seg button', 'is-pressed') };
export const 테마_포커스:StoryObj = { name: '테마 · 포커스', render: () => <div ref={focusFirst}><Theme /></div> };

const OFF:CityModesProps['pressed'] = { toggleFlat: false, toggleSimcity: false, toggleJoseon: false, toggleStarcraft: false, toggleRetro: false, toggleWatercolor: false, toggleColorpen: false, toggleSketch: false, toggleNation: false, toggleCoaster: false };
const HIDDEN:CityModesProps['hidden'] = { starcraftRace: true, nationRow: true, coasterSpeed: true };
// 롤코 · 속도 아이콘은 화면에서 본체 ICONS 글자로 넘긴다 — 스토리는 보기용 그림
const ICONS = {
  coaster: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M2 18c4 0 5-10 9-10s4 6 11 6"/></svg>',
  speed: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M4 16a8 8 0 1 1 16 0M12 16l4-5"/></svg>',
};
// 스위치 하나만 켜지고 딸린 줄이 펼쳐진다(한 번에 하나 — 화면과 같은 모양)
const ROW_OF:Partial<Record<ModeSwitchId, keyof CityModesProps['hidden']>> = { toggleStarcraft: 'starcraftRace', toggleNation: 'nationRow', toggleCoaster: 'coasterSpeed' };
function Modes({ first, speedNote = '실시간', developer }:{ first?:ModeSwitchId; speedNote?:string; developer?:boolean }) {
  const [on, setOn] = useState(first), [race, setRace] = useState('terran'), [nation, setNation] = useState('greece'), [speed, setSpeed] = useState(1);
  const hidden = { ...HIDDEN }, row = on && ROW_OF[on];
  if (row) hidden[row] = false;
  return <DrawerStage title="테마" back><section class="menu-page setting-modes"><CityModes developer={developer} pressed={on ? { ...OFF, [on]: true } : OFF} hidden={hidden} race={race} nation={nation} speed={speed} speedNote={speedNote} icons={ICONS}
    onSwitch={id => setOn(on === id ? undefined : id)} onRace={setRace} onNation={setNation} onSpeed={setSpeed} /></section></DrawerStage>;
}
export const 모드_모두끔:StoryObj = { name: '테마 쪽 · 모두 끔', render: () => <Modes /> };
export const 모드_심시티:StoryObj = { name: '테마 쪽 · 미니 도시', render: () => <Modes first="toggleSimcity" /> };
export const 모드_개발자:StoryObj = { name: '테마 쪽 · 개발자 회원(숨긴 모드까지 · 종족)', render: () => <Modes first="toggleStarcraft" developer /> };
export const 모드_속도:StoryObj = { name: '테마 쪽 · 롤러코스터(속도)', render: () => <Modes first="toggleCoaster" speedNote="5배속" /> };
export const 모드_누름:StoryObj = { name: '테마 쪽 · 고르기 누름', render: () => <Modes first="toggleCoaster" />, play: ({ canvasElement }) => freeze(canvasElement, '.segmented button', 'is-pressed') };
export const 모드_포커스:StoryObj = { name: '테마 쪽 · 고르기 포커스', render: () => <Modes first="toggleCoaster" />, play: ({ canvasElement }) => freeze(canvasElement, '.segmented button', 'is-focus') };

function Tools({ prebuild: first = false, saver: second = true, fps: third = false, devMode: fourth = false }) {
  const [prebuild, setPrebuild] = useState(first), [saver, setSaver] = useState(second), [fps, setFps] = useState(third), [devMode, setDevMode] = useState(fourth);
  return <DrawerStage title="개발 도구" back><section class="menu-page"><DevTools prebuild={prebuild} saver={saver} fps={fps} devMode={devMode} speedIcon={ICONS.speed} onPrebuild={() => setPrebuild(!prebuild)} onSaver={() => setSaver(!saver)} onFps={() => setFps(!fps)} onDevMode={() => setDevMode(!devMode)} /></section></DrawerStage>;
}
// 표시 정보: 혼잡도 층 · 해 그림자(기본 꺼짐) 켜고 끄기
function MapShow({ crowd: firstCrowd = true, shadows: firstShadows = false }) {
  const [crowd, setCrowd] = useState(firstCrowd), [shadows, setShadows] = useState(firstShadows);
  return <DrawerStage title="표시 정보" back><section class="menu-page"><MapLayerSettings crowd={crowd} shadows={shadows} onCrowd={() => setCrowd(!crowd)} onShadows={() => setShadows(!shadows)} /></section></DrawerStage>;
}
export const 지도에보기_끔:StoryObj = { name: '표시 정보 · 혼잡도 켬 · 그림자 끔(기본)', render: () => <MapShow /> };
export const 지도에보기_혼잡도끔:StoryObj = { name: '표시 정보 · 혼잡도 끔', render: () => <MapShow crowd={false} /> };
export const 지도에보기_그림자켬:StoryObj = { name: '표시 정보 · 그림자 켬', render: () => <MapShow shadows /> };
export const 성능_끔:StoryObj = { name: '개발 도구 · 끔', render: () => <Tools /> };
export const 성능_켬:StoryObj = { name: '개발 도구 · 켬', render: () => <Tools prebuild saver /> };

// 버그 신고: 스토리는 보내지 않는다 — 상태마다 한 장
const REPORT_SAMPLE = '강남역에서 열차를 누르면 정보창이 안 열려요';
function Report({ text: first = '', sent = { step: 'idle' } }:Partial<ReportState>) {
  const [text, setText] = useState(first);
  return <DrawerStage title="버그 신고" back><section class="menu-page"><ReportForm text={text} sent={sent} onText={setText} /></section></DrawerStage>;
}
export const 신고_처음:StoryObj = { name: '버그 신고 · 처음', render: () => <Report /> };
export const 신고_씀:StoryObj = { name: '버그 신고 · 글 씀', render: () => <Report text={REPORT_SAMPLE} /> };
export const 신고_보내는중:StoryObj = { name: '버그 신고 · 보내는 중', render: () => <Report text={REPORT_SAMPLE} sent={{ step: 'sending' }} /> };
export const 신고_접수:StoryObj = { name: '버그 신고 · 접수', render: () => <Report sent={{ step: 'done', id: '20261229-ab' }} /> };
export const 신고_실패:StoryObj = { name: '버그 신고 · 실패(글 남음)', render: () => <Report text={REPORT_SAMPLE} sent={{ step: 'failed', message: '보내지 못했어요. 인터넷 연결을 확인해 주세요.' }} /> };

export const 위치동의철회:StoryObj = { name: '위치 동의 철회', render: () => <DrawerStage title="위치 동의 철회" back><section class="menu-page"><WithdrawLocation /></section></DrawerStage> };
export const 출처:StoryObj = { name: '정보 출처', render: () => <DrawerStage title="정보 출처" back><section class="menu-page"><SourceList /></section></DrawerStage> };

// 메뉴 첫 쪽: 내 정보 · 승차권 줄은 화면이 로그인 뒤 hidden 을 풀어 보여 준다
const RootPage = ({ loggedIn = false, agreed = true }) => <DrawerStage><div class="menu-list"><div class="theme-pick"><ThemePicker theme="auto" sky={{ html: SKY, night: false }} /></div>
  <div class="menu-account" ref={box => { if (!box) return; const shown = (id:string, on:boolean) => { const row = box.querySelector<HTMLElement>(id); if (row) row.hidden = !on }; shown('#accountRow', loggedIn); shown('#ticketsRow', loggedIn); shown('#accountLogin', !loggedIn); const name = box.querySelector('#accountItemName'); if (name) name.textContent = '슝이' }}><AccountRows /></div>
  <nav class="menu-nav" aria-label="메뉴"><MenuNav location={agreed} /></nav></div></DrawerStage>;
export const 첫쪽_로그아웃:StoryObj = { name: '메뉴 첫 쪽 · 로그아웃', render: () => <RootPage /> };
export const 첫쪽_동의전:StoryObj = { name: '메뉴 첫 쪽 · 위치 동의 전(철회 줄 없음)', render: () => <RootPage agreed={false} /> };
export const 첫쪽_로그인:StoryObj = { name: '메뉴 첫 쪽 · 로그인', render: () => <RootPage loggedIn /> };
