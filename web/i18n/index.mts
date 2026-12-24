// 화면 글 다국어(2026-12-09 · 계획서 plans/feature/20261209-슝-다국어-영어-일본어-중국어.md)
// - 언어는 ko · en · ja · zh-Hans(간체) · zh-Hant(번체) 다섯. 고르는 법(계약): 주소 쿼리 lang=<코드>(앱 웹뷰가 넘긴다) → 설정에서 고른 언어(이 기기 localStorage subway-lang · auto 면 없음과 같다 — 2026-12-09 사용자 「설정에 언어 변경」) → 브라우저 선호 언어(navigator.languages)를 차례로 보고 첫 번째로 맞는 것 → 없으면 en
//   중국어는 글자 표시(Hans · Hant)가 있으면 그것, 없으면 zh-TW · zh-HK · zh-MO 는 번체 · 그 밖의 zh* 는 간체(사용자 결정 12-09 「둘 다」 · 계약 「언어 코드」)
// - 한국어 원문이 열쇠다: tr('어디로 갈까요?') — 한국어는 사전 없이 원문 그대로(한국어 화면은 전과 같다 · 한국어 사용자는 사전을 받지 않는다)
// - 바뀌는 칸은 {이름}: tr('{n}분 뒤', {n: 3}). 이름이 _ 로 시작하는 칸은 한국어 조사(「로/으로」 {_ro} 등) — 다른 언어 사전은 빼도 된다. 사전(en · ja · zh-Hans · zh-Hant .mts)의 값도 같은 {이름} 을 쓴다(tests/i18n.test.mjs 가 맞춰 본다)
// - 사전은 i18n/<언어>.js(일반 스크립트 — globalThis.__syungI18n = { lang, words }). index.html · share.html 의 첫 스크립트가 같은 규칙으로 언어를 골라
//   document.write 로 그 파일을 끼워 넣는다 — 모듈보다 먼저 돌아 이 모듈은 기다리지 않고 바로 읽는다(top-level await 없음).
//   앱(Expo · Metro)도 web/lib · web/ui 모듈을 import 한다 — top-level await 가 있으면 앱 묶기가 깨진다(2026-12-09)
// - Node 시험 · 앱(사전 전역 없음)은 늘 ko — 다른 언어 시험 · 앱은 setLang() 으로 바꾼다
export type Lang = 'ko' | 'en' | 'ja' | 'zh-Hans' | 'zh-Hant'
export type Words = Readonly<Record<string, string>>

export const LANGS: readonly Lang[] = ['ko', 'en', 'ja', 'zh-Hans', 'zh-Hant']
// 지원하지 않는 언어 폰은 영어(결정 D3)
export const FALLBACK_LANG: Lang = 'en'

// 'ja-JP' · 'zh_TW' · 'EN' → 언어 코드(모르면 null)
function langOf(tag: string | null | undefined): Lang | null {
  const parts = (tag ?? '').trim().toLowerCase().split(/[-_]/)
  const base = parts[0] ?? ''
  // 글자 표시(hans · hant)가 먼저 — zh-Hans-HK 는 간체 · zh-Hant-CN 은 번체. 없을 때만 지역 TW · HK · MO → 번체
  if (base === 'zh') {
    if (parts.includes('hans')) return 'zh-Hans'
    return parts.some(part => /^(hant|tw|hk|mo)$/.test(part)) ? 'zh-Hant' : 'zh-Hans'
  }
  return (['ko', 'en', 'ja'] as const).find(code => code === base) ?? null
}

// 설정의 언어 고르기 값: auto(기기 · 브라우저 언어 — 기본) 또는 언어 코드. 저장 이름은 user/prefs.mts PREF_KEYS.lang(index.html · share.html 첫 스크립트도 같은 이름을 읽는다)
export const LANG_CHOICES = ['auto', ...LANGS] as const
export type LangChoice = (typeof LANG_CHOICES)[number]

// 언어 고르기(순수 — 시험이 부른다): 쿼리가 맞는 코드면 그것, 아니면 설정에서 고른 언어(auto · 모르는 값은 없음과 같다), 아니면 선호 언어 차례대로, 그래도 없으면 영어
export function pickLang(query: string | null | undefined, preferred: readonly string[], chosen?: string | null): Lang {
  const fromQuery = langOf(query) ?? langOf(chosen)
  if (fromQuery) return fromQuery
  for (const tag of preferred) {
    const hit = langOf(tag)
    if (hit) return hit
  }
  return FALLBACK_LANG
}

// 첫 스크립트가 끼워 넣은 사전(없거나 모양이 틀리면 한국어 원문 그대로 — 화면이 안 뜨는 것보다 낫다)
function given(): { lang: Lang; words: Words } | null {
  const raw: unknown = (globalThis as { __syungI18n?: unknown }).__syungI18n
  if (!raw || typeof raw !== 'object') return null
  const { lang: code, words: dict } = raw as { lang?: unknown; words?: unknown }
  const known = LANGS.find(item => item === code)
  if (!known || !dict || typeof dict !== 'object') return null
  return { lang: known, words: dict as Words }
}

const loaded = given()
let current: Lang = loaded?.lang ?? 'ko'
let words: Words = current === 'ko' ? {} : (loaded?.words ?? {})
// 첫 스크립트가 고른 언어의 사전을 못 받았으면 ko 로 되돌린다(시험의 가짜 document 는 documentElement 가 없을 수 있다)
if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = current

export function lang(): Lang {
  return current
}

// 약관 · 방침 주소에 지금 화면 언어를 붙인다(계약 「약관 언어」 2026-12-09 — 약관 페이지가 쿼리 lang 을 먼저 본다)
export function legalHref(path: string): string {
  return `${path}?lang=${current}`
}

// 시험용: 언어와 사전을 바꾼다
// 언어 바꾸기 — 앱(웹 모듈을 import 해 쓰는 쪽 · 사전 전역 없이 시작해 ko) · 시험이 쓴다. 웹 화면은 첫 스크립트가 정하니 부르지 않는다.
//  dict 를 안 주면 먼저 불러 둔 사전 파일(i18n/<언어>.js — globalThis.__syungI18n)을 읽는다(언어가 같을 때만 · 없으면 빈 사전 = 한국어 원문)
//  모듈 맨 위에서 tr() 로 만든 상수(SHARE_* · RIDE_END_LABEL · 날씨 이름 …)는 그 모듈을 처음 읽을 때 정해진다 — 앱은 웹 모듈을 읽기 전에 부른다
export function setLang(next: Lang, dict?: Words): void {
  const found = given()
  current = next
  words = next === 'ko' ? {} : (dict ?? (found?.lang === next ? found.words : {}))
  if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = next
}

// 서버 요청에 지금 화면 언어를 붙인다(계약 「앱 · 웹 → 서버」 Accept-Language: <코드>) — 설정에서 고른 언어가 브라우저 언어와 달라도 서버 오류 글 · 걷기 안내가 화면과 같은 언어로 온다.
//  이미 Accept-Language 가 있으면 그대로. 헤더 모양(글 묶음 · Headers)은 받은 꼴 그대로 돌려준다(시험 · 부르는 쪽이 글 묶음을 읽는다)
export function withLang(init: RequestInit = {}): RequestInit {
  const { headers } = init
  if (headers instanceof Headers) {
    const copy = new Headers(headers)
    if (!copy.has('Accept-Language')) copy.set('Accept-Language', current)
    return { ...init, headers: copy }
  }
  if (Array.isArray(headers)) return { ...init, headers: headers.some(([name]) => name.toLowerCase() === 'accept-language') ? headers : [...headers, ['Accept-Language', current]] }
  const record = headers ?? {}
  const has = Object.keys(record).some(name => name.toLowerCase() === 'accept-language')
  return { ...init, headers: has ? record : { ...record, 'Accept-Language': current } }
}

// 한국어 원문 → 지금 언어 글. 사전에 없으면 원문 그대로
export function tr(ko: string, vars?: Readonly<Record<string, string | number>>): string {
  const text = words[ko] ?? ko
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : whole))
}

// 바뀌는 칸 일부를 따로 꾸밀 때(굵게 · 노선 표시 — 타고 가기 말풍선 RideSaid): 번역 글을 그 칸 자리에서 잘라 조각 목록으로.
//  vars 는 글로 채우고, pieces 에 든 칸은 그 값(아무 모양)을 그 자리에 넣는다 — 언어마다 어순이 달라도 꾸밈이 제자리에 간다
export function trPieces<T>(ko: string, vars: Readonly<Record<string, string | number>>, pieces: Readonly<Record<string, T>>): (string | T)[] {
  // 번역 원문을 먼저 칸 자리로 자른 뒤 채운다 — 채운 값(닉네임 · 장소 이름) 안의 {…} 를 다시 칸으로 읽지 않게
  const text = words[ko] ?? ko
  const out: (string | T)[] = []
  let glue = '', last = 0
  for (const match of text.matchAll(/\{(\w+)\}/g)) {
    const name = match[1] ?? ''
    glue += text.slice(last, match.index)
    last = match.index + match[0].length
    if (Object.hasOwn(pieces, name)) {
      if (glue) out.push(glue)
      out.push(pieces[name] as T)
      glue = ''
    } else glue += Object.hasOwn(vars, name) ? String(vars[name]) : match[0]
  }
  glue += text.slice(last)
  if (glue) out.push(glue)
  return out
}

// ---- 공공 자료 이름 · 글(계약 「역 · 노선 외국어 이름」 · 「공공 자료 글(D7)」 — 자료는 pipeline/build_station_names.py · build_live_words.py) ----
// 서버 응답 · 역 자료는 한국어 그대로다. 비교 · 파싱은 한국어로 하고 화면에 보일 때만 아래로 바꾼다 — 표에 없으면 한국어 그대로
// 웹: index.html · share.html 첫 스크립트가 한국어가 아니면 i18n/names/<언어>.json · i18n/live/<언어>.json 을 받기 시작해 globalThis.__syungPublic(약속)에 둔다
//  → 본체가 publicWordsReady() 로 기다렸다가 이름표를 다시 그린다(그 전에 연 시트는 한국어 · top-level await 없음 — 앱 Metro).
// 앱: require 한 두 JSON 으로 setPublicWords(names, live) 를 부른다
export interface StationNames { stations?: Readonly<Record<string, string>>; lines?: Readonly<Record<string, string>> }
export interface LivePattern { ko?: string; re: string; slots: readonly string[]; text: string }
export interface LiveWords { words?: Readonly<Record<string, string>>; patterns?: readonly LivePattern[]; stationSlots?: readonly string[]; stationAliases?: Readonly<Record<string, string>> }
let names: StationNames = {}
let live: LiveWords = {}
let looseNames: Map<string, string> | null = null   // 느슨한 열쇠 → 이름(처음 못 찾은 이름이 올 때 한 번 만든다)
let livePatterns: { re: RegExp; slots: readonly string[]; text: string }[] = []

export function setPublicWords(nextNames: StationNames | null | undefined, nextLive: LiveWords | null | undefined): void {
  names = nextNames && typeof nextNames === 'object' ? nextNames : {}
  live = nextLive && typeof nextLive === 'object' ? nextLive : {}
  livePatterns = []
  looseNames = null
  for (const pattern of Array.isArray(live.patterns) ? live.patterns : []) {
    try { livePatterns.push({ re: new RegExp(pattern.re, 'u'), slots: pattern.slots, text: pattern.text }) } catch { /* 못 읽는 꼴은 건너뛴다(그 글은 한국어) */ }
  }
}

// 첫 스크립트가 시작한 받기를 기다린다(한국어 · 앱 · 시험은 바로 끝) — 받으면 setPublicWords, 못 받으면 한국어 그대로
export function publicWordsReady(): Promise<void> {
  const pending: unknown = (globalThis as { __syungPublic?: unknown }).__syungPublic
  if (current === 'ko' || !pending || typeof (pending as Promise<unknown>).then !== 'function') return Promise.resolve()
  return (pending as Promise<[StationNames | null, LiveWords | null]>).then(([nextNames, nextLive]) => setPublicWords(nextNames, nextLive), () => {})
}

// 실시간 자료와 이름표가 다르게 적는 이름: 끝 (…) · 빈칸 · 점을 뗀 열쇠(구일 = 구일(동양미래대학) · 4.19 민주묘지 = 4·19민주묘지)
const looseKey = (ko: string): string => ko.replace(/\s*\([^)]*\)$/, '').replace(/[\s.·]/g, '')
function looseName(ko: string): string | undefined {
  if (!looseNames) {
    looseNames = new Map()
    for (const [key, name] of Object.entries(names.stations ?? {})) if (!looseNames.has(looseKey(key))) looseNames.set(looseKey(key), name)
  }
  return looseNames.get(looseKey(ko))
}

// 역 이름: 그대로 → 바뀐 이름(stationAliases) → 끝 (…) 떼기(군자(능동) → 군자) → 끝 「역」 떼기(서울역 → 서울) → 느슨한 열쇠
//  → 2호선 · 6호선 자료의 꼬리(성수종착 → 성수 · 성수지선 · 응암순환 → 이름 (지선 · 순환)) — 못 찾으면 한국어 그대로
export function stationName(ko: string): string {
  if (current === 'ko' || !ko) return ko
  const known = knownStation(ko)
  if (known) return known
  const [, place = '', tail = ''] = /^(.+?)(종착|지선|순환)$/.exec(ko.trim()) ?? []
  const base = place && knownStation(place)
  if (!base) return ko
  return tail === '종착' ? base : `${base} (${tail === '지선' ? tr('지선') : tr('순환')})`
}
function knownStation(ko: string): string | undefined {
  const table = names.stations ?? {}
  const plain = ko.trim()
  const alias = live.stationAliases?.[plain]
  const noParen = plain.replace(/\s*\([^)]*\)$/, '')
  const noStation = noParen.endsWith('역') && noParen.length > 1 ? noParen.slice(0, -1) : noParen
  for (const key of [plain, alias, noParen, noStation]) {
    const hit = key ? table[key] : undefined
    if (hit) return hit
  }
  return looseName(plain)
}

// 노선 이름(2호선 · 경의중앙선 …) — 없으면 한국어 그대로
export function lineName(ko: string): string {
  if (current === 'ko' || !ko) return ko
  return names.lines?.[ko] ?? ko
}

// 공공 자료 글(도착 안내 · 방향 · 행사 분류): words → patterns(차례대로 처음 맞은 것 · 역 칸은 stationName) → 한국어 그대로
// 방면 칸(「강남방면」 · 「신도림방면 (급행)」 — 한국어 원문) → 한국어가 아니면 역 이름만 바꿔 「{place} 방면」 꼴로(급행은 옆 꼬리표가 따로 보인다) · 한국어 · 꼴이 다르면 그대로
export function towardText(via: string): string {
  const place = /^(.+?)방면(?:\s*\(급행\))?$/.exec(via)?.[1];
  return current === 'ko' || !place ? via : tr('{place} 방면', { place: stationName(place) });
}
export function liveText(ko: string): string {
  if (current === 'ko' || !ko) return ko
  const plain = ko.trim()
  const word = live.words?.[plain]
  if (word) return word
  const stationSlots = live.stationSlots ?? []
  for (const pattern of livePatterns) {
    const found = pattern.re.exec(plain)
    if (!found) continue
    return pattern.text.replace(/\{(\w+)\}/g, (whole, name: string) => {
      const index = pattern.slots.indexOf(name)
      const value = index < 0 ? undefined : found[index + 1]
      if (value === undefined) return whole
      return stationSlots.includes(name) ? stationName(value) : value
    })
  }
  return ko
}

// 시각 · 날짜 글 고르기(toLocaleTimeString 등)에 넘길 로케일
export function locale(): string {
  const LOCALES: Record<Lang, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }
  return LOCALES[current]
}

// 정적 HTML(index.html · share.html)의 글 · aria-label · title · placeholder 를 사전대로 바꾼다 — 한국어면 아무것도 안 한다
const ATTRS = ['aria-label', 'title', 'placeholder', 'alt']
export function localizeDom(root: ParentNode): void {
  if (current === 'ko') return
  // script(역 자료 JSON) · style 속 글은 건너뛴다
  const skipCode = (node: Node) => (/^(SCRIPT|STYLE)$/.test(node.parentNode?.nodeName ?? '') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: skipCode })
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const raw = node.nodeValue ?? ''
    const key = raw.trim()
    const hit = key && words[key]
    if (hit) node.nodeValue = raw.replace(key, hit)
  }
  for (const element of root.querySelectorAll<HTMLElement>(ATTRS.map(name => `[${name}]`).join(','))) {
    for (const name of ATTRS) {
      const value = element.getAttribute(name)
      const hit = value && words[value]
      if (hit) element.setAttribute(name, hit)
    }
  }
}
