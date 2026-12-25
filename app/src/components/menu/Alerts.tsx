// 「하차 알림」(앱만): 타고 가는 동안 갈아탈 역 · 내릴 역 N역 전에 알린다(iOS 서버 푸시 · Android 앱이 물어 띄움).
// 계획서 plans/task/20261225-syung-app-슝-앱-하차-알림-화면-UI-개선-시안-먼저.md 시안 B: 노선 그림에서 몇 역 전을 누르고, 지금 설정을 문장으로 보인다.
// 값은 기기에 적는다(map/stopAlert.ts). 알림을 끄면 아래는 흐리게 두고 값은 그대로 둔다(다시 켜면 그 값).
// menu.stopAlert · menu.stopAlarm 은 Android 알림 채널 이름이라(map/stopAlarm.ts) 이 화면 글은 menu.alert… 를 쓴다.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n/t';
import { alarmSupported, chooseAlarm } from '../../map/stopAlarm';
import { setStopAlert, useStopAlert, type StopAlertSettings, type StopsBefore } from '../../map/stopAlert';
import { tokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { AlarmIcon, BellIcon } from '../Icons';
import { Switch } from './Switch';

// 노선에 놓이는 차례 — 오른쪽 끝이 내릴 역이다
const STOPS: readonly StopsBefore[] = [3, 2, 1];
const stopName = (before: StopsBefore) => (before === 1 ? t('menu.stopBefore') : t('menu.stopsBefore', { n: before }));

// 지금 설정이면 언제 어떻게 울리는지 한 문장
function summary({ on, before, where }: StopAlertSettings, alarm: boolean): string {
  if (!on) return t('menu.alertsOff');
  const when = before === 1 ? t('menu.alertLeadOne') : t('menu.alertLeadMany', { n: before });
  if (where === 'all') return t(alarm ? 'menu.alertSayAllAlarm' : 'menu.alertSayAllOnce', { when });
  return t(alarm ? 'menu.alertSayFinalAlarm' : 'menu.alertSayFinalOnce', { when });
}

function RouteStop({ before, settings, alarm }: { before: StopsBefore; settings: StopAlertSettings; alarm: boolean }) {
  const theme = useTheme();
  const chosen = settings.before === before;
  // 알림이 울린 뒤 지나는 역 — 노란 선으로 잇는다
  const after = before < settings.before;
  const Mark = alarm ? AlarmIcon : BellIcon;
  return (
    <Pressable disabled={!settings.on} onPress={() => setStopAlert({ before })} accessibilityRole="radio" accessibilityState={{ selected: chosen, disabled: !settings.on }}
      accessibilityLabel={stopName(before)} style={styles.stop}>
      <View style={[styles.rail, { backgroundColor: after ? theme.color.syung : theme.color.rule }]} />
      {chosen && <View style={[styles.rail, styles.railAfter, { backgroundColor: theme.color.syung }]} />}
      <View style={styles.mark}>
        {chosen
          ? <View style={[styles.chosen, { backgroundColor: theme.color.syung }]}><Mark size={22} color={theme.color.syungInk} /></View>
          : <View style={[styles.dot, { backgroundColor: theme.color.paper, borderColor: after ? theme.color.syung : theme.color.muted }]} />}
      </View>
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.under, { color: chosen ? theme.color.ink : theme.color.secondary, fontFamily: theme.font.body }, chosen && styles.strong]}>{stopName(before)}</Text>
    </Pressable>
  );
}

function RouteEnd({ transfers }: { transfers: boolean }) {
  const theme = useTheme();
  const name = transfers ? t('menu.alertEndAll') : t('menu.alertEndFinal');
  return (
    <View style={[styles.stop, styles.last]}>
      <View style={[styles.rail, styles.railBefore, { backgroundColor: theme.color.syung }]} />
      <View style={styles.mark}>
        <View style={[styles.end, { backgroundColor: theme.color.paper, borderColor: theme.color.ink }]}>
          <View style={[styles.endDot, { backgroundColor: theme.color.ink }]} />
        </View>
      </View>
      <Text accessibilityLabel={name.replace('\n', ' ')} style={[styles.under, styles.strong, { color: theme.color.ink, fontFamily: theme.font.body }]}>{name}</Text>
    </View>
  );
}

// unavailable: 이 기기에서 못 쓰는 방법 — 이름만 흐리게 두고 까닭(note)은 또렷하게 보인다
function SoundCard({ name, note, Icon, chosen, disabled, unavailable = false, onPress }: { name: string; note: string; Icon: typeof BellIcon; chosen: boolean; disabled: boolean; unavailable?: boolean; onPress(): void }) {
  const theme = useTheme();
  const off = disabled || unavailable;
  return (
    <Pressable disabled={off} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: chosen, disabled: off }} accessibilityLabel={name} accessibilityHint={note}
      style={[styles.card, { borderColor: chosen ? theme.color.syung : theme.color.rule }, chosen && { backgroundColor: theme.color.selected }]}>
      <View style={unavailable && !disabled && styles.dim}>
        <Icon size={24} color={theme.color.ink} />
        <Text lineBreakStrategyIOS="hangul-word" style={[styles.cardName, { color: theme.color.ink, fontFamily: theme.font.body }]}>{name}</Text>
      </View>
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.cardNote, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{note}</Text>
    </Pressable>
  );
}

export function Alerts() {
  const theme = useTheme();
  const settings = useStopAlert();
  // 알람은 iOS 26+ · Android 만 — 못 쓰는 iOS 는 저장된 값과 상관없이 소리 한 번으로 보이고 까닭을 적는다
  const canAlarm = alarmSupported();
  const alarm = canAlarm && settings.alarm;
  const off = !settings.on;
  const transfers = settings.where === 'all';
  return (
    <View style={styles.all}>
      <Switch plain name={t('menu.alerts')} description={t('menu.alertsRide')} icon={<BellIcon size={18} color={theme.color.secondary} />} pressed={settings.on} onPress={() => setStopAlert({ on: off })} />
      <View style={off && styles.dim}>
        <View style={[styles.board, { backgroundColor: theme.color.control }]}>
          <Text lineBreakStrategyIOS="hangul-word" style={[styles.summary, { color: theme.color.ink, fontFamily: theme.font.body }]}>{summary(settings, alarm)}</Text>
          <View style={styles.route} accessibilityRole="radiogroup" accessibilityLabel={t('menu.alertWhen')}>
            {STOPS.map((before) => <RouteStop key={before} before={before} settings={settings} alarm={alarm} />)}
            <RouteEnd transfers={transfers} />
          </View>
        </View>
        <View style={styles.transfer}>
          <Switch plain disabled={off} name={t('menu.alertTransfer')} description={t('menu.alertTransferNote')} icon={null} pressed={transfers} onPress={() => setStopAlert({ where: transfers ? 'final' : 'all' })} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{t('menu.alertHow')}</Text>
        <View style={styles.cards} accessibilityRole="radiogroup" accessibilityLabel={t('menu.alertHow')}>
          <SoundCard name={t('menu.alertOnce')} note={t('menu.alertOnceNote')} Icon={BellIcon} chosen={!alarm} disabled={off} onPress={() => void chooseAlarm(false)} />
          <SoundCard name={t('menu.alertAlarm')} note={canAlarm ? t('menu.alertAlarmNote') : t('menu.stopAlarmOld')} Icon={AlarmIcon} chosen={alarm} disabled={off} unavailable={!canAlarm} onPress={() => void chooseAlarm(true)} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 4 },
  dim: { opacity: 0.45 },
  board: { marginTop: tokens.space[2], paddingHorizontal: tokens.space[1], paddingVertical: tokens.space[4], borderRadius: tokens.radius[16] },
  summary: { paddingHorizontal: tokens.space[3], fontSize: tokens.text[16], lineHeight: 23, fontWeight: tokens.weight.bold },
  route: { flexDirection: 'row', marginTop: tokens.space[4] },
  stop: { flex: 1, alignItems: 'center' },
  last: { flex: 1.3 },
  rail: { position: 'absolute', top: 20, left: 0, right: 0, height: 6 },
  railAfter: { left: '50%' },
  railBefore: { right: '50%' },
  mark: { height: 46, justifyContent: 'center' },
  chosen: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  dot: { width: 18, height: 18, borderWidth: 3, borderRadius: 9 },
  end: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderRadius: 13 },
  endDot: { width: 8, height: 8, borderRadius: 4 },
  // 늘 두 줄 자리 — 갈아탈 역 스위치를 켜고 꺼도 아래 칸이 움직이지 않는다
  under: { minHeight: 34, marginTop: tokens.space[1], fontSize: tokens.text[13], lineHeight: 17, fontWeight: tokens.weight.medium, textAlign: 'center' },
  strong: { fontWeight: tokens.weight.bold },
  transfer: { marginTop: tokens.space[2] },
  title: { paddingHorizontal: 10, paddingTop: tokens.space[3], paddingBottom: tokens.space[2], fontSize: tokens.text[13], fontWeight: tokens.weight.semibold },
  cards: { flexDirection: 'row', gap: tokens.space[2] },
  card: { flex: 1, padding: tokens.space[3], borderWidth: 2, borderRadius: tokens.radius[14] },
  cardName: { marginTop: tokens.space[2], fontSize: tokens.text[15], fontWeight: tokens.weight.bold },
  cardNote: { marginTop: 2, fontSize: tokens.text[12], lineHeight: 17 },
});
