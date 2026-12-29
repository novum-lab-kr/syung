// 행사 분류 표: 지도 핀 머리와 같은 색 동그라미 + 흰 그림. 달력(CALENDAR)은 시트의 「전체」 동그라미가 쓴다.
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { EVENT_LOOK, eventLookId, type EventIconPart, type EventKind } from '../sheets/eventKinds';

export const CALENDAR: EventIconPart[] = [{ d: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4' }];

export function EventPicture({ icon, color, size }: { icon: EventIconPart[]; color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" stroke={color}>
      {icon.map((part) => <Path key={part.d} d={part.d} fill={part.fill ? color : 'none'} />)}
    </Svg>
  );
}

export function Mark({ color, icon, size }: { color: string; icon: EventIconPart[]; size: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <EventPicture icon={icon} color="#ffffff" size={size * 0.625} />
    </View>
  );
}

export function EventKindMark({ kind, size = 16 }: { kind: EventKind | ''; size?: number }) {
  const look = EVENT_LOOK[eventLookId(kind)];
  return <Mark color={look.color} icon={look.icon} size={size} />;
}
// 상단 「문화 · 명소」 칸: 별이 든 포스터(웹 components/kind_bar.tsx POSTER)
export const PosterMark = ({ color, halo, size = 15 }: { color: string; halo?: string | undefined; size?: number }) => (
  <Svg viewBox="0 0 24 24" width={size} height={size}>
    {halo ? <Path d="M4 2.5h16v19H4z" fill={halo} stroke={halo} strokeWidth={5} strokeLinejoin="round" /> : null}
    <Path d="M4 2.5h16v19H4z" fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" />
    <Path d="M12 7l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill={color} />
  </Svg>
);
