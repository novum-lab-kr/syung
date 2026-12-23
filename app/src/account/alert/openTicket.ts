// 누른 출발 전 알림을 여는 때 — 지도가 준비된 뒤 화면(app/index.tsx)이 부른다. 돌려준 함수로 그만둔다
export const RESUME_WAIT_MS = 5000;

// resuming: 이어 가는 타고 가기의 첫 카드가 아직 안 와 타는 중인지 모른다. 이어 가기가 카드 없이 실패해도 누름을 잃지 않게 끝없이 기다리지는 않는다.
// 다 기다렸으면 stopWaiting 으로 끝내 다음 누름은 바로 연다
export function openWhenKnown({ resuming, stopWaiting, open }: { resuming: boolean; stopWaiting: () => void; open: () => void }): () => void {
  const timer = setTimeout(() => { stopWaiting(); open(); }, resuming ? RESUME_WAIT_MS : 0);
  return () => clearTimeout(timer);
}
