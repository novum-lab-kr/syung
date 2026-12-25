// 타고 가는 동안 여정 전체 역(정류장) 세로 목록: 웹 components/ride_card.tsx RideList + syung.css .rg-list*.
// 줄 높이 고정(보통 40 · 이번 역 72) · 역 이름 20 / 34 · 노선 선 폭 4 · 역 점 14 — 선 · 점 · 글씨는 색연필(Crayon.tsx 알갱이 마스크 + 잔물결),
// 위 끝 빗금 · 아래 끝 색연필 한 자루 · 역 점 왼쪽의 열차 그림(탄 것 34 · 다른 열차 26 반투명 · 1초 미끄러짐)까지 웹 그대로.
// 이번 역이 바뀔 때 그 줄을 말풍선 위로 보이는 부분의 가운데로 스크롤한다(웹 scrollTop = 줄 번호 × 40 과 같은 자리).
import { stopLabel } from '../i18n/placeName';
import { t } from '../i18n/t';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { rideNameFit, ridePassedPx, rideOffText, RIDE_FOCUS_NAME_PX, RIDE_FOCUS_PX, RIDE_NAME_PX, RIDE_ROW_PX, type RideListRow, type RideListView, type RideMark } from '../../../web/lib/ride-along.mts';
import { tokens } from '../theme/tokens';
import { useReducedMotion, useTheme, type Theme } from '../theme/useTheme';
import { CrayonSvg, wobblyLine, wobblyRing } from './Crayon';
import { RideEdge, RideHatch, TrainArt } from './RideArt';
import { rideListFits } from './rideListFit';

const ROW_PX = RIDE_ROW_PX, NOW_PX = RIDE_FOCUS_PX;   // 줄 높이 · 이번 역 줄 높이(웹 .rg-list li · ridePassedPx 와 같은 값)
const LEFT = 40, RAIL_X = 50, NAME_X = LEFT + 34;   // 줄 시작(웹 .rg-list padding-left) · 노선 선 가운데 · 이름 자리
const NAME_RIGHT = 12;   // 이름 오른쪽 끝 여유(글자 폭은 어림이라 조금 남긴다)
const EDGE_BOTTOM_PX = 76;   // 아래 끝 그림 높이
const SLIDE_MINE = 56, STACK_PX = 13;      // 탄 열차 미끄러짐 거리 · 한 줄에 다른 열차가 쌓이는 간격
const IDLE_BACK_MS = 10000;                // 손으로 스크롤한 뒤 이만큼 손대지 않으면 이번 역으로 돌아온다

type Row = RideListRow;
const rowPx = (order: number, focus: number) => (order === focus ? NOW_PX : ROW_PX);
const colorOf = (row: Row | undefined) => (row && row.kind !== 'gap' ? row.color : null);

export function RideList({ list, bottomSpace, onPick }: { list: RideListView; bottomSpace: number; onPick(mark: RideMark): void }) {
  const theme = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const opened = useRef(false);
  const [box, setBox] = useState(0);
  const [boxWidth, setBoxWidth] = useState(0);   // 이름 글자를 줄 너비에 맞추는 데 쓴다(rideNameFit)
  const [scrollY, setScrollY] = useState(0);
  const focus = list.ahead ? list.at + 1 : list.at;
  const last = list.rows.length - 1;

  // 줄마다 목록 안 맨 위(여백 뺀) 자리
  const tops = useMemo(() => {
    const out: number[] = [];
    list.rows.reduce((sum, _row, order) => { out.push(sum); return sum + rowPx(order, focus); }, 0);
    return out;
  }, [list.rows, focus]);
  const total = tops.length ? (tops[last] ?? 0) + rowPx(last, focus) : 0;
  // 위 · 아래 여백: 첫 역 · 내릴 역도 보이는 부분의 가운데까지 스크롤해 올 수 있는 만큼(웹 --rg-pad)
  const seen = Math.max(0, box - bottomSpace);
  const pad = Math.max(0, seen / 2 - 36);
  const padBottom = Math.max(0, box - seen / 2 - 36);
  const hatch = Math.min(6, pad - 56);
  // 목록이 보이는 부분(말풍선 위)에 다 들어가면 손 스크롤을 막는다 — 여백 때문에 역 두 개도 내려가 빈칸만 보였다(2026-11-30 사용자 「역 두개라 스크롤 필요없는데 스크롤되고」).
  // 이번 역 가운데 맞추기(scrollTo)는 그대로 돈다 — 그래서 그 자리에서 모든 역이 보일 때만 막는다(rideListFit.ts)
  const fits = rideListFits({ pad, total, focusMid: (tops[focus] ?? 0) + rowPx(focus, focus) / 2, seen });
  // 같은 역 갈아타기로 승강장까지 걷는 중: 이번 줄 위 작은 글 없이, 바로 아래 갈아타기 점선 줄 옆에 「환승구간 걷는 중」 — 웹 components/ride_card.tsx 와 같다(2026-12-03 사용자 「라인 옆에」)
  const walking = !!list.walking;
  const walkGap = walking ? list.rows.findIndex((row, order) => order > focus && row.kind === 'gap') : -1;

  // 아래 끝 그림이 얹힐 줄(색)과 밀어 내릴 몫 — 스크롤 자리에서 바로 셈한다
  const edge = useMemo(() => {
    const line = box - EDGE_BOTTOM_PX;
    const hit = tops.findIndex((top, order) => pad + top + rowPx(order, focus) - scrollY > line);
    return { at: hit < 0 ? last : hit, push: Math.max(0, Math.round(pad + total - scrollY - line)) };
  }, [box, focus, last, pad, scrollY, tops, total]);

  // 이번 역 줄을 보이는 부분 가운데로. 줄 목록 · 카드 높이가 갱신마다 바뀌어 이 효과가 자주 도는데, 손으로 스크롤한 뒤 IDLE_BACK_MS 동안은 끌어오지 않고
  // 그만큼 손대지 않으면 그때 돌아온다(2026-11-30 사용자 「경로 스크롤하면 자꾸 현위치로 와 — 한참 액션 없으면 이동하게」 · 10초는 아테나 지시)
  const target = box ? Math.max(0, pad + (tops[focus] ?? 0) + rowPx(focus, focus) / 2 - seen / 2) : null;
  const targetNow = useRef<number | null>(null);
  const touchedAt = useRef(0);
  const backTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const goBack = () => {
    if (targetNow.current === null) return;
    scroll.current?.scrollTo({ y: targetNow.current, animated: opened.current });
    opened.current = true;
  };
  const touched = () => {
    touchedAt.current = Date.now();
    if (backTimer.current) clearTimeout(backTimer.current);
    backTimer.current = setTimeout(() => { backTimer.current = null; goBack(); }, IDLE_BACK_MS);
  };
  useEffect(() => () => { if (backTimer.current) clearTimeout(backTimer.current); }, []);
  useEffect(() => {
    targetNow.current = target;
    if (target === null) return;
    if (Date.now() - touchedAt.current < IDLE_BACK_MS) return;   // 손으로 보는 중 — 타이머가 돌아오게 한다
    goBack();
  }, [target]);

  const edgeRow = list.rows.slice(Math.max(0, edge.at)).find((row) => row.kind !== 'gap') ?? [...list.rows].reverse().find((row) => row.kind !== 'gap');
  const edgeColor = colorOf(edgeRow);
  const headColor = colorOf(list.rows[0]);
  // 노선 선을 흐리게 하는 끝(목록 안 y): 탄 열차 그림 자리까지 — 역 사이를 가는 만큼 따라 내려간다(2026-12-05 사용자 「내가 탄 지하철 이동만큼 옆 라인도 색 변경」).
  // 셈은 웹과 같은 ridePassedPx · 첫 역을 떠나기 전이면 0(아무것도 흐리지 않는다)
  const cut = useMemo(() => ridePassedPx(list), [list]);
  const past = cut > 0;

  return (
    <View style={styles.box} onLayout={(event) => { setBox(Math.round(event.nativeEvent.layout.height)); setBoxWidth(Math.round(event.nativeEvent.layout.width)); }}>
      {/* 목록은 칸(화면) 맨 아래까지 — 웹 .rg-list 처럼. 예전엔 36px 위에서 잘라 마지막에 보이는 역이 반쯤 잘린 줄로 보였다(2026-11-30 사용자 「하단 경로도 짤려 보여」) */}
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false}
        scrollEventThrottle={32} onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => setScrollY(Math.round(event.nativeEvent.contentOffset.y))}
        onScrollBeginDrag={touched} onScrollEndDrag={touched} scrollEnabled={!fits}>
        {/* 위 여백(웹 --rg-pad) 칸 — 위 끝 빗금 · 첫 줄 위로 이어 내려오는 선은 이 칸 안에 그린다.
            contentContainer 의 paddingTop 에 absolute 로 놓으면 RN(Yoga 3)은 padding 바깥 상자 기준이라 위로 밀려 안 보였다(2026-11-30 사용자 「노선 시작이 끊겨 있어」) */}
        <View pointerEvents="none" style={{ height: pad }}>
          {headColor ? (
            <>
              <View style={[styles.hatch, { top: hatch, opacity: past ? 0.72 : 1 }]}><RideHatch color={headColor} /></View>
              {pad - (hatch + 50) > 0 ? (
                <View style={[styles.head, { top: hatch + 50, height: pad - (hatch + 50), opacity: past ? 0.72 : 1 }]}>
                  <CrayonSvg width="100%" height={pad - (hatch + 50)}>
                    <Path2 d={wobblyLine(RAIL_X, 0, pad - (hatch + 50), 0.9, hatch + 50)} stroke={headColor} />
                  </CrayonSvg>
                </View>
              ) : null}
            </>
          ) : null}
        </View>
        {list.rows.map((row, order) => (
          <ListRow key={order} row={row} order={order} height={rowPx(order, focus)} top={pad + (tops[order] ?? 0)} now={order === focus} past={order < focus}
            ahead={list.ahead} tail={order === last} cut={cut - (tops[order] ?? 0)} after={list.rows[order - 1]?.kind === 'gap'} before={list.rows[order + 1]?.kind === 'gap'}
            walking={walking} walkLift={order === walkGap ? (rowPx(order - 1, focus) - rowPx(order + 1, focus)) / 4 : null} focus={focus} theme={theme} offText={rideOffText(list.rows, order)} room={boxWidth ? boxWidth - NAME_X - NAME_RIGHT : 0} onPick={onPick} />
        ))}
        {/* 아래 여백 칸 — 마지막 줄 선은 이 칸 끝까지(연필 심에 닿는다). 예전엔 이 칸에 contentContainer paddingBottom 을 또 붙여 맨 아래로 내리면
            선이 여백 하나만큼 일찍 끊기고 빈칸이 보였다(2026-11-30 사용자 「내리다보면 색연필 라인이 끊김」) */}
        {(() => {
          const lastColor = colorOf(list.rows[last]);
          return padBottom > 0 ? (
            <View pointerEvents="none" style={{ height: padBottom }}>
              {lastColor ? <CrayonSvg width="100%" height={padBottom}><Path2 d={wobblyLine(RAIL_X, 0, padBottom, 0.9, pad + total)} stroke={lastColor} /></CrayonSvg> : null}
            </View>
          ) : null;
        })()}
      </ScrollView>
      {/* 위 끝 28px 은 서서히 사라지게(웹 mask) */}
      <Svg pointerEvents="none" width="100%" height={28} style={styles.fade}>
        <Defs><LinearGradient id="listFade" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={theme.color.board} stopOpacity="1" /><Stop offset="1" stopColor={theme.color.board} stopOpacity="0" /></LinearGradient></Defs>
        <Rect width="100%" height={28} fill="url(#listFade)" />
      </Svg>
      {/* 아래 끝: 칸 맨 아래에 붙박이 · 마지막 줄이 내려오면 그 줄 밑에 붙어 밀려 내려간다 */}
      {edgeColor ? <View pointerEvents="none" style={[styles.edge, { transform: [{ translateY: edge.push }] }]}><RideEdge color={edgeColor} theme={theme} /></View> : null}
    </View>
  );
}

// 선(폭 4) 한 가닥
function Path2({ d, stroke, width = 4, opacity }: { d: string; stroke: string; width?: number; opacity?: number }) {
  return <Path d={d} stroke={stroke} strokeWidth={width} strokeOpacity={opacity} fill="none" />;
}

interface RowProps {
  row: Row; order: number; height: number; top: number; now: boolean; past: boolean; ahead: boolean; tail: boolean; after: boolean; before: boolean; focus: number; theme: Theme;
  cut: number;   // 이 줄 안에서 노선 선을 흐리게 하는 끝(줄 맨 위 기준 y — 0 이하면 안 흐림 · 줄 높이 이상이면 다 흐림). 역 점 · 글씨는 past 로 줄째
  walking: boolean;   // 같은 역 갈아타기로 승강장까지 걷는 중(웹 RideListView.walking) — 이번 줄 위 작은 글을 그리지 않는다
  // 「환승구간 걷는 중」 배지를 다는 갈아타기 점선 줄이면 배지를 올릴 몫(아니면 null). 눈에 보이는 점선은 위 역 점 → 아래 역 점이라
  // 위 줄(이번 역 72)이 아래 줄(40)보다 크면 점선 가운데가 이 줄 가운데보다 위다 — 그 가운데에 맞춘다(2026-12-03 사용자 「살짝 위로 · 라인 기준 가운데」)
  walkLift: number | null;
  offText: string | null;   // 내릴 역 표 글(rideOffText — 내릴 역이 아니면 null)
  room: number;   // 이름 · 표가 놓이는 줄 너비(px — 목록 너비를 아직 모르면 0)
  onPick(mark: RideMark): void;
}
const ListRow = memo(function ListRow({ row, order, height, top, now, past, ahead, tail, after, before, focus, theme, cut, walking, walkLift, offText, room, onPick }: RowProps) {
  const mid = height / 2;
  const ink = theme.color.ink, secondary = theme.color.secondary;
  const dotsFrom = (from: number, to: number, bottomUp: boolean) => {
    const out: number[] = [];
    for (let step = 0; step < 4; step += 1) {
      const cy = bottomUp ? height - 5 - step * 10 : 5 + step * 10;
      if (cy >= from && cy <= to) out.push(cy);
    }
    return out;
  };
  const dotsOf = (ys: number[]) => ys.map((cy) => <Rect key={`d${cy}`} x={RAIL_X - 2} y={cy - 2} width={4} height={4} rx={2} fill={secondary} />);
  const opacity = past ? 0.72 : 1;

  if (row.kind === 'gap') {
    return (
      <View pointerEvents="none" style={{ height, opacity, paddingLeft: NAME_X, justifyContent: 'center' }}>
        <CrayonSvg width="100%" height={height} style={styles.rowArt}>{dotsOf(dotsFrom(0, height, false))}</CrayonSvg>
        {walkLift !== null ? <View style={[styles.nameRow, { transform: [{ translateY: -walkLift }] }]}><Text style={[styles.off, { color: ink, backgroundColor: theme.color.control, fontFamily: theme.font.body }]}>{t('ride.walkingTransfer')}</Text></View> : null}
      </View>
    );
  }
  const color = row.color;
  const isLeg = row.kind === 'leg';
  const name = isLeg ? row.text : stopLabel(row.name);   // 역 줄 이름은 보일 때만 역 이름 표로(표에 없는 버스 정류장은 읽을 글로)
  const edgeKind = row.kind === 'stop' ? row.edge : null;
  const marks = row.kind === 'stop' ? row.marks ?? [] : [];
  const others = marks.filter((mark) => !mark.mine);
  let note = order === 0 ? t('ride.boardedHere') : t('ride.nowHere');
  if (ahead) note = t('ride.nextHere');
  // 선: 첫 줄(order 0) 은 맨 위부터 · 구간 첫 역은 점부터 · 구간 끝 역은 점까지 · 갈아타기 앞뒤는 점점점
  let from = edgeKind === 'first' && order > 0 ? mid : 0;
  let to = tail ? height : (edgeKind === 'last' ? mid : height);
  const railDots: number[] = [];
  if (after) { from = mid; railDots.push(...dotsFrom(0, mid, false)); }
  if (before) { to = mid; railDots.push(...dotsFrom(mid, height, true)); }
  // 노선 선은 cut 위(지나온 몫)만 흐리게 — 줄째 opacity 대신 선 두 토막
  const dimTo = Math.min(to, Math.max(from, cut));
  // 긴 이름은 줄 너비에 맞춰 줄인다(보통 20 → 16 · 이번 역 34 → 20 · 그래도 넘치면 「…」) — SVG 글씨는 넘치면 말없이 잘렸다(2026-12-21 사용자 「텍스트 짤려」 · 웹 syung.css .rg-list li.stop b 와 같은 셈)
  const [base, least] = now ? RIDE_FOCUS_NAME_PX : RIDE_NAME_PX;
  const fit = room > 0 ? rideNameFit(name, room, base, least, offText) : { size: base, text: name };
  const text = fit.text, fontSize = fit.size, lineHeight = now ? 41 : 24;
  // 같은 역 갈아타기로 걷는 중이면 위 작은 글(「지금 여기예요」)을 그리지 않는다 — 작은 글이 없으면 웹처럼 이름이 줄 가운데로 온다
  const noted = now && !walking;
  const nameCenter = noted ? mid + 10.5 : mid;
  const dotFill = now ? theme.color.syung : (theme.name === 'dark' ? '#fff' : theme.color.paper);

  return (
    <View pointerEvents="box-none" accessibilityState={{ selected: now }} style={{ height }}>
      {isLeg ? null : (
        <CrayonSvg width="100%" height={height} style={styles.rowArt}>
          {dimTo > from ? <Path2 d={wobblyLine(RAIL_X, from, dimTo, 0.9, top)} stroke={color} opacity={0.72} /> : null}
          {to > dimTo ? <Path2 d={wobblyLine(RAIL_X, dimTo, to, 0.9, top)} stroke={color} /> : null}
        </CrayonSvg>
      )}
      <View pointerEvents="box-none" style={[styles.rowBody, { opacity }]}>
        <CrayonSvg width="100%" height={height} style={styles.rowArt}>
          {isLeg ? dotsOf(Array.from({ length: Math.ceil(height / 4) }, (_none, step) => 2 + step * 4).map((cy) => cy)) : dotsOf(railDots)}
          <RingDot cx={RAIL_X} cy={mid} stroke={now ? ink : color} fill={dotFill} />
        </CrayonSvg>
        {/* 글씨는 웹 #rg-text-crayon(이번 역 큰 글씨 -big)처럼 선과 다른 알갱이 — 그래서 Svg 를 따로 둔다 */}
        <CrayonSvg width="100%" height={height} style={styles.rowArt} grain={now ? 'textBig' : 'text'}>
          <SvgText x={NAME_X} y={nameCenter + fontSize * 0.36} fontFamily={theme.font.round} fontSize={fontSize} fill={ink}>{text}</SvgText>
        </CrayonSvg>
        {noted ? <Text style={[styles.note, { color: secondary, fontFamily: theme.font.body }]}>{note}</Text> : null}
        <View style={styles.nameRow}>
          <Text numberOfLines={1} style={[styles.nameHidden, { fontSize, lineHeight, fontFamily: theme.font.round }]}>{text}</Text>
          {/* 내릴 역 표: 도착 역 「여기서 내려요」 · 갈아타는 역 「여기서 갈아타요」 — 문구 · 판정은 웹과 같은 rideOffText(2026-12-04 사용자) */}
          {offText ? <Text style={[styles.off, { color: ink, backgroundColor: theme.color.control, fontFamily: theme.font.body }]}>{offText}</Text> : null}
        </View>
        {marks.map((mark, index) => (
          <TrainMark key={mark.id ?? `mine${index}`} mark={mark} color={color} height={height} theme={theme} onPick={onPick}
            shift={mark.mine ? 0 : (others.indexOf(mark) - (others.length - 1) / 2) * STACK_PX} stacked={others.length > 1}
            step={(height + rowPx(order + Math.sign(mark.slide ?? 0), focus)) / 2} />
        ))}
      </View>
    </View>
  );
});

function RingDot({ cx, cy, stroke, fill }: { cx: number; cy: number; stroke: string; fill: string }) {
  return <Path d={wobblyRing(cx, cy, 5.5, 0.35)} stroke={stroke} strokeWidth={3} fill={fill} />;
}

// 역 점 왼쪽의 열차(버스) 그림: 탄 것 34 · 다른 열차 26 반투명. 탄 것은 역 사이 간 몫(slide)만큼 · 다른 열차도 옆 줄 역 점까지의 몫만큼 1초에 걸쳐 선을 따라 옮긴다
function TrainMark({ mark, color, height, theme, onPick, shift, stacked, step }: { mark: RideMark; color: string; height: number; theme: Theme; onPick(mark: RideMark): void; shift: number; stacked: boolean; step: number }) {
  const still = useReducedMotion();
  const width = mark.mine ? 34 : 26;
  const artHeight = mark.bus ? (width * 24) / 40 : (width * 20) / 48;
  const target = mark.mine ? (mark.slide ?? 0) * SLIDE_MINE : shift + (mark.slide ?? 0) * step;
  const [slide] = useState(() => new Animated.Value(target));
  useEffect(() => {
    Animated.timing(slide, { toValue: target, duration: still ? 0 : 1000, easing: Easing.linear, useNativeDriver: true }).start();
  }, [slide, still, target]);
  const place = { position: 'absolute', left: LEFT - (mark.mine ? 37 : 29), top: height / 2 - artHeight / 2, opacity: mark.mine ? 1 : 0.5, transform: [{ translateY: slide }] } as const;
  const art = <TrainArt color={color} bus={mark.bus} width={width} theme={theme} />;
  if (mark.mine || !mark.id) return <Animated.View pointerEvents="none" style={place}>{art}</Animated.View>;
  return (
    <Animated.View style={place}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('ride.pickTrain', { train: mark.name ?? t('ride.thisTrain') })} hitSlop={{ top: stacked ? 1 : 12, bottom: stacked ? 1 : 12, left: 4, right: 4 }} onPress={() => onPick(mark)}>{art}</Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, minHeight: 0 },
  hatch: { position: 'absolute', left: 28, width: 44, height: 56, zIndex: 1 },
  head: { position: 'absolute', left: 0, right: 0 },
  fade: { position: 'absolute', left: 0, right: 0, top: 0 },
  edge: { position: 'absolute', left: 28, bottom: 0, width: 120, height: EDGE_BOTTOM_PX },
  rowArt: { position: 'absolute', left: 0, top: 0 },
  rowBody: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, paddingLeft: NAME_X, justifyContent: 'center' },
  note: { fontSize: tokens.text[14], fontWeight: tokens.weight.bold, lineHeight: 21 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameHidden: { opacity: 0, flexShrink: 1 },
  off: { fontSize: 12, fontWeight: tokens.weight.bold, paddingHorizontal: 8, paddingVertical: 2, borderRadius: tokens.radius.pill, overflow: 'hidden' },
});
