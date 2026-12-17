// 시트 본문을 손가락으로 밀 때 한 장면의 셈 — 웹 web/ui/sheet_grab.mts bodyStep 과 같은 차례(시험 tests/body_move.test.mjs 가 둘을 견준다).
// 앱은 목록 스크롤을 네이티브가 하므로 시트 몫(height · pull)만 센다. UI 스레드에서 손가락을 따라가야 해서 worklet 으로 여기 따로 둔다.
// 순수한 셈만 둔다(node 시험) — 손동작을 잇는 것은 useBodyDrag.ts.
export interface BodyPlace { pull: number; height: number }   // pull = 낮은 높이에서 더 내려 민 만큼(닫기)
export interface BodyRange { low: number; high: number; canPull: boolean }   // canPull = 낮은 높이에서 시작한, 닫을 수 있는 시트의 끌기만

const NEAR = 0.5;   // 소수점 오차로 다 커진 시트가 덜 커진 것으로 읽히지 않게

// 손가락이 dy(아래 +)만큼 움직였다. 위로: 민 것 되돌리기 → 시트 키우기(남은 몫은 목록 스크롤) · 아래로: 목록 맨 위까지(scroll) → 시트 줄이기 → 밀어 내리기
export function bodyMove({ pull, height }: BodyPlace, dy: number, scroll: number, { low, high, canPull }: BodyRange): BodyPlace {
  'worklet';
  if (dy < 0) {
    const back = Math.min(pull, -dy);
    return { pull: pull - back, height: height + Math.min(Math.max(0, high - height), -dy - back) };
  }
  const left = Math.max(0, dy - Math.max(0, scroll));
  const shrink = Math.min(Math.max(0, height - low), left);
  return { pull: canPull ? pull + left - shrink : pull, height: height - shrink };
}

// 목록을 붙잡아 둘 때인가: 시트가 덜 컸거나 밀려 내려가 있으면 위로 미는 손가락은 시트 몫이라 목록이 움직이면 안 된다
export function holdsList({ pull, height }: BodyPlace, high: number): boolean {
  'worklet';
  return pull > 0 || height < high - NEAR;
}
