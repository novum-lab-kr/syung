// 건물 타일 짓기 시간만 재기(개발 도구 — 브라우저 없이 node 로, worker.mts 와 같은 차례). 화면 · 다른 일과 섞이지 않는 값이다.
//   node tools/perf/build.mjs --web dist/web --cache 폴더 [--modes simcity,joseon] [--rounds 8] — 캐시는 modes.mjs 가 받아 둔 것
// 한 회 = 캐시에 있는 건물 타일 전부. firstMs · ms 는 CPU 시간(맥 부하에 덜 흔들린다), packMs 는 마지막에 묶는 몫(벽시계). 첫 회(코드가 데워지기 전)와 그 뒤 가운데값을 따로 적는다.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values: opt } = parseArgs({ options: { web: { type: 'string', default: 'dist/web' }, cache: { type: 'string' }, modes: { type: 'string', default: 'simcity,joseon,coaster,terran,zerg,protoss,retro,greece,netherlands,paris,egypt' }, rounds: { type: 'string', default: '8' }, tag: { type: 'string', default: 'run' } } });
const load = (name) => import(pathToFileURL(path.resolve(opt.web, name)).href);
const [{ decodeTile }, { TileBuilder, resolvePack }, { createModeRegistry }] = await Promise.all(['city/mvt.mjs', 'city/mesh.mjs', 'modes/index.mjs'].map(load));
await Promise.all(['modes/joseon/hanok.mjs', 'modes/starcraft/race_buildings.mjs', 'modes/nations/parts.mjs'].map(load));
const definitions = (await Promise.all(['basic', 'simcity', 'joseon', 'coaster', 'starcraft', 'retro', 'nations'].map((name) => load(`modes/${name}/index.mjs`))))
  .flatMap((module) => Object.values(module)).flat().filter((value) => value && typeof value === 'object' && value.id && value.settings);
const registry = createModeRegistry([...new Map(definitions.map((mode) => [mode.id, mode])).values()]);

const files = new Map();
for (const name of fs.readdirSync(opt.cache)) if (name.endsWith('.json')) { const { url, status } = JSON.parse(fs.readFileSync(path.join(opt.cache, name), 'utf8')); if (status === 200) files.set(new URL(url).pathname, path.join(opt.cache, name.slice(0, -5))) }
const tiles = [...files].filter(([url]) => url.startsWith('/api/buildings/14/')).map(([url, file]) => {
  const [x, y] = url.match(/14\/(\d+)\/(\d+)\.pbf/).slice(1).map(Number), base = [...files].find(([other]) => other.startsWith('/planet/') && other.endsWith(`/14/${x}/${y}.pbf`));
  return base && { x, y, buildings: fs.readFileSync(file), ground: fs.readFileSync(base[1]) };
}).filter(Boolean);
if (!tiles.length) throw new Error('캐시에 건물 타일이 없다 — modes.mjs 를 먼저 돌린다');

const middle = (list) => [...list].sort((left, right) => left - right)[Math.floor(list.length / 2)];
for (const id of opt.modes.split(',')) {
  const pack = resolvePack(registry.settings(id).city.pack), totals = [], packing = []; let triangles = 0;
  for (let round = 0; round < Number(opt.rounds); round++) {
    let last = 0; triangles = 0; const cpu = process.cpuUsage();
    for (const { x, y, buildings, ground } of tiles) {
      const landuse = decodeTile(ground, new Set(['landuse'])).landuse || null, building = decodeTile(buildings, new Set(['building'])).building || null;
      const builder = new TileBuilder({ z: 14, x, y, extent: building?.extent || 4096, buildings: building, landuse, passages: null }, pack, { phone: true, through: null });
      while (!builder.step(1e9));
      const middleTime = performance.now(), mesh = builder.result(), end = performance.now();
      last += end - middleTime; triangles += mesh.idx.length / 3;
    }
    const used = process.cpuUsage(cpu); totals.push((used.user + used.system) / 1000); packing.push(last);
  }
  console.log(JSON.stringify({ tag: opt.tag, mode: id, tiles: tiles.length, triangles, firstMs: Math.round(totals[0]), ms: Math.round(middle(totals.slice(1))), packMs: Math.round(middle(packing.slice(1))) }));
}
