// 지도 측정 상자(2026-12-20 10단계 「아직도 iOS 랑 안드 차이가 많이 나」 — 실기기에서 숫자로 견준다): 앱 몫.
// 켜면 지도 다리로 measure 를 1초마다 보낸다 — 지난 1초 방향 센서 간격(ms) · 화면 주사율. 켠 동안은 방향 값에 센서가 잰 시각 at 도 싣는다(계획서 「계약 정본」 측정 상자).
// 잰 곳(from): 안드로이드 방향 모듈 = 'sensor'(센서 이벤트 시각) · iOS 와 expo-location 길 = 'js'(expo-location 이 방향 값에 센서 시각을 안 넘겨 앱 JS 가 받은 때).
// 켜는 곳은 메뉴의 개발자 칸(개발자 회원만 · 켠 값 저장은 measureSetting.ts). 여기는 재기만 한다(시험이 저장소 없이 부를 수 있게).
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

interface MeasureModule {
  isAvailable(): boolean;
  measure?(on: boolean): boolean;          // 안드로이드: 센서 간격 모으기 · at 싣기(10단계부터)
  sensorGaps?(): number[];                 // 안드로이드: 지난번 뒤 센서 간격(ms) — 가져가며 비운다
  refreshRate?(): number | Promise<number>; // 화면 주사율(Hz · 모르면 0) — 안드로이드는 바로 · iOS 는 Promise
}

export interface GapStats { avg: number; p90: number; max: number; n: number }
export interface SensorStats extends GapStats { from: 'sensor' | 'js' }

function nativeModule(): MeasureModule | null {
  return requireOptionalNativeModule<MeasureModule>('DeviceHeading');
}

// 안드로이드 방향 모듈이 방향을 내는가(phoneHeading androidHeading 과 같은 조건) — 그러면 간격 · at 은 모듈이 센서 시각으로 잰다
function androidSensor(): MeasureModule | null {
  if (Platform.OS !== 'android') return null;
  const module = nativeModule();
  return module?.isAvailable() && module.sensorGaps ? module : null;
}

const GAP_KEEP = 1000;   // 아무도 안 가져가도 끝없이 늘지 않게

let measuring = false;
let jsAt = 0;
let jsGaps: number[] = [];

export const isMeasuring = () => measuring;

// 지도 화면이 켜고 끈다. 켜고 끌 때 모아 둔 간격은 버린다
export function setMeasuring(next: boolean) {
  measuring = next;
  jsAt = 0;
  jsGaps = [];
  androidSensor()?.measure?.(next);
}

// JS 로 방향 값을 받은 때(iOS · expo-location 길) — 켜져 있으면 간격을 적고 그 시각(유닉스 ms)을, 꺼져 있으면 null
export function noteJsSample(now = Date.now()): number | null {
  if (!measuring) return null;
  if (jsAt > 0 && now >= jsAt) {
    jsGaps.push(now - jsAt);
    if (jsGaps.length > GAP_KEEP) jsGaps.shift();
  }
  jsAt = now;
  return now;
}

// 간격들 → 평균 · p90 · 최대(ms · 소수 한 자리) · 개수. 없으면 null
export function gapStats(gaps: readonly number[]): GapStats | null {
  if (gaps.length === 0) return null;
  const sorted = [...gaps].sort((left, right) => left - right);
  const round = (value: number) => Math.round(value * 10) / 10;
  const total = sorted.reduce((sum, gap) => sum + gap, 0);
  const p90 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.9) - 1)] ?? 0;
  return { avg: round(total / sorted.length), p90: round(p90), max: round(sorted[sorted.length - 1] ?? 0), n: sorted.length };
}

// 지난번 뒤 센서 간격 통계(가져가며 비운다) — 안드로이드 방향 모듈이면 'sensor', 아니면 JS 가 받은 간격 'js'
export function takeSensorStats(): SensorStats | null {
  const android = androidSensor();
  if (android?.sensorGaps) {
    const stats = gapStats(android.sensorGaps());
    return stats && { ...stats, from: 'sensor' };
  }
  const stats = gapStats(jsGaps);
  jsGaps = [];
  return stats && { ...stats, from: 'js' };
}

// 화면 주사율(Hz) — 모르면 null
export async function refreshRate(): Promise<number | null> {
  try {
    const rate = await nativeModule()?.refreshRate?.();
    return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? Math.round(rate * 10) / 10 : null;
  } catch { return null; }
}
