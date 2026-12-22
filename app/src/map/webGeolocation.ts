// 지도 웹뷰의 navigator.geolocation 을 앱 위치(expo-location)로 바꿔 끼운다.
// 까닭: WKWebView 는 앱을 켤 때마다 「127.0.0.1 이(가) 위치를 사용하려고 함」을 다시 묻는다. 앱 권한은 한 번 허락하면 기억된다.
// 웹 코드는 그대로다(내 위치 단추 · 타고 가기 · 승차권 📍 가 부르는 표준 API 를 이 대역이 받는다). 이 글은 앱이 넣는 코드라 다리 v2 메시지와 따로 다룬다.
//   웹뷰 → 앱: {type:'geoAsk', page, id, watch, high, pressed}  ·  {type:'geoStop', page, id}
//   웹 → 대역: window.__syungGeo.press() — 손으로 누른 처리기가 위치 API 직전에 부른다(웹 user/location_consent.mts markLocationPress — 내 위치 단추 · 「내 위치」 줄 · 「이 길로 출발」 · 승차권 📍). 그 뒤 PRESS_MS 안의 geoAsk 는 pressed:true   (page = 페이지가 뜰 때마다 새로 뽑는 글자 — 바뀌면 앞 페이지의 따라가기를 끊는다)
//   앱 → 웹뷰: window.__syungGeo.fix(id, 위치) · window.__syungGeo.fail(id, 코드)   (코드 1 거부 · 2 못 구함 · 3 시간 초과 — 표준 GeolocationPositionError)
import { notePlace } from '../diag/ride';
import type { LocationObject, LocationSubscription } from 'expo-location';
import { createWithdrawEdge } from './consentEdge';
import { ensureLocationConsent, ensureLocationConsentQuietly, hasConsent, subscribeConsent } from './locationConsent';
import { grantLocation } from './locationSettings';
import { loadLocation } from './useMyLocation';

const PRESS_MS = 3000;   // 누른 뒤 이만큼 안의 위치 요청을 '손으로 누름'으로 — 타고 가기 시작이 따라가기 · 한 번 받기를 이어 불러도 다 덮게(한 번 쓰고 지우지 않는다)

// 문서를 읽기 전에 돈다(injectedJavaScriptBeforeContentLoaded). 지도 코드가 navigator.geolocation 을 처음 부르기 전에 갈아 끼워 둔다

export const GEOLOCATION_SHIM = `(function(){
  var PRESS_MS = ${PRESS_MS};
  if (window.__syungGeo || !window.ReactNativeWebView) return;
  var waits = {}, seq = 0, page = String(Date.now()) + Math.random().toString(36).slice(2), pressedAt = -Infinity;
  function post(message){ message.page = page; window.ReactNativeWebView.postMessage(JSON.stringify(message)); }
  function ask(ok, fail, options, watch){
    var id = ++seq;
    waits[id] = {ok: ok, fail: fail, watch: watch};
    post({type: 'geoAsk', id: id, watch: watch, high: !!(options && options.enableHighAccuracy), pressed: Date.now() - pressedAt < PRESS_MS});
    return id;
  }
  var geo = {
    getCurrentPosition: function(ok, fail, options){ ask(ok, fail, options, false); },
    watchPosition: function(ok, fail, options){ return ask(ok, fail, options, true); },
    clearWatch: function(id){ if (waits[id]) { delete waits[id]; post({type: 'geoStop', id: id}); } }
  };
  var texts = {1: 'User denied Geolocation', 2: 'Position unavailable', 3: 'Timeout expired'};
  window.__syungGeo = {
    press: function(){ pressedAt = Date.now(); },
    fix: function(id, fix){
      var wait = waits[id];
      if (!wait) return;
      if (!wait.watch) delete waits[id];
      try { wait.ok({coords: fix, timestamp: fix.timestamp}); } catch (error) { setTimeout(function(){ throw error; }); }
    },
    fail: function(id, code){
      var wait = waits[id];
      if (!wait) return;
      if (!wait.watch || code === 1) delete waits[id];
      if (typeof wait.fail === 'function') wait.fail({code: code, message: texts[code] || '', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3});
    }
  };
  try { Object.defineProperty(navigator, 'geolocation', {value: geo, configurable: true}); } catch (error) { return; }
  // MapLibre 내 위치 단추는 권한 상태가 'denied' 면 단추를 끈다 — 웹뷰 자체 권한 대신 앱이 답하니 늘 '물을 수 있음'으로
  var permissions = navigator.permissions;
  if (permissions && typeof permissions.query === 'function') {
    var query = permissions.query.bind(permissions);
    permissions.query = function(descriptor){
      if (descriptor && descriptor.name === 'geolocation') return Promise.resolve({state: 'prompt', name: 'geolocation', onchange: null, addEventListener: function(){}, removeEventListener: function(){}});
      return query(descriptor);
    };
  }
})(); true;`;

export type GeoMessage = { type: 'geoAsk'; page: string; id: number; watch: boolean; high: boolean; pressed: boolean } | { type: 'geoStop'; page: string; id: number };

// 웹뷰 글자가 위치 대역의 글이면 그 모양을, 아니면 null(다리 v2 로 넘긴다)
export function parseGeoMessage(text: string): GeoMessage | null {
  if (!text.includes('"geo')) return null;
  let data: unknown;
  try { data = JSON.parse(text); } catch { return null; }
  if (typeof data !== 'object' || data === null) return null;
  const { type, page, id, watch, high, pressed } = data as Record<string, unknown>;
  if (typeof page !== 'string' || typeof id !== 'number' || !Number.isInteger(id)) return null;
  if (type === 'geoStop') return { type, page, id };
  // pressed 가 없으면(옛 대역) 손으로 누르지 않은 것으로 — 설정 앱 안내를 저절로 띄우지 않는다
  if (type === 'geoAsk' && typeof watch === 'boolean' && typeof high === 'boolean') return { type, page, id, watch, high, pressed: pressed === true };
  return null;
}

const FIX_TIMEOUT = 10000;   // 웹 내 위치 단추가 기다리는 만큼(maplibre 기본 timeout 은 없고 승차권 📍 는 8초) — 넘으면 3(시간 초과)
// 거리 제한 없음 = 브라우저 watchPosition 과 같다(약 1초마다). 5 m 였을 때 걸으면 4초에 한 번 와 지도 따라가기가 툭툭 끊겼다(2026-12-18 시뮬레이터 초속 1.4 m · 평균 4.01초).
// 서 있을 때 GPS 흔들림은 지도가 거른다(웹 따라가기 · 슝 걷기 판정)
const WATCH_DISTANCE = 0;
const WATCH_INTERVAL = 1000;
const WATCH_RETRY = 5000;     // 따라가기가 오류로 끝나거나 걸기에 실패하면 이만큼 뒤 같은 번호로 다시 건다(서 있는 동안 위치를 더 받으려는 것이 아니다 — 끊긴 것만 잇는다)

// 버그 신고 기록: 타는 동안만 위치를 적는다(src/diag/ride.ts — 10초에 한 번까지)
const fixOf = (position: LocationObject) => {
  notePlace({ lat: position.coords.latitude, lng: position.coords.longitude, acc: position.coords.accuracy ?? 0 });
  return webFix(position);
};
const webFix = (position: LocationObject) => ({
  latitude: position.coords.latitude, longitude: position.coords.longitude,
  accuracy: position.coords.accuracy ?? 0, altitude: position.coords.altitude, altitudeAccuracy: position.coords.altitudeAccuracy ?? null,
  heading: position.coords.heading !== null && position.coords.heading >= 0 ? position.coords.heading : null,
  speed: position.coords.speed !== null && position.coords.speed >= 0 ? position.coords.speed : null,
  timestamp: position.timestamp,
});

const OFF_WAIT = 1500;        // 따라가기가 없어졌다고 알리기 전에 기다린다 — 웹이 정확도를 바꿀 때 끊고 바로 다시 걸어(본체 gpsLowPower) 그사이 꺼졌다 켜졌다 하지 않게

type Inject = (script: string) => void;

// 웹뷰 하나에 붙는 답하기. 페이지가 다시 뜨면(page 가 바뀌면 · 번호가 1부터 다시) · close()(웹뷰가 사라질 때) 켜 둔 따라가기를 다 끊는다
// onFollowing: 웹이 위치를 따라가기 시작함(true) · 그만둠(false) — 폰 방향 센서를 그동안만 켠다(usePhoneHeading). 끊겨 다시 거는 중은 따라가는 것으로 친다
export function createGeoAnswer(inject: Inject, onFollowing: (on: boolean) => void = () => undefined) {
  const watches = new Map<number, LocationSubscription | null>();
  const retries = new Map<number, ReturnType<typeof setTimeout>>();   // 다시 걸기를 기다리는 따라가기
  let page = 0;          // 페이지가 다시 뜨면 올린다 — 앞 페이지에 늦게 온 답은 버린다
  let pageName = '';
  let closed = false;
  let following = false;
  let offTimer: ReturnType<typeof setTimeout> | undefined;

  function noteFollowing() {
    if (closed) return;
    if ([...watches.values()].some(subscription => subscription !== null)) {
      clearTimeout(offTimer);
      offTimer = undefined;
      if (!following) { following = true; onFollowing(true); }
      return;
    }
    if (!following || watches.size > 0 || offTimer !== undefined) return;
    offTimer = setTimeout(() => {
      offTimer = undefined;
      if (closed || watches.size > 0) return;
      following = false;
      onFollowing(false);
    }, OFF_WAIT);
  }

  const fix = (id: number, position: LocationObject) => inject(`window.__syungGeo&&window.__syungGeo.fix(${id},${JSON.stringify(fixOf(position))});true;`);
  const fail = (id: number, code: 1 | 2 | 3) => inject(`window.__syungGeo&&window.__syungGeo.fail(${id},${code});true;`);

  function reset() {
    page += 1;
    for (const subscription of watches.values()) subscription?.remove();
    watches.clear();
    for (const timer of retries.values()) clearTimeout(timer);
    retries.clear();
    noteFollowing();
  }

  function stop(id: number) {
    watches.get(id)?.remove();
    watches.delete(id);
    clearTimeout(retries.get(id));
    retries.delete(id);
    noteFollowing();
  }

  // 따라가기가 끊기면(iOS 위치 스트림이 오류로 끝남 · 걸기 실패) 웹에 「못 구함」(2)을 알리고 잠시 뒤 같은 번호로 다시 건다.
  // 대역은 따라가기에 2 가 와도 기다림을 지우지 않고, 웹 내 위치 단추는 켜진 채(ACTIVE_ERROR) 기다리다 다시 온 위치로 풀린다 — 전에는 끊기면 다시 켜지 않아 위치가 다시 오지 않았다.
  // 다시 걸 때는 손으로 누른 것이 아니다(설정 앱 안내 없이 권한만 본다 — 없어졌으면 거부(1)로 알리고 멈춘다)
  function broken(message: Extract<GeoMessage, { type: 'geoAsk' }>) {
    const { id } = message;
    if (!watches.has(id)) return;   // 그사이 clearWatch 됐다
    watches.get(id)?.remove();
    watches.set(id, null);
    fail(id, 2);
    if (retries.has(id)) return;
    retries.set(id, setTimeout(() => {
      retries.delete(id);
      if (!closed && watches.has(id)) void answer({ ...message, pressed: false });
    }, WATCH_RETRY));
  }

  async function answer(message: Extract<GeoMessage, { type: 'geoAsk' }>) {
    const { id, watch, high, pressed } = message;
    const asked = page;
    const stale = () => closed || asked !== page;
    if (watch) watches.set(id, null);
    try {
      const Location = await loadLocation();
      if (!Location) { fail(id, 2); return; }
      // 이 기기에서 처음이면 OS 권한 앞에 위치 동의 시트가 먼저 뜬다 — 취소는 거부(코드 1)와 같게 알린다
      if (!await (pressed ? ensureLocationConsent() : ensureLocationConsentQuietly())) { if (!stale()) { watches.delete(id); noteFollowing(); fail(id, 1); } return; }
      if (stale()) return;
      // 처음 한 번만 창이 뜬다 — 허락하면 앱이 기억해 다음부터는 바로 granted.
      // 웹이 손으로 누른 요청이라 표시했을 때(pressed)만, 이미 다시 물을 수 없게 거절했으면 설정 앱 안내를 띄운다.
      // 저절로 부른 것(앱 열 때 지도 · 앱 재실행 뒤 타고 가기 이어 가기)은 조용히 거부(1)만 알린다(2026-12-03 사용자 (나))
      const granted = await grantLocation(Location, pressed);
      if (stale()) return;
      if (!granted) { watches.delete(id); noteFollowing(); fail(id, 1); return; }
      const accuracy = high ? Location.Accuracy.High : Location.Accuracy.Balanced;
      if (!watch) {
        const position = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy }),
          new Promise<null>(resolve => setTimeout(() => resolve(null), FIX_TIMEOUT)),
        ]);
        if (stale()) return;
        if (position) fix(id, position); else fail(id, 3);
        return;
      }
      if (!watches.has(id)) return;   // 묻는 사이 clearWatch 됐다
      let ended = false;   // 이 스트림이 오류로 끝났다(걸기가 끝나기 전에 올 수도 있다)
      const subscription = await Location.watchPositionAsync(
        { accuracy, distanceInterval: WATCH_DISTANCE, timeInterval: WATCH_INTERVAL },
        position => { if (!ended && !stale() && watches.has(id)) fix(id, position); },
        // iOS 는 위치 오류(locationUnknown 밖)가 오면 스트림을 끝낸다(expo-location LocationsStreamer) — 알리고 다시 건다. Android 는 이 사건을 내지 않는다
        () => { if (ended || stale()) return; ended = true; broken(message); },
      );
      if (ended || stale() || !watches.has(id)) { subscription.remove(); return; }
      watches.set(id, subscription);
      noteFollowing();
    } catch {
      if (stale()) return;
      if (watch) { broken(message); return; }
      fail(id, 2);
    }
  }

  // 동의를 철회하면 켜 둔 따라가기를 끊고 웹에는 「못 구함」(2)으로 알린다 — 거부(1)로 알리면 웹 내 위치 단추가 꺼진 채 굳어 다시 눌러도 동의 시트가 안 뜬다
  // 시트를 여는 알림(안 함 → 안 함)은 철회가 아니다 — 처음 위치 요청이 오류 없이 동의로 이어지게 true → false 로 바뀔 때만 끊는다
  const withdrawn = createWithdrawEdge(hasConsent());
  const stopOnWithdraw = subscribeConsent(() => {
    if (!withdrawn(hasConsent()) || watches.size === 0) return;
    const ids = [...watches.keys()];
    reset();
    for (const id of ids) fail(id, 2);
  });

  return {
    handle(message: GeoMessage) {
      if (closed) return;
      if (message.page !== pageName) { reset(); pageName = message.page; }
      if (message.type === 'geoAsk') { void answer(message); return; }
      stop(message.id);
    },
    close() {
      closed = true;
      clearTimeout(offTimer);
      stopOnWithdraw();
      reset();
    },
  };
}
