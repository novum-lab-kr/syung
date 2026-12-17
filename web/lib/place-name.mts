// 장소 이름을 외국어 화면에서 읽게 바꾼다(2026-12-18 사용자 피드백 「검색 결과 장소명이 한국어만 나와 어느 걸 골라야 할지 몰라」):
//  main 은 읽을 수 있는 이름(우리 역은 역 이름 번역 · 그 밖은 로마자), ko 는 길거리 간판과 맞춰 볼 한국어 원문(옆에 흐리게).
//  보이는 글만 바꾼다 — 고른 값 · 검색 · 맞춤 · 저장 · 서버로 보내는 이름은 원문 그대로 둔다.
//  한국어 화면이거나 한글이 없는 이름은 원문만(ko 는 빈 글). 앱(app/)도 import 한다 — top-level await 금지
import { lang, lineName, stationName } from '../i18n/index.mts';
import { hasHangul, romanizeKorean, romanizeRoad } from './romanize.mts';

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
  return {main: known && known !== name ? known : romanizeKorean(name), ko: name};
}
// 걷기 회전 안내의 길 이름(도로 표지판 표기)
export const roadWords = (name:string):PlaceWords => lang() === 'ko' || !hasHangul(name) ? {main: name, ko: ''} : {main: romanizeRoad(name), ko: name};
// 문장 속 · 한 줄 칸에 넣을 이름(원문 없이)
export const placeLabel = (name:string):string => placeWords(name).main;
