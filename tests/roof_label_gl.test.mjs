import test from 'node:test';
import assert from 'node:assert/strict';
import { RoofLabelGL, Shelves } from '../web/city/roof_label_gl.mts';

// 쓰는 호출만 적어 두는 가짜 WebGL — 모르는 이름은 상수(이름 글자)로 답한다
function fakeGl() {
  const calls = [], known = { canvas: { width: 800, height: 1600, addEventListener() {} }, isContextLost: () => false, isEnabled: () => false, getProgramParameter: () => true, getParameter: name => name === 'MAX_TEXTURE_SIZE' ? 16384 : null };
  const gl = new Proxy(known, { get: (target, name) => target[name] ?? (/^[A-Z]/.test(name) ? name : (...args) => { calls.push([name, ...args]); return /^create/.test(name) ? { name } : null }) });
  return { gl, calls };
}
const pen = { canvas: { width: 1024, height: 256, remove() {} }, setTransform() {}, clearRect() {}, save() {}, restore() {}, getImageData: () => ({ data: [] }) };
const image = (key, more = {}) => ({ key, left: -20, top: -10, width: 40, height: 20, painted: 0, paint() { this.painted++ }, ...more });
const sprite = (key, { x = 100, y = 200, scale = 1, alpha = 1, ...more } = {}) => { const one = image(key, more); return { key, image: one, pieces: [{ image: one, x: 0, y: 0 }], x, y, scale, alpha, get painted() { return one.painted } } };
const glass = () => { const { gl, calls } = fakeGl(), labels = new RoofLabelGL(gl); labels.pen = pen; return { labels, calls } };
const vertices = calls => { const call = calls.findLast(([name]) => name === 'bufferData'); return [...call[2].slice(0, call[5])] };

const spot = at => at && [at.x, at.y];
test('Shelves: 왼쪽부터 놓고 줄이 차면 다음 줄 · 키가 비슷한 줄에만 · 더 없으면 null', () => {
  const shelves = new Shelves(100, 50);
  assert.deepEqual(spot(shelves.place('가', 60, 30)), [0, 0]);
  assert.deepEqual(spot(shelves.place('나', 40, 28)), [60, 0]);
  assert.deepEqual(spot(shelves.place('다', 10, 20)), [0, 30]);
  assert.equal(shelves.place('라', 95, 10), null);
  assert.equal(shelves.place('마', 101, 1), null);
});

test('Shelves: 바꿔 놓을 때는 안 보이는 이웃 칸만 비우고(가장 오래된 곳부터), 보이는 칸은 그대로 둔다', () => {
  const shelves = new Shelves(100, 30), used = [5, 2, 1, 5, 3], gone = [];
  ['가', '나', '다', '라', '마'].forEach((key, index) => shelves.place(key, 20, 30, used[index]));
  assert.deepEqual(spot(shelves.replace('바', 35, 28, 5, key => gone.push(key))), [20, 0]);
  assert.deepEqual(gone, ['나', '다']);
  assert.deepEqual(shelves.rows[0].slots.map(({ key, x }) => [key, x]), [['가', 0], ['바', 20], ['라', 60], ['마', 80]]);
  assert.equal(shelves.replace('사', 30, 30, 5, () => assert.fail()), null);   // 보이는 칸 사이가 좁다
  assert.deepEqual(spot(shelves.replace('아', 5, 10, 5, () => assert.fail())), [55, 0]);   // 남은 틈 · 키가 큰 줄도 쓴다
});

test('같은 이름은 그림을 한 번만 만들고, 글자색이 바뀌면 다시 만든다', () => {
  const { labels } = glass(), one = sprite('가');
  labels.draw([one], 'light'); labels.draw([one], 'light'); labels.redraw();
  assert.equal(one.painted, 1);
  labels.draw([one], 'dark');
  assert.equal(one.painted, 2);
});

test('이미 그린 열차 밑에 깔리고(섞기), 가까운 이름(뒤에 온 것)부터 그린다 · 자리는 화소에 맞춘다', () => {
  const { labels, calls } = glass();
  labels.draw([sprite('먼 것', { y: 100.4 }), sprite('가까운 것', { y: 300.6, alpha: .5 })], 'light');
  assert.deepEqual(calls.find(([name]) => name === 'blendFunc'), ['blendFunc', 'ONE_MINUS_DST_ALPHA', 'ONE']);
  const data = vertices(calls);
  assert.equal(data.length, 2 * 8);
  assert.deepEqual(data.slice(0, 4), [81, 292, 1, .5]);
  assert.deepEqual(data.slice(8, 12), [81, 91, 1, 1]);
  const [text, halo] = [image('글자'), image('테두리')]; labels.draw([{ ...sprite(''), pieces: [{ image: halo, x: 5, y: 0 }, { image: text, x: 6, y: 0 }] }], 'light');
  assert.deepEqual([vertices(calls)[0], vertices(calls)[8]], [87, 86]);   // 위에 올 조각(글자)부터
});

test('자리가 모자라면 안 보이는 그림만 비우고, 보이는 것만으로 모자라면 텍스처를 키워 옮긴다 — 보이는 이름은 다시 안 만든다', () => {
  const { labels, calls } = glass(), many = (name, count) => Array.from({ length: count }, (_, index) => sprite(`${name}${index}`, { width: 256, height: 128 }));   // 1024 × 4096 에 128장
  const old = many('옛', 128), kept = old.filter((_, index) => index % 4 === 1), fresh = many('새', 80);   // 줄마다 하나씩 보인다
  labels.draw(old, 'light');
  labels.draw([...kept, ...fresh], 'light');
  assert.equal(labels.shelves.height, 4096); assert.equal(labels.slots.size, 128);
  assert.equal(calls.some(([name]) => name === 'copyTexSubImage2D'), false);
  assert.ok([...kept, ...fresh].every(({ painted }) => painted === 1));
  const shown = [...kept, ...fresh, ...many('많은', 60)]; labels.draw(shown, 'light');
  assert.equal(labels.shelves.height, 8192);
  assert.ok(shown.every(({ key, painted }) => labels.slots.has(key) && painted === 1));
  labels.clear();
  assert.deepEqual(labels.stats(), { count: 0, bytes: 0 });
});

test('곧 나올 그림은 한 장에 조금씩 미리 만들고, 자리가 차면 보이는 것을 밀어내지 않고 그만둔다', () => {
  const { labels } = glass(), soon = Array.from({ length: 30 }, (_, index) => image(`곧${index}`)), seen = sprite('가');
  labels.draw([seen], 'light'); labels.waiting = [...soon];
  labels.redraw(); assert.equal(soon.filter(({ painted }) => painted).length, 12);
  labels.redraw(); labels.redraw(); assert.ok(soon.every(({ painted }) => painted === 1));
  const big = Array.from({ length: 150 }, (_, index) => image(`큰${index}`, { width: 256, height: 128 }));
  labels.waiting = [...big]; for (let turn = 0; turn < 20; turn++) labels.redraw();
  assert.equal(labels.waiting.length, 0); assert.equal(labels.shelves.height, 4096);
  assert.ok(labels.slots.has('가') && big.some(({ painted }) => !painted));
});

test('큰 화면: 이름이 아무리 많아도 텍스처를 두 배씩 키워 빠지는 이름이 없다', () => {
  const { labels } = glass(), shown = Array.from({ length: 200 }, (_, index) => sprite(`이름${index}`, { width: 256, height: 128 }));
  labels.draw(shown, 'light');
  assert.equal(labels.shelves.height, 8192);
  assert.ok(shown.every(({ key, painted }) => labels.slots.has(key) && painted === 1));
});

test('오래 밀어도 보이는 그림끼리 겹치지 않고 다시 만들지도 않는다(높이가 섞인 이름)', () => {
  const { labels } = glass(), sizes = [[180, 45], [150, 67], [190, 77], [120, 104], [170, 52]];
  const all = Array.from({ length: 1500 }, (_, index) => { const [width, height] = sizes[index * 7 % 5]; return sprite(`이름${index}`, { width, height }) });
  for (let from = 0; from < 1420; from += 3) {
    const seen = all.slice(from, from + 80); labels.draw(seen, 'light');
    const boxes = seen.map(({ key }) => labels.slots.get(key));
    boxes.forEach((one, index) => { assert.ok(one && one.y + one.height <= labels.shelves.height); boxes.slice(index + 1).forEach(two => assert.ok(one.x + one.width <= two.x || two.x + two.width <= one.x || one.y + one.height <= two.y || two.y + two.height <= one.y)) });
  }
  const painted = all.reduce((sum, { painted }) => sum + painted, 0);
  assert.ok(painted <= 1420 + 80, `다시 만든 그림이 많다: ${painted}`);
});

test('글자 그림판은 문서에 붙인다 — 떨어진 캔버스는 글자가 굵어진다', () => {
  const { gl } = fakeGl(), attached = [];
  gl.canvas.parentNode = { append: canvas => attached.push(canvas) };
  const canvas = { style: {}, getContext: () => ({ ...pen, canvas }) };
  globalThis.document = { createElement: () => canvas };
  try { new RoofLabelGL(gl).draw([sprite('가')], 'light') } finally { delete globalThis.document }
  assert.deepEqual(attached, [canvas]);
  assert.equal(canvas.style.display, 'none');
});
