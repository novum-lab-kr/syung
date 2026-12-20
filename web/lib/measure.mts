// 측정 숫자 상자(#fps · 앱 다리 measure — 2026-12-20 10단계): 안드 · iOS 실기기에서 같은 상자로 캡처해 끊김 · 늦음을 견준다.
// 여기는 셈만(시험이 부른다) — 상자 그리기는 본체(maplibre_runtime 의 #fps).
export interface Stats { avg:number; p50:number; p90:number; max:number; n:number }

// 값 묶음의 평균 · 중앙 · 90% · 최대(비었으면 null). 순위는 가장 가까운 순위(nearest-rank)
export function summarize(values:readonly number[]):Stats | null {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const rank = (share:number) => sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)]!;
  return { avg:sorted.reduce((sum, value) => sum + value, 0) / sorted.length, p50:rank(0.5), p90:rank(0.9), max:sorted[sorted.length - 1]!, n:sorted.length };
}

// 화면 주사율 어림: 쉬는 rAF 간격의 중앙값으로(가끔 늦은 프레임에 흔들리지 않게). 없으면 null
export function refreshHz(frameGaps:readonly number[]):number | null {
  const middle = summarize(frameGaps)?.p50;
  return middle ? 1000 / middle : null;
}

// 방향 값이 들어올 때마다: 앞 값과의 간격(웹 도착) · 센서 시각에서 도착까지(at 이 있을 때 — 유닉스 ms, 같은 기기 시계)
export function createHeadingClock(now:() => number = () => performance.now(), wall:() => number = () => Date.now()) {
  let last = 0;
  const gaps:number[] = [], delays:number[] = [];
  return {
    arrived(at:number | null) {
      const time = now();
      if (last) gaps.push(time - last);
      last = time;
      if (at !== null) delays.push(wall() - at);
    },
    // 상자를 켤 때: 꺼진 동안의 틈이 첫 간격에 섞이지 않게 앞 도착도 잊는다
    reset() { last = 0; gaps.length = delays.length = 0 },
    // 지난 묶음을 내주고 비운다(상자가 1초마다 부른다)
    take() {
      const taken = { gaps:summarize(gaps), delays:summarize(delays) };
      gaps.length = delays.length = 0;
      return taken;
    },
  };
}

const ms = (value:number) => value.toFixed(0);
// 상자 한 줄: 평균 / p90 / 최대(n개) · 없으면 「-」
export const gapText = (stats:Pick<Stats, 'avg' | 'p90' | 'max' | 'n'> | null) => stats ? `${ms(stats.avg)} / ${ms(stats.p90)} / ${ms(stats.max)} ms (${stats.n})` : '-';
// 늦음 한 줄: p50 / p90
export const delayText = (stats:Stats | null) => stats ? `${ms(stats.p50)} / ${ms(stats.p90)} ms` : '-';
// 기기 · 웹뷰 이름(캡처 두 장을 견줄 때 어느 폰인지)
export const platformName = (agent:string) => /Android/i.test(agent) ? 'Android' : /iPhone|iPad|iPod/i.test(agent) ? 'iOS' : /Mac OS X/i.test(agent) ? 'Mac' : '기타';
