// 한글 이름을 로마자로 옮긴다(국어의 로마자 표기법 · 2026-12-11 사용자 「언어 변경하면 가게 건물 이름은 영어로 안나오나」 — 안 A).
// 바탕 지도(OpenFreeMap) 가게 이름은 84~88% 가 한글뿐이고 타일에 로마자 칸이 없다(name:latin 은 원래 이름이 로마자이거나 name:en 이 있을 때만).
// 외국어 화면에서 그 이름표를 이 함수로 옮겨 보인다. 소리대로 옮기는 간단판: 자모 대응 + 받침 이어 읽기 · ㄹㄹ/ㄴㄹ → ll · 비음화 몇 가지.
// 구개음화는 받침 ㄷ · ㅌ 뒤 '이' 만(해돋이 → Haedoji · 같이 → Gachi). 된소리 · 거센소리 되기 같은 다른 소리 규칙은 넣지 않는다(이름표로 읽기에 충분하고, 틀리게 고치는 것보다 낫다).
// 다른 화면 파일을 import 하지 않는다(시험 · 본체가 바로 부른다 — 본체가 map/layers.mts 와 같은 단계에서 요청한다)

// 첫소리 19 · 가운뎃소리 21 · 끝소리 28(0 = 받침 없음) — 유니코드 한글 음절 순서
const INITIAL = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'] as const;
const MEDIAL = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'] as const;
const FINAL = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'] as const;
// 받침 뒤에 ㅇ 이 오면 받침이 다음 첫소리로 넘어간다: [남는 받침, 넘어가는 소리](겹받침은 뒤 자음만 넘어간다 · ㅎ 은 사라진다)
const CARRY: Readonly<Record<number, readonly [string, string]>> = {
  1: ['', 'g'], 2: ['', 'kk'], 3: ['k', 's'], 4: ['', 'n'], 5: ['n', 'j'], 6: ['', 'n'], 7: ['', 'd'], 8: ['', 'r'],
  9: ['l', 'g'], 10: ['l', 'm'], 11: ['l', 'b'], 12: ['l', 's'], 13: ['l', 't'], 14: ['l', 'p'], 15: ['', 'r'],
  16: ['', 'm'], 17: ['', 'b'], 18: ['p', 's'], 19: ['', 's'], 20: ['', 'ss'], 21: ['ng', ''], 22: ['', 'j'], 23: ['', 'ch'],
  24: ['', 'k'], 25: ['', 't'], 26: ['', 'p'], 27: ['', ''],
};
const SYLLABLE_FIRST = 0xac00;
const SYLLABLE_COUNT = 11172;
const NIEUN = 2, RIEUL = 5, MIEUM = 6, IEUNG = 11;   // 첫소리 번호: ㄴ · ㄹ · ㅁ · ㅇ
const VOWEL_I = 20;   // 가운뎃소리 ㅣ
// 받침 ㄷ · ㅌ · ㄾ 뒤에 '이' 가 오면 ㅈ · ㅊ 으로 넘어간다(구개음화): [남는 받침, 넘어가는 소리]
const PALATAL: Readonly<Record<number, readonly [string, string]>> = { 7: ['', 'j'], 25: ['', 'ch'], 13: ['l', 'ch'] };
const HANGUL = /[가-힣]/;

export function hasHangul(text: string): boolean {
  return HANGUL.test(text);
}

// 앞 음절 받침 소리(tail)와 이번 첫소리(head)를 붙는 규칙대로 고친다(이번 가운뎃소리는 구개음화만 본다)
function join(finalIndex: number, initialIndex: number, medialIndex: number): [string, string] {
  const tail = FINAL[finalIndex] ?? '';
  const head = INITIAL[initialIndex] ?? '';
  if (!finalIndex) return ['', head];
  const palatal = PALATAL[finalIndex];
  if (initialIndex === IEUNG && medialIndex === VOWEL_I && palatal) return [...palatal];   // 해돋이 → Haedoji
  if (initialIndex === IEUNG) return [...(CARRY[finalIndex] ?? [tail, ''])];   // 이어 읽기: 한국어 → Hangugeo
  if (initialIndex === RIEUL) {
    if (tail === 'l') return ['l', 'l'];   // 물레 → mulle
    if (tail === 'n') return ['l', 'l'];   // 신라 → Silla
    if (tail === 'm' || tail === 'ng') return [tail, 'n'];   // 종로 → Jongno
    if (tail === 'k') return ['ng', 'n'];   // 백로 → Baengno
    if (tail === 'p') return ['m', 'n'];   // 협력 → hyeomnyeok
  }
  if (initialIndex === NIEUN && tail === 'l') return ['l', 'l'];   // 별내 → Byeollae
  if (initialIndex === NIEUN || initialIndex === MIEUM) {
    if (tail === 'k') return ['ng', head];   // 국물 → gungmul
    if (tail === 'p') return ['m', head];   // 밥물 → bammul
    if (tail === 't') return ['n', head];   // 꽃말 → konmal
  }
  return [tail, head];
}

// 한글 낱말이 시작하는 자리(글 처음 · 빈칸 · 괄호 · 가운뎃점 · 줄표 · 빗금 뒤) — 거기서 옮긴 첫 글자만 대문자로. 원래 로마자(iPhone)는 그대로
const WORD_BREAK = /[\s(·\-/]/;
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---- 띄우기 · 붙임표(2026-12-18 사용자 「지도 위 가게 이름 로마자 표기가 붙어 써져서 읽기 어려운 것」): 낱말 나누기(홍대 / 솔래길)는 사전이 없어 하지 않는다 ----
export const JOINT = '\u0001';   // 붙임표 자리(옮길 때 '-' 로 — 이름에 원래 있던 '-' 와 달리 뒤 글자를 대문자로 만들지 않는다)
const LATIN_OR_DIGIT = /[A-Za-z0-9\u00c0-\u024f]/;
// 숫자 · 로마자 뒤에 이 말만 붙어 있으면 떼지 않고 붙임표로: 논현1동 → Nonhyeon 1-dong, 홍대2호점 → Hongdae 2-hojeom
const UNITS = new Set(['동', '가', '로', '길', '가길', '번길', '호', '호점', '호선', '층', '관', '번', '번지', '차', '단지', '시', '시간', '구역']);
// 「점」이 지점 뜻이 아닌 말
const SHOP_NOUNS = ['음식점', '한식점', '중식점', '일식점', '양식점', '분식점', '백화점', '편의점', '전문점', '할인점', '면세점', '대리점', '판매점', '제과점', '양과점', '문구점', '완구점', '가구점', '안경점', '정육점', '철물점', '양복점', '도매점', '소매점', '가맹점', '영업점', '서점', '반점', '주점', '상점', '매점', '본점', '지점', '분점', '노점', '종점', '교차점'];
// 위 말로 끝나 보이지만 땅 이름 + 점(파주점은 「주점」이, 강서점은 「서점」이 아니다)
const BRANCH_PLACES = ['파주', '광주', '양주', '여주', '제주', '전주', '원주', '청주', '충주', '진주', '경주', '상주', '공주', '나주', '성주', '영주', '완주', '무주', '울주', '강서', '달서', '화서', '대문구', '단지', '양지', '세종', '영종'];
// 「거리」가 따로 떨어지지 않는 말
const STREET_NOUNS = ['사거리', '삼거리', '오거리', '육거리', '칠거리', '네거리', '세거리', '길거리', '먹거리', '볼거리', '놀거리'];
const endsWithAny = (text: string, endings: readonly string[]) => endings.some(ending => text.endsWith(ending));

// 한글 덩어리 끝의 「점」 · 「거리」 앞에 붙임표 자리를 넣는다(앞이 두 음절 이상일 때만): 강남역점 → 강남역-점, 명동거리 → 명동-거리
function jointWord(word: string): string {
  if (word.length >= 3 && word.endsWith('점')) {
    const place = word.slice(0, -1);
    return endsWithAny(word, SHOP_NOUNS) && !endsWithAny(place, BRANCH_PLACES) ? word : `${place}${JOINT}점`;
  }
  if (word.length >= 4 && word.endsWith('거리') && !endsWithAny(word, STREET_NOUNS)) return `${word.slice(0, -2)}${JOINT}거리`;
  return word;
}
// 로마자 · 숫자와 한글이 붙은 자리를 띄운다: GS25홍대솔래길점 → GS25 홍대솔래길-점
export function spaceOut(text: string): string {
  let spaced = '';
  for (const run of text.match(/[가-힣]+|[^가-힣]+/g) ?? []) {
    const touching = LATIN_OR_DIGIT.test(spaced.slice(-1));
    if (!hasHangul(run)) spaced += /[가-힣]$/.test(spaced) && LATIN_OR_DIGIT.test(run.charAt(0)) ? ` ${run}` : run;
    else if (touching && UNITS.has(run)) spaced += JOINT + run;
    else spaced += (touching ? ' ' : '') + jointWord(run);
  }
  return spaced;
}

// 글자 사이의 한글 음절만 로마자로 바꾸고 다른 글자(숫자 · 로마자 · 기호)는 그대로 둔다: '스타벅스 강남역점' → 'Seutabeokseu Gangnamyeok-jeom'
export function romanizeKorean(text: string): string {
  if (!hasHangul(text)) return text;
  const pieces: string[] = [];
  let pendingFinal = 0;   // 앞 음절 받침(다음 글자를 봐야 소리가 정해진다)
  let wordStart = true;   // 다음 한글 음절이 낱말 처음인가
  for (const char of spaceOut(text)) {
    const offset = (char.codePointAt(0) ?? 0) - SYLLABLE_FIRST;
    if (offset < 0 || offset >= SYLLABLE_COUNT) {
      if (pendingFinal) pieces.push(FINAL[pendingFinal] ?? '');
      pendingFinal = 0;
      pieces.push(char === JOINT ? '-' : char);
      wordStart = WORD_BREAK.test(char);
      continue;
    }
    const initialIndex = Math.floor(offset / 588);
    const medialIndex = Math.floor((offset % 588) / 28);
    const [tail, head] = join(pendingFinal, initialIndex, medialIndex);
    const syllable = head + (MEDIAL[medialIndex] ?? '');
    pieces.push(tail, wordStart ? capitalize(syllable) : syllable);
    pendingFinal = offset % 28;
    wordStart = false;
  }
  if (pendingFinal) pieces.push(FINAL[pendingFinal] ?? '');
  return pieces.join('');
}

// 길 이름은 도로 표지판과 같게(로마자 표기법: 로 · 길 앞은 붙임표, 붙임표 앞뒤 소리는 안 바뀐다): 테헤란로13길 → Teheran-ro 13-gil · 명동8나길 → Myeongdong 8na-gil · 925번길 → 925beon-gil
export function romanizeRoad(name: string): string {
  const numbered = name.replace(/(\d)([가-힣])길/g, (_, digit: string, branch: string) => `${digit}${romanizeKorean(branch).toLowerCase()}-gil`);
  // 「도로」의 로는 그대로 — 정규식 뒤보기는 옛 사파리(16.4 앞)가 파일째 못 읽어 함수로 가른다
  return romanizeKorean(numbered.replace(/([가-힣])(대로|로|길)(?![가-힣])/g, (found, before: string, kind: string) => before === '도' && kind === '로' ? found : `${before}${JOINT}${kind}`));
}

// 한글을 읽는 법(화면 언어마다 하나 — lib/place-name.mts nameReader): 이름 · 길 이름. latin 이 false(일본어 가타카나)면 소리만 적은 로마자 이름은 쓰지 않는다
export interface NameReader { korean: (text: string) => string; road: (name: string) => string; latin: boolean }
export const LATIN_READER: NameReader = { korean: romanizeKorean, road: romanizeRoad, latin: true };

// 영어 칸 값이 뜻을 옮긴 이름(Hyatt Hotel)이 아니라 소리만 적은 로마자(퇴계로 Toegye-ro · 배양리 Baeyang-ri)인가: 옮긴 글과 글자가 같거나, 주소 꼬리로 끝나는 꼴(Sajik-dong Community Center 는 뜻을 옮긴 이름)
const ADDRESS_TAIL = /-(?:daero|ro|gil|dong|ri|ga|gu|eup|myeon)$/i;
const lettersOnly = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
export function isRomanized(name: string, value: string): boolean {
  if (ADDRESS_TAIL.test(value.trim()) && !/\s(?:of|and|the)\s/i.test(value)) return true;
  const letters = lettersOnly(value);
  return letters === lettersOnly(romanizeKorean(name)) || letters === lettersOnly(romanizeRoad(name));
}

// 외국어 화면의 바탕 지도 이름표 글: 화면 언어 이름 칸들(keys — map/layers.mts placeNameKeys 차례) → OSM 로마자 이름(name:ko-Latn · 로마자로 읽는 언어만) → 원래 이름(한글이면 옮겨서)
export function latinPlaceLabel(properties: Readonly<Record<string, unknown>>, keys: readonly string[], reader: NameReader = LATIN_READER, road = false): string | null {
  const name = typeof properties.name === 'string' ? properties.name : '';
  for (const key of [...keys, ...(reader.latin ? ['name:ko-Latn'] : [])]) {
    const value = properties[key];
    if (typeof value !== 'string' || !value.trim()) continue;
    // 가타카나로 읽는 화면: 길은 일본어 이름이 없으면 늘 가타카나(Gyeongbu Expressway 가 사이에 섞이지 않게), 그 밖은 소리만 적은 로마자를 건너뛴다
    if (!reader.latin && key !== 'name:ja' && hasHangul(name) && (road || isRomanized(name, value))) continue;
    return reader.korean(value);
  }
  if (!name.trim()) return null;
  return road ? reader.road(name) : reader.korean(name);
}

// 외국어 화면 가게 · 큰 곳 이름표 자료(map/layers.mts followLatinPoi 가 화면 안 타일 poi 로 부른다 — 지도 없이 시험할 수 있게 여기 둔다)
export interface TilePoi { id?: string | number | undefined; geometry: { type: string; coordinates?: unknown }; properties: Record<string, unknown> }
export interface LngLatBox { west: number; east: number; south: number; north: number }
// 점만 · 범위 안만 · 이름표 글이 있는 것만 GeoJSON 점으로. class · subclass · rank 는 타일 그대로(층 filter · 종류 아이콘 · 겹침 차례).
// 타일 경계의 같은 점은 이웃 타일에 겹쳐 들어 있어 하나만 남긴다: 타일 피처 id 가 있으면 id 로, 없으면 좌표와 실을 값 전부로(다르게 보일 피처는 남긴다).
// labels 는 옮긴 이름 기억(부르는 쪽이 계속 들고 있는다)
export function latinPoiFeatures(found: Iterable<TilePoi>, keys: readonly string[], box: LngLatBox, labels: Map<string, string | null>, reader: NameReader = LATIN_READER) {
  const seen = new Set<string>();
  const features: { type: 'Feature'; id?: string | number; geometry: { type: 'Point'; coordinates: [number, number] }; properties: Record<string, unknown> }[] = [];
  const nameKeys = [...keys, 'name:ko-Latn', 'name'];
  for (const poi of found) {
    const props = poi.properties;
    if (poi.geometry.type !== 'Point' || typeof props.name !== 'string') continue;
    const [lng, lat] = poi.geometry.coordinates as [number, number];
    if (lng < box.west || lng > box.east || lat < box.south || lat > box.north) continue;
    const labelKey = nameKeys.map(name => String(props[name] ?? '')).join('|');
    let label = labels.get(labelKey);
    if (label === undefined) { label = latinPlaceLabel(props, keys, reader); labels.set(labelKey, label); }
    if (!label) continue;
    const properties = { name: props.name, label, class: props.class, subclass: props.subclass, rank: props.rank };
    const copyKey = poi.id == null ? JSON.stringify([lng, lat, properties]) : `id:${poi.id}`;
    if (seen.has(copyKey)) continue;
    seen.add(copyKey);
    // (feature id = 타일 번호 — 지도 가게 층이 줌 18 아래에서 고른 번호로 거른다 · map/shops.mts showOsmShops)
    features.push({ type: 'Feature', ...(poi.id == null ? {} : { id: poi.id }), geometry: { type: 'Point', coordinates: [lng, lat] }, properties });
  }
  return features;
}

// 외국어 화면의 바탕 지명 · 길 · 물 · 공원 중 타일 층이 안 그리는 이름 → 옮긴 이름표 피처(map/layers.mts followLatinBase). 길은 도로 표지판 표기.
// keys 는 먼저 볼 이름 칸(일본어 화면의 영어 칸 — 뜻을 옮긴 이름만 쓴다)
// 도형은 타일 그대로(점 · 선 · 면 — 이름표 자리를 타일 층과 같은 법으로 잡는다), 이웃 타일에 겹쳐 든 같은 것은 하나만
export type LatinBaseKind = 'place' | 'road' | 'water' | 'park';
export interface TileName<Shape> { properties: Readonly<Record<string, unknown>>; geometry: Shape }
function touches(coordinates: unknown, box: LngLatBox): boolean {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const value of (coordinates as unknown[]).flat(Infinity).entries()) {
    const [at, degree] = value as [number, number];
    if (at % 2 === 0) { west = Math.min(west, degree); east = Math.max(east, degree); } else { south = Math.min(south, degree); north = Math.max(north, degree); }
  }
  return west <= box.east && east >= box.west && south <= box.north && north >= box.south;
}
export function latinBaseFeatures<Shape extends { type: string }>(found: Iterable<TileName<Shape>>, kind: LatinBaseKind, box: LngLatBox, labels: Map<string, string>, keys: readonly string[] = [], reader: NameReader = LATIN_READER) {
  const seen = new Set<string>();
  const features: { type: 'Feature'; geometry: Shape; properties: Record<string, unknown> }[] = [];
  for (const { properties, geometry } of found) {
    const name = properties.name;
    if (typeof name !== 'string' || !name.trim() || !('coordinates' in geometry) || !touches(geometry.coordinates, box)) continue;
    const labelKey = [kind, name, ...[...keys, 'name:ko-Latn'].map(key => String(properties[key] ?? ''))].join('|');
    let label = labels.get(labelKey);
    if (label === undefined) {
      label = latinPlaceLabel(properties, keys, reader, kind === 'road') ?? name;
      labels.set(labelKey, label);
    }
    const copyKey = `${label}|${JSON.stringify(geometry.coordinates)}`;
    if (seen.has(copyKey)) continue;
    seen.add(copyKey);
    features.push({ type: 'Feature', geometry, properties: { kind, label, class: properties.class } });
  }
  return features;
}
