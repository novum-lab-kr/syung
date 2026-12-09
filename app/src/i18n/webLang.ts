// 앱이 import 하는 웹 모듈(web/lib · web/ui — 타고 가기 · 위치 공유 · 장소 검색 · 행사 글)의 글 언어를 앱 언어(i18n/t.ts LANG)에 맞춘다.
// 계약 정본 「앱이 웹 모듈 언어 정하기」(계획서 plans/feature/20261209-슝-다국어-영어-일본어-중국어.md): ① 사전 파일 web/i18n/<코드>.js 를 읽고(globalThis.__syungI18n 을 채움 · ko 는 안 읽음) ② setLang(code).
// 웹 모듈은 맨 위 상수(SHARE_* · RIDE_END_LABEL · RIDE_NO_LOCATION_SAY …)를 처음 읽을 때 정한다 — 그래서 이 파일은 앱 진입점(app/index.ts)이 다른 무엇보다 먼저 부른다.
// 역 · 노선 이름 · 공공 자료 글 표(i18n/names.ts 가 읽은 것)도 웹 모듈 쪽에 넘긴다(ride-along 의 「{역}역」 같은 글 — 계약 「앱: require 한 두 JSON 으로 setPublicWords」).
import { setLang, setPublicWords } from '../../../web/i18n/index.mts';
import { PUBLIC_TABLES } from './names';
import { LANG, type Lang } from './t';

// Metro 는 require 글자가 정해져 있어야 묶는다 — 넷을 다 적고 고른 언어 것만 부른다(names.ts 와 같은 까닭)
/* eslint-disable @typescript-eslint/no-require-imports -- 사전 파일은 모듈이 아닌 일반 스크립트(전역만 채움)라 읽기만 한다 */
function loadWords(lang: Lang): void {
  switch (lang) {
    case 'en': require('../../../web/i18n/en.js'); break;
    case 'ja': require('../../../web/i18n/ja.js'); break;
    case 'zh-Hans': require('../../../web/i18n/zh-Hans.js'); break;
    case 'zh-Hant': require('../../../web/i18n/zh-Hant.js'); break;
    default: break;   // 한국어는 사전 없이 원문 그대로
  }
}
/* eslint-enable @typescript-eslint/no-require-imports */

loadWords(LANG);
setLang(LANG);
if (PUBLIC_TABLES) setPublicWords(PUBLIC_TABLES.names, PUBLIC_TABLES.live);
