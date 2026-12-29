// 개발자 줌 칸의 값: 소수 한 자리 · 보이는 글이 바뀔 때만 알린다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { noteZoom, subscribeZoom, zoomLabel } from '../src/map/zoomNow.ts';

test('보이는 글이 바뀔 때만 알리고, 그만 들으면 알리지 않는다', () => {
  assert.equal(zoomLabel(), null);
  const seen = [];
  const stop = subscribeZoom(() => seen.push(zoomLabel()));
  for (const zoom of [15.5, 15.52, 15.54, 15.6, 15.61, 16]) noteZoom(zoom);
  assert.deepEqual(seen, ['15.5', '15.6', '16.0']);
  stop();
  noteZoom(12);
  assert.equal(seen.length, 3);
  assert.equal(zoomLabel(), '12.0');
});
