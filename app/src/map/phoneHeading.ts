// 폰이 향한 쪽(나침반)을 expo-location(안드로이드는 앱 모듈 device-heading)에서 받아 지도에 보낼 만큼만 추린다(묶기 · 못 믿는 값 거르기는 웹과 같은 web/lib/heading).
import { requireOptionalNativeModule } from 'expo';
import type { LocationHeadingObject } from 'expo-location';
import { Platform } from 'react-native';
import { createHeadingFeed, DECLINATION, trueHeading, type Heading } from '../../../web/lib/heading.mts';
import { MAP_PORT } from '../config';
import { noteJsSample } from './headingMeasure';
import { loadLocation } from './useMyLocation';

// expo-location 의 정확도는 도가 아니라 등급이다(3 은 20도 · 2 는 35도 · 1 은 50도 안쪽) → ± 도. 0 은 못 믿는 값
const ACCURACY_DEG: Record<number, number> = { 3: 20, 2: 35, 1: 50 };

export function readHeading({ trueHeading: north, magHeading, accuracy }: LocationHeadingObject): Heading | null {
  const degrees = ACCURACY_DEG[accuracy];
  if (degrees === undefined) return null;
  if (north >= 0) return { heading: north, accuracy: degrees };   // 음수 = 진북을 모름(위치 권한 없음 등) → 자북에서 셈
  return magHeading >= 0 ? { heading: trueHeading(magHeading), accuracy: degrees } : null;
}

// 앱 모듈(modules/device-heading) — 안드로이드: 방향 + 앞뒤 기울기(게임 회전 벡터로 움직임 · 회전 벡터로 북쪽 · 약 40ms 마다 · 2026-12-18 6 · 7단계).
//   expo-location 은 안드로이드에서 가속도 + 자기장 날값을 200ms 로 셈해 초당 5번뿐이고 걸을 때 흔들림에 방향이 틀어진다.
// iOS: 기울기만(onTilt · CoreMotion 중력) — 방향은 expo-location. 모듈이 없는 옛 빌드 · 센서가 없는 폰은 expo-location 그대로 · 기울기는 모름(null)
// pitch 는 옛 안드로이드 빌드(6단계 모듈)엔 없다
// direct: 모듈이 지도 웹뷰에 바로 넣는 중(9단계 — RN JS 스레드 · Fabric 화면 명령을 건너뛴다). 그동안 JS 는 방향 값을 다리로 보내지 않는다
// at: 측정 상자를 켠 동안 센서가 잰 시각(유닉스 ms · 10단계부터 · 끄면 null)
interface AndroidHeadingEvent { magHeading: number; pitch?: number; level: number; estimate: number | null; direct?: boolean; at?: number | null }
// 측정 상자를 켠 동안 방향 값에 붙는 센서 시각(유닉스 ms · 계획서 「계약 정본」 측정 상자) — 묶기(createHeadingFeed)는 받은 값을 그대로 내보내 칸이 남는다
export type MeasuredHeading = Heading & { at?: number }
interface TiltEvent { pitch: number }
interface DeviceHeadingModule {
  isAvailable(): boolean;   // 안드로이드에서 방향을 줄 수 있나(iOS 는 늘 false)
  aim?(origin: string | null, declination: number): boolean;   // 안드로이드: 이 출처의 지도 웹뷰에 바로 넣기(null = 그만 · 9단계부터)
  canTilt?(): boolean;      // iOS 에서 기울기를 줄 수 있나(7단계부터)
  addListener(name: 'onHeading', listener: (event: AndroidHeadingEvent) => void): { remove(): void };   // 듣기 시작 = 센서 켜기(OnStartObserving)
  addListener(name: 'onTilt', listener: (event: TiltEvent) => void): { remove(): void };
}

// 폰 앞뒤 기울기(도) — 다리 약속 0~180(0 평평 · 90 세움). 수가 아니면 모름
const readPitch = (pitch: unknown): number | null => (typeof pitch === 'number' && Number.isFinite(pitch) ? Math.min(180, Math.max(0, pitch)) : null);

// 안드로이드 모듈 값 → 방향. 회전 벡터는 자북 기준이라 편각을 더한다. 오차 추정(도)이 오면 그것, 아니면 등급(expo-location 과 같은 표)
export function readAndroidHeading({ magHeading, pitch, level, estimate, at }: AndroidHeadingEvent): MeasuredHeading | null {
  const degrees = estimate ?? ACCURACY_DEG[level];
  if (degrees === undefined || !Number.isFinite(magHeading)) return null;
  const reading = { heading: trueHeading(magHeading), accuracy: degrees, pitch: readPitch(pitch) };
  return typeof at === 'number' && Number.isFinite(at) ? { ...reading, at } : reading;
}

function deviceHeading(): DeviceHeadingModule | null {
  return requireOptionalNativeModule<DeviceHeadingModule>('DeviceHeading');
}

function androidHeading(): DeviceHeadingModule | null {
  if (Platform.OS !== 'android') return null;
  const module = deviceHeading();
  return module?.isAvailable() ? module : null;
}

// iOS 기울기 모듈(없거나 못 재면 null)
function iosTilt(): DeviceHeadingModule | null {
  if (Platform.OS !== 'ios') return null;
  const module = deviceHeading();
  return module?.canTilt?.() ? module : null;
}

// 앱 안 지도 출처(source.ts MAP_ORIGIN 과 같은 값 — 그 파일은 네이티브 서버 모듈을 불러 여기서 쓰지 않는다)
const MAP_ORIGIN = `http://127.0.0.1:${MAP_PORT}`;

const WATCH_RETRY = 5000;   // 센서가 오류로 끊기면 이만큼 뒤 다시 건다(webGeolocation 과 같은 값). iOS 는 오류 한 번이면 스트림을 끝낸다

// 듣기 시작. 돌려주는 함수를 부르면 그만 듣고, 알던 방향이 있으면 null 을 한 번 알린다
// delivered = 이 값은 모듈이 이미 지도에 넣었다(안드로이드 바로 넣기) — 받는 쪽은 단추 글자만 바꾸고 다리로 보내지 않는다
export function followPhoneHeading(on: (reading: MeasuredHeading | null, delivered: boolean) => void): () => void {
  let direct = false;
  const feed = createHeadingFeed((reading: MeasuredHeading | null) => on(reading, reading !== null && direct));
  const android = androidHeading();
  if (android) {
    const subscription = android.addListener('onHeading', (event) => {
      direct = event.direct === true;
      feed.push(readAndroidHeading(event));
    });
    android.aim?.(MAP_ORIGIN, DECLINATION);
    return () => {
      android.aim?.(null, DECLINATION);   // 먼저 바로 넣기를 멈춘다 — 뒤이어 보내는 「모름」보다 늦은 값이 지도에 닿지 않게
      subscription.remove();
      feed.clear();
    };
  }
  let closed = false;
  let remove: (() => void) | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  // iOS: 방향(expo-location)과 기울기(모듈)가 따로 온다 — 마지막 방향에 마지막 기울기를 붙여 보낸다(기울기만 바뀌어도 나간다)
  // 기울기 센서(CoreMotion 50Hz)는 방향이 처음 온 뒤에 켜고, 방향 걸기가 끊기면 끈다 — 방향을 모르는 동안 돌지 않게
  const tiltModule = iosTilt();
  let tilt: { remove(): void } | null = null;
  let pitch: number | null = null;
  let last: Heading | null = null;
  const stopTilt = () => {
    tilt?.remove();
    tilt = null;
    pitch = null;
  };
  // at = 측정 상자를 켠 동안 JS 가 받은 시각(iOS 는 센서 시각을 모른다) · 기울기만 바뀐 값에는 싣지 않는다(옛 시각이 지연으로 잡히지 않게)
  const push = (reading: Heading | null, at: number | null) => {
    last = reading;
    const next: MeasuredHeading | null = reading && { ...reading, pitch };
    if (next && at !== null) next.at = at;
    feed.push(next);
    if (reading && !tilt && tiltModule) {
      tilt = tiltModule.addListener('onTilt', (event) => {
        pitch = readPitch(event.pitch);
        if (!closed && last) feed.push({ ...last, pitch });
      });
    }
  };

  async function listen() {
    let broken = false;   // 이 걸기가 오류로 끝남 — 걸기가 끝나기 전에 올 수도 있다
    const broke = () => {
      if (closed || broken) return;
      broken = true;
      remove?.();
      remove = null;
      last = null;
      stopTilt();
      feed.clear();
      retry = setTimeout(() => { void listen(); }, WATCH_RETRY);
    };
    try {
      const Location = await loadLocation();
      if (!Location || closed) return;
      const subscription = await Location.watchHeadingAsync((reading) => { if (!closed && !broken) push(readHeading(reading), noteJsSample()); }, broke);
      if (closed || broken) subscription.remove(); else remove = () => subscription.remove();
    } catch {
      // 방향 센서가 없거나 못 켰다 — 지금처럼 걸어간 쪽을 본다
    }
  }
  void listen();
  return () => { closed = true; clearTimeout(retry); remove?.(); stopTilt(); feed.clear(); };
}
