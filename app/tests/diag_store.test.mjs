// 버그 신고 진단 기록(계획서 20261222 「공통 스펙」 1 · 2 · 6절): 7일 보관 · 하루 512 KB · 전체 3 MB · 1초 안 같은 사건 합치기 · 보낼 때 위치 빼기 · 타는 동안만 위치.
// 실제 rules.ts · store.ts · ride.ts 를 돌리고 파일 저장(expo-file-system)만 메모리 가짜로 둔다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// 가짜 파일 저장: globalThis.disk(이름 → 글) 하나를 diag 폴더로 쓴다
const disk = (globalThis.disk = new Map());
const STUBS = {
  expo: "export const requireOptionalNativeModule = (name) => (name === 'FileSystem' ? {} : null);",
  'expo-file-system': `
    const disk = globalThis.disk;
    const size = (text) => new TextEncoder().encode(text).length;
    export const Paths = { document: 'doc', cache: 'cache' };
    export class Directory {
      constructor(parent) { this.exists = parent === 'cache'; }   // 기록은 캐시 폴더 — 옛 문서 폴더 자리는 없는 것으로
      create() {}
      delete() {}
      list() { return [...disk.keys()].map((name) => new File(this, name)); }
    }
    export class File {
      constructor(folder, name) { this.name = name; }
      get exists() { return disk.has(this.name); }
      get size() { return size(disk.get(this.name) ?? ''); }
      create() { disk.set(this.name, ''); }
      delete() { disk.delete(this.name); }
      textSync() { return disk.get(this.name) ?? ''; }
      writeSync(text, options) { disk.set(this.name, (options?.append ? disk.get(this.name) ?? '' : '') + text); }
    }`,
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
      const typed = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(typed))) return { url: typed.href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    return nextLoad(url, context);
  },
});

const rules = await import('../src/diag/rules.ts');
const store = await import('../src/diag/store.ts');
const ride = await import('../src/diag/ride.ts');

const DAY = 86_400_000;
const now = new Date(2026, 11, 22, 12, 0, 0).getTime();   // 폰 날짜(로컬) 기준
const dayFile = (ms) => rules.fileOfDay(rules.dayKey(ms));

test('앱을 켜면 8일 전 기록은 지우고 7일째까지는 남긴다', async () => {
  disk.set(dayFile(now - 8 * DAY), '{"t":1,"k":"app","state":"start"}\n');
  disk.set(dayFile(now - 6 * DAY), '{"t":2,"k":"app","state":"start"}\n');
  disk.set('note.txt', 'x');   // 날짜 파일이 아닌 것은 건드리지 않는다
  await store.openDiagStore(now);
  assert.equal(disk.has(dayFile(now - 8 * DAY)), false);
  assert.equal(disk.has(dayFile(now - 6 * DAY)), true);
  assert.equal(disk.has('note.txt'), true);
});

test('1초 안 같은 사건은 줄 하나에 수만 올리고, 쓰기는 모아서 한다', async () => {
  store.diag({ k: 'tap', id: 'menu.open' }, now);
  store.diag({ k: 'tap', id: 'menu.open' }, now + 300);
  store.diag({ k: 'tap', id: 'menu.open' }, now + 600);
  store.diag({ k: 'tap', id: 'menu.open' }, now + 2000);   // 1초 넘음 — 새 줄
  assert.equal(disk.has(dayFile(now)), false, '쓰기 전에는 파일이 없다');
  store.diagFlush(now + 2100);   // 막 적은 마지막 줄은 남겨 둔다
  const written = rules.parseLines(disk.get(dayFile(now)));
  assert.deepEqual(written.map(event => event.n ?? 1), [3]);
  const all = await store.readDiag(now + 5000);
  assert.deepEqual(all.filter(event => event.k === 'tap').map(event => event.n ?? 1), [3, 1]);
});

test('모르는 종류 · 칸은 버리고 글은 자르고 주소 쿼리는 뗀다', async () => {
  store.diag({ k: 'search', q: '집 주소' }, now + 10_000);
  store.diag({ k: 'tap', id: 'x', text: '입력 글자' }, now + 11_000);
  store.diag({ k: 'error', src: 'app', msg: 'a'.repeat(400) }, now + 12_000);
  store.diag({ k: 'net', path: '/api/route?from=1&to=2', status: 500, ms: 30 }, now + 13_000);
  const all = await store.readDiag(now + 20_000);
  assert.equal(all.some(event => event.k === 'search'), false);
  const tap = all.find(event => event.id === 'x');
  assert.equal('text' in tap, false);
  assert.equal(all.find(event => event.k === 'error').msg.length, 300);
  assert.equal(all.find(event => event.k === 'net').path, '/api/route');
});

test('하루 512 KB 를 넘으면 그날은 더 쓰지 않는다', () => {
  const day = now + 2 * DAY;
  for (let index = 0; index < 6000; index += 1) store.diag({ k: 'screen', name: `screen-${index}-${'s'.repeat(40)}`, op: 'open' }, day + index * 2000);
  store.diagFlush(day + 6000 * 2000, true);
  const bytes = new TextEncoder().encode(disk.get(dayFile(day))).length;
  assert.ok(bytes <= rules.DAY_BYTES, `${bytes}`);
  assert.ok(bytes > rules.DAY_BYTES - 200);
});

test('전체 3 MB 를 넘으면 가장 오래된 날부터 지운다(오늘은 남긴다)', () => {
  assert.deepEqual(rules.daysToDrop([
    { day: '20261216', bytes: 1_000_000 }, { day: '20261218', bytes: 1_000_000 },
    { day: '20261220', bytes: 1_000_000 }, { day: '20261222', bytes: 500_000 },
  ], '20261222'), ['20261216']);
  assert.deepEqual(rules.daysToDrop([{ day: '20261222', bytes: 4_000_000 }], '20261222'), []);
  assert.deepEqual(rules.daysToDrop([{ day: '20261215', bytes: 1 }, { day: '20261223', bytes: 1 }], '20261222'), ['20261215', '20261223']);   // 8일 전 · 앞날(시계 바뀜)
});

test('보낼 때 위치를 고르지 않으면 좌표와 gps 를 뺀다', () => {
  const events = [
    { t: 1, k: 'ride', phase: 'start', line: '2호선', lat: 37.5, lng: 127.0, acc: 8 },
    { t: 2, k: 'gps', lat: 37.5, lng: 127.0, acc: 8 },
    { t: 3, k: 'tap', id: 'report.send' },
  ];
  assert.equal(rules.hasPlace(events), true);
  const without = rules.forSending(events, false);
  assert.deepEqual(without.map(event => event.k), ['ride', 'tap']);
  assert.equal('lat' in without[0], false);
  assert.equal(rules.forSending(events, true).length, 3);
  assert.equal(rules.forSending(Array.from({ length: 6000 }, (_, index) => ({ t: index, k: 'nav', op: 'back' })), true).length, rules.SEND_MAX);
});

test('위치는 타고 가기 중에만 · 10초에 한 번까지 적는다', async () => {
  const start = now + 3 * DAY;
  const place = { lat: 37.123456, lng: 127.123456, acc: 5.56 };
  ride.notePlace(place, start);   // 평소 — 안 적는다
  ride.noteRide('start', { line: '2호선', from: '강남' }, start);
  ride.notePlace(place, start + 1000);
  ride.notePlace(place, start + 5000);    // 10초 안 — 안 적는다
  ride.notePlace(place, start + 12_000);
  ride.noteRide('ride', { line: '2호선', from: '강남' }, start + 20_000);
  ride.noteRide('ride', { line: '2호선', from: '강남' }, start + 25_000);   // 같은 단계 — 안 적는다
  ride.noteRide('end', undefined, start + 30_000);
  ride.notePlace(place, start + 40_000);   // 끝난 뒤 — 안 적는다
  const all = (await store.readDiag(start + 60_000)).filter(event => event.t >= start - 1000);
  assert.deepEqual(all.filter(event => event.k === 'gps').map(event => event.t), [start + 1000, start + 12_000]);
  assert.deepEqual(all.filter(event => event.k === 'ride').map(event => event.phase), ['start', 'ride', 'end']);
  const gps = all.find(event => event.k === 'gps');
  assert.equal(gps.lat, 37.12346);   // 5자리
  assert.equal(gps.acc, 5.6);        // 1자리
});

test('경로 속 위치 공유 번호 · 기록 번호 · 긴 식별자는 뗀다', async () => {
  const at = now + 4 * DAY;
  store.diag({ k: 'net', path: '/api/ride/share/AbCdEfGhIjKlMnOpQrStUv?x=1', status: 404, ms: 20 }, at);
  store.diag({ k: 'net', path: '/api/ride/activity/abc123', status: 500, ms: 20 }, at + 2000);
  store.diag({ k: 'net', path: '/api/me/rides/0123456789abcdefXYZ/end', status: 0, ms: 20 }, at + 4000);
  const paths = (await store.readDiag(at + 10_000)).filter(event => event.k === 'net' && event.t >= at).map(event => event.path);
  assert.deepEqual(paths, ['/api/ride/share/:id', '/api/ride/activity/:id', '/api/me/rides/:id/end']);
  store.diag({ k: 'net', path: '/api/me/location-consent', status: 500, ms: 20 }, at + 6000);   // 소문자 · 줄표뿐인 주소 이름은 그대로
  assert.equal((await store.readDiag(at + 10_000)).at(-1).path, '/api/me/location-consent');
  store.diag({ k: 'net', path: '/api/buildings/20261215/15/27934/12701.pbf', status: 503, ms: 30 }, at + 7000);   // 타일 z/x/y — 보던 자리
  store.diag({ k: 'net', path: '/api/roads/16/55869/25403.pbf?v=1', status: 0, ms: 30 }, at + 8000);
  const tiles = (await store.readDiag(at + 10_000)).slice(-2).map(event => event.path);
  assert.deepEqual(tiles, ['/api/buildings/20261215/:z/:x/:y.pbf', '/api/roads/:z/:x/:y.pbf']);
});

test('위치 동의를 거두면 쌓인 기록의 좌표와 gps 를 지우고, 로그아웃하면 기록을 비운다', async () => {
  const at = now + 5 * DAY;
  store.diag({ k: 'ride', phase: 'start', line: '2호선', lat: 37.5, lng: 127.0, acc: 8 }, at);
  store.diag({ k: 'gps', lat: 37.5, lng: 127.0, acc: 8 }, at + 2000);
  store.diagFlush(at + 10_000, true);   // 파일에 쓴 것
  store.diag({ k: 'gps', lat: 37.6, lng: 127.1, acc: 8 }, at + 12_000);   // 아직 메모리에 있는 것
  store.forgetDiagPlaces(at + 13_000);
  assert.equal([...disk.values()].some(text => /"lat"|"gps"/.test(text)), false, '파일에 좌표 · gps 가 남지 않는다');
  const all = await store.readDiag(at + 20_000);
  assert.equal(rules.hasPlace(all), false);
  assert.ok(all.some(event => event.k === 'ride' && event.line === '2호선'), '좌표 아닌 칸은 남는다');
  store.clearDiag(at + 21_000);
  assert.equal([...disk.keys()].filter(name => rules.dayOfFile(name)).length, 0);
  assert.deepEqual(await store.readDiag(at + 22_000), []);
});

test('보낼 기록은 900 KB 를 넘지 않게 오래된 것부터 뺀다', () => {
  const events = Array.from({ length: 5000 }, (_, index) => ({ t: index, k: 'error', src: 'app', msg: 'm'.repeat(300) }));
  const picked = rules.forSending(events, true);
  const bytes = new TextEncoder().encode(JSON.stringify(picked)).length;
  assert.ok(bytes <= rules.SEND_BYTES, `${bytes}`);
  assert.ok(picked.length < events.length);
  assert.equal(picked.at(-1).t, 4999, '가장 새 것은 남는다');
});

test('타는 중 로그아웃하면 비운 뒤 뒤이은 end 줄에 앞 사람 좌표가 다시 적히지 않는다', async () => {
  const at = now + 6 * DAY;
  ride.noteRide('start', { line: '2호선', from: '강남' }, at);
  ride.notePlace({ lat: 37.5, lng: 127.0, acc: 5 }, at + 1000);
  ride.resetRide();          // 로그아웃(watch.ts whenSignedOut)
  store.clearDiag(at + 2000);
  ride.noteRide('end', undefined, at + 3000);   // 지도 화면이 타고 가기를 비우며 부른다
  ride.notePlace({ lat: 37.5, lng: 127.0, acc: 5 }, at + 4000);
  const all = await store.readDiag(at + 10_000);
  assert.equal(rules.hasPlace(all), false);
  assert.equal(all.some(event => event.k === 'ride'), false);
});

test('기록 주인이 바뀌면 비운다 — 만료된 토큰으로 켜 바로 비회원이 돼도(로그아웃 알림 없음)', async () => {
  const at = now + 6 * DAY;
  store.diag({ k: 'app', state: 'start' }, at);
  assert.equal(store.setDiagOwner(7, at + 1000), true, '주인이 적히지 않은 옛 기록은 비운다');
  assert.equal(disk.get('owner'), '7');
  store.diag({ k: 'ride', phase: 'start', line: '2호선', lat: 37.5, lng: 127.0 }, at + 2000);
  store.diagFlush(at + 5000, true);
  assert.equal(store.setDiagOwner(7, at + 6000), false, '같은 회원이면 그대로');
  assert.equal((await store.readDiag(at + 7000)).some(event => event.k === 'ride'), true);
  assert.equal(store.setDiagOwner(null, at + 8000), true, '회원 기록이 비회원에게 — 비운다');
  assert.deepEqual(await store.readDiag(at + 9000), []);
  store.diag({ k: 'tap', id: 'menu.open' }, at + 10_000);
  assert.equal(store.setDiagOwner(9, at + 11_000), false, '비회원 기록은 로그인한 회원이 이어 갖는다');
  assert.equal(disk.get('owner'), '9');
  assert.equal((await store.readDiag(at + 12_000)).some(event => event.k === 'tap'), true);
});
