// 「타고 가는 동안」 정보 화면 위쪽 풍경 움직임: 웹 lib/ride_info_motion.mts + syung.css .rg-info-view · .rg-scene-*.
// 풍경(ride-scenery) 위에 가운데 로고(달리는 구간만 되풀이). 날씨는 그리지 않고 늘 같은 풍경이다 — 날씨는 아래 말풍선 한 줄(RideCard SkyLine)만
// (2026-12-01 사용자 시안 B · 계획서 20261130-슝-앱-잠금화면-다이내믹아일랜드-길찾기 — 위는 지금 자리 · 말풍선은 내릴 곳이라 두 곳에 다르게 나왔고 구름 · 가림막이 칸을 덮었다).
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AppState, StyleSheet, UIManager, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { isJson, loadMotion, loopRangeOf, paint, rgbOf, sceneFor as loginScene } from '../account/LoginMotion';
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
const hexOf = (rgb: number[]) => `#${rgb.slice(0, 3).map((part) => Math.round(part * 255).toString(16).padStart(2, '0')).join('')}`;

// 칠하기: 풍경 자리 표시 색을 낮 · 밤 표(PAINT)에서 찾아 바꾼다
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

// 3초마다 10번(30초) 뒤에는 15초마다 · 앱으로 돌아올 때도. 예전엔 30초 뒤로는 앱으로 돌아올 때만 받아, 앱을 켜 둔 채 타면
// 지도 서버가 잠깐 안 받은 뒤로 내릴 때까지 풍경 없이 로고만 남았다(2026-12-03 사용자 폰 「상단 애니메이션 안 나옴」 · 로고는 앞 화면이 받아 둔 것)
const RETRY_MS = 3000, RETRY_TIMES = 10, SLOW_RETRY_MS = 15000;

export function RideScenery() {
  const theme = useTheme();
  const still = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const night = theme.name === 'dark';
  const boxHeight = sceneryHeight(width, height);
  const [land, setLand] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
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
  // 빠진 장면이 있으면 조금 뒤(처음엔 자주 · 그 뒤엔 드물게) · 앱으로 돌아올 때 다시 받는다
  const missing = lottie !== null && (!land || !logo);
  useEffect(() => {
    if (!missing) return undefined;
    const timer = setTimeout(() => setRetry((count) => count + 1), retry < RETRY_TIMES ? RETRY_MS : SLOW_RETRY_MS);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') setRetry((count) => count + 1); });
    return () => { clearTimeout(timer); subscription.remove(); };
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

  const logoWidth = width * 3.8298, logoHeight = width * 0.8138;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.box, { height: boxHeight }]}>
      {landScene ? <Layer source={landScene} width={width} height={boxHeight} align="bottom" still={still} /> : null}
      {logoScene && logoLoop ? (
        <LogoLoop scene={logoScene} range={logoLoop} still={still} style={{ position: 'absolute', left: width / 2 - logoWidth / 2, bottom: -width * 0.0398, width: logoWidth, height: logoHeight }} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { width: '100%', overflow: 'hidden' } });
