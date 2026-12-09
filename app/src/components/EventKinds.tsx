// 행사 분류 칩 줄: 웹 components/event_list.tsx EventKinds + syung.css .event-kind-float. 검색창 아래 떠 있고(행사 층이 켜진 동안) 넘치면 가로로 민다.
// 고른 칸은 지도 핀 · 목록이 같이 따른다. 분류 표 = 핀 머리와 같은 색 동그라미 + 흰 그림(전체 칸은 표 없음).
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { EVENT_KINDS, EVENT_LOOK, eventLookId, type EventKind } from '../sheets/eventKinds';
import { t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

export function EventKindMark({ kind, size = 16 }: { kind: EventKind | ''; size?: number }) {
  const look = EVENT_LOOK[eventLookId(kind)];
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: look.color, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size * 0.625} height={size * 0.625} viewBox="0 0 24 24" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" stroke="#ffffff">
        {look.icon.map((part) => <Path key={part.d} d={part.d} fill={part.fill ? '#ffffff' : 'none'} />)}
      </Svg>
    </View>
  );
}

interface Props { kind: EventKind; counts: Record<EventKind, number>; right: number; top: number; onKind(kind: EventKind): void }

export function EventKinds({ kind, counts, right, top, onKind }: Props) {
  const theme = useTheme();
  return (
    <View style={[styles.float, { top, right }]} pointerEvents="box-none">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.scroll}
        contentContainerStyle={[styles.row, { backgroundColor: theme.color.paper, boxShadow: theme.shadow.DEFAULT }]} accessibilityLabel={t('events.kinds')}>
        {EVENT_KINDS.map((item) => {
          const on = item.id === kind;
          return (
            <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onKind(item.id)}
              style={[styles.chip, on ? { backgroundColor: theme.color.syung } : null]}>
              {item.id === 'all' ? null : <EventKindMark kind={item.id} />}
              <Text style={[styles.name, { color: on ? theme.color.syungInk : theme.color.secondary, fontFamily: theme.font.body }]}>{item.name}</Text>
              <Text style={[styles.count, { color: on ? theme.color.syungInk : theme.color.secondary, opacity: on ? 0.8 : 0.55, fontFamily: theme.font.body }]}>{counts[item.id]}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  float: { position: 'absolute', zIndex: 6, left: 10, flexDirection: 'row' },
  scroll: { flexGrow: 0, borderRadius: tokens.radius.pill },
  row: { alignItems: 'center', gap: 2, padding: 4, borderRadius: tokens.radius.pill },
  chip: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[1], height: 36, paddingHorizontal: tokens.space[2], borderRadius: tokens.radius.pill },
  name: { fontSize: tokens.text[12], fontWeight: tokens.weight.bold },
  count: { fontSize: tokens.text[12], fontWeight: tokens.weight.bold, fontVariant: ['tabular-nums'] },
});
