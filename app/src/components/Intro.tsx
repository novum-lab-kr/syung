// 움직이는 인트로 「역 이름판」(←9 확정 sign10 — 시안 소스 plans 의 .shots/intro3/fable/src/sign10.html 을 그대로 옮겼다. 숫자는 시안 390×844 의 px).
// 종이색 덮개 위에 노란 띠가 그어지고 → 천장에서 이름판(로고 + 「ㅅ슈슝~」)이 내려와 서고 → 띠 위로 작은 열차가 달리고(= 받는 중 표시) → 승강장에서 넷이 뚜벅뚜벅 오간다.
// 띠 밑 왼쪽 「◀ 집」 은 고정, 오른쪽 다음역은 ▶ 는 제자리 · 글자만 1.2초마다 아래에서 위로 밀려 올라오며 바뀐다(시작은 무작위).
// 다 받으면(`ready`) 넷이 멈춰 왼쪽부터 폴짝 → 0.3초 뒤 덮개가 띠에서 위아래로 갈라지며 지도가 드러난다(0.5초).
// 들어오기는 가장 빨라도 1.1초. 지도가 늦으면 뜰 때까지 마지막 장면(열차 · 걷는 넷 · 다음역 글자 바뀜)을 이어 돌리고, 켠 지 10초(WAIT_MAX_MS)가 넘으면 그때만 걷는다 — 그 뒤는 index 의 작은 덮개(2026-11-30 사용자 결정 · 앞서는 +2초 상한).
// 움직임 줄이기를 켠 기기는 다 선 그림을 그대로 보이다가 흐려지며 걷힌다.
import { t } from '../i18n/t';
import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { useTheme } from '../theme/useTheme';

// ── 시간(ms)
const ENTER_MS = 1100;       // 들어오는 움직임 전체
const WAIT_MAX_MS = 10000;   // 켠 때부터 지도를 기다리는 상한(이때 나가기 시작)
const HOLD_MAX_MS = WAIT_MAX_MS - ENTER_MS;   // 들어온 뒤 더 기다리는 상한
const HOP_LEAD = 300;        // 멈춰 폴짝 → 나가기 사이
const LEAVE_MS = 500;
const STOP_MIN = ENTER_MS - HOP_LEAD;                 // 가장 빨리 멈추는 때
const STOP_MAX = ENTER_MS + HOLD_MAX_MS - HOP_LEAD;   // 못 받아도 멈추는 때
const RUN_MAX = ENTER_MS + HOLD_MAX_MS;               // 열차가 달리는 가장 긴 시간
const LAP = 900;             // 열차가 띠를 한 번 지나는 시간
const TRAIN_FROM = 460;
const NEXT_FROM = 540;       // 다음역이 처음 나타나는 때
const NEXT_TURN = 1200;      // 다음역이 바뀌는 간격
const NEXT_SLIDE = 320;      // 글자가 밀려 올라오는 시간
const SIDE_FOLD = 84;        // 「◀ 집」 · ▶ 가 세로로 펴지는 시간
const WORD_FROM = 520;       // 「ㅅ슈슝~」 첫 글자가 날아오기 시작하는 때
const WORD_STEP = (1000 / 60) * 4;
const WORD_FLY = 200;
const WORD_SETTLE = 100;
const HOP = 300;             // 폴짝 한 번
const HOP_STEP = 70;         // 폴짝 차례 간격
const SETTLE = 90;           // 걸음이 가라앉는 시간

// ── 자리(px · 띠 높이 CY 기준)
const DESIGN_WIDE = 390;
const DESIGN_TALL = 844;
const BAND_AT = 392;         // 시안에서 띠의 높이
const CEIL_UP = 254;         // 띠에서 천장 아랫면까지
const FLOOR_DOWN = 276;      // 띠에서 승강장 안전선까지
const BAND = 14;
const BOARD_WIDE = 137;      // 이름판(먹선 5 포함)
const BOARD_TALL = 93;
const ROD_AT = 40;
const LOGO = 96;
const LOGO_UP = 18;
const LOGO_SCALE = 0.3;
const WORD_SIZE = 26;
const WORD_LINE = 32;
const WORD_BASE = 29;        // 띠에서 「ㅅ슈슝~」 밑줄까지
const WORD_DIST = 60;
const SIDE_SIZE = 19;
const SIDE_LINE = 25;
const SIDE_BASE = 52;        // 띠에서 양 끝 글자 밑줄까지
const SIDE_EDGE = 26;        // 화면 끝에서 글자 바깥 끝까지
const SLIDE_TOP = 19;        // 글자 칸: 밑줄 위 19 ~ 아래 6px
const SLIDE_TALL = 25;
const SIDE_MID = 7;           // 세모 가운데 = 밑줄 위 7px(세로로 펴지는 축도 여기)
const PREV_ARROW = { wide: 11.5, tall: 14 };   // ◀ ▶ 는 글자가 아니라 세모로 그린다(글자로 쓰면 기기 대체 글꼴로 바뀌어 줄이 2~3px 내려앉는다 — 2026-11-30 시뮬레이터에서 봄). 크기는 시안에서 잰 값
const NEXT_ARROW = { wide: 14, tall: 15.5 };
const ARROW_GAP = 8;         // 글자와 세모 사이
const FRIEND = 72;
const WALK_RANGE = 20;       // 오가는 폭(±)
const STRIDE = 22;
const STEP_LIFT = 3.5;
const STEP_SWING = 1.6;
const STEP_BOUNCE = 2.4;
const STEP_TILT = 5;
const CAR = { wide: 40, tall: 24, gap: 4, nose: 12, round: 7, lamp: 4.5 };
const TRAIN_LENGTH = CAR.wide * 3 + CAR.gap * 2;

// 주아는 윗머리 0.8 · 아랫꼬리 0.2(글꼴 파일 값) — 줄 높이 안에서 밑줄이 놓이는 자리
const baseOf = (size: number, line: number) => (line - size) / 2 + size * 0.8;

const PREV = t('intro.home');
// 다음역 후보(2026-11-30 사용자 확정 열두 개 · 실제 회사 · 학교 · 상호 이름 없음)
const NEXTS = [t('intro.where'), t('intro.office'), t('intro.school'), t('intro.academy'), t('intro.exhibition'), t('intro.concert'), t('intro.food'), t('intro.meetup'), t('intro.park'), t('intro.hanRiver'), t('intro.friend'), t('intro.market')];
const WORD = ['ㅅ', '슈', '슝', '~'];

// 걷는 넷(왼쪽부터): feet = 그림에서 발끝 줄 · shade = 바닥 그림자 반폭 · face = 그림이 보는 쪽 · at = 선 자리 · period = 한 번 오가는 시간 · phase = 처음 선 자리
interface Walker { key: string; body: ImageSourcePropType; near: ImageSourcePropType; far: ImageSourcePropType; feet: number; shade: number; face: 1 | -1; at: number; period: number; phase: number }
const WALKERS: Walker[] = [
  { key: 'builder', body: require('../../assets/intro/builder-body.png'), near: require('../../assets/intro/builder-near.png'), far: require('../../assets/intro/builder-far.png'), feet: 399 / 440, shade: 24, face: 1, at: 66, period: 2400, phase: 0.1 },
  { key: 'seonbi', body: require('../../assets/intro/seonbi-body.png'), near: require('../../assets/intro/seonbi-near.png'), far: require('../../assets/intro/seonbi-far.png'), feet: 398 / 440, shade: 24, face: 1, at: 152, period: 2900, phase: 0.62 },
  { key: 'sprout', body: require('../../assets/intro/sprout-body.png'), near: require('../../assets/intro/sprout-near.png'), far: require('../../assets/intro/sprout-far.png'), feet: 397 / 440, shade: 23, face: -1, at: 238, period: 2100, phase: 0.35 },
  { key: 'visitor', body: require('../../assets/intro/visitor-body.png'), near: require('../../assets/intro/visitor-near.png'), far: require('../../assets/intro/visitor-far.png'), feet: 371 / 440, shade: 18, face: -1, at: 324, period: 2600, phase: 0.85 },
];

// ── 곡선(시안과 같은 식)
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const span = (time: number, from: number, to: number) => clamp((time - from) / (to - from));
const outCubic = (value: number) => 1 - (1 - value) ** 3;
const inCubic = (value: number) => value ** 3;
const inOut = (value: number) => (value < 0.5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2);
const back = (value: number) => 1 + 2.9 * (value - 1) ** 3 + 1.9 * (value - 1) ** 2;
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
// 키프레임 사이를 부드럽게 잇는다: [[때, 값], …]
function keyed(time: number, keys: [number, number][]): number {
  let [before, from] = keys[0] ?? [0, 0];
  if (time <= before) return from;
  for (const [at, value] of keys) {
    if (time <= at && at > before) return mix(from, value, inOut((time - before) / (at - before)));
    before = at; from = value;
  }
  return from;
}
// 0 → 1 → 0 → −1 → 0 세모 물결(오가는 자리)과 그때 가는 쪽
const part = (turn: number) => ((turn % 1) + 1) % 1;
const wave = (turn: number) => { const at = part(turn); if (at < 0.25) return at * 4; return at < 0.75 ? 2 - at * 4 : at * 4 - 4; };
const heading = (turn: number) => { const at = part(turn); return at < 0.25 || at >= 0.75 ? 1 : -1; };

// 시간의 함수를 표본으로 떠 Animated 가 따라가게 한다(native driver 는 식을 못 돌린다)
interface Curve { inputRange: number[]; outputRange: number[]; extrapolate: 'clamp' }
function curve(from: number, to: number, step: number, value: (time: number) => number): Curve {
  const inputRange: number[] = [];
  const outputRange: number[] = [];
  for (let time = from; time < to; time += step) { inputRange.push(time); outputRange.push(value(time)); }
  inputRange.push(to); outputRange.push(value(to));
  return { inputRange, outputRange, extrapolate: 'clamp' };
}
const degrees = (source: Curve) => ({ ...source, outputRange: source.outputRange.map((value) => `${value}deg`) });

// 들어오기(enter 값 = 흐른 ms)
const REACH = curve(40, 420, 20, (time) => Math.max(0.001, outCubic(span(time, 40, 420))));               // 띠가 그어짐
const ROD_DROP = curve(60, 380, 20, (time) => Math.max(0.001, outCubic(span(time, 60, 380))));
const ROD_SEEN = curve(60, 70, 10, (time) => span(time, 60, 70));
const ROOM_SEEN = curve(120, 400, 280, (time) => span(time, 120, 400));                   // 천장 · 승강장
const BOARD_STAND = curve(300, 640, 10, (time) => Math.max(0.001, back(span(time, 300, 640))));
const BOARD_SEEN = curve(300, 380, 80, (time) => span(time, 300, 380));
const LOGO_SHRINK = curve(300, 600, 15, (time) => inOut(span(time, 300, 600)));
const PREV_FOLD = curve(560, 560 + SIDE_FOLD, 12, (time) => Math.max(0.02, outCubic(span(time, 560, 560 + SIDE_FOLD))));
const ARROW_FOLD = curve(NEXT_FROM, NEXT_FROM + SIDE_FOLD, 12, (time) => Math.max(0.02, outCubic(span(time, NEXT_FROM, NEXT_FROM + SIDE_FOLD))));
const seenFrom = (from: number): Curve => ({ inputRange: [from - 1, from], outputRange: [0, 1], extrapolate: 'clamp' });
// 「ㅅ슈슝~」 글자 하나: 왼쪽에서 가로로 늘어난 채 살짝 떠서 날아와, 닿으면 세로로 통 튀었다가 제자리
const LETTERS = WORD.map((char, order) => {
  const from = WORD_FROM + order * WORD_STEP;
  const rest = WORD_FLY + WORD_SETTLE;
  const local = (value: (at: number) => number) => curve(from, from + rest, 10, (time) => value(time - from));
  return {
    char,
    shift: local((at) => -(1 - outCubic(span(at, 0, WORD_FLY))) * WORD_DIST),
    lift: local((at) => -Math.sin(span(at, 0, WORD_FLY) * Math.PI) * 8),
    wide: local((at) => keyed(at, [[0, 1.3], [WORD_FLY * 0.6, 1.18], [WORD_FLY, 0.9], [WORD_FLY + WORD_SETTLE * 0.5, 1.06], [rest, 1]])),
    tall: local((at) => keyed(at, [[0, 0.8], [WORD_FLY * 0.6, 0.88], [WORD_FLY, 1.14], [WORD_FLY + WORD_SETTLE * 0.5, 0.97], [rest, 1]])),
    tilt: degrees(local((at) => keyed(at, [[0, -25], [WORD_FLY * 0.7, 8], [rest, 0]]))),
    seen: local((at) => span(at, 0, 50)),
  };
});

// 열차(run 값 = 흐른 ms): LAP 마다 왼쪽 밖 → 오른쪽 밖(0 ~ 1 톱니)
const lapAt = (time: number) => (time > TRAIN_FROM ? ((time - TRAIN_FROM) / LAP) % 1 : 0);
const LAPS = (() => {
  const inputRange = [0, TRAIN_FROM];
  const outputRange = [0, 0];
  for (let end = TRAIN_FROM + LAP; end < RUN_MAX + LAP; end += LAP) { inputRange.push(end - 0.01, end); outputRange.push(1, 0); }
  return { inputRange, outputRange, extrapolate: 'clamp' as const };
})();
// 이름판은 열차가 밑을 지날 때마다 살짝 흔들린다
const SWAY = degrees(curve(TRAIN_FROM, RUN_MAX, 30, (time) => Math.sin((lapAt(time) - 0.3) * Math.PI * 2) * 0.4 * span(time, TRAIN_FROM, TRAIN_FROM + 400)));

// 걷기(walk 값 = 흐른 ms · 다 받으면 멈춘다)
const WALKS = WALKERS.map((walker, order) => {
  const from = 120 + order * 50;
  const walkFrom = from + 200;
  const cycleOf = (time: number) => (Math.max(0, time - walkFrom) * ((4 * WALK_RANGE) / walker.period) / STRIDE) * Math.PI * 2;
  const turnOf = (time: number) => walker.phase + Math.max(0, time - walkFrom) / walker.period;
  const stepping = (time: number) => span(time, walkFrom, walkFrom + 80);
  const walked = (value: (time: number) => number) => curve(0, STOP_MAX, 20, value);
  return {
    from,
    posX: walked((time) => wave(turnOf(time)) * WALK_RANGE),
    flip: walked((time) => heading(turnOf(time)) * walker.face),          // 그림이 보는 쪽과 가는 쪽이 다르면 좌우로 뒤집는다
    tilt: walked((time) => Math.sin(cycleOf(time)) * STEP_TILT * stepping(time) * heading(turnOf(time)) * walker.face),
    bounce: walked((time) => -Math.abs(Math.sin(cycleOf(time))) * STEP_BOUNCE * stepping(time)),
    // 다리 둘이 번갈아: 드는 발은 위로 · 앞으로, 디딘 발은 뒤로 밀린다
    nearX: walked((time) => Math.cos(cycleOf(time)) * STEP_SWING * stepping(time) * walker.face),
    nearY: walked((time) => -Math.max(0, Math.sin(cycleOf(time))) * STEP_LIFT * stepping(time)),
    farX: walked((time) => -Math.cos(cycleOf(time)) * STEP_SWING * stepping(time) * walker.face),
    farY: walked((time) => -Math.max(0, -Math.sin(cycleOf(time))) * STEP_LIFT * stepping(time)),
    grow: curve(from, from + 200, 10, (time) => Math.max(0.001, back(span(time, from, from + 200)))),
    seen: curve(from, from + 80, 80, (time) => span(time, from, from + 80)),
  };
});
// 폴짝(hop 값 0 ~ 1): 움츠림 → 떠오름 → 닿으며 눌림. 몸만 뜨고 그림자는 바닥에 남아 작아진다
const airOf = (at: number) => Math.sin(span(at, 0.22, 0.8) * Math.PI);
const squashOf = (at: number) => keyed(at, [[0, 1], [0.22, 0.88], [0.34, 1.06], [0.8, 1.04], [0.9, 0.9], [1, 1]]);
const HOP_UP = curve(0, 1, 0.04, (at) => -airOf(at) * 16);
const HOP_WIDE = curve(0, 1, 0.04, (at) => 2 - squashOf(at));
const HOP_TALL = curve(0, 1, 0.04, squashOf);
const HOP_SHADE = curve(0, 1, 0.04, (at) => 1 - airOf(at) * 0.3);
const HOP_DIM = curve(0, 1, 0.04, (at) => 0.2 - airOf(at) * 0.08);

// 나가기(leave 값 0 ~ 1): 덮개가 띠에서 위아래로 갈라진다
const SPLIT = curve(0, 1, 0.04, (out) => inOut(span(out, 0.24, 1)));

function makeValues() {
  return {
    enter: new Animated.Value(0),
    run: new Animated.Value(0),
    walk: new Animated.Value(0),
    keep: new Animated.Value(1),      // 걸음 세기(멈추면 0 으로 가라앉는다)
    hops: WALKERS.map(() => new Animated.Value(0)),
    leave: new Animated.Value(0),
    fade: new Animated.Value(1),      // 움직임 줄이기: 흐려지며 걷힘
    slots: [new Animated.Value(1), new Animated.Value(-1)] as const,   // 다음역 글자 두 칸: 1 = 칸 아래 · 0 = 제자리 · −1 = 칸 위
  };
}
type Values = ReturnType<typeof makeValues>;
const linear = (value: Animated.Value, toValue: number, duration: number) => Animated.timing(value, { toValue, duration, easing: Easing.linear, useNativeDriver: true });

interface Look { paper: string; ink: string; muted: string; soft: string; yellow: string; black: string }

export function Intro({ ready, onDone }: { ready: boolean; onDone(): void }) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const dark = theme.name === 'dark';
  // muted · soft 는 시안 값(토큰에 같은 이름이 없다)
  const look: Look = { paper: theme.color.paper, ink: theme.color.ink, muted: '#8a8676', soft: dark ? '#2a2d31' : '#f1ecd9', yellow: theme.color.syung, black: theme.color.syungInk };
  const [values] = useState(makeValues);
  const [first] = useState(() => Math.floor(Math.random() * NEXTS.length));   // 다음역은 켤 때마다 다른 데서 시작
  const [reduced, setReduced] = useState<boolean | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [stage, setStage] = useState<'in' | 'stop' | 'out'>('in');
  const [turn, setTurn] = useState(0);
  const [labels, setLabels] = useState<[string, string]>(() => [NEXTS[first] ?? '', '']);

  const centerY = Math.round((height * BAND_AT) / DESIGN_TALL);
  const side = (width - DESIGN_WIDE) / 2;      // 시안 가로 자리에 더하는 값(가운데 정렬)
  const trainRun = width + TRAIN_LENGTH + 40;

  // 시작: 시계 셋을 같이 돌린다
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((still) => {
      if (!alive) return;
      setReduced(still);
      if (still) { values.enter.setValue(ENTER_MS); values.run.setValue(ENTER_MS); values.slots[0].setValue(0); }
      else {
        linear(values.enter, ENTER_MS, ENTER_MS).start();
        linear(values.run, RUN_MAX, RUN_MAX).start();
        linear(values.walk, STOP_MAX, STOP_MAX).start();
      }
      setStartedAt(Date.now());
    });
    return () => { alive = false; };
  }, [values]);

  // 다음역: 처음 0.54초에 올라오고 1.2초마다 다음 글자가 아래에서 올라오며 앞 글자를 위로 밀어낸다. 멈추면(stage) 더 안 바뀐다 — 올라오던 글자는 끝까지 올라온다
  useEffect(() => {
    if (startedAt === null || reduced || stage !== 'in') return undefined;
    const wait = Math.max(0, NEXT_FROM + turn * NEXT_TURN - (Date.now() - startedAt));
    const coming = turn % 2 === 0 ? 0 : 1;
    const going = coming === 0 ? 1 : 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => {
      const slide = (slot: 0 | 1, toValue: number) => Animated.timing(values.slots[slot], { toValue, duration: NEXT_SLIDE, easing: Easing.inOut(Easing.cubic), useNativeDriver: true });
      values.slots[coming].setValue(1);
      Animated.parallel([slide(coming, 0), slide(going, -1)]).start();
      // 그다음 글자는 칸 위로 나간 칸에 미리 적어 둔다(안 보이는 동안 바뀐다)
      timers.push(setTimeout(() => {
        setLabels((now) => { const next: [string, string] = [...now]; next[going] = NEXTS[(first + turn + 1) % NEXTS.length] ?? ''; return next; });
        setTurn(turn + 1);
      }, NEXT_SLIDE + 40));
    }, wait));
    return () => timers.forEach(clearTimeout);
  }, [startedAt, reduced, stage, turn, first, values]);

  // 다 받았거나 상한이 지나면 멈춘다(가장 빨라도 STOP_MIN)
  useEffect(() => {
    if (startedAt === null || stage !== 'in') return undefined;
    const timer = setTimeout(() => setStage('stop'), Math.max(0, (ready ? STOP_MIN : STOP_MAX) - (Date.now() - startedAt)));
    return () => clearTimeout(timer);
  }, [startedAt, stage, ready]);

  // 멈춤: 넷이 그 자리에 서서 왼쪽부터 폴짝 → 0.3초 뒤 나간다
  useEffect(() => {
    if (stage !== 'stop') return undefined;
    if (!reduced) {
      values.walk.stopAnimation();
      linear(values.keep, 0, SETTLE).start();
      Animated.parallel(values.hops.map((hop, order) => Animated.sequence([Animated.delay(SETTLE + order * HOP_STEP), linear(hop, 1, HOP)]))).start();
    }
    const timer = setTimeout(() => setStage('out'), HOP_LEAD);
    return () => clearTimeout(timer);
  }, [stage, reduced, values]);

  // 나가기: 열차는 더 돌지 않고 그 자리에서 속도를 올려 빠져나가고 덮개가 갈라진다(onDone 이 바뀌어도 다시 걸지 않는다)
  const finish = useEffectEvent(() => onDone());
  useEffect(() => {
    if (stage !== 'out') return;
    if (reduced) { linear(values.fade, 0, 200).start(() => finish()); return; }
    values.run.stopAnimation();
    linear(values.leave, 1, LEAVE_MS).start(() => finish());
  }, [stage, reduced, values]);

  const moves = useMemo(() => {
    const split = values.leave.interpolate(SPLIT);
    return {
      lowerY: split.interpolate({ inputRange: [0, 1], outputRange: [0, height - centerY + 20] }),
      upperY: split.interpolate({ inputRange: [0, 1], outputRange: [0, -(centerY + 84)] }),
      trainX: Animated.add(
        values.run.interpolate(LAPS).interpolate({ inputRange: [0, 1], outputRange: [-20, -20 + trainRun] }),
        // 나갈 때: 달리던 빠르기 그대로 + 더해지는 가속
        values.leave.interpolate(curve(0, 1, 0.04, (out) => inCubic(span(out, 0, 0.55)) * 640 + ((out * LEAVE_MS) / LAP) * trainRun)),
      ),
    };
  }, [values, height, centerY, trainRun]);

  const enter = values.enter;
  const blocks = [];
  for (let left = side + 6 - Math.ceil((side + 28) / 30) * 30; left < width; left += 30) blocks.push(left);
  const wordTop = WORD_BASE - baseOf(WORD_SIZE, WORD_LINE);
  const sideTop = SIDE_BASE - baseOf(SIDE_SIZE, SIDE_LINE);
  const sideText = { fontFamily: theme.font.round, fontSize: SIDE_SIZE, lineHeight: SIDE_LINE };
  const slotY = (slot: 0 | 1) => values.slots[slot].interpolate({ inputRange: [-1, 1], outputRange: [-SLIDE_TALL, SLIDE_TALL] });

  return (
    <Animated.View style={[styles.cover, { opacity: values.fade }]} accessibilityLabel={t('intro.opening')} accessibilityRole="progressbar">
      {/* 아래 반쪽: 덮개 · 아래 띠 · 승강장 · 걷는 넷 · 이전역 · 다음역 */}
      <Animated.View style={[styles.half, { top: centerY, height: height - centerY + 30, backgroundColor: look.paper, transform: [{ translateY: moves.lowerY }] }]}>
        <Animated.View style={[styles.room, { opacity: enter.interpolate(ROOM_SEEN) }]}>
          <View style={[styles.floor, { top: FLOOR_DOWN, backgroundColor: look.soft }]} />
          {blocks.map((left) => <View key={left} style={[styles.block, { left, top: FLOOR_DOWN - 7, backgroundColor: look.yellow }]} />)}
        </Animated.View>
        <Animated.View style={[styles.band, { top: 0, width: width + 20, backgroundColor: look.yellow, transform: [{ scaleX: enter.interpolate(REACH) }] }]} />
        {WALKERS.map((walker, order) => <Shadow key={walker.key} walker={walker} order={order} values={values} left={side + walker.at} />)}
        {WALKERS.map((walker, order) => <Friend key={walker.key} walker={walker} order={order} values={values} left={side + walker.at} still={reduced === true} />)}
        <Animated.View style={[styles.prev, { left: SIDE_EDGE + 3, top: sideTop, opacity: enter.interpolate(seenFrom(560)), transform: [{ scaleY: enter.interpolate(PREV_FOLD) }] }]}>
          <View style={[styles.prevArrow, { borderRightColor: look.muted }]} />
          <Text style={[sideText, { color: look.muted }]}>{PREV}</Text>
        </Animated.View>
        <View style={[styles.next, { right: SIDE_EDGE + 2, top: SIDE_BASE - SLIDE_TOP }]}>
          <View style={styles.slot}>
            {([0, 1] as const).map((slot) => (
              <Animated.Text key={slot} numberOfLines={1} style={[styles.slotText, sideText, { top: sideTop - (SIDE_BASE - SLIDE_TOP), color: look.ink, transform: [{ translateY: slotY(slot) }] }]}>{labels[slot]}</Animated.Text>
            ))}
          </View>
          <Animated.View style={[styles.nextArrow, { borderLeftColor: look.ink, opacity: enter.interpolate(seenFrom(NEXT_FROM)), transform: [{ scaleY: enter.interpolate(ARROW_FOLD) }] }]} />
        </View>
      </Animated.View>

      {/* 위 반쪽: 덮개 · 천장 · 위 띠 */}
      <Animated.View style={[styles.half, { top: -80, height: centerY + 80, backgroundColor: look.paper, transform: [{ translateY: moves.upperY }] }]}>
        <Animated.View style={[styles.room, { opacity: enter.interpolate(ROOM_SEEN) }]}>
          <View style={[styles.ceiling, { height: centerY - CEIL_UP + 80, backgroundColor: look.soft }]} />
          <View style={[styles.ceilingLine, { top: centerY - CEIL_UP + 75, backgroundColor: look.yellow }]} />
        </Animated.View>
        <Animated.View style={[styles.band, { bottom: 0, width: width + 20, backgroundColor: look.yellow, transform: [{ scaleX: enter.interpolate(REACH) }] }]} />
      </Animated.View>

      {/* 띠 위 작은 열차(세 칸) — 받는 동안 계속 달리는 것이 로딩 표시다. 이름판 뒤로 지나간다 */}
      <Animated.View style={[styles.train, { top: centerY, opacity: values.run.interpolate(seenFrom(TRAIN_FROM)), transform: [{ translateX: moves.trainX }] }]}>
        {[0, 1, 2].map((order) => <Car key={order} order={order} look={look} />)}
      </Animated.View>

      {/* 천장에 매달린 이름판(막대 둘 + 판 + 로고 + 「ㅅ슈슝~」) — 위 반쪽과 같이 올라간다 */}
      <Animated.View style={[styles.hang, { transformOrigin: `${width / 2}px ${centerY - CEIL_UP}px`, transform: [{ translateY: moves.upperY }, { rotate: values.run.interpolate(SWAY) }] }]}>
        {[-ROD_AT, ROD_AT].map((offset) => (
          <Animated.View key={offset} style={[styles.rod, { left: width / 2 + offset - 2, top: centerY - CEIL_UP, height: CEIL_UP - BOARD_TALL / 2 + 6.5, backgroundColor: look.ink, opacity: enter.interpolate(ROD_SEEN), transform: [{ scaleY: enter.interpolate(ROD_DROP) }] }]} />
        ))}
        <Animated.View style={[styles.board, { left: (width - BOARD_WIDE) / 2, top: centerY - BOARD_TALL / 2, backgroundColor: look.paper, borderColor: look.ink, opacity: enter.interpolate(BOARD_SEEN), transform: [{ scale: enter.interpolate(BOARD_STAND) }] }]} />
        <View style={[styles.word, { top: centerY + wordTop }]}>
          {LETTERS.map((letter) => (
            <Animated.Text key={letter.char} style={[styles.letter, { color: look.ink, fontFamily: theme.font.round, opacity: enter.interpolate(letter.seen),
              transform: [{ translateX: enter.interpolate(letter.shift) }, { translateY: enter.interpolate(letter.lift) }, { rotate: enter.interpolate(letter.tilt) }, { scaleX: enter.interpolate(letter.wide) }, { scaleY: enter.interpolate(letter.tall) }] }]}>{letter.char}</Animated.Text>
          ))}
        </View>
        {/* 로고는 가운데에서 줄어들며 윗줄로 올라간다 */}
        <Animated.View style={[styles.logo, { left: (width - LOGO) / 2, top: centerY - LOGO / 2, backgroundColor: look.yellow,
          transform: [{ translateY: enter.interpolate(LOGO_SHRINK).interpolate({ inputRange: [0, 1], outputRange: [0, -LOGO_UP] }) }, { scale: enter.interpolate(LOGO_SHRINK).interpolate({ inputRange: [0, 1], outputRange: [1, LOGO_SCALE] }) }] }]}>
          <LogoFace look={look} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

// 슝 로고 속(web/brand/syung-light.svg 그대로 · 96×96): 먹색 열차 머리 + 노란 등 + 바람줄 셋
function LogoFace({ look }: { look: Look }) {
  return (
    <>
      <View style={[styles.logoHead, { backgroundColor: look.black }]} />
      <View style={[styles.logoLamp, { backgroundColor: look.yellow }]} />
      <View style={[styles.logoWind, { left: 13, top: 35, width: 20, backgroundColor: look.black }]} />
      <View style={[styles.logoWind, { left: 9, top: 45, width: 24, backgroundColor: look.black }]} />
      <View style={[styles.logoWind, { left: 13, top: 55, width: 20, backgroundColor: look.black }]} />
    </>
  );
}

// 열차 한 칸: 앞 칸은 둥근 코 + 등, 뒤 두 칸은 창 둘
function Car({ order, look }: { order: number; look: Look }) {
  const right = order * (CAR.wide + CAR.gap);
  return (
    <View style={[styles.car, { right, borderRadius: order === 0 ? CAR.nose : CAR.round, backgroundColor: look.black }]}>
      {order === 0
        ? <View style={[styles.lamp, { backgroundColor: look.yellow }]} />
        : [0, 1].map((pane) => <View key={pane} style={[styles.pane, { left: 7 + pane * 15, backgroundColor: look.yellow }]} />)}
    </View>
  );
}

// 바닥 그림자: 걷는 대로 따라가고 폴짝 뛰면 바닥에 남아 작아진다
function Shadow({ walker, order, values, left }: { walker: Walker; order: number; values: Values; left: number }) {
  const walk = WALKS[order];
  const hop = values.hops[order];
  if (!walk || !hop) return null;
  return (
    <Animated.View style={[styles.shadow, { left: left + 1 - 4.5, top: FLOOR_DOWN + 1 - 4.5,
      opacity: Animated.multiply(values.enter.interpolate(walk.seen), hop.interpolate(HOP_DIM)),
      transform: [{ translateX: values.walk.interpolate(walk.posX) }, { scale: Animated.multiply(values.enter.interpolate(walk.grow), hop.interpolate(HOP_SHADE)) }, { scaleX: walker.shade / 4.5 }] }]} />
  );
}

// 걷는 캐릭터 하나: 뒷다리 → 앞다리 → 몸 차례로 겹친다(든 다리는 몸 뒤로 들어간다). 발끝이 축
function Friend({ walker, order, values, left, still }: { walker: Walker; order: number; values: Values; left: number; still: boolean }) {
  const walk = WALKS[order];
  const hop = values.hops[order];
  if (!walk || !hop) return null;
  const feet = FRIEND * walker.feet;
  const grow = values.enter.interpolate(walk.grow);
  const flip = still ? grow : Animated.multiply(grow, values.walk.interpolate(walk.flip));
  const stepped = (source: Curve) => Animated.multiply(values.walk.interpolate(source), values.keep);
  return (
    <Animated.View style={[styles.friend, { left: left - FRIEND / 2, top: FLOOR_DOWN + 3 - feet, transformOrigin: `${FRIEND / 2}px ${feet}px`, opacity: values.enter.interpolate(walk.seen),
      transform: [
        { translateX: values.walk.interpolate(walk.posX) },
        { translateY: Animated.add(stepped(walk.bounce), hop.interpolate(HOP_UP)) },
        { scaleX: Animated.multiply(flip, hop.interpolate(HOP_WIDE)) },
        { scaleY: Animated.multiply(grow, hop.interpolate(HOP_TALL)) },
        { rotate: stepped(walk.tilt).interpolate({ inputRange: [-STEP_TILT, STEP_TILT], outputRange: [`${-STEP_TILT}deg`, `${STEP_TILT}deg`] }) },
      ] }]}>
      <Animated.Image source={walker.far} style={[styles.friendPart, { transform: [{ translateX: stepped(walk.farX) }, { translateY: stepped(walk.farY) }] }]} />
      <Animated.Image source={walker.near} style={[styles.friendPart, { transform: [{ translateX: stepped(walk.nearX) }, { translateY: stepped(walk.nearY) }] }]} />
      <Image source={walker.body} style={styles.friendPart} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, zIndex: 100, overflow: 'hidden' },
  half: { position: 'absolute', left: 0, right: 0 },
  room: { ...StyleSheet.absoluteFill },
  floor: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  block: { position: 'absolute', width: 22, height: 14, borderRadius: 4 },
  ceiling: { position: 'absolute', left: 0, right: 0, top: 0 },
  ceilingLine: { position: 'absolute', left: 0, right: 0, height: 5 },
  band: { position: 'absolute', left: -10, height: BAND, transformOrigin: 'left' },
  prev: { position: 'absolute', flexDirection: 'row', height: SIDE_LINE, transformOrigin: `50% ${baseOf(SIDE_SIZE, SIDE_LINE) - SIDE_MID}px` },
  prevArrow: { marginTop: baseOf(SIDE_SIZE, SIDE_LINE) - SIDE_MID - PREV_ARROW.tall / 2, marginRight: 7.5, width: 0, height: 0, borderTopWidth: PREV_ARROW.tall / 2, borderBottomWidth: PREV_ARROW.tall / 2, borderRightWidth: PREV_ARROW.wide, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  nextArrow: { marginLeft: ARROW_GAP, marginTop: SLIDE_TOP - SIDE_MID - NEXT_ARROW.tall / 2, width: 0, height: 0, borderTopWidth: NEXT_ARROW.tall / 2, borderBottomWidth: NEXT_ARROW.tall / 2, borderLeftWidth: NEXT_ARROW.wide, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  next: { position: 'absolute', flexDirection: 'row' },
  slot: { width: 130, height: SLIDE_TALL, overflow: 'hidden' },
  slotText: { position: 'absolute', right: 0, textAlign: 'right' },
  train: { position: 'absolute', left: 0, width: 0, height: 0 },
  car: { position: 'absolute', top: -CAR.tall / 2, width: CAR.wide, height: CAR.tall },
  lamp: { position: 'absolute', right: CAR.nose - CAR.lamp, top: CAR.tall / 2 - CAR.lamp, width: CAR.lamp * 2, height: CAR.lamp * 2, borderRadius: CAR.lamp },
  pane: { position: 'absolute', top: 6, width: 11, height: 9, borderRadius: 3 },
  hang: { ...StyleSheet.absoluteFill },
  rod: { position: 'absolute', width: 4, transformOrigin: 'top' },
  board: { position: 'absolute', width: BOARD_WIDE, height: BOARD_TALL, borderRadius: 32.5, borderWidth: 5 },
  word: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: WORD_SIZE * 0.02 },
  letter: { fontSize: WORD_SIZE, lineHeight: WORD_LINE, transformOrigin: `50% ${baseOf(WORD_SIZE, WORD_LINE) - 9}px` },
  logo: { position: 'absolute', width: LOGO, height: LOGO, borderRadius: 22 },
  logoHead: { position: 'absolute', left: 36, top: 34, width: 42, height: 28, borderRadius: 14 },
  logoLamp: { position: 'absolute', left: 61, top: 43, width: 10, height: 10, borderRadius: 5 },
  logoWind: { position: 'absolute', height: 6, borderRadius: 3 },
  shadow: { position: 'absolute', width: 9, height: 9, borderRadius: 4.5, backgroundColor: '#000' },   // 동그라미를 가로로 늘여 타원
  friend: { position: 'absolute', width: FRIEND, height: FRIEND },
  friendPart: { position: 'absolute', left: 0, top: 0, width: FRIEND, height: FRIEND },
});
