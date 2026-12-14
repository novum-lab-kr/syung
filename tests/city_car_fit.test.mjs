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

test('TrafficSim: 좁은 골목 · 키운 줌에서도 차가 차도 안에 · 크기는 차로에 맞게', () => {
  const graph = new RoadGraph();
  graph.addCell('k', [{ pts: [[0, 50], [200, 50]], cls: 'minor', width: 3, lanes: 1, level: 0, oneway: 0 }], [0, 0, 200, 100]);
  const sim = new TrafficSim(graph, { pack: CITY });
  const grow = 2.2, box = [0, 0, 200, 100];
  for (let frame = 0; frame < 40; frame++) sim.step(.05, { box, cap: 20, fade: 1, now: frame * .05, grow });
  assert.ok(sim.count > 0, '차가 나와야 한다');
  const V = CITY.props.vehicles;
  for (let index = 0; index < sim.count; index++) {
    const o = index * 10, kind = sim.poses[o + 3], carW = (kind ? V.suvSizeM : V.carSizeM)[1], car = sim.cars[index];
    const scale = sim.poses[o + 7] / car.sc, half = carW * grow * scale / 2;
    assert.ok(Math.abs(sim.poses[o + 1] - 50) + half <= 1.5 + 1e-6, `차 ${index} 가장자리 ${Math.abs(sim.poses[o + 1] - 50) + half}`);
    assert.ok(carW * grow * scale <= 1.5 * .9 + 1e-6 || scale === MIN_FIT, `차 ${index} 폭`);
  }
});
