// 위치 동의를 철회하면 지도에는 위치 오류(「못 구함」 2)가 forgetHere 보다 먼저 가야 한다 — 뒤집히면 지도에 내 위치 캐릭터가 남는다(2026-12-29).
// 차례는 알림을 듣기 시작한 순서로 정해진다: 웹뷰 부품(MapWebView)의 effect 가 화면(app/index.tsx)보다 먼저 듣는다. 화면이 넘기는 onFollowing 이 그릴 때마다 바뀌면
// 웹뷰 부품만 다시 들어 순서가 뒤집힌다. 두 파일의 effect 구간을 잘라 그대로 돌린다 — React 는 흉내만, 동의 · 위치 답하기 · forgetHere 는 실제 코드. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.__keychain = new Map([['syung.location-consent', '2026-12-01T00:00:00.000Z']]);
const STUBS = {
  react: 'export const useSyncExternalStore = () => undefined;',
  expo: 'export const requireOptionalNativeModule = () => null;',
  'expo-secure-store': `
    const box = globalThis.__keychain;
    export const getItem = key => box.get(key) ?? null;
    export const setItem = (key, value) => { box.set(key, value); };
    export const setItemAsync = async (key, value) => { box.set(key, value); };
    export const deleteItemAsync = async key => { box.delete(key); };`,
  '../account/session': 'export const recordLocationConsent = () => undefined; export const whenSignedIn = () => undefined;',
  './useMyLocation': 'export const loadLocation = async () => ({ Accuracy: { High: 4, Balanced: 3 }, watchPositionAsync: async () => ({ remove() {} }) });',
  './locationSettings': 'export const grantLocation = async () => true;',
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const typed = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    return nextLoad(url, context);
  },
});
const consent = await import('../src/map/locationConsent.ts');
const { createGeoAnswer } = await import('../src/map/webGeolocation.ts');
const { forgetHere } = await import('../src/map/forgetHere.ts');

const screen = readFileSync(new URL('../src/app/index.tsx', import.meta.url), 'utf8');
const webMap = readFileSync(new URL('../src/map/MapWebView.tsx', import.meta.url), 'utf8');
function cut(source, start, end) {
  const from = source.indexOf(start), to = source.indexOf(end, from);
  assert.ok(from > 0 && to > from, `구간 표지: ${start.trim()}`);
  return stripTypeScriptTypes(source.slice(from, to));
}
const SCREEN = cut(screen, '  // 위치 동의를 철회하면 길찾기 시트가', '  // 지도가 뜨기 전에 철회한 것은');
const WEB_MAP = cut(webMap, '  const geo = useRef', '  // 보던 자리 · 모드');
const ON_FOLLOWING = screen.match(/<MapWebView [^\n]*onFollowing=\{(.+?)\} \/>/)?.[1];
const SEND = webMap.match(/^ {4}(send\(command\) \{.*\}),$/m)?.[1];
assert.ok(ON_FOLLOWING && SEND, '화면이 넘기는 onFollowing · 웹뷰로 보내는 send');

const run = (code, names) => new Function(...Object.keys(names), code)(...Object.values(names));

// 부품 하나의 훅 흉내: 의존 값이 바뀐 effect 만 정리하고 다시 건다
function hooks() {
  const refs = [], effects = [];
  let refAt = 0, effectAt = 0, waiting = [];
  return {
    begin() { refAt = 0; effectAt = 0; waiting = []; },
    useRef(first) { return (refs[refAt++] ??= { current: first }); },
    useEffect(start, deps) {
      const slot = effectAt++, before = effects[slot];
      if (before && deps && deps.every((value, at) => Object.is(value, before.deps[at]))) return;
      waiting.push({ slot, start, deps });
    },
    stop() { for (const { slot } of waiting) effects[slot]?.stop?.(); },
    start() { for (const { slot, start, deps } of waiting) effects[slot] = { deps, stop: start() }; },
    close() { for (const effect of effects) effect.stop?.(); },
  };
}

function open() {
  const sent = [];   // 웹뷰가 받은 차례대로
  const webView = { current: { injectJavaScript: (script) => sent.push(script), postMessage: (text) => sent.push(JSON.parse(text).type) } };
  const map = { current: run(`return { ${SEND} };`, { webView }) };
  const parent = hooks(), child = hooks();
  const setFollowing = () => undefined;   // useState 가 주는 것처럼 늘 같은 함수
  let geo = null;
  const render = () => {
    parent.begin(); child.begin();
    run(SCREEN, {
      useEffect: parent.useEffect, whenWithdrawn: consent.whenWithdrawn, forgetHere, map, readyNow: { current: true },
      setJourney: () => undefined, setSelected: () => undefined, forgetLiveMemory: () => null,
      rideShareWithdrawn: () => undefined, forgetLockFix: () => undefined,
    });
    const onFollowing = run(`return (${ON_FOLLOWING});`, { setFollowing });
    geo = run(`${WEB_MAP}\nreturn geo;`, { useRef: child.useRef, useEffect: child.useEffect, createGeoAnswer, webView, onFollowing });
    // React 차례: 정리를 모두 한 뒤 자식 → 부모로 건다
    child.stop(); parent.stop();
    child.start(); parent.start();
  };
  return {
    sent, render,
    follow: (id) => geo.current.handle({ type: 'geoAsk', id, watch: true, high: true, pressed: true, page: 'p1' }),
    close() { child.close(); parent.close(); },
  };
}
const settled = () => new Promise((resolve) => { setTimeout(resolve, 5); });

async function agree() {
  if (consent.hasConsent()) return;
  const asked = consent.ensureLocationConsent();
  consent.answerConsent(true);
  await asked;
}

for (const [name, renders] of [['처음 그린 채', 1], ['화면을 여러 번 다시 그린 뒤', 3]]) {
  test(`${name} 철회하면 위치 오류(2)가 forgetHere 보다 먼저 지도에 간다`, async () => {
    await agree();
    const app = open();
    try {
      for (let count = 0; count < renders; count++) app.render();
      app.follow(7);
      await settled();
      assert.deepEqual(app.sent, [], '철회 전에는 보내지 않는다');
      consent.withdrawConsent();
      await settled();   // 늦게 보내는 것도 차례에 넣는다
      assert.match(app.sent[0] ?? '', /__syungGeo\.fail\(7,2\)/, '맨 먼저 위치 오류');
      assert.equal(app.sent[1], 'forgetHere', '그다음 forgetHere');
      assert.equal(app.sent.filter((item) => item === 'forgetHere').length, 1);
    } finally { app.close(); }
  });
}
