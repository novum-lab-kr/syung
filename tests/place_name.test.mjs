// 장소 이름 병기(web/lib/place-name.mts) — 외국어 화면은 읽을 이름 + 한국어 원문 · 한국어 화면은 그대로
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { setLang, setPublicWords } from '../web/i18n/index.mts';
import { placeLabel, placeWords } from '../web/lib/place-name.mts';
import { doneSub, walkTitle } from '../web/lib/ride-along.mts';

const namesOf = code => JSON.parse(fs.readFileSync(new URL(`../web/i18n/names/${code}.json`, import.meta.url), 'utf8'));
const within = (code, run) => { setLang(code, {}); setPublicWords(namesOf(code), null); try { run(); } finally { setLang('ko'); setPublicWords(null, null); } };

test('한국어 화면은 이름 그대로 · 원문을 따로 보이지 않는다', () => {
  assert.deepEqual(placeWords('명동거리'), {main: '명동거리', ko: ''});
  assert.deepEqual(placeWords('명동', true), {main: '명동', ko: ''});
});

test('외국어 화면: 장소는 로마자 + 원문 · 한글 없는 이름은 그대로', () => within('en', () => {
  assert.deepEqual(placeWords('명동거리'), {main: 'Myeongdong-geori', ko: '명동거리'});
  assert.deepEqual(placeWords('GS25홍대솔래길점'), {main: 'GS25 Hongdaesollaegil-jeom', ko: 'GS25홍대솔래길점'});
  assert.deepEqual(placeWords('Starbucks'), {main: 'Starbucks', ko: ''});
  assert.deepEqual(placeWords(''), {main: '', ko: ''});
}));

test('우리 역은 역 이름 번역 먼저 — 역 자료의 이름 · 카카오 「명동역 4호선」 꼴', () => {
  within('en', () => {
    assert.deepEqual(placeWords('명동', true), {main: 'Myeong-dong', ko: '명동'});
    for (const name of ['명동역', '명동역 4호선', '서울역 KTX']) assert.notEqual(placeLabel(name), '', name);
    assert.equal(placeLabel('명동역'), 'Myeong-dong');
    assert.equal(placeLabel('명동역 4호선'), 'Myeong-dong');
    assert.equal(placeLabel('명동'), 'Myeongdong', '역이라고 안 했으면 동네 이름');
    assert.match(placeLabel('강남역 스타벅스'), /^Gangnamyeok /, '역 근처의 다른 곳은 역이 아니다');
  });
  within('ja', () => assert.equal(placeLabel('명동역 4호선'), namesOf('ja').stations['명동']));
});

test('타고 가기의 걷기 · 도착 글도 목적지를 읽을 이름으로', () => within('en', () => {
  assert.match(walkTitle([{type: 'walk'}], 0, '명동거리'), /Myeongdong-geori/);
  const at = new Date(2026, 11, 18, 8, 40);
  assert.match(doneSub('명동거리', at, +at - 60000), /^Myeongdong-geori · 08:40/);
}));
