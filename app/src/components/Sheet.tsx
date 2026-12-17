// 아래 시트(아래 여백 = 홈 막대 자리와 18 중 큰 쪽(Android 는 내비 줄 + 18)을 시트가 아니라 목록 맨 끝 안쪽 여백으로 둔다 — 목록이 시트 맨 아래까지 닿고, 스크롤 끝에서 마지막 줄이 안 가려진다): web/ui/sheet.mts + syung.css .sheet. 0.32초 미끄러짐.
// 손잡이는 웹과 같은 규칙(web/ui/sheet_grab.mts — 계획서 "공통 스펙"): 낮은 높이 ~ 높은 높이(내용 다 보이는 높이, 최대 80% — 내용이 낮은 높이에 다 들어가면 늘리지 않는다) 사이.
// 끌면 놓은 그 높이에 머물고(빠르게 튕기면 끈 쪽 끝), 누르면 높은 높이면 낮은 높이로 · 아니면 높은 높이로(늘릴 것이 없으면 아무것도 안 한다 — 누름은 닫지 않는다), 낮은 높이에서 아래로 끌어 닫는다(✕ 는 웹도 숨긴다).
// 본문(목록 · 내용)을 밀어도 손잡이처럼 높이가 따라온다(useBodyDrag — 2026-12-17). 놓을 때 규칙은 손잡이와 같다.
// tall: .sheet:has(.journey) — 낮은 높이 최대 72% + 키보드 위로 올리기. bleed: .sheet-body:has(.journey|.bus-rows) — 줄 눌림 배경이 좌우로 나가도 안 잘리게.
// low: 낮은 높이를 내용과 상관없이 화면의 이 몫으로(길찾기 결과 50% · 장소 검색 45%)
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { AccessibilityInfo, Keyboard, PanResponder, Platform, type PanResponderGestureState, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type AnimatedRef, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { growSteps, MOVE_PX, restHeight, SHEET_HIGH, shouldClose, speedAlong } from '../../../web/ui/sheet_grab.mts';
import { MAST_BAR } from './Header';
import { ONE_LINE, t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useReducedMotion, useTheme } from '../theme/useTheme';
import { useBodyDrag, type BodyDrop } from './useBodyDrag';

const SLIDE_MS = 320;
const [x1, y1, x2, y2] = tokens.ease.sheet;
const SLIDE = Easing.bezier(x1, y1, x2, y2);
const STEP_MS = tokens.duration[260];   // 머물 높이로 움직이는 시간(웹 sheet_grab.mts SETTLE_MS)
const LOW_MAX = 0.62;   // 낮은 높이 한도(.sheet max-height:62%)
const TALL_LOW = 0.72;  // tall(길찾기 입력)의 낮은 높이 한도(.sheet:has(.journey) 72%) — 늘린 높이 한도(SHEET_HIGH 80%)와 다르다
// 몸통 위 손잡이 자리: 시트 위 여백 10 + 손잡이 칸 26 − 10 + 아래 2(styles.sheet · styles.grab) — 내용 다 보이는 높이 = 이것 + 몸통 내용 높이
const GRAB_SPACE = 28;
// 모서리 단추(corner)가 있으면 스크롤 칸이 단추 밑 끝(44)에서 시작한다 — 손잡이 줄(28) 아래로 더 내려가는 몫(styles.underCorner).
// 내용 다 보이는 높이에 이것을 빼면 시트가 그만큼 짧아 맨 아래(단추 · 아래 여백)가 잘렸다(Android 3버튼 줄에 「여기서 출발」이 가림 · 2026-12-09)
const CORNER_SPACE = 44 - GRAB_SPACE;

// 지금 열린 시트 높이를 받을 곳(닫히면 0) — 지도 화면이 다리 setPadding 으로 넘긴다

// 손잡이 끌기 — 끄는 동안 같은 처리기를 쓴다. 렌더마다 처리기를 새로 만들면 끄는 중에(시트 높이가 바뀌어 다시 그려질 때) 끈 거리(dy)가 0 으로 읽혀
// 놓을 때 누름으로 처리됐다(12-04 시뮬레이터 재현). 바뀌는 값은 live 로 읽고, 잡는 순간 값(grip)을 붙잡아 끄는 동안 쓴다
type Place = { lowPx: number; highPx: number; rest: number };
type Held<T> = T & { span: number };
const placeAt = (grip: Held<Place>, dy: number) => Math.min(1, Math.max(0, grip.rest - dy / grip.span));
// 놓은 자리(0~1) — 공용 규칙 restHeight 로 정한다
const restPlace = (grip: Held<Place>, dy: number, speed: number) =>
  (restHeight(grip.lowPx + placeAt(grip, dy) * grip.span, grip.lowPx, grip.highPx, dy, speed) - grip.lowPx) / grip.span;
function heldPan<T extends Place>(live: RefObject<T>, parts: {
  start?: () => boolean;
  claim?: (now: T, gesture: PanResponderGestureState) => boolean;
  grant: () => void;
  move: (grip: Held<T>, dy: number) => void;
  release: (grip: Held<T>, dy: number, speed: number) => void;
  end: (grip: Held<T>) => void;
}) {
  let grip: Held<T> | null = null;
  return PanResponder.create({
    onStartShouldSetPanResponder: parts.start,
    onMoveShouldSetPanResponder: parts.claim ? (_event, gesture) => parts.claim?.(live.current, gesture) ?? false : undefined,
    onPanResponderGrant: () => { parts.grant(); const at = live.current; grip = { ...at, span: Math.max(1, at.highPx - at.lowPx) }; },
    onPanResponderMove: (_event, gesture) => { if (grip) parts.move(grip, gesture.dy); },
    onPanResponderRelease: (_event, gesture) => { if (grip) parts.release(grip, gesture.dy, Math.abs(gesture.vy)); grip = null; },
    onPanResponderTerminate: () => { if (grip) parts.end(grip); grip = null; },
  });
}

export const SheetHeightContext = createContext<(height: number) => void>(() => undefined);

// 몸통 스크롤 정보 — 웹 position:sticky 를 흉내 내는 칸(경로 카드 단추 줄 · RouteParts StickyBottom)이 읽는다.
// scrollY = 스크롤 위치 · viewport = 지금 보이는 몸통 높이(끄는 동안 장면마다 바뀐다. 붙을 자리는 여기서 맨 끝 안쪽 여백을 뺀 곳 · 웹 .sheet .jp.on .jp-go bottom:var(--sheet-end)) ·
// endPad = 그 맨 끝 안쪽 여백(붙은 칸이 자기 아래 띠를 덮을 때 쓴다) ·
// content = 몸통 안쪽 묶음(measureLayout 기준) · version = 안쪽 크기가 바뀔 때마다 올라감(자리를 다시 잰다)
export interface SheetScroll { scrollY: SharedValue<number>; viewport: SharedValue<number>; endPad: number; content: ComponentRef<typeof View> | null; version: number; innerList: AnimatedRef<Animated.ScrollView>; innerFull: SharedValue<boolean> }
export const SheetScrollContext = createContext<SheetScroll | null>(null);

// corner: 시트 자체에 얹는 칸(웹 .jstep 처럼 손잡이 줄 모서리 — 몸통 스크롤에 잘리지 않게 시트 기준으로 놓는다)
interface SheetProps { onClose(): void; children?: ReactNode; tall?: boolean; bleed?: boolean; corner?: ReactNode; low?: number }

export function Sheet({ onClose, children, tall = false, bleed = false, corner, low }: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [height, setHeight] = useState(0);   // 처음 잰 높이(올라오기 · 두 높이를 재기 전) — 그 뒤는 heightNow 로만 적는다(끄는 동안 장면마다 다시 그리지 않게)
  const heightNow = useRef(0);
  const offset = useSharedValue(2000);
  const shown = useRef(false);
  const area = useRef<ComponentRef<typeof View>>(null);
  const [areaHeight, setAreaHeight] = useState(0);
  const [lift, setLift] = useState(0);
  const liftOffset = useSharedValue(0);
  const reportHeight = useContext(SheetHeightContext);
  const [content, setContent] = useState<ComponentRef<typeof View> | null>(null);
  const [version, setVersion] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [rest, setRest] = useState(0);   // 머무는 자리: 0 = 낮은 높이 · 1 = 높은 높이 · 그 사이 = 놓은 높이(두 높이 사이 몫)
  const step = useSharedValue(0);   // 지금 보이는 자리(rest 와 같은 몫 — 끄는 동안 손을 따라간다)

  // 두 높이(px): 잴 것을 다 잰 뒤에만 — 그 전에는 최대 높이(styles.sheet · tall)로 둔다
  const measured = areaHeight > 0 && contentHeight > 0;
  const above = GRAB_SPACE + (corner ? CORNER_SPACE : 0);   // 시트 위 끝 ~ 몸통
  const natural = above + contentHeight;
  const room = lift > 0 ? Math.max(0, areaHeight - lift - tokens.space[2]) : Infinity;   // 키보드가 있으면 그 위 자리 안에서
  const lowPx = Math.min(low ? areaHeight * low : Math.min(natural, areaHeight * (tall ? TALL_LOW : LOW_MAX)), room);
  const highCap = Math.min(areaHeight * SHEET_HIGH, room);
  // 늘릴 수 있는 두 높이 — 키보드가 떠 있으면 늘리지 않는다(웹 .kb)
  const steps = measured && lift === 0 ? growSteps(lowPx, highCap, natural - lowPx) : null;
  const highPx = steps ? steps.high : lowPx;
  const shownHeight = lowPx + rest * (highPx - lowPx);
  const full = rest >= 1;   // 높은 높이에 있다(누르면 줄인다) · 펼침 상태(화면 읽기)는 웹 aria-expanded 처럼 낮은 높이보다 높으면

  // 지도 여백: 머무는 높이가 바뀔 때 · 내용 높이가 바뀔 때 목표 높이로 한 번(끄는 동안 장면마다 보내지 않는다)
  const reported = measured ? Math.round(shownHeight) : height;
  useEffect(() => { if (reported) reportHeight(reported); }, [reported, reportHeight]);
  useEffect(() => () => reportHeight(0), [reportHeight]);

  // 키보드가 지도 영역 아래쪽을 가린 만큼만 올린다(창이 줄어드는 기기면 가린 만큼이 0 이라 두 번 올라가지 않는다).
  // 올리기도 네이티브 움직임으로 한다 — LayoutAnimation 을 같이 쓰면 시트가 펼쳐지는 중 키보드가 뜰 때 시트가 화면 밖에 남아 키보드에 가렸다(iOS 26 시뮬레이터 재현)
  useEffect(() => {
    if (!tall) return undefined;
    const move = (next: number, duration: number) => {
      setLift(next);
      liftOffset.set(withTiming(-next, { duration: reduced ? 0 : duration, easing: SLIDE }));
    };
    const showName = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideName = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showName, (event) => {
      area.current?.measureInWindow((_x, y, _width, measured) => move(Math.max(0, y + measured - event.endCoordinates.screenY), event.duration));
    });
    const hide = Keyboard.addListener(hideName, (event) => move(0, event.duration));
    return () => { show.remove(); hide.remove(); };
  }, [liftOffset, reduced, tall]);

  const close = useCallback(() => {
    if (reduced) { onClose(); return; }
    offset.set(withTiming(Math.max(heightNow.current, 200) * 1.05, { duration: SLIDE_MS, easing: SLIDE }, (finished) => { if (finished) scheduleOnRN(onClose); }));
  }, [offset, onClose, reduced]);

  useEffect(() => {
    if (!height || shown.current) return;
    shown.current = true;
    if (reduced) { offset.set(0); return; }
    offset.set(height * 1.05);
    offset.set(withTiming(0, { duration: SLIDE_MS, easing: SLIDE }));
  }, [height, offset, reduced]);

  // 밀려 내려간 시트를 제자리로
  const back = useCallback(() => { offset.set(withTiming(0, { duration: reduced ? 0 : SLIDE_MS, easing: SLIDE })); }, [offset, reduced]);
  // 머물 자리(0~1)로 움직여 놓는다
  const settle = useCallback((next: number) => {
    setRest(next);
    step.set(withTiming(next, { duration: reduced ? 0 : STEP_MS, easing: SLIDE }));
  }, [reduced, step]);
  // 늘릴 것이 없어지면(키보드가 뜸 · 내용이 줄어듦) 낮은 높이로 · 새 단계(길찾기 결과 · 장소 검색)로 바뀌면 낮은 높이로(웹 reset)
  const canGrow = steps !== null;
  const stageKey = `${low ?? ''}`;
  const [shownStage, setShownStage] = useState(stageKey);
  if (shownStage !== stageKey) { setShownStage(stageKey); setRest(0); }
  if (!canGrow && rest > 0) setRest(0);
  useEffect(() => { step.set(0); }, [stageKey, step]);
  useEffect(() => { if (!canGrow) step.set(0); }, [canGrow, step]);
  const toggle = useCallback(() => { if (canGrow) settle(full ? 0 : 1); }, [canGrow, full, settle]);

  // 웹 손잡이 규칙(sheet_grab.mts): 4px 넘게 움직이면 끈 것 · 놓으면 그 높이에 머문다(빠르게 0.6 px/ms · 24 넘게 튕기면 끈 쪽 끝 — restHeight).
  // 늘려 둔 데서 내려 끌면 낮은 높이까지만 · 낮은 높이에서 내려 끌면 멀리(120 또는 높이의 30%) 또는 빠르게 끌었을 때 닫는다. 누름은 높은 높이 ↔ 낮은 높이
  // 끌기 처리기는 한 번만 만든다(heldPan — 다시 만들면 끄는 중 끈 거리가 0 으로 읽힌다)
  const live = useRef({ back, canGrow, close, heightNow, highPx, lowPx, rest, settle, toggle });   // 지금 값(렌더 뒤에 갈아 끼운다 — 처리기는 잡을 때 읽는다)
  useEffect(() => { live.current = { back, canGrow, close, heightNow, highPx, lowPx, rest, settle, toggle }; });
  // eslint-disable-next-line react-hooks/refs -- live 는 터치 처리기(잡을 때)에서만 읽는다 · 렌더 중에는 상자만 넘긴다
  const [pan] = useState(() => {
    return heldPan(live, {
      start: () => true,
      grant: () => cancelAnimation(step),
      move: (grip, dy) => {
        if (grip.canGrow) step.set(placeAt(grip, dy));
        if (grip.rest === 0) offset.set(Math.max(0, dy));   // 낮은 높이: 아래로 끄는 만큼 밀려 내려간다(위로 끌면 높이만)
      },
      release: (grip, dy, speed) => {
        if (Math.abs(dy) <= MOVE_PX) { grip.toggle(); grip.back(); return; }   // 누름: 높은 높이 ↔ 낮은 높이
        if (grip.canGrow) {
          const next = restPlace(grip, dy, speed);
          grip.settle(next);
          if (grip.rest > 0 || next > 0) { grip.back(); return; }   // 늘려 둔 데서 내린 것 · 늘린 것은 닫기로 가지 않는다
        }
        if (shouldClose(Math.max(0, dy), grip.heightNow.current, speed)) grip.close(); else grip.back();
      },
      end: (grip) => { offset.set(0); if (grip.canGrow) grip.settle(grip.rest); },
    });
  });

  // 본문 끌기: 같은 두 높이 · 같은 놓기 규칙. 키보드가 떠 있으면 목록 스크롤만(웹 .kb)
  const { gesture, list, onScroll, scrollY, innerList, innerFull } = useBodyDrag({
    enabled: measured && lift === 0, low: lowPx, high: highPx, pulled: offset,
    height: () => { 'worklet'; return lowPx + step.get() * (highPx - lowPx); },
    resize: (px) => { 'worklet'; if (highPx > lowPx) step.set((px - lowPx) / (highPx - lowPx)); },
    onDrop: ({ from, height: at, pull, velocity, moved }: BodyDrop) => {
      const dy = from - at;
      if (moved && canGrow) settle((restHeight(at, lowPx, highPx, dy, speedAlong(dy, velocity)) - lowPx) / (highPx - lowPx));
      if (pull > 0 && shouldClose(pull, heightNow.current, Math.max(0, velocity))) close(); else if (pull > 0) back();
    },
  });

  // iOS 홈바 자리(34)는 가는 막대 하나라 내용이 그 자리에 들어가도 된다(18 과 큰 쪽).
  // Android 내비 줄(3버튼 48 · 제스처 손잡이 줄)은 그 자리가 통째로 단추라 그 위에 18 을 더 띄운다 — 안 띄우면 맨 아래 단추가 내비 줄에 딱 붙었다(2026-12-09)
  const navEnd = Platform.OS === 'android' ? insets.bottom + 18 : Math.max(insets.bottom, 18);
  const endPad = lift > 0 ? 18 : navEnd;
  // 함수로 넘기면 안에 숨은 step 이 바뀌어도 쓰는 쪽(붙는 단추 줄)이 다시 셈하지 않는다 — 파생 값으로 넘긴다
  const viewport = useDerivedValue(() => lowPx + step.get() * (highPx - lowPx) - above);
  const scroll = useMemo<SheetScroll>(() => ({ scrollY, viewport, endPad, content, version, innerList, innerFull }), [content, endPad, innerFull, innerList, scrollY, version, viewport]);
  // 잰 뒤에는 두 높이 사이(손잡이 · 머무는 자리), 재기 전에는 최대 높이 — 올라갔을 때 시트 위쪽이 화면 밖으로 나가지 않게 남은 높이로 줄인다
  // 바깥(자리 · 미끄러짐 · 최대 높이) · 안쪽(모양 · 높이)으로 나눈다
  let heightLimit = null;
  if (measured) heightLimit = { maxHeight: areaHeight };
  else if (lift > 0) heightLimit = { maxHeight: Math.min(areaHeight * TALL_LOW, room) };
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() + liftOffset.get() }] }));
  const stepHeight = useAnimatedStyle(() => ({ height: measured ? lowPx + step.get() * (highPx - lowPx) : 'auto' }));
  const grabLabel = full ? t('sheet.shrink') : t('sheet.grow');
  return (
    <>
      <View ref={area} style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(event) => setAreaHeight(event.nativeEvent.layout.height)} />
      <Animated.View onLayout={(event) => { const px = event.nativeEvent.layout.height; heightNow.current = px; setHeight((before) => before || px); }} accessibilityLabel={t('sheet.detail')}
        style={[styles.sheet, tall && styles.tall, heightLimit, place]}>
        <Animated.View style={[styles.face, stepHeight, {
          backgroundColor: theme.color.paper, boxShadow: theme.name === 'dark' ? '0 -10px 30px rgba(0,0,0,.5)' : '0 -10px 30px rgba(40,35,0,.18)',
        }]}>
          {/* 화면 읽기: 늘릴 것이 있으면 높은 높이 ↔ 낮은 높이, 없으면 닫기(✕ 가 없어 손잡이가 유일한 닫기 단추) · 두 손가락 문지르기도 닫기 */}
          <View {...pan.panHandlers} style={styles.grab} accessible accessibilityRole="button" accessibilityLabel={canGrow ? grabLabel : t('common.close')}
            {...(canGrow ? { accessibilityState: { expanded: rest > 0 } } : null)} onAccessibilityTap={canGrow ? toggle : close} onAccessibilityEscape={close}>
            <View style={[styles.bar, { backgroundColor: theme.color.rule }]} />
          </View>
          <GestureDetector gesture={gesture}>
            <Animated.ScrollView ref={list} style={[styles.body, bleed && styles.bleed, corner ? styles.underCorner : null]} contentContainerStyle={[bleed && styles.bleedContent, { paddingBottom: endPad }]}
              bounces={false} keyboardShouldPersistTaps={tall ? 'handled' : 'never'} scrollEventThrottle={1} onScroll={onScroll}
              onContentSizeChange={(_width, contentH) => { setContentHeight(contentH); setVersion((before) => before + 1); }}>
              <View ref={setContent} collapsable={false}>
                <SheetScrollContext.Provider value={scroll}>{children}</SheetScrollContext.Provider>
              </View>
            </Animated.ScrollView>
          </GestureDetector>
          {corner}
        </Animated.View>
      </Animated.View>
    </>
  );
}

// 지도와 함께 보는 시트(승차권 경로 선택 — account/ui.tsx Screen withMap)의 높이: 처음 42%(위 58% 는 지도) ~ 내용 다 보이는 높이
// (최대 80% · 머리줄을 덮지 않게 그 아래까지만 — 웹 account.mts routeGrabCtl 과 같게) 사이. 목록이 42% 에 다 들어가면 늘리지 않는다.
// 판정은 아래 시트와 같다(놓은 높이에 머묾 · restHeight). 닫지 않는다(닫기는 머리줄 ✕ · ‹ — 승차권 쓰던 것을 손잡이로 날리지 않게).
// 칸 높이(setArea) · 시트 높이(setPanel) · 목록 보이는 높이(setView) · 목록 내용 높이(setContent)를 받아 시트 위쪽 자리(place)를 움직인다. 목록을 밀어도 높이가 따라온다(gesture · list · onScroll 을 목록에 건다).
// 처음 잰 때 · 머무는 높이가 바뀔 때 onHeight 로 한 번 알린다(끄는 동안 장면마다 알리지 않는다)
const MAP_LOW = 0.42;
const MAP_TOP = `${(1 - MAP_LOW) * 100}%` as const;   // 칸 높이를 재기 전 시트 위쪽 자리
const [s1, s2, s3, s4] = tokens.ease.standard;
const STANDARD = Easing.bezier(s1, s2, s3, s4);
const reducedNow = () => AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
export function useMapSheet(onHeight?: (height: number) => void) {
  const insets = useSafeAreaInsets();
  const [area, setArea] = useState(0);
  const [panel, setPanel] = useState(0);
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [rest, setRest] = useState(0);   // 머무는 자리: 0 = 낮은 · 1 = 높은 · 그 사이 = 놓은 높이
  const progress = useSharedValue(0);   // 지금 보이는 자리(끄는 동안 손을 따라간다)
  const lowPx = area * MAP_LOW;
  // 내용 다 보이는 높이 = 시트 높이 − 목록 보이는 높이(손잡이 · 머리줄 · 아래 단추) + 목록 내용 높이
  const measured = area > 0 && panel > 0 && view > 0 && content > 0;
  const cap = Math.min(area * SHEET_HIGH, area - insets.top - MAST_BAR);
  const steps = measured ? growSteps(lowPx, cap, panel - view + content - lowPx) : null;
  const highPx = steps ? steps.high : lowPx;
  if (!steps && rest > 0) setRest(0);
  useEffect(() => { if (!steps) progress.set(0); }, [steps, progress]);
  const shown = lowPx + rest * (highPx - lowPx);
  const tall = rest >= 1;   // 높은 높이에 있다(누르면 줄인다)
  useEffect(() => { if (area > 0) onHeight?.(Math.round(shown)); }, [area, shown, onHeight]);
  const settle = useCallback((next: number) => {
    setRest(next);
    void reducedNow().then(reduced => {
      progress.set(withTiming(next, { duration: reduced ? 0 : STEP_MS, easing: STANDARD }));
    });
  }, [progress]);
  const canGrow = steps !== null;
  // 끌기 처리기는 한 번만 만든다(위 Sheet 와 같은 이유 — 끄는 중에 다시 만들면 끈 거리가 0 으로 읽힌다)
  const live = useRef({ canGrow, highPx, lowPx, rest, settle });   // 지금 값(렌더 뒤에 갈아 끼운다 — 처리기는 잡을 때 읽는다)
  useEffect(() => { live.current = { canGrow, highPx, lowPx, rest, settle }; });
  // eslint-disable-next-line react-hooks/refs -- live 는 터치 처리기(잡을 때)에서만 읽는다 · 렌더 중에는 상자만 넘긴다
  const [pan] = useState(() => heldPan(live, {
    // 손잡이 · 머리줄 어디서든 세로로 끌면 잡는다(누름은 그 안의 단추들이 받는다) · 늘릴 것이 없으면 잡지 않는다
    claim: (now, gesture) => now.canGrow && Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    grant: () => cancelAnimation(progress),
    move: (grip, dy) => progress.set(placeAt(grip, dy)),
    release: (grip, dy, speed) => grip.settle(restPlace(grip, dy, speed)),
    end: (grip) => grip.settle(grip.rest),
  }));
  const { gesture, list, onScroll } = useBodyDrag({
    enabled: canGrow, low: lowPx, high: highPx,
    height: () => { 'worklet'; return lowPx + progress.get() * (highPx - lowPx); },
    resize: (px) => { 'worklet'; if (highPx > lowPx) progress.set((px - lowPx) / (highPx - lowPx)); },
    onDrop: ({ from, height: at, velocity, moved }: BodyDrop) => {
      const dy = from - at;
      if (moved && canGrow) settle((restHeight(at, lowPx, highPx, dy, speedAlong(dy, velocity)) - lowPx) / (highPx - lowPx));
    },
  });
  const place = useAnimatedStyle(() => ({ top: area > 0 ? area - lowPx - progress.get() * (highPx - lowPx) : MAP_TOP }));
  const toggle = () => { if (canGrow) settle(tall ? 0 : 1); };
  return { setArea, setPanel, setView, setContent, place, gesture, list, onScroll, pan, toggle, tall, grown: rest > 0, canGrow };   // grown = 낮은 높이보다 높다(화면 읽기 펼침 — 웹 aria-expanded)
}

// 시트 큰 단추(.st-journey button): 높이 46 · 알약 · 둥근 글꼴 16
export function SheetButton({ label, onPress, primary }: { label: string; onPress(): void; primary?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [styles.button, { backgroundColor: primary ? theme.color.syung : theme.color.control, opacity: pressed ? 0.8 : 1 }]}>
      <Text {...ONE_LINE} style={[styles.buttonText, { color: primary ? theme.color.syungInk : theme.color.ink, fontFamily: theme.font.round }]}>{label}</Text>
    </Pressable>
  );
}

// 끌어서 놓은 뒤 다시 따라가기(.sheet-follow): 높이 42 · 알약 · 시트 맨 아래
export function FollowButton({ label, onPress }: { label: string; onPress(): void }) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.follow, { backgroundColor: theme.color.syung, boxShadow: theme.shadow.edge }]}>
      <Text {...ONE_LINE} style={[styles.buttonText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: { position: 'absolute', zIndex: 20, left: 0, right: 0, bottom: 0, maxHeight: '62%' },
  face: { flexShrink: 1, paddingTop: 10, paddingHorizontal: tokens.space[5], borderTopLeftRadius: tokens.radius[22], borderTopRightRadius: tokens.radius[22] },
  tall: { maxHeight: '72%' },
  bleed: { marginHorizontal: -tokens.space[3] },
  bleedContent: { paddingHorizontal: tokens.space[3] },
  grab: { height: 26, marginTop: -10, marginHorizontal: -tokens.space[5], marginBottom: 2 },
  bar: { position: 'absolute', alignSelf: 'center', top: 10, width: 40, height: 5, borderRadius: 3 },
  body: { flexGrow: 0, flexShrink: 1 },
  // 모서리 단추(44 · 시트 기준 top 0)가 있으면 스크롤 칸을 단추 밑 끝에서 시작한다 — 몸통은 손잡이 줄(26 + 2) 아래라 44 − 28.
  // 아이콘 24 가 단추 가운데라 위(시트 끝~아이콘) 10 = 아래(아이콘~목록) 10. 내용 안 여백으로 내리면 스크롤할 때 목록이 단추 밑까지 올라와 붙어 보인다(2026-12-04 사용자)
  underCorner: { marginTop: CORNER_SPACE },
  button: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  follow: { marginTop: tokens.space[3], height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  buttonText: { fontSize: tokens.text[16] },
});
