// 건물 가게 목록 다리의 앱 몫(2026-12-17 · 웹 ui/app_bridge.mts shopsOpened · shopsClosed · closeShops — 칸 없음): 앱이 읽고, 앱이 보내는 명령을 웹이 받는지 함께 본다. 실행: app/ 에서 npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRIDGE_VERSION, parseMapMessage } from '../src/map/bridge.ts';
import { APP_BRIDGE_VERSION, parseAppMessage } from '../../web/ui/app_bridge.mts';

test('지도 → 앱: shopsOpened · shopsClosed 는 칸 없이 읽는다(모르는 칸은 버린다)', () => {
  for (const type of ['shopsOpened', 'shopsClosed']) {
    assert.deepEqual(parseMapMessage(JSON.stringify({ type })), { type });
    assert.deepEqual(parseMapMessage(JSON.stringify({ type, name: '건물' })), { type });
  }
});

test('앱 → 지도: closeShops 를 웹 다리가 받는다 · 버전은 그대로 같다', () => {
  const parsed = parseAppMessage({ type: 'closeShops' }, { hasStation: () => false, hasLine: () => false, hasMode: () => false });
  assert.deepEqual(parsed, { ok: true, command: { type: 'closeShops' } });
  assert.equal(BRIDGE_VERSION, APP_BRIDGE_VERSION);
});
