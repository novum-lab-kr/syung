// 길찾기 버스 시간 보정: 시간표(KTDB GTFS)의 타는 시간을 실제 운행 기록에 맞추는 계수 → data/bus-ride-time.json (길찾기 journey_graph.py 가 읽는다)
//   node pipeline/build_bus_ride_time.mjs <날별 요약 폴더> [--check]      (--check 는 채점만 하고 파일을 쓰지 않는다)
// 날별 요약: bus_pace.mjs 가 밤마다 남기는 서버 /var/lib/subway-live/bus-pace/days/YYYYMMDD.json.gz(노선 · 시간대 · 50 m 칸의 시간 · 거리 합).
// data/bus.json 도 있어야 한다. 바깥에서 받는 것은 없다.
// 1. 서울 버스 노선을 3 km 안팎으로 잘라 (그 날 그 시간대에 실제로 걸린 초, 시간표 초, 정류장 수)를 모은다
// 2. 실제 = a × 시간표 + b × 정류장 수 — 서울(in)과 서울 밖(out · 양 끝이 모두 서울 밖 정류장)을 따로
// 3. 거기에 곱하는 요일 3종(평일 · 토 · 일과 공휴일) × 시간대 배율
// 채점은 맞출 때 쓴 노선과 날을 모두 뺀 것으로 한다.
import fs from 'node:fs';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {ROOT, PACE_BIN_M, loadRoutes} from './bus_records.mjs';

const PIECE_M = 3000, END_M = 300;   // 구간 길이 · 노선 양 끝은 뺀다(차고지 · 쉬는 시간이 섞인다)
const COVER = .9, THIN_M = 25;       // 구간의 이만큼은 기록이 있어야 · 칸에 이만큼은 달린 기록이 있어야 쓴다
const SAME_STOP_M = 60;
const MIN_HOUR = 300;                // 시간대 표본이 이보다 적으면 가장 가까운 시간대 값을 쓴다(밤 0~4시)
const HOLIDAYS = new Set(['20261009', '20261225']);   // 기록이 있는 기간의 공휴일(server/clock.py HOLIDAYS)

export const dayKind = day => {   // 0 평일 · 1 토 · 2 일 · 공휴일 — journey_graph._day_kind 와 같다
  const week = new Date(Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6, 8))).getUTCDay();
  if (week === 0 || HOLIDAYS.has(day)) return 2;
  return week === 6 ? 1 : 0;
};

const metres = (a, b) => Math.hypot((a[0] - b[0]) * 88300, (a[1] - b[1]) * 111000);

// 노선의 정류장마다 같은 이름 시간표 패턴의 자리(없으면 null) — 많이 맞은 패턴부터
function timetables(spots, patterns, busStops) {
  const found = [];
  for (const pattern of patterns) {
    const at = new Array(spots.length).fill(null);
    let from = 0, count = 0;
    const near = (spot, k) => metres([busStops[pattern.s[k]][2], busStops[pattern.s[k]][1]], [spot.lng, spot.lat]) < SAME_STOP_M;
    spots.forEach((spot, i) => {
      const last = count ? Math.min(pattern.s.length, from + 12) : pattern.s.length;
      for (let k = from; k < last; k++) if (near(spot, k)) { at[i] = k; from = k + 1; count++; break; }
    });
    if (count > 10) found.push({at, pattern, count});
  }
  return found.sort((a, b) => b.count - a.count);
}

function pieces(dir) {
  const read = name => JSON.parse(fs.readFileSync(`${ROOT}/data/${name}`, 'utf8'));
  const routes = loadRoutes(), bus = read('bus.json');
  const raw = new Map(read('bus/routes.json').routes.map(r => [r.id, r])), stops = new Map(read('bus/stops.json').stops.map(s => [s.id, s]));
  const byName = new Map(), plans = new Map(), out = [];
  for (const pattern of bus.patterns) {
    const name = bus.routes[pattern.r][0];
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(pattern);
  }
  for (const file of fs.readdirSync(dir).filter(f => /^\d{8}\.json\.gz$/.test(f)).sort()) {
    const day = file.slice(0, 8), sums = JSON.parse(zlib.gunzipSync(fs.readFileSync(`${dir}/${file}`)));
    for (const [rid, sum] of Object.entries(sums.routes)) {
      const route = routes.get(rid);
      if (!route || Math.abs(route.path.total - sum.total) > route.path.total * .01) continue;   // 없어졌거나 선이 바뀐 노선
      const ids = raw.get(rid).stopIds.filter(id => stops.has(id));
      if (!plans.has(rid)) plans.set(rid, timetables(ids.map(id => stops.get(id)), byName.get(route.name) || [], bus.stops));
      const at = route.path.stops.map(s => s.distance), end = route.path.total - END_M;
      for (const [hour, [time, dist]] of Object.entries(sum.hours)) {
        let i = at.findIndex(d => d > END_M);
        while (i >= 0 && i < at.length - 1) {
          const j = at.findIndex((d, n) => n > i && d - at[i] >= PIECE_M);
          if (j < 0 || at[j] > end) break;
          let real = 0, seen = 0;
          for (let k = Math.floor(at[i] / PACE_BIN_M); k * PACE_BIN_M < at[j]; k++) {
            const part = Math.min(at[j], (k + 1) * PACE_BIN_M) - Math.max(at[i], k * PACE_BIN_M);
            if (dist[k] > THIN_M) { real += time[k] / dist[k] * part / 1000; seen += part; }
          }
          const length = at[j] - at[i], cover = seen / length;
          const plan = plans.get(rid).find(p => p.at[i] != null && p.at[j] != null && p.at[j] > p.at[i]);
          if (cover >= COVER && plan) {
            real /= cover;
            const table = plan.pattern.t[plan.at[j]] - plan.pattern.t[plan.at[i]], speed = length / real * 3.6;
            if (table > 0 && speed >= 3 && speed <= 70) out.push({day, kind: dayKind(day), hour: +hour, route: route.name, real, table, stops: j - i,
              out: ids[i][0] !== '1' && ids[j][0] !== '1'});
          }
          i = j;
        }
      }
    }
  }
  return out;
}

// 실제 = a × 시간표 + b × 정류장 수 (짧은 구간도 같은 비중 — 시간표 초로 나눈 무게의 최소제곱)
export function line(rows) {
  let tt = 0, tn = 0, nn = 0, ty = 0, ny = 0;
  for (const {table, stops, real} of rows) {
    const w = 1 / table;
    tt += w * table * table; tn += w * table * stops; nn += w * stops * stops; ty += w * table * real; ny += w * stops * real;
  }
  const det = tt * nn - tn * tn;
  return [(ty * nn - ny * tn) / det, (ny * tt - ty * tn) / det];
}

export function fit(rows) {
  const model = {in: line(rows.filter(r => !r.out)), out: line(rows.filter(r => r.out))};
  const cells = [0, 1, 2].map(() => Array.from({length: 24}, () => ({n: 0, real: 0, base: 0})));
  for (const r of rows) {
    const cell = cells[r.kind][r.hour];
    cell.n++; cell.real += r.real; cell.base += base(model, r);
  }
  model.hours = cells.map(day => day.map((_, hour) => {
    const gap = h => Math.min((h - hour + 24) % 24, (hour - h + 24) % 24);
    const near = day.map((cell, h) => ({cell, h})).filter(x => x.cell.n >= MIN_HOUR).sort((a, b) => gap(a.h) - gap(b.h))[0];
    return near ? near.cell.real / near.cell.base : 1;
  }));
  return model;
}

const base = (model, r) => { const [a, b] = r.out ? model.out : model.in; return a * r.table + b * r.stops; };
export const guess = (model, r) => base(model, r) * model.hours[r.kind][r.hour];

function report(name, pairs) {
  const mean = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
  const off = rows => `${Math.round(mean(rows.map(([r, sec]) => Math.abs(sec - r.real))))}초(치우침 ${Math.round(mean(rows.map(([r, sec]) => sec - r.real)))})`;
  console.log(`${name}: 평균 오차 ${off(pairs)} · 평일 17~19시 ${off(pairs.filter(([r]) => !r.kind && r.hour >= 17 && r.hour <= 19))} · 서울 밖 ${off(pairs.filter(([r]) => r.out))}`);
}

function main() {
  const args = process.argv.slice(2), dir = args.find(a => !a.startsWith('--'));
  if (!dir) { console.error('쓰는 법: node pipeline/build_bus_ride_time.mjs <날별 요약 폴더> [--check]'); process.exit(2); }
  const rows = pieces(dir), days = [...new Set(rows.map(r => r.day))].sort(), names = [...new Set(rows.map(r => r.route))].sort();
  console.log(`${days.length}일(${days[0]} ~ ${days.at(-1)}) · ${names.length}개 노선 · ${rows.length}개 구간`);
  const dayGroup = new Map(days.map((d, i) => [d, i % 4])), routeGroup = new Map(names.map((n, i) => [n, i % 5])), blind = [];
  for (let g = 0; g < 5; g++) for (let d = 0; d < 4; d++) {
    const model = fit(rows.filter(r => routeGroup.get(r.route) !== g && dayGroup.get(r.day) !== d));
    for (const r of rows) if (routeGroup.get(r.route) === g && dayGroup.get(r.day) === d) blind.push([r, guess(model, r)]);
  }
  report('시간표 그대로', rows.map(r => [r, r.table]));
  report('보정(노선 · 날을 뺀 채점)', blind);
  const model = fit(rows), round = (value, digits) => +value.toFixed(digits);
  const file = {
    from: days[0], to: days.at(-1), days: days.length, routes: names.length, pieces: rows.length,
    in: [round(model.in[0], 3), round(model.in[1], 1)], out: [round(model.out[0], 3), round(model.out[1], 1)],
    hours: model.hours.map(day => day.map(value => round(value, 3))),
  };
  console.log(JSON.stringify(file));
  if (!args.includes('--check')) fs.writeFileSync(`${ROOT}/data/bus-ride-time.json`, JSON.stringify(file) + '\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
