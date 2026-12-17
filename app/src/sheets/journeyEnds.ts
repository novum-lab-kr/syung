// 길찾기 양 끝의 셈: 빠진 끝 고르기 · 위치 동의를 철회했을 때 기기에서 받은 좌표 비우기. 화면(JourneySheet.tsx · app/index.tsx)이 쓰고 node 시험이 그대로 돌린다(타입만 import).
import type { EndKind, JourneyEnd, JourneyMemory } from './JourneySheet';

type Ends = Record<EndKind, JourneyEnd | null>;

// 경로를 찾기에 빠진 끝(둘 다 있으면 null). 둘 다 없으면 도착부터 — 첫 검색과 같다
export function missingEnd(from: JourneyEnd | null, to: JourneyEnd | null): EndKind | null {
  if (!to) return 'to';
  return from ? null : 'from';
}

// 승차권 등록에 빠진 끝의 안내 글: 출발이 비었으면 출발부터. 도착만 비는 것은 맞바꾼 내 위치를 동의 철회로 비웠을 때다
export const ticketGap = (from: JourneyEnd | null) => (from ? 'journey.noEnd' : 'journey.noStart');

// 기기에서 받은 끝만 비운다(고른 곳 · 승차권에 저장한 출발지는 그대로 — 이름이 「내 위치」여도 live 표시가 없으면 남긴다)
const unlessLive = (end: JourneyEnd | null) => (end?.live ? null : end);
export const forgetLive = (ends: Ends): Ends => ({ from: unlessLive(ends.from), to: unlessLive(ends.to) });
export function forgetLiveMemory(memory: JourneyMemory | null): JourneyMemory | null {
  if (!memory) return null;
  const { back } = memory;
  const kept = back?.kept ? { ...back.kept, place: unlessLive(back.kept.place) } : null;
  return { ...memory, picked: forgetLive(memory.picked), back: back ? { ...back, kept } : null };
}
