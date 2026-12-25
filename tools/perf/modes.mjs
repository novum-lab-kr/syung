// 3D 모드 성능 재기(개발 도구 — 운영에 안 들어간다): 모드마다 같은 휴대폰 크기 · 같은 자리 · 같은 길로 로딩 · 가만히 둘 때 · 밀 때를 잰다.
//   node tools/perf/modes.mjs --port 8251 --modes simcity,joseon --pass count|cpu --tag base1 --out 폴더
// 먼저 빌드 결과를 띄운다: python3 deploy/dev_server.py 8251(전 · 후는 빌드 둘을 다른 포트로 띄워 번갈아 잰다)
//   count — WebGL 호출을 세는 도구를 끼운다: 그리기 호출 · 삼각형 · GL 메모리 · 올린 양(맥 부하와 상관없는 값)
//   GPU 시간(gpuTime 초) — 맥의 그림 장치가 크롬 GPU 프로세스 몫으로 실제 일한 시간(ioreg · 맥에서만, 다른 곳은 null). gpu 는 GPU 프로세스의 CPU 시간이라 다른 값이다. 메모리(rssMB)는 렌더러 · GPU 프로세스의 실제 크기
//   cpu   — 아무것도 안 끼우고 프로세스 CPU 시간 · 로딩 시간만(다른 무거운 일이 도는 동안에는 재지 않는다 — 부하를 같이 적는다)
// 바깥 자료(지도 타일 · 실시간 열차)는 처음 한 번 받아 --cache 폴더에 두고 돌려준다 → 전 · 후가 같은 자료를 본다. 시계도 그 자료를 받은 때로 맞춘다.
// 맥 크롬으로 흉내 낸 값이다 — 아이폰의 발열 · 배터리 % 로 바꿔 읽지 않는다. playwright 자리는 PLAYWRIGHT_DIR(node_modules 폴더).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { MODES } from './places.mjs';

const { values: opt } = parseArgs({ options: {
  port: { type: 'string', default: '8080' }, modes: { type: 'string', default: 'all' }, pass: { type: 'string', default: 'count' },
  tag: { type: 'string', default: 'run' }, out: { type: 'string', default: '.' }, cache: { type: 'string' }, laps: { type: 'string', default: '1' },
} });
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT_DIR ?? path.join(os.homedir(), 'syung-capd/node_modules'), '/'))('playwright');
const PROD = 'https://map.syung.novum-lab.com', LOCAL = `http://localhost:${opt.port}`;
const CACHE = opt.cache ?? path.join(opt.out, 'cache');
fs.mkdirSync(CACHE, { recursive: true });

// 강남 → 선릉 → 삼성 → 잠실 → 다시 강남: 손가락으로 미는 빠르기(한 구간 약 1.3~2 km · 4초)
const WAY = [[127.0276, 37.4979], [127.0490, 37.5045], [127.0631, 37.5088], [127.0860, 37.5117], [127.1001, 37.5133], [127.0730, 37.5110], [127.0490, 37.5045], [127.0276, 37.4979]];
const VIEW = { zoom: 16.2, pitch: 55, bearing: 0 };
const LEG_MS = 4000, IDLE_MS = 20000, SETTLE_MS = 8000;

// ── 바깥 자료 고정 ──
const stampFile = path.join(CACHE, 'clock.txt');
if (!fs.existsSync(stampFile)) fs.writeFileSync(stampFile, String(Date.now()));
const clockStart = Number(fs.readFileSync(stampFile, 'utf8'));
async function answer(route) {
  const request = route.request(), url = new URL(request.url());
  const local = url.origin === LOCAL;
  if (request.method() !== 'GET' || (local && !url.pathname.startsWith('/api/'))) return route.continue();
  const target = local ? PROD + url.pathname + url.search : url.href;
  const file = path.join(CACHE, createHash('sha1').update(target).digest('hex'));
  if (!fs.existsSync(file + '.json')) {
    try {
      const reply = await fetch(target);
      fs.writeFileSync(file, Buffer.from(await reply.arrayBuffer()));
      fs.writeFileSync(file + '.json', JSON.stringify({ url: target, status: reply.status, type: reply.headers.get('content-type') ?? '' }));
    } catch { return route.abort() }
  }
  const meta = JSON.parse(fs.readFileSync(file + '.json', 'utf8'));
  const body = [204, 304].includes(meta.status) ? undefined : fs.readFileSync(file).toString('utf8').replaceAll(PROD, LOCAL);
  // tiles.json 안의 운영 주소는 로컬로(그래야 타일도 캐시를 지난다) — 글자 자료만
  const text = /json|text/.test(meta.type);
  return route.fulfill({ status: meta.status, contentType: meta.type, headers: { 'access-control-allow-origin': '*' }, body: text ? body : fs.readFileSync(file) });
}

// ── 페이지 안에 끼우는 것 ──
function fixClock(start) {
  const RealDate = Date, shift = start - RealDate.now();
  globalThis.Date = class extends RealDate {
    constructor(...parts) { if (parts.length) super(...parts); else super(RealDate.now() + shift) }
    static now() { return RealDate.now() + shift }
  };
  try { localStorage.setItem('subway-theme', 'light') } catch { /* 저장소를 못 쓰면 기본값 */ }
}
function countGL() {
  const proto = WebGL2RenderingContext.prototype, meters = window.__meter = [], byContext = new WeakMap(), sizes = new WeakMap();
  const meterOf = (gl) => {
    let meter = byContext.get(gl);
    if (!meter) { meter = { draws: 0, tris: 0, upload: 0, bufferBytes: 0, textureBytes: 0, vao: null, array: null, elements: new Map(), other: new Map() }; byContext.set(gl, meter); meters.push(meter) }
    return meter;
  };
  const wrap = (name, before) => { const original = proto[name]; proto[name] = function (...args) { before(meterOf(this), args, this); return original.apply(this, args) } };
  const trisOf = (mode, count) => (mode === proto.TRIANGLES ? count / 3 : mode === proto.TRIANGLE_STRIP || mode === proto.TRIANGLE_FAN ? Math.max(0, count - 2) : 0);
  wrap('drawArrays', (meter, [mode, , count]) => { meter.draws++; meter.tris += trisOf(mode, count) });
  wrap('drawElements', (meter, [mode, count]) => { meter.draws++; meter.tris += trisOf(mode, count) });
  wrap('drawArraysInstanced', (meter, [mode, , count, copies]) => { meter.draws++; meter.tris += trisOf(mode, count) * copies });
  wrap('drawElementsInstanced', (meter, [mode, count, , , copies]) => { meter.draws++; meter.tris += trisOf(mode, count) * copies });
  wrap('bindVertexArray', (meter, [vao]) => { meter.vao = vao });
  wrap('bindBuffer', (meter, [target, buffer]) => { if (target === proto.ARRAY_BUFFER) meter.array = buffer; else if (target === proto.ELEMENT_ARRAY_BUFFER) meter.elements.set(meter.vao, buffer); else meter.other.set(target, buffer) });
  const resize = (meter, key, thing, bytes) => { if (!thing) return; meter[key] += bytes - (sizes.get(thing) ?? 0); sizes.set(thing, bytes) };
  const bytesOf = (data, length) => (typeof data === 'number' ? data : length ? length * (data.BYTES_PER_ELEMENT ?? 1) : data?.byteLength ?? 0);
  wrap('bufferData', (meter, [target, data, , , length]) => {
    const bytes = bytesOf(data, length), buffer = target === proto.ARRAY_BUFFER ? meter.array : target === proto.ELEMENT_ARRAY_BUFFER ? meter.elements.get(meter.vao) : meter.other.get(target);
    resize(meter, 'bufferBytes', buffer, bytes); if (typeof data !== 'number') meter.upload += bytes;
  });
  wrap('bufferSubData', (meter, [, , data, , length]) => { meter.upload += bytesOf(data, length) });
  wrap('deleteBuffer', (meter, [buffer]) => resize(meter, 'bufferBytes', buffer, 0));
  wrap('deleteTexture', (meter, [texture]) => resize(meter, 'textureBytes', texture, 0));
  wrap('deleteVertexArray', (meter, [vao]) => meter.elements.delete(vao));
  const pixelBytes = (format) => ({ [proto.R8]: 1, [proto.ALPHA]: 1, [proto.LUMINANCE]: 1, [proto.RG8]: 2, [proto.RGBA16F]: 8 })[format] ?? 4;
  const boundTexture = (gl, target) => gl.getParameter(target === proto.TEXTURE_2D ? proto.TEXTURE_BINDING_2D : proto.TEXTURE_BINDING_CUBE_MAP);
  wrap('texImage2D', (meter, args, gl) => {
    if (args[1]) return;
    const [width, height] = args.length >= 9 ? [args[3], args[4]] : [args[5]?.width ?? 0, args[5]?.height ?? 0], bytes = width * height * pixelBytes(args[2]);
    resize(meter, 'textureBytes', boundTexture(gl, args[0]), bytes); meter.upload += bytes;
  });
  wrap('texStorage2D', (meter, [target, , format, width, height], gl) => resize(meter, 'textureBytes', boundTexture(gl, target), width * height * pixelBytes(format)));
}

// ── 프로세스 바깥에서 읽는 값 ──
function gpuSeconds(pids) {
  if (process.platform !== 'darwin') return null;
  const text = execFileSync('ioreg', ['-c', 'AGXDeviceUserClient', '-r', '-l'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  let total = 0;
  for (const part of text.split('+-o AGXDeviceUserClient').slice(1)) {
    const pid = Number(part.match(/"IOUserClientCreator" = "pid (\d+)/)?.[1]);
    if (pids.includes(pid)) for (const [, value] of part.matchAll(/"accumulatedGPUTime"=(\d+)/g)) total += Number(value);
  }
  return total / 1e9;
}
const rssMB = (pids) => pids.length ? execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')], { encoding: 'utf8' }).trim().split('\n').reduce((sum, line) => sum + Number(line), 0) / 1024 : 0;

const PAN_SECONDS = Number(opt.laps) * (WAY.length - 1) * (LEG_MS + 500) / 1000;   // 왕복이 이보다 10% 넘게 늘어진 줄은 stretched 로 표시하고 표에 안 쓴다
const round = (value, digits = 1) => Number(value.toFixed(digits));

async function measure(browser, id) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  await context.addInitScript(fixClock, clockStart);
  await context.addInitScript(() => { if (!localStorage.getItem('syung.location-consent')) localStorage.setItem('syung.location-consent', new Date().toISOString()) });   // 위치 동의 시트가 지도를 가리지 않게(web/user/location_consent.mts)
  if (opt.pass === 'count') await context.addInitScript(countGL);
  await context.route('**/*', answer);
  const page = await context.newPage(), errors = new Set();
  page.on('pageerror', (error) => errors.add(String(error).slice(0, 200)));
  page.on('console', (message) => { if (message.type() === 'error' && /shader|WebGL|GL_|template/i.test(message.text())) errors.add(message.text().slice(0, 200)) });
  const browserCdp = await browser.newBrowserCDPSession(), pageCdp = await context.newCDPSession(page);
  await pageCdp.send('Performance.enable', { timeDomain: 'threadTicks' });
  await pageCdp.send('Network.enable');
  let received = 0;
  pageCdp.on('Network.loadingFinished', (event) => { received += event.encodedDataLength });
  const read = async () => {
    const { processInfo } = await browserCdp.send('SystemInfo.getProcessInfo'), { metrics } = await pageCdp.send('Performance.getMetrics');
    const pids = (type) => processInfo.filter((entry) => entry.type === type).map((entry) => entry.id);
    const cpu = (type) => processInfo.filter((entry) => entry.type === type).reduce((sum, entry) => sum + entry.cpuTime, 0);
    const inside = await page.evaluate(() => {
      const view = window.__subwayWebGL, buildings = view.cityBuildings;
      return { at: performance.now(), frames: view.frames, meters: (window.__meter ?? []).map(({ draws, tris, upload, bufferBytes, textureBytes }) => ({ draws, tris, upload, bufferBytes, textureBytes })),
        built: buildings?.stats.built ?? 0, buildMs: buildings?.stats.buildMs ?? 0, meshBytes: [...(buildings?.tiles.values() ?? [])].reduce((sum, tile) => sum + (tile.bytes ?? 0), 0), tiles: buildings?.tiles.size ?? 0 };
    });
    return { renderer: cpu('renderer'), gpu: cpu('GPU'), gpuTime: gpuSeconds(pids('GPU')), rss: { renderer: Math.round(rssMB(pids('renderer'))), gpu: Math.round(rssMB(pids('GPU'))) }, main: metrics.find((metric) => metric.name === 'TaskDuration').value, ...inside };
  };
  const between = (before, after) => {
    const seconds = (after.at - before.at) / 1000, sum = (key) => after.meters.reduce((total, meter, index) => total + meter[key] - (before.meters[index]?.[key] ?? 0), 0);
    const mapFrames = after.frames.mapRenders - before.frames.mapRenders, trainFrames = after.frames.trains - before.frames.trains;
    return { seconds: round(seconds), renderer: round(after.renderer - before.renderer, 2), main: round(after.main - before.main, 2), gpu: round(after.gpu - before.gpu, 2), gpuTime: after.gpuTime === null ? null : round(after.gpuTime - before.gpuTime, 3), rssMB: after.rss,
      mapFps: round(mapFrames / seconds), trainFps: round(trainFrames / seconds), draws: sum('draws'), tris: Math.round(sum('tris')), uploadMB: round(sum('upload') / 1e6),
      drawsPerFrame: Math.round(sum('draws') / Math.max(1, mapFrames, trainFrames)), trisPerFrame: Math.round(sum('tris') / Math.max(1, mapFrames, trainFrames)), built: after.built - before.built, buildMs: Math.round(after.buildMs - before.buildMs) };
  };
  await page.goto(LOCAL + '/', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__subwayWebGL?.map?.isStyleLoaded?.() && window.__subwayWebGL.setSimcity, null, { timeout: 90000 });
  await page.evaluate(({ center, view }) => window.__subwayWebGL.map.jumpTo({ center, ...view }), { center: WAY[0], view: VIEW });
  await page.waitForTimeout(9000);

  // 로딩: 모드를 고른 뒤 화면 안 건물 타일이 다 지어지고 두 캔버스에 다 올라갈 때까지
  const start = await read(), receivedBefore = received;
  let loadMs = 0;
  if (MODES[id]) {
    loadMs = await page.evaluate(async ([name, ...args]) => {
      const view = window.__subwayWebGL, began = performance.now();
      await view[name](...args);
      let calm = 0, last = began;
      while (performance.now() - began < 60000) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        const city = view.cityBuildings, tiles = [...(city?.tiles.values() ?? [])];
        const done = city?.visible?.length && tiles.every((tile) => tile.state === 'ready' && tile.gpu.size && [...tile.gpu.values()].every((gpu) => gpu.done));
        if (!done) { calm = 0; last = performance.now() } else if (++calm >= 20) return last - began;   // 1초 동안 새로 지을 것이 없으면 끝
      }
      return -1;
    }, MODES[id]);
  }
  await page.waitForTimeout(SETTLE_MS);
  const loaded = await read();
  const load = { ms: Math.round(loadMs), KB: Math.round((received - receivedBefore) / 1000), built: loaded.built - start.built, buildMs: Math.round(loaded.buildMs - start.buildMs), renderer: round(loaded.renderer - start.renderer, 2), meshMB: round(loaded.meshBytes / 1e6), tiles: loaded.tiles };

  await page.waitForTimeout(IDLE_MS);
  const rested = await read(), idle = between(loaded, rested);
  await page.screenshot({ path: path.join(opt.out, `${opt.tag}-${id}.png`) });

  // moveend 의 이벤트를 그대로 돌려주면 안 된다 — 안에 지도 전체가 들어 있어 playwright 가 옮겨 적느라 구간마다 몇 초 · 렌더러 CPU 가 더 든다
  const beforePan = await read();
  for (let lap = 0; lap < Number(opt.laps); lap++) for (const center of WAY.slice(1)) {
    await page.evaluate(({ center: to, ms }) => new Promise((resolve) => { const map = window.__subwayWebGL.map; map.once('moveend', () => resolve()); map.easeTo({ center: to, duration: ms, easing: (time) => time }) }), { center, ms: LEG_MS });
    await page.waitForTimeout(500);
  }
  const panned = await read(), pan = between(beforePan, panned);
  const memory = (state) => ({ buffers: state.meters.map((meter) => round(meter.bufferBytes / 1e6)), textures: state.meters.map((meter) => round(meter.textureBytes / 1e6)) });
  const heap = await pageCdp.send('Runtime.getHeapUsage');
  const result = { tag: opt.tag, pass: opt.pass, mode: id, load1m: round(os.loadavg()[0]), stretched: pan.seconds > PAN_SECONDS * 1.1, load, idle, pan, memIdle: memory(rested), memPan: memory(panned), heapMB: round(heap.usedSize / 1e6), errors: [...errors] };
  fs.appendFileSync(path.join(opt.out, `${opt.tag}.jsonl`), JSON.stringify(result) + '\n');
  console.log(JSON.stringify(result));
  await context.close();
}

const ids = opt.modes === 'all' ? Object.keys(MODES) : opt.modes.split(',');
for (const id of ids) {
  if (!(id in MODES)) throw new Error(`모르는 모드 ${id}`);
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--use-angle=metal', '--enable-gpu'] });   // 모드마다 새 브라우저 — GPU 프로세스 시간이 안 섞이게
  try { await measure(browser, id) } catch (error) { console.error('실패', id, error.message) } finally { await browser.close() }
}
