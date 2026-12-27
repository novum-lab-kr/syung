// 오늘 문화행사 목록(아래 시트): 웹 components/event_list.tsx. 제목 · 종류 동그라미 줄은 위에 고정(FoldSheet 머리) · 목록만 스크롤한다.
// 내 위치(없으면 지도 가운데)에서 가까운 차례. 줄을 누르면 자세히 보기 창(목록은 그대로). 고른 종류는 지도 핀도 같이 따른다.
// 제목 아래 탭 둘(행사 · 명소 — 2026-12-23 사용자 결정 · 웹과 같다). 명소 탭도 같은 모양의 종류 줄(전체 + 핀 색 다섯 묶음 — 2026-12-23 사용자 결정 시안 A)과 즐길 곳을 가까운 차례로 — 수백 곳이라 보이는 곳 근처의 줄만 그린다(FoldSheet).
// 줄 모양 = 역 시트 「오늘 뭐 하지?」 카드(썸네일 · 이름 · 분류 · 거리 · 행사 줄) — 썸네일은 그림이 없거나 못 받으면 새싹 얼굴.
import { LANG, t } from '../i18n/t';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { CALENDAR, EventPicture } from '../components/EventKindMark';
import { FoldSheet } from '../components/FoldSheet';
import { distanceText, eventText, type EventRow } from '../data/events';
import { wordOf, type FunPlaceRow } from '../data/funPlaceRead';
import { FUN_PLACE_LOOK, funPlaceLookId, SIGHT_GROUPS, type SightGroup } from './funPlaceKinds';
import { EVENT_KINDS, EVENT_LOOK, eventKindColor, eventKindLabel, eventLookId, type EventIconPart, type EventKind } from './eventKinds';
import type { EventPlace } from './eventSheetPlace';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

const FACE = require('../../assets/sprout-84.png') as number;

export type ListTab = 'events' | 'sights';
export type SightListState = { kind: 'loading' } | { kind: 'failed' } | { kind: 'rows'; rows: FunPlaceRow[] };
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

// 줄 하나의 글자: 행사 · 명소가 같은 모양을 쓴다(명소는 행사 줄 line 이 없다)
interface RowView { name: string; image: string; tag: string; color: string; line: string }
const eventView = ({ event, metres }: EventRow): RowView => ({
  name: event.name, image: event.image, color: eventKindColor(event.category),
  tag: [eventKindLabel(event.category), distanceText(metres)].filter(Boolean).join(' · '),
  line: eventText({ venue: event.venue, date: event.date, free: event.free, fee: event.fee }),
});
const sightView = ({ place, metres }: FunPlaceRow): RowView => {
  const look = funPlaceLookId(place.kind);
  return { name: wordOf(place, 'name', LANG), image: place.thumbnail, color: FUN_PLACE_LOOK[look].color, tag: `${t(`funPlaceKind.${look}`)} · ${distanceText(metres)}`, line: '' };
};

type ListRow = EventRow | FunPlaceRow;
const rowKey = (row: ListRow): string => ('place' in row ? row.place.id : `${row.event.original.name}|${row.event.date}|${row.event.lat}`);
// 왼쪽 노선은 줄마다 이어 그린다(목록이 보이는 줄만 붙이니 전체를 감싸는 칸이 없다): 첫 줄은 사진 가운데쯤에서 시작 · 마지막 줄은 점 넷 앞에서 끝
interface RowProps { row: ListRow; index: number; first: boolean; last: boolean; onPick(row: ListRow, index: number): void }
const Row = memo(function Row({ row, index, first, last, onPick }: RowProps) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const { name, image, tag, color, line } = 'place' in row ? sightView(row) : eventView(row);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={() => onPick(row, index)} style={styles.row}>
      <View pointerEvents="none" style={[styles.rail, first && styles.railFirst, last && styles.railLast, { backgroundColor: theme.color.syung }]} />
      {last ? <View style={styles.dots} pointerEvents="none">{[0, 1, 2, 3].map((order) => <View key={order} style={[styles.dot, { backgroundColor: theme.color.secondary }]} />)}</View> : null}
      {first ? null : <View pointerEvents="none" style={[styles.divider, { borderColor: theme.color.rule }]} />}
      <Thumb uri={image} />
      <View style={styles.text}>
        <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.round }]}>{name}</Text>
        <View style={[styles.tag, { backgroundColor: color }]}><Text style={[styles.tagText, body]}>{tag}</Text></View>
        {line ? <Text style={[styles.line, body, { color: theme.color.secondary }]}>{line}</Text> : null}
      </View>
    </Pressable>
  );
});

const ALL_COLOR = '#141414';   // 「전체」를 골랐을 때(웹 --syung-ink)
// 종류 동그라미 하나: 안 고르면 종이색 바탕 + 종류 색 그림, 고르면 종류 색 바탕 + 흰 그림 + 노란 고리. color null = 「전체」
interface KindDotProps { name: string; label?: string; icon: EventIconPart[]; color: string | null; on: boolean; onPress(): void }
function KindDot({ name, label = name, icon, color, on, onPress }: KindDotProps) {
  const theme = useTheme();
  const paint = color ?? (on ? ALL_COLOR : theme.color.ink);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={styles.kind}>
      <View style={[styles.circle, on ? [styles.circleOn, { backgroundColor: paint, borderColor: theme.color.syung }] : { backgroundColor: theme.color.paper, borderColor: theme.color.rule }]}>
        <EventPicture icon={icon} color={on ? '#ffffff' : paint} size={22} />
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.kindName, { color: on ? theme.color.ink : theme.color.muted, fontFamily: theme.font.round }]}>{name}</Text>
    </Pressable>
  );
}
// 행사 분류 줄. 이름은 이 줄만 짧은 말(eventTab.*)
const KindRow = ({ kind, onKind }: { kind: EventKind; onKind(kind: EventKind): void }) => (
  <View style={styles.kinds} accessibilityLabel={t('events.kinds')}>
    {EVENT_KINDS.map(({ id, name }) => {
      const look = EVENT_LOOK[eventLookId(id)];
      return <KindDot key={id} name={t(`eventTab.${id}`)} label={name} icon={id === 'all' ? CALENDAR : look.icon} color={id === 'all' ? null : look.color} on={id === kind} onPress={() => onKind(id)} />;
    })}
  </View>
);
// 명소 묶음 줄(웹 GroupRow)
const GroupRow = ({ group, onGroup }: { group: SightGroup; onGroup(group: SightGroup): void }) => (
  <View style={styles.kinds} accessibilityLabel={t('funPlaces.groups')}>
    {SIGHT_GROUPS.map(({ id, look }) => (
      <KindDot key={id} name={t(`sightGroup.${id}`)} icon={FUN_PLACE_LOOK[look].icon} color={id === 'all' ? null : FUN_PLACE_LOOK[look].color} on={id === group} onPress={() => onGroup(id)} />
    ))}
  </View>
);

// 행사 · 명소 탭(웹 .segmented.event-switch)
const TABS: ListTab[] = ['events', 'sights'];
function TabRow({ tab, onTab }: { tab: ListTab; onTab(tab: ListTab): void }) {
  const theme = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={t('culture.name')} style={[styles.tabs, { backgroundColor: theme.color.control }]}>
      {TABS.map((id) => {
        const on = id === tab;
        return (
          <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => onTab(id)} style={[styles.tab, on ? { backgroundColor: theme.color.syung } : null]}>
            <Text style={[styles.tabText, { color: on ? theme.color.syungInk : theme.color.secondary, fontFamily: theme.font.body }]}>{t(`listTab.${id}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface Props { tab: ListTab; onTab(tab: ListTab): void; sights: SightListState; group: SightGroup; onGroup(group: SightGroup): void; onSight(row: FunPlaceRow): void; state: EventListState; kind: EventKind; onKind(kind: EventKind): void; place: EventPlace; onPlace(place: EventPlace): void; onPick(index: number): void }

export function EventListSheet({ tab, onTab, sights, group, onGroup, onSight, state, kind, onKind, place, onPlace, onPick }: Props) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const onSights = tab === 'sights';
  const note = (text: string) => <Text style={[styles.empty, body, { color: theme.color.muted }]}>{text}</Text>;
  const emptyText = () => {
    if (onSights) {
      if (sights.kind === 'loading') return t('funPlaces.listLoading');
      return sights.kind === 'failed' ? t('funPlaces.listFailed') : t('funPlaces.noneGroup');
    }
    if (state.kind === 'loading') return t('events.loading');
    if (state.kind === 'failed') return t('events.failed');
    return state.filtered ? t('events.noneKind') : t('events.none');
  };
  const head = (
    <>
      <View style={styles.band}>
        <View style={[styles.bar, styles.barLeft, { backgroundColor: theme.color.syung }]} />
        <View style={[styles.heading, { borderColor: theme.color.syung, backgroundColor: theme.color.paper, boxShadow: theme.shadow.edgeChip }]}>
          <Text accessibilityRole="header" style={[styles.headingText, { color: theme.color.ink, fontFamily: theme.font.round }]}>{t('culture.name')}</Text>
        </View>
        <View style={[styles.bar, styles.barRight, { backgroundColor: theme.color.syung }]} />
      </View>
      <TabRow tab={tab} onTab={onTab} />
      {onSights ? <GroupRow group={group} onGroup={onGroup} /> : <KindRow kind={kind} onKind={onKind} />}
    </>
  );
  const list = onSights ? sights : state;
  const rows: readonly ListRow[] = list.kind === 'rows' ? list.rows : [];
  // 누름 처리는 늘 같은 함수로 넘긴다 — 바뀌면 떠 있는 줄이 모두 다시 그려진다
  const live = useRef({ onSight, onPick });
  useEffect(() => { live.current = { onSight, onPick }; });
  const pick = useCallback((row: ListRow, index: number) => { if ('place' in row) live.current.onSight(row); else live.current.onPick(index); }, []);
  const lastIndex = rows.length - 1;
  const renderRow = useCallback(({ item, index }: { item: ListRow; index: number }) => <Row row={item} index={index} first={index === 0} last={index === lastIndex} onPick={pick} />, [lastIndex, pick]);
  return <FoldSheet head={head} place={place} onPlace={onPlace} listKey={onSights ? `${tab}-${group}` : kind} rows={rows} keyOf={rowKey} renderRow={renderRow} empty={note(emptyText())} />;
}

const styles = StyleSheet.create({
  // 제목 띠 .course-h(고정 머리) · 종류 줄 · 세로 노선 left 31(첫 줄 사진 가운데쯤에서 시작) bottom 30 · 아래 점 left 33 bottom 4
  tabs: { flexDirection: 'row', padding: 3, borderRadius: tokens.radius.pill, marginBottom: 10 },
  tab: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  tabText: { fontSize: tokens.text[14], fontWeight: tokens.weight.bold },
  kinds: { flexDirection: 'row' },
  kind: { flex: 1, minWidth: 0, height: 66, alignItems: 'center', justifyContent: 'space-between' },
  circle: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  circleOn: { width: 48, height: 48, borderRadius: 24, borderWidth: 4, margin: -2 },
  kindName: { fontSize: tokens.text[14], lineHeight: 17 },
  rail: { position: 'absolute', left: 31, top: 0, bottom: 0, width: 8 },
  railFirst: { top: 32, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  railLast: { bottom: 30, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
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
