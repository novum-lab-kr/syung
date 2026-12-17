// 기초 컴포넌트: 회전 안내 한 줄(화살표 + 글 + 길 이름 한국어 원문) — 단계 목록의 걷기 아래(step_list)와 타고 가기 말풍선(ride_card)이 같이 쓴다. 그릴 거리(TurnView)는 lib/walk_turns.mts
import type { TurnDir, TurnView } from '../lib/walk_turns.mts';

const LEFT = 'M19 20v-6a4 4 0 0 0-4-4H5M10 5l-5 5 5 5', SLIGHT_LEFT = 'M16 21v-6L7 6M7 13V6h7', UTURN = 'M18 20V10a5.5 5.5 0 0 0-11 0v8M2.5 13.5 7 18l4.5-4.5';
const SHAPE:Record<TurnDir, string> = { left: LEFT, right: LEFT, slight_left: SLIGHT_LEFT, slight_right: SLIGHT_LEFT, uturn: UTURN };
const mirrored = (dir:TurnDir) => dir === 'right' || dir === 'slight_right';

export function TurnLine({ turn }:{ turn:TurnView }) {
  return <span class="turn-line">
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path transform={mirrored(turn.dir) ? 'matrix(-1 0 0 1 24 0)' : undefined} d={SHAPE[turn.dir]} /></svg>
    <span>{turn.text}{turn.ko && <> <span class="ko-name" lang="ko">{turn.ko}</span></>}</span>
  </span>;
}
