// 폰 방향으로 지도 돌리기 단추: 웹 .heading-up(본체 headingButton)과 같은 그림 · 켜지면 지도가 비치는 노란 바탕(내 위치 단추와 같은 값).
// 폰이 향한 8방위를 화살표 아래에 적는다(웹 .heading-point 와 같은 크기 — 2026-12-18 5단계). 방향을 모르면 화살표만
import { Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { t, type TextKey } from '../i18n/t';
import type { CompassPoint } from '../map/usePhoneHeading';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { glassOf, HaloText } from './glass';

const POINT_KEYS: Record<CompassPoint, TextKey> = {
  북: 'map.point.n', 북동: 'map.point.ne', 동: 'map.point.e', 남동: 'map.point.se',
  남: 'map.point.s', 남서: 'map.point.sw', 서: 'map.point.w', 북서: 'map.point.nw',
};

export function HeadingButton({ on, point, top, onPress }: { on: boolean; point: CompassPoint | null; top: number; onPress(): void }) {
  const theme = useTheme();
  const glass = glassOf(theme);
  const color = on ? theme.color.syungInk : theme.color.ink;
  const halo = on ? glass.onHalo : glass.halo;
  const label = point ? t(POINT_KEYS[point]) : null;
  const arrow = label ? 16 : 20;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('map.headingUp')} accessibilityState={{ selected: on }} accessibilityValue={label ? { text: label } : undefined} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.button, { top, backgroundColor: on ? glass.onFill : glass.fill, borderColor: glass.edge }, pressed && styles.pressed]}>
      <Svg viewBox="0 0 24 24" width={arrow} height={arrow}>
        <Path d="M12 3 18.5 20 12 16.5 5.5 20z" fill={halo} stroke={halo} strokeWidth={6} strokeLinejoin="round" />
        <Path d="M12 3 18.5 20 12 16.5 5.5 20z" fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      </Svg>
      {label ? <HaloText text={label} halo={on ? glass.onTextHalo : glass.halo} scale={false} style={[styles.point, { color, fontFamily: theme.font.round }]} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', zIndex: 8, right: 10, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: tokens.radius[16] },
  point: { fontSize: 10, lineHeight: 11, fontWeight: tokens.weight.bold, marginTop: 1 },
  pressed: { transform: [{ scale: 0.94 }] },
});
