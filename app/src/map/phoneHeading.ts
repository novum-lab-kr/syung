// 폰이 향한 쪽(나침반)을 expo-location(안드로이드는 앱 모듈 device-heading)에서 받아 지도에 보낼 만큼만 추린다(묶기 · 못 믿는 값 거르기는 웹과 같은 web/lib/heading).
import { requireOptionalNativeModule } from 'expo';
import type { LocationHeadingObject } from 'expo-location';
import { Platform } from 'react-native';
import { createHeadingFeed, trueHeading, type Heading } from '../../../web/lib/heading.mts';
import { loadLocation } from './useMyLocation';

// expo-location 의 정확도는 도가 아니라 등급이다(3 은 20도 · 2 는 35도 · 1 은 50도 안쪽) → ± 도. 0 은 못 믿는 값
const ACCURACY_DEG: Record<number, number> = { 3: 20, 2: 35, 1: 50 };

export function readHeading({ trueHeading: north, magHeading, accuracy }: LocationHeadingObject): Heading | null {
  const degrees = ACCURACY_DEG[accuracy];
  if (degrees === undefined) return null;
  if (north >= 0) return { heading: north, accuracy: degrees };   // 음수 = 진북을 모름(위치 권한 없음 등) → 자북에서 셈
  return magHeading >= 0 ? { heading: trueHeading(magHeading), accuracy: degrees } : null;
}

// 안드로이드 전용 모듈(modules/device-heading): 회전 벡터를 약 20ms 로 읽어 0.5° 넘게 돌았을 때 약 40ms 마다 보낸다(2026-12-18 6단계 · 에뮬레이터 잰 값).
// expo-location 은 안드로이드에서 가속도 + 자기장 날값을 200ms 로 셈해 초당 5번뿐이고 걸을 때 흔들림에 방향이 틀어진다. 모듈이 없는 옛 빌드 · 센서가 없는 폰은 expo-location 그대로
interface AndroidHeadingEvent { magHeading: number; level: number; estimate: number | null }
interface DeviceHeadingModule {
  isAvailable(): boolean;
  addListener(name: 'onHeading', listener: (event: AndroidHeadingEvent) => void): { remove(): void };   // 듣기 시작 = 센서 켜기(OnStartObserving)
}

// 안드로이드 모듈 값 → 방향. 회전 벡터는 자북 기준이라 편각을 더한다. 오차 추정(도)이 오면 그것, 아니면 등급(expo-location 과 같은 표)
export function readAndroidHeading({ magHeading, level, estimate }: AndroidHeadingEvent): Heading | null {
  const degrees = estimate ?? ACCURACY_DEG[level];
  if (degrees === undefined || !Number.isFinite(magHeading)) return null;
  return { heading: trueHeading(magHeading), accuracy: degrees };
}

function androidHeading(): DeviceHeadingModule | null {
  if (Platform.OS !== 'android') return null;
  const module = requireOptionalNativeModule<DeviceHeadingModule>('DeviceHeading');
  return module?.isAvailable() ? module : null;
}

const WATCH_RETRY = 5000;   // 센서가 오류로 끊기면 이만큼 뒤 다시 건다(webGeolocation 과 같은 값). iOS 는 오류 한 번이면 스트림을 끝낸다

// 듣기 시작. 돌려주는 함수를 부르면 그만 듣고, 알던 방향이 있으면 null 을 한 번 알린다
export function followPhoneHeading(on: (reading: Heading | null) => void): () => void {
  const feed = createHeadingFeed(on);
  const android = androidHeading();
  if (android) {
    const subscription = android.addListener('onHeading', (event) => feed.push(readAndroidHeading(event)));
    return () => { subscription.remove(); feed.clear(); };
  }
  let closed = false;
  let remove: (() => void) | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  async function listen() {
    let broken = false;   // 이 걸기가 오류로 끝남 — 걸기가 끝나기 전에 올 수도 있다
    const broke = () => {
      if (closed || broken) return;
      broken = true;
      remove?.();
      remove = null;
      feed.clear();
      retry = setTimeout(() => { void listen(); }, WATCH_RETRY);
    };
    try {
      const Location = await loadLocation();
      if (!Location || closed) return;
      const subscription = await Location.watchHeadingAsync((reading) => { if (!closed && !broken) feed.push(readHeading(reading)); }, broke);
      if (closed || broken) subscription.remove(); else remove = () => subscription.remove();
    } catch {
      // 방향 센서가 없거나 못 켰다 — 지금처럼 걸어간 쪽을 본다
    }
  }
  void listen();
  return () => { closed = true; clearTimeout(retry); remove?.(); feed.clear(); };
}
