// 내 위치 캐릭터(web/map/avatar.mjs): 걷기 판단 · 방향 · 모양 메시
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMyMotion, buildAvatarMesh, registerAvatar, avatarLooks, nodAngle, facingYaw } from '../web/map/avatar.mts';
import * as syung from '../web/map/avatars/sprout.mts';

const BASE = [127.0, 37.5], LNG_M = 111320 * Math.cos(37.5 * Math.PI / 180), LAT_M = 111320;
const at = (e, n) => ({ coords: { longitude: BASE[0] + e / LNG_M, latitude: BASE[1] + n / LAT_M, accuracy: 10 } });
// 같은 흔들림을 늘 똑같이(시험이 들쭉날쭉하지 않게)
const wobble = i => [Math.sin(i * 2.3) * 2, Math.cos(i * 1.7) * 2];

test('서 있으면 GPS 가 2 m 씩 튀어도 걷지 않는다', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  for (let i = 0; i < 30; i++) { t = i * 1000; m.fix(at(...wobble(i)), t) }
  assert.equal(m.walking, false);
  assert.equal(m.at(t + 16).walk < .01, true);
});

test('천천히 걸어도(0.9 m/s) 걷는다', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  for (let i = 0; i < 8; i++) { t = i * 1000; m.fix(at(i * .9, 0), t) }
  assert.equal(m.walking, true);
});

test('사람 걸음(1.3 m/s)이면 걷고, 방향은 걷는 쪽', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  for (let i = 0; i < 10; i++) { t = i * 1000; m.fix(at(...wobble(i)), t) }   // 먼저 서 있다가
  for (let i = 0; i < 10; i++) { t = 10000 + i * 1000; m.fix(at(i * 1.3, 0), t) }   // 동쪽으로
  assert.equal(m.walking, true);
  let s; for (let k = 1; k <= 30; k++) s = m.at(t + k * 33);
  assert.ok(s.walk > .9, `walk ${s.walk}`);
  assert.ok(Math.abs(s.yaw) < .1, `yaw ${s.yaw}`);   // 동쪽 = 0
});

test('열차 속도(15 m/s)면 탄 것으로 보고 서 있되 방향은 따라간다', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  for (let i = 0; i < 10; i++) { t = i * 1000; m.fix(at(0, i * 15), t) }   // 북쪽
  assert.equal(m.walking, false);
  assert.ok(Math.abs(m.at(t).yaw + Math.PI / 2) < .05);   // 북쪽 = 메르카토르 −y
});

test('멈추면 몇 초 뒤 다시 선다', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  for (let i = 0; i < 8; i++) { t = i * 1000; m.fix(at(i * 1.3, 0), t) }
  assert.equal(m.walking, true);
  for (let i = 1; i <= 2; i++) { t = 7000 + i * 1000; m.fix(at(7 * 1.3, 0), t) }
  assert.equal(m.walking, true);   // 막 멈춘 때는 아직(GPS 늦음)
  for (let i = 3; i <= 5; i++) { t = 7000 + i * 1000; m.fix(at(7 * 1.3, 0), t) }
  assert.equal(m.walking, false);
});

test('위치가 3초 간격으로 와도 걷는 동안 섰다 걸었다 하지 않는다', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  for (let i = 0; i < 6; i++) { t = i * 3000; m.fix(at(i * 3.9, 0), t) }   // 1.3 m/s
  assert.equal(m.walking, true);
  for (const dt of [500, 1500, 2500, 2900]) { m.at(t + dt); assert.equal(m.walking, true, `+${dt} ms`) }
  m.at(t + 4600); assert.equal(m.walking, false, '다음 위치가 안 오면 선다');
});

test('새 위치로 순간이동하지 않고 미끄러져 간다', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  m.fix(at(0, 0), 0); m.at(0); m.fix(at(10, 0), 1000);
  const half = m.at(1100).lngLat, d = (half[0] - BASE[0]) * LNG_M;
  assert.ok(d > .5 && d < 9.5, `${d} m`);
  let s; for (let k = 1; k <= 90; k++) s = m.at(1100 + k * 33);
  assert.ok(Math.abs((s.lngLat[0] - BASE[0]) * LNG_M - 10) < .1);
});

test('모양 메시: 12 float 꼭짓점, 다리 · 팔 축은 rig 높이, 그림자 따로', () => {
  const { body, shadow } = buildAvatarMesh(syung);
  assert.equal(body.length % 12, 0); assert.equal(shadow.length / 12, 6);
  const parts = new Set(); for (let i = 0; i < body.length; i += 12) {
    const part = body[i + 9]; parts.add(part);
    if (part === 1 || part === 2) assert.equal(body[i + 11], Math.fround(syung.rig.hip));
    if (part === 3 || part === 4) assert.equal(body[i + 11], Math.fround(syung.rig.shoulder));
  }
  for (const k of [0, 1, 2, 3, 4]) assert.ok(parts.has(k), `part ${k}`);
  // 키 1 · 폭 ±0.35 안(규칙)
  let zMax = 0, r = 0; for (let i = 0; i < body.length; i += 12) { zMax = Math.max(zMax, body[i + 2]); r = Math.max(r, Math.abs(body[i]), Math.abs(body[i + 1])) }
  assert.ok(zMax <= 1.001 && r <= .351, `${zMax} ${r}`);
});

test('quad 는 꼭짓점마다 부위: 풍선 줄은 손 쪽만 팔을 따라간다', async () => {
  const visitor = await import('../web/map/avatars/visitor.mts');
  const { body } = buildAvatarMesh(visitor), str = new Map();
  for (let i = 0; i < body.length; i += 12) if (Math.abs(body[i + 6] - 0xfa / 255) < 1e-3 && Math.abs(body[i + 8] - 0xef / 255) < 1e-3) str.set(body[i + 2].toFixed(2), [body[i + 9], body[i + 11]]);
  assert.deepEqual(str.get('0.25'), [3, Math.fround(visitor.rig.shoulder)], '손 쪽: 왼팔, 어깨 축');
  assert.equal(str.get('1.10')[0], 0, '매듭 쪽: 가만히');
  // 줄이 머리를 뚫지 않는다: 머리 높이에서 줄의 y 가 머리 · 몸 상자의 가장 바깥보다 바깥(행님 2026-10-22)
  const ys = [], lo = [.315, .25], hi = [.5, 1.1];
  for (let i = 0; i < body.length; i += 12) if (body[i + 9] === 0 && body[i + 2] > .42 && body[i + 2] < 1.01 && Math.abs(body[i + 1]) < .34) ys.push(Math.abs(body[i + 1]));
  const head = Math.max(...ys);
  for (const z of [.43, .6, .84, 1]) assert.ok(lo[0] + (z - lo[1]) / (hi[1] - lo[1]) * (hi[0] - lo[0]) - .012 > head, `z ${z}`);
});

test('등록한 이름으로 바꿔 쓴다', () => {
  registerAvatar('test-look', syung);
  assert.ok(avatarLooks().includes('test-look'));
});

test('슝 마커: 머리는 목 위 몸 부위(6)이고 고개 각 · 방향은 카메라를 따른다', () => {
  const data = buildAvatarMesh(syung).body, parts = new Set();
  for (let at = 9; at < data.length; at += 12) parts.add(data[at]);
  assert.ok(parts.has(6));
  assert.ok(Math.abs(nodAngle(90)) < 1e-9);
  assert.ok(nodAngle(0) > nodAngle(60));
  assert.ok(Math.abs(facingYaw(0) - Math.PI / 2) < 1e-9);
  assert.ok(Math.abs(facingYaw(90) - Math.PI) < 1e-9);
});

test('다크 색: 새싹 후드만 다크에서 바뀌고 라이트 · 다른 모양은 그대로', async () => {
  const hasColor = (mesh, hex) => { const rgb = [1, 3, 5].map(at => Math.fround(parseInt(hex.slice(at, at + 2), 16) / 255));
    for (let i = 0; i < mesh.body.length; i += 12) if (mesh.body[i + 6] === rgb[0] && mesh.body[i + 7] === rgb[1] && mesh.body[i + 8] === rgb[2]) return true;
    return false };
  assert.ok(hasColor(buildAvatarMesh(syung), '#FFD400'), '라이트(기본): 원래 노랑');
  const dark = buildAvatarMesh(syung, { dark: true });
  assert.ok(hasColor(dark, '#e3c54f') && !hasColor(dark, '#FFD400'), '다크: 덜 쨍한 노랑만');
  const builder = await import('../web/map/avatars/builder.mts');
  assert.ok(hasColor(buildAvatarMesh(builder, { dark: true }), '#FFD400'), '다크 색을 안 적은 모양은 그대로');
});

test('폰 방향: 서 있으면 그쪽으로 가까운 쪽으로 돌고 · 걸어도 폰 방향 · 모르게 되면 보던 쪽에 남는다', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  m.fix(at(0, 0), t); m.at(t); m.face(3); m.at(t += 16);
  m.face(-3);   // 3 → -3 은 π 를 넘어 0.28 만 돈다
  const part = m.at(t += 50); assert.equal(part.animating, true); assert.ok(Math.abs(part.yaw) > 3, String(part.yaw)); assert.deepEqual(part.beam, { faint: false });
  for (let i = 0; i < 60; i++) m.at(t += 50);
  assert.equal(m.at(t).yaw, -3); assert.equal(m.at(t).animating, false);
  m.face(null); assert.equal(m.at(t).yaw, -3); assert.equal(m.at(t).beam, null);
});
test('폰 방향: 빨리 옮기는 동안(탈것)은 이동 방향 · 부채꼴 없음 · 걸어서 내리면 다시 폰 방향', () => {
  let t = 0; const m = createMyMotion({ now: () => t }); m.face(2, true);
  for (let i = 0; i < 8; i++) { t = i * 1000; m.fix(at(i * 15, 0), t); m.at(t); }
  assert.ok(Math.abs(m.at(t).yaw) < .1); assert.equal(m.at(t).beam, null);
  for (let i = 0; i < 12; i++) { t += 1000; m.fix(at(105 + i, 0), t); m.at(t); }
  for (let i = 0; i < 60; i++) m.at(t += 50);
  assert.equal(m.at(t).yaw, 2); assert.deepEqual(m.at(t).beam, { faint: true });
});
test('위치 동의 철회(clear): 그린 자리를 지워 다시 그리지 않고 · 다음 위치는 처음처럼 그 자리에서 시작한다', () => {
  let t = 0; const m = createMyMotion({ now: () => t });
  for (let i = 0; i < 6; i++) { t = i * 1000; m.fix(at(i * 1.4, 0), t); m.at(t); }
  assert.equal(m.walking, true);
  m.clear();
  assert.equal(m.has(), false); assert.equal(m.shown(), null); assert.equal(m.at(t += 16), null); assert.equal(m.walking, false);
  const next = at(50, 0); m.fix(next, t += 1000);
  const pose = m.at(t); assert.deepEqual(pose.lngLat, [next.coords.longitude, next.coords.latitude]); assert.equal(pose.yaw, null); assert.equal(pose.animating, false);
});
