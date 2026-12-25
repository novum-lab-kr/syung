// 번역된 이름 목록 받기(web/lib/place-book.mts) — 실패하면 다음에 다시 · 받은 뒤에는 다시 묻지 않는다(장부가 비어 있어야 해 파일을 나눴다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../web/i18n/index.mts';
import { onPlaceNames, spotLabel } from '../web/lib/place-name.mts';
import { loadPlaceNames } from '../web/lib/place-book.mts';

test('실패하면 소리대로 두고 다음에 다시 받는다 · 늦게 오면 알린다 · 받은 뒤에는 그대로', async () => {
  const saved = globalThis.fetch, asked = []; let up = false, told = 0;
  const item = name => ({name, lat: 37.5, lng: 127, i18n: {en: {name: `EN ${name}`}}});
  globalThis.fetch = async url => { asked.push(String(url)); return {ok: up, json: async () => ({ok: true, places: [item('가나박물관')], events: [item('다라전시')]})}; };
  onPlaceNames(() => { told++; });
  setLang('en');
  try {
    await loadPlaceNames();
    assert.notEqual(spotLabel('가나박물관'), 'EN 가나박물관');
    up = true;
    await Promise.all([loadPlaceNames(), loadPlaceNames()]);
    assert.equal(asked.length, 4, '같이 부르면 한 번만 받는다');
    assert.deepEqual([spotLabel('가나박물관'), spotLabel('다라전시')], ['EN 가나박물관', 'EN 다라전시']);
    assert.equal(told, 3, '행사 · 명소 · 유명한 곳이 한 번씩');
    assert.equal(spotLabel('전쟁기념관', {lat: 37.5365, lng: 126.9771}), 'The War Memorial of Korea');
    await loadPlaceNames();
    assert.equal(asked.length, 4);
  } finally { globalThis.fetch = saved; setLang('ko'); }
});

// 본체의 지도 층 onLoad 줄을 그대로 떼어 돌린다(본체는 시험에서 import 할 수 없다)
test('지도 층이 빈 목록을 받으면 장부에 「받음」으로 적지 않는다', async () => {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL('../web/maplibre_runtime.mts', import.meta.url), 'utf8');
  for (const [layer, key, kind] of [['eventLayer', 'events', 'events'], ['funLayer', 'places', 'sights']]) {
    const line = source.match(new RegExp(`if\\(${layer}\\?\\.body[^;]*?\\)learnPlaces\\([^;]*?\\)(?=;)`))?.[0];
    assert.ok(line, `${layer} 의 learnPlaces 줄을 못 찾음`);
    const calls = [], run = new Function(layer, 'learnPlaces', line);
    const learn = (name, list) => calls.push([name, list.length]);
    run(null, learn); run({ body: null }, learn); run({ body: { [key]: [] } }, learn);
    assert.deepEqual(calls, [], `${layer} 가 빈 목록을 적음`);
    run({ body: { [key]: [{}] } }, learn);
    assert.deepEqual(calls, [[kind, 1]]);
  }
});
