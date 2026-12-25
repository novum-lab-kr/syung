// 외국어 안내 목록의 걷기 글: 서버는 걷기 글(label)의 틀 · 역 이름만 번역하고 버스 정류장 이름은 한국어로 보낸다(server/services/i18n.py _walk_place) — 경유지 앞뒤로 걷기가 이어지면 그 글이 화면에 나온다.
// 길찾기 목록(sheets/routeView.ts)과 승차권 목록(account/journey.tsx) 두 곳을 언어마다 자식 프로세스 하나로 돌린다(앱 언어는 모듈을 처음 읽을 때 정해진다). 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire, registerHooks, stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const childLang = process.env.SYUNG_TEST_LANG;
const HANGUL = /[가-힣]/;
const STOP = '창덕궁.돈화문국악당';
// 운영 /api/route?…&via=37.5826,126.9910 응답의 걷기 글(2026-12-25 받음): 경유지까지 · 경유지에서 다시 정류장까지
const SERVER = {
  ko: [`${STOP} 정류장에서 경유지까지`, `${STOP} 정류장까지`],
  en: [`From ${STOP} bus stop to your stopover`, `To ${STOP} bus stop`],
  ja: [`${STOP}停留所から経由地まで`, `${STOP}停留所まで`],
  'zh-Hans': [`从${STOP}公交站前往途经地`, `前往${STOP}公交站`],
  'zh-Hant': [`從${STOP}公車站前往途經地`, `前往${STOP}公車站`],
};
const bus = (from, to) => ({ type: 'bus', route: '7025', color: '#53b332', from, to, departs: '10:05', arrives: '10:15', toward: '', stops: 3, wait: 0 });
const legsOf = ([toVia, toStop]) => [
  bus('경복궁', STOP),
  { type: 'walk', seconds: 420, metres: 460, exit: '', from: STOP, label: toVia },
  { type: 'walk', seconds: 420, metres: 460, exit: '', to: STOP, label: toStop },
  bus(STOP, '충신동'),
];

async function walkTexts(lang) {
  const stubs = {
    'expo-localization': `export const getLocales = () => [{ languageTag: '${lang}' }];`,
    'expo-secure-store': 'export const getItem = () => null;',
    '../account/api': 'export const foundPlaceOf = () => null, isRecord = () => false, planOf = () => null;',
  };
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier in stubs) return { url: `stub:${specifier}`, shortCircuit: true };
      if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
        const typed = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.startsWith('stub:')) return { format: 'module', source: stubs[url.slice(5)], shortCircuit: true };
      return nextLoad(url, context);
    },
  });
  globalThis.require = createRequire(new URL('../src/i18n/names.ts', import.meta.url));   // names.ts 는 Metro 처럼 require 로 표를 읽는다
  await import('../src/i18n/webLang.ts');
  const { t } = await import('../src/i18n/t.ts');
  const { stationName } = await import('../src/i18n/names.ts');
  const place = await import('../../web/lib/place-name.mts');
  const { routeSteps } = await import('../src/sheets/routeView.ts');
  const legs = legsOf(SERVER[lang]);
  const search = routeSteps(legs, { from: '', to: '' }, {}, { start: '', end: '' }).filter(row => row.kind === 'walk').map(row => row.text);
  // journey.tsx 는 화면 조각이라 node 가 못 읽는다 — 걷기 글 함수만 잘라 돌린다
  const source = readFileSync(new URL('../src/account/journey.tsx', import.meta.url), 'utf8');
  const start = source.indexOf('function walkText('), end = source.indexOf('\nconst sideStop', start);
  assert.ok(start >= 0 && end > start, 'journey.tsx 의 walkText 를 못 찾았다');
  const walkText = vm.runInNewContext(`${stripTypeScriptTypes(source.slice(start, end))}; walkText`, { t, stationName, ...place });
  const ticket = legs.flatMap((leg, at) => (leg.type === 'walk' ? [walkText(legs[at - 1], legs[at + 1], leg)] : []));
  return { search, ticket, stop: place.placeLabel(STOP), whole: t('step.walkLabel', { label: SERVER[lang][0] }) };
}

if (childLang) {
  process.stdout.write(JSON.stringify(await walkTexts(childLang)));
} else {
  const run = lang => JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, SYUNG_TEST_LANG: lang, NODE_TEST_CONTEXT: undefined }, encoding: 'utf8' }));
  for (const lang of ['en', 'ja', 'zh-Hans', 'zh-Hant']) test(`${lang}: 경유지 걷기 글에 정류장 이름이 한글로 남지 않는다`, () => {
    const { search, ticket, stop } = run(lang);
    for (const texts of [search, ticket]) {
      assert.equal(texts.length, 2);
      assert.ok(texts[0].includes(stop), texts[0]);
      for (const text of texts) assert.doesNotMatch(text, HANGUL);
    }
  });
  test('한국어 걷기 글은 서버 글 그대로', () => {
    const { search, ticket, whole } = run('ko');
    assert.equal(search[0], whole);
    assert.equal(ticket[0], whole);
    assert.ok(whole.includes(SERVER.ko[0]));
  });
}
