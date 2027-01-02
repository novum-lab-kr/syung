// 화면 글 다국어(web/i18n) — 언어 고르기 · 번역 빠짐 검사
// 열쇠는 한국어 원문: web/ 의 tr('…') 첫 글자 그대로 + index.html · share.html 의 정적 글(localizeDom 이 바꾼다)
// 사전(en · ja · zh-Hans · zh-Hant)마다 열쇠가 다 있고 · 안 쓰는 열쇠가 없고 · {이름} 칸이 원문과 같아야 한다
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pickLang, tr, trPieces, setLang, withLang, LANGS, LANG_CHOICES, setPublicWords, stationName, lineName, liveText, towardText } from '../web/i18n/index.mts';
import { DEVICE_PREFERENCES, PREF_KEYS } from '../web/user/prefs.mts';
import { shareMetaKeys } from '../tools/share_meta.mjs';

const WEB = new URL('../web/', import.meta.url).pathname;
const OTHER_LANGS = LANGS.filter(code => code !== 'ko');
// 사전은 일반 스크립트(web/i18n/<언어>.js — globalThis.__syungI18n = { lang, words }) — 따로 돌려 전역을 읽는다
function readDict(code) {
  const context = {};
  vm.runInNewContext(fs.readFileSync(path.join(WEB, 'i18n', `${code}.js`), 'utf8'), context);
  assert.equal(context.__syungI18n?.lang, code, `i18n/${code}.js 의 lang`);
  return context.__syungI18n.words;
}
const dicts = Object.fromEntries(OTHER_LANGS.map(code => [code, readDict(code)]));

test('언어 고르기: 쿼리 → 선호 언어 차례 → 영어', () => {
  assert.equal(pickLang(null, ['ko-KR', 'en-US']), 'ko');
  assert.equal(pickLang('ja', ['ko-KR']), 'ja');
  assert.equal(pickLang('fr', ['de-DE', 'ja-JP', 'ko']), 'ja');   // 모르는 쿼리는 건너뛴다
  assert.equal(pickLang(null, ['fr-FR', 'de']), 'en');   // 결정 D3
  assert.equal(pickLang(null, []), 'en');
  assert.equal(pickLang(null, ['zh-CN']), 'zh-Hans');
  assert.equal(pickLang(null, ['zh']), 'zh-Hans');
  assert.equal(pickLang(null, ['zh-SG']), 'zh-Hans');
  assert.equal(pickLang(null, ['zh-TW']), 'zh-Hant');
  assert.equal(pickLang(null, ['zh-HK']), 'zh-Hant');
  assert.equal(pickLang(null, ['zh-Hans-HK']), 'zh-Hans');   // 글자 표시가 지역보다 먼저(계약 「언어 코드」)
  assert.equal(pickLang(null, ['zh-Hant-CN']), 'zh-Hant');
  assert.equal(pickLang(null, ['zh_MO']), 'zh-Hant');
  assert.equal(pickLang(null, ['zh-Hant-CN']), 'zh-Hant');
  assert.equal(pickLang('zh-Hans', ['zh-TW']), 'zh-Hans');
  assert.equal(pickLang('EN', ['ko']), 'en');
  // 설정에서 고른 언어(2026-12-09): 쿼리 다음 · 브라우저 언어보다 먼저 · auto · 모르는 값은 없음과 같다
  assert.equal(pickLang(null, ['en-US'], 'ja'), 'ja');
  assert.equal(pickLang(null, ['en-US'], 'ko'), 'ko');
  assert.equal(pickLang('zh-Hant', ['en-US'], 'ja'), 'zh-Hant');
  assert.equal(pickLang(null, ['ko-KR'], 'auto'), 'ko');
  assert.equal(pickLang(null, ['fr'], 'xx'), 'en');
  assert.equal(pickLang(null, ['ko-KR'], null), 'ko');
});

test('설정 언어 값: 저장 이름 · 고를 수 있는 값이 i18n 과 같다(첫 스크립트가 subway-lang 을 직접 읽는다)', () => {
  assert.equal(PREF_KEYS.lang, 'subway-lang');
  assert.deepEqual([...DEVICE_PREFERENCES.lang], [...LANG_CHOICES]);
  for (const file of ['index.html', 'share.html']) assert.ok(fs.readFileSync(path.join(WEB, file), 'utf8').includes('localStorage.getItem("subway-lang")'), file);
});

// index.html · share.html 첫 다국어 스크립트를 가짜 브라우저에서 돌린다 — pickLang 과 같은 언어를 골라 그 사전을 끼워 넣어야 한다
function runPageScript(file, search, languages, stored) {
  const html = fs.readFileSync(path.join(WEB, file), 'utf8');
  const code = html.match(/<script>(\/\* 다국어[\s\S]*?)<\/script>/)?.[1];
  assert.ok(code, `${file} 에 다국어 스크립트가 없다`);
  const written = [];
  const documentElement = { lang: 'ko' };
  const context = {
    URLSearchParams,
    location: { search, hash: '#app' },
    navigator: { languages, language: languages[0] },
    document: { documentElement, write: text => written.push(text) },
  };
  if (stored !== undefined) context.localStorage = { getItem: key => (key === 'subway-lang' ? stored : null) };   // 없으면 localStorage 자체가 없는 경우(던짐)
  vm.runInNewContext(code, context);
  return { lang: documentElement.lang, written };
}

test('페이지 첫 스크립트도 같은 언어를 고르고 한국어가 아닐 때만 사전 스크립트를 끼워 넣는다', () => {
  const cases = [['', ['ko-KR']], ['?lang=ja', ['ko-KR']], ['', ['fr-FR']], ['', ['zh-TW', 'en']], ['', ['zh-CN']], ['?lang=zh-Hant', ['en']], ['?x=1&lang=xx', ['ja']], ['?lang=en&fakegps=1', ['ko-KR']], ['?fakegps=1&lang=zh-Hans', ['ko-KR']], ['', ['zh-Hans-HK']], ['', ['zh-Hant-CN']], ['?lang=zh-Hans-TW', ['ko-KR']], ['', ['en-US'], 'ja'], ['', ['en-US'], 'ko'], ['', ['ko-KR'], 'auto'], ['?lang=en', ['ko-KR'], 'zh-Hant'], ['', ['ja'], 'xx']];   // 셋째 칸: 설정에서 고른 언어(localStorage subway-lang)   // 뒤 둘: 앱 지도 주소 index.html?lang=<코드>&fakegps=1#app(해시는 search 밖)
  for (const file of ['index.html', 'share.html']) {
    for (const [search, languages, stored] of cases) {
      const want = pickLang(new URLSearchParams(search).get('lang'), languages, stored);
      const { lang, written } = runPageScript(file, search, languages, stored);
      assert.equal(lang, want, `${file} ${search} ${languages}`);
      if (want === 'ko') assert.equal(written.length, 0);
      else {
        assert.equal(written.length, 1);
        assert.equal(written[0].match(/^<script src="\.?\/(i18n\/[\w-]+\.js)"><\/script>$/)?.[1], `i18n/${want}.js`);
        assert.ok(fs.existsSync(path.join(WEB, 'i18n', `${want}.js`)));
      }
    }
  }
});

test('setLang: 사전을 안 주면 먼저 읽은 사전 전역(같은 언어일 때만)을 쓴다 — 앱이 웹 모듈 언어를 정하는 길', () => {
  globalThis.__syungI18n = { lang: 'ja', words: { '안내 종료': '案内終了' } };
  try {
    setLang('ja');
    assert.equal(tr('안내 종료'), '案内終了');
    setLang('en');
    assert.equal(tr('안내 종료'), '안내 종료');
    setLang('en', { '안내 종료': 'End guide' });
    assert.equal(tr('안내 종료'), 'End guide');
  } finally {
    delete globalThis.__syungI18n;
    setLang('ko');
  }
});

test('trPieces: 채운 값 안의 {칸} 글은 다시 칸으로 읽지 않는다(닉네임 · 장소 이름)', () => {
  assert.deepEqual(trPieces('{who} 님이 {place}에', { who: 'a{place}b' }, { place: 'P' }), ['a{place}b 님이 ', 'P', '에']);
  assert.deepEqual(trPieces('{n}분', { n: 3 }, {}), ['3분']);
});

test('tr: 한국어는 원문 · 다른 언어는 사전 · {이름} 채우기 · 없는 열쇠는 원문', () => {
  assert.equal(tr('{n}분 뒤', { n: 3 }), '3분 뒤');
  setLang('en', { '{n}분 뒤': 'in {n} min' });
  try {
    assert.equal(tr('{n}분 뒤', { n: 3 }), 'in 3 min');
    assert.equal(tr('사전에 없는 글'), '사전에 없는 글');
  } finally {
    setLang('ko');
  }
});

// web/ 의 코드 파일(시험 · 스토리 · vendor 빼고)
function sourceFiles(dir = WEB) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'vendor' && entry.name !== 'i18n') out.push(...sourceFiles(full));
    } else if (/\.(mts|tsx|mjs)$/.test(entry.name) && !/\.stories\.tsx$/.test(entry.name)) out.push(full);
  }
  return out;
}

// tr('…') · tr("…") · tr(`…`)(바뀌는 칸 없는 것) 의 첫 글자들
function codeKeys() {
  const keys = new Map();
  const call = /\btr(?:Pieces(?:<[^>()]*>)?)?\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\$]|\\.)*)`)/g;
  for (const file of sourceFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    for (const match of src.matchAll(call)) {
      const raw = match[1] ?? match[2] ?? match[3];
      const key = raw.replace(/\\(.)/g, (whole, ch) => ({ n: '\n', t: '\t' })[ch] ?? ch);
      if (!keys.has(key)) keys.set(key, path.relative(WEB, file));
    }
  }
  return keys;
}

// 정적 HTML 의 한국어 글 · aria-label · title · placeholder · alt(주석 · script · style · head 빼고 — 제목 · 미리보기 글은 브랜드 · 공유 미리보기라 그대로)
function htmlKeys(file) {
  const html = fs.readFileSync(path.join(WEB, file), 'utf8');
  const body = html.slice(html.indexOf('<body'))
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
  const keys = new Set();
  for (const match of body.matchAll(/>([^<>]*[가-힣][^<>]*)</g)) keys.add(match[1].trim());
  for (const match of body.matchAll(/\s(?:aria-label|title|placeholder|alt)="([^"]*[가-힣][^"]*)"/g)) keys.add(match[1]);
  return keys;
}

// {_이름} 은 한국어 조사 칸이라 사전 값에 없어도 된다(있으면 안 된다 — 다른 언어엔 조사가 없다)
const slots = (text, ko = true) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).filter(name => ko || !name.startsWith('_')).sort().join(',');

test('번역 빠짐 검사: 사전마다 쓰는 열쇠가 다 있고 · 안 쓰는 열쇠가 없고 · {이름} 칸이 같다', () => {
  const used = codeKeys();
  for (const file of ['index.html', 'share.html']) for (const key of htmlKeys(file)) if (!used.has(key)) used.set(key, file);
  // share.html 머리의 제목 · 미리보기 글 — 빌드가 언어마다 미리보기 판을 만든다(tools/share_meta.mjs · D8)
  for (const key of shareMetaKeys(fs.readFileSync(path.join(WEB, 'share.html'), 'utf8'))) if (!used.has(key)) used.set(key, 'share.html <head>');
  assert.ok(used.size > 0);
  for (const [code, dict] of Object.entries(dicts)) {
    const missing = [...used].filter(([key]) => !(key in dict)).map(([key, file]) => `${file}: ${key}`);
    assert.deepEqual(missing, [], `${code} 사전에 없는 열쇠 ${missing.length}개`);
    const unused = Object.keys(dict).filter(key => !used.has(key));
    assert.deepEqual(unused, [], `${code} 사전에 안 쓰는 열쇠`);
    const badSlots = Object.entries(dict).filter(([key, value]) => !value || slots(key, false) !== slots(value)).map(([key]) => key);
    assert.deepEqual(badSlots, [], `${code} 사전에 빈 값이거나 {이름} 이 다른 줄`);
  }
});

// 화면 조각(.tsx)에서 tr() 밖에 남은 한국어 JSX 글 — 주석 · 글자열 · 정규식(서버 · 자료 비교)을 지우고 남은 한글이 화면 글이다(샘플 자료 sample_* 빼고)
test('번역 빠짐 검사: .tsx 화면 글에 tr() 밖 한국어가 없다', () => {
  const blank = text => text.replace(/[^\n]/g, ' ');
  const found = [];
  for (const file of sourceFiles().filter(name => name.endsWith('.tsx') && !/[\\/]sample_/.test(name))) {
    const bare = fs.readFileSync(file, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, blank)
      .replace(/(^|[^:])\/\/.*$/gm, '$1')
      .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, blank)
      .replace(/([(=,:!&|?{;]\s*)\/(?![*/])(?:\\.|\[[^\]\n]*\]|[^/\\\n])+\/[a-z]*/g, (whole, lead) => lead + blank(whole.slice(lead.length)));
    bare.split('\n').forEach((line, index) => { if (/[가-힣]/.test(line)) found.push(`${path.relative(WEB, file)}:${index + 1} ${line.trim().slice(0, 80)}`); });
  }
  assert.deepEqual(found, []);
});

test('withLang: 서버 요청에 지금 화면 언어 Accept-Language — 있던 헤더 · 꼴은 그대로', () => {
  try {
    setLang('ja', {});
    assert.deepEqual(withLang(), { headers: { 'Accept-Language': 'ja' } });
    assert.deepEqual(withLang({ cache: 'no-store', headers: { 'X-Syung': '1' } }), { cache: 'no-store', headers: { 'X-Syung': '1', 'Accept-Language': 'ja' } });
    assert.deepEqual(withLang({ headers: { 'accept-language': 'en' } }).headers, { 'accept-language': 'en' });
    assert.equal(new Headers(withLang({ headers: new Headers({ 'Content-Type': 'image/png' }) }).headers).get('accept-language'), 'ja');
    assert.deepEqual(withLang({ headers: [['X-A', '1']] }).headers, [['X-A', '1'], ['Accept-Language', 'ja']]);
    setLang('ko');
    assert.deepEqual(withLang().headers, { 'Accept-Language': 'ko' });   // 한국어도 붙인다 — 브라우저 언어가 달라도 고른 한국어로
  } finally { setLang('ko'); }
});

// 역 · 노선 이름 · 공공 자료 글(계약 「역 · 노선 외국어 이름」 · 「공공 자료 글(D7)」) — 실제 자료 파일로
const publicFile = (kind, code) => JSON.parse(fs.readFileSync(path.join(WEB, 'i18n', kind, `${code}.json`), 'utf8'));
test('공공 자료 이름 · 글: 언어마다 names · live 자료가 있고 꼴(정규식 u)이 읽힌다', () => {
  for (const code of LANGS.filter(item => item !== 'ko')) {
    const names = publicFile('names', code), live = publicFile('live', code);
    assert.ok(Object.keys(names.stations).length > 600 && Object.keys(names.lines).length > 20, code);
    for (const pattern of live.patterns) assert.doesNotThrow(() => new RegExp(pattern.re, 'u'), `${code} ${pattern.ko}`);
  }
});
test('stationName · lineName · liveText: 한국어는 그대로 · 표대로 바꾸고 · 없으면 한국어', () => {
  try {
    setLang('ko', {});
    setPublicWords(publicFile('names', 'en'), publicFile('live', 'en'));
    assert.equal(stationName('강남'), '강남');   // 한국어 화면은 자료가 있어도 그대로
    assert.equal(liveText('상행'), '상행');
    setLang('en', {});
    assert.equal(stationName('가산디지털단지'), 'Gasan Digital Complex');
    assert.equal(stationName('가산디지털단지역'), 'Gasan Digital Complex');   // 끝 「역」 떼기
    assert.equal(stationName('자양'), stationName('뚝섬유원지'));   // stationAliases
    assert.equal(stationName('차량기지임시승강장'), '차량기지임시승강장');   // 자료 없는 역은 한국어
    assert.equal(lineName('2호선'), 'Line 2');
    assert.equal(lineName('없는선'), '없는선');
    assert.equal(liveText('상행'), 'Up');
    assert.equal(liveText(' 곧 도착 '), 'Arriving soon');
    assert.equal(liveText('3분 20초 후 (가산디지털단지)'), 'In 3 min 20 s (Gasan Digital Complex)');
    assert.equal(liveText('[2]번째 전역 (가산디지털단지)'), '2 stops away (Gasan Digital Complex)');
    assert.equal(liveText('가산디지털단지행 - 가양방면'), 'To Gasan Digital Complex via Gayang');
    assert.equal(liveText('5분후[3번째 전]'), 'In 5 min [3 stops away]');
    assert.equal(liveText('표에 없는 글'), '표에 없는 글');
    assert.equal(liveText('차량기지임시승강장 도착'), 'At 차량기지임시승강장');   // 역 칸만 한국어
    assert.equal(towardText('신도림방면 (급행)'), tr('{place} 방면', { place: 'Sindorim' }));   // 급행 꼴도 역 이름만(한국어 안 섞임)
    setLang('ja', {});
    setPublicWords(publicFile('names', 'ja'), publicFile('live', 'ja'));
    assert.equal(lineName('2호선'), '2号線');
  } finally { setLang('ko'); setPublicWords(null, null); }
});
