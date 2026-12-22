// 버그 신고용 지도 진단(web/lib/app_diag.mts) · 다리 diagBeat · diagEvent(web/ui/app_bridge.mts)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {apiPath, dropQuery, errorEvent, installAppDiag, DIAG_BEAT_MS} from '../web/lib/app_diag.mts';
import {createAppBridge} from '../web/ui/app_bridge.mts';
import {APP_SERVER_ORIGIN} from '../web/lib/server_url.mts';

const ORIGIN = 'https://map.syung.novum-lab.com';

// 가짜 window: 이벤트 듣기 · fetch · 타이머만
function fakeTarget(answer) {
  const listeners = {}, timers = [];
  const target = {
    fetch: async (input) => answer(input),
    addEventListener: (type, listener) => { (listeners[type] ??= []).push(listener) },
    setInterval: (run, ms) => { timers.push({run, ms}) },
  };
  const fire = (type, event) => { for (const listener of listeners[type] ?? []) listener(event) };
  return {target, fire, timers};
}

test('진단: 오류 글은 쿼리를 떼고 300자 · 쌓인 자리는 5줄', () => {
  assert.equal(dropQuery('GET https://x/api/place?q=집&near=37.5,127.0 실패 #frag'), 'GET https://x/api/place 실패 #frag');
  const stack = Array.from({length: 8}, (_, index) => `at f${index} (https://x/a.mjs?v=${index}:1:2)`).join('\n');
  const found = errorEvent('가'.repeat(400), stack);
  assert.equal(found.msg.length, 300);
  assert.deepEqual(found.stack.split('\n'), ['at f0 (https://x/a.mjs)', 'at f1 (https://x/a.mjs)', 'at f2 (https://x/a.mjs)', 'at f3 (https://x/a.mjs)', 'at f4 (https://x/a.mjs)']);
  assert.deepEqual(errorEvent(undefined, 3), {k: 'error', msg: ''});
});

test('진단: 슝 API 경로만(쿼리 없이) · 다른 주소는 null', () => {
  assert.equal(apiPath(`${ORIGIN}/api/live?lines=2호선`, ORIGIN), '/api/live');
  assert.equal(apiPath(`${ORIGIN}/track_shapes.json`, ORIGIN), null);
  assert.equal(apiPath('https://tiles.openfreemap.org/api/x', ORIGIN), null);
  assert.equal(apiPath('./api/live', ORIGIN), null);
  assert.equal(APP_SERVER_ORIGIN, ORIGIN);
});

test('진단: 오류 · 거절 · API 실패를 알리고 같은 것은 1초 안에 한 번 · 그만둔 요청은 안 센다', async () => {
  let clock = 1000;
  const events = [];
  const {target, fire} = fakeTarget(input => {
    if (String(input).includes('/api/down')) throw new TypeError('Failed to fetch');
    if (String(input).includes('/api/abort')) throw Object.assign(new Error('그만둠'), {name: 'AbortError'});
    return {status: String(input).includes('/api/bad') ? 503 : 200};
  });
  installAppDiag({origin: ORIGIN, beat: () => {}, event: found => events.push(found), now: () => clock, target, hidden: () => false});
  fire('error', {message: '터짐 /api/place?q=비밀', error: {stack: 'Error: 터짐\n at a'}});
  fire('error', {message: '터짐 /api/place?q=비밀', error: {stack: 'Error: 터짐\n at a'}});   // 1초 안 되풀이
  fire('error', {type: 'error'});   // 그림 읽기 실패(글 없음)
  fire('unhandledrejection', {reason: new Error('거절')});
  fire('unhandledrejection', {reason: Object.assign(new Error('x'), {name: 'AbortError'})});
  assert.equal((await target.fetch(`${ORIGIN}/api/live?lines=1`)).status, 200);
  clock += 40;
  assert.equal((await target.fetch(`${ORIGIN}/api/bad?near=37.5`)).status, 503);
  await assert.rejects(target.fetch(new URL(`${ORIGIN}/api/down`)), TypeError);
  await assert.rejects(target.fetch(`${ORIGIN}/api/abort`), {name: 'AbortError'});
  await target.fetch('https://tiles.openfreemap.org/api/bad');
  clock += 1000;
  fire('error', {message: '터짐 /api/place?q=비밀', error: {}});   // 1초 지나면 다시
  assert.deepEqual(events, [
    {k: 'error', msg: '터짐 /api/place', stack: 'Error: 터짐\n at a'},
    {k: 'error', msg: '거절', stack: events[1].stack},
    {k: 'net', path: '/api/bad', status: 503, ms: 0},
    {k: 'net', path: '/api/down', status: 0, ms: 0},
    {k: 'error', msg: '터짐 /api/place'},
  ]);
});

test('진단: 심장박동은 startBeat 뒤 1초마다 · 탭이 숨겨진 동안은 안 보낸다', () => {
  let hidden = false;
  const beats = [];
  const {target, timers} = fakeTarget(() => ({status: 200}));
  const diag = installAppDiag({origin: ORIGIN, beat: at => beats.push(at), event: () => {}, now: () => 5, target, hidden: () => hidden});
  assert.equal(timers.length, 0);
  diag.startBeat();
  diag.startBeat();
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, DIAG_BEAT_MS);
  hidden = true; timers[0].run();
  hidden = false; timers[0].run();
  assert.deepEqual(beats, [5, 5]);
});

test('다리: diagBeat 는 ready 뒤만 · diagEvent 는 ready 전에도', () => {
  const sent = [];
  const facts = {hasStation: () => true, hasLine: () => true, hasMode: () => true};
  const bridge = createAppBridge({facts, post: text => sent.push(JSON.parse(text))});
  bridge.diagBeat(1);
  bridge.diagEvent({k: 'error', msg: '뜨다 죽음'});
  assert.deepEqual(sent, [{type: 'diagEvent', event: {k: 'error', msg: '뜨다 죽음'}}]);
  bridge.ready({showRoute() {}, clearRoute() {}, focusStation() {}, setMode() {}}, {mode: 'basic', modes: ['basic'], colors: {}, theme: {choice: 'auto', theme: 'light', note: ''}, prefs: {}, ride: null});
  sent.length = 0;
  bridge.diagBeat(2);
  bridge.diagBeat(2);   // 같은 값이어도 매번(심장박동)
  bridge.diagEvent({k: 'net', path: '/api/live', status: 0, ms: 3});
  assert.deepEqual(sent, [{type: 'diagBeat', at: 2}, {type: 'diagBeat', at: 2}, {type: 'diagEvent', event: {k: 'net', path: '/api/live', status: 0, ms: 3}}]);
});

test('본체: 앱 지도 모드에서만 진단을 켜고 ready 뒤 심장박동', () => {
  const runtime = fs.readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8');
  assert.match(runtime, /const appDiag=appBridge\?installAppDiag\(\{origin:APP_SERVER_ORIGIN,/);
  const ready = runtime.indexOf('appBridge?.ready('), beat = runtime.indexOf('appDiag?.startBeat()');
  assert.ok(ready > 0 && beat > ready, 'ready 를 보낸 뒤');
});
