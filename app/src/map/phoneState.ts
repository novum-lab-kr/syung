// 폰 상태(2026-12-10 계획서 「타고 가기 기록에 배터리 잔량 · 절전 모드 · 발열 단계」): 개발자 타고 가기 기록을 보낼 때 사건에 싣는 세 칸.
// 배터리 잔량 · 절전은 expo-battery, 발열 단계는 이 앱의 작은 네이티브 모듈(modules/device-thermal). 칸 이름 · 값은 서버 계약(server/services/debug.py clean_event) 그대로.
// 모듈이 없는 옛 빌드에서도 Metro 로 새 JS 를 받으니 정적 import 하면 앱이 죽는다(expo-battery 는 불러오는 순간 네이티브 모듈을 찾는다) — 있는지 보고 나서 불러온다.
import { requireOptionalNativeModule } from 'expo';

export type Thermal = 'nominal' | 'fair' | 'serious' | 'critical';
// 알아낸 칸만 싣는다(모르면 칸 없음 — 서버도 없는 칸은 그대로 둔다)
export interface PhoneState { battery?: number; lowPower?: boolean; thermal?: Thermal }

const THERMAL: readonly string[] = ['nominal', 'fair', 'serious', 'critical'];
const isThermal = (value: unknown): value is Thermal => typeof value === 'string' && THERMAL.includes(value);

interface DeviceThermalModule { thermalState(): string | null }

async function loadBattery() {
  if (!requireOptionalNativeModule('ExpoBattery')) return null;
  return import('expo-battery');
}

// 지금 폰 상태. 시뮬레이터처럼 잔량을 못 주면(-1) battery 칸을 뺀다. 실패해도 던지지 않는다(기록 보내기를 막지 않게)
export async function readPhoneState(): Promise<PhoneState> {
  const state: PhoneState = {};
  try {
    const Battery = await loadBattery();
    if (Battery) {
      const power = await Battery.getPowerStateAsync();
      if (Number.isFinite(power.batteryLevel) && power.batteryLevel >= 0 && power.batteryLevel <= 1) state.battery = power.batteryLevel;
      if (typeof power.lowPowerMode === 'boolean') state.lowPower = power.lowPowerMode;
    }
  } catch { /* 배터리를 못 읽음: 그 칸 없이 */ }
  try {
    const thermal = requireOptionalNativeModule<DeviceThermalModule>('DeviceThermal')?.thermalState();
    if (isThermal(thermal)) state.thermal = thermal;
  } catch { /* 발열을 못 읽음: 그 칸 없이 */ }
  return state;
}
