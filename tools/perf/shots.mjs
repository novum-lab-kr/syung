// 두 빌드의 화면이 화소까지 같은지 보기(개발 도구): 시계 · 난수를 멈춰 놓고 모드마다 같은 자리를 찍는다. 자료 캐시는 modes.mjs 의 --cache 를 같이 쓴다.
//   node tools/perf/shots.mjs --port 8251 --tag base --out 폴더 --cache 폴더 [--modes joseon] [--views mid,far] [--city]
// --nocull: 화면 밖 거르기를 끄고 찍는다 — 같은 빌드의 켠 것과 다르면 거르기가 보이는 것을 빠뜨린 것이다
// --city: 도시 건물 층만 빈 화면에 그려 찍는다 — 이름표 · 사람 · 열차가 회차마다 조금씩 달라 전체 화면은 같은 빌드끼리도 다르다. 건물 타일이 다 온 뒤에 찍는다
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { MODES, VIEWS } from './places.mjs';

const { values: opt } = parseArgs({ options: { port: { type: 'string', default: '8080' }, modes: { type: 'string', default: 'all' }, views: { type: 'string', default: 'all' }, tag: { type: 'string', default: 'run' }, out: { type: 'string', default: '.' }, cache: { type: 'string' }, city: { type: 'boolean', default: false }, nocull: { type: 'boolean', default: false } } });
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT_DIR ?? path.join(os.homedir(), 'syung-capd/node_modules'), '/'))('playwright');
const PROD = 'https://map.syung.novum-lab.com', LOCAL = `http://localhost:${opt.port}`, CACHE = opt.cache ?? path.join(opt.out, 'cache');
fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(opt.out, { recursive: true });
const stampFile = path.join(CACHE, 'clock.txt');
if (!fs.existsSync(stampFile)) fs.writeFileSync(stampFile, String(Date.now()));
const clockStart = Number(fs.readFileSync(stampFile, 'utf8'));

async function answer(route) {
  const request = route.request(), url = new URL(request.url()), local = url.origin === LOCAL;
  if (request.method() !== 'GET' || (local && !url.pathname.startsWith('/api/'))) return route.continue();
  const target = local ? PROD + url.pathname + url.search : url.href, file = path.join(CACHE, createHash('sha1').update(target).digest('hex'));
  if (!fs.existsSync(file + '.json')) {
    try { const reply = await fetch(target); fs.writeFileSync(file, Buffer.from(await reply.arrayBuffer())); fs.writeFileSync(file + '.json', JSON.stringify({ url: target, status: reply.status, type: reply.headers.get('content-type') ?? '' })) } catch { return route.abort() }
  }
  const meta = JSON.parse(fs.readFileSync(file + '.json', 'utf8')), raw = fs.readFileSync(file);
  return route.fulfill({ status: meta.status, contentType: meta.type, headers: { 'access-control-allow-origin': '*' }, body: /json|text/.test(meta.type) ? raw.toString('utf8').replaceAll(PROD, LOCAL) : raw });
}
// 시계는 window.__clock(열린 뒤 ms)을 넣으면 그 값에 멈춘다 · 난수는 늘 같은 차례
function freeze([start, theme]) {
  const RealDate = Date, realNow = performance.now.bind(performance), now = () => window.__clock ?? realNow() + ahead, frame = window.requestAnimationFrame.bind(window);
  let ahead = 0; performance.now = now; window.__thaw = () => { if (window.__clock !== undefined) ahead = window.__clock - realNow(); window.__clock = undefined };   // 풀 때 시간이 거꾸로 가지 않게
  globalThis.Date = class extends RealDate { constructor(...parts) { if (parts.length) super(...parts); else super(start + now()) } static now() { return Math.round(start + now()) } };
  window.requestAnimationFrame = (run) => frame(() => run(now()));
  let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 };
  localStorage.setItem('subway-theme', theme); localStorage.setItem('syung.location-consent', '2026-12-01T00:00:00Z');
}
// 건물 층(name = 'render')이나 열차 캔버스의 비침 유리(name = 'drawGlass')가 그린 것만 읽어 PNG 로. 들고 있는 타일 이름도 같이 — 두 빌드가 같은 타일을 그렸는지 본다
function cityOnly(name) {
  const { map, cityBuildings: city } = window.__subwayWebGL, draw = city[name];
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => { city[name] = draw; resolve(null) }, 5000);   // 그 모드에 비침 유리가 없으면 부르지 않는다
    city[name] = function (gl, ...rest) {
      city[name] = draw; clearTimeout(late);
      try {
        gl.disable(gl.SCISSOR_TEST); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(.5, .5, .5, 1); gl.clearDepth(1);
        gl.clear(name === 'render' ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT);   // 유리는 앞서 그린 건물 깊이 위에 얹힌다
        const drawn = draw.call(this, gl, ...rest);
        const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight, raw = new Uint8Array(width * height * 4); gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, raw);
        const image = new ImageData(width, height); for (let y = 0; y < height; y++) image.data.set(raw.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
        for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
        const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; canvas.getContext('2d').putImageData(image, 0, 0);
        resolve({ png: canvas.toDataURL('image/png').split(',')[1], drawn, tiles: city.visible.map((tile) => `${tile.x}/${tile.y}`).sort().join(' ') }); return drawn;
      } catch (error) { reject(error) }
    };
    map.triggerRepaint();
  });
}
const tilesReady = () => {   // 지금 보이는 건물 타일만(미리 받아 둔 화면 밖 타일은 GPU 에 안 올라간 채로 있다)
  const { map, cityBuildings: city } = window.__subwayWebGL; map.triggerRepaint(); if (!city?.visible?.length || !map.areTilesLoaded()) return false;
  return [...city.tiles.values()].every((tile) => tile.used !== city.frame || tile.state === 'ready') && city.visible.every((tile) => tile.gpu.size && [...tile.gpu.values()].every((gpu) => gpu.done));
};
const views = opt.views === 'all' ? Object.keys(VIEWS) : opt.views.split(',');
for (const id of opt.modes === 'all' ? Object.keys(MODES) : opt.modes.split(',')) for (const theme of ['light', 'dark']) {
  const list = views.filter((name) => (VIEWS[name].theme ?? 'light') === theme); if (!list.length) continue;
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'ko-KR' });
    await context.addInitScript(freeze, [clockStart, theme]); await context.route('**/*', answer);
    const page = await context.newPage(); page.on('pageerror', (error) => console.log('오류', id, String(error).slice(0, 200)));
    page.on('console', (message) => { if (/shader|WebGL|GL_/i.test(message.text())) console.log('콘솔', id, message.text().slice(0, 200)) });
    await page.goto(LOCAL + '/', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__subwayWebGL?.map?.isStyleLoaded?.() && window.__subwayWebGL.setSimcity, null, { timeout: 90000 });
    let step = 0;
    for (const name of list) {
      const { theme: _theme, ...camera } = VIEWS[name];
      await page.evaluate(async ([view, turn]) => { window.__thaw(); const hook = window.__subwayWebGL; hook.map.jumpTo(view); if (turn) await hook[turn[0]](...turn.slice(1)) }, [camera, step === 0 ? MODES[id] : null]);
      if (opt.nocull) await page.evaluate(() => { window.__subwayWebGL.cityBuildings.noCull = true });
      if (opt.city) {   // 넓게 한 번 보고 와서 화면 밖(뒤쪽) 타일도 두 빌드가 똑같이 들고 있게 한다
        for (const zoom of [Math.max(15.6, camera.zoom - 1), camera.zoom]) { await page.evaluate((value) => window.__subwayWebGL.map.jumpTo({ zoom: value }), zoom); await page.waitForTimeout(2500); await page.waitForFunction(tilesReady, null, { timeout: 60000, polling: 300 }) }
      } else await page.waitForTimeout(step === 0 ? 12000 : 8000);
      await page.evaluate(async (base) => { for (let i = 0; i < 8; i++) { window.__clock = base + i * 500; window.__subwayWebGL.map.triggerRepaint(); await new Promise((resolve) => setTimeout(resolve, 250)) } }, 200000 + step * 100000);
      await page.waitForTimeout(1500);
      if (opt.city) {
        for (const [part, end] of [['render', ''], ['drawGlass', '-glass']]) {
          const shot = await page.evaluate(cityOnly, part); if (!shot) continue;
          fs.writeFileSync(path.join(opt.out, `${opt.tag}-${id}-${name}${end}.png`), Buffer.from(shot.png, 'base64')); console.log(opt.tag, id, name + end, shot.tiles, shot.drawn === false ? '안 그림' : '');
        }
        step++; continue;
      }
      await page.screenshot({ path: path.join(opt.out, `${opt.tag}-${id}-${name}.png`) }); step++;
    }
    console.log('찍음', opt.tag, id, theme);
  } catch (error) { console.log('실패', id, error.message) } finally { await browser.close() }
}
