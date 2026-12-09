// 화면 언어 고르기(계획서 plans/feature/20261209-슝-다국어-영어-일본어-중국어.md 「계약 정본」 — 언어 코드 · 언어 판정).
// 기기 선호 언어를 순서대로 보고 처음 맞는 ko · en · ja · zh-Hans · zh-Hant 를 고른다. 하나도 없으면 영어(D3).
// 중국어: 글자 표시(Hans · Hant)가 먼저, 없을 때만 대만 · 홍콩 · 마카오 → zh-Hant, 그 밖 zh → zh-Hans(계약 「언어 코드」 12-09 확정).
// 웹은 web 쪽 같은 규칙으로 navigator.languages 를 본다 — 앱은 지도 주소에 lang=<코드> 를 붙여 넘긴다.
export type Lang = 'ko' | 'en' | 'ja' | 'zh-Hans' | 'zh-Hant';

export const LANGS: readonly Lang[] = ['ko', 'en', 'ja', 'zh-Hans', 'zh-Hant'];
export const FALLBACK_LANG: Lang = 'en';

const HANT_REGIONS = ['tw', 'hk', 'mo'];

// 「ko-KR」 · 「zh-Hant-TW」 · 「zh_HK」 · 「en-US」 → 하나의 언어 코드(모르는 언어면 null)
function langOf(tag: string): Lang | null {
  const parts = tag.toLowerCase().split(/[-_]/);
  const [code = ''] = parts;
  if (code === 'ko' || code === 'en' || code === 'ja') return code;
  if (code !== 'zh') return null;
  if (parts.includes('hant')) return 'zh-Hant';
  if (parts.includes('hans')) return 'zh-Hans';
  return parts.some((part) => HANT_REGIONS.includes(part)) ? 'zh-Hant' : 'zh-Hans';
}

export function pickLang(tags: readonly string[]): Lang {
  for (const tag of tags) {
    const lang = langOf(tag);
    if (lang) return lang;
  }
  return FALLBACK_LANG;
}
