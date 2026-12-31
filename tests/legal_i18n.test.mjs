// 약관 3개(이용약관 · 개인정보처리방침 · 위치기반서비스 이용약관)의 언어 — 계약 「약관 언어」(2026-12-09)
// 한 파일에 언어별 <main lang> 을 두고 머리 스크립트가 하나를 고른다(Caddy @shared 가 정확한 경로만 내주므로 파일을 늘리지 않는다)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pickLang } from '../web/i18n/index.mts';

const WEB = new URL('../web/', import.meta.url).pathname;
const DOCS = ['terms.html', 'privacy.html', 'location-terms.html'];
const DRAFTS = ['privacy.html', 'location-terms.html'];   // 아직 초안인 문서 — 이용약관은 2026-12-31 확정이라 초안 표시가 없다
const LANGS = ['ko', 'en', 'ja', 'zh-Hans', 'zh-Hant'];

// 머리 스크립트를 가짜 브라우저에서 돌린다 — 고른 언어 · 바뀐 제목 · 약관끼리 잇는 링크를 돌려준다
function runLegalScript(file, search, languages, stored) {
  const html = fs.readFileSync(path.join(WEB, file), 'utf8');
  const code = html.match(/<script>\s*(\/\* 약관 언어[\s\S]*?)<\/script>/)?.[1];
  assert.ok(code, `${file} 에 약관 언어 스크립트가 없다`);
  const attrs = {};
  const documentElement = { lang: 'ko', setAttribute: (key, value) => { attrs[key] = value; } };
  const titles = Object.fromEntries([...html.matchAll(/<main lang="([\w-]+)" data-title="([^"]+)">/g)].map(found => [found[1], found[2]]));
  const links = [...html.matchAll(/<a href="([^"]+)"/g)].map(found => {
    const link = { href: found[1], getAttribute: () => link.href, setAttribute: (_key, value) => { link.href = value; } };
    return link;
  });
  let ready = null;
  const document = {
    documentElement,
    title: '',
    addEventListener: (name, handler) => { if (name === 'DOMContentLoaded') ready = handler; },
    querySelector: selector => {
      const lang = selector.match(/main\[lang="([\w-]+)"\]/)?.[1];
      return lang && titles[lang] ? { getAttribute: () => titles[lang] } : null;
    },
    querySelectorAll: () => links.filter(link => link.href.startsWith('./')),
  };
  const context = { URLSearchParams, location: { search }, navigator: { languages, language: languages[0] }, document };
  if (stored !== undefined) context.localStorage = { getItem: key => (key === 'subway-lang' ? stored : null) };   // 없으면 localStorage 자체가 없는 경우(던짐)
  vm.runInNewContext(code, context);
  ready?.();
  return { lang: documentElement.lang, doc: attrs['data-doc'], title: document.title, titles, links: links.map(link => link.href) };
}

test('약관 언어 고르기: 쿼리 → 설정 언어(subway-lang) → 브라우저 선호 → 영어 — pickLang 과 같다', () => {
  const cases = [['', ['ko-KR']], ['?lang=ja', ['ko-KR']], ['?lang=fr', ['fr-FR']], ['', ['fr-FR']], ['', []], ['', ['zh-TW', 'en']], ['', ['zh-CN']], ['?lang=zh-Hant', ['en']], ['?lang=zh-Hans-TW', ['ko-KR']], ['', ['zh-Hans-HK']], ['', ['zh-Hant-CN']], ['', ['zh_MO']], ['?lang=EN', ['ko']], ['', ['en-US'], 'ja'], ['', ['en-US'], 'ko'], ['', ['ko-KR'], 'auto'], ['?lang=en', ['ko-KR'], 'zh-Hant'], ['', ['ja'], 'xx'], ['', ['fr'], 'xx']];
  for (const file of DOCS) {
    for (const [search, languages, stored] of cases) {
      const want = pickLang(new URLSearchParams(search).get('lang'), languages, stored);
      const result = runLegalScript(file, search, languages, stored);
      const label = `${file} ${search} ${languages} ${stored}`;
      assert.equal(result.lang, want, label);   // <html lang> 도 고른 언어
      assert.equal(result.doc, want, label);
      assert.equal(result.title, result.titles[want], label);
      for (const href of result.links.filter(link => link.startsWith('./'))) assert.match(href, new RegExp(`^\\./[\\w-]+\\.html\\?lang=${want}$`), label);
    }
  }
  assert.equal(runLegalScript('terms.html', '?lang=fr', ['fr-FR']).lang, 'en');   // 없는 언어는 영어
});

test('약관마다 다섯 언어 본문이 있고 조 · 확인 필요 칸 · 표 줄 · 링크가 한국어판과 같은 수다', () => {
  for (const file of DOCS) {
    const html = fs.readFileSync(path.join(WEB, file), 'utf8');
    const mains = [...html.matchAll(/<main lang="([\w-]+)" data-title="[^"]+">([\s\S]*?)<\/main>/g)];
    assert.deepEqual(mains.map(found => found[1]), LANGS, file);
    const shape = body => ({
      h2: (body.match(/<h2>/g) ?? []).length,
      todo: (body.match(/class="todo"/g) ?? []).length,
      tr: (body.match(/<tr>/g) ?? []).length,
      li: (body.match(/<li>/g) ?? []).length,
      basis: (body.match(/class="basis"/g) ?? []).length,
      hrefs: [...body.matchAll(/href="([^"]+)"/g)].map(found => found[1]),
    });
    const korean = shape(mains[0][2]);
    for (const [, lang, body] of mains.slice(1)) assert.deepEqual(shape(body), korean, `${file} ${lang}`);
  }
});

// 번역판 맨 위(초안 문서는 초안 상자 바로 아래)에 「한국어판 우선」 한 줄 — 사용자 결정 2026-12-10(r-20261210-000417-90e9) · 한국어판에는 없다
const PREVAILS = {
  en: 'This document is a translation of the Korean version. If the translation and the Korean version differ, the Korean version prevails.',
  ja: 'この文書は韓国語版を翻訳したものです。翻訳文と韓国語版の内容が異なる場合は、韓国語版が優先します。',
  'zh-Hans': '本文件是韩语版的译文。译文与韩语版内容不一致时，以韩语版为准。',
  'zh-Hant': '本文件為韓文版的譯文。譯文與韓文版內容不一致時，以韓文版為準。',
};

test('번역판마다 맨 위(초안 문서는 초안 상자 바로 아래) 그 언어의 「한국어판 우선」 문장이 있고 한국어판에는 없다', () => {
  for (const file of DOCS) {
    const html = fs.readFileSync(path.join(WEB, file), 'utf8');
    for (const [, lang, body] of html.matchAll(/<main lang="([\w-]+)" data-title="[^"]+">([\s\S]*?)<\/main>/g)) {
      const lines = body.trim().split('\n');
      if (DRAFTS.includes(file)) assert.match(lines.shift(), /^<p class="draft">/, `${file} ${lang}`);
      if (lang === 'ko') assert.ok(!body.includes('class="prevail"'), `${file} 한국어판에는 넣지 않는다`);
      else assert.equal(lines[0], `<p class="prevail">${PREVAILS[lang]}</p>`, `${file} ${lang}`);
    }
  }
});

test('이용약관은 확정판이다 — 다섯 언어 모두 초안 띠 · 제목의 초안 · 확인 필요 칸이 없다', () => {
  const html = fs.readFileSync(path.join(WEB, 'terms.html'), 'utf8');
  assert.doesNotMatch(html, /class="(?:draft|todo)"|초안|\bdraft\b|草案|확인 필요|To be confirmed|要確認|待确认|待確認/i);
});
