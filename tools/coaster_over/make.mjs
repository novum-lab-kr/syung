// 롤러코스터 선로가 건물 위로 넘는 자리 목록 web/coaster_over.json 을 만든다(개발 도구 · 손으로 고치지 않는다).
//   npm run build && python3 deploy/dev_server.py 8091     ← 다른 터미널에서 켜 둔다
//   node tools/coaster_over/make.mjs --port 8091           ← 건물 타일을 새로 받아 2~3분 걸린다
//   node tools/coaster_over/make.mjs --port 8091 --check   ← 쓰지 않고 지금 목록이 몇 곳을 넘기는지만 잰다
// 언제 다시 만드나: 국토부 건물 자료(/api/buildings)를 바꿔 운영에 올렸을 때 · 노선 길이나 고가 높이가 바뀌었을 때.
// 하는 일: ① 목록 없이 롤러코스터를 켜 전 노선 선로를 뽑고, 화면에 서는 건물(운영의 국토부 타일 + OpenFreeMap — web/map/building_merge.mts 로 합친 것)을 뚫는 자리를 적는다
//   ② 그 목록을 끼워 다시 뽑아, 다른 역 사이의 선로와 새로 겹치면 그 역 사이를 뺀다(겹침이 없을 때까지) ③ 새로 뚫는 곳이 없으면 쓴다
// 타일은 돌릴 때마다 새로 받는다(옛 건물로 만들지 않게). 되풀이해 시험할 때만 --tiles <폴더> 를 주면 거기 두고 다시 쓴다. playwright 자리는 PLAYWRIGHT_DIR(node_modules 폴더 · tools/perf 와 같다)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ZOOM, crossingPairs, pierced, spotList } from './measure.mjs';

const { values: opt } = parseArgs({ options: { port: { type: 'string', default: '8091' }, tiles: { type: 'string' }, check: { type: 'boolean', default: false } } });
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT_DIR ?? path.join(os.homedir(), 'syung-capd/node_modules'), '/'))('playwright');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/coaster_over.json');
const OWN_TILES = 'https://map.syung.novum-lab.com/api/buildings/14/{x}/{y}.pbf', PLANET = 'https://tiles.openfreemap.org/planet';
const TILES = opt.tiles ?? fs.mkdtempSync(path.join(os.tmpdir(), 'syung-coaster-over-'));
fs.mkdirSync(TILES, { recursive: true });
if (!opt.tiles) process.on('exit', () => fs.rmSync(TILES, { recursive: true, force: true }));

const planet = (await (await fetch(PLANET)).json()).tiles[0];
async function tile(name, url) {
  const file = path.join(TILES, name);
  if (!fs.existsSync(file)) {
    const reply = await fetch(url);
    if (![200, 204, 404].includes(reply.status)) throw new Error(`${url} ${reply.status}`);
    fs.writeFileSync(file, reply.status === 200 ? Buffer.from(await reply.arrayBuffer()) : '');
  }
  return new Uint8Array(fs.readFileSync(file));
}
const tileOf = (x, y) => Promise.all([tile(`kr-${x}-${y}.pbf`, OWN_TILES.replace('{x}', x).replace('{y}', y)), tile(`ofm-${x}-${y}.pbf`, planet.replace('{z}', 14).replace('{x}', x).replace('{y}', y))]);

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
// 목록 edges 를 끼워 롤러코스터를 켜고, 모든 역 사이의 선로를 화면 코드(trackPoint)에서 그대로 뽑는다.
//  base 를 주면 덧높이가 그것과 같은 역 사이는 점을 다시 뽑지 않고 base 의 것을 쓴다(전부 뽑으면 18초쯤 걸린다)
async function readTrack(edges, base) {
  const page = await (await browser.newContext({ viewport: { width: 1000, height: 700 }, locale: 'ko-KR' })).newPage();
  await page.addInitScript(() => { localStorage.setItem('subway-theme', 'light'); localStorage.setItem('syung.location-consent', '2026-12-01T00:00:00Z') });
  await page.route('**/coaster_over.json', route => route.fulfill({ json: { edges } }));
  await page.goto(`http://localhost:${opt.port}/`);
  await page.waitForFunction(() => window.__subwayWebGL?.map?.loaded?.(), null, { timeout: 90000 });
  await page.evaluate(() => window.__subwayWebGL.setCoaster(true));
  await page.waitForTimeout(6000);   // 선로 모양 · 고가 높이가 다 온 뒤에
  const track = await page.evaluate(({ zoom, known }) => {
    const view = window.__subwayWebGL, seen = new Set(), out = [], round = (value, digits) => +value.toFixed(digits);
    for (const [line, chunks] of Object.entries(view.paths)) for (const ids of chunks) for (let at = 1; at < ids.length; at++) {
      const lo = Math.min(ids[at - 1], ids[at]), hi = Math.max(ids[at - 1], ids[at]), id = `${line}:${lo}:${hi}`;
      if (seen.has(id) || !view.byId.has(lo) || !view.byId.has(hi)) continue;
      seen.add(id);
      const profile = view.coasterProfile(line, lo, hi), L = profile.n * profile.st, mu = profile.mu, plan = { t: { line }, seq: [view.byId.get(lo), view.byId.get(hi)], cum: [0, 1] };
      const ex = Array.from(profile.ex, value => round(value, 2));
      if (known[id] === ex.join()) { out.push({ id }); continue }
      const loop = view.loopD(L, lo, hi, line), n = Math.ceil(L / (loop ? 1 : 2));
      const pts = Array.from({ length: n + 1 }, (_, i) => { const spot = view.trackPoint(plan, i / n); return [round(spot.x / mu, 3), round(spot.y / mu, 3), round(spot.h / mu, 3), round(spot.roll || 0, 3), round(spot.r[0], 5), round(spot.r[1], 5)] });
      out.push({ id, line, lo, hi, L, mu, loop, off: view.trackPoint(plan, .5).off, ex, n, pts });
    }
    const body = view.cityViaduct.net.bodyPx(zoom), { lane } = view.cityViaduct.deck(zoom, body);
    return { edges: out, deck: { lane, body: view.cityViaduct.deck(zoom, body).body } };
  }, { zoom: ZOOM, known: Object.fromEntries((base?.edges ?? []).map(edge => [edge.id, edge.ex.join()])) });
  await page.context().close();
  track.edges = track.edges.map((edge, at) => edge.pts ? edge : base.edges[at]);
  return track;
}
const amount = (track, hits) => `${new Set(hits.map(hit => hit.edge)).size}개 역 사이 · ${Math.round(hits.reduce((sum, hit) => sum + track.edges[hit.edge].L / track.edges[hit.edge].n, 0))} m`;

try {
  const flat = await readTrack({}), before = await pierced(flat, tileOf), pairs = crossingPairs(flat);
  console.log(`역 사이 ${flat.edges.length} · 목록 없이 뚫는 곳 ${amount(flat, before)}`);
  const edges = opt.check ? JSON.parse(fs.readFileSync(OUT, 'utf8')).edges : spotList(flat, before);
  let track;
  for (;;) {
    track = await readTrack(edges, flat);
    const fresh = [...crossingPairs(track)].filter(([key]) => !pairs.has(key)), drop = new Set(fresh.flatMap(([, ids]) => ids).filter(id => edges[id]));
    for (const [key] of fresh) console.log('선로끼리 새로 겹침', key);
    if (opt.check || !fresh.length) break;
    if (!drop.size) throw new Error('목록에 없는 역 사이끼리 새로 겹친다');
    for (const id of drop) delete edges[id];
  }
  // 그대로인 역 사이는 앞에서 잰 것을 쓴다
  const moved = new Set(track.edges.flatMap((edge, number) => edge === flat.edges[number] ? [] : [number])), after = [...before.filter(hit => !moved.has(hit.edge)), ...await pierced(track, tileOf, moved)], was = new Set(before.map(hit => `${hit.edge}:${hit.i}`)), fresh = after.filter(hit => !was.has(`${hit.edge}:${hit.i}`));
  console.log(`목록 ${Object.keys(edges).length}개 역 사이 · 남은 뚫는 곳 ${amount(track, after)} · 새로 뚫는 곳 ${amount(track, fresh)}`);
  if (fresh.length) throw new Error('새로 뚫는 곳이 있어 쓰지 않는다');
  if (!opt.check) {
    const rows = Object.entries(edges).map(([id, edge]) => `  ${JSON.stringify(id)}: ${JSON.stringify(edge)}`).join(',\n');
    const about = {
      about: '롤러코스터 선로가 건물 위로 넘는 자리 — 손으로 고치지 않는다. 역 사이마다 L = 길이 m, at = [시작 m, 끝 m, 건물 꼭대기 m]',
      make: 'node tools/coaster_over/make.mjs --port 8091',
      buildings: `국토부 건물 ${OWN_TILES} + OpenFreeMap ${planet} (만든 날 ${new Date().toLocaleDateString('sv')})`,
    };
    fs.writeFileSync(OUT, `{\n${Object.entries(about).map(([key, value]) => `"${key}": ${JSON.stringify(value)}`).join(',\n')},\n"edges": {\n${rows}\n}}\n`);
    console.log(path.relative(process.cwd(), OUT), fs.statSync(OUT).size, '바이트');
  }
} finally { await browser.close() }
