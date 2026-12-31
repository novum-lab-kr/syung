// 지도 맨 위: 상태 줄(시계 · 배터리) 뒤 옅은 바탕 · 오른쪽 위 메뉴 단추(노란 머리줄은 2026-12-28 에 없앴다). 웹 .top-fade · .settings-button 과 같은 값.
// 바로 아래 내 위치 단추는 지도(웹)가 그린다 — 첫 줄(edges.ts topRowOf) 아래 52(= 44 + 8).
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { glassOf } from './glass';
import { MenuIcon } from './Icons';

const FADE_TOP = 0.5;   // 맨 위 진하기 — 상태 줄 아래 끝에서 0. 시계는 읽히고 뒤 지도는 비쳐 보이는 값(2026-12-28 사용자 "지도가 보였으면")

export function TopFade() {
  const { color } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    // 화면 읽기 이름은 옛 머리줄 로고가 하던 몫
    <View style={[styles.fade, { height: insets.top }]} pointerEvents="none" accessible accessibilityRole="header" accessibilityLabel="ㅅ슈슝~">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="topFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={color.paper} stopOpacity={FADE_TOP} />
            <Stop offset={1} stopColor={color.paper} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#topFade)" />
      </Svg>
    </View>
  );
}

// raised: 타고 가는 동안 — 탄 동안의 정보 화면(RideCard info 18) 위, 안내 종료 · 위치 공유 단추와 같은 층
export function MenuButton({ top, right = 10, raised = false, open, onPress }: { top: number; right?: number; raised?: boolean; open: boolean; onPress(): void }) {
  const theme = useTheme();
  const glass = glassOf(theme);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={t('menu.open')} accessibilityState={{ expanded: open }}
      style={({ pressed }) => [styles.button, raised && styles.raised, { top, right, backgroundColor: glass.fill, borderColor: glass.edge }, pressed && styles.pressed]}>
      <MenuIcon size={24} color={theme.color.ink} halo={{ color: glass.halo, width: 6 }} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fade: { position: 'absolute', zIndex: 1, top: 0, left: 0, right: 0 },
  button: { position: 'absolute', zIndex: 8, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: tokens.radius[16] },
  raised: { zIndex: 22 },
  pressed: { transform: [{ scale: 0.94 }] },
});
