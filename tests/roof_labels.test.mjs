import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildingGrid, entryT, pointInRing, placeBoxes, wrapText, labelOrder, mercPerMeter, snapSchools } from '../web/city/roof_labels.mts';

// 시험 자리: 메르카토르 대신 1 = 1 m 인 평면(mpu 1)
const square = (x0, y0, size, h, low = false) => ({ ring: Float64Array.from([x0, y0, x0 + size, y0, x0 + size, y0 + size, x0, y0 + size]), x0, y0, x1: x0 + size, y1: y0 + size, h, low });
const full = () => 1;

test('pointInRing: 네모 안 · 밖', () => {
  const box = square(0, 0, 10, 5);
  assert.equal(pointInRing(box.ring, 5, 5), true);
  assert.equal(pointInRing(box.ring, 11, 5), false);
});

test('roofAt: 그 점을 담은 건물 중 가장 높은 것 · 건물 밖은 null · 높이 배율을 따른다', () => {
  const grid = new BuildingGrid(16), low = square(0, 0, 30, 10), tower = square(10, 10, 10, 60);
  grid.add(low); grid.add(tower);
  assert.equal(grid.roofAt(15, 15, full), tower);
  assert.equal(grid.roofAt(2, 2, full), low);
  assert.equal(grid.roofAt(50, 50, full), null);
  assert.equal(grid.roofAt(15, 15, fp => (fp === tower ? 0.1 : 1)), low);   // 탑이 아직 자라는 중(6 m)이면 낮은 건물(10 m) 지붕
});

test('blocked: 카메라 쪽 앞 건물이 더 높으면 가린다 · 낮거나 옆이면 안 가린다', () => {
  const grid = new BuildingGrid(16);
  grid.add(square(0, 0, 10, 10));      // 이름표가 붙은 건물(지붕 10 m)
  grid.add(square(0, -40, 10, 80));    // 카메라 쪽(남쪽 -y) 40 m 앞 80 m 탑
  grid.add(square(40, -40, 10, 80));   // 옆의 탑(광선이 안 지난다)
  const camera = [5, -400, 300];        // 남쪽 400 m · 높이 300 m
  assert.equal(grid.blocked(5, 5, 10.5, ...camera, 1, full), true);
  assert.equal(grid.blocked(5, 5, 10.5, ...camera, 1, fp => (fp.h === 80 ? 0.1 : 1)), false);   // 탑이 8 m 로 낮으면 안 가린다
  assert.equal(grid.blocked(45, 100, 0.5, 45, 400, 300, 1, full), false);   // 북쪽 카메라 — 탑은 등 뒤
});

test('blocked: 광선이 얇은 건물 모서리만 스쳐도 가린다(간격 걷기가 놓치던 것)', () => {
  const grid = new BuildingGrid(16);
  grid.add(square(0, 0, 10, 10));
  grid.add(square(4.9, -20.3, .3, 80));   // 광선(x=5) 이 0.3 m 폭 기둥을 지난다
  assert.equal(grid.blocked(5, 5, 10.5, 5, -400, 300, 1, full), true);
});

test('entryT: 선분이 테두리에 처음 들어서는 t · 안 지나면 null', () => {
  const ring = square(10, -5, 10, 1).ring;
  assert.ok(Math.abs(entryT(ring, 0, 0, 100, 0, 0, 1) - .1) < 1e-12);
  assert.equal(entryT(ring, 0, 0, 0, 100, 0, 1), null);
});

test('blocked: 제 지붕은 저를 가리지 않는다', () => {
  const grid = new BuildingGrid(16);
  grid.add(square(0, 0, 40, 30));
  assert.equal(grid.blocked(20, 20, 30.5, 20, -400, 300, 1, full), false);
});

test('placeBoxes: 먼저 온 것이 자리를 잡고 겹치는 뒤 것 · 피할 자리와 겹치는 것은 빠진다', () => {
  const boxes = [{ left: 0, top: 0, right: 50, bottom: 10 }, { left: 40, top: 5, right: 90, bottom: 15 }, { left: 100, top: 0, right: 150, bottom: 10 }, { left: 200, top: 0, right: 250, bottom: 10 }];
  assert.deepEqual(placeBoxes(boxes, [{ left: 210, top: -5, right: 220, bottom: 5 }]), [0, 2]);
});

test('wrapText: 넓이를 넘으면 띄어쓰기에서 다음 줄 · 긴 낱말은 한 줄', () => {
  const measure = text => text.length * 10;
  assert.deepEqual(wrapText('서울 중앙 우체국 본관', 60, measure), ['서울 중앙', '우체국 본관']);
  assert.deepEqual(wrapText('롯데월드타워앤드롯데월드몰', 60, measure), ['롯데월드타워앤드롯데월드몰']);
});

test('labelOrder: 큰 곳 → 가게 → 건물, 같은 묶음은 전에 보이던 것 → rank', () => {
  const items = [
    { kind: 'bld', rank: -900, id: 'b1' }, { kind: 'shop', rank: 5, id: 's1' }, { kind: 'shop', rank: 1, id: 's2' }, { kind: 'poi', rank: 3, id: 'p1' }, { kind: 'shop', rank: 9, id: 's3' },
  ];
  assert.deepEqual([...items].sort(labelOrder(new Set(['s3']))).map(item => item.id), ['p1', 's3', 's2', 's1', 'b1']);
});

test('mercPerMeter: 서울 위도에서 1 m 의 메르카토르 길이', () => {
  assert.ok(Math.abs(1 / mercPerMeter(37.5) - 40075016.686 * Math.cos(37.5 * Math.PI / 180)) < 1e-3);
});

test('snapSchools: 학교 큰 곳 이름은 가까운 같은 이름 건물 자리(지붕)로 옮기고 그 건물 이름표는 뺀다', () => {
  const list = [
    { kind: 'poi', text: '서울난우초등학교', x: 0, y: 0, school: true },     // 운동장 가운데
    { kind: 'bld', text: '서울난우초등학교', x: 120, y: 40 },               // 본관 지붕 — 이리로
    { kind: 'bld', text: '서울난우초등학교', x: 900, y: 0 },                // 먼 같은 이름(분교 등) — 그대로
    { kind: 'poi', text: '관악구청', x: 0, y: 0 },                           // 학교 아님 — 그대로
    { kind: 'bld', text: '관악구청', x: 10, y: 0 },
    { kind: 'poi', text: '신림고등학교', x: 500, y: 500, school: true },     // 같은 이름 건물 없음 — 그대로
    { kind: 'shop', text: '당곡중학교', x: 2000, y: 0, school: true },       // 차례가 낮아 가게 층으로 온 학교 점도
    { kind: 'bld', text: '당곡중학교', x: 2050, y: 30 },
  ];
  const drop = snapSchools(list, 300);
  assert.deepEqual([...drop].sort(), [1, 7]);
  assert.deepEqual([list[6].x, list[6].y], [2050, 30]);
  assert.deepEqual([list[0].x, list[0].y], [120, 40]);
  assert.deepEqual([list[3].x, list[5].x], [0, 500]);
});

test('snapSchools: 학교 점 근처 같은 이름 건물 이름표는 모두 빼고, 학교 점이 없는 학교 건물 이름도 가까운 것 중 하나만(signed — 가까이선 옥상 글자가 대신)', () => {
  const list = [
    { kind: 'shop', text: '서울난우초등학교', x: 0, y: 0, school: true },
    { kind: 'bld', text: '서울난우초등학교', x: 60, y: -70, rank: -3000 },   // 가까운 것 — 이리로
    { kind: 'bld', text: '서울난우초등학교', x: 130, y: 90, rank: -5000 },   // 80 m 넘게 떨어진 같은 학교 건물 — 전엔 따로 한 번 더 보였다
    { kind: 'bld', text: '신림고등학교', x: 1000, y: 0, rank: -900 },
    { kind: 'bld', text: '신림고등학교', x: 1100, y: 50, rank: -4000 },        // 넓은 것 — 남는다
    { kind: 'bld', text: '삼성빌딩', x: 2000, y: 0 },
    { kind: 'bld', text: '삼성빌딩', x: 2100, y: 0 },                          // 학교 아님 — 그대로
  ];
  const drop = snapSchools(list, 300);
  assert.deepEqual([...drop].sort(), [1, 2, 3]);
  assert.deepEqual([list[0].x, list[0].y, list[0].signed], [60, -70, true]);
  assert.equal(list[4].signed, true);
  assert.equal(list[5].signed, undefined);
});
