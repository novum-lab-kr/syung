// 오늘 문화행사 목록(아래 시트): 웹 components/event_list.tsx. 제목 · 종류 동그라미 줄은 위에 고정(FoldSheet 머리) · 목록만 스크롤한다.
// 내 위치(없으면 지도 가운데)에서 가까운 차례. 줄을 누르면 자세히 보기 창(목록은 그대로). 고른 종류는 지도 핀도 같이 따른다.
// 줄 모양 = 역 시트 「오늘 뭐 하지?」 카드(썸네일 · 이름 · 분류 · 거리 · 행사 줄) — 썸네일은 그림이 없거나 못 받으면 새싹 얼굴.
import { liveText } from '../i18n/names';
import { t } from '../i18n/t';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { CALENDAR, EventPicture } from '../components/EventKindMark';
import { FoldSheet } from '../components/FoldSheet';
import { distanceText, eventText, type EventRow } from '../data/events';
import { EVENT_KINDS, EVENT_LOOK, eventKindColor, eventLookId, type EventKind } from './eventKinds';
import type { EventPlace } from './eventSheetPlace';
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

const ALL_COLOR = '#141414';   // 「전체」를 골랐을 때(웹 --syung-ink)
// 종류 동그라미 여섯: 안 고르면 종이색 바탕 + 종류 색 그림, 고르면 종류 색 바탕 + 흰 그림 + 노란 고리. 이름은 이 줄만 짧은 말(eventTab.*)
function KindRow({ kind, onKind }: { kind: EventKind; onKind(kind: EventKind): void }) {
  const theme = useTheme();
  return (
    <View style={styles.kinds} accessibilityLabel={t('events.kinds')}>
      {EVENT_KINDS.map(({ id, name }) => {
        const on = id === kind;
        const look = EVENT_LOOK[eventLookId(id)];
        const color = id === 'all' ? (on ? ALL_COLOR : theme.color.ink) : look.color;
        return (
          <Pressable key={id} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on }} onPress={() => onKind(id)} style={styles.kind}>
            <View style={[styles.circle, on ? [styles.circleOn, { backgroundColor: color, borderColor: theme.color.syung }] : { backgroundColor: theme.color.paper, borderColor: theme.color.rule }]}>
              <EventPicture icon={id === 'all' ? CALENDAR : look.icon} color={on ? '#ffffff' : color} size={22} />
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.kindName, { color: on ? theme.color.ink : theme.color.muted, fontFamily: theme.font.round }]}>{t(`eventTab.${id}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface Props { state: EventListState; kind: EventKind; onKind(kind: EventKind): void; place: EventPlace; onPlace(place: EventPlace): void; onPick(index: number): void }

export function EventListSheet({ state, kind, onKind, place, onPlace, onPick }: Props) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  let content;
  if (state.kind === 'loading') content = <Text style={[styles.empty, body, { color: theme.color.muted }]}>{t('events.loading')}</Text>;
  else if (state.kind === 'failed') content = <Text style={[styles.empty, body, { color: theme.color.muted }]}>{t('events.failed')}</Text>;
  else if (!state.rows.length) content = <Text style={[styles.empty, body, { color: theme.color.muted }]}>{state.filtered ? t('events.noneKind') : t('events.none')}</Text>;
  else content = state.rows.map((row, index) => <Row key={`${row.event.original.name}|${row.event.date}|${row.event.lat}`} row={row} first={index === 0} onPick={() => onPick(index)} />);
  const head = (
    <>
      <View style={styles.band}>
        <View style={[styles.bar, styles.barLeft, { backgroundColor: theme.color.syung }]} />
        <View style={[styles.heading, { borderColor: theme.color.syung, backgroundColor: theme.color.paper, boxShadow: theme.shadow.edgeChip }]}>
          <Text accessibilityRole="header" style={[styles.headingText, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('events.today')}</Text>
        </View>
        <View style={[styles.bar, styles.barRight, { backgroundColor: theme.color.syung }]} />
      </View>
      <KindRow kind={kind} onKind={onKind} />
    </>
  );
  const listed = state.kind === 'rows' && state.rows.length > 0;
  return (
    <FoldSheet head={head} place={place} onPlace={onPlace} listKey={kind}>
      <View>
        {listed ? <View style={[styles.rail, { backgroundColor: theme.color.syung }]} /> : null}
        {listed ? <View style={styles.dots} pointerEvents="none">{[0, 1, 2, 3].map((order) => <View key={order} style={[styles.dot, { backgroundColor: theme.color.secondary }]} />)}</View> : null}
        {content}
      </View>
    </FoldSheet>
  );
}

const styles = StyleSheet.create({
  // 제목 띠 .course-h(고정 머리) · 종류 줄 · 세로 노선 left 31(첫 줄 사진 가운데쯤에서 시작) bottom 30 · 아래 점 left 33 bottom 4
  kinds: { flexDirection: 'row' },
  kind: { flex: 1, minWidth: 0, height: 66, alignItems: 'center', justifyContent: 'space-between' },
  circle: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  circleOn: { width: 48, height: 48, borderRadius: 24, borderWidth: 4, margin: -2 },
  kindName: { fontSize: tokens.text[14], lineHeight: 17 },
  rail: { position: 'absolute', left: 31, top: 32, bottom: 30, width: 8, borderRadius: 4 },
  dots: { position: 'absolute', left: 33, bottom: 4, height: 22, width: 4, justifyContent: 'space-between', alignItems: 'center', opacity: 0.6 },
  dot: { width: 2.6, height: 2.6, borderRadius: 1.3 },
  band: { zIndex: 1, flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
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
