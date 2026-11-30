// 타고 가는 동안 여정 전체 역(정류장) 세로 목록: 웹 components/ride_card.tsx RideList + syung.css .rg-list*.
// 줄 높이 고정(보통 40 · 이번 역 72) · 역 이름 20 / 34 · 노선 선 폭 4 · 역 점 14 — 선 · 점 · 글씨는 색연필(Crayon.tsx 알갱이 마스크 + 잔물결),
// 위 끝 빗금 · 아래 끝 색연필 한 자루 · 역 점 왼쪽의 열차 그림(탄 것 34 · 다른 열차 26 반투명 · 1초 미끄러짐)까지 웹 그대로.
// 이번 역이 바뀔 때 그 줄을 말풍선 위로 보이는 부분의 가운데로 스크롤한다(웹 scrollTop = 줄 번호 × 40 과 같은 자리).
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import type { RideListRow, RideListView, RideMark } from '../../../web/lib/ride-along.mts';
import { tokens } from '../theme/tokens';
import { useReducedMotion, useTheme, type Theme } from '../theme/useTheme';
import { CrayonSvg, wobblyLine, wobblyRing } from './Crayon';
import { RideEdge, RideHatch, TrainArt } from './RideArt';

const ROW_PX = 40, NOW_PX = 72;            // 줄 높이 · 이번 역 줄 높이(웹 .rg-list li)
const LEFT = 40, RAIL_X = 50, NAME_X = LEFT + 34;   // 줄 시작(웹 .rg-list padding-left) · 노선 선 가운데 · 이름 자리
const EDGE_BOTTOM_PX = 76, CLIP_PX = 36;   // 아래 끝 그림 높이 · 칸 맨 아래에서 잘라 내는 높이
const SLIDE_MINE = 56, STACK_PX = 13;      // 탄 열차 미끄러짐 거리 · 한 줄에 다른 열차가 쌓이는 간격

type Row = RideListRow;
const rowPx = (order: number, focus: number) => (order === focus ? NOW_PX : ROW_PX);
const colorOf = (row: Row | undefined) => (row && row.kind !== 'gap' ? row.color : null);

export function RideList({ list, bottomSpace, onPick }: { list: RideListView; bottomSpace: number; onPick(mark: RideMark): void }) {
  const theme = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const opened = useRef(false);
  const [box, setBox] = useState(0);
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

  // 아래 끝 그림이 얹힐 줄(색)과 밀어 내릴 몫 — 스크롤 자리에서 바로 셈한다
  const edge = useMemo(() => {
    const line = box - EDGE_BOTTOM_PX;
    const hit = tops.findIndex((top, order) => pad + top + rowPx(order, focus) - scrollY > line);
    return { at: hit < 0 ? last : hit, push: Math.max(0, Math.round(pad + total - scrollY - line)) };
  }, [box, focus, last, pad, scrollY, tops, total]);

  useEffect(() => {
    if (!box) return;
    const target = Math.max(0, pad + (tops[focus] ?? 0) + rowPx(focus, focus) / 2 - seen / 2);
    scroll.current?.scrollTo({ y: target, animated: opened.current });
    opened.current = true;
  }, [box, focus, pad, seen, tops]);

  const edgeRow = list.rows.slice(Math.max(0, edge.at)).find((row) => row.kind !== 'gap') ?? [...list.rows].reverse().find((row) => row.kind !== 'gap');
  const edgeColor = colorOf(edgeRow);
  const headColor = colorOf(list.rows[0]);
  const past = focus > 0;

  return (
    <View style={styles.box} onLayout={(event) => setBox(Math.round(event.nativeEvent.layout.height))}>
      <ScrollView ref={scroll} style={{ marginBottom: CLIP_PX }} showsVerticalScrollIndicator={false}
        scrollEventThrottle={32} onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => setScrollY(Math.round(event.nativeEvent.contentOffset.y))}
        contentContainerStyle={{ paddingTop: pad, paddingBottom: padBottom }}>
        {/* 위 끝: 빗금 + 첫 줄 위로 이어 내려오는 선 */}
        {headColor ? (
          <>
            <View pointerEvents="none" style={[styles.hatch, { top: hatch - pad + 0, opacity: past ? 0.72 : 1 }]}><RideHatch color={headColor} /></View>
            {pad - (hatch + 50) > 0 ? (
              <View pointerEvents="none" style={[styles.head, { top: hatch + 50 - pad, height: pad - (hatch + 50), opacity: past ? 0.72 : 1 }]}>
                <CrayonSvg width="100%" height={pad - (hatch + 50)}>
                  <Path2 d={wobblyLine(RAIL_X, 0, pad - (hatch + 50), 0.9, hatch + 50)} stroke={headColor} />
                </CrayonSvg>
              </View>
            ) : null}
          </>
        ) : null}
        {list.rows.map((row, order) => (
          <ListRow key={order} row={row} order={order} height={rowPx(order, focus)} top={pad + (tops[order] ?? 0)} now={order === focus} past={order < focus}
            ahead={list.ahead} tail={order === last} after={list.rows[order - 1]?.kind === 'gap'} before={list.rows[order + 1]?.kind === 'gap'}
            focus={focus} theme={theme} onPick={onPick} />
        ))}
        {/* 마지막 줄 선은 목록 아래 여백을 지나 칸 끝까지(연필 심에 닿는다) */}
        {(() => {
          const lastColor = colorOf(list.rows[last]);
          return lastColor && padBottom > 0 ? (
            <View pointerEvents="none" style={{ height: padBottom }}>
              <CrayonSvg width="100%" height={padBottom}><Path2 d={wobblyLine(RAIL_X, 0, padBottom, 0.9, pad + total)} stroke={lastColor} /></CrayonSvg>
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
function Path2({ d, stroke, width = 4 }: { d: string; stroke: string; width?: number }) {
  return <Path d={d} stroke={stroke} strokeWidth={width} fill="none" />;
}

interface RowProps {
  row: Row; order: number; height: number; top: number; now: boolean; past: boolean; ahead: boolean; tail: boolean; after: boolean; before: boolean; focus: number; theme: Theme;
  onPick(mark: RideMark): void;
}
const ListRow = memo(function ListRow({ row, order, height, top, now, past, ahead, tail, after, before, focus, theme, onPick }: RowProps) {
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
    return <View pointerEvents="none" style={{ height, opacity }}><CrayonSvg width="100%" height={height}>{dotsOf(dotsFrom(0, height, false))}</CrayonSvg></View>;
  }
  const color = row.color;
  const isLeg = row.kind === 'leg';
  const text = isLeg ? row.text : row.name;
  const edgeKind = row.kind === 'stop' ? row.edge : null;
  const marks = row.kind === 'stop' ? row.marks ?? [] : [];
  const others = marks.filter((mark) => !mark.mine);
  let note = order === 0 ? '여기서 탔어요' : '지금 여기예요';
  if (ahead) note = '다음은 여기예요';
  // 선: 첫 줄(order 0) 은 맨 위부터 · 구간 첫 역은 점부터 · 구간 끝 역은 점까지 · 갈아타기 앞뒤는 점점점
  let from = edgeKind === 'first' && order > 0 ? mid : 0;
  let to = tail ? height : (edgeKind === 'last' ? mid : height);
  const railDots: number[] = [];
  if (after) { from = mid; railDots.push(...dotsFrom(0, mid, false)); }
  if (before) { to = mid; railDots.push(...dotsFrom(mid, height, true)); }
  const fontSize = now ? 34 : 20, lineHeight = now ? 41 : 24;
  const nameCenter = now ? mid + 10.5 : mid;
  const dotFill = now ? theme.color.syung : (theme.name === 'dark' ? '#fff' : theme.color.paper);

  return (
    <View pointerEvents="box-none" accessibilityState={{ selected: now }} style={{ height, paddingLeft: NAME_X, justifyContent: 'center', opacity }}>
      <CrayonSvg width="100%" height={height} style={styles.rowArt}>
        {isLeg ? dotsOf(Array.from({ length: Math.ceil(height / 4) }, (_none, step) => 2 + step * 4).map((cy) => cy)) : (
          <>
            {to > from ? <Path2 d={wobblyLine(RAIL_X, from, to, 0.9, top)} stroke={color} /> : null}
            {dotsOf(railDots)}
          </>
        )}
        <RingDot cx={RAIL_X} cy={mid} stroke={now ? ink : color} fill={dotFill} />
        <SvgText x={NAME_X} y={nameCenter + fontSize * 0.36} fontFamily={theme.font.round} fontSize={fontSize} fill={ink}>{text}</SvgText>
      </CrayonSvg>
      {now ? <Text style={[styles.note, { color: secondary, fontFamily: theme.font.body }]}>{note}</Text> : null}
      <View style={styles.nameRow}>
        <Text numberOfLines={1} style={[styles.nameHidden, { fontSize, lineHeight, fontFamily: theme.font.round }]}>{text}</Text>
        {row.kind === 'stop' && row.off ? <Text style={[styles.off, { color: ink, backgroundColor: theme.color.control, fontFamily: theme.font.body }]}>여기서 내려요</Text> : null}
      </View>
      {marks.map((mark, index) => (
        <TrainMark key={mark.id ?? `mine${index}`} mark={mark} color={color} height={height} theme={theme} onPick={onPick}
          shift={mark.mine ? 0 : (others.indexOf(mark) - (others.length - 1) / 2) * STACK_PX} stacked={others.length > 1}
          step={(height + rowPx(order + Math.sign(mark.slide ?? 0), focus)) / 2} />
      ))}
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
      <Pressable accessibilityRole="button" accessibilityLabel={`${mark.name ?? '이 열차'} — 탄 열차로 바꾸기`} hitSlop={{ top: stacked ? 1 : 12, bottom: stacked ? 1 : 12, left: 4, right: 4 }} onPress={() => onPick(mark)}>{art}</Pressable>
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
  note: { fontSize: tokens.text[14], fontWeight: tokens.weight.bold, lineHeight: 21 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameHidden: { opacity: 0, flexShrink: 1 },
  off: { fontSize: 12, fontWeight: tokens.weight.bold, paddingHorizontal: 8, paddingVertical: 2, borderRadius: tokens.radius.pill, overflow: 'hidden' },
});
