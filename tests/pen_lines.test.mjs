import test from 'node:test';
import assert from 'node:assert/strict';
import { PEN_WORLD, penPhase } from '../web/lib/pen_lines.mts';

// 줄 무늬의 자리가 중간에 접히면 지도를 미는 중 빗금 · 물결이 한 번에 튄다
test('펜 줄의 자리는 수도권 어디서나 끊기지 않고 이어진다', () => {
  const mercator = lat => .5 - Math.asinh(Math.tan(lat * Math.PI / 180)) / (2 * Math.PI), step = .001;
  for (let at = 0; at < 2000; at++) {
    const lng = 126 + at * step, lat = 36.7 + at * step;
    const from = penPhase(lng / 360 + .5, mercator(lat)), to = penPhase((lng + step) / 360 + .5, mercator(lat + step));
    assert.ok(Math.abs(to[0] - from[0] - step / 360 * PEN_WORLD) < 1e-3, `경도 ${lng}`);
    assert.ok(Math.abs(to[1] - from[1] - (mercator(lat + step) - mercator(lat)) * PEN_WORLD) < 1e-3, `위도 ${lat}`);
    assert.ok(Math.max(...from.map(Math.abs)) < 8192, '셰이더 소수 자리가 모자라지 않는 크기');
  }
});
