// 길찾기 시트에서 지도 길게 누름(2026-12-13 사용자 「출발로 하고 다시 도착지를 … 했는데 출발지가 내위치로 바뀌네?」 · 웹 #352 와 같은 규칙):
// 경로를 찾기 전 · 한쪽이 정해진 검색이면 그 끝은 두고 반대쪽 단추 하나, 아니면 지금처럼 출발 · 도착 둘 다 묻는 시트. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';

const { pressedOther } = await import('../src/sheets/journeyPress.ts');

test('출발이 정해진 검색에서 길게 누르면 도착 단추 하나(출발은 그대로)', () => {
  assert.equal(pressedOther('from', false), 'to');
});

test('도착이 정해진 검색에서 길게 누르면 출발 단추 하나(도착은 그대로)', () => {
  assert.equal(pressedOther('to', false), 'from');
});

test('정해진 쪽이 없거나 경로를 찾은 뒤(결과 · 찾는 중 · 실패)면 시트가 받지 않는다 — 지난 길찾기를 접고 둘 다 묻는다', () => {
  assert.equal(pressedOther(null, false), null);
  assert.equal(pressedOther('from', true), null);
  assert.equal(pressedOther('to', true), null);
});
