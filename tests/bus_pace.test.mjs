import test from 'node:test';
import assert from 'node:assert/strict';
import {paceSums, addSums, paceTable, kst} from '../pipeline/bus_records.mjs';

// 버스 구간 빠르기 학습(pipeline/bus_records.mjs, 밤마다 bus_pace.mjs): 서 있던 칸은 느리게, 노선을 다 못 지난 시간대는 뺀다
const routes = new Map([['R', {path: {total: 1000}}]]);
const t = s => kst('20261014080000') + s * 1000;   // KST 08시

test('time between two observations goes to the 50 m pieces between them; standing still goes to the piece it stood in', () => {
  const track = [{t: t(0), d: 0}, {t: t(50), d: 500}, {t: t(80), d: 501}, {t: t(130), d: 1000}];   // 10 m/s, 500 m 에서 30초 섬
  const sums = paceSums(new Map([['R:1', track]]), routes);
  const [time, dist] = sums.R.hours[8];
  assert.equal(time[0], 5000); assert.equal(dist[0], 50);
  assert.equal(time[10], 30000 + Math.round(50000 * 49 / 499), '서 있던 30초 + 그 칸(501~550 m)을 지난 몫');
  const table = paceTable(addSums([sums, sums], routes));
  assert.equal(table.R.bin, 50);
  const pace = table.R.hours[8];
  assert.ok(pace[10] > 3 * pace[3], `정류장 칸이 느리다 (${pace[10]} vs ${pace[3]} ms/m)`);
  assert.ok(Math.abs(pace[3] - 100) < 30, '다른 칸은 약 10 m/s');
});

test('an hour that never covered the route, gaps over 90 s and backward jumps are not learned', () => {
  const sums = paceSums(new Map([['R:1', [{t: t(0), d: 0}, {t: t(20), d: 200}, {t: t(200), d: 400}, {t: t(210), d: 100}]]]), routes);
  assert.equal(sums.R.hours[8][1].reduce((a, b) => a + b, 0), 200, '첫 20초만');
  assert.deepEqual(paceTable(sums), {}, '200 m 로는 1 km 노선을 못 배운다');
  const changed = new Map([['R', {path: {total: 1200}}]]);
  assert.deepEqual(addSums([paceSums(new Map([['R:1', [{t: t(0), d: 0}, {t: t(60), d: 1000}]]]), routes)], changed), {}, '노선 길이가 바뀌면 옛 합은 버린다');
});

test('replayDay scores a day against the observations: learned pace beats not leading on a bus that keeps moving', async () => {
  const {replayDay} = await import('../pipeline/bus_records.mjs');
  const {buildBusPath} = await import('../web/bus/motion.mts');
  const path = buildBusPath([[127.0, 37.5], [127.05, 37.5]]);   // 동쪽으로 약 4.4 km
  path.stops = [];
  const rmap = new Map([['R', {id: 'R', path, approximate: false, sequences: []}]]);
  const stamp = ms => new Date(ms + 9 * 3600000).toISOString().replace(/\D/g, '').slice(0, 14);
  const rows = [];
  for (let s = 0; s <= 400; s += 30) {   // 10 m/s, 30초마다 받고 원자료는 15초 늦다
    const seen = t(s) - 15000, d = 10 * (s - 15) + 150;
    rows.push({routeId: 'R', vehId: '1', isrunyn: '1', sectOrd: '1', fetchedAt: new Date(t(s)).toISOString(), dataTm: stamp(seen),
      gpsX: String(127.0 + 0.05 * d / path.total), gpsY: '37.5'});
  }
  const table = {R: {bin: 50, hours: {8: new Array(Math.ceil(path.total / 50) + 1).fill(100)}}};   // 100 ms/m = 10 m/s 로 배움
  const out = replayDay(rows, rmap, table);
  assert.equal(out.trainedRoutes, 1);
  const none = out.results.none.gap30, pace = out.results.pace.gap30;
  assert.ok(none.n > 100 && pace.n === none.n);
  assert.ok(none.signedMedian < -100, `앞지르지 않으면 늘 뒤 (${none.signedMedian} m)`);
  assert.ok(pace.meanAbs < none.meanAbs / 2, `배운 빠르기는 훨씬 가깝다 (${pace.meanAbs} vs ${none.meanAbs} m)`);
  assert.equal(replayDay(rows, rmap, {}).trainedRoutes, 0, '배운 노선이 없으면 매기지 않는다');
});

test('sums older than the window are kept, and a route whose road changed starts over', async () => {
  const {keepSums, sameLine, lineShape} = await import('../pipeline/bus_records.mjs');
  const {buildBusPath} = await import('../web/bus/motion.mts');
  const line = coords => { const path = buildBusPath(coords); return {path, total: Math.round(path.total), shape: lineShape(path)}; };
  const east = line([[127.0, 37.5], [127.05, 37.5]]), north = line([[127.0, 37.5], [127.0, 37.5 + east.path.total / 111320]]);
  assert.ok(Math.abs(east.total - north.total) < east.total * .01, '길이는 같다');
  assert.equal(sameLine(east, east), true);
  assert.equal(sameLine(east, north), false, '길이가 같아도 다른 길이면 다른 선');
  assert.equal(sameLine({total: east.total}, north), true, '모양을 모르면 길이만 본다');
  const bins = Math.ceil(east.path.total / 50) + 1, full = (of, ms) => ({R: {total: of.total, shape: of.shape, hours: {8: [new Array(bins).fill(50 * ms), new Array(bins).fill(50)]}}});
  const at = of => new Map([['R', {path: of.path}]]);
  const kept = keepSums(keepSums({}, full(east, 100)), full(east, 200));
  assert.equal(paceTable(addSums([kept], at(east))).R.hours[8][3], 150, '두 날의 평균');
  assert.deepEqual(addSums([kept], at(north)), {}, '길이 바뀌면 옛 값은 안 쓴다');
  keepSums(kept, full(north, 300));
  assert.equal(paceTable(addSums([kept], at(north))).R.hours[8][3], 300, '바뀐 길은 새 관측으로만');
});

test('bus_pace.mjs keeps a learned route after 120 newer days without it, counts no day twice, and still learns', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), nodePath = await import('node:path');
  const {execFileSync} = await import('node:child_process');
  const {loadRoutes, ROOT} = await import('../pipeline/bus_records.mjs');
  const {busPointAt} = await import('../web/bus/motion.mts');
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'bus-pace-'));
  try {
    const routes = loadRoutes(), [first, second, third] = ['100100022', '100100075', '100100029'];
    fs.mkdirSync(`${dir}/bus`);
    const name = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '');
    const write = (i, rid, metres) => {   // 08시(KST)부터 25 m/s, 20초마다 — 한 시간대 안에 노선을 다 지난다
      const path = routes.get(rid).path, rows = [];
      for (let d = 0, k = 0; d < Math.min(metres, path.total) + 500; d += 500, k++) {   // 끝점까지(busPointAt 이 끝에서 멈춘다)
        const [lng, lat] = busPointAt(path, d).coordinate, sec = 8 * 3600 + k * 20, two = n => String(Math.floor(n)).padStart(2, '0');
        const clock = [sec / 3600, sec / 60 % 60, sec % 60].map(two), today = name(i);
        rows.push(JSON.stringify({routeId: rid, vehId: '1', isrunyn: '1', gpsX: String(lng), gpsY: String(lat), dataTm: today + clock.join(''),
          fetchedAt: `${today.slice(0, 4)}-${today.slice(4, 6)}-${today.slice(6)}T${clock.join(':')}+09:00`}));
      }
      fs.writeFileSync(`${dir}/bus/${name(i)}.jsonl`, rows.join('\n') + '\n');
    };
    const run = () => JSON.parse(execFileSync(process.execPath, [`${ROOT}/pipeline/bus_pace.mjs`, '--out', `${dir}/out`, '--records', `${dir}/bus`], {encoding: 'utf8', stdio: 'pipe'}));
    const web = () => JSON.parse(fs.readFileSync(`${dir}/out/web/index.json`, 'utf8'));
    const pace = rid => JSON.parse(fs.readFileSync(`${dir}/out/web/${rid}.json`, 'utf8')).hours;
    write(0, first, Infinity);
    run();
    assert.deepEqual(web().routes, [first]);
    const before = pace(first);
    for (let i = 1; i <= 125; i++) write(i, second, i === 1 ? Infinity : 1500);
    const out = run();
    assert.equal(out.archived, 6);
    assert.deepEqual(web(), {...web(), days: 126, routes: [first, second].sort()}, '120일이 넘어도 배운 노선이 남는다');
    assert.deepEqual(pace(first), before, '배운 값도 그대로');
    assert.equal(fs.readdirSync(`${dir}/out/days`).length, 120, '날 파일은 120개까지만');
    const again = pace(second);
    assert.equal(run().archived, 6, '다시 돌려도 두 번 더하지 않는다');
    assert.deepEqual(pace(second), again);
    write(126, third, Infinity);
    assert.equal(run().archived, 7);
    assert.deepEqual(web().routes, [first, second, third].sort(), '새로 관측한 노선은 계속 배운다');
    fs.writeFileSync(`${dir}/out/archive.json.gz`, 'broken');
    assert.throws(run, '모아 둔 합을 못 읽으면 멈춘다');
    assert.deepEqual(web().routes, [first, second, third].sort(), '그때도 낸 표는 그대로');
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});
