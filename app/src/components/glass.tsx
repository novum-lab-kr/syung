// 지도 위에 바로 뜨는 것(카테고리 줄 · 메뉴 · 방향 단추)의 공용 반투명 값 — 웹 syung.css :root 의 --glass · --glass-edge · --halo-text 와 같은 수.
// 그림자 · 흐림(blur) 없음. 글자는 지도 이름표처럼 바탕색 테두리를 둘러 읽히게 한다.
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import type { Theme } from '../theme/useTheme';

const ALPHA_60 = '99', ALPHA_32 = '52', ALPHA_80 = 'cc', ALPHA_25 = '40';   // 토큰 색(#rrggbb) 뒤에 붙이는 투명도

export function glassOf(theme: Theme) {
  const yellow = theme.name === 'dark' ? theme.literal.syungDark : theme.color.syung;
  return {
    fill: `${theme.color.paper}${ALPHA_60}`,
    edge: `${theme.color.ink}${ALPHA_32}`,
    halo: theme.name === 'dark' ? 'rgba(12,19,23,.95)' : 'rgba(255,255,255,.95)',
    // 고른 것: 지도가 비치는 노랑 — 웹 내 위치 단추(.maplibregl-ctrl-geolocate-active)와 같은 수
    onFill: `${yellow}${ALPHA_60}`,
    onHalo: `${yellow}${ALPHA_80}`,        // 그림 둘레(한 번 그린다)
    onTextHalo: `${yellow}${ALPHA_25}`,    // 글자 둘레 — HaloText 가 여덟 번 겹쳐 그려 진해지니 옅게(80% 로 겹치면 다크에서 가장자리가 거칠다)
  };
}

// React Native 에는 글자 stroke 가 없어 같은 글자를 여덟 방향으로 옮겨 밑에 깐다(상하좌우 2.5 · 대각선 1.8)
const HALO_STEPS = [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5], [1.8, 1.8], [-1.8, 1.8], [1.8, -1.8], [-1.8, -1.8]] as const;

export function HaloText({ text, halo, style, scale = true }: { text: string; halo: string; style: StyleProp<TextStyle>; scale?: boolean }) {
  return (
    <View style={styles.box}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {HALO_STEPS.map(([moveX, moveY]) => (
          <Text key={`${moveX},${moveY}`} numberOfLines={1} allowFontScaling={scale} style={[style, styles.under, { left: moveX, right: -moveX, top: moveY, color: halo }]}>{text}</Text>
        ))}
      </View>
      <Text numberOfLines={1} allowFontScaling={scale} style={style}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexShrink: 1 },
  under: { position: 'absolute' },
});
