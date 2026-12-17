// 폰 방향(나침반)의 앱 몫: expo-location 값 읽기 · 듣기 시작과 그만두기 · 다리 메시지를 웹과 같은 모양으로 주고받는지.
// 계획서 plans/feature/20261218-슝-도보-회전-안내-나침반.md 「계약 정본」. 바깥(expo-location)만 가짜. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { trueHeading } from '../../web/lib/heading.mts';
import { parseAppMessage } from '../../web/ui/app_bridge.mts';
import { parseMapMessage } from '../src/map/bridge.ts';

const fake = { callback: null, fail: null, started: 0, removed: 0, missing: false };
globalThis.fakeHeading = fake;
globalThis.fakeHeadingLocation = {
  watchHeadingAsync: async (callback, onError) => {
    if (fake.missing) throw new Error('센서 없음');
    fake.callback = callback;
    fake.fail = onError;
    fake.started++;
    return { remove() { fake.removed++; } };
  },
};
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './useMyLocation') return { url: 'stub:location', shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'stub:location') return { format: 'module', source: 'export const loadLocation = async () => globalThis.fakeHeadingLocation;', shortCircuit: true };
    return nextLoad(url, context);
  },
});
const { followPhoneHeading, readHeading } = await import('../src/map/phoneHeading.ts');
const settle = async () => { for (let round = 0; round < 10; round++) await Promise.resolve(); };

test('정확도 등급을 ± 도로 바꾸고, 진북을 모르면 자북에서 센다 · 못 믿는 값은 버린다', () => {
  assert.deepEqual(readHeading({ trueHeading: 90, magHeading: 98, accuracy: 3 }), { heading: 90, accuracy: 20 });
  assert.deepEqual(readHeading({ trueHeading: 0, magHeading: 8, accuracy: 2 }), { heading: 0, accuracy: 35 });
  assert.deepEqual(readHeading({ trueHeading: -1, magHeading: 4, accuracy: 1 }), { heading: trueHeading(4), accuracy: 50 });
  assert.equal(readHeading({ trueHeading: 90, magHeading: 98, accuracy: 0 }), null);
  assert.equal(readHeading({ trueHeading: -1, magHeading: -1, accuracy: 3 }), null);
});

test('그만 들으면 센서를 놓고, 알던 방향이 있을 때만 모름(null)을 알린다', async () => {
  const seen = [], stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  fake.callback({ trueHeading: 90, magHeading: 98, accuracy: 3 });
  stop();
  fake.callback({ trueHeading: 180, magHeading: 188, accuracy: 3 });
  assert.deepEqual(seen, [{ heading: 90, accuracy: 20 }, null]);
  assert.equal(fake.removed, 1);

  const quiet = [], stopEarly = followPhoneHeading(reading => quiet.push(reading));
  stopEarly();   // 걸기가 끝나기 전
  await settle();
  assert.deepEqual(quiet, []);
});

// 2026-12-18 리뷰: iOS 는 나침반 오류 한 번이면 센서 스트림을 끝낸다 — 다시 걸지 않으면 앱을 뒤로 보냈다 올 때까지 방향이 사라졌다
test('센서가 오류로 끊기면 모름을 알리고 5초 뒤 다시 건다 · 그만 들었으면 다시 걸지 않는다', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const seen = [], started = fake.started, removed = fake.removed;
  const stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  fake.callback({ trueHeading: 90, magHeading: 98, accuracy: 3 });
  fake.fail('나침반 오류');
  assert.deepEqual(seen, [{ heading: 90, accuracy: 20 }, null]);
  assert.equal(fake.removed, removed + 1);
  context.mock.timers.tick(4999);
  await settle();
  assert.equal(fake.started, started + 1);
  context.mock.timers.tick(1);
  await settle();
  assert.equal(fake.started, started + 2);
  fake.callback({ trueHeading: 180, magHeading: 188, accuracy: 3 });
  assert.deepEqual(seen.at(-1), { heading: 180, accuracy: 20 });

  fake.fail('나침반 오류');
  stop();
  context.mock.timers.tick(5000);
  await settle();
  assert.equal(fake.started, started + 2);
  assert.equal(fake.removed, removed + 2);
});

test('센서가 없으면 아무것도 알리지 않는다', async () => {
  fake.missing = true;
  const seen = [], stop = followPhoneHeading(reading => seen.push(reading));
  await settle();
  stop();
  assert.deepEqual(seen, []);
});

test('다리: 앱이 보내는 heading · headingUp 을 웹이 받고, 지도의 headingUp 을 앱이 읽는다', () => {
  const known = { hasStation: () => false, hasLine: () => false, hasMode: () => false };
  for (const command of [{ type: 'heading', heading: 90, accuracy: 20 }, { type: 'heading', heading: null, accuracy: null }, { type: 'headingUp', on: true }]) {
    assert.deepEqual(parseAppMessage(command, known), { ok: true, command });
  }
  assert.deepEqual(parseMapMessage('{"type":"headingUp","on":false}'), { type: 'headingUp', on: false });
  assert.equal(parseMapMessage('{"type":"headingUp"}'), null);
});
