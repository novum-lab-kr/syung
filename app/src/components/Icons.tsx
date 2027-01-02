// 아이콘: 웹 index.html · ui/settings_menu.tsx · 본체 ICONS 의 SVG 경로를 그대로 옮긴다.
import type { ReactNode } from 'react';
import Svg, { Circle, Ellipse, G, Mask, Path, Rect } from 'react-native-svg';
import { RIDE_END_ICON } from '../../../web/lib/ride-along.mts';

interface IconProps { size: number; color: string; halo?: { color: string; width: number } }   // halo: 같은 선을 굵게 밑에 깔아 지도 위에서 읽히게 하는 테두리
type Paths = { width: number; children: ReactNode } & IconProps;

function Line({ size, color, halo, width, children }: Paths) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">{halo ? <G stroke={halo.color} strokeWidth={halo.width}>{children}</G> : null}{children}</Svg>;
}

export const RefreshIcon = (props: IconProps) => <Line {...props} width={2}><Path d="M20 11a8 8 0 1 0-2.3 5.7" /><Path d="M20 4v7h-7" /></Line>;
export const MenuIcon = (props: IconProps) => <Line {...props} width={2}><Path d="M4 7h16M4 12h16M4 17h16" /></Line>;
export const SearchIcon = (props: IconProps) => <Line {...props} width={2}><Circle cx={11} cy={11} r={7} /><Path d="m16 16 5 5" /></Line>;
export const RouteIcon = (props: IconProps) => <Line {...props} width={2}><Circle cx={6} cy={19} r={2} /><Circle cx={18} cy={5} r={2} /><Path d="M8 19h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" /></Line>;
export const ZoomIcon = (props: IconProps) => <Line {...props} width={2.2}><Path d="M15 4h5v5M9 20H4v-5M20 4l-6 6M4 20l6-6" /></Line>;
export const ExternalIcon = (props: IconProps) => <Line {...props} width={2}><Path d="M14 4h6v6M20 4l-9 9" /><Path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></Line>;
// 언어(지구본) — 웹 설정에 같은 줄이 생기면 그 경로로 맞춘다
export const LanguageIcon = (props: IconProps) => <Line {...props} width={1.9}><Circle cx={12} cy={12} r={9} /><Path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></Line>;
export const BackIcon = (props: IconProps) => <Line {...props} width={2}><Path d="m15 6-6 6 6 6" /></Line>;
export const CloseIcon = (props: IconProps) => <Line {...props} width={2}><Path d="M6 6l12 12M18 6 6 18" /></Line>;
export const ChevronIcon = (props: IconProps) => <Line {...props} width={2}><Path d="m9 6 6 6-6 6" /></Line>;
// 평면(웹 components/settings.tsx ICON.flat — 접힌 지도)
export const FlatIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20" /></Line>;
export const SimcityIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M3 21h18M4 21V10h6v11M10 21V3h9v18M7 13v1m0 3v1m6-11h3m-3 4h3m-3 4h3m-3 4h3" /></Line>;
export const JoseonIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M2 10.5c3.5.3 6.5-1.8 10-5.5 3.5 3.7 6.5 5.8 10 5.5M5 9.5V20M19 9.5V20M3 20h18M9.5 20v-5h5v5" /></Line>;
export const StarcraftIcon = (props: IconProps) => <Line {...props} width={1.9}><Circle cx={12} cy={12} r={7} /><Circle cx={12} cy={12} r={2} /><Path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></Line>;
export const NationIcon = (props: IconProps) => <Line {...props} width={1.9}><Circle cx={12} cy={12} r={9} /><Path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z" /></Line>;
export const CoasterIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M2 18c3 0 4-11 7.5-11S12 14 15 14s3.5-6 7-6" /><Path d="M5 21v-5M9.5 21V9M15 21v-5M20 21v-10" /></Line>;
// 스케치(연필) — 웹 모드 단추에 연필 그림이 생기면 그 경로로 맞춘다
export const SketchIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19zM14 6.5l3.5 3.5M5 15.5 8.5 19" /></Line>;
// 수채화(붓) — 웹 메뉴 단추와 같은 경로
export const WatercolorIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M20 4 11.5 12.5M9.5 12a3 3 0 0 1 3 3c0 3-3.5 5-8 4.5 1.5-1 2-2.5 2-4a3 3 0 0 1 3-3.5zM20 4l-5.5 10.5M20 4 9.5 9.5" /></Line>;
// 버그 신고(말풍선 + 느낌표)
export const ReportIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-4.5 3.5V17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /><Path d="M12 7.5v4M12 14v.01" /></Line>;
// 평가하기(별) — 앱 메뉴에만 있어 웹 경로가 없다
export const RateIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M12.0 3.3L14.4 9.3L20.8 9.7L15.9 13.9L17.5 20.1L12.0 16.7L6.5 20.1L8.1 13.9L3.2 9.7L9.6 9.3z" /></Line>;
export const SourcesIcon = (props: IconProps) => <Line {...props} width={1.9}><Ellipse cx={12} cy={5.5} rx={7.5} ry={2.8} /><Path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" /></Line>;
export function RetroIcon({ size, color }: IconProps) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="square" strokeLinejoin="miter"><Path d="M4 4h4v4H4zM10 4h4v4h-4zM16 10h4v4h-4zM10 10h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4z" /></Svg>;
}
export const SpeedIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M4 17a8 8 0 1 1 16 0" /><Path d="m12 17 4-5" /></Line>;
export const PrebuildIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M4 21V9l5-3v15M9 21V4h8v17M3 21h18M13 2l-2 4h4l-2 4" /></Line>;
export const SaverIcon = (props: IconProps) => <Line {...props} width={1.9}><Rect x={3} y={7} width={16} height={10} rx={2} /><Path d="M21 11v2M7 10v4M10 10v4" /></Line>;
export const EventsIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><Path d="m12 6.6 1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" /></Line>;
// 혼잡도(웹 components/settings.tsx ICON.crowd)
export const CrowdIcon = (props: IconProps) => <Line {...props} width={1.9}><Circle cx={9} cy={8} r={3.2} /><Path d="M3.5 19.5a5.5 5.5 0 0 1 11 0" /><Path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.3a5.2 5.2 0 0 1 3 5.2" /></Line>;
// 해 그림자(웹 components/settings.tsx ICON.shadow)
export const ShadowIcon = (props: IconProps) => <Line {...props} width={1.9}><Circle cx={18.5} cy={5.5} r={2.2} /><Path d="M5 20V9h5v11" /><Path d="M10 20h9.5l-4-5H10" /></Line>;
export const DeviceIcon = (props: IconProps) => <Line {...props} width={1.9}><Rect x={6} y={2} width={12} height={20} rx={2.5} /><Path d="M11 18h2" /></Line>;
// 위치 동의하기(설정 · 동의 전): LocationOffIcon 에서 빗금만 뺀 핀
export const LocationIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><Circle cx={12} cy={10} r={2.3} /></Line>;
export const LocationOffIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><Circle cx={12} cy={10} r={2.3} /><Path d="M4 4l16 16" /></Line>;
// 타고 가기 「안내 종료」(웹 ride_card.tsx RideEndIcon · 값 RIDE_END_ICON): 경로 선 · 끝 점 둘 → 빗금.
//  빗금 틈은 칠하지 않고 도려낸다(Mask) — 판이 반투명이라 판 색으로 칠하면 띠가 보인다
export function RideEndIcon({ size, color }: IconProps) {
  return (
    <Line size={size} color={color} width={RIDE_END_ICON.stroke}>
      <Mask id="rideEndGap" maskUnits="userSpaceOnUse" x={0} y={0} width={24} height={24}>
        <Rect width={24} height={24} fill="#fff" stroke="none" />
        <Path d={RIDE_END_ICON.slash} stroke="#000" strokeWidth={RIDE_END_ICON.gap} />
      </Mask>
      <G mask="url(#rideEndGap)">
        <Path d={RIDE_END_ICON.route} />
        {RIDE_END_ICON.dots.map(([cx, cy]) => <Circle key={`${cx},${cy}`} cx={cx} cy={cy} r={RIDE_END_ICON.dotR} fill={color} stroke="none" />)}
      </G>
      <Path d={RIDE_END_ICON.slash} />
    </Line>
  );
}
// 타고 가기 위치 공유(웹 components/ride_share.tsx SHARE_ICON): 위 화살표 + 상자
export const ShareIcon = (props: IconProps) => <Line {...props} width={2}><Path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" /><Path d="M8 11H6a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-2" /></Line>;
export const BellIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9z" /><Path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></Line>;
// 알람 시계(내리기 전 알림 · 알람으로 울리기 — 메뉴 알림 쪽)
export const AlarmIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z" /><Path d="M12 9v4l2.5 1.5" /><Path d="M4 5.5 7 3M20 5.5 17 3" /></Line>;
export const TicketsIcon = (props: IconProps) => <Line {...props} width={1.9}><Path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v8a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2z" /><Path d="M15 6v12" strokeDasharray="2 2.4" /></Line>;
export const LoginGoIcon = (props: IconProps) => <Line {...props} width={2.4}><Path d="M5 12h13M13 6l6 6-6 6" /></Line>;
// 테마 고르기: 색이 정해진 그림(web/ui/settings_menu.tsx ICON.auto · light · dark)
export const ThemeAutoIcon = ({ size, color }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M12 3a9 9 0 0 0 0 18z" fill="#f5a524" /><Path d="M12 3a9 9 0 0 1 0 18z" fill="#4a5b78" /><Circle cx={12} cy={12} r={9} fill="none" stroke={color} strokeWidth={1.4} opacity={0.6} /></Svg>
);
export const ThemeLightIcon = ({ size }: Pick<IconProps, 'size'>) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeLinecap="round"><Circle cx={12} cy={12} r={4.2} fill="#f5a524" stroke="#d98a0b" strokeWidth={1.6} /><Path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" stroke="#e39a17" strokeWidth={2} /></Svg>
);
export const ThemeDarkIcon = ({ size }: Pick<IconProps, 'size'>) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="#b8c9da" stroke="#7f97b0" strokeWidth={1} /></Svg>
);
