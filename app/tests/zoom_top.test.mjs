// 개발자 줌 칸 자리: 서 있는 단추 · 막대 바로 아래. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { zoomChipTop } from '../src/components/zoomTop.ts';

const base = { firstRow: 59, heading: false, coasterBarBottom: null, ride: 'none', share: false, twoRows: false };

test('평소 · 방향 단추(걷는 중은 메뉴 · 끝내기 · 공유 아래 한 칸 더)', () => {
  assert.equal(zoomChipTop(base), 59 + 104);
  assert.equal(zoomChipTop({ ...base, heading: true }), 59 + 156);
  assert.equal(zoomChipTop({ ...base, heading: true, ride: 'walking' }), 59 + 208);
});

test('타고 가기: 공유 단추 유무에 따라 · 도착하면 메뉴 아래', () => {
  assert.equal(zoomChipTop({ ...base, ride: 'walking', share: true }), 59 + 156);
  assert.equal(zoomChipTop({ ...base, ride: 'walking' }), 59 + 104);
  assert.equal(zoomChipTop({ ...base, ride: 'arrived' }), 59 + 52);
});

test('작은 화면 두 줄: 공유가 끝내기 옆이라 한 칸 위', () => {
  assert.equal(zoomChipTop({ ...base, twoRows: true, ride: 'walking', share: true }), 59 + 104);
  assert.equal(zoomChipTop({ ...base, twoRows: true, ride: 'walking', heading: true, share: true }), 59 + 156);
  assert.equal(zoomChipTop({ ...base, twoRows: true, heading: true }), 59 + 156);
});

test('롤코: 위 막대 아래 8', () => {
  assert.equal(zoomChipTop({ ...base, coasterBarBottom: 116 }), 124);
});
