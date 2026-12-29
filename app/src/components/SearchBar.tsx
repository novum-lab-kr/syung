// 지도 아래 노란 막대 「어디로 갈까요?」: 누르면 바로 역 · 장소 검색, 오른쪽 끝 그림은 길찾기(웹 .route-cta 의 #findButton · #routeButton).
// 폭은 옛 「어디로 갈까요?」 단추와 같고, 돋보기와 글자는 막대 한가운데(2026-12-28 사용자 확정 시안 G1).
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { searchBarBottomOf } from './edges';
import { RouteIcon, SearchIcon } from './Icons';

export function SearchBar({ onSearch, onRoute }: { onSearch(): void; onRoute(): void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const barWidth = Math.min(360, width - 132);
  const fill = theme.name === 'dark' ? theme.literal.syungDark : theme.color.syung;   // 웹 다크는 --syung 을 덮어 쓴다
  const ink = theme.color.syungInk;
  return (
    <View style={[styles.bar, { bottom: searchBarBottomOf(insets), width: barWidth, left: (width - barWidth) / 2, backgroundColor: fill }]}>
      <Pressable onPress={onSearch} accessibilityRole="button" accessibilityLabel={t('journey.where')} style={({ pressed }) => [styles.find, pressed && styles.pressed]}>
        <View style={styles.before} />
        <SearchIcon size={20} color={ink} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.label, { color: ink, fontFamily: theme.font.round }]}>{t('journey.where')}</Text>
        <View style={styles.after} />
      </Pressable>
      <Pressable onPress={onRoute} accessibilityRole="button" accessibilityLabel={t('journey.directions')} style={({ pressed }) => [styles.route, pressed && styles.pressed]}>
        <RouteIcon size={22} color={ink} />
      </Pressable>
    </View>
  );
}

const ROUTE_SIZE = 44, ROUTE_RIGHT = 4, ROUTE_SPACE = ROUTE_SIZE + ROUTE_RIGHT + tokens.space[2];

const styles = StyleSheet.create({
  bar: { position: 'absolute', zIndex: 8, height: 52, borderRadius: tokens.radius.pill },
  find: { height: '100%', flexDirection: 'row', alignItems: 'center' },
  // 양옆 빈칸은 같은 폭에서 같이 늘어 글자가 가운데에 선다. 긴 문구면 왼쪽 빈칸만 줄어(글자는 그다음) 길찾기 자리 + 8 은 남는다.
  // 양쪽 minWidth 를 다르게 주면 안 된다 — Yoga 는 그 차이만큼 가운데에서 밀어 놓는다
  before: { flexGrow: 1, flexShrink: 1000, flexBasis: ROUTE_SPACE, minWidth: tokens.space[3] },
  after: { flexGrow: 1, flexShrink: 0, flexBasis: ROUTE_SPACE },
  label: { flexShrink: 1, marginLeft: tokens.space[2], fontSize: tokens.text[16] },
  route: { position: 'absolute', right: ROUTE_RIGHT, top: 4, width: ROUTE_SIZE, height: ROUTE_SIZE, alignItems: 'center', justifyContent: 'center', borderRadius: ROUTE_SIZE / 2 },
  pressed: { opacity: 0.6 },
});
