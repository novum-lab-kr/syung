// 폰이 향한 쪽(나침반) 셈 — 웹 센서(ui/compass)와 앱이 같이 쓴다(앱 → 지도 다리 heading). 앱(app/)도 import 한다 — top-level await 금지
// 방향은 진북 0 · 시계 방향 도(화면 위쪽이 향한 곳) · 정확도는 ± 도(모르면 null)
// pitch: 폰 앞뒤 기울기 도(2026-12-18 7단계) — 0 = 화면이 하늘을 봄(바닥에 평평) · 90 = 똑바로 세움 · 90 넘음 = 뒤로 젖힘(0~180). 없거나 null = 모름(옛 앱)
export interface Heading { heading:number; accuracy:number | null; pitch?:number | null }

// 나침반 바늘은 자북을 가리키고 지도는 진북이다 — 수도권 편각은 서쪽 약 8.6도(서울 8~9도)
export const DECLINATION = -8.6;
// 정확도가 이보다 나쁘면 흐리게 · 더 나쁘면 방향을 안 쓴다(지하 · 차 안 · 철제 구조물 근처)
export const FAINT_DEG = 30, USELESS_DEG = 50;
// 너무 잦은 값을 묶는다: 이만큼 돌아야 · 지난번에서 이만큼 지나야 새 방향으로 친다(초당 많아야 30번 — 앱 다리 postMessage 도 이만큼).
// 2026-12-18 6단계: 옛 5° · 0.2초는 지도 돌리기를 계단으로 만들었다(흉내 iOS 10°/초 화면 프레임 각속도 흔들림 97%). 떨림 · 발열은 받는 쪽이 거른다(ui/heading_up 쉬는 문턱 · 본체 캐릭터 문턱)
export const STEP_DEG = 1, STEP_MS = 33;

export const wrapDeg = (degrees:number) => ((degrees % 360) + 360) % 360;
// 첫 방향에서 둘째 방향으로 도는 가까운 쪽(-180 ~ 180)
export const turnDeg = (from:number, to:number) => wrapDeg(to - from + 180) - 180;
export const trueHeading = (magnetic:number) => wrapDeg(magnetic + DECLINATION);
// 8방위(지도 돌리기 단추의 글자 · 2026-12-18 5단계): 한국어 이름이 번역 열쇠다(웹 i18n · 앱은 제 사전)
export const COMPASS_POINTS = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'] as const;
export const compassPoint = (heading:number) => COMPASS_POINTS[Math.round(wrapDeg(heading) / 45) % 8]!;
export type CompassPoint = typeof COMPASS_POINTS[number];
// 보이던 방위는 그 가운데에서 22.5° 에 POINT_HOLD 를 더한 만큼 넘어야 바꾼다 — 경계에서 손 떨림으로 글자가 깜빡이지 않게(2026-12-18 6단계)
export const POINT_HOLD = 5;
export const steadyCompassPoint = (heading:number, shown:CompassPoint | null):CompassPoint =>
  shown && Math.abs(turnDeg(COMPASS_POINTS.indexOf(shown) * 45, heading)) <= 22.5 + POINT_HOLD ? shown : compassPoint(heading);
// 캐릭터가 쓰는 각(map/avatar yaw — 메르카토르 x 동 · y 남): 방위 → yaw
export const headingYaw = (heading:number) => { const angle = heading * Math.PI / 180; return Math.atan2(-Math.cos(angle), Math.sin(angle)); };

export interface OrientationReading { alpha:number | null; beta:number | null; gamma:number | null; absolute?:boolean; webkitCompassHeading?:number; webkitCompassAccuracy?:number }
// 브라우저 방향 이벤트 → 방향. screenAngle = 화면이 돌아간 각(screen.orientation.angle). 북쪽을 모르는 값(상대 각)이면 null
export function readOrientation(event:OrientationReading, screenAngle = 0):Heading | null {
  if (typeof event.webkitCompassHeading === 'number') {   // iPhone 사파리
    const accuracy = event.webkitCompassAccuracy ?? null;
    if (!(event.webkitCompassHeading >= 0) || (accuracy !== null && accuracy < 0)) return null;   // 음수 = 못 믿는 값
    return {heading: trueHeading(event.webkitCompassHeading + screenAngle), accuracy, pitch: phonePitch(event, screenAngle)};
  }
  if (!event.absolute || event.alpha === null) return null;
  const rad = Math.PI / 180, alpha = event.alpha * rad, beta = (event.beta ?? 0) * rad, gamma = (event.gamma ?? 0) * rad;
  // 눕혀 들면 폰 위쪽, 세워 들면 폰 뒤쪽이 향한 곳 — 세운 만큼 뒤쪽을 섞는다(alpha 만 쓰면 세웠을 때 방향이 튄다)
  const upright = Math.max(0, Math.sin(beta));
  const backEast = -(Math.cos(gamma) * Math.sin(alpha) * Math.sin(beta) + Math.cos(alpha) * Math.sin(gamma)), backNorth = -(Math.sin(alpha) * Math.sin(gamma) - Math.cos(alpha) * Math.cos(gamma) * Math.sin(beta));
  const east = -Math.cos(beta) * Math.sin(alpha) + upright * backEast, north = Math.cos(beta) * Math.cos(alpha) + upright * backNorth;
  if (Math.hypot(east, north) < 0.1) return null;
  return {heading: trueHeading(Math.atan2(east, north) / rad + screenAngle), accuracy: null, pitch: phonePitch(event, screenAngle)};
}
// 브라우저 beta · gamma → 다리와 같은 0~180(화면 위쪽이 하늘로 든 만큼 — 화면이 하늘을 보면 0 · 세우면 90). 앞으로 숙인 것은 평평한 것으로 친다
//  화면 위쪽 축은 화면 돌림(screenAngle)을 따른다 — 가로로 든 폰은 beta 가 아니라 gamma 쪽이 기울기다. 기기 축의 하늘 성분: x −cosβ·sinγ · y sinβ · 화면 수직 cosβ·cosγ
function phonePitch({ beta, gamma }:OrientationReading, screenAngle:number) {
  if (typeof beta !== 'number' || !Number.isFinite(beta)) return null;
  const rad = Math.PI / 180, b = beta * rad, g = (gamma ?? 0) * rad, turn = screenAngle * rad;
  const up = Math.sin(turn) * -Math.cos(b) * Math.sin(g) + Math.cos(turn) * Math.sin(b);
  return Math.max(0, Math.atan2(up, Math.cos(b) * Math.cos(g)) / rad);
}
// 기울기가 새로 그릴 만큼 바뀌었나(한쪽만 알거나 STEP_DEG 넘게)
const pitchMoved = (from:Heading, to:Heading) => (from.pitch ?? null) === null || (to.pitch ?? null) === null ? (from.pitch ?? null) !== (to.pitch ?? null) : Math.abs(to.pitch! - from.pitch!) >= STEP_DEG;

// 들어오는 방향을 묶는다: 새로 그릴 만큼 돌았으면 그 방향, 아니면 null. 정확도 단계(또렷 · 흐림)가 바뀌거나 기울기만 STEP_DEG 넘게 바뀌어도 새 방향으로 친다
export function createHeadingGate({now = () => performance.now()}:{ now?:() => number } = {}) {
  let last:Heading | null = null, at = 0;
  const faint = (reading:Heading) => isFaint(reading.accuracy);
  return {
    push(reading:Heading | null):Heading | null {
      if (!reading || !usable(reading)) return null;
      const time = now();
      if (last && (time - at < STEP_MS || (Math.abs(turnDeg(last.heading, reading.heading)) < STEP_DEG && faint(last) === faint(reading) && !pitchMoved(last, reading)))) return null;
      last = reading; at = time;
      return reading;
    },
    reset() { last = null; at = 0; },
  };
}
// 센서 값이 들어오는 곳: 새로 그릴 방향만 on 으로 · 못 믿는 값이 LOST_MS 이어지면 null(방향 모름)
export const LOST_MS = 1000;
export function createHeadingFeed(on:(reading:Heading | null) => void, {now = () => performance.now()}:{ now?:() => number } = {}) {
  const gate = createHeadingGate({now});
  let known = false, goodAt = 0;
  const clear = () => { gate.reset(); if (known) { known = false; on(null); } };
  return {
    push(reading:Heading | null) {
      if (!reading || !usable(reading)) { if (known && now() - goodAt >= LOST_MS) clear(); return; }
      goodAt = now();
      const next = gate.push(reading);
      if (next) { known = true; on(next); }
    },
    clear,
  };
}
export const usable = (reading:Heading) => Number.isFinite(reading.heading) && (reading.accuracy === null || (reading.accuracy >= 0 && reading.accuracy <= USELESS_DEG));
export const isFaint = (accuracy:number | null) => accuracy !== null && accuracy > FAINT_DEG;
