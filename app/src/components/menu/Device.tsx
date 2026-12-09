// 성능 · 배터리 쪽: web/ui/settings_menu.tsx Device(문구 그대로). 눌림은 지도가 알려 준 값(다리 prefs)을 따른다.
import { t } from '../../i18n/t';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocationConsent, withdrawConsent } from '../../map/locationConsent';
import { askMyLocation } from '../../map/useMyLocation';
import type { PrefsState } from '../../map/bridge';
import { tokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { LocationIcon, LocationOffIcon, PrebuildIcon, SaverIcon } from '../Icons';
import { Switch } from './Switch';

// 위치 동의 줄 글. 철회 줄은 웹 web/user/location_consent.mts LOCATION_WITHDRAW_TEXT 와 같은 글(그 파일은 Preact 화면 조각을 import() 해 앱이 부르지 않는다).
// 「위치 동의하기」 줄은 앱 전용 글(웹 설정에는 없다 — 2026-12-03 범위 추가 ⑥)
const LOCATION_WITHDRAW_TEXT = { name: t('menu.locationWithdraw'), note: t('menu.locationWithdrawNote') } as const;
const LOCATION_AGREE_TEXT = { name: t('menu.locationAgree'), note: t('menu.locationAgreeNote') } as const;

export function Device({ prefs, onPref }: { prefs: PrefsState | null; onPref(key: 'prebuild' | 'saver', value: boolean): void }) {
  const theme = useTheme();
  const color = theme.color.secondary;
  const agreed = useLocationConsent();
  return (
    <>
      <Switch plain name={t('menu.prebuild')} description={t('menu.prebuildNote')} icon={<PrebuildIcon size={18} color={color} />} pressed={prefs?.prebuild ?? false} onPress={() => onPref('prebuild', !prefs?.prebuild)} />
      <Switch plain name={t('menu.saver')} description={t('menu.saverNote')} icon={<SaverIcon size={18} color={color} />} pressed={prefs?.saver ?? false} onPress={() => onPref('saver', !prefs?.saver)} />
      {/* 위치 동의 줄(스위치 아닌 단추 줄 · 문구 정본 web/user/location_consent.mts): 동의했으면 철회(LOCATION_WITHDRAW_TEXT),
          아직이면 「위치 동의하기」(LOCATION_AGREE_TEXT) — 동의 시트 → OS 권한(거절 뒤면 설정 앱 안내) → 내 위치 한 번 받기(2026-12-03 사용자 ⑥) */}
      {agreed ? (
        <Pressable onPress={withdrawConsent} accessibilityRole="button" accessibilityLabel={LOCATION_WITHDRAW_TEXT.name}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.color.selected }]}>
          <View style={styles.icon}><LocationOffIcon size={18} color={color} /></View>
          <View style={styles.names}>
            <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.body }]}>{LOCATION_WITHDRAW_TEXT.name}</Text>
            <Text style={[styles.note, { color: theme.color.muted, fontFamily: theme.font.body }]}>{LOCATION_WITHDRAW_TEXT.note}</Text>
          </View>
        </Pressable>
      ) : (
        <Pressable onPress={() => void askMyLocation()} accessibilityRole="button" accessibilityLabel={LOCATION_AGREE_TEXT.name}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.color.selected }]}>
          <View style={styles.icon}><LocationIcon size={18} color={color} /></View>
          <View style={styles.names}>
            <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.body }]}>{LOCATION_AGREE_TEXT.name}</Text>
            <Text style={[styles.note, { color: theme.color.muted, fontFamily: theme.font.body }]}>{LOCATION_AGREE_TEXT.note}</Text>
          </View>
        </Pressable>
      )}
    </>
  );
}

// Switch(plain)와 같은 줄 모양 — 스위치 칸만 없다
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 10, borderRadius: tokens.radius[12] },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  names: { flex: 1, minWidth: 0 },
  name: { fontSize: tokens.text[14], fontWeight: tokens.weight.semibold },
  note: { marginTop: 1, fontSize: tokens.text[11], fontWeight: tokens.weight.medium },
});
