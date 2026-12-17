// 위치 동의를 철회하면 웹뷰에 쌓인 개발자 타고 가기 기록의 좌표도 비운다(다리 forgetHere). 좌표 없는 기록 · 타고 가는 중인 안내는 웹이 그대로 둔다.
// 지도가 뜨기 전에 철회했으면 기기에 적어 두고 준비된 뒤 보낸다 — 그사이 앱을 꺼도 다음에 켤 때 보낸다. 저장소는 map/devMode.ts 와 같은 expo-secure-store.
import * as SecureStore from 'expo-secure-store';
import type { AppCommand } from './bridge';

const KEY = 'syung.forget-here';
type Send = (command: AppCommand) => void;

let waiting = readStored();

function readStored(): boolean {
  try { return SecureStore.getItem(KEY) !== null; } catch { return false; }
}

// 철회한 때. send 는 지도가 떠 있을 때만 준다(null = 아직)
export function forgetHere(send: Send | null) {
  if (send) { send({ type: 'forgetHere' }); return; }
  waiting = true;
  try { SecureStore.setItem(KEY, '1'); } catch { /* 못 적으면 이번 실행에서만 기다린다 */ }
}

// 지도가 준비된 때: 기다리던 것이 있으면 보낸다
export function sendWaitingForget(send: Send) {
  if (!waiting) return;
  waiting = false;
  send({ type: 'forgetHere' });
  SecureStore.deleteItemAsync(KEY).catch(() => undefined);   // 못 지우면 다음에 켤 때 한 번 더 비울 뿐이다
}
