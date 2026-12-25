// 전 · 후 CPU 를 짝으로 재고 표로 낸다(개발 도구 — 운영에 안 들어간다).
//   node tools/perf/pairs.mjs --a base=8251 --b new=8252 --modes simcity,joseon --out 폴더 --cache 폴더 [--need 3 --most 6]
//   node tools/perf/pairs.mjs --a base=8251 --b new=8252 --out 폴더 --table        (이미 잰 것으로 표만)
// 짝은 A B · B A · A B … 차례로 잰다. 못 쓰는 회차(왕복이 10% 넘게 늘어짐 · 가만히 20초가 22초를 넘음 · 실패)가 있으면 그 짝을 통째로 버리고 다시 잰다 — 값이 좋고 나쁨은 버리는 까닭이 아니다.
// 가운데값 차이가 같은 쪽 회차끼리의 가장 큰 차이보다 작으면 「차이 없음」.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { MODES } from './places.mjs';

const { values: opt } = parseArgs({ options: {
  a: { type: 'string' }, b: { type: 'string' }, modes: { type: 'string', default: 'all' }, out: { type: 'string', default: '.' }, cache: { type: 'string' },
  need: { type: 'string', default: '3' }, most: { type: 'string', default: '6' }, table: { type: 'boolean', default: false },
} });
const [left, right] = [opt.a, opt.b].map((side) => { const [name, port] = side.split('='); return { name, port } });
const tool = fileURLToPath(new URL('./modes.mjs', import.meta.url)), book = path.join(opt.out, `pairs-${left.name}-${right.name}.jsonl`);
const ids = opt.modes === 'all' ? Object.keys(MODES) : opt.modes.split(',');
const usable = (run) => Boolean(run) && !run.stretched && run.idle.seconds <= 22 && run.errors.length === 0;

function once(side, id) {
  const tag = `pair-${side.name}`, file = path.join(opt.out, `${tag}.jsonl`), before = fs.existsSync(file) ? fs.statSync(file).size : 0;
  spawnSync(process.execPath, [tool, '--port', side.port, '--modes', id, '--pass', 'cpu', '--tag', tag, '--out', opt.out, ...(opt.cache ? ['--cache', opt.cache] : [])], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (!fs.existsSync(file) || fs.statSync(file).size === before) return null;   // 실패한 회차는 줄을 안 남긴다
  return JSON.parse(fs.readFileSync(file, 'utf8').trim().split('\n').at(-1));
}

if (!opt.table) for (const id of ids) {
  for (let turn = 0, good = 0; turn < Number(opt.most) && good < Number(opt.need); turn++) {
    const runs = {};
    for (const side of turn % 2 ? [right, left] : [left, right]) runs[side.name] = once(side, id);
    const ok = usable(runs[left.name]) && usable(runs[right.name]); if (ok) good++;
    fs.appendFileSync(book, JSON.stringify({ mode: id, turn, ok, a: runs[left.name], b: runs[right.name] }) + '\n');
    console.log(id, turn, ok ? '씀' : '버림', [left, right].map((side) => { const run = runs[side.name]; return run ? `${side.name} 밀 때 ${run.pan.renderer} · 가만히 ${run.idle.renderer} · 부하 ${run.load1m}` : `${side.name} 실패` }).join(' | '));
  }
}

const VALUES = [['로딩 ms', (run) => run.load.ms], ['로딩 CPU 초', (run) => run.load.renderer], ['짓기 ms', (run) => run.pan.buildMs], ['가만히 렌더러', (run) => run.idle.renderer], ['가만히 GPU 프로세스 CPU', (run) => run.idle.gpu], ['가만히 GPU 일한 초', (run) => run.idle.gpuTime], ['밀 때 렌더러', (run) => run.pan.renderer], ['밀 때 GPU 프로세스 CPU', (run) => run.pan.gpu], ['밀 때 GPU 일한 초', (run) => run.pan.gpuTime], ['민 뒤 렌더러 MB', (run) => run.pan.rssMB?.renderer], ['밀 때 지도 fps', (run) => run.pan.mapFps]];
const middle = (list) => { const sorted = [...list].sort((one, two) => one - two), half = sorted.length >> 1; return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2 };
const spread = (list) => Math.max(...list) - Math.min(...list);
const lines = fs.readFileSync(book, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
console.log(`\n| 모드 | ${VALUES.map(([name]) => name).join(' | ')} | 짝(버림) · 부하 |\n|${'---|'.repeat(VALUES.length + 2)}`);
for (const id of ids) {
  const all = lines.filter((line) => line.mode === id), good = all.filter((line) => line.ok); if (!all.length) continue;
  const cells = VALUES.map(([, value]) => {
    if (good.length < Number(opt.need)) return '안 잼';
    const before = good.map((line) => value(line.a)), after = good.map((line) => value(line.b)), one = middle(before), two = middle(after);
    if (![...before, ...after].every(Number.isFinite)) return '안 잼';   // (맥이 아니면 GPU 시간이 없다 · 예전에 잰 줄에는 칸이 없다)
    const same = Math.abs(two - one) <= Math.max(spread(before), spread(after)), percent = one ? `${two > one ? '+' : ''}${Math.round((two / one - 1) * 100)}%` : '—';
    return `${+one.toFixed(2)} → ${+two.toFixed(2)} (${same ? '차이 없음' : percent})`;
  });
  const loads = good.flatMap((line) => [line.a.load1m, line.b.load1m]);
  console.log(`| ${id} | ${cells.join(' | ')} | ${good.length}(${all.length - good.length}) · ${loads.length ? `${Math.min(...loads)}~${Math.max(...loads)}` : '-'} |`);
}
