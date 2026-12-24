// 외국어 화면에 남은 한국어(2026-12-24): 서버가 한국어로 주는 버스 번호 · 정류장 · 방면 · 행사 분류 · 명소 이름이 보일 때는 화면 언어 · 읽는 글로 나오고, 열쇠 · 저장 값은 원문으로 남는지.
// 화면 언어(LANG)는 켤 때 한 번 정해지니 언어마다 이 파일을 따로 띄워(SYUNG_TEST_LANG) 결과만 받는다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const HANGUL = /[가-힣]/;
const LANGS = ['en', 'ja', 'zh-Hans', 'zh-Hant'];
const childLang = process.env.SYUNG_TEST_LANG;

const BUS = {
  type: 'bus', route: '마을02', color: '#53b332', from: '돌다리.구리전통시장(중)', to: '남양주시청', departs: '10:00', arrives: '10:20', toward: '차산리', stops: 9, wait: 120, realtime: false, path: [],
  alternatives: [{ route: '강남08', color: '#53b332', departs: '10:03', arrives: '10:25', boardAt: { name: '돌다리사거리', metres: 80, ars: '21012' }, alightAt: { name: '홍유능후문앞', metres: 120 } }],
};
const TRAIN = { type: 'ride', line: '2호선', from: '강남', to: '역삼', departs: '10:30', arrives: '10:33', direction: '내선', destination: '성수', stops: 1, wait: 60, realtime: true, trainNow: '교대 전역 출발', stations: [] };
const WALK = { type: 'walk', seconds: 240, metres: 300, exit: '' };
const PLACE = { id: 'kto-1', kind: 'park', name: '남산공원', thumbnail: '', lat: 37.55, lng: 126.98 };

async function shownNames(tag) {
  const stubs = {
    'expo-localization': `export const getLocales = () => [{ languageTag: '${tag}' }];`,
    'expo-secure-store': 'export const getItem = () => null;',
  };
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier in stubs) return { url: `stub:${specifier}`, shortCircuit: true };
      if (/(^|\/)config$/.test(specifier)) return { url: 'stub:config', shortCircuit: true };
      if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
        const typed = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === 'stub:config') return { format: 'module', source: "export const SERVER_ORIGIN = 'https://test.invalid';", shortCircuit: true };
      if (url.startsWith('stub:')) return { format: 'module', source: stubs[url.slice(5)], shortCircuit: true };
      return nextLoad(url, context);
    },
  });
  globalThis.require = createRequire(new URL('../src/i18n/names.ts', import.meta.url));   // names.ts · webLang.ts 는 Metro 처럼 require 로 표를 읽는다
  await import('../src/i18n/webLang.ts');
  const { LANG } = await import('../src/i18n/t.ts');
  const { routeSteps } = await import('../src/sheets/routeView.ts');
  const { eventKindLabel } = await import('../src/sheets/eventKinds.ts');
  const { funPlaceRouteName, funPlaceView } = await import('../src/data/funPlaceRead.ts');
  const { stationName } = await import('../src/i18n/names.ts');
  const { busLabel, placeLabel } = await import('../../web/lib/place-name.mts');
  return {
    lang: LANG,
    steps: routeSteps([WALK, BUS, WALK, TRAIN], { from: '구리역롯데캐슬 아파트', to: '역삼' }, {}, { start: '09:55', end: '10:33' }),
    kinds: ['축제-기타', '전시/미술', '처음 보는 분류'].map(eventKindLabel),
    funPlace: funPlaceView(PLACE, null, [], LANG).name,
    routeName: funPlaceRouteName(PLACE, LANG),
    stations: ['4.19민주묘지', '구의(광진구청)'].map(stationName),
    web: { route: busLabel(BUS.route), stop: placeLabel(BUS.to), park: placeLabel(PLACE.name) },
  };
}

if (childLang) {
  process.stdout.write(JSON.stringify(await shownNames(childLang)));
} else {
  const run = (lang) => {
    const env = { ...process.env, SYUNG_TEST_LANG: lang };
    delete env.NODE_TEST_CONTEXT;   // 시험 실행기 밖의 보통 실행으로
    return JSON.parse(execFileSync(process.execPath, ['--no-warnings', fileURLToPath(import.meta.url)], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
  };
  // 줄에서 보이는 글만(route 는 누름 · 줄 열쇠라 원문)
  const seen = (steps) => steps.flatMap((step) => [step.name, step.text, step.chip, step.toward, step.live, ...(step.chips ?? []).flatMap((chip) => [chip.detail, chip.where])]).filter(Boolean);

  for (const lang of LANGS) {
    test(`${lang}: 길찾기 줄 · 행사 분류 · 명소 이름에 한글이 없고 웹 이름 함수와 같다`, () => {
      const got = run(lang);
      assert.equal(got.lang, lang);
      for (const text of [...seen(got.steps), ...got.kinds.slice(0, 2), got.funPlace, ...got.stations]) assert.doesNotMatch(text, HANGUL);
      const ride = got.steps.find((step) => step.kind === 'ride');
      assert.equal(ride.chip, got.web.route);
      assert.ok(got.steps.find((step) => step.kind === 'alight').name.includes(got.web.stop));
      assert.equal(got.funPlace, got.web.park);
      assert.deepEqual(ride.chips.map((chip) => chip.route), ['마을02', '강남08']);   // 열쇠는 원문
      assert.equal(got.routeName, '남산공원');   // 승차권 · 타고 가기에 저장되는 이름은 원문
    });
  }

  test('ko: 받은 글 그대로', () => {
    const got = run('ko'), ride = got.steps.filter((step) => step.kind === 'ride');
    assert.deepEqual([ride[0].chip, ride[1].chip, ride[0].chips[1].route], ['마을02', '2호선', '강남08']);
    assert.ok(ride[0].toward.includes('차산리') && ride[1].live.includes('교대 전역 출발'));
    assert.ok(got.steps.some((step) => step.kind === 'board' && step.name.includes('돌다리.구리전통시장(중)')));
    assert.deepEqual(got.kinds, ['축제-기타', '전시/미술', '처음 보는 분류']);
    assert.deepEqual([got.funPlace, got.stations], ['남산공원', ['4.19민주묘지', '구의(광진구청)']]);
  });
}
