// shots.mjs 로 찍은 두 묶음을 화소로 견준다: node tools/perf/compare.mjs --out 폴더 --a base --b new  → 다른 화소 수 · 크게(16 넘게) 다른 화소 수 · 가장 큰 차이 · 다른 자리 상자
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { MODES, VIEWS } from './places.mjs';

const { values: opt } = parseArgs({ options: { out: { type: 'string', default: '.' }, a: { type: 'string' }, b: { type: 'string' } } });
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT_DIR ?? path.join(os.homedir(), 'syung-capd/node_modules'), '/'))('playwright');
const browser = await chromium.launch(), page = await browser.newPage(), data = (file) => 'data:image/png;base64,' + fs.readFileSync(file).toString('base64');
for (const id of Object.keys(MODES)) for (const name of Object.keys(VIEWS).flatMap((view) => [view, view + '-glass'])) {
  const [left, right] = [opt.a, opt.b].map((tag) => path.join(opt.out, `${tag}-${id}-${name}.png`));
  if (!fs.existsSync(left) || !fs.existsSync(right)) continue;
  const found = await page.evaluate(async (sources) => {
    const [one, two] = await Promise.all(sources.map(async (source) => {
      const image = new Image(); image.src = source; await image.decode();
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d'); pen.drawImage(image, 0, 0); return pen.getImageData(0, 0, image.width, image.height);
    }));
    let differ = 0, large = 0, most = 0; const box = [Infinity, Infinity, -1, -1];
    for (let i = 0; i < one.data.length; i += 4) {
      const gap = Math.max(Math.abs(one.data[i] - two.data[i]), Math.abs(one.data[i + 1] - two.data[i + 1]), Math.abs(one.data[i + 2] - two.data[i + 2]));
      if (!gap) continue; differ++; most = Math.max(most, gap);
      if (gap > 16) { large++; const x = (i / 4) % one.width, y = Math.floor(i / 4 / one.width); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y) }
    }
    return { differ, large, most, box: large ? box : null };
  }, [data(left), data(right)]);
  console.log(id.padEnd(12), name.padEnd(10), `다름 ${found.differ} · 크게 ${found.large} · 최대 ${found.most}`, found.box ? found.box.join(',') : '');
}
await browser.close();
