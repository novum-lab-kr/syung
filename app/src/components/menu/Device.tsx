// 성능 · 배터리 쪽: web/ui/settings_menu.tsx Device(문구 그대로). 눌림은 지도가 알려 준 값(다리 prefs)을 따른다.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocationConsent, withdrawConsent } from '../../map/locationConsent';
import type { PrefsState } from '../../map/bridge';
import { tokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { LocationOffIcon, PrebuildIcon, SaverIcon } from '../Icons';
import { Switch } from './Switch';

export function Device({ prefs, onPref }: { prefs: PrefsState | null; onPref(key: 'prebuild' | 'saver', value: boolean): void }) {
  const theme = useTheme();
  const color = theme.color.secondary;
  const agreed = useLocationConsent();
  return (
    <>
      <Switch plain name="건물 미리 짓기" description="모드 전환이 빨라져요 · 발열 주의" icon={<PrebuildIcon size={18} color={color} />} pressed={prefs?.prebuild ?? false} onPress={() => onPref('prebuild', !prefs?.prebuild)} />
      <Switch plain name="절전" description="움직임을 조금 덜 부드럽게 · 배터리 아낌" icon={<SaverIcon size={18} color={color} />} pressed={prefs?.saver ?? false} onPress={() => onPref('saver', !prefs?.saver)} />
      {/* 위치 동의 철회: 스위치 아닌 단추 줄(문구 정본 web/user/location_consent.mts LOCATION_WITHDRAW_TEXT) — 동의한 적이 없으면 흐리게 · 누를 수 없다 */}
      <Pressable onPress={withdrawConsent} disabled={!agreed} accessibilityRole="button" accessibilityLabel="위치 동의 철회" accessibilityState={{ disabled: !agreed }}
        style={({ pressed }) => [styles.row, !agreed && styles.off, pressed && { backgroundColor: theme.color.selected }]}>
        <View style={styles.icon}><LocationOffIcon size={18} color={color} /></View>
        <View style={styles.names}>
          <Text style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.body }]}>위치 동의 철회</Text>
          <Text style={[styles.note, { color: theme.color.muted, fontFamily: theme.font.body }]}>{agreed ? '이 기기에서 위치 받기를 멈추고 동의를 거둬요' : '동의한 적이 없어요 · 위치를 처음 쓸 때 물어요'}</Text>
        </View>
      </Pressable>
    </>
  );
}

// Switch(plain)와 같은 줄 모양 — 스위치 칸만 없다
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 10, borderRadius: tokens.radius[12] },
  off: { opacity: 0.55 },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  names: { flex: 1, minWidth: 0 },
  name: { fontSize: tokens.text[14], fontWeight: tokens.weight.semibold },
  note: { marginTop: 1, fontSize: tokens.text[11], fontWeight: tokens.weight.medium },
});
