import test from 'node:test';
import assert from 'node:assert/strict';
import {dayKind, fit, guess, line} from '../pipeline/build_bus_ride_time.mjs';

// 길찾기 버스 시간 보정(pipeline/build_bus_ride_time.mjs): 만든 규칙으로 지은 기록에서 그 규칙을 되찾는가
const rows = [];
for (const out of [false, true]) for (const kind of [0, 1, 2]) for (let n = 0; n < 24 * 400; n++) {
  const hour = n % 24, table = 200 + (n * 37) % 400, stops = 4 + (n * 7) % 9;
  if (hour < 5 && n >= 24 * 10) continue;   // 밤은 표본이 적다
  const factor = (hour === 18 ? 1.2 : 1) * [1, .95, .85][kind];
  rows.push({kind, hour, table, stops, out, real: ((out ? 1 : 1.05) * table + (out ? 30 : 40) * stops) * factor});
}

test('the line through the records gives back seconds per timetable second and per stop', () => {
  const [share, stop] = line([[300, 6], [500, 9], [250, 8]].map(([table, stops]) => ({table, stops, real: 1.1 * table + 35 * stops})));
  assert.ok(Math.abs(share - 1.1) < 1e-9 && Math.abs(stop - 35) < 1e-9);
});

test('day kind × hour is learned apart, and an hour with few records borrows the nearest one', () => {
  const model = fit(rows), {hours} = model;
  assert.ok(Math.abs(hours[0][18] / hours[0][12] - 1.2) < .01);
  assert.ok(Math.abs(hours[2][12] / hours[0][12] - .85) < .01);
  assert.equal(hours[0][4], hours[0][5]); assert.equal(hours[0][0], hours[0][23]);
  for (const r of rows.filter((_, i) => i % 997 === 0)) assert.ok(Math.abs(guess(model, r) / r.real - 1) < .02);
});

test('holidays count as Sundays', () => {
  assert.deepEqual(['20261228', '20261226', '20261227', '20261225'].map(dayKind), [0, 1, 2, 2]);
});
