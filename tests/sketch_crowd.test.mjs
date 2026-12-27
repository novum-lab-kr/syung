import test from 'node:test';
import assert from 'node:assert/strict';
import { hatchCrowd } from '../web/modes/sketch/labels.mts';

function crowdMap() {
  const paint = { 'fill-opacity': .3 }, images = new Set();
  return { paint, getLayer: () => ({}), getPaintProperty: (id, name) => paint[name], hasImage: id => images.has(id), addImage: id => images.add(id),
    setPaintProperty(id, name, value) { if (value === undefined) delete paint[name]; else paint[name] = value } };
}

test('펜 모드를 끄면 혼잡도 빗금과 투명도가 원래대로 돌아온다', () => {
  const map = crowdMap();
  hatchCrowd(map, true); assert.ok(map.paint['fill-pattern']); assert.notEqual(map.paint['fill-opacity'], .3);
  hatchCrowd(map, false); assert.deepEqual(map.paint, { 'fill-opacity': .3 });
});

test('혼잡도 층이 투명도를 먼저 되돌려도 빗금을 지우고 새 투명도는 건드리지 않는다', () => {
  const map = crowdMap();
  hatchCrowd(map, true); map.paint['fill-opacity'] = .45;
  hatchCrowd(map, false); assert.deepEqual(map.paint, { 'fill-opacity': .45 });
});
