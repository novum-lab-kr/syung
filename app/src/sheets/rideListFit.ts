// 타고 가기 목록(RideList)에서 손 스크롤을 끌지 — 목록이 보이는 부분(말풍선 위)에 다 들어가면 끈다(2026-11-30 결정).
// 목록은 이번 역을 보이는 부분 가운데로 맞추므로(RideList scrollTo) 그 자리에서 첫 줄 · 끝 줄이 다 보일 때만 「다 들어간다」.
// 예전엔 줄 높이 합만 봐서, 이번 역이 아래쪽이면 위 역들이 화면 위로 밀려 나간 채 못 내렸다
// (2026-12-03 사용자 폰 「다시 열었을 때부터 스크롤이 막혀」 — 같은 역 갈아타기 기다리는 중)
export interface RideListFitInput {
  pad: number;        // 첫 줄 위 여백
  total: number;      // 줄 높이 합
  focusMid: number;   // 이번 역 줄 가운데(여백 뺀 목록 안 자리)
  seen: number;       // 보이는 부분 높이(말풍선 위)
}

export function rideListFits({ pad, total, focusMid, seen }: RideListFitInput): boolean {
  const target = Math.max(0, pad + focusMid - seen / 2);   // RideList 가 스크롤해 둘 자리
  return target <= pad && pad + total <= target + seen;
}
