// 화면 글 꺼내기 — 앱이 켜질 때 한 번 정한다: 설정에서 고른 언어가 있으면 그것, 없으면(자동) 기기 언어(앱을 켠 채 기기 언어를 바꾸면 다음 실행부터).
// 고른 언어를 바꾸면 앱을 다시 띄운다(i18n/choice.ts) — 모듈 맨 위에서 t() 로 정한 글 · 웹 모듈 상수가 많아 그 자리에서 다시 그리지 않는다.
// 글은 ko.ts 가 원본(한국어 화면은 전과 같다) · en · ja · zhHans · zhHant 는 같은 키를 다 가진다(타입이 막고 tests/i18n_keys.test.mjs 가 {자리} 까지 본다).
import { getLocales } from 'expo-localization';
import * as SecureStore from 'expo-secure-store';
import { en } from './en';
import { ja } from './ja';
import { ko, type TextKey } from './ko';
import { LANG_CHOICE_KEY, pickLang, storedLang, type Lang } from './lang';
import { zhHans } from './zhHans';
import { zhHant } from './zhHant';

export type { TextKey } from './ko';
export type { Lang } from './lang';

const TABLES: Record<Lang, Record<TextKey, string>> = { ko, en, ja, 'zh-Hans': zhHans, 'zh-Hant': zhHant };

function readChoice(): Lang | null {
  try {
    return storedLang(SecureStore.getItem(LANG_CHOICE_KEY));   // 동기 읽기(theme/useTheme.ts · map/devMode.ts 와 같은 저장소)
  } catch { return null; }
}

// 설정에서 고른 언어(null = 자동)
export const LANG_CHOICE: Lang | null = readChoice();
// 앱 글 · 지도 주소 ?lang · Accept-Language · Live Activity lang 이 모두 이 값을 쓴다
export const LANG: Lang = LANG_CHOICE ?? pickLang(getLocales().map((locale) => locale.languageTag));

// 서버에 어느 언어로 답해 달라고 알린다(계약 정본 「앱 · 웹 → 서버」) — /api 요청 머리에 붙인다
export const LANG_HEADERS: Readonly<Record<string, string>> = { 'Accept-Language': LANG };
// 나란히 놓인 단추 글: 외국어 글이 길어 두 줄로 접히지 않게 한 줄에 맞춰 글자를 줄인다(Text 에 펼쳐 넣는다) · 한국어는 전과 같다
export const ONE_LINE = LANG === 'ko' ? {} : ({ numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.7 } as const);

// 「{n}분」 의 {n} 같은 자리를 채운다 — 없는 자리는 그대로 둔다
export function t(key: TextKey, params?: Readonly<Record<string, string | number>>): string {
  const text = TABLES[LANG][key];
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}
