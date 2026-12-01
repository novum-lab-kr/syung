// 동의 상태가 「동의함 → 안 함」으로 바뀐 때만 true — 시트가 열릴 때도 같은 알림이 오니(안 함 → 안 함) 철회로 오인하지 않는다.
// 아무것도 부르지 않는 순수 함수라 Node 시험이 그대로 읽는다(tests/location_consent.test.mjs).
export function createWithdrawEdge(initial: boolean): (now: boolean) => boolean {
  let before = initial;
  return now => {
    const withdrawn = before && !now;
    before = now;
    return withdrawn;
  };
}
