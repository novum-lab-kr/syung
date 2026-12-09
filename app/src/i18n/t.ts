// 화면 글 꺼내기 — 앱이 켜질 때 기기 언어로 한 번 정한다(앱을 켠 채 기기 언어를 바꾸면 다음 실행부터).
// 글은 ko.ts 가 원본(한국어 화면은 전과 같다) · en · ja · zhHans · zhHant 는 같은 키를 다 가진다(타입이 막고 tests/i18n_keys.test.mjs 가 {자리} 까지 본다).
import { getLocales } from 'expo-localization';
import { en } from './en';
import { ja } from './ja';
import { ko, type TextKey } from './ko';
import { pickLang, type Lang } from './lang';
import { zhHans } from './zhHans';
import { zhHant } from './zhHant';

export type { TextKey } from './ko';
export type { Lang } from './lang';

const TABLES: Record<Lang, Record<TextKey, string>> = { ko, en, ja, 'zh-Hans': zhHans, 'zh-Hant': zhHant };

export const LANG: Lang = pickLang(getLocales().map((locale) => locale.languageTag));

// 서버에 어느 언어로 답해 달라고 알린다(계약 정본 「앱 · 웹 → 서버」) — /api 요청 머리에 붙인다
export const LANG_HEADERS: Readonly<Record<string, string>> = { 'Accept-Language': LANG };

// 「{n}분」 의 {n} 같은 자리를 채운다 — 없는 자리는 그대로 둔다
export function t(key: TextKey, params?: Readonly<Record<string, string | number>>): string {
  const text = TABLES[LANG][key];
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}
