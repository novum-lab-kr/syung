// 웹뷰가 죽어 지도가 다시 뜨면 보던 자리 · 모드로 되돌린다(2026-12-17). 실행: app/ 에서 npm test
// 뒤쪽 시험은 MapWebView.tsx 의 구간을 잘라 그대로 돌린다 — 웹뷰 · 서버는 흉내만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { parseAppMessage, VIEW_GAP_MS } from '../../web/ui/app_bridge.mts';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); } catch (error) {
      if (specifier.startsWith('.')) return nextResolve(`${specifier}.ts`, context);
      throw error;
    }
  },
});
const { createMapSpot, LATE_VIEW_MS, SOON_MS } = await import('../src/map/mapSpot.ts');

const SEEN = { lat: 37.4979, lng: 127.0276, zoom: 15.5, pitch: 55, bearing: -20 };
const HOME = { lat: 37.53, lng: 126.98, zoom: 10, pitch: 0, bearing: 0 };
const RESTORE = { type: 'restoreView', ...SEEN, mode: 'simcity' };
function seen() {
  const clock = { at: 1_000_000 };
  const spot = createMapSpot(() => clock.at);
  assert.equal(spot.ready('basic', false), null, '처음 켤 때는 보내지 않는다');
  spot.moved(SEEN); spot.modeChanged('simcity', false);
  return { clock, spot };
}

test('죽었다 다시 뜬 ready 에 한 번만 · 새 지도의 모드(basic)가 덮지 않는다', () => {
  const { spot } = seen();
  spot.died();
  assert.deepEqual(spot.ready('basic', false), RESTORE);
  assert.equal(spot.ready('basic', false), null);
});

test('죽은 것이 아닌 다시 뜨기 · 자리를 받은 적 없는 때는 처음 화면 그대로', () => {
  const plain = seen().spot;
  assert.equal(plain.ready('basic', false), null);
  const reopened = seen().spot;
  reopened.died(); reopened.reopened();
  assert.equal(reopened.ready('basic', false), null);
  const empty = createMapSpot();
  empty.ready('basic', false); empty.modeChanged('simcity', false); empty.died();
  assert.equal(empty.ready('basic', false), null);
});

test('되살린 직후 또 죽으면 보내지 않고, 뜨는 도중에 한참 지나 또 죽어도 되살아나지 않는다', () => {
  const { clock, spot } = seen();
  spot.died(); spot.ready('basic', false); spot.moved(SEEN); spot.modeChanged('simcity', false);
  clock.at += SOON_MS - 1; spot.died();
  clock.at += SOON_MS; spot.died();
  assert.equal(spot.ready('basic', false), null);
});

test('되살린 뒤 한참 잘 쓰다 죽으면 다시 되살린다', () => {
  const { clock, spot } = seen();
  spot.died(); spot.ready('basic', false); spot.moved(SEEN); spot.modeChanged('simcity', false);
  clock.at += SOON_MS; spot.died();
  assert.deepEqual(spot.ready('basic', false), RESTORE);
});

test('위치 동의 철회: 들고 있던 자리도, 웹이 늦게 보낸 철회 앞 자리도 지운다 · 그 뒤 옮긴 자리는 받는다', () => {
  assert.ok(LATE_VIEW_MS > VIEW_GAP_MS);
  const { clock, spot } = seen();
  spot.forget();
  clock.at += VIEW_GAP_MS; spot.moved(SEEN);
  spot.died();
  assert.equal(spot.ready('basic', false), null);
  clock.at += LATE_VIEW_MS; spot.moved(HOME); spot.died();
  assert.deepEqual(spot.ready('basic', false), { type: 'restoreView', ...HOME, mode: 'basic' });
  const dying = seen().spot;   // 죽어서 다시 뜨는 사이에 철회
  dying.died(); dying.forget();
  assert.equal(dying.ready('basic', false), null);
});

test('웹 다리와 글 모양이 같다', async () => {
  const { parseMapMessage } = await import('../src/map/bridge.ts');
  const facts = { hasStation: () => false, hasLine: () => false, hasMode: (id) => id === 'simcity' };
  assert.deepEqual(parseAppMessage(RESTORE, facts), { ok: true, command: { type: 'restoreView', view: SEEN, mode: 'simcity' } });
  assert.deepEqual(parseMapMessage(JSON.stringify({ type: 'viewChanged', ...SEEN })), { type: 'viewChanged', ...SEEN });
  for (const name of Object.keys(SEEN)) assert.equal(parseMapMessage(JSON.stringify({ type: 'viewChanged', ...SEEN, [name]: null })), null, name);
});

// ── MapWebView.tsx 배선 ──
const source = readFileSync(new URL('../src/map/MapWebView.tsx', import.meta.url), 'utf8');
const cut = (from, to) => {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert.ok(start > 0 && end > start, `MapWebView 표지: ${from}`);
  return source.slice(start, end);
};
const body = stripTypeScriptTypes(`function wire() {
  ${cut('  useEffect(() => whenWithdrawn(', '\n\n')}
  ${cut('  useImperativeHandle(ref, () => ({', '  // HTTP 오류는')}
  const receive = ${cut('(event) => {\n        const geoMessage', '}\n      onError=')};
  return { receive, restart, loadFailed };
}`) + '\nreturn wire();';

async function mount(developer = false) {
  const { parseMapMessage } = await import('../src/map/bridge.ts');
  const log = [];   // 웹뷰에 보낸 글과 화면에 넘긴 글을 일어난 차례대로
  const spot = createMapSpot();
  const webView = { current: { postMessage: (text) => log.push(['지도로', JSON.parse(text).type]) } };
  const handle = {};
  let withdraw;
  const names = {
    spot, developer, webView, parseMapMessage, parseGeoMessage: () => null, geo: { current: null }, retries: { current: 0 }, AUTO_RETRIES: 3, RETRY_DELAY_MS: 0,
    useEffect: (run) => run(), whenWithdrawn: (listener) => { withdraw = listener; }, useImperativeHandle: (_ref, make) => Object.assign(handle, make()), ref: null,
    clearRetry: () => undefined, retryTimer: { current: null }, setTimeout: (run) => run(), LOAD_FAILED: '', __DEV__: true,
    onReloading: () => undefined, serve: () => undefined, onLoadFailed: () => undefined, onMessage: (message) => log.push(['화면으로', message.type]),
    resetMapBeat: () => undefined, noteMapBeat: () => undefined, noteMapEvent: () => undefined,   // 버그 신고 기록(diag/watch) — 이 시험과 무관
  };
  const made = new Function(...Object.keys(names), body)(...Object.values(names));
  const say = (message) => made.receive({ nativeEvent: { data: JSON.stringify(message) } });
  const ready = () => { log.length = 0; say({ type: 'ready', version: 2, mode: 'basic', modes: ['basic', 'simcity'] }); return log.map((row) => row.join(' ')); };
  assert.deepEqual(ready(), ['화면으로 ready'], '처음 켤 때는 전과 같다');
  say({ type: 'viewChanged', ...SEEN }); say({ type: 'modeChanged', mode: 'simcity' });
  return { ...made, handle, ready, log, withdraw: () => withdraw() };
}

test('배선: 죽어서 다시 뜨면 restoreView 가 화면의 ready 처리보다 먼저 나간다 · viewChanged 는 화면에 안 넘긴다', async () => {
  const map = await mount();
  assert.deepEqual(map.log.map((row) => row.join(' ')), ['화면으로 ready', '화면으로 modeChanged']);
  map.restart();
  assert.deepEqual(map.ready(), ['지도로 restoreView', '화면으로 ready']);
});

test('배선: 개발자면 rideLogDeveloper 가 restoreView 보다 먼저 나간다 · 모르면 보내지 않는다', async () => {
  const developer = await mount(true);
  developer.restart();
  assert.deepEqual(developer.ready(), ['지도로 rideLogDeveloper', '지도로 restoreView', '화면으로 ready']);
  // 철회했으면 기록 지우기(forgetHere)보다 앞서 알리지 않는다
  const withdrawn = await mount(true);
  withdrawn.restart(); withdrawn.withdraw();
  assert.deepEqual(withdrawn.ready(), ['화면으로 ready']);
  const unknown = await mount(null);
  unknown.restart();
  assert.deepEqual(unknown.ready(), ['지도로 restoreView', '화면으로 ready']);
});

test('배선: 불러오기 실패 · [다시 열기] · 철회 뒤에는 보내지 않는다', async () => {
  for (const act of [(map) => map.loadFailed(), (map) => map.handle.reload(), (map) => map.withdraw()]) {
    const alone = await mount();
    act(alone);
    assert.deepEqual(alone.ready(), ['화면으로 ready'], String(act));
    const afterDeath = await mount();
    afterDeath.restart(); act(afterDeath);
    assert.deepEqual(afterDeath.ready(), ['화면으로 ready'], `죽은 뒤 ${act}`);
  }
});

test('배선: 모양이 틀린 viewChanged 도 좌표를 로그에 남기지 않는다', async () => {
  const map = await mount();
  const warn = console.warn, lines = [];
  console.warn = (...parts) => lines.push(parts.join(' '));
  try { map.receive({ nativeEvent: { data: JSON.stringify({ type: 'viewChanged', ...SEEN, zoom: null }) } }); } finally { console.warn = warn; }
  assert.equal(lines.length, 1);
  assert.ok(!lines[0].includes('37.4979') && !lines[0].includes('127.0276'));
});
