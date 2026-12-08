// 타고 가기 판정 순수 함수(web/lib/ride-along.mts walkStepJudge · waitStillHere · boardingAway) — 웹 ui/ride_along tick 과 앱 잠금 중 판정이 같이 쓴다(2026-12-08)
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardingAway, walkStepJudge, waitStillHere, metres, NEAR_HOLD_MS, LOST_FIX_MS } from '../web/lib/ride-along.mts';

// 먹골역 · 출구 하나 · 걷는 길(역에서 북동쪽 약 600 m → 역)
const STATION = [127.077744, 37.610732], EXIT = [127.0782, 37.6110], START = [127.0818, 37.6150];
const PATH = [START, [127.0790, 37.6140], STATION];
const BOARDING = {station: STATION, exits: [EXIT]};
const NOW = 1_800_000_000_000;
// 기준점에서 북쪽으로 metresNorth 만큼 옮긴 자리(위도 1도 ≈ 111 km)
const north = (spot, metresNorth) => [spot[0], spot[1] + metresNorth / 111_195];

test('boardingAway: 탈 역 자리가 없으면 둘 다 null · 출구 자료가 비면 exitM 만 null', () => {
  assert.deepEqual(boardingAway(START, null), {stationM: null, exitM: null});
  const away = boardingAway(START, {station: STATION, exits: []});
  assert.equal(away.exitM, null);
  assert.ok(Math.abs(away.stationM - metres(START, STATION)) < 1e-9);
});

test('walkStepJudge: 길이 2점 미만이거나 위치 · 마지막 위치가 없으면 판정 없음(nearSince 그대로)', () => {
  assert.deepEqual(walkStepJudge({spot: STATION, last: null, path: [STATION], hasNext: true, boarding: BOARDING, nearSince: 7, nowMs: NOW}), {advance: false, nearSince: 7});
  assert.deepEqual(walkStepJudge({spot: null, last: null, path: PATH, hasNext: true, boarding: BOARDING, nearSince: 7, nowMs: NOW}), {advance: false, nearSince: 7});
});

test('walkStepJudge: 탈 역 30m 안에 들어오면 그때부터 세고 5초 머물면 넘긴다', () => {
  const spot = north(STATION, 20);
  const first = walkStepJudge({spot, last: {spot, t: NOW}, path: PATH, hasNext: true, boarding: BOARDING, nearSince: 0, nowMs: NOW});
  assert.deepEqual(first, {advance: false, nearSince: NOW});
  const early = walkStepJudge({spot, last: {spot, t: NOW}, path: PATH, hasNext: true, boarding: BOARDING, nearSince: NOW, nowMs: NOW + NEAR_HOLD_MS - 1});
  assert.deepEqual(early, {advance: false, nearSince: NOW});
  const done = walkStepJudge({spot, last: {spot, t: NOW}, path: PATH, hasNext: true, boarding: BOARDING, nearSince: NOW, nowMs: NOW + NEAR_HOLD_MS});
  assert.equal(done.advance, true);
  assert.equal(done.why, 'near');
  assert.equal(done.atMs, NOW + NEAR_HOLD_MS);
  // 남은 길: 길 끝(역)과 가장 가까운 출구 중 짧은 곳
  assert.ok(Math.abs(done.leftM - Math.min(metres(spot, STATION), metres(spot, EXIT))) < 1e-9);
});

test('walkStepJudge: 가까이 왔다 다시 멀어지면 nearSince 를 0 으로', () => {
  const spot = north(STATION, 200);
  assert.deepEqual(walkStepJudge({spot, last: {spot, t: NOW}, path: PATH, hasNext: true, boarding: BOARDING, nearSince: NOW - 1000, nowMs: NOW}), {advance: false, nearSince: 0});
});

test('walkStepJudge: 출구 20m 안이면 역 한가운데에서 멀어도 가깝다', () => {
  const spot = north(EXIT, 15), far = {station: north(STATION, -500), exits: [EXIT]};
  const judged = walkStepJudge({spot, last: {spot, t: NOW}, path: [START, north(STATION, -500)], hasNext: true, boarding: far, nearSince: NOW - NEAR_HOLD_MS, nowMs: NOW});
  assert.equal(judged.advance, true);
});

test('walkStepJudge: 마지막 걷기(다음 없음)는 목적지 30m 안에서만 — 역 자리는 안 본다', () => {
  const near = north(STATION, 25), outside = north(STATION, 40);
  assert.equal(walkStepJudge({spot: near, last: {spot: near, t: NOW}, path: PATH, hasNext: false, boarding: null, nearSince: NOW - NEAR_HOLD_MS, nowMs: NOW}).advance, true);
  assert.deepEqual(walkStepJudge({spot: outside, last: {spot: outside, t: NOW}, path: PATH, hasNext: false, boarding: null, nearSince: NOW - NEAR_HOLD_MS, nowMs: NOW}), {advance: false, nearSince: 0});
});

test('walkStepJudge: 위치가 30초 넘게 끊겼고 마지막 위치가 탈 역 150m 안이면 지하로 들어간 것 — 남은 길 0 · 마지막 위치 시각부터', () => {
  const lastSpot = north(STATION, 120), lastT = NOW - LOST_FIX_MS - 1;
  assert.deepEqual(walkStepJudge({spot: null, last: {spot: lastSpot, t: lastT}, path: PATH, hasNext: true, boarding: BOARDING, nearSince: 0, nowMs: NOW}),
    {advance: true, why: 'lost', leftM: 0, atMs: lastT});
  // 30초가 안 됐거나 역에서 멀면 넘기지 않는다
  assert.deepEqual(walkStepJudge({spot: null, last: {spot: lastSpot, t: NOW - 1000}, path: PATH, hasNext: true, boarding: BOARDING, nearSince: 3, nowMs: NOW}), {advance: false, nearSince: 3});
  assert.deepEqual(walkStepJudge({spot: null, last: {spot: START, t: lastT}, path: PATH, hasNext: true, boarding: BOARDING, nearSince: 3, nowMs: NOW}), {advance: false, nearSince: 3});
});

test('waitStillHere: 탈 역 근처면 있음 · 오차를 빼고도 150m 밖이면 없음 · 역 자리를 모르면 있음', () => {
  assert.equal(waitStillHere(north(STATION, 100), STATION, BOARDING, 10), true);
  assert.equal(waitStillHere(START, STATION, BOARDING, 10), false);
  // 오차가 크면 역 쪽으로 당겨 본다
  assert.equal(waitStillHere(north(STATION, 300), STATION, BOARDING, 200), true);
  assert.equal(waitStillHere(START, STATION, null, 10), true);
  assert.equal(waitStillHere(START, STATION, {station: null, exits: [EXIT]}, 10), true);
});
