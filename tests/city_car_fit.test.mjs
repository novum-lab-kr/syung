// 심시티 차: 잰 차도 폭에 맞춰 차 크기를 줄이고 차 가장자리가 차도 밖으로 나가지 않게(2026-12-14 「도로 사이즈에 맞게 차들 사이즈도 바꾸고 달리는 위치도」)
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoadGraph, TrafficSim, laneWidthOf, fitScale, keepOnRoad, MIN_FIT } from '../web/city/traffic.mts';
import CITY from '../web/modes/basic/city.mts';

test('차로 폭: 오가는 길은 한쪽 몫을 차로 수로 · 한쪽 방향 길은 차도를 차로 수로', () => {
  assert.equal(laneWidthOf({ width: 14, lanes: 2, oneway: 0 }), 3.5);
  assert.equal(laneWidthOf({ width: 14, lanes: 4, oneway: 1 }), 3.5);
  assert.equal(laneWidthOf({ width: 3, lanes: 0, oneway: 0 }), 1.5);
});

test('차 크기: 차로보다 넓으면 줄이고 · 넉넉하면 그대로 · 아주 좁아도 반 아래로는 안 줄인다', () => {
  assert.equal(fitScale(3.5, 1.8, 1), 1);
  assert.ok(Math.abs(fitScale(3, 1.8, 2.2) * 1.8 * 2.2 - 3 * .9) < 1e-9);   // 줌 15 · 6 m 골목: 폭 4 m 차를 차로 90 % 로
  assert.equal(fitScale(.5, 1.8, 3), MIN_FIT);
  // 반쯤 페이드(fadeCar .5 → 2.2 × .6 = 1.32): 그린 폭 2.38 m 는 3 m 차로 90 %(2.7 m) 안이라 줄이지 않는다
  assert.equal(fitScale(3, 1.8, 2.2 * (.2 + .8 * .5)), 1);
});

test('달리는 자리: 차 반 폭만큼 차도 안 · 좁으면 가운데로', () => {
  assert.equal(keepOnRoad(2.6, 14, .9), 2.6);
  assert.ok(Math.abs(keepOnRoad(.75, 3, .9) - .6) < 1e-9);
  assert.equal(Math.abs(keepOnRoad(-.75, 1.5, .9)), 0);   // (−0 도 가운데)
});

// 무작위(차종 · 방향 · 차로)를 고정 시드로 — 돌 때마다 같은 차가 나온다(mulberry32)
const seeded = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296 };

test('TrafficSim: 좁은 골목 · 키운 줌에서도 차가 차도 안에 · 크기는 차로에 맞게', () => {
  // 길은 원점(y = 0)에: poses 는 Float32Array 라 y ≈ 50 이면 칸 간격이 3.8e-6 m 로 허용치 1e-6 보다 커서,
  // 가장자리에 딱 붙은 차(keepOnRoad 가 정확히 1.5 m 로 맞춘다)가 반올림 방향에 따라 통과 · 실패를 오갔다(2026-12-14 · #358 · #359 배포 막힘)
  const random = Math.random, V = CITY.props.vehicles, grow = 2.2, box = [0, -50, 200, 50], seen = new Set();
  try {
    // 시드 20개: 승용차 · SUV(MIN_FIT 까지 줄인다)가 길 양쪽에 다 나온다
    for (let seed = 1; seed <= 20; seed++) {
      Math.random = seeded(seed);
      const graph = new RoadGraph();
      graph.addCell('k', [{ pts: [[0, 0], [200, 0]], cls: 'minor', width: 3, lanes: 1, level: 0, oneway: 0 }], box);
      const sim = new TrafficSim(graph, { pack: CITY });
      for (let frame = 0; frame < 40; frame++) sim.step(.05, { box, cap: 20, fade: 1, now: frame * .05, grow });
      assert.ok(sim.count > 0, `시드 ${seed}: 차가 나와야 한다`);
      for (let index = 0; index < sim.count; index++) {
        const o = index * 10, kind = sim.poses[o + 3], carW = (kind ? V.suvSizeM : V.carSizeM)[1], car = sim.cars[index];
        const scale = sim.poses[o + 7] / car.sc, half = carW * grow * scale / 2, y = sim.poses[o + 1];
        assert.ok(Math.abs(y) + half <= 1.5 + 1e-6, `시드 ${seed} 차 ${index} 가장자리 ${Math.abs(y) + half}`);
        assert.ok(carW * grow * scale <= 1.5 * .9 + 1e-6 || scale === MIN_FIT, `시드 ${seed} 차 ${index} 폭`);
        seen.add(`${kind}/${Math.sign(y)}`);
      }
    }
  } finally { Math.random = random }
  assert.deepEqual([...seen].sort(), ['0/-1', '0/1', '1/-1', '1/1'], '승용차 · SUV 가 길 양쪽에 다 나와야 한다');
});
