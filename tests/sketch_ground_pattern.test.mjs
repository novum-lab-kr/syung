import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { strokePattern, washTexture } from '../web/modes/sketch/ground.mts';

// 무늬는 켤 때 한꺼번에 셈한다 — 셈을 빠르게 고쳐도 화소는 그대로여야 한다(해시는 표로 바꾸기 전 main 5b7a2597 의 출력). 그림을 일부러 바꿨으면 해시도 새로 적는다
const short = hash => hash.digest('hex').slice(0, 16);
test('종이 번짐 질감 화소가 그대로다', () => { assert.equal(short(createHash('sha256').update(washTexture())), 'f3f98680f8aeccd2') });
test('길 · 노선 붓 무늬 화소가 그대로다', () => {
  const all = createHash('sha256');
  for (const look of ['brush', 'pen', 'soft', 'stain']) for (const fine of [false, true]) for (const [hex, ink] of [['#F6F2E8', '#56524E'], ['#2A3140', '#9AA0A6'], ['#EF7C1C', '#56524E']]) all.update(strokePattern(hex, look, ink, fine).data);
  assert.equal(short(all), '55a8198a73a5f394');
});
test('색 펜 길 무늬(가까운 줌 · 넓은 줌) 화소가 그대로다', () => {   // 해시는 표로 바꾸기 전 main 3ef69fe4 의 출력
  const colors = [['#F6F2E8', '#56524E'], ['#2A3140', '#9AA0A6'], ['#EF7C1C', '#56524E']];
  const every = wide => { const all = createHash('sha256'); for (const look of ['brush', 'pen', 'plain', 'soft', 'stain']) for (const fine of [false, true]) for (const [hex, ink] of colors) all.update(strokePattern(hex, look, ink, fine, true, wide).data); return short(all) };
  assert.equal(every(false), '13deb7d95e708393'); assert.equal(every(true), '0cd3e4fc4c68b729');
});
