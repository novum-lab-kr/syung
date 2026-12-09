// 역 · 노선 외국어 이름(D2)과 공공 자료 글(D7)을 화면에 보일 때만 바꾼다 — 계약 정본 「역 · 노선 외국어 이름」 · 「공공 자료 글(D7)」.
// 표는 서버 쪽이 만든 web/i18n/names/<코드>.json · web/i18n/live/<코드>.json(pipeline/build_station_names.py · build_live_words.py).
// 비교 · 파싱 · 서버에 보내는 값은 늘 한국어 원문이다. 표에 없으면 한국어 그대로 보인다. 한국어 화면은 표를 쓰지 않는다.
import { LANG, t, type Lang } from './t';

interface NameTable { stations: Readonly<Record<string, string>>; lines: Readonly<Record<string, string>> }
interface LivePattern { re: string; slots: string[]; text: string }
interface LiveTable { words: Readonly<Record<string, string>>; patterns: LivePattern[]; stationSlots: string[]; stationAliases: Readonly<Record<string, string>> }

// Metro 는 require 글자가 정해져 있어야 묶는다 — 넷을 다 적고 고른 언어 것만 부른다(묶음에는 넷 다 들어간다 · 합쳐 약 100 KB)
function tablesOf(lang: Lang): { names: NameTable; live: LiveTable } | null {
  switch (lang) {
    case 'en': return { names: require('../../../web/i18n/names/en.json') as NameTable, live: require('../../../web/i18n/live/en.json') as LiveTable };
    case 'ja': return { names: require('../../../web/i18n/names/ja.json') as NameTable, live: require('../../../web/i18n/live/ja.json') as LiveTable };
    case 'zh-Hans': return { names: require('../../../web/i18n/names/zh-Hans.json') as NameTable, live: require('../../../web/i18n/live/zh-Hans.json') as LiveTable };
    case 'zh-Hant': return { names: require('../../../web/i18n/names/zh-Hant.json') as NameTable, live: require('../../../web/i18n/live/zh-Hant.json') as LiveTable };
    default: return null;
  }
}

const TABLES = tablesOf(LANG);
// 웹 모듈(web/i18n setPublicWords)에도 같은 표를 넘긴다 — i18n/webLang.ts · 한국어면 null
export const PUBLIC_TABLES = TABLES;
const PATTERNS = (TABLES?.live.patterns ?? []).map((pattern) => ({ ...pattern, regex: new RegExp(pattern.re, 'u') }));

// 역 이름: 그대로 → 자료가 바뀐 이름(stationAliases) → 끝 괄호 떼기(군자(능동) → 군자) → 끝 「역」 떼기(서울역 → 서울) · 못 찾으면 한국어
export function stationName(name: string): string {
  if (!TABLES) return name;
  const { stations } = TABLES.names;
  const key = name.trim();
  const tries = [key, TABLES.live.stationAliases[key], key.replace(/\s*\([^)]*\)$/, ''), key.replace(/역$/, '')];
  for (const attempt of tries) {
    const found = attempt ? stations[attempt] : undefined;
    if (found) return found;
  }
  return name;
}

// 노선 이름(「2호선」 · 「경의중앙선」 — 우리 노선 이름 그대로가 열쇠)
export function lineName(name: string): string {
  return TABLES?.names.lines[name.trim()] ?? name;
}

// 공공 자료 글(도착 줄 · 방향 · 행선 · 열차 상태 · 버스 도착 · 행사 분류): 낱말 → 꼴(차례대로 처음 맞는 것) → 한국어
export function liveText(text: string): string {
  if (!TABLES) return text;
  const key = text.trim();
  const word = TABLES.live.words[key];
  if (word) return word;
  const { stationSlots } = TABLES.live;
  for (const pattern of PATTERNS) {
    const found = pattern.regex.exec(key);
    if (!found) continue;
    return pattern.text.replace(/\{(\w+)\}/g, (whole, slot: string) => {
      const at = pattern.slots.indexOf(slot);
      const value = at < 0 ? undefined : found[at + 1];
      if (value === undefined) return whole;
      return stationSlots.includes(slot) ? stationName(value) : value;
    });
  }
  return text;
}

// 「서울역방면」 · 「신도림방면 (급행)」(heading 의 방면 칸 · 한국어 원문) → 외국어면 「Toward Seoul」처럼 역 이름만 바꿔 다시 적는다(급행은 옆 꼬리표가 이미 보인다) · 한국어는 그대로
export function towardText(toward: string): string {
  const via = /^(.+?)방면(?:\s*\(급행\))?$/.exec(toward)?.[1];
  return LANG === 'ko' || !via ? toward : t('step.toward', { dir: stationName(via) });
}
