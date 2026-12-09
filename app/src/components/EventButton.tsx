// 행사 단추(켜기 · 끄기): 웹 지도 위 .event-toggle(켜면 노랑 · aria-pressed). 웹은 내 위치와 한 카드 — 내 위치 카드(웹뷰 안 · 위 모서리 16 · 아래 0)의 밑변에 붙여 아래 모서리만 16 으로 잇고, 사이 줄은 위 테두리 1(44 안에 포함). 켜면 지도 핀 + 분류 칩 줄 + 목록 단추가 나온다.
import { Pressable, StyleSheet } from 'react-native';
import { EventsIcon } from './Icons';
import { t } from '../i18n/t';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

export function EventButton({ on, top, onPress }: { on: boolean; top: number; onPress(): void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('events.today')} accessibilityState={{ selected: on }} onPress={onPress}
      style={[styles.button, { top, borderTopColor: theme.color.rule, backgroundColor: on ? theme.color.syung : theme.color.paper, boxShadow: theme.shadow.DEFAULT }]}>
      <EventsIcon size={22} color={on ? theme.color.syungInk : theme.color.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', zIndex: 6, right: 10, width: 44, height: 44, borderTopLeftRadius: 0, borderTopRightRadius: 0, borderBottomLeftRadius: tokens.radius[16], borderBottomRightRadius: tokens.radius[16], borderTopWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
