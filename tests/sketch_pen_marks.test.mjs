import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPenMarks, scribbleLine, walkDots } from '../web/modes/sketch/pen_marks.mts';
import { setShaderLook, styledShaders } from '../web/lib/shader_look.mts';
import { restyle } from '../web/modes/sketch/strokes.mts';

const width = wide => ['interpolate', ['linear'], ['zoom'], 10, wide, 16, wide * 2];
function fakeMap() {
  const heard = {}, images = new Map();
  const layers = [
    { id: 'journey-ride', type: 'line', source: 'journey', layout: {}, paint: { 'line-width': width(4), 'line-color': ['get', 'color'] } },
    { id: 'journey-walk', type: 'line', source: 'journey', layout: {}, paint: { 'line-width': width(3) } },
    { id: 'journey-ends', type: 'circle', source: 'journey', filter: ['==', ['get', 'kind'], 'start'], layout: {}, paint: { 'circle-radius': 8, 'circle-stroke-width': 3 } },
    { id: 'top', type: 'line', source: 'journey', layout: {}, paint: {} },
  ];
  const find = id => layers.find(layer => layer.id === id);
  const put = (bag, name, value) => { if (value === undefined) delete bag[name]; else bag[name] = value };
  const insert = (layer, before) => layers.splice(before ? layers.indexOf(find(before)) : layers.length, 0, layer);
  return { layers, heard, images, find, on: (name, run) => { heard[name] = run }, setMissingStyleImageResolver: run => { heard.missing = run },
    getLayer: find, getLayersOrder: () => layers.map(layer => layer.id), getFilter: id => find(id).filter, setFilter: (id, filter) => { find(id).filter = filter },
    getPaintProperty: (id, name) => find(id).paint[name], setPaintProperty: (id, name, value) => put(find(id).paint, name, value),
    getLayoutProperty: (id, name) => find(id).layout[name], setLayoutProperty: (id, name, value) => put(find(id).layout, name, value),
    addLayer: insert, removeLayer: id => layers.splice(layers.indexOf(find(id)), 1), moveLayer: (id, before) => { const [layer] = layers.splice(layers.indexOf(find(id)), 1); insert(layer, before) },
    hasImage: id => images.has(id), addImage: (id, image) => images.set(id, image), removeImage: id => images.delete(id), getImage: id => images.get(id) };
}

test('색 펜을 켜면 길찾기 선 · 점이 펜 그림이 되고, 주인이 바꾼 것을 따라가고, 끄면 원래대로 돌아온다', async () => {
  const map = fakeMap(), before = structuredClone(map.layers);
  applyPenMarks(map, { on: true, theme: 'light' });
  assert.equal(map.find('journey-walk').paint['line-pattern'], 'pen-mark-walk-light');
  assert.equal(map.find('journey-ends').paint['circle-radius'], 0);
  assert.deepEqual(map.getLayersOrder(), ['journey-ride', 'journey-walk', 'journey-ends', 'journey-ends-pen', 'top']);
  assert.deepEqual(map.find('journey-ends-pen').filter, before[2].filter);

  await map.heard.missing('pen-mark-walk-light'); await map.heard.missing('other');
  assert.deepEqual([...map.images.keys()], ['pen-mark-walk-light']);

  const wide = structuredClone(map.find('journey-walk').paint['line-width']);
  map.setLayoutProperty('journey-ends', 'visibility', 'none'); map.setPaintProperty('journey-ends', 'circle-opacity', .3); map.heard.styledata();
  assert.equal(map.find('journey-ends-pen').layout.visibility, 'none'); assert.equal(map.find('journey-ends-pen').paint['icon-opacity'], .3);
  assert.deepEqual(map.find('journey-walk').paint['line-width'], wide, '여러 번 맞춰도 폭이 자꾸 커지지 않는다');

  applyPenMarks(map, { on: true, theme: 'dark' });
  assert.equal(map.find('journey-walk').paint['line-pattern'], 'pen-mark-walk-dark');

  map.setLayoutProperty('journey-ends', 'visibility', undefined); map.setPaintProperty('journey-ends', 'circle-opacity', undefined);
  applyPenMarks(map, { on: false, theme: 'dark' }); map.heard.styledata();
  assert.deepEqual(map.layers, before);
});

test('내 위치 점은 symbol 이 아니라 직접 그리는 층이다 — symbol 은 위치를 받을 때마다 지도를 스무 장쯤 더 그린다', () => {
  const map = fakeMap(); map.layers.splice(3, 0, { id: 'me-dot', type: 'circle', source: 'me', maxzoom: 15, layout: {}, paint: { 'circle-radius': 9, 'circle-stroke-width': 2.5 } });
  const before = structuredClone(map.layers);
  applyPenMarks(map, { on: true, theme: 'light', here: () => null });
  assert.equal(map.find('me-dot-pen').type, 'custom'); assert.equal(map.find('me-dot').paint['circle-radius'], 0);
  map.moveLayer('me-dot'); applyPenMarks(map, { on: true, theme: 'light' });
  assert.deepEqual(map.getLayersOrder().slice(-2), ['me-dot', 'me-dot-pen']);
  applyPenMarks(map, { on: false, theme: 'light' }); map.moveLayer('me-dot', 'top');
  assert.deepEqual(map.layers, before);
});

test('선 무늬는 색을 그대로 두고(알파를 미리 곱하지 않는다) 가운데가 차 있다', () => {
  for (const image of [scribbleLine('#ffffff', false), walkDots('#ffffff')]) for (let at = 0; at < image.data.length; at += 4) assert.equal(image.data[at], 255);
  const { width: across, height, data } = scribbleLine('#00a84d');
  assert.equal(data[(height / 2 * across + 9) * 4 + 3], 255);
});

test('캐릭터 · 부채꼴 · 횃불 셰이더는 색 펜만 바꾸고 수채화 · 옛 스케치는 원래 글자 그대로다', () => {
  const pair = { vs: 'void main(){vec3 p=a_pos,n=a_normal;', fs: 'void main(){' };
  for (const kind of ['avatar', 'beam', 'torch']) for (const stroke of ['paint', 'pen']) assert.deepEqual(restyle(stroke, kind, pair), pair);
  setShaderLook(null); assert.deepEqual(styledShaders('avatar', pair.vs, pair.fs), pair);
});
