// 외국어 화면 가게 · 건물 이름표의 한글 → 로마자(web/lib/romanize.mts — 국어의 로마자 표기법 간단판)
import test from 'node:test';
import assert from 'node:assert/strict';
import { romanizeKorean, latinPlaceLabel, hasHangul, latinPoiFeatures } from '../web/lib/romanize.mts';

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
  assert.equal(romanizeKorean('해돋이공원'), 'Haedojigongwon');
  assert.equal(romanizeKorean('같이'), 'Gachi');
  assert.equal(romanizeKorean('받아'), 'Bada');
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

const BOX = { west: 126, east: 128, south: 37, north: 38 };
const poi = (properties, id, coordinates = [127, 37.5]) => ({ id, geometry: { type: 'Point', coordinates }, properties });

test('외국어 이름표 자료: 타일 사본만 거르고 다르게 보일 피처는 남긴다', () => {
  const parking = { name: '목동점', class: 'parking', subclass: 'parking', rank: 5 };
  const shop = { name: '목동점', class: 'shop', subclass: 'convenience', rank: 3 };
  const withoutId = latinPoiFeatures([poi(parking), poi(shop), poi(shop)], ['name:en'], BOX, new Map());
  assert.deepEqual(withoutId.map(feature => feature.properties.class), ['parking', 'shop']);
  const withId = latinPoiFeatures([poi(parking, 1), poi(shop, 2), poi(shop, 2, [127.000001, 37.5])], ['name:en'], BOX, new Map());
  assert.deepEqual(withId.map(feature => feature.properties.class), ['parking', 'shop']);
  assert.deepEqual(withId[1].properties, { name: '목동점', label: 'Mokdongjeom', class: 'shop', subclass: 'convenience', rank: 3 });
  assert.equal(withId[1].id, 2);   // (지도 가게 층이 번호로 거른다 — map/shops.mts showOsmShops)
  assert.equal('id' in withoutId[0], false);
  assert.equal(latinPoiFeatures([poi(shop, 3, [130, 37.5])], [], BOX, new Map()).length, 0);
});

test('외국어 이름표 자료: 번역명만 바뀌어도 보낼 자료가 달라진다', () => {
  const labels = new Map();
  const first = latinPoiFeatures([poi({ name: '김밥천국', class: 'fast_food', rank: 2 }, 7)], ['name:en'], BOX, labels);
  const second = latinPoiFeatures([poi({ name: '김밥천국', 'name:en': 'Gimbap Heaven', class: 'fast_food', rank: 2 }, 7)], ['name:en'], BOX, labels);
  assert.equal(first[0].properties.label, 'Gimbapcheonguk');
  assert.equal(second[0].properties.label, 'Gimbap Heaven');
  assert.notEqual(JSON.stringify(first), JSON.stringify(second));
});
