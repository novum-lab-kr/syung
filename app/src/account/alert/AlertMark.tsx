// 목록 출발 시각 오른쪽 알림 도장(사용자 확정 2026-12-23). 「오늘」 스티커 색. 꺼짐 그림과 켜짐 그림을 겹쳐 두고 켤 때만 움직인다.
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useReducedMotion } from '../../theme/useTheme';
import { ticket as look } from '../literals';

// 그림은 42×36 칸에 그리고 화면에는 36×31 로 줄여 놓는다(누르는 칸은 parts.tsx bell 48×44)
const WIDTH = 36;
const HEIGHT = 31;
const STAMP_MS = 380;
const SHEET_CLOSE_MS = 220;   // 시트가 내려간 뒤에 움직여야 보인다
const OFF_MS = 140;

const Art = ({ children }: { children: ReactNode }) => <Svg width={WIDTH} height={HEIGHT} viewBox="0 0 42 36">{children}</Svg>;
const line = (color: string, width: number) => ({ fill: 'none', stroke: color, strokeWidth: width, strokeLinecap: 'round', strokeLinejoin: 'round' }) as const;

const BELL = 'M14.6 22.6c1.3-1.4 1.7-3.1 1.7-6a4.7 4.7 0 0 1 9.4 0c0 2.9.4 4.6 1.7 6z';

const StampOff = () => (
  <Art>
    <Rect x={2} y={4} width={38} height={28} rx={14} fill={look.face} stroke={look.name} strokeWidth={1.7} strokeDasharray=".3 3.4" strokeLinecap="round" />
    <Path d={BELL} {...line(look.name, 1.6)} /><Path d="M19.4 25.6h3.2" {...line(look.name, 1.8)} />
  </Art>
);
const StampOn = () => (
  <Art>
    <Rect x={1.5} y={3.5} width={39} height={29} rx={14.5} fill={look.todayBack} stroke={look.todayInk} strokeWidth={2} />
    <Rect x={4.8} y={6.8} width={32.4} height={22.4} rx={11.2} fill="none" stroke={look.todayInk} strokeWidth={0.9} />
    <Path d={BELL} {...line(look.todayInk, 1.6)} fill={look.todayInk} /><Path d="M19.4 25.6h3.2" {...line(look.todayInk, 2)} />
    <Path d="M9.4 14.4h2.6M8.2 18h3.8M9.4 21.6h2.6M30 14.4h2.6M30 18h3.8M30 21.6h2.6" {...line(look.todayInk, 1.5)} />
  </Art>
);

type Step = (inputRange: number[], outputRange: number[] | string[]) => Animated.AnimatedInterpolation<number>;
const Layer = ({ style, children }: { style: object; children: ReactNode }) => <Animated.View style={[styles.layer, style]}>{children}</Animated.View>;

// 도장이 위에서 쾅 찍히고 살짝 기운 채 남는다
const Stamp = ({ at }: { at: Step }) => (
  <Layer style={{ opacity: at([0, 0.35], [0, 1]), transform: [{ scale: at([0, 0.6, 0.8, 1], [1.8, 0.88, 1.05, 1]) }, { rotate: at([0, 0.6], ['-24deg', '-7deg']) }] }}><StampOn /></Layer>
);
// 보이는 값은 이 화면이 앞에 있을 때만 바꾼다 — 시트에서 켜면 시트가 닫힌 뒤에 움직임이 보인다
export function AlertMark({ on }: { on: boolean }) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(on ? 1 : 0));
  const shown = useRef(on);
  useFocusEffect(useCallback(() => {
    if (shown.current === on) return undefined;
    shown.current = on;
    const end = on ? 1 : 0;
    if (reduced) { progress.setValue(end); return undefined; }
    const moving = Animated.timing(progress, { toValue: end, duration: on ? STAMP_MS : OFF_MS, delay: SHEET_CLOSE_MS, easing: Easing.linear, useNativeDriver: true });
    moving.start();
    return () => { moving.stop(); progress.setValue(end); };
  }, [on, progress, reduced]));
  const at: Step = (inputRange, outputRange) => progress.interpolate({ inputRange, outputRange: outputRange as number[], extrapolate: 'clamp' });
  return (
    <View style={styles.box} pointerEvents="none">
      <Layer style={{ opacity: at([0, 0.12], [0.8, 0]) }}><StampOff /></Layer>
      <Stamp at={at} />
    </View>
  );
}

const styles = StyleSheet.create({ box: { width: WIDTH, height: HEIGHT }, layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } });
