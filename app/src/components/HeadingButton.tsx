// 폰 방향으로 지도 돌리기 단추: 웹 .heading-up(본체 headingButton)과 같은 그림 · 켜지면 노란 바탕.
import { Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

export function HeadingButton({ on, top, onPress }: { on: boolean; top: number; onPress(): void }) {
  const theme = useTheme();
  const color = on ? theme.color.syungInk : theme.color.ink;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('map.headingUp')} accessibilityState={{ selected: on }} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [styles.button, { top, backgroundColor: on ? theme.color.syung : theme.color.paper, boxShadow: theme.shadow.DEFAULT }, pressed && styles.pressed]}>
      <Svg viewBox="0 0 24 24" width={20} height={20}>
        <Path d="M12 3 18.5 20 12 16.5 5.5 20z" fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', zIndex: 8, right: 10, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius[16] },
  pressed: { transform: [{ scale: 0.94 }] },
});
