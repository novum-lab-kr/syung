// 지도 건물 값(web/map/building_props.mts): 높이 규칙 · 이름표 거르기 · 이름 점(2026-12-11 국토부 건물 타일)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildingHeightM, buildingBaseM, buildingLabel, buildingNamePoints, FLOOR_M } from '../web/map/building_props.mts';

test('높이: height → 층당 10 m 넘으면 층수 × 3.2 → 층수 × 3.2 → OSM render_height → 모름', () => {
  assert.equal(buildingHeightM({ height: 21.5, floors: 6 }), 21.5);
  assert.equal(buildingHeightM({ height: 120, floors: 3 }), 3 * FLOOR_M);
  assert.equal(buildingHeightM({ floors: 5 }), 5 * FLOOR_M);
  assert.equal(buildingHeightM({ height: 0, floors: 2 }), 2 * FLOOR_M);
  assert.equal(buildingHeightM({ height: 33 }), 33);
  assert.equal(buildingHeightM({ render_height: 14 }), 14);
  assert.ok(Number.isNaN(buildingHeightM({})));
  assert.equal(buildingBaseM({ render_min_height: 6 }), 6);
  assert.equal(buildingBaseM({ height: 10 }), 0);
});

test('이름표: 짧은 것 · 숫자 · 기호 · 동 번호 · 쓰임새 이름은 뺀다', () => {
  for (const name of ['.', '-', '1', '가', '101', '가동', '나동', '비동', '에이동', 'A동', '101동', '제1동', '1동', '제1호', '다세대주택', '다세대주택(8세대)', '역삼동 다세대주택', '역삼동다가구주택', '공동주택', '근린생활시설', '제2종근린생활시설', '다세대주택 및 근린생활시설', '일반음식점', '섭)', '신림동 1433-127 제1종근린생활시설 (김귀옥)', '봉천동 오피스텔', '역삼동 123 다세대주택', '신림동 1576-15', '역삼 601-12', '논현277-5', '문성로 205-2 단독주택', '신림동 92-261 (김치승)', '봉천동다가구용단독주택신축공사', '○○초등학교 증축공사', '역삼동 근린생활시설 철거공사', '논현동 164-14 제2종근린생활시설 ((주)씨머스)', '논현동 근생주택', '윤선자씨다세대주택', '제2종근린생활시설', '다세대주택(3세대)나동', '논현동Y씨주택', '강남구 역삼동 다가구주택', '역삼동741-35 근생시설', '역삼동 670-19 다가구주택 신축', 'k씨 다가구 근생주택', '역삼동 776-24 빌딩', '역삼동빌딩', '묵동 다중주택', null, 3])
    assert.equal(buildingLabel(name), null, String(name));
  for (const name of ['한신아파트', '한국전력공사', '한국자산관리공사', '중랑중학교', '역삼빌딩', "도곡1차 I'PARK", '동아불암아파트', '재현고', '라온', '(주)우리은행 신림역지점', '센트레빌 12', '스튜디오 93', '롯데캐슬 아파트', '신림동 522-3 유성빌딩', '진철주택', '피씨주택', '리츠 오피스텔 & 도시형생활주택', '역삼동', '강남빌딩', '역삼동 828-11 예지인 아파트'])
    assert.equal(buildingLabel(name), name);
  assert.equal(buildingLabel('  묵동   아이파크 '), '묵동 아이파크');
});

test('이름 점: 넓은 외곽의 가운데, 같은 이름이 가까이 여럿이면 넓은 것 하나, 범위 밖 · 쓸모없는 이름은 뺀다', () => {
  const box = { west: 126.9, east: 127.1, south: 37.4, north: 37.6 };
  const square = (lng, lat, half) => ({ type: 'Polygon', coordinates: [[[lng - half, lat - half], [lng + half, lat - half], [lng + half, lat + half], [lng - half, lat + half], [lng - half, lat - half]]] });
  const points = buildingNamePoints([
    { geometry: square(127.0, 37.5, .0002), properties: { name: '한신아파트' } },
    { geometry: square(127.0003, 37.5, .0004), properties: { name: '한신아파트' } },   // 30 m 옆 · 더 넓다 — 이것만
    { geometry: square(127.01, 37.5, .0002), properties: { name: '한신아파트' } },     // 900 m 떨어짐 — 따로
    { geometry: square(127.0, 37.51, .0002), properties: { name: '가동' } },
    { geometry: square(127.5, 37.5, .0002), properties: { name: '먼빌딩' } },
    { geometry: null, properties: { name: '빈자리' } },
  ], box, name => `[${name}]`);
  assert.equal(points.length, 2);
  const near = points.find(point => point.geometry.coordinates[0] < 127.005);
  assert.ok(Math.abs(near.geometry.coordinates[0] - 127.0003) < 1e-6 && Math.abs(near.geometry.coordinates[1] - 37.5) < 1e-6);
  assert.equal(near.properties.label, '[한신아파트]');
  assert.ok(near.properties.rank < 0, '넓을수록 작은 차례(먼저 자리를 잡는다)');
});

test('nearBox: 화면 상자 둘레 padM 미터 안의 점만', async () => {
  const { nearBox } = await import('../web/map/building_props.mts');
  const near = nearBox({ west: 127, east: 127.01, south: 37.5, north: 37.51 }, 400);
  assert.equal(near(127.005, 37.505), true, '안');
  assert.equal(near(127.01 + 300 / (111320 * Math.cos(37.505 * Math.PI / 180)), 37.505), true, '동쪽 300 m — 둘레 안');
  assert.equal(near(127.01 + 600 / (111320 * Math.cos(37.505 * Math.PI / 180)), 37.505), false, '동쪽 600 m — 밖');
  assert.equal(near(127.005, 37.5 - 500 / 111320), false, '남쪽 500 m — 밖');
});
