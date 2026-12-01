// 서울 실시간 혼잡도 셈(web/map/crowd.mts): 점이 드는 가장 작은 영역 · 지금 + 다음 바뀌는 때 · 도착 정시 예보 · 자료 없음이면 아무것도 없음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anyInView, arrivalMs, crowdAt, crowdArriveView, crowdNowView, crowdPlaces, labelPoint, paintedBoxes, pickedPlace } from '../web/map/crowd.mts';

const square = (west, south, east, north) => [[west, south], [east, south], [east, north], [west, north], [west, south]];
const place = (code, name, areaM2, level, coordinates, forecast = []) => ({ type: 'Feature',
  properties: { code, name, category: '관광특구', areaM2, level, message: '안내', updatedAt: '2026-12-01T17:15:00+09:00', forecast }, geometry: { type: 'Polygon', coordinates } });
const forecast = [{ time: '2026-12-01T18:00:00+09:00', level: 1 }, { time: '2026-12-01T19:00:00+09:00', level: 2 }, { time: '2026-12-01T20:00:00+09:00', level: 0 }];
const body = { ok: true, fetchedAt: '2026-12-01T17:20:00+09:00', levels: ['여유', '보통', '약간 붐빔', '붐빔'], type: 'FeatureCollection', features: [
  place('POI009', '광화문·덕수궁', 900000, 1, [square(126.9, 37.5, 127.0, 37.6)], forecast),
  place('POI100', '시의회 앞', 20000, 3, [square(126.97, 37.56, 126.98, 37.57)]),
  // 구멍이 있는 영역(북서울꿈의숲처럼): 구멍 안은 밖
  place('POI096', '꿈의숲', 50000, 2, [square(127.1, 37.6, 127.2, 37.7), square(127.14, 37.64, 127.16, 37.66)]),
] };

test('겹치면 점이 드는 가장 작은 영역 · 구멍 안 · 밖이면 null', () => {
  assert.equal(crowdAt(body, 37.565, 126.975)?.name, '시의회 앞');
  assert.equal(crowdAt(body, 37.52, 126.95)?.name, '광화문·덕수궁');
  assert.equal(crowdAt(body, 37.62, 127.12)?.name, '꿈의숲');
  assert.equal(crowdAt(body, 37.65, 127.15), null);
  assert.equal(crowdAt(body, 37.0, 126.0), null);
});

test('자료 없음(ok:false · 빈 · 깨진 단계)이면 아무 곳도 없다', () => {
  assert.equal(crowdAt({ ...body, ok: false }, 37.52, 126.95), null);
  assert.equal(crowdAt(null, 37.52, 126.95), null);
  assert.deepEqual(crowdPlaces({ ...body, features: [place('X', '이상', 1, 7, [square(0, 0, 1, 1)])] }), []);
  // 좌표 모양이 깨진 곳은 뺀다(숫자 아님 · 고리 점 모자람 · 빈 목록)
  for (const coordinates of [[[['a', 1], [1, 1], [1, 0], ['a', 1]]], [[[0, 0], [1, 1], [0, 0]]], [], null]) assert.deepEqual(crowdPlaces({ ...body, features: [place('Y', '깨짐', 1, 2, coordinates)] }), []);
});

test('지금 + 다음 바뀌는 때 · 바뀌지 않으면 지금만', () => {
  assert.deepEqual(crowdNowView(crowdAt(body, 37.52, 126.95)), { level: 1, name: '광화문·덕수궁', levelName: '보통', next: '19시부터 약간 붐빔' });
  assert.deepEqual(crowdNowView(crowdAt(body, 37.565, 126.975)), { level: 3, name: '시의회 앞', levelName: '붐빔', next: '' });
  assert.equal(crowdNowView(null), null);
});

test('도착 시각을 가까운 정시로 맞춘 예보 · 지금 시는 지금 단계 · 예보 밖은 null', () => {
  const at = text => Date.parse(text);
  const spot = crowdAt(body, 37.52, 126.95);
  assert.deepEqual(crowdArriveView(spot, at('2026-12-01T18:40:00+09:00')), { level: 2, hour: 19, name: '광화문·덕수궁', levelName: '약간 붐빔' });
  assert.equal(crowdArriveView(spot, at('2026-12-01T18:20:00+09:00'))?.levelName, '보통');
  assert.equal(crowdArriveView(spot, at('2026-12-01T17:25:00+09:00'))?.levelName, '보통');   // 17시 — 집계 시각과 같은 시
  assert.equal(crowdArriveView(spot, at('2026-12-01T23:10:00+09:00')), null);
});

test('길찾기 도착 시각: 한국 날짜 + HH:MM · 자정을 넘으면 다음 날', () => {
  const base = new Date('2026-12-01T17:10:00+09:00');
  assert.equal(arrivalMs(base, '17:17', '17:58'), Date.parse('2026-12-01T17:58:00+09:00'));
  assert.equal(arrivalMs(new Date('2026-12-01T23:40:00+09:00'), '23:45', '00:20'), Date.parse('2026-12-02T00:20:00+09:00'));
  assert.equal(arrivalMs(new Date('2026-12-01T23:58:00+09:00'), '00:05', '00:40'), Date.parse('2026-12-02T00:40:00+09:00'));
  assert.ok(Number.isNaN(arrivalMs(base, '17:17', '도착')));
});

test('이름표 자리는 영역 안의 한 점(구멍 · ㄷ 모양이어도 안쪽)', () => {
  const [lng, lat] = labelPoint({ type: 'Polygon', coordinates: [square(127.1, 37.6, 127.2, 37.7), square(127.14, 37.64, 127.16, 37.66)] });
  assert.ok(crowdAt({ ...body, features: [body.features[2]] }, lat, lng));
  const cup = { type: 'Polygon', coordinates: [[[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]]] };
  const [x, y] = labelPoint(cup);
  assert.ok(crowdAt({ ...body, features: [place('C', 'ㄷ', 1, 2, cup.coordinates)] }, y, x));
  assert.equal(labelPoint({ type: 'Polygon', coordinates: [] }), null);
});

test('범례: 칠한 영역(약간 붐빔 · 붐빔)이 화면 상자와 겹칠 때만', () => {
  const boxes = paintedBoxes(body);
  // 보통(광화문·덕수궁)은 칠하지 않아 상자에 없다 — 시의회 앞 · 꿈의숲 둘
  assert.deepEqual(boxes, [[126.97, 37.56, 126.98, 37.57], [127.1, 37.6, 127.2, 37.7]]);
  assert.equal(anyInView(boxes, [126.9, 37.5, 126.96, 37.55]), false);   // 광화문·덕수궁 안쪽만 보일 때(보통만) — 숨김
  assert.equal(anyInView(boxes, [126.975, 37.565, 127.0, 37.6]), true);   // 시의회 앞이 걸침
  assert.equal(anyInView(boxes, [127.19, 37.69, 127.3, 37.8]), true);   // 꿈의숲 모서리
  assert.deepEqual(paintedBoxes({ ...body, ok: false }), []);
  assert.deepEqual(paintedBoxes(null), []);
});

test('누른 자리: 칠한 영역 중 가장 작은 곳(코드로 응답에서) · 칠하지 않은 곳 · 자료 없음은 null', () => {
  assert.equal(pickedPlace(body, [{ code: 'POI096', size: 50000 }, { code: 'POI100', size: 20000 }])?.name, '시의회 앞');
  assert.deepEqual(crowdNowView(pickedPlace(body, [{ code: 'POI100', size: 20000 }])), { level: 3, name: '시의회 앞', levelName: '붐빔', next: '' });
  assert.equal(pickedPlace(body, [{ code: 'POI009', size: 900000 }]), null);
  assert.equal(pickedPlace(body, []), null);
  assert.equal(pickedPlace(null, [{ code: 'POI100', size: 20000 }]), null);
});
