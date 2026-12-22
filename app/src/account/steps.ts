// 걸음 수(내 통계 — 오늘 + 지난 7일 막대)의 모양과 셈. 걸음은 폰에서만 읽어 그리고 서버로 보내지 않는다.
// 기록 없음(null)과 0 걸음은 다르다: 안드로이드는 기록을 켠 날부터만 쌓여 그 앞날은 기록이 없다.
export interface StepDay { date: Date; steps: number | null }

// ask: 아직 권한을 안 물음 · denied: 거절함(폰 설정에서만 켤 수 있다) · unavailable: 걸음을 못 세는 폰
export type StepsState = { status: 'loading' | 'unavailable' | 'ask' | 'denied' } | { status: 'ready'; days: readonly StepDay[] };

// 막대 높이(%): 가장 많이 걸은 날이 100. 걸었으면 적어도 6 은 보이고, 0 과 기록 없음은 막대가 없다
export function barHeights(days: readonly StepDay[]): number[] {
  const most = Math.max(1, ...days.map(day => day.steps ?? 0));
  return days.map(day => (day.steps ? Math.max(6, Math.round((day.steps / most) * 100)) : 0));
}

// 네이티브 모듈(modules/step-counter)
export interface StepCounterModule {
  access(): Promise<string>;
  request(): Promise<string>;
  read(edges: number[]): Promise<(number | null)[]>;
}

const DAYS_SHOWN = 7;

// 오늘까지 7일의 0시(그 지역 날짜)
export function dayStarts(now: Date): Date[] {
  return Array.from({ length: DAYS_SHOWN }, (_, index) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DAYS_SHOWN - 1) + index));
}

// 지금 보일 것. asking 이면 권한 창을 띄운다. 못 읽으면 걸음 칸만 숨긴다(내 통계의 나머지는 그대로)
export async function readSteps(counter: StepCounterModule | null, asking: boolean, now: Date): Promise<StepsState> {
  if (!counter) return { status: 'unavailable' };
  try {
    const access = await (asking ? counter.request() : counter.access());
    if (access === 'ask' || access === 'denied') return { status: access };
    if (access !== 'granted') return { status: 'unavailable' };
    const starts = dayStarts(now);
    const counts = await counter.read([...starts.map(start => start.getTime()), now.getTime()]);
    return { status: 'ready', days: starts.map((date, index) => ({ date, steps: counts[index] ?? null })) };
  } catch {
    return { status: 'unavailable' };
  }
}
