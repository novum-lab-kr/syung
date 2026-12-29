// 테마 쪽(지도 모드 고르기 · 2026-12-29 메뉴 이름만 「테마」로): web/ui/settings_menu.tsx Modes(줄 차례 · 문구 그대로) + 본체 모드 고르기 규칙(한 번에 하나 · 끄면 기본 · 마지막 종족/나라 기억).
// 받는 중에 다시 누르면 웹은 취소, 앱은 지금 다리에 취소가 없어 setMode basic 을 보낸다.
import { t } from '../../i18n/t';
import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { tokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import type { PrefsState } from '../../map/bridge';
import { CoasterIcon, FlatIcon, JoseonIcon, NationIcon, RetroIcon, SimcityIcon, SketchIcon, SpeedIcon, StarcraftIcon, WatercolorIcon } from '../Icons';
import { Switch } from './Switch';

const RACES = [['terran', t('mode.terran')], ['zerg', t('mode.zerg')], ['protoss', t('mode.protoss')]] as const;
const SPEEDS = [['1', t('mode.speedTimes', { n: 1 })], ['5', t('mode.speedTimes', { n: 5 })], ['20', t('mode.speedTimes', { n: 20 })]] as const;
const NATIONS = [['greece', t('mode.greece')], ['netherlands', t('mode.netherlands')], ['paris', t('mode.paris')], ['egypt', t('mode.egypt')]] as const;
// 세계 여행은 메뉴에서 뺐다(사용자 결정 2026-10-31). 코드는 두고 줄만 안 그린다 — 모드는 저장되지 않고 지도는 늘 기본으로 시작해 앱에서 켜질 길이 없다
const SHOW_NATIONS: boolean = false;
const includes = (list: readonly (readonly [string, string])[], mode: string) => list.some(([id]) => id === mode);

function Segments({ label, note, icon, items, want, onPick }: { label: string; note?: string; icon?: ReactNode; items: readonly (readonly [string, string])[]; want: string; onPick(id: string): void }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}>{icon}</View>
      <View style={styles.rowNames}>
        <Text style={[styles.rowName, { color: theme.color.ink, fontFamily: theme.font.body }]}>{label}</Text>
        {note ? <Text style={[styles.rowNote, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{note}</Text> : null}
      </View>
      <View style={[styles.segments, { backgroundColor: theme.color.control }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {items.map(([id, text]) => (
          <Pressable key={id} onPress={() => onPick(id)} accessibilityRole="radio" accessibilityState={{ selected: want === id }}
            style={[styles.segment, want === id && { backgroundColor: theme.color.syung }]}>
            <Text style={[styles.segmentText, { color: want === id ? theme.color.syungInk : theme.color.secondary, fontFamily: theme.font.body }]}>{text}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function Modes({ wanted, onPick, prefs, onSpeed }: { wanted: string; onPick(mode: string): void; prefs: PrefsState | null; onSpeed(speed: number): void }) {
  const theme = useTheme();
  const lastRace = useRef<string>(RACES[0][0]);
  const lastNation = useRef<string>(NATIONS[0][0]);
  useEffect(() => {
    if (includes(RACES, wanted)) lastRace.current = wanted;
    if (includes(NATIONS, wanted)) lastNation.current = wanted;
  }, [wanted]);
  const iconColor = theme.color.secondary;
  const toggle = (on: boolean, mode: string) => onPick(on ? 'basic' : mode);
  const raceOn = includes(RACES, wanted), nationOn = includes(NATIONS, wanted);

  return (
    <View>
      <Switch name={t('mode.flat')} description={t('mode.flatNote')} icon={<FlatIcon size={18} color={iconColor} />} pressed={wanted === 'flat'} onPress={() => toggle(wanted === 'flat', 'flat')} />
      <Switch name={t('mode.simcity')} description={t('mode.simcityNote')} icon={<SimcityIcon size={18} color={iconColor} />} pressed={wanted === 'simcity'} onPress={() => toggle(wanted === 'simcity', 'simcity')} />
      <Switch name={t('mode.joseon')} description={t('mode.joseonNote')} icon={<JoseonIcon size={18} color={iconColor} />} pressed={wanted === 'joseon'} onPress={() => toggle(wanted === 'joseon', 'joseon')} />
      <Switch name={t('mode.starcraft')} description={t('mode.starcraftNote')} icon={<StarcraftIcon size={18} color={iconColor} />} pressed={raceOn} onPress={() => toggle(raceOn, lastRace.current)} />
      {raceOn ? <Segments label={t('mode.race')} items={RACES} want={wanted} onPick={onPick} /> : null}
      <Switch name={t('mode.retro')} description={t('mode.retroNote')} icon={<RetroIcon size={18} color={iconColor} />} pressed={wanted === 'retro'} onPress={() => toggle(wanted === 'retro', 'retro')} />
      {/* 「스케치」 = 색 펜 모드(colorpen · 웹 web/components/settings.tsx 와 같게). 옛 펜 스케치(sketch)는 메뉴에서만 뺐다 */}
      <Switch name={t('mode.sketch')} description={t('mode.sketchNote')} icon={<SketchIcon size={18} color={iconColor} />} pressed={wanted === 'colorpen'} onPress={() => toggle(wanted === 'colorpen', 'colorpen')} />
      <Switch name={t('mode.watercolor')} description={t('mode.watercolorNote')} icon={<WatercolorIcon size={18} color={iconColor} />} pressed={wanted === 'watercolor'} onPress={() => toggle(wanted === 'watercolor', 'watercolor')} />
      {SHOW_NATIONS ? <Switch name={t('mode.nations')} description={t('mode.nationsNote')} icon={<NationIcon size={18} color={iconColor} />} pressed={nationOn} onPress={() => toggle(nationOn, lastNation.current)} /> : null}
      {SHOW_NATIONS && nationOn ? <Segments label={t('mode.nation')} items={NATIONS} want={wanted} onPick={onPick} /> : null}
      <Switch name={t('mode.coaster')} description={t('mode.coasterNote')} icon={<CoasterIcon size={18} color={iconColor} />} pressed={wanted === 'coaster'} onPress={() => toggle(wanted === 'coaster', 'coaster')} />
      {wanted === 'coaster' ? <Segments label={t('mode.speed')} note={prefs?.speedNote} icon={<SpeedIcon size={18} color={iconColor} />} items={SPEEDS} want={String(prefs?.speed ?? '')} onPick={(id) => onSpeed(Number(id))} /> : null}
      <Text style={[styles.help, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{t('mode.help')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 10 },
  rowIcon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  rowNames: { flex: 1, minWidth: 0 },
  rowNote: { fontSize: tokens.text[12], lineHeight: 18 },
  rowName: { fontSize: tokens.text[14], fontWeight: tokens.weight.semibold },
  segments: { flexDirection: 'row', padding: 3, borderRadius: tokens.radius.pill },
  segment: { paddingVertical: 5, paddingHorizontal: 9, borderRadius: tokens.radius.pill },
  segmentText: { fontSize: tokens.text[12], fontWeight: tokens.weight.bold },
  help: { marginTop: tokens.space[2], marginHorizontal: 10, marginBottom: tokens.space[1], fontSize: tokens.text[12], lineHeight: 19.2 },
});
