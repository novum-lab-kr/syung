// 행사 시트 껍데기: 머리(제목 + 종류 줄)는 늘 고정 · 목록만 스크롤 · 높이 셋(머리만 ↔ 낮음 44% ↔ 높음 최대 80%). 닫기가 없다(끄기는 상단 「행사」 칸).
// 다른 시트(Sheet.tsx)와 손잡이 규칙이 달라 따로 둔다 — 놓을 · 누를 때 높이 셈은 웹과 같이 쓰는 sheet_grab.mts 의 foldRest · foldTap.
// 목록을 밀어도 높이가 따라온다(useBodyDrag — 2026-12-17): 닫지 않으니 머리만 남는 높이까지만 줄어든다.
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Platform, StyleSheet, View, type GestureResponderEvent, type PanResponderGestureState } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EVENT_LOW, foldRest, foldTap, growSteps, MOVE_PX, SHEET_HIGH, speedAlong } from '../../../web/ui/sheet_grab.mts';
import { t } from '../i18n/t';
import { heightOf, placeOf, type EventPlace } from '../sheets/eventSheetPlace';
import { tokens } from '../theme/tokens';
import { useReducedMotion, useTheme } from '../theme/useTheme';
import { SheetHeightContext } from './Sheet';
import { useBodyDrag, type BodyDrop } from './useBodyDrag';

const [x1, y1, x2, y2] = tokens.ease.sheet;
const SLIDE = Easing.bezier(x1, y1, x2, y2);
const SLIDE_MS = 320;
const STEP_MS = tokens.duration[260];
const GRAB_SPACE = 28;   // 손잡이 자리(Sheet.tsx 와 같다: 위 여백 10 + 손잡이 칸 26 − 10 + 2)
const NEAR_END = 800;    // 목록 끝이 이만큼(px) 남으면 onNearEnd
const BODY_FADE = 24;    // 머리 높이에서 이만큼 올라오면 목록이 다 보인다 — 머리만 남았을 때 아래 안전 여백에 목록이 비치지 않게

interface Props { head: ReactNode; children: ReactNode; place: EventPlace; onPlace(place: EventPlace): void; listKey: string; onNearEnd?: (() => void) | undefined }   // listKey 가 바뀌면 목록을 맨 위부터 · onNearEnd: 목록 끝에 다가갔다(더 그릴 것이 있을 때만 준다)

export function FoldSheet({ head, children, place, onPlace, listKey, onNearEnd }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const reportHeight = useContext(SheetHeightContext);
  const [area, setArea] = useState(0);
  const [headHeight, setHeadHeight] = useState(0);
  const [content, setContent] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const tall = useSharedValue(0);   // 지금 보이는 높이(px)
  const shown = useRef(false);

  const endPad = Platform.OS === 'android' ? insets.bottom + 18 : Math.max(insets.bottom, 18);   // Sheet.tsx navEnd 와 같다
  const measured = area > 0 && headHeight > 0;
  const headPx = GRAB_SPACE + headHeight + endPad;
  const low = Math.max(headPx, Math.round(area * EVENT_LOW));
  const high = growSteps(low, area * SHEET_HIGH, GRAB_SPACE + headHeight + content - low)?.high ?? low;
  const height = measured ? Math.round(heightOf(place, { head: headPx, low, high })) : 0;
  const folded = place === 'head';

  useEffect(() => { if (height) reportHeight(height); }, [height, reportHeight]);
  useEffect(() => () => reportHeight(0), [reportHeight]);
  // 처음에는 밑에서 올라오고, 그 뒤로는 머물 높이가 바뀔 때마다 그 높이로
  const move = useCallback((to: number) => {
    const duration = shown.current ? STEP_MS : SLIDE_MS;
    shown.current = true;
    tall.set(withTiming(to, { duration: reduced ? 0 : duration, easing: SLIDE }));
  }, [reduced, tall]);
  useEffect(() => { if (height) move(height); }, [height, move]);

  // 끌기 처리기는 한 번만 만든다(Sheet.tsx heldPan 과 같은 까닭 — 끄는 중 다시 만들면 끈 거리가 0 으로 읽힌다). 잡는 순간 값을 붙잡아 쓴다
  const now = { height, steps: { head: headPx, low, high }, move, onPlace };
  const live = useRef(now);
  useEffect(() => { live.current = now; });
  // eslint-disable-next-line react-hooks/refs -- live 는 터치 처리기에서만 읽는다 · 렌더 중에는 상자만 넘긴다
  const [pans] = useState(() => {
    let grip = live.current;
    const settle = (to: number) => { grip.onPlace(placeOf(to, grip.steps)); grip.move(to); };   // 자리가 그대로면 다시 그려지지 않으니 여기서도 되돌린다
    const shared = {
      onPanResponderGrant: () => { grip = live.current; cancelAnimation(tall); },
      onPanResponderMove: (_event: GestureResponderEvent, { dy }: PanResponderGestureState) => tall.set(Math.min(grip.steps.high, Math.max(grip.steps.head, grip.height - dy))),
      onPanResponderRelease: (_event: GestureResponderEvent, { dy, vy }: PanResponderGestureState) => {
        if (Math.abs(dy) <= MOVE_PX) { settle(foldTap(grip.height, grip.steps)); return; }
        const at = Math.min(grip.steps.high, Math.max(grip.steps.head, grip.height - dy));
        settle(foldRest(grip.height, at, grip.steps, dy, Math.abs(vy)));
      },
      onPanResponderTerminate: () => grip.move(grip.height),
    };
    return {
      grab: PanResponder.create({ ...shared, onStartShouldSetPanResponder: () => true }),
      // 머리 어디서든 세로로 끌면 잡는다(누름은 종류 동그라미가 받는다)
      head: PanResponder.create({ ...shared, onMoveShouldSetPanResponder: (_event, { dx, dy }) => Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx) }),
    };
  });
  const tap = () => onPlace(placeOf(foldTap(height, now.steps), now.steps));
  const { gesture, list, onScroll, scrollY } = useBodyDrag({
    enabled: measured, low: headPx, high,
    height: () => { 'worklet'; return tall.get(); },
    resize: (px) => { 'worklet'; tall.set(px); },
    onDrop: ({ from, height: at, velocity, moved }: BodyDrop) => {
      if (!moved) return;
      const dy = from - at, to = foldRest(from, at, now.steps, dy, speedAlong(dy, velocity));
      onPlace(placeOf(to, now.steps)); move(to);
    },
  });
  useEffect(() => { list.current?.scrollTo({ y: 0, animated: false }); }, [list, listKey]);
  useAnimatedReaction(() => scrollY.get() > 1, (next, before) => { if (next !== before) scheduleOnRN(setScrolled, next); });
  // 끝에 다가갔나는 목록 길이가 바뀌면 다시 센다 — 더 그려서 길어지면 false 로 돌아가 다음에 또 부른다
  const more = onNearEnd !== undefined && content > 0;
  const nearEnd = useCallback(() => onNearEnd?.(), [onNearEnd]);
  useAnimatedReaction(() => more && scrollY.get() + tall.get() > content - NEAR_END, (next, before) => { if (next && next !== before) scheduleOnRN(nearEnd); }, [more, content, nearEnd]);
  const size = useAnimatedStyle(() => ({ height: tall.get() }));
  const fade = useAnimatedStyle(() => ({ opacity: interpolate(tall.get(), [headPx, headPx + BODY_FADE], [0, 1], 'clamp') }));
  return (
    <>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(event) => setArea(event.nativeEvent.layout.height)} />
      <Animated.View accessibilityLabel={t('sheet.detail')} style={[styles.sheet, size, {
        backgroundColor: theme.color.paper, boxShadow: theme.name === 'dark' ? '0 -10px 30px rgba(0,0,0,.5)' : '0 -10px 30px rgba(40,35,0,.18)',
      }]}>
        <View {...pans.grab.panHandlers} style={styles.grab} accessible accessibilityRole="button" accessibilityLabel={place === 1 ? t('sheet.shrink') : t('sheet.grow')}
          accessibilityState={{ expanded: !folded }} onAccessibilityTap={tap}>
          <View style={[styles.bar, { backgroundColor: theme.color.rule }]} />
        </View>
        <View {...pans.head.panHandlers} style={[styles.head, { borderColor: scrolled && !folded ? theme.color.rule : 'transparent' }]} onLayout={(event) => setHeadHeight(event.nativeEvent.layout.height)}>{head}</View>
        <Animated.View style={[styles.body, fade]} pointerEvents={folded ? 'none' : 'auto'} accessibilityElementsHidden={folded} importantForAccessibility={folded ? 'no-hide-descendants' : 'auto'}>
          <GestureDetector gesture={gesture}>
            <Animated.ScrollView ref={list} bounces={false} scrollEventThrottle={1} onScroll={onScroll}
              contentContainerStyle={[styles.list, { paddingBottom: endPad }]} onContentSizeChange={(_width, contentH) => setContent(contentH)}>{children}</Animated.ScrollView>
          </GestureDetector>
        </Animated.View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', zIndex: 20, left: 0, right: 0, bottom: 0, paddingTop: 10, overflow: 'hidden', borderTopLeftRadius: tokens.radius[22], borderTopRightRadius: tokens.radius[22] },
  grab: { height: 26, marginTop: -10, marginBottom: 2, flexShrink: 0 },
  bar: { position: 'absolute', alignSelf: 'center', top: 10, width: 40, height: 5, borderRadius: 3 },
  head: { flexShrink: 0, paddingHorizontal: tokens.space[5], paddingBottom: 8, borderBottomWidth: 1 },
  body: { flex: 1, minHeight: 0 },
  list: { paddingHorizontal: tokens.space[5] },
});
