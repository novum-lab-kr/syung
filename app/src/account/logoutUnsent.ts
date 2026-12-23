// 서버가 받았는지 모르는 로그아웃 표시 — 답이 오기 전에 앱이 꺼져도 다음에 켤 때 이 기기의 푸시 등록을 끊게(session.ts bootSession).
// 로그아웃마다 번호 하나: 뒤 로그아웃이 성공해도 앞 로그아웃의 표시는 남는다. 토큰은 적지 않는다.
import * as SecureStore from 'expo-secure-store';

const KEY = 'syung.logoutUnsent';
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

let marks: string[] | null = null;   // null = 아직 안 읽음
// 읽기 · 적기는 부른 차례대로
let turn: Promise<unknown> = Promise.resolve();
function inTurn<Result>(step: () => Promise<Result>): Promise<Result> {
  const run = turn.then(step);
  turn = run.catch(() => undefined);
  return run;
}
async function read(): Promise<string[]> {
  if (marks) return marks;
  try {
    const stored = await SecureStore.getItemAsync(KEY, OPTIONS);
    marks = stored ? stored.split(',') : [];
    return marks;
  } catch { return []; }   // 키체인을 못 읽으면(기기 잠금 등) 기억하지 않아 다음에 다시 읽는다
}
async function write(next: string[]): Promise<void> {
  marks = next;
  try {
    if (next.length) await SecureStore.setItemAsync(KEY, next.join(','), OPTIONS);
    else await SecureStore.deleteItemAsync(KEY, OPTIONS);
  } catch { /* 못 적어도 이번 실행 동안은 marks 에 있다 */ }
}

export const unsentLogouts = (): Promise<readonly string[]> => inTurn(read);

export function markLogout(): Promise<string> {
  return inTurn(async () => {
    const mark = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    await write([...await read(), mark]);
    return mark;
  });
}

export function clearLogouts(done: readonly string[]): Promise<void> {
  if (!done.length) return Promise.resolve();
  return inTurn(async () => { await write((await read()).filter(mark => !done.includes(mark))); });
}
