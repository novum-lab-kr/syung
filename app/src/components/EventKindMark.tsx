// 행사 분류 표: 지도 핀 머리와 같은 색 동그라미 + 흰 그림. 달력(CALENDAR)은 「행사」 칸 · 시트의 「전체」 동그라미가 같이 쓴다.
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
// 상단 「행사」 칸
export const EventsMark = ({ size = 16 }: { size?: number }) => <Mark color={EVENT_LOOK.stage.color} icon={CALENDAR} size={size} />;
