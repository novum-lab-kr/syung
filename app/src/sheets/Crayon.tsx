// 색연필 질감: 웹 components/ride_card.tsx 의 SVG 필터(#rg-edge-crayon · #rg-row-crayon · #rg-text-crayon · #rg-crayon)를 앱에서 같게 낸다.
// RN 에는 SVG 필터가 없어서 두 가지로 나눠 옮긴다 — ① 알갱이(feTurbulence 0.8 .5 → 알파 -2.6 · 2.4 로 군데군데 비움)는 웹이 낸 값을 그대로 구운
// assets/crayon-grain.png 를 마스크로 씌우고 ② 삐뚤빼뚤(feDisplacementMap)은 선 · 고리를 y 좌표만으로 정해지는 잔물결로 직접 그린다(줄이 바뀌어도 이어진다).
import { useId, type ReactNode } from 'react';
import type { ImageSourcePropType } from 'react-native';
import Svg, { Defs, G, Image as SvgImage, Mask, Pattern, Rect } from 'react-native-svg';

const GRAIN = require('../../assets/crayon-grain.png') as ImageSourcePropType;
const GRAIN_PX = 256;   // 알갱이 타일 한 변(웹 필터와 같은 1px 격자)

// 마스크 이름은 Svg 마다 다르게(같은 이름이 둘이면 앞의 것을 쓴다)
const useMaskId = (): string => `crayon${useId().replace(/\W/g, '')}`;

// 알갱이 마스크를 씌운 Svg — 안의 그림은 알갱이가 빠진 자리만큼 비어 보인다
export function CrayonSvg({ width, height, children, viewBox, aspect, style }: {
  width: number | string; height: number | string; children: ReactNode; viewBox?: string; aspect?: string; style?: object;
}) {
  const id = useMaskId();
  return (
    <Svg width={width} height={height} viewBox={viewBox} preserveAspectRatio={aspect} style={style} pointerEvents="none">
      <Defs>
        <Pattern id={`${id}p`} patternUnits="userSpaceOnUse" x={0} y={0} width={GRAIN_PX} height={GRAIN_PX}>
          <SvgImage href={GRAIN} x={0} y={0} width={GRAIN_PX} height={GRAIN_PX} />
        </Pattern>
        <Mask id={id} maskUnits="userSpaceOnUse" x={-2000} y={-2000} width={6000} height={6000}>
          <Rect x={-2000} y={-2000} width={6000} height={6000} fill={`url(#${id}p)`} />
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
