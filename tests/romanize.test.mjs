// 외국어 화면 가게 · 건물 이름표의 한글 → 로마자(web/lib/romanize.mts — 국어의 로마자 표기법 간단판)
import test from 'node:test';
import assert from 'node:assert/strict';
import { romanizeKorean, latinPlaceLabel, hasHangul } from '../web/lib/romanize.mts';

test('한글 음절을 소리대로 옮기고 낱말 첫 글자를 대문자로', () => {
  assert.equal(romanizeKorean('김밥천국'), 'Gimbapcheonguk');
  assert.equal(romanizeKorean('홍대 놀이터'), 'Hongdae Noriteo');
  assert.equal(romanizeKorean('스타벅스 강남역점'), 'Seutabeokseu Gangnamyeokjeom');
  assert.equal(romanizeKorean('명달공원'), 'Myeongdalgongwon');
});

test('받침 이어 읽기 · ㄹㄹ · 비음화', () => {
  assert.equal(romanizeKorean('한국어'), 'Hangugeo');
  assert.equal(romanizeKorean('종로'), 'Jongno');
  assert.equal(romanizeKorean('신라호텔'), 'Sillahotel');
  assert.equal(romanizeKorean('국물'), 'Gungmul');
  assert.equal(romanizeKorean('백로'), 'Baengno');
  assert.equal(romanizeKorean('닭이'), 'Dalgi');
  assert.equal(romanizeKorean('별내'), 'Byeollae');
  assert.equal(romanizeKorean('설날'), 'Seollal');
  assert.equal(romanizeKorean('좋아'), 'Joa');
});

test('한글이 아닌 글자는 그대로 · 섞인 이름도', () => {
  assert.equal(romanizeKorean('GS25'), 'GS25');
  assert.equal(romanizeKorean('GS25 목동점'), 'GS25 Mokdongjeom');
  assert.equal(romanizeKorean('팅크(tinc)'), 'Tingkeu(tinc)');
  assert.equal(romanizeKorean('논현1동 주민센터'), 'Nonhyeon1dong Juminsenteo');
  assert.equal(romanizeKorean('e편한세상'), 'epyeonhansesang');
  assert.equal(romanizeKorean('iPhone 매장'), 'iPhone Maejang');
  assert.equal(romanizeKorean('(주)감성타코'), '(Ju)gamseongtako');
  assert.equal(hasHangul('Starbucks'), false);
});

test('이름표 글: 화면 언어 칸 → 영어 · 로마자 → OSM 로마자 이름 → 원래 이름을 옮겨서', () => {
  const keys = ['name:en', 'name:latin'];
  assert.equal(latinPlaceLabel({ name: '스타벅스', 'name:en': 'Starbucks' }, keys), 'Starbucks');
  assert.equal(latinPlaceLabel({ name: 'CU', 'name:latin': 'CU' }, keys), 'CU');
  assert.equal(latinPlaceLabel({ name: '도곡중학교', 'name:ko-Latn': 'Dogokjunghakgyo' }, keys), 'Dogokjunghakgyo');
  assert.equal(latinPlaceLabel({ name: '올바른 스시' }, keys), 'Olbareun Seusi');
  assert.equal(latinPlaceLabel({ name: '라멘', 'name:ja': 'ラーメン' }, ['name:ja', ...keys]), 'ラーメン');
  assert.equal(latinPlaceLabel({ name: '  ' }, keys), null);
  assert.equal(latinPlaceLabel({}, keys), null);
});
