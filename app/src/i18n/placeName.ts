// 길찾기 · 승차권의 끝 이름(역이든 장소든)을 외국어 화면에서 읽을 이름으로 — 웹과 같은 셈(web/lib/place-name.mts): main 은 역 이름 번역 · 행사 · 명소의 번역된 이름 · 소리대로, ko 는 옆에 흐리게 붙일 한국어 원문(한국어 화면이면 빈 글).
// 보이는 글만 바꾼다 — 고른 값 · 검색 · 저장 · 서버로 보내는 이름은 원문 그대로.
import { placeWords, spotWords, type PlaceAt, type PlaceWords } from '../../../web/lib/place-name.mts';
import { stationName } from './names';

// 끝 이름에는 역인지 표시가 없다 — 역 이름 표에 있으면 「역」 이 없어도(「명동」) 역으로 본다
// at: 그 끝의 자리(같은 이름의 다른 곳을 가른다 — 없으면 고를 때 적어 둔 자리 noteSpot)
export const endWords = (name: string, at?: Partial<PlaceAt> | null): PlaceWords => spotWords(name, at, stationName(name) !== name);
// 문장 속 · 한 줄 칸에 넣을 이름(원문 없이)
export const endLabel = (name: string, at?: Partial<PlaceAt> | null): string => endWords(name, at).main;
// 지나는 역 · 버스 정류장 이름 — 장소가 아니라 명소 이름을 붙이지 않는다(「창덕궁」 정류장은 창덕궁이 아니다)
export const stopLabel = (name: string): string => placeWords(name, stationName(name) !== name).main;
