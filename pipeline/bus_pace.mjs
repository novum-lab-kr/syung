// 밤마다: 버스 기록으로 노선 구간 빠르기를 배워 화면이 읽을 파일로 낸다(덕배 2026-10-14). retrain_live_timing.py 가 부른다.
//   node pipeline/bus_pace.mjs --web /var/www/syung [--out 폴더] [--records 폴더]   (--web 없으면 계산 · 저장만, 웹 폴더는 안 건드린다)
// 1. 다 받은 날(오늘 KST 전)마다 노선 · 시간대 · 50 m 칸의 시간 · 거리 합을 한 번만 만든다: STATE/bus-pace/days/YYYYMMDD.json.gz
//    (그 날 기록 파일 크기가 바뀌면 다시)
//    노선마다 그때 선의 모양(shape)도 적어 둔다 — 길이 바뀐 노선의 옛 합을 쓰지 않으려고
// 2. 최근 KEEP_DAYS 일보다 오래된 날 합은 STATE/bus-pace/archive.json.gz 하나에 더하고 날 파일은 지운다: 학습 호출을 꺼
//    (server/config.py BUS_LIVE_SAMPLE) 새 관측이 없는 노선 · 시간대도 배운 값이 남는다. 노선 수만큼만 커진다
// 3. archive 와 최근 날 합을 더해 노선마다 {bin, hours: {시: [ms/m]}} → STATE/bus-pace/web/<노선>.json + index.json(배운 노선 목록)
// 4. --web 이면 그 폴더의 data/bus/pace/ 에도 같은 파일(배포는 deploy.sh 가 STATE 것을 새 릴리스에 넣는다)
// 5. 채점: 아직 안 한 날마다 그 전 날들로 배운 빠르기로 그 날을 다시 그려(bus_records.mjs replayDay) 방식별 거리 오차
//    → STATE/bus-pace/scores.json(학습 현황 페이지가 build_learning_stats.py 로 읽는다). 처음 한 번은 날마다 약 20초
import fs from 'node:fs';
import zlib from 'node:zlib';
import {STATE, dayFile, readDay, loadRoutes, tracks, paceSums, addSums, keepSums, lineShape, sameLine, paceTable, replayDay} from './bus_records.mjs';

const KEEP_DAYS = 120;
const SUMS_VERSION = 1;   // 합 만드는 법이 바뀌면 올린다 — 저장한 날 합을 다시 만든다
const SCORE_VERSION = 1;   // 채점 · 그리기(web/bus/motion.mjs)가 바뀌면 올린다 — 모든 날을 다시 채점한다

function writeAtomic(file, text) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, text); fs.chmodSync(tmp, 0o644); fs.renameSync(tmp, file);
}
const readZip = file => JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8'));
const writeZip = (file, data) => writeAtomic(file, zlib.gzipSync(JSON.stringify(data)));

// 하루 합: 저장한 것이 있고 기록이 그대로면 그것(기록 파일이 없어졌어도 저장한 합은 쓴다), 아니면 기록에서 만든다
function daySums(OUT, records, day, routes, made) {
  const src = dayFile(day, records), saved = `${OUT}/days/${day}.json.gz`, stamp = src ? fs.statSync(src).size : 0;
  let entry = null, changed = false;
  try { entry = readZip(saved); } catch { entry = null; }
  if (!entry || (src && (entry.stamp !== stamp || entry.v !== SUMS_VERSION))) {
    entry = {schemaVersion: 1, v: SUMS_VERSION, day, stamp, routes: src ? paceSums(tracks(readDay(src), routes), routes) : {}};
    changed = true; made.push(day);
  }
  for (const [rid, r] of Object.entries(entry.routes)) {   // 모양을 적기 전(2026-12-28)에 만든 합에도 채운다
    const path = routes.get(rid)?.path;
    if (!r.shape && path && sameLine(path, r)) { r.shape = lineShape(path); changed = true; }
  }
  if (changed) writeZip(saved, entry);
  return entry;
}

// 날마다 그 전 날들로만 배운 것으로 채점한다(그 날을 미리 본 값으로 매기지 않게). 첫 날은 배운 게 없어 건너뛴다
function score(OUT, records, archive, days, sums, stamps, routes) {
  const file = `${OUT}/scores.json`, made = [];
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')).days || {}; } catch { saved = {}; }
  const out = {};
  days.forEach((day, i) => {
    const old = saved[day];
    if (old && old.v === SCORE_VERSION && old.stamp === stamps[i]) { out[day] = old; return; }   // 한 번 매긴 날은 그대로(창이 밀려도)
    if (!(i || archive.days) || !dayFile(day, records)) return;
    const table = paceTable(addSums([archive.routes, ...sums.slice(0, i)], routes));
    if (!Object.keys(table).length) return;
    const rows = readDay(dayFile(day, records)).filter(r => routes.has(r.routeId));
    out[day] = {v: SCORE_VERSION, stamp: stamps[i], trainDays: archive.days + i, ...replayDay(rows, routes, table)};
    made.push(day);
  });
  writeAtomic(file, JSON.stringify({schemaVersion: 1, generatedAt: new Date().toISOString(), days: out}));
  return made;
}

function main() {
  const a = process.argv.slice(2), opt = name => a.includes(name) ? a[a.indexOf(name) + 1] : null;
  const web = opt('--web'), OUT = opt('--out') || `${STATE}/bus-pace`, records = opt('--records') || `${STATE}/bus`;   // --out · --records: 시험할 때 다른 폴더
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10).replaceAll('-', '');
  fs.mkdirSync(`${OUT}/days`, {recursive: true}); fs.mkdirSync(`${OUT}/web`, {recursive: true});
  // archive: {through: 마지막으로 더한 날, days: 더한 날 수, routes: 합}. 있는데 못 읽으면 멈춘다(빈 것으로 덮어 배운 값을 잃지 않게)
  const archiveFile = `${OUT}/archive.json.gz`;
  let archive = fs.existsSync(archiveFile) ? readZip(archiveFile) : null;
  if (archive?.v !== SUMS_VERSION) archive = {schemaVersion: 1, v: SUMS_VERSION, through: '', days: 0, routes: {}};   // 합 만드는 법이 바뀌면 남아 있는 기록으로 처음부터
  const all = [...new Set([...fs.readdirSync(records), ...fs.readdirSync(`${OUT}/days`)].map(f => f.slice(0, 8)))]
    .filter(d => /^\d{8}$/.test(d) && d < today && d > archive.through).sort();
  const old = all.slice(0, -KEEP_DAYS), days = all.slice(-KEEP_DAYS);
  const routes = loadRoutes(), made = [], sums = [], stamps = [];
  for (const day of old) { keepSums(archive.routes, daySums(OUT, records, day, routes, made).routes); archive.through = day; archive.days++; }
  if (old.length) writeZip(archiveFile, archive);   // 날 파일을 지우기 전에. 사이에 끊겨도 through 가 두 번 더하지 않게 한다
  for (const day of days) { const entry = daySums(OUT, records, day, routes, made); sums.push(entry.routes); stamps.push(entry.stamp); }
  for (const f of fs.readdirSync(`${OUT}/days`)) if (f.endsWith('.json.gz') && f.slice(0, 8) <= archive.through) fs.rmSync(`${OUT}/days/${f}`);   // archive 에 더한 날
  const table = paceTable(addSums([archive.routes, ...sums], routes)), at = new Date().toISOString();
  const files = {'index.json': JSON.stringify({schemaVersion: 1, generatedAt: at, days: archive.days + days.length, routes: Object.keys(table).sort()})};
  for (const [rid, r] of Object.entries(table)) files[`${rid}.json`] = JSON.stringify({schemaVersion: 1, routeId: rid, generatedAt: at, ...r});
  const targets = [`${OUT}/web`];
  if (web) { fs.mkdirSync(`${web}/data/bus/pace`, {recursive: true}); fs.chmodSync(`${web}/data/bus/pace`, 0o755); targets.push(`${web}/data/bus/pace`); }
  for (const dir of targets) {
    for (const [name, text] of Object.entries(files)) writeAtomic(`${dir}/${name}`, text);
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.json') && !files[f]) fs.rmSync(`${dir}/${f}`);   // 이제 못 쓰는 노선(노선 자료가 바뀜 등)
  }
  const scored = score(OUT, records, archive, days, sums, stamps, routes);
  console.log(JSON.stringify({days: archive.days + days.length, archived: archive.days, made, scored, routes: Object.keys(table).length,
    hours: Object.values(table).reduce((s, r) => s + Object.keys(r.hours).length, 0), web: !!web}));
}

main();
