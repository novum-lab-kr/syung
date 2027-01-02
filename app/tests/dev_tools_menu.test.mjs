// 메뉴 「개발 도구」(2026-12-29): 개발자 회원에게만 · 절전 · 미리 짓기는 지도가 개발자 값을 적용한 뒤에만 · 위치 동의 스위치는 「언어」 아래(늘 보임) · 맨 아래 묶음은 머리 글씨 없이.
// 화면 조각(.tsx)은 Node 가 못 그려 소스의 조건을 본다 — 실제 모양은 시뮬레이터로 확인한다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseMapMessage } from '../src/map/bridge.ts';

const read = (name) => readFileSync(new URL(`../src/components/menu/${name}.tsx`, import.meta.url), 'utf8');
const menu = read('Menu'), tools = read('DevTools'), layers = read('MapLayers');

test('개발 도구 줄은 개발자 회원에게만, 연 채 로그아웃하면 첫 단계로', () => {
  assert.match(menu, /const developer = useDevMode\(\)\.allowed;/);
  assert.match(menu, /\{developer \? row\(TITLES\.devTools,/);
  assert.match(menu, /if \(page === 'devTools' && !developer\) setPage\(null\);/);
});

test('절전 · 미리 짓기 스위치는 prefs.devTools 가 true 일 때만(값이 오기 전 · 일반 값은 그리지 않는다)', () => {
  const gated = tools.slice(tools.indexOf('{prefs?.devTools === true ? ('), tools.indexOf(') : null}'));
  for (const key of ['menu.prebuild', 'menu.saver']) {
    assert.ok(gated.includes(`t('${key}')`), key);
    assert.equal(tools.split(`t('${key}')`).length, 2, `${key} 는 한 곳에만`);
    assert.ok(!menu.includes(`t('${key}')`), key);
  }
  assert.doesNotMatch(tools, /\?\? false/);
});

test('위치 동의는 「언어」 바로 아래 스위치 한 곳 — 동의 여부와 상관없이 보이고 「표시 정보」 쪽에는 없다', () => {
  assert.match(menu, /\{row\(TITLES\.language,.*\n.*\n {18}\{switchRow\(t\('menu\.locationConsent'\), icon\(/);
  assert.equal(menu.split("t('menu.locationConsent')").length, 2);
  assert.doesNotMatch(layers, /[lL]ocation/);
});

test('위치 동의 스위치: 눌림은 이 기기의 동의 기록을 따르고 · 끄면 바로 철회 · 켜면 동의 시트 길', () => {
  assert.match(menu, /const agreed = useLocationConsent\(\);/);
  assert.match(menu, /, agreed, \(\) => \{ if \(agreed\) withdrawConsent\(\); else void askMyLocation\(\); \}\)\}/);
  assert.match(menu, /accessibilityRole="switch" accessibilityState=\{\{ checked: on \}\}/);
});

test('「표시 정보」 줄은 보여 줄 스위치가 하나도 없으면 숨긴다(빈 쪽을 열지 않게)', () => {
  assert.match(menu, /\{prefs\?\.crowd === undefined && prefs\?\.shadows === undefined \? null : row\(TITLES\.layers,/);
});

test('머리 글씨는 「지도」 · 「설정」 둘뿐, 버그 신고 · 정보 출처는 줄만', () => {
  assert.deepEqual([...menu.matchAll(/groupName\(t\('([^']+)'\)\)/g)].map((found) => found[1]), ['menu.groupMap', 'menu.groupSettings']);
  assert.match(menu, /<View style=\{\[styles\.section, rule\]\}>\n.*버그 신고.*\n.*onReport\)\}\n.*TITLES\.sources/);
});

test('「표시 정보」에 문화 · 명소 줄이 없다(지도 위 단추로만 켜고 끈다)', () => {
  assert.doesNotMatch(layers, /events/i);
});

test('지도가 준 devTools 값이 메뉴까지 온다 — 없으면(옛 지도) 칸도 없고, 불리언이 아니면 받지 않는다', () => {
  const base = { prebuild: false, saver: true, speed: 1, speedNote: '' };
  const read = (extra) => parseMapMessage(JSON.stringify({ type: 'prefsChanged', prefs: { ...base, ...extra } }));
  assert.deepEqual(read({ devTools: true })?.prefs, { ...base, devTools: true });
  assert.deepEqual(read({ devTools: false })?.prefs, { ...base, devTools: false });
  assert.deepEqual(read({})?.prefs, base);
  assert.equal(read({ devTools: 'yes' })?.prefs ?? null, null);
});
