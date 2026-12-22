// 내 통계 안 걸음 수: 오늘 걸음 + 하루 막대 7개(오늘이 맨 오른쪽). 0 걸음은 바닥 선과 「0」, 기록 없음은 빈 자리로 둔다.
import { Pressable, Text, View } from 'react-native';
import { t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { barHeights, type StepDay, type StepsState } from './steps';
import { body, makeStyles } from './style';
import { DAYS } from './tickets';

const BAR_AREA = 56;
const count = (steps: number) => steps.toLocaleString('ko-KR');
const dayName = (date: Date) => DAYS[(date.getDay() + 6) % 7] ?? '';
const spoken = (day: StepDay) => `${dayName(day.date)} ${day.steps === null ? t('steps.noRecord') : t('steps.count', { n: count(day.steps) })}`;

const useStyles = makeStyles(theme => ({
  box: { marginBottom: tokens.space[2], paddingVertical: tokens.space[3], paddingHorizontal: tokens.space[3], borderRadius: tokens.radius[14], backgroundColor: theme.color.paper },
  top: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  label: body(theme, tokens.text[13], tokens.weight.bold),
  today: { ...body(theme, tokens.text[18], tokens.weight.bold), fontVariant: ['tabular-nums'] },
  days: { flexDirection: 'row', marginTop: tokens.space[2] },
  day: { flex: 1, alignItems: 'center' },
  area: { alignSelf: 'stretch', height: BAR_AREA + 16, alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: 1, borderBottomColor: theme.color.rule },
  value: { ...body(theme, 10, tokens.weight.regular, theme.color.muted), lineHeight: 14, fontVariant: ['tabular-nums'] },
  bar: { width: 18, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: theme.color.syungDeep },
  past: { opacity: 0.5 },
  zero: { width: 18, height: 2, backgroundColor: theme.color.muted },
  name: { ...body(theme, tokens.text[11], tokens.weight.regular, theme.color.muted), lineHeight: 16, marginTop: tokens.space[1] },
  nameToday: { color: theme.color.ink, fontWeight: tokens.weight.bold },
  ask: { minHeight: 42, marginTop: tokens.space[2], alignItems: 'center', justifyContent: 'center', borderRadius: tokens.radius[12], boxShadow: `inset 0 0 0 1px ${theme.color.rule}` },
  askText: body(theme, tokens.text[13], tokens.weight.bold),
}));

export function StepsPart({ state, onAsk, onSettings }: { state: StepsState; onAsk(): void; onSettings(): void }) {
  const styles = useStyles();
  if (state.status === 'loading' || state.status === 'unavailable') return null;
  if (state.status !== 'ready') {
    const denied = state.status === 'denied';
    return (
      <View style={styles.box}>
        <Text style={styles.label}>{t('steps.title')}</Text>
        <Pressable onPress={denied ? onSettings : onAsk} accessibilityRole="button" style={styles.ask}>
          <Text style={styles.askText}>{denied ? t('steps.openSettings') : t('steps.show')}</Text>
        </Pressable>
      </View>
    );
  }
  const heights = barHeights(state.days);
  const last = state.days.length - 1;
  const today = state.days[last]?.steps ?? null;
  return (
    <View style={styles.box}>
      <View style={styles.top}>
        <Text style={styles.label}>{t('steps.today')}</Text>
        {today !== null && <Text style={styles.today}>{t('steps.count', { n: count(today) })}</Text>}
      </View>
      <View style={styles.days} accessible accessibilityRole="image" accessibilityLabel={`${t('steps.week')}: ${state.days.map(spoken).join(', ')}`}>
        {state.days.map((day, index) => (
          <View key={day.date.getTime()} style={styles.day}>
            <View style={styles.area}>
              {day.steps !== null && <Text style={styles.value} numberOfLines={1}>{count(day.steps)}</Text>}
              {day.steps === 0 && <View style={styles.zero} />}
              {!!day.steps && <View style={[styles.bar, index !== last && styles.past, { height: ((heights[index] ?? 0) / 100) * BAR_AREA }]} />}
            </View>
            <Text style={[styles.name, index === last && styles.nameToday]}>{index === last ? t('tickets.today') : dayName(day.date)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
