// 타고 가는 동안 위 풍경 칸(web/lib/ride_info_motion.mts startRideMotion): 날씨를 그리지 않는다 — 늘 같은 풍경 + 로고,
//  날씨는 말풍선의 내릴 곳 날씨 한 줄만(2026-12-01 사용자 시안 B · 계획서 plans/feature/20261130-슝-앱-잠금화면-다이내믹아일랜드-길찾기.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../web/lib/ride_info_motion.mts', import.meta.url), 'utf8');
const card = readFileSync(new URL('../web/components/ride_card.tsx', import.meta.url), 'utf8');
const body = source.slice(source.indexOf('export function startRideMotion('));

test('풍경 칸: 풍경 · 로고 칸만 — 가림막 · 비눈 · 구름 칸도 날씨 받기도 없다', () => {
  assert.match(body, /const boxes = \{ land: slot\('land'\), logo: slot\('logo'\) \};/);
  assert.doesNotMatch(body, /fetchWeather|sceneFor|weatherArt|sky-\$\{|slot\('(veil|fall|clouds)'\)/);
  assert.match(source, /^export function startRideMotion\(host:HTMLElement\):\(\)=>void \{/m, '날씨를 물을 자리를 받지 않는다');
  assert.match(card, /motion\.startRideMotion\(box\.current\);/);
});

test('말풍선 날씨 줄(내릴 곳)은 그대로 — skySay 가 날씨를 받아 말로', () => {
  assert.match(source, /export const skySay = async \(at:\[number, number\]\):Promise<WeatherTalk \| null> => \{ const weather = await fetchWeather\(at\);/);
});

// 내릴 곳 날씨 주기 받기(watchSky — 웹 카드 RideSky · 앱 다리 appRideCard 가 같이 쓴다 · #170 · syung#218 리뷰 권장): 가짜 타이머 · 가짜 날씨 응답으로 실제로 다시 묻는지 · 멈춘 뒤 안 묻는지
const settle = async () => { for (let turn = 0; turn < 6; turn += 1) await new Promise(resolve => setImmediate(resolve)); };
async function weatherClock(context, answerMs) {
  context.mock.timers.enable({apis: ['setInterval', 'setTimeout', 'Date'], now: 1_000_000});
  const asked = [];
  context.mock.method(globalThis, 'fetch', url => {
    asked.push(String(url));
    const tempC = asked.length;
    return new Promise(resolve => setTimeout(() => resolve({ok: true, json: async () => ({ok: true, tempC, sky: 'clear', precip: 'none'})}), answerMs));
  });
  const motion = await import('../web/lib/ride_info_motion.mts');
  const pass = async ms => { context.mock.timers.tick(ms); await settle(); };
  return {motion, asked, pass};
}

test('날씨 줄 주기 받기: 답이 늦게 와도(캐시 시각이 늦게 찍혀도) 주기마다 실제로 다시 묻고 새 날씨를 보여 준다', async context => {
  const {motion, asked, pass} = await weatherClock(context, 800);
  const shown = [], stop = motion.watchSky([127.31, 37.71], talk => shown.push(talk));
  await pass(800);
  assert.equal(asked.length, 1, '바로 한 번');
  assert.equal(shown.length, 1);
  await pass(motion.SKY_REFRESH_MS - 800);
  await pass(800);
  assert.equal(asked.length, 2, '한 주기 뒤 날씨 캐시에 걸리지 않고 다시 묻는다(캐시와 같은 간격이면 두 주기에 한 번만 물었다)');
  assert.equal(shown.length, 2);
  assert.notDeepEqual(shown[1], shown[0], '새로 받은 날씨(기온)로 바뀐다');
  await pass(motion.SKY_REFRESH_MS);
  assert.equal(asked.length, 3);
  stop();
});

test('날씨 줄 주기 받기: 멈추면(카드 해제 · 내릴 곳 바뀜) 더 묻지 않고, 멈추기 전에 떠난 늦은 답도 보여 주지 않는다', async context => {
  const {motion, asked, pass} = await weatherClock(context, 800);
  const shown = [], stop = motion.watchSky([127.32, 37.72], talk => shown.push(talk));
  await pass(400);
  stop();
  await pass(400);
  assert.equal(asked.length, 1);
  assert.equal(shown.length, 0, '멈춘 뒤 온 답은 버린다');
  await pass(motion.SKY_REFRESH_MS * 3);
  assert.equal(asked.length, 1, '멈춘 뒤에는 주기가 와도 안 묻는다');
});

test('날씨 줄 주기 받기: 웹 카드는 내릴 곳마다 watchSky 를 걸고 해제 · 바뀔 때 멈춘다', () => {
  assert.match(card, /if \(!gone\) stop = motion\.watchSky\(spot\.at, setSky\);/);
  assert.match(card, /return \(\) => \{ gone = true; stop\(\); \};\n  \}, \[key\]\);/, '모듈을 받기 전에 해제돼도(gone) 걸지 않는다');
});
