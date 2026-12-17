// 시트 그림: 웹 SVG 경로 그대로(bus/sheet_view.tsx · ui/journey_sheet.tsx · components/icons.tsx). 색은 color 로, 크기는 size 로 받는다.
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

interface IconProps { color: string; size: number }
const line = (color: string, width: number) => ({ fill: 'none', stroke: color, strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' }) as const;

export const BusOutlineIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2.2)}><Rect x={4} y={3} width={16} height={15} rx={3} /><Path d="M4 11h16M7 21v-3M17 21v-3" /></Svg>
);
export const RefreshIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2.4)}><Path d="M20 12a8 8 0 1 1-2.34-5.66" /><Path d="M20 4v5h-5" /></Svg>
);
export const PinIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2)}><Circle cx={12} cy={12} r={3.2} /><Path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><Circle cx={12} cy={12} r={7.5} /></Svg>
);
export const SwapIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2)}><Path d="M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4" /></Svg>
);
export const ChevronIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2.2)}><Path d="m9 6 6 6-6 6" /></Svg>
);
export const UpIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2.6)}><Path d="m6 15 6-6 6 6" /></Svg>
);
export const DownIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2.6)}><Path d="m6 9 6 6 6-6" /></Svg>
);
export const ClockIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2)}><Circle cx={12} cy={12} r={8.5} /><Path d="M12 7.5V12l3 2" /></Svg>
);
export const EditIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2)}><Path d="M4 20h4L19 9l-4-4L4 16z" /><Path d="m13.5 6.5 4 4" /></Svg>
);
export const CloseIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} {...line(color, 2.2)}><Path d="M6 6l12 12M18 6 6 18" /></Svg>
);
export const WalkIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} fill={color}><Circle cx={13} cy={4} r={2} /><Path d="M10.2 7.6 7 9.4V13h2v-2.4l1.3-.7-1.6 8.1H11l1-4.3 2 2V21h2v-6.2l-2.1-2.1.6-3.1c1 1.3 2.5 2.1 4.2 2.2v-2c-1.4-.1-2.5-.9-3.1-2l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.6.1-.9.2z" /></Svg>
);
export const BusFilledIcon = ({ color, size }: IconProps) => (
  <Svg viewBox="0 0 24 24" width={size} height={size} fill={color}><Path d="M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-1 1.7V20a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2.3A2 2 0 0 1 3 16V5a2 2 0 0 1 2-2zm0 3v5h14V6zm2 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z" /></Svg>
);
// 「어디로 갈까요?」 펼침 목록의 두 그림(웹 components/icons.tsx TICKET_PAIR · PAST_CLOCK · 색은 syung.css .psc-list): 선 없이 면으로만, 26px. 그림 · 색을 바꿀 때는 여기만 고친다
const PICK_COLORS = {
  light: { front: '#ffcf24', back: '#ff9a5c', dots: '#fff3bd', rim: '#d3c9b0', face: '#f6f0e0', hands: '#8b7f63' },
  dark: { front: '#edc94c', back: '#dd8250', dots: '#fff0b5', rim: '#716c60', face: '#3b3933', hands: '#cdc5b0' },
} as const;
const PICK_SIZE = 26;
const STUB = 'M7 6.5H25a5 5 0 0 1 5 5v1.7a2.8 2.8 0 0 0 0 5.6v1.7a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5v-1.7a2.8 2.8 0 0 0 0-5.6v-1.7a5 5 0 0 1 5-5z';
// 저장한 승차권: 주황 · 노랑 두 장이 겹침. gap = 두 장 사이의 틈(그 줄의 배경색)
export const TicketMark = ({ dark, gap }: { dark: boolean; gap: string }) => {
  const color = PICK_COLORS[dark ? 'dark' : 'light'];
  return (
    <Svg viewBox="0 0 32 32" width={PICK_SIZE} height={PICK_SIZE}>
      <Path fill={color.back} transform="rotate(12 16 16) translate(4.72 -.84) scale(.76)" d="M7 6.5H25a5 5 0 0 1 5 5V13L2 18v-6.5a5 5 0 0 1 5-5z" />
      <G transform="rotate(-8 16 16) translate(.2 6.2) scale(.84)">
        <Path fill={gap} stroke={gap} strokeWidth={3.4} d={STUB} /><Path fill={color.front} d={STUB} />
        <Circle fill={color.dots} cx={21.5} cy={11.5} r={1.2} /><Circle fill={color.dots} cx={21.5} cy={16} r={1.2} /><Circle fill={color.dots} cx={21.5} cy={20.5} r={1.2} />
      </G>
    </Svg>
  );
};
// 지난 장소: 통통한 시계
export const PastMark = ({ dark }: { dark: boolean }) => {
  const color = PICK_COLORS[dark ? 'dark' : 'light'];
  return (
    <Svg viewBox="0 0 32 32" width={PICK_SIZE} height={PICK_SIZE}>
      <Circle fill={color.rim} cx={16} cy={16} r={13} /><Circle fill={color.face} cx={16} cy={16} r={9} />
      <Rect fill={color.hands} x={14.5} y={9.2} width={3} height={8.3} rx={1.5} /><Rect fill={color.hands} x={14.5} y={14.5} width={7.5} height={3} rx={1.5} />
    </Svg>
  );
};
