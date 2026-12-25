// 「하차 알림」(앱만): 타고 가는 동안 환승역 · 내릴 역 몇 정거장 전에 알린다(iOS 서버 푸시 · Android 앱이 물어 띄움).
// 계획서 plans/task/20261225-syung-app-슝-앱-하차-알림-화면-움직임-없애기-흐름-다시-잡기-시안-먼저.md 시안 D: 세로 노선에서 줄을 눌러 고른다.
// 무엇을 바꿔도 다른 칸이 움직이지 않게 고른 값에 따라 길이가 달라지는 글을 두지 않는다. 글자 시작선은 하나(왼쪽 아이콘 없음), 조작 칸은 오른쪽 폭 44 한 축.
// 값은 기기에 적는다(map/stopAlert.ts). 알림을 끄면 아래는 흐리게 두고 값은 그대로 둔다(다시 켜면 그 값).
// menu.stopAlert · menu.stopAlarm 은 Android 알림 채널 이름이라(map/stopAlarm.ts) 이 화면 글은 menu.alert… 를 쓴다.
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n/t';
import { alarmSupported, chooseAlarm } from '../../map/stopAlarm';
import { setStopAlert, useStopAlert, type StopAlertSettings, type StopsBefore } from '../../map/stopAlert';
import { tokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { AlarmIcon, BellIcon } from '../Icons';
import { SwitchTrack } from './Switch';

// 노선에 놓이는 차례 — 맨 아래가 내릴 역이다
const STOPS: readonly StopsBefore[] = [3, 2, 1];
const STOP_NAMES: Record<StopsBefore, string> = { 1: t('menu.alertBefore1'), 2: t('menu.alertBefore2'), 3: t('menu.alertBefore3') };

function Title({ children }: { children: string }) {
  const theme = useTheme();
  return <Text accessibilityRole="header" style={[styles.title, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{children}</Text>;
}

function Rule() {
  return <View style={[styles.rule, { backgroundColor: useTheme().color.rule }]} />;
}

function Words({ name, note, dim = false }: { name: string; note: string; dim?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.words}>
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.name, { color: theme.color.ink, fontFamily: theme.font.body }, dim && styles.dim]}>{name}</Text>
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.note, { color: theme.color.secondary, fontFamily: theme.font.body }]}>{note}</Text>
    </View>
  );
}

function SwitchRow({ name, note, pressed, disabled = false, onPress }: { name: string; note: string; pressed: boolean; disabled?: boolean; onPress(): void }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} accessibilityRole="switch" accessibilityState={{ checked: pressed, disabled }} accessibilityLabel={name} accessibilityHint={note} style={styles.row}>
      <Words name={name} note={note} />
      <SwitchTrack pressed={pressed} />
    </Pressable>
  );
}

// 노선 한 줄: 왼쪽 이름 · 오른쪽 선과 역 점. above · below 는 점 위아래 선의 색(없으면 선이 없다)
function RouteLine({ name, strong, above, below, children }: { name: string; strong: boolean; above?: string; below?: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <>
      <Text style={[styles.stopName, { color: strong ? theme.color.ink : theme.color.secondary, fontFamily: theme.font.body }, strong && styles.strong]}>{name}</Text>
      <View style={styles.track}>
        {above ? <View style={[styles.rail, styles.railAbove, { backgroundColor: above }]} /> : null}
        {below ? <View style={[styles.rail, styles.railBelow, { backgroundColor: below }]} /> : null}
        {children}
      </View>
    </>
  );
}

function RouteStop({ before, settings, alarm }: { before: StopsBefore; settings: StopAlertSettings; alarm: boolean }) {
  const theme = useTheme();
  const chosen = settings.before === before;
  // 알림이 울린 뒤 지나는 역 — 노란 선으로 잇는다
  const after = before < settings.before;
  const Mark = alarm ? AlarmIcon : BellIcon;
  const lineAbove = after ? theme.color.syung : theme.color.rule;
  return (
    <Pressable disabled={!settings.on} onPress={() => setStopAlert({ before })} accessibilityRole="radio" accessibilityState={{ selected: chosen, disabled: !settings.on }}
      accessibilityLabel={STOP_NAMES[before]} style={styles.stop}>
      <RouteLine name={STOP_NAMES[before]} strong={chosen} above={before === STOPS[0] ? undefined : lineAbove} below={chosen || after ? theme.color.syung : theme.color.rule}>
        {chosen
          ? <View style={[styles.chosen, { backgroundColor: theme.color.syung }]}><Mark size={20} color={theme.color.syungInk} /></View>
          : <View style={[styles.dot, { backgroundColor: theme.color.paper, borderColor: after ? theme.color.syung : theme.color.muted }]} />}
      </RouteLine>
    </Pressable>
  );
}

// unavailable: 이 기기에서 못 쓰는 방법 — 이름만 흐리게 두고 까닭(note)은 또렷하게 보인다
function SoundRow({ name, note, chosen, disabled, unavailable = false, onPress }: { name: string; note: string; chosen: boolean; disabled: boolean; unavailable?: boolean; onPress(): void }) {
  const theme = useTheme();
  const off = disabled || unavailable;
  const dim = unavailable && !disabled;
  return (
    <Pressable disabled={off} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: chosen, disabled: off }} accessibilityLabel={name} accessibilityHint={note} style={styles.row}>
      <Words name={name} note={note} dim={dim} />
      <View style={styles.pick}>
        <View style={[styles.circle, { borderColor: chosen ? theme.color.ink : theme.color.muted }, dim && styles.dim]}>
          {chosen ? <View style={[styles.circleDot, { backgroundColor: theme.color.ink }]} /> : null}
        </View>
      </View>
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
      <SwitchRow name={t('menu.alerts')} note={t('menu.alertsRide')} pressed={settings.on} onPress={() => setStopAlert({ on: off })} />
      <View style={off && styles.dim}>
        <Rule />
        <Title>{t('menu.alertWhen')}</Title>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('menu.alertWhen')}>
          {STOPS.map((before) => <RouteStop key={before} before={before} settings={settings} alarm={alarm} />)}
          <View style={styles.stop}>
            <RouteLine name={t('menu.alertEndFinal')} strong above={theme.color.syung}>
              <View style={[styles.end, { backgroundColor: theme.color.paper, borderColor: theme.color.ink }]}>
                <View style={[styles.endDot, { backgroundColor: theme.color.ink }]} />
              </View>
            </RouteLine>
          </View>
        </View>
        <Rule />
        <Title>{t('menu.alertHow')}</Title>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('menu.alertHow')}>
          <SoundRow name={t('menu.alertOnce')} note={t('menu.alertOnceNote')} chosen={!alarm} disabled={off} onPress={() => void chooseAlarm(false)} />
          <SoundRow name={t('menu.alertAlarm')} note={canAlarm ? t('menu.alertAlarmNote') : t('menu.stopAlarmOld')} chosen={alarm} disabled={off} unavailable={!canAlarm} onPress={() => void chooseAlarm(true)} />
        </View>
        <Rule />
        <SwitchRow name={t('menu.alertTransfer')} note={t('menu.alertTransferNote')} pressed={transfers} disabled={off} onPress={() => setStopAlert({ where: transfers ? 'final' : 'all' })} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 10 },
  dim: { opacity: 0.45 },
  rule: { height: 1, marginVertical: tokens.space[2] },
  title: { paddingTop: tokens.space[2], paddingBottom: tokens.space[1], fontSize: tokens.text[13], fontWeight: tokens.weight.semibold },
  row: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3], minHeight: 56 },
  words: { flex: 1, minWidth: 0 },
  name: { fontSize: tokens.text[15], fontWeight: tokens.weight.semibold },
  note: { marginTop: 2, fontSize: tokens.text[12], fontWeight: tokens.weight.medium },
  stop: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[3], minHeight: 48 },
  stopName: { flex: 1, minWidth: 0, fontSize: tokens.text[15], fontWeight: tokens.weight.medium },
  strong: { fontWeight: tokens.weight.bold },
  // 줄 높이만큼 늘어난다 — 글자를 키워 줄이 높아져도 선이 끊기지 않는다
  track: { width: 44, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  rail: { position: 'absolute', width: 6 },
  railAbove: { top: 0, bottom: '50%' },
  railBelow: { top: '50%', bottom: 0 },
  chosen: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  dot: { width: 16, height: 16, borderWidth: 3, borderRadius: 8 },
  end: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderRadius: 12 },
  endDot: { width: 6, height: 6, borderRadius: 3 },
  pick: { width: 44, alignItems: 'center' },
  circle: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderRadius: 11 },
  circleDot: { width: 12, height: 12, borderRadius: 6 },
});
