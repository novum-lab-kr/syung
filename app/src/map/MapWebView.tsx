// 웹 지도를 띄우는 웹뷰 하나 + 다리(bridge.ts). 화면은 이 컴포넌트에 명령을 보내고(ref.send) 지도 메시지를 onMessage 로 받는다.
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AppState, Linking, StyleSheet } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { t } from '../i18n/t';
import { noteMapBeat, noteMapEvent, noteMapGone, resetMapBeat } from '../diag/watch';
import { parseMapMessage, type AppCommand, type MapMessage } from './bridge';
import { whenWithdrawn } from './locationConsent';
import { createMapSpot } from './mapSpot';
import { MAP_ORIGIN, mapUrl, startMapServer } from './source';
import { createGeoAnswer, GEOLOCATION_SHIM, parseGeoMessage } from './webGeolocation';

export interface MapWebViewHandle {
  send(command: AppCommand): void;
  reload(): void;
}

interface Props {
  ref?: Ref<MapWebViewHandle>;
  onMessage(message: MapMessage): void;
  // 지도 페이지가 처음부터 다시 뜬다(웹뷰 프로세스가 죽어 다시 띄움 · 다시 시도) — ready 를 다시 기다린다
  onReloading(): void;
  onLoadFailed(message: string): void;
  // 개발자 모드(가짜 GPS) — 바뀌면 그 주소로 페이지를 처음부터 다시 연다
  fakeGps: boolean;
  // 개발자 회원인가(모르면 null) — 숨긴 지도 모드를 되살릴지
  developer: boolean | null;
  // 지도가 위치를 따라가기 시작함 · 그만둠(내 위치 단추 · 타고 가기)
  onFollowing(on: boolean): void;
}

// 지도 불러오기가 실패하면 앱 속 지도 서버를 되살려 이만큼 저절로 다시 연다 — 그래도 안 되면 [다시 열기] 덮개
const AUTO_RETRIES = 3;
const RETRY_DELAY_MS = 500;
// 끝내 못 열었을 때 덮개 문구 — 웹뷰 · 네이티브 오류 원문(「서버에 연결할 수 없습니다.」 등)은 보이지 않는다
const LOAD_FAILED = t('map.loadFailed');

// 지도 페이지 밖으로 가는 이동(지도 출처 · 저작권 · 제휴 링크 등)은 웹뷰 안에서 열지 않고 앱 안 브라우저로
function allowNavigation(request: ShouldStartLoadRequest): boolean {
  const { url } = request;
  if (url.startsWith(`${MAP_ORIGIN}/`) || url.startsWith('about:') || url.startsWith('data:') || url.startsWith('blob:')) return true;
  if (request.isTopFrame === false) return true;
  if (/^https?:/i.test(url)) openOutside(url);
  return false;
}

// 앱 안 브라우저(iOS 앱 위 Safari · Android 커스텀 탭)로 연다 — 못 열면 시스템 브라우저로
function openOutside(url: string): void {
  WebBrowser.openBrowserAsync(url).catch(() => { Linking.openURL(url).catch(() => undefined); });
}

export function MapWebView({ ref, onMessage, onReloading, onLoadFailed, fakeGps, developer, onFollowing }: Props) {
  // 패키지 타입의 기본 P=undefined 는 props 를 never 로 만든다(WebViewProps & undefined) — 빈 객체로 연다
  const webView = useRef<WebView<object>>(null);
  // 앱 안 지도 서버가 뜬 뒤에만 웹뷰를 연다
  const [serving, setServing] = useState(false);

  // 지도 안 위치(내 위치 단추 · 타고 가기)는 앱 위치로 답한다 — 웹뷰가 켤 때마다 권한을 다시 묻지 않게(webGeolocation.ts)
  // 그리는 중에는 ref 를 읽지 않게 effect 에서 만든다(react-hooks/refs)
  const geo = useRef<ReturnType<typeof createGeoAnswer> | null>(null);
  useEffect(() => {
    const answer = createGeoAnswer(script => webView.current?.injectJavaScript(script), onFollowing);
    geo.current = answer;
    return () => { answer.close(); geo.current = null; };
  }, [onFollowing]);

  // 보던 자리 · 모드 — 웹뷰가 죽어 다시 떴을 때만 되살린다. 위치 동의를 철회하면 지운다
  const [spot] = useState(() => createMapSpot());
  useEffect(() => whenWithdrawn(() => spot.forget()), [spot]);

  // 가짜 GPS 를 켜고 끄면 주소가 바뀌어 페이지가 다시 뜬다 — 앱 쪽 상태도 ready 를 다시 기다린다(처음 값은 그대로)
  const shownFakeGps = useRef(fakeGps);
  useEffect(() => {
    if (shownFakeGps.current === fakeGps) return;
    shownFakeGps.current = fakeGps;
    spot.reopened();
    onReloading();
  }, [fakeGps, onReloading, spot]);

  const alive = useRef(true);
  // 지도 서버를 띄운다 — 떠 있어도 정말 받는지 네이티브가 확인하고 죽었으면 새로 띄운다(앱이 오래 쉬면 iOS 가 소켓을 거둬 간다).
  // reload 면 서버가 뜬 뒤에 지도 페이지를 처음부터 다시 연다(서버보다 먼저 열면 연결 거부로 실패한다)
  const serve = useCallback((reload: boolean) => {
    startMapServer().then(
      () => {
        if (!alive.current) return;
        if (reload) webView.current?.reload();
        setServing(true);
      },
      () => { if (alive.current) onLoadFailed(LOAD_FAILED); },
    );
  }, [onLoadFailed]);

  // 지도가 ready 를 보낼 때까지 저절로 다시 연 횟수
  const retries = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearRetry = () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
  };

  useEffect(() => {
    alive.current = true;
    serve(false);
    // 앱이 쉬는 동안 시스템이 서버를 닫았을 수 있다 — 돌아오면 다시 띄운다(떠 있는 페이지가 나중에 받는 파일도 이 서버에서 온다)
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') serve(false); });
    return () => {
      alive.current = false;
      subscription.remove();
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [serve]);

  useImperativeHandle(ref, () => ({
    send(command) { webView.current?.postMessage(JSON.stringify(command)); },
    // [다시 열기] — 저절로 다시 열기 횟수도 새로 센다
    reload() { clearRetry(); retries.current = 0; spot.reopened(); onReloading(); serve(true); },
  }), [onReloading, serve, spot]);

  // 백그라운드에서 웹뷰 프로세스가 죽으면(메모리 부족) 화면이 하얗게 남는다 — 서버부터 되살리고 다시 띄운다
  const restart = () => { spot.died(); onReloading(); serve(true); };

  // 불러오기 실패(연결 거부 · HTTP 오류) — 몇 번은 서버를 되살려 저절로 다시 열고, 그래도 안 되면 덮개
  const loadFailed = () => {
    clearRetry();
    if (retries.current >= AUTO_RETRIES) { onLoadFailed(LOAD_FAILED); return; }
    retries.current += 1;
    spot.reopened();
    onReloading();
    retryTimer.current = setTimeout(() => { retryTimer.current = null; serve(true); }, RETRY_DELAY_MS * retries.current);
  };

  // HTTP 오류는 지도 페이지 자체일 때만 지도 전체를 다시 연다 — 하위 파일 오류로 다시 열면 ready 마다 횟수가 0이 돼 끝없이 반복된다
  // (react-native-webview 14 는 두 플랫폼 모두 최상위 문서만 알리지만, 그 동작에 기대지 않는다)
  const isMapPage = (url: string) => url.startsWith(`${MAP_ORIGIN}/index.html`);

  if (!serving) return null;

  return (
    <WebView<object>
      ref={webView}
      style={styles.web}
      source={{ uri: mapUrl(fakeGps) }}
      originWhitelist={['*']}
      domStorageEnabled
      injectedJavaScriptBeforeContentLoaded={GEOLOCATION_SHIM}
      javaScriptEnabled
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      allowsLinkPreview={false}
      textInteractionEnabled={false}
      // iOS: 웹뷰가 켜질 때의 상태 줄 글자색을 적어 뒀다가 자판이 뜨면 그 색으로 되돌린다 — 앱 안에서 테마를 바꾼 뒤엔 시계 · 배터리가 안 보였다. 색은 화면의 StatusBar 만 정한다
      autoManageStatusBarEnabled={false}
      webviewDebuggingEnabled={__DEV__}
      onShouldStartLoadWithRequest={allowNavigation}
      onMessage={(event) => {
        const geoMessage = parseGeoMessage(event.nativeEvent.data);
        if (geoMessage) { geo.current?.handle(geoMessage); return; }
        const message = parseMapMessage(event.nativeEvent.data);
        if (message?.type === 'viewChanged') { spot.moved(message); return; }
        // 버그 신고 진단(src/diag) — 화면은 쓰지 않는다
        if (message?.type === 'diagBeat') { noteMapBeat(message.at); return; }
        if (message?.type === 'diagEvent') { noteMapEvent(message.event); return; }
        if (message?.type === 'modeChanged') spot.modeChanged(message.mode, developer);
        if (message?.type === 'ready') {
          retries.current = 0;
          resetMapBeat();   // 다시 뜬 지도 — 그 사이 간격은 멈춤이 아니다
          // 화면이 ready 를 받아 보내는 것(setPadding · showRoute 등)보다 먼저 — 나중이면 새 지도의 첫 자리가 남는다
          const back = spot.ready(message.mode, developer);
          // 웹은 개발자인 줄 알아야 숨긴 모드를 켠다 — restoreView 보다 먼저 알린다(철회했으면 back 이 없어, 기록 지우기보다 앞서지 않는다)
          if (back && developer) webView.current?.postMessage(JSON.stringify({ type: 'rideLogDeveloper', on: true } satisfies AppCommand));
          if (back) webView.current?.postMessage(JSON.stringify(back));
        }
        if (message) onMessage(message);
        // 보던 자리(viewChanged)는 모양이 틀려도 좌표를 로그에 남기지 않는다
        else if (__DEV__) console.warn('지도 메시지 모양이 계약과 다르다', event.nativeEvent.data.includes('"viewChanged"') ? 'viewChanged' : event.nativeEvent.data);
      }}
      onError={loadFailed}
      onHttpError={(event) => { if (isMapPage(event.nativeEvent.url)) loadFailed(); }}
      onContentProcessDidTerminate={() => { noteMapGone('terminated'); restart(); }}
      onRenderProcessGone={(event) => { noteMapGone(event.nativeEvent.didCrash ? 'crashed' : 'killed'); restart(); }}
    />
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: 'transparent' },
});
