// 한글 이름을 가타카나로 옮긴다(2026-12-24 사용자 「일본어는 가타카나로 바꿔줘」) — 일본어 화면의 가게 · 장소 · 버스 지역 · 지도 지명 · 길 이름.
// 기준은 역 이름표(i18n/names/ja.json — 강남 カンナム · 상봉 サンボン · 장암 チャンアム). 규칙마다 그 표의 이름을 예로 적었고 tests/katakana.test.mjs 가 표와 맞춘다.
// 표에 있는 이름(공식 표기)은 부르는 쪽(lib/place-name.mts)이 먼저 찾는다 — 여기는 소리만 옮긴다. 외래어(스타벅스)도 한글 소리대로다(원래 말을 알 수 없다).
// 앱(app/)도 import 한다 — top-level await 금지. 화면 언어를 보지 않는다
import { hasHangul, JOINT, spaceOut } from './romanize.mts';

// 첫소리 하나의 다섯 줄(ア イ ウ エ オ) + 작은 글자로 잇는 앞 글자(ャ ュ ョ 앞 yoon · ァ ィ ェ ォ 앞 glide)
interface Row { a:string; i:string; u:string; e:string; o:string; yoon:string; glide:string }
const row = (letters:string, yoon:string, glide:string):Row => { const [a = '', i = '', u = '', e = '', o = ''] = letters.split(' '); return { a, i, u, e, o, yoon, glide }; };
const ROWS = {
  '': row('ア イ ウ エ オ', '', 'ウ'),
  k: row('カ キ ク ケ コ', 'キ', 'ク'), g: row('ガ ギ グ ゲ ゴ', 'ギ', 'グ'),
  n: row('ナ ニ ヌ ネ ノ', 'ニ', 'ヌ'), r: row('ラ リ ル レ ロ', 'リ', 'ル'), m: row('マ ミ ム メ モ', 'ミ', 'ム'),
  t: row('タ ティ トゥ テ ト', 'テ', 'ト'), d: row('ダ ディ ドゥ デ ド', 'デ', 'ド'),
  p: row('パ ピ プ ペ ポ', 'ピ', 'プ'), b: row('バ ビ ブ ベ ボ', 'ビ', 'ブ'),
  s: row('サ シ ス セ ソ', 'シ', 'ス'), h: row('ハ ヒ フ ヘ ホ', 'ヒ', 'フ'),
  ch: row('チャ チ チュ チェ チョ', 'チ', 'チュ'), j: row('ジャ ジ ジュ ジェ ジョ', 'ジ', 'ジュ'),
} as const;
type Sound = keyof typeof ROWS;

// 첫소리 19(유니코드 차례). 예사소리 ㄱㄷㅂㅈ 은 맑은소리로 적어 두고 흐린소리는 VOICED 로. 된소리는 맑은소리와 같다(까치산 カチサン)
const INITIAL:readonly Sound[] = ['k', 'k', 'n', 't', 't', 'r', 'm', 'p', 'p', 's', 's', '', 'ch', 'ch', 'ch', 'k', 't', 'p', 'h'];
const VOICED:Readonly<Record<number, Sound>> = { 0: 'g', 3: 'd', 7: 'b', 12: 'j' };
const N = 2, D = 3, R = 5, M = 6, S = 9, IEUNG = 11, J = 12, H = 18;   // 첫소리 번호
const AE_VOWEL = 1, UI_VOWEL = 19, I_VOWEL = 20;
// 끝소리 28 → 대표 소리(k n t l m p ng). 겹받침은 로마자와 같은 쪽
type Tail = '' | 'k' | 'n' | 't' | 'l' | 'm' | 'p' | 'ng';
const FINAL:readonly Tail[] = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'l', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
const TAIL_KANA:Readonly<Record<Tail, string>> = { '': '', k: 'ク', n: 'ン', t: 'ッ', l: 'ル', m: 'ム', p: 'プ', ng: 'ン' };
// 받침 뒤에 ㅇ: 넘어가는 소리(검암 コマム · 백운 ペグン · 관악 クァナク). 앞은 남는 받침
const CARRY:Readonly<Record<number, readonly [Tail, Sound]>> = {
  1: ['', 'g'], 2: ['', 'k'], 3: ['k', 's'], 4: ['', 'n'], 5: ['n', 'j'], 6: ['', 'n'], 7: ['', 'd'], 8: ['', 'r'], 9: ['l', 'g'], 10: ['l', 'm'],
  11: ['l', 'b'], 12: ['l', 's'], 13: ['l', 't'], 14: ['l', 'p'], 15: ['', 'r'], 16: ['', 'm'], 17: ['', 'b'], 18: ['p', 's'], 19: ['', 's'],
  20: ['', 's'], 21: ['ng', ''], 22: ['', 'j'], 23: ['', 'ch'], 24: ['', 'k'], 25: ['', 't'], 26: ['', 'p'], 27: ['', ''],
};
const PALATAL:Readonly<Record<number, readonly [Tail, Sound]>> = { 7: ['', 'j'], 25: ['', 'ch'], 13: ['l', 'ch'] };   // 해돋이

// 앞 받침과 이번 첫소리가 만나는 소리
function join(final:number, initial:number, medial:number, wordStart:boolean):[Tail, Sound] {
  const tail = FINAL[final] ?? '', plain = INITIAL[initial] ?? '', voiced = VOICED[initial] ?? plain;
  if (!final) return ['', wordStart ? plain : voiced];   // 낱말 처음은 맑게 · 홀소리 뒤는 흐리게: 가오리 カオリ · 사당 サダン
  if (initial === IEUNG) return [...((medial === I_VOWEL ? PALATAL[final] : undefined) ?? CARRY[final] ?? [tail, ''] as const)];
  if (initial === R) {
    if (tail === 'm' || tail === 'ng') return [tail, 'n'];   // 금릉 クムヌン · 청량리 チョンニャンニ
    if (tail === 'k') return ['ng', 'n'];   // 독립문 トンニンムン
    if (tail === 'p') return ['m', 'n'];   // 왕십리 ワンシムニ
    return [tail, 'r'];   // 신림 シンリム · 월롱 ウォルロン
  }
  if (initial === N || initial === M) {
    if (tail === 'k') return ['ng', plain];   // 북문 プンムン
    if (tail === 'p') return [initial === M ? 'n' : 'm', plain];   // 국제업무지구 …オンムジグ
    if (tail === 't') return ['n', plain];
    return [tail, plain];
  }
  if (initial === H) {
    if (tail === 'k') return ['', 'k'];   // 북한산 プカンサン · 국회 ククェ
    if (tail === 'p') return ['', 'p'];
    return [tail, 'h'];
  }
  if (tail === 'm' && plain === 'p') return ['n', voiced];   // 남부 ナンブ · 김포 キンポ
  if (tail === 'n' || tail === 'm' || tail === 'ng') return [tail, voiced];   // 상봉 サンボン · 남구로 ナムグロ
  if (tail === 'l') return [tail, initial === D && medial !== AE_VOWEL || initial === J ? plain : voiced];   // 길동 キルトン · 을지로 ウルチロ / 월곡 ウォルゴク · 서울대 ソウルデ
  if (tail === 'k' && (plain === 'k' || plain === 'p' || initial === S)) return ['t', plain];   // 덕계 トッケ · 녹번 ノッポン · 독산 トッサン
  if (tail === 'p' && plain === 'k') return ['t', plain];   // 입구 イック · 압구정 アックジョン
  return [tail, plain];   // 막힌 받침 뒤는 맑게: 덕정 トクチョン · 답십리 タプ…
}

// 첫소리 + 가운뎃소리(21 · 유니코드 차례) → 가타카나
function syllable(sound:Sound, medial:number, wordStart:boolean):string {
  const line = ROWS[sound], bare = sound === '', soft = sound === 'ch' || sound === 'j';   // ㅈ · ㅊ 은 ㅑ ㅕ ㅛ ㅠ 가 ㅏ ㅓ ㅗ ㅜ 와 같은 소리
  const small = (plain:string, letter:string, full:string) => { if (bare) return full; return soft ? plain : line.yoon + letter; };
  const glide = (letter:string, full:string) => bare ? full : line.glide + letter;
  switch (medial) {
    case 0: return line.a;
    case 1: case 5: return line.e;
    case 2: return small(line.a, 'ャ', 'ヤ');
    case 3: case 7: return bare ? 'イェ' : line.e;   // 예술 イェスル · 계양 ケヤン · 혜화 ヘファ
    case 4: case 8: return line.o;
    case 6: case 12: return small(line.o, 'ョ', 'ヨ');
    case 9: return soft ? `${line.glide}ア` : glide('ァ', 'ワ');   // 과천 クァチョン · 가좌 カジュア
    case 10: case 11: case 15: return glide('ェ', 'ウェ');   // 회기 フェギ · 퇴계원 トェゲウォン
    case 13: case 18: return line.u;
    case 14: return glide('ォ', 'ウォ');   // 인덕원 インドグォン
    case 16: return glide('ィ', 'ウィ');
    case 17: return small(line.u, 'ュ', 'ユ');
    case UI_VOWEL: return bare && wordStart ? 'ウィ' : line.i;   // 의왕 ウィワン · 여의도 ヨイド
    default: return line.i;
  }
}

// 역 이름표가 소리가 아니라 원래 말대로 적은 외래어 — 표에 나온 말만(고속터미널 コソクターミナル · 올림픽공원 オリンピックゴンウォン). 표에 없는 외래어는 더하지 않는다
const LOANS:Readonly<Record<string, string>> = { 디지털: 'デジタル', 미디어: 'メディア', 시티: 'シティ', 터미널: 'ターミナル', 올림픽: 'オリンピック', 월드컵: 'ワールドカップ', 센트럴: 'セントラル',
  테크노: 'テクノ', 파크: 'パーク', 캠퍼스: 'キャンパス', 벤처: 'ベンチャー', 에버랜드: 'エバーランド' };
const PIECES = new RegExp(`${Object.keys(LOANS).join('|')}|[^]`, 'gu');

const FIRST = 0xac00, COUNT = 11172;
// 한글 음절만 가타카나로, 숫자 · 로마자 · 기호 · 띄어쓰기는 그대로: 테헤란로13길 → テヘランロ 13ギル. 로마자의 붙임표 자리(강남역-점)는 붙여 쓴다
export function katakanaKorean(text:string):string {
  if (!hasHangul(text)) return text;
  const pieces:string[] = [];
  let final = 0, wordStart = true;
  for (const char of spaceOut(text).match(PIECES) ?? []) {
    const loan = LOANS[char];
    if (loan) { pieces.push(TAIL_KANA[FINAL[final] ?? ''], loan); final = 0; wordStart = false; continue; }
    const offset = (char.codePointAt(0) ?? 0) - FIRST;
    if (offset < 0 || offset >= COUNT) {
      if (final) pieces.push(TAIL_KANA[FINAL[final] ?? '']);
      if (char !== JOINT) pieces.push(char === '·' ? '・' : char);   // 전대·에버랜드 チョンデ・エバーランド
      final = 0; wordStart = char !== JOINT;   // 숫자 뒤 단위는 낱말 처음이 아니다: 종로3가 …3ガ
      continue;
    }
    const initial = Math.floor(offset / 588), medial = Math.floor((offset % 588) / 28);
    const [tail, sound] = join(final, initial, medial, wordStart);
    if (char === '스' && FINAL[final] === 'k') pieces.push('ック');   // 킨텍스 キンテックス
    else pieces.push(TAIL_KANA[tail]);
    pieces.push(syllable(sound, medial, wordStart));
    final = offset % 28; wordStart = false;
  }
  if (final) pieces.push(TAIL_KANA[FINAL[final] ?? '']);
  return pieces.join('');
}

// 길 이름: 가지 글자(명동8나길)를 띄우지 않는다 → ミョンドン 8ナギル. 그 밖은 위와 같다(테헤란로13길 → テヘランロ 13ギル)
export const katakanaRoad = (name:string):string => katakanaKorean(name.replace(/(\d)([가-힣]길)/g, `$1${JOINT}$2`));
