// 알림 쪽(앱만): 「내리기 전 알림」 — 타고 가는 동안 갈아탈 역 · 내릴 역 N역 전에 알린다(iOS 서버 푸시 · Android 앱이 물어 띄움).
// 계획서 plans/task/20261213-syung-app-슝-앱-내리기-전-알림을-알람처럼-울리게-설정.md S5: 켜기 · 알람으로 울리기 · 알릴 때(1·2·3역 전) · 알릴 역.
// 웹 메뉴에는 없는 칸이라 모양은 Device 와 같은 plain 스위치 · 고르기는 ThemePick 세그먼트 모양. 값은 기기에 적는다(map/stopAlert.ts).
// 알림을 끄면 아래 셋은 흐리게 두고 값은 그대로 둔다(다시 켜면 그 값).
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n/t';
import { alarmSupported, chooseAlarm } from '../../map/stopAlarm';
import { setStopAlert, useStopAlert, type AlertStops, type StopsBefore } from '../../map/stopAlert';
import { tokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { AlarmIcon, BellIcon } from '../Icons';
import { Switch } from './Switch';

const BEFORE: readonly (readonly [StopsBefore, string])[] = [[1, t('menu.stopBefore')], [2, t('menu.stopsBefore', { n: 2 })], [3, t('menu.stopsBefore', { n: 3 })]];
const WHERE: readonly (readonly [AlertStops, string])[] = [['all', t('menu.stopAlertAll')], ['final', t('menu.stopAlertFinal')]];

function Pick<Value extends string | number>({ title, choices, value, disabled, onChoose }: { title: string; choices: readonly (readonly [Value, string])[]; value: Value; disabled: boolean; onChoose(next: Value): void }) {
  const theme = useTheme();
  return (
    <View style={[styles.pick, disabled && styles.dim]}>
      <Text style={[styles.title, { color: theme.color.muted, fontFamily: theme.font.body }]}>{title}</Text>
      <View style={[styles.seg, { backgroundColor: theme.color.control }]} accessibilityLabel={title}>
        {choices.map(([choice, label]) => {
          const pressed = value === choice;
          const color = pressed ? theme.color.syungInk : theme.color.ink;
          return (
            <Pressable key={choice} disabled={disabled} onPress={() => onChoose(choice)} accessibilityRole="button" accessibilityState={{ selected: pressed, disabled }}
              style={[styles.button, pressed && { backgroundColor: theme.color.syung, boxShadow: theme.shadow.knob }]}>
              <Text numberOfLines={1} style={[styles.label, { color, fontFamily: theme.font.body }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Alerts() {
  const theme = useTheme();
  const settings = useStopAlert();
  const color = theme.color.secondary;
  // 알람으로 울리기는 iOS 26+ · Android 만 — 못 쓰는 iOS 는 흐리게 두고 까닭을 적는다
  const canAlarm = alarmSupported();
  const alarmOff = !settings.on || !canAlarm;
  return (
    <>
      <Switch plain name={t('menu.stopAlert')} description={t('menu.stopAlertNote')} icon={<BellIcon size={18} color={color} />} pressed={settings.on} onPress={() => setStopAlert({ on: !settings.on })} />
      <View style={alarmOff && styles.dim} pointerEvents={alarmOff ? 'none' : 'auto'}>
        <Switch plain name={t('menu.stopAlarm')} description={canAlarm ? t('menu.stopAlarmNote') : t('menu.stopAlarmOld')} icon={<AlarmIcon size={18} color={color} />}
          pressed={canAlarm && settings.alarm} onPress={() => void chooseAlarm(!settings.alarm)} />
      </View>
      <Pick title={t('menu.stopAlertBefore')} choices={BEFORE} value={settings.before} disabled={!settings.on} onChoose={(before) => setStopAlert({ before })} />
      <Pick title={t('menu.stopAlertWhere')} choices={WHERE} value={settings.where} disabled={!settings.on} onChoose={(where) => setStopAlert({ where })} />
    </>
  );
}

// 세그먼트는 ThemePick styles.seg · button 과 같은 모양(글자만 조금 작게 — 「갈아타는 역도」가 한 줄에 들게)
const styles = StyleSheet.create({
  dim: { opacity: 0.45 },
  pick: { paddingHorizontal: 10, paddingTop: tokens.space[1] },
  title: { marginBottom: 4, fontSize: tokens.text[11], fontWeight: tokens.weight.semibold },
  seg: { flexDirection: 'row', marginBottom: tokens.space[1], padding: tokens.space[1], borderRadius: tokens.radius.pill },
  button: { flex: 1, minWidth: 0, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderRadius: tokens.radius.pill },
  label: { fontSize: tokens.text[13], fontWeight: tokens.weight.bold },
});
