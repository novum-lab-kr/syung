import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { katakanaKorean, katakanaRoad } from '../web/lib/katakana.mts';
import { setLang, setPublicWords } from '../web/i18n/index.mts';
import { addressLabel, busLabel, nameReader, placeLabel, placeWords } from '../web/lib/place-name.mts';
import { isRomanized, latinBaseFeatures, latinPlaceLabel } from '../web/lib/romanize.mts';

const names = JSON.parse(readFileSync(new URL('../web/i18n/names/ja.json', import.meta.url), 'utf8'));
// 이름이 바뀐 역은 표의 열쇠가 옛 이름 · 값이 새 이름의 표기다(총신대입구 → イス) — 새 이름으로 읽어 견준다
const { stationAliases } = JSON.parse(readFileSync(new URL('../web/i18n/live/ja.json', import.meta.url), 'utf8'));
const newNames = Object.fromEntries(Object.entries(stationAliases).map(([now, old]) => [old, now]));
const inJapanese = run => { setLang('ja'); setPublicWords(names, null); try { run(); } finally { setPublicWords(null, null); setLang('ko'); } };
const eachIs = (table, turn = katakanaKorean) => { for (const [ko, kana] of Object.entries(table)) assert.equal(turn(ko), kana, ko); };
const official = ko => names.stations[ko];
// 역 이름표에 있는 이름으로만 규칙을 본다 — 기대 값도 표에서 읽는다
const likeTable = list => { for (const ko of list) { assert.ok(official(ko), `${ko} 이 표에 없다`); assert.equal(katakanaKorean(ko), official(ko), ko); } };

test('첫소리: 낱말 처음은 맑게 · 홀소리와 ㄴ ㅁ ㅇ 뒤는 흐리게', () => {
  likeTable(['강남', '장암', '가오리', '도봉', '부천', '사당', '상봉', '남구로', '안국', '까치산', '뚝섬']);
});
test('받침: ㄱ ク · ㅁ ム · ㅂ プ · ㄹ ル, 막힌 받침 뒤는 맑게 · ㄱ+ㄱ/ㅂ/ㅅ 와 ㅂ+ㄱ 은 ッ', () => {
  likeTable(['덕정', '합정', '당곡', '덕계', '독산', '녹번', '압구정', '건대입구', '길동', '을지로입구', '월곡', '서울대입구', '남부터미널', '김포공항']);
});
test('이어지는 소리: 받침 넘기기 · 콧소리 되기 · ㅎ', () => {
  likeTable(['검암', '백운', '안암', '연신내', '독립문', '금릉', '청량리', '왕십리', '신림', '월롱', '북한산보국문', '국제업무지구', '신흥']);
});
test('겹홀소리: 화 · 과 · 회 · 원 · 의 · 여', () => {
  likeTable(['화곡', '과천', '회기', '인덕원', '신원', '의왕', '여의도', '가좌', '혜화', '예술회관', '퇴계원']);
});

test('역 이름표 전체와 일치율이 떨어지지 않는다(가타카나로만 적힌 이름)', () => {
  const squeeze = text => text.replace(/[・\s]/g, '');
  const rows = Object.entries(names.stations).map(([ko, kana]) => [newNames[ko] ?? ko, kana].map(text => text.replace(/\([^)]*\)$/, ''))).filter(([, kana]) => /^[ァ-ヺー・]+$/.test(kana));
  const same = rows.filter(([ko, kana]) => squeeze(katakanaKorean(ko)) === squeeze(kana)).length;
  assert.ok(rows.length > 600);
  assert.ok(same / rows.length >= .91, `${same}/${rows.length}`);
});

test('숫자 · 로마자 · 띄어쓰기 · 길 이름', () => {
  eachIs({ 'GS25홍대솔래길점': 'GS25 ホンデソルレギルジョム', '전대·에버랜드': 'チョンデ・エバーランド', 'ABC Mart': 'ABC Mart', '남대문로 5가': 'ナムデムンロ 5ガ' });
  eachIs({ 테헤란로13길: 'テヘランロ 13ギル', 명동8나길: 'ミョンドン 8ナギル', 퇴계로: 'トェゲロ' }, katakanaRoad);
});
test('한글 음절 11172자가 모두 가타카나가 된다', () => {
  for (let code = 0xac00; code < 0xd7a4; code++) { const char = String.fromCharCode(code); assert.match(katakanaKorean(char), /^[ァ-ヺー]+$/, char); }
});

test('일본어 화면: 역 이름표가 먼저 · 없으면 가타카나, 원문은 옆에', () => {
  inJapanese(() => {
    assert.equal(placeLabel('강남역'), official('강남'));
    assert.deepEqual(placeWords('동산약국'), { main: 'トンサニャックク', ko: '동산약국' });
    assert.equal(busLabel('65남양주'), '65 ナミャンジュ');
    assert.equal(busLabel('마포08'), 'マポ 08');
    assert.equal(busLabel('서울07'), 'ソウル 07');
    assert.equal(addressLabel('테헤란로13길'), 'テヘランロ 13ギル');
  });
  for (const code of ['en', 'zh-Hans', 'zh-Hant']) { setLang(code); assert.equal(placeLabel('동산약국'), 'Dongsanyakguk', code); }
  setLang('ko');
  assert.equal(placeLabel('동산약국'), '동산약국');
});

test('지도 이름(일본어): name:ja → 뜻을 옮긴 영어 → 가타카나. 소리만 적은 로마자는 쓰지 않는다', () => {
  assert.ok(isRomanized('퇴계로41길', 'Toegye-ro 41-gil'));
  assert.ok(isRomanized('배양리', 'Baeyang-ri'));
  assert.ok(!isRomanized('하얏트호텔', 'Hyatt Hotel'));
  assert.ok(!isRomanized('사직동주민센터', 'Sajik-dong Community Center'));
  assert.ok(!isRomanized('수성동계곡', 'Suseong-dong Valley'));
  const keys = ['name:ja', 'name:en', 'name:latin'];
  inJapanese(() => {
    const label = (properties, road = false) => latinPlaceLabel(properties, keys, nameReader(), road);
    assert.equal(label({ name: '삼일대로', 'name:ja': '三一大路', 'name:en': 'Samil-daero' }, true), '三一大路');
    assert.equal(label({ name: '퇴계로41길', 'name:en': 'Toegye-ro 41-gil' }, true), 'トェゲロ 41ギル');
    assert.equal(label({ name: '경부고속도로', 'name:en': 'Gyeongbu Expressway' }, true), katakanaRoad('경부고속도로'));
    assert.equal(label({ name: '하얏트호텔', 'name:en': 'Hyatt Hotel' }), 'Hyatt Hotel');
    assert.equal(label({ name: '서판교', 'name:ko-Latn': 'Seopangyo' }), 'ソパンギョ');
    const box = { west: 127, east: 127.2, south: 37.5, north: 37.7 };
    const found = latinBaseFeatures([{ properties: { name: '퇴계로', 'name:en': 'Toegye-ro' }, geometry: { type: 'LineString', coordinates: [[127.1, 37.6], [127.11, 37.6]] } }], 'road', box, new Map(), keys, nameReader());
    assert.deepEqual(found.map(feature => feature.properties.label), ['トェゲロ']);
  });
  assert.equal(latinPlaceLabel({ name: '퇴계로', 'name:en': 'Toegye-ro' }, ['name:en']), 'Toegye-ro');
});
