// 열차 시트: web/ui/train_sheet.tsx(구조 · 문구) + popups.mts 스타일 + syung.css(.sheet .kv · .ride-*). 글은 지도가 trainUpdate 로 1초마다 보낸 값을 그대로 쓴다(앱이 예측 문구를 만들지 않는다).
// 웹처럼 열면 그 열차를 따라가고(watchTrain · followTrain), 닫으면 놓는다(unwatchTrain). 첫 trainUpdate 는 watchTrain 바로 뒤에 오므로 그때 시트를 올린다.
// 열차가 없어지면(trainGone) 부모가 이 시트를 내린다.
import { lineName, liveText, stationName } from '../i18n/names';
import { LANG, t } from '../i18n/t';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { FollowButton, Sheet } from '../components/Sheet';
import type { TrainInfo } from '../map/bridge';
import { tokens } from '../theme/tokens';
import { useTheme, type Theme } from '../theme/useTheme';
import type { LineColors, Seat, SendCommand, TrainRaw, TrainUpdate } from './types';
import { sheetColors } from './webColors';

interface Props { train: TrainInfo; update: TrainUpdate | null; colors: LineColors; letGo: boolean; send: SendCommand; onClose(): void }

// first_person.mts seatLabel
const seatLabel = (seat: Seat) => t('seat.label', { car: seat.car, row: seat.row, side: seat.side < 0 ? t('seat.left') : t('seat.right') });
const sameSeat = (left: Seat, right: Seat) => left.car === right.car && left.row === right.row && left.side === right.side;
const SIDES = [-1, 1] as const;
const numbers = (count: number) => Array.from({ length: count }, (_unused, index) => index + 1);

export function TrainSheet({ train, update, colors, letGo, send, onClose }: Props) {
  const theme = useTheme();
  const [picked, setPicked] = useState<Seat | null>(null);

  useEffect(() => {
    send({ type: 'watchTrain', id: train.id });
    send({ type: 'followTrain', id: train.id });
    return () => send({ type: 'unwatchTrain' });
  }, [send, train.id]);

  if (!update) return null;
  const color = colors[train.line] ?? theme.literal.lineFallback;
  const ride = update.ride;
  const seat = picked ?? ride?.seat ?? null;
  const dark = theme.name === 'dark';
  const body = { fontFamily: theme.font.body };
  return (
    <Sheet onClose={onClose}>
      <View style={styles.head}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={[styles.line, body, { color }]}>{lineName(train.line)}</Text>
        <Text style={[styles.number, body]}>{train.trainNo}</Text>
        {train.express ? <Text style={[styles.badge, body, { backgroundColor: color }]}>{t('train.express')}</Text> : null}
        {train.last ? <Text style={[styles.badge, body, { backgroundColor: sheetColors.badgeLast }]}>{t('train.last')}</Text> : null}
      </View>
      <Text style={[styles.dest, { color: theme.color.ink, fontFamily: theme.font.round }]} accessibilityRole="header">{update.dest}</Text>
      <Text style={[styles.now, body, { color: dark ? theme.color.secondary : sheetColors.nowLight }]}>{update.now}</Text>
      {ride && seat ? (
        <>
          <Section theme={theme} title={t('seat.title')} note={t('seat.note')} />
          <View style={styles.pick}>
            {numbers(ride.cars).map((car) => (
              <View key={car} style={styles.car}>
                <Text style={[styles.carName, body, { color: theme.color.muted }]}>{car === 1 ? t('seat.front') : car}</Text>
                <View style={[styles.seats, car === 1 ? styles.seatsLead : null, { backgroundColor: theme.color.rule }]}>
                  {numbers(ride.rows).flatMap((row) => SIDES.map((side) => {
                    const here = { car, row, side };
                    const on = sameSeat(here, seat);
                    return (
                      <Pressable key={`${row}${side}`} onPress={() => setPicked(here)} accessibilityRole="button" accessibilityLabel={seatLabel(here)} accessibilityState={{ selected: on }}
                        style={[styles.seat, on
                          ? { backgroundColor: color, boxShadow: `inset 0 0 0 2px ${theme.color.ink}` }
                          : { backgroundColor: theme.color.paper, boxShadow: `inset 0 0 0 1.5px ${theme.color.muted}` }]} />
                    );
                  }))}
                </View>
              </View>
            ))}
          </View>
          <Pressable onPress={() => send({ type: 'startRide', id: train.id, seat })} accessibilityRole="button"
            style={[styles.go, { backgroundColor: theme.color.syung, boxShadow: theme.shadow.edge }]}>
            <Text style={[styles.goText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{t('seat.board', { seat: seatLabel(seat) })}</Text>
          </Pressable>
        </>
      ) : null}
      <Section theme={theme} title={t('train.raw')} />
      <Raw theme={theme} raw={update.raw} />
      {letGo ? <FollowButton label={t('train.follow')} onPress={() => send({ type: 'followTrain', id: train.id })} /> : null}
    </Sheet>
  );
}

function Section({ theme, title, note }: { theme: Theme; title: string; note?: string }) {
  return (
    <Text style={[styles.section, { fontFamily: theme.font.body, color: theme.name === 'dark' ? theme.color.ink : theme.color.secondary, borderBottomColor: theme.color.rule }]}>
      {title}{note ? <Text style={[styles.sectionNote, { color: theme.color.muted }]}>{note}</Text> : null}
    </Text>
  );
}

// 이름 칸은 웹처럼 그 열에서 가장 긴 이름 폭(옆의 키 0 글이 폭만 잡는다) — 언어 · 글자 크기가 달라도 낱말이 끊기지 않는다
function Raw({ theme, raw }: { theme: Theme; raw: TrainRaw }) {
  const { width, fontScale } = useWindowDimensions();
  const label = [styles.key, { color: theme.color.muted, fontFamily: theme.font.body }];
  const value = [styles.value, { color: theme.color.ink, fontFamily: theme.font.body }];
  const items: readonly { name: string; text: ReactNode }[] = [
    { name: t('train.rawStation'), text: stationName(raw.station) },
    { name: t('train.rawStatus'), text: liveText(raw.status) },
    { name: t('train.rawDirection'), text: liveText(raw.direction) },
    { name: t('train.rawDestination'), text: stationName(raw.destination) },
    { name: t('train.rawRecorded'), text: <>{`${raw.recorded} `}<Text style={[styles.valueNote, { color: theme.color.muted }]}>{`(${t('unit.secAgo', { n: raw.ageSec })})`}</Text></> },
    { name: t('train.rawFetched'), text: raw.fetched },
  ];
  const perRow = LANG === 'en' && width / fontScale < EN_PAIR_WIDTH ? 1 : 2;
  const columns = numbers(perRow).map((column) => items.filter((_item, index) => index % perRow === column - 1));
  const longest = columns.map((column) => column.map((item) => item.name).join('\n'));
  return (
    <View style={styles.table}>
      {numbers(items.length / perRow).map((row) => (
        <View key={row} style={styles.tableRow}>
          {items.slice((row - 1) * perRow, row * perRow).map((item, column) => (
            <Fragment key={item.name}>
              <View style={styles.keyCell}>
                <Text style={label}>{item.name}</Text>
                <Text style={[label, styles.keySizer]} accessibilityElementsHidden importantForAccessibility="no">{longest[column]}</Text>
              </View>
              <Text style={value}>{item.text}</Text>
            </Fragment>
          ))}
        </View>
      ))}
    </View>
  );
}

// .sheet .kv 의 auto 칸 최소 폭 — 한국어에서 가장 긴 이름("기록 시각" 13px = 48.4)
const KEY_WIDTH = 49;
// 영어는 이름이 길어 이보다 좁은 화면(iPhone SE · mini 375)에서 두 항목을 나란히 두면 값 칸에서 긴 역 이름(Cheongnyangni)이 끊긴다 — 한 줄에 하나씩
const EN_PAIR_WIDTH = 390;

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 4.5 },
  line: { fontSize: tokens.text['12.5'], lineHeight: 15, fontWeight: tokens.weight.bold },
  number: { color: sheetColors.trainNo, fontSize: tokens.text['12.5'], fontWeight: tokens.weight.semibold, fontVariant: ['tabular-nums'] },
  badge: { fontSize: tokens.text['10.5'], fontWeight: tokens.weight.extrabold, color: sheetColors.onColor, borderRadius: tokens.radius.pill, overflow: 'hidden', paddingVertical: 1, paddingHorizontal: 7 },
  dest: { fontSize: tokens.text[26], lineHeight: 33, marginTop: tokens.space[1], marginBottom: 2 },
  now: { fontSize: tokens.text[14], lineHeight: 17 },
  section: { marginTop: 14, paddingBottom: tokens.space[1], fontSize: tokens.text[12], lineHeight: 15, fontWeight: tokens.weight.bold, borderBottomWidth: 1 },
  sectionNote: { fontWeight: tokens.weight.medium },
  pick: { flexDirection: 'row', flexWrap: 'wrap', rowGap: tokens.space[2], columnGap: 6, marginTop: 10, marginBottom: 2 },
  car: { alignItems: 'center', gap: 3 },
  carName: { fontSize: tokens.text['10.5'], fontWeight: tokens.weight.bold },
  seats: {
    width: 54, flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space[1], paddingTop: 6, paddingHorizontal: 5, paddingBottom: 5,
    borderTopLeftRadius: tokens.radius[9], borderTopRightRadius: tokens.radius[9], borderBottomLeftRadius: tokens.radius[5], borderBottomRightRadius: tokens.radius[5],
  },
  seatsLead: { paddingTop: tokens.space[3], borderTopLeftRadius: tokens.radius[18], borderTopRightRadius: tokens.radius[18] },
  seat: { width: 20, height: 20, borderRadius: tokens.radius[5] },
  go: { marginTop: 10, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  goText: { fontSize: tokens.text[16] },
  table: { gap: 6, marginTop: tokens.space[2] },
  tableRow: { flexDirection: 'row', alignItems: 'baseline', columnGap: tokens.space[3] },
  keyCell: { minWidth: KEY_WIDTH },
  keySizer: { height: 0, opacity: 0 },
  key: { fontSize: tokens.text[13], lineHeight: 16, fontWeight: tokens.weight.semibold },
  value: { flex: 1, fontSize: tokens.text[13], lineHeight: 16, fontWeight: tokens.weight.semibold },
  valueNote: { fontWeight: tokens.weight.medium },
});
