// 지금 지도 줌(개발자 줌 칸) — 다리 status.zoom 이 줌이 바뀌는 동안 초당 4번까지 온다(viewChanged 는 멈출 때만 와서 못 쓴다).
// 화면 상태(useState)에 두면 첫 화면 전체가 그때마다 다시 그려지니 여기 따로 두고, 보이는 글이 바뀔 때만 줌 칸에 알린다.
let label: string | null = null;
const listeners = new Set<() => void>();

export function noteZoom(zoom: number): void {
  const next = zoom.toFixed(1);
  if (next === label) return;
  label = next;
  listeners.forEach((listener) => listener());
}

export const zoomLabel = (): string | null => label;
export const subscribeZoom = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
