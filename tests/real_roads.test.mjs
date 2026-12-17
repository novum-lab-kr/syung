// 실폭도로(2026-12-13): 인도 띠 폭 · 줄 폭 재기(city/road_width.mts) · 지도 길 선에 잰 폭 달기(map/real_roads.mts line 층)
import test from 'node:test';
import assert from 'node:assert/strict';
import { kerbBand, roadAreaIndex, measureLines } from '../web/city/road_width.mts';
import { readRoadTile, readLines, encodeLayer, buildRoadTile, passagePoints, lineRuns, loadRoadTile } from '../web/map/real_roads.mts';
import { buildRoadTileOff } from '../web/map/tile_jobs.mts';
import { cityLayers, MPP } from '../web/city/style.mts';

const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];

test('인도 띠: 8 m 미만 골목은 0, 넓을수록 커지다 8 m 에서 멈춘다', () => {
  assert.equal(kerbBand(5.4), 0);
  assert.equal(kerbBand(8), 1.5);
  assert.ok(Math.abs(kerbBand(20) - 3.3) < 1e-9);
  assert.equal(kerbBand(54.5), 8);
});

test('줄 폭: 가장 길게 지나간 면의 w — 끝의 교차로 토막은 세지 않는다', () => {
  // 길 토막(폭 20) 사이에 교차로 토막(폭 6)
  const idx = roadAreaIndex([{ rings: [rect(0, -10, 100, 10)], w: 20 }, { rings: [rect(100, -10, 120, 10)], w: 6 }, { rings: [rect(120, -10, 220, 10)], w: 20 }]);
  const [got] = measureLines(idx, [{ pts: [[0, 0], [220, 0]], oneway: 0 }]);
  assert.equal(got.total, 20);
  assert.ok(Math.abs(got.sidewalk - 3.3) < 1e-9);
  assert.ok(Math.abs(got.width - (20 - 2 * 3.3)) < 1e-9);
});

test('줄 폭: 한 면을 한쪽 방향 선 둘이 나누면 반씩 · 면 밖 줄은 null', () => {
  const idx = roadAreaIndex([{ rings: [rect(0, -27, 200, 27)], w: 54 }]);
  const got = measureLines(idx, [{ pts: [[0, -8], [200, -8]], oneway: 1 }, { pts: [[200, 8], [0, 8]], oneway: 1 }, { pts: [[0, 100], [200, 100]], oneway: 0 }]);
  assert.equal(got[0].half, true); assert.equal(got[1].half, true);
  assert.equal(got[0].total, 27); assert.equal(got[0].width, 27 - 8);   // 바깥 인도 하나만 뺀다
  assert.equal(got[2], null);
});

test('줄 폭: 같은 방향으로 이어진 한쪽 방향 토막끼리는 반쪽이 아니다', () => {
  const idx = roadAreaIndex([{ rings: [rect(0, -8, 300, 8)], w: 16 }]);
  const got = measureLines(idx, [{ pts: [[0, 0], [150, 0]], oneway: 1 }, { pts: [[150, 0], [300, 0]], oneway: 1 }, { pts: [[300, 2], [0, 2]], oneway: -1 }]);
  assert.deepEqual(got.map(g => g.half), [false, false, false]);   // (oneway -1 은 거꾸로 — 셋 다 같은 쪽으로 간다)
  assert.equal(got[0].total, 16);
});

test('줄 폭: 반쪽 줄은 차도를 짝 쪽으로 비키고(off) 인도는 바깥쪽 하나(outer) — 지도 · 도시 생활 · 버스가 같이 쓰는 값', () => {
  // 폭 40 m 면을 동쪽 · 서쪽으로 가는 선 둘(10 m 사이)이 나눔 — 한쪽 차도 13.7 m. (−dy, dx) 쪽: 동쪽으로 가는 줄은 +y
  const idx = roadAreaIndex([{ rings: [rect(0, -20, 200, 20)], w: 40 }]);
  const got = measureLines(idx, [{ pts: [[0, -5], [200, -5]], oneway: 1 }, { pts: [[200, 5], [0, 5]], oneway: 1 }, { pts: [[0, 100], [200, 100]], oneway: 0 }]);
  assert.equal(got[0].outer, -1); assert.ok(Math.abs(got[0].off + 1.85) < 1e-6);   // 짝(+y) 반대쪽으로 1.85 → 차도 안쪽 끝이 두 선 사이 가운데(y 0)
  assert.equal(got[1].outer, -1); assert.ok(Math.abs(got[1].off + 1.85) < 1e-6);   // 서쪽으로 가는 줄의 (−dy, dx) 는 −y — 짝은 그 반대
  assert.equal(got[2], null);
  const solo = measureLines(idx, [{ pts: [[0, 0], [200, 0]], oneway: 0 }])[0];
  assert.equal(solo.off, 0); assert.equal(solo.outer, 0);
});

test('줄 폭: 짝이 차도 두 배보다 멀면(넓은 교차로 · 망우로×동일로) 두 선 사이 가운데까지 차도 — 바닥색 틈이 남지 않게', () => {
  // 차도 안쪽 끝(짝 쪽) = −outer·off + width/2 · 바깥 끝 = −outer·off − width/2 (선 기준 · 짝 쪽이 +)
  const inner = m => -m.outer * m.off + m.width / 2, outer = m => -m.outer * m.off - m.width / 2;
  // 폭 30 m 면 · 선 사이 26 m · 한쪽 차도 15 − 4.8 = 10.2 m(26 m 의 반보다 좁다): 예전에는 가운데 2·(13 − 10.2) m 가 바닥색. 차도를 13 m 로 넓혀 선을 바깥 끝에
  const idx = roadAreaIndex([{ rings: [rect(0, -15, 200, 15)], w: 30 }]);
  const far = measureLines(idx, [{ pts: [[0, -13], [200, -13]], oneway: 1 }, { pts: [[200, 13], [0, 13]], oneway: 1 }]);
  for (const m of far) { assert.equal(m.width, 13); assert.ok(Math.abs(inner(m) - 13) < 1e-6); assert.ok(Math.abs(outer(m)) < 1e-6) }
  // 짝이 차도 두 배 안(폭 60 m · 선 사이 40 m · 차도 22 m)이면 넓히지 않고 안쪽 끝만 가운데에
  const idx2 = roadAreaIndex([{ rings: [rect(0, -30, 200, 30)], w: 60 }]);
  for (const m of measureLines(idx2, [{ pts: [[0, -20], [200, -20]], oneway: 1 }, { pts: [[200, 20], [0, 20]], oneway: 1 }])) {
    assert.equal(m.width, 22); assert.ok(Math.abs(inner(m) - 20) < 1e-6, `안쪽 끝 ${inner(m)}`);
  }
  // 짝이 면 폭보다 멀면(큰 면 하나에 멀리 떨어진 두 길) 넓히지 않는다 — 상한 없이 넓히면 수백 m 가 나왔다(리뷰)
  const idx3 = roadAreaIndex([{ rings: [rect(0, -15, 200, 15), rect(0, 185, 200, 215)], w: 30 }]);
  for (const m of measureLines(idx3, [{ pts: [[0, 0], [200, 0]], oneway: 1 }, { pts: [[200, 200], [0, 200]], oneway: 1 }])) assert.equal(m.width, 10.2);
});

test('실폭 층 굵기 · 비킴은 줌 14~20 어디서나 같은 m — 18 에서 멈추면 확대할수록 차도가 좁아지고 선 사이가 벌어진다', () => {
  // 지도 식 계산기(이 층들이 쓰는 것만) — npm 패키지를 부르지 않는다(npm ci 전에 도는 배포 시험)
  const evaluate = (expr, zoom, props) => {
    const run = sub => evaluate(sub, zoom, props);
    if (!Array.isArray(expr)) return expr;
    const [op, ...args] = expr;
    switch (op) {
      case 'literal': return args[0];
      case 'zoom': return zoom;
      case 'get': return props[args[0]];
      case 'has': return args[0] in props;
      case '!': return !run(args[0]);
      case '==': return run(args[0]) === run(args[1]);
      case '>': return run(args[0]) > run(args[1]);
      case '+': return args.reduce((sum, sub) => sum + run(sub), 0);
      case '*': return args.reduce((product, sub) => product * run(sub), 1);
      case '/': return run(args[0]) / run(args[1]);
      case 'max': return Math.max(...args.map(run));
      case 'coalesce': { for (const sub of args) { const value = run(sub); if (value !== undefined && value !== null) return value } return null }
      case 'case': { for (let index = 0; index + 1 < args.length; index += 2) if (run(args[index])) return run(args[index + 1]); return run(args[args.length - 1]) }
      case 'match': { const value = run(args[0]); for (let index = 1; index + 1 < args.length; index += 2) { const label = args[index]; if (Array.isArray(label) ? label.includes(value) : label === value) return run(args[index + 1]) } return run(args[args.length - 1]) }
      case 'interpolate': {
        const [kind, , ...stops] = args; assert.deepEqual(kind, ['exponential', 2]);
        const at = index => [stops[index * 2], stops[index * 2 + 1]], count = stops.length / 2;
        if (zoom <= at(0)[0]) return run(at(0)[1]);
        for (let index = 0; index + 1 < count; index++) {
          const [z0, out0] = at(index), [z1, out1] = at(index + 1);
          if (zoom <= z1) { const ratio = (2 ** (zoom - z0) - 1) / (2 ** (z1 - z0) - 1); return run(out0) + (run(out1) - run(out0)) * ratio }
        }
        return run(at(count - 1)[1]);
      }
      default: throw new Error(`계산기에 없는 식 ${op}`);
    }
  };
  const props = { class: 'primary', oneway: 1, cw: 10, sb: 3, co: -1, off: -2.5, n: 3 };
  const layers = cityLayers().map(x => x.layer).filter(layer => layer.id.startsWith('city-real-'));
  const metres = (layer, key, zoom) => evaluate(layer.paint[key], zoom, props) * MPP(zoom);
  const road = layers.find(layer => layer.id === 'city-real-road-primary');
  assert.ok(road, 'city-real-road-primary 층');
  for (const zoom of [14, 15, 16, 17, 18, 19, 20]) {
    assert.ok(Math.abs(metres(road, 'line-width', zoom) - 10) < 1e-6, `차도 굵기 z${zoom}`);
    assert.ok(Math.abs(metres(road, 'line-offset', zoom) + 2.5) < 1e-6, `차도 비킴 z${zoom}`);
  }
  // 차선 · 가운데 선(16 부터 보이는 층)도 18 위에서 m 그대로 — 차도와 같이 움직여야 차선이 차도 밖으로 안 나간다
  const lanes = layers.filter(layer => layer.paint?.['line-offset'] && !layer.id.startsWith('city-real-road-'));
  assert.ok(lanes.length > 0, '차선 층');
  for (const layer of lanes) {
    const at18 = metres(layer, 'line-offset', 18);
    for (const zoom of [19, 20]) assert.ok(Math.abs(metres(layer, 'line-offset', zoom) - at18) < 1e-6, `${layer.id} z${zoom}`);
  }
});

test('면 찾기: 고리 여럿(MultiPolygon 을 고리 목록 하나로 넘김)이면 둘째 고리 자리도 찾는다', () => {
  const idx = roadAreaIndex([{ rings: [rect(0, 0, 10, 10), rect(200, 0, 300, 10)], w: 10 }]);
  const [got] = measureLines(idx, [{ pts: [[200, 5], [300, 5]], oneway: 0 }]);
  assert.equal(got?.total, 10);
});

test('지도에 넘길 타일: road 층은 그대로 · OFM 차 길 선을 자리 그대로 line 에 · 면 위 선에만 잰 폭 칸', () => {
  const road = encodeLayer('road', [{ type: 3, parts: [rect(0, 1000, 2000, 1040)], props: { w: 20 } }]);
  const ofm = encodeLayer('transportation', [
    { type: 2, parts: [[[0, 1020], [2000, 1020]]], props: { class: 'primary', oneway: 1 } },        // 면 위 — 잰 폭
    { type: 2, parts: [[[2500, 1000], [2500, 3000]]], props: { class: 'tertiary' } },              // 면 밖 — 칸 없이(지도가 등급 폭)
    { type: 2, parts: [[[3000, 0], [3000, 4096]]], props: { class: 'path' } },                      // 도로가 아닌 선
    { type: 2, parts: [[[3500, 0], [3500, 4096]]], props: { class: 'minor', brunnel: 'tunnel' } }, // 굴 안
  ]);
  const tile = buildRoadTile(road, ofm, { z: 14, y: 6344 });
  const again = readRoadTile(tile);
  assert.equal(again.polys.length, 1); assert.equal(again.polys[0].w, 20);
  const line = readLines(tile, 'line').feats;
  assert.deepEqual(line.map(f => f.props.class), ['primary', 'tertiary']);
  assert.deepEqual(line[0].lines[0], [[0, 1020], [2000, 1020]], '길 자리 · 모양은 OFM 선 그대로');
  // 차도 폭 = w − 양쪽 띠(20 − 2×3.3), 한쪽 방향 13.4 m → 차로 4(도시 생활 · 버스와 같은 셈)
  assert.equal(line[0].props.cw, 13.4); assert.equal(line[0].props.sb, 3.3); assert.equal(line[0].props.n, 4);
  assert.equal(line[1].props.cw, undefined);
  assert.ok(readLines(buildRoadTile(road, ofm), 'line').feats.every(f => f.props.cw == null), '타일 자리를 모르면 미터로 못 잰다');
  // 면 자료가 없으면(204 · 503 · 수도권 밖) 선만 · 둘 다 없으면 빈 타일
  const bare = readLines(buildRoadTile(null, ofm, { z: 14, y: 6344 }), 'line').feats;
  assert.equal(bare.length, 2); assert.ok(bare.every(f => f.props.cw == null));
  assert.equal(buildRoadTile(null, null).length, 0);
});

test('line: 면 위 램프는 재지 않는다(지도가 등급 폭) · 큰길 줄의 폭 재기에 섞이지 않는다', () => {
  // 종각 우정국로처럼 큰길(오가는 길)과 그 옆을 비껴 도는 한쪽 방향 램프가 면 하나 위에
  const road = encodeLayer('road', [{ type: 3, parts: [rect(0, 1000, 2000, 1060)], props: { w: 30 } }]);
  const ofm = encodeLayer('transportation', [
    { type: 2, parts: [[[0, 1030], [2000, 1030]]], props: { class: 'secondary' } },
    { type: 2, parts: [[[2000, 1010], [0, 1050]]], props: { class: 'primary', oneway: 1, ramp: 1 } },
  ]);
  const line = readLines(buildRoadTile(road, ofm, { z: 14, y: 6344 }), 'line').feats;
  const main = line.filter(f => f.props.ramp == null), ramp = line.filter(f => f.props.ramp === 1);
  assert.equal(main.length, 1); assert.equal(ramp.length, 1);
  assert.equal(ramp[0].props.cw, undefined); assert.equal(ramp[0].props.n, undefined);
  // 큰길 줄 몫은 면 폭 그대로(램프가 반대 방향 짝으로 세져 반쪽이 되지 않는다): 30 − 2×kerbBand(30)
  const idx = roadAreaIndex([{ rings: [rect(0, 1000, 2000, 1060)], w: 30 }]);
  assert.equal(main[0].props.cw, Math.round(measureLines(idx, [{ pts: [[0, 1030], [2000, 1030]] }])[0].width * 10) / 10);
});

test('line: 오가는 길의 반쪽 선 둘은 차도를 짝 쪽으로 밀고(off) 인도는 바깥쪽에만(co) — 두 차도 사이가 비거나 인도 띠가 한복판에 서지 않게', () => {
  // 폭 40 m 면 하나를 동쪽 · 서쪽으로 가는 선 둘(10 m 사이)이 나눈다 — 한쪽 몫 20 m: 차도 13.7 · 바깥 인도 6.3
  const polys = [{ rings: [rect(0, -20, 200, 20)], w: 40 }];
  const runs = lineRuns(polys, [
    { lines: [[[0, -5], [200, -5]]], props: { class: 'primary', oneway: 1 } },
    { lines: [[[200, 5], [0, 5]]], props: { class: 'primary', oneway: 1 } },
    { lines: [[[0, 100], [200, 100]]], props: { class: 'primary' } },
  ], 1, 1);
  for (const run of runs.slice(0, 2)) {
    assert.equal(run.props.cw, 13.7);
    // 차도 가운데를 짝 반대쪽(선 방향 왼쪽 −)으로 13.7/2 − 10/2 = 1.85 → 안쪽 끝이 두 선 사이 가운데 · 인도 포함 띠는 거기서 6.3/2 더
    assert.ok(Math.abs(run.props.off + 1.85) < .06); assert.equal(run.props.co, -5);   // (소수 한 자리)
  }
  assert.equal(runs[2].props.off, undefined, '오가는 길 선 하나 · 면 밖 선은 밀지 않는다');
});

test('통로: 건물 안을 대부분 지나는 차 길 굴 묶음(낙원상가 밑 삼일대로처럼)만 건물 밑 통로 — line 에 땅 위 길처럼 · 건물 띄우기 점(서비스 빼고) · 진짜 지하차도 · 짧게 먹은 것은 빼고', () => {
  const roads = encodeLayer('transportation', [
    // 건물 밑 통로: 굴 조각 둘이 끝점으로 이어진 묶음 — 200 칸 중 건물 안 180 칸
    { type: 2, parts: [[[1000, 0], [1000, 100]]], props: { class: 'primary', brunnel: 'tunnel', oneway: 1 } },
    { type: 2, parts: [[[1000, 100], [1000, 200]]], props: { class: 'primary', brunnel: 'tunnel', oneway: 1 } },
    // 지하차도: 600 칸 중 건물 안 100 칸
    { type: 2, parts: [[[2000, 0], [2000, 600]]], props: { class: 'secondary', brunnel: 'tunnel' } },
    // 건물을 8 칸만 지나는 짧은 굴
    { type: 2, parts: [[[3000, 0], [3000, 10]]], props: { class: 'service', brunnel: 'tunnel' } },
    // 땅 위 길은 건물 안이어도 통로가 아니다(line 에 그냥 실린다)
    { type: 2, parts: [[[1000, 1000], [1000, 1200]]], props: { class: 'minor' } },
    // 서비스 통로(높은 건물 밑 주차장 길): line 에는 싣되 건물은 띄우지 않는다
    { type: 2, parts: [[[1500, 0], [1500, 200]]], props: { class: 'service', brunnel: 'tunnel' } },
  ]);
  const houses = scale => [
    { type: 3, parts: [rect(900, 20, 1100, 200).map(([x, y]) => [x * scale, y * scale])], props: {} },
    { type: 3, parts: [rect(1900, 100, 2100, 200).map(([x, y]) => [x * scale, y * scale])], props: {} },
    { type: 3, parts: [rect(2990, 2, 3010, 10).map(([x, y]) => [x * scale, y * scale])], props: {} },
    { type: 3, parts: [rect(900, 1000, 1100, 1200).map(([x, y]) => [x * scale, y * scale])], props: {} },
    { type: 3, parts: [rect(1400, 20, 1600, 200).map(([x, y]) => [x * scale, y * scale])], props: {} },
  ];
  const tile = buildRoadTile(null, concat([roads, encodeLayer('building', houses(1))]), { z: 14, y: 6344 });
  const line = readLines(tile, 'line').feats;
  assert.equal(line.filter(f => f.props.class === 'primary').length, 2, 'line 에 땅 위 길처럼(굴 표시 없이)');
  assert.ok(line.every(f => f.props.brunnel == null && f.props.class !== 'secondary'));
  assert.equal(line.filter(f => f.props.class === 'service').length, 1, '서비스 통로도 line 에');
  // 건물 띄우기 점은 낙원상가 상자(PASSAGE_LIFT_PLACES) 밖이면 없다 — 같은 통로라도 다른 곳 건물은 띄우지 않는다(2026-12-14)
  assert.equal(passagePoints(roads, encodeLayer('building', houses(1)), { z: 14, x: 13960, y: 6337 }), null, '상자와 겹치지 않는 타일');
  assert.equal(passagePoints(roads, encodeLayer('building', houses(1)), NAKWON_TILE), null, '상자가 든 타일이어도 상자 밖 통로');
  // 건물 층이 없으면 통로도 없다
  assert.equal(passagePoints(roads, encodeLayer('building', []), NAKWON_TILE), null);
});

// 낙원상가가 든 z14 타일(13971/6344): 건물 외곽이 타일 좌표 x 1407~1588 · y 1381~1739 쯤
const NAKWON_TILE = { z: 14, x: 13971, y: 6344 };
test('통로 건물 띄우기 점: 낙원상가 상자 안 통로만 · 서비스 빼고 · 건물 타일 좌표로', () => {
  const roads = encodeLayer('transportation', [
    { type: 2, parts: [[[1500, 1400], [1500, 1700]]], props: { class: 'primary', brunnel: 'tunnel', oneway: 1 } },   // 낙원상가 밑 삼일대로
    { type: 2, parts: [[[1450, 1400], [1450, 1700]]], props: { class: 'service', brunnel: 'tunnel' } },               // 같은 건물 밑 서비스 통로
    { type: 2, parts: [[[600, 1400], [600, 1700]]], props: { class: 'primary', brunnel: 'tunnel' } },                 // 같은 타일 · 상자 밖 건물
  ]);
  // 건물 타일 칸 수가 달라도(1024 칸이면 1/4) 점은 건물 타일 좌표로
  for (const [ext, k] of [[4096, 1], [1024, .25]]) {
    const houses = [rect(1420, 1408, 1580, 1700), rect(548, 1408, 652, 1700)].map(ring => ({ type: 3, parts: [ring.map(([x, y]) => [x * k, y * k])], props: {} }));
    const pts = passagePoints(roads, encodeLayer('building', houses, ext), NAKWON_TILE);
    assert.ok(pts && pts.length >= 2 * 20, '점 사이 4 칸쯤');
    for (let i = 0; i < pts.length; i += 2) { assert.ok(Math.abs(pts[i] - 1500 * k) < 1e-3, '삼일대로 통로만(서비스 · 상자 밖 빼고)'); assert.ok(pts[i + 1] >= 1400 * k && pts[i + 1] <= 1700 * k) }
  }
});

function concat(parts) { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length } return out }

test('타일 받기: OFM 주소가 생길 때까지 기다렸다 만든다(먼저 만들면 line 층 없는 타일이 캐시된다) · 기다리는 동안 취소되면 그만', async () => {
  let open, asked = 0;
  const ready = new Promise(resolve => { open = resolve });
  const job = loadRoadTile('syung-road://13/0/0', new AbortController().signal, () => { asked++; return null }, ready);   // (수도권 밖 타일 — 실폭도로는 안 받는다)
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(asked, 0, '주소가 생기기 전에는 OFM 주소를 묻지 않는다');
  open(); await job; assert.equal(asked, 1);
  const ac = new AbortController(), waiting = loadRoadTile('syung-road://13/0/0', ac.signal, () => null, new Promise(() => {}));
  ac.abort(); await assert.rejects(waiting, { name: 'AbortError' });
});


test('타일 셈 Worker 창구(map/tile_jobs.mts): Worker 가 없는 곳은 그 자리에서 같은 타일을 · 끊긴 일은 AbortError', async () => {
  assert.equal(typeof Worker, 'undefined', '(이 시험은 Worker 없는 길을 본다)');
  const road = encodeLayer('road', [{ type: 3, parts: [rect(0, 1000, 2000, 1040)], props: { w: 20 } }]);
  const ofm = encodeLayer('transportation', [{ type: 2, parts: [[[0, 1020], [2000, 1020]]], props: { class: 'primary', oneway: 1 } }]);
  const want = buildRoadTile(road, ofm, { z: 14, y: 6344 });
  assert.deepEqual(await buildRoadTileOff(road.slice(), ofm.slice(), { z: 14, y: 6344 }, new AbortController().signal), want);
  assert.deepEqual(await buildRoadTileOff(road.slice(), null, { z: 14, y: 6344 }, new AbortController().signal), road, 'OFM 이 없으면 받은 면 그대로');
  const ac = new AbortController(); ac.abort();
  await assert.rejects(buildRoadTileOff(road.slice(), ofm.slice(), { z: 14, y: 6344 }, ac.signal), { name: 'AbortError' });
});

test('타일 받기: 넘긴 셈(build)으로 만든다 — 지도는 Worker 창구를 넘긴다', async () => {
  let got = null;
  const out = await loadRoadTile('syung-road://13/0/0', new AbortController().signal, () => null, null, async (roads, ofm, at) => { got = { roads, ofm, at }; return new Uint8Array([7]) });
  assert.deepEqual(got, { roads: null, ofm: null, at: { z: 13, y: 0 } });
  assert.deepEqual([...new Uint8Array(out.data)], [7]);
});
