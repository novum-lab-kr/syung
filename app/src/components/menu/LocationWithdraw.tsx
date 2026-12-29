// 메뉴 「위치 동의 철회」 쪽(2026-12-29 사용자 — 줄은 「언어」와 같게, 철회는 이 쪽의 단추로): 설명 한 줄 + [동의 철회].
// 단추를 눌러야만 거둔다(뒤로 가면 그대로). 거둔 뒤에는 메뉴 첫 단계로 돌아간다. 단추 모양은 버그 신고(ReportScreen)의 보내기와 같다.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n/t';
import { withdrawConsent } from '../../map/locationConsent';
import { tokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

export function LocationWithdraw({ onDone }: { onDone(): void }) {
  const theme = useTheme();
  return (
    <View style={styles.all}>
      <Text style={[styles.note, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{t('menu.locationWithdrawNote')}</Text>
      <Pressable onPress={() => { withdrawConsent(); onDone(); }} accessibilityRole="button" style={[styles.button, { backgroundColor: theme.color.syung }]}>
        <Text style={[styles.buttonText, { color: theme.color.syungInk, fontFamily: theme.font.body }]}>{t('menu.locationWithdrawButton')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 10, paddingTop: tokens.space[2], gap: tokens.space[4] },
  note: { fontSize: tokens.text[14], lineHeight: tokens.text[14] * 1.5, fontWeight: tokens.weight.medium },
  button: { alignItems: 'center', justifyContent: 'center', minHeight: 50, paddingHorizontal: tokens.space[3], borderRadius: tokens.radius[14] },
  buttonText: { fontSize: tokens.text[16], fontWeight: tokens.weight.bold },
});
