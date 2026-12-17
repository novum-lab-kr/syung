// 폰이 향한 쪽(나침반)을 expo-location 에서 받아 지도에 보낼 만큼만 추린다(묶기 · 못 믿는 값 거르기는 웹과 같은 web/lib/heading).
import type { LocationHeadingObject } from 'expo-location';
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

const WATCH_RETRY = 5000;   // 센서가 오류로 끊기면 이만큼 뒤 다시 건다(webGeolocation 과 같은 값). iOS 는 오류 한 번이면 스트림을 끝낸다

// 듣기 시작. 돌려주는 함수를 부르면 그만 듣고, 알던 방향이 있으면 null 을 한 번 알린다
export function followPhoneHeading(on: (reading: Heading | null) => void): () => void {
  const feed = createHeadingFeed(on);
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
