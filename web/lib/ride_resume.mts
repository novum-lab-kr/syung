// 타고 가기 이어 가기: 진행 중인 타고 가기(ui/ride_along)를 기기에 적어 두고, 지도가 처음부터 다시 뜨면(앱이 백그라운드에 있는 동안 iOS 가 웹뷰를 죽여 다시 읽음 ·
// 브라우저 새로고침) 그 단계부터 이어 간다(2026-11-30 사용자 「백그라운드에 한참 있다가 봤는데 길찾기 종료」 — 앱 + 웹 둘 다).
// 이 파일은 적을 글 만들기 · 읽은 글 검사(만료 포함)만 한다 — 저장소는 넘겨받는다(시험은 가짜). 다른 화면 파일을 import 하지 않는다.
import { ridePlanProblem } from './ride-along.mts';

export const RIDE_SAVE_KEY = 'subway-ride';
const VERSION = 1;
// 만료: 출발한 지 이만큼 지났거나, 계획 도착 시각을 이만큼 넘겼으면 버린다(그때는 이미 도착했거나 다른 일을 하는 중 — 다시 뜬 지도에 옛 카드를 띄우지 않는다)
export const RIDE_SAVE_MAX_MS = 6 * 3600_000, RIDE_SAVE_LATE_MS = 3600_000;

// 이어 가기에 필요한 것만(나머지 판정 칸은 그 단계를 처음 볼 때처럼 새로 센다)
export interface RideSaved {
  plan:{ arrives:string; legs:unknown[] }; toName:string;
  // at: 단계 차례(rideSteps) · startedMs: 「이 길로 출발」 누른 때 · train: 붙든 · 탄 열차(`노선:번호`) · boardedMs: 지금 탄 구간에 탄 때(0 = 아직)
  at:number; startedMs:number; train:string | null; boardedMs:number;
  // missed: 이 기다리기에서 놓친 열차 번호 · waitFrom: 기다리기 카드가 뜬 순간 승강장까지 걷는 시간(초)과 그때(ms)
  missed:string[]; waitFrom:{ s:number; at:number };
  // journey: 웹 길찾기 패널의 지난 검색(lib/journey-ui snapshot — 아래 막대 · 길 다시 찾기 · 다른 길 찾기). 앱 지도 모드는 앱이 검색해 null
  journey:unknown;
}

// 저장소(localStorage 와 같은 꼴)
export interface RideStore { getItem(key:string):string | null; setItem(key:string, value:string):void; removeItem(key:string):void }

export function saveRide(store:RideStore | null, saved:RideSaved | null):void {
  if (!store) return;
  try {
    if (saved) store.setItem(RIDE_SAVE_KEY, JSON.stringify({v: VERSION, ...saved}));
    else store.removeItem(RIDE_SAVE_KEY);
  } catch { /* 가득 참 · 막힌 저장소: 이어 가기만 못 한다 */ }
}

// 위치 동의 철회: 적어 둔 지난 검색에서 기기 좌표(live)가 든 끝만 비운다 — 타고 가기(경로 · 단계)는 그대로 이어지고, 고른 곳은 이름이 「내 위치」여도 남는다
export function forgetRideHere(store:RideStore | null):void {
  try {
    const saved = JSON.parse(store?.getItem(RIDE_SAVE_KEY) ?? 'null') as { journey?:{ picked?:{ to?:{ live?:unknown } | null } | null } | null } | null;
    const picked = saved?.journey?.picked;
    if (!picked?.to?.live) return;
    picked.to = null;
    store?.setItem(RIDE_SAVE_KEY, JSON.stringify(saved));
  } catch { /* 깨진 글 · 막힌 저장소: 읽을 때(loadRide) 버린다 */ }
}

// 계획 도착 시각(HH:MM)의 실제 때(ms): 출발한 날 그 시각 — 출발 시각보다 앞이면 다음 날(자정을 넘는 길)
export function plannedArrivalMs(arrives:string, startedMs:number):number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(arrives);
  if (!match) return null;
  const day = new Date(startedMs);
  day.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return day.getTime() < startedMs ? day.getTime() + 24 * 3600_000 : day.getTime();
}

// 읽기: 모양이 틀리거나 만료면 지우고 null
export function loadRide(store:RideStore | null, nowMs:number):RideSaved | null {
  if (!store) return null;
  let raw:string | null = null;
  try { raw = store.getItem(RIDE_SAVE_KEY); } catch { return null; }
  if (raw === null) return null;
  const saved = checkSaved(raw, nowMs);
  if (!saved) saveRide(store, null);
  return saved;
}

function checkSaved(raw:string, nowMs:number):RideSaved | null {
  let data:unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (typeof data !== 'object' || data === null) return null;
  const value = data as Record<string, unknown>;
  const count = (item:unknown):item is number => typeof item === 'number' && Number.isFinite(item) && item >= 0;
  if (value.v !== VERSION || ridePlanProblem(value.plan) || typeof value.toName !== 'string') return null;
  if (!count(value.at) || !Number.isInteger(value.at) || !count(value.startedMs) || !count(value.boardedMs)) return null;
  if (value.train !== null && typeof value.train !== 'string') return null;
  if (!Array.isArray(value.missed) || !value.missed.every(item => typeof item === 'string')) return null;
  const waitFrom = value.waitFrom as Record<string, unknown> | null;
  if (typeof waitFrom !== 'object' || waitFrom === null || !count(waitFrom.s) || !count(waitFrom.at)) return null;
  const plan = value.plan as RideSaved['plan'];
  // 단계 차례는 경로의 단계 수 안(마지막 「도착」 단계는 적지 않는다 — 도착하면 지운다)
  const steps = plan.legs.reduce<number>((sum, leg) => sum + ((leg as { type?:unknown }).type === 'walk' ? 1 : 2), 0);
  if (value.at >= steps) return null;
  // 만료
  const arrivalMs = plannedArrivalMs(plan.arrives, value.startedMs);
  if (value.startedMs > nowMs || nowMs - value.startedMs > RIDE_SAVE_MAX_MS) return null;
  if (arrivalMs !== null && nowMs > arrivalMs + RIDE_SAVE_LATE_MS) return null;
  return {plan, toName: value.toName, at: value.at, startedMs: value.startedMs, train: value.train as string | null, boardedMs: value.boardedMs,
    missed: value.missed as string[], waitFrom: {s: waitFrom.s as number, at: waitFrom.at as number}, journey: value.journey ?? null};
}
