// 내릴 역 시각의 재료(역 사이 시간 · 서 있는 시간)가 웹과 서버에서 모든 칸이 같은지: 실제 web/trains/plan.mts 와 실제 server journey_graph 를 같은 자료로 돌려 견준다.
//  셈 규칙은 tests/ride_alight_time.test.mjs(웹) · tests/test_ride_activity.py(서버)
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const EDGES = read('data/ktdb-gtfs-2025/edge_times.json'), TIMING = read('data/live-timing.json');
// 서버는 Python 3.10 부터(맥 기본 python3 는 3.9)
const PYTHON = ['python3', 'python3.13', 'python3.12', 'python3.11', 'python3.10'].find(name => spawnSync(name, ['-c', 'import sys; sys.exit(sys.version_info < (3, 10))']).status === 0);
// 길찾기가 아는 이웃 역(ADJ — 양쪽 방향)을 모두 낸다. 밤 재학습 값 대신 웹 쪽과 같은 data/ 의 값으로
const DUMP = `
import json
from server.services import journey_graph as graph
graph.LIVE_TIMING = graph.journey_data.TIMING
out = {"hops": {}, "stand": {}}
for line, near in graph.ADJ.items():
    pace, out["stand"][line] = graph._web_timing(line)
    for a, others in near.items():
        for b in others:
            out["hops"][f"{line}:{a}:{b}"] = graph._web_hop(line, a, b, pace)
print(json.dumps(out))
`;

test('역 사이 시간 · 서 있는 시간: 모든 노선 · 모든 칸이 웹과 같다', {skip: PYTHON ? false : 'Python 3.10 이상이 없다'}, async context => {
  context.mock.method(globalThis, 'fetch', async url => ({ok: true, json: async () => String(url).includes('edge_times') ? EDGES : TIMING}));
  const {createTrainPlanner} = await import('../web/trains/plan.mts');
  const planner = createTrainPlanner({stations: [], stationByLine: {get: () => ({id: 1})}, key: String, normStatus: String, getTrains: () => [], isRide: () => null});
  await new Promise(resolve => setTimeout(resolve, 0));
  const ran = spawnSync(PYTHON, ['-c', DUMP], {cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8});
  assert.equal(ran.status, 0, ran.stderr);
  const server = JSON.parse(ran.stdout), web = {hops: {}, stand: {}};
  for (const cell of Object.keys(server.hops)) {
    const [line, from, to] = cell.split(':');
    web.hops[cell] = planner.hopSeconds(line, Number(from), Number(to));
  }
  for (const line of Object.keys(server.stand)) web.stand[line] = planner.alightNews({t: {line, station: '', status: '도착'}}).standS;
  assert.deepEqual(server, web);
  // 빠진 칸 없이: 웹 자료의 칸마다 양쪽 방향이 서버에도 있고, 값이 비지 않았다
  assert.ok(Object.keys(EDGES.edges).length > 700);
  for (const cell of Object.keys(EDGES.edges)) {
    const [line, from, to] = cell.split(':');
    assert.ok(server.hops[`${line}:${from}:${to}`] > 0 && server.hops[`${line}:${to}:${from}`] > 0, cell);
  }
});
