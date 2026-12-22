// 타고 가기 사건 · 위치(계획서 20261222 「공통 스펙」 1 · 6절): 좌표는 타고 가기(길 안내 포함) 중에만 남긴다 — 평소 지도 볼 때는 안 적는다.
// ride = 타고 가기 단계가 바뀔 때(start · walk · wait · ride · end) 그 구간의 노선 · 출발역 + 마지막으로 받은 위치,
// gps = 타는 동안 받은 위치를 10초에 한 번까지. 위치는 앱이 지도에 넘기려고 이미 받은 것만 쓴다(기록기가 따로 받지 않는다 — 위치 권한이 없으면 좌표도 없다).
import { GPS_EVERY_MS } from './rules';
import { diag } from './store';

interface Place { lat: number; lng: number; acc: number }

let riding = false;
let last: Place | null = null;
let lastGpsAt = 0;
let lastPhase = '';

// 앱이 받은 위치 하나(webGeolocation 이 지도에 넘길 때). 타는 동안만 적는다
export function notePlace(place: Place, now: number = Date.now()): void {
  if (!riding) return;
  last = place;
  if (now - lastGpsAt < GPS_EVERY_MS) return;
  lastGpsAt = now;
  diag({ k: 'gps', ...place }, now);
}

const textOf = (value: unknown) => (typeof value === 'string' && value ? value : undefined);

// 타고 가기 단계(지도 rideCard · rideLeg 로 안다). 같은 단계가 다시 오면 적지 않는다. leg 는 그 구간(경로 legs 속 — line · from 만 읽는다)
export function noteRide(phase: 'start' | 'walk' | 'wait' | 'ride' | 'end', leg?: unknown, now: number = Date.now()): void {
  if (phase === 'start') riding = true;
  if (!riding || phase === lastPhase) return;   // 타지 않는 동안의 끝 · 같은 단계 되풀이는 적지 않는다
  lastPhase = phase;
  const fields = typeof leg === 'object' && leg !== null ? (leg as Record<string, unknown>) : {};
  diag({ k: 'ride', phase, line: textOf(fields.line), station: textOf(fields.from), ...(last ?? {}) }, now);
  if (phase === 'end') resetRide();
}

// 타고 가기 상태를 처음으로 — 끝났을 때 · 로그아웃(기록을 비운 뒤 앞 사람의 마지막 위치가 end 줄에 다시 적히지 않게)
export function resetRide(): void {
  riding = false;
  last = null;
  lastGpsAt = 0;
  lastPhase = '';
}

// 위치 동의를 거둠 — 들고 있던 마지막 위치를 잊는다(다음 ride 줄에 실리지 않게)
export function forgetPlace(): void {
  last = null;
}
