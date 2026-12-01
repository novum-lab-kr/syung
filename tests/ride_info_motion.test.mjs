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
