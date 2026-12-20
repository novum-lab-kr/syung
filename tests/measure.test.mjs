// 측정 숫자 상자(web/lib/measure — 2026-12-20 10단계)의 셈
import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize, refreshHz, createHeadingClock, gapText, delayText, platformName} from '../web/lib/measure.mts';

test('측정 셈: 평균 · 중앙 · 90% · 최대', () => {
  assert.equal(summarize([]), null);
  assert.deepEqual(summarize([30, 10, 20, 40, 100, 10, 10, 10, 10, 10]), {avg: 25, p50: 10, p90: 40, max: 100, n: 10});
  assert.deepEqual(summarize([7]), {avg: 7, p50: 7, p90: 7, max: 7, n: 1});
});
test('측정 셈: 주사율은 rAF 간격 중앙값으로(늦은 프레임에 안 흔들림)', () => {
  assert.equal(refreshHz([]), null);
  assert.equal(Math.round(refreshHz([8.33, 8.34, 8.33, 50, 8.33])), 120);
  assert.equal(Math.round(refreshHz([16.7, 16.6, 33.4, 16.7])), 60);
});
test('측정 셈: 방향 도착 간격 · 센서에서 도착까지 · 비우기', () => {
  let now = 1000, wall = 5000;
  const clock = createHeadingClock(() => now, () => wall);
  clock.arrived(4990); now += 20; wall += 20; clock.arrived(null); now += 40; wall += 40; clock.arrived(5050);
  const taken = clock.take();
  assert.deepEqual([taken.gaps.n, taken.gaps.avg, taken.gaps.max], [2, 30, 40]);
  assert.deepEqual([taken.delays.n, taken.delays.p50, taken.delays.max], [2, 10, 10]);
  assert.deepEqual(clock.take(), {gaps: null, delays: null});
  now += 100; clock.arrived(null);
  assert.equal(clock.take().gaps.avg, 100);   // 비운 뒤에도 앞 도착에서 잰다
  now += 5000; clock.reset(); clock.arrived(null); now += 30; clock.arrived(null);
  const after = clock.take().gaps; assert.deepEqual([after.n, after.max], [1, 30]);   // 다시 켠 뒤 첫 간격에 꺼진 5초가 안 섞인다
});
test('측정 셈: 상자 글자 · 플랫폼', () => {
  assert.equal(gapText(null), '-');
  assert.equal(gapText({avg: 16.4, p50: 16, p90: 21.6, max: 48, n: 59}), '16 / 22 / 48 ms (59)');
  assert.equal(delayText({avg: 0, p50: 12.2, p90: 30.7, max: 0, n: 3}), '12 / 31 ms');
  assert.equal(platformName('Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit'), 'Android');
  assert.equal(platformName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'iOS');
});
