// 오늘 문화행사 목록(아래 시트): 웹 components/event_list.tsx. 내 위치(없으면 지도 가운데)에서 가까운 차례. 줄을 누르면 자세히 보기 창(목록은 그대로).
// 줄 모양 = 역 시트 「오늘 뭐 하지?」 카드(썸네일 · 이름 · 분류 · 거리 · 행사 줄) — 썸네일은 그림이 없거나 못 받으면 새싹 얼굴.
import { liveText } from '../i18n/names';
import { t } from '../i18n/t';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../components/Sheet';
import { distanceText, eventText, type EventRow } from '../data/events';
import { eventKindColor } from './eventKinds';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

const FACE = require('../../assets/sprout-84.png') as number;

export type EventListState = { kind: 'loading' } | { kind: 'failed' } | { kind: 'rows'; rows: EventRow[]; filtered: boolean };

// 웹 .course-thumb: 70 동그라미 · 종이색 5 테두리 위에 노란 고리 3(outline-offset -1) · 안쪽은 새싹 얼굴 바탕 + 그림
function Thumb({ uri }: { uri: string }) {
  const theme = useTheme();
  const [broken, setBroken] = useState(false);
  return (
    <View style={[styles.thumb, { backgroundColor: theme.color.paper }]}>
      <View style={[styles.thumbIn, { backgroundColor: theme.color.selected }]}>
        <Image source={FACE} resizeMode="cover" style={StyleSheet.absoluteFill} accessible={false} />
        {uri && !broken ? <Image source={{ uri }} resizeMode="cover" onError={() => setBroken(true)} style={StyleSheet.absoluteFill} accessible={false} /> : null}
      </View>
      <View pointerEvents="none" style={[styles.thumbRing, { borderColor: theme.color.syung }]} />
    </View>
  );
}

function Row({ row, onPick, first }: { row: EventRow; onPick(): void; first: boolean }) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const { event } = row;
  const line = eventText({ venue: event.venue, date: event.date, free: event.free, fee: event.fee });
  const tag = [liveText(event.category), distanceText(row.metres)].filter(Boolean).join(' · ');
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={event.name} onPress={onPick} style={styles.row}>
      {first ? null : <View pointerEvents="none" style={[styles.divider, { borderColor: theme.color.rule }]} />}
      <Thumb uri={event.image} />
      <View style={styles.text}>
        <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.round }]}>{event.name}</Text>
        <View style={[styles.tag, { backgroundColor: eventKindColor(event.category) }]}><Text style={[styles.tagText, body]}>{tag}</Text></View>
        {line ? <Text style={[styles.line, body, { color: theme.color.secondary }]}>{line}</Text> : null}
      </View>
    </Pressable>
  );
}

export function EventListSheet({ state, onPick, onClose }: { state: EventListState; onPick(index: number): void; onClose(): void }) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  let content;
  if (state.kind === 'loading') content = <Text style={[styles.empty, body, { color: theme.color.muted }]}>{t('events.loading')}</Text>;
  else if (state.kind === 'failed') content = <Text style={[styles.empty, body, { color: theme.color.muted }]}>{t('events.failed')}</Text>;
  else if (!state.rows.length) content = <Text style={[styles.empty, body, { color: theme.color.muted }]}>{state.filtered ? t('events.noneKind') : t('events.none')}</Text>;
  else content = state.rows.map((row, index) => <Row key={`${row.event.name}|${row.event.date}|${row.event.lat}`} row={row} first={index === 0} onPick={() => onPick(index)} />);
  // 시트 높이는 웹 .sheet 기본(62%) — 길찾기만 72%(tall)
  return (
    <Sheet onClose={onClose}>
      <View style={styles.course}>
        <View style={[styles.rail, { backgroundColor: theme.color.syung }]} />
        <View style={styles.dots} pointerEvents="none">{[0, 1, 2, 3].map((order) => <View key={order} style={[styles.dot, { backgroundColor: theme.color.secondary }]} />)}</View>
        <View style={styles.band}>
          <View style={[styles.bar, styles.barLeft, { backgroundColor: theme.color.syung }]} />
          <View style={[styles.heading, { borderColor: theme.color.syung, backgroundColor: theme.color.paper, boxShadow: theme.shadow.edgeChip }]}>
            <Text accessibilityRole="header" style={[styles.headingText, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('events.today')}</Text>
          </View>
          <View style={[styles.bar, styles.barRight, { backgroundColor: theme.color.syung }]} />
        </View>
        {content}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // 웹 .course(margin-top 18 · padding-top 4) · 제목 띠 .course-h · 세로 노선 left 31 top 87 bottom 30 · 아래 점 left 33 bottom 4
  course: { marginTop: 18, paddingTop: 4 },
  rail: { position: 'absolute', left: 31, top: 87, bottom: 30, width: 8, borderRadius: 4 },
  dots: { position: 'absolute', left: 33, bottom: 4, height: 22, width: 4, justifyContent: 'space-between', alignItems: 'center', opacity: 0.6 },
  dot: { width: 2.6, height: 2.6, borderRadius: 1.3 },
  band: { zIndex: 1, flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  bar: { flex: 1, height: 12 },
  barLeft: { borderTopLeftRadius: 6, borderBottomLeftRadius: 6 },
  barRight: { borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  heading: { paddingTop: 3, paddingBottom: 4, paddingHorizontal: 16, borderWidth: 3, borderRadius: tokens.radius.pill },
  headingText: { fontSize: tokens.text[17], lineHeight: 22 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space[3], paddingVertical: 12 },
  divider: { position: 'absolute', top: 0, left: 82, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  thumb: { zIndex: 1, width: 70, height: 70, borderRadius: 35 },
  thumbIn: { position: 'absolute', left: 5, top: 5, width: 60, height: 60, borderRadius: 30, overflow: 'hidden' },
  thumbRing: { position: 'absolute', left: 1, top: 1, width: 68, height: 68, borderRadius: 34, borderWidth: 3 },
  text: { flex: 1, minWidth: 0, gap: 4, paddingTop: 4 },
  name: { fontSize: tokens.text[18], lineHeight: 22.5 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 9, borderRadius: tokens.radius.pill },
  tagText: { color: '#ffffff', fontSize: 11.5, fontWeight: tokens.weight.bold, lineHeight: 18 },
  line: { fontSize: 12.5, lineHeight: 18 },
  empty: { paddingVertical: tokens.space[4], fontSize: tokens.text[14] },
});
