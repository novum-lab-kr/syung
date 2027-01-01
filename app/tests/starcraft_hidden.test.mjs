// 첫 심사판에서 스타크래프트 모드 · 캐릭터 숨기기 · 숨긴 지도 모드는 개발자에게만(2027-01-01). 저장값이 terran · scv 인 상태로 본다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); } catch (error) {
      if (specifier.startsWith('.')) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});
const { CHARACTERS, characterOf, currentChoice } = await import('../src/account/characters.ts');
const { createMapSpot, SOON_MS } = await import('../src/map/mapSpot.ts');

const saved = (id) => ({ type: 'character', id });
const SEEN = { lat: 37.4979, lng: 127.0276, zoom: 15.5, pitch: 55, bearing: -20 };
const restoredMode = (mode, developer) => {
  const spot = createMapSpot();
  spot.ready('basic', developer); spot.moved(SEEN); spot.modeChanged(mode, developer); spot.died();
  return spot.ready('basic', developer).mode;
};

test('고르는 칸에 스타크래프트 캐릭터가 없다', () => {
  assert.deepEqual(CHARACTERS.map(([id]) => id), ['sprout', 'builder', 'seonbi', 'visitor']);
});

for (const id of ['scv', 'drone', 'probe']) {
  // 지금 고른 칸도 새싹이라, 새싹을 다시 눌러도 바뀐 것이 없어 서버 값을 보내지 않는다(ProfileScreen avatarChanged)
  test(`저장값이 ${id} 면 얼굴도 지금 고른 칸도 새싹이다`, () => {
    assert.equal(characterOf(saved(id)), 'sprout');
    assert.equal(currentChoice(saved(id)), 'sprout');
  });
}

test('다른 저장값은 그대로다', () => {
  assert.equal(characterOf(saved('seonbi')), 'seonbi');
  assert.equal(currentChoice(saved('builder')), 'builder');
  assert.equal(currentChoice({ type: 'photo', url: '/x' }), 'photo');
  assert.equal(currentChoice(null), 'sprout');
});

const HIDDEN = ['terran', 'zerg', 'protoss', 'greece', 'netherlands', 'paris', 'egypt', 'sketch'];

test('지도가 다시 뜰 때: 일반 · 비로그인은 숨긴 모드면 기본 지도로, 개발자는 그대로', () => {
  for (const mode of HIDDEN) {
    assert.equal(restoredMode(mode, false), 'basic', mode);
    assert.equal(restoredMode(mode, true), mode, mode);
  }
  for (const developer of [true, false, null]) assert.equal(restoredMode('simcity', developer), 'simcity');
});

test('회원 정보를 모르는 동안 온 basic 은 숨긴 모드를 덮지 않고, 다른 모드를 고르면 그것을 따른다', () => {
  let clock = 0;
  const spot = createMapSpot(() => clock);
  const dieAndBack = () => { clock += SOON_MS; spot.moved(SEEN); spot.died(); return spot.ready('basic', null).mode; };
  spot.ready('basic', true); spot.modeChanged('terran', true);
  assert.equal(dieAndBack(), 'terran');
  spot.modeChanged('basic', null);
  assert.equal(dieAndBack(), 'terran');
  spot.modeChanged('simcity', null); spot.modeChanged('basic', null);
  assert.equal(dieAndBack(), 'basic');
});

// 메뉴는 네이티브라 여기서 못 그린다 — 숨긴 모드의 줄이 모두 developer 뒤에 있는지 글로 본다(화면은 시뮬레이터)
test('메뉴: 숨긴 모드의 줄은 개발자에게만 · 개발자인지는 회원 정보로만', () => {
  const read = (name) => readFileSync(new URL(`../src/components/menu/${name}.tsx`, import.meta.url), 'utf8');
  const lines = read('Modes').split('\n').filter((line) => /t\('mode\.(starcraft|race|oldSketch|nations|nation)'\)/.test(line));
  assert.equal(lines.length, 5);
  for (const line of lines) assert.match(line, /^ +\{developer (\?|&&)/);
  assert.match(read('Menu'), /const developer = useDevMode\(\)\.allowed;/);
  assert.match(read('Menu'), /<Modes developer=\{developer\}/);
});
