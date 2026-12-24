// 외국어 화면에서 읽을 이름 옆에 흐리게 붙이는 한국어 원문(길거리 간판과 맞춰 보게) — 웹 .ko-name(0.8em · 보통 굵기 · secondary)과 같다. 이름 <Text> 안에 넣는다.
import { Text } from 'react-native';
import { tokens } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';

export function KoName({ ko, size, color }: { ko: string; size: number; color?: string }) {
  const theme = useTheme();
  return ko ? <Text style={{ fontSize: size * 0.8, fontWeight: tokens.weight.regular, color: color ?? theme.color.secondary, fontFamily: theme.font.body }}> {ko}</Text> : null;
}
