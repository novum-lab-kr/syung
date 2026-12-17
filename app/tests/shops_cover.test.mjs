// 건물 가게 목록이 길찾기 검색을 가렸다 닫히면 하던 검색 그대로(2026-12-17 PR #382 리뷰 — 출발만 돌아오고 입력하던 도착지 검색어가 사라졌다). 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { afterClose, coverByShops, heldSearch, searchOf, startsRoute } from '../src/sheets/shopsCover.ts';

const PLACE = { lat: 37.4865, lng: 127.0135, kind: 'address' };
const typing = (end, query) => ({ which: end === 'from' ? 'to' : 'from', query, fixed: { end, name: '서초동 1743-2' } });
// 시트가 걸어 둔 검색으로 가게 목록을 열고(건물 하나 더 누르고) 닫는다
function openAndClose(search) {
  const opened = coverByShops({ kind: 'journey' }, heldSearch(search, PLACE, false, null));
  return afterClose(coverByShops(opened, null), false);
}

test('출발을 정하고 도착지 검색어를 입력하다 가게 목록을 열었다 닫으면 출발 · 검색어가 그대로', () => {
  const search = typing('from', '강남');
  const back = openAndClose(search);
  assert.equal(back.kind, 'journey');
  assert.deepEqual(back.initial.place, { ...PLACE, name: '서초동 1743-2' });
  assert.deepEqual(searchOf(back.initial), search);
});

test('도착을 정하고 출발을 찾던 중이면 되돌릴 때 내 위치로 바로 찾지 않는다(검색어가 비었어도)', () => {
  for (const query of ['교대', '']) {
    const back = openAndClose(typing('to', query));
    assert.deepEqual(searchOf(back.initial), typing('to', query));
    assert.equal(startsRoute(back.initial, true), false);
  }
});

test('역 시트 · 고른 곳에서 처음 열 때는 예전처럼: 도착이면 내 위치에서 바로 · 빈 검색', () => {
  const start = { end: 'to', place: { ...PLACE, name: '교대' } };
  assert.equal(startsRoute(start, true), true);
  assert.equal(startsRoute(start, false), false);
  assert.equal(startsRoute({ ...start, end: 'from' }, true), false);
  assert.equal(searchOf(start).query, '');
});

test('정한 끝이 없거나 경로를 이미 찾았으면 되돌릴 검색이 없다 · 다른 시트를 가렸으면 길찾기를 열지 않는다', () => {
  assert.equal(heldSearch({ which: 'to', query: '강남', fixed: null }, null, false, null), null);
  assert.equal(heldSearch(typing('from', '강남'), PLACE, true, null), null);
  assert.equal(afterClose(coverByShops({ kind: 'mapPoint', at: { lat: 37.5, lng: 127 } }, null), false), null);
});
