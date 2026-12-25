// 장소 이름을 외국어 화면에서 읽게 바꾼다(2026-12-18 사용자 피드백 「검색 결과 장소명이 한국어만 나와 어느 걸 골라야 할지 몰라」):
//  main 은 읽을 수 있는 이름(우리 역은 역 이름 번역 · 그 밖은 소리대로 — 일본어는 가타카나 · 영어 · 중국어는 로마자), ko 는 길거리 간판과 맞춰 볼 한국어 원문(옆에 흐리게).
//  보이는 글만 바꾼다 — 고른 값 · 검색 · 맞춤 · 저장 · 서버로 보내는 이름은 원문 그대로 둔다.
//  한국어 화면이거나 한글이 없는 이름은 원문만(ko 는 빈 글). 앱(app/)도 import 한다 — top-level await 금지
import { lang, lineName, stationName, tr } from '../i18n/index.mts';
import { hasHangul, LATIN_READER, type NameReader } from './romanize.mts';
import { katakanaKorean, katakanaRoad } from './katakana.mts';
import { metresBetween } from './place-search.mts';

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
function stationWord(name:string, station:boolean):string | null {
  const known = station ? stationName(name) : stationOf(name);
  return known && known !== name ? known : null;
}
export function placeWords(name:string, station = false):PlaceWords {
  if (lang() === 'ko' || !hasHangul(name)) return {main: name, ko: ''};
  return {main: stationWord(name, station) ?? nameReader().korean(name), ko: name};
}
// 걷기 회전 안내의 길 이름(도로 표지판 표기)
export const roadWords = (name:string):PlaceWords => lang() === 'ko' || !hasHangul(name) ? {main: name, ko: ''} : {main: nameReader().road(name), ko: name};
// 문장 속 · 한 줄 칸에 넣을 이름(원문 없이)
export const placeLabel = (name:string):string => placeWords(name).main;
// 서버가 준 걷기 글(label 「From 종로2가 bus stop to your stopover」)은 틀과 역 이름만 번역돼 온다 — 앞에서 내린 버스 정류장 이름을 읽는 이름으로 바꾼다
export const walkLabel = (label:string, previous:{ type:string; to?:string } | undefined):string =>
  previous?.type === 'bus' && previous.to ? label.replace(previous.to, () => placeLabel(previous.to!)) : label;

// ---- 길 안내의 출발 · 도착 이름(2026-12-25 사용자 — 「서울역사박물관」 이 「Seouryeoksabangmulgwan」 으로 나와 못 알아봄): 행사 · 명소는 서버 목록의 번역된 이름으로.
// 장부: 원문 이름 → 자리 · 화면 언어 이름. 이름이 같고 1km 안인 곳에만 붙인다(비슷한 이름 · 가까운 곳으로 짐작하지 않는다). 받기는 lib/place-book.mts · 앱은 제 목록으로 learnPlaces
export type PlaceSource = 'sights' | 'events' | 'famous';   // famous: 관광공사 목록에 없는 유명한 곳(lib/famous-places.mts)
export interface PlaceAt { lat:number; lng:number }
export interface NamedPlace extends PlaceAt { name:string; i18n?:Readonly<Record<string, { name?:string } | undefined>> }
interface KnownPlace extends PlaceAt { name:string; shown:string }   // name: 목록의 원문 그대로
const SAME_PLACE_METRES = 1000;   // 이름이 같아도 이보다 멀면 다른 곳. 넓은 공원 · 궁은 카카오 자리와 946m 까지 떨어지고, 같은 이름의 다른 곳은 5km 밖(명소 70곳 재 봄 2026-12-25)
const book = new Map<PlaceSource, { places:Map<string, KnownPlace[]>; at:number }>();
const listeners = new Set<()=>void>();
// 같은 곳인데 목록과 검색(카카오)이 다르게 적는 것(2026-12-25 명소 856곳 검사): 띄어쓰기 · 목록 끝의 (서울) · [유네스코 세계유산] · (다른 이름), 목록 앞의 「서울 」 · 검색 앞의 「대한불교조계종 」.
//  떼고 맞춘 이름은 자리가 1km 안일 때만 쓴다(미타사(강서) · 미타사(성동) 처럼 같은 이름의 다른 곳이 있다). 행사는 제목이라(「연극 [안녕, 피터팬]」) 떼지 않는다
const tight = (name:string) => name.replace(/\s+/g, '');
const TAIL = /\s*(?:\[[^\]]*\]|\([^()]*\))$/;
function bareNames(name:string):string[] {
  let bare = name;
  while (TAIL.test(bare)) bare = bare.replace(TAIL, '');
  return [bare, bare.replace(/^서울 /, '')].map(tight).filter(Boolean);
}
const searchedName = (name:string) => tight(name.replace(/^대한불교\S{1,3}종\s*/, '')) || tight(name);
// 번역 끝의 지역 · 세계유산 표시와 섞여 들어온 한국어는 이름이 아니라 뗀다. (KOUS) · [MMCA Seoul] 같은 다른 이름은 둔다
const SHOWN_TAIL = /\s*(?:[([（［](?:Seoul|ソウル|首尔|首爾)[)\]）］]|[[［](?:UNESCO|ユネスコ|联合国教科文|聯合國教科文)[^\]］]*[\]］]|\[[^\]]*[가-힣][^\]]*\]|\([^)]*[가-힣][^)]*\))$/;
function cleanShown(shown:string):string {
  let clean = shown.trim();
  while (SHOWN_TAIL.test(clean)) clean = clean.replace(SHOWN_TAIL, '');
  return clean;
}
// 목록의 외국어 이름이 다른 곳 것인 줄(2026-12-25 학교 사이트 · Visit Seoul 과 대조). 이 값일 때만 버린다 — 목록이 고쳐지면 저절로 그 값을 쓴다.
//  북촌생활사박물관의 「Bukchon Museum」 은 북촌박물관과 같은 글이지만 그 항목의 영어 설명이 이 박물관 이야기라 맞는 이름이다 — 넣지 않는다(사용자 확정 2026-12-25)
//  official: 확인한 공식 이름(famous-places.mts 의 같은 줄과 같은 글 — 그 파일은 길찾기 때 늦게 받아 지도 · 명소 창이 못 쓴다). 없으면 소리대로
const WRONG_SHOWN:Readonly<Record<string, { wrong:string; official?:Readonly<Record<string, string>> }>> = {
  '서울시립 북서울미술관': { wrong: 'Seoul Museum of Art (SeMA)', official: { en: 'Seoul Museum of Art Buk Seoul', 'zh-Hans': '首尔市立北首尔美术馆', 'zh-Hant': '北首爾市立美術館' } },
  '숙명여자대학교 박물관': { wrong: "Sookmyung Women's University Chung Young Yang Embroidery Museum" },
};
// 목록의 외국어 이름 shown 을 믿을 수 있는 이름으로: 틀린 줄이면 공식 이름, 그것도 없으면 빈 글(부르는 쪽이 소리대로). name 은 목록의 한국어 원문 · 명소 창 · 지도 이름표 · 길 안내 장부가 같이 쓴다
export function trustedShown(name:string, shown:string, code:string = lang()):string {
  const known = WRONG_SHOWN[name.trim()];
  return known && known.wrong === shown.trim() ? known.official?.[code] ?? '' : shown.trim();
}
export function learnPlaces(source:PlaceSource, list:readonly NamedPlace[]):void {
  const code = lang();
  if (code === 'ko') return;
  const places = new Map<string, KnownPlace[]>();
  for (const { name, lat, lng, i18n } of list) {   // 바깥 입력이라 글자 · 숫자인 것만
    const shown:unknown = i18n?.[code]?.name;
    if (typeof name !== 'string' || typeof shown !== 'string' || !shown.trim() || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const known = {lat, lng, name: name.trim(), shown: trustedShown(name, cleanShown(shown), code)};
    if (!known.shown) continue;
    for (const key of new Set(source === 'events' ? [known.name] : [known.name, tight(known.name), ...bareNames(known.name)])) {
      const same = places.get(key);
      if (same) same.push(known); else places.set(key, [known]);
    }
  }
  book.set(source, {places, at: Date.now()});
  listeners.forEach(listener => listener());
}
export const placesLearnedAt = (source:PlaceSource):number => book.get(source)?.at ?? -Infinity;
// 목록이 화면보다 늦게 오면 다시 그리게 알린다
export const onPlaceNames = (listener:()=>void):void => { listeners.add(listener); };

// 고른 출발 · 도착의 자리: 타고 가기 · 공유 표처럼 이름만 건네받는 화면이 같은 이름의 다른 곳을 가른다(이 화면 동안만 · 저장하지 않는다)
const spots = new Map<string, PlaceAt>();
// rough: 길 끝처럼 어림한 자리 — 고른 자리를 이미 알고 그 둘레면 그대로 둔다
export function noteSpot(name:string, { lat, lng }:PlaceAt, rough = false):void {
  if (lang() === 'ko' || !hasHangul(name)) return;
  const key = name.trim(), known = spots.get(key);
  if (rough && known && metresBetween(known, {lat, lng}) <= SAME_PLACE_METRES) return;
  spots.set(key, {lat, lng});
}

function bookName(name:string, at:PlaceAt | undefined):string | null {
  const lists = [...book.values()], exact = lists.flatMap(({ places }) => places.get(name) ?? []).filter(place => place.name === name);
  if (!at) return new Set(exact.map(({ shown }) => shown)).size === 1 ? exact[0]!.shown : null;   // 자리를 모르면 글자까지 똑같고, 어느 곳이어도 번역이 같을 때만
  const nearest = (found:readonly KnownPlace[]) => found.map(place => ({shown: place.shown, far: metresBetween(place, at)}))
    .filter(({ far }) => far <= SAME_PLACE_METRES).sort((one, other) => one.far - other.far)[0]?.shown ?? null;
  return nearest(exact) ?? nearest(lists.flatMap(({ places }) => places.get(searchedName(name)) ?? []));
}
// 역 이름 번역 → 행사 · 명소의 번역된 이름 → 소리대로. at 이 없으면 고를 때 적어 둔 자리(noteSpot)
export function spotWords(name:string, at?:Partial<PlaceAt> | null, station = false):PlaceWords {
  const words = placeWords(name, station);
  if (!words.ko || stationWord(name, station)) return words;
  const spot = at?.lat !== undefined && at.lng !== undefined ? {lat: at.lat, lng: at.lng} : spots.get(name.trim());
  return {main: bookName(name.trim(), spot) ?? words.main, ko: name};
}
export const spotLabel = (name:string, at?:Partial<PlaceAt> | null):string => spotWords(name, at).main;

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
