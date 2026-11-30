// 「타고 가는 동안」 정보 화면 위쪽 풍경 움직임: 웹 lib/ride_info_motion.mts + syung.css .rg-info-view · .rg-scene-*.
// 아래부터 차례로 풍경(ride-scenery) < 하늘 가림막 < 떨어지는 것(비 · 눈) < 구름 < 가운데 로고(달리는 구간만 되풀이).
// 날씨 받기 · 장면 고르기 · 가림막 값은 웹 map/sky_weather.mts(fetchWeather · sceneFor · weatherArt)와 같은 갈래를 옮겼다(앱 메트로는 web/map 을 안 지켜봐 직접 import 하지 않는다 — 웹 값을 바꾸면 여기도). 못 받으면 풍경만 그린다.
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AppState, StyleSheet, UIManager, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { isJson, loadMotion, loopRangeOf, paint, rgbOf, sceneFor as loginScene } from '../account/LoginMotion';
import { SERVER_ORIGIN } from '../config';
import { MAP_ORIGIN, startMapServer } from '../map/source';
import { useReducedMotion, useTheme } from '../theme/useTheme';

type LottieModule = typeof import('lottie-react-native');
type LottieSource = import('lottie-react-native').AnimationObject;
type Json = Record<string, unknown>;

// lottie 네이티브가 없는 빌드에서도 화면이 깨지지 않게 있을 때만 부른다(components/menu/SkyScene.tsx 와 같다)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const lottie: LottieModule | null = UIManager.hasViewManagerConfig('LottieAnimationView') ? require('lottie-react-native') as LottieModule : null;

// 풍경 자리 표시 색(make.mjs CODE) → [낮, 밤] — 웹 ride_info_motion.mts PAINT 와 같다
const PAINT: Record<string, [string, string]> = {
  '#010101': ['#8fd0ff', '#1b2346'], '#010102': ['#d8f0ff', '#3b3f78'], '#010103': ['#9fd39a', '#2b3466'], '#010104': ['#bfe3b4', '#343d74'],
  '#010105': ['#7d8796', '#20264a'], '#010106': ['#ffffff', '#c8d2ff'], '#010107': ['#f3e2a9', '#2c3260'], '#010108': ['#d9c27c', '#4b5487'],
  '#020101': ['#ffb38a', '#7a5a9a'], '#020102': ['#8fb3d9', '#3a4a8c'], '#020103': ['#ffe9a8', '#56609c'], '#020104': ['#a9dcc6', '#2f6a80'], '#020105': ['#f6a5a5', '#8a4f84'],
  '#020106': ['#ffffff', '#ffe08a'], '#020107': ['#d8ecff', '#ffe08a'], '#020108': ['#f2695c', '#d0607a'], '#020109': ['#5d7fa8', '#8a93c8'], '#02010a': ['#8a5a3c', '#2a2f5a'], '#02010b': ['#ffd400', '#e3c54f'],
  '#030101': ['#6fc27c', '#2f7a6a'], '#030102': ['#8fd68a', '#3d8a5e'], '#030103': ['#a07a4a', '#4b5487'], '#030104': ['#6f7b8c', '#6d76a8'], '#030105': ['#fff2b0', '#ffe08a'],
  '#040101': ['#f2695c', '#e0655a'], '#040102': ['#5aa2e8', '#5a8fe0'], '#040103': ['#ffffff', '#e8ecff'], '#040104': ['#ff9f1c', '#f09a2a'], '#040105': ['#3fbf7f', '#3aa873'], '#040106': ['#3d7edb', '#4a80d8'],
  '#040107': ['#2bb3a3', '#2aa093'], '#040108': ['#fff7e0', '#d8dcf5'], '#040109': ['#d8ecff', '#ffe08a'], '#04010a': ['#2a2f3a', '#0e1230'], '#04010b': ['#2a2f3a', '#0e1230'],
};
// 날씨 층(비 · 눈 · 구름)의 낮 → 밤 색 — 웹 map/sky_motion.mts NIGHT 와 같다(components/menu/SkyScene.tsx 도 같은 표)
const NIGHT: Record<string, string> = {
  '#f4f8fc': '#6d76a8', '#aab5c3': '#4b5382', '#8fa6c4': '#8a93c8',
  '#d6ecff': '#5b78c8', '#2b62b0': '#bfdcff', '#6f7b8c': '#3a4170',
  '#8fb4dc': '#9aa6e0',
  '#9fd4ff': '#ffe08a', '#ffffff': '#ffffff', '#fffbe0': '#c8d2ff',
};
const hexOf = (rgb: number[]) => `#${rgb.slice(0, 3).map((part) => Math.round(part * 255).toString(16).padStart(2, '0')).join('')}`;

// 칠하기: 낮 · 밤 표에서 이 색을 찾아 바꾼다(찾는 색은 칸마다 다르다 — 풍경은 4자리 코드 표, 날씨는 NIGHT)
function repaint(node: unknown, pick: (code: string) => string | undefined) {
  if (Array.isArray(node)) { node.forEach((child) => repaint(child, pick)); return; }
  if (!isJson(node)) return;
  if ((node.ty === 'fl' || node.ty === 'st') && isJson(node.c)) {
    const color = node.c.k;
    if (Array.isArray(color) && typeof color[0] === 'number') {
      const next = pick(hexOf(color as number[]));
      if (next) node.c.k = [...rgbOf(next), 1];
    }
  }
  Object.values(node).forEach((child) => repaint(child, pick));
}

// 로고(웹 ride_info_motion logoScene): 노란 바탕(logo-tile)은 빼고, 밤엔 까만 열차(몸통 · 속도선)를 테마 노랑 · 눈을 까망으로
const LOGO_BODY = new Set(['logo-body', 'logo-line1', 'logo-line2', 'logo-line3']);
const INK = [0.0784, 0.0784, 0.0784];
function logoSceneFor(text: string, colors: { muted: string; ink: string; syung: string }, night: boolean): Json {
  const copy = loginScene(text, colors, colors.syung);
  if (!Array.isArray(copy.layers)) return copy;
  copy.layers.forEach((layer: unknown) => {
    if (!isJson(layer)) return;
    if (layer.nm === 'logo-tile') layer.hd = true;
    if (!night) return;
    if (LOGO_BODY.has(String(layer.nm))) paint(layer.shapes, rgbOf(colors.syung));
    if (layer.nm === 'logo-eye') paint(layer.shapes, INK);
  });
  return copy;
}

// 앱 안 지도 서버(127.0.0.1)에서 받는다 — 앱이 쉬는 동안 시스템이 서버를 닫았을 수 있어 먼저 띄운다(이미 떠 있으면 바로 끝난다)
const cache = new Map<string, Promise<string | null>>();
function loadScene(name: string): Promise<string | null> {
  let pending = cache.get(name);
  if (!pending) {
    pending = startMapServer().catch(() => undefined)
      .then(() => fetch(`${MAP_ORIGIN}/brand/${name}.json`))
      .then((response) => (response.ok ? response.text() : null)).catch(() => null);
    cache.set(name, pending);
    void pending.then((text) => { if (!text) cache.delete(name); });   // 못 받았으면 다음에 뜰 때 다시
  }
  return pending;
}

export type SkyCover = 'clear' | 'cloudy' | 'overcast';
export type Precip = 'none' | 'rain' | 'rain_snow' | 'snow' | 'drizzle' | 'sleet_drizzle' | 'flurry';
interface Weather { tempC: number | null; sky: SkyCover; precip: Precip; rainMm: number; windMs: number; lightning: boolean }
interface Scene { clouds: 'cloudy' | 'overcast' | 'storm' | null; fall: 'drizzle' | 'rain' | 'heavyrain' | 'snow' | 'flurry' | 'sleet' | 'storm' | null }
// 날씨로 장면 고르기(웹 sceneFor): 낙뢰 > 비 · 눈 종류 > 구름. 비 · 눈 · 낙뢰가 오면 하늘 값과 상관없이 두꺼운 구름
function weatherScene(weather: Weather): Scene {
  const sky = weather.precip !== 'none' || weather.lightning ? 'overcast' : weather.sky;
  const clouds = sky === 'clear' ? null : sky;
  if (weather.lightning) return { clouds: 'storm', fall: 'storm' };
  if (weather.precip === 'rain' && weather.rainMm >= 10) return { clouds: 'storm', fall: 'heavyrain' };
  if (weather.precip === 'rain') return { clouds, fall: 'rain' };
  if (weather.precip === 'drizzle') return { clouds, fall: 'drizzle' };
  if (weather.precip === 'snow') return { clouds, fall: 'snow' };
  if (weather.precip === 'flurry') return { clouds, fall: 'flurry' };
  if (weather.precip === 'rain_snow' || weather.precip === 'sleet_drizzle') return { clouds, fall: 'sleet' };
  return { clouds, fall: null };
}
// 하늘이 흐려지는 가림막 색 · 투명도(웹 weatherArt 의 back) — 맑으면 없다
function weatherVeil(weather: Weather, night: boolean): { color: string; opacity: number } | null {
  const scene = weatherScene(weather);
  if (scene.clouds === null) return null;
  const wet = weather.precip !== 'none', stormy = scene.clouds === 'storm', heavy = scene.clouds === 'overcast' || stormy;
  const color = night ? '#0e1230' : stormy ? '#3b4656' : heavy ? (wet ? '#5d6877' : '#6f7b8a') : '#9aa7b5';
  let opacity = 0.16;
  if (night) opacity = stormy ? 0.5 : heavy ? (wet ? 0.36 : 0.3) : 0.14;
  else if (stormy) opacity = 0.68;
  else if (heavy) opacity = wet ? 0.55 : 0.48;
  return { color, opacity };
}

// 날씨 한 번 받기(웹 fetchWeather 와 같다): 같은 자리 10분 캐시 · 위치 없으면 서울 · 실패하면 null(날씨 층 없이 풍경만)
const SEOUL: [number, number] = [37.5665, 126.978];
const CACHE_MS = 10 * 60 * 1000;
const PRECIPS: readonly Precip[] = ['none', 'rain', 'rain_snow', 'snow', 'drizzle', 'sleet_drizzle', 'flurry'];
let weatherCache: { key: string; at: number; weather: Weather | null } | null = null;
async function fetchWeather(here: [number, number] | null): Promise<Weather | null> {
  const [lat, lng] = here ? [here[1], here[0]] : SEOUL;
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  if (weatherCache && weatherCache.key === key && Date.now() - weatherCache.at < CACHE_MS) return weatherCache.weather;
  let weather: Weather | null = null;
  try {
    const response = await fetch(`${SERVER_ORIGIN}/api/weather?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}`);
    const reply = response.ok ? await response.json() as Record<string, unknown> : null;
    if (reply?.ok) {
      const sky: SkyCover = reply.sky === 'cloudy' || reply.sky === 'overcast' ? reply.sky : 'clear';
      const precip = PRECIPS.find((item) => item === reply.precip) ?? 'none';
      weather = {
        tempC: typeof reply.tempC === 'number' ? reply.tempC : null, sky, precip,
        rainMm: typeof reply.rainMm === 'number' ? reply.rainMm : 0, windMs: typeof reply.windMs === 'number' ? reply.windMs : 0, lightning: !!reply.lightning,
      };
    }
  } catch { /* 날씨 없음 */ }
  weatherCache = { key, at: Date.now(), weather };
  return weather;
}

// 풍경 높이: min(화면 폭의 75%, 화면 높이의 20%) · 낮은 화면(720 이하)은 16%.
// 웹 .rg-info-view 는 30% · 24% 인데 앱은 아래 역 목록을 더 보이게 줄였다(2026-11-30 사용자 「상단 애니메이션이 너무 많이 차지한다」)
export function sceneryHeight(width: number, height: number): number {
  return Math.min(width * 0.75, height * (height <= 720 ? 0.16 : 0.2));
}

// 장면(sw × sh)을 칸 가득(slice) 채우되 가로 가운데 · 세로는 align 쪽에 붙인다 — 웹 preserveAspectRatio xMidYMax / xMidYMin slice
function Layer({ source, width, height, align, loop = true, still }: { source: Json; width: number; height: number; align: 'top' | 'bottom'; loop?: boolean; still: boolean }) {
  if (!lottie) return null;
  const LottieView = lottie.default;
  const sw = Number(source.w) || 1, sh = Number(source.h) || 1, scale = Math.max(width / sw, height / sh);
  const place = align === 'top' ? { top: 0 } : { bottom: 0 };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LottieView source={source as unknown as LottieSource} resizeMode="contain" loop={loop} autoPlay={!still} progress={still ? 0 : undefined}
        style={{ position: 'absolute', left: (width - sw * scale) / 2, width: sw * scale, height: sh * scale, ...place }} />
    </View>
  );
}

// 가운데 로고: 달리는 구간(markers 'loop')만 되풀이 — 앞의 올라타는 부분은 건너뛴다. 움직임 줄이기면 그 구간 첫 장면에서 멈춘다
function LogoLoop({ scene, range, still, style }: { scene: Json; range: { start: number; end: number }; still: boolean; style: ViewStyle }) {
  const player = useRef<ComponentRef<LottieModule['default']>>(null);
  useEffect(() => { if (!still) player.current?.play(range.start, range.end); }, [range, still, scene]);
  if (!lottie) return null;
  const LottieView = lottie.default;
  return <LottieView ref={player} source={scene as unknown as LottieSource} loop autoPlay={false} progress={still ? range.start / Number(scene.op) : undefined} resizeMode="contain" style={style} />;
}

const RETRY_MS = 3000, RETRY_TIMES = 10;   // 3초마다 10번(30초)까지 — 그 뒤로는 앱으로 돌아올 때만

export function RideScenery({ here }: { here: [number, number] | null }) {
  const theme = useTheme();
  const still = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const night = theme.name === 'dark';
  const boxHeight = sceneryHeight(width, height);
  const [land, setLand] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [weather, setWeather] = useState<{ scene: ReturnType<typeof weatherScene>; fall: string | null; clouds: string | null; weather: Weather } | null>(null);
  const hereKey = here ? here.join() : '';
  // 받기에 실패한 장면을 다시 받는 차례 — 예전엔 처음 한 번만 받아, 실패하면 그 화면이 닫힐 때까지 로고만 남았다
  // (2026-11-30 사용자 폰 다크 「가는 길 위 애니메이션이 안 나온다」 — 로고는 앞 화면이 받아 둔 것이라 보였다)
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!lottie) return undefined;
    let alive = true;
    if (!land) loadScene('ride-scenery').then((text) => { if (alive && text) setLand(text); }).catch(() => undefined);
    if (!logo) void startMapServer().catch(() => undefined).then(loadMotion).then((text) => { if (alive && text) setLogo(text); }).catch(() => undefined);
    return () => { alive = false; };
    // 다시 받기는 retry 로만 — land · logo 가 생기면 다시 돌 일이 없다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retry]);
  // 날씨는 풍경이 뜬 뒤에 얹는다(날씨를 기다리느라 풍경이 늦지 않게)
  useEffect(() => {
    if (!lottie) return undefined;
    let alive = true;
    void (async () => {
      const found = await fetchWeather(here);
      if (!alive || !found) { if (alive) setWeather(null); return; }
      const scene = weatherScene(found);
      const [fall, clouds] = await Promise.all([scene.fall ? loadScene(`sky-${scene.fall}`) : null, scene.clouds ? loadScene(`sky-clouds-${scene.clouds}`) : null]);
      if (alive) setWeather({ scene, weather: found, fall, clouds });
    })().catch(() => undefined);
    return () => { alive = false; };
    // here 는 hereKey 로 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hereKey, retry]);

  // 빠진 장면이 있으면 조금 뒤 · 앱으로 돌아올 때 다시 받는다(날씨 자체를 못 받은 것은 풍경만 그리는 게 정해진 동작이라 다시 받지 않는다)
  const missing = lottie !== null && (!land || !logo || (weather !== null && ((weather.scene.fall !== null && !weather.fall) || (weather.scene.clouds !== null && !weather.clouds))));
  useEffect(() => {
    if (!missing) return undefined;
    const timer = retry < RETRY_TIMES ? setTimeout(() => setRetry((count) => count + 1), RETRY_MS) : null;
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') setRetry((count) => count + 1); });
    return () => { if (timer) clearTimeout(timer); subscription.remove(); };
  }, [missing, retry]);

  const { muted, ink, syung } = theme.color;
  const landScene = useMemo(() => {
    if (!land) return null;
    const copy = JSON.parse(land) as Json;
    repaint(copy.layers, (code) => PAINT[code]?.[night ? 1 : 0]);
    return copy;
  }, [land, night]);
  const logoScene = useMemo(() => (logo ? logoSceneFor(logo, { muted, ink, syung }, night) : null), [logo, muted, ink, syung, night]);
  const logoLoop = useMemo(() => (logoScene ? loopRangeOf(logoScene) : null), [logoScene]);
  const skyScene = (text: string | null): Json | null => {
    if (!text) return null;
    const copy = JSON.parse(text) as Json;
    if (night) repaint(copy, (code) => NIGHT[code]);
    return copy;
  };
  const fallScene = useMemo(() => skyScene(weather?.fall ?? null), [weather, night]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cloudScene = useMemo(() => skyScene(weather?.clouds ?? null), [weather, night]);   // eslint-disable-line react-hooks/exhaustive-deps
  const veil = useMemo(() => (weather ? weatherVeil(weather.weather, night) : null), [weather, night]);

  const logoWidth = width * 3.8298, logoHeight = width * 0.8138;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.box, { height: boxHeight }]}>
      {landScene ? <Layer source={landScene} width={width} height={boxHeight} align="bottom" still={still} /> : null}
      {veil ? <View style={[StyleSheet.absoluteFill, { backgroundColor: veil.color, opacity: veil.opacity }]} /> : null}
      {fallScene ? <Layer source={fallScene} width={width} height={boxHeight} align="top" still={still} /> : null}
      {cloudScene ? <Layer source={cloudScene} width={width} height={boxHeight} align="top" still={still} /> : null}
      {logoScene && logoLoop ? (
        <LogoLoop scene={logoScene} range={logoLoop} still={still} style={{ position: 'absolute', left: width / 2 - logoWidth / 2, bottom: -width * 0.0398, width: logoWidth, height: logoHeight }} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { width: '100%', overflow: 'hidden' } });
