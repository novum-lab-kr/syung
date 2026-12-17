// 행사 시트가 머무는 자리: 'head'(제목 + 종류 줄만) 또는 낮은 높이(0) ~ 높은 높이(1) 사이 몫. 화면 크기가 달라져도 맞게 px 가 아니라 몫으로 적는다.
// 순수한 셈만 둔다(node 시험) — 기기에 적고 읽는 것은 app/index.tsx.
export type EventPlace = 'head' | number;
export interface FoldHeights { head: number; low: number; high: number }
export const EVENT_PLACE_KEY = 'syung.eventSheet';

// 기기에 적힌 글 → 자리(없음 · 깨진 값은 head — 행사가 켜진 채 앱을 열었는데 적힌 자리가 없을 때)
export function storedPlace(text: string | null): EventPlace {
  if (text === null || text.trim() === '') return 'head';
  const part = Number(text);
  return Number.isFinite(part) && part >= 0 && part <= 1 ? part : 'head';
}
export function heightOf(place: EventPlace, { head, low, high }: FoldHeights): number {
  return place === 'head' ? head : low + place * (high - low);
}
// 놓은 높이 → 자리. 늘릴 것이 없으면(high = low) 낮은 높이
export function placeOf(height: number, { head, low, high }: FoldHeights): EventPlace {
  if (height < low - 1) return height <= (head + low) / 2 ? 'head' : 0;
  return high > low ? Math.min(1, Math.max(0, (height - low) / (high - low))) : 0;
}
