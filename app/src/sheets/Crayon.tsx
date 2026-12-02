// 색연필 질감: 웹 components/ride_card.tsx 의 SVG 필터(#rg-edge-crayon · #rg-row-crayon · #rg-text-crayon · #rg-crayon)를 앱에서 같게 낸다.
// RN 에는 SVG 필터가 없어서 두 가지로 나눠 옮긴다 — ① 알갱이(feTurbulence 0.8 .5 → 알파 -2.6 · 2.4 로 군데군데 비움)는 웹이 낸 값을 그대로 구운
// assets/crayon-grain.png 를 마스크로 씌우고 ② 삐뚤빼뚤(feDisplacementMap)은 선 · 고리를 y 좌표만으로 정해지는 잔물결로 직접 그린다(줄이 바뀌어도 이어진다).
import { useId, type ReactNode } from 'react';
import type { ImageSourcePropType } from 'react-native';
import Svg, { Defs, G, Image as SvgImage, Mask, Pattern, Rect } from 'react-native-svg';

// line = 선 · 점 · 그림(웹 -2.6 2.4 · 1px 격자로 구운 것) / text · textBig = 역 이름 글씨(웹 #rg-text-crayon -2.2 2.3 · #rg-text-crayon-big -2.6 2.4).
// 글씨용은 웹이 3배 화면에서 그리는 그대로 128 단위를 384px 로 구웠다(Chrome feTurbulence .8 .5 · seed 9 · stitchTiles) — 1px 격자 그림을 늘리면
// 알갱이가 고운 소금 점이 되어 글씨가 매끈해 보였다(2026-12-02 사용자 「웹은 색연필 글씨인데 앱은 안 그렇다」)
// 글씨용은 Pattern 을 쓰지 않고 마스크 안에 그림을 직접 깐다 — iOS react-native-svg 는 Pattern 을 화면 해상도보다 거칠게 구워
// 384px 그림이 고운 점으로 뭉개졌다(시뮬레이터에서 같은 그림을 Image 로 그리면 그대로 나온다). 목록 줄(높이 72 이하 · 너비 512 안)만 덮으면 된다
const TEXT_TILES = Array.from({ length: 4 }, (_none, index) => index * 128);
const GRAINS = {
  line: { source: require('../../assets/crayon-grain.png') as ImageSourcePropType, size: 256, tiles: null },
  text: { source: require('../../assets/crayon-grain-text.png') as ImageSourcePropType, size: 128, tiles: TEXT_TILES },
  textBig: { source: require('../../assets/crayon-grain-text-big.png') as ImageSourcePropType, size: 128, tiles: TEXT_TILES },
} as const;
export type CrayonGrain = keyof typeof GRAINS;

// 마스크 이름은 Svg 마다 다르게(같은 이름이 둘이면 앞의 것을 쓴다)
const useMaskId = (): string => `crayon${useId().replace(/\W/g, '')}`;

// 알갱이 마스크를 씌운 Svg — 안의 그림은 알갱이가 빠진 자리만큼 비어 보인다
export function CrayonSvg({ width, height, children, viewBox, aspect, style, grain = 'line' }: {
  width: number | string; height: number | string; children: ReactNode; viewBox?: string; aspect?: string; style?: object; grain?: CrayonGrain;
}) {
  const id = useMaskId();
  const { source, size, tiles } = GRAINS[grain];
  return (
    <Svg width={width} height={height} viewBox={viewBox} preserveAspectRatio={aspect} style={style} pointerEvents="none">
      <Defs>
        <Pattern id={`${id}p`} patternUnits="userSpaceOnUse" x={0} y={0} width={size} height={size}>
          <SvgImage href={source} x={0} y={0} width={size} height={size} />
        </Pattern>
        <Mask id={id} maskUnits="userSpaceOnUse" x={-2000} y={-2000} width={6000} height={6000}>
          {tiles ? tiles.map((left) => <SvgImage key={left} href={source} x={left} y={0} width={size} height={size} />)
            : <Rect x={-2000} y={-2000} width={6000} height={6000} fill={`url(#${id}p)`} />}
        </Mask>
      </Defs>
      <G mask={`url(#${id})`}>{children}</G>
    </Svg>
  );
}

// 위치(y)만으로 정해지는 잔물결(−1~1) — 웹 feDisplacementMap(baseFrequency .12)의 느낌: 줄 이음매에서 어긋나지 않는다
export const wobble = (at: number, phase = 0): number => (Math.sin(at * 0.21 + phase) * 0.6 + Math.sin(at * 0.57 + phase * 2.3 + 1.7) * 0.4);

// 위아래로 곧은 선을 색연필로 그은 것처럼 삐뚤게: x 가운데, from → to. base = 이 칸 맨 위의 목록 안 위치(줄마다 따로 그려도 물결이 이어진다)
export function wobblyLine(x: number, from: number, to: number, amp: number, base = 0): string {
  const step = 5;
  const points: string[] = [];
  for (let at = from; at < to; at += step) points.push(`${(x + wobble(at + base) * amp).toFixed(2)},${at.toFixed(1)}`);
  points.push(`${(x + wobble(to + base) * amp).toFixed(2)},${to.toFixed(1)}`);
  return `M${points.join('L')}`;
}

// 고리(역 점): 반지름이 조금씩 흔들리는 닫힌 선
export function wobblyRing(cx: number, cy: number, radius: number, amp: number): string {
  const count = 22;
  const points: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * Math.PI * 2;
    const rr = radius + wobble(index * 5.3, cx) * amp;
    points.push(`${(cx + Math.cos(angle) * rr).toFixed(2)},${(cy + Math.sin(angle) * rr).toFixed(2)}`);
  }
  return `M${points.join('L')}Z`;
}
