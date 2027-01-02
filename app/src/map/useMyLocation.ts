// 내 위치: 앱이 직접 구한다(expo-location). 옵션 · 실패 처리는 웹(web/maplibre_runtime.mts 첫 방문 · web/user/account.mts currentFix)과 같은 뜻 — 낮은 정확도 · 8초 제한 · 5분 안의 값은 다시 쓴다.
// 권한 거부 · 실패는 조용히 null(알림은 부르는 쪽 몫 — 웹도 자동 위치는 알리지 않고 승차권 📍 만 토스트를 띄운다).
// 모듈이 없는 옛 빌드에서도 Metro 로 새 JS 를 받으니 정적 import 하면 앱이 죽는다(expo-location 은 불러오는 순간 네이티브 모듈을 찾는다). 있는지 보고 나서 불러온다.
import { requireOptionalNativeModule } from 'expo';
import { useEffect, useRef, useState } from 'react';
import { BAD_FIX_M } from '../../../web/lib/ride-along.mts';
import { ensureLocationConsent, ensureLocationConsentQuietly, hasConsent, useLocationConsent } from './locationConsent';
import { grantLocation } from './locationSettings';

export type LngLat = readonly [number, number];   // 경도, 위도

const METRO_AREA = { west: 126.3, south: 36.8, east: 127.9, north: 38.3 };   // 웹 METRO_AREA 와 같다
const FIX_TIMEOUT = 8000;
const FIX_MAX_AGE = 300000;
const WATCH_DISTANCE = 50;   // 지도 파란 점이 아니라 길찾기 출발점 값이라 50 m 마다면 된다

let known: LngLat | null = null;
// 손으로 위치를 다시 받으면(askMyLocation) 올린다 — 지도 화면의 useMyLocation 이 따라가기를 다시 건다(앱 열 때 거절했어도 누를 때마다 다시 묻기)
let retries = 0;
const retryListeners = new Set<(count: number) => void>();

export async function loadLocation() {
  if (!requireOptionalNativeModule('ExpoLocation')) return null;
  return import('expo-location');
}

function withinTimeout<Value>(work: Promise<Value>): Promise<Value | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(null), FIX_TIMEOUT);
    work.then(value => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); });
  });
}

async function readFix(Location: NonNullable<Awaited<ReturnType<typeof loadLocation>>>, worst = Infinity): Promise<LngLat | null> {
  const position = await Location.getLastKnownPositionAsync({ maxAge: FIX_MAX_AGE })
    ?? await withinTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  return position && (position.coords.accuracy ?? 0) <= worst ? [position.coords.longitude, position.coords.latitude] : null;
}

// 지금 한 번 물어본다(처음이면 권한 창이 뜬다). 거부 · 시간 초과 · 실패 · 모듈 없음은 모두 null
// pressed = 손으로 누름: OS 권한을 이미 다시 물을 수 없게 거절했으면 설정 앱 안내를 띄운다(locationSettings). 저절로 부른 것은 동의를 한 번 취소한 기기에서 다시 묻지 않는다
async function askFix(pressed = false): Promise<LngLat | null> {
  try {
    const Location = await loadLocation();
    if (!Location) return null;
    if (!await (pressed ? ensureLocationConsent() : ensureLocationConsentQuietly())) return null;
    if (!await grantLocation(Location, pressed)) return null;
    return await readFix(Location);
  } catch {
    return null;
  }
}

// 승차권 📍: 아는 위치가 있으면 그것, 없으면 지금 한 번 물어본다(웹 currentFix 와 같다 — 수도권 밖이어도 돌려준다)
export async function currentFix(): Promise<LngLat | null> {
  return known ?? askMyLocation();
}

// 이미 허락된 위치만 조용히(길찾기의 저장한 승차권). 동의 시트도 OS 권한 창도 띄우지 않는다 — 허락 전이거나 너무 어림한 값이면 null(웹 quietLocation 과 같다)
export async function quietFix(): Promise<LngLat | null> {
  if (known) return known;
  if (!hasConsent()) return null;
  try {
    const Location = await loadLocation();
    if (!Location || !(await Location.getForegroundPermissionsAsync()).granted) return null;
    const fix = await readFix(Location, BAD_FIX_M);
    return hasConsent() ? fix : null;   // 받는 동안 동의를 철회했으면 버린다
  } catch {
    return null;
  }
}

// 위치 기능을 손으로 눌렀을 때(길찾기 「내 위치」 · 승차권 📍 · 설정 「위치 동의」 켜기): 동의 시트 → OS 권한(거절 뒤면 설정 안내) → 한 번 받기.
// 받으면 지도 화면의 useMyLocation 도 다시 따라가게 알린다. 수도권 밖이어도 돌려준다(따라가기는 수도권 안에서만)
export async function askMyLocation(): Promise<LngLat | null> {
  const fix = await askFix(true);
  if (fix) {
    retries += 1;
    retryListeners.forEach((listener) => listener(retries));
  }
  return fix;
}

function insideMetro([longitude, latitude]: LngLat) {
  return longitude >= METRO_AREA.west && longitude <= METRO_AREA.east && latitude >= METRO_AREA.south && latitude <= METRO_AREA.north;
}

// 지도 화면에서 한 번 쓴다: 앱을 열 때 권한을 묻고, 수도권 안이면 그때부터 위치를 따라간다(웹도 수도권 안에서만 저절로 켠다 — 밖이거나 거부면 null)
export function useMyLocation(): LngLat | null {
  const [location, setLocation] = useState<LngLat | null>(known);
  const consented = useLocationConsent();
  const asked = useRef(false);
  const [retry, setRetry] = useState(retries);
  useEffect(() => {
    retryListeners.add(setRetry);
    return () => { retryListeners.delete(setRetry); };
  }, []);
  useEffect(() => {
    // 동의를 철회하면 따라가기를 멈추고 아는 위치를 지운다 — 다시 동의하기 전까지는 묻지 않는다(처음 한 번만 앱을 열 때 묻는다)
    if (!consented && asked.current) { known = null; setLocation(null); return; }
    asked.current = true;
    let closed = false;
    let stopWatch: (() => void) | null = null;
    const update = (next: LngLat) => { known = next; setLocation(next); };
    void (async () => {
      const first = await askFix();
      if (closed || !first || !insideMetro(first)) return;
      update(first);
      try {
        const Location = await loadLocation();
        if (!Location || closed) return;
        const watch = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: WATCH_DISTANCE },
          position => update([position.coords.longitude, position.coords.latitude]));
        if (closed) watch.remove(); else stopWatch = () => watch.remove();
      } catch {
        // 따라가기만 실패한 것 — 받아 둔 위치는 그대로 쓴다
      }
    })();
    return () => { closed = true; stopWatch?.(); };
  }, [consented, retry]);
  return location;
}
