// 길찾기 · 승차권의 끝 이름(역이든 장소든)을 외국어 화면에서 읽을 이름으로 — 웹과 같은 셈(web/lib/place-name.mts): main 은 역 이름 번역 · 로마자, ko 는 옆에 흐리게 붙일 한국어 원문(한국어 화면이면 빈 글).
// 보이는 글만 바꾼다 — 고른 값 · 검색 · 저장 · 서버로 보내는 이름은 원문 그대로.
import { placeWords, type PlaceWords } from '../../../web/lib/place-name.mts';
import { stationName } from './names';

// 끝 이름에는 역인지 표시가 없다 — 역 이름 표에 있으면 「역」 이 없어도(「명동」) 역으로 본다
export const endWords = (name: string): PlaceWords => placeWords(name, stationName(name) !== name);
// 문장 속 · 한 줄 칸에 넣을 이름(원문 없이)
export const endLabel = (name: string): string => endWords(name).main;
