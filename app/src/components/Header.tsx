// 머리줄: web/index.html .mast · 휴대폰 값(syung.css max-width:720px — 높이 52 · 로고 32 · 이름 22). "어디쯤이슝?" 은 웹도 휴대폰에서 숨긴다.
// 줌 배지 · 새로고침 단추는 웹이 11-26 에 뺐다(79a94e9) — 앱도 뺀다. 줌 · 실시간 상태는 지도가 값을 알려 주는 다리(A6) 뒤에 더한다.
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { tokens } from '../theme/tokens';
import { t } from '../i18n/t';
import { useTheme } from '../theme/useTheme';
import { MenuIcon } from './Icons';

const LOGO_ON_YELLOW = require('../../assets/syung-dark-180.png');
const LOGO_ON_DARK = require('../../assets/syung-light-180.png');

export const MAST_BAR = 52;   // 머리줄 높이(상태 표시줄 아래) — 지도 위 시트가 늘어나도 이 아래까지만(useMapSheet)

export function Header({ menuOpen, onMenu }: { menuOpen: boolean; onMenu(): void }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const dark = theme.name === 'dark';
  const ink = dark ? theme.color.syung : theme.color.syungInk;

  return (
    <View style={[styles.mast, {
      paddingTop: insets.top, height: MAST_BAR + insets.top, paddingLeft: tokens.space[3] + insets.left, paddingRight: tokens.space[3] + insets.right,
      backgroundColor: dark ? theme.literal.mastDark : theme.color.syung,
      boxShadow: dark ? '0 2px 0 rgba(255,212,0,.35)' : '0 2px 0 rgba(20,20,20,.12)',
    }]}>
      <View style={styles.identity}>
        <Image source={dark ? LOGO_ON_DARK : LOGO_ON_YELLOW} style={styles.logo} accessibilityIgnoresInvertColors />
        <Text style={[styles.title, { color: ink, fontFamily: theme.font.round }]} accessibilityRole="header" numberOfLines={1}>ㅅ슈슝~</Text>
      </View>
      <Pressable style={[styles.button, styles.menu]} onPress={onMenu} accessibilityRole="button" accessibilityLabel={t('menu.open')} accessibilityState={{ expanded: menuOpen }}>
        <MenuIcon size={24} color={ink} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  mast: { flexDirection: 'row', alignItems: 'center', zIndex: 10 },
  identity: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 13 },
  logo: { width: 32, height: 32, borderRadius: tokens.radius[10], boxShadow: '0 2px 0 rgba(20,20,20,.18)' },
  title: { fontSize: tokens.text[22], letterSpacing: 0.44 },
  button: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius[10] },
  menu: { marginLeft: 4 },
});
