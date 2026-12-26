// 스케치(펜) ↔ 수채화(물감)를 바로 오갈 때 장소 아이콘이 앞 그림체로 남지 않는다 — 원본에서 새 그림체로 다시 그리고, 끄면 원본으로 돌아온다(2026-12-27 리뷰).
// 지붕 이름표(web/city/roof_labels.mts)는 아이콘을 따로 캐시한다 — 장소 모양 객체가 바뀔 때만 비우니 그쪽 그림(RoofLabels.icon)까지 본다
import assert from 'node:assert/strict';
import test from 'node:test';

test('그림체가 바뀌면 장소 아이콘을 원본에서 다시 그린다(지도 그림 · 지붕 이름표)', async () => {
  globalThis.FontFace = class { load() { return Promise.resolve() } };   // 글꼴은 바로 온 것으로 — 와야 화면 class 가 붙어 장소 모양이 쓰인다
  let screen = false;   // 지도 칸에 수채화 화면 class 가 붙었나
  globalThis.ImageData = class { constructor(data) { this.data = data } };
  const makeCanvas = () => {
    const canvas = { style: {}, width: 0, height: 0, closest: selector => screen && selector === '.watercolor-map' ? {} : null };
    const pen = new Proxy({ measureText: text => ({ width: text.length * 11 }), putImageData: image => { canvas.pixels = [...image.data] } }, { get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => { target[key] = value; return true } });
    canvas.getContext = () => pen;
    return canvas;
  };
  const before = globalThis.document;
  globalThis.document = { createElement: makeCanvas, fonts: { add() {} } };
  try {
    const { applyWatercolorLabels, sketchIcon } = await import('../web/modes/sketch/labels.mts');
    const { RoofLabels } = await import('../web/city/roof_labels.mts');
    const side = 8, original = Uint8Array.from({ length: side * side * 4 }, (_, at) => (at * 37 + 11) % 256);
    const images = new Map([['poi-hospital', { width: side, height: side, data: Uint8Array.from(original) }]]);
    const map = {
      setFontFaces() {}, getContainer: () => ({ classList: { toggle: (name, value) => { screen = value } } }), getLayer: () => undefined, getLayersOrder: () => [], on() {}, triggerRepaint() {},
      hasImage: id => images.has(id), listImages: () => [...images.keys()], getImage: id => ({ data: images.get(id) }), updateImage: (id, image) => images.set(id, image),
      getCanvas: () => ({ clientWidth: 400, clientHeight: 400, style: { width: '400px', height: '400px' } }), getZoom: () => 17, getCenter: () => ({ lng: 127, lat: 37.5 }), getPaintProperty: () => undefined,
      painter: { transform: { getCameraLngLat: () => ({ lng: 127, lat: 37.4 }), getCameraAltitude: () => 1000 } },
    };
    const roof = new RoofLabels({ map, phone: false, before: { before() {} }, poiText: () => null, poiKind: () => '', heights: () => ({ minH: 3, missingH: 9 }), lowRise: () => null, turning: () => false, away: () => false });
    roof.on = true;
    const drawn = look => [...sketchIcon(original, side, look)];
    const check = (stroke, want) => {
      applyWatercolorLabels(map, { stroke, theme: 'light', colors: [], onFont() {} });
      assert.deepEqual([...images.get('poi-hospital').data], want, `지도 그림 ${stroke}`);
      roof.dirty = true; roof.draw([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], () => []);   // 매 장 그리기 — 여기서 장소 모양이 바뀌었는지 본다
      assert.deepEqual(roof.icon('hospital').pixels, want, `지붕 이름표 ${stroke}`);
    };
    applyWatercolorLabels(map, { stroke: 'pen', theme: 'light', colors: [], onFont() {} }); await new Promise(done => setTimeout(done));   // 글꼴이 올 때까지
    assert.notDeepEqual(drawn('pen'), drawn('paint'));   // 두 그림체가 실제로 다른 그림이어야 아래 견주기가 뜻이 있다
    check('pen', drawn('pen')); check('paint', drawn('paint')); check('pen', drawn('pen')); check(null, [...original]);
  } finally { globalThis.document = before }
});
