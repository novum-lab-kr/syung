// 회전 안내 한 줄(화살표 + 글 + 길 이름 한국어 원문): web/components/turn_line.tsx 그대로 — 단계 목록의 걷기 아래(RouteParts)와 타고 가기 말풍선(RideCard)이 같이 쓴다.
// 그릴 거리(TurnView)는 웹 공용 web/lib/walk_turns.mts(글 언어는 i18n/webLang 이 맞춰 둔다)
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { TurnDir, TurnView } from '../../../web/lib/walk_turns.mts';
import { useTheme } from '../theme/useTheme';

const LEFT = 'M19 20v-6a4 4 0 0 0-4-4H5M10 5l-5 5 5 5';
const SLIGHT_LEFT = 'M16 21v-6L7 6M7 13V6h7';
const UTURN = 'M18 20V10a5.5 5.5 0 0 0-11 0v8M2.5 13.5 7 18l4.5-4.5';
const SHAPE: Record<TurnDir, string> = { left: LEFT, right: LEFT, slight_left: SLIGHT_LEFT, slight_right: SLIGHT_LEFT, uturn: UTURN };
// 걷는 동안 같은 줄에서 방향이 바뀐다 — transform 을 undefined 로 비우면 네이티브에 앞 값(뒤집기)이 남아 왼쪽도 오른쪽으로 보이니 그대로 두는 값도 적는다
type Matrix = [number, number, number, number, number, number];
const AS_IS: Matrix = [1, 0, 0, 1, 0, 0];
const MIRROR: Matrix = [-1, 0, 0, 1, 24, 0];
const mirrored = (dir: TurnDir) => dir === 'right' || dir === 'slight_right';
// 「명동10길」이 숫자와 한글 사이에서 줄이 바뀌지 않게 글자 사이를 보이지 않는 이음 글자로 묶는다(hangul-word 는 한글끼리만 묶는다). 띄어쓴 곳에서는 바뀐다
export const unbroken = (name: string) => name.replace(/(\S)(?=\S)/g, '$1\u2060');   // 타고 가기 말풍선 제목(RideCard keepWords)도 쓴다

// size: 글자 크기 · 줄 높이 · 굵기는 쓰는 곳이 준다(웹 .js-turns 12.5 · .rg-turn 16 굵게). 한국어 원문은 0.8 배 흐리게(.ko-name)
export function TurnLine({ turn, icon, fontSize, lineHeight, style }: { turn: TurnView; icon: number; fontSize: number; lineHeight: number; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return (
    <View style={styles.line}>
      <View style={{ height: lineHeight, justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg viewBox="0 0 24 24" width={icon} height={icon} fill="none" stroke={theme.color.ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
          <Path transform={mirrored(turn.dir) ? MIRROR : AS_IS} d={SHAPE[turn.dir]} />
        </Svg>
      </View>
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.text, { fontSize, lineHeight, color: theme.color.ink, fontFamily: theme.font.body }, style]}>
        {turn.text}
        {turn.ko ? <Text style={[styles.korean, { fontSize: fontSize * 0.8, color: theme.color.secondary }]}>{` ${unbroken(turn.ko)}`}</Text> : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  text: { flexShrink: 1 },
  korean: { fontWeight: '400' },
});
