// 스타크래프트 숨김(2027-01-01): 모드는 개발자 회원만(아니면 기본 지도), 프로필 일꾼 캐릭터는 새싹으로 — 서버 값은 그대로
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createModeGate, STARCRAFT, NATIONS } from '../web/modes/transition.mts';
import { currentChoice } from '../web/user/characters.mts';

const HIDDEN = [...STARCRAFT, ...NATIONS];
function gate(now = 'basic') {
  const asked = [], state = { now };
  return { state, asked, gate: createModeGate({ request: id => { asked.push(id); state.now = id; return true; }, wanted: () => state.now }) };
}

test('개발자인지 모르거나 아니면 숨긴 모드는 기본 지도로, 나머지는 그대로', () => {
  const run = gate();
  for (const id of HIDDEN) { run.gate.ask(id); assert.equal(run.state.now, 'basic', id); }
  for (const id of ['basic', 'simcity', 'joseon', 'coaster', 'retro', 'flat', 'sketch']) { run.gate.ask(id); assert.equal(run.state.now, id); }
});

test('개발자 회원은 숨긴 모드를 그대로 켠다', () => {
  const run = gate();
  run.gate.developer(true);
  for (const id of HIDDEN) { run.gate.ask(id); assert.equal(run.state.now, id); assert.equal(run.gate.shown(id), id); }
});

test('회원 정보가 늦게 와도 앱이 보낸 숨긴 모드를 되살린다 — 그사이 다른 모드를 골랐으면 그대로', () => {
  const late = gate();
  late.gate.ask('paris'); late.gate.developer(true);
  assert.deepEqual(late.asked, ['basic', 'paris']);
  const moved = gate();
  moved.gate.ask('terran'); moved.gate.ask('simcity'); moved.gate.developer(true);
  assert.equal(moved.state.now, 'simcity');
  const picked = gate();
  picked.gate.ask('terran'); picked.state.now = 'joseon'; picked.gate.developer(true);
  assert.equal(picked.state.now, 'joseon');
});

test('로그아웃하거나 개발자가 아니게 되면 숨긴 모드만 기본으로 돌아간다', () => {
  for (const id of [...HIDDEN, 'sketch']) { const run = gate(id); run.gate.developer(false); assert.equal(run.state.now, 'basic', id); }
  const kept = gate('simcity');
  kept.gate.developer(false);
  assert.deepEqual(kept.asked, []);
});

test('숨긴 캐릭터를 고른 회원은 새싹을 고른 것으로 보인다', () => {
  for (const id of ['scv', 'drone', 'probe']) assert.equal(currentChoice({ type: 'character', id }), 'sprout', id);
  assert.equal(currentChoice({ type: 'character', id: 'builder' }), 'builder');
  assert.equal(currentChoice({ type: 'photo' }), 'photo');
  assert.equal(currentChoice(null), 'sprout');
});

test('프로필에서 고른 것이 지금 보이는 것과 같으면 보내지 않는다(숨긴 캐릭터 회원이 새싹을 눌러도 서버 값 그대로)', () => {
  const source = readFileSync(new URL('../web/user/account.mts', import.meta.url), 'utf8');
  assert.match(source, /draft: id === currentChoice\(me\?\.avatar\) \? \{kind: 'keep'\}/);
});
