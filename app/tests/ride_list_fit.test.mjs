// 타고 가기 목록 손 스크롤 끄기 판정(2026-12-03 사용자 폰 「다시 열었을 때부터 스크롤이 막혀」 — 같은 역 갈아타기 기다리는 중).
// 목록은 이번 역을 보이는 부분 가운데로 맞춘다(RideList scrollTo). 줄 높이 합만 보고 끄면, 이번 역이 아래쪽일 때 위 역들이 화면 위로 밀려 나간 채 못 내렸다.
// 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { rideListFits } from '../src/sheets/rideListFit.ts';

const ROW = 40, NOW = 72;
// RideList 와 같은 셈: 줄 높이(이번 역만 72) · 위 여백 · 이번 역 가운데
function layout(count, focus, seen) {
  const heights = Array.from({ length: count }, (_none, order) => (order === focus ? NOW : ROW));
  const tops = heights.map((_height, order) => heights.slice(0, order).reduce((sum, height) => sum + height, 0));
  const total = heights.reduce((sum, height) => sum + height, 0);
  return { pad: Math.max(0, seen / 2 - 36), total, focusMid: tops[focus] + heights[focus] / 2, seen };
}
// 이번 역을 가운데로 맞춘 자리에서 모든 줄이 보이는 부분 안에 있나
function allShown({ pad, total, focusMid, seen }) {
  const target = Math.max(0, pad + focusMid - seen / 2);
  return target <= pad && pad + total <= target + seen;
}

test('줄 합은 들어가도 이번 역이 아래쪽이면 위 역이 밀려 나가니 스크롤을 켠다', () => {
  const view = layout(6, 4, 300);   // 갈아타기 뒤 역이 이번 역 — 줄 합 272 ≤ 300
  assert.equal(allShown(view), false);
  assert.equal(rideListFits(view), false);
});

test('이번 역이 위쪽이라 아래 역이 말풍선 뒤로 가면 스크롤을 켠다', () => {
  const view = layout(6, 0, 300);
  assert.equal(allShown(view), false);
  assert.equal(rideListFits(view), false);
});

test('역 두 개처럼 정말 다 보이면 그대로 끈다(2026-11-30 결정)', () => {
  for (const focus of [0, 1]) {
    const view = layout(2, focus, 300);
    assert.equal(allShown(view), true);
    assert.equal(rideListFits(view), true);
  }
});

test('긴 목록은 늘 켠다', () => {
  assert.equal(rideListFits(layout(20, 10, 300)), false);
});

test('어느 자리든 끈 목록은 모든 줄이 보인다', () => {
  for (const seen of [120, 200, 300, 450]) {
    for (let count = 1; count <= 12; count += 1) {
      for (let focus = 0; focus < count; focus += 1) {
        const view = layout(count, focus, seen);
        if (rideListFits(view)) assert.equal(allShown(view), true, `count ${count} focus ${focus} seen ${seen}`);
      }
    }
  }
});
