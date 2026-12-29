// 지도 아래 출처 줄(web/map/layers.mts dropCreditLater): 지도가 보인 때부터 5초 뒤 떼어 낸다 — 가려진 시간은 세지 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { CREDIT_MS, dropCreditLater } from '../web/map/layers.mts';

function setup(t, cover) {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const before = globalThis.document, page = { hidden: false };
  globalThis.document = page;
  t.after(() => { globalThis.document = before; });
  const state = { link: true, loaded: true, removed: 0 }, credit = {};
  const map = {
    getContainer: () => ({ querySelector: () => (state.link ? {} : null) }),
    getSource: () => ({}), isSourceLoaded: () => state.loaded,
    removeControl: control => { assert.equal(control, credit); state.removed++; },
  };
  dropCreditLater({ map, credit, cover });
  return { state, page, wait: ms => t.mock.timers.tick(ms) };
}

test('지도 출처: 보인 때부터 5초는 남고 그 뒤 한 번만 떼어 낸다', t => {
  const { state, wait } = setup(t);
  wait(CREDIT_MS - 250); assert.equal(state.removed, 0);
  wait(250); assert.equal(state.removed, 1);
  wait(CREDIT_MS * 2); assert.equal(state.removed, 1);
});

test('지도 출처: 앱 시작 화면이 덮은 0.8초 · 창이 가려진 동안 · 바탕 지도를 못 받은 동안은 세지 않는다', t => {
  const { state, page, wait } = setup(t, 800);
  state.loaded = false; wait(20000); assert.equal(state.removed, 0, '바탕 지도가 없으면 남아 있다');
  state.loaded = true; wait(2000);
  page.hidden = true; wait(20000); assert.equal(state.removed, 0, '가려진 창');
  page.hidden = false; wait(2750); assert.equal(state.removed, 0);
  wait(250); assert.equal(state.removed, 1);
});

test('지도 출처: 덮인 시간(0.8초)이 5초에 들어가지 않는다', t => {
  const { state, wait } = setup(t, 800);
  wait(CREDIT_MS + 750); assert.equal(state.removed, 0);
  wait(250); assert.equal(state.removed, 1);
});
