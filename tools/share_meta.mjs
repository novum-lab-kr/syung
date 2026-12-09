// @ts-check
// 공유 링크 미리보기 언어(계획서 plans/feature/20261209-슝-다국어-영어-일본어-중국어.md D8 — 보낸 사람 폰 언어 · 2026-12-09 사용자).
// 빌드(vite.config.mts)가 web/share.html 에서 언어마다 share-<코드>.html 을 만든다 — 카톡 · 문자 미리보기(제목 · 설명)만 그 언어고 나머지는 그대로.
// 링크 /share/<번호>?hl=<코드> → Caddy(server/Caddyfile.example @share_page map) · deploy/dev_server.py 가 그 파일을 보낸다. hl 이 없거나 모르는 값이면 share.html(한국어 · 옛 링크)
// 받는 화면 글은 지금처럼 받는 사람 언어(share.html 첫 다국어 스크립트 · ?lang 이 아니라 hl 인 까닭 — ?lang 은 받는 사람 화면 언어를 정한다)
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

// 미리보기 언어(한국어는 share.html 그대로) — 계약 「언어 코드」의 다섯 중 ko 빼고
export const SHARE_META_LANGS = /** @type {const} */ (['en', 'ja', 'zh-Hans', 'zh-Hant'])
// 결과 파일 이름(웹 맨 위 — Caddy · dev_server 가 이 이름으로 보낸다)
export const shareMetaFile = (/** @type {string} */ code) => `share-${code}.html`

// 바꾸는 머리 글: <title> 과 이 meta 들의 content(값은 사전 i18n/<코드>.js — 열쇠는 한국어 원문)
const META = /<meta (name="description"|property="og:title"|property="og:description"|property="og:site_name") content="([^"]*)">/g

// 사전 파일(일반 스크립트 — globalThis.__syungI18n 을 채운다)을 읽어 낱말 표로
export function readWords(/** @type {string} */ webDir, /** @type {string} */ code) {
  /** @type {{ __syungI18n?: { lang?: string; words?: Record<string, string> } }} */
  const box = {}
  vm.runInNewContext(fs.readFileSync(path.join(webDir, 'i18n', `${code}.js`), 'utf8'), { globalThis: box })
  const words = box.__syungI18n?.words
  if (box.__syungI18n?.lang !== code || !words) throw new Error(`i18n/${code}.js 사전을 못 읽음`)
  return words
}

// share.html 이 미리보기로 쓰는 한국어 글(시험 · 빌드가 같은 목록을 본다)
export function shareMetaKeys(/** @type {string} */ html) {
  const keys = [...html.matchAll(META)].map(match => unescape(match[2] ?? ''))
  const title = /<title>([^<]*)<\/title>/.exec(html)?.[1]
  return title ? [unescape(title), ...keys] : keys
}

const escape = (/** @type {string} */ text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function unescape(/** @type {string} */ text) {
  return text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

// share.html → 그 언어 미리보기 판: <html lang> · <title> · 미리보기 meta 만 바꾼다. 사전에 없는 글이 있으면 멈춘다(한국어 미리보기를 몰래 내보내지 않게)
export function shareMetaHtml(/** @type {string} */ html, /** @type {string} */ code, /** @type {Readonly<Record<string, string>>} */ words) {
  const word = (/** @type {string} */ raw) => {
    const hit = words[unescape(raw)]
    if (!hit) throw new Error(`i18n/${code}.js 에 미리보기 글이 없음: ${unescape(raw)}`)
    return escape(hit)
  }
  if (!/<html lang="ko"/.test(html) || !/<title>[^<]*<\/title>/.test(html)) throw new Error('share.html 머리 모양이 바뀜(<html lang="ko"> · <title>)')
  return html
    .replace('<html lang="ko"', `<html lang="${code}"`)
    .replace(/<title>([^<]*)<\/title>/, (_match, text) => `<title>${word(text)}</title>`)
    .replace(META, (_match, name, text) => `<meta ${name} content="${word(text)}">`)
}

// 빌드 끝에 부른다: dist 에 share-<코드>.html 넷을 쓴다
export function writeShareMetaPages(/** @type {string} */ webDir, /** @type {string} */ outDir) {
  const html = fs.readFileSync(path.join(webDir, 'share.html'), 'utf8')
  for (const code of SHARE_META_LANGS) fs.writeFileSync(path.join(outDir, shareMetaFile(code)), shareMetaHtml(html, code, readWords(webDir, code)))
}
