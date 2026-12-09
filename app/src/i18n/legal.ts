// 약관 주소(앱 안 브라우저로 연다) — 앱 언어를 ?lang=<코드> 로 붙인다(계획서 계약 「약관 언어」 · 웹 i18n legalHref 와 같은 꼴).
// 약관 페이지는 쿼리 lang 을 먼저 보고, 지원 밖 기기 언어는 앱 LANG 이 이미 en 이다.
import { SERVER_ORIGIN } from '../config';
import { LANG } from './t';

export const legalUrl = (path: string): string => `${SERVER_ORIGIN}${path}?lang=${LANG}`;
