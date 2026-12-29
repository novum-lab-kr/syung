// 노란 색연필 밑줄을 그을 자리(RideCard LinedText): 낱말이 놓인 줄마다 하나씩. 자리는 모두 글 상자 안 좌표
export const PEN_HEIGHT = 7;
const LINE_GAP = 3;   // 밑줄 아래 끝은 글자 깊이(descent)보다 이만큼 아래
// 낱말의 처음 · 끝에 놓인 표식 칸: x · 아래 끝(그 줄 안에 든다)
export type Spot = { x: number; bottom: number };
// ascender: 줄 윗선에서 기준선까지
export type TextLine = { x: number; y: number; width: number; height: number; ascender: number };
// descent: 낱말 글자가 기준선 아래로 내려가는 깊이
export type WordSpots = { from: Spot; to: Spot; descent: number };
export type Stroke = { left: number; top: number; width: number };

export function penStrokes({ from, to, descent }: WordSpots, lines: readonly TextLine[]): Stroke[] {
  const lineAt = (spot: Spot) => lines.findIndex((line) => spot.bottom <= line.y + line.height);
  const first = lineAt(from), last = lineAt(to);
  if (first < 0 || last < first) return [];
  return lines.slice(first, last + 1).map((line, order, all) => {
    const left = order === 0 ? from.x : line.x;
    const right = order === all.length - 1 ? to.x : line.x + line.width;
    return { left, top: line.y + line.ascender + descent + LINE_GAP - PEN_HEIGHT, width: Math.max(0, right - left) };
  });
}
