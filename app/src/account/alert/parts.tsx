// 출발 전 알림 조각: 목록 카드의 알림 도장 · 발권(고치기) 화면의 요약 줄 · 시트의 알림 미리보기. 켜고 끄기는 모두 아래 시트(AlertSheet)에서 한다.
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { BellIcon } from '../../components/Icons';
import { t } from '../../i18n/t';
import { tokens } from '../../theme/tokens';
import type { Ticket } from '../api';
import { commuteAlertHere } from '../commuteAlert';
import { BrandLogo, ChevronRight } from '../icons';
import { form } from '../literals';
import { body, makeStyles, round } from '../style';
import { AlertMark } from './AlertMark';
import type { TicketAlert } from './time';

const useStyles = makeStyles(theme => ({
  // 누르는 자리는 48×44, 보이는 그림은 36×31 — 줄 높이(30)를 밀지 않게 바깥 여백을 뺀다
  // translateY = 도장 가운데를 시각 숫자 가운데에 맞춘다(top · 위아래 여백은 이 줄에서 먹지 않았다)
  bell: { width: 48, height: 44, marginTop: -11, marginBottom: -3, transform: [{ translateY: -2.7 }], marginLeft: 2, marginRight: -12, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  bellPressed: { transform: [{ translateY: -2.7 }, { scale: 0.94 }] },
  summary: { flexDirection: 'row', alignItems: 'center', gap: tokens.space[2], minHeight: 56, marginTop: tokens.space[1], paddingHorizontal: 14, borderWidth: 2, borderColor: form.edge, borderRadius: tokens.radius[16], backgroundColor: form.back },
  summaryName: { ...body(theme, tokens.text[14], tokens.weight.bold, form.ink), flex: 1 },
  summaryValue: round(theme, tokens.text[16], form.ink),
  summaryOff: { color: form.label },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: tokens.space[3], borderRadius: 22, backgroundColor: theme.color.control },
  noticeBody: { flex: 1, minWidth: 0 },
  noticeHead: { flexDirection: 'row', alignItems: 'baseline', gap: tokens.space[2] },
  noticeTitle: { ...body(theme, tokens.text[15], tokens.weight.bold), flex: 1 },
  noticeWhen: body(theme, tokens.text[12], tokens.weight.regular, theme.color.muted),
  noticeText: { ...body(theme, tokens.text[14]), lineHeight: 19, marginTop: 1 },
}));

// id 없음 = 발권 화면에서 고르는 중인 새 승차권(alert/draft.ts)
export const openAlertSheet = (id?: number) => router.push({ pathname: '/account/ticket-alert', params: id === undefined ? {} : { id: String(id) } });

export const bellLabel = ({ alert, name }: Pick<Ticket, 'alert' | 'name'>) => (alert ? t('alert.bellOn', { name, n: alert.before }) : t('alert.bellOff', { name }));

// 목록 카드 출발 시각 오른쪽(글자 없음). 누르면 아래 시트 — 카드는 뒤집히지 않는다
export function TimeBell({ ticket }: { ticket: Ticket }) {
  const styles = useStyles();
  return (
    <Pressable onPress={() => openAlertSheet(ticket.id)} accessibilityRole="button" accessibilityLabel={bellLabel(ticket)} style={({ pressed }) => [styles.bell, pressed && styles.bellPressed]}>
      <AlertMark on={ticket.alert !== null} />
    </Pressable>
  );
}

// 발권 · 고치기 화면의 한 줄 — 같은 시트를 연다
export function SummaryAlert({ id, alert }: { id?: number; alert: TicketAlert | null }) {
  const styles = useStyles();
  if (!commuteAlertHere) return null;
  return (
    <Pressable onPress={() => openAlertSheet(id)} accessibilityRole="button" style={styles.summary}>
      <BellIcon size={20} color={form.label} />
      <Text style={styles.summaryName}>{t('alert.title')}</Text>
      <Text style={[styles.summaryValue, !alert && styles.summaryOff]}>{alert ? t('alert.before', { n: alert.before }) : t('alert.off')}</Text>
      <ChevronRight color={form.label} />
    </Pressable>
  );
}

// 휴대폰 알림 모양(시트 미리보기)
export function Notice({ title, text, when }: { title: string; text: string; when: string }) {
  const styles = useStyles();
  return (
    <View style={styles.notice}>
      <BrandLogo size={38} />
      <View style={styles.noticeBody}>
        <View style={styles.noticeHead}><Text style={styles.noticeTitle} numberOfLines={1}>{title}</Text><Text style={styles.noticeWhen}>{when}</Text></View>
        <Text style={styles.noticeText}>{text}</Text>
      </View>
    </View>
  );
}
