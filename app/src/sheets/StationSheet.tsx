// 역 도착 시트: web/ui/station_sheet.tsx(문구 · 차례) + popups.mts(0.7초 규칙 · 15초 다시 그리기) + syung.css .station-sheet.
// 웹과 같이 도착 정보가 오면 그때 올라오고, 0.7초가 넘으면 뼈대 줄로 먼저 연다. 15초마다는 다시 받지 않고 받은 값으로 "N분 후"만 새로 센다.
// 「곧 오는 열차」는 한 방향 한 줄(왼쪽 방면 · 노선 · 행선지, 오른쪽 다음 열차를 크게 + 「다음 …」) — 웹 components/station_sheet.tsx 와 같은 모양(2026-12-01 사용자 결정 · 시안 C).
import { lineName, liveText, stationName, towardText } from '../i18n/names';
import { t } from '../i18n/t';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Sheet, SheetButton } from '../components/Sheet';
import { CROWD_COLORS, crowdNowAt, type CrowdNowView } from '../data/crowd';
import { arrivalCards, fetchArrivals, seoulTime, type ArrivalCard, type ArrivalRow, type ArrivalsAnswer } from '../data/arrivals';
import { fetchCourse, type CourseView } from '../data/events';
import { loadExits, type ExitItem } from '../data/exits';
import type { StationInfo } from '../map/bridge';
import { tokens } from '../theme/tokens';
import { useTheme, type Theme } from '../theme/useTheme';
import { CourseSection } from './CourseCard';
import { JourneyStep } from './PlaceSearchParts';
import type { LineColors } from './types';
import { sheetColors } from './webColors';

type Load = { kind: 'waiting' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; answer: ArrivalsAnswer };

interface Props { station: StationInfo; colors: LineColors; onClose(): void; onPick(end: 'from' | 'to'): void; onBack?: (() => void) | undefined }   // onBack: 검색에서 왔을 때만 모서리 ‹

export function StationSheet({ station, colors, onClose, onPick, onBack }: Props) {
  const theme = useTheme();
  const [load, setLoad] = useState<Load>({ kind: 'waiting' });
  const [exits, setExits] = useState<ExitItem[]>([]);
  const [course, setCourse] = useState<{ id: number; view: CourseView | null } | null>(null);   // 받은 역 id 와 함께(다른 역 답은 안 그린다)
  const [now, setNow] = useState(() => Date.now());
  const [crowd, setCrowd] = useState<{ id: number; view: CrowdNowView | null } | null>(null);   // 역 자리 혼잡도 한 줄(받은 역 id 와 함께 · 자료 없으면 view null)

  useEffect(() => {
    const controller = new AbortController();
    const skeleton = setTimeout(() => setLoad((state) => (state.kind === 'waiting' ? { kind: 'loading' } : state)), 700);
    fetchArrivals(station.name, controller.signal).then(
      (answer) => { setNow(Date.now()); setLoad({ kind: 'ready', answer }); },
      () => { if (!controller.signal.aborted) setLoad({ kind: 'failed' }); },
    ).finally(() => clearTimeout(skeleton));
    loadExits(station.id).then(setExits).catch(() => setExits([]));
    // 「오늘 뭐 하지?」: 역 근처 오늘 행사(웹 popups.mts 와 같이 도착 정보와 따로 받고 · 못 받음 · 0곳이면 칸을 숨긴다)
    let alive = true;
    fetchCourse(station.id).then((view) => { if (alive) setCourse({ id: station.id, view }); }).catch(() => undefined);
    // 서울 실시간 혼잡도(웹 popups.mts crowd — 역이 드는 가장 작은 영역의 지금 한 줄 · 없으면 안 그림 · 지도 「혼잡도」 스위치와 상관없이)
    crowdNowAt(station.lat, station.lon).then((view) => { if (alive) setCrowd({ id: station.id, view }); }).catch(() => undefined);
    return () => { alive = false; controller.abort(); clearTimeout(skeleton); };
  }, [station.id, station.name, station.lat, station.lon]);

  const ready = load.kind === 'ready';
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [ready]);

  const cards = useMemo(() => (load.kind === 'ready' ? arrivalCards(station, load.answer.arrivals, now) : []), [load, now, station]);

  if (load.kind === 'waiting') return null;
  return (
    // bleed: 코스 동그라미의 바깥 테가 줄 왼쪽으로 2px 나간다 — 여백을 스크롤 칸 안에 둬야 안 잘린다
    <Sheet onClose={onClose} bleed corner={onBack ? <JourneyStep canBack onPress={onBack} /> : undefined}>
      <Head theme={theme} station={station} colors={colors} sub={subtitle(load)} crowd={crowd?.id === station.id ? crowd.view : null} onPick={onPick} />
      {load.kind === 'failed' ? null : <SectionTitle theme={theme} title={t('station.coming')} />}
      {load.kind === 'loading' ? <Skeleton theme={theme} rows={Math.min(4, Math.max(2, station.lines.length * 2))} /> : null}
      {load.kind === 'ready' && cards.length ? <View style={styles.lines}>{cards.map((card, index) => <ArrivalLine key={`${card.line}|${card.direction}`} theme={theme} card={card} color={colors[card.line] ?? theme.literal.lineFallback} first={index === 0} />)}</View> : null}
      {load.kind === 'ready' && !cards.length ? <Text style={[styles.empty, bodyFont(theme), { color: theme.color.muted }]}>{t('station.noArrivals')}</Text> : null}
      {load.kind === 'ready' && exits.length ? (
        <>
          <SectionTitle theme={theme} title={t('station.exits')} />
          <View style={styles.exits}>
            {exits.map((exit) => (
              <View key={exit.ref} accessible accessibilityLabel={t('station.exit', { n: exit.ref }) + (exit.wheelchair ? ` · ${t('station.wheelchair')}` : '')}
                style={[styles.exit, { backgroundColor: theme.literal.exitBackground, boxShadow: theme.shadow.edgeChip }]}>
                <Text style={[styles.exitText, bodyFont(theme), { color: theme.literal.exitInk }]}>{exit.ref}</Text>
                {exit.wheelchair ? <Text style={styles.exitWheel}>♿</Text> : null}
              </View>
            ))}
          </View>
        </>
      ) : null}
      {load.kind === 'ready' && course?.id === station.id && course.view ? <CourseSection course={course.view} /> : null}
    </Sheet>
  );
}

function subtitle(load: Load): string {
  if (load.kind === 'failed') return t('station.arrivalsFailed');
  if (load.kind === 'ready') return t('station.arrivalsSource', { time: seoulTime(load.answer.fetchedAt) });
  return t('station.arrivalsLoading');
}

const bodyFont = (theme: Theme) => ({ fontFamily: theme.font.body });

function Head({ theme, station, colors, sub, crowd, onPick }: { theme: Theme; station: StationInfo; colors: LineColors; sub: string; crowd: CrowdNowView | null; onPick(end: 'from' | 'to'): void }) {
  return (
    <>
      <View style={styles.chips}>
        {station.lines.map((line, index) => {
          const lineColor = colors[line] ?? theme.literal.lineFallback;
          return (
            <View key={line} style={[styles.chip, index > 0 && styles.chipNext, { borderColor: theme.literal.chipEdge }]}>
              <View style={[styles.chipDot, { backgroundColor: lineColor }]} />
              <Text style={[styles.chipText, bodyFont(theme), { color: lineColor }]}>{lineName(line)}</Text>
            </View>
          );
        })}
      </View>
      <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.round }]} accessibilityRole="header">{stationName(station.name)}</Text>
      {crowd ? <CrowdLine theme={theme} view={crowd} /> : null}
      <Text style={[styles.sub, bodyFont(theme), { color: theme.name === 'dark' ? theme.color.secondary : sheetColors.nowLight }]}>{sub}</Text>
      <View style={styles.journey}>
        <SheetButton label={t('station.departHere')} onPress={() => onPick('from')} />
        <SheetButton label={t('station.arriveHere')} primary onPress={() => onPick('to')} />
      </View>
    </>
  );
}

// 혼잡도 한 줄: web/components/crowd_line.tsx CrowdNowLine + syung.css p.crowd-line(점 10px · 둘레 2px 28% · 14px · 이름 · 단계만 굵게)
function CrowdLine({ theme, view }: { theme: Theme; view: CrowdNowView }) {
  const dot = CROWD_COLORS[theme.name][view.level] ?? theme.color.muted;
  const bold = { color: theme.color.ink, fontWeight: tokens.weight.bold };
  return (
    <View style={styles.crowd}>
      <View style={[styles.crowdDot, { backgroundColor: dot, boxShadow: `0 0 0 2px ${dot}47` }]} />
      <Text style={[styles.crowdText, bodyFont(theme), { color: theme.color.muted }]}><Text style={bold}>{view.name}</Text> {t('crowd.now')} <Text style={bold}>{view.levelName}</Text>{view.next ? ` · ${view.next}` : ''}</Text>
    </View>
  );
}

function SectionTitle({ theme, title }: { theme: Theme; title: string }) {
  return <Text style={[styles.section, bodyFont(theme), { color: theme.name === 'dark' ? theme.color.ink : theme.color.secondary, borderBottomColor: theme.color.rule }]}>{title}</Text>;
}

// "3분 후"(arrival.inMin) → 큰 글 "3분" + 작은 글 "후"(숫자를 앞세운다). 그 밖의 글("곧 도착" · "신사 도착" · "3번째 전역 (강남)")은 그대로, 긴 글은 작게.
const IN_MIN = new RegExp(`^${t('arrival.inMin').replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace('{n}', '(\\d+)')}$`);
function splitTime(text: string): { big: string; small: string; long: boolean } {
  const found = IN_MIN.exec(text);
  return found?.[1] ? { big: t('arrival.big', { n: found[1] }), small: t('arrival.small'), long: false } : { big: text, small: '', long: text.length > 5 };
}

function ArrivalLine({ theme, card, color: lineColor, first: isFirst }: { theme: Theme; card: ArrivalCard; color: string; first: boolean }) {
  const [next, after] = card.rows;
  const time = splitTime(next?.text ?? '-');
  const tags = (row: ArrivalRow) => `${row.express ? ` · ${t('train.express')}` : ''}${row.last ? ` · ${t('train.last')}` : ''}`;
  return (
    <View style={[styles.line, !isFirst && { borderTopWidth: 1, borderTopColor: theme.color.rule }]}>
      <View style={styles.lineMid}>
        <Text numberOfLines={1} style={[styles.lineToward, bodyFont(theme), { color: theme.color.ink }]}>{card.toward ? towardText(card.toward) : liveText(card.direction)}</Text>
        <Text numberOfLines={1} style={[styles.lineSub, bodyFont(theme), { color: theme.color.muted }]}>
          <Text style={[styles.lineName, { color: lineColor }]}>{lineName(card.line)}</Text> {liveText(card.direction)}{next ? ` · ${t('train.bound', { dest: stationName(next.destination) })}${tags(next)}` : ''}
        </Text>
      </View>
      <View style={styles.lineRight}>
        <Text numberOfLines={1} style={[styles.lineTime, time.long && styles.lineTimeLong, { fontFamily: theme.font.round, color: next?.arriving ? lineColor : theme.color.ink }]}>
          {time.big}{time.small ? <Text style={[styles.lineTimeSmall, bodyFont(theme), { color: theme.color.muted }]}> {time.small}</Text> : null}
        </Text>
        {after ? <Text numberOfLines={1} style={[styles.lineAfter, bodyFont(theme), { color: theme.color.muted }]}>{t('arrival.next', { text: after.text })}</Text> : null}
      </View>
    </View>
  );
}

// 뼈대: 한 방향 한 줄과 같은 높이 · 배치(왼쪽 두 줄 · 오른쪽 큰 시간)
function Skeleton({ theme, rows }: { theme: Theme; rows: number }) {
  const bone = { backgroundColor: theme.color.control };
  return (
    <View style={styles.lines} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: rows }, (_unused, index) => (
        <View key={index} style={[styles.line, index > 0 && { borderTopWidth: 1, borderTopColor: theme.color.rule }]}>
          <View style={styles.lineMid}>
            <View style={[styles.boneToward, bone]} />
            <View style={[styles.boneSub, bone]} />
          </View>
          <View style={[styles.boneTime, bone]} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  chipNext: { marginLeft: tokens.space[1] },   // 웹 .chip+.chip — 줄이 바뀌어도 그대로 4px 밀린다
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: tokens.radius.pill, paddingVertical: 3, paddingRight: 10, paddingLeft: tokens.space[2] },
  chipDot: { width: 9, height: 9, borderRadius: 4.5 },
  chipText: { fontSize: tokens.text['12.5'], fontWeight: tokens.weight.bold },
  name: { fontSize: tokens.text[26], lineHeight: 33, marginTop: tokens.space[1], marginBottom: 2 },
  sub: { fontSize: tokens.text[14], lineHeight: 17 },
  crowd: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: tokens.space[2] - 2, marginBottom: 2 },   // 웹 margin-top 8px — 이름 아래 여백 2px 를 뺀다
  crowdDot: { width: 10, height: 10, borderRadius: 5 },
  crowdText: { flexShrink: 1, fontSize: tokens.text[14], lineHeight: 19 },
  journey: { flexDirection: 'row', gap: tokens.space[2], marginTop: 14 },   // 웹의 아래 여백 4px 은 다음 제목 위 14px 과 겹쳐 사라진다
  section: { marginTop: 14, paddingBottom: tokens.space[1], fontSize: tokens.text[12], lineHeight: 15, fontWeight: tokens.weight.bold, borderBottomWidth: 1 },
  lines: { marginTop: tokens.space[1] },
  line: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3], paddingVertical: tokens.space[3] },
  lineMid: { flex: 1, minWidth: 0, gap: 2 },
  lineToward: { fontSize: tokens.text[16], lineHeight: 20, fontWeight: tokens.weight.bold },
  lineSub: { fontSize: tokens.text[12], lineHeight: 15 },
  lineName: { fontWeight: tokens.weight.bold },
  lineRight: { alignItems: 'flex-end', gap: 1 },
  lineTime: { fontSize: tokens.text[22], lineHeight: 27 },
  lineTimeLong: { fontSize: tokens.text[15] },
  lineTimeSmall: { fontSize: tokens.text[12] },
  lineAfter: { fontSize: tokens.text[12], lineHeight: 15 },
  empty: { marginTop: tokens.space[2], fontSize: tokens.text[13] },
  exits: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: tokens.space[2] },
  exit: { minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: tokens.radius[8], flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  exitText: { fontSize: tokens.text[12], fontWeight: tokens.weight.extrabold },
  exitWheel: { fontSize: tokens.text[11] },
  boneToward: { height: 16, width: '42%', borderRadius: tokens.radius[6] },
  boneSub: { height: 12, width: '58%', borderRadius: tokens.radius[6] },
  boneTime: { height: 24, width: 56, borderRadius: tokens.radius[6] },
});
