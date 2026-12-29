import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { squeezeHeight } from '../web/map/building_props.mts';
import { SEOUL_CITY_STYLE } from '../web/modes/basic/city.mts';
import { BuildingGrid, entryT, pointInRing, placeBoxes, wrapText, labelOrder, mercPerMeter, snapSchools, RoofLabels } from '../web/city/roof_labels.mts';
import { registerPlaceLook } from '../web/lib/station_signs.mts';
import { iconDots } from '../web/modes/retro/place_names.mts';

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

// 레트로 도트 이름(lib/station_signs.mts registerPlaceLook): 도트 화면(.pixel-art)이 아니면 지금 글자 그리기 그대로
function drawOnce({ look = null, pixelArt = false, opacity = 1, gl = null, glass = null }) {
  const calls = [], pen = new Proxy({ measureText: text => ({ width: text.length * 11 }) }, {
    get: (target, key) => target[key] ?? ((...args) => { calls.push([key, ...args]) }),
    set: (target, key, value) => { calls.push(['set', key, value]); target[key] = value; return true },
  });
  const canvas = { style: {}, width: 0, height: 0, getContext: () => pen, closest: selector => pixelArt && selector === '.pixel-art' ? {} : null };
  const paint = { 'text-color': '#111111', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4, 'text-opacity': opacity };
  const map = {
    on() {}, triggerRepaint() {}, getCanvas: () => ({ clientWidth: 400, clientHeight: 400, style: { width: '400px', height: '400px' } }), getZoom: () => 17,
    getCenter: () => ({ lng: 127, lat: 37.5 }), getLayer: () => ({ minzoom: 15 }), getPaintProperty: (id, key) => paint[key],
    painter: { transform: { getCameraLngLat: () => ({ lng: 127, lat: 37.4 }), getCameraAltitude: () => 1000 } },
  };
  const before = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  try {
    registerPlaceLook(look);
    const labels = new RoofLabels({ map, phone: false, before: { before() {} }, poiText: () => null, poiKind: () => '', heights: () => ({ minH: 3, missingH: 9 }), lowRise: () => null, turning: () => false, away: () => false });
    labels.on = true; labels.dirty = true; if (glass) labels.glass = glass;
    labels.candidates = [{ kind: 'poi', id: 'park', x: .5, y: .5, text: '아주아주 이름이 긴 어린이 공원', rank: 1, icon: null }];
    labels.draw([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], () => [], gl);   // 어디서나 화면 가운데(200, 200)
    return { calls, labels, pen };
  } finally { registerPlaceLook(null); globalThis.document = before }
}
const pixelLook = drawn => ({
  measure: text => ({ lines: [text], width: 50 }), lineHeight: () => 14, draw: (pen, lines, x, top) => { drawn.push([lines, x, top]) },
  icon: image => image, keepOnly() {}, clear() {}, stats: () => ({ count: 1, bytes: 4 }),
});

test('장소 이름: 도트 모양이 등록돼 있어도 도트 화면이 아니면 그리기 명령이 하나도 안 달라진다', () => {
  const drawn = [], plain = drawOnce({}), other = drawOnce({ look: pixelLook(drawn) });
  assert.deepEqual(other.calls, plain.calls);
  assert.deepEqual(drawn, []);
  assert.equal(other.labels.stats().sprites, undefined);
  // 글자 크기 11 px · 줄 간격 1.2 em · 점 밑 .3 em
  assert.ok(plain.calls.some(([kind, key, value]) => kind === 'set' && key === 'font' && value.startsWith('11px ')));
  const texts = plain.calls.filter(([kind]) => kind === 'fillText');
  assert.ok(texts.length > 1);
  texts.forEach(([, , x, y], row) => { assert.equal(x, 200); assert.ok(Math.abs(y - (200 + .3 * 11 + row * 13.2)) < 1e-6) });
});

test('장소 이름: 도트 화면이면 등록한 모양으로만 그린다', () => {
  const drawn = [], { calls } = drawOnce({ look: pixelLook(drawn), pixelArt: true });
  assert.equal(calls.filter(([kind]) => kind === 'fillText' || kind === 'strokeText').length, 0);
  assert.deepEqual(drawn, [[['아주아주 이름이 긴 어린이 공원'], 200, 200 + .3 * 11]]);
});

// 고층 누르기(팩 village.squeeze — 레트로 시안): 본체 heights 줄을 그대로 잘라 돌린다
test('높이 기본값: 누르기 값이 없는 모드는 전과 같은 결과 · 높이도 그대로', () => {
  const source = stripTypeScriptTypes(readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8'));
  const body = source.match(/heights:(\(\)=>\{const pack=.*?\}\}),/)[1];
  const heightsOf = pack => new Function('cityPack', `return (${body})()`)(() => pack);
  const before = pack => ({ minH: pack?.classification?.minimumHeightM ?? 3, missingH: pack?.classification?.missingHeightM ?? 9 });   // 고치기 전 식
  for (const pack of [null, {}, SEOUL_CITY_STYLE, { classification: { minimumHeightM: 5, missingHeightM: 12 } }, { village: { squeeze: null } }]) {
    const { squeeze, ...rest } = heightsOf(pack);
    assert.deepEqual(rest, before(pack)); assert.equal(squeeze ?? null, null);
    for (const height of [0, 3, 22, 555]) assert.equal(squeezeHeight(height, squeeze), height);
  }
  const { squeeze } = heightsOf({ village: { squeeze: { aboveM: 22, ratio: .25 } } });
  assert.equal(squeezeHeight(22, squeeze), 22); assert.equal(squeezeHeight(122, squeeze), 47);
});

test('빼기로 한 것은 자리도 차지하지 않아 뒤의 이름이 들어온다', () => {
  const box = (left, right) => ({ left, right, top: 0, bottom: 10 });
  const boxes = [box(0, 20), box(100, 120), box(110, 130)], names = ['역삼공원', '역삼공원', '국기원'];
  assert.deepEqual(placeBoxes(boxes), [0, 1]);
  assert.deepEqual(placeBoxes(boxes, [], 64, (index, placed) => placed.some(other => names[other] === names[index])), [0, 2]);
});

test('레트로 아이콘은 원판 색 · 흰색 · 먹선 · 투명만 남는다', () => {
  const side = 5, data = new Uint8ClampedArray(side * side * 4);
  const set = (col, row, color) => data.set(color, (row * side + col) * 4);
  for (let row = 0; row < side; row++) for (let col = 0; col < side; col++) set(col, row, [220, 60, 70, 255]);
  set(0, 0, [220, 60, 70, 40]); set(2, 2, [250, 240, 240, 255]); set(1, 2, [228, 100, 108, 255]);
  iconDots(data, side);
  const at = (col, row) => [...data.slice((row * side + col) * 4, (row * side + col) * 4 + 4)];
  assert.deepEqual(at(0, 0), [0, 0, 0, 0]); assert.deepEqual(at(2, 0), [62, 39, 49, 255]);
  assert.deepEqual(at(2, 2), [255, 255, 255, 255]); assert.deepEqual(at(1, 2), [220, 60, 70, 255]);
});

// 열차 캔버스(WebGL)에 그리는 길(city/roof_label_gl.mts)
const trainCanvas = (lost = false) => ({ canvas: { width: 400, height: 400 }, isContextLost: () => lost });
const fakeGlass = (last = []) => ({ broken: false, last, slots: new Map(), waiting: [], cleared: 0, drawn: [], draw(sprites, style) { this.last = sprites; this.drawn.push([sprites, style]) }, redraw() {}, clear() { this.last = []; this.cleared++ } });
const textCalls = calls => calls.filter(([kind]) => kind === 'fillText').length;

test('WebGL 이름표: 흐리게는 테두리 · 글자를 그릴 때 넣고, 값이 바뀌면 그림을 다시 만들 열쇠도 바뀐다', () => {
  const faded = fakeGlass(), plain = fakeGlass(), { calls, pen } = drawOnce({ gl: trainCanvas(), glass: faded, opacity: .35 });
  drawOnce({ gl: trainCanvas(), glass: plain });
  assert.equal(textCalls(calls), 0);   // 2D 캔버스에는 안 그린다
  const [[[sprite], style]] = faded.drawn, [[[same], other]] = plain.drawn;
  assert.equal(sprite.alpha, same.alpha);
  assert.notEqual(style, other);
  sprite.pieces.forEach(({ image }) => image.paint(pen));
  const at = calls.findIndex(([kind, key, value]) => kind === 'set' && key === 'globalAlpha' && value === .35);
  assert.ok(at >= 0 && at < calls.findIndex(([kind]) => kind === 'strokeText'));
});

test('WebGL 이름표: 열차 캔버스가 컨텍스트를 잃은 동안에는 2D 로 그린다', () => {
  const glass = fakeGlass(), { calls } = drawOnce({ gl: trainCanvas(true), glass });
  assert.equal(glass.drawn.length, 0);
  assert.ok(textCalls(calls) > 0);
});

test('WebGL 이름표: 도트 화면으로 바로 넘어가면 보이는 이름이 없어도 텍스처를 놓고, 배율만 다르면 두었다 다시 쓴다', () => {
  const pixel = { ...fakeGlass(), texture: {} }, ratio = fakeGlass([{}]), small = { ...trainCanvas(), canvas: { width: 300, height: 300 } };
  drawOnce({ gl: trainCanvas(), glass: pixel, look: pixelLook([]), pixelArt: true });
  drawOnce({ gl: small, glass: ratio });
  assert.deepEqual([pixel.cleared, ratio.cleared, ratio.last.length], [1, 0, 0]);
});

test('WebGL 이름표: 줄마다 테두리를 다 깐 위에 글자를 놓고, 같은 글자는 그림을 같이 쓴다', () => {
  const glass = fakeGlass(); drawOnce({ gl: trainCanvas(), glass });
  const [[[{ pieces }]]] = glass.drawn, kinds = pieces.map(({ image }) => image.key.split('|')), letters = '아주아주이름이긴어린이공원';
  assert.equal(kinds.filter(([kind]) => kind === 'text').map(kind => kind.at(-1)).join(''), letters);
  assert.equal(kinds.filter(([kind]) => kind === 'halo').length, letters.length);
  for (const y of new Set(pieces.map(piece => piece.y))) assert.match(pieces.filter(piece => piece.y === y).map(({ image }) => image.key.startsWith('halo|') ? 'h' : 't').join(''), /^h+t+$/);
  const same = pieces.filter(({ image }) => image.key === pieces[0].image.key);
  assert.ok(same.length > 1 && same.every(({ image }) => image === pieces[0].image));
  assert.ok(pieces.every(({ x, y }) => Number.isInteger(x) && Number.isInteger(y)));
});

test('WebGL 이름표: 후보 이름의 글자를 미리 만들게 맡기고, 이어 쓰는 글자는 줄째 한 그림이다', () => {
  const glass = fakeGlass(), { labels } = drawOnce({ gl: trainCanvas(), glass });
  assert.ok(glass.waiting.length > 0 && labels.soon.length === 0);
  assert.deepEqual(labels.marks('가 나', 10, 2).map(({ text, x, phase }) => [text, x + phase / 2]), [['가', -33], ['나', 11]]);
  assert.deepEqual(labels.marks('مقهى', 10, 2).map(({ text }) => text), ['مقهى']);
});
