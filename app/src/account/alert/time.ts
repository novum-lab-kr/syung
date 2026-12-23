// 출발 전 알림의 셈만(React Native 없이 — Node 시험이 그대로 읽는다). 서버 계약: 승차권 alert {before: 5|10|15|30} | null
export const BEFORES = [5, 10, 15, 30] as const;
export type Before = (typeof BEFORES)[number];
export interface TicketAlert { before: Before }
export const DEFAULT_BEFORE: Before = 10;

export const isBefore = (value: unknown): value is Before => BEFORES.some(before => before === value);

// 서버 응답의 alert 칸 — 없거나(옛 서버) 모양이 틀리면 꺼짐
export function alertOf(value: unknown): TicketAlert | null {
  if (typeof value !== 'object' || value === null || !('before' in value)) return null;
  return isBefore(value.before) ? { before: value.before } : null;
}

const DAY_MINUTES = 24 * 60;
// 알림이 오는 시각 「HH:MM」 — 자정을 넘기면 전날 밤
export function alertTime(depart: string, before: number): string {
  const [hour = 0, minute = 0] = depart.split(':').map(Number);
  const at = (hour * 60 + minute - before + DAY_MINUTES) % DAY_MINUTES;
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
}
