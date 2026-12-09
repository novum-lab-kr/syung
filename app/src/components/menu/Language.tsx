// 언어 고르기(2026-12-09 추가 요청 · 계획서 Progress 13:30): 자동(폰 언어 · 기본) / 한국어 / English / 日本語 / 简体中文 / 繁體中文.
// 고르면 기기에 적고 앱을 바로 다시 띄운다(i18n/choice.ts) — 아래 안내 줄로 미리 알린다. 줄 모양은 Device.tsx 의 단추 줄과 같다.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { chooseLang } from '../../i18n/choice';
import { LANG_NAMES, LANGS, type Lang } from '../../i18n/lang';
import { LANG_CHOICE, t } from '../../i18n/t';
import { tokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

export function Language() {
  const theme = useTheme();
  const options: { value: Lang | null; name: string }[] = [{ value: null, name: t('lang.auto') }, ...LANGS.map((lang) => ({ value: lang, name: LANG_NAMES[lang] }))];
  return (
    <View>
      {options.map(({ value, name }) => {
        const chosen = value === LANG_CHOICE;
        return (
          <Pressable key={value ?? 'auto'} onPress={() => void chooseLang(value)} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: chosen }}
            style={({ pressed }) => [styles.row, (pressed || chosen) && { backgroundColor: theme.color.selected }]}>
            <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.body }]}>{name}</Text>
            <View style={[styles.dot, { borderColor: chosen ? theme.color.ink : theme.color.muted }]}>
              {chosen ? <View style={[styles.dotIn, { backgroundColor: theme.color.ink }]} /> : null}
            </View>
          </Pressable>
        );
      })}
      <Text style={[styles.note, { color: theme.color.muted, fontFamily: theme.font.body }]}>{t('lang.restartNote')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 10, borderRadius: tokens.radius[12] },
  name: { flex: 1, minWidth: 0, fontSize: tokens.text[14], fontWeight: tokens.weight.semibold },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dotIn: { width: 10, height: 10, borderRadius: 5 },
  note: { marginTop: tokens.space[2], paddingHorizontal: 10, fontSize: tokens.text[11], fontWeight: tokens.weight.medium },
});
