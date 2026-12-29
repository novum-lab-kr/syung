// 경로 조각: web/components/{route_card,step_list,segmented,chip}.tsx 구조 그대로 + syung.css(.jp · .js · .jseg · .segmented · .jsk).
import { ONE_LINE, t } from '../i18n/t';
import { useContext, useEffect, useRef, useState, type ComponentRef, type ComponentType, type ReactElement, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import MaskedViewClass from '@react-native-masked-view/masked-view';
import { BlurView } from 'expo-blur';
import Reanimated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SheetScrollContext } from '../components/Sheet';
import { busLabel } from '../../../web/lib/place-name.mts';
import { tokens } from '../theme/tokens';
import { useReducedMotion, useTheme } from '../theme/useTheme';
import { BusFilledIcon, WalkIcon } from './icons';
import { ALT_SHOWN, type BusChipView, type PlanView, type StepView, type TrackSegView } from './routeView';
import { TurnLine } from './TurnLine';
import { sheetColors } from './webColors';

// 점선 세로줄(CSS border-left dotted): iOS 는 한 변만 점선을 못 그려 SVG 로 그린다. 웹 캡처의 3px 점이 네모라 둥글리지 않는다
export function DottedRail({ color, width, opacity, style }: { color: string; width: number; opacity: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width, opacity }, style]}>
      <Svg width={width} height="100%">
        <Line x1={width / 2} y1={0} x2={width / 2} y2="100%" stroke={color} strokeWidth={width} strokeDasharray={`${width} ${width}`} />
      </Svg>
    </View>
  );
}

// 경로 띠. small: 아래 막대(.jbar .jtrack)
export function Track({ segs, small = false }: { segs: TrackSegView[]; small?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.track, small ? styles.trackSmall : null]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {segs.map((seg, index) => {
        const flex = { flexGrow: seg.flex, flexShrink: 1, flexBasis: 0 };
        if (seg.kind === 'wait') return <View key={index} style={[styles.segWait, flex, { backgroundColor: theme.color.rule }]} />;
        if (seg.kind === 'walk') {
          return (
            <View key={index} style={[styles.segWalk, flex]}>
              <Svg width="100%" height={4}><Line x1={2} y1={2} x2="100%" y2={2} stroke={theme.color.muted} strokeWidth={3.2} strokeLinecap="round" strokeDasharray="0 6" /></Svg>
            </View>
          );
        }
        return (
          <View key={index} style={[styles.segRide, flex, small ? styles.segRideSmall : null, { minWidth: seg.need, backgroundColor: seg.color }]}>
            {seg.icon ? <BusFilledIcon color={seg.ink} size={12} /> : null}
            <Text numberOfLines={1} style={[styles.segText, small ? styles.segTextSmall : null, { color: seg.ink, fontFamily: theme.font.body }]}>{seg.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

interface ChipProps { color: string; ink: string; bus: boolean; children: ReactNode }
function LineChip({ color, ink, bus, children }: ChipProps) {
  const theme = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: color }]}>
      {bus ? <BusFilledIcon color={ink} size={12} /> : null}
      <Text style={[styles.chipText, { color: ink, fontFamily: theme.font.body }]}>{children}</Text>
    </View>
  );
}

function BusChips({ chips }: { chips: BusChipView[] }) {
  const theme = useTheme();
  const [all, setAll] = useState(false);
  const [tapped, setTapped] = useState<string | null>(null);
  const shown = all ? chips : chips.slice(0, 1 + ALT_SHOWN);
  const hidden = chips.length - shown.length;
  const note = chips.find((chip) => chip.route === tapped)?.detail;
  return (
    <>
      <View style={styles.chips}>
        {shown.map((chip) => {
          if (chip.detail === null) return <LineChip key={chip.route} color={chip.color} ink={chip.ink} bus>{busLabel(chip.route)}</LineChip>;
          const open = tapped === chip.route;
          return (
            <Pressable key={chip.route} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setTapped(open ? null : chip.route)}
              style={[styles.chip, { backgroundColor: chip.color }, open ? { boxShadow: `0 0 0 2px ${theme.color.paper}, 0 0 0 3.5px ${chip.color}` } : null]}>
              <BusFilledIcon color={chip.ink} size={12} />
              <Text style={[styles.chipText, { color: chip.ink, fontFamily: theme.font.body }]}>{busLabel(chip.route)}</Text>
              <View style={styles.chipSide}><Text style={[styles.chipSideText, { color: chip.ink, fontFamily: theme.font.body }]}>{chip.side}</Text></View>
            </Pressable>
          );
        })}
        {hidden > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setAll(true)}>
            <Text style={[styles.more, { color: theme.color.ink, fontFamily: theme.font.body }]}>{t('step.moreBuses', { n: hidden })}</Text>
          </Pressable>
        ) : null}
      </View>
      {note != null ? <Text style={[styles.sideNote, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{note}</Text> : null}
    </>
  );
}

// 가운데 칸: 위아래 줄이 이어지게 동그라미 뒤로 다음 칸까지 선을 내린다(.js.node:has(+ …)::after)
function NodeRail({ step, next, dot }: { step: Extract<StepView, { kind: 'place' | 'board' | 'alight' }>; next: StepView | undefined; dot: ViewStyle }) {
  const theme = useTheme();
  let color: string = theme.color.ink;
  if (step.kind !== 'place') color = step.color;
  else if (step.at === 'start') color = theme.color.syung;
  return (
    <View style={styles.rail}>
      {next?.kind === 'ride' ? <View style={[styles.nodeLine, { backgroundColor: color }]} /> : null}
      {next?.kind === 'walk' ? <DottedRail color={theme.color.muted} width={3} opacity={0.8} style={styles.nodeDots} /> : null}
      {next && next.kind !== 'ride' && next.kind !== 'walk' ? <DottedRail color={theme.color.muted} width={3} opacity={0.8} style={styles.nodeDotsLong} /> : null}
      <View style={[styles.dot, dot]} />
    </View>
  );
}

function Step({ step, next }: { step: StepView; next: StepView | undefined }) {
  const theme = useTheme();
  const body = { fontFamily: theme.font.body };
  const timeText = [styles.time, body, { color: theme.color.secondary }];
  const small: StyleProp<TextStyle> = [styles.small, body, { color: theme.color.secondary }];
  if (step.kind === 'walk') {
    return (
      <View style={styles.step}>
        <View style={styles.timeBox} />
        <View style={styles.rail}><DottedRail color={theme.color.muted} width={3} opacity={0.8} style={styles.fill} /></View>
        <View style={styles.stepBodyLine}>
          <View style={styles.smallRow}>
            <WalkIcon color={theme.color.secondary} size={13} />
            <Text style={small}>{step.text}</Text>
            <Text style={[small, styles.tabular]}>{` ${step.detail}`}</Text>
          </View>
          {step.turns.length > 0 ? (
            <View style={styles.turns}>
              {step.turns.map((turn, index) => <TurnLine key={index} turn={turn} icon={16} fontSize={tokens.text['12.5']} lineHeight={18} />)}
            </View>
          ) : null}
        </View>
      </View>
    );
  }
  if (step.kind === 'ride') {
    return (
      <View style={styles.step}>
        <View style={styles.timeBox} />
        <View style={styles.rail}><View style={[styles.rideLine, { backgroundColor: step.color }]} /></View>
        <View style={styles.stepBodyLine}>
          <View style={styles.rideHead}>
            {step.bus ? <BusChips chips={step.chips} /> : <LineChip color={step.color} ink={step.ink} bus={false}>{step.chip}</LineChip>}
            {step.toward !== null ? <Text style={[styles.toward, body, { color: theme.color.ink }]}>{step.toward}</Text> : null}
          </View>
          {step.info !== '' || step.live !== null ? (
            <View style={styles.smallRow}>
              {step.info !== '' ? <Text style={small}>{step.info}</Text> : null}
              {step.live !== null ? <Text style={[styles.small, styles.liveText, body, { color: theme.name === 'dark' ? sheetColors.liveDark : sheetColors.liveLight }]}>{step.live}</Text> : null}
            </View>
          ) : null}
        </View>
      </View>
    );
  }
  const dark = theme.name === 'dark';
  let dot: ViewStyle;
  if (step.kind === 'place' && step.at === 'start') dot = { backgroundColor: theme.color.syung, boxShadow: `inset 0 0 0 2px ${dark ? sheetColors.dotFromDark : theme.color.syungInk}` };
  else if (step.kind === 'place') dot = { backgroundColor: theme.color.syungInk, boxShadow: `inset 0 0 0 3px ${theme.color.syung}` };
  else dot = { backgroundColor: theme.color.control, boxShadow: `inset 0 0 0 3.5px ${step.color}` };
  return (
    <View style={styles.step}>
      <View style={styles.timeBox}><Text style={timeText}>{step.time}</Text></View>
      <NodeRail step={step} next={next} dot={dot} />
      <View style={styles.stepBodyNode}>
        <Text style={[styles.nodeName, body, { color: theme.color.ink }]}>{step.name}</Text>
        {step.kind === 'alight' && step.chips.length > 0 ? (
          <View style={styles.alightChips}>
            {step.chips.map((chip) => (
              <View key={chip.route} style={styles.alt}>
                <LineChip color={chip.color} ink={chip.ink} bus>{busLabel(chip.route)}</LineChip>
                <Text style={small}>{chip.where}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

// 펼칠 때 살짝 내려오며 나타난다(@keyframes js-in · jw-in)
export function FadeIn({ duration, style, children }: { duration: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) return;
    Animated.timing(shown, { toValue: 1, duration, easing: Easing.bezier(...tokens.ease.sheet), useNativeDriver: true }).start();
  }, [duration, reduced, shown]);
  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [-4, 0] });
  return <Animated.View style={[style, { opacity: shown, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

export function StepList({ steps }: { steps: StepView[] }) {
  return <FadeIn duration={tokens.duration[220]} style={styles.steps}>{steps.map((step, index) => <Step key={index} step={step} next={steps[index + 1]} />)}</FadeIn>;
}

// 웹 .jp .rg-go+.jp-ticket 의 color-mix(in srgb, var(--ink) 9%, var(--control)) — 두 #rrggbb 를 섞는다
function mixHex(ink: string, base: string, amount: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(1 + at * 2, 3 + at * 2), 16);
  return `#${[0, 1, 2].map(at => Math.round(channel(ink, at) * amount + channel(base, at) * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
}

// 펼친 카드의 단추 줄을 몸통 아래에 붙인다(웹 .jp.on .jp-go position:sticky bottom — 2026-12-02 사용자 「경로 상세 이 길로 출발 · 승차권 등록이 하단에만 — 웹처럼」).
// RN 에는 sticky 가 없어 시트 몸통 스크롤 값으로 직접 옮긴다: 카드 아래 끝(= 단추 줄 제자리 아래 끝)이 붙을 자리보다 밑이면 그만큼 위로,
// 단 카드 위 끝을 넘지는 않는다(sticky 가 담는 칸 밖으로 못 나가는 것과 같다). 자리는 카드 크기 · 몸통 안쪽 크기가 바뀔 때마다 다시 잰다
const BAR_PAD = tokens.space[3];   // 단추 줄 아래 안쪽 여백(styles.cardActsStuck paddingBottom)
// iOS 홈바 위 끝(화면 밑에서 8 · 굵기 5) — 홈바 자리(34)에서 이만큼 뺀 21 이 단추 아래 끝(홈바와 8 떨어짐).
// Android 는 아래 자리(3버튼 줄 48 · 제스처 손잡이 줄 24 남짓)가 통째로 내비 줄이라 빼지 않는다 — 빼면 단추가 내비 줄에 13 겹쳤다(2026-12-09)
const HOME_BAR_TOP = Platform.OS === 'ios' ? 13 : 0;
function useStickBottom(card: { current: ComponentRef<typeof View> | null }, enabled: boolean) {
  const scroll = useContext(SheetScrollContext);
  const [frame, setFrame] = useState<{ top: number; bottom: number } | null>(null);
  const [barHeight, setBarHeight] = useState(0);
  const content = scroll?.content ?? null;
  const measure = () => {
    if (!enabled || !content || !card.current) return;
    card.current.measureLayout(content, (_left, top, _width, height) => setFrame((before) => (before?.top === top && before.bottom === top + height ? before : { top, bottom: top + height })));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 몸통 크기(version)가 바뀔 때마다 다시 잰다
  useEffect(measure, [enabled, content, scroll?.version]);
  const maxUp = frame ? frame.bottom - frame.top - barHeight : 0;
  // 붙을 때 단추 아래 끝 ~ 몸통(화면) 아래 끝 = gap. 홈바 자리(endPad)를 비워 두지 않고 단추를 홈바 바로 위까지 내린다 —
  // 홈바는 단추 줄 바탕 위에 겹쳐 그려지고(iOS 흔한 방식) 단추만 홈바와 안 겹친다. 홈바가 없거나 키보드로 올라간 시트(endPad 18)는 단추 줄 아래 여백 그대로.
  // Android 는 HOME_BAR_TOP 0 · endPad 가 내비 줄 + 18 이라 단추가 늘 내비 줄 위 18 에 선다(키보드로 올라간 시트도 endPad 18 그대로).
  // (2026-12-02 사용자 「밑에 짤려보이는 부분 너무 비는데?」 → 「밑에까지 꽉 채워줄순없나?」 — 전에는 단추 아래로 반투명 12 + 덮개 34 의 빈 띠)
  const endPad = scroll?.endPad ?? 0;
  const gap = Math.max(BAR_PAD, endPad - HOME_BAR_TOP);
  // 단추 줄(아래 여백 포함) 아래 끝이 붙을 자리 = 보이는 몸통 높이 − gap + BAR_PAD. 시트 높이를 끄는 동안에도 장면마다 따라간다
  const scrollY = scroll?.scrollY, viewport = scroll?.viewport;   // 화면 요소(content)가 UI 스레드로 딸려 가지 않게 쓰는 값만 꺼낸다
  const shift = useAnimatedStyle(() => {
    if (!scrollY || !viewport || !frame || maxUp <= 0) return { transform: [{ translateY: 0 }] };
    const over = frame.bottom - scrollY.get() - (viewport.get() - gap + BAR_PAD);
    return { transform: [{ translateY: -Math.min(maxUp, Math.max(0, over)) }] };
  });
  // 붙은 단추 줄 아래 끝 ~ 몸통 아래 끝(lift = gap − BAR_PAD) 띠에도 단추 줄 뒤 흐림(흐림 + 바탕 50%)을 한 장으로 이어 깐다 —
  // 그 아래로 카드 글이 흐리게 비쳐 보이게(2026-12-02 사용자 「흐리게 보여지는 부분을 아래 꽉 채워달라」 · 전에는 카드 바탕색 덮개).
  // 흐림을 두 장으로 나누면 이음매에 줄이 보여 단추 줄 뒤 흐림 칸(StickFade)을 lift 만큼 아래로 늘리고, 카드 끝이 보일 때 카드 밖으로
  // 비어져 나오는 몫은 펼친 카드가 잘라 낸다(styles.cardOn overflow hidden — 카드 아래 둥근 모서리도 그 자름이 맡는다)
  const lift = gap - BAR_PAD;
  return { shift, lift, barHeight, measure, measureBar: (event: { nativeEvent: { layout: { height: number } } }) => setBarHeight(event.nativeEvent.layout.height) };
}

// 붙은 단추 줄 뒤 바탕(웹 .jp.on .jp-go): control 50% + blur(2px) 를 위 40px 동안 투명 → .35(16) → .8(30) → 불투명(40)으로 마스크한 것.
// 앱은 마스크(MaskedView · 알파 그라디언트) 안에 흐림(BlurView) + 바탕 50% 를 겹쳐 같게 그린다.
// 흐림은 iOS 만 — Android 의 expo-blur 는 experimentalBlurMethod 를 켜야 흐려지는데 성능 부담이 커서 켜지 않는다(2026-12-02 아테나 결정 · 바탕 50% 만)
// masked-view 0.3.2 의 타입 선언(NativeMethods 섞은 클래스)이 지금 TS 에서 JSX 부품으로 안 읽혀, 같은 props 모양으로만 좁혀 쓴다(실행은 그대로)
export const MaskedView = MaskedViewClass as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;
const STICK_BLUR = 12;   // expo-blur intensity — 웹 blur(2px)와 시뮬레이터에서 눈으로 맞춘 값(수치가 같은 단위가 아니다)
// below = 단추 줄 아래 끝 밖으로 더 까는 높이(홈바 자리 띠) — 마스크는 위 40 만 흐려지니 늘어난 몫은 불투명 쪽 그대로
function StickFade({ color, height, below }: { color: string; height: number; below: number }) {
  if (height <= 40) return null;
  const at = (px: number) => px / (height + below);
  const mask = (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <LinearGradient id="jpGoMask" x1="0" y1="0" x2="0" y2="1">
          <Stop offset={0} stopColor="#000" stopOpacity={0} />
          <Stop offset={at(16)} stopColor="#000" stopOpacity={0.35} />
          <Stop offset={at(30)} stopColor="#000" stopOpacity={0.8} />
          <Stop offset={at(40)} stopColor="#000" stopOpacity={1} />
          <Stop offset={1} stopColor="#000" stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width="100%" height="100%" fill="url(#jpGoMask)" />
    </Svg>
  );
  return (
    <MaskedView style={[StyleSheet.absoluteFill, { bottom: -below }]} pointerEvents="none" maskElement={mask}>
      {Platform.OS === 'ios' ? <BlurView style={StyleSheet.absoluteFill} intensity={STICK_BLUR} tint="default" /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.5 }]} />
    </MaskedView>
  );
}

// 펼친 카드 맨 아래 한 줄(웹 route_card .jp-go): 「이 길로 출발」(타고 가기 · 넓게) · 「승차권 등록」(옆 회색). 단추가 없으면 그 칸이 빠진다
interface RouteCardProps { plan: PlanView; on: boolean; onPick(): void; note?: string | undefined; onGo?: (() => void) | undefined; onTicket?: (() => void) | undefined }
export function RouteCard({ plan, on, onPick, note, onGo, onTicket }: RouteCardProps) {
  const theme = useTheme();
  const dark = theme.name === 'dark';
  const card = useRef<ComponentRef<typeof View>>(null);
  const stick = useStickBottom(card, on && !!(onGo || onTicket));
  const minutes = <Text style={styles.minUnit}>{t('unit.minAfter')}</Text>;
  return (
    // 펼친 카드는 안의 칩 단추를 스크린리더가 찾아가도록 묶지 않는다
    <Pressable accessible={!on} accessibilityRole="button" accessibilityLabel={plan.aria} accessibilityState={{ expanded: on }} onPress={onPick} ref={card} onLayout={stick.measure} style={[styles.card, on ? [styles.cardOn, { backgroundColor: theme.color.control }] : null]}>
      <View style={styles.cardTop}>
        <Text style={[styles.min, { color: theme.color.ink, fontFamily: theme.font.round }]}>
          {plan.duration.hours !== null ? <>{plan.duration.hours}<Text style={styles.minUnit}>{t('unit.hourAfter')}</Text>{` ${plan.duration.minutes}`}{minutes}</> : <>{plan.duration.minutes}{minutes}</>}
        </Text>
        <Text style={[styles.arrive, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{plan.arrive}</Text>
        {plan.tags.length ? (
          <View style={styles.tags}>
            {plan.tags.map((name) => (
              <View key={name} style={[styles.tag, plan.tags.length > 1 ? styles.tagTight : null, { backgroundColor: dark ? sheetColors.tagDarkBg : theme.color.syungSoft }]}>
                <Text style={[styles.tagText, { color: dark ? theme.color.syung : sheetColors.tagInk, fontFamily: theme.font.body }]}>{name}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
      <Track segs={plan.track} />
      {on ? (
        <View style={styles.meta}>
          <Text style={[styles.metaText, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{plan.meta}</Text>
          {plan.live ? <Live /> : null}
        </View>
      ) : null}
      {on ? <StepList steps={plan.steps} /> : null}
      {on && note ? <Text accessibilityLiveRegion="polite" style={[styles.cardNote, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{note}</Text> : null}
      {on && (onGo || onTicket) ? (
        <Reanimated.View onLayout={stick.measureBar} style={[styles.cardActs, styles.cardActsStuck, stick.shift]}>
          <StickFade color={theme.color.control} height={stick.barHeight} below={stick.lift} />
          {onGo ? (
            <Pressable accessibilityRole="button" onPress={onGo} style={({ pressed }) => [styles.cardAct, styles.cardGo, { backgroundColor: theme.color.syung }, pressed && styles.cardActPressed]}>
              <Text {...ONE_LINE} style={[styles.cardActText, { color: theme.color.syungInk, fontFamily: theme.font.round }]}>{t('journey.go')}</Text>
            </Pressable>
          ) : null}
          {onTicket ? (
            <Pressable accessibilityRole="button" onPress={onTicket}
              style={({ pressed }) => [styles.cardAct, { backgroundColor: onGo ? mixHex(theme.color.ink, theme.color.control, 0.09) : theme.color.syung }, pressed && styles.cardActPressed]}>
              <Text {...ONE_LINE} style={[styles.cardActText, { color: onGo ? theme.color.ink : theme.color.syungInk, fontFamily: theme.font.round }]}>{t('journey.saveTicket')}</Text>
            </Pressable>
          ) : null}
        </Reanimated.View>
      ) : null}
    </Pressable>
  );
}

function Live() {
  const theme = useTheme();
  const color = theme.name === 'dark' ? sheetColors.liveDark : sheetColors.liveLight;
  return (
    <View style={styles.live}>
      <View style={[styles.liveDot, { backgroundColor: color, boxShadow: `0 0 0 3px ${color}38` }]} />
      <Text style={[styles.liveLabel, { color, fontFamily: theme.font.body }]}>{t('journey.live')}</Text>
    </View>
  );
}

const RUN_WIDTH = 34;
const RUN_START = -40;
const RUN_EASE = [0.65, 0, 0.35, 1] as const;   // cubic-bezier(.65,0,.35,1)

// 첫 줄을 달리는 열차(.jsk-run): 뒤로 속도선 셋
export function Runner() {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [run] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced || !width) return undefined;
    const loop = Animated.loop(Animated.timing(run, { toValue: 1, duration: 1600, easing: Easing.bezier(...RUN_EASE), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [reduced, run, width]);
  const moving = {
    opacity: run.interpolate({ inputRange: [0, 0.12, 0.88, 1], outputRange: [0, 1, 1, 0] }),
    transform: [{ translateX: run.interpolate({ inputRange: [0, 1], outputRange: [RUN_START, width + 4] }) }],
  };
  const still = { transform: [{ translateX: width / 2 - RUN_WIDTH / 2 }] };
  const speed = { backgroundColor: theme.color.syung };
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View style={[styles.run, reduced ? still : moving]}>
        <View style={styles.speedLines}>
          <View style={[styles.speedLine, styles.speedFirst, speed]} />
          <View style={[styles.speedLine, styles.speedSecond, speed]} />
          <View style={[styles.speedLine, styles.speedThird, speed]} />
        </View>
        <View style={[styles.runBody, { backgroundColor: theme.color.syung }]}>
          <View style={[styles.runWindow, { backgroundColor: theme.color.syungInk }]} />
        </View>
      </Animated.View>
    </View>
  );
}

const LOADING_ROWS = [
  { opacity: 1, min: '38%' },
  { opacity: 0.7, min: '30%' },
  { opacity: 0.45, min: '34%' },
] as const;

export function RouteLoading() {
  const theme = useTheme();
  const bone = { backgroundColor: theme.color.control };
  return (
    <View style={styles.loading} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {LOADING_ROWS.map((row, index) => (
        <View key={row.min} style={[styles.bone, { opacity: row.opacity }, index ? { borderTopWidth: 1, borderTopColor: theme.color.rule } : null]}>
          <View style={[styles.boneMin, bone, { width: row.min }]} />
          <View style={[styles.boneTrack, bone]}>{index === 0 ? <Runner /> : null}</View>
          <View style={[styles.boneMeta, bone]} />
        </View>
      ))}
    </View>
  );
}

export interface SegmentItem { id: string; name: string; count?: number; pressed: boolean }

// 세그먼트 탭. place: 놓인 자리(.jkinds 넘치면 옆으로 밀기 · .jw-day)
export function Segmented({ label, place, items, onPick }: { label: string; place: 'kinds' | 'day'; items: SegmentItem[]; onPick(id: string): void }) {
  const theme = useTheme();
  const kinds = place === 'kinds';
  const row = (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[styles.segmented, kinds ? styles.kindsRow : null, { backgroundColor: kinds ? theme.color.control : theme.color.paper }]}>
      {items.map((item) => {
        const ink = item.pressed ? theme.color.syungInk : theme.color.secondary;
        return (
          <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: item.pressed }} onPress={() => onPick(item.id)}
            style={[kinds ? styles.kindButton : styles.dayButton, item.pressed ? { backgroundColor: theme.color.syung } : null]}>
            <Text style={[kinds ? styles.kindText : styles.dayText, { color: ink, fontFamily: theme.font.body }]}>
              {item.name}
              {item.count !== undefined ? <Text style={{ opacity: item.pressed ? 0.8 : 0.55 }}>{` ${item.count}`}</Text> : null}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
  if (!kinds) return <View style={styles.dayBox}>{row}</View>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.kindsBox} contentContainerStyle={styles.kindsContent} keyboardShouldPersistTaps="handled">{row}</ScrollView>;
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 24 },
  trackSmall: { height: 18 },
  segWait: { minWidth: 3, height: 4, borderRadius: tokens.radius.pill },
  segWalk: { minWidth: 6, height: 4, opacity: 0.9, overflow: 'hidden' },
  segRide: { minWidth: 10, height: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, overflow: 'hidden', borderRadius: tokens.radius[7], boxShadow: 'inset 0 -2px 0 rgba(0,0,0,.14)' },
  segRideSmall: { borderRadius: tokens.radius[5] },
  segText: { fontSize: tokens.text['11.5'], fontWeight: tokens.weight.extrabold, letterSpacing: -0.115 },
  segTextSmall: { fontSize: tokens.text['10.5'], letterSpacing: -0.105 },
  card: { gap: 7, paddingTop: 13, paddingHorizontal: tokens.space[3], paddingBottom: tokens.space[3], marginHorizontal: -tokens.space[3], borderRadius: tokens.radius[16] },
  // 펼친 카드는 둥근 모서리 밖을 자른다 — 붙은 단추 줄 흐림이 아래로 늘어난 몫(StickFade below)이 카드 끝에서 밖으로 비어져 나오지 않게
  cardOn: { overflow: 'hidden' },
  // 웹 .jp-top(실측 높이 26). 이름표 묶음이 한 줄에 다 못 들면(이름표 셋 · 좁은 화면) 묶음째 아랫줄 오른쪽으로 내려간다 — 시간 · 시각은 꺾이지 않는다
  cardTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: tokens.space[2], rowGap: 6, minWidth: 0, minHeight: 26 },
  min: { flexShrink: 0, fontSize: tokens.text[26], lineHeight: 26, letterSpacing: -0.26, fontVariant: ['tabular-nums'] },
  minUnit: { fontSize: tokens.text[15] },
  arrive: { flexShrink: 0, fontSize: tokens.text[14], fontWeight: tokens.weight.bold, fontVariant: ['tabular-nums'] },
  // 웹 .jp-tags(사이 3) · 여럿이면 알약 좌우 여백을 줄여 셋까지 한 줄(.jp-tag:not(:only-child) 3px 6px)
  tags: { marginLeft: 'auto', alignSelf: 'center', flexShrink: 0, flexDirection: 'row', gap: 3 },
  tag: { paddingVertical: 3, paddingHorizontal: 9, borderRadius: tokens.radius.pill },
  tagTight: { paddingHorizontal: 6 },
  tagText: { fontSize: tokens.text['11.5'], fontWeight: tokens.weight.bold },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: tokens.text['12.5'], fontVariant: ['tabular-nums'] },
  live: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[1], marginLeft: 'auto' },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveLabel: { fontSize: tokens.text['11.5'], fontWeight: tokens.weight.bold },
  steps: { marginTop: 6, marginBottom: 2 },
  // 웹 .jp-note(14 / 20 · secondary · 위 8) · .jp-go(한 줄 · 사이 8 · 위 8) · .jp-go .rg-go(flex-grow 1.6) · 단추 46 높이 · 알약 · 16 둥근 글씨
  cardNote: { marginTop: tokens.space[2] - 7, fontSize: tokens.text[14], lineHeight: 20 },
  cardActs: { flexDirection: 'row', gap: tokens.space[2], marginTop: tokens.space[2] - 7 },
  // 웹 .jp.on .jp-go: margin (space-2 − 32) −12 −12 · padding 40 space-3 space-3 · 아래 모서리 16 은 펼친 카드의 자름(cardOn)이 맡는다(붙으면 흐림이 화면 끝까지 이어져 모서리를 두지 않는다)
  cardActsStuck: { zIndex: 1, marginTop: tokens.space[2] - 32, marginHorizontal: -tokens.space[3], marginBottom: -tokens.space[3], paddingTop: 40, paddingHorizontal: tokens.space[3], paddingBottom: BAR_PAD },
  cardAct: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius.pill },
  cardGo: { flexGrow: 1.6 },
  cardActPressed: { opacity: 0.85 },
  cardActText: { fontSize: tokens.text[16] },
  step: { flexDirection: 'row', columnGap: 10 },
  timeBox: { width: 40 },
  time: { paddingTop: 1, textAlign: 'right', fontSize: tokens.text['12.5'], fontWeight: tokens.weight.bold, fontVariant: ['tabular-nums'] },
  rail: { width: 16, alignItems: 'center' },
  fill: { flex: 1 },
  rideLine: { flex: 1, width: 5, marginBottom: -2 },
  nodeLine: { position: 'absolute', top: 12, bottom: 0, width: 5 },
  nodeDots: { position: 'absolute', top: 12, bottom: 0 },
  nodeDotsLong: { position: 'absolute', top: 12, bottom: -2 },
  dot: { zIndex: 1, width: 14, height: 14, marginTop: 2, borderRadius: 7 },
  stepBodyNode: { flex: 1, minWidth: 0, paddingBottom: 10 },
  stepBodyLine: { flex: 1, minWidth: 0, paddingTop: 1, paddingBottom: tokens.space[3] },
  nodeName: { fontSize: tokens.text['14.5'], lineHeight: 20, fontWeight: tokens.weight.bold },
  turns: { marginTop: 4, marginBottom: 6, gap: 3 },
  smallRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  small: { fontSize: tokens.text[12], lineHeight: 17 },
  tabular: { fontVariant: ['tabular-nums'] },
  liveText: { fontWeight: tokens.weight.bold },
  rideHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 2 },
  toward: { fontSize: tokens.text['13.5'], fontWeight: tokens.weight.semibold },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 2, paddingHorizontal: tokens.space[2], borderRadius: tokens.radius[7] },
  chipText: { fontSize: tokens.text[12], fontWeight: tokens.weight.extrabold },
  chipSide: { marginLeft: 3, paddingHorizontal: 5, borderRadius: tokens.radius.pill, backgroundColor: sheetColors.sideChip },
  chipSideText: { fontSize: tokens.text['10.5'], fontWeight: tokens.weight.bold },
  more: { fontSize: tokens.text['13.5'], fontWeight: tokens.weight.bold, textDecorationLine: 'underline' },
  sideNote: { width: '100%', marginTop: 2, fontSize: tokens.text[12] },
  alightChips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  alt: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[1], marginRight: 6 },
  loading: { marginTop: 2 },
  bone: { gap: 9, paddingTop: 14, paddingBottom: 13 },
  boneMin: { height: 18, borderRadius: tokens.radius[7] },
  boneTrack: { height: 24, overflow: 'hidden', borderRadius: tokens.radius[7] },
  boneMeta: { height: 11, width: '56%', borderRadius: tokens.radius[7] },
  run: { position: 'absolute', top: 3, left: 0, width: RUN_WIDTH, height: 18 },
  runBody: { flex: 1, borderRadius: tokens.radius[6], boxShadow: '0 1px 0 rgba(20,20,20,.25)' },
  runWindow: { position: 'absolute', right: 5, top: 5, width: 8, height: 8, borderRadius: 4 },
  speedLines: { position: 'absolute', right: RUN_WIDTH + 3, top: 4, width: 26, height: 10, alignItems: 'flex-end', justifyContent: 'space-between', opacity: 0.8 },
  speedLine: { height: 2 },
  speedFirst: { width: '60%' },
  speedSecond: { width: '100%' },
  speedThird: { width: '45%' },
  segmented: { flexDirection: 'row', padding: 3, borderRadius: tokens.radius.pill },
  kindsBox: { flexGrow: 0 },   // 웹 .jkinds 는 부모가 블록이라 칸이 적어도 폭을 가득 채운다
  kindsContent: { flexGrow: 1 },
  kindsRow: { flexGrow: 1 },
  dayBox: { alignItems: 'center' },
  kindButton: { paddingVertical: 6, paddingHorizontal: tokens.space[3], borderRadius: tokens.radius.pill },
  kindText: { fontSize: tokens.text[13], fontWeight: tokens.weight.bold },
  dayButton: { paddingVertical: 7, paddingHorizontal: 18, borderRadius: tokens.radius.pill },
  dayText: { fontSize: tokens.text['13.5'], fontWeight: tokens.weight.bold },
});
