// 웹 지도를 띄우는 웹뷰 하나 + 다리(bridge.ts). 화면은 이 컴포넌트에 명령을 보내고(ref.send) 지도 메시지를 onMessage 로 받는다.
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AppState, Linking, StyleSheet } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { parseMapMessage, type AppCommand, type MapMessage } from './bridge';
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
}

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

export function MapWebView({ ref, onMessage, onReloading, onLoadFailed, fakeGps }: Props) {
  // 패키지 타입의 기본 P=undefined 는 props 를 never 로 만든다(WebViewProps & undefined) — 빈 객체로 연다
  const webView = useRef<WebView<object>>(null);
  // 앱 안 지도 서버가 뜬 뒤에만 웹뷰를 연다
  const [serving, setServing] = useState(false);

  // 지도 안 위치(내 위치 단추 · 타고 가기)는 앱 위치로 답한다 — 웹뷰가 켤 때마다 권한을 다시 묻지 않게(webGeolocation.ts)
  // 그리는 중에는 ref 를 읽지 않게 effect 에서 만든다(react-hooks/refs)
  const geo = useRef<ReturnType<typeof createGeoAnswer> | null>(null);
  useEffect(() => {
    const answer = createGeoAnswer(script => webView.current?.injectJavaScript(script));
    geo.current = answer;
    return () => { answer.close(); geo.current = null; };
  }, []);

  // 가짜 GPS 를 켜고 끄면 주소가 바뀌어 페이지가 다시 뜬다 — 앱 쪽 상태도 ready 를 다시 기다린다(처음 값은 그대로)
  const shownFakeGps = useRef(fakeGps);
  useEffect(() => {
    if (shownFakeGps.current === fakeGps) return;
    shownFakeGps.current = fakeGps;
    onReloading();
  }, [fakeGps, onReloading]);

  const alive = useRef(true);
  // 이미 떠 있으면 바로 끝난다 — 처음 · 앱 복귀 · 다시 열기 때 부른다
  const serve = useCallback(() => {
    startMapServer().then(
      () => { if (alive.current) setServing(true); },
      (error: unknown) => { if (alive.current) onLoadFailed(error instanceof Error ? error.message : '지도를 열지 못했어요.'); },
    );
  }, [onLoadFailed]);

  useEffect(() => {
    alive.current = true;
    serve();
    // 앱이 쉬는 동안 시스템이 서버를 닫았을 수 있다 — 돌아오면 다시 띄운다
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') serve(); });
    return () => { alive.current = false; subscription.remove(); };
  }, [serve]);

  useImperativeHandle(ref, () => ({
    send(command) { webView.current?.postMessage(JSON.stringify(command)); },
    // 서버가 못 떠 웹뷰가 아직 없으면 서버부터 다시
    reload() { onReloading(); serve(); webView.current?.reload(); },
  }), [onReloading, serve]);

  // 백그라운드에서 웹뷰 프로세스가 죽으면(메모리 부족) 화면이 하얗게 남는다 — 다시 띄운다
  const restart = () => { onReloading(); webView.current?.reload(); };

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
      webviewDebuggingEnabled={__DEV__}
      onShouldStartLoadWithRequest={allowNavigation}
      onMessage={(event) => {
        const geoMessage = parseGeoMessage(event.nativeEvent.data);
        if (geoMessage) { geo.current?.handle(geoMessage); return; }
        const message = parseMapMessage(event.nativeEvent.data);
        if (message) onMessage(message);
        else if (__DEV__) console.warn('지도 메시지 모양이 계약과 다르다', event.nativeEvent.data);
      }}
      onError={(event) => onLoadFailed(event.nativeEvent.description || '지도를 열지 못했어요.')}
      onContentProcessDidTerminate={restart}
      onRenderProcessGone={restart}
    />
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: 'transparent' },
});
