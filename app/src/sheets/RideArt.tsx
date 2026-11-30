// 타고 가기 화면의 그림들: 웹 components/ride_card.tsx 의 SVG 를 그대로 옮긴다(승강장 platformArt · 위 끝 빗금 RideHatch · 아래 끝 연필 RideEdge ·
// 열차 · 버스 그림 · 날씨 그림 · 별표 · 노란 색연필 밑줄). 색은 웹 syung.css(.rg-pl-* · .rg-edge · 풍경 색표)의 라이트 · 다크 값.
import { memo, useMemo } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Line, Mask, Path, Polygon, Rect, Stop } from 'react-native-svg';
import type { WeatherTalk } from '../map/bridge';
import { CrayonSvg } from './Crayon';
import type { Theme } from '../theme/useTheme';

type Point = [number, number];

// ── 승강장(웹 platformArt · 1400×700 · 발밑 (1000,500)) ──
interface PlatformColors { top: string; tile: string; tileOpacity: number; dot: string; shadow: number; pit: string; bal: string; tie: string; tieOpacity: number; rail: string; lip: number; wall: string }
const PLATFORM: Record<'light' | 'dark', PlatformColors> = {
  light: { top: '#dfe4e6', tile: '#fff', tileOpacity: 0.7, dot: '#e6c62f', shadow: 0.12, pit: '#c3cbcf', bal: '#cfd8da', tie: '#7a8589', tieOpacity: 0.45, rail: '#7a8589', lip: 0.1, wall: '#b3bdc1' },
  dark: { top: '#2f3f47', tile: '#3a4a53', tileOpacity: 1, dot: '#e6c62f', shadow: 0.35, pit: '#1c262b', bal: '#243238', tie: '#7f9096', tieOpacity: 0.35, rail: '#7f9096', lip: 0.3, wall: '#35454d' },
};
export const PLATFORM_W = 1400, PLATFORM_H = 700;
const at = (forward: number, side: number): Point => [1000 + 60 * forward + 60 * side, 500 + 30 * forward - 30 * side];
const drop = (point: Point, by: number): Point => [point[0], point[1] + by];
const pts = (list: Point[]) => list.map((point) => `${point[0].toFixed(1)},${point[1].toFixed(1)}`).join(' ');

function PlatformArtView({ theme }: { theme: Theme }) {
  const colors = PLATFORM[theme.name];
  const nodes = useMemo(() => {
    const back = -1.15, far = 14, side = 14, wide = 30, step = 0.5;
    const counter = { key: 0 };
    const next = () => { counter.key += 1; return counter.key; };
    const line = (from: Point, to: Point, stroke: string, extra: { width?: number; opacity?: number } = {}) => (
      <Line key={next()} x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke={stroke} strokeWidth={extra.width ?? 1} strokeOpacity={extra.opacity ?? 1} />
    );
    const poly = (list: Point[], fill: string, opacity = 1) => <Polygon key={next()} points={pts(list)} fill={fill} fillOpacity={opacity} />;
    // 바닥 무늬: 노란 안전선 · 점자 블록 · 흰 격자 두 방향
    const tiles = (edge: number, dir: number, end: number, span: number) => {
      const out = [];
      for (let row = edge + dir * step; dir > 0 ? row < end : row > end; row += dir * step) out.push(line(at(row, -span), at(row, span), colors.tile, { opacity: colors.tileOpacity }));
      for (let col = -span; col <= span; col += step) out.push(line(at(edge + dir * 0.38, col), at(end, col), colors.tile, { opacity: colors.tileOpacity }));
      out.push(line(at(edge + dir * 0.12, -side), at(edge + dir * 0.12, side), theme.color.syung, { width: 3 }));
      for (let dot = -side * 4; dot < side * 4; dot += 1) { const [cx, cy] = at(edge + dir * 0.24, dot / 4); out.push(<Circle key={next()} cx={cx} cy={cy} r={1.1} fill={colors.dot} />); }
      return out;
    };
    const track = (mid: number) => {
      const out = [poly([at(mid - 0.32, -side), at(mid - 0.32, side), at(mid + 0.32, side), at(mid + 0.32, -side)], colors.bal)];
      for (let tie = -side * 5; tie < side * 5; tie += 1) out.push(line(at(mid - 0.22, tie / 5), at(mid + 0.22, tie / 5), colors.tie, { width: 3, opacity: colors.tieOpacity }));
      for (const off of [-0.13, 0.13]) out.push(line(at(mid + off, -side), at(mid + off, side), colors.rail, { width: 1.6 }));
      return out;
    };
    const opposite = back - 2.1, beyond = back - 20;
    const rear = [
      poly([at(opposite, -side), at(opposite, side), at(back, side), at(back, -side)], colors.pit),
      ...track(back - 0.6), ...track(back - 1.5),
      poly([at(beyond, -wide), at(beyond, wide), at(opposite, wide), at(opposite, -wide)], colors.top),
      ...tiles(opposite, -1, beyond, wide),
      poly([at(opposite, -side), at(opposite, side), drop(at(opposite, side), 9), drop(at(opposite, -side), 9)], colors.wall),
      poly([at(back, -side), at(back, side), at(back - 0.18, side), at(back - 0.18, -side)], '#000', colors.lip),
    ];
    const front = [
      poly([at(back, -side), at(back, side), drop(at(back, side), -5), drop(at(back, -side), -5)], colors.pit),
      poly([at(back, -side), at(back, side), at(far, side), at(far, -side)], colors.top),
      ...tiles(back, 1, far, side),
      <Ellipse key={next()} cx={1000} cy={500} rx={26} ry={8} fill="#000" fillOpacity={colors.shadow} />,
    ];
    return { rear, front };
  }, [colors, theme.color.syung]);
  return (
    <Svg width={PLATFORM_W} height={PLATFORM_H} viewBox={`0 0 ${PLATFORM_W} ${PLATFORM_H}`} pointerEvents="none">
      <Defs>
        {/* 흐림: 발밑 위 150px 까지 다 보이고 320px 에서 사라진다(웹 rgPlFade) */}
        <LinearGradient id="plFade" gradientUnits="userSpaceOnUse" x1="0" y1="180" x2="0" y2="350">
          <Stop offset="0" stopColor="#fff" stopOpacity="0" /><Stop offset="1" stopColor="#fff" />
        </LinearGradient>
        <Mask id="plMask" maskUnits="userSpaceOnUse" x={0} y={0} width={PLATFORM_W} height={PLATFORM_H}>
          <Rect width={PLATFORM_W} height={PLATFORM_H} fill="url(#plFade)" />
        </Mask>
      </Defs>
      <G mask="url(#plMask)">{nodes.rear}</G>
      {nodes.front}
    </Svg>
  );
}
export const PlatformArt = memo(PlatformArtView);

// ── 목록 위 · 아래 끝(웹 RideHatch · RideEdge) ──
export function RideHatch({ color }: { color: string }) {
  return (
    <CrayonSvg width={44} height={56} viewBox="0 0 44 56">
      <G fill="none" stroke={color} strokeLinecap="round">
        <Path d="M22 62V52l-2-4" strokeWidth={4.4} /><Path d="M17 43l8-11" strokeWidth={4.2} opacity={0.9} /><Path d="M18 28l7-10" strokeWidth={3.4} opacity={0.68} /><Path d="M19 13l5-8" strokeWidth={2.6} opacity={0.45} />
      </G>
    </CrayonSvg>
  );
}
export function RideEdge({ color, theme }: { color: string; theme: Theme }) {
  const night = theme.name === 'dark';
  return (
    <CrayonSvg width={120} height={76} viewBox="0 0 120 76" style={{ overflow: 'visible' }}>
      <G fill="none" strokeLinecap="round" strokeLinejoin="round">
        <Path d="M22 -6V40l-3 6 5 4-4 5 2 5" stroke={color} strokeWidth={4.4} />
        <G transform="translate(22 61) rotate(-28)">
          <Path d="M1 0l13-6v12z" fill={night ? '#d8c890' : '#ffe9a8'} /><Path d="M0 0l5.5-2.5v5z" fill={color} />
          <Rect x={14} y={-6} width={60} height={12} fill={color} /><Path d="M14 2.5h60" stroke="rgba(0,0,0,.18)" strokeWidth={3} />
          <Rect x={74} y={-6} width={8} height={12} fill={night ? '#6d76a8' : '#6f7b8c'} /><Rect x={82} y={-6} width={9} height={12} rx={3} fill={night ? '#8a4f84' : '#f6a5a5'} />
        </G>
      </G>
    </CrayonSvg>
  );
}

// ── 열차 · 버스 그림(웹 SUBWAY_ART · BUS_ART) ──
export function TrainArt({ color, bus, width, theme }: { color: string; bus: boolean; width: number; theme: Theme }) {
  const ink = theme.color.ink, paper = theme.color.paper;
  if (bus) {
    return (
      <CrayonSvg width={width} height={(width * 24) / 40} viewBox="0 0 40 24">
        <G strokeLinecap="round" strokeLinejoin="round">
          <Rect x={2} y={3} width={36} height={15} rx={4} fill={color} stroke={ink} strokeWidth={1.5} />
          <Rect x={6} y={6} width={7} height={5} rx={1} fill={paper} /><Rect x={15} y={6} width={7} height={5} rx={1} fill={paper} /><Rect x={24} y={6} width={5} height={5} rx={1} fill={paper} />
          <Rect x={31} y={6} width={5} height={10} rx={1} fill={paper} stroke={ink} strokeWidth={1} />
          <Circle cx={10} cy={19} r={3.2} fill={ink} /><Circle cx={30} cy={19} r={3.2} fill={ink} />
        </G>
      </CrayonSvg>
    );
  }
  return (
    <CrayonSvg width={width} height={(width * 20) / 48} viewBox="0 0 48 20">
      <G strokeLinecap="round" strokeLinejoin="round">
        <Path d="M2 2h35c5.5 0 9 4.5 9 10v5H2z" fill={color} stroke={ink} strokeWidth={1.5} />
        <Path d="M37 4.5c3 .3 5.6 2.6 6.6 6.5H37z" fill={paper} />
        <Rect x={5} y={5} width={6} height={5} rx={1} fill={paper} /><Rect x={22} y={5} width={6} height={5} rx={1} fill={paper} />
        <Rect x={13} y={4} width={7} height={12} rx={1} fill={paper} stroke={ink} strokeWidth={1} /><Path d="M16.5 4v12" stroke={ink} strokeWidth={1} />
        <Rect x={30} y={4} width={6} height={12} rx={1} fill={paper} stroke={ink} strokeWidth={1} /><Path d="M33 4v12" stroke={ink} strokeWidth={1} />
        <Path d="M2 17.5h44" stroke={ink} strokeWidth={2} />
      </G>
    </CrayonSvg>
  );
}

// ── 날씨 그림(웹 SKY_ART · 48×48) ──
export function SkyArt({ icon, night, size = 40 }: { icon: WeatherTalk['icon']; night: boolean; size?: number }) {
  const art = night && icon === 'sun' ? 'moon' : icon;
  return (
    <CrayonSvg width={size} height={size} viewBox="0 0 48 48">
      <G fill="none" strokeLinecap="round" strokeLinejoin="round">
        {art === 'sun' ? <>
          <Circle cx={24} cy={24} r={10} fill="#ffc928" stroke="#f08a24" strokeWidth={2} />
          <Path d="M24 5v6M24 37v6M5 24h6M37 24h6M10.5 10.5l4.3 4.3M33.2 33.2l4.3 4.3M10.5 37.5l4.3-4.3M33.2 14.8l4.3-4.3" stroke="#f08a24" strokeWidth={3} />
        </> : null}
        {art === 'moon' ? <>
          <Path d="M31 8a17 17 0 1 0 9 24A14 14 0 0 1 31 8z" fill="#ffd95a" stroke="#e0a526" strokeWidth={2} />
          <Path d="M9 10l1.5 3 3 1.5-3 1.5L9 19l-1.5-3-3-1.5 3-1.5z" fill="#ffd95a" />
        </> : null}
        {art === 'cloud' ? <Path d="M13 36a8 8 0 0 1 0-16 11 11 0 0 1 21-3 9 9 0 0 1 1 19z" fill="#cfe3f7" stroke="#6f9fd8" strokeWidth={2.2} /> : null}
        {art === 'rain' ? <>
          <Path d="M5 25a19 19 0 0 1 38 0q-4.75-5-9.5 0-4.75-5-9.5 0-4.75-5-9.5 0-4.75-5-9.5 0z" fill="#ff7b6b" stroke="#d9483b" strokeWidth={2} />
          <Path d="M24 6v-3M24 25v14a4 4 0 0 1-8 0" stroke="#7a5a48" strokeWidth={2.6} />
          <Path d="M36 33l-2 6M42 31l-2 6M8 33l-2 6" stroke="#4d9be6" strokeWidth={2.6} />
        </> : null}
        {art === 'snow' ? <>
          <Path d="M13 27a7 7 0 0 1 0-14 10 10 0 0 1 19-3 8 8 0 0 1 1 17z" fill="#dfe9f5" stroke="#8fa6c4" strokeWidth={2.2} />
          <Path d="M12 34v8M8.5 36l7 4M15.5 36l-7 4M25 33v8M21.5 35l7 4M28.5 35l-7 4M37 34v8M33.5 36l7 4M40.5 36l-7 4" stroke="#5aa7ea" strokeWidth={2} />
        </> : null}
        {art === 'bolt' ? <>
          <Path d="M13 27a7 7 0 0 1 0-14 10 10 0 0 1 19-3 8 8 0 0 1 1 17z" fill="#aab5c3" stroke="#6f7b8c" strokeWidth={2.2} />
          <Path d="M26 22l-8 12h6l-3 11 10-14h-6l4-9z" fill="#ffc928" stroke="#f08a24" strokeWidth={1.6} />
        </> : null}
      </G>
    </CrayonSvg>
  );
}

// ── 말풍선 글의 손표시(웹 .rg-star · .rg-line) ──
export function StarArt({ size }: { size: number }) {
  return (
    <CrayonSvg width={size} height={size} viewBox="0 0 48 48">
      <G strokeLinecap="round" strokeLinejoin="round">
        <Path d="M24 5.5l5.4 12 13 2.1-9.6 9 2.7 13.1L24 35.4l-11.9 6.1 2.8-13-9.7-9.2 13.3-1.4z" fill="#ffc928" stroke="#f08a24" strokeWidth={2.6} />
        <Path d="M16 26l13-8M17.5 31.5l15-9.5M22 34l9-5.5" fill="none" stroke="#f5a623" strokeWidth={2} opacity={0.75} />
      </G>
    </CrayonSvg>
  );
}
// 노란 색연필 밑줄: 글 아래 .42em 칸에 늘여 그린다(웹 viewBox 240×16 · preserveAspectRatio none)
export function PenLine({ width, height }: { width: number | string; height: number }) {
  return (
    <CrayonSvg width={width} height={height} viewBox="0 0 240 16" aspect="none">
      <G fill="none" stroke="#f5ad00" strokeWidth={3.4} strokeLinecap="round">
        <Path d="M4 6C60 3 120 8 236 4" /><Path d="M14 12C80 9 150 13 228 10" />
      </G>
    </CrayonSvg>
  );
}
