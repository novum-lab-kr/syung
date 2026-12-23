// 출발 전 알림 시트: 받을 알림 미리보기 + 출발까지의 선 위에서 울릴 때 고르기. 있는 승차권은 바꾸면 바로 저장하고, 발권 중인 승차권은 [발권하기] 때 함께 저장한다.
// 저장 · 기기 등록이 실패하면 앞 값으로 돌아가고 까닭을 시트 안에 보인다(토스트는 시트 뒤에 가린다).
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { ONE_LINE, t } from '../../i18n/t';
import { tokens } from '../../theme/tokens';
import { alertPermission, askPermission, changeAlert, openAlertSettings, type AlertPermission } from '../commuteAlert';
import { form, ticket as look } from '../literals';
import { body, makeStyles, round } from '../style';
import { useTickets } from '../tickets';
import { BottomSheet, goBack, useSheetMotion } from '../ui';
import { setAlertDraft, useAlertDraft } from './draft';
import { Notice } from './parts';
import { previewText } from './previewText';
import { alertTime, BEFORES, DEFAULT_BEFORE, type Before, type TicketAlert } from './time';

const STOPS = [...BEFORES].reverse();
const DOT = 26;

const useStyles = makeStyles(theme => ({
  title: { ...round(theme, tokens.text[21]), marginBottom: tokens.space[1] },
  note: { ...body(theme, tokens.text[13], tokens.weight.medium, theme.color.secondary), marginBottom: tokens.space[4], lineHeight: 19 },
  dim: { opacity: 0.45 },
  line: { flexDirection: 'row', marginTop: tokens.space[5], marginBottom: tokens.space[5] },
  rail: { position: 'absolute', top: DOT / 2 + 5, left: '10%', right: '10%', height: 6, borderRadius: 3, backgroundColor: theme.color.rule },
  stop: { flex: 1, alignItems: 'center', minHeight: 78, paddingTop: 8 },
  dotBox: { height: DOT, justifyContent: 'center' },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: theme.color.rule, backgroundColor: theme.color.paper },
  dotOn: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 6, borderColor: theme.color.syung, backgroundColor: theme.color.syungInk },
  dotEnd: { borderColor: theme.color.secondary, backgroundColor: theme.color.secondary },
  stopName: { ...round(theme, tokens.text[14], theme.color.secondary), marginTop: 6 },
  stopOn: { color: theme.color.ink },
  stopTime: { ...body(theme, tokens.text[12], tokens.weight.medium, theme.color.muted), fontVariant: ['tabular-nums'], marginTop: 1 },
  main: { alignItems: 'center', justifyContent: 'center', minHeight: 50, marginBottom: tokens.space[2], borderRadius: tokens.radius[16], backgroundColor: look.face, boxShadow: form.saveShadow },
  mainText: { ...round(theme, tokens.text[17], form.saveInk) },
  off: { alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  offText: body(theme, tokens.text[14], tokens.weight.bold, theme.color.secondary),
}));

export function AlertSheet() {
  const styles = useStyles();
  const motion = useSheetMotion();
  const list = useTickets();
  const draft = useAlertDraft();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const saved = list.status === 'ready' ? list.tickets.find(each => String(each.id) === id) : undefined;
  const ticket = id === undefined ? draft : saved;
  const [permission, setPermission] = useState<AlertPermission>('undetermined');
  const [picked, setPicked] = useState<Before | null>(null);   // 아직 저장하지 않은(꺼져 있거나 저장 중) 고른 값
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  // 설정에서 허용하고 돌아오면 바로 켤 수 있게 다시 본다
  useEffect(() => {
    const look = () => { void alertPermission().then(setPermission); };
    look();
    const watch = AppState.addEventListener('change', next => { if (next === 'active') look(); });
    return () => watch.remove();
  }, []);
  if (!ticket) return <BottomSheet onClose={goBack} motion={motion}><Text style={styles.note}>{t('ticketEdit.notFound')}</Text></BottomSheet>;

  const { alert } = ticket;
  const before = picked ?? alert?.before ?? DEFAULT_BEFORE;
  const denied = permission === 'denied';
  const at = alertTime(ticket.depart, before);
  const preview = previewText(ticket, before);
  const close = () => motion.close(goBack);

  // → 됐나
  const save = async (next: TicketAlert | null): Promise<boolean> => {
    if (!saved) { setAlertDraft({ alert: next }); setPicked(null); return true; }
    setSaving(true);
    setProblem('');
    const result = await changeAlert(saved, next);
    setSaving(false);
    setPicked(null);
    if (!result.ok && result.message) setProblem(result.message);
    return result.ok;
  };
  const turnOn = async () => {
    const granted = await askPermission();
    setPermission(granted ? 'granted' : 'denied');
    if (granted) await save({ before });
  };
  const choose = (next: Before) => {
    if (saving || next === before) return;
    setPicked(next);
    if (alert) void save({ before: next });
  };
  const press = () => {
    if (saving) return;
    if (denied) { openAlertSettings(); return; }
    if (alert) close(); else void turnOn();
  };
  const turnOff = async () => { if (!saving && await save(null)) close(); };
  const label = () => {
    if (denied) return t('location.openSettings');
    return alert ? t('common.done') : t('alert.turnOn', { at });
  };
  const note = () => {
    if (problem) return problem;
    if (denied) return t('alert.noteDenied');
    return alert ? t('alert.noteOn', { at }) : t('alert.noteOff');
  };
  return (
    <BottomSheet onClose={goBack} motion={motion}>
      <Text style={styles.title} accessibilityRole="header">{t('alert.sheetTitle', { name: ticket.name || t('tickets.title') })}</Text>
      <Text style={styles.note} accessibilityLiveRegion="polite">{note()}</Text>
      <View style={denied && styles.dim}><Notice title={preview.title} text={preview.body} when={at} /></View>
      <View style={[styles.line, denied && styles.dim]} pointerEvents={denied ? 'none' : 'auto'} accessibilityLabel={t('alert.when')}>
        <View style={styles.rail} />
        {STOPS.map(stop => {
          const on = stop === before;
          const name = t('alert.before', { n: stop });
          return (
            <Pressable key={stop} onPress={() => choose(stop)} accessibilityRole="button" accessibilityState={{ selected: on, disabled: saving }} accessibilityLabel={`${name} ${alertTime(ticket.depart, stop)}`} style={styles.stop}>
              <View style={styles.dotBox}><View style={[styles.dot, on && styles.dotOn]} /></View>
              <Text style={[styles.stopName, on && styles.stopOn]} {...ONE_LINE}>{t('alert.beforeShort', { n: stop })}</Text>
              <Text style={styles.stopTime}>{alertTime(ticket.depart, stop)}</Text>
            </Pressable>
          );
        })}
        <View style={styles.stop}>
          <View style={styles.dotBox}><View style={[styles.dot, styles.dotEnd]} /></View>
          <Text style={styles.stopName} {...ONE_LINE}>{t('alert.depart')}</Text>
          <Text style={styles.stopTime}>{ticket.depart}</Text>
        </View>
      </View>
      <Pressable onPress={press} disabled={saving} accessibilityRole="button" accessibilityState={{ busy: saving }} style={[styles.main, saving && styles.dim]}><Text style={styles.mainText}>{label()}</Text></Pressable>
      {alert ? <Pressable onPress={() => void turnOff()} disabled={saving} accessibilityRole="button" style={styles.off}><Text style={styles.offText}>{t('alert.turnOff')}</Text></Pressable> : null}
    </BottomSheet>
  );
}
