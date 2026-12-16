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

// 한글 낱말이 시작하는 자리(글 처음 · 빈칸 · 괄호 · 가운뎃점 · 줄표 · 빗금 뒤) — 거기서 옮긴 첫 글자만 대문자로. 원래 로마자(e편한세상 · iPhone)는 그대로
const WORD_BREAK = /[\s(·\-/]/;
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// 글자 사이의 한글 음절만 로마자로 바꾸고 다른 글자(숫자 · 로마자 · 기호)는 그대로 둔다: '스타벅스 강남역점' → 'Seutabeokseu Gangnamyeokjeom'
export function romanizeKorean(text: string): string {
  if (!hasHangul(text)) return text;
  const pieces: string[] = [];
  let pendingFinal = 0;   // 앞 음절 받침(다음 글자를 봐야 소리가 정해진다)
  let wordStart = true;   // 다음 한글 음절이 낱말 처음인가
  for (const char of text) {
    const offset = (char.codePointAt(0) ?? 0) - SYLLABLE_FIRST;
    if (offset < 0 || offset >= SYLLABLE_COUNT) {
      if (pendingFinal) pieces.push(FINAL[pendingFinal] ?? '');
      pendingFinal = 0;
      pieces.push(char);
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

// 외국어 화면의 바탕 지도 이름표 글: 화면 언어 이름 칸들(keys — map/layers.mts placeNameKeys 차례) → OSM 로마자 이름(name:ko-Latn) → 원래 이름(한글이면 로마자로 옮겨서)
export function latinPlaceLabel(properties: Readonly<Record<string, unknown>>, keys: readonly string[]): string | null {
  for (const key of [...keys, 'name:ko-Latn', 'name']) {
    const value = properties[key];
    if (typeof value === 'string' && value.trim()) return romanizeKorean(value);
  }
  return null;
}

// 외국어 화면 가게 · 큰 곳 이름표 자료(map/layers.mts followLatinPoi 가 화면 안 타일 poi 로 부른다 — 지도 없이 시험할 수 있게 여기 둔다)
export interface TilePoi { id?: string | number | undefined; geometry: { type: string; coordinates?: unknown }; properties: Record<string, unknown> }
export interface LngLatBox { west: number; east: number; south: number; north: number }
// 점만 · 범위 안만 · 이름표 글이 있는 것만 GeoJSON 점으로. class · subclass · rank 는 타일 그대로(층 filter · 종류 아이콘 · 겹침 차례).
// 타일 경계의 같은 점은 이웃 타일에 겹쳐 들어 있어 하나만 남긴다: 타일 피처 id 가 있으면 id 로, 없으면 좌표와 실을 값 전부로(다르게 보일 피처는 남긴다).
// labels 는 옮긴 이름 기억(부르는 쪽이 계속 들고 있는다)
export function latinPoiFeatures(found: Iterable<TilePoi>, keys: readonly string[], box: LngLatBox, labels: Map<string, string | null>) {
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
    if (label === undefined) { label = latinPlaceLabel(props, keys); labels.set(labelKey, label); }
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
