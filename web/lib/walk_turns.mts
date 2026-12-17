// 걷는 구간의 회전 안내(2026-12-18 사용자 — 「좌 · 우회전 지시가 없어 마지막 구간이 약해」): 출발 전 목록 · 걷는 동안의 다음 회전. 앱(app/)도 import 한다 — top-level await 금지
// 서버 걷기 구간의 turns(server/services/walk_turns.py) — 칸이 없으면 회전을 모르는 길(안내 없이 지금 화면 그대로) · 빈 목록은 꺾는 곳이 없는 길
import { tr } from '../i18n/index.mts';
import { roadWords } from './place-name.mts';

type LngLat = readonly [number, number];
export type TurnDir = 'left' | 'right' | 'slight_left' | 'slight_right' | 'uturn';
// at: 같은 구간 path 의 번호 · metres: 앞 회전(첫 회전은 path 처음)에서 여기까지 · name: 꺾어 들어서는 길(한국어 원문, 없으면 빈 글)
export interface WalkTurn { at:number; dir:TurnDir; metres:number; name:string }
// 그릴 거리 한 줄: 화살표 방향 · 글 · 길 이름 한국어 원문(한국어 화면이거나 이름이 없으면 빈 글 — 옆에 흐리게)
export interface TurnView { dir:TurnDir; text:string; ko:string }

// 꺾는 곳을 이만큼 지나야 다음 회전으로 넘긴다(모퉁이에 서 있을 때 위치가 흔들려 안내가 왔다 갔다 하지 않게)
export const TURN_PASS_M = 5;
// 이보다 가까우면 거리 대신 「곧」(위치 오차보다 작은 숫자는 믿을 수 없다)
export const TURN_SOON_M = 10;

const DIRS:ReadonlySet<unknown> = new Set<TurnDir>(['left', 'right', 'slight_left', 'slight_right', 'uturn']);
function turnWord(dir:TurnDir):string {
  if (dir === 'left') return tr('좌회전');
  if (dir === 'right') return tr('우회전');
  if (dir === 'slight_left') return tr('왼쪽 앞길로');
  if (dir === 'slight_right') return tr('오른쪽 앞길로');
  return tr('되돌아가기');
}
// 서버 답의 turns 에서 아는 모양만(모르는 방향 · 깨진 칸이 하나라도 있으면 모르는 길로 — 빠진 채 안내하면 틀린 길이 된다)
export function walkTurns(leg:{ turns?:unknown }):WalkTurn[] | null {
  if (!Array.isArray(leg.turns)) return null;
  const known = (turn:unknown):turn is WalkTurn => {
    if (typeof turn !== 'object' || turn === null) return false;
    const { at, dir, metres, name } = turn as Record<string, unknown>;
    return Number.isInteger(at) && (at as number) >= 0 && DIRS.has(dir) && typeof metres === 'number' && Number.isFinite(metres) && metres >= 0 && typeof name === 'string';
  };
  return leg.turns.every(known) ? leg.turns : null;
}

// 「70m 앞 명동8나길에서 우회전」 — 길 이름은 외국어 화면에서 로마자(한국어 원문은 ko)
// left: 걷는 동안 꺾는 곳까지 남은 m — 없으면 출발 전 목록(「곧」 없이 늘 거리로)
export function turnView(turn:WalkTurn, left?:number):TurnView {
  const { main: road, ko } = roadWords(turn.name), word = turnWord(turn.dir), metres = left ?? turn.metres, soon = left !== undefined && left < TURN_SOON_M;
  const far = metres < TURN_SOON_M ? Math.max(1, Math.round(metres)) : Math.round(metres / 10) * 10;
  if (soon) return {dir: turn.dir, text: road ? tr('곧 {road}에서 {turn}', { road, turn: word }) : tr('곧 {turn}', { turn: word }), ko};
  return {dir: turn.dir, text: road ? tr('{n}m 앞 {road}에서 {turn}', { n: far, road, turn: word }) : tr('{n}m 앞에서 {turn}', { n: far, turn: word }), ko};
}
// 출발 전 목록(회전을 모르면 빈 목록 — 화면은 지금 그대로)
export const turnList = (leg:{ turns?:unknown }):TurnView[] => (walkTurns(leg) ?? []).map(turn => turnView(turn));

const M_PER_DEG = 111320;
const span = (from:LngLat, to:LngLat) => Math.hypot((to[0] - from[0]) * Math.cos((from[1] + to[1]) / 2 * Math.PI / 180), to[1] - from[1]) * M_PER_DEG;
// 걷는 동안의 다음 회전: along = 길 처음부터 내 자리까지 m. 회전을 모르거나 남은 회전이 없으면 null
export function nextTurn(leg:{ turns?:unknown; path?:readonly LngLat[] }, along:number):TurnView | null {
  const turns = walkTurns(leg), path = leg.path ?? [];
  if (!turns?.length || path.length < 2) return null;
  let walked = 0, index = 0;
  for (const turn of turns) {
    if (turn.at >= path.length) return null;
    for (; index < turn.at; index++) walked += span(path[index]!, path[index + 1]!);
    if (walked + TURN_PASS_M > along) return turnView(turn, Math.max(0, walked - along));
  }
  return null;
}
