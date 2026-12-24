// 장소 이름을 외국어 화면에서 읽게 바꾼다(2026-12-18 사용자 피드백 「검색 결과 장소명이 한국어만 나와 어느 걸 골라야 할지 몰라」):
//  main 은 읽을 수 있는 이름(우리 역은 역 이름 번역 · 그 밖은 소리대로 — 일본어는 가타카나 · 영어 · 중국어는 로마자), ko 는 길거리 간판과 맞춰 볼 한국어 원문(옆에 흐리게).
//  보이는 글만 바꾼다 — 고른 값 · 검색 · 맞춤 · 저장 · 서버로 보내는 이름은 원문 그대로 둔다.
//  한국어 화면이거나 한글이 없는 이름은 원문만(ko 는 빈 글). 앱(app/)도 import 한다 — top-level await 금지
import { lang, lineName, stationName, tr } from '../i18n/index.mts';
import { hasHangul, LATIN_READER, type NameReader } from './romanize.mts';
import { katakanaKorean, katakanaRoad } from './katakana.mts';

// 한글 이름을 읽는 법: 일본어 화면은 가타카나(2026-12-24 사용자 「일본어는 가타카나로 바꿔줘」), 영어 · 중국어는 로마자. 지도 이름표 층도 이것을 쓴다
const KANA_READER:NameReader = { korean: katakanaKorean, road: katakanaRoad, latin: false };
export const nameReader = ():NameReader => lang() === 'ja' ? KANA_READER : LATIN_READER;

export interface PlaceWords { main:string; ko:string }

// 카카오 역 이름 꼴: 「명동역」 · 「명동역 4호선」 · 「서울역 KTX」 — 「역」 뒤가 노선 이름뿐일 때만(「강남역 스타벅스」 · 「강남역 어선」 은 다른 곳)
const RAILWAY = /^(?:공항철도|KTX|SRT|ITX(?:-\S+)?|GTX-[A-Z]|수도권\S*호선|(?:경부|경의|경원|경인|분당|수인|중앙|안산|과천|일산)선)$/;
const isLine = (word:string) => RAILWAY.test(word) || lineName(word) !== word;
function stationOf(name:string):string | null {
  const [head = '', ...rest] = name.trim().split(/\s+/);
  if (!/.역(?:\([^)]*\))?$/.test(head) || !rest.every(isLine)) return null;
  const shown = stationName(head);
  return shown === head ? null : shown;   // 역 이름표에 없으면 우리 역이 아니다
}

// station: 우리 역 자료에서 온 이름(「명동」 처럼 「역」 이 없어도 역 이름표를 본다)
export function placeWords(name:string, station = false):PlaceWords {
  if (lang() === 'ko' || !hasHangul(name)) return {main: name, ko: ''};
  const known = station ? stationName(name) : stationOf(name);
  return {main: known && known !== name ? known : nameReader().korean(name), ko: name};
}
// 걷기 회전 안내의 길 이름(도로 표지판 표기)
export const roadWords = (name:string):PlaceWords => lang() === 'ko' || !hasHangul(name) ? {main: name, ko: ''} : {main: nameReader().road(name), ko: name};
// 문장 속 · 한 줄 칸에 넣을 이름(원문 없이)
export const placeLabel = (name:string):string => placeWords(name).main;
// 주소 한 줄(길 이름은 도로 표지판 표기)
export const addressLabel = (address:string):string => roadWords(address).main;
// 혼잡도 장소 이름: 역이면(「강남역」) 그 언어의 「…역」 · 그 밖(광화문·덕수궁)은 소리대로
export function crowdPlaceLabel(name:string):string {
  const shown = stationName(name);
  if (shown === name) return placeLabel(name);
  return name.endsWith('역') ? tr('{station}역', { station: shown }) : shown;
}

// 버스 번호 속 한글(65남양주 · 마포08 · 서울07출근 — 2026-12-24 사용자 「버스 번호 지역이름도 영어로」): 지역은 읽는 이름(역 이름표에 있으면 그 언어 이름 · 없으면 소리대로),
//  때를 뜻하는 말은 번역. 숫자와는 한 칸 띈다(65 Namyangju). 비교 · 요청 · 저장에는 원문을 쓴다
const BUS_TIMES:Readonly<Record<string, () => string>> = { 출근: () => tr('출근'), 퇴근: () => tr('퇴근'), 새벽: () => tr('새벽'), 심야: () => tr('심야') };
export function busWords(name:string):PlaceWords {
  if (lang() === 'ko' || !hasHangul(name)) return {main: name, ko: ''};
  const main = name.replace(/[가-힣]+/g, (word, at:number) => {
    const shown = BUS_TIMES[word]?.() ?? placeWords(word, true).main;
    const before = /[0-9A-Za-z]/.test(name[at - 1] ?? ''), after = /[0-9A-Za-z]/.test(name[at + word.length] ?? '');
    return `${before ? ' ' : ''}${shown}${after ? ' ' : ''}`;
  });
  return {main, ko: name};
}
export const busLabel = (name:string):string => busWords(name).main;
